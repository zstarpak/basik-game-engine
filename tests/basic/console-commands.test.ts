/** Spec 2 interpreter additions: KEY, RENUM, DELETE, SAVE/LOAD/MERGE/RUN "f"/FILES, AUTO/EDIT/SYSTEM. */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MemoryFileStore } from '../../src/basic/files';
import { direct, run } from './test-host';

describe('soft keys', () => {
  it('KEY n, s$ redefines a key and KEY LIST prints them', () => {
    const r = direct(['KEY 1, "HELLO" + CHR$(13)', 'KEY LIST']);
    expect(r.out.split('\n')[0]).toBe('F1 HELLO\u001b');
    expect(r.session.softKeys[0]).toBe('HELLO\r');
    expect(r.session.softKeys[1]).toBe('RUN\r');
    expect(direct(['KEY 11, "X"']).out).toBe('Illegal function call\n');
  });
});

describe('RENUM', () => {
  const src = [
    '5 REM START',
    '7 ON ERROR GOTO 50',
    '9 IF X THEN 30 ELSE 40',
    '11 ON X GOSUB 30, 40, 50',
    '13 RESTORE 50: GOTO 99',
    '30 RESUME 0',
    '40 RESUME 50',
    '50 DATA 1',
  ];

  it('renumbers lines and every reference', () => {
    const r = direct([...src, 'RENUM', 'LIST']);
    expect(r.session.list()).toEqual([
      '10 REM START',
      '20 ON ERROR GOTO 80',
      '30 IF X THEN 60 ELSE 70',
      '40 ON X GOSUB 60, 70, 80',
      '50 RESTORE 80: GOTO 99',
      '60 RESUME 0',
      '70 RESUME 80',
      '80 DATA 1',
    ]);
    expect(r.out.startsWith('Undefined line 99 in 13\n')).toBe(true);
  });

  it('supports new, old and increment, and refuses overlaps', () => {
    expect(direct([...src, 'RENUM 100, 30, 5']).session.list().slice(5)).toEqual(['100 RESUME 0', '105 RESUME 110', '110 DATA 1']);
    const bad = direct([...src, 'RENUM 10, 30']);
    expect(bad.out).toContain('Illegal function call');
    expect(bad.session.list()[0]).toBe('5 REM START');
    expect(direct(['10 PRINT', 'RENUM 65529, , 10']).session.list()).toEqual(['65529 PRINT']);
  });

  it('keeps glued references like GOTO100 working', () => {
    expect(direct(['10 GOTO30', '30 PRINT "OK"', 'RENUM 1, , 1', 'LIST', 'RUN']).out).toBe('1 GOTO2\n2 PRINT "OK"\nOK\n');
  });

  it('a renumbered program runs exactly like the original', () => {
    const line = fc.oneof(
      fc.integer({ min: 0, max: 9 }).map((n) => `PRINT ${n};`),
      fc.constant('X = X + 1'),
      fc.constant('IF X > 2 THEN GOSUB @ ELSE GOSUB @'),
      fc.constant('ON X GOSUB @, @'),
      fc.constant('GOSUB @'),
    );
    fc.assert(
      fc.property(fc.array(line, { minLength: 2, maxLength: 10 }), fc.array(fc.nat(), { minLength: 30, maxLength: 30 }), fc.integer({ min: 1, max: 50 }), (lines, picks, inc) => {
        const n = lines.length;
        const numbers = lines.map((_, i) => (i + 1) * 7);
        let p = 0;
        // Jumps only go forward to a "PRINT ...: RETURN" tail, so every program ends.
        const body = lines.map((l, i) => `${numbers[i]} ${l.replace(/@/g, () => String(9000 + (picks[p++ % 30]! % 3)))}`);
        const tail = ['8999 END', '9000 PRINT "A";: RETURN', '9001 PRINT "B";: RETURN', '9002 PRINT "C";: RETURN'];
        const original = run([...body, ...tail].join('\n'));
        const renumbered = direct([...body, ...tail, `RENUM 100, , ${inc}`]).session.list().join('\n');
        expect(run(renumbered).out).toBe(original.out);
        expect(n).toBeGreaterThan(0);
      }),
      { numRuns: 100 },
    );
  });
});

describe('DELETE', () => {
  const prog = ['10 A', '20 B', '30 C', '40 D'];
  it.each([
    ['DELETE 20-30', ['10 A', '40 D']],
    ['DELETE 20', ['10 A', '30 C', '40 D']],
    ['DELETE -20', ['30 C', '40 D']],
    ['DELETE 30-', ['10 A', '20 B']],
  ])('%s', (cmd, expected) => {
    expect(direct([...prog, cmd]).session.list()).toEqual(expected);
  });

  it('raises Illegal function call for a single missing line', () => {
    expect(direct([...prog, 'DELETE 25']).out).toBe('Illegal function call\n');
  });
});

describe('program files', () => {
  it('SAVE then LOAD, MERGE, RUN "file" and FILES', () => {
    const files = new MemoryFileStore();
    const host = { files };
    const r = direct(['10 PRINT "ONE"', '20 PRINT "TWO"', 'SAVE "demo"', 'NEW', '30 PRINT "KEEP"', 'MERGE "DEMO"', 'LIST'], { host });
    expect(files.list()).toEqual(['DEMO.BAS']);
    expect(r.out).toBe('10 PRINT "ONE"\n20 PRINT "TWO"\n30 PRINT "KEEP"\n');
    expect(direct(['X = 5', 'LOAD "demo"', 'PRINT X', 'RUN "DEMO.BAS"'], { host }).out).toBe(' 0 \nONE\nTWO\n');
    expect(direct(['LOAD "demo", R'], { host }).out).toBe('ONE\nTWO\n');
    expect(direct(['FILES'], { host }).out).toBe('DEMO    .BAS \n 60300 Bytes free\n');
    expect(direct(['FILES "*.TXT"'], { host }).out).toBe('File not found\n');
    expect(direct(['LOAD "NOPE"'], { host }).out).toBe('File not found\n');
  });

  it('stops LOAD at a line without a number', () => {
    const files = new MemoryFileStore();
    files.write('BAD.BAS', Uint8Array.from('10 PRINT 1\r\nPRINT 2\r\n', (c) => c.charCodeAt(0)));
    expect(direct(['LOAD "BAD"'], { host: { files } }).out).toBe('Direct statement in file\n');
  });
});

describe('console requests', () => {
  it('AUTO, EDIT and SYSTEM hand over to the Console', () => {
    const r = direct(['10 PRINT 1', 'AUTO 100, 5']);
    expect(r.session.takeConsoleRequest()).toEqual({ kind: 'auto', next: 100, step: 5 });
    expect(r.session.takeConsoleRequest()).toBeNull();
    r.session.enter('EDIT 10');
    r.session.runToCompletion();
    expect(r.session.takeConsoleRequest()).toEqual({ kind: 'edit', line: 10, text: '10 PRINT 1' });
    r.session.enter('EDIT 99');
    r.session.runToCompletion();
    expect(r.session.transcript).toContain('Undefined line number');
    r.session.enter('SYSTEM');
    r.session.runToCompletion();
    expect(r.session.takeConsoleRequest()).toEqual({ kind: 'system' });
  });
});
