/**
 * Reading numbers from text at run time: VAL, INPUT and READ.
 * Follows GW-BASIC: leading spaces are skipped, spaces between digits are ignored
 * ("1 2" is 12), &H/&O prefixes work, and the type comes from the digits as in source code.
 */
import { dbl, int, sng, type NumValue } from './values';

export interface NumberPrefix {
  readonly value: NumValue;
  /** Characters consumed (including skipped spaces). */
  readonly length: number;
}

const isDigit = (c: string | undefined) => c !== undefined && c >= '0' && c <= '9';

/** Parse the longest number at the start of `s`. Returns null when there is none. */
export function parseNumberPrefix(s: string): NumberPrefix | null {
  let i = 0;
  const skip = () => {
    while (s[i] === ' ' || s[i] === '\t' || s[i] === '\n') i++;
  };
  skip();

  if (s[i] === '&') {
    const marker = s[i + 1]?.toUpperCase();
    const hex = marker === 'H';
    let j = i + (hex || marker === 'O' ? 2 : 1);
    const start = j;
    while (j < s.length && (hex ? /[0-9A-Fa-f]/ : /[0-7]/).test(s[j]!)) j++;
    if (j === start) return null;
    const raw = parseInt(s.slice(start, j), hex ? 16 : 8);
    if (raw > 0xffff) return { value: sng(raw), length: j };
    return { value: int(raw > 0x7fff ? raw - 0x10000 : raw), length: j };
  }

  let sign = '';
  if (s[i] === '-' || s[i] === '+') {
    sign = s[i] === '-' ? '-' : '';
    i++;
    skip();
  }
  let mantissa = '';
  let sawDigit = false;
  let sawPoint = false;
  for (;;) {
    const c = s[i];
    if (isDigit(c)) {
      mantissa += c;
      sawDigit = true;
      i++;
    } else if (c === '.' && !sawPoint) {
      mantissa += c;
      sawPoint = true;
      i++;
    } else if (c === ' ' && sawDigit) {
      i++;
    } else break;
  }
  if (!sawDigit) return null;

  let exp = '';
  let expChar = '';
  const e = s[i]?.toUpperCase();
  if (e === 'E' || e === 'D') {
    let j = i + 1;
    let expText = '';
    if (s[j] === '-' || s[j] === '+') expText += s[j++];
    if (isDigit(s[j])) {
      while (isDigit(s[j])) expText += s[j++];
      exp = expText;
      expChar = e;
      i = j;
    }
  }
  let suffix = '';
  if (s[i] === '%' || s[i] === '!' || s[i] === '#') suffix = s[i++]!;

  // Trailing spaces belong to the number too.
  while (s[i] === ' ') i++;
  const value = Number(`${sign}${mantissa}${exp ? `e${exp}` : ''}`);
  const significant = mantissa.replace('.', '').replace(/^0+/, '');

  try {
    let v: NumValue;
    if (suffix === '%') v = int(Math.sign(value) * Math.floor(Math.abs(value) + 0.5));
    else if (suffix === '#' || expChar === 'D' || (!suffix && !expChar && significant.length > 7)) v = dbl(value);
    else if (!suffix && !expChar && !sawPoint && value >= -32768 && value <= 32767) v = int(value);
    else v = sng(value);
    return { value: v, length: i };
  } catch {
    // Out of range: VAL and INPUT treat it as overflow; give the caller a single so it can decide.
    return { value: { t: 'sng', n: value > 0 ? Infinity : -Infinity }, length: i };
  }
}

/** The whole string must be a number (after trimming). Empty text is 0. */
export function parseWholeNumber(s: string): NumValue | null {
  if (s.trim() === '') return int(0);
  const p = parseNumberPrefix(s);
  if (!p || p.length !== s.length || !Number.isFinite(p.value.n)) return null;
  return p.value;
}

/** Split an INPUT line into fields on commas, keeping commas inside quotes. */
export function splitInputFields(line: string): { text: string; quoted: boolean }[] {
  const fields: { text: string; quoted: boolean }[] = [];
  let i = 0;
  for (;;) {
    while (line[i] === ' ') i++;
    if (line[i] === '"') {
      const close = line.indexOf('"', i + 1);
      const end = close === -1 ? line.length : close;
      fields.push({ text: line.slice(i + 1, end), quoted: true });
      i = close === -1 ? line.length : close + 1;
      while (line[i] === ' ') i++;
      if (i < line.length && line[i] !== ',') fields.push({ text: '\u0000', quoted: false }); // junk after quote
    } else {
      const comma = line.indexOf(',', i);
      const end = comma === -1 ? line.length : comma;
      fields.push({ text: line.slice(i, end).trim(), quoted: false });
      i = end;
    }
    if (line[i] !== ',') break;
    i++;
  }
  return fields;
}
