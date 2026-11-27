/** Syntax tree for one GW-BASIC line. `col` is the 0-based source column for diagnostics. */
import type { LexedLine } from './lexer';
import type { NumValue } from './values';

export type Suffix = '' | '$' | '%' | '!' | '#';

export interface VarRef {
  readonly name: string; // upper case, without suffix
  readonly suffix: Suffix;
  readonly indexes?: readonly Expr[]; // present for array elements
  readonly col: number;
}

export type BinaryOp =
  | '^' | '*' | '/' | '\\' | 'MOD' | '+' | '-'
  | '=' | '<>' | '<' | '>' | '<=' | '>='
  | 'AND' | 'OR' | 'XOR' | 'EQV' | 'IMP';

export type Expr =
  | { readonly k: 'num'; readonly value: NumValue; readonly col: number }
  | { readonly k: 'str'; readonly value: string; readonly col: number }
  | { readonly k: 'var'; readonly ref: VarRef; readonly col: number }
  | { readonly k: 'fn'; readonly name: string; readonly suffix: Suffix; readonly args: readonly Expr[]; readonly col: number }
  | { readonly k: 'call'; readonly name: string; readonly args: readonly (Expr | null)[]; readonly hasParens: boolean; readonly col: number }
  | { readonly k: 'unary'; readonly op: '-' | '+' | 'NOT'; readonly arg: Expr; readonly col: number }
  | { readonly k: 'binary'; readonly op: BinaryOp; readonly left: Expr; readonly right: Expr; readonly col: number };

export type PrintItem =
  | { readonly k: 'expr'; readonly expr: Expr }
  | { readonly k: 'tab'; readonly expr: Expr }
  | { readonly k: 'spc'; readonly expr: Expr }
  | { readonly k: 'sep'; readonly sep: ';' | ',' };

export interface DataItem {
  readonly text: string; // contents (without quotes for quoted items)
  readonly quoted: boolean;
}

export interface Coord {
  readonly step: boolean;
  readonly x: Expr;
  readonly y: Expr;
}

/** Optional argument list such as `COLOR ,2` -> [null, 2]. */
export type Args = readonly (Expr | null)[];

export type Stmt = { readonly col: number } & (
  | { readonly k: 'let'; readonly target: VarRef; readonly expr: Expr }
  | { readonly k: 'midAssign'; readonly target: VarRef; readonly start: Expr; readonly length: Expr | null; readonly expr: Expr }
  | { readonly k: 'print'; readonly file: Expr | null; readonly using: Expr | null; readonly items: readonly PrintItem[] }
  | { readonly k: 'write'; readonly file: Expr | null; readonly exprs: readonly Expr[] }
  | {
      readonly k: 'input';
      readonly file: Expr | null;
      readonly keepLine: boolean; // INPUT; - no newline after the input
      readonly prompt: string | null;
      readonly question: boolean; // print "? " after the prompt
      readonly targets: readonly VarRef[];
    }
  | { readonly k: 'lineInput'; readonly file: Expr | null; readonly keepLine: boolean; readonly prompt: string | null; readonly target: VarRef }
  | { readonly k: 'if'; readonly cond: Expr; readonly then: readonly Stmt[]; readonly else: readonly Stmt[] | null }
  | { readonly k: 'goto'; readonly line: number }
  | { readonly k: 'gosub'; readonly line: number }
  | { readonly k: 'on'; readonly selector: Expr; readonly gosub: boolean; readonly lines: readonly number[] }
  | { readonly k: 'onError'; readonly line: number }
  | { readonly k: 'onTrap'; readonly source: 'KEY' | 'TIMER'; readonly arg: Expr; readonly line: number }
  | { readonly k: 'trapState'; readonly source: 'KEY' | 'TIMER'; readonly arg: Expr | null; readonly state: 'ON' | 'OFF' | 'STOP' }
  | { readonly k: 'key'; readonly form: 'ON' | 'OFF' | 'LIST' | 'DEFINE'; readonly n: Expr | null; readonly text: Expr | null }
  | { readonly k: 'return'; readonly line: number | null }
  | { readonly k: 'for'; readonly counter: VarRef; readonly from: Expr; readonly to: Expr; readonly step: Expr | null }
  | { readonly k: 'next'; readonly counters: readonly VarRef[] }
  | { readonly k: 'while'; readonly cond: Expr }
  | { readonly k: 'wend' }
  | { readonly k: 'rem'; readonly text: string }
  | { readonly k: 'data'; readonly items: readonly DataItem[] }
  | { readonly k: 'read'; readonly targets: readonly VarRef[] }
  | { readonly k: 'restore'; readonly line: number | null }
  | { readonly k: 'dim'; readonly arrays: readonly VarRef[] }
  | { readonly k: 'erase'; readonly names: readonly VarRef[] }
  | { readonly k: 'optionBase'; readonly base: number }
  | { readonly k: 'defType'; readonly type: 'int' | 'sng' | 'dbl' | 'str'; readonly ranges: readonly (readonly [string, string])[] }
  | { readonly k: 'defFn'; readonly name: string; readonly suffix: Suffix; readonly params: readonly VarRef[]; readonly body: Expr }
  | { readonly k: 'swap'; readonly a: VarRef; readonly b: VarRef }
  | { readonly k: 'resume'; readonly mode: 'RETRY' | 'NEXT' | 'LINE'; readonly line: number | null }
  | { readonly k: 'pset'; readonly reset: boolean; readonly at: Coord; readonly color: Expr | null }
  | {
      readonly k: 'line';
      readonly from: Coord | null;
      readonly to: Coord;
      readonly color: Expr | null;
      readonly box: '' | 'B' | 'BF';
      readonly style: Expr | null;
    }
  | { readonly k: 'circle'; readonly at: Coord; readonly radius: Expr; readonly rest: Args }
  | { readonly k: 'paint'; readonly at: Coord; readonly rest: Args }
  /** LIST / LLIST / DELETE line ranges. */
  | { readonly k: 'range'; readonly name: string; readonly from: number | null; readonly to: number | null; readonly dash: boolean }
  /** Statements with a plain optional argument list: CLS, COLOR, LOCATE, SOUND, END, RUN ... */
  | { readonly k: 'cmd'; readonly name: string; readonly args: Args }
  /** OPEN mode$, #n, file$ (legacy) or OPEN file$ FOR mode AS #n. `mode` is an expression or a keyword. */
  | { readonly k: 'open'; readonly mode: Expr | 'I' | 'O' | 'A' | 'R'; readonly file: Expr; readonly num: Expr; readonly reclen: Expr | null }
  /** FIELD [#]n, width AS var$, ... */
  | { readonly k: 'field'; readonly file: Expr; readonly fields: readonly { readonly width: Expr; readonly target: VarRef }[] }
  /** LSET / RSET var$ = expr. */
  | { readonly k: 'lset'; readonly right: boolean; readonly target: VarRef; readonly expr: Expr }
  /** GET [#]n [, record] / PUT [#]n [, record] for random-access files. */
  | { readonly k: 'record'; readonly put: boolean; readonly file: Expr; readonly record: Expr | null }
  | { readonly k: 'name'; readonly from: Expr; readonly to: Expr }
  /** VIEW [[SCREEN] (x1,y1)-(x2,y2) [,[fill][,border]]]; no corners resets the viewport. */
  | { readonly k: 'view'; readonly screen: boolean; readonly from: Coord | null; readonly to: Coord | null; readonly fill: Expr | null; readonly border: Expr | null }
  /** WINDOW [[SCREEN] (x1,y1)-(x2,y2)]. */
  | { readonly k: 'window'; readonly screen: boolean; readonly from: Coord | null; readonly to: Coord | null }
  /** PALETTE [attribute, colour]. */
  | { readonly k: 'palette'; readonly attr: Expr | null; readonly color: Expr | null }
  /** Graphics GET (x1,y1)-(x2,y2), array. */
  | { readonly k: 'gget'; readonly from: Coord; readonly to: Coord; readonly array: VarRef }
  /** Graphics PUT (x,y), array [, action]. */
  | { readonly k: 'gput'; readonly at: Coord; readonly array: VarRef; readonly action: 'PSET' | 'PRESET' | 'AND' | 'OR' | 'XOR' }
  /** Host extension statement. */
  | { readonly k: 'ext'; readonly name: string; readonly args: Args }
  /** A statement Basik does not run (hardware or not built yet): raises Advanced Feature. */
  | { readonly k: 'advanced'; readonly name: string }
  /** The rest of the line could not be parsed. Raises the error when run. */
  | { readonly k: 'syntaxError'; readonly code: number }
);

export type StmtKind = Stmt['k'];

export interface SyntaxIssue {
  readonly code: number;
  readonly col: number;
}

export interface LineAst {
  readonly number: number | null;
  readonly stmts: readonly Stmt[];
  readonly lexed: LexedLine;
  /** At most one: parsing stops at the first error, as GW-BASIC does. */
  readonly errors: readonly SyntaxIssue[];
}
