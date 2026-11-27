# Demo video script (target 2:45, hard limit 3:00)

Record at 1920×1080 in Chrome, sound on. No music other than Basik's own `PLAY` tunes (they are generated, so there is no licensing problem). Do not show Microsoft logos; say "GW-BASIC" in narration only.

| Time | Shot | Narration |
|---|---|---|
| 0:00–0:15 | The GW-BASIC console (`#console`). Type `10 PRINT "HELLO"`, `RUN`. | "This was my first programming language: GW-BASIC, at school. Basik brings it back, running entirely in the browser." |
| 0:15–0:35 | Load example "Haunted house", F2. Then `LIST`, move up onto a line, change a colour, Enter, F2 again. | "It's a real interpreter: the original screen modes, PC-speaker music, and full-screen editing. Fix a listed line and press Enter, like 1987." |
| 0:35–0:55 | Studio. Pan over the four panels. Press Play; title screen with music. | "And this is the new part: a game studio where GW-BASIC is the scripting language. Even this title screen is plain BASIC: LINE, CIRCLE, PAINT, DRAW." |
| 0:55–1:20 | Play Pumpkin Night: collect candy, get hit by a ghost ("BOO!"), score goes up. | "Objects react to events: key presses, ticks, collisions, timers." |
| 1:20–1:50 | Stop. Select Player › Collision with Candy. Show the actions, then open "Generated GW-BASIC". Add an action "Show text "YUM!"", Play, collect candy. | "Every action block becomes GW-BASIC you can read. Here's the program the game actually runs." |
| 1:50–2:10 | Ghost › Tick: a Run BASIC block. Introduce a typo; the underline and the Problems tab appear. Fix it. Play, open the Console tab: `PRINT SCORE`, `SPAWN "GHOST", 160, 100`. | "Write your own BASIC with completion and real GW-BASIC error messages, and poke the running game from the console." |
| 2:10–2:25 | Sprites › Ghost: draw a pixel. Sounds › Chime: Test. | "Sprites and sounds are made right here, in EGA colours and PLAY strings." |
| 2:25–2:40 | Export game → open the downloaded HTML file, play a few seconds. | "Export the game as one HTML file that plays anywhere, offline." |
| 2:40–2:50 | Kiro: the five specs, the tests passing, `run_game` from the Basik MCP server. | "Built with Kiro: five specs, 30 property-based tests, and an MCP server that lets Kiro run BASIC itself. Basik: GW-BASIC lives." |
