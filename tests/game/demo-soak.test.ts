/** The demo game runs for 3 minutes of play (5,400 frames at 30 fps) with random input and never errors. */
import { describe, expect, it } from 'vitest';
import { GameRuntime } from '../../src/game/runtime';
import { starterProject } from '../../src/game/starter';

describe('demo soak', () => {
  it.each([1, 7, 42])('seed %i: 3 minutes of random keys, every scene visited, no errors', (seed) => {
    const rt = new GameRuntime(starterProject(), { seed });
    const keys = ['LEFT', 'RIGHT', 'UP', 'DOWN', 'SPACE'];
    let x = seed;
    const rand = () => (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648;
    const scenes = new Set<string>();
    for (let f = 0; f < 5400; f++) {
      if (f % 8 === 0) {
        for (const k of keys) rt.keyUpEvent(k);
        rt.keyDownEvent(keys[Math.floor(rand() * keys.length)]!);
      }
      rt.step();
      scenes.add(rt.scene.name);
      expect(rt.problem, `frame ${f}`).toBeNull();
    }
    expect(scenes.has('Title')).toBe(true);
    expect(scenes.has('Haunt')).toBe(true);
  });
});
