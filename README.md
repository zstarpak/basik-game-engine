# Basik Game Engine

**Visual GW-BASIC for the browser.** Basik brings back GW-BASIC, the language many of us learned first, and turns it into the scripting language of a small 2D game engine: drag objects into a scene, give them events, and write what happens in real GW-BASIC. Every action block turns into BASIC you can read. The full GW-BASIC console, with the `Ok` prompt and full-screen editing, is there too.

Built for [Kiroween 2026](https://kiroween.devpost.com/), Resurrection category. Everything runs in your browser; nothing is sent to a server.

## Try it

```
npm install
npm run dev
```

Open the address Vite prints. The studio opens the demo game, **Pumpkin Night**: press **▶ Play** (F5), click the game screen, press Space, and collect candy with the arrow keys while the ghosts drift around. The title screen is drawn entirely with GW-BASIC `LINE`, `CIRCLE`, `PAINT` and `DRAW`.

- **Projects…** lists every game saved in this browser (IndexedDB), and can create, import, duplicate and delete them.
- **Download** saves the project as a `.basik.json` file. **Export game** makes one `.html` file that plays the game anywhere, offline.
- **GW-BASIC console ↗** opens the classic console. Type `PRINT "HELLO"`, or pick a program from **Load example** and press F2.

## The studio

| Panel | What it does |
|---|---|
| Assets (left) | Scenes, objects, sprites, sounds and global variables. Drag objects onto the scene. F2 renames, Delete removes, Ctrl+D duplicates. |
| Scene (centre) | Place and move instances (drag, or arrow keys; Shift moves 8 px), with a snap grid. While playing, it is the game screen. |
| Properties (right) | Whatever is selected: object sprite, custom properties, **events and actions**; sprite pixel editor; sound `PLAY` string with a Test button; scene background. |
| Bottom | **Console** (direct-mode BASIC against the running game: `PRINT SCORE`, `SPAWN "GHOST", 50, 50`; `SELF.` is the instance you selected on the scene before Play), **Problems** (syntax and run-time errors, click to jump), **Variables** (live). |

Play (F5), Pause (F6), Step one frame, Stop (Shift+F5). Stop always puts the scene back exactly as it was. Ctrl+Z / Ctrl+Y undo and redo.

### Events

Create · Tick (every frame) · Key down (held) · Key pressed · Click · Collision with an object · Timer (every n seconds) · Out of screen · Destroy · Scene start.

### Action blocks and the BASIC they become

| Action | GW-BASIC |
|---|---|
| Move by dx, dy | `SELF.X = SELF.X + (dx): SELF.Y = SELF.Y + (dy)` |
| Set position | `SELF.X = x: SELF.Y = y` |
| Set variable / Change by | `SCORE = 0` / `SCORE = SCORE + (10)` |
| If … End If | `IF (cond) = 0 THEN <line after End If>` |
| Play sound | `SOUNDFX "CHIME"` |
| Spawn object | `SPAWN "GHOST", x, y` |
| Destroy self | `DESTROY` |
| Go to scene | `GOSCENE "LEVEL2"` |
| Show text | `SAY "BOO!", 1` |
| Wait | `DELAY 1` (only this event waits; the game keeps running) |
| Run BASIC | your own lines, in a code editor with highlighting, completion and error underlines |

Open **Generated GW-BASIC** under an event to see the exact program it runs, with the line numbers used in error messages.

### Engine BASIC reference

- `SELF.` is the instance running the event; `OTHER.` is the other one in a Collision event; `PLAYER.X` reads the first instance of the object named Player.
  Properties: `X Y VX VY FRAME VISIBLE` (read and write), `ID W H NAME$` (read only), plus any custom property (`SELF.HP`, `SELF.LABEL$`). VX and VY move the instance every frame.
- Global variables are ordinary BASIC variables shared by every event (`SCORE`, `PLAYERNAME$`).
- Statements: `SPAWN obj$, x, y` · `DESTROY [id]` · `GOSCENE scene$` · `SOUNDFX sound$` · `SAY text$ [, seconds]` · `WAITFRAME` · `DELAY seconds` · `CAMERA x, y`
- Functions: `KEYDOWN(key$)` · `KEYHIT(key$)` · `COUNT(obj$)` · `NEAREST(obj$)` · `DIST(id1, id2)` · `MOUSEX` · `MOUSEY` · `FPS`. Key names: `LEFT RIGHT UP DOWN SPACE ENTER ESC TAB A`–`Z 0`–`9`.
- Any GW-BASIC statement works in an event, including graphics on the game screen (`LINE`, `CIRCLE`, `PRINT USING`, `PLAY`), and data files (`OPEN`, `PRINT #`, `INPUT #`; kept in local storage in exported games, so high scores survive).
- `TIMER` counts game seconds and `RND` is seeded per Play, so the same key presses replay the same game.
- Each event gets 5,000 statements per frame; a longer one continues next frame instead of freezing the page.

## The GW-BASIC interpreter

- Integer, single, double and string types with GW-BASIC's own overflow and number-printing rules; arrays, `DEF FN`, `DATA`/`READ`, `GOSUB`, `FOR`, `WHILE`, `ON … GOTO`, `ON ERROR`/`RESUME`, and all the standard functions.
- `SCREEN 0, 1, 2, 7, 8, 9` with `PSET`, `LINE`, `CIRCLE`, `PAINT`, `DRAW`, `POINT`, `VIEW`, `WINDOW`, `PMAP`, `PALETTE`, graphics `GET`/`PUT`.
- `BEEP`, `SOUND`, `PLAY` on a square-wave "PC speaker"; `ON KEY(n)`, `ON TIMER`, `INKEY$`, `INPUT$`; `PRINT USING`, `LOCATE`, `COLOR`, `WIDTH`, `WRITE`.
- Sequential and random-access files (`OPEN`, `FIELD`, `GET #`, `PUT #`, `MKI$`/`CVI` …).
- Console: `LIST`, `RUN`, `CONT`, `NEW`, `AUTO`, `RENUM`, `DELETE`, `EDIT`, `LOAD`, `SAVE`, `MERGE`, `FILES`, `KILL`, `NAME`, `KEY`, `TRON`/`TROFF`, `SYSTEM`, with full-screen editing (move onto a listed line, change it, press Enter).

### Differences from GW-BASIC 3.23

- **Keywords need spaces around them.** `FORI=1TO10` is read as the variable `FORI`; write `FOR I=1 TO 10`. (`GOTO100` and `THEN200` still work.)
- **Division by zero and floating-point overflow stop the program** with the GW-BASIC error, instead of printing a warning and carrying on. `ON ERROR` can trap them.
- **Hardware statements** (`PEEK`, `POKE`, `OUT`, `INP`, `CALL`, `USR`, `BLOAD`, `CHAIN`, `COM`, `LPRINT`, `SHELL` …) load and list, but raise error 73 `Advanced Feature`. So do `CHDIR`, `MKDIR`, `RMDIR`, `PCOPY`, `VIEW PRINT`, `PALETTE USING`, tiled `PAINT` and the `X` command in `DRAW`/`PLAY`.
- **`RANDOMIZE n`** gives a repeatable sequence, but not the original numbers. `RND` uses the original generator constants.
- **`SAVE ,P`** saves plain text, and `CIRCLE`/`PAINT` may differ from the original by a pixel.
- On graphics screens a few CP437 symbols (such as `ƒ`, `₧`, `≡`) are drawn with the nearest look-alike glyph.

## Development

| Command | Does |
|---|---|
| `scripts/check.ps1` | Typecheck, all tests, production build |
| `scripts/test.ps1 [filter]` | Tests (vitest + fast-check property tests) |
| `scripts/build-mcp.ps1` | Builds the Basik MCP server to `dist-mcp/` and smoke-tests it |
| `scripts/snapshot.ps1` | Renders demo screens to `snapshots/*.png` |
| `npm run dev` | Dev server |

**Deploying**: `.github/workflows/deploy.yml` builds and publishes to GitHub Pages on every push to `main` (set Settings › Pages › Source to "GitHub Actions" once).

**Live demo**: https://basik.aliraza.xyz, served by a static-assets Cloudflare Worker (no server code, database or cron). `scripts/deploy-cf.ps1` runs the checks, builds, stages `dist/` with `deploy/cloudflare/_headers` and deploys with the `cf` CLI (`-DryRun` uploads nothing, `-SkipChecks` skips the tests). `scripts/verify-cf-domain.ps1` checks the live site and `scripts/check-cf-domain.ps1` shows the DNS and Worker state.

**MCP**: `.kiro/settings/mcp.json` registers the Basik MCP server, so Kiro can `run_basic`, `check_basic`, `run_game` and look up `keywords` itself. Build it first with `scripts/build-mcp.ps1`.

Layout: `src/basic/` interpreter (plain TypeScript, no DOM) · `src/game/` project model, code generation, runtime, rendering · `src/studio/` the studio (React) · `src/console/` the GW-BASIC console · `src/editor/` the CodeMirror GW-BASIC language · `src/storage/` library and export · `src/player/` standalone player · `src/mcp/` MCP server · `.kiro/` specs, steering, settings. How Kiro was used: [docs/KIRO.md](docs/KIRO.md).

## Credits

- Behaviour reference: the [Microsoft GW-BASIC source code](https://github.com/microsoft/GW-BASIC) (1983, MIT licence) and the GW-BASIC 3.23 user manual. No code from it is included; the error table, `RND` constants and number-printing rules were checked against it.
- 8x8 font for graphics screens (ASCII, Latin-1, box drawing, blocks, Greek): [font8x8](https://github.com/dhepper/font8x8) by Daniel Hepper (public domain).
- Code editor: [CodeMirror 6](https://codemirror.net/) (MIT).
- GW-BASIC is a trademark of Microsoft. Basik is an independent project, not affiliated with Microsoft.

## Licence

MIT, see [LICENSE](LICENSE).
