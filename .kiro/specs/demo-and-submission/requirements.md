# Requirements Document: Demo and Kiroween Submission

## Introduction

Everything needed to submit Basik to Kiroween 2026 (Resurrection): a demo game that shows GW-BASIC doing the work, tools that let Kiro run BASIC itself, automation hooks, a deployable static site, and the written material the submission form asks for. Deadline: 4 Dec 2026, 2:00 PM PT.

## Requirements

### Requirement 1: Demo game (P1)

**User Story:** As a judge, I want a short, spooky game that opens ready to play, so that I see what Basik does in seconds.

#### Acceptance Criteria

1. THE starter project SHALL open on a title scene drawn entirely with GW-BASIC graphics statements (`LINE`, `CIRCLE`, `PAINT`, `DRAW`, `PRINT`) with `PLAY` music, and SHALL go to the game on Space.
2. THE game scene SHALL draw its night sky with BASIC at scene start, and keep the score line drawn with `PRINT USING`.
3. THE demo SHALL run without errors for at least 3 minutes of random input (checked by a test).

### Requirement 2: Basik MCP server (P1)

**User Story:** As a developer using Kiro, I want Kiro to run BASIC and games itself, so that it can check its own BASIC instead of guessing.

#### Acceptance Criteria

1. THE repository SHALL include an MCP server (stdio, JSON-RPC 2.0) with the tools `run_basic` (run a program with queued input and a step limit; return the screen transcript and status), `check_basic` (syntax diagnostics for a program or event script), `run_game` (play a project for n frames with scripted keys; return instances, globals and any error) and `keywords` (the catalogue).
2. THE server SHALL be built with one script and configured in the workspace `.kiro/settings/mcp.json`.
3. Tool errors SHALL be returned as MCP tool results with `isError`, never crash the server.

### Requirement 3: Hooks (P1)

**User Story:** As the developer, I want checks to run by themselves, so that a broken interpreter is caught at once.

#### Acceptance Criteria

1. A hook SHALL run the interpreter and game tests when a file under `src/basic` or `src/game` is saved.
2. A hook SHALL run the full check (typecheck, tests, build) when an agent turn ends, and report the result.

### Requirement 4: Deployment (P1)

**User Story:** As a judge, I want a live URL, so that I can try Basik without installing it.

#### Acceptance Criteria

1. THE repository SHALL include a GitHub Actions workflow that builds the site and publishes `dist/` to GitHub Pages on every push to `main`.
2. THE built site SHALL work from a sub-path (relative asset URLs).

### Requirement 5: Written material (P1)

**User Story:** As the Owner, I want the submission texts drafted, so that I only review and post them.

#### Acceptance Criteria

1. THE README SHALL describe the studio, the engine BASIC reference (namespaces, statements, functions, events), how to run, deploy and test, and the differences from GW-BASIC.
2. `docs/KIRO.md` SHALL describe how Kiro was used: specs, steering, hooks, MCP, property-based tests, and what went wrong along the way.
3. `docs/VIDEO.md` SHALL give a demo-video script under 3 minutes with shots and narration.
