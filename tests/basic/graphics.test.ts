import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { GraphicsScreen } from '../../src/basic/screen/graphics';
import { GRAPHICS_MODES } from '../../src/basic/screen/modes';
import { prog, run } from './test-host';

const screenOf = (src: string) => {
  const r = run(src);
  return { r, g: r.session.screen.gfx! };
};
const count = (g: GraphicsScreen, c: number) => g.pixels.reduce((n, p) => n + (p === c ? 1 : 0), 0);

describe('SCREEN modes', () => {
  it.each([
    [1, 320, 200, 4, 40],
    [2, 640, 200, 2, 80],
    [7, 320, 200, 16, 40],
    [8, 640, 200, 16, 80],
    [9, 640, 350, 16, 80],
  ])('SCREEN %i is %ix%i with %i colours and %i text columns', (mode, w, h, colors, cols) => {
    const { r, g } = screenOf(prog(`SCREEN ${mode}`));
    expect(r.result).toEqual({ status: 'ended' });
    expect([g.width, g.height, g.mode.colors, r.session.screen.width]).toEqual([w, h, colors, cols]);
  });

  it('rejects unknown modes and graphics in SCREEN 0', () => {
    expect(run(prog('SCREEN 3')).out).toBe('Illegal function call in 10\n');
    expect(run(prog('PSET (1, 1)')).out).toBe('Illegal function call in 10\n');
    expect(run(prog('SCREEN 1: SCREEN 0: PRINT "TEXT"')).out).toBe('TEXT\n');
  });
});

describe('drawing', () => {
  it('PSET, PRESET and POINT', () => {
    const { r, g } = screenOf(prog('SCREEN 1', 'PSET (10, 20), 2: PSET STEP(1, 1)', 'PRINT POINT(10, 20); POINT(11, 21); POINT(-1, 0)', 'PRESET (10, 20): PRINT POINT(10, 20)'));
    expect(r.out).toBe(' 2  3 -1 \n 0 \n');
    expect(g.point(11, 21)).toBe(3);
  });

  it('LINE draws lines, boxes and filled boxes, and updates the last point', () => {
    const { g } = screenOf(prog('SCREEN 7', 'LINE (0, 0)-(9, 0), 4', 'LINE -(9, 9), 5', 'LINE (20, 20)-(29, 29), 6, B', 'LINE (40, 40)-STEP(9, 9), 7, BF'));
    expect(count(g, 4)).toBe(9); // (9,0) is drawn over by the next line
    expect(count(g, 5)).toBe(10);
    expect(count(g, 6)).toBe(36);
    expect(count(g, 7)).toBe(100);
    expect([g.lastX, g.lastY]).toEqual([49, 49]);
  });

  it('LINE style masks skip pixels', () => {
    const { g } = screenOf(prog('SCREEN 7', 'LINE (0, 0)-(15, 0), 1, , &HAAAA'));
    expect(count(g, 1)).toBe(8);
  });

  it('CIRCLE draws a closed shape that PAINT can fill without leaking', () => {
    const { g } = screenOf(prog('SCREEN 7', 'CIRCLE (160, 100), 40, 2', 'PAINT (160, 100), 4, 2'));
    expect(g.point(160, 100)).toBe(4);
    expect(g.point(5, 5)).toBe(0);
    expect(count(g, 4)).toBeGreaterThan(3000);
  });

  it('CIRCLE arcs draw radius lines for negative angles', () => {
    const { g } = screenOf(prog('SCREEN 7', 'CIRCLE (100, 100), 30, 3, -0.001, -1.57, 1'));
    expect(g.point(115, 100)).toBe(3); // on the radius line at angle 0
  });

  it('DRAW moves, turns, scales and colours', () => {
    const { g } = screenOf(prog('SCREEN 7', 'PSET (100, 100), 0', 'DRAW "C2 R10 D10 BL10 C3 U10"'));
    expect(g.point(105, 100)).toBe(2);
    expect(g.point(110, 105)).toBe(2);
    expect(g.point(100, 105)).toBe(3);
    expect(g.point(105, 110)).toBe(0); // blank move
    const turned = screenOf(prog('SCREEN 7', 'PSET (50, 50), 0', 'DRAW "C1 A1 U10"')).g;
    expect(turned.point(45, 50)).toBe(1); // up rotated 90 degrees is left
    const scaled = screenOf(prog('SCREEN 7', 'PSET (50, 50), 0', 'DRAW "S8 C1 R5 BM 0,0 M+3,0"')).g;
    expect(scaled.point(59, 50)).toBe(1);
    expect(scaled.point(5, 0)).toBe(1);
    expect(run(prog('SCREEN 7: DRAW "X" + VARPTR$(A$)')).out).toBe('Advanced Feature in 10\n');
  });

  it('PRINT draws glyphs on graphics screens and SCREEN() reads characters back', () => {
    const { r, g } = screenOf(prog('SCREEN 1', 'PRINT "HI"', 'PRINT SCREEN(1, 1); SCREEN(1, 2)'));
    expect(r.out).toBe('HI\n 72  73 \n');
    let lit = 0;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 16; x++) if (g.point(x, y) === 3) lit++;
    expect(lit).toBeGreaterThan(10);
  });

  it('COLOR follows the mode rules', () => {
    expect(run(prog('SCREEN 2: COLOR 1')).out).toBe('Illegal function call in 10\n');
    const { g } = screenOf(prog('SCREEN 1: COLOR 1, 0'));
    expect(g.palette[0]).toBe(0x0000aa);
    expect(run(prog('SCREEN 7: COLOR 4: PSET (1, 1): PRINT POINT(1, 1)')).out).toContain(' 4 ');
  });
});

const coord = fc.integer({ min: -32768, max: 32767 });
const modes = fc.constantFrom(...GRAPHICS_MODES.values());

describe('Property 18: drawing never escapes the screen', () => {
  it('random PSET/LINE/CIRCLE/PAINT never throw and keep the dirty rectangle on screen', () => {
    fc.assert(
      fc.property(
        modes,
        fc.array(fc.tuple(fc.constantFrom('pset', 'line', 'box', 'circle', 'paint'), coord, coord, coord, coord, fc.nat(15)), { maxLength: 8 }),
        (mode, cmds) => {
          const g = new GraphicsScreen(mode);
          g.takeDirty();
          for (const [k, a, b, c, d, col] of cmds) {
            if (k === 'pset') g.plot(a, b, col);
            else if (k === 'line') g.line(a % 2000, b % 2000, c % 2000, d % 2000, col);
            else if (k === 'box') g.box(a % 2000, b % 2000, c % 2000, d % 2000, col, col % 2 === 0);
            else if (k === 'circle') g.circle(a % 1000, b % 1000, Math.abs(c) % 400, col, null, null, mode.aspect);
            else g.paint(Math.abs(a) % mode.width, Math.abs(b) % mode.height, col, (col + 1) % mode.colors);
          }
          const d = g.takeDirty();
          if (d) {
            expect(d.x0).toBeGreaterThanOrEqual(0);
            expect(d.y0).toBeGreaterThanOrEqual(0);
            expect(d.x1).toBeLessThan(mode.width);
            expect(d.y1).toBeLessThan(mode.height);
          }
          expect(g.pixels.every((p) => p <= g.maxColor)).toBe(true);
        },
      ),
      { numRuns: 100 },
    );
  });
});

describe('Property 19: PAINT stays inside its border', () => {
  it('filling inside a box changes nothing outside it', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 300 }), fc.integer({ min: 0, max: 180 }), fc.integer({ min: 2, max: 40 }), fc.integer({ min: 2, max: 40 }), (x, y, w, h) => {
        const g = new GraphicsScreen(GRAPHICS_MODES.get(7)!);
        const x2 = Math.min(319, x + w);
        const y2 = Math.min(199, y + h);
        fc.pre(x2 - x >= 2 && y2 - y >= 2);
        g.plot(5, 5, 9); // something outside to keep
        g.box(x, y, x2, y2, 2, false);
        const before = Uint8Array.from(g.pixels);
        g.paint(x + 1, y + 1, 4, 2);
        let wrong = 0;
        for (let py = 0; py < 200; py++) {
          for (let px = 0; px < 320; px++) {
            const inside = px > x && px < x2 && py > y && py < y2;
            const i = py * 320 + px;
            if (g.pixels[i] !== (inside ? 4 : before[i])) wrong++;
          }
        }
        expect(wrong).toBe(0);
      }),
      { numRuns: 60 },
    );
  });
});
