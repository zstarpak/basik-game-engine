/** PLAY, ON KEY / ON TIMER, PRINT USING, files and the game-engine hooks. */
import { describe, expect, it } from 'vitest';
import { BasicSession, type Host, type SoundHost, type Value } from '../../src/basic';
import { MemoryFileStore } from '../../src/basic/files';
import { noteFrequency, parsePlay, newPlayState } from '../../src/basic/sound/play';
import { newSession, prog, run } from './test-host';

function soundLog(): SoundHost & { log: string[] } {
  const log: string[] = [];
  return {
    log,
    tone: (f, s) => log.push(`${Math.round(f)}:${s.toFixed(3)}`),
    rest: (s) => log.push(`rest:${s.toFixed(3)}`),
    queuedSeconds: () => 0,
    stop: () => log.push('stop'),
  };
}

describe('PLAY', () => {
  it('maps octave 3 A to 440 Hz and computes note lengths from tempo', () => {
    expect(noteFrequency(46)).toBe(440);
    const notes = parsePlay('T120 L4 O3 A ML B8 MS C2. P4 N0', newPlayState());
    expect(notes.map((n) => [Math.round(n.freq), n.seconds.toFixed(4)])).toEqual([
      [440, '0.4375'], [0, '0.0625'], // MN: 7/8 sound, 1/8 rest
      [494, '0.2500'], // ML: full length
      [262, '1.1250'], [0, '0.3750'], // MS dotted half: 1.5 s * 3/4
      [0, '0.5000'], // P4
      [0, '0.5000'], // N0 rest
    ]);
  });

  it('handles sharps, flats, octave steps and errors', () => {
    const st = newPlayState();
    const f = parsePlay('O4 C# D- > C < < C', st).filter((n) => n.freq > 0).map((n) => Math.round(n.freq));
    expect(f).toEqual([554, 554, 1047, 262]);
    expect(() => parsePlay('O7', newPlayState())).toThrow();
    expect(() => parsePlay('X' + 'abc', newPlayState())).toThrow();
  });

  it('sends notes to the Host and keeps settings between PLAY statements', () => {
    const sound = soundLog();
    const r = run(prog('PLAY "T240 L8 O2"', 'PLAY "C"', 'BEEP: SOUND 1000, 18.2'), { host: { sound } });
    expect(r.result).toEqual({ status: 'ended' });
    // O2 C is note 25 (131 Hz); T240 L8 is 0.125 s, 7/8 of it sounding.
    expect(sound.log).toEqual(['131:0.109', 'rest:0.016', '800:0.250', '1000:1.000']);
  });

  it('waits for foreground music and not for background music', () => {
    let queued = 1;
    const sound: SoundHost = { tone: () => {}, rest: () => {}, queuedSeconds: () => queued, stop: () => {} };
    const fg = run(prog('PLAY "C"', 'PRINT "AFTER"'), { host: { sound } });
    expect(fg.result).toEqual({ status: 'yield', reason: 'sound' });
    queued = 0;
    expect(fg.session.runToCompletion()).toEqual({ status: 'ended' });
    expect(fg.session.transcript).toBe('AFTER\n');
    queued = 1;
    expect(run(prog('PLAY "MB C"', 'PRINT "AFTER"'), { host: { sound } }).out).toBe('AFTER\n');
  });
});

describe('event trapping', () => {
  it('ON KEY(n) runs its handler at the next statement and keeps the key from INKEY$', () => {
    const s = newSession();
    s.loadProgram(prog('ON KEY(1) GOSUB 60', 'KEY(1) ON', 'FOR I = 1 TO 30: NEXT', 'PRINT "END"; INKEY$', 'END', 'PRINT "F1": RETURN'));
    s.run();
    s.step(5);
    s.pushKey('\0;'); // F1 = scan code 59
    s.runToCompletion();
    expect(s.transcript).toBe('F1\nEND\n');
  });

  it('KEY(n) STOP remembers the event until KEY(n) ON; KEY(n) OFF drops it', () => {
    const src = prog('ON KEY(11) GOSUB 70', 'KEY(11) STOP', 'FOR I = 1 TO 20: NEXT', 'PRINT "ON"', 'KEY(11) ON', 'END', 'PRINT "UP": RETURN');
    const s = newSession();
    s.loadProgram(src);
    s.run();
    s.step(4);
    s.pushKey('\0H'); // up arrow = scan code 72
    s.runToCompletion();
    expect(s.transcript).toBe('ON\nUP\n');
  });

  it('ON TIMER fires every n seconds of Host clock time', () => {
    let ms = 0;
    const host: Host = { clock: { now: () => new Date((ms += 5)) } };
    const r = run(prog('ON TIMER(1) GOSUB 50', 'TIMER ON', 'WHILE N < 3: WEND', 'PRINT "TICKS"; N: END', 'N = N + 1: RETURN'), { host });
    expect(r.out).toBe('TICKS 3 \n');
  });
});

describe('PRINT USING', () => {
  const using = (fmt: string, ...vals: string[]) => run(prog(`PRINT USING "${fmt}"; ${vals.join('; ')}`)).out;

  it.each([
    ['##.##', ['.78'], ' 0.78\n'],
    ['###.##', ['987.654'], '987.65\n'],
    ['+##.## ', ['-68.95', '2.4'], '-68.95  +2.40 \n'],
    ['##.##-', ['-68.95'], '68.95-\n'],
    ['**#.#', ['12.39', '-0.9'], '*12.4*-0.9\n'],
    ['$$###.##', ['456.78'], ' $456.78\n'],
    ['####,.##', ['1234.5'], '1,234.50\n'],
    ['##.##^^^^', ['234.56'], ' 2.35E+02\n'],
    ['##', ['111.22'], '%111\n'],
    ['_!##', ['5'], '! 5\n'],
    ['SCORE: ### PTS', ['42'], 'SCORE:  42 PTS\n'],
  ])('%s', (fmt, vals, expected) => {
    expect(using(fmt, ...vals)).toBe(expected);
  });

  it('formats strings with ! \\ \\ and &', () => {
    expect(using('!', '"ABC"')).toBe('A\n');
    expect(using('\\  \\|', '"ABCDEF"')).toBe('ABCD|\n');
    expect(using('& IS HERE', '"GHOST"')).toBe('GHOST IS HERE\n');
  });

  it('reuses the format and rejects formats without fields', () => {
    expect(using('## ', '1', '2', '3')).toBe(' 1  2  3 \n');
    expect(using('NO FIELDS', '1')).toBe('Illegal function call in 10\n');
    expect(using('##', '"A"')).toBe('Type mismatch in 10\n');
  });
});

describe('sequential files', () => {
  it('writes, reads back, detects end of file and kills files', () => {
    const files = new MemoryFileStore();
    const src = `
10 OPEN "O", #1, "scores.dat"
20 WRITE #1, "ALI", 100
30 PRINT #1, "BOB"; 50
40 CLOSE #1
50 OPEN "SCORES.DAT" FOR INPUT AS #2
60 INPUT #2, N$, S: PRINT N$; S
70 LINE INPUT #2, L$: PRINT L$
80 PRINT EOF(2); LOF(2): CLOSE
90 OPEN "SCORES.DAT" FOR APPEND AS 1: PRINT #1, "CAT": CLOSE 1
100 NAME "SCORES.DAT" AS "OLD.DAT": KILL "OLD.DAT"
110 OPEN "I", 1, "SCORES.DAT"`;
    const r = run(src, { host: { files } });
    expect(r.out).toBe('ALI 100 \nBOB 50 \n-1  20 \nFile not found in 110\n');
    expect(files.list()).toEqual([]);
  });

  it('reports file errors', () => {
    expect(run(prog('PRINT #1, "X"')).out).toBe('Bad file number in 10\n');
    expect(run(prog('OPEN "I", 1, "NOPE"')).out).toBe('File not found in 10\n');
    expect(run(prog('OPEN "O", 1, "A": OPEN "O", 1, "B"')).out).toBe('File already open in 10\n');
    expect(run(prog('OPEN "O", 1, "A": INPUT #1, X')).out).toBe('Bad file mode in 10\n');
    expect(run(prog('OPEN "O", 1, "A": CLOSE: OPEN "I", 1, "A": INPUT #1, X')).out).toBe('Input past end in 10\n');
    expect(run(prog('OPEN "*?", 1, "A"')).out).toBe('Bad file mode in 10\n');
    expect(run(prog('OPEN "O", 1, "BAD*NAME"')).out).toBe('Bad file name in 10\n');
  });
});

describe('game engine hooks', () => {
  function engineSession() {
    const props = new Map<string, Value>([['SELF.X', { t: 'sng', n: 10 }], ['SELF.NAME$', { t: 'str', s: 'BAT' }]]);
    const spawned: string[] = [];
    let frames = 0;
    const host: Host = {
      namespaces: {
        'SELF.': {
          get: (name) => props.get(name) ?? { error: 5 },
          set: (name, value) => {
            if (!props.has(name)) return { error: 5 };
            if ((props.get(name)!.t === 'str') !== (value.t === 'str')) return { error: 13 };
            props.set(name, value);
          },
        },
      },
      extensions: [
        { name: 'SPAWN', kind: 'statement', doc: 'Spawn an object', run: (_ctx, [n]) => void spawned.push((n as { s: string }).s) },
        { name: 'WAITFRAME', kind: 'statement', doc: 'Wait for the next frame', run: (ctx) => (ctx.resumed ? undefined : { yield: 'frame' }) },
        { name: 'DIST', kind: 'function', returns: 'num', doc: 'Distance', run: (_ctx, [a, b]) => ({ t: 'sng', n: Math.hypot((a as { n: number }).n, (b as { n: number }).n) }) },
      ],
    };
    return { session: new BasicSession({ host }), props, spawned, frames: () => frames++ };
  }

  it('reads and writes Host properties through namespaces, and rejects unknown ones', () => {
    const { session, props } = engineSession();
    const script = session.loadScript('bat.tick', 'SELF.X = SELF.X + 5\nPRINT SELF.NAME$; SELF.X');
    expect(script.diagnostics).toEqual([]);
    session.runScript(script);
    expect(session.runToCompletion()).toEqual({ status: 'ended' });
    expect(session.transcript).toBe('BAT 15 \n');
    expect(props.get('SELF.X')).toEqual({ t: 'sng', n: 15 });

    session.runScript(session.loadScript('bad', 'SELF.HP = 1'));
    expect(session.runToCompletion()).toMatchObject({ status: 'error', code: 5, line: 10, scriptId: 'bad' });
    session.runScript(session.loadScript('bad2', 'SELF.X = "A"'));
    expect(session.runToCompletion()).toMatchObject({ status: 'error', code: 13 });
  });

  it('runs extension statements and functions, including one that yields for a frame', () => {
    const { session, spawned } = engineSession();
    const script = session.loadScript('s', 'SPAWN "GHOST"\nWAITFRAME\nPRINT DIST(3, 4)\nspawn "BAT"');
    session.runScript(script);
    expect(session.step(100)).toEqual({ status: 'yield', reason: 'frame' });
    expect(spawned).toEqual(['GHOST']);
    expect(session.step(100)).toEqual({ status: 'ended' });
    expect(session.transcript).toBe(' 5 \n');
    expect(spawned).toEqual(['GHOST', 'BAT']);
  });

  it('shares global variables between sessions through one VariableStore', () => {
    const a = new BasicSession();
    const b = new BasicSession({ vars: a.vars });
    a.runScript(a.loadScript('a', 'SCORE = 100'));
    a.runToCompletion();
    b.runScript(b.loadScript('b', 'PRINT SCORE + 1'));
    b.runToCompletion();
    expect(b.transcript).toBe(' 101 \n');
  });

  it('rejects extensions named like GW-BASIC keywords and lists extensions in LIST', () => {
    expect(() => new BasicSession({ host: { extensions: [{ name: 'PRINT', kind: 'statement', doc: '', run: () => {} }] } })).toThrow();
    const { session } = engineSession();
    session.enter('10 spawn "x": waitframe');
    expect(session.list()).toEqual(['10 SPAWN "x": WAITFRAME']);
  });
});
