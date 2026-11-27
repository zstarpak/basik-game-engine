/**
 * GW-BASIC lexer: turns one source line into tokens.
 *
 * Every token keeps its original text and the whitespace before it, so LIST can
 * rebuild the line exactly (keywords and names in upper case). The lexer never
 * throws: bad input becomes an `error` token that the parser reports.
 */
import { RESERVED_WORDS } from './catalog';
import { ErrorCode } from './errors';
import type { NumType } from './values';

export type { NumType };

export type TokenKind =
  | 'keyword' // reserved word or registered extension; value = upper-case name
  | 'ident' // variable name; value = upper-case name including suffix
  | 'fn' // FNname; value = upper-case name after FN, including suffix
  | 'number' // value = text; see num/numType
  | 'string' // value = contents without quotes; see closed
  | 'op' // operator or punctuation; value = the characters
  | 'comment' // text after REM or ' ; value = comment text
  | 'data' // raw text after DATA up to an unquoted ':' ; value = that text
  | 'error'; // could not be lexed; see errorCode

export interface Token {
  readonly kind: TokenKind;
  /** Exact source text of the token. */
  readonly text: string;
  readonly value: string;
  /** Whitespace in the source directly before this token. */
  readonly ws: string;
  /** Column of the first character (0-based, in the full line). */
  readonly start: number;
  readonly end: number;
  readonly num?: number;
  readonly numType?: NumType;
  readonly closed?: boolean;
  readonly errorCode?: number;
}

export interface LexedLine {
  /** Leading line number, or null for a direct-mode line. */
  readonly lineNumber: number | null;
  readonly tokens: readonly Token[];
}

export interface LexOptions {
  /** Reserved words plus Host extensions. Defaults to the GW-BASIC catalogue. */
  readonly keywords?: ReadonlySet<string>;
  /** Do not read leading digits as a line number (standalone expressions). */
  readonly noLineNumber?: boolean;
}

/** Keywords that GW-BASIC listings often glue to a line number: GOTO100, THEN200. */
const LINE_NUMBER_KEYWORDS = [
  'GOSUB', 'GOTO', 'THEN', 'ELSE', 'RETURN', 'RESTORE', 'RESUME', 'RUN', 'LIST',
  'DELETE', 'EDIT', 'RENUM', 'AUTO', 'LLIST',
] as const;

const MAX_NAME_LENGTH = 40;
const TWO_CHAR_OPS = new Set(['<>', '><', '<=', '=<', '>=', '=>']);

const isLetter = (c: string | undefined): boolean => c !== undefined && /[A-Za-z]/.test(c);
const isDigit = (c: string | undefined): boolean => c !== undefined && c >= '0' && c <= '9';
const isNameChar = (c: string | undefined): boolean => c !== undefined && /[A-Za-z0-9.]/.test(c);
const isSpace = (c: string | undefined): boolean => c === ' ' || c === '\t';

export function lexLine(source: string, options: LexOptions = {}): LexedLine {
  const keywords = options.keywords ?? RESERVED_WORDS;
  const tokens: Token[] = [];
  let i = 0;
  let lineNumber: number | null = null;

  // Optional leading line number.
  while (isSpace(source[i])) i++;
  if (!options.noLineNumber && isDigit(source[i])) {
    const startDigits = i;
    while (isDigit(source[i])) i++;
    lineNumber = Number(source.slice(startDigits, i));
  } else {
    i = 0;
  }

  const push = (t: Omit<Token, 'end'> & { end?: number }) => {
    tokens.push({ ...t, end: t.end ?? t.start + t.text.length });
  };

  while (i < source.length) {
    const wsStart = i;
    while (isSpace(source[i])) i++;
    if (i >= source.length) break;
    const ws = source.slice(wsStart, i);
    const start = i;
    const c = source[i]!;

    if (isLetter(c)) {
      let j = i;
      while (isNameChar(source[j])) j++;
      const base = source.slice(i, j);
      const upper = base.toUpperCase();
      const next = source[j];
      const suffix = next === '$' || next === '%' || next === '!' || next === '#' ? next : '';

      if (suffix && keywords.has(upper + suffix)) {
        const text = source.slice(i, j + 1);
        push({ kind: 'keyword', text, value: upper + suffix, ws, start });
        i = j + 1;
      } else if (keywords.has(upper)) {
        push({ kind: 'keyword', text: base, value: upper, ws, start });
        i = j;
      } else if (upper.startsWith('FN') && upper.length > 2) {
        const text = source.slice(i, j + suffix.length);
        push({ kind: 'fn', text, value: upper.slice(2) + suffix, ws, start });
        i = j + suffix.length;
      } else {
        const split = LINE_NUMBER_KEYWORDS.find(
          (kw) => keywords.has(kw) && upper.startsWith(kw) && /^\d+$/.test(upper.slice(kw.length)),
        );
        if (split && !suffix) {
          const kwText = base.slice(0, split.length);
          const digits = base.slice(split.length);
          push({ kind: 'keyword', text: kwText, value: split, ws, start });
          push(numberToken(digits, '', start + split.length));
          i = j;
        } else {
          const text = source.slice(i, j + suffix.length);
          const value = upper + suffix;
          if (upper.length > MAX_NAME_LENGTH) {
            push({ kind: 'error', text, value, ws, start, errorCode: ErrorCode.SyntaxError });
          } else {
            push({ kind: 'ident', text, value, ws, start });
          }
          i = j + suffix.length;
        }
      }

      // REM and DATA swallow raw text.
      const last = tokens[tokens.length - 1]!;
      if (last.kind === 'keyword' && last.value === 'REM') {
        const rest = source.slice(i);
        if (rest.length > 0) push({ kind: 'comment', text: rest, value: rest, ws: '', start: i });
        i = source.length;
      } else if (last.kind === 'keyword' && last.value === 'DATA') {
        const end = findStatementEnd(source, i);
        const raw = source.slice(i, end);
        if (raw.length > 0) push({ kind: 'data', text: raw, value: raw, ws: '', start: i });
        i = end;
      }
      continue;
    }

    if (isDigit(c) || (c === '.' && isDigit(source[i + 1]))) {
      const end = scanNumber(source, i);
      push(numberToken(source.slice(i, end), ws, start));
      i = end;
      continue;
    }

    if (c === '&') {
      const end = scanRadix(source, i);
      push(radixToken(source.slice(i, end), ws, start));
      i = end;
      continue;
    }

    if (c === '"') {
      const close = source.indexOf('"', i + 1);
      const closed = close !== -1;
      const end = closed ? close + 1 : source.length;
      const text = source.slice(i, end);
      const value = closed ? source.slice(i + 1, close) : source.slice(i + 1);
      push({ kind: 'string', text, value, ws, start, closed });
      i = end;
      continue;
    }

    if (c === "'") {
      const text = source.slice(i);
      push({ kind: 'comment', text, value: text.slice(1), ws, start });
      i = source.length;
      continue;
    }

    if (c === '?') {
      push({ kind: 'keyword', text: '?', value: 'PRINT', ws, start });
      i++;
      continue;
    }

    const two = source.slice(i, i + 2);
    if (TWO_CHAR_OPS.has(two)) {
      push({ kind: 'op', text: two, value: two, ws, start });
      i += 2;
      continue;
    }

    push({ kind: 'op', text: c, value: c, ws, start });
    i++;
  }

  return { lineNumber, tokens };
}

/** Index of the first unquoted ':' at or after `from`, or the line length. */
function findStatementEnd(source: string, from: number): number {
  let inString = false;
  for (let j = from; j < source.length; j++) {
    const ch = source[j];
    if (ch === '"') inString = !inString;
    else if (ch === ':' && !inString) return j;
  }
  return source.length;
}

function scanNumber(source: string, i: number): number {
  let j = i;
  while (isDigit(source[j])) j++;
  if (source[j] === '.') {
    j++;
    while (isDigit(source[j])) j++;
  }
  const e = source[j];
  if (e === 'E' || e === 'e' || e === 'D' || e === 'd') {
    let k = j + 1;
    if (source[k] === '+' || source[k] === '-') k++;
    if (isDigit(source[k])) {
      while (isDigit(source[k])) k++;
      j = k;
    }
  }
  const s = source[j];
  if (s === '%' || s === '!' || s === '#') j++;
  return j;
}

function numberToken(text: string, ws: string, start: number): Token {
  const base = { kind: 'number' as const, text, value: text, ws, start, end: start + text.length };
  const last = text[text.length - 1];
  const suffix = last === '%' || last === '!' || last === '#' ? last : '';
  const body = suffix ? text.slice(0, -1) : text;
  const expMatch = /[EeDd]/.exec(body);
  const mantissa = expMatch ? body.slice(0, expMatch.index) : body;
  const value = Number(body.replace(/[Dd]/, 'e'));

  let numType: NumType;
  if (suffix === '%') numType = 'int';
  else if (suffix === '!') numType = 'sng';
  else if (suffix === '#') numType = 'dbl';
  else if (expMatch) numType = /[Dd]/.test(expMatch[0]) ? 'dbl' : 'sng';
  else {
    const significant = mantissa.replace('.', '').replace(/^0+/, '');
    if (significant.length > 7) numType = 'dbl';
    else if (!mantissa.includes('.') && value >= -32768 && value <= 32767) numType = 'int';
    else numType = 'sng';
  }

  if (numType === 'int') {
    const rounded = Math.sign(value) * Math.floor(Math.abs(value) + 0.5);
    if (rounded < -32768 || rounded > 32767) {
      return { ...base, kind: 'error', errorCode: ErrorCode.Overflow };
    }
    return { ...base, num: rounded, numType };
  }
  const stored = numType === 'sng' ? Math.fround(value) : value;
  if (!Number.isFinite(stored)) return { ...base, kind: 'error', errorCode: ErrorCode.Overflow };
  return { ...base, num: stored, numType };
}

function scanRadix(source: string, i: number): number {
  let j = i + 1;
  const marker = source[j];
  if (marker === 'H' || marker === 'h') {
    j++;
    while (j < source.length && /[0-9A-Fa-f]/.test(source[j]!)) j++;
  } else {
    if (marker === 'O' || marker === 'o') j++;
    while (j < source.length && /[0-7]/.test(source[j]!)) j++;
  }
  return j;
}

function radixToken(text: string, ws: string, start: number): Token {
  const base = { kind: 'number' as const, text, value: text, ws, start, end: start + text.length };
  const marker = text[1];
  const hex = marker === 'H' || marker === 'h';
  const digits = hex ? text.slice(2) : marker === 'O' || marker === 'o' ? text.slice(2) : text.slice(1);
  if (digits.length === 0) return { ...base, kind: 'error', errorCode: ErrorCode.SyntaxError };
  const raw = parseInt(digits, hex ? 16 : 8);
  if (raw > 0xffff) return { ...base, kind: 'error', errorCode: ErrorCode.Overflow };
  // 16-bit two's complement, as in GW-BASIC: &HFFFF is -1.
  const num = raw > 0x7fff ? raw - 0x10000 : raw;
  return { ...base, num, numType: 'int' };
}

/**
 * Rebuild a line for LIST: keywords and names upper case, original spacing,
 * strings, comments and DATA unchanged. Always one space after the line number.
 */
export function detokenize(line: LexedLine): string {
  let out = '';
  line.tokens.forEach((t, index) => {
    const ws = index === 0 ? '' : t.ws;
    out += ws + tokenListText(t);
    // '?' lists as PRINT; keep it from fusing with a following name or number.
    const next = line.tokens[index + 1];
    if (t.kind === 'keyword' && t.text === '?' && next && next.ws === '' && startsWord(next)) {
      out += ' ';
    }
  });
  if (line.lineNumber === null) return out;
  if (out.length === 0) return `${line.lineNumber}`;
  // One space after the line number; any extra spaces typed there are kept as indentation.
  const indent = line.tokens[0]?.ws.slice(1) ?? '';
  return `${line.lineNumber} ${indent}${out}`;
}

function startsWord(t: Token): boolean {
  return t.kind === 'ident' || t.kind === 'keyword' || t.kind === 'fn' || t.kind === 'number';
}

function tokenListText(t: Token): string {
  switch (t.kind) {
    case 'keyword':
      return t.text === '?' ? 'PRINT' : t.text.toUpperCase();
    case 'ident':
    case 'fn':
    case 'number':
      return t.text.toUpperCase();
    default:
      return t.text;
  }
}
