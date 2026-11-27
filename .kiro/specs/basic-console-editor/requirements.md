# Requirements Document: GW-BASIC Console and Code Editor

## Introduction

This spec turns the minimal console from spec 1 into the real GW-BASIC experience, and adds the code editor that the studio's event scripts will use.

- The **Console** is the GW-BASIC screen: the `Ok` prompt, the full-screen editor (move the cursor anywhere, change a listed line, press Enter), function keys, and the program-management commands `AUTO`, `RENUM`, `DELETE`, `EDIT`, `LOAD`, `SAVE`, `MERGE`, `FILES` and `SYSTEM`.
- The **Code Editor** is a modern editor for BASIC text (CodeMirror 6) with GW-BASIC highlighting, autocomplete and error underlines, driven by the interpreter's own keyword catalogue and parser.

Priorities: P1 is needed for the demo; P2 is nice to have.

## Glossary

- **Console**: the React component that shows the 80x25 (or graphics) screen and handles the keyboard.
- **Screen Editor**: GW-BASIC's full-screen editing model, where the text on screen is the edit buffer.
- **Logical line**: the text of the screen row under the cursor, from column 1 (or from where `INPUT` started) to the last non-blank character.
- **Program file**: a program saved as ASCII text in the File Store, named with a `.BAS` extension.
- **Code Editor**: the CodeMirror-based editor component.

## Requirements

### Requirement 1: Full-screen editing (P1)

**User Story:** As a GW-BASIC user, I want to move the cursor over the screen and edit any line I see, so that I can fix a listed line and press Enter, as I did at school.

#### Acceptance Criteria

1. WHEN a printable key is typed at the `Ok` prompt or during `INPUT`, THE Console SHALL put the character at the cursor and move the cursor right, wrapping to the next row at the right edge.
2. THE Console SHALL move the cursor with the arrow keys, Home (top-left), End (end of the logical line) and Ctrl+Home (clear screen).
3. WHEN Insert is pressed, THE Console SHALL toggle insert mode, in which typing shifts the rest of the row right; the cursor SHALL show insert mode as a half-height block.
4. THE Console SHALL delete the character left of the cursor with Backspace and the character under it with Delete, shifting the rest of the row left; Esc SHALL erase the logical line; Ctrl+End SHALL erase to the end of the line.
5. WHEN Enter is pressed at the `Ok` prompt, THE Console SHALL take the logical line under the cursor, move to a new line and submit it, so that editing a listed line and pressing Enter replaces that program line.
6. WHEN Enter is pressed during `INPUT` or `LINE INPUT`, THE Console SHALL submit the text from the position where input started, without the interpreter printing it a second time.
7. WHILE a program runs and is not waiting for input, THE Console SHALL pass keys to the program (`INKEY$`, `INPUT$`, `ON KEY`) instead of editing the screen.
8. WHEN text is pasted, THE Console SHALL enter it line by line as if typed and followed by Enter.

### Requirement 2: Function keys (P1)

**User Story:** As a GW-BASIC user, I want the F-key bar and soft keys, so that F2 runs and F1 lists.

#### Acceptance Criteria

1. THE Console SHALL start with the GW-BASIC soft keys: F1 `LIST`, F2 `RUN`←, F3 `LOAD"`, F4 `SAVE"`, F5 `CONT`←, F6 `,"LPT1:"`←, F7 `TRON`←, F8 `TROFF`←, F9 `KEY`, F10 `SCREEN 0,0,0`←, where ← is Enter.
2. WHEN `KEY n, s$` runs, THE Interpreter SHALL set soft key n (1-10) to `s$` (up to 15 characters, `CHR$(13)` for Enter); IF n is outside 1-10, THEN it SHALL raise error 5.
3. WHEN `KEY LIST` runs, THE Interpreter SHALL print all ten soft keys; WHEN `KEY ON` or `KEY OFF` runs, THE Console SHALL show or hide the bar on row 25 with the first six characters of each key.
4. WHEN a soft key is pressed at the prompt or during `INPUT`, THE Console SHALL type its text.

### Requirement 3: Program management commands (P1)

**User Story:** As a BASIC programmer, I want AUTO, RENUM, DELETE and EDIT, so that I can manage line numbers without retyping.

#### Acceptance Criteria

1. WHEN `AUTO [start][,inc]` runs (defaults 10, 10), THE Console SHALL show each next line number followed by a space, or by `*` when that line already exists, and SHALL stop AUTO on Ctrl+C (Ctrl+Break) without storing the current line; an entered line with only its number SHALL NOT delete the existing line in AUTO mode.
2. WHEN `RENUM [new][,[old][,inc]]` runs (defaults 10, first line, 10), THE Interpreter SHALL renumber the lines from `old` onwards and update every line reference in `GOTO`, `GOSUB`, `THEN`, `ELSE`, `ON ... GOTO/GOSUB`, `ON ERROR GOTO`, `RESTORE`, `RESUME` and `RUN`.
3. IF a reference points to a missing line, THEN RENUM SHALL keep it and print `Undefined line <n> in <m>`; IF the new numbers would overlap lines before `old` or exceed 65529, THEN RENUM SHALL change nothing and raise error 5.
4. WHEN `DELETE a-b`, `DELETE a`, `DELETE -b` or `DELETE a-` runs, THE Interpreter SHALL delete that range; IF a single line given does not exist, THEN it SHALL raise error 5.
5. WHEN `EDIT n` runs, THE Console SHALL print line n and put the cursor on its first character for editing; IF line n does not exist, THEN it SHALL raise error 8.
6. Every one of these commands SHALL end the program when used inside one, as in GW-BASIC.

### Requirement 4: Saving and loading programs (P1)

**User Story:** As a BASIC programmer, I want SAVE, LOAD and FILES, so that my programs survive a page reload.

#### Acceptance Criteria

1. WHEN `SAVE "name"` runs, THE Interpreter SHALL write the `LIST` text of the program to the File Store as `NAME.BAS` (adding `.BAS` when the name has no extension); the `,A` and `,P` options SHALL be accepted and save ASCII.
2. WHEN `LOAD "name"` runs, THE Interpreter SHALL replace the program with the file's lines and clear variables; with `,R` it SHALL run the program; IF the file does not exist, THEN it SHALL raise error 53.
3. WHEN `RUN "name"` runs, THE Interpreter SHALL load and run the file; WHEN `MERGE "name"` runs, THE Interpreter SHALL add the file's lines to the program, replacing lines with the same numbers.
4. IF a loaded file contains a line without a line number, THEN THE Interpreter SHALL stop loading and raise error 66 `Direct statement in file`.
5. WHEN `FILES ["pattern"]` runs, THE Interpreter SHALL list the stored names matching the DOS wildcards `*` and `?`, followed by a free-space line; IF none match, THEN it SHALL raise error 53.
6. THE Console SHALL use a File Store kept in the browser's local storage, so files survive a reload, with nothing sent over the network.
7. WHEN `SYSTEM` runs, THE Console SHALL clear the program and variables and show the start-up banner again.

### Requirement 5: Code Editor (P1)

**User Story:** As a game maker, I want a modern editor for BASIC scripts, so that I see mistakes before pressing Play.

#### Acceptance Criteria

1. THE Code Editor SHALL highlight line numbers, statement keywords, function names, operators, numbers, strings, comments (`REM`, `'`) and `DATA` text, using the interpreter's keyword catalogue and the Host's extensions.
2. WHEN the user types a word, THE Code Editor SHALL offer completions from the keyword catalogue and extensions, each with its syntax and description; hardware words SHALL be marked "not available in Basik".
3. WHEN the text changes, THE Code Editor SHALL show every syntax error found by the interpreter's parser as an underline with the GW-BASIC message, within 500 ms of the last keystroke.
4. THE Code Editor SHALL support both numbered programs and unnumbered event scripts, using the same rules as the interpreter (`loadScript`).
5. THE Code Editor SHALL be keyboard accessible: Tab moves focus out unless the user has turned on Tab indentation with Ctrl+M (the CodeMirror convention), and the editor has an accessible label.
6. THE Console page SHALL show the Code Editor next to the screen with the current program, and SHALL load the editor's text into the program and run it with a "Run" button.

### Requirement 6: Behaviour reference (P2)

**User Story:** As a judge or a returning user, I want to see what is different from GW-BASIC, so that nothing surprises me.

#### Acceptance Criteria

1. THE README SHALL list the differences from GW-BASIC 3.23 (keywords need spaces, division by zero and float overflow stop the program, unsupported hardware statements, RANDOMIZE seeding, no `,P` protection).
