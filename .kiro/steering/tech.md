# Tech stack and conventions

Versions checked on npm on 25 Nov 2026. Pin exact versions in package.json (no `^` or `~`).

## Stack

| Area | Choice | Version |
|---|---|---|
| Language | TypeScript (strict) | 6.0.3 |
| Build/dev server | Vite | 8.3.8 |
| UI | React + react-dom | 19.3.1 |
| React plugin | @vitejs/plugin-react | 6.3.0 |
| UI state | zustand | 5.1.0 |
| Panel layout | react-resizable-panels | 4.24.2 |
| Code editor | CodeMirror 6 (`codemirror`, `@codemirror/*`, `@lezer/highlight`) with our own GW-BASIC language mode | 6.x |
| Storage | idb (IndexedDB) | 8.0.4 |
| Project file | fflate (zip) | 0.8.3 |
| Unit tests | vitest | 5.1.1 |
| Property tests | fast-check | 4.11.0 |
| DOM tests | jsdom, @testing-library/react | 31.0.1, 16.3.3 |
| E2E smoke | @playwright/test | 1.65.1 |
| Rendering | Canvas 2D (no engine library) | - |
| Sound | Web Audio API square-wave oscillator (PC speaker) | - |
| Font | Px437 IBM VGA 8x16 from The Ultimate Oldschool PC Font Pack (CC BY-SA 4.0, credit VileR in README) | - |

Why TypeScript 6 and not 7: TS 7 (Go native) has no stable compiler API yet, so typescript-eslint and other tooling do not run on it. TS 6 keeps every tool working.

## Architecture rules

- `src/basic/` (interpreter) and `src/runtime/` (game runtime) are plain TypeScript with no React, no DOM globals except through injected host interfaces. They must run in Node for tests.
- `src/studio/` is the React editor UI. It imports from `basic` and `runtime`, never the other way round.
- `src/player/` is the standalone game player used for exported games. No React.
- No network calls at runtime. No analytics, no CDNs: bundle every asset.

## Commands

All commands run through `scripts/*.ps1`, in the foreground, with full output. Never run inline shell commands. Extend existing scripts instead of creating one-off ones.

- `scripts/check-env.ps1` - tool versions
- `scripts/npm-versions.ps1` - latest versions and peer deps of packages
- `scripts/setup.ps1` - npm install
- `scripts/test.ps1 [filter]` - vitest run (no watch)
- `scripts/typecheck.ps1` - tsc --noEmit
- `scripts/build.ps1` - typecheck + vite build into `dist/`
- `scripts/check.ps1` - typecheck, tests and build in one go; run before calling a task done
- Dev server: the Owner runs `npm run dev` in their own terminal (long-running, not for the agent)

## Testing

- Interpreter behaviour gets property-based tests (fast-check) for every invariant listed in the design's Correctness Properties, plus example tests for exact GW-BASIC output.
- Do not claim tests pass without reading the vitest summary line.
