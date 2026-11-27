/**
 * The Basik Project: plain JSON data describing a game. Every edit in the studio
 * produces a new Project; the runtime plays a deep copy of one.
 */
export const PROJECT_FORMAT = 1;

export type VarType = 'num' | 'str';

export interface GlobalVar {
  readonly id: string;
  readonly name: string;
  readonly type: VarType;
  /** Initial value as text (a number, or the string contents). */
  readonly initial: string;
}

export interface Sprite {
  readonly id: string;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  /** One string of width*height characters per frame: 0-9 A-F (EGA colours) or "." (transparent). */
  readonly frames: readonly string[];
}

export interface Sound {
  readonly id: string;
  readonly name: string;
  /** A GW-BASIC PLAY string. */
  readonly play: string;
}

export interface PropDef {
  readonly name: string;
  readonly type: VarType;
  readonly initial: string;
}

export type EventType =
  | 'create' | 'tick' | 'keyDown' | 'keyPressed' | 'click' | 'collision' | 'timer' | 'outOfScreen' | 'destroy' | 'sceneStart';

export type Action =
  | { readonly id: string; readonly k: 'move'; readonly dx: string; readonly dy: string }
  | { readonly id: string; readonly k: 'setPos'; readonly x: string; readonly y: string }
  | { readonly id: string; readonly k: 'setVar'; readonly target: string; readonly value: string }
  | { readonly id: string; readonly k: 'changeVar'; readonly target: string; readonly by: string }
  | { readonly id: string; readonly k: 'if'; readonly cond: string }
  | { readonly id: string; readonly k: 'endIf' }
  | { readonly id: string; readonly k: 'playSound'; readonly soundId: string }
  | { readonly id: string; readonly k: 'spawn'; readonly objectId: string; readonly x: string; readonly y: string }
  | { readonly id: string; readonly k: 'destroy' }
  | { readonly id: string; readonly k: 'goScene'; readonly sceneId: string }
  | { readonly id: string; readonly k: 'say'; readonly text: string; readonly seconds: string }
  | { readonly id: string; readonly k: 'wait'; readonly seconds: string }
  | { readonly id: string; readonly k: 'basic'; readonly code: string };

export type ActionKind = Action['k'];

export interface GameEvent {
  readonly id: string;
  readonly type: EventType;
  /** Key name (keyDown/keyPressed), object id (collision), seconds (timer), else "". */
  readonly param: string;
  readonly actions: readonly Action[];
}

export interface GameObject {
  readonly id: string;
  readonly name: string;
  readonly spriteId: string | null;
  readonly solid: boolean;
  readonly props: readonly PropDef[];
  readonly events: readonly GameEvent[];
}

export interface Placed {
  readonly id: string;
  readonly objectId: string;
  readonly x: number;
  readonly y: number;
  /** Custom property values that differ from the object's defaults. */
  readonly overrides: Readonly<Record<string, string>>;
}

export interface Scene {
  readonly id: string;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  /** EGA colour 0-15. */
  readonly background: number;
  readonly instances: readonly Placed[];
}

export interface Project {
  readonly format: typeof PROJECT_FORMAT;
  readonly title: string;
  readonly settings: { readonly screen: 7 | 8 | 9; readonly fps: number };
  readonly globals: readonly GlobalVar[];
  readonly sprites: readonly Sprite[];
  readonly sounds: readonly Sound[];
  readonly objects: readonly GameObject[];
  readonly scenes: readonly Scene[];
  readonly startSceneId: string;
}

export type AssetKind = 'scene' | 'object' | 'sprite' | 'sound' | 'global';

export const EVENT_LABELS: Readonly<Record<EventType, string>> = {
  create: 'Create',
  tick: 'Tick (every frame)',
  keyDown: 'Key down (held)',
  keyPressed: 'Key pressed',
  click: 'Click',
  collision: 'Collision with',
  timer: 'Timer (every n seconds)',
  outOfScreen: 'Out of screen',
  destroy: 'Destroy',
  sceneStart: 'Scene start',
};

export const ACTION_LABELS: Readonly<Record<ActionKind, string>> = {
  move: 'Move by',
  setPos: 'Set position',
  setVar: 'Set variable',
  changeVar: 'Change variable by',
  if: 'If',
  endIf: 'End If',
  playSound: 'Play sound',
  spawn: 'Spawn object',
  destroy: 'Destroy self',
  goScene: 'Go to scene',
  say: 'Show text',
  wait: 'Wait',
  basic: 'Run BASIC',
};

/** Keys the Key events and KEYDOWN/KEYHIT understand. */
export const KEY_NAMES: readonly string[] = [
  'LEFT', 'RIGHT', 'UP', 'DOWN', 'SPACE', 'ENTER', 'ESC', 'TAB',
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split(''),
];

// ------------------------------------------------------------------ ids and names

let idCounter = 0;
/** A short id, unique within this page and very unlikely to clash across saved projects. */
export function newId(prefix: string): string {
  idCounter = (idCounter + 1) % 1e6;
  return `${prefix}${Date.now().toString(36)}${idCounter.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

const NAME_RE = /^[A-Za-z][A-Za-z0-9]{0,15}$/;

export function isValidName(name: string): boolean {
  return NAME_RE.test(name);
}

export function assetsOf(p: Project, kind: AssetKind): readonly { readonly id: string; readonly name: string }[] {
  switch (kind) {
    case 'scene':
      return p.scenes;
    case 'object':
      return p.objects;
    case 'sprite':
      return p.sprites;
    case 'sound':
      return p.sounds;
    case 'global':
      return p.globals;
  }
}

/** Null when the name is fine; otherwise a message for the field. */
export function nameProblem(p: Project, kind: AssetKind, name: string, ownId: string | null): string | null {
  if (!isValidName(name)) return 'Use a letter, then letters or digits (up to 16).';
  const upper = name.toUpperCase();
  if (['SELF', 'OTHER'].includes(upper)) return `${upper} is used by the engine.`;
  const clash = assetsOf(p, kind).find((a) => a.id !== ownId && a.name.toUpperCase() === upper);
  return clash ? 'That name is already used.' : null;
}

/** A free name such as "Ghost2" based on `base`. */
export function uniqueName(p: Project, kind: AssetKind, base: string): string {
  const clean = base.replace(/[^A-Za-z0-9]/g, '').replace(/^[^A-Za-z]+/, '').slice(0, 14) || kind.toUpperCase();
  const taken = new Set(['SELF', 'OTHER', ...assetsOf(p, kind).map((a) => a.name.toUpperCase())]);
  if (!taken.has(clean.toUpperCase())) return clean;
  for (let i = 2; ; i++) {
    const n = `${clean.slice(0, 16 - String(i).length)}${i}`;
    if (!taken.has(n.toUpperCase())) return n;
  }
}

// ------------------------------------------------------------------ usages

export interface Usage {
  readonly where: string;
}

/** Every place that refers to an asset, for the "delete?" prompt. */
export function findUsages(p: Project, kind: AssetKind, id: string): Usage[] {
  const out: Usage[] = [];
  const objName = (oid: string) => p.objects.find((o) => o.id === oid)?.name ?? '?';
  for (const o of p.objects) {
    if (kind === 'sprite' && o.spriteId === id) out.push({ where: `object ${o.name} (sprite)` });
    for (const e of o.events) {
      const ev = `${o.name} › ${EVENT_LABELS[e.type]}`;
      if (kind === 'object' && e.type === 'collision' && e.param === id) out.push({ where: `${ev} ${objName(id)}` });
      for (const a of e.actions) {
        if (kind === 'sound' && a.k === 'playSound' && a.soundId === id) out.push({ where: `${ev} (Play sound)` });
        if (kind === 'object' && a.k === 'spawn' && a.objectId === id) out.push({ where: `${ev} (Spawn)` });
        if (kind === 'scene' && a.k === 'goScene' && a.sceneId === id) out.push({ where: `${ev} (Go to scene)` });
      }
    }
  }
  if (kind === 'object') {
    for (const s of p.scenes) {
      const n = s.instances.filter((i) => i.objectId === id).length;
      if (n > 0) out.push({ where: `scene ${s.name} (${n} placed)` });
    }
  }
  if (kind === 'scene' && p.startSceneId === id) out.push({ where: 'the start scene setting' });
  return out;
}

/** Remove an asset and everything that refers to it. */
export function deleteAsset(p: Project, kind: AssetKind, id: string): Project {
  const cleanActions = (actions: readonly Action[]) =>
    actions.filter(
      (a) =>
        !(kind === 'sound' && a.k === 'playSound' && a.soundId === id) &&
        !(kind === 'object' && a.k === 'spawn' && a.objectId === id) &&
        !(kind === 'scene' && a.k === 'goScene' && a.sceneId === id),
    );
  const objects = p.objects
    .filter((o) => !(kind === 'object' && o.id === id))
    .map((o) => ({
      ...o,
      spriteId: kind === 'sprite' && o.spriteId === id ? null : o.spriteId,
      events: o.events
        .filter((e) => !(kind === 'object' && e.type === 'collision' && e.param === id))
        .map((e) => ({ ...e, actions: cleanActions(e.actions) })),
    }));
  const scenes = p.scenes
    .filter((s) => !(kind === 'scene' && s.id === id))
    .map((s) => ({ ...s, instances: kind === 'object' ? s.instances.filter((i) => i.objectId !== id) : s.instances }));
  return {
    ...p,
    objects,
    scenes,
    sprites: kind === 'sprite' ? p.sprites.filter((s) => s.id !== id) : p.sprites,
    sounds: kind === 'sound' ? p.sounds.filter((s) => s.id !== id) : p.sounds,
    globals: kind === 'global' ? p.globals.filter((g) => g.id !== id) : p.globals,
    startSceneId: kind === 'scene' && p.startSceneId === id ? (scenes[0]?.id ?? '') : p.startSceneId,
  };
}

// ------------------------------------------------------------------ files

export function projectToJson(p: Project): string {
  return JSON.stringify(p, null, 2);
}

/** Parse a .basik.json file; throws an Error with a readable message when it is not a Basik project. */
export function projectFromJson(text: string): Project {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  const p = data as Partial<Project>;
  if (!p || typeof p !== 'object' || !Array.isArray(p.scenes) || !Array.isArray(p.objects)) {
    throw new Error('This file is not a Basik project.');
  }
  if (p.format !== PROJECT_FORMAT) throw new Error(`This project uses format ${String(p.format)}; this Basik reads format ${PROJECT_FORMAT}.`);
  if (p.scenes.length === 0) throw new Error('This project has no scenes.');
  return {
    format: PROJECT_FORMAT,
    title: String(p.title ?? 'Untitled'),
    settings: { screen: p.settings?.screen ?? 7, fps: p.settings?.fps ?? 30 },
    globals: p.globals ?? [],
    sprites: p.sprites ?? [],
    sounds: p.sounds ?? [],
    objects: p.objects,
    scenes: p.scenes,
    startSceneId: p.scenes.some((s) => s.id === p.startSceneId) ? p.startSceneId! : p.scenes[0]!.id,
  };
}
