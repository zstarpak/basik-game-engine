/** Small builders for test projects. */
import type { Action, GameEvent, GameObject, Project, Scene, Sprite } from '../../src/game/project';
import { PROJECT_FORMAT } from '../../src/game/project';

let n = 0;
export const tid = (p: string) => `${p}${++n}`;

export const box = (name: string, size = 8, color = 'F'): Sprite => ({
  id: `sp-${name}`,
  name,
  width: size,
  height: size,
  frames: [color.repeat(size * size)],
});

export const event = (type: GameEvent['type'], param: string, ...actions: Action[]): GameEvent => ({ id: tid('e'), type, param, actions });
export const basic = (code: string): Action => ({ id: tid('a'), k: 'basic', code });

export function object(name: string, events: GameEvent[], opts: Partial<GameObject> = {}): GameObject {
  return { id: `o-${name}`, name, spriteId: `sp-${name}`, solid: false, props: [], events, ...opts };
}

export function project(objects: GameObject[], placed: [string, number, number][], extra: Partial<Project> = {}): Project {
  const scene: Scene = {
    id: 'sc-main',
    name: 'Main',
    width: 320,
    height: 200,
    background: 1,
    instances: placed.map(([name, x, y]) => ({ id: tid('i'), objectId: `o-${name}`, x, y, overrides: {} })),
  };
  return {
    format: PROJECT_FORMAT,
    title: 'Test',
    settings: { screen: 7, fps: 30 },
    globals: [{ id: 'g1', name: 'SCORE', type: 'num', initial: '0' }, { id: 'g2', name: 'T', type: 'num', initial: '0' }],
    sprites: objects.map((o) => box(o.name)),
    sounds: [{ id: 'snd-ding', name: 'Ding', play: 'L16 C' }],
    objects,
    scenes: [scene],
    startSceneId: scene.id,
    ...extra,
  };
}
