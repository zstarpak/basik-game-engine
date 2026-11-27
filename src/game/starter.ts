/** The starter project: a pumpkin collecting candy in a haunted night, avoiding ghosts. */
import type { Action, GameEvent, Project } from './project';
import { PROJECT_FORMAT } from './project';

let n = 0;
const id = (p: string) => `${p}${++n}`;
const ev = (type: GameEvent['type'], param: string, actions: Action[]): GameEvent => ({ id: id('e'), type, param, actions });
const basic = (code: string): Action => ({ id: id('a'), k: 'basic', code: code.trim() });

const PUMPKIN = [
  '......22........',
  '.......2........',
  '...6666666666...',
  '..666666666666..',
  '.66666666666666.',
  '.666EE6666EE666.',
  '6666EE6666EE6666',
  '6666666EE6666666',
  '6666666666666666',
  '66E6E6E6E6E6E666',
  '666EEEEEEEEEE666',
  '.66666666666666.',
  '..666666666666..',
  '...6666666666...',
  '................',
  '................',
];

const GHOST_TOP = [
  '......FFFF......',
  '....FFFFFFFF....',
  '...FFFFFFFFFF...',
  '..FFFFFFFFFFFF..',
  '..FF00FFFF00FF..',
  '..FF00FFFF00FF..',
  '.FFFFFFFFFFFFFF.',
  '.FFFFFF00FFFFFF.',
  '.FFFFF0000FFFFF.',
  '.FFFFFF00FFFFFF.',
  '.FFFFFFFFFFFFFF.',
  '.FFFFFFFFFFFFFF.',
  '.FFFFFFFFFFFFFF.',
];
const GHOST_A = [...GHOST_TOP, '.FF.FFF..FFF.FF.', '.F...F....F...F.', '................'];
const GHOST_B = [...GHOST_TOP, '.FFF.FF..FF.FFF.', '..F...F..F...F..', '................'];

const CANDY = ['........', '.D....D.', 'DD.CC.DD', 'DDCFCCDD', 'DDCCCCDD', 'DD.CC.DD', '.D....D.', '........'];

/** An empty game: one black scene, one global SCORE. */
export function blankProject(): Project {
  const scene = `sc${Date.now().toString(36)}`;
  return {
    format: PROJECT_FORMAT,
    title: 'New game',
    settings: { screen: 7, fps: 30 },
    globals: [{ id: `g${Date.now().toString(36)}`, name: 'SCORE', type: 'num', initial: '0' }],
    sprites: [],
    sounds: [],
    objects: [],
    scenes: [{ id: scene, name: 'Level1', width: 320, height: 200, background: 0, instances: [] }],
    startSceneId: scene,
  };
}

export function starterProject(): Project {
  n = 0;
  const sPumpkin = id('sp');
  const sGhost = id('sp');
  const sCandy = id('sp');
  const chime = id('snd');
  const boo = id('snd');
  const oPlayer = id('o');
  const oGhost = id('o');
  const oCandy = id('o');
  const oHud = id('o');
  const oBanner = id('o');
  const oTitle = id('o');
  const title = id('sc');
  const haunt = id('sc');
  const over = id('sc');

  const move = (dx: string, dy: string): Action => ({ id: id('a'), k: 'move', dx, dy });

  return {
    format: PROJECT_FORMAT,
    title: 'Pumpkin Night',
    settings: { screen: 7, fps: 30 },
    globals: [
      { id: id('g'), name: 'SCORE', type: 'num', initial: '0' },
      { id: id('g'), name: 'LIVES', type: 'num', initial: '3' },
    ],
    sprites: [
      { id: sPumpkin, name: 'Pumpkin', width: 16, height: 16, frames: [PUMPKIN.join('')] },
      { id: sGhost, name: 'Ghost', width: 16, height: 16, frames: [GHOST_A.join(''), GHOST_B.join('')] },
      { id: sCandy, name: 'Candy', width: 8, height: 8, frames: [CANDY.join('')] },
    ],
    sounds: [
      { id: chime, name: 'Chime', play: 'T200 O4 L16 C E G > C' },
      { id: boo, name: 'Boo', play: 'T120 O1 L8 G F E D C' },
    ],
    objects: [
      {
        id: oPlayer,
        name: 'Player',
        spriteId: sPumpkin,
        solid: false,
        props: [{ name: 'SPEED', type: 'num', initial: '2' }],
        events: [
          ev('keyDown', 'LEFT', [move('-SELF.SPEED', '0')]),
          ev('keyDown', 'RIGHT', [move('SELF.SPEED', '0')]),
          ev('keyDown', 'UP', [move('0', '-SELF.SPEED')]),
          ev('keyDown', 'DOWN', [move('0', 'SELF.SPEED')]),
          ev('tick', '', [
            basic(`
' Keep the pumpkin on the screen
IF SELF.X < 0 THEN SELF.X = 0
IF SELF.X > 304 THEN SELF.X = 304
IF SELF.Y < 8 THEN SELF.Y = 8
IF SELF.Y > 184 THEN SELF.Y = 184`),
          ]),
          ev('collision', oCandy, [
            { id: id('a'), k: 'changeVar', target: 'SCORE', by: '10' },
            { id: id('a'), k: 'playSound', soundId: chime },
            basic('DESTROY OTHER.ID'),
          ]),
          ev('collision', oGhost, [
            { id: id('a'), k: 'changeVar', target: 'LIVES', by: '-1' },
            { id: id('a'), k: 'playSound', soundId: boo },
            { id: id('a'), k: 'say', text: '"BOO!"', seconds: '1' },
            { id: id('a'), k: 'setPos', x: '20', y: '90' },
            { id: id('a'), k: 'if', cond: 'LIVES < 1' },
            { id: id('a'), k: 'goScene', sceneId: over },
            { id: id('a'), k: 'endIf' },
          ]),
        ],
      },
      {
        id: oGhost,
        name: 'Ghost',
        spriteId: sGhost,
        solid: false,
        props: [],
        events: [
          ev('create', '', [basic('SELF.VX = (RND - .5) * 3: SELF.VY = (RND - .5) * 3')]),
          ev('tick', '', [
            basic(`
IF SELF.X < 0 OR SELF.X > 304 THEN SELF.VX = -SELF.VX
IF SELF.Y < 8 OR SELF.Y > 184 THEN SELF.VY = -SELF.VY
SELF.FRAME = INT(TIMER * 4) MOD 2`),
          ]),
        ],
      },
      { id: oCandy, name: 'Candy', spriteId: sCandy, solid: false, props: [], events: [] },
      {
        id: oHud,
        name: 'Hud',
        spriteId: null,
        solid: false,
        props: [],
        events: [
          ev('sceneStart', '', [
            basic(`
' The night sky: stars and a full moon, drawn once
FOR I = 1 TO 30: PSET (INT(RND * 320), 10 + INT(RND * 180)), 7: NEXT
CIRCLE (290, 30), 14, 14: PAINT (290, 30), 14, 14`),
          ]),
          ev('tick', '', [basic('COLOR 14: LOCATE 1, 1: PRINT USING "SCORE #####    LIVES #"; SCORE; LIVES;')]),
          ev('timer', '2', [basic('IF COUNT("CANDY") < 5 THEN SPAWN "CANDY", 16 + INT(RND * 280), 24 + INT(RND * 160)')]),
        ],
      },
      {
        id: oTitle,
        name: 'Title',
        spriteId: null,
        solid: false,
        props: [],
        events: [
          ev('sceneStart', '', [
            basic(`
' Everything on this screen is GW-BASIC graphics
LINE (0, 0)-(319, 199), 1, BF
FOR I = 1 TO 40: PSET (INT(RND * 320), INT(RND * 100)), 15: NEXT
CIRCLE (262, 42), 24, 14: PAINT (262, 42), 14, 14
CIRCLE (252, 36), 4, 6: CIRCLE (270, 50), 3, 6
' A hill, then the haunted house on it
CIRCLE (160, 260), 200, 2: PAINT (160, 199), 2, 2
LINE (100, 90)-(200, 150), 8, BF
LINE (92, 90)-(150, 50), 4: LINE -(208, 90), 4: LINE -(92, 90), 4: PAINT (150, 75), 4, 4
FOR W = 0 TO 2: LINE (110 + W * 30, 100)-(126 + W * 30, 116), 14, BF: NEXT
LINE (140, 125)-(160, 150), 6, BF
' A bat, drawn with the DRAW macro language
PSET (60, 40), 1: DRAW "C8 E6 F6 E6 F6 BL12 G3 H3"
PSET (40, 60), 1: DRAW "C8 E4 F4 E4 F4"
COLOR 14: LOCATE 21, 14: PRINT "PUMPKIN NIGHT"
COLOR 15: LOCATE 23, 6: PRINT "ARROWS MOVE  -  SPACE TO START"
PLAY "MB T100 O2 L8 E G B- A G E. P8 E G B- A G E."`),
          ]),
          ev('keyPressed', 'SPACE', [
            { id: id('a'), k: 'setVar', target: 'SCORE', value: '0' },
            { id: id('a'), k: 'setVar', target: 'LIVES', value: '3' },
            { id: id('a'), k: 'goScene', sceneId: haunt },
          ]),
        ],
      },
      {
        id: oBanner,
        name: 'Banner',
        spriteId: null,
        solid: false,
        props: [],
        events: [
          ev('sceneStart', '', [
            basic(`
CLS
COLOR 12: LOCATE 10, 16: PRINT "GAME OVER"
COLOR 15: LOCATE 13, 12: PRINT USING "FINAL SCORE #####"; SCORE
COLOR 7: LOCATE 16, 8: PRINT "PRESS SPACE TO PLAY AGAIN"
PLAY "MB T90 O2 L4 E D C P4 < G"`),
          ]),
          ev('keyPressed', 'SPACE', [
            { id: id('a'), k: 'setVar', target: 'SCORE', value: '0' },
            { id: id('a'), k: 'setVar', target: 'LIVES', value: '3' },
            { id: id('a'), k: 'goScene', sceneId: haunt },
          ]),
        ],
      },
    ],
    scenes: [
      {
        id: title,
        name: 'Title',
        width: 320,
        height: 200,
        // Colour 0 is green here, so the title text sits on the hill without a box.
        background: 2,
        instances: [{ id: id('i'), objectId: oTitle, x: 0, y: 0, overrides: {} }],
      },
      {
        id: haunt,
        name: 'Haunt',
        width: 320,
        height: 200,
        background: 1,
        instances: [
          { id: id('i'), objectId: oHud, x: 0, y: 0, overrides: {} },
          { id: id('i'), objectId: oPlayer, x: 20, y: 90, overrides: {} },
          { id: id('i'), objectId: oGhost, x: 150, y: 40, overrides: {} },
          { id: id('i'), objectId: oGhost, x: 250, y: 140, overrides: {} },
          { id: id('i'), objectId: oGhost, x: 210, y: 80, overrides: {} },
          { id: id('i'), objectId: oCandy, x: 100, y: 100, overrides: {} },
          { id: id('i'), objectId: oCandy, x: 270, y: 50, overrides: {} },
        ],
      },
      {
        id: over,
        name: 'GameOver',
        width: 320,
        height: 200,
        background: 0,
        instances: [{ id: id('i'), objectId: oBanner, x: 0, y: 0, overrides: {} }],
      },
    ],
    startSceneId: title,
  };
}
