/** The Projects dialog: every game saved in this browser, plus new, import, duplicate and delete. */
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { projectFromJson } from '../game/project';
import { blankProject, starterProject } from '../game/starter';
import type { ProjectRecord } from '../storage/library';
import { addProject, deleteProject, duplicateProject, listProjects, openProject } from '../storage/persist';
import { store, useStudio } from './store';

const when = (t: number) => new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const kb = (chars: number) => `${Math.max(1, Math.round(chars / 1024))} KB`;

export function ProjectsDialog() {
  const s = useStudio();
  const dialog = useRef<HTMLDialogElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [records, setRecords] = useState<ProjectRecord[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => setRecords(await listProjects()), []);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (s.projectsOpen && !d.open) {
      d.showModal();
      setMessage(null);
      void refresh();
    } else if (!s.projectsOpen && d.open) d.close();
  }, [s.projectsOpen, refresh]);

  const close = () => store.set({ projectsOpen: false });
  const run = async (fn: () => Promise<void>, closeAfter: boolean) => {
    try {
      await fn();
      if (closeAfter) close();
      else await refresh();
    } catch (e) {
      setMessage((e as Error).message);
    }
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const p = projectFromJson(await f.text());
      await run(() => addProject(p), true);
    } catch (err) {
      setMessage((err as Error).message);
    }
  };

  return (
    <dialog ref={dialog} className="projects-dialog" aria-labelledby="projects-title" onClose={close}>
      <div className="dialog-head">
        <h2 id="projects-title">Projects</h2>
        <button type="button" onClick={close} aria-label="Close">
          ✕
        </button>
      </div>
      {s.library === 'unavailable' && (
        <p className="locked">This browser does not allow IndexedDB here (a private window?). Only the open project is kept; download it to be safe.</p>
      )}
      <div className="dialog-actions">
        <button type="button" onClick={() => run(() => addProject(starterProject()), true)}>
          + Example game
        </button>
        <button type="button" onClick={() => run(() => addProject(blankProject()), true)}>
          + Blank game
        </button>
        <button type="button" onClick={() => file.current?.click()}>
          Import .basik.json…
        </button>
        <input ref={file} type="file" accept=".json,.basik.json,application/json" hidden onChange={onFile} />
      </div>
      {message && (
        <p className="field-error" role="alert">
          {message}
        </p>
      )}
      <table className="projects-table">
        <thead>
          <tr>
            <th scope="col">Game</th>
            <th scope="col">Last change</th>
            <th scope="col">Size</th>
            <th scope="col">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {records.map((r) => {
            const current = r.id === s.projectId;
            return (
              <tr key={r.id} className={current ? 'current' : undefined}>
                <td>
                  {r.title}
                  {current && <span className="badge"> open</span>}
                </td>
                <td>{when(r.updated)}</td>
                <td>{kb(r.size)}</td>
                <td className="row-actions">
                  <button type="button" disabled={current} onClick={() => run(() => openProject(r.id), true)}>
                    Open
                  </button>
                  <button type="button" onClick={() => run(() => duplicateProject(r.id), false)}>
                    Duplicate
                  </button>
                  <button
                    type="button"
                    className="danger"
                    onClick={() => {
                      if (window.confirm(`Delete "${r.title}" from this browser? This cannot be undone.`)) void run(() => deleteProject(r.id), false);
                    }}
                  >
                    Delete
                  </button>
                </td>
              </tr>
            );
          })}
          {records.length === 0 && (
            <tr>
              <td colSpan={4} className="empty">
                No saved projects yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </dialog>
  );
}
