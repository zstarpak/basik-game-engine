/**
 * GW-BASIC values and arithmetic.
 *
 * Types: integer (16-bit), single (24-bit mantissa, stored via Math.fround),
 * double (IEEE double) and string (0-255 chars). Single and double use the
 * range of Microsoft Binary Format: |x| >= 2^127 overflows, |x| < 2^-128 is 0.
 */
import { BasicError, ErrorCode } from './errors';

export type NumType = 'int' | 'sng' | 'dbl';
export type ValueType = NumType | 'str';

export interface NumValue {
  readonly t: NumType;
  readonly n: number;
}
export interface StrValue {
  readonly t: 'str';
  readonly s: string;
}
export type Value = NumValue | StrValue;

export const INT_MIN = -32768;
export const INT_MAX = 32767;
export const MAX_STRING = 255;
/** Smallest magnitude that overflows (MBF exponent limit). */
export const FLOAT_LIMIT = 2 ** 127;
/** Magnitudes below this become zero (MBF underflow). */
export const FLOAT_TINY = 2 ** -128;

const fail = (code: number): never => {
  throw new BasicError(code);
};

// ---------------------------------------------------------------- constructors

export const ZERO_INT: NumValue = Object.freeze({ t: 'int', n: 0 });
export const TRUE_VALUE: NumValue = Object.freeze({ t: 'int', n: -1 });
export const FALSE_VALUE = ZERO_INT;
export const EMPTY_STRING: StrValue = Object.freeze({ t: 'str', s: '' });

/** Range-checked integer. `n` must already be a whole number. */
export function int(n: number): NumValue {
  if (n < INT_MIN || n > INT_MAX) fail(ErrorCode.Overflow);
  return { t: 'int', n: n === 0 ? 0 : n };
}

export function sng(n: number): NumValue {
  return { t: 'sng', n: checkFloat(n, true) };
}

export function dbl(n: number): NumValue {
  return { t: 'dbl', n: checkFloat(n, false) };
}

export function str(s: string): StrValue {
  if (s.length > MAX_STRING) fail(ErrorCode.StringTooLong);
  return { t: 'str', s };
}

export function num(t: NumType, n: number): NumValue {
  if (t === 'int') return int(cintNumber(n));
  return t === 'sng' ? sng(n) : dbl(n);
}

export const bool = (b: boolean): NumValue => (b ? TRUE_VALUE : FALSE_VALUE);

/** Applies the MBF range rules, and single rounding when `single` is set. */
export function checkFloat(n: number, single: boolean): number {
  if (Number.isNaN(n)) fail(ErrorCode.IllegalFunctionCall);
  let x = single ? Math.fround(n) : n;
  if (!Number.isFinite(x) || Math.abs(x) >= FLOAT_LIMIT) fail(ErrorCode.Overflow);
  if (Math.abs(x) < FLOAT_TINY) x = 0;
  return x === 0 ? 0 : x; // no negative zero
}

// ---------------------------------------------------------------- conversion

export const isStr = (v: Value): v is StrValue => v.t === 'str';
export const isNum = (v: Value): v is NumValue => v.t !== 'str';

export function asNum(v: Value): NumValue {
  if (v.t === 'str') fail(ErrorCode.TypeMismatch);
  return v as NumValue;
}

export function asStr(v: Value): string {
  if (v.t !== 'str') fail(ErrorCode.TypeMismatch);
  return (v as StrValue).s;
}

/** Round half away from zero to a 16-bit integer; error 6 when out of range. */
export function cintNumber(x: number): number {
  if (!Number.isFinite(x)) fail(ErrorCode.Overflow);
  const r = Math.sign(x) * Math.floor(Math.abs(x) + 0.5);
  if (r < INT_MIN || r > INT_MAX) fail(ErrorCode.Overflow);
  return r === 0 ? 0 : r;
}

/** Numeric value of `v` as a JS number; error 13 for strings. */
export const toNumber = (v: Value): number => asNum(v).n;

/** Integer value of `v` (CINT rules); error 13 for strings, 6 when out of range. */
export const toInt = (v: Value): number => cintNumber(asNum(v).n);

/** Converts `v` to the type of a variable it is being stored in. */
export function convert(v: Value, target: ValueType): Value {
  if (target === 'str') {
    if (v.t !== 'str') fail(ErrorCode.TypeMismatch);
    return v;
  }
  const { t, n } = asNum(v);
  if (t === target) return v;
  if (target === 'int') return { t: 'int', n: cintNumber(n) };
  return target === 'sng' ? sng(n) : dbl(n);
}

// ---------------------------------------------------------------- arithmetic

export type ArithOp = '+' | '-' | '*' | '/' | '\\' | 'MOD' | '^';
export type RelOp = '=' | '<>' | '<' | '>' | '<=' | '>=';
export type LogicOp = 'AND' | 'OR' | 'XOR' | 'EQV' | 'IMP';

function widerFloat(a: NumValue, b: NumValue): 'sng' | 'dbl' {
  return a.t === 'dbl' || b.t === 'dbl' ? 'dbl' : 'sng';
}

function floatResult(type: 'sng' | 'dbl', n: number): NumValue {
  return type === 'sng' ? sng(n) : dbl(n);
}

/** int op int stays int while it fits, and becomes single when it does not (as GW-BASIC). */
function intOrSingle(n: number): NumValue {
  if (n >= INT_MIN && n <= INT_MAX) return { t: 'int', n: n === 0 ? 0 : n };
  return sng(n);
}

export function arith(op: ArithOp, left: Value, right: Value): Value {
  if (op === '+' && left.t === 'str') {
    if (right.t !== 'str') fail(ErrorCode.TypeMismatch);
    return str(left.s + (right as StrValue).s);
  }
  const a = asNum(left);
  const b = asNum(right);

  switch (op) {
    case '+':
    case '-':
    case '*': {
      const n = op === '+' ? a.n + b.n : op === '-' ? a.n - b.n : a.n * b.n;
      if (a.t === 'int' && b.t === 'int') return intOrSingle(n);
      return floatResult(widerFloat(a, b), n);
    }
    case '/':
      if (b.n === 0) fail(ErrorCode.DivisionByZero);
      return floatResult(widerFloat(a, b), a.n / b.n);
    case '\\': {
      const x = cintNumber(a.n);
      const y = cintNumber(b.n);
      if (y === 0) fail(ErrorCode.DivisionByZero);
      return int(Math.trunc(x / y));
    }
    case 'MOD': {
      const x = cintNumber(a.n);
      const y = cintNumber(b.n);
      if (y === 0) fail(ErrorCode.DivisionByZero);
      return int(x % y);
    }
    case '^':
      return power(a, b);
  }
}

function power(a: NumValue, b: NumValue): NumValue {
  const type = widerFloat(a, b);
  if (a.n === 0 && b.n < 0) fail(ErrorCode.DivisionByZero);
  if (a.n < 0 && !Number.isInteger(b.n)) fail(ErrorCode.IllegalFunctionCall);
  return floatResult(type, Math.pow(a.n, b.n));
}

export function negate(v: Value): NumValue {
  const a = asNum(v);
  if (a.t === 'int') return intOrSingle(-a.n);
  return floatResult(a.t, -a.n);
}

export function compare(op: RelOp, left: Value, right: Value): NumValue {
  let c: number;
  if (left.t === 'str' || right.t === 'str') {
    const x = asStr(left);
    const y = asStr(right);
    c = x === y ? 0 : x < y ? -1 : 1; // JS compares UTF-16 code units = character codes here
  } else {
    c = left.n === right.n ? 0 : left.n < right.n ? -1 : 1;
  }
  switch (op) {
    case '=':
      return bool(c === 0);
    case '<>':
      return bool(c !== 0);
    case '<':
      return bool(c < 0);
    case '>':
      return bool(c > 0);
    case '<=':
      return bool(c <= 0);
    case '>=':
      return bool(c >= 0);
  }
}

/** Bitwise operators on 16-bit signed integers. Results always fit, by sign extension. */
export function logic(op: LogicOp, left: Value, right: Value): NumValue {
  const a = toInt(left);
  const b = toInt(right);
  switch (op) {
    case 'AND':
      return int(a & b);
    case 'OR':
      return int(a | b);
    case 'XOR':
      return int(a ^ b);
    case 'EQV':
      return int(~(a ^ b));
    case 'IMP':
      return int(~a | b);
  }
}

export function not(v: Value): NumValue {
  return int(~toInt(v));
}

/** Normalises the relational operator spellings GW-BASIC accepts. */
export function relOp(text: string): RelOp | undefined {
  switch (text) {
    case '=':
      return '=';
    case '<>':
    case '><':
      return '<>';
    case '<':
      return '<';
    case '>':
      return '>';
    case '<=':
    case '=<':
      return '<=';
    case '>=':
    case '=>':
      return '>=';
    default:
      return undefined;
  }
}
