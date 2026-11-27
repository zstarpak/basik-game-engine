# Design Document: Demo and Kiroween Submission

## Demo game

`starter.ts` gains a `Title` scene with one `Title` object whose Scene start event is plain GW-BASIC: a moon (`CIRCLE` + `PAINT`), a haunted house (`LINE ... BF`, a roof painted with `PAINT`), lit windows, a bat drawn with `DRAW`, the title with `LOCATE`/`PRINT`, and `PLAY "MB ..."` music. Key pressed SPACE goes to `Haunt`. The `Hud` object in `Haunt` draws the sky (moon, ground line, stars from `RND`) in Scene start. The start scene becomes `Title`.

A soak test plays the demo for 5,400 frames (3 minutes at 30 fps) with random keys from a fixed seed, and fails on any runtime problem.

## MCP server (`src/mcp/server.ts`)

- Plain JSON-RPC over stdin/stdout, one JSON message per line, implementing `initialize`, `notifications/initialized`, `tools/list` and `tools/call` (protocol version `2025-06-18`). No SDK dependency.
- Tools call the interpreter and runtime directly (`BasicSession`, `loadScript`, `GameRuntime`), with step and frame limits so a tool call always ends.
- Built by `scripts/build-mcp.ps1` with Vite library mode (target Node, ES module) to `dist-mcp/basik-mcp.mjs` (git-ignored). `.kiro/settings/mcp.json` runs `node dist-mcp/basik-mcp.mjs`.
- `handle(message)` is a pure async function, so tests exercise the protocol without a process.

## Hooks

Command hooks call `scripts/hook-test.ps1` (vitest on `tests/basic` and `tests/game`) on PostFileSave of `src/(basic|game)/**`, and `scripts/check.ps1` on Stop. The hooks must live in the Basik repository's own `.kiro/hooks`, so they are created with Kiro's hook tool while `d:\LLM\Basik` is the open workspace.

## Deployment

`.github/workflows/deploy.yml`: checkout, Node 22, `npm ci`, `npm test`, `npm run build`, `actions/upload-pages-artifact` with `dist`, `actions/deploy-pages`. `base: './'` already gives relative URLs.

## Testing

- Soak test of the demo (Requirement 1.3).
- MCP: `initialize`, `tools/list` names, `run_basic` output and step limit, `check_basic` diagnostics, `run_game` with keys moving the player, an unknown tool returning `isError`, and a malformed request returning a JSON-RPC error.
