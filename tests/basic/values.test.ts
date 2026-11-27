import { describe, expect, it } from 'vitest';
import { BasicError } from '../../src/basic/errors';
import {
  arith, cintNumber, compare, convert, dbl, int, logic, negate, not, relOp, sng, str, type Value,
} from '../../src/basic/values';

const I = (n: number) => int(n);
const S = (n: number) => sng(n);
const D = (n: number) => dbl(n);
const T = (s: string) => str(s);

function code(fn: () => unknown): number | undefined {
  try {
    fn();
  } catch (e) {
    if (e instanceof BasicError) return e.code;
    throw e;
  }
  return undefined;
}

describe('integer arithmetic', () => {
  it('stays integer while the result fits', () => {
    expect(arith('+', I(2), I(3))).toEqual({ t: 'int', n: 5 });
    expect(arith('*', I(-200), I(100))).toEqual({ t: 'int', n: -20000 });
  });

  it('becomes single precision on overflow instead of failing (PRINT 300*300 = 90000)', () => {
    expect(arith('*', I(300), I(300))).toEqual({ t: 'sng', n: 90000 });
    expect(arith('+', I(32767), I(1))).toEqual({ t: 'sng', n: 32768 });
    expect(arith('-', I(-32768), I(1))).toEqual({ t: 'sng', n: -32769 });
    expect(negate(I(-32768))).toEqual({ t: 'sng', n: 32768 });
  });

  it('integer division truncates toward zero; MOD keeps the sign of the left side', () => {
    expect(arith('\\', I(7), I(2))).toEqual({ t: 'int', n: 3 });
    expect(arith('\\', I(-7), I(2))).toEqual({ t: 'int', n: -3 });
    expect(arith('MOD', I(-7), I(2))).toEqual({ t: 'int', n: -1 });
    expect(arith('MOD', I(7), I(-2))).toEqual({ t: 'int', n: 1 });
  });

  it('rounds operands of \\ and MOD first', () => {
    expect(arith('\\', S(7.6), S(2.4))).toEqual({ t: 'int', n: 4 });
    expect(arith('MOD', S(10.5), I(4))).toEqual({ t: 'int', n: 3 });
  });

  it('raises Overflow when \\ or MOD operands do not fit, and when -32768 \\ -1', () => {
    expect(code(() => arith('\\', S(40000), I(2)))).toBe(6);
    expect(code(() => arith('MOD', I(1), S(-32769)))).toBe(6);
    expect(code(() => arith('\\', I(-32768), I(-1)))).toBe(6);
  });

  it('raises Division by zero', () => {
    expect(code(() => arith('/', I(1), I(0)))).toBe(11);
    expect(code(() => arith('\\', I(1), S(0.4)))).toBe(11);
    expect(code(() => arith('MOD', I(1), I(0)))).toBe(11);
    expect(code(() => arith('^', I(0), I(-1)))).toBe(11);
  });
});

describe('floating point arithmetic', () => {
  it('/ and ^ give at least single precision', () => {
    expect(arith('/', I(1), I(3))).toEqual({ t: 'sng', n: Math.fround(1 / 3) });
    expect(arith('/', I(6), I(3))).toEqual({ t: 'sng', n: 2 });
    expect(arith('^', I(2), I(10))).toEqual({ t: 'sng', n: 1024 });
  });

  it('uses double precision when either side is double', () => {
    expect(arith('+', D(0.1), I(1))).toEqual({ t: 'dbl', n: 1.1 });
    expect(arith('*', S(2), D(0.1))).toEqual({ t: 'dbl', n: 0.2 });
  });

  it('rounds single results to single precision', () => {
    const r = arith('+', S(0.1), S(0.2));
    expect(r).toEqual({ t: 'sng', n: Math.fround(Math.fround(0.1) + Math.fround(0.2)) });
  });

  it('overflows at 2^127 for single and double, and flushes tiny values to zero', () => {
    expect(code(() => arith('*', S(1e38), S(10)))).toBe(6);
    expect(code(() => arith('*', D(1e38), D(10)))).toBe(6);
    expect(code(() => dbl(1e300))).toBe(6);
    expect(arith('/', S(1e-30), S(1e30))).toEqual({ t: 'sng', n: 0 });
  });

  it('rejects a negative base with a fractional power', () => {
    expect(code(() => arith('^', I(-8), S(1 / 3)))).toBe(5);
    expect(arith('^', I(-2), I(3))).toEqual({ t: 'sng', n: -8 });
  });
});

describe('strings', () => {
  it('joins strings with +', () => {
    expect(arith('+', T('AB'), T('CD'))).toEqual({ t: 'str', s: 'ABCD' });
  });

  it('raises String too long past 255 characters', () => {
    expect(code(() => arith('+', T('A'.repeat(200)), T('B'.repeat(56))))).toBe(15);
    expect(arith('+', T('A'.repeat(200)), T('B'.repeat(55)))).toMatchObject({ t: 'str' });
  });

  it('raises Type mismatch when mixing strings and numbers', () => {
    expect(code(() => arith('+', T('A'), I(1)))).toBe(13);
    expect(code(() => arith('-', T('A'), T('B')))).toBe(13);
    expect(code(() => compare('=', T('1'), I(1)))).toBe(13);
  });
});

describe('comparison and logic', () => {
  it('returns -1 for true and 0 for false', () => {
    expect(compare('<', I(1), I(2))).toEqual({ t: 'int', n: -1 });
    expect(compare('>=', I(1), I(2))).toEqual({ t: 'int', n: 0 });
    expect(compare('=', I(1), D(1))).toEqual({ t: 'int', n: -1 });
  });

  it('compares strings by character code', () => {
    expect(compare('<', T('A'), T('B')).n).toBe(-1);
    expect(compare('<', T('Z'), T('a')).n).toBe(-1);
    expect(compare('<', T('AB'), T('ABC')).n).toBe(-1);
    expect(compare('=', T(''), T('')).n).toBe(-1);
  });

  it('accepts all relational spellings', () => {
    expect(['<>', '><', '<=', '=<', '>=', '=>'].map(relOp)).toEqual(['<>', '<>', '<=', '<=', '>=', '>=']);
  });

  it('works bit by bit on 16-bit integers', () => {
    expect(logic('AND', I(12), I(10)).n).toBe(8);
    expect(logic('OR', I(12), I(10)).n).toBe(14);
    expect(logic('XOR', I(12), I(10)).n).toBe(6);
    expect(logic('EQV', I(-1), I(0)).n).toBe(0);
    expect(logic('IMP', I(0), I(0)).n).toBe(-1);
    expect(not(I(0)).n).toBe(-1);
    expect(not(I(-1)).n).toBe(0);
    expect(logic('AND', S(-1), S(255.4)).n).toBe(255);
  });

  it('raises Overflow for logical operands outside 16 bits', () => {
    expect(code(() => logic('AND', S(32768), I(1)))).toBe(6);
    expect(code(() => not(S(-40000)))).toBe(6);
  });
});

describe('conversion', () => {
  it('rounds half away from zero (CINT)', () => {
    expect([2.5, 3.5, -2.5, 1.49, -0.5, 0.4].map(cintNumber)).toEqual([3, 4, -3, 1, -1, 0]);
  });

  it('converts to the target variable type', () => {
    expect(convert(S(3.6), 'int')).toEqual({ t: 'int', n: 4 });
    expect(convert(D(0.1), 'sng')).toEqual({ t: 'sng', n: Math.fround(0.1) });
    expect(convert(I(5), 'dbl')).toEqual({ t: 'dbl', n: 5 });
    expect(code(() => convert(S(32767.5), 'int'))).toBe(6);
    expect(code(() => convert(I(1), 'str'))).toBe(13);
    expect(code(() => convert(T('x') as Value, 'int'))).toBe(13);
  });
});
