/** P3 features: VIEW, WINDOW, PMAP, PALETTE, graphics GET/PUT, random-access files and MKx$/CVx. */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MemoryFileStore } from '../../src/basic/files';
import { cvd, cvi, cvs, mkd, mki, mks } from '../../src/basic/mbf';
import { prog, run } from './test-host';

const gfx = (...lines: string[]) => {
  const r = run(prog(...lines));
  return { r, g: r.session.screen.gfx! };
};

describe('VIEW and WINDOW', () => {
  it('VIEW clips drawing to the viewport and offsets coordinates', () => {
    const { g } = gfx('SCREEN 7', 'VIEW (100, 50)-(149, 99)', 'LINE (0, 0)-(300, 0), 4', 'PSET (10, 10), 5');
    expect(g.point(100, 50)).toBe(4);
    expect(g.point(149, 50)).toBe(4);
    expect(g.point(150, 50)).toBe(0); // clipped
    expect(g.point(110, 60)).toBe(5);
  });

  it('VIEW SCREEN keeps absolute coordinates; VIEW fill and border draw the frame', () => {
    const { g } = gfx('SCREEN 7', 'VIEW SCREEN (10, 10)-(20, 20), 1, 2', 'PSET (15, 15), 3: PSET (5, 5), 3');
    expect(g.point(9, 9)).toBe(2);
    expect(g.point(12, 12)).toBe(1);
    expect(g.point(15, 15)).toBe(3);
    expect(g.point(5, 5)).toBe(0); // outside the viewport
  });

  it('WINDOW maps world coordinates with y going up, and PMAP converts both ways', () => {
    const { r, g } = gfx('SCREEN 7', 'WINDOW (-1, -1)-(1, 1)', 'PSET (0, 0), 4: PSET (1, 1), 5', 'PRINT PMAP(0, 0); PMAP(319, 2); POINT(0, 0)');
    expect(g.point(160, 100)).toBe(4);
    expect(g.point(319, 0)).toBe(5);
    expect(r.out).toBe(' 160  1  4 \n');
  });

  it('WINDOW SCREEN keeps y going down', () => {
    const { g } = gfx('SCREEN 7', 'WINDOW SCREEN (0, 0)-(10, 10)', 'PSET (10, 10), 6');
    expect(g.point(319, 199)).toBe(6);
  });
});

describe('PALETTE', () => {
  it('remaps an attribute to another colour and resets', () => {
    const { g } = gfx('SCREEN 7', 'PALETTE 1, 14');
    expect(g.palette[1]).toBe(0xffff55);
    const reset = gfx('SCREEN 7', 'PALETTE 1, 14: PALETTE').g;
    expect(reset.palette[1]).toBe(0x0000aa);
    expect(run(prog('SCREEN 7: PALETTE 16, 1')).out).toBe('Illegal function call in 10\n');
  });
});

describe('graphics GET and PUT', () => {
  it('copies a sprite and combines it with PSET, XOR and AND', () => {
    const { g } = gfx(
      'SCREEN 7: DIM S%(100)',
      'LINE (0, 0)-(3, 3), 5, BF',
      'GET (0, 0)-(3, 3), S%',
      'PUT (10, 10), S%, PSET',
      'PUT (20, 20), S%: PUT (20, 20), S%',
      'LINE (30, 30)-(33, 33), 12, BF: PUT (30, 30), S%, AND',
    );
    expect(g.point(13, 13)).toBe(5);
    expect(g.point(21, 21)).toBe(0); // XOR twice restores the background
    expect(g.point(31, 31)).toBe(12 & 5);
  });

  it('checks array size and screen bounds', () => {
    expect(run(prog('SCREEN 7: DIM S%(1)', 'GET (0, 0)-(30, 30), S%')).out).toBe('Illegal function call in 20\n');
    expect(run(prog('SCREEN 7: DIM S%(100)', 'GET (0, 0)-(3, 3), S%: PUT (318, 0), S%')).out).toBe('Illegal function call in 20\n');
  });
});

describe('random-access files', () => {
  it('writes records with FIELD/LSET/RSET/PUT and reads them back with GET', () => {
    const files = new MemoryFileStore();
    const src = `
10 OPEN "R", #1, "PEOPLE.DAT", 12
20 FIELD #1, 8 AS N$, 4 AS S$
30 LSET N$ = "ALI": RSET S$ = MKS$(9.5): PUT #1, 1
40 LSET N$ = "BOB": LSET S$ = MKS$(-2): PUT #1, 2
50 GET #1, 1: PRINT "["; N$; "]"; CVS(S$)
60 GET #1: PRINT "["; N$; "]"; CVS(S$); LOC(1); LOF(1)
70 GET #1, 5: PRINT EOF(1)
80 CLOSE`;
    const r = run(src, { host: { files } });
    expect(r.out).toBe('[ALI     ] 9.5 \n[BOB     ]-2  2  24 \n-1 \n');
    expect(files.read('PEOPLE.DAT')?.length).toBe(24);
  });

  it('reports FIELD overflow and bad record numbers', () => {
    expect(run(prog('OPEN "F" FOR RANDOM AS 1 LEN = 4', 'FIELD 1, 5 AS A$')).out).toBe('FIELD overflow in 20\n');
    expect(run(prog('OPEN "R", 1, "F"', 'GET 1, 0')).out).toBe('Bad record number in 20\n');
  });
});

describe('MKI$/MKS$/MKD$ and CVI/CVS/CVD', () => {
  it('use the GW-BASIC byte layouts', () => {
    expect([...mki(-2)].map((c) => c.charCodeAt(0))).toEqual([0xfe, 0xff]);
    // 1.0 in MBF single is 00 00 00 81.
    expect([...mks(1)].map((c) => c.charCodeAt(0))).toEqual([0, 0, 0, 0x81]);
    expect([...mks(-0.5)].map((c) => c.charCodeAt(0))).toEqual([0, 0, 0x80, 0x80]);
  });

  it('round-trip every value', () => {
    fc.assert(
      fc.property(fc.integer({ min: -32768, max: 32767 }), fc.float({ noNaN: true, noDefaultInfinity: true, min: Math.fround(-1e37), max: Math.fround(1e37) }), fc.double({ noNaN: true, min: -1e37, max: 1e37 }), (i, f, d) => {
        expect(cvi(mki(i))).toBe(i);
        const sf = Math.fround(f);
        if (Math.abs(sf) > 1e-37 || sf === 0) expect(cvs(mks(sf))).toBe(sf || 0);
        if (Math.abs(d) > 1e-37 || d === 0) expect(cvd(mkd(d))).toBe(d || 0);
      }),
      { numRuns: 300 },
    );
  });
});
