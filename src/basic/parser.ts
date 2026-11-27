/**
 * GW-BASIC parser: one lexed line -> LineAst.
 *
 * Statements use recursive descent; expressions use Pratt parsing with the
 * GW-BASIC precedence table. Parsing stops at the first error: the statements
 * before it are kept and a `syntaxError` statement takes the place of the rest,
 * so the error is raised when that point is reached (as in GW-BASIC). The error
 * is also returned in `errors` so editors can show it before the program runs.
 */
import type {
  Args, BinaryOp, Coord, DataItem, Expr, LineAst, PrintItem, Stmt, Suffix, SyntaxIssue, VarRef,
} from './ast';
export type { Coord };
import { keywordInfo, RESERVED_WORDS } from './catalog';
import { BasicError, ErrorCode } from './errors';
import { lexLine, type LexedLine, type Token } from './lexer';

export type ExtensionKind = 'statement' | 'function';

export interface ParseOptions {
  /** Host extensions by upper-case name. Their names are also lexed as keywords. */
  readonly extensions?: ReadonlyMap<string, ExtensionKind>;
}

const MAX_LINE_NUMBER = 65529;

/** Binding powers for binary operators (higher binds tighter). */
const BINARY_BP: Readonly<Record<string, number>> = {
  IMP: 1, EQV: 2, XOR: 3, OR: 4, AND: 5,
  '=': 7, '<>': 7, '><': 7, '<': 7, '>': 7, '<=': 7, '=<': 7, '>=': 7, '=>': 7,
  '+': 8, '-': 8, MOD: 9, '\\': 10, '*': 11, '/': 11, '^': 13,
};
const NOT_BP = 6;
const UNARY_MINUS_BP = 12;

const REL_CANON: Readonly<Record<string, BinaryOp>> = {
  '=': '=', '<>': '<>', '><': '<>', '<': '<', '>': '>', '<=': '<=', '=<': '<=', '>=': '>=', '=>': '>=',
};

/** Functions that take no parenthesised arguments. */
const NO_PAREN_FUNCTIONS = new Set([
  'CSRLIN', 'DATE$', 'ERDEV', 'ERDEV$', 'ERL', 'ERR', 'INKEY$', 'TIME$', 'TIMER',
]);
/** RND may be written with or without an argument. */
const OPTIONAL_PAREN_FUNCTIONS = new Set(['RND']);

/** Statements whose arguments are a plain, optional, comma-separated list. */
const PLAIN_STATEMENTS = new Set([
  'AUTO', 'BEEP', 'CHDIR', 'CLEAR', 'CLOSE', 'CLS', 'COLOR', 'CONT', 'DRAW', 'EDIT', 'END', 'ERROR', 'FILES',
  'KILL', 'LOAD', 'LOCATE', 'MERGE', 'MKDIR', 'NEW', 'PCOPY', 'PLAY', 'RANDOMIZE', 'RENUM', 'RESET', 'RMDIR', 'RUN',
  'SAVE', 'SCREEN', 'SOUND', 'STOP', 'SYSTEM', 'TROFF', 'TRON', 'WIDTH',
]);

const RANGE_STATEMENTS = new Set(['LIST', 'LLIST', 'DELETE']);

const DEF_TYPES = { DEFINT: 'int', DEFSNG: 'sng', DEFDBL: 'dbl', DEFSTR: 'str' } as const;

class ParseFailure extends Error {
  constructor(readonly code: number, readonly col: number) {
    super(`parse error ${code} at ${col}`);
  }
}

const keywordCache = new WeakMap<ReadonlyMap<string, ExtensionKind>, ReadonlySet<string>>();

/** Reserved words plus the extension names in `options`, for the lexer. */
export function keywordsFor(options: ParseOptions): ReadonlySet<string> {
  const ext = options.extensions;
  if (!ext || ext.size === 0) return RESERVED_WORDS;
  let set = keywordCache.get(ext);
  if (!set) {
    set = new Set([...RESERVED_WORDS, ...ext.keys()]);
    keywordCache.set(ext, set);
  }
  return set;
}

export function parseLine(source: string, options: ParseOptions = {}): LineAst {
  return parseLexed(lexLine(source, { keywords: keywordsFor(options) }), options);
}

export function parseLexed(lexed: LexedLine, options: ParseOptions = {}): LineAst {
  const p = new Parser(lexed.tokens, options.extensions ?? new Map());
  const stmts: Stmt[] = [];
  const errors: SyntaxIssue[] = [];
  try {
    p.statementList(stmts, false);
    p.expectEnd(); // e.g. junk after IF ... THEN 100
  } catch (e) {
    if (!(e instanceof ParseFailure)) throw e;
    errors.push({ code: e.code, col: e.col });
    stmts.push({ k: 'syntaxError', code: e.code, col: e.col });
  }
  return { number: lexed.lineNumber, stmts, lexed, errors };
}

/** Parse a standalone expression (used by tests and the editor). */
export function parseExpression(source: string, options: ParseOptions = {}): Expr {
  const { tokens } = lexLine(source, { keywords: keywordsFor(options), noLineNumber: true });
  const p = new Parser(tokens, options.extensions ?? new Map());
  try {
    const e = p.expr();
    p.expectEnd();
    return e;
  } catch (e) {
    if (e instanceof ParseFailure) throw new BasicError(e.code, e.col);
    throw e;
  }
}

function splitSuffix(value: string): { name: string; suffix: Suffix } {
  const last = value[value.length - 1];
  if (last === '$' || last === '%' || last === '!' || last === '#') {
    return { name: value.slice(0, -1), suffix: last };
  }
  return { name: value, suffix: '' };
}

class Parser {
  private pos = 0;

  constructor(
    private readonly tokens: readonly Token[],
    private readonly extensions: ReadonlyMap<string, ExtensionKind>,
  ) {}

  // ------------------------------------------------------------- token helpers

  private peek(offset = 0): Token | undefined {
    return this.tokens[this.pos + offset];
  }

  private next(): Token | undefined {
    return this.tokens[this.pos++];
  }

  private col(): number {
    const t = this.peek();
    if (t) return t.start;
    const last = this.tokens[this.tokens.length - 1];
    return last ? last.end : 0;
  }

  private fail(code: number = ErrorCode.SyntaxError, col = this.col()): never {
    throw new ParseFailure(code, col);
  }

  private isOp(value: string, offset = 0): boolean {
    const t = this.peek(offset);
    return t !== undefined && t.kind === 'op' && t.value === value;
  }

  private isKw(value: string, offset = 0): boolean {
    const t = this.peek(offset);
    return t !== undefined && t.kind === 'keyword' && t.value === value;
  }

  private isIdent(value: string): boolean {
    const t = this.peek();
    return t !== undefined && t.kind === 'ident' && t.value === value;
  }

  private acceptOp(value: string): boolean {
    if (!this.isOp(value)) return false;
    this.pos++;
    return true;
  }

  private acceptKw(value: string): boolean {
    if (!this.isKw(value)) return false;
    this.pos++;
    return true;
  }

  private expectOp(value: string): void {
    if (!this.acceptOp(value)) this.fail();
  }

  private expectKw(value: string): void {
    if (!this.acceptKw(value)) this.fail();
  }

  /** End of the current statement: end of line, ':', ELSE or a ' comment. */
  private atStmtEnd(): boolean {
    const t = this.peek();
    return t === undefined || (t.kind === 'op' && t.value === ':') || (t.kind === 'keyword' && t.value === 'ELSE') || t.kind === 'comment';
  }

  expectEnd(): void {
    if (this.peek() !== undefined) this.fail();
  }

  /** Skip to the end of the statement, keeping track of brackets. */
  private skipStatement(): void {
    let depth = 0;
    while (this.peek() !== undefined) {
      const t = this.peek()!;
      if (depth === 0 && this.atStmtEnd()) return;
      if (t.kind === 'op' && t.value === '(') depth++;
      if (t.kind === 'op' && t.value === ')') depth = Math.max(0, depth - 1);
      this.pos++;
    }
  }

  // ------------------------------------------------------------- statements

  /** Parse statements until the end of the line, or until ELSE when `stopAtElse`. */
  statementList(out: Stmt[], stopAtElse: boolean): void {
    for (;;) {
      const t = this.peek();
      if (t === undefined) return;
      if (t.kind === 'op' && t.value === ':') {
        this.pos++;
        continue;
      }
      if (t.kind === 'comment') {
        this.pos++;
        out.push({ k: 'rem', text: t.value, col: t.start });
        return;
      }
      if (t.kind === 'keyword' && t.value === 'ELSE') {
        if (stopAtElse) return;
        // A stray ELSE outside IF skips the rest of the line, as in GW-BASIC.
        out.push({ k: 'rem', text: '', col: t.start });
        this.pos = this.tokens.length;
        return;
      }
      const stmt = this.statement();
      out.push(stmt);
      if (stmt.k === 'if') return; // IF owns the rest of the line
      if (!this.atStmtEnd()) this.fail();
    }
  }

  private statement(): Stmt {
    const t = this.peek()!;
    const col = t.start;

    if (t.kind === 'error') this.fail(t.errorCode ?? ErrorCode.SyntaxError);
    if (t.kind === 'ident') return { ...this.assignment(), col };
    if (t.kind !== 'keyword') this.fail();

    const name = t.value;
    const ext = this.extensions.get(name);
    if (ext === 'statement') {
      this.pos++;
      return { k: 'ext', name, args: this.argList(), col };
    }

    switch (name) {
      case 'LET':
        this.pos++;
        return { ...this.assignment(), col };
      case 'PRINT':
        this.pos++;
        return { ...this.print(), col };
      case 'WRITE':
        this.pos++;
        return { ...this.write(), col };
      case 'INPUT':
        this.pos++;
        return { ...this.input(), col };
      case 'LINE':
        this.pos++;
        if (this.acceptKw('INPUT')) return { ...this.lineInput(), col };
        return { ...this.graphicsLine(), col };
      case 'IF':
        this.pos++;
        return { ...this.ifStatement(), col };
      case 'GOTO':
        this.pos++;
        return { k: 'goto', line: this.lineNumber(), col };
      case 'GOSUB':
        this.pos++;
        return { k: 'gosub', line: this.lineNumber(), col };
      case 'ON':
        this.pos++;
        return this.onStatement(col);
      case 'RETURN':
        this.pos++;
        return { k: 'return', line: this.atStmtEnd() ? null : this.lineNumber(), col };
      case 'FOR':
        this.pos++;
        return { ...this.forStatement(), col };
      case 'NEXT':
        this.pos++;
        return { k: 'next', counters: this.atStmtEnd() ? [] : this.varList(false), col };
      case 'WHILE':
        this.pos++;
        return { k: 'while', cond: this.expr(), col };
      case 'WEND':
        this.pos++;
        return { k: 'wend', col };
      case 'REM': {
        this.pos++;
        const c = this.peek();
        const text = c?.kind === 'comment' ? (this.pos++, c.value) : '';
        return { k: 'rem', text, col };
      }
      case 'DATA': {
        this.pos++;
        const d = this.peek();
        const raw = d?.kind === 'data' ? (this.pos++, d.value) : '';
        return { k: 'data', items: parseDataItems(raw), col };
      }
      case 'READ':
        this.pos++;
        return { k: 'read', targets: this.varList(true), col };
      case 'RESTORE':
        this.pos++;
        return { k: 'restore', line: this.atStmtEnd() ? null : this.lineNumber(), col };
      case 'DIM':
        this.pos++;
        return { k: 'dim', arrays: this.dimList(), col };
      case 'ERASE':
        this.pos++;
        return { k: 'erase', names: this.varList(false), col };
      case 'OPTION':
        this.pos++;
        return { ...this.optionBase(), col };
      case 'DEFINT':
      case 'DEFSNG':
      case 'DEFDBL':
      case 'DEFSTR':
        this.pos++;
        return { k: 'defType', type: DEF_TYPES[name], ranges: this.letterRanges(), col };
      case 'DEF':
        this.pos++;
        return this.defStatement(col);
      case 'SWAP': {
        this.pos++;
        const a = this.varRef(true);
        this.expectOp(',');
        return { k: 'swap', a, b: this.varRef(true), col };
      }
      case 'RESUME':
        this.pos++;
        return { ...this.resume(), col };
      case 'PSET':
      case 'PRESET': {
        this.pos++;
        const at = this.coord();
        const color = this.acceptOp(',') ? this.optionalExpr() : null;
        return { k: 'pset', reset: name === 'PRESET', at, color, col };
      }
      case 'CIRCLE': {
        this.pos++;
        const at = this.coord();
        this.expectOp(',');
        const radius = this.expr();
        const rest = this.acceptOp(',') ? this.argList() : [];
        return { k: 'circle', at, radius, rest, col };
      }
      case 'PAINT': {
        this.pos++;
        const at = this.coord();
        const rest = this.acceptOp(',') ? this.argList() : [];
        return { k: 'paint', at, rest, col };
      }
      case 'MID$':
        this.pos++;
        return { ...this.midAssign(), col };
      case 'OPEN':
        this.pos++;
        return { ...this.openStatement(), col };
      case 'NAME': {
        this.pos++;
        const from = this.expr();
        this.expectKw('AS');
        return { k: 'name', from, to: this.expr(), col };
      }
      case 'VIEW':
      case 'WINDOW': {
        this.pos++;
        if (name === 'VIEW' && this.isKw('PRINT')) break; // VIEW PRINT: text viewport, not built
        const screen = this.acceptKw('SCREEN');
        let from: Coord | null = null;
        let to: Coord | null = null;
        if (!this.atStmtEnd()) {
          from = this.coord();
          this.expectOp('-');
          to = this.coord();
        }
        if (name === 'WINDOW') return { k: 'window', screen, from, to, col };
        let fill: Expr | null = null;
        let border: Expr | null = null;
        if (this.acceptOp(',')) {
          fill = this.optionalExpr();
          if (this.acceptOp(',')) border = this.expr();
        }
        return { k: 'view', screen, from, to, fill, border, col };
      }
      case 'PALETTE': {
        this.pos++;
        if (this.isKw('USING')) break; // PALETTE USING array: not built
        if (this.atStmtEnd()) return { k: 'palette', attr: null, color: null, col };
        const attr = this.expr();
        this.expectOp(',');
        return { k: 'palette', attr, color: this.expr(), col };
      }
      case 'FIELD': {
        this.pos++;
        this.acceptOp('#');
        const file = this.expr();
        const fields: { width: Expr; target: VarRef }[] = [];
        while (this.acceptOp(',')) {
          const width = this.expr();
          this.expectKw('AS');
          fields.push({ width, target: this.varRef(false) });
        }
        return { k: 'field', file, fields, col };
      }
      case 'LSET':
      case 'RSET': {
        this.pos++;
        const target = this.varRef(true);
        this.expectOp('=');
        return { k: 'lset', right: name === 'RSET', target, expr: this.expr(), col };
      }
      case 'GET':
      case 'PUT': {
        if (!this.isOp('(', 1) && !this.isKw('STEP', 1)) {
          this.pos++;
          this.acceptOp('#');
          const file = this.expr();
          const record = this.acceptOp(',') ? this.expr() : null;
          return { k: 'record', put: name === 'PUT', file, record, col };
        }
        this.pos++;
        if (name === 'GET') {
          const from = this.coord();
          this.expectOp('-');
          const to = this.coord();
          this.expectOp(',');
          return { k: 'gget', from, to, array: this.varRef(true), col };
        }
        const at = this.coord();
        this.expectOp(',');
        const array = this.varRef(true);
        let action: 'PSET' | 'PRESET' | 'AND' | 'OR' | 'XOR' = 'XOR';
        if (this.acceptOp(',')) {
          const t = this.next();
          if (!t || !['PSET', 'PRESET', 'AND', 'OR', 'XOR'].includes(t.value)) this.fail();
          action = t!.value as typeof action;
        }
        return { k: 'gput', at, array, action, col };
      }
      case 'KEY':
        this.pos++;
        return { ...this.keyStatement(), col };
      case 'TIMER':
        if (this.peek(1)?.kind === 'keyword' && ['ON', 'OFF', 'STOP'].includes(this.peek(1)!.value)) {
          this.pos++;
          const state = this.next()!.value as 'ON' | 'OFF' | 'STOP';
          return { k: 'trapState', source: 'TIMER', arg: null, state, col };
        }
        this.fail();
    }

    if (RANGE_STATEMENTS.has(name)) {
      this.pos++;
      return { ...this.range(name), col };
    }
    if (PLAIN_STATEMENTS.has(name)) {
      this.pos++;
      return { k: 'cmd', name, args: this.argList(), col };
    }

    const info = keywordInfo(name);
    if (info && (info.roles.includes('statement') || info.roles.includes('command'))) {
      // Hardware statements and statements with syntax Basik does not run yet:
      // accept the text so old listings load, raise Advanced Feature when run.
      this.pos++;
      this.skipStatement();
      return { k: 'advanced', name, col };
    }
    return this.fail();
  }

  private assignment(): { k: 'let'; target: VarRef; expr: Expr } {
    const target = this.varRef(true);
    this.expectOp('=');
    return { k: 'let', target, expr: this.expr() };
  }

  private fileNumber(): Expr | null {
    if (!this.acceptOp('#')) return null;
    const e = this.expr();
    this.expectOp(',');
    return e;
  }

  private print(): Stmt {
    const file = this.fileNumber();
    let using: Expr | null = null;
    if (this.acceptKw('USING')) {
      using = this.expr();
      this.expectOp(';');
    }
    const items: PrintItem[] = [];
    while (!this.atStmtEnd()) {
      if (this.acceptOp(';')) items.push({ k: 'sep', sep: ';' });
      else if (this.acceptOp(',')) items.push({ k: 'sep', sep: ',' });
      else if (this.isKw('TAB') || this.isKw('SPC')) {
        const k = this.next()!.value === 'TAB' ? 'tab' : 'spc';
        this.expectOp('(');
        const expr = this.expr();
        this.expectOp(')');
        items.push({ k, expr });
      } else items.push({ k: 'expr', expr: this.expr() });
    }
    return { k: 'print', file, using, items, col: 0 };
  }

  private write(): Stmt {
    const file = this.fileNumber();
    const exprs: Expr[] = [];
    if (!this.atStmtEnd()) {
      do exprs.push(this.expr());
      while (this.acceptOp(','));
    }
    return { k: 'write', file, exprs, col: 0 };
  }

  private promptAndFlags(): { keepLine: boolean; prompt: string | null; question: boolean } {
    const keepLine = this.acceptOp(';');
    let prompt: string | null = null;
    let question = true;
    const t = this.peek();
    if (t?.kind === 'string' && (this.isOp(';', 1) || this.isOp(',', 1))) {
      prompt = t.value;
      this.pos++;
      question = this.next()!.value === ';';
    }
    return { keepLine, prompt, question };
  }

  private input(): Stmt {
    if (this.acceptOp('#')) {
      const file = this.expr();
      this.expectOp(',');
      return { k: 'input', file, keepLine: false, prompt: null, question: false, targets: this.varList(true), col: 0 };
    }
    const { keepLine, prompt, question } = this.promptAndFlags();
    return { k: 'input', file: null, keepLine, prompt, question, targets: this.varList(true), col: 0 };
  }

  private lineInput(): Stmt {
    if (this.acceptOp('#')) {
      const file = this.expr();
      this.expectOp(',');
      return { k: 'lineInput', file, keepLine: false, prompt: null, target: this.varRef(true), col: 0 };
    }
    const { keepLine, prompt } = this.promptAndFlags();
    return { k: 'lineInput', file: null, keepLine, prompt, target: this.varRef(true), col: 0 };
  }

  private coord(): Coord {
    const step = this.acceptKw('STEP');
    this.expectOp('(');
    const x = this.expr();
    this.expectOp(',');
    const y = this.expr();
    this.expectOp(')');
    return { step, x, y };
  }

  private graphicsLine(): Stmt {
    const from = this.isOp('-') ? null : this.coord();
    this.expectOp('-');
    const to = this.coord();
    let color: Expr | null = null;
    let box: '' | 'B' | 'BF' = '';
    let style: Expr | null = null;
    if (this.acceptOp(',')) {
      color = this.optionalExpr();
      if (this.acceptOp(',')) {
        if (this.isIdent('B') || this.isIdent('BF')) box = this.next()!.value as 'B' | 'BF';
        if (this.acceptOp(',')) style = this.expr();
      }
    }
    return { k: 'line', from, to, color, box, style, col: 0 };
  }

  private ifStatement(): Stmt {
    const cond = this.expr();
    this.acceptOp(',');
    let then: Stmt[];
    if (this.acceptKw('THEN')) {
      then = this.branch();
    } else if (this.isKw('GOTO')) {
      const col = this.col();
      this.pos++;
      then = [{ k: 'goto', line: this.lineNumber(), col }];
      if (this.acceptOp(':')) this.statementList(then, true);
    } else {
      return this.fail();
    }
    let elseBranch: Stmt[] | null = null;
    if (this.acceptKw('ELSE')) elseBranch = this.branch();
    return { k: 'if', cond, then, else: elseBranch, col: 0 };
  }

  /** THEN/ELSE part: a line number, or statements up to ELSE / end of line. */
  private branch(): Stmt[] {
    const out: Stmt[] = [];
    const t = this.peek();
    if (t?.kind === 'number') {
      out.push({ k: 'goto', line: this.lineNumber(), col: t.start });
      if (!this.acceptOp(':')) return out;
    }
    this.statementList(out, true);
    return out;
  }

  private lineNumber(): number {
    const t = this.peek();
    if (t?.kind !== 'number' || !/^\d+$/.test(t.text)) return this.fail();
    const n = Number(t.text);
    if (n > MAX_LINE_NUMBER) return this.fail();
    this.pos++;
    return n;
  }

  private lineNumberList(): number[] {
    const lines = [this.lineNumber()];
    while (this.acceptOp(',')) lines.push(this.lineNumber());
    return lines;
  }

  private onStatement(col: number): Stmt {
    if (this.acceptKw('ERROR')) {
      this.expectKw('GOTO');
      return { k: 'onError', line: this.lineNumber(), col };
    }
    if (this.isKw('KEY') || this.isKw('TIMER')) {
      const source = this.next()!.value as 'KEY' | 'TIMER';
      this.expectOp('(');
      const arg = this.expr();
      this.expectOp(')');
      this.expectKw('GOSUB');
      return { k: 'onTrap', source, arg, line: this.lineNumber(), col };
    }
    if (['COM', 'PEN', 'PLAY', 'STRIG'].some((w) => this.isKw(w))) {
      const name = `ON ${this.next()!.value}`;
      this.skipStatement();
      return { k: 'advanced', name, col };
    }
    const selector = this.expr();
    let gosub: boolean;
    if (this.acceptKw('GOTO')) gosub = false;
    else if (this.acceptKw('GOSUB')) gosub = true;
    else return this.fail();
    return { k: 'on', selector, gosub, lines: this.lineNumberList(), col };
  }

  private forStatement(): Stmt {
    const counter = this.varRef(false);
    this.expectOp('=');
    const from = this.expr();
    this.expectKw('TO');
    const to = this.expr();
    const step = this.acceptKw('STEP') ? this.expr() : null;
    return { k: 'for', counter, from, to, step, col: 0 };
  }

  private optionBase(): Stmt {
    this.expectKw('BASE');
    const t = this.peek();
    if (t?.kind !== 'number' || (t.text !== '0' && t.text !== '1')) return this.fail();
    this.pos++;
    return { k: 'optionBase', base: Number(t.text), col: 0 };
  }

  private letterRanges(): [string, string][] {
    const ranges: [string, string][] = [];
    do {
      const a = this.letter();
      const b = this.acceptOp('-') ? this.letter() : a;
      if (b < a) this.fail();
      ranges.push([a, b]);
    } while (this.acceptOp(','));
    return ranges;
  }

  private letter(): string {
    const t = this.peek();
    if (t?.kind !== 'ident' || !/^[A-Z]$/.test(t.value)) return this.fail();
    this.pos++;
    return t.value;
  }

  private defStatement(col: number): Stmt {
    let fnName: string;
    const t = this.peek();
    if (t?.kind === 'fn') {
      fnName = t.value;
      this.pos++;
    } else if (this.acceptKw('FN')) {
      const id = this.peek();
      if (id?.kind !== 'ident') return this.fail();
      fnName = id.value;
      this.pos++;
    } else if (this.isKw('USR') || t?.kind === 'ident') {
      // DEF SEG / DEF USRn: hardware.
      this.skipStatement();
      return { k: 'advanced', name: 'DEF', col };
    } else {
      return this.fail();
    }
    const { name, suffix } = splitSuffix(fnName);
    const params: VarRef[] = [];
    if (this.acceptOp('(')) {
      do params.push(this.varRef(false));
      while (this.acceptOp(','));
      this.expectOp(')');
    }
    this.expectOp('=');
    return { k: 'defFn', name, suffix, params, body: this.expr(), col };
  }

  private resume(): Stmt {
    if (this.atStmtEnd()) return { k: 'resume', mode: 'RETRY', line: null, col: 0 };
    if (this.acceptKw('NEXT')) return { k: 'resume', mode: 'NEXT', line: null, col: 0 };
    const n = this.lineNumber();
    if (n === 0) return { k: 'resume', mode: 'RETRY', line: null, col: 0 };
    return { k: 'resume', mode: 'LINE', line: n, col: 0 };
  }

  private openStatement(): Stmt {
    const first = this.expr();
    if (this.acceptOp(',')) {
      // OPEN "O", #1, "FILE" [, reclen]
      this.acceptOp('#');
      const num = this.expr();
      this.expectOp(',');
      const file = this.expr();
      const reclen = this.acceptOp(',') ? this.expr() : null;
      return { k: 'open', mode: first, file, num, reclen, col: 0 };
    }
    let mode: 'I' | 'O' | 'A' | 'R' = 'R';
    if (this.acceptKw('FOR')) {
      const t = this.next();
      const word = t?.value ?? '';
      if (word === 'INPUT') mode = 'I';
      else if (word === 'OUTPUT') mode = 'O';
      else if (word === 'APPEND') mode = 'A';
      else if (word === 'RANDOM') mode = 'R';
      else this.fail();
    }
    // ACCESS ... / SHARED / LOCK ... clauses are accepted and ignored.
    while (this.peek() && !this.isKw('AS')) this.pos++;
    this.expectKw('AS');
    this.acceptOp('#');
    const num = this.expr();
    let reclen: Expr | null = null;
    if (this.isIdent('LEN') || this.isKw('LEN')) {
      this.pos++;
      this.expectOp('=');
      reclen = this.expr();
    }
    return { k: 'open', mode, file: first, num, reclen, col: 0 };
  }

  private midAssign(): Stmt {
    this.expectOp('(');
    const target = this.varRef(true);
    this.expectOp(',');
    const start = this.expr();
    const length = this.acceptOp(',') ? this.expr() : null;
    this.expectOp(')');
    this.expectOp('=');
    return { k: 'midAssign', target, start, length, expr: this.expr(), col: 0 };
  }

  private keyStatement(): Stmt {
    if (this.acceptOp('(')) {
      const arg = this.expr();
      this.expectOp(')');
      const t = this.peek();
      if (t?.kind !== 'keyword' || !['ON', 'OFF', 'STOP'].includes(t.value)) return this.fail();
      this.pos++;
      return { k: 'trapState', source: 'KEY', arg, state: t.value as 'ON' | 'OFF' | 'STOP', col: 0 };
    }
    if (this.acceptKw('ON')) return { k: 'key', form: 'ON', n: null, text: null, col: 0 };
    if (this.acceptKw('OFF')) return { k: 'key', form: 'OFF', n: null, text: null, col: 0 };
    if (this.acceptKw('LIST')) return { k: 'key', form: 'LIST', n: null, text: null, col: 0 };
    const n = this.expr();
    this.expectOp(',');
    return { k: 'key', form: 'DEFINE', n, text: this.expr(), col: 0 };
  }

  private range(name: string): Stmt {
    let from: number | null = null;
    let to: number | null = null;
    let dash = false;
    if (this.peek()?.kind === 'number') from = this.lineNumber();
    if (this.acceptOp('-')) {
      dash = true;
      if (this.peek()?.kind === 'number') to = this.lineNumber();
    }
    if (!this.atStmtEnd()) {
      // e.g. LIST 10-20,"file" (not supported)
      this.fail();
    }
    return { k: 'range', name, from, to, dash, col: 0 };
  }

  /** Optional comma-separated expressions; empty positions become null. '#' before an item is ignored. */
  private argList(): Args {
    const args: (Expr | null)[] = [];
    if (this.atStmtEnd()) return args;
    for (;;) {
      if (this.isOp(',') || this.atStmtEnd()) {
        args.push(null);
      } else {
        this.acceptOp('#');
        args.push(this.expr());
      }
      if (!this.acceptOp(',')) break;
    }
    if (!this.atStmtEnd()) this.fail();
    return args;
  }

  private optionalExpr(): Expr | null {
    return this.isOp(',') || this.atStmtEnd() ? null : this.expr();
  }

  // ------------------------------------------------------------- variables

  varRef(allowIndexes: boolean): VarRef {
    const t = this.peek();
    if (t?.kind === 'error') this.fail(t.errorCode ?? ErrorCode.SyntaxError);
    if (t?.kind !== 'ident') return this.fail();
    this.pos++;
    const { name, suffix } = splitSuffix(t.value);
    if (allowIndexes && (this.isOp('(') || this.isOp('['))) {
      return { name, suffix, indexes: this.indexes(), col: t.start };
    }
    return { name, suffix, col: t.start };
  }

  private indexes(): Expr[] {
    const close = this.next()!.value === '(' ? ')' : ']';
    const list: Expr[] = [];
    do list.push(this.expr());
    while (this.acceptOp(','));
    this.expectOp(close);
    return list;
  }

  private varList(allowIndexes: boolean): VarRef[] {
    const list: VarRef[] = [];
    do list.push(this.varRef(allowIndexes));
    while (this.acceptOp(','));
    return list;
  }

  private dimList(): VarRef[] {
    const list: VarRef[] = [];
    do {
      const ref = this.varRef(true);
      if (!ref.indexes) this.fail(ErrorCode.SyntaxError, ref.col);
      list.push(ref);
    } while (this.acceptOp(','));
    return list;
  }

  // ------------------------------------------------------------- expressions

  expr(minBp = 0): Expr {
    let left = this.prefix();
    for (;;) {
      const t = this.peek();
      if (!t || (t.kind !== 'op' && t.kind !== 'keyword')) break;
      const bp = BINARY_BP[t.value];
      if (bp === undefined || bp <= minBp) break;
      if (t.kind === 'keyword' && !['AND', 'OR', 'XOR', 'EQV', 'IMP', 'MOD'].includes(t.value)) break;
      if (t.kind === 'op' && ['AND', 'OR', 'XOR', 'EQV', 'IMP', 'MOD'].includes(t.value)) break;
      this.pos++;
      const right = this.operand(bp);
      const op = (REL_CANON[t.value] ?? t.value) as BinaryOp;
      left = { k: 'binary', op, left, right, col: t.start };
    }
    return left;
  }

  /** Right-hand operand: a missing one is error 22 (Missing operand). */
  private operand(bp: number): Expr {
    if (this.atOperandEnd()) this.fail(ErrorCode.MissingOperand);
    return this.expr(bp);
  }

  private atOperandEnd(): boolean {
    if (this.atStmtEnd()) return true;
    const t = this.peek()!;
    if (t.kind === 'op' && [')', ']', ',', ';'].includes(t.value)) return true;
    return t.kind === 'keyword' && ['THEN', 'TO', 'STEP', 'GOTO', 'GOSUB'].includes(t.value);
  }

  private prefix(): Expr {
    const t = this.peek();
    if (t === undefined || this.atOperandEnd()) return this.fail(ErrorCode.MissingOperand);
    const col = t.start;

    switch (t.kind) {
      case 'number':
        this.pos++;
        return { k: 'num', value: { t: t.numType!, n: t.num! }, col };
      case 'string':
        this.pos++;
        return { k: 'str', value: t.value, col };
      case 'ident':
        return { k: 'var', ref: this.varRef(true), col };
      case 'fn': {
        this.pos++;
        const { name, suffix } = splitSuffix(t.value);
        const args: Expr[] = [];
        if (this.acceptOp('(')) {
          do args.push(this.expr());
          while (this.acceptOp(','));
          this.expectOp(')');
        }
        return { k: 'fn', name, suffix, args, col };
      }
      case 'error':
        return this.fail(t.errorCode ?? ErrorCode.SyntaxError);
      case 'op':
        if (t.value === '(') {
          this.pos++;
          const e = this.expr();
          this.expectOp(')');
          return e;
        }
        if (t.value === '-' || t.value === '+') {
          this.pos++;
          const arg = this.operand(UNARY_MINUS_BP);
          return { k: 'unary', op: t.value, arg, col };
        }
        return this.fail();
      case 'keyword':
        if (t.value === 'NOT') {
          this.pos++;
          return { k: 'unary', op: 'NOT', arg: this.operand(NOT_BP), col };
        }
        return this.functionCall();
      default:
        return this.fail();
    }
  }

  private functionCall(): Expr {
    const t = this.next()!;
    const name = t.value;
    const isExt = this.extensions.get(name) === 'function';
    const info = keywordInfo(name);
    if (!isExt && (!info || !info.roles.includes('function'))) {
      this.fail(ErrorCode.SyntaxError, t.start);
    }
    if (name === 'TAB' || name === 'SPC') this.fail(ErrorCode.SyntaxError, t.start);

    const parensOptional = isExt || NO_PAREN_FUNCTIONS.has(name) || OPTIONAL_PAREN_FUNCTIONS.has(name);
    if (!this.isOp('(')) {
      if (!parensOptional) this.fail();
      return { k: 'call', name, args: [], hasParens: false, col: t.start };
    }
    if (NO_PAREN_FUNCTIONS.has(name) && name !== 'ERDEV') {
      // e.g. TIMER(1) is not valid; leave '(' for the caller to reject.
      return { k: 'call', name, args: [], hasParens: false, col: t.start };
    }
    this.pos++;
    const args: (Expr | null)[] = [];
    if (!this.isOp(')')) {
      do {
        this.acceptOp('#'); // INPUT$(n, #f)
        args.push(this.expr());
      } while (this.acceptOp(','));
    }
    this.expectOp(')');
    return { k: 'call', name, args, hasParens: true, col: t.start };
  }
}

/** Splits raw DATA text into items. Unquoted items are trimmed; quoted items keep everything inside the quotes. */
export function parseDataItems(raw: string): DataItem[] {
  const items: DataItem[] = [];
  let i = 0;
  for (;;) {
    while (raw[i] === ' ' || raw[i] === '\t') i++;
    if (raw[i] === '"') {
      const close = raw.indexOf('"', i + 1);
      const end = close === -1 ? raw.length : close;
      items.push({ text: raw.slice(i + 1, end), quoted: true });
      i = close === -1 ? raw.length : close + 1;
      const comma = raw.indexOf(',', i);
      if (comma === -1) break;
      i = comma + 1;
    } else {
      const comma = raw.indexOf(',', i);
      const end = comma === -1 ? raw.length : comma;
      items.push({ text: raw.slice(i, end).trim(), quoted: false });
      if (comma === -1) break;
      i = comma + 1;
    }
  }
  return items;
}
