/** The project library: every project saved in this browser, behind an async key-value backend. */
import { newId, type Project } from '../game/project';

export interface ProjectRecord {
  readonly id: string;
  readonly title: string;
  readonly updated: number;
  /** Size of the project JSON in characters. */
  readonly size: number;
  readonly project: Project;
}

export interface KeyValueBackend {
  all(): Promise<ProjectRecord[]>;
  get(id: string): Promise<ProjectRecord | undefined>;
  put(record: ProjectRecord): Promise<void>;
  delete(id: string): Promise<void>;
}

export class MemoryBackend implements KeyValueBackend {
  private readonly map = new Map<string, ProjectRecord>();
  async all() {
    return [...this.map.values()].map((r) => structuredClone(r));
  }
  async get(id: string) {
    const r = this.map.get(id);
    return r && structuredClone(r);
  }
  async put(r: ProjectRecord) {
    this.map.set(r.id, structuredClone(r));
  }
  async delete(id: string) {
    this.map.delete(id);
  }
}

const DB = 'basik';
const STORE = 'projects';

const req = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

/** IndexedDB: database "basik", object store "projects" keyed by id. */
export class IdbBackend implements KeyValueBackend {
  private constructor(private readonly db: IDBDatabase) {}

  static async open(): Promise<IdbBackend> {
    if (typeof indexedDB === 'undefined') throw new Error('IndexedDB is not available');
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => {
      if (!open.result.objectStoreNames.contains(STORE)) open.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    return new IdbBackend(await req(open));
  }

  private store(mode: IDBTransactionMode) {
    return this.db.transaction(STORE, mode).objectStore(STORE);
  }
  all() {
    return req(this.store('readonly').getAll() as IDBRequest<ProjectRecord[]>);
  }
  get(id: string) {
    return req(this.store('readonly').get(id) as IDBRequest<ProjectRecord | undefined>);
  }
  async put(r: ProjectRecord) {
    await req(this.store('readwrite').put(r));
  }
  async delete(id: string) {
    await req(this.store('readwrite').delete(id));
  }
}

export class ProjectLibrary {
  constructor(private readonly backend: KeyValueBackend) {}

  /** Newest first. */
  async list(): Promise<ProjectRecord[]> {
    return (await this.backend.all()).sort((a, b) => b.updated - a.updated);
  }

  async load(id: string): Promise<Project | undefined> {
    return (await this.backend.get(id))?.project;
  }

  async save(id: string, project: Project, now = Date.now()): Promise<ProjectRecord> {
    const record: ProjectRecord = { id, title: project.title, updated: now, size: JSON.stringify(project).length, project };
    await this.backend.put(record);
    return record;
  }

  /** Add a project under a new id. */
  async create(project: Project): Promise<string> {
    const id = newId('p');
    await this.save(id, project);
    return id;
  }

  async duplicate(id: string): Promise<string | undefined> {
    const p = await this.load(id);
    if (!p) return undefined;
    return this.create({ ...p, title: `${p.title} copy`.slice(0, 40) });
  }

  async remove(id: string): Promise<void> {
    await this.backend.delete(id);
  }
}
