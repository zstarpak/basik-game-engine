/**
 * Properties 5, 6, 10, 12, 14, 15, 16, 17 and 21 (full) from the gwbasic-interpreter design,
 * plus the Req 12.7 speed check.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BUILTINS } from '../../src/basic/builtins';
import { KEYWORDS } from '../../src/basic/catalog';
import { BasicError, errorMessage } from '../../src/basic/errors';
import { printNumber } from '../../src/basic/format';
import { BasicArray } from '../../src/basic/variables';
import { arith, compare, int, logic, sng, str, type NumValue, type Value } from '../../src/basic/values';
import type { Vm } from '../../src/basic/vm';
import { newSession, prog, run } from './test-host';

const RUNS = { numRuns: 200 };

/** What `PRINT <expr>` should print for a value, or the error line for an error code. */
const printed = (v: NumValue | number) => (typeof v === 'number' ? `${errorMessage(v)} in 10\n` : `${printNumber(v)}\n`);

// ------------------------------------------------------------------ Property 5

type Tree = { k: 'lit'; n: number } | { k: 'neg'; a: Tree } | { k: 'bin'; op: '+' | '-' | '*'; a: Tree; b: Tree };

const tree: fc.Arbitrary<Tree> = fc.letrec((tie) => ({
  t: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    fc.integer({ min: 0, max: 32767 }).map((n): Tree => ({ k: 'lit', n })),
    tie('t').map((a): Tree => ({ k: 'neg', a: a as Tree })),
    fc.tuple(fc.constantFrom('+', '-', '*' as const), tie('t'), tie('t')).map(([op, a, b]): Tree => ({ k: 'bin', op, a: a as Tree, b: b as Tree })),
  ),
})).t as fc.Arbitrary<Tree>;

const source = (t: Tree): string =>
  t.k === 'lit' ? String(t.n) : t.k === 'neg' ? `(-${source(t.a)})` : `(${source(t.a)} ${t.op} ${source(t.b)})`;

/** Independent reference: exact BigInt while both sides are integers, single precision after that. */
function reference(t: Tree): NumValue {
  const fit = (x: bigint): NumValue => (x >= -32768n && x <= 32767n ? { t: 'int', n: Number(x) } : { t: 'sng', n: Math.fround(Number(x)) });
  if (t.k === 'lit') return { t: 'int', n: t.n };
  if (t.k === 'neg') {
    const a = reference(t.a);
    return a.t === 'int' ? fit(-BigInt(a.n)) : { t: 'sng', n: Math.fround(-a.n) || 0 };
  }
  const a = reference(t.a);
  const b = reference(t.b);
  if (a.t === 'int' && b.t === 'int') {
    const x = BigInt(a.n);
    const y = BigInt(b.n);
    return fit(t.op === '+' ? x + y : t.op === '-' ? x - y : x * y);
  }
  const r = t.op === '+' ? a.n + b.n : t.op === '-' ? a.n - b.n : a.n * b.n;
  return { t: 'sng', n: Math.fround(r) || 0 };
}

describe('Property 5: integer arithmetic matches a BigInt reference', () => {
  it('+ - * stay integer while they fit and become single precision after', () => {
    fc.assert(
      fc.property(tree, (t) => {
        expect(run(prog(`PRINT ${source(t)}`)).out).toBe(printed(reference(t)));
      }),
      RUNS,
    );
  });

  it('\\ and MOD raise Overflow exactly when an operand leaves the integer range', () => {
    fc.assert(
      fc.property(fc.integer({ min: -40000, max: 40000 }), fc.integer({ min: -40000, max: 40000 }), fc.constantFrom('\\', 'MOD'), (a, b, op) => {
        const out = run(prog(`PRINT ${a}! ${op} ${b}!`)).out;
        if (a < -32768 || a > 32767 || b < -32768 || b > 32767) expect(out).toBe(printed(6));
        else if (b === 0) expect(out).toBe(printed(11));
        else if (op === '\\' && a === -32768 && b === -1) expect(out).toBe(printed(6));
        else expect(out).toBe(printed(int(op === '\\' ? Math.trunc(a / b) : a % b || 0)));
      }),
      RUNS,
    );
  });
});

// ------------------------------------------------------------------ Property 6

const PREC: Record<string, number> = { '^': 13, '*': 11, '\\': 10, MOD: 9, '+': 8, '-': 8, '=': 7, '<': 7, AND: 5, OR: 4 };

function apply(op: string, a: Value, b: Value): Value {
  if (op === '=' || op === '<') return compare(op, a, b);
  if (op === 'AND' || op === 'OR') return logic(op, a, b);
  return arith(op as '+', a, b);
}

/** Shunting-yard evaluation using only the precedence table (all operators left-associative). */
function evalFlat(nums: number[], ops: string[]): NumValue {
  const out: Value[] = [int(nums[0]!)];
  const stack: string[] = [];
  const reduce = () => {
    const op = stack.pop()!;
    const b = out.pop()!;
    const a = out.pop()!;
    out.push(apply(op, a, b));
  };
  ops.forEach((op, i) => {
    while (stack.length && PREC[stack[stack.length - 1]!]! >= PREC[op]!) reduce();
    stack.push(op);
    out.push(int(nums[i + 1]!));
  });
  while (stack.length) reduce();
  return out[0] as NumValue;
}

describe('Property 6: precedence matches a reference evaluator', () => {
  it('flat expressions evaluate like the precedence table says', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 9 }), { minLength: 2, maxLength: 7 }),
        fc.array(fc.constantFrom(...Object.keys(PREC)), { minLength: 6, maxLength: 6 }),
        (nums, allOps) => {
          const ops = allOps.slice(0, nums.length - 1);
          const text = nums.map((n, i) => (i === 0 ? String(n) : ` ${ops[i - 1]} ${n}`)).join('');
          let expected: NumValue | number;
          try {
            expected = evalFlat(nums, ops);
          } catch (e) {
            expected = (e as BasicError).code;
          }
          expect(run(prog(`PRINT ${text}`)).out).toBe(printed(expected));
        },
      ),
      RUNS,
    );
  });
});

// ------------------------------------------------------------------ Property 10

const fn = (name: string, ...args: Value[]) => BUILTINS.get(name)!.fn(null as unknown as Vm, args);
const S = (v: Value) => (v as { s: string }).s;
const N = (v: Value) => (v as { n: number }).n;

describe('Property 10: string function laws', () => {
  const text = fc.string({ maxLength: 255 }).map((s) => s.replace(/[^\x00-\xff]/g, '?'));
  it('LEFT$/MID$/RIGHT$/LEN/ASC/CHR$/VAL/STR$ agree with each other', () => {
    fc.assert(
      fc.property(text, fc.integer({ min: 0, max: 255 }), fc.integer({ min: -32768, max: 32767 }), (s, n, i) => {
        const v = str(s);
        const left = S(fn('LEFT$', v, int(n)));
        expect(left.length).toBe(Math.min(n, s.length));
        if (n < 255) expect(left + S(fn('MID$', v, int(n + 1)))).toBe(s);
        expect(S(fn('RIGHT$', v, int(s.length)))).toBe(s);
        expect(N(fn('LEN', v))).toBe(s.length);
        expect(N(fn('ASC', fn('CHR$', int(n))))).toBe(n);
        expect(N(fn('VAL', fn('STR$', int(i))))).toBe(i);
      }),
      RUNS,
    );
  });
});

// ------------------------------------------------------------------ Property 12

describe('Property 12: print zones', () => {
  it('items separated by commas start at multiples of 14', () => {
    fc.assert(
      fc.property(fc.array(fc.stringMatching(/^[A-Z]{1,13}$/), { minLength: 1, maxLength: 12 }), (items) => {
        const out = run(prog(`PRINT ${items.map((s) => `"${s}"`).join(',')}`)).out;
        const starts = out
          .split('\n')
          .flatMap((line) => [...line.matchAll(/\S+/g)].map((m) => m.index!));
        expect(starts).toHaveLength(items.length);
        for (const col of starts) expect(col % 14).toBe(0);
      }),
      RUNS,
    );
  });
});

// ------------------------------------------------------------------ Property 14

describe('Property 14: error trapping resumes correctly', () => {
  it('RESUME NEXT skips only the failing statement and ERL is its line', () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 15 }), fc.nat(), (n, k) => {
        const bad = (k % n) + 1;
        const lines = ['5 ON ERROR GOTO 9000'];
        for (let i = 1; i <= n; i++) lines.push(`${i * 10} ${i === bad ? 'X = 1 / 0' : `PRINT ${i};`}`);
        lines.push('8999 END', '9000 PRINT "E"; ERL;: RESUME NEXT');
        let expected = '';
        for (let i = 1; i <= n; i++) expected += i === bad ? `E${printNumber(int(bad * 10))}` : printNumber(int(i));
        const r = run(lines.join('\n'));
        expect(r.out).toBe(expected);
        expect(r.result).toEqual({ status: 'ended' });
      }),
      RUNS,
    );
  });
});

// ------------------------------------------------------------------ Property 15

describe('Property 15: error table', () => {
  it('every code 1-255 sets ERR when trapped and prints its message when not', () => {
    for (let n = 1; n <= 255; n++) {
      expect(run(prog('ON ERROR GOTO 40', `ERROR ${n}`, 'END', 'PRINT ERR: RESUME NEXT')).out).toBe(`${printNumber(int(n))}\n`);
      expect(run(prog(`ERROR ${n}`)).out).toBe(`${errorMessage(n)} in 10\n`);
    }
  });
});

// ------------------------------------------------------------------ Property 16

describe('Property 16: array bounds', () => {
  it('an access succeeds exactly when every index is within bounds', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(0, 1),
        fc.array(fc.integer({ min: 1, max: 6 }), { minLength: 1, maxLength: 3 }),
        fc.array(fc.integer({ min: -2, max: 8 }), { minLength: 1, maxLength: 3 }),
        (base, bounds, idx) => {
          const a = BasicArray.create('sng', base, bounds);
          const ok = idx.length === bounds.length && idx.every((i, d) => i >= base && i <= bounds[d]!);
          if (ok) {
            a.set(idx, sng(7));
            expect(a.get(idx)).toEqual(sng(7));
          } else {
            expect(() => a.get(idx)).toThrowError(BasicError);
          }
        },
      ),
      RUNS,
    );
  });
});

// ------------------------------------------------------------------ Property 17

describe('Property 17: determinism and isolation', () => {
  const src = prog('FOR I = 1 TO 20: PRINT INT(RND * 1000); TIMER;: NEXT', 'INPUT A: PRINT A * RND');
  it('same seed, clock and input give the same result, even with interleaved sessions', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1e6 }), fc.array(fc.integer({ min: 1, max: 7 }), { minLength: 5, maxLength: 40 }), (seed, budgets) => {
        const alone = run(src, { seed, inputs: ['3'] }).out;
        const a = newSession({ seed, inputs: ['3'] });
        const b = newSession({ seed, inputs: ['3'] });
        for (const s of [a, b]) {
          s.loadProgram(src);
          s.run();
        }
        for (const [i, budget] of budgets.entries()) (i % 2 ? a : b).step(budget);
        a.runToCompletion();
        b.runToCompletion();
        expect(a.transcript).toBe(alone);
        expect(b.transcript).toBe(alone);
      }),
      { numRuns: 60 },
    );
  });
});

// ------------------------------------------------------------------ Property 21

describe('Property 21: catalogue consistency (run time)', () => {
  // Hardware words, plus the P3 directory and page commands that have no browser equivalent.
  const advanced = KEYWORDS.filter((k) => !k.roles.includes('keyword')).filter((k) => k.priority === 'HW' || ['CHDIR', 'MKDIR', 'RMDIR', 'PCOPY'].includes(k.name));
  it.each(advanced.map((k) => [k.name, k.roles.join('/')]))('%s (%s) raises Advanced Feature', (name) => {
    const info = KEYWORDS.find((k) => k.name === name)!;
    const isStatement = info.roles.includes('statement') || info.roles.includes('command');
    const target = name.endsWith('$') ? 'X$' : 'X';
    const call = ['ERDEV', 'ERDEV$'].includes(name) ? name : `${name}(1)`;
    const line = isStatement ? `${name} 1` : `${target} = ${call}`;
    expect(run(prog(line)).out).toBe('Advanced Feature in 10\n');
  });
});

// ------------------------------------------------------------------ Req 12.7

describe('speed (Req 12.7)', () => {
  it('runs a 100,000-iteration FOR loop with an assignment in under a second', () => {
    const s = newSession();
    s.loadProgram(prog('FOR I = 1 TO 100000: X# = X# + I: NEXT', 'PRINT X#'));
    s.run();
    const t0 = performance.now();
    expect(s.runToCompletion(10_000_000, 10_000)).toEqual({ status: 'ended' });
    const ms = performance.now() - t0;
    expect(s.transcript).toBe(' 5000050000 \n');
    expect(ms).toBeLessThan(1000);
  });
});
