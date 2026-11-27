/**
 * PRINT USING formatting.
 * Numbers: # . , + - ** $$ **$ ^^^^   Strings: ! & \  \   Literal next character: _
 * A value that does not fit its field is printed with a leading "%".
 */
import { BasicError, ErrorCode } from './errors';
import type { Value } from './values';

const fail = (code: number): never => {
  throw new BasicError(code);
};

interface NumField {
  readonly kind: 'num';
  readonly plusFront: boolean;
  readonly plusEnd: boolean;
  readonly minusEnd: boolean;
  readonly stars: boolean;
  readonly dollar: boolean;
  readonly comma: boolean;
  /** Positions left of the decimal point (including ** $$ and commas). */
  readonly left: number;
  /** Digits after the point, or -1 when there is no point. */
  readonly right: number;
  readonly exp: boolean;
  readonly length: number;
}

interface StrField {
  readonly kind: 'str';
  /** 1 for "!", -1 for "&", n for "\  \". */
  readonly width: number;
  readonly length: number;
}

function numField(f: string, pos: number): NumField | null {
  let i = pos;
  const plusFront = f[i] === '+';
  if (plusFront) i++;
  let stars = false;
  let dollar = false;
  let left = 0;
  if (f.startsWith('**$', i)) {
    stars = dollar = true;
    left = 3;
    i += 3;
  } else if (f.startsWith('**', i)) {
    stars = true;
    left = 2;
    i += 2;
  } else if (f.startsWith('$$', i)) {
    dollar = true;
    left = 2;
    i += 2;
  } else if (!(f[i] === '#' || (f[i] === '.' && f[i + 1] === '#'))) {
    return null;
  }
  let comma = false;
  while (f[i] === '#' || f[i] === ',') {
    if (f[i] === ',') comma = true;
    left++;
    i++;
  }
  let right = -1;
  if (f[i] === '.') {
    right = 0;
    i++;
    while (f[i] === '#') {
      right++;
      i++;
    }
  }
  let exp = false;
  if (f.startsWith('^^^^', i)) {
    exp = true;
    i += f.startsWith('^^^^^', i) ? 5 : 4;
  }
  let plusEnd = false;
  let minusEnd = false;
  if (!plusFront && f[i] === '+') {
    plusEnd = true;
    i++;
  } else if (!plusFront && f[i] === '-') {
    minusEnd = true;
    i++;
  }
  return { kind: 'num', plusFront, plusEnd, minusEnd, stars, dollar, comma, left, right, exp, length: i - pos };
}

function strField(f: string, pos: number): StrField | null {
  const c = f[pos];
  if (c === '!') return { kind: 'str', width: 1, length: 1 };
  if (c === '&') return { kind: 'str', width: -1, length: 1 };
  if (c === '\\') {
    let i = pos + 1;
    while (f[i] === ' ') i++;
    if (f[i] === '\\') return { kind: 'str', width: i - pos + 1, length: i - pos + 1 };
  }
  return null;
}

function withCommas(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function formatNum(field: NumField, n: number): string {
  const neg = n < 0;
  const abs = Math.abs(n);
  const R = Math.max(field.right, 0);
  const signed = field.plusFront || field.plusEnd || field.minusEnd;
  const signChar = neg ? '-' : field.plusFront || field.plusEnd ? '+' : '';
  const trail = field.plusEnd ? signChar : field.minusEnd ? (neg ? '-' : ' ') : '';

  let body: string;
  if (field.exp) {
    const reserved = signed ? 0 : 1;
    const intDigits = Math.max(field.left - reserved, 0);
    let e = abs === 0 ? 0 : Math.floor(Math.log10(abs)) - (intDigits - 1);
    let m = abs / 10 ** e;
    let text = m.toFixed(R);
    if (intDigits > 0 && text.split('.')[0]!.length > intDigits) {
      e++;
      m = abs / 10 ** e;
      text = m.toFixed(R);
    }
    if (intDigits === 0) text = text.replace(/^0/, '');
    if (field.right < 0) text = text.split('.')[0]!;
    const expText = `E${e < 0 ? '-' : '+'}${String(Math.abs(e)).padStart(2, '0')}`;
    const lead = field.plusFront ? signChar : signed ? '' : neg ? '-' : ' ';
    return lead + text + expText + trail;
  }

  let [intPart = '0', frac = ''] = abs.toFixed(R).split('.');
  const positions = field.left - (field.dollar ? 1 : 0);
  if (intPart === '0' && positions === 0) intPart = '';
  if (field.comma) intPart = withCommas(intPart);
  body = (field.dollar ? '$' : '') + intPart + (field.right >= 0 ? `.${frac}` : '');
  if (!signed && neg) body = `-${body}`;
  if (field.plusFront) body = signChar + body;
  const width = field.left + (field.right >= 0 ? field.right + 1 : 0) + (field.plusFront ? 1 : 0);
  if (body.length > width) return `%${body}${trail}`;
  return body.padStart(width, field.stars ? '*' : ' ') + trail;
}

function formatStr(field: StrField, s: string): string {
  if (field.width === -1) return s;
  if (field.width === 1) return s.slice(0, 1).padEnd(1);
  return s.slice(0, field.width).padEnd(field.width);
}

export function printUsing(format: string, values: readonly Value[]): string {
  let out = '';
  let pos = 0;
  let vi = 0;
  let sawField = false;
  for (;;) {
    if (pos >= format.length) {
      if (vi >= values.length) break;
      if (!sawField) fail(ErrorCode.IllegalFunctionCall);
      pos = 0;
    }
    const c = format[pos]!;
    if (c === '_') {
      out += format[pos + 1] ?? '_';
      pos += 2;
      continue;
    }
    const field = strField(format, pos) ?? numField(format, pos);
    if (!field) {
      out += c;
      pos++;
      continue;
    }
    sawField = true;
    if (vi >= values.length) break;
    const v = values[vi++]!;
    if (field.kind === 'str') {
      if (v.t !== 'str') fail(ErrorCode.TypeMismatch);
      out += formatStr(field, (v as { s: string }).s);
    } else {
      if (v.t === 'str') fail(ErrorCode.TypeMismatch);
      out += formatNum(field, (v as { n: number }).n);
    }
    pos += field.length;
  }
  if (!sawField) fail(ErrorCode.IllegalFunctionCall);
  return out;
}
