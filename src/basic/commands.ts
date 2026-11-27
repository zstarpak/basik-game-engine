/** Code generation for plain commands (RUN, LIST, CLS, COLOR, SOUND, ...), KEY and Host extensions. */
import type { Args, Stmt } from './ast';
import { expr, type Builder, type Ev } from './compiler';
import { BasicError, ErrorCode } from './errors';
import { bytesToText, normaliseFileName, textToBytes } from './files';
import { parseWholeNumber } from './numparse';
import { renumber } from './renum';
import { parsePlay } from './sound/play';
import { asNum, asStr, toInt, ZERO_INT, type Value } from './values';
import { END_SIGNAL, STOP_SIGNAL, yieldFor, type OpSignal, type Vm } from './vm';

const fail = (code: number): never => {
  throw new BasicError(code);
};

function optionalInt(e: Ev | null, vm: Vm): number | null {
  return e ? toInt(e(vm)) : null;
}

/** A line-number argument (can be above 32767, so not CINT). */
function optionalLine(e: Ev | null, vm: Vm): number | null {
  if (!e) return null;
  const n = Math.round(asNum(e(vm)).n);
  if (n < 0 || n > 65529) fail(ErrorCode.IllegalFunctionCall);
  return n;
}

/** The ,A / ,P / ,R option word after a file name. */
function optionWord(a: Args[number] | undefined): string | null {
  return a && a.k === 'var' && !a.ref.indexes ? a.ref.name : null;
}

/** Program file name: upper case, ".BAS" added when there is no extension. */
export function programFileName(name: string): string {
  const n = normaliseFileName(name);
  return n.includes('.') ? n : `${n}.BAS`;
}

/** DOS wildcards: * and ? within the name and the extension. */
export function matchesWildcard(name: string, pattern: string): boolean {
  const p = pattern.includes('.') ? pattern : `${pattern}.*`;
  const n = name.includes('.') ? name : `${name}.`;
  const re = new RegExp(`^${p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^.]*').replace(/\?/g, '[^.]?')}$`);
  return re.test(n);
}

/** LOAD / MERGE / RUN "file": read a program file into the program. */
function loadProgramFile(vm: Vm, file: string, merge: boolean): void {
  const name = programFileName(file);
  const data = vm.files.store.read(name) ?? fail(ErrorCode.FileNotFound);
  if (!merge) {
    vm.program.clear();
    vm.clearVariables();
  }
  const err = vm.program.merge(bytesToText(data));
  if (err !== null) fail(err);
}

/** Foreground sound: queue once, then wait until the Host has played it. */
function playAndWait(vm: Vm, queue: () => void): OpSignal | void {
  if (!vm.resumed) queue();
  const sound = vm.host.sound;
  if (sound && sound.queuedSeconds() > 0) return yieldFor('sound');
}

const RANDOMIZE_PROMPT = 'Random number seed (-32768 to 32767)? ';

export function compileCommand(s: Stmt, b: Builder): void {
  if (s.k === 'range') {
    if (s.name === 'LLIST') {
      b.emit(() => fail(ErrorCode.AdvancedFeature)); // printer
      return;
    }
    const range = { from: s.from, to: s.dash ? s.to : s.from };
    if (s.name === 'LIST') {
      b.emit((vm) => vm.list(range));
      return;
    }
    // DELETE
    const single = !s.dash;
    b.emit((vm) => {
      if (range.from === null && range.to === null) fail(ErrorCode.IllegalFunctionCall);
      if (single && !vm.program.has(range.from!)) fail(ErrorCode.IllegalFunctionCall);
      vm.program.deleteRange(range.from ?? 0, range.to ?? 65529);
      return END_SIGNAL;
    });
    return;
  }

  if (s.k === 'key') {
    const form = s.form;
    if (form === 'ON' || form === 'OFF') {
      b.emit((vm) => vm.out.setKeyBar(form === 'ON'));
    } else if (form === 'LIST') {
      b.emit((vm) => {
        vm.softKeys.forEach((k, i) => {
          vm.out.write(`F${i + 1} ${k.replace(/\r/g, '\u001b')}`);
          vm.out.newline();
        });
      });
    } else {
      const n = expr(s.n!, b);
      const text = expr(s.text!, b);
      b.emit((vm) => {
        const k = toInt(n(vm));
        if (k < 1 || k > 10) fail(ErrorCode.IllegalFunctionCall);
        vm.softKeys[k - 1] = asStr(text(vm)).replace(/\x0d/g, '\r').slice(0, 15);
        vm.out.version++;
      });
    }
    return;
  }

  if (s.k === 'ext') {
    const def = b.ctx.extensions.get(s.name)!;
    const args = s.args.map((a) => (a ? expr(a, b) : null));
    b.emit((vm) => {
      const values: Value[] = args.map((a) => (a ? a(vm) : ZERO_INT));
      const r = def.run({ resumed: vm.resumed }, values);
      if (r && 'yield' in r) return yieldFor(r.yield);
    });
    return;
  }

  if (s.k !== 'cmd') throw new Error(`No code generator for statement ${s.k}`);
  const args = s.args.map((a) => (a ? expr(a, b) : null));
  const run = command(s.name, args, s.args);
  b.emit(run);
}

function command(name: string, args: (Ev | null)[], raw: Args): (vm: Vm) => OpSignal | void {
  const [a0 = null, a1 = null, a2 = null] = args;
  switch (name) {
    case 'END':
      return () => END_SIGNAL;
    case 'STOP':
      return () => STOP_SIGNAL;
    case 'CLS':
      return (vm) => vm.out.cls();
    case 'BEEP':
      return (vm) => playAndWait(vm, () => vm.host.sound?.tone(800, 0.25));
    case 'SOUND':
      return (vm) => {
        if (!a0 || !a1) fail(ErrorCode.MissingOperand);
        const freq = asNum(a0!(vm)).n;
        const ticks = asNum(a1!(vm)).n;
        if (freq < 37 || freq > 32767 || ticks < 0 || ticks > 65535) fail(ErrorCode.IllegalFunctionCall);
        return playAndWait(vm, () => {
          if (ticks === 0) vm.host.sound?.stop();
          else vm.host.sound?.tone(freq, ticks / 18.2);
        });
      };
    case 'COLOR':
      return (vm) => {
        if (!vm.out.color(optionalInt(a0, vm), optionalInt(a1, vm))) fail(ErrorCode.IllegalFunctionCall);
      };
    case 'LOCATE':
      return (vm) => {
        if (!vm.out.locate(optionalInt(a0, vm), optionalInt(a1, vm), optionalInt(a2, vm))) {
          fail(ErrorCode.IllegalFunctionCall);
        }
      };
    case 'WIDTH':
      return (vm) => {
        const w = optionalInt(a0, vm);
        if (w !== 40 && w !== 80) fail(ErrorCode.IllegalFunctionCall);
        vm.out.setWidth(w as 40 | 80);
      };
    case 'SCREEN':
      return (vm) => {
        const mode = optionalInt(a0, vm);
        if (!vm.out.setMode(mode ?? vm.out.mode)) fail(ErrorCode.IllegalFunctionCall);
      };
    case 'PLAY':
      return (vm) => {
        if (!vm.resumed) {
          if (!a0) fail(ErrorCode.MissingOperand);
          const v = a0!(vm);
          if (v.t !== 'str') fail(ErrorCode.TypeMismatch);
          const notes = parsePlay((v as { s: string }).s, vm.playState);
          for (const n of notes) {
            if (n.freq === 0) vm.host.sound?.rest(n.seconds);
            else vm.host.sound?.tone(n.freq, n.seconds);
          }
          if (vm.playState.background) return;
        }
        const sound = vm.host.sound;
        if (!vm.playState.background && sound && sound.queuedSeconds() > 0) return yieldFor('sound');
      };
    case 'CLEAR':
      return (vm) => vm.clearVariables();
    case 'CLOSE':
      return (vm) => {
        if (args.length === 0) vm.files.closeAll();
        for (const a of args) if (a) vm.files.close(toInt(a(vm)));
      };
    case 'RESET':
      return (vm) => vm.files.closeAll();
    case 'KILL':
      return (vm) => vm.files.kill(asStr(a0 ? a0(vm) : fail(ErrorCode.MissingOperand)));
    case 'FILES':
      return (vm) => {
        const pattern = a0 ? asStr(a0(vm)).trim().toUpperCase() : '*.*';
        const names = vm.files.store.list().filter((n) => matchesWildcard(n, pattern));
        if (names.length === 0) fail(ErrorCode.FileNotFound);
        for (const n of names) {
          const dot = n.lastIndexOf('.');
          const shown = dot > 0 ? `${n.slice(0, dot).padEnd(8)}.${n.slice(dot + 1)}` : n;
          if (vm.out.col + 13 > vm.out.width) vm.out.newline();
          vm.out.write(shown.padEnd(13));
        }
        vm.out.newline();
        vm.out.write(' 60300 Bytes free');
        vm.out.newline();
      };
    case 'NEW':
      return (vm) => {
        vm.newProgram();
        return END_SIGNAL;
      };
    case 'CONT':
      return (vm) => vm.continueProgram();
    case 'RUN':
      return (vm) => {
        const v = a0 ? a0(vm) : null;
        if (v?.t === 'str') {
          loadProgramFile(vm, v.s, false);
          vm.runProgram(null);
          return;
        }
        vm.runProgram(v ? asNum(v).n : null);
      };
    case 'SAVE':
      return (vm) => {
        const name = programFileName(asStr(a0 ? a0(vm) : fail(ErrorCode.MissingOperand)));
        const text = vm.program.list().map((l) => `${l}\r\n`).join('');
        vm.files.store.write(name, textToBytes(text));
      };
    case 'LOAD':
    case 'MERGE':
      return (vm) => {
        const file = asStr(a0 ? a0(vm) : fail(ErrorCode.MissingOperand));
        const runAfter = name === 'LOAD' && optionWord(raw[1]) === 'R';
        loadProgramFile(vm, file, name === 'MERGE');
        if (runAfter) {
          vm.runProgram(null);
          return;
        }
        return END_SIGNAL;
      };
    case 'RENUM':
      return (vm) => {
        const lines = vm.program.all();
        const first = lines[0]?.number ?? 0;
        const result = renumber(
          lines,
          optionalLine(a0, vm) ?? 10,
          optionalLine(a1, vm) ?? first,
          optionalInt(a2, vm) ?? 10,
          vm.program.parseOptions,
        );
        vm.program.replaceAll(result.lines);
        for (const w of result.warnings) {
          vm.out.write(w);
          vm.out.newline();
        }
        return END_SIGNAL;
      };
    case 'AUTO':
      return (vm) => {
        const start = optionalLine(a0, vm) ?? 10;
        const step = optionalInt(a1, vm) ?? 10;
        if (step < 1) fail(ErrorCode.IllegalFunctionCall);
        vm.consoleRequest = { kind: 'auto', next: start, step };
        return END_SIGNAL;
      };
    case 'EDIT':
      return (vm) => {
        const line = optionalLine(a0, vm) ?? fail(ErrorCode.MissingOperand);
        if (!vm.program.has(line)) fail(ErrorCode.UndefinedLineNumber);
        vm.consoleRequest = { kind: 'edit', line, text: vm.program.list({ from: line, to: line })[0]! };
        return END_SIGNAL;
      };
    case 'SYSTEM':
      return (vm) => {
        vm.consoleRequest = { kind: 'system' };
        return END_SIGNAL;
      };
    case 'TRON':
      return (vm) => {
        vm.trace = true;
      };
    case 'TROFF':
      return (vm) => {
        vm.trace = false;
      };
    case 'ERROR':
      return (vm) => {
        const n = a0 ? toInt(a0(vm)) : fail(ErrorCode.MissingOperand);
        if (n < 1 || n > 255) fail(ErrorCode.IllegalFunctionCall);
        throw new BasicError(n);
      };
    case 'RANDOMIZE':
      if (a0) return (vm) => vm.rng.randomize(asNum(a0(vm)).n);
      return (vm) => {
        // RANDOMIZE with no seed asks for one, as GW-BASIC does.
        for (;;) {
          if (vm.opState === undefined) {
            vm.out.write(RANDOMIZE_PROMPT);
            vm.opState = true;
          }
          const line = vm.lines.shift();
          if (line === undefined) return yieldFor('input');
          vm.out.write(line);
          vm.out.newline();
          const n = parseWholeNumber(line);
          if (n && n.n >= -32768 && n.n <= 32767) {
            vm.rng.randomize(n.n);
            return;
          }
          vm.opState = undefined; // ask again
        }
      };
    default:
      // DRAW, PLAY, files, LOAD/SAVE and console editing commands come in later tasks.
      return () => fail(ErrorCode.AdvancedFeature);
  }
}
