/**
 * MKI$/MKS$/MKD$ and CVI/CVS/CVD: numbers as strings in GW-BASIC's own byte formats.
 * Integers are 2 bytes little-endian; singles and doubles are Microsoft Binary Format
 * (exponent byte last, bias 128 for a 0.1xxx mantissa, sign in the top mantissa bit).
 */
import { BasicError, ErrorCode } from './errors';

const toStr = (bytes: number[]) => String.fromCharCode(...bytes);
const fromStr = (s: string, n: number): number[] => {
  if (s.length < n) throw new BasicError(ErrorCode.IllegalFunctionCall);
  return Array.from(s.slice(0, n), (c) => c.charCodeAt(0) & 0xff);
};

export function mki(n: number): string {
  const u = n & 0xffff;
  return toStr([u & 0xff, u >> 8]);
}

export function cvi(s: string): number {
  const [lo, hi] = fromStr(s, 2);
  const u = lo! | (hi! << 8);
  return u > 0x7fff ? u - 0x10000 : u;
}

export function mks(x: number): string {
  if (x === 0) return toStr([0, 0, 0, 0]);
  const view = new DataView(new ArrayBuffer(4));
  view.setFloat32(0, x);
  const bits = view.getUint32(0);
  const sign = bits >>> 31;
  const exp = ((bits >>> 23) & 0xff) + 2; // IEEE bias 127 (1.m) -> MBF bias 128 (0.1m)
  const mant = bits & 0x7fffff;
  return toStr([mant & 0xff, (mant >> 8) & 0xff, (sign << 7) | (mant >> 16), exp & 0xff]);
}

export function cvs(s: string): number {
  const [b0, b1, b2, exp] = fromStr(s, 4);
  if (exp === 0) return 0;
  const sign = b2! >> 7;
  const mant = ((b2! & 0x7f) << 16) | (b1! << 8) | b0!;
  const view = new DataView(new ArrayBuffer(4));
  view.setUint32(0, ((sign << 31) | ((exp! - 2) << 23) | mant) >>> 0);
  return view.getFloat32(0);
}

export function mkd(x: number): string {
  if (x === 0) return toStr([0, 0, 0, 0, 0, 0, 0, 0]);
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, x);
  const bits = view.getBigUint64(0);
  const sign = Number(bits >> 63n);
  const exp = Number((bits >> 52n) & 0x7ffn) - 1023 + 129;
  const mant = (bits & 0xfffffffffffffn) << 3n; // 52 -> 55 bits
  const bytes: number[] = [];
  for (let i = 0; i < 6; i++) bytes.push(Number((mant >> BigInt(8 * i)) & 0xffn));
  bytes.push((sign << 7) | Number((mant >> 48n) & 0x7fn));
  bytes.push(exp & 0xff);
  return toStr(bytes);
}

export function cvd(s: string): number {
  const b = fromStr(s, 8);
  const exp = b[7]!;
  if (exp === 0) return 0;
  const sign = BigInt(b[6]! >> 7);
  let mant = BigInt(b[6]! & 0x7f) << 48n;
  for (let i = 0; i < 6; i++) mant |= BigInt(b[i]!) << BigInt(8 * i);
  const bits = (sign << 63n) | (BigInt(exp - 129 + 1023) << 52n) | (mant >> 3n);
  const view = new DataView(new ArrayBuffer(8));
  view.setBigUint64(0, bits);
  return view.getFloat64(0);
}
