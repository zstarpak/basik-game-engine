# Implementation Plan: GW-BASIC Interpreter

P1 tasks come first. Tasks marked `*` are optional (P3) and are done only if time allows. Property numbers refer to the Correctness Properties in `design.md`.

- [x] 1. Set up the project
  - Vite + React + TypeScript (strict), vitest, fast-check, pinned versions from `steering/tech.md`
  - `scripts/setup.ps1`, `scripts/test.ps1`, `scripts/typecheck.ps1`, `scripts/build.ps1`, `scripts/check.ps1`
  - MIT `LICENSE`, `.gitignore` (never ignoring `.kiro`), placeholder app that builds
  - _Requirements: none (infrastructure)_

- [x] 2. Keyword catalogue and error table
  - [x] 2.1 `src/basic/catalog.ts`: every GW-BASIC reserved word with roles, priority (P1/P2/P3/HW), syntax and description
    - _Requirements: 1.3, 17.1, 17.2, 18.7_
  - [x] 2.2 `src/basic/errors.ts`: GW-BASIC 3.23 error codes and messages, `BasicError`, `errorMessage(code)`
    - _Requirements: 11.1, 11.7_
  - [x] 2.3 Tests: error table examples, `Unprintable error` for undefined codes
    - _Requirements: 11.1, 11.7_

- [x] 3. Lexer
  - [x] 3.1 `src/basic/lexer.ts`: words, keywords at word boundaries, `FN` names, `?`, `'`/`REM`, `DATA` raw text, numbers (decimal, E/D, &H, &O, suffixes, 8+ digits = double), strings, operators, optional line number, whitespace kept per token; `detokenize()` for LIST
    - _Requirements: 1.1–1.8, 2.6_
  - [x] 3.2 Example tests for each token rule, including `FORI=1TO10` as one name, `GOTO100` split, `PRINT#1`, unclosed strings
    - _Requirements: 1.1–1.8_
  - [x] 3.3 Property 4 (case does not matter) at lexer level
    - _Requirements: 1.1_
  - [x] 3.4 Property 21, lexer part: every catalogue word lexes as a keyword; names containing a keyword lex as identifiers
    - _Requirements: 1.3, 18.7_

- [x] 4. Values and number formatting
  - [x] 4.1 `src/basic/values.ts`: `Value` type, `cint`, `fround`, type promotion, arithmetic and logical operators with overflow and division-by-zero errors
    - _Requirements: 4.1, 4.4–4.8, 6.2–6.7_
  - [x] 4.2 `src/basic/format.ts`: number to text for PRINT and STR$, pinned by example tests (`PRINT 1/3`, `PRINT 1E7`, small numbers) to resolve the [verify] item
    - _Requirements: 9.1, 9.2_
  - [x] 4.3 Property 7 (logic laws), Property 8 (integer rounding), Property 9 (single storage), Property 11 (number print shape)
    - _Requirements: 4.4, 4.5, 6.2, 6.3, 9.1, 9.2_

- [x] 5. Parser
  - [x] 5.1 `src/basic/ast.ts` and the Pratt expression parser with the precedence table; error 22 for a missing operand
    - _Requirements: 6.1, 6.8_
  - [x] 5.2 Statement parsers for all P1 statements; loose parsing for `advanced` words; diagnostics with line and column
    - _Requirements: 1.4, 2.8, 3.6, 7, 8, 9, 10, 17.2_
  - [x] 5.3 Parser example tests, including `-2^2`, `2^3^2`, `IF … THEN … ELSE`, `=` as assignment vs comparison
    - _Requirements: 6.1, 7.3_

- [x] 6. Program store and LIST
  - [x] 6.1 `src/basic/program.ts`: enter/replace/delete lines, line range checks, version counter, `list(range)`, `loadScript` auto-numbering
    - _Requirements: 2.1–2.3, 2.6, 3.1–3.3, 3.6_
  - [x] 6.2 Property 3 (LIST round trip, structural part) and Property 20 (script numbering); the "same transcript" half of Property 3 is added in 8.3
    - _Requirements: 2.6, 2.7, 3.1–3.3_

- [x] 7. Variables and arrays
  - [x] 7.1 `src/basic/variables.ts`: `VariableStore`, `DEFtype` resolution with cache, arrays with auto-DIM, `OPTION BASE`, `ERASE`, `CLEAR`, namespace routing
    - _Requirements: 4.2, 4.3, 4.9, 4.10, 5.1–5.6, 18.1–18.3_
  - [x] 7.2 Property 16 (array bounds)
    - _Requirements: 5.1, 5.3, 5.4_

- [x] 8. Compiler and VM core
  - [x] 8.1 `src/basic/compiler.ts`: ops with `line`/`stmtStart`/`nextStmt`, closures for expressions, IF/ELSE jumps, static FOR/NEXT and WHILE/WEND matching
    - _Requirements: 3.5, 7.3–7.5, 12.2_
  - [x] 8.2 `src/basic/vm.ts`: step loop with budget, single control stack, GOTO/GOSUB/RETURN/ON…GOTO/GOSUB, FOR/NEXT, WHILE/WEND, END/STOP/CONT, Break, yields, depth limits
    - _Requirements: 7.1–7.8, 12.1–12.6_
  - [x] 8.3 Property 1 (budget independence), Property 2 (endless loops never block), Property 13 (control stack bounded)
    - _Requirements: 7, 12.1–12.6_

- [x] 9. Built-in functions and data statements
  - [x] 9.1 `src/basic/builtins.ts`: numeric and string functions, `MID$` statement, `TIMER`/`DATE$`/`TIME$`/`ERR`/`ERL`/`FRE`/`POS`/`CSRLIN`
    - _Requirements: 8.1–8.4_
  - [x] 9.2 `DATA`/`READ`/`RESTORE`, `DEF FN`, `SWAP`, `LET`, `CLEAR`, `TRON`/`TROFF`
    - _Requirements: 4.10, 8.5, 8.6, 8.9_
  - [x] 9.3 `src/basic/rng.ts` with `RND` and `RANDOMIZE` (with and without argument)
    - _Requirements: 8.7, 8.8_
  - [x] 9.4 Property 5 (integer arithmetic vs BigInt reference), Property 6 (precedence vs reference), Property 10 (string laws), Property 17 (determinism and isolation)
    - _Requirements: 4.6, 6.1, 6.4, 8.2, 8.7, 19.2, 19.3_

- [x] 10. Error handling
  - [x] 10.1 `ON ERROR GOTO`, `RESUME` variants, `ERROR n`, `ERR`/`ERL`, `No RESUME`, internal error wrapping
    - _Requirements: 11.1–11.7_
  - [x] 10.2 Property 14 (error trapping resumes correctly), Property 15 (error table)
    - _Requirements: 11.1, 11.3, 11.4, 11.7_

- [x] 11. Text screen and keyboard input
  - [x] 11.1 `ScreenBuffer` text mode: cursor, scrolling, `PRINT` with `;` `,` `TAB` `SPC`, `CLS`, `LOCATE`, `COLOR`, `WIDTH`, `WRITE`
    - _Requirements: 9.1–9.7_
  - [x] 11.2 `INPUT` (prompt rules, `?Redo from start`), `LINE INPUT`, `INKEY$` with scan codes, `INPUT$`
    - _Requirements: 10.1–10.5_
  - [x] 11.3 Property 12 (print zones) and INPUT example tests
    - _Requirements: 9.3, 10.1, 10.2_

- [x] 12. Session API and test host
  - [x] 12.1 `src/basic/session.ts` and `src/basic/index.ts`: `enter`, direct mode, `RUN`/`LIST`/`NEW`/`CONT`/`CLEAR`, `loadProgram`, `loadScript`, `run`, `step`, `pushKey`, `pushLine`, `break`, `onPrint`
    - _Requirements: 2.4, 2.5, 2.8, 3.4, 12.1_
  - [x] 12.2 `tests/basic/test-host.ts` and sample programs (guess the number, times table, bubble sort) run headless
    - _Requirements: 19.1, 19.2_

- [x] 13. Checkpoint: all text-mode tests and properties pass; review with the Owner

- [x] 14. Graphics
  - [x] 14.1 Screen modes 0/1/2/7/8/9, CGA/EGA palettes, `SCREEN` statement, mode-specific `COLOR`
    - _Requirements: 13.1, 13.2, 13.5_
  - [x] 14.2 `raster.ts`: clipped `plot`, `PSET`/`PRESET`, `LINE` with `STEP`/`B`/`BF`/style, `CIRCLE` with arcs and aspect, `PAINT`, `POINT`, dirty rectangles
    - _Requirements: 13.3, 13.4, 13.6_
  - [x] 14.3 8×8 bitmap font (public-domain font8x8 by Daniel Hepper, characters 0-127; SCREEN 9 pads it to 8×14) and `PRINT` in graphics modes. Characters 128-255 on graphics screens are a follow-up.
    - _Requirements: 9.6, 13.1_
  - [x] 14.4 Property 18 (drawing never escapes the screen), Property 19 (PAINT stays inside its border)
    - _Requirements: 13.3, 13.4, 13.6_

- [x] 15. Sound
  - [x] 15.1 `BEEP`, `SOUND` with range check, foreground yield until the queue is empty
    - _Requirements: 14.1, 14.2, 14.4_

- [x] 16. Host integration for the game engine
  - [x] 16.1 Namespaces, shared `VariableStore`, extension registry (statements, functions, yielding), reserved-name check, keyword list export for the editor
    - _Requirements: 18.1–18.7_
  - [x] 16.2 Tests with a fake `SELF.` namespace and a yielding `WAITFRAME` extension
    - _Requirements: 18.2, 18.3, 18.6_

- [x] 17. Hardware statements
  - [x] 17.1 `Advanced Feature` op for every `HW` and unbuilt catalogue word; Property 21 in full
    - _Requirements: 17.1–17.3_

- [x] 18. Performance
  - [x] 18.1 vitest bench: 100,000-iteration loop under 1 second; profile and fix hot spots if not
    - _Requirements: 12.7_

- [x] 19. Checkpoint: all P1 requirements done; review with the Owner

- [x] 20. P2 features
  - [x] 20.1 `PRINT USING` (screen and file)
    - _Requirements: 9.8, 16.2_
  - [x] 20.2 `DRAW`
    - _Requirements: 13.7_
  - [x] 20.3 `PLAY` parser and foreground/background music
    - _Requirements: 14.3, 14.4_
  - [x] 20.4 `ON KEY`, `KEY(n)`, `ON TIMER`, `TIMER ON/OFF/STOP`
    - _Requirements: 15.1–15.4_
  - [x] 20.5 Sequential files: `OPEN`, `CLOSE`, `PRINT #`, `WRITE #`, `INPUT #`, `LINE INPUT #`, `EOF`, `LOF`, `LOC`, `KILL`, `NAME`
    - _Requirements: 16.1–16.4_

- [x]* 21. P3 features
  - [x]* 21.1 `VIEW`, `WINDOW`, `PALETTE`, graphics `GET`/`PUT`
    - _Requirements: 13.8_
  - [x]* 21.2 Random-access files and `MKI$`/`CVI` family
    - _Requirements: 16.5_
