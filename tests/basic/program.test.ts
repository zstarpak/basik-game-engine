import { describe, expect, it } from 'vitest';
import { BasicError } from '../../src/basic/errors';
import { loadScript, ProgramStore, parseSourceLine } from '../../src/basic/program';

const store = (...lines: string[]) => {
  const p = new ProgramStore();
  for (const l of lines) p.setLine(parseSourceLine(l));
  return p;
};

describe('ProgramStore', () => {
  it('keeps lines in ascending order and replaces same-numbered lines', () => {
    const p = store('30 PRINT "C"', '10 print "a"', '20 PRINT "B"', '10 PRINT "A"');
    expect(p.list()).toEqual(['10 PRINT "A"', '20 PRINT "B"', '30 PRINT "C"']);
    expect(p.numbers()).toEqual([10, 20, 30]);
  });

  it('deletes a line when only its number is entered', () => {
    const p = store('10 A=1', '20 B=2');
    p.setLine(parseSourceLine('10'));
    expect(p.list()).toEqual(['20 B=2']);
  });

  it('raises Undefined line number when deleting a missing line', () => {
    expect(() => store('10 A=1').setLine(parseSourceLine('15'))).toThrowError(BasicError);
    try {
      store().setLine(parseSourceLine('15'));
    } catch (e) {
      expect((e as BasicError).code).toBe(8);
    }
  });

  it('raises Syntax error for line numbers above 65529', () => {
    try {
      store('65530 END');
      expect.unreachable();
    } catch (e) {
      expect((e as BasicError).code).toBe(2);
    }
    expect(store('65529 END').list()).toEqual(['65529 END']);
  });

  it('lists ranges', () => {
    const p = store('10 A', '20 B', '30 C', '40 D');
    expect(p.list({ from: 20, to: 30 })).toEqual(['20 B', '30 C']);
    expect(p.list({ from: null, to: 20 })).toEqual(['10 A', '20 B']);
    expect(p.list({ from: 30, to: null })).toEqual(['30 C', '40 D']);
    expect(p.list({ from: 25, to: 25 })).toEqual([]);
  });

  it('bumps the version on every edit', () => {
    const p = store('10 A=1');
    const v = p.version;
    p.setLine(parseSourceLine('10 A=2'));
    p.clear();
    expect(p.version).toBe(v + 2);
  });

  it('loads program text and reports rows without line numbers', () => {
    const p = new ProgramStore();
    const d = p.load('10 PRINT 1\r\n\nPRINT 2\n20 X = \n30 END');
    expect(p.list()).toEqual(['10 PRINT 1', '20 X =', '30 END']);
    expect(d.map((x) => [x.row, x.code, x.line])).toEqual([
      [2, 66, null],
      [3, 22, 20],
    ]);
  });
});

describe('loadScript', () => {
  it('numbers unnumbered rows 10, 20, 30 by row, skipping blank rows', () => {
    const s = loadScript('player.tick', 'X = X + 1\n\nPRINT X');
    expect(s.diagnostics).toEqual([]);
    expect(s.lines.map((l) => l.number)).toEqual([10, 30]);
  });

  it('keeps explicit line numbers', () => {
    const s = loadScript('s', '100 A=1\n50 B=2');
    expect(s.lines.map((l) => l.number)).toEqual([50, 100]);
  });

  it('rejects a mix of numbered and unnumbered rows at the first unnumbered row', () => {
    const s = loadScript('s', '10 A=1\nB=2\n30 C=3');
    expect(s.lines).toEqual([]);
    expect(s.diagnostics).toEqual([
      { scriptId: 's', line: null, row: 1, column: 0, code: 2, message: 'Syntax error' },
    ]);
  });

  it('reports every syntax error with its script, line, row and column', () => {
    const s = loadScript('bat.collide', 'A = 1 +\nPRINT "ok"\nGOTO X');
    expect(s.diagnostics.map((d) => [d.scriptId, d.line, d.row, d.column, d.message])).toEqual([
      ['bat.collide', 10, 0, 7, 'Missing operand'],
      ['bat.collide', 30, 2, 5, 'Syntax error'],
    ]);
    expect(s.lines).toHaveLength(3);
  });
});
