/** Game studio properties 1-5 from the game-studio design. */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { deleteAsset, isValidName, nameProblem, uniqueName, type Action, type AssetKind, type Project } from '../../src/game/project';
import { GameRuntime } from '../../src/game/runtime';
import { starterProject } from '../../src/game/starter';
import { event, object, project } from './helpers';

const KEYS = ['LEFT', 'RIGHT', 'UP', 'DOWN', 'SPACE'];
const inputs = fc.array(fc.tuple(fc.constantFrom(...KEYS), fc.boolean(), fc.integer({ min: 1, max: 6 })), { maxLength: 25 });

function play(p: Project, seq: [string, boolean, number][], seed: number, each?: (rt: GameRuntime) => void) {
  const rt = new GameRuntime(p, { seed });
  for (const [key, down, n] of seq) {
    if (down) rt.keyDownEvent(key);
    else rt.keyUpEvent(key);
    for (let i = 0; i < n; i++) {
      rt.step();
      each?.(rt);
    }
  }
  return rt;
}

const state = (rt: GameRuntime) => ({
  frame: rt.frame,
  scene: rt.scene.id,
  status: rt.status,
  instances: rt.live().map((i) => [i.id, i.object.name, i.x, i.y, i.vx, i.vy, i.frame, [...i.props]]),
  vars: [...rt.vars.scalars()],
});

describe('Property 1: Stop restores the scene', () => {
  it('playing never changes the project being edited', () => {
    fc.assert(
      fc.property(inputs, fc.integer({ min: 1, max: 1000 }), (seq, seed) => {
        const p = starterProject();
        const before = structuredClone(p);
        const rt = play(p, seq, seed);
        rt.stop();
        expect(p).toEqual(before);
      }),
      { numRuns: 40 },
    );
  });
});

describe('Property 2: deterministic replay', () => {
  it('the same seed and inputs give the same game, frame by frame', () => {
    fc.assert(
      fc.property(inputs, fc.integer({ min: 1, max: 1000 }), (seq, seed) => {
        const a: unknown[] = [];
        const b: unknown[] = [];
        const pa: number[] = [];
        const pb: number[] = [];
        const p = starterProject();
        play(p, seq, seed, (rt) => {
          a.push(state(rt));
          pa.push(rt.screen.gfx!.pixels.reduce((s, v, i) => (s + v * (i % 251)) % 1e9, 0));
        });
        play(p, seq, seed, (rt) => {
          b.push(state(rt));
          pb.push(rt.screen.gfx!.pixels.reduce((s, v, i) => (s + v * (i % 251)) % 1e9, 0));
        });
        expect(b).toEqual(a);
        expect(pb).toEqual(pa);
      }),
      { numRuns: 25 },
    );
  });
});

describe('Property 3: If / End If', () => {
  type Step = { k: 'add'; n: number } | { k: 'if'; c: number } | { k: 'end' };
  const step = fc.oneof(
    fc.integer({ min: 1, max: 9 }).map((n): Step => ({ k: 'add', n })),
    fc.integer({ min: 0, max: 30 }).map((c): Step => ({ k: 'if', c })),
    fc.constant<Step>({ k: 'end' }),
  );

  /** Reference: a false If skips to its matching End If (or the end). */
  function reference(steps: Step[]): number {
    let t = 0;
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i]!;
      if (s.k === 'add') t += s.n;
      else if (s.k === 'if' && !(t > s.c)) {
        let depth = 0;
        for (i++; i < steps.length; i++) {
          const k = steps[i]!.k;
          if (k === 'if') depth++;
          else if (k === 'end') {
            if (depth === 0) break;
            depth--;
          }
        }
      }
    }
    return t;
  }

  it('runs exactly the actions a reference interpreter runs', () => {
    fc.assert(
      fc.property(fc.array(step, { maxLength: 25 }), (steps) => {
        const actions: Action[] = steps.map((s, i) =>
          s.k === 'add' ? { id: `a${i}`, k: 'changeVar', target: 'T', by: String(s.n) } : s.k === 'if' ? { id: `a${i}`, k: 'if', cond: `T > ${s.c}` } : { id: `a${i}`, k: 'endIf' },
        );
        const rt = new GameRuntime(project([object('Runner', [event('create', '', ...actions)])], [['Runner', 0, 0]]));
        expect(rt.problem).toBeNull();
        const v = rt.vars.getScalar('T!');
        expect(v && v.t !== 'str' ? v.n : NaN).toBe(reference(steps));
      }),
      { numRuns: 200 },
    );
  });
});

describe('Property 4: collisions', () => {
  it('found pairs equal a brute-force overlap check and are symmetric', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.integer({ min: -20, max: 330 }), fc.integer({ min: -20, max: 210 })), { maxLength: 25 }), (spots) => {
        const rt = new GameRuntime(project([object('Box', [])], spots.map(([x, y]) => ['Box', x, y] as [string, number, number])));
        const found = new Set(rt.overlappingPairs().map(([a, b]) => `${Math.min(a.id, b.id)}-${Math.max(a.id, b.id)}`));
        const live = rt.live();
        const expected = new Set<string>();
        for (const a of live) {
          for (const b of live) {
            if (a.id >= b.id) continue;
            const overlapX = Math.min(a.x + 8, b.x + 8) - Math.max(a.x, b.x);
            const overlapY = Math.min(a.y + 8, b.y + 8) - Math.max(a.y, b.y);
            if (overlapX > 0 && overlapY > 0) expected.add(`${a.id}-${b.id}`);
          }
        }
        expect(found).toEqual(expected);
      }),
      { numRuns: 200 },
    );
  });
});

describe('Property 5: names stay valid and references stay whole', () => {
  type Op = { k: 'add'; kind: AssetKind; base: string } | { k: 'del'; kind: AssetKind; pick: number };
  const kinds: AssetKind[] = ['object', 'sprite', 'sound', 'scene', 'global'];
  const op = fc.oneof(
    fc.tuple(fc.constantFrom(...kinds), fc.oneof(fc.string({ maxLength: 20 }), fc.constantFrom('self', 'Other', 'Ghost', 'ghost', '9lives', 'Player'))).map(([kind, base]): Op => ({ k: 'add', kind, base })),
    fc.tuple(fc.constantFrom(...kinds), fc.nat()).map(([kind, pick]): Op => ({ k: 'del', kind, pick })),
  );

  function add(p: Project, kind: AssetKind, base: string): Project {
    const name = uniqueName(p, kind, base);
    const id = `${kind}-${Math.random().toString(36).slice(2)}`;
    switch (kind) {
      case 'object':
        return { ...p, objects: [...p.objects, { id, name, spriteId: p.sprites[0]?.id ?? null, solid: false, props: [], events: [] }] };
      case 'sprite':
        return { ...p, sprites: [...p.sprites, { id, name, width: 8, height: 8, frames: ['.'.repeat(64)] }] };
      case 'sound':
        return { ...p, sounds: [...p.sounds, { id, name, play: 'C' }] };
      case 'scene':
        return { ...p, scenes: [...p.scenes, { id, name, width: 320, height: 200, background: 0, instances: [] }] };
      case 'global':
        return { ...p, globals: [...p.globals, { id, name, type: 'num', initial: '0' }] };
    }
  }

  function dangling(p: Project): string[] {
    const has = (list: readonly { id: string }[], id: string) => list.some((x) => x.id === id);
    const out: string[] = [];
    for (const o of p.objects) {
      if (o.spriteId && !has(p.sprites, o.spriteId)) out.push(`sprite of ${o.name}`);
      for (const e of o.events) {
        if (e.type === 'collision' && !has(p.objects, e.param)) out.push('collision');
        for (const a of e.actions) {
          if (a.k === 'playSound' && !has(p.sounds, a.soundId)) out.push('sound');
          if (a.k === 'spawn' && !has(p.objects, a.objectId)) out.push('spawn');
          if (a.k === 'goScene' && !has(p.scenes, a.sceneId)) out.push('scene');
        }
      }
    }
    for (const s of p.scenes) for (const i of s.instances) if (!has(p.objects, i.objectId)) out.push('instance');
    if (p.scenes.length > 0 && !has(p.scenes, p.startSceneId)) out.push('start scene');
    return out;
  }

  it('after any adds and deletes, names are unique and valid and nothing points at a deleted asset', () => {
    fc.assert(
      fc.property(fc.array(op, { maxLength: 30 }), (ops) => {
        let p = starterProject();
        for (const o of ops) {
          if (o.k === 'add') p = add(p, o.kind, o.base);
          else {
            const list = o.kind === 'object' ? p.objects : o.kind === 'sprite' ? p.sprites : o.kind === 'sound' ? p.sounds : o.kind === 'scene' ? p.scenes : p.globals;
            if (list.length === 0 || (o.kind === 'scene' && list.length === 1)) continue;
            p = deleteAsset(p, o.kind, list[o.pick % list.length]!.id);
          }
        }
        for (const kind of kinds) {
          const list = kind === 'object' ? p.objects : kind === 'sprite' ? p.sprites : kind === 'sound' ? p.sounds : kind === 'scene' ? p.scenes : p.globals;
          const names = list.map((x) => x.name.toUpperCase());
          expect(new Set(names).size).toBe(names.length);
          for (const x of list) {
            expect(isValidName(x.name), x.name).toBe(true);
            expect(nameProblem(p, kind, x.name, x.id)).toBeNull();
          }
        }
        expect(dangling(p)).toEqual([]);
      }),
      { numRuns: 150 },
    );
  });
});
