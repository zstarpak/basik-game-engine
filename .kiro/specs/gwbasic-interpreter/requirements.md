# Requirements Document: GW-BASIC Interpreter

## Introduction

The GW-BASIC Interpreter is the core of Basik. It runs GW-BASIC 3.23 style programs inside the browser, one small step at a time, so that BASIC code can drive a game loop without freezing the page. It is plain TypeScript with no UI code. Screens, sound, keyboard, clock and files are reached through host interfaces, so the same interpreter runs in the console, in event scripts, in the exported game player and in Node tests.

The Microsoft GW-BASIC source (MIT, 1983) and the GW-BASIC 3.23 user manual are the behaviour references. Where the original depends on IBM PC hardware, this spec states the Basik behaviour instead.

Each requirement has a priority for the Kiroween deadline (4 Dec 2026):

- P1: needed for the demo game and the console. Built first.
- P2: needed to call it "GW-BASIC" with a straight face. Built after P1.
- P3: nice to have. Built only if time allows; until then the statement raises error 73 `Advanced Feature`.

## Glossary

- **Interpreter**: the TypeScript module that tokenizes, parses and runs GW-BASIC code.
- **Host**: the code that embeds the Interpreter (console, game runtime, player, tests) and supplies screen, sound, input, clock and file services.
- **Program**: an ordered set of numbered lines held by one Interpreter session.
- **Script**: a piece of BASIC code attached to a game event. A Script may omit line numbers.
- **Direct mode**: running a line typed without a line number immediately, as at the GW-BASIC `Ok` prompt.
- **Statement**: one command within a line. Statements in a line are separated by `:`.
- **Step**: one call from the Host that lets the Interpreter run up to a given number of Statements (the budget).
- **Yield**: the Interpreter stopping before its budget is used up because it is waiting for something (input, sound, the next frame).
- **Variable Store**: the object that holds variables. Several Scripts can share one Variable Store for global variables.
- **Namespace**: a dotted variable prefix owned by the Host, such as `SELF.` or `PLAYER.`, whose variables are read and written by the Host.
- **Extension**: a statement or function added by the Host, such as `SPAWN` or `GOSCENE`, that is not part of GW-BASIC.
- **Screen Buffer**: the indexed-colour pixel and text buffer that graphics and text statements draw into. The Host turns it into canvas pixels.

## Requirements

### Requirement 1: Tokenizing source text (P1)

**User Story:** As a BASIC programmer, I want to type code the way GW-BASIC accepted it, so that old listings and old habits work.

#### Acceptance Criteria

1. WHEN source text is tokenized, THE Interpreter SHALL treat keywords, variable names and function names case-insensitively and store them in upper case.
2. THE Interpreter SHALL accept variable names that start with a letter, continue with letters, digits or periods, are up to 40 characters long, and optionally end with one type suffix `$`, `%`, `!` or `#`.
3. WHEN a word is exactly a reserved word, THE Interpreter SHALL treat it as that keyword; a reserved word embedded inside a longer name (for example `TOTAL`) SHALL be part of the name.
4. IF a statement uses a reserved word as a variable name, THEN THE Interpreter SHALL raise error 2 `Syntax error`.
5. THE Interpreter SHALL accept `?` as `PRINT` and `'` as `REM`, and SHALL ignore everything after `REM` or `'` on that line.
6. THE Interpreter SHALL accept numeric literals in decimal, with an `E` or `D` exponent, in hexadecimal (`&H1F`), in octal (`&O17` and `&17`), and with a type suffix.
7. THE Interpreter SHALL accept string literals in double quotes, and SHALL accept a string literal left unclosed at the end of a line as ending at the end of the line.
8. THE Interpreter SHALL treat a name that starts with `FN` as a call to a user function defined with `DEF FN`.

### Requirement 2: Program lines and direct mode (P1)

**User Story:** As a BASIC programmer, I want to enter, replace and delete numbered lines and run unnumbered lines at once, so that the console behaves like GW-BASIC.

#### Acceptance Criteria

1. WHEN the Host submits a line that starts with a line number from 0 to 65529, THE Interpreter SHALL store it in the Program, replacing any line with the same number, and keep the Program in ascending line order.
2. WHEN the Host submits a line number with nothing after it, THE Interpreter SHALL delete that line; IF no such line exists, THEN THE Interpreter SHALL raise error 8 `Undefined line number`.
3. IF a line number is above 65529, THEN THE Interpreter SHALL raise error 2 `Syntax error`.
4. WHEN the Host submits a line without a line number, THE Interpreter SHALL run it in Direct mode.
5. THE Interpreter SHALL support the commands `RUN`, `RUN n`, `LIST`, `LIST n-m`, `NEW`, `CONT` and `CLEAR`; console-only commands (`LOAD`, `SAVE`, `AUTO`, `RENUM`, `DELETE`, `EDIT`, `FILES`, `SYSTEM`) are defined in the `basic-console-editor` spec.
6. WHEN `LIST` runs, THE Interpreter SHALL print each line with keywords in upper case, the original spacing kept, and strings and comments unchanged.
7. WHEN the listed text of a Program is submitted again as source, THE Interpreter SHALL produce a Program that behaves identically to the original.
8. IF a statement that only makes sense inside a program (such as `DEF FN`) is used in Direct mode, THEN THE Interpreter SHALL raise error 12 `Illegal direct`.

### Requirement 3: Scripts for game events (P1)

**User Story:** As a game maker, I want to write short event scripts without line numbers, so that small actions stay quick to write.

#### Acceptance Criteria

1. WHEN the Host loads a Script in which no line has a line number, THE Interpreter SHALL number its lines 10, 20, 30 and so on, in order.
2. WHEN the Host loads a Script in which every line has a line number, THE Interpreter SHALL use those numbers.
3. IF a Script mixes numbered and unnumbered lines, THEN THE Interpreter SHALL reject it with error 2 `Syntax error` and report the first unnumbered line.
4. WHEN a Script reports an error, THE Interpreter SHALL include the Script identifier given by the Host and the line number, so the editor can jump to the exact line.
5. THE Interpreter SHALL parse a Script once when it is loaded and reuse the parsed form every time the Script runs.
6. WHEN a Script is loaded, THE Interpreter SHALL report every syntax error in it without running it, so the editor can show errors before Play.

### Requirement 4: Data types and variables (P1)

**User Story:** As a BASIC programmer, I want GW-BASIC's number and string types, so that numeric results and errors match what I remember.

#### Acceptance Criteria

1. THE Interpreter SHALL support four types: integer (`%`, 16-bit signed, -32768 to 32767), single precision (`!`, the default), double precision (`#`) and string (`$`, 0 to 255 characters).
2. THE Interpreter SHALL treat `A`, `A%`, `A!`, `A#` and `A$` as five different variables, with `A` meaning the default type of names starting with `A`.
3. WHEN `DEFINT`, `DEFSNG`, `DEFDBL` or `DEFSTR` runs with a letter range, THE Interpreter SHALL use that type for names in the range that have no suffix.
4. THE Interpreter SHALL round single precision results to 24-bit mantissa precision (IEEE 754 single) and keep double precision results as IEEE 754 double, both limited to the GW-BASIC range: a magnitude of 2^127 (about 1.701412E+38) or more SHALL raise error 6 `Overflow`, and a magnitude below 2^-128 (about 2.938736E-39) SHALL become 0.
5. WHEN a non-integer value is stored in an integer variable or passed where an integer is needed, THE Interpreter SHALL round it to the nearest integer, with halves rounded away from zero.
6. IF a value outside -32768 to 32767 is stored in an integer variable, converted with `CINT`, or used as an operand of `\`, `MOD` or a logical operator, THEN THE Interpreter SHALL raise error 6 `Overflow`. WHEN `+`, `-`, `*` or unary `-` on integers gives a result outside that range, THE Interpreter SHALL return the result as single precision, as GW-BASIC does (`PRINT 300*300` prints `90000`).
7. IF a string result would be longer than 255 characters, THEN THE Interpreter SHALL raise error 15 `String too long`.
8. IF a string is used where a number is needed, or a number where a string is needed, THEN THE Interpreter SHALL raise error 13 `Type mismatch`.
9. WHEN a variable is read before it is assigned, THE Interpreter SHALL return 0 for numeric variables and the empty string for string variables.
10. THE Interpreter SHALL support `LET`, assignment without `LET`, `SWAP` and `CLEAR` (which resets all variables, arrays, `DEF FN` definitions and `DATA` position).

### Requirement 5: Arrays (P1)

**User Story:** As a BASIC programmer, I want arrays that behave like GW-BASIC arrays, so that tile maps and high-score tables are easy.

#### Acceptance Criteria

1. WHEN `DIM` runs, THE Interpreter SHALL create an array of the given type with one or more dimensions and every element set to 0 or the empty string.
2. WHEN an array element is used before the array is dimensioned, THE Interpreter SHALL create the array with an upper bound of 10 in each used dimension.
3. WHEN `OPTION BASE 1` runs before any array is created, THE Interpreter SHALL use 1 as the lowest index; otherwise the lowest index SHALL be 0.
4. IF an index is outside the array bounds, THEN THE Interpreter SHALL raise error 9 `Subscript out of range`.
5. IF `DIM` runs for an array that already exists, or `OPTION BASE` runs after an array exists, THEN THE Interpreter SHALL raise error 10 `Duplicate Definition`.
6. WHEN `ERASE` runs, THE Interpreter SHALL remove the named arrays so that they can be dimensioned again.

### Requirement 6: Expressions and operators (P1)

**User Story:** As a BASIC programmer, I want expressions to evaluate in GW-BASIC order, so that formulas give the same answers.

#### Acceptance Criteria

1. THE Interpreter SHALL apply operators in this order, from highest to lowest: `^`; unary `-` and `+`; `*` and `/`; `\`; `MOD`; binary `+` and `-`; relational operators (`=`, `<>`, `><`, `<`, `>`, `<=`, `=<`, `>=`, `=>`); `NOT`; `AND`; `OR`; `XOR`; `EQV`; `IMP`. Operators of equal precedence SHALL be applied left to right.
2. WHEN a relational operator is true, THE Interpreter SHALL return -1; WHEN it is false, THE Interpreter SHALL return 0.
3. WHEN `NOT`, `AND`, `OR`, `XOR`, `EQV` or `IMP` runs, THE Interpreter SHALL convert its operands to 16-bit integers and work bit by bit.
4. WHEN `\` or `MOD` runs, THE Interpreter SHALL round its operands to integers first; `\` SHALL truncate toward zero, and `MOD` SHALL give a result with the sign of the left operand.
5. WHEN `+` is applied to two strings, THE Interpreter SHALL join them; WHEN a relational operator is applied to two strings, THE Interpreter SHALL compare them by character code.
6. IF a division or `\` or `MOD` has a divisor of zero, THEN THE Interpreter SHALL raise error 11 `Division by zero`.
7. IF a single or double precision result is too large to hold, THEN THE Interpreter SHALL raise error 6 `Overflow`. (GW-BASIC printed a warning and continued with the largest number; Basik stops so the bug is visible, and `ON ERROR` can trap it.)
9. IF `0 ^ n` is evaluated with a negative `n`, THEN THE Interpreter SHALL raise error 11 `Division by zero`; IF a negative number is raised to a non-integer power, THEN THE Interpreter SHALL raise error 5 `Illegal function call`.
8. IF an expression is incomplete, such as `A = 2 +`, THEN THE Interpreter SHALL raise error 22 `Missing operand`.

### Requirement 7: Control flow (P1)

**User Story:** As a BASIC programmer, I want `GOTO`, `GOSUB`, loops and `IF` to work as in GW-BASIC, so that classic program structure works.

#### Acceptance Criteria

1. THE Interpreter SHALL support `GOTO n`, `GOSUB n`, `RETURN`, `RETURN n`, `ON x GOTO list` and `ON x GOSUB list`.
2. WHEN `ON x GOTO` or `ON x GOSUB` runs with `x` equal to 0 or greater than the number of targets, THE Interpreter SHALL continue with the next statement; IF `x` is negative or above 255, THEN THE Interpreter SHALL raise error 5 `Illegal function call`.
3. THE Interpreter SHALL support single-line `IF cond THEN statements [ELSE statements]`, `IF cond THEN n [ELSE n]` and `IF cond GOTO n`.
4. THE Interpreter SHALL support `FOR v = a TO b [STEP s]` and `NEXT [v[, v...]]`; WHEN the start value is already past the limit, THE Interpreter SHALL skip the loop body and continue after the matching `NEXT`.
5. THE Interpreter SHALL support `WHILE cond` and `WEND`, including nested loops.
6. WHEN `END` runs, THE Interpreter SHALL stop the Program and close open files; WHEN `STOP` runs, THE Interpreter SHALL stop and report `Break in n`, and `CONT` SHALL resume after it.
7. IF a jump targets a missing line, THEN THE Interpreter SHALL raise error 8 `Undefined line number`.
8. IF control-flow statements do not match, THEN THE Interpreter SHALL raise the matching error: 1 `NEXT without FOR`, 3 `RETURN without GOSUB`, 26 `FOR without NEXT`, 29 `WHILE without WEND`, 30 `WEND without WHILE`.

### Requirement 8: Built-in functions and data statements (P1)

**User Story:** As a BASIC programmer, I want the standard GW-BASIC functions, so that I don't have to reinvent them.

#### Acceptance Criteria

1. THE Interpreter SHALL provide the numeric functions `ABS`, `ATN`, `CDBL`, `CINT`, `COS`, `CSNG`, `EXP`, `FIX`, `INT`, `LOG`, `RND`, `SGN`, `SIN`, `SQR` and `TAN`.
2. THE Interpreter SHALL provide the string functions `ASC`, `CHR$`, `HEX$`, `INSTR`, `LEFT$`, `LEN`, `MID$`, `OCT$`, `RIGHT$`, `SPACE$`, `STR$`, `STRING$` and `VAL`, and the `MID$` assignment statement.
3. THE Interpreter SHALL provide `TIMER`, `DATE$`, `TIME$`, `ERR`, `ERL`, `FRE`, `POS`, `CSRLIN`, `INKEY$` and `INPUT$`, taking the clock and keyboard from the Host.
4. IF a function gets an argument outside its allowed range (such as `SQR(-1)`, `LOG(0)`, `CHR$(256)` or `LEFT$(A$, -1)`), THEN THE Interpreter SHALL raise error 5 `Illegal function call`.
5. THE Interpreter SHALL support `DATA`, `READ` and `RESTORE [n]`; IF `READ` runs past the last item, THEN THE Interpreter SHALL raise error 4 `Out of DATA`.
6. THE Interpreter SHALL support single-line `DEF FNname[(params)] = expression` with parameters local to the call; IF an undefined function is called, THEN THE Interpreter SHALL raise error 18 `Undefined user function`.
7. THE Interpreter SHALL produce random numbers from a seeded generator: `RND` or `RND(x>0)` gives the next number, `RND(0)` repeats the last one, `RND(x<0)` reseeds from `x`, and `RANDOMIZE n` reseeds from `n`.
8. WHEN `RANDOMIZE` runs without an argument, THE Interpreter SHALL ask `Random number seed (-32768 to 32767)?` and wait for input, as GW-BASIC does.
9. THE Interpreter SHALL support `TRON` and `TROFF`, printing `[n]` for each line run while tracing is on.

### Requirement 9: Text output (P1, `PRINT USING` P2)

**User Story:** As a BASIC programmer, I want `PRINT` output to look exactly like GW-BASIC, so that score displays and menus line up.

#### Acceptance Criteria

1. WHEN `PRINT` prints a number, THE Interpreter SHALL put a space before positive numbers and zero, a `-` before negative numbers, and a space after every number.
2. THE Interpreter SHALL print single precision numbers rounded to 7 significant digits and double precision numbers rounded to 16, without trailing zeros and without a `0` before the decimal point; it SHALL use fixed notation when the number is below 10^7 (10^16 for double) and needs at most 7 (16) digits after the decimal point, and otherwise exponent notation such as `3.333333E-02` or `1D+20`.
3. WHEN items are separated by `;`, THE Interpreter SHALL print them with nothing in between; WHEN separated by `,`, THE Interpreter SHALL move to the next 14-column print zone.
4. WHEN a `PRINT` statement ends with `;` or `,`, THE Interpreter SHALL leave the cursor on the same line.
5. THE Interpreter SHALL support `TAB(n)` and `SPC(n)` inside `PRINT`.
6. THE Interpreter SHALL support `CLS`, `LOCATE row, col[, cursor]`, `COLOR fg[, bg[, border]]`, `WIDTH 40` and `WIDTH 80`, and `WRITE`.
7. WHEN the cursor moves past the last text row, THE Interpreter SHALL scroll the text area up by one row.
8. (P2) THE Interpreter SHALL support `PRINT USING` with the format characters `#`, `.`, `,`, `+`, `-`, `**`, `$$`, `**$`, `^^^^`, `!`, `&` and `\ \`.

### Requirement 10: Keyboard input (P1)

**User Story:** As a player, I want BASIC programs to ask me for input and read keys, so that games can be interactive.

#### Acceptance Criteria

1. WHEN `INPUT ["prompt";] vars` runs, THE Interpreter SHALL print the prompt followed by `? ` and Yield until the Host delivers a line of text; with `,` instead of `;` after the prompt, THE Interpreter SHALL leave out the `? `.
2. IF the input has the wrong number of values or a value of the wrong type, THEN THE Interpreter SHALL print `?Redo from start` and ask again.
3. WHEN `LINE INPUT ["prompt";] var$` runs, THE Interpreter SHALL read the whole line, commas included, into the variable.
4. WHEN `INKEY$` is read, THE Interpreter SHALL return the next key from the Host's key queue without waiting, or the empty string if there is none; extended keys (arrows, function keys) SHALL return `CHR$(0)` followed by the GW-BASIC scan code.
5. WHEN `INPUT$(n)` runs, THE Interpreter SHALL Yield until `n` characters have been typed and return them without echoing.

### Requirement 11: Error handling (P1)

**User Story:** As a BASIC programmer, I want GW-BASIC's error numbers and messages and `ON ERROR` trapping, so that my programs can recover from mistakes.

#### Acceptance Criteria

1. THE Interpreter SHALL use the GW-BASIC 3.23 error numbers and messages (for example 2 `Syntax error`, 5 `Illegal function call`, 11 `Division by zero`, 73 `Advanced Feature`).
2. WHEN an error is not trapped during a Program, THE Interpreter SHALL stop and report `<message> in <line>`; in Direct mode it SHALL report `<message>` only.
3. WHEN `ON ERROR GOTO n` is active and an error happens, THE Interpreter SHALL set `ERR` and `ERL` and jump to line `n`.
4. THE Interpreter SHALL support `RESUME`, `RESUME 0`, `RESUME NEXT` and `RESUME n` inside an error handler.
5. IF an error happens inside an error handler, or `ON ERROR GOTO 0` runs inside one, THEN THE Interpreter SHALL stop and report the error.
6. IF `RESUME` runs outside an error handler, THEN THE Interpreter SHALL raise error 20 `RESUME without error`; IF a handler reaches `END` or the end of the Program without `RESUME`, THEN THE Interpreter SHALL raise error 19 `No RESUME`.
7. WHEN `ERROR n` runs, THE Interpreter SHALL raise error `n` as if it had happened, and for codes without a defined message SHALL report `Unprintable error`.

### Requirement 12: Step-by-step execution (P1)

**User Story:** As the game runtime, I want to run BASIC in small slices each frame, so that a long or endless BASIC loop never freezes the browser.

#### Acceptance Criteria

1. WHEN the Host calls Step with a budget, THE Interpreter SHALL run at most that many Statements and then return one of: `running` (budget used up), `yield` (with the reason), `ended`, `stopped` (by `STOP` or Break) or `error` (with code, message, line and Script identifier).
2. THE Interpreter SHALL never run more Statements in one Step than the budget, including inside loops, so that `10 GOTO 10` returns `running` each Step.
3. WHEN a Program is run with any positive budget, THE Interpreter SHALL produce the same output, variables and final status as with any other budget, given the same input.
4. WHEN the Host sends Break (Ctrl+Break), THE Interpreter SHALL stop at the next Statement boundary and report `Break in n`, and `CONT` SHALL resume.
5. WHEN a Statement needs something the Host has not delivered yet (input text, a key, a sound to finish, the next frame), THE Interpreter SHALL Yield and SHALL resume from that exact point on the next Step once it is available.
6. IF `DEF FN` calls nest deeper than 100 levels, or `GOSUB`, `FOR` and `WHILE` nesting together pass 1,000 entries, THEN THE Interpreter SHALL raise error 7 `Out of memory` instead of exhausting the JavaScript stack.
7. THE Interpreter SHALL run a 100,000-iteration `FOR` loop with one assignment inside in under 1 second in desktop Chrome on a mid-range laptop.

### Requirement 13: Graphics (P1, `DRAW` P2, `VIEW`/`WINDOW`/`PALETTE`/`GET`/`PUT` P3)

**User Story:** As a BASIC programmer, I want GW-BASIC's graphics statements, so that I can draw games the way I did at school.

#### Acceptance Criteria

1. THE Interpreter SHALL support `SCREEN` modes 0 (text, 40 or 80 columns, 16 colours), 1 (320x200, 4 colours), 2 (640x200, 2 colours), 7 (320x200, 16 colours), 8 (640x200, 16 colours) and 9 (640x350, 16 colours), with the CGA and EGA default palettes; IF any other mode is requested, THEN THE Interpreter SHALL raise error 5 `Illegal function call`.
2. WHEN `SCREEN` changes mode, THE Interpreter SHALL clear the Screen Buffer and set its size, colour count and text grid for that mode.
3. THE Interpreter SHALL support `PSET`, `PRESET`, `LINE` (including `-`, `STEP`, `B`, `BF` and the line-style argument), `CIRCLE` (including arcs and aspect ratio), `PAINT` (fill up to a border colour) and the `POINT` function.
4. WHEN a drawing goes outside the screen, THE Interpreter SHALL clip it and SHALL NOT raise an error.
5. IF a graphics statement runs in `SCREEN 0`, THEN THE Interpreter SHALL raise error 5 `Illegal function call`.
6. THE Interpreter SHALL draw into a Screen Buffer of colour indexes and tell the Host which area changed, so the Host repaints only what is needed.
7. (P2) THE Interpreter SHALL support the `DRAW` string commands `U D L R E F G H M B N A TA C S P X`.
8. (P3) THE Interpreter SHALL support `VIEW`, `WINDOW`, `PALETTE` and graphics `GET`/`PUT` with `PSET`, `PRESET`, `AND`, `OR` and `XOR`.

### Requirement 14: Sound (P1, `PLAY` P2)

**User Story:** As a game maker, I want PC speaker sounds and music, so that games sound like 1987.

#### Acceptance Criteria

1. WHEN `BEEP` runs, THE Interpreter SHALL ask the Host to play an 800 Hz tone for 0.25 seconds.
2. WHEN `SOUND freq, duration` runs, THE Interpreter SHALL ask the Host to play a square-wave tone at `freq` Hz (37 to 32767) for `duration` clock ticks of 1/18.2 seconds; IF `freq` is out of range, THEN THE Interpreter SHALL raise error 5 `Illegal function call`.
3. (P2) THE Interpreter SHALL support `PLAY` music strings with notes `A`-`G`, `#`, `+`, `-`, `O`, `<`, `>`, `L`, `N`, `P`, `T`, `.`, `MN`, `ML`, `MS`, `MF`, `MB` and `X`.
4. WHILE music is in foreground mode (`MF`, the default), THE Interpreter SHALL Yield until the notes finish; in background mode (`MB`) it SHALL continue at once.

### Requirement 15: Event trapping (P2)

**User Story:** As a BASIC programmer, I want `ON KEY` and `ON TIMER`, so that classic event-driven BASIC programs run.

#### Acceptance Criteria

1. THE Interpreter SHALL support `ON KEY(n) GOSUB line` with `KEY(n) ON`, `KEY(n) OFF` and `KEY(n) STOP` for keys 1 to 14 (F1-F10 and the four arrow keys).
2. THE Interpreter SHALL support `ON TIMER(s) GOSUB line` with `TIMER ON`, `TIMER OFF` and `TIMER STOP`.
3. WHEN a trapped event happens, THE Interpreter SHALL perform the `GOSUB` at the next Statement boundary and SHALL not trap the same event again until the handler's `RETURN`.
4. WHEN a trap is in `STOP` state, THE Interpreter SHALL remember the event and perform the `GOSUB` as soon as the trap is turned `ON`.

### Requirement 16: Files (P2 sequential, P3 random access)

**User Story:** As a BASIC programmer, I want to save and load data files, so that games can keep high scores.

#### Acceptance Criteria

1. THE Interpreter SHALL support `OPEN` in both syntaxes (`OPEN "O", #1, "F"` and `OPEN "F" FOR OUTPUT AS #1`) with modes `INPUT`, `OUTPUT` and `APPEND`, file numbers 1 to 15, and `CLOSE`.
2. THE Interpreter SHALL support `PRINT #`, `PRINT # USING`, `WRITE #`, `INPUT #`, `LINE INPUT #` and the functions `EOF`, `LOF` and `LOC`.
3. THE Interpreter SHALL support `KILL` and `NAME`, using a file store supplied by the Host; file names SHALL be case-insensitive.
4. IF a file operation is not valid, THEN THE Interpreter SHALL raise the matching error: 52 `Bad file number`, 53 `File not found`, 54 `Bad file mode`, 55 `File already open`, 58 `File already exists`, 62 `Input past end` or 64 `Bad file name`.
5. (P3) THE Interpreter SHALL support random-access files with `FIELD`, `GET #`, `PUT #`, `LSET`, `RSET`, `MKI$`, `MKS$`, `MKD$`, `CVI`, `CVS` and `CVD`.

### Requirement 17: Hardware features that do not exist in a browser (P1)

**User Story:** As a BASIC programmer, I want a clear message when I use a statement that needs 1980s hardware, so that I know it is not a bug.

#### Acceptance Criteria

1. WHEN any of `PEEK`, `POKE`, `DEF SEG`, `BLOAD`, `BSAVE`, `OUT`, `INP`, `WAIT`, `CALL`, `CALLS`, `USR`, `DEF USR`, `VARPTR`, `VARPTR$`, `IOCTL`, `IOCTL$`, `COM`, `ON COM`, `LPRINT`, `LLIST`, `LPOS`, `MOTOR`, `PEN`, `ON PEN`, `STRIG`, `ON STRIG`, `STICK`, `ENVIRON`, `ENVIRON$`, `SHELL`, `CHAIN`, `COMMON` or `MERGE` runs, THE Interpreter SHALL raise error 73 `Advanced Feature`.
2. THE Interpreter SHALL still tokenize and `LIST` those statements, so old listings load without syntax errors.
3. WHEN a P2 or P3 statement from this document is not yet built, THE Interpreter SHALL raise error 73 `Advanced Feature` for it.

### Requirement 18: Host integration for the game engine (P1)

**User Story:** As the game runtime, I want to share variables across scripts, expose object properties and add engine statements, so that BASIC can control the game.

#### Acceptance Criteria

1. THE Interpreter SHALL accept a Variable Store from the Host, so that several Scripts can share one set of global variables.
2. WHEN a variable name starts with a Namespace registered by the Host (for example `SELF.` or `PLAYER.`), THE Interpreter SHALL read and write it through the Host, which SHALL decide the value and type; all other names SHALL use the Variable Store.
3. IF the Host rejects a Namespace variable (unknown property or wrong type), THEN THE Interpreter SHALL raise the error code the Host returns.
4. THE Interpreter SHALL let the Host register Extension statements and functions, each with a name, argument types and a handler; Extensions SHALL be tokenized as keywords and listed in upper case.
5. IF an Extension name is the same as a GW-BASIC reserved word, THEN THE Interpreter SHALL reject the registration.
6. THE Interpreter SHALL let an Extension statement Yield (for example a `WAITFRAME` extension that waits for the next frame).
7. THE Interpreter SHALL provide the list of keywords, functions and Extensions with short descriptions, so the editor can offer highlighting and autocomplete.

### Requirement 19: Determinism and isolation (P1)

**User Story:** As a developer, I want the same program with the same inputs to give the same result, so that bugs can be reproduced and tested.

#### Acceptance Criteria

1. THE Interpreter SHALL take time (`TIMER`, `TIME$`, `DATE$`) only from a clock supplied by the Host.
2. WHEN a Program runs twice with the same seed, the same clock readings and the same input, THE Interpreter SHALL produce identical output and identical final variables.
3. THE Interpreter SHALL use no global state, so that several Interpreter sessions can run side by side on one page.
4. THE Interpreter SHALL not use `eval`, `Function` or any other way of running generated JavaScript.
