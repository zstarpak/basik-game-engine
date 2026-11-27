/** Project editing commands used by the panels and keyboard shortcuts. */
import { deleteAsset, findUsages, nameProblem, newId, uniqueName, type AssetKind, type Project } from '../game/project';
import { blankFrame } from '../game/sprites';
import { store, type Draft } from './store';

const SCREEN_SIZE: Record<7 | 8 | 9, [number, number]> = { 7: [320, 200], 8: [640, 200], 9: [640, 350] };

export function screenSize(p: Project): [number, number] {
  return SCREEN_SIZE[p.settings.screen] ?? [320, 200];
}

export const KIND_LABEL: Record<AssetKind, string> = { scene: 'scene', object: 'object', sprite: 'sprite', sound: 'sound', global: 'global variable' };

export function addAsset(kind: AssetKind): void {
  const p = store.state.project;
  const base = { scene: 'Scene', object: 'Object', sprite: 'Sprite', sound: 'Sound', global: 'VAR' }[kind];
  const name = uniqueName(p, kind, base);
  const id = newId(kind.slice(0, 2));
  const [w, h] = screenSize(p);
  store.edit((d) => {
    if (kind === 'scene') d.scenes.push({ id, name, width: w, height: h, background: 0, instances: [] });
    else if (kind === 'object') d.objects.push({ id, name, spriteId: null, solid: false, props: [], events: [] });
    else if (kind === 'sprite') d.sprites.push({ id, name, width: 16, height: 16, frames: [blankFrame(16, 16)] });
    else if (kind === 'sound') d.sounds.push({ id, name, play: 'T160 O3 L8 C E G > C' });
    else d.globals.push({ id, name, type: 'num', initial: '0' });
  });
  store.select({ kind, id });
}

function list(d: Draft<Project>, kind: AssetKind): { id: string; name: string }[] {
  return kind === 'scene' ? d.scenes : kind === 'object' ? d.objects : kind === 'sprite' ? d.sprites : kind === 'sound' ? d.sounds : d.globals;
}

/** Returns an error message, or null when renamed. */
export function renameAsset(kind: AssetKind, id: string, name: string): string | null {
  const problem = nameProblem(store.state.project, kind, name, id);
  if (problem) return problem;
  store.edit((d) => {
    const item = list(d, kind).find((x) => x.id === id);
    if (item) item.name = name;
  });
  return null;
}

export function duplicateAsset(kind: AssetKind, id: string): void {
  const p = store.state.project;
  const src = list(structuredClone(p) as Draft<Project>, kind).find((x) => x.id === id);
  if (!src) return;
  const copy = structuredClone(src) as { id: string; name: string } & Record<string, unknown>;
  copy.id = newId(kind.slice(0, 2));
  copy.name = uniqueName(p, kind, src.name);
  if (kind === 'object') {
    const o = copy as unknown as Draft<Project['objects'][number]>;
    for (const e of o.events) {
      e.id = newId('e');
      for (const a of e.actions) a.id = newId('a');
    }
  }
  if (kind === 'scene') {
    const s = copy as unknown as Draft<Project['scenes'][number]>;
    for (const i of s.instances) i.id = newId('i');
  }
  store.edit((d) => void (list(d, kind) as unknown[]).push(copy));
  store.select({ kind, id: copy.id });
}

export function removeAsset(kind: AssetKind, id: string): void {
  const p = store.state.project;
  if (kind === 'scene' && p.scenes.length <= 1) {
    window.alert('A game needs at least one scene.');
    return;
  }
  const item = list(structuredClone(p) as Draft<Project>, kind).find((x) => x.id === id);
  if (!item) return;
  const uses = findUsages(p, kind, id);
  const message = uses.length
    ? `Delete ${KIND_LABEL[kind]} ${item.name}? It is used in:\n\n${uses.map((u) => `• ${u.where}`).join('\n')}\n\nThose uses are removed too.`
    : `Delete ${KIND_LABEL[kind]} ${item.name}?`;
  if (!window.confirm(message)) return;
  store.replace(deleteAsset(p, kind, id));
  const s = store.state;
  store.set({ selection: null, openSceneId: s.project.scenes.some((x) => x.id === s.openSceneId) ? s.openSceneId : s.project.startSceneId });
}

// ------------------------------------------------------------------ instances

export function placeInstance(sceneId: string, objectId: string, x: number, y: number): void {
  const id = newId('i');
  store.edit((d) => d.scenes.find((s) => s.id === sceneId)?.instances.push({ id, objectId, x: Math.round(x), y: Math.round(y), overrides: {} }));
  store.select({ kind: 'instance', sceneId, id });
}

export function moveInstance(sceneId: string, id: string, x: number, y: number, mergeKey?: string): void {
  store.edit((d) => {
    const i = d.scenes.find((s) => s.id === sceneId)?.instances.find((x0) => x0.id === id);
    if (i) {
      i.x = Math.round(x);
      i.y = Math.round(y);
    }
  }, mergeKey);
}

export function deleteInstance(sceneId: string, id: string): void {
  store.edit((d) => {
    const s = d.scenes.find((x) => x.id === sceneId);
    if (s) s.instances = s.instances.filter((i) => i.id !== id);
  });
  store.set({ selection: null });
}

export function duplicateInstance(sceneId: string, id: string): void {
  const src = store.state.project.scenes.find((s) => s.id === sceneId)?.instances.find((i) => i.id === id);
  if (!src) return;
  const nid = newId('i');
  store.edit((d) => d.scenes.find((s) => s.id === sceneId)?.instances.push({ ...structuredClone(src), id: nid, x: src.x + 8, y: src.y + 8 }));
  store.select({ kind: 'instance', sceneId, id: nid });
}
