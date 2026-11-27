/**
 * Studio state: the Project with undo/redo, the selection, and the play session.
 * A tiny external store read with useSyncExternalStore; no state library needed.
 * Saving is done by storage/persist.ts, which watches this store.
 */
import { useSyncExternalStore } from 'react';
import type { GameRuntime } from '../game/runtime';
import { projectFromJson, type AssetKind, type Project } from '../game/project';
import { starterProject } from '../game/starter';

export type Selection =
  | { readonly kind: AssetKind; readonly id: string }
  | { readonly kind: 'instance'; readonly sceneId: string; readonly id: string }
  | null;

export type PlayStatus = 'edit' | 'playing' | 'paused' | 'error';

export interface StudioState {
  readonly project: Project;
  readonly selection: Selection;
  readonly openSceneId: string;
  /** The event open in the Properties panel, per object. */
  readonly openEventId: string | null;
  readonly grid: 0 | 4 | 8 | 16;
  readonly past: readonly Project[];
  readonly future: readonly Project[];
  readonly play: PlayStatus;
  readonly runtime: GameRuntime | null;
  readonly bottomTab: 'console' | 'problems' | 'variables';
  /** Library id of the current project (null until the library has opened). */
  readonly projectId: string | null;
  /** When the current project was last saved (ms), or null. */
  readonly savedAt: number | null;
  readonly library: 'loading' | 'ok' | 'unavailable';
  readonly projectsOpen: boolean;
}

/** Deep mutable copy type, for editing a cloned draft. */
export type Draft<T> = T extends readonly (infer U)[] ? Draft<U>[] : T extends object ? { -readonly [K in keyof T]: Draft<T[K]> } : T;

const HISTORY = 100;
const MERGE_MS = 1200;
/** A synchronous copy of the current project, so the studio can paint before IndexedDB answers. */
export const CACHE_KEY = 'basik:project';

function initialProject(): Project {
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(CACHE_KEY) : null;
    if (saved) return projectFromJson(saved);
  } catch {
    // A broken cache falls back to the starter project.
  }
  return starterProject();
}

class StudioStore {
  private listeners = new Set<() => void>();
  private lastMerge: { key: string; at: number } | null = null;
  state: StudioState;

  constructor() {
    const project = initialProject();
    this.state = {
      project,
      selection: null,
      openSceneId: project.startSceneId,
      openEventId: null,
      grid: 4,
      past: [],
      future: [],
      play: 'edit',
      runtime: null,
      bottomTab: 'console',
      projectId: null,
      savedAt: null,
      library: 'loading',
      projectsOpen: false,
    };
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getState = () => this.state;

  set(patch: Partial<StudioState>): void {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l();
  }

  /**
   * Change the project. Edits with the same `mergeKey` close together (typing in one field)
   * become a single undo step.
   */
  edit(fn: (draft: Draft<Project>) => void, mergeKey?: string): void {
    if (this.state.play !== 'edit') return; // the project is locked while playing
    const draft = structuredClone(this.state.project) as Draft<Project>;
    fn(draft);
    this.replace(draft as Project, mergeKey);
  }

  /** Replace the project with a new one (undoable). */
  replace(next: Project, mergeKey?: string): void {
    const now = Date.now();
    const merge = mergeKey !== undefined && this.lastMerge?.key === mergeKey && now - this.lastMerge.at < MERGE_MS;
    this.lastMerge = mergeKey !== undefined ? { key: mergeKey, at: now } : null;
    const past = merge ? this.state.past : [...this.state.past, this.state.project].slice(-HISTORY);
    this.set({ project: next, past, future: [] });
  }

  undo(): void {
    const { past, project, future } = this.state;
    const prev = past[past.length - 1];
    if (!prev || this.state.play !== 'edit') return;
    this.lastMerge = null;
    this.set({ project: prev, past: past.slice(0, -1), future: [project, ...future] });
  }

  redo(): void {
    const { past, project, future } = this.state;
    const next = future[0];
    if (!next || this.state.play !== 'edit') return;
    this.lastMerge = null;
    this.set({ project: next, past: [...past, project], future: future.slice(1) });
  }

  /** Show another project (resets history and selection). */
  load(p: Project, projectId: string | null = this.state.projectId): void {
    this.lastMerge = null;
    this.set({ project: p, projectId, past: [], future: [], selection: null, openSceneId: p.startSceneId, openEventId: null });
  }

  select(selection: Selection): void {
    const patch: { -readonly [K in keyof StudioState]?: StudioState[K] } = { selection };
    if (selection?.kind === 'scene') patch.openSceneId = selection.id;
    if (selection?.kind === 'object' && selection.id !== (this.state.selection?.kind === 'object' ? this.state.selection.id : null)) {
      patch.openEventId = this.state.project.objects.find((o) => o.id === selection.id)?.events[0]?.id ?? null;
    }
    this.set(patch);
  }
}

export const store = new StudioStore();

export function useStudio(): StudioState {
  return useSyncExternalStore(store.subscribe, store.getState);
}
