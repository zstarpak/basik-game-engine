/** The events of an object and the ordered actions of the open event. */
import { useState, type KeyboardEvent } from 'react';
import { BasicEditor } from '../editor/BasicEditor';
import { generateEvent, numberedListing } from '../game/codegen';
import { ENGINE_EXTENSIONS } from '../game/engine-api';
import { ACTION_LABELS, EVENT_LABELS, KEY_NAMES, newId, type Action, type ActionKind, type EventType, type GameObject } from '../game/project';
import { Field } from './fields';
import { paramLabel, projectProblems } from './problems';
import { store, useStudio, type Draft } from './store';

const EVENT_TYPES = Object.keys(EVENT_LABELS) as EventType[];
const ACTION_KINDS = Object.keys(ACTION_LABELS) as ActionKind[];

function newAction(kind: ActionKind, p: ReturnType<typeof store.getState>['project']): Action {
  const id = newId('a');
  switch (kind) {
    case 'move':
      return { id, k: 'move', dx: '1', dy: '0' };
    case 'setPos':
      return { id, k: 'setPos', x: '0', y: '0' };
    case 'setVar':
      return { id, k: 'setVar', target: p.globals[0]?.name ?? 'SCORE', value: '0' };
    case 'changeVar':
      return { id, k: 'changeVar', target: p.globals[0]?.name ?? 'SCORE', by: '1' };
    case 'if':
      return { id, k: 'if', cond: 'SCORE > 10' };
    case 'endIf':
      return { id, k: 'endIf' };
    case 'playSound':
      return { id, k: 'playSound', soundId: p.sounds[0]?.id ?? '' };
    case 'spawn':
      return { id, k: 'spawn', objectId: p.objects[0]?.id ?? '', x: 'SELF.X', y: 'SELF.Y' };
    case 'destroy':
      return { id, k: 'destroy' };
    case 'goScene':
      return { id, k: 'goScene', sceneId: p.scenes[0]?.id ?? '' };
    case 'say':
      return { id, k: 'say', text: '"HELLO"', seconds: '2' };
    case 'wait':
      return { id, k: 'wait', seconds: '1' };
    case 'basic':
      return { id, k: 'basic', code: "' Your GW-BASIC here\nSELF.X = SELF.X + 1" };
  }
}

export function EventsEditor({ object }: { object: GameObject }) {
  const s = useStudio();
  const p = s.project;
  const editing = s.play === 'edit';
  const [newType, setNewType] = useState<EventType>('tick');
  const [newParam, setNewParam] = useState('');
  const [addKind, setAddKind] = useState<ActionKind>('move');
  const open = object.events.find((e) => e.id === s.openEventId) ?? object.events[0] ?? null;
  const problems = projectProblems(p).filter((x) => x.objectId === object.id);

  const editObject = (fn: (o: Draft<GameObject>) => void, mergeKey?: string) =>
    store.edit((d) => {
      const o = d.objects.find((x) => x.id === object.id);
      if (o) fn(o);
    }, mergeKey);

  const editAction = (actionId: string, fn: (a: Draft<Action>) => void, mergeKey?: string) =>
    editObject((o) => {
      const a = o.events.find((e) => e.id === open?.id)?.actions.find((x) => x.id === actionId);
      if (a) fn(a);
    }, mergeKey);

  const defaultParam = (t: EventType) => (t === 'keyDown' || t === 'keyPressed' ? 'SPACE' : t === 'collision' ? (p.objects[0]?.id ?? '') : t === 'timer' ? '1' : '');

  const addEvent = () => {
    const id = newId('e');
    const param = newParam || defaultParam(newType);
    editObject((o) => void o.events.push({ id, type: newType, param, actions: [] }));
    store.set({ openEventId: id });
  };

  const moveAction = (index: number, by: number) =>
    editObject((o) => {
      const e = o.events.find((x) => x.id === open?.id);
      if (!e) return;
      const j = index + by;
      if (j < 0 || j >= e.actions.length) return;
      const [a] = e.actions.splice(index, 1);
      e.actions.splice(j, 0, a!);
    });

  const paramEditor = (type: EventType, value: string, onChange: (v: string) => void, label: string) => {
    if (type === 'keyDown' || type === 'keyPressed') {
      return (
        <Field label={label}>
          {(id) => (
            <select id={id} value={value || 'SPACE'} disabled={!editing} onChange={(e) => onChange(e.target.value)}>
              {KEY_NAMES.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          )}
        </Field>
      );
    }
    if (type === 'collision') {
      return (
        <Field label={label}>
          {(id) => (
            <select id={id} value={value} disabled={!editing} onChange={(e) => onChange(e.target.value)}>
              <option value="">(choose an object)</option>
              {p.objects.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      );
    }
    if (type === 'timer') {
      return <Field label={label}>{(id) => <input id={id} type="number" min={0.05} step={0.05} value={value || '1'} disabled={!editing} onChange={(e) => onChange(e.target.value)} />}</Field>;
    }
    return null;
  };

  // Indentation by If nesting.
  let depth = 0;

  return (
    <section className="events" aria-label={`Events of ${object.name}`}>
      <h3>Events</h3>
      <ul className="event-list" role="listbox" aria-label="Events">
        {object.events.map((e) => {
          const bad = problems.some((x) => x.eventId === e.id);
          return (
            <li key={e.id} role="option" aria-selected={open?.id === e.id}>
              <button type="button" className={`event-item${open?.id === e.id ? ' selected' : ''}${bad ? ' bad' : ''}`} onClick={() => store.set({ openEventId: e.id })}>
                {bad && <span aria-label="has problems">⚠ </span>}
                {EVENT_LABELS[e.type]}
                {e.param ? <strong> {paramLabel(p, e.type, e.param)}</strong> : null}
                <span className="count"> ({e.actions.length})</span>
              </button>
            </li>
          );
        })}
        {object.events.length === 0 && <li className="empty">No events yet. Add one below.</li>}
      </ul>

      <div className="add-row">
        <Field label="New event">
          {(id) => (
            <select
              id={id}
              value={newType}
              disabled={!editing}
              onChange={(e) => {
                setNewType(e.target.value as EventType);
                setNewParam('');
              }}
            >
              {EVENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {EVENT_LABELS[t]}
                </option>
              ))}
            </select>
          )}
        </Field>
        {paramEditor(newType, newParam || defaultParam(newType), setNewParam, newType === 'collision' ? 'Object' : newType === 'timer' ? 'Seconds' : 'Key')}
        <button type="button" onClick={addEvent} disabled={!editing}>
          + Add event
        </button>
      </div>

      {open && (
        <div className="event-detail">
          <div className="event-detail-head">
            <h4>
              {EVENT_LABELS[open.type]} {open.param ? paramLabel(p, open.type, open.param) : ''}
            </h4>
            <button
              type="button"
              className="danger"
              disabled={!editing}
              onClick={() => {
                if (window.confirm(`Delete the ${EVENT_LABELS[open.type]} event and its ${open.actions.length} actions?`)) {
                  editObject((o) => void (o.events = o.events.filter((e) => e.id !== open.id)));
                }
              }}
            >
              Delete event
            </button>
          </div>
          {paramEditor(open.type, open.param, (v) => editObject((o) => void (o.events.find((e) => e.id === open.id)!.param = v), `param:${open.id}`), 'Listens for')}

          <ol className="action-list" aria-label="Actions, run in order">
            {open.actions.map((a, i) => {
              if (a.k === 'endIf') depth = Math.max(0, depth - 1);
              const indent = depth;
              if (a.k === 'if') depth++;
              const bad = problems.filter((x) => x.eventId === open.id && x.actionIndex === i);
              const onKey = (e: KeyboardEvent) => {
                if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                  e.preventDefault();
                  moveAction(i, e.key === 'ArrowUp' ? -1 : 1);
                }
              };
              return (
                <li key={a.id} className={`action${bad.length ? ' bad' : ''}`} style={{ marginLeft: indent * 16 }} onKeyDown={onKey}>
                  <div className="action-head">
                    <span className="action-label">
                      {i + 1}. {ACTION_LABELS[a.k]}
                    </span>
                    <span className="action-tools">
                      <button type="button" aria-label={`Move action ${i + 1} up (Alt+Up)`} disabled={!editing || i === 0} onClick={() => moveAction(i, -1)}>
                        ↑
                      </button>
                      <button type="button" aria-label={`Move action ${i + 1} down (Alt+Down)`} disabled={!editing || i === open.actions.length - 1} onClick={() => moveAction(i, 1)}>
                        ↓
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove action ${i + 1}`}
                        disabled={!editing}
                        onClick={() => editObject((o) => void (o.events.find((e) => e.id === open.id)!.actions.splice(i, 1)))}
                      >
                        ✕
                      </button>
                    </span>
                  </div>
                  <ActionFields action={a} editing={editing} edit={(fn, key) => editAction(a.id, fn, key)} />
                  {bad.map((b) => (
                    <p key={`${b.line}${b.message}`} className="field-error" role="alert">
                      {b.line ? `${b.message} in ${b.line}` : b.message}
                    </p>
                  ))}
                </li>
              );
            })}
            {open.actions.length === 0 && <li className="empty">No actions yet.</li>}
          </ol>

          <div className="add-row">
            <Field label="New action">
              {(id) => (
                <select id={id} value={addKind} disabled={!editing} onChange={(e) => setAddKind(e.target.value as ActionKind)}>
                  {ACTION_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {ACTION_LABELS[k]}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <button type="button" disabled={!editing} onClick={() => editObject((o) => void o.events.find((e) => e.id === open.id)!.actions.push(newAction(addKind, p) as Draft<Action>))}>
              + Add action
            </button>
          </div>

          <details className="generated">
            <summary>Generated GW-BASIC (line numbers used in errors and GOTO)</summary>
            <BasicEditor value={numberedListing(generateEvent(p, open))} mode="program" extensions={ENGINE_EXTENSIONS} label="Generated BASIC for this event (read only)" readOnly lint={false} />
          </details>
        </div>
      )}
    </section>
  );
}

function ActionFields({ action: a, editing, edit }: { action: Action; editing: boolean; edit: (fn: (a: Draft<Action>) => void, key?: string) => void }) {
  const p = useStudio().project;
  const text = (label: string, value: string, set: (d: Draft<Action>, v: string) => void, hint?: string) => (
    <Field label={label} hint={hint}>
      {(id) => <input id={id} className="mono" spellCheck={false} value={value} disabled={!editing} onChange={(e) => edit((d) => set(d, e.target.value), `${a.id}:${label}`)} />}
    </Field>
  );
  const pick = (label: string, value: string, options: readonly { id: string; name: string }[], set: (d: Draft<Action>, v: string) => void) => (
    <Field label={label}>
      {(id) => (
        <select id={id} value={value} disabled={!editing} onChange={(e) => edit((d) => set(d, e.target.value))}>
          <option value="">(choose)</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
  switch (a.k) {
    case 'move':
      return (
        <div className="row2">
          {text('dx', a.dx, (d, v) => void ((d as { dx: string }).dx = v))}
          {text('dy', a.dy, (d, v) => void ((d as { dy: string }).dy = v))}
        </div>
      );
    case 'setPos':
      return (
        <div className="row2">
          {text('x', a.x, (d, v) => void ((d as { x: string }).x = v))}
          {text('y', a.y, (d, v) => void ((d as { y: string }).y = v))}
        </div>
      );
    case 'setVar':
      return (
        <div className="row2">
          {text('Variable', a.target, (d, v) => void ((d as { target: string }).target = v), 'SCORE, SELF.HP, NAME$ …')}
          {text('Value', a.value, (d, v) => void ((d as { value: string }).value = v))}
        </div>
      );
    case 'changeVar':
      return (
        <div className="row2">
          {text('Variable', a.target, (d, v) => void ((d as { target: string }).target = v))}
          {text('By', a.by, (d, v) => void ((d as { by: string }).by = v))}
        </div>
      );
    case 'if':
      return text('Condition (BASIC)', a.cond, (d, v) => void ((d as { cond: string }).cond = v), 'The actions up to End If run only when this is true.');
    case 'playSound':
      return pick('Sound', a.soundId, p.sounds, (d, v) => void ((d as { soundId: string }).soundId = v));
    case 'spawn':
      return (
        <>
          {pick('Object', a.objectId, p.objects, (d, v) => void ((d as { objectId: string }).objectId = v))}
          <div className="row2">
            {text('x', a.x, (d, v) => void ((d as { x: string }).x = v))}
            {text('y', a.y, (d, v) => void ((d as { y: string }).y = v))}
          </div>
        </>
      );
    case 'goScene':
      return pick('Scene', a.sceneId, p.scenes, (d, v) => void ((d as { sceneId: string }).sceneId = v));
    case 'say':
      return (
        <div className="row2">
          {text('Text (BASIC string)', a.text, (d, v) => void ((d as { text: string }).text = v), 'In quotes, e.g. "BOO!" or STR$(SCORE)')}
          {text('Seconds', a.seconds, (d, v) => void ((d as { seconds: string }).seconds = v))}
        </div>
      );
    case 'wait':
      return text('Seconds', a.seconds, (d, v) => void ((d as { seconds: string }).seconds = v), 'Only this event waits; the game keeps running.');
    case 'basic':
      return (
        <div className="basic-block">
          <BasicEditor
            value={a.code}
            mode="script"
            extensions={ENGINE_EXTENSIONS}
            label="Run BASIC: GW-BASIC lines without line numbers"
            readOnly={!editing}
            onChange={(v) => edit((d) => void ((d as { code: string }).code = v), `${a.id}:code`)}
          />
        </div>
      );
    default:
      return null;
  }
}
