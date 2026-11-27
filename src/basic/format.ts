/**
 * Number to text, as GW-BASIC prints it.
 *
 * Rule (from $FOFMT/$FOTNV in the Microsoft GW-BASIC source): round to 7 significant
 * digits for single, 16 for double. Print in fixed notation when the number is below
 * 10^digits and needs at most `digits` decimals; otherwise use exponent notation with
 * E (single) or D (double) and a two-digit exponent. No "0" before the decimal point.
 */
import type { NumValue } from './values';

export function formatNumber(v: NumValue): string {
  if (v.t === 'int') return String(v.n);
  return formatFloat(v.n, v.t === 'sng' ? 7 : 16, v.t === 'sng' ? 'E' : 'D');
}

/** STR$: a leading space for zero and positive numbers, "-" for negative ones. */
export function strNumber(v: NumValue): string {
  const text = formatNumber(v);
  return text.startsWith('-') ? text : ` ${text}`;
}

/** PRINT: like STR$ plus one trailing space. */
export function printNumber(v: NumValue): string {
  return `${strNumber(v)} `;
}

function formatFloat(n: number, digits: number, expChar: 'E' | 'D'): string {
  if (n === 0) return '0';
  const sign = n < 0 ? '-' : '';
  const [mantissa = '0', expText = '0'] = Math.abs(n).toExponential(digits - 1).split('e');
  const e = Number(expText);
  const sig = mantissa.replace('.', '').replace(/0+$/, '') || '0';
  const decimals = Math.max(0, sig.length - 1 - e);

  if (e < digits && decimals <= digits) {
    if (e < 0) return `${sign}.${'0'.repeat(-e - 1)}${sig}`;
    const whole = sig.slice(0, e + 1).padEnd(e + 1, '0');
    const frac = sig.slice(e + 1);
    return frac ? `${sign}${whole}.${frac}` : `${sign}${whole}`;
  }

  const body = sig.length > 1 ? `${sig[0]}.${sig.slice(1)}` : sig;
  const expSign = e < 0 ? '-' : '+';
  return `${sign}${body}${expChar}${expSign}${String(Math.abs(e)).padStart(2, '0')}`;
}
