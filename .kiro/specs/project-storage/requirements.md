# Requirements Document: Project Storage and Export

## Introduction

Basik keeps everything in the browser. This spec adds a library of projects in IndexedDB, keeps the project file format, gives game BASIC somewhere to keep data files, and exports a game as one HTML file that anyone can open and play offline, without the studio.

## Glossary

- **Library**: the list of projects saved in this browser (IndexedDB database `basik`).
- **Current project**: the project open in the studio.
- **Standalone game**: a single `.html` file holding the game data and the player code.
- **Player**: the small runtime that plays a project without the studio (no React).

## Requirements

### Requirement 1: Project library (P1)

**User Story:** As a game maker, I want my projects saved in the browser and listed, so that I can work on several games and never lose one.

#### Acceptance Criteria

1. THE Studio SHALL save the current project to the Library within 1 second of each change, and SHALL show when it was last saved.
2. WHEN the Studio opens, THE Studio SHALL open the project that was open last; WHEN the Library is empty, THE Studio SHALL create one from the starter project (or from the old single-project autosave, once).
3. THE Studio SHALL provide a Projects dialog that lists every project (title, last change, size) and can open, duplicate, delete (after confirmation) and create projects.
4. IF IndexedDB is unavailable (for example in a private window), THEN THE Studio SHALL keep working with the single-project local autosave and say that the Library is unavailable.
5. Saving SHALL never block typing: writes are debounced and run in the background.

### Requirement 2: Project files (P1)

**User Story:** As a game maker, I want to move projects between browsers, so that I can back up and share them.

#### Acceptance Criteria

1. THE Studio SHALL download the current project as `<title>.basik.json` and open `.basik.json` files into the Library as a new project.
2. WHEN a file has an unknown format version or is not a Basik project, THE Studio SHALL refuse it with a message and change nothing.

### Requirement 3: Data files for game BASIC (P2)

**User Story:** As a game maker, I want `OPEN`, `PRINT #` and `INPUT #` to work in my game, so that it can keep high scores.

#### Acceptance Criteria

1. WHILE playing in the Studio, game BASIC SHALL use a file store that starts empty each Play and is discarded on Stop.
2. IN a Standalone game, game BASIC SHALL use a file store kept in the browser's local storage under a key unique to that game, so high scores survive a reload.

### Requirement 4: Standalone export (P1)

**User Story:** As a game maker, I want to give my game to a friend as one file, so that they can play it without installing anything.

#### Acceptance Criteria

1. WHEN Export is chosen, THE Studio SHALL download `<title>.html` containing the project and the Player, with no external requests.
2. WHEN the file is opened, THE Player SHALL show the game screen scaled to fit the window (whole-number scale, pixelated), a "Click or press a key to start" overlay (which also unlocks sound), and then run the game at its frame rate.
3. THE Player SHALL take keyboard and mouse input like the Studio's play mode, pause and continue with F6, and restart with F5 (function keys, so games keep every letter key).
4. IF the game stops with a BASIC error, THEN THE Player SHALL show the message and the object, event and line.
5. THE exported HTML SHALL embed the project safely: no text in the project can end the script element or run as code.
