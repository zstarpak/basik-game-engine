/**
 * Keeps the studio's current project saved: a debounced write to the project Library
 * (IndexedDB) plus a synchronous localStorage copy for a fast start. Also the Library
 * commands the Projects dialog uses.
 */
import { projectToJson, type Project } from '../game/project';
import { starterProject } from '../game/starter';
import { stop } from '../studio/play';
import { CACHE_KEY, store } from '../studio/store';
import { IdbBackend, MemoryBackend, ProjectLibrary, type ProjectRecord } from './library';

const CURRENT_KEY = 'basik:current';
const DEBOUNCE_MS = 500;

let library = new ProjectLibrary(new MemoryBackend());
let timer: ReturnType<typeof setTimeout> | null = null;
let pending: { id: string; project: Project } | null = null;
let started: Promise<void> | null = null;

function writeCache(project: Project): void {
  try {
    localStorage.setItem(CACHE_KEY, projectToJson(project));
  } catch {
    // Full or disabled; the Library (or Download) still works.
  }
}

async function flush(): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = null;
  const job = pending;
  pending = null;
  if (!job) return;
  writeCache(job.project);
  try {
    await library.save(job.id, job.project);
  } catch {
    // A failed background save is retried on the next change.
  }
  if (store.state.projectId === job.id) store.set({ savedAt: Date.now() });
}

function schedule(): void {
  const { projectId, project } = store.state;
  if (!projectId) return;
  pending = { id: projectId, project };
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void flush(), DEBOUNCE_MS);
}

/** Open the Library and start saving. Safe to call more than once. */
export function startPersistence(): Promise<void> {
  started ??= (async () => {
    let available = true;
    try {
      library = new ProjectLibrary(await IdbBackend.open());
    } catch {
      available = false;
    }
    let id = localStorage.getItem(CURRENT_KEY);
    if (!id || !(await library.load(id).catch(() => undefined))) {
      // First run, or migrating the old single-project autosave.
      id = await library.create(store.state.project);
      localStorage.setItem(CURRENT_KEY, id);
    }
    store.set({ projectId: id, library: available ? 'ok' : 'unavailable', savedAt: Date.now() });
    let last = store.state.project;
    store.subscribe(() => {
      if (store.state.project !== last) {
        last = store.state.project;
        schedule();
      }
    });
  })();
  return started;
}

export async function listProjects(): Promise<ProjectRecord[]> {
  await flush();
  return library.list();
}

export async function openProject(id: string): Promise<void> {
  await flush();
  const p = await library.load(id);
  if (!p) return;
  stop();
  localStorage.setItem(CURRENT_KEY, id);
  writeCache(p);
  store.load(p, id);
}

/** Add a project to the Library and open it. */
export async function addProject(p: Project): Promise<void> {
  await flush();
  const id = await library.create(p);
  await openProject(id);
}

export async function duplicateProject(id: string): Promise<void> {
  await flush();
  await library.duplicate(id);
}

export async function deleteProject(id: string): Promise<void> {
  await flush();
  await library.remove(id);
  if (store.state.projectId !== id) return;
  const rest = await library.list();
  if (rest[0]) await openProject(rest[0].id);
  else await addProject(starterProject());
}
