/**
 * RENUM [new][,[old][,inc]]: renumber lines from `old` onwards and rewrite every line
 * reference (GOTO, GOSUB, THEN, ELSE, ON ... GOTO/GOSUB lists, ON ERROR GOTO, RESTORE,
 * RESUME, RUN). References to missing lines are kept and reported.
 */
import type { LineAst } from './ast';
import { BasicError, ErrorCode } from './errors';
import { detokenize, type Token } from './lexer';
import type { ParseOptions } from './parser';
import { MAX_LINE_NUMBER, parseSourceLine } from './program';

const REF_KEYWORDS = new Set(['GOTO', 'GOSUB', 'THEN', 'ELSE', 'RESTORE', 'RESUME', 'RUN']);
const LIST_KEYWORDS = new Set(['GOTO', 'GOSUB']);

const isLineNumber = (t: Token | undefined) => t?.kind === 'number' && /^\d+$/.test(t.text);

/** Token indexes in `tokens` that hold line references. */
export function lineReferences(tokens: readonly Token[]): number[] {
  const refs: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (t.kind !== 'keyword' || !REF_KEYWORDS.has(t.value)) continue;
    let j = i + 1;
    if (!isLineNumber(tokens[j])) continue;
    if (t.value === 'RESUME' && tokens[j]!.text === '0') continue;
    refs.push(j);
    if (!LIST_KEYWORDS.has(t.value)) continue;
    // ON n GOTO 10, 20, 30
    while (tokens[j + 1]?.kind === 'op' && tokens[j + 1]!.value === ',' && isLineNumber(tokens[j + 2])) {
      j += 2;
      refs.push(j);
    }
  }
  return refs;
}

export interface RenumResult {
  readonly lines: LineAst[];
  /** "Undefined line n in m" messages. */
  readonly warnings: string[];
}

export function renumber(
  lines: readonly LineAst[],
  newStart: number,
  oldStart: number,
  inc: number,
  options: ParseOptions,
): RenumResult {
  if (inc < 1 || newStart < 0) throw new BasicError(ErrorCode.IllegalFunctionCall);
  const mapping = new Map<number, number>();
  let next = newStart;
  let highestKept = -1;
  for (const l of lines) {
    const n = l.number!;
    if (n < oldStart) {
      highestKept = Math.max(highestKept, n);
      continue;
    }
    mapping.set(n, next);
    next += inc;
  }
  const last = next - inc;
  if (mapping.size > 0 && (last > MAX_LINE_NUMBER || newStart <= highestKept)) {
    throw new BasicError(ErrorCode.IllegalFunctionCall);
  }

  const exists = new Set(lines.map((l) => l.number!));
  const warnings: string[] = [];
  const out = lines.map((l) => {
    const oldNumber = l.number!;
    const number = mapping.get(oldNumber) ?? oldNumber;
    const tokens = [...l.lexed.tokens];
    for (const i of lineReferences(tokens)) {
      const t = tokens[i]!;
      const target = Number(t.text);
      if (!exists.has(target)) {
        warnings.push(`Undefined line ${target} in ${oldNumber}`);
        continue;
      }
      const mapped = mapping.get(target);
      if (mapped !== undefined) tokens[i] = { ...t, text: String(mapped), value: String(mapped) };
    }
    return parseSourceLine(detokenize({ lineNumber: number, tokens }), options);
  });
  out.sort((a, b) => a.number! - b.number!);
  return { lines: out, warnings };
}
