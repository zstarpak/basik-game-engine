# How Basik was built with Kiro

Basik was built in the Kiro IDE in about a week, by one person and Kiro's agent working in the main chat. This is what we did, what worked, and what went wrong.

## Specs: five of them, each requirements → design → tasks

All in `.kiro/specs/`:

| Spec | What it covers | Size |
|---|---|---|
| `gwbasic-interpreter` | Lexer, parser, compiler, step-able VM, graphics, sound, files, host hooks | 19 requirements, 21 correctness properties, 21 tasks |
| `basic-console-editor` | Full-screen GW-BASIC editing, AUTO/RENUM/LOAD/SAVE, the CodeMirror GW-BASIC editor | 6 requirements, 11 tasks |
| `game-studio` | Project model, events → BASIC code generation, the game runtime, the four-panel studio | 10 requirements, 5 properties, 14 tasks |
| `project-storage` | IndexedDB project library, standalone HTML export | 4 requirements, 6 tasks |
| `demo-and-submission` | Demo game, MCP server, hooks, deployment, these documents | 5 requirements, 6 tasks |

Every requirement is written in EARS form ("WHEN … THE Interpreter SHALL …") with a priority (P1 for the demo, P2/P3 if time allows). Unbuilt P2/P3 statements raised GW-BASIC's own error 73 `Advanced Feature` from day one, so the language was always complete in the sense that nothing failed silently. In the end every P3 item of the interpreter got built too.

**Specs changed when the facts did.** The interpreter spec first said integer overflow in `+ - *` is an error. Reading Microsoft's 1983 source (MIT-licensed, kept outside the repo as a reference only) and GW-BASIC's documented behaviour changed that: `PRINT 300*300` prints `90000`, because the result quietly becomes single precision. The requirement, the design and Property 5 were rewritten before the code. The same reading settled the number-printing rule (`$FOFMT` in `MATH1.ASM`) and confirmed the `RND` constants (`214013`, `2531011`, mod 2^24).

## Steering

`.kiro/steering/`:

- `product.md`: what Basik is, the panel layout, the core ideas (events hold ordered actions; every block becomes BASIC; `SELF.X` uses GW-BASIC's own dotted names), and the spec roadmap.
- `tech.md`: the stack with exact pinned versions (checked on npm, with the reason TypeScript 6 was chosen over 7), architecture rules (`src/basic` and `src/game` never touch the DOM, so they run in Node tests), and the command scripts.
- `kiroween.md`: the hackathon rules and deadline, so every decision was checked against what the judges need.

The Owner's own global rules mattered as much: "no inline shell commands, every action is a script" produced the `scripts/*.ps1` set (`check.ps1`, `test.ps1`, `commit.ps1`, `snapshot.ps1`, `build-mcp.ps1` …), which made every check repeatable and visible.

## Property-based testing

fast-check, about 30 properties across the project. Some that earned their keep:

- **Budget independence**: any program gives the same output, variables and status whether the VM runs 1 statement per step or a million. This is what makes BASIC safe inside a game loop.
- **LIST round trip**: listing a program and loading the listing gives the same parsed program, and it runs the same.
- **Integer arithmetic against a BigInt reference**, and **operator precedence against a shunting-yard reference**.
- **PAINT never leaks outside its border**; **drawing never escapes the screen** for huge and negative coordinates.
- **RENUM**: a renumbered program prints exactly what the original printed.
- **Stop restores the scene**, **deterministic replay** (same seed and keys → same game, pixel for pixel), **If/End If** blocks against a reference interpreter, **collisions** against brute force.
- **Standalone export**: hostile titles and code (`</script>`, `<!--`, U+2028) never break out of the embedded script element.

Bugs the tests caught before anyone saw them: `INPUT` waited after `?Redo from start` even with the next answer already typed; `RANDOMIZE TIMER` (the classic idiom) failed with `Overflow` because `TIMER` doesn't fit in an integer; a sequential `INPUT #` didn't consume the line end; `RENUM 65529` was rejected by an integer conversion.

## MCP: Basik as a tool for Kiro

`src/mcp/` is a small MCP server (stdio JSON-RPC, no SDK) registered in `.kiro/settings/mcp.json`. It gives Kiro four tools: `run_basic`, `check_basic`, `run_game` (play a project for n frames with scripted keys and get instances, globals and errors back) and `keywords`. With it, Kiro checks the BASIC it writes for a game by running the actual interpreter instead of guessing.

## Hooks

Two command hooks in `.kiro/hooks/`: run the interpreter and game tests whenever a file under `src/basic` or `src/game` is saved (`scripts/hook-test.ps1`), and run the full check when an agent turn ends (`scripts/hook-check.ps1`). For most of the build the agent ran the same checks by hand after every task (`scripts/check.ps1`); the hooks came last, once the repository was opened as its own workspace, which is where Kiro keeps them.

## Seeing, not assuming

The agent could not open a browser, so it said so every time instead of claiming the UI worked. Two things made up for it:

- `scripts/snapshot.ps1` renders the demo's screens to PNG files (with a tiny PNG encoder written for the purpose) so Kiro could look at them. The first look found black boxes behind the title text and bats invisible against the sky; both were fixed and checked again.
- The Owner tested each milestone in the browser and reported what was wrong. The worst bug of the project came from that: the code editor was destroyed and rebuilt on every redraw (a default `[]` argument made a new array each render), so clicks jumped back to line 1. No test had covered it.

## What went wrong

- Very large single-file writes were cut off twice; the agent switched to writing big modules in parts.
- npm 10 crashed resolving vitest's optional browser peers (`Cannot read properties of null (reading 'edgesOut')`); `.npmrc` with `legacy-peer-deps=true` fixed it, since every needed peer is listed explicitly.
- A first snapshot looked unchanged because the image reader cached files of the same size; snapshots now get unique names.
- Commits started late: the repository had no author identity, and the Owner wanted it set for this repository only, not globally.
