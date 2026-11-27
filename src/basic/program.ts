/**
 * Program store: numbered lines, LIST, and loading programs and event scripts.
 */
import type { LineAst } from './ast';
import { BasicError, ErrorCode, errorMessage } from './errors';
import { detokenize, lexLine } from './lexer';
import { keywordsFor, parseLexed, type ParseOptions } from './parser';

export const MAX_LINE_NUMBER = 65529;

export interface Diagnostic {
  readonly scriptId: string;
  /** BASIC line number (auto-numbered for scripts), or null when the line has none. */
  readonly line: number | null;
  /** 0-based row in the source text. */
  readonly row: number;
  /** 0-based column in that row. */
  readonly column: number;
  readonly code: number;
  readonly message: string;
}

export interface LineRange {
  readonly from: number | null;
  readonly to: number | null;
}

/** Lex and parse one source line with the given extensions. */
export function parseSourceLine(source: string, options: ParseOptions = {}): LineAst {
  return parseLexed(lexLine(source, { keywords: keywordsFor(options) }), options);
}

/** LIST text of a line; auto-numbered script lines get their number in front. */
export function listLine(line: LineAst): string {
  return detokenize({ lineNumber: line.number, tokens: line.lexed.tokens });
}

export class ProgramStore {
  private readonly lines = new Map<number, LineAst>();
  private sorted: number[] | null = [];
  /** Bumped on every edit, so compiled code and CONT can tell the program changed. */
  version = 0;

  constructor(readonly parseOptions: ParseOptions = {}) {}

  get size(): number {
    return this.lines.size;
  }

  /** Store, replace or (for an empty line) delete a numbered line. */
  setLine(line: LineAst): void {
    const n = line.number;
    if (n === null) throw new Error('setLine needs a numbered line');
    if (n > MAX_LINE_NUMBER) throw new BasicError(ErrorCode.SyntaxError);
    if (line.lexed.tokens.length === 0) {
      if (!this.lines.delete(n)) throw new BasicError(ErrorCode.UndefinedLineNumber);
      this.sorted = null;
    } else {
      if (!this.lines.has(n)) this.sorted = null;
      this.lines.set(n, line);
    }
    this.version++;
  }

  get(n: number): LineAst | undefined {
    return this.lines.get(n);
  }

  has(n: number): boolean {
    return this.lines.has(n);
  }

  /** Line numbers in ascending order. */
  numbers(): readonly number[] {
    if (!this.sorted) this.sorted = [...this.lines.keys()].sort((a, b) => a - b);
    return this.sorted;
  }

  /** Lines in ascending order. */
  all(): LineAst[] {
    return this.numbers().map((n) => this.lines.get(n)!);
  }

  clear(): void {
    this.lines.clear();
    this.sorted = [];
    this.version++;
  }

  /** Delete every line in [from, to]. Returns how many were deleted. */
  deleteRange(from: number, to: number): number {
    let n = 0;
    for (const k of [...this.lines.keys()]) {
      if (k >= from && k <= to) {
        this.lines.delete(k);
        n++;
      }
    }
    this.sorted = null;
    this.version++;
    return n;
  }

  /** Replace the whole program (RENUM). */
  replaceAll(lines: readonly LineAst[]): void {
    this.lines.clear();
    for (const l of lines) if (l.number !== null) this.lines.set(l.number, l);
    this.sorted = null;
    this.version++;
  }

  /**
   * Add numbered rows from `text` to the program (MERGE, and LOAD after a clear).
   * Stops at the first row without a line number and returns error 66 for it.
   */
  merge(text: string): number | null {
    for (const source of splitRows(text)) {
      if (source.trim() === '') continue;
      const line = parseSourceLine(source, this.parseOptions);
      if (line.number === null) {
        this.version++;
        return ErrorCode.DirectStatementInFile;
      }
      if (line.number > MAX_LINE_NUMBER) continue;
      if (line.lexed.tokens.length === 0) this.lines.delete(line.number);
      else this.lines.set(line.number, line);
      this.sorted = null;
    }
    this.version++;
    return null;
  }

  list(range: LineRange = { from: null, to: null }): string[] {
    const from = range.from ?? 0;
    const to = range.to ?? MAX_LINE_NUMBER;
    return this.numbers()
      .filter((n) => n >= from && n <= to)
      .map((n) => listLine(this.lines.get(n)!));
  }

  /**
   * Replace the program with `text` (one numbered line per row, as in a saved
   * ASCII program). Rows without a line number give error 66 "Direct statement in file".
   */
  load(text: string, scriptId = 'program'): Diagnostic[] {
    this.clear();
    const diagnostics: Diagnostic[] = [];
    splitRows(text).forEach((source, row) => {
      if (source.trim() === '') return;
      const line = parseSourceLine(source, this.parseOptions);
      if (line.number === null) {
        diagnostics.push(diag(scriptId, null, row, 0, ErrorCode.DirectStatementInFile));
        return;
      }
      if (line.number > MAX_LINE_NUMBER) {
        diagnostics.push(diag(scriptId, line.number, row, 0, ErrorCode.SyntaxError));
        return;
      }
      if (line.lexed.tokens.length === 0) {
        if (this.lines.delete(line.number)) this.sorted = null;
        return;
      }
      if (!this.lines.has(line.number)) this.sorted = null;
      this.lines.set(line.number, line);
      for (const e of line.errors) diagnostics.push(diag(scriptId, line.number, row, e.col, e.code));
    });
    this.version++;
    return diagnostics;
  }
}

export interface LoadedScript {
  readonly id: string;
  /** Lines in ascending order. */
  readonly lines: readonly LineAst[];
  readonly diagnostics: readonly Diagnostic[];
}

/**
 * Load an event script. Either every non-blank row has a line number, or none has;
 * unnumbered rows are numbered 10 x (row + 1), so line 30 is always the third row.
 * Mixing styles is error 2 at the first unnumbered row. All syntax errors are reported.
 */
export function loadScript(id: string, text: string, options: ParseOptions = {}): LoadedScript {
  const rows = splitRows(text);
  const parsed = rows.map((source, row) => (source.trim() === '' ? null : { row, line: parseSourceLine(source, options) }));
  const present = parsed.filter((p): p is { row: number; line: LineAst } => p !== null);
  const numbered = present.filter((p) => p.line.number !== null).length;

  if (numbered > 0 && numbered < present.length) {
    const first = present.find((p) => p.line.number === null)!;
    return { id, lines: [], diagnostics: [diag(id, null, first.row, 0, ErrorCode.SyntaxError)] };
  }

  const byNumber = new Map<number, LineAst>();
  const diagnostics: Diagnostic[] = [];
  for (const { row, line } of present) {
    const number = line.number ?? 10 * (row + 1);
    if (number > MAX_LINE_NUMBER) {
      diagnostics.push(diag(id, number, row, 0, ErrorCode.SyntaxError));
      continue;
    }
    byNumber.set(number, { ...line, number });
    for (const e of line.errors) diagnostics.push(diag(id, number, row, e.col, e.code));
  }
  const lines = [...byNumber.keys()].sort((a, b) => a - b).map((n) => byNumber.get(n)!);
  return { id, lines, diagnostics };
}

function splitRows(text: string): string[] {
  return text.split(/\r\n|\r|\n/);
}

function diag(scriptId: string, line: number | null, row: number, column: number, code: number): Diagnostic {
  return { scriptId, line, row, column, code, message: errorMessage(code) };
}
