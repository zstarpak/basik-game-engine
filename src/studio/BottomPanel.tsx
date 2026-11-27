/** Bottom panel: a GW-BASIC console that works on the running game, the problem list, and variables. */
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { BasicSession, type Value } from '../basic';
import { formatNumber } from '../basic/format';
import { projectProblems } from './problems';
import { store, useStudio } from './store';

const show = (v: Value) => (v.t === 'str' ? `"${v.s}"` : formatNumber(v));

export function BottomPanel() {
  const s = useStudio();
  const problems = projectProblems(s.project);
  const count = problems.length + (s.runtime?.problem ? 1 : 0);
  const tabs: { id: typeof s.bottomTab; label: string }[] = [
    { id: 'console', label: 'Console' },
    { id: 'problems', label: `Problems${count ? ` (${count})` : ''}` },
    { id: 'variables', label: 'Variables' },
  ];
  return (
    <section className="panel bottom" aria-label="Console, problems and variables">
      <div className="tabs" role="tablist" aria-label="Bottom panel">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={s.bottomTab === t.id}
            aria-controls={`tabpanel-${t.id}`}
            className={s.bottomTab === t.id ? 'on' : undefined}
            onClick={() => store.set({ bottomTab: t.id })}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="tab-body" role="tabpanel" id={`tabpanel-${s.bottomTab}`} aria-labelledby={`tab-${s.bottomTab}`}>
        {s.bottomTab === 'console' && <ConsoleTab />}
        {s.bottomTab === 'problems' && <ProblemsTab />}
        {s.bottomTab === 'variables' && <VariablesTab />}
      </div>
    </section>
  );
}

function ConsoleTab() {
  const s = useStudio();
  const [log, setLog] = useState<string>('');
  const [line, setLine] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [hIndex, setHIndex] = useState(-1);
  const logRef = useRef<HTMLPreElement>(null);
  const runtime = s.runtime;

  // A console session bound to the running game (variables, objects), or a plain one.
  const session = useMemo(() => {
    const onPrint = (t: string) => setLog((l) => (l + t.replace(/\f/g, '')).slice(-20000));
    return runtime ? runtime.consoleSession(onPrint) : new BasicSession({ onPrint });
  }, [runtime]);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [log]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const text = line.trim();
    if (!text) return;
    setLog((l) => `${l}> ${text}\n`);
    setHistory((h) => [...h, text].slice(-50));
    setHIndex(-1);
    setLine('');
    const r = session.enter(text);
    if (r.kind === 'error') setLog((l) => `${l}${r.message}\n`);
    if (r.kind !== 'started') return;
    // SELF. means the instance selected on the scene (if the game has it).
    const placed = store.state.selection?.kind === 'instance' ? store.state.selection.id : null;
    const go = () => session.runToCompletion(200_000, 10_000);
    const result = runtime ? runtime.withConsoleSelf(placed, go) : go();
    if (result.status === 'running' || result.status === 'yield') {
      session.break();
      session.step(1);
      setLog((l) => `${l}(stopped: the console runs one statement line at a time and cannot wait for input)\n`);
    }
  };

  return (
    <div className="console-tab">
      <pre ref={logRef} className="console-log" aria-live="polite">
        {log || (runtime ? 'The game is running. Try PRINT SCORE, PLAYER.X = 100 or SPAWN "GHOST", 50, 50. SELF. is the instance selected on the scene.\n' : 'GW-BASIC direct mode. Press Play to use it on the running game.\n')}
      </pre>
      <form onSubmit={submit} className="console-input">
        <label htmlFor="console-line" className="prompt">
          Ok&gt;
        </label>
        <input
          id="console-line"
          value={line}
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => setLine(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp' && history.length) {
              const i = hIndex < 0 ? history.length - 1 : Math.max(0, hIndex - 1);
              setHIndex(i);
              setLine(history[i]!);
              e.preventDefault();
            } else if (e.key === 'ArrowDown' && hIndex >= 0) {
              const i = hIndex + 1;
              setHIndex(i >= history.length ? -1 : i);
              setLine(i >= history.length ? '' : history[i]!);
              e.preventDefault();
            }
          }}
        />
        <button type="submit">Run</button>
        <button type="button" onClick={() => setLog('')}>
          Clear
        </button>
      </form>
    </div>
  );
}

function ProblemsTab() {
  const s = useStudio();
  const list = projectProblems(s.project);
  const rp = s.runtime?.problem;
  const go = (objectId: string, eventId: string) => {
    store.select({ kind: 'object', id: objectId });
    store.set({ openEventId: eventId });
  };
  if (list.length === 0 && !rp) return <p className="empty">No problems. Every event's BASIC parses.</p>;
  return (
    <ul className="problem-list">
      {rp && (
        <li>
          <button type="button" className="problem runtime" onClick={() => go(rp.objectId, rp.eventId)}>
            ⛔ {rp.message}
            {rp.actionIndex >= 0 ? ` (action ${rp.actionIndex + 1})` : ''} · instance {rp.instanceId}
          </button>
        </li>
      )}
      {list.map((x, i) => (
        <li key={i}>
          <button type="button" className="problem" onClick={() => go(x.objectId, x.eventId)}>
            ⚠ {x.where}: {x.message}
            {x.line ? ` in ${x.line}` : ''}
            {x.actionIndex >= 0 ? ` (action ${x.actionIndex + 1})` : ''}
          </button>
        </li>
      ))}
    </ul>
  );
}

function VariablesTab() {
  const s = useStudio();
  const [, setTick] = useState(0);
  const rt = s.runtime;
  useEffect(() => {
    if (!rt) return;
    const t = setInterval(() => setTick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [rt]);

  if (!rt) {
    return (
      <div className="vars">
        <p className="field-hint">Values at Play. Press Play to watch them change.</p>
        <table>
          <tbody>
            {s.project.globals.map((g) => (
              <tr key={g.id}>
                <th scope="row">{g.name.toUpperCase() + (g.type === 'str' ? '$' : '')}</th>
                <td>{g.type === 'str' ? `"${g.initial}"` : g.initial}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  const globals = [...rt.vars.scalars()].sort(([a], [b]) => a.localeCompare(b));
  const live = rt.live();
  return (
    <div className="vars two">
      <table aria-label="Global variables">
        <caption>Variables (frame {rt.frame})</caption>
        <tbody>
          {globals.map(([k, v]) => (
            <tr key={k}>
              <th scope="row">{k.replace(/!$/, '')}</th>
              <td>{show(v)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <table aria-label="Instances">
        <caption>Instances ({live.length})</caption>
        <thead>
          <tr>
            <th scope="col">ID</th>
            <th scope="col">Object</th>
            <th scope="col">X, Y</th>
            <th scope="col">Properties</th>
          </tr>
        </thead>
        <tbody>
          {live.slice(0, 60).map((i) => (
            <tr key={i.id}>
              <td>{i.id}</td>
              <td>{i.object.name}</td>
              <td>
                {Math.round(i.x)}, {Math.round(i.y)}
              </td>
              <td className="mono">{[...i.props].map(([k, v]) => `${k}=${show(v)}`).join('  ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
