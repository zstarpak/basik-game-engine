/**
 * The Basik engine statements and functions that game BASIC can use, as interpreter
 * extensions. With no runtime (in the editor) they only provide names and docs.
 */
import { BasicError, type ExtensionDef, type Value } from '../basic';

export interface EngineHost {
  spawn(objectName: string, x: number, y: number): void;
  destroy(id: number | null): void;
  goScene(sceneName: string): void;
  soundFx(soundName: string): void;
  say(text: string, seconds: number): void;
  /** DELAY: returns true while the current event should keep waiting. */
  delay(seconds: number, resumed: boolean): boolean;
  camera(x: number, y: number): void;
  keyDown(key: string): boolean;
  keyHit(key: string): boolean;
  count(objectName: string): number;
  nearest(objectName: string): number;
  dist(a: number, b: number): number;
  mouseX(): number;
  mouseY(): number;
  fps(): number;
}

const ILLEGAL = 5;
const MISMATCH = 13;

const num = (v: Value | undefined): number => {
  if (!v || v.t === 'str') throw new BasicError(MISMATCH);
  return v.n;
};
const text = (v: Value | undefined): string => {
  if (!v || v.t !== 'str') throw new BasicError(MISMATCH);
  return v.s;
};
const n = (x: number): Value => ({ t: 'sng', n: Math.fround(x) });
const bool = (b: boolean): Value => ({ t: 'int', n: b ? -1 : 0 });

const noEngine: EngineHost = new Proxy({} as EngineHost, {
  get: () => () => {
    throw new BasicError(ILLEGAL);
  },
});

export function engineExtensions(host: EngineHost | null): ExtensionDef[] {
  const h = host ?? noEngine;
  const stmt = (name: string, doc: string, run: ExtensionDef['run']): ExtensionDef => ({ name, kind: 'statement', doc, run });
  const fn = (name: string, returns: 'num' | 'str', doc: string, run: ExtensionDef['run']): ExtensionDef => ({ name, kind: 'function', returns, doc, run });
  return [
    stmt('SPAWN', 'SPAWN object$, x, y - create an instance of an object.', (_c, a) => h.spawn(text(a[0]), num(a[1]), num(a[2]))),
    stmt('DESTROY', 'DESTROY [id] - remove this instance (or the one with that ID).', (_c, a) => h.destroy(a.length > 0 ? num(a[0]) : null)),
    stmt('GOSCENE', 'GOSCENE scene$ - go to another scene at the end of this frame.', (_c, a) => h.goScene(text(a[0]))),
    stmt('SOUNDFX', 'SOUNDFX sound$ - play one of the project sounds.', (_c, a) => h.soundFx(text(a[0]))),
    stmt('SAY', 'SAY text$ [, seconds] - show text above this instance.', (_c, a) => h.say(a[0]?.t === 'str' ? a[0].s : String(num(a[0])), a.length > 1 ? num(a[1]) : 2)),
    stmt('WAITFRAME', 'WAITFRAME - continue this event in the next frame.', (c) => (c.resumed ? undefined : { yield: 'frame' })),
    stmt('DELAY', 'DELAY seconds - wait, without stopping the rest of the game.', (c, a) => (h.delay(num(a[0]), c.resumed) ? { yield: 'frame' } : undefined)),
    stmt('CAMERA', 'CAMERA x, y - scroll the sprites so (x, y) is the top-left corner.', (_c, a) => h.camera(num(a[0]), num(a[1]))),
    fn('KEYDOWN', 'num', 'KEYDOWN(key$) - true (-1) while the key is held: "LEFT", "SPACE", "A" ...', (_c, a) => bool(h.keyDown(text(a[0]).toUpperCase()))),
    fn('KEYHIT', 'num', 'KEYHIT(key$) - true (-1) in the frame the key went down.', (_c, a) => bool(h.keyHit(text(a[0]).toUpperCase()))),
    fn('COUNT', 'num', 'COUNT(object$) - how many instances of the object exist.', (_c, a) => n(h.count(text(a[0])))),
    fn('NEAREST', 'num', 'NEAREST(object$) - the ID of the nearest instance of the object, or 0.', (_c, a) => n(h.nearest(text(a[0])))),
    fn('DIST', 'num', 'DIST(id1, id2) - distance in pixels between the centres of two instances.', (_c, a) => n(h.dist(num(a[0]), num(a[1])))),
    fn('MOUSEX', 'num', 'MOUSEX - mouse x on the game screen.', () => n(h.mouseX())),
    fn('MOUSEY', 'num', 'MOUSEY - mouse y on the game screen.', () => n(h.mouseY())),
    fn('FPS', 'num', 'FPS - frames per second of the game.', () => n(h.fps())),
  ];
}

/** The engine words for the Code Editor (highlighting, completion, lint). */
export const ENGINE_EXTENSIONS: readonly ExtensionDef[] = engineExtensions(null);
