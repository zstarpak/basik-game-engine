# Basik Game Engine

A browser-only 2D game engine scripted in **GW-BASIC**, the language many of us learned first. Basik brings back the real thing: a GW-BASIC 3.23 compatible interpreter with the `Ok` prompt, full-screen editing, CGA/EGA graphics and PC-speaker sound, and puts it inside a modern editor for event-driven games.

Built for [Kiroween 2026](https://kiroween.devpost.com/) (Resurrection category). Everything runs in your browser; nothing is sent to a server.

## Try it

```
npm install
npm run dev
```

Open the address Vite prints. The page shows the GW-BASIC console and a code editor. Type `PRINT "HELLO"`, or pick an example from **Load example** and press **F2** (`RUN`).

| Key | Does |
|---|---|
| F1 / F2 / F5 | `LIST` / `RUN` / `CONT` |
| Arrows, Home, End | Move the cursor anywhere on the screen |
| Enter | Enter the line under the cursor (edit a listed line and press Enter to change it) |
| Ins / Del / Backspace / Esc | Insert mode / delete / delete left / erase line |
| Ctrl+C | Break a running program |
| Ctrl+Enter (in the editor) | Load the editor text and run it |

Programs you `SAVE` are kept in the browser's local storage.

## What is supported

- The GW-BASIC language: integer, single, double and string types with GW-BASIC's own overflow and number-printing rules; arrays, `DEF FN`, `DATA`/`READ`, `GOSUB`, `FOR`, `WHILE`, `ON ... GOTO`, `ON ERROR`/`RESUME`, all the standard functions.
- Screens: `SCREEN 0, 1, 2, 7, 8, 9` with `PSET`, `LINE`, `CIRCLE`, `PAINT`, `DRAW`, `POINT`, `VIEW`, `WINDOW`, `PMAP`, `PALETTE` and graphics `GET`/`PUT`.
- Sound: `BEEP`, `SOUND` and `PLAY` (music macro language) on a square-wave "PC speaker".
- Events: `ON KEY(n)`, `ON TIMER`, `INKEY$`, `INPUT$`.
- Text: `PRINT USING`, `LOCATE`, `COLOR`, `WIDTH`, `WRITE`.
- Files: sequential and random-access files (`OPEN`, `PRINT #`, `INPUT #`, `FIELD`, `GET #`, `PUT #`, `MKI$`/`CVI` ...), stored in the browser.
- The console: `LIST`, `RUN`, `CONT`, `NEW`, `AUTO`, `RENUM`, `DELETE`, `EDIT`, `LOAD`, `SAVE`, `MERGE`, `FILES`, `KILL`, `NAME`, `KEY`, `TRON`/`TROFF`, `SYSTEM`.

The interpreter runs a slice of statements per animation frame, so an endless loop never freezes the page, and results never depend on the slice size.

## Differences from GW-BASIC 3.23

- **Keywords need spaces around them.** `FORI=1TO10` is read as the variable `FORI`; write `FOR I=1 TO 10`. (`GOTO100` and `THEN200` still work.)
- **Division by zero and floating-point overflow stop the program** with the GW-BASIC error, instead of printing a warning and carrying on. `ON ERROR` can trap them.
- **Hardware statements** (`PEEK`, `POKE`, `OUT`, `INP`, `CALL`, `USR`, `BLOAD`, `CHAIN`, `COM`, `LPRINT`, `SHELL` ...) load and list, but raise error 73 `Advanced Feature` when run. So do `CHDIR`, `MKDIR`, `RMDIR`, `PCOPY`, `VIEW PRINT`, `PALETTE USING`, tiled `PAINT` and the `X` command in `DRAW`/`PLAY`.
- **`RANDOMIZE n`** gives a repeatable sequence, but not the same numbers as the original. `RND` itself uses the original generator constants.
- **`SAVE ,P`** saves plain text (there is no protected format), and `CIRCLE`/`PAINT` may differ from the original by a pixel.
- Characters 128-255 show on text screens but not yet on graphics screens.

## Project layout

- `src/basic/` – the interpreter (plain TypeScript, no DOM): lexer, parser, compiler, VM, screen, sound, files.
- `src/console/` – the GW-BASIC console page.
- `src/editor/` – the CodeMirror GW-BASIC language, completion and error checking.
- `tests/` – vitest and fast-check tests (`scripts/test.ps1`).
- `.kiro/` – the specs, steering and hooks this was built with.

## Credits

- Behaviour reference: the [Microsoft GW-BASIC source code](https://github.com/microsoft/GW-BASIC) (1983, MIT licence) and the GW-BASIC 3.23 user manual. No code from it is included; the error table, `RND` constants and number-printing rules were checked against it.
- 8x8 font for graphics screens: [font8x8](https://github.com/dhepper/font8x8) by Daniel Hepper (public domain).
- Code editor: [CodeMirror 6](https://codemirror.net/) (MIT).
- GW-BASIC is a trademark of Microsoft. Basik is an independent project, not affiliated with Microsoft.

## Licence

MIT, see [LICENSE](LICENSE).
