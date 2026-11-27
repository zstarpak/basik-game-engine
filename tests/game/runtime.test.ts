import { describe, expect, it } from 'vitest';
import { generateEvent, numberedListing } from '../../src/game/codegen';
import { GameRuntime } from '../../src/game/runtime';
import { starterProject } from '../../src/game/starter';
import { basic, event, object, project, tid } from './helpers';

const num = (rt: GameRuntime, name: string) => {
  const v = rt.vars.getScalar(`${name}!`);
  return v && v.t !== 'str' ? v.n : 0;
};
const frames = (rt: GameRuntime, k: number) => {
  for (let i = 0; i < k; i++) rt.step();
};

describe('code generation', () => {
  it('turns action blocks into BASIC with If/End If jumps', () => {
    const p = starterProject();
    const e = event(
      'tick',
      '',
      { id: tid('a'), k: 'move', dx: '2', dy: '' },
      { id: tid('a'), k: 'if', cond: 'SCORE > 10' },
      { id: tid('a'), k: 'playSound', soundId: p.sounds[0]!.id },
      { id: tid('a'), k: 'endIf' },
      { id: tid('a'), k: 'say', text: '"HI"', seconds: '1' },
      basic('X = 1\n\nPRINT X'),
    );
    const g = generateEvent(p, e);
    expect(numberedListing(g)).toBe(
      [
        '10 SELF.X = SELF.X + (2): SELF.Y = SELF.Y + (0)',
        '20 IF (SCORE > 10) = 0 THEN 40',
        '30 SOUNDFX "CHIME"',
        '40 REM END IF',
        '50 SAY "HI", 1',
        '60 X = 1',
        '70 PRINT X',
        '80 REM END',
      ].join('\n'),
    );
    expect(g.rows).toEqual([0, 1, 2, 3, 4, 5, 5, -1]);
  });

  it('sends an If without End If to the end of the event', () => {
    const g = generateEvent(starterProject(), event('tick', '', { id: 'a', k: 'if', cond: '0' }, { id: 'b', k: 'destroy' }));
    expect(numberedListing(g)).toBe('10 IF (0) = 0 THEN 30\n20 DESTROY\n30 REM END');
  });
});

describe('runtime', () => {
  it('plays the starter project without errors, and the arrow keys move the pumpkin', () => {
    const rt = new GameRuntime(starterProject());
    expect(rt.scene.name).toBe('Title');
    expect(rt.problem).toBeNull();
    rt.keyDownEvent('SPACE');
    rt.step();
    rt.keyUpEvent('SPACE');
    expect(rt.scene.name).toBe('Haunt');
    const player = () => rt.live().find((i) => i.object.name === 'Player')!;
    const x0 = player().x;
    rt.keyDownEvent('RIGHT');
    frames(rt, 10);
    rt.keyUpEvent('RIGHT');
    expect(rt.problem).toBeNull();
    expect(player().x).toBe(x0 + 20);
    frames(rt, 300);
    expect(rt.problem).toBeNull();
    expect(rt.status).toBe('running');
  });

  it('runs Create, Tick, movement by VX/VY and SELF properties', () => {
    const p = project([object('Bat', [event('create', '', basic('SELF.VX = 3: SELF.HP = 5')), event('tick', '', basic('SELF.HP = SELF.HP - 1'))])], [['Bat', 10, 10]]);
    const rt = new GameRuntime(p);
    frames(rt, 2);
    const bat = rt.live()[0]!;
    expect(bat.x).toBe(16);
    expect(bat.props.get('HP')).toEqual({ t: 'sng', n: 3 });
  });

  it('collides, uses OTHER, destroys, and counts', () => {
    const p = project(
      [
        object('Hero', [event('collision', 'o-Coin', basic('SCORE = SCORE + OTHER.VALUE: DESTROY OTHER.ID'))]),
        object('Coin', [event('create', '', basic('SELF.VALUE = 7'))]),
      ],
      [['Hero', 10, 10], ['Coin', 14, 14], ['Coin', 100, 100]],
    );
    const rt = new GameRuntime(p);
    rt.step();
    expect(num(rt, 'SCORE')).toBe(7);
    expect(rt.live().filter((i) => i.object.name === 'Coin')).toHaveLength(1);
  });

  it('spawns with Create events, and GOSCENE swaps scenes at the end of the frame', () => {
    const p = project(
      [object('Spawner', [event('keyPressed', 'SPACE', basic('SPAWN "SPARK", 50, 60')), event('keyPressed', 'G', basic('GOSCENE "OTHER"'))]), object('Spark', [event('create', '', basic('SCORE = COUNT("SPARK")'))])],
      [['Spawner', 0, 0]],
    );
    const other = { id: 'sc-other', name: 'Other', width: 320, height: 200, background: 4, instances: [] };
    const rt = new GameRuntime({ ...p, scenes: [...p.scenes, other] });
    rt.keyDownEvent('SPACE');
    rt.step();
    rt.step(); // held, not pressed again
    expect(num(rt, 'SCORE')).toBe(1);
    expect(rt.live().find((i) => i.object.name === 'Spark')).toMatchObject({ x: 50, y: 60 });
    rt.keyDownEvent('G');
    rt.step();
    expect(rt.scene.name).toBe('Other');
    expect(rt.live()).toHaveLength(0);
    expect(num(rt, 'SCORE')).toBe(1); // globals survive scene changes
  });

  it('DELAY and WAITFRAME pause only their own instance', () => {
    const p = project(
      [object('Slow', [event('create', '', basic('DELAY 1: SCORE = 1'))]), object('Fast', [event('tick', '', basic('T = T + 1'))]), object('Stepper', [event('create', '', basic('SELF.X = 1: WAITFRAME: SELF.X = 2'))])],
      [['Slow', 0, 0], ['Fast', 20, 20], ['Stepper', 40, 40]],
    );
    const rt = new GameRuntime(p);
    const stepper = rt.live()[2]!;
    expect(stepper.x).toBe(1);
    rt.step();
    expect(stepper.x).toBe(2);
    frames(rt, 28);
    expect(num(rt, 'SCORE')).toBe(0);
    expect(num(rt, 'T')).toBe(29);
    frames(rt, 2);
    expect(num(rt, 'SCORE')).toBe(1);
  });

  it('an endless loop in one event never freezes the frame', () => {
    const rt = new GameRuntime(project([object('Loop', [event('create', '', basic('WHILE 1: WEND'))]), object('Ticker', [event('tick', '', basic('T = T + 1'))])], [['Loop', 0, 0], ['Ticker', 50, 50]]));
    frames(rt, 5);
    expect(num(rt, 'T')).toBe(5);
    expect(rt.problem).toBeNull();
  });

  it('runs timers, Out of screen once, and clicks on the topmost instance', () => {
    const p = project(
      [
        object('Clock', [event('timer', '0.5', basic('T = T + 1'))]),
        object('Runner', [event('create', '', basic('SELF.VX = 10')), event('outOfScreen', '', basic('SCORE = SCORE + 1'))]),
        object('Button', [event('click', '', basic('SCORE = SCORE + 100'))]),
      ],
      [['Clock', 0, 0], ['Runner', 300, 50], ['Button', 100, 100]],
    );
    const rt = new GameRuntime(p);
    rt.click(103, 103);
    frames(rt, 60);
    expect(num(rt, 'T')).toBe(4); // every 15 frames
    expect(num(rt, 'SCORE')).toBe(101);
  });

  it('pauses on a BASIC error and points at the action', () => {
    const p = project([object('Bad', [event('tick', '', { id: 'a1', k: 'setVar', target: 'T', value: '1' }, basic('PRINT "OK"\nX = 1 / 0'))])], [['Bad', 0, 0]]);
    const rt = new GameRuntime(p);
    rt.step();
    expect(rt.status).toBe('error');
    expect(rt.problem).toMatchObject({ line: 30, actionIndex: 1, message: 'Bad › tick: Division by zero in 30' });
    rt.step();
    expect(rt.frame).toBe(1);
  });

  it('keeps read-only properties read-only and reads unknown ones as 0', () => {
    const rt = new GameRuntime(project([object('A', [event('create', '', basic('T = SELF.NOTHING + SELF.W'))]), object('B', [event('create', '', basic('SELF.ID = 5'))])], [['A', 0, 0], ['B', 50, 50]]));
    expect(num(rt, 'T')).toBe(8);
    expect(rt.problem?.message).toContain('Illegal function call');
  });

  it('lets the console use SELF. for the instance placed in the editor', () => {
    const p = project([object('Bat', [])], [['Bat', 10, 10], ['Bat', 50, 60]]);
    const rt = new GameRuntime(p);
    const console = rt.consoleSession(() => {});
    const placed = p.scenes[0]!.instances[1]!.id;
    console.enter('SELF.X = SELF.X + 5');
    expect(rt.withConsoleSelf(placed, () => console.runToCompletion())).toEqual({ status: 'ended' });
    expect(rt.live().map((i) => i.x)).toEqual([10, 55]);
    console.enter('PRINT SELF.X');
    expect(rt.withConsoleSelf(null, () => console.runToCompletion())).toMatchObject({ status: 'error', code: 5 });
  });

  it('runs 100 instances with a Tick event at well over 30 frames per second', () => {
    const placed: [string, number, number][] = Array.from({ length: 100 }, (_, i) => ['Dot', (i * 13) % 300, (i * 7) % 180]);
    const rt = new GameRuntime(project([object('Dot', [event('tick', '', basic('SELF.X = SELF.X + 1: IF SELF.X > 310 THEN SELF.X = 0'))])], placed));
    const t0 = performance.now();
    frames(rt, 30);
    expect(performance.now() - t0).toBeLessThan(1000);
    expect(rt.problem).toBeNull();
  });
});
