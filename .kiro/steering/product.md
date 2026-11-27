# Basik Game Engine

A browser-only 2D game engine where game logic is written in GW-BASIC. "Visual GW-BASIC": drag-and-drop scenes and objects, event-driven, with BASIC as the action language.

## Layout

- Left: Assets (scenes/levels, tilesets, sprites/characters, objects, sounds, BASIC modules, global variables)
- Center: Scene editor and game view. Toolbar on top: Play, Pause, Stop
- Right: Properties of the selected asset or instance, plus its events and actions
- Bottom: GW-BASIC console (direct mode, `Ok` prompt, output, errors, variable watch)

## Core ideas

- Each object has events (Create, Tick, Collision with X, Mouse Click/Enter/Leave, Key, Timer, Scene start/end, Destroy). Each event holds an ordered list of actions.
- Actions are either built-in blocks (move, set variable, play sound, change scene, spawn, destroy) or a "Run BASIC" block. Built-in blocks compile to BASIC so the user can always see the code behind them.
- Global variables are shared BASIC variables. Object properties are exposed as dotted names (GW-BASIC allows `.` in variable names), e.g. `SELF.X`, `PLAYER.HP`.
- Everything runs in the browser. No server, no cloud. Projects save to IndexedDB and export/import as a single project file.
- Code editor: CodeMirror 6 as the editing base, with our own GW-BASIC language mode (highlighting, autocomplete, lint) driven by our own lexer and parser.
- Line numbers: optional in event scripts (numbered automatically, errors still report a line). Programs typed in the console use real line numbers, as in GW-BASIC.

## Spec roadmap

1. `gwbasic-interpreter` - lexer, parser, step-able VM, errors, graphics/sound host interfaces
2. `basic-console-editor` - console (direct mode, F-key bar) and the CodeMirror GW-BASIC mode
3. `game-studio` - 4-panel layout, assets, properties, scene editor, Play/Pause/Stop, plus the game runtime (scenes, objects, events and actions, collisions, globals). Merged from the planned `studio-shell` and `game-runtime`.
4. `project-storage` - IndexedDB autosave (localStorage autosave exists as a stopgap), `.basik` export/import, standalone HTML export
5. `demo-and-submission` - haunted demo game, deploy, README, video script

## Constraints

- The interpreter is our own TypeScript implementation. The MIT-licensed Microsoft GW-BASIC source (1983) is a behaviour reference only (tokens, error codes, messages); credit it in the README.
- The interpreter must be step-able (instruction budget per frame) so BASIC never blocks the game loop. `INPUT`, `SLEEP`, `PLAY` must yield, not block.
- Keep original GW-BASIC error numbers and messages (e.g. `Syntax error in 120`). Unsupported hardware statements raise `Advanced Feature`.
