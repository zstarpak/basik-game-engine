import { describe, expect, it } from 'vitest';
import { formatNumber, printNumber, strNumber } from '../../src/basic/format';
import { arith, asNum, dbl, int, sng } from '../../src/basic/values';

describe('PRINT number format (GW-BASIC $FOFMT rules)', () => {
  it.each([
    [arith('/', int(1), int(3)), ' .3333333 '],
    [arith('/', int(2), int(3)), ' .6666667 '],
    [arith('/', int(1), int(300)), ' 3.333333E-03 '],
    [arith('*', int(300), int(300)), ' 90000 '],
    [int(-5), '-5 '],
    [int(0), ' 0 '],
    [sng(0), ' 0 '],
    [sng(1.5), ' 1.5 '],
    [sng(-0.5), '-.5 '],
    [sng(100), ' 100 '],
    [sng(9999999), ' 9999999 '],
    [sng(1e7), ' 1E+07 '],
    [sng(12345678), ' 1.234568E+07 '],
    [sng(0.01), ' .01 '],
    [sng(0.000015), ' .000015 '],
    [sng(1e-7), ' .0000001 '],
    [sng(1e-8), ' 1E-08 '],
    [sng(1.5e-8), ' 1.5E-08 '],
    [sng(1e38), ' 1E+38 '],
    [sng(Math.fround(0.1)), ' .1 '],
    [dbl(1 / 3), ' .3333333333333333 '],
    [dbl(1e16), ' 1D+16 '],
    [dbl(1234567890123), ' 1234567890123 '],
    [dbl(0.1), ' .1 '],
    [dbl(-2.5e-20), '-2.5D-20 '],
  ])('%o prints as "%s"', (value, expected) => {
    expect(printNumber(asNum(value))).toBe(expected);
  });

  it('rounds to 7 significant digits, carrying into the next power of ten', () => {
    expect(formatNumber(sng(1234567.75))).toBe('1234568');
    expect(formatNumber(sng(9999999.6))).toBe('1E+07');
    expect(formatNumber(dbl(0.99999999999999999))).toBe('1');
  });

  it('STR$ has the leading space but no trailing space', () => {
    expect(strNumber(int(42))).toBe(' 42');
    expect(strNumber(int(-42))).toBe('-42');
    expect(strNumber(sng(0.25))).toBe(' .25');
  });
});
