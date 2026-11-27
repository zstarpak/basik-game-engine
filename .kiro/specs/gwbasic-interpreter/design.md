# Design Document: GW-BASIC Interpreter

## Overview

The interpreter turns GW-BASIC source into a flat list of small operations ("ops") and runs them one at a time inside a virtual machine (VM). The Host decides how many ops run per call (`step(budget)`), so BASIC can never block the browser, and the result never depends on the budget.

Pipeline:

```
source text ──lexer──▶ tokens ──parser──▶ AST (per line) ──compiler──▶ CodeBlock (ops + line map) ──VM──▶ effects on Host
```

Everything lives in `src/basic/`, is plain TypeScript, and touches the outside world only through the `Host` interfaces below. No `eval`, no `Function`, no module-level mutable state (Req 19.3, 19.4).

Behaviour references: the GW-BASIC 3.23 user manual and the MIT-licensed Microsoft GW-BASIC source (error table, keyword list). Items marked **[verify]** are details to confirm with example tests against known GW-BASIC output before they are treated as final.

## Architecture

```mermaid
flowchart LR
  subgraph basic["src/basic (no DOM, no React)"]
    CAT[catalog.ts\nkeywords, functions, errors]
    LEX[lexer.ts]
    PAR[parser.ts]
    PRG[program.ts\nline store + LIST]
    CMP[compiler.ts]
    VM[vm.ts\nstep loop, control stack,\ntraps, ON ERROR]
    VAL[values.ts + format.ts]
    VAR[variables.ts\nstore, arrays, namespaces]
    SCR[screen/\nScreenBuffer, draw, font]
    SND[sound/\nPLAY parser]
    SES[session.ts\npublic API]
  end
  HOST[(Host:\nclock, sound, files,\nnamespaces, extensions)]
  CAT --> LEX --> PAR --> PRG --> CMP --> VM
  VM --> VAL & VAR & SCR & SND
  SES --> PRG & CMP & VM
  VM <--> HOST
  SCR -. dirty rects .-> HOST
```

### Folder layout

```
src/basic/
  index.ts            public exports
  session.ts          BasicSession (the only class Hosts use)
  host.ts             Host interfaces
  catalog.ts          keyword/function/extension catalogue (single source of truth)
  errors.ts           error table + BasicError
  lexer.ts
  ast.ts
  parser.ts           statements + Pratt expression parser
  program.ts          line store, LIST, script auto-numbering
  compiler.ts         AST -> ops, static FOR/NEXT and WHILE/WEND matching
  vm.ts               step loop, control stack, traps, error handling
  values.ts           types, conversion, arithmetic with overflow checks
  format.ts           number to text, PRINT USING
  builtins.ts         built-in functions
  rng.ts              seeded RND generator
  variables.ts        VariableStore, arrays, namespace routing
  statements/         print-input.ts, graphics.ts, sound.ts, files.ts, data.ts, traps.ts
  screen/             screen-buffer.ts, modes.ts, palettes.ts, font8x8.ts, font8x14.ts, raster.ts, draw-string.ts
  sound/              play-parser.ts
tests/basic/          unit, example and property tests + TestHost
```

## Components and Interfaces

### Catalogue (`catalog.ts`)

One table describes every reserved word: name, kind (`statement`, `function`, `operator`, `command`), status (`built`, `advanced`), syntax line and a one-line description. The lexer, the editor highlighter, autocomplete and the tests all read this table, so they cannot disagree (Req 1.3, 17.2, 18.7). Hardware words from Req 17.1 and unbuilt P2/P3 words have status `advanced`; the parser accepts their arguments loosely and the compiler emits a single op that raises error 73.

### Lexer (`lexer.ts`)

Input: one source line. Output: `Token[]`, each with `kind`, `text` (original), `value`, `start`, and the whitespace before it (kept for LIST, Req 2.6).

Rules:

- A word is `[A-Za-z][A-Za-z0-9.]*` plus an optional suffix `$ % ! #`. Uppercase it. If the whole word (with `$` when the keyword has one, e.g. `CHR$`) is in the catalogue or the extension registry, it is a keyword; otherwise an identifier (Req 1.2, 1.3).
- Words starting with `FN` become `FnName` tokens (Req 1.8).
- `?` becomes `PRINT`. `'` and `REM` capture the rest of the line as one comment token (Req 1.5). `DATA` captures the rest of the statement (up to an unquoted `:`) as raw text, as GW-BASIC does.
- Numbers: decimal with optional `.`, `E`/`D` exponent and suffix; `&H` hex; `&O` and bare `&` octal (Req 1.6). Hex/octal literals are 16-bit integers (values above 32767 wrap to negative, as in GW-BASIC).
- Strings: `"` to the next `"` or end of line (Req 1.7).
- Two-character operators: `<>`, `><`, `<=`, `=<`, `>=`, `=>`.
- `GO TO` and `GO SUB` are not supported (they are rare); `GOTO`/`GOSUB` only.

Keywords therefore need a word boundary: `FORI=1TO10` lexes as identifier `FORI`. This is a deliberate difference from some older Microsoft BASICs and is documented in the README.

### Parser (`parser.ts`, `ast.ts`)

Recursive descent for statements, Pratt parsing for expressions. Each line parses to `LineAst { number, statements: StmtAst[], tokens }`. A table maps statement keywords to parse functions; extension statements use one generic parser driven by their argument spec.

Expression precedence (binding power, high to low), Req 6.1:

| Level | Operators | Assoc |
|---|---|---|
| 13 | `^` | left |
| 12 | unary `-`, `+` | prefix |
| 11 | `*` `/` | left |
| 10 | `\` | left |
| 9 | `MOD` | left |
| 8 | `+` `-` | left |
| 7 | `=` `<>` `<` `>` `<=` `>=` (and reversed forms) | left |
| 6 | `NOT` | prefix |
| 5 | `AND` | left |
| 4 | `OR` | left |
| 3 | `XOR` | left |
| 2 | `EQV` | left |
| 1 | `IMP` | left |

Because unary minus binds below `^`, `-2^2` is `-4`. GW-BASIC evaluates `^` left to right, so `2^3^2` is `64`.

`=` is assignment only at statement start; elsewhere it is comparison. Parse errors carry the token position so the editor can underline them (Req 3.6). A missing right operand gives error 22, anything else unexpected gives error 2.

Expression AST nodes: `Num { value, type }`, `Str`, `Var { name, suffix, indexes? }`, `Call { builtin, args }`, `FnCall { name, args }`, `ExtCall`, `Unary`, `Binary`.

### Program store (`program.ts`)

- `ProgramStore` holds `Map<number, LineAst>` plus a sorted number array. Entering a line replaces or deletes (Req 2.1–2.3). Every edit bumps a `version`; the compiled block is rebuilt lazily on `RUN`/`GOTO`/`CONT`. Editing after `STOP` invalidates `CONT` (error 17 `Can't continue`), as in GW-BASIC.
- `list(range?)` rebuilds each line from its tokens: keywords and names uppercase, original whitespace, string/comment/DATA text and number literal text unchanged (Req 2.6).
- `loadScript(id, text)` checks numbering: all unnumbered → 10, 20, 30…; all numbered → keep; mixed → error 2 at the first unnumbered line (Req 3.1–3.3). It parses every line and returns all syntax errors at once (Req 3.6).

### Compiler (`compiler.ts`)

Turns a set of lines into a `CodeBlock`:

```ts
interface CodeBlock {
  id: string;                     // 'program', 'direct', or a Script id
  ops: Op[];
  lineStart: Map<number, number>; // line number -> first op index
  data: DataItem[];               // all DATA items in line order, with line numbers for RESTORE n
}
interface Op {
  run(vm: Vm): Signal | void;     // void = fall through to vm.next
  line: number;                   // source line (65535 in direct mode)
  stmtStart: number;              // op index where this source statement starts (RESUME 0)
  nextStmt: number;               // op index of the next source statement (RESUME NEXT)
}
```

Every source statement becomes at least one op, so a budget counted in ops never runs more statements than asked (Req 12.2). Expressions compile to closures `(vm) => Value` once, so a running program never walks the AST (Req 12.7, Req 3.5).

Control-flow compilation:

- `IF c THEN a : b ELSE d` → `JumpIfFalse(c, Lelse)`, `a`, `b`, `Jump(Lend)`, `Lelse: d`, `Lend`. `THEN n` / `ELSE n` compile to jumps.
- `FOR` stores a precomputed `skipTarget`: the op after the matching `NEXT`, found by scanning forward and counting nested `FOR`/`NEXT` by variable name, as GW-BASIC does at run time. If none exists, `skipTarget = -1` and skipping raises error 26 (Req 7.4, 7.8).
- `WHILE` stores the op after its matching `WEND` the same way; none → error 29 when the condition is false.
- `GOTO`/`GOSUB`/`ON…`/`RESTORE n` targets are resolved through `lineStart` at run time, so a missing line raises error 8 only when the jump happens (Req 7.7).

Direct mode compiles the typed line into its own `CodeBlock` with id `direct`. A `GOTO`/`RUN` from direct mode switches the VM to the program block.

### VM (`vm.ts`)

State:

```ts
interface VmState {
  block: CodeBlock; pc: number; next: number;
  control: ControlEntry[];        // FOR, WHILE, GOSUB and trap frames on one stack
  fnDepth: number;
  onErrorLine: number;            // 0 = off
  inHandler: boolean; err: number; erl: number; resumeAt?: { stmtStart: number; nextStmt: number };
  pending?: Pending;              // the yield the VM is waiting on
  traps: TrapTable; trace: boolean; breakRequested: boolean;
}
type ControlEntry =
  | { kind: 'for'; var: VarRef; limit: number; step: number; body: number }
  | { kind: 'while'; at: number }
  | { kind: 'gosub'; ret: number; block: CodeBlock; trap?: TrapId };
```

Step loop:

```
step(budget):
  if pending: if !pending.ready(): return yield(pending.reason) else pending.resume()
  for n in 0..budget-1:
    if breakRequested: return stopped('Break in ' + line)
    deliverTraps()                      // Req 15.3, between statements only
    op = block.ops[pc]; next = pc + 1
    try   sig = op.run(this)
    catch BasicError e: if handle(e) continue else return error(e)
    if sig is Yield: pending = sig; return yield(sig.reason)   // pc unchanged, op resumes
    if sig is End/Stop: return ended/stopped
    pc = next
    if pc == ops.length: return ended
  return running
```

- One control stack, like GW-BASIC: `RETURN` pops everything above the newest `gosub` frame; `NEXT v` searches down for its `for` frame but never past a `gosub` frame, discarding inner frames it passes (Req 7). More than 1,000 entries raises error 7 (Req 12.6).
- `DEF FN` calls increase `fnDepth`; above 100 raises error 7, so JavaScript recursion depth stays small.
- Yielding ops (`INPUT`, `LINE INPUT`, `INPUT$`, `RANDOMIZE` with no argument, foreground `PLAY`/`SOUND`, yielding extensions) return a `Yield { reason, ready(), resume() }`. The VM keeps `pc` on that op and calls `resume()` once `ready()` is true, then moves on (Req 12.5). The op keeps its partial state (for example how many `INPUT` values it has read) in the `Pending` object, not in the op, so ops stay reusable.
- Error handling (Req 11): ops throw `BasicError(code)`. `handle(e)`: if `onErrorLine` is set and not `inHandler`, set `err`, `erl`, `resumeAt` from the failing op's `stmtStart`/`nextStmt`, set `inHandler`, jump to the handler. Otherwise report `<message> in <line>` (or just `<message>` for the direct block). `RESUME` clears `inHandler`. Reaching `END` or the end of the program while `inHandler` raises error 19.
- Break (Req 12.4): `session.break()` sets a flag checked before each op; `CONT` resumes at the saved `pc`.

### Values (`values.ts`, `format.ts`)

```ts
type NumType = 'int' | 'sng' | 'dbl';
type Value = { t: NumType; n: number } | { t: 'str'; s: string };
```

- `sng` results go through `Math.fround` (Req 4.4). Both `sng` and `dbl` use the Microsoft Binary Format range of the original: |x| ≥ 2^127 raises error 6, |x| < 2^-128 becomes 0 (Req 4.4, 6.7).
- Result types follow GW-BASIC: `int op int` for `+ - *` stays `int` while the result fits and becomes `sng` when it does not (no error, Req 4.6); `\` and `MOD` force both operands to `int` (error 6 if they do not fit) and return `int`; `/` and `^` give at least `sng`; any `dbl` operand gives `dbl`. Integer negation of −32768 gives `sng` 32768.
- Integer conversion: `cint(x) = sign(x) * floor(|x| + 0.5)` then range check (Req 4.5).
- Logical operators convert both operands with `cint`, apply 16-bit two's-complement bit operations, return `int` (Req 6.3).
- Strings over 255 characters raise error 15 at the point they are built (Req 4.7).

Number formatting for `PRINT` and `STR$` (Req 9.1, 9.2):

1. `int` prints all its digits. `sng` rounds to `D = 7` significant digits, `dbl` to `D = 16`; trailing zeros are dropped.
2. Let `e` be the decimal exponent of the rounded value (`1234` has `e = 3`) and `decimals` the number of digits after the point in fixed form. Use fixed notation when `e < D` and `decimals ≤ D`; otherwise exponent notation `d.ddddddE±XX` (`D` instead of `E` for `dbl`, two exponent digits, no point when there is one digit: `1E+07`).
3. Fixed notation has no `0` before the point (`.5`, `.01`).
4. `PRINT` adds a leading space (or `-`) and a trailing space; `STR$` adds only the leading space or `-`.

Source: `$FOFMT` and `$FOTNV` in the Microsoft GW-BASIC `MATH1.ASM`/`MATH2.ASM`. `$SIGD` (trailing-zero count) is not in the released source; its effect is inferred from the comments ("increment CL for each zero digit from the right") and from `PRINT .01` printing `.01`. Worked through, the assembly gives exactly the rule above. Examples: `1/3` → `.3333333`, `1/300` → `3.333333E-03`, `1E7` → `1E+07`, `.000015` → `.000015`, `1E-7` → `.0000001`, `1E-8` → `1E-08`. Known limit: GW-BASIC's own single-precision routines may round the last bit differently from IEEE, so a result that lands exactly between two 7-digit outputs can print one digit apart.

### Variables (`variables.ts`)

```ts
interface VariableStore {
  getScalar(key: string): Value | undefined;   // key = NAME + resolved suffix, e.g. "SCORE!", "NAME$"
  setScalar(key: string, v: Value): void;
  getArray(key: string): BasicArray | undefined;
  setArray(key: string, a: BasicArray): void;
  deleteArray(key: string): void;
  clear(): void;
}
```

- An unsuffixed name resolves its suffix at run time from the session's `DEFtype` table (Req 4.3). Resolution is cached per name and the cache is reset when a `DEFtype` statement runs.
- `BasicArray` holds bounds, base and a flat `Float64Array` or `string[]`; numeric elements are stored already converted to the array's type. Auto-dimension to 10 on first use (Req 5.2). `OPTION BASE` is rejected once any array exists (Req 5.5).
- Namespace routing (Req 18.2, 18.3): before touching the store, the name is checked against the registered prefixes (longest first). A match calls the Host's `NamespaceHandler`, which returns a `Value` or an error code. Namespace variables are scalars only; using one with an index raises error 13.
- The default `VariableStore` is a pair of `Map`s. Hosts pass the same instance to many sessions to share globals (Req 18.1).

### Screen (`screen/`)

```ts
class ScreenBuffer {
  mode: ScreenMode;              // width, height, colours, cols, rows, charW, charH, palette
  pixels: Uint8Array;            // colour index per pixel (graphics modes)
  text: Uint16Array;             // char | attr << 8 per cell (SCREEN 0)
  cursor: { row: number; col: number; visible: boolean };
  fg: number; bg: number; lastPoint: { x: number; y: number };
  dirty: Rect | null;            // union of changed area since the Host last read it
  takeDirty(): Rect | null;
}
```

Modes (Req 13.1):

| Mode | Size | Colours | Text grid | Char cell |
|---|---|---|---|---|
| 0 | text | 16 fg / 8 bg | 40 or 80 × 25 | 8×16 (rendered by Host font) |
| 1 | 320×200 | 4 (CGA palette 1: black, cyan, magenta, white) | 40×25 | 8×8 |
| 2 | 640×200 | 2 | 80×25 | 8×8 |
| 7 | 320×200 | 16 (EGA) | 40×25 | 8×8 |
| 8 | 640×200 | 16 | 80×25 | 8×8 |
| 9 | 640×350 | 16 | 80×25 | 8×14 |

- In graphics modes, `PRINT` draws glyphs into `pixels` using bundled 8×8 and 8×14 bitmap fonts converted from the Ultimate Oldschool PC Font Pack (CC BY-SA 4.0, credited). SCREEN 0 keeps characters in `text`; the Host draws them with the Px437 web font.
- `raster.ts` has Bresenham lines with the 16-bit style mask, rectangles, midpoint ellipses for `CIRCLE` with aspect and arcs, and a scanline flood fill for `PAINT` that stops at the border colour. Every pixel write goes through one `plot(x, y, c)` that clips to the viewport, so clipping holds everywhere by construction (Req 13.4).
- The Host reads `takeDirty()` each frame and repaints only that rectangle (Req 13.6).
- `COLOR` follows the mode: SCREEN 0 `fg, bg, border`; SCREEN 1 `background, palette`; SCREEN 7–9 `fg, bg`.

### Sound (`sound/`, `statements/sound.ts`)

The interpreter never touches Web Audio. It sends notes to the Host:

```ts
interface SoundHost {
  tone(freqHz: number, seconds: number): void;  // queued after earlier notes
  rest(seconds: number): void;
  queuedSeconds(): number;                       // time left in the queue
  stop(): void;
}
```

`BEEP` = `tone(800, 0.25)`. `SOUND f, d` = `tone(f, d / 18.2)`. `play-parser.ts` turns an MML string into tones and rests with tempo, length, octave, dotted notes and `MN/ML/MS` articulation (Req 14.3). In foreground mode the op yields until `queuedSeconds()` is 0 (Req 14.4).

### Input

Hosts push input into the session; the interpreter never pulls from the DOM:

- `session.pushKey(key: string)`: a character, or `"\0" + scanCodeChar` for extended keys (Req 10.4).
- `session.pushLine(text: string)`: a completed line for `INPUT`/`LINE INPUT`. The console Host does the line editing; the interpreter only echoes the prompt and the accepted line.

Keeping input as queued data makes runs reproducible in tests (Req 19.2).

### Files (`statements/files.ts`)

```ts
interface FileStore {                // synchronous, in memory; persistence is the storage spec's job
  read(name: string): Uint8Array | undefined;
  write(name: string, data: Uint8Array): void;
  remove(name: string): boolean;
  rename(from: string, to: string): boolean;
  list(): string[];
}
```

Names are normalised to upper case (Req 16.3). Open files are kept per session in a table indexed 1–15 with mode, buffer and position. Sequential `INPUT #` uses the same field parser as keyboard `INPUT`.

### Random numbers (`rng.ts`)

A 24-bit linear congruential generator, `x = (x * 214013 + 2531011) mod 2^24`, result `x / 2^24`, with the seed held per session (Req 8.7, 19.2). **[verify]** that these constants and the `RANDOMIZE n` seeding reproduce the GW-BASIC sequence; if not, the generator stays deterministic and the README says the sequence differs from the original.

### Host interfaces (`host.ts`)

```ts
interface Host {
  clock: { now(): Date; secondsSinceMidnight(): number };  // TIMER, TIME$, DATE$ (Req 19.1)
  sound: SoundHost;
  files: FileStore;
  namespaces?: Record<string, NamespaceHandler>;          // e.g. { 'SELF.': …, 'PLAYER.': … }
  extensions?: ExtensionDef[];
}
interface NamespaceHandler {
  get(name: string, type: NumType | 'str'): Value | { error: number };
  set(name: string, value: Value): { error: number } | void;
}
interface ExtensionDef {
  name: string;                          // e.g. 'SPAWN', 'DIST' (function), 'OBJNAME$'
  kind: 'statement' | 'function';
  args: Array<{ type: 'num' | 'str' | 'any'; optional?: boolean }>;
  returns?: 'num' | 'str';
  doc: string;                           // shown in autocomplete
  run(ctx: ExtContext, args: Value[]): Value | Yield | void;
}
```

Registering an extension whose name is a GW-BASIC reserved word throws at session creation (Req 18.5). Extensions go into the session's keyword table, so the lexer, LIST and the editor treat them as keywords (Req 18.4, 18.7).

### Session API (`session.ts`)

```ts
class BasicSession {
  constructor(opts: { host: Host; vars?: VariableStore; screen?: ScreenBuffer; seed?: number });
  enter(line: string): EnterResult;                  // console: store numbered line or run direct
  loadProgram(text: string): Diagnostic[];
  loadScript(id: string, text: string): CompiledScript | Diagnostic[];
  run(target?: number | CompiledScript): void;       // prepare; execution happens in step()
  step(budget: number): StepResult;
  pushKey(k: string): void; pushLine(s: string): void; break(): void;
  list(from?: number, to?: number): string[];
  readonly screen: ScreenBuffer; readonly vars: VariableStore;
  onPrint?: (text: string) => void;                  // raw transcript, used by tests and the console log
}
type StepResult =
  | { status: 'running' } | { status: 'ended' }
  | { status: 'yield'; reason: 'input' | 'key' | 'sound' | 'frame' | 'extension' }
  | { status: 'stopped'; line: number }
  | { status: 'error'; code: number; message: string; line: number; scriptId: string };
```

## Data Models

- **Error table** (`errors.ts`): the GW-BASIC 3.23 codes 1–30 and 50–76 with their exact messages. Any other code prints `Unprintable error` (Req 11.7).
- **Keyword catalogue entry**: `{ name, kind, status: 'built' | 'advanced', syntax, doc, priority: 'P1' | 'P2' | 'P3' | 'HW' }`.
- **Diagnostic**: `{ scriptId, line, column, code, message }`, used by the editor to underline errors.

## Correctness Properties

Each property becomes one fast-check test (minimum 200 runs) using generators for small valid programs, expressions, strings and coordinates.

1. **Budget independence.** For any generated terminating program and input queue, running with budget 1, a random budget 1–50 and budget 10^6 gives the same transcript, final variables and status. *Validates 12.1, 12.2, 12.3, 12.5.*
2. **Endless loops never block.** For `10 GOTO 10` and generated loops without exit, every `step(b)` returns `running` after at most `b` ops. *Validates 12.2.*
3. **LIST round trip.** For any generated program, `list(load(list(load(src))))` equals `list(load(src))`, and both programs give the same transcript. *Validates 2.6, 2.7.*
4. **Case does not matter.** Randomly changing the case of keywords and names (not strings or comments) leaves the LIST output unchanged. *Validates 1.1.*
5. **Integer arithmetic matches a reference.** For random `+ - *` expression trees over integers, the result equals an independent BigInt reference evaluator: type `int` while every step fits −32768…32767, otherwise `sng` with the value rounded to single precision. For `\` and `MOD`, error 6 is raised exactly when an operand leaves the range. *Validates 4.6, 6.1, 6.4.*
6. **Precedence matches a reference.** For random mixed-operator expressions over small integers, the interpreter equals a reference evaluator built from the precedence table, including `-2^2 = -4`. *Validates 6.1.*
7. **Logic laws.** For all 16-bit `a`, `b`: relational results are in {−1, 0}; `NOT a = -a - 1`; `NOT (a AND b) = (NOT a) OR (NOT b)`; `a XOR a = 0`. *Validates 6.2, 6.3.*
8. **Integer rounding.** For any `x` in range, `CINT(x) = sign(x) * floor(|x| + 0.5)`; outside the range it raises error 6. *Validates 4.5.*
9. **Single precision storage.** Every value read back from a `!` variable equals `Math.fround` of itself. *Validates 4.4.*
10. **String function laws.** For any string `s` (0–255 chars) and `n` in 0–255: `LEFT$(s,n) + MID$(s,n+1) = s`; `LEN(LEFT$(s,n)) = min(n, LEN(s))`; `RIGHT$(s, LEN(s)) = s`; `ASC(CHR$(c)) = c` for c in 0–255; `VAL(STR$(i)) = i` for any integer `i`. *Validates 8.2.*
11. **Number print shape.** For any number, `PRINT` output matches `^[ -][^ ]+ $`, and parsing it back recovers the value to 7 (single) or 16 (double) significant digits. *Validates 9.1, 9.2.*
12. **Print zones.** For any list of short items printed with `,`, each item starts at a column that is a multiple of 14 plus 1. *Validates 9.3.*
13. **Control stack stays bounded.** For generated programs with nested `FOR`, `WHILE` and `GOSUB` that end normally, the control stack is empty at `END`; for unbounded recursion via `GOSUB` or `DEF FN`, the result is error 7, never a JavaScript `RangeError`. *Validates 7.1, 7.4, 7.5, 12.6.*
14. **Error trapping resumes correctly.** For a generated program with an error at a random statement and a handler that does `RESUME NEXT`, every other statement runs exactly once and `ERL` equals the failing line. *Validates 11.3, 11.4.*
15. **Error table.** For every `n` in 1–255, `ON ERROR` + `ERROR n` sets `ERR = n`; untrapped, the message is the table entry or `Unprintable error`. *Validates 11.1, 11.7.*
16. **Array bounds.** For random `DIM` shapes, `OPTION BASE` and indexes, an access succeeds exactly when every index is within bounds, and otherwise raises error 9. *Validates 5.1, 5.3, 5.4.*
17. **Determinism and isolation.** Two sessions with the same seed, clock and input give identical results, and interleaving their steps does not change either result. *Validates 8.7, 19.2, 19.3.*
18. **Drawing never escapes the screen.** For random `PSET`/`LINE`/`CIRCLE`/`PAINT` arguments, including huge and negative coordinates, nothing throws and the dirty rectangle stays inside the screen. *Validates 13.4, 13.6.*
19. **PAINT stays inside its border.** After `LINE (x1,y1)-(x2,y2),c,B` and `PAINT` at an inside point with border `c`, no pixel outside the box changes. *Validates 13.3.*
20. **Script numbering.** For any `n` unnumbered lines the numbers are 10…10n; for any mix of numbered and unnumbered lines the result is error 2 at the first unnumbered line. *Validates 3.1, 3.2, 3.3.*
21. **Catalogue consistency.** Every catalogue word lexes as a keyword; every generated name that contains a keyword but is not one lexes as an identifier; every `advanced` word raises error 73 when run. *Validates 1.3, 17.1, 17.2, 17.3, 18.7.*

## Error Handling

- Parse errors never throw out of the session: `enter`, `loadProgram` and `loadScript` return `Diagnostic`s.
- Run-time errors are `BasicError` instances inside the VM and become an `error` `StepResult`. Any other exception (an interpreter bug) is caught at the step loop, reported as error 51 `Internal error` with the line, and logged with its stack for debugging, so a bug in one Script never crashes the editor.
- Host callbacks (namespaces, extensions, files) report problems by returning error codes; a thrown exception from a Host callback is treated as error 51.

## Testing Strategy

- **TestHost** (`tests/basic/test-host.ts`): fixed clock, in-memory `FileStore`, a sound log, and a `run(src, { inputs, keys, budget })` helper that returns `{ transcript, status, vars, screen }`.
- **Example tests**: exact GW-BASIC output for known snippets, for example `PRINT 1/3` → ` .3333333 `, `PRINT -2^2` → `-4 `, `PRINT 10;20` → ` 10  20 `, error messages such as `NEXT without FOR in 30`. These pin the **[verify]** items.
- **Property tests**: the 21 properties above with fast-check, in `tests/basic/*.property.test.ts`.
- **Performance check**: a vitest bench for Req 12.7 (100,000-iteration loop), run manually, not in CI.
- **Sample programs**: a folder of classic short programs (guess the number, bouncing ball, sine plot) run headless in tests and later shipped as Basik examples.
