import { describe, expect, it } from 'vitest';
import { scenePreview } from '../../src/game/preview';
import { starterProject } from '../../src/game/starter';
import { basic, event, object, project } from './helpers';

/** Pixels that are not the scene's background colour. */
const drawn = (rgba: Uint8ClampedArray, bg: [number, number, number]) => {
  let n = 0;
  for (let i = 0; i < rgba.length; i += 4) if (rgba[i] !== bg[0] || rgba[i + 1] !== bg[1] || rgba[i + 2] !== bg[2]) n++;
  return n;
};

describe('scene preview', () => {
  it('shows what each demo scene draws with BASIC', () => {
    const p = starterProject();
    const id = (name: string) => p.scenes.find((s) => s.name === name)!.id;
    const over = scenePreview(p, id('GameOver'));
    expect(over.problem).toBeNull();
    expect(drawn(over.rgba, [0, 0, 0])).toBeGreaterThan(500); // GAME OVER text
    expect(drawn(scenePreview(p, id('Title')).rgba, [0, 0xaa, 0])).toBeGreaterThan(20_000); // sky, house, moon
    expect(drawn(scenePreview(p, id('Haunt')).rgba, [0, 0, 0xaa])).toBeGreaterThan(500); // stars, moon, score line
  });

  it('is cached per project and reports BASIC errors instead of throwing', () => {
    const p = starterProject();
    expect(scenePreview(p, p.scenes[0]!.id)).toBe(scenePreview(p, p.scenes[0]!.id));
    const bad = project([object('Bad', [event('sceneStart', '', basic('LINE (0, 0)-(10, 10), 99 / 0'))])], [['Bad', 0, 0]]);
    expect(scenePreview(bad, bad.scenes[0]!.id).problem).toContain('Division by zero');
  });
});
