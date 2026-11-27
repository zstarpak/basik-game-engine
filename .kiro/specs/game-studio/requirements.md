# Requirements Document: Basik Game Studio

## Introduction

The Game Studio is the "Visual GW-BASIC" part of Basik: a four-panel editor in which a game is made of scenes, objects, sprites and sounds, and objects react to events with ordered lists of actions. Every action is GW-BASIC. Built-in action blocks generate BASIC the user can read; the "Run BASIC" block holds hand-written BASIC. Play runs the game in the centre panel; Stop puts the scene back exactly as it was.

This spec merges the earlier roadmap items `studio-shell` and `game-runtime`. Saving to IndexedDB and exporting are in the `project-storage` spec; until then the project lives in memory with a JSON download/upload.

Priorities: P1 is needed for the demo game; P2 is nice to have.

## Glossary

- **Project**: everything that makes up one game: settings, global variables, sprites, sounds, objects and scenes.
- **Sprite**: a small pixel image (8x8 to 64x64) in the 16 EGA colours, with one or more frames.
- **Object**: a kind of thing in the game (Player, Ghost, Coin) with a sprite, properties and event handlers.
- **Instance**: one placed copy of an object in a scene, with its own position and property values.
- **Scene**: a level: a size, a background colour and the instances placed in it.
- **Event**: something that happens to an instance (Create, Tick, Key, Collision, Click, Timer, Destroy, Scene start).
- **Action**: one step run when an event happens. An event's actions run in order.
- **Game Screen**: the GW-BASIC graphics screen (SCREEN 7, 320x200, 16 colours, by default) the game is drawn on; BASIC graphics statements draw on it and sprites are drawn on top.
- **Runtime**: the code that runs a Project: the frame loop, events, collisions, drawing and the BASIC sessions.

## Requirements

### Requirement 1: Project model (P1)

**User Story:** As a game maker, I want my game described as plain data, so that it can be edited, saved, loaded and run the same way everywhere.

#### Acceptance Criteria

1. THE Studio SHALL keep a Project as plain JSON-compatible data with a format version, settings (title, screen mode, frames per second), global variables, sprites, sounds, objects and scenes.
2. THE Studio SHALL give every sprite, sound, object, scene and instance a stable id, and SHALL keep names unique within each kind and valid as GW-BASIC name parts (letters, digits; starting with a letter).
3. WHEN a sprite, sound, object or scene that is used elsewhere is deleted, THE Studio SHALL list where it is used and ask before deleting it and its uses.
4. THE Studio SHALL support undo and redo of every Project change with Ctrl+Z and Ctrl+Y (or Ctrl+Shift+Z), keeping at least 100 steps.
5. THE Studio SHALL download the Project as a `.basik.json` file and open such a file, rejecting files with an unknown format version with a clear message.
6. WHEN the Studio opens, THE Studio SHALL load a small starter project (one scene, a player object and a ghost) so there is something to press Play on.

### Requirement 2: Layout (P1)

**User Story:** As a game maker, I want the familiar four-panel layout, so that I can see assets, the scene, properties and the console at once.

#### Acceptance Criteria

1. THE Studio SHALL show an Assets panel on the left, the Scene panel in the centre with a toolbar above it, a Properties panel on the right, and a Bottom panel below the scene.
2. THE Studio SHALL let the user resize the panels by dragging the dividers, and with the keyboard (arrow keys on a focused divider).
3. THE toolbar SHALL have Play, Pause and Stop buttons, the project title, and Undo/Redo; each button SHALL have an accessible name and a keyboard shortcut (F5 Play, F6 Pause, Shift+F5 Stop).
4. THE Studio SHALL use a retro look consistent with the GW-BASIC console (EGA colours, pixel font for code) while keeping text contrast at WCAG AA level for body text.

### Requirement 3: Assets panel (P1)

**User Story:** As a game maker, I want all my assets in one tree, so that I can find, add, rename and delete them.

#### Acceptance Criteria

1. THE Assets panel SHALL show groups for Scenes, Objects, Sprites, Sounds and Global variables, each with an Add button.
2. WHEN an asset is selected, THE Properties panel SHALL show it; WHEN a scene is selected, THE Scene panel SHALL open it.
3. THE Assets panel SHALL support rename (F2 or double-click), delete (Delete key) and duplicate (Ctrl+D).
4. WHEN an object is dragged from the Assets panel onto the Scene panel, THE Studio SHALL create an instance of it at the drop point.

### Requirement 4: Scene editor (P1)

**User Story:** As a game maker, I want to place and arrange things in a scene, so that I can build levels.

#### Acceptance Criteria

1. THE Scene panel SHALL draw the scene at the Game Screen resolution, scaled by a whole number to fit, with the background colour and every instance's sprite.
2. THE Scene panel SHALL let the user select an instance by clicking it, move it by dragging or with the arrow keys (Shift for 8 pixels), delete it with Delete and duplicate it with Ctrl+D.
3. THE Scene panel SHALL snap moves to a grid (off, 4, 8 or 16 pixels) chosen in the toolbar.
4. THE Scene panel SHALL show the selected instance with an outline and its name.

### Requirement 5: Properties panel (P1)

**User Story:** As a game maker, I want to edit whatever I selected, so that I can tune objects without code.

#### Acceptance Criteria

1. FOR an instance, THE Properties panel SHALL show its object, position, and the object's custom properties with instance overrides.
2. FOR an object, THE Properties panel SHALL show its name, sprite, solid flag, custom properties (name, type number or string, default value) and its events.
3. FOR a scene, sprite, sound or global variable, THE Properties panel SHALL show its fields (scene size and background colour; sprite size and frames; sound PLAY string with a Test button; variable type and initial value).
4. WHEN a field is changed, THE Studio SHALL update the Project at once and validate it (names, number ranges), showing errors next to the field.

### Requirement 6: Events and actions (P1)

**User Story:** As a game maker, I want to pick an event and add actions to it, so that my objects come alive.

#### Acceptance Criteria

1. THE Studio SHALL offer these events: Create, Tick (every frame), Key down (a chosen key, while held), Key pressed (once), Click (the instance is clicked), Collision (with a chosen object), Timer (every n seconds), Out of screen, Destroy and Scene start.
2. EACH event SHALL hold an ordered list of actions that can be added, edited, reordered (drag or Alt+Up/Down) and removed.
3. THE Studio SHALL offer these action blocks: Move by (dx, dy), Set position, Set variable (global or property), Change by, If (a BASIC condition; the following actions until End If run only when true), End If, Play sound, Spawn object, Destroy self, Go to scene, Show text, Wait (seconds), and Run BASIC.
4. EVERY action block SHALL generate GW-BASIC, and THE Studio SHALL show the generated BASIC of an event in a read-only view.
5. THE Run BASIC block SHALL be edited in the Code Editor in script mode, with the engine statements and functions in highlighting, completion and error checking.
6. WHEN an event's BASIC has syntax errors, THE Studio SHALL mark the event and the action in the Properties panel and list the errors in the Bottom panel.

### Requirement 7: BASIC in the game (P1)

**User Story:** As a game maker, I want BASIC to reach every part of my game, so that I can write real logic.

#### Acceptance Criteria

1. THE Runtime SHALL expose the current instance as `SELF.` (`SELF.X`, `SELF.Y`, `SELF.VX`, `SELF.VY`, `SELF.FRAME`, `SELF.VISIBLE`, `SELF.ID`, `SELF.NAME$` and its custom properties), the other instance in a collision as `OTHER.`, and the first instance of an object by its name (`PLAYER.X`).
2. THE Runtime SHALL share one set of global variables across all events, initialised from the Project's global variables when Play starts.
3. THE Runtime SHALL provide these engine statements: `SPAWN obj$, x, y`, `DESTROY [id]`, `GOSCENE scene$`, `SOUNDFX name$`, `SAY text$` (show text), `WAITFRAME`, `CAMERA x, y`; and functions `KEYDOWN(key$)`, `KEYHIT(key$)`, `COUNT(obj$)`, `NEAREST(obj$)`, `DIST(id1, id2)`, `MOUSEX`, `MOUSEY`, `FPS`.
4. THE Runtime SHALL allow every GW-BASIC statement in events, including graphics (`LINE`, `CIRCLE`, `PRINT`) drawn on the Game Screen; a statement that waits (`PLAY`, `SOUND`, `INPUT`, `DELAY`) SHALL only delay the event it is in, never the rest of the game.
5. IF an event's BASIC raises an error, THEN THE Runtime SHALL pause the game, show `<message> in <line>` with the object, event and instance in the Bottom panel, and let the user jump to that line.
6. WHILE an event's BASIC runs longer than its per-frame budget, THE Runtime SHALL continue it on the next frame instead of freezing the page.

### Requirement 8: Runtime (P1)

**User Story:** As a player, I want the game to run smoothly and predictably, so that it is fun.

#### Acceptance Criteria

1. WHEN Play is pressed, THE Runtime SHALL copy the current scene, run Scene start and Create events, and then run frames at the Project's frames per second (default 30), each frame running in order: input, Timer, Key, Tick, movement by VX/VY, Collision, Out of screen, removal of destroyed instances, drawing.
2. THE Runtime SHALL detect collisions between instances by their sprite rectangles, and SHALL run a Collision event once per frame per colliding pair and direction.
3. WHEN Pause is pressed, THE Runtime SHALL stop running frames and keep the game visible; Play SHALL resume.
4. WHEN Stop is pressed, THE Runtime SHALL stop sound, discard the play copy and show the scene exactly as it was before Play.
5. THE Runtime SHALL be deterministic for the same inputs: RND seeded per Play, frame-based time, so a recorded input sequence replays the same game.
6. THE Runtime SHALL keep at least 30 frames per second with 100 instances each running a short Tick event, on a mid-range laptop in desktop Chrome.

### Requirement 9: Bottom panel (P1)

**User Story:** As a game maker, I want a console and an error list under the scene, so that I can poke at a running game.

#### Acceptance Criteria

1. THE Bottom panel SHALL have tabs: Console (GW-BASIC direct mode), Problems (syntax and run-time errors), and Variables (global variables and the selected instance's properties, updated while playing).
2. WHILE the game is playing or paused, direct-mode statements typed in the Console SHALL run against the game, so `PRINT SCORE` or `PLAYER.X = 10` work.
3. WHEN a problem is clicked, THE Studio SHALL select the object and event and put the editor cursor on the line.

### Requirement 10: Sprite and sound editing (P2)

**User Story:** As a game maker, I want to draw sprites and write sounds inside Basik, so that I need no other tools.

#### Acceptance Criteria

1. THE Studio SHALL provide a pixel editor for sprites with the 16 EGA colours plus transparent, pencil, fill and eraser tools, and frame add/remove.
2. THE Studio SHALL let a sound be written as a GW-BASIC `PLAY` string and tested with a button.
