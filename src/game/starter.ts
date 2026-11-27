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
          ev('tick', '', [basic('COLOR 14: LOCATE 1, 1: PRINT USING "SCORE #####    LIVES #"; SCORE; LIVES;')]),
          ev('timer', '2', [basic('IF COUNT("CANDY") < 5 THEN SPAWN "CANDY", 16 + INT(RND * 280), 24 + INT(RND * 160)')]),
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
    startSceneId: haunt,
  };
}
