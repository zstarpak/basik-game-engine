/**
 * VM properties from the gwbasic-interpreter design:
 *  1  budget independence      2  endless loops never block
 *  3  LIST round trip runs the same (behavioural half)
 * 13  control stack stays bounded
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { newSession, run } from './test-host';

const RUNS = { numRuns: 150 };

const v = fc.constantFrom('A', 'B', 'C', 'D', 'E');
const small = fc.integer({ min: 0, max: 20 }).map(String);
const expr: fc.Arbitrary<string> = fc.letrec((tie) => ({
  e: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    small,
    v,
    fc.tuple(tie('e'), fc.constantFrom('+', '-', '*', '\\', ' MOD ', '<', '=', ' AND '), tie('e')).map(([a, o, b]) => `(${a}${o}${b})`),
  ),
})).e as fc.Arbitrary<string>;

/** Statements that always terminate (loops have constant bounds, no backward jumps). */
const line = fc.oneof(
  fc.tuple(v, expr).map(([x, e]) => `${x} = ${e}`),
  fc.tuple(expr, expr).map(([a, b]) => `PRINT ${a}; ${b}`),
  fc.tuple(fc.integer({ min: 0, max: 4 }), v, expr).map(([k, x, e]) => `FOR I = 1 TO ${k}: ${x} = ${x} + ${e}: NEXT I`),
  fc.tuple(expr).map(([e]) => `IF ${e} THEN PRINT "T"; ELSE PRINT "F";`),
  fc.integer({ min: 0, max: 4 }).map((k) => `W = 0: WHILE W < ${k}: W = W + 1: PRINT W;: WEND`),
  fc.constant('GOSUB 9000'),
  fc.constant('INPUT X: PRINT X * 2'),
  fc.constant('READ R: PRINT R'),
  fc.constant('A$ = A$ + "*": PRINT A$'),
);

const program = fc
  .tuple(fc.array(line, { minLength: 1, maxLength: 12 }), fc.array(fc.integer({ min: -50, max: 50 }), { maxLength: 4 }))
  .map(([lines, data]) => {
    const body = lines.map((l, i) => `${(i + 1) * 10} ${l}`);
    const dataLine = data.length ? [`8000 DATA ${data.join(', ')}`] : [];
    return [...body, '7999 END', ...dataLine, '9000 PRINT "S";: RETURN'].join('\n');
  });

const inputs = fc.array(fc.oneof(fc.integer({ min: -9, max: 99 }).map(String), fc.constant('X')), { maxLength: 4 });

function outcome(src: string, budget: number, lines: string[]) {
  const r = run(src, { inputs: lines, budget, seed: 7 });
  return {
    out: r.out,
    result: r.result,
    vars: [...r.session.vars.scalars()].sort(([a], [b]) => a.localeCompare(b)),
  };
}

describe('Property 1: budget independence', () => {
  it('budget 1, a random budget and a huge budget give the same output, variables and status', () => {
    fc.assert(
      fc.property(program, inputs, fc.integer({ min: 2, max: 50 }), (src, ins, budget) => {
        const reference = outcome(src, 1_000_000, ins);
        expect(outcome(src, 1, ins)).toEqual(reference);
        expect(outcome(src, budget, ins)).toEqual(reference);
      }),
      RUNS,
    );
  });
});

describe('Property 2: endless loops never block', () => {
  const loops = fc.constantFrom(
    '10 GOTO 10',
    '10 WHILE 1: WEND',
    '10 FOR I = 1 TO 2 STEP 0: NEXT I',
    '10 X = X + 1: IF X > 0 THEN 10',
    '10 GOSUB 20: GOTO 10\n20 RETURN',
    '10 PRINT "";: GOTO 10',
  );
  it('every step(b) returns running', () => {
    fc.assert(
      fc.property(loops, fc.array(fc.integer({ min: 1, max: 200 }), { minLength: 1, maxLength: 20 }), (src, budgets) => {
        const s = newSession();
        s.loadProgram(src);
        s.run();
        for (const b of budgets) expect(s.step(b)).toEqual({ status: 'running' });
      }),
      RUNS,
    );
  });
});

describe('Property 3 (behaviour): a listed program runs the same', () => {
  it('LIST, reload and RUN gives the same transcript', () => {
    fc.assert(
      fc.property(program, inputs, (src, ins) => {
        const first = run(src, { inputs: ins, seed: 3 });
        const listed = first.session.list().join('\n');
        const second = run(listed, { inputs: ins, seed: 3 });
        expect(second.out).toBe(first.out);
        expect(second.result).toEqual(first.result);
      }),
      RUNS,
    );
  });
});

describe('Property 13: control stack stays bounded', () => {
  it('terminating programs end with an empty control stack', () => {
    fc.assert(
      fc.property(program, (src) => {
        const r = run(src, { inputs: ['1', '2', '3', '4'] });
        if (r.result.status === 'ended') expect(r.session.controlDepth).toBe(0);
      }),
      RUNS,
    );
  });

  it('unbounded recursion is error 7, never a JavaScript stack overflow', () => {
    const recursive = fc.constantFrom(
      '10 GOSUB 10',
      '10 X = X + 1: GOSUB 10',
      '10 DEF FNF(N) = FNF(N + 1)\n20 PRINT FNF(1)',
      '10 FOR I = 1 TO 2: GOSUB 10',
      '10 WHILE 1: GOSUB 10',
    );
    fc.assert(
      fc.property(recursive, fc.integer({ min: 1, max: 5000 }), (src, budget) => {
        const r = run(src, { budget });
        expect(r.result).toMatchObject({ status: 'error', code: 7 });
      }),
      { numRuns: 40 },
    );
  });
});
