/** Right panel: edit whatever is selected (or the project settings when nothing is). */
import { useState, type ReactElement } from 'react';
import { parsePlay, newPlayState } from '../basic/sound/play';
import type { GameObject, Project } from '../game/project';
import { removeAsset } from './commands';
import { EventsEditor } from './EventsEditor';
import { ColorField, Field, NameField, NumberField, TextField } from './fields';
import { studioSound } from './play';
import { SpriteEditor } from './SpriteEditor';
import { store, useStudio, type Draft } from './store';

export function PropertiesPanel() {
  const s = useStudio();
  const sel = s.selection;
  const p = s.project;
  let body: ReactElement;
  if (!sel) body = <ProjectProps />;
  else if (sel.kind === 'instance') body = <InstanceProps sceneId={sel.sceneId} id={sel.id} />;
  else if (sel.kind === 'object') body = <ObjectProps id={sel.id} />;
  else if (sel.kind === 'scene') body = <SceneProps id={sel.id} />;
  else if (sel.kind === 'sprite') body = <SpriteProps id={sel.id} />;
  else if (sel.kind === 'sound') body = <SoundProps id={sel.id} />;
  else body = <GlobalProps id={sel.id} />;
  return (
    <aside className="panel properties" aria-label="Properties">
      <h2 className="panel-title">Properties</h2>
      {s.play !== 'edit' && <p className="locked">The project is locked while the game runs. Press Stop to edit.</p>}
      <div className="props-body" key={sel ? `${sel.kind}:${sel.id}` : 'project'}>
        {body}
      </div>
      {p.objects.length === 0 && !sel && <p className="field-hint">Add an object in Assets to start.</p>}
    </aside>
  );
}

const locked = () => store.state.play !== 'edit';

function ProjectProps() {
  const p = useStudio().project;
  return (
    <>
      <h3>Game</h3>
      <TextField label="Title" value={p.title} disabled={locked()} onChange={(v) => store.edit((d) => void (d.title = v.slice(0, 40)), 'title')} />
      <Field label="Screen mode" hint="The GW-BASIC SCREEN the game runs in">
        {(id) => (
          <select id={id} value={p.settings.screen} disabled={locked()} onChange={(e) => store.edit((d) => void (d.settings.screen = Number(e.target.value) as 7 | 8 | 9))}>
            <option value={7}>SCREEN 7 · 320×200, 16 colours</option>
            <option value={8}>SCREEN 8 · 640×200, 16 colours</option>
            <option value={9}>SCREEN 9 · 640×350, 16 colours</option>
          </select>
        )}
      </Field>
      <NumberField label="Frames per second" value={p.settings.fps} min={1} max={60} disabled={locked()} onChange={(v) => store.edit((d) => void (d.settings.fps = v), 'fps')} />
      <Field label="Start scene">
        {(id) => (
          <select id={id} value={p.startSceneId} disabled={locked()} onChange={(e) => store.edit((d) => void (d.startSceneId = e.target.value))}>
            {p.scenes.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      <p className="field-hint">Select something in Assets or on the scene to edit it.</p>
    </>
  );
}

function DeleteButton({ kind, id }: { kind: Parameters<typeof removeAsset>[0]; id: string }) {
  return (
    <button type="button" className="danger" disabled={locked()} onClick={() => removeAsset(kind, id)}>
      Delete
    </button>
  );
}

function editObject(p: Project, id: string, fn: (o: Draft<GameObject>) => void, key?: string) {
  void p;
  store.edit((d) => {
    const o = d.objects.find((x) => x.id === id);
    if (o) fn(o);
  }, key);
}

function ObjectProps({ id }: { id: string }) {
  const p = useStudio().project;
  const o = p.objects.find((x) => x.id === id);
  if (!o) return <p>This object no longer exists.</p>;
  return (
    <>
      <div className="props-head">
        <h3>Object</h3>
        <DeleteButton kind="object" id={o.id} />
      </div>
      <NameField kind="object" id={o.id} name={o.name} disabled={locked()} />
      <Field label="Sprite">
        {(fid) => (
          <select id={fid} value={o.spriteId ?? ''} disabled={locked()} onChange={(e) => editObject(p, o.id, (d) => void (d.spriteId = e.target.value || null))}>
            <option value="">(none: invisible, no collisions)</option>
            {p.sprites.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} ({x.width}×{x.height})
              </option>
            ))}
          </select>
        )}
      </Field>
      <h3>Custom properties</h3>
      <p className="field-hint">Read and set them in BASIC as SELF.NAME (or SELF.NAME$ for text).</p>
      <table className="prop-table">
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Type</th>
            <th scope="col">Start value</th>
            <th scope="col">
              <span className="sr-only">Remove</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {o.props.map((pr, i) => (
            <tr key={i}>
              <td>
                <input
                  aria-label="Property name"
                  className="mono"
                  value={pr.name}
                  disabled={locked()}
                  onChange={(e) => editObject(p, o.id, (d) => void (d.props[i]!.name = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16)), `prop${i}`)}
                />
              </td>
              <td>
                <select aria-label="Property type" value={pr.type} disabled={locked()} onChange={(e) => editObject(p, o.id, (d) => void (d.props[i]!.type = e.target.value as 'num' | 'str'))}>
                  <option value="num">number</option>
                  <option value="str">text ($)</option>
                </select>
              </td>
              <td>
                <input aria-label="Start value" value={pr.initial} disabled={locked()} onChange={(e) => editObject(p, o.id, (d) => void (d.props[i]!.initial = e.target.value), `propv${i}`)} />
              </td>
              <td>
                <button type="button" aria-label={`Remove property ${pr.name}`} disabled={locked()} onClick={() => editObject(p, o.id, (d) => void d.props.splice(i, 1))}>
                  ✕
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button
        type="button"
        disabled={locked()}
        onClick={() => editObject(p, o.id, (d) => void d.props.push({ name: `P${d.props.length + 1}`, type: 'num', initial: '0' }))}
      >
        + Add property
      </button>
      <EventsEditor object={o} />
    </>
  );
}

function InstanceProps({ sceneId, id }: { sceneId: string; id: string }) {
  const p = useStudio().project;
  const scene = p.scenes.find((x) => x.id === sceneId);
  const inst = scene?.instances.find((x) => x.id === id);
  const o = p.objects.find((x) => x.id === inst?.objectId);
  if (!scene || !inst || !o) return <p>This instance no longer exists.</p>;
  const edit = (fn: (d: Draft<Project['scenes'][number]['instances'][number]>) => void, key?: string) =>
    store.edit((d) => {
      const i = d.scenes.find((x) => x.id === sceneId)?.instances.find((x) => x.id === id);
      if (i) fn(i);
    }, key);
  return (
    <>
      <div className="props-head">
        <h3>
          Instance of <button type="button" className="link" onClick={() => store.select({ kind: 'object', id: o.id })}>{o.name}</button>
        </h3>
        <button type="button" className="danger" disabled={locked()} onClick={() => store.edit((d) => {
          const sc = d.scenes.find((x) => x.id === sceneId);
          if (sc) sc.instances = sc.instances.filter((x) => x.id !== id);
        })}>
          Remove
        </button>
      </div>
      <div className="row2">
        <NumberField label="X" value={inst.x} disabled={locked()} onChange={(v) => edit((d) => void (d.x = v), `ix${id}`)} />
        <NumberField label="Y" value={inst.y} disabled={locked()} onChange={(v) => edit((d) => void (d.y = v), `iy${id}`)} />
      </div>
      {o.props.length > 0 && <h3>Property values</h3>}
      {o.props.map((pr) => (
        <TextField
          key={pr.name}
          label={`${pr.name}${pr.type === 'str' ? '$' : ''} (default ${pr.initial || '""'})`}
          value={inst.overrides[pr.name] ?? pr.initial}
          disabled={locked()}
          onChange={(v) =>
            edit((d) => {
              if (v === pr.initial) delete d.overrides[pr.name];
              else d.overrides[pr.name] = v;
            }, `io${id}${pr.name}`)
          }
        />
      ))}
    </>
  );
}

function SceneProps({ id }: { id: string }) {
  const p = useStudio().project;
  const sc = p.scenes.find((x) => x.id === id);
  if (!sc) return <p>This scene no longer exists.</p>;
  return (
    <>
      <div className="props-head">
        <h3>Scene</h3>
        <DeleteButton kind="scene" id={sc.id} />
      </div>
      <NameField kind="scene" id={sc.id} name={sc.name} disabled={locked()} />
      <ColorField label="Background colour" value={sc.background} disabled={locked()} onChange={(c) => store.edit((d) => void (d.scenes.find((x) => x.id === id)!.background = c))} />
      <p className="field-hint">
        {sc.width}×{sc.height} pixels, {sc.instances.length} placed.
      </p>
      <button type="button" disabled={locked() || p.startSceneId === sc.id} onClick={() => store.edit((d) => void (d.startSceneId = sc.id))}>
        {p.startSceneId === sc.id ? 'This is the start scene' : 'Make this the start scene'}
      </button>
    </>
  );
}

function SpriteProps({ id }: { id: string }) {
  const p = useStudio().project;
  const sp = p.sprites.find((x) => x.id === id);
  if (!sp) return <p>This sprite no longer exists.</p>;
  return (
    <>
      <div className="props-head">
        <h3>Sprite</h3>
        <DeleteButton kind="sprite" id={sp.id} />
      </div>
      <NameField kind="sprite" id={sp.id} name={sp.name} disabled={locked()} />
      <SpriteEditor sprite={sp} disabled={locked()} />
    </>
  );
}

function SoundProps({ id }: { id: string }) {
  const p = useStudio().project;
  const snd = p.sounds.find((x) => x.id === id);
  const [error, setError] = useState<string | null>(null);
  if (!snd) return <p>This sound no longer exists.</p>;
  const test = () => {
    try {
      studioSound.stop();
      for (const n of parsePlay(snd.play, newPlayState())) {
        if (n.freq === 0) studioSound.rest(n.seconds);
        else studioSound.tone(n.freq, n.seconds);
      }
      setError(null);
    } catch (e) {
      setError(`This PLAY string has an error: ${(e as Error).message}`);
    }
  };
  return (
    <>
      <div className="props-head">
        <h3>Sound</h3>
        <DeleteButton kind="sound" id={snd.id} />
      </div>
      <NameField kind="sound" id={snd.id} name={snd.name} disabled={locked()} />
      <Field label="PLAY string" error={error} hint="GW-BASIC music: notes A-G, O octave, L length, T tempo, P pause, < >">
        {(fid) => (
          <textarea
            id={fid}
            className="mono"
            rows={3}
            spellCheck={false}
            value={snd.play}
            disabled={locked()}
            onChange={(e) => store.edit((d) => void (d.sounds.find((x) => x.id === id)!.play = e.target.value), `play${id}`)}
          />
        )}
      </Field>
      <button type="button" onClick={test}>
        ♪ Test
      </button>
      <p className="field-hint">
        Use it with the Play sound action, or SOUNDFX "{snd.name.toUpperCase()}" in BASIC.
      </p>
    </>
  );
}

function GlobalProps({ id }: { id: string }) {
  const p = useStudio().project;
  const g = p.globals.find((x) => x.id === id);
  if (!g) return <p>This variable no longer exists.</p>;
  return (
    <>
      <div className="props-head">
        <h3>Global variable</h3>
        <DeleteButton kind="global" id={g.id} />
      </div>
      <NameField kind="global" id={g.id} name={g.name} disabled={locked()} />
      <Field label="Type" hint={g.type === 'str' ? `Use it in BASIC as ${g.name.toUpperCase()}$` : `Use it in BASIC as ${g.name.toUpperCase()}`}>
        {(fid) => (
          <select id={fid} value={g.type} disabled={locked()} onChange={(e) => store.edit((d) => void (d.globals.find((x) => x.id === id)!.type = e.target.value as 'num' | 'str'))}>
            <option value="num">number</option>
            <option value="str">text ($)</option>
          </select>
        )}
      </Field>
      <TextField label="Value at Play" value={g.initial} disabled={locked()} onChange={(v) => store.edit((d) => void (d.globals.find((x) => x.id === id)!.initial = v), `gv${id}`)} />
    </>
  );
}
