import { describe, expect, it } from 'vitest';
import { cp437, glyph8x8 } from '../../src/basic/screen/cp437';
import { prog, run } from './test-host';

describe('CP437 glyphs on graphics screens', () => {
  it('has a visible glyph for every code from 128 to 254 (255 is the non-breaking space)', () => {
    const blank = [];
    for (let c = 128; c < 255; c++) if (glyph8x8(c).every((b) => b === 0)) blank.push(`${c} ${cp437(c)}`);
    expect(blank).toEqual([]);
    expect(glyph8x8(255).every((b) => b === 0)).toBe(true);
  });

  it('draws box-drawing characters with the right shape', () => {
    // 196 is ─ (a horizontal line across the middle), 179 is │, 219 is a full block.
    expect([...glyph8x8(196)].filter((b) => b === 0xff)).toHaveLength(1);
    expect([...glyph8x8(179)].every((b) => b !== 0 && b === glyph8x8(179)[0])).toBe(true);
    expect([...glyph8x8(219)]).toEqual([255, 255, 255, 255, 255, 255, 255, 255]);
  });

  it('PRINT CHR$(219) on SCREEN 1 lights the whole cell', () => {
    const g = run(prog('SCREEN 1', 'PRINT CHR$(219)')).session.screen.gfx!;
    let lit = 0;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if (g.point(x, y) === 3) lit++;
    expect(lit).toBe(64);
  });
});
