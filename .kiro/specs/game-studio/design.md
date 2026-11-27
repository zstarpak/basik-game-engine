# Design Document: Basik Game Studio

## Overview

Two layers, kept apart as the steering requires:

- `src/game/` (plain TypeScript, runs in Node tests): the Project model, BASIC code generation for events, the Runtime, and frame rendering into RGBA.
- `src/studio/` (React): the four-panel editor on top of a small undoable store.

```mermaid
flowchart LR
  subgraph game["src/game (no React)"]
    P[project.ts\ntypes, starter, names, usages]
    CG[codegen.ts\nevent -> BASIC + source map]
    RT[runtime.ts\nframes, events, collisions]
    API[engine-api.ts\nSELF./OTHER./OBJ. + SPAWN...]
    R[render.ts\nRGBA frame]
  end
  B[(src/basic\nBasicSession)]
  subgraph studio["src/studio (React)"]
    S[store.ts\nproject + undo/redo + selection]
    UI[Assets / Scene / Properties / Bottom]
  end
  UI --> S --> P
  UI --> RT
  RT --> CG & API & R
  RT --> B
  API --> B
```

## Project model (`project.ts`)

```ts
interface Project {
  format: 1; title: string;
  settings: { screen: 7 | 8 | 9; fps: number };          // default SCREEN 7, 30 fps
  globals: GlobalVar[];                                  // { id, name, type: 'num'|'str', initial }
  sprites: Sprite[];                                     // { id, name, width, height, frames: string[] }
  sounds: Sound[];                                       // { id, name, play }   (a PLAY string)
  objects: GameObject[];                                 // { id, name, spriteId|null, solid, props: PropDef[], events: GameEvent[] }
  scenes: Scene[];                                       // { id, name, width, height, background, instances: Placed[] }
  startSceneId: string;
}
interface GameEvent { id; type: EventType; param: string; actions: Action[] }
// EventType: create | tick | keyDown | keyPressed | click | collision | timer | outOfScreen | destroy | sceneStart
// param: key name (keyDown/keyPressed), object id (collision), seconds (timer), '' otherwise
interface Placed { id; objectId; x; y; overrides: Record<string, string> }
```

- A sprite frame is a string of `width*height` characters: `0`-`9`, `A`-`F` for the 16 EGA colours, `.` for transparent. Plain, diffable JSON.
- Names: `^[A-Za-z][A-Za-z0-9]{0,15}$`, unique per kind, compared in upper case.
- `findUsages(project, kind, id)` lists instances, events and actions that refer to an asset, for the delete prompt.

## Code generation (`codegen.ts`)

Each event becomes an unnumbered script; `loadScript` numbers row *r* as `10*(r+1)`. The generator returns the text plus `rowToAction[]`, so diagnostics and run-time errors map back to the action.

| Action | BASIC |
|---|---|
| Move by dx, dy | `SELF.X = SELF.X + (dx): SELF.Y = SELF.Y + (dy)` |
| Set position x, y | `SELF.X = x: SELF.Y = y` |
| Set variable t = v | `t = v` |
| Change t by v | `t = t + (v)` |
| If c | `IF (c) = 0 THEN <line of matching End If>` |
| End If | `REM END IF` |
| Play sound s | `SOUNDFX "S"` |
| Spawn o at x, y | `SPAWN "O", x, y` |
| Destroy self | `DESTROY` |
| Go to scene s | `GOSCENE "S"` |
| Show text t for n s | `SAY t, n` |
| Wait n s | `DELAY n` |
| Run BASIC | the code's lines as they are (no line numbers) |

A final `REM END` row is always added, so an If without End If jumps to a line that exists. `(c) = 0` is used instead of `NOT c` because any non-zero value is true in BASIC.

## Engine API (`engine-api.ts`)

Namespaces (registered per Play, longest prefix first): `SELF.`, `OTHER.`, and `<OBJECTNAME>.` for the first live instance of each object. Properties: `X Y VX VY FRAME VISIBLE` (read/write), `ID W H NAME$` (read only), plus custom properties. Reading an unknown property gives 0 or `""` (like a BASIC variable); setting one creates it. A missing `OTHER` or object instance is error 5.

Statements: `SPAWN o$, x, y` · `DESTROY [id]` · `GOSCENE s$` · `SOUNDFX s$` · `SAY t$ [, seconds]` · `WAITFRAME` · `DELAY seconds` · `CAMERA x, y`.
Functions: `KEYDOWN(k$)` · `KEYHIT(k$)` · `COUNT(o$)` · `NEAREST(o$)` · `DIST(id1, id2)` · `MOUSEX` · `MOUSEY` · `FPS`.

The same definitions (with a null runtime) feed the Code Editor's highlighting, completion and lint.

## Runtime (`runtime.ts`)

- **Sessions.** All sessions share one `VariableStore` (globals) and one `TextOutput` (the Game Screen). Each instance gets its own `BasicSession` (a *runner*) when it first runs an event, because an event may pause (`DELAY`, `WAITFRAME`, `INPUT`, `PLAY`) and needs its own VM state. Scripts are compiled once per Play by a compiler session and run on any runner (`runScript`), since compiled blocks only close over shared Host objects. The interpreter gains a `screen` session option for the shared screen.
- **Events on a runner.** A runner runs one event at a time from a small queue (max 8). Starting an event sets the runner's instance and `OTHER`; the namespace handlers read `runtime.current`. Each runner gets a statement budget per frame (5,000); a runner that yields or uses its budget is *busy* and continues next frame. A Tick for a busy runner is skipped; other events queue.
- **Frame order.** Input → Timer → Key down / Key pressed → Click → Tick → move by VX/VY → Collision → Out of screen → deferred Create/Destroy events → removal of destroyed instances → scene change (`GOSCENE`) → draw. Within a phase, instances run in creation order and each event runs immediately, so the order is deterministic.
- **Deferral.** `SPAWN`, `DESTROY` and `GOSCENE` called from BASIC only record the change; the Runtime applies it after the current runner returns, so sessions never nest.
- **Collisions.** Axis-aligned sprite rectangles, every pair each frame; a Collision event runs for A when A has a Collision event for B's object (and vice versa), once per pair per frame.
- **Time and randomness.** The Host clock is `start + frame / fps`, and each runner's RND seed comes from the play seed and the instance id, so the same inputs replay the same game.
- **Errors.** A runner error (or `STOP`) pauses the Runtime and reports `{ objectId, eventId, instanceId, line, row, message }`.
- **Stop.** The Runtime works on a deep copy of the Project; Stop discards it, so the edited scene is untouched by construction.

## Rendering (`render.ts`)

`renderFrame(rgba, view)`: start from the Game Screen pixels (BASIC graphics persist like GW-BASIC until `CLS`) or, in edit mode, the scene background; draw visible instance sprites on top (offset by `CAMERA`); draw `SAY` bubbles with the 8x8 font. The Scene panel scales the canvas by a whole number with `image-rendering: pixelated`.

## Studio (`src/studio/`)

- **Store** (`store.ts`): `{ project, selection, past[], future[] }` behind `useSyncExternalStore`. `update(label, draft => …)` clones, applies and pushes history (100 steps). No new dependencies.
- **Layout**: CSS grid with three `Splitter`s (`role="separator"`, arrow keys resize, `aria-valuenow`).
- **Assets**: tree of the five groups; select, F2 rename, Delete (with usages prompt), Ctrl+D duplicate, drag objects onto the scene.
- **Scene**: one canvas; in edit mode pointer drag, arrow keys, snap grid, selection outline; in play mode the canvas takes keyboard and mouse input for the Runtime.
- **Properties**: forms per selection kind; the object form includes the Events editor (event list, action list with ↑/↓ and Alt+Up/Down, per-action fields, Run BASIC in `BasicEditor` script mode, a read-only generated BASIC view).
- **Bottom**: Console (a `BasicSession` sharing the game's variables and namespaces while playing), Problems (lint of every event plus run-time errors; click to select), Variables.
- **Shortcuts**: F5 Play, F6 Pause, Shift+F5 Stop, Ctrl+Z / Ctrl+Y, ignored while typing in a field or the code editor (except F5/F6).
- The GW-BASIC console from spec 2 stays available at `#console`.

## Correctness Properties

1. **Stop restores.** For any generated project and any input sequence, the Project after Play, frames and Stop equals the Project before Play. *Validates 8.4.*
2. **Deterministic replay.** Running the same project with the same seed and input sequence twice gives identical instance states, globals and screen pixels each frame. *Validates 8.5.*
3. **If / End If.** For random action lists with nested If blocks and random conditions, running the generated BASIC executes exactly the actions a reference interpreter of the action list executes. *Validates 6.3, 6.4.*
4. **Collision symmetry.** For random instance rectangles, the set of colliding pairs found equals a brute-force rectangle-overlap reference, and is symmetric. *Validates 8.2.*
5. **Names stay valid.** After any sequence of add/rename/duplicate/delete operations, names are unique per kind and valid, and no reference points to a deleted asset. *Validates 1.2, 1.3.*

## Testing

Headless runtime tests with scripted inputs (move a player, collect candy, timers, spawn/destroy, GOSCENE, errors, busy runners), codegen example tests, the properties above, and a performance test (100 instances with a Tick event, 30 frames).
