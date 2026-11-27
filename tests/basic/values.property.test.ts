/**
 * Properties 7, 8, 9 and 11 from the gwbasic-interpreter design.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { printNumber } from '../../src/basic/format';
import {
  FLOAT_LIMIT, FLOAT_TINY, arith, cintNumber, compare, convert, dbl, int, logic, not, sng, type NumValue, type RelOp,
} from '../../src/basic/values';
import { BasicError } from '../../src/basic/errors';

const RUNS = { numRuns: 500 };
const int16 = fc.integer({ min: -32768, max: 32767 });
const I = (n: number) => int(n);

/** Finite numbers in the GW-BASIC range, including tiny and huge magnitudes. */
const inRange = fc
  .oneof(
    fc.double({ min: -1e38, max: 1e38, noNaN: true }),
    fc.double({ min: -1e-30, max: 1e-30, noNaN: true }),
    fc.integer({ min: -1e9, max: 1e9 }),
    fc.integer({ min: -100000, max: 100000 }).map((n) => n / 1000),
  )
  .filter((x) => Math.abs(x) < FLOAT_LIMIT / 2);

describe('Property 7: logic laws', () => {
  it('relational results are -1 or 0', () => {
    const ops: RelOp[] = ['=', '<>', '<', '>', '<=', '>='];
    fc.assert(
      fc.property(fc.constantFrom(...ops), int16, int16, (op, a, b) => {
        expect([-1, 0]).toContain(compare(op, I(a), I(b)).n);
      }),
      RUNS,
    );
  });

  it('NOT a = -a - 1, De Morgan, and a XOR a = 0', () => {
    fc.assert(
      fc.property(int16, int16, (a, b) => {
        expect(not(I(a)).n).toBe(-a - 1);
        expect(not(logic('AND', I(a), I(b))).n).toBe(logic('OR', not(I(a)), not(I(b))).n);
        expect(logic('XOR', I(a), I(a)).n).toBe(0);
        expect(logic('EQV', I(a), I(b)).n).toBe(not(logic('XOR', I(a), I(b))).n);
        expect(logic('IMP', I(a), I(b)).n).toBe(logic('OR', not(I(a)), I(b)).n);
      }),
      RUNS,
    );
  });

  it('logic results are always 16-bit integers', () => {
    fc.assert(
      fc.property(fc.constantFrom('AND', 'OR', 'XOR', 'EQV', 'IMP' as const), int16, int16, (op, a, b) => {
        const r = logic(op, I(a), I(b));
        expect(r.t).toBe('int');
        expect(r.n).toBeGreaterThanOrEqual(-32768);
        expect(r.n).toBeLessThanOrEqual(32767);
      }),
      RUNS,
    );
  });
});

describe('Property 8: integer rounding', () => {
  it('CINT(x) = sign(x) * floor(|x| + 0.5) in range, Overflow outside', () => {
    fc.assert(
      fc.property(fc.double({ min: -70000, max: 70000, noNaN: true }), (x) => {
        const expected = Math.sign(x) * Math.floor(Math.abs(x) + 0.5) || 0;
        if (expected >= -32768 && expected <= 32767) {
          expect(cintNumber(x)).toBe(expected);
          expect(convert(dbl(x), 'int')).toEqual({ t: 'int', n: expected });
        } else {
          expect(() => cintNumber(x)).toThrow(BasicError);
        }
      }),
      RUNS,
    );
  });
});

describe('Property 9: single precision storage', () => {
  it('every single value equals Math.fround of itself, and tiny values are zero', () => {
    fc.assert(
      fc.property(inRange, (x) => {
        const v = convert(dbl(x), 'sng');
        expect(v.t).toBe('sng');
        const n = (v as NumValue).n;
        expect(Math.fround(n)).toBe(n);
        if (Math.abs(Math.fround(x)) < FLOAT_TINY) expect(n).toBe(0);
      }),
      RUNS,
    );
  });

  it('single arithmetic results stay single precision', () => {
    fc.assert(
      fc.property(inRange, inRange, fc.constantFrom('+', '-', '*', '/' as const), (a, b, op) => {
        fc.pre(op !== '/' || sng(b).n !== 0); // tiny divisors flush to 0 (Division by zero)
        try {
          const r = arith(op, sng(a), sng(b)) as NumValue;
          expect(r.t).toBe('sng');
          expect(Math.fround(r.n)).toBe(r.n);
        } catch (e) {
          expect(e).toBeInstanceOf(BasicError);
          expect((e as BasicError).code).toBe(6);
        }
      }),
      RUNS,
    );
  });
});

describe('Property 11: number print shape', () => {
  const parse = (text: string) => Number(text.trim().replace('D', 'e').replace('E', 'e'));

  it('single values print as one token with sign space and trailing space, and read back to 7 digits', () => {
    fc.assert(
      fc.property(inRange, (x) => {
        const v = sng(x);
        const text = printNumber(v);
        expect(text).toMatch(/^[ -][^ ]+ $/);
        expect(text).not.toMatch(/^[ -]0\./); // no leading zero before the point
        expect(parse(text)).toBe(Number(v.n.toPrecision(7)));
      }),
      RUNS,
    );
  });

  it('double values read back to 16 digits', () => {
    fc.assert(
      fc.property(inRange, (x) => {
        const v = dbl(x);
        const text = printNumber(v);
        expect(text).toMatch(/^[ -][^ ]+ $/);
        expect(parse(text)).toBe(Number(v.n.toPrecision(16)));
      }),
      RUNS,
    );
  });

  it('integers print exactly', () => {
    fc.assert(
      fc.property(int16, (n) => {
        expect(printNumber(I(n))).toBe(n < 0 ? `${n} ` : ` ${n} `);
      }),
      RUNS,
    );
  });
});
