# Design Document: GW-BASIC Console and Code Editor

## Overview

Two parts, both built on the spec 1 interpreter:

1. **Interpreter additions** (`src/basic/`): soft keys, `KEY n,s$`/`KEY LIST`, `RENUM`, `DELETE`, `SAVE`/`LOAD`/`MERGE`/`RUN "f"`/`FILES`, and two console requests (`AUTO`, `EDIT`) that the interpreter hands to the Console because they are interactive.
2. **Console and editor** (`src/console/`, `src/editor/`): the full-screen editor on top of `TextOutput`, a `LocalFileStore`, and a CodeMirror 6 GW-BASIC language package.

## Interpreter additions

### Console requests

`AUTO` and `EDIT` cannot finish inside the VM. Their ops set `vm.consoleRequest` and end the program:

```ts
type ConsoleRequest =
  | { kind: 'auto'; next: number; step: number }
  | { kind: 'edit'; line: number }   // the VM has already printed the line
  | { kind: 'system' };
session.takeConsoleRequest(): ConsoleRequest | null
```

### RENUM (`src/basic/renum.ts`)

Pure function over the program's lines:

1. Map old numbers ≥ `old` to `new, new+inc, ...`. Fail with error 5 if any new number exceeds 65529 or is ≤ the highest kept line below `old`.
2. For each line, walk its tokens and find line references: a number token right after `GOTO`, `GOSUB`, `THEN`, `ELSE`, `RESTORE`, `RESUME`, `RUN`, and every number in the comma list after `ON ... GOTO/GOSUB`. `RESUME 0` and `RESUME NEXT` are not references.
3. Rebuild each line's text with mapped numbers (unknown targets kept, and reported as `Undefined line n in m`), then re-parse it.

### Program files

Program files live in the same `FileStore` as data files, like DOS. `SAVE` writes `LIST` text with CR LF line ends; `LOAD`/`MERGE` read with `ProgramStore.load`-style parsing and fail on the first unnumbered line (error 66). `FILES` matches DOS wildcards with a small glob → RegExp.

### Soft keys

`vm.softKeys: string[10]`, default GW-BASIC values with `\r` for Enter. `KEY LIST` prints them (Enter shown as `←`). The Console reads them for the bar and for F-key presses.

## Console

### Screen editor (`TextOutput` editing API)

The screen grid is the edit buffer. `TextOutput` gains methods that change cells without writing to the transcript:

- `typeChar(code, insert)`, `backspace()`, `deleteChar()`, `eraseLine()`, `eraseToEnd()`, `moveCursor(dRow, dCol)`, `home()`, `endOfLine()`
- `logicalLine(fromCol = 0)`: row text from `fromCol`, trimmed at the right.

Writes also draw glyphs on graphics screens through the existing `putChar`, so editing works in every `SCREEN` mode.

Console state machine: `prompt` (Ok), `auto` (prompt with a pre-typed number), `input` (program waiting in INPUT; remember the start row/column), `running` (keys go to `pushKey`). On Enter at the prompt: read the logical line, `newline()`, then `session.enter(line)`. During input: read from the input start, `newline()`, then `pushLine` with `echoInput: false` so the interpreter does not print it again.

### LocalFileStore

`FileStore` over `localStorage` keys `basik:file:<NAME>` holding Latin-1 text. Quota errors become error 61 `Disk full`.

## Code Editor (`src/editor/`)

- `gwbasic-language.ts`: a CodeMirror `StreamLanguage`. The tokenizer reuses the lexer rules: line number at the start of a line → `labelName`; words looked up in the catalogue and extension list → `keyword` (statements/commands/operators/keywords) or `function(variableName)` (functions); strings, numbers, `REM`/`'` comments and raw `DATA` text.
- `completion.ts`: completion source from `KEYWORDS` plus extensions, with `detail` = syntax and `info` = description; HW words get "not available in Basik".
- `lint.ts`: a `linter` that runs `loadScript` (or program load) and maps `Diagnostic { row, column }` to document positions; 400 ms delay.
- `BasicEditor.tsx`: React wrapper around `EditorView` with `basicSetup`, the language, completion, lint, an `aria-label`, and a dark retro theme.

## Testing

- RENUM: example tests for each reference kind, undefined references, overlap errors, and a property: renumbering then running gives the same transcript as the original (reuses the spec 1 program generator).
- SAVE/LOAD/MERGE/FILES/DELETE/KEY: example tests with `MemoryFileStore`.
- Screen editor: unit tests on `TextOutput` editing methods (typing, insert mode, wrap, backspace, logical line).
- Language: tokenizer tests over sample lines; completion and lint produce the expected entries.
