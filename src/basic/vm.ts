/**
 * The GW-BASIC virtual machine: runs compiled ops a budget at a time.
 *
 * One control stack holds FOR, WHILE and GOSUB frames, as in GW-BASIC. Ops signal
 * yields (input, sound, next frame) by returning a yield signal or throwing a
 * YieldRequest from inside an expression; the VM then keeps `pc` on that op and
 * runs it again on the next step with `resumed` set.
 */
import type { DataItem } from './ast';
import { compileLines, type CompileContext } from './compiler';
import { BasicError, ErrorCode, errorMessage } from './errors';
import { systemClock, type ClockHost, type Host, type NamespaceHandler } from './host';
import { TextOutput } from './output';
import type { LineRange, ProgramStore } from './program';
import { FileTable, MemoryFileStore } from './files';
import { Rng } from './rng';
import { newDrawState, type DrawState } from './screen/draw-string';
import type { Image } from './screen/graphics';
import { newPlayState, type PlayState } from './sound/play';
import { BasicArray, DefTypes, defaultValue, type VariableStore } from './variables';
import { asNum, convert, num, type NumType, type Value, type ValueType } from './values';

/** ERL and the line number used for direct-mode statements. */
export const DIRECT_LINE = 65535;
export const MAX_CONTROL_DEPTH = 1000;
export const MAX_FN_DEPTH = 100;

export type YieldReason = 'input' | 'key' | 'sound' | 'frame' | 'extension';

export type OpSignal = { readonly k: 'yield'; readonly reason: YieldReason } | { readonly k: 'end' } | { readonly k: 'stop' };
export const END_SIGNAL: OpSignal = Object.freeze({ k: 'end' });
export const STOP_SIGNAL: OpSignal = Object.freeze({ k: 'stop' });
export const yieldFor = (reason: YieldReason): OpSignal => ({ k: 'yield', reason });

export interface Op {
  run: (vm: Vm) => OpSignal | void;
  readonly line: number;
  /** First op of its source line (for TRON). */
  lineFirst: boolean;
  /** Op index where this op's source statement starts (RESUME / RESUME 0). */
  stmtStart: number;
  /** Op index of the next source statement (RESUME NEXT, GOSUB return). */
  nextStmt: number;
}

export interface DataEntry {
  readonly item: DataItem;
  readonly line: number;
}

export interface CodeBlock {
  readonly id: string;
  readonly direct: boolean;
  readonly ops: readonly Op[];
  readonly lineStart: ReadonlyMap<number, number>;
  readonly data: readonly DataEntry[];
}

/** Thrown from inside an expression (e.g. INPUT$) that has to wait. */
export class YieldRequest {
  constructor(readonly reason: YieldReason) {}
}

export interface FnDef {
  readonly type: ValueType;
  readonly params: readonly { readonly key: string; readonly type: ValueType }[];
  readonly body: (vm: Vm) => Value;
}

type Frame =
  | {
      readonly k: 'for';
      readonly key: string;
      readonly type: NumType;
      readonly limit: number;
      readonly step: number;
      readonly body: number;
      readonly block: CodeBlock;
      readonly get: (vm: Vm) => Value;
      readonly set: (vm: Vm, v: Value) => void;
    }
  | { readonly k: 'while'; readonly at: number; readonly block: CodeBlock }
  | { readonly k: 'gosub'; readonly ret: number; readonly block: CodeBlock; readonly trap?: Trap };

export const DEFAULT_SOFT_KEYS: readonly string[] = [
  'LIST ', 'RUN\r', 'LOAD"', 'SAVE"', 'CONT\r', ',"LPT1:"\r', 'TRON\r', 'TROFF\r', 'KEY ', 'SCREEN 0,0,0\r',
];

/** Interactive commands the Console finishes: AUTO, EDIT and SYSTEM. */
export type ConsoleRequest =
  | { readonly kind: 'auto'; readonly next: number; readonly step: number }
  | { readonly kind: 'edit'; readonly line: number; readonly text: string }
  | { readonly kind: 'system' };

/** An ON KEY(n) / ON TIMER trap. */
export interface Trap {
  line: number;
  state: 'off' | 'on' | 'stop';
  /** An event happened and has not been handled yet. */
  pending: boolean;
  /** Its handler is running; the same trap does not fire again until RETURN. */
  handling: boolean;
}

const newTrap = (): Trap => ({ line: 0, state: 'off', pending: false, handling: false });

/** KEY(n) trap numbers for extended scan codes: F1-F10, then up, left, right, down. */
const TRAP_SCAN: ReadonlyMap<number, number> = new Map([
  ...Array.from({ length: 10 }, (_, i) => [59 + i, i + 1] as [number, number]),
  [72, 11], [75, 12], [77, 13], [80, 14],
]);

export type StepResult =
  | { readonly status: 'running' }
  | { readonly status: 'ended' }
  | { readonly status: 'yield'; readonly reason: YieldReason }
  | { readonly status: 'stopped'; readonly line: number | null }
  | {
      readonly status: 'error';
      readonly code: number;
      readonly message: string;
      /** Null for direct mode. */
      readonly line: number | null;
      readonly scriptId: string;
    };

export interface VmOptions {
  readonly host: Host;
  readonly vars: VariableStore;
  readonly program: ProgramStore;
  readonly compile: CompileContext;
  readonly seed?: number;
  readonly onPrint?: (text: string) => void;
  /** Share an existing screen (the game runtime draws every event on one Game Screen). */
  readonly screen?: TextOutput;
}

export class Vm {
  readonly host: Host;
  readonly clock: ClockHost;
  readonly vars: VariableStore;
  readonly program: ProgramStore;
  readonly compileContext: CompileContext;
  readonly out: TextOutput;
  readonly defTypes = new DefTypes();
  readonly rng: Rng;
  readonly functions = new Map<string, FnDef>();
  /** Open data files. */
  readonly files: FileTable;
  /** Images captured by graphics GET, by array key. */
  readonly images = new Map<string, Image>();
  /** F1-F10 soft keys; "\r" means Enter. */
  readonly softKeys: string[] = [...DEFAULT_SOFT_KEYS];
  /** Set by AUTO, EDIT and SYSTEM for the Console to act on. */
  consoleRequest: ConsoleRequest | null = null;
  /** Print the typed line on INPUT (off for a screen-editing Console, which already shows it). */
  echoInput = true;
  /** FIELD variables: string variable key -> place in a random file's record buffer. */
  readonly fieldBindings = new Map<string, { file: number; offset: number; width: number }>();
  /** DRAW colour, scale and angle, kept between DRAW statements. */
  drawState: DrawState = newDrawState();
  /** PLAY octave, length, tempo and modes, kept between PLAY statements. */
  playState: PlayState = newPlayState();

  /** Lines typed for INPUT / LINE INPUT, and keys for INKEY$ / INPUT$. */
  readonly lines: string[] = [];
  readonly keys: string[] = [];

  block: CodeBlock;
  pc = 0;
  /** Set by ops to jump; defaults to pc + 1 before each op. */
  next = 0;
  /** The op being run. */
  op: Op | undefined;
  /** True when the current op is being run again after a yield. */
  resumed = false;
  /** Scratch state for an op that yields (cleared when the op completes). */
  opState: unknown;
  active = false;
  trace = false;
  breakRequested = false;
  printErrors = true;
  /** Statements run so far (for per-frame budgets). */
  opCount = 0;

  control: Frame[] = [];
  fnDepth = 0;
  /** KEY(1)..KEY(20) traps (index 0 unused) and the TIMER trap. */
  readonly keyTraps: Trap[] = Array.from({ length: 21 }, newTrap);
  readonly timerTrap: Trap = newTrap();
  private timerInterval = 0;
  private timerNext = 0;
  private trapsArmed = false;
  private trapTick = 0;
  onErrorLine = 0;
  inHandler = false;
  err = 0;
  erl = 0;
  private resumeAt: { block: CodeBlock; stmtStart: number; nextStmt: number } | null = null;
  private cont: { block: CodeBlock; pc: number; version: number } | null = null;
  private dataOwner: CodeBlock | null = null;
  private dataPtr = 0;
  private optionBase = 0;
  private optionBaseSet = false;
  private programCache: { version: number; block: CodeBlock } | null = null;

  constructor(opts: VmOptions) {
    this.host = opts.host;
    this.clock = opts.host.clock ?? systemClock;
    this.vars = opts.vars;
    this.program = opts.program;
    this.compileContext = opts.compile;
    this.rng = new Rng(opts.seed);
    this.files = new FileTable(opts.host.files ?? new MemoryFileStore());
    this.out = opts.screen ?? new TextOutput(opts.host.text, opts.onPrint ?? (() => {}));
    this.block = compileLines('direct', [], this.compileContext, true);
  }

  // ------------------------------------------------------------------ step loop

  step(budget: number): StepResult {
    if (!this.active) return { status: 'ended' };
    for (let n = 0; n < budget; n++) {
      if (this.breakRequested) {
        this.breakRequested = false;
        return this.stopAt(this.pc, this.block.ops[this.pc]?.line ?? this.op?.line ?? DIRECT_LINE);
      }
      if (this.trapsArmed && !this.resumed && this.deliverTraps()) continue;
      const block = this.block;
      const op = block.ops[this.pc];
      if (op === undefined) return this.endOfBlock();

      this.op = op;
      this.opCount++;
      this.next = this.pc + 1;
      if (this.trace && op.lineFirst && !this.resumed && !block.direct) this.out.write(`[${op.line}]`);

      let sig: OpSignal | void;
      try {
        sig = op.run(this);
      } catch (e) {
        if (e instanceof YieldRequest) {
          this.resumed = true;
          return { status: 'yield', reason: e.reason };
        }
        this.opState = undefined;
        this.resumed = false;
        const code = e instanceof BasicError ? e.code : this.internalError(e);
        if (this.trapError(code, op)) continue;
        return this.fail(code, op.line, block);
      }
      if (sig !== undefined) {
        if (sig.k === 'yield') {
          this.resumed = true;
          return { status: 'yield', reason: sig.reason };
        }
        this.opState = undefined;
        this.resumed = false;
        if (sig.k === 'end') {
          if (this.inHandler && !block.direct) return this.fail(ErrorCode.NoResume, op.line, block);
          this.files.closeAll();
          this.cont = { block: this.block, pc: this.next, version: this.program.version };
          this.active = false;
          return { status: 'ended' };
        }
        return this.stopAt(this.next, op.line);
      }
      this.opState = undefined;
      this.resumed = false;
      this.pc = this.next;
    }
    return { status: 'running' };
  }

  private endOfBlock(): StepResult {
    if (this.inHandler && !this.block.direct) {
      return this.fail(ErrorCode.NoResume, this.op?.line ?? DIRECT_LINE, this.block);
    }
    this.cont = null;
    this.active = false;
    return { status: 'ended' };
  }

  private stopAt(resumePc: number, line: number): StepResult {
    this.cont = { block: this.block, pc: resumePc, version: this.program.version };
    this.active = false;
    const direct = this.block.direct;
    if (this.printErrors) this.message(direct ? 'Break' : `Break in ${line}`);
    return { status: 'stopped', line: direct ? null : line };
  }

  private fail(code: number, line: number, block: CodeBlock): StepResult {
    this.err = code;
    this.erl = line;
    this.active = false;
    this.cont = null;
    this.inHandler = false;
    const message = errorMessage(code);
    if (this.printErrors) this.message(block.direct ? message : `${message} in ${line}`);
    return { status: 'error', code, message, line: block.direct ? null : line, scriptId: block.id };
  }

  private message(text: string): void {
    if (this.out.col > 0) this.out.newline();
    this.out.write(text);
    this.out.newline();
  }

  private internalError(e: unknown): number {
    console.error('Basik interpreter internal error', e);
    return ErrorCode.InternalError;
  }

  /** ON ERROR GOTO: returns true when the error was trapped and execution continues in the handler. */
  private trapError(code: number, op: Op): boolean {
    this.err = code;
    this.erl = op.line;
    if (this.onErrorLine === 0 || this.inHandler) return false;
    const target = this.lineBlock();
    const at = target.lineStart.get(this.onErrorLine);
    if (at === undefined) return false;
    this.resumeAt = { block: this.block, stmtStart: op.stmtStart, nextStmt: op.nextStmt };
    this.inHandler = true;
    this.block = target;
    this.pc = at;
    return true;
  }

  // ------------------------------------------------------------------ starting

  /** Run a direct-mode block (a line typed at the Ok prompt). */
  startDirect(block: CodeBlock): void {
    this.block = block;
    this.pc = 0;
    this.active = true;
    this.resumed = false;
    this.opState = undefined;
  }

  /** Run a compiled event script from its first line, with a fresh control stack. */
  startScript(block: CodeBlock): void {
    this.control = [];
    this.inHandler = false;
    this.onErrorLine = 0;
    this.startDirect(block);
  }

  /** The block line numbers refer to: the program when running direct-mode statements. */
  lineBlock(): CodeBlock {
    return this.block.direct ? this.programBlock() : this.block;
  }

  programBlock(): CodeBlock {
    const version = this.program.version;
    if (!this.programCache || this.programCache.version !== version) {
      this.programCache = { version, block: compileLines('program', this.program.all(), this.compileContext, false) };
    }
    return this.programCache.block;
  }

  // ------------------------------------------------------------------ jumps

  private lineIndex(line: number): { block: CodeBlock; at: number } {
    const block = this.lineBlock();
    const at = block.lineStart.get(line);
    if (at === undefined) throw new BasicError(ErrorCode.UndefinedLineNumber);
    return { block, at };
  }

  jump(line: number): void {
    const { block, at } = this.lineIndex(line);
    this.block = block;
    this.next = at;
  }

  private push(frame: Frame): void {
    if (this.control.length >= MAX_CONTROL_DEPTH) throw new BasicError(ErrorCode.OutOfMemory);
    this.control.push(frame);
  }

  gosub(line: number, returnTo: number): void {
    const { block, at } = this.lineIndex(line);
    this.push({ k: 'gosub', ret: returnTo, block: this.block });
    this.block = block;
    this.next = at;
  }

  doReturn(line: number | null): void {
    let i = this.control.length - 1;
    while (i >= 0 && this.control[i]!.k !== 'gosub') i--;
    if (i < 0) throw new BasicError(ErrorCode.ReturnWithoutGosub);
    const frame = this.control[i] as Extract<Frame, { k: 'gosub' }>;
    this.control.length = i;
    if (frame.trap) frame.trap.handling = false;
    this.block = frame.block;
    this.next = frame.ret;
    if (line !== null) this.jump(line);
  }

  // ------------------------------------------------------------------ event traps

  private trap(source: 'KEY' | 'TIMER', n: number | null): Trap {
    if (source === 'TIMER') return this.timerTrap;
    if (n === null || n < 1 || n > 20) throw new BasicError(ErrorCode.IllegalFunctionCall);
    return this.keyTraps[n]!;
  }

  /** ON KEY(n) GOSUB line / ON TIMER(seconds) GOSUB line. */
  setTrapLine(source: 'KEY' | 'TIMER', arg: number, line: number): void {
    if (source === 'TIMER') {
      if (arg < 1 || arg > 86400) throw new BasicError(ErrorCode.IllegalFunctionCall);
      this.timerInterval = arg;
      this.timerNext = this.seconds() + arg;
    }
    this.trap(source, source === 'KEY' ? arg : null).line = line;
    this.rearm();
  }

  /** KEY(n) ON|OFF|STOP / TIMER ON|OFF|STOP. KEY(0) means every key trap. */
  setTrapState(source: 'KEY' | 'TIMER', n: number | null, state: Trap['state']): void {
    const traps = source === 'KEY' && n === 0 ? this.keyTraps.slice(1) : [this.trap(source, n)];
    for (const t of traps) {
      t.state = state;
      if (state === 'off') t.pending = false;
    }
    if (source === 'TIMER' && state === 'on') this.timerNext = this.seconds() + this.timerInterval;
    this.rearm();
  }

  private rearm(): void {
    this.trapsArmed = this.timerTrap.state !== 'off' || this.keyTraps.some((t) => t.state !== 'off');
  }

  private seconds(): number {
    return this.clock.now().getTime() / 1000;
  }

  /** A key from the Host. Returns true when an active KEY(n) trap took it (it does not reach INKEY$). */
  keyEvent(key: string): boolean {
    if (key.length !== 2 || key[0] !== '\0') return false;
    const n = TRAP_SCAN.get(key.charCodeAt(1));
    const t = n === undefined ? undefined : this.keyTraps[n];
    if (!t || t.state === 'off' || t.line === 0) return false;
    t.pending = true;
    return true;
  }

  /** Run a pending trap's GOSUB at this statement boundary. Returns true when it jumped. */
  private deliverTraps(): boolean {
    if (this.block.direct) return false;
    const timer = this.timerTrap;
    if (timer.state !== 'off' && timer.line !== 0 && (this.trapTick++ & 31) === 0) {
      const now = this.seconds();
      if (now >= this.timerNext) {
        timer.pending = true;
        this.timerNext = now + this.timerInterval;
      }
    }
    for (const t of [timer, ...this.keyTraps]) {
      if (!t.pending || t.state !== 'on' || t.handling || t.line === 0) continue;
      const at = this.block.lineStart.get(t.line);
      if (at === undefined) continue;
      t.pending = false;
      t.handling = true;
      this.push({ k: 'gosub', ret: this.pc, block: this.block, trap: t });
      this.pc = at;
      return true;
    }
    return false;
  }

  // ------------------------------------------------------------------ loops

  forStart(
    key: string,
    type: NumType,
    get: (vm: Vm) => Value,
    set: (vm: Vm, v: Value) => void,
    from: Value,
    limit: number,
    step: number,
    skipTarget: number,
  ): void {
    // Re-running a FOR for the same variable drops the old loop (and anything inside it).
    for (let i = this.control.length - 1; i >= 0; i--) {
      const f = this.control[i]!;
      if (f.k === 'gosub') break;
      if (f.k === 'for' && f.key === key) {
        this.control.length = i;
        break;
      }
    }
    set(this, from);
    const start = asNum(get(this)).n;
    if (step >= 0 ? start > limit : start < limit) {
      if (skipTarget < 0) throw new BasicError(ErrorCode.ForWithoutNext);
      this.next = skipTarget;
      return;
    }
    this.push({ k: 'for', key, type, limit, step, body: this.next, block: this.block, get, set });
  }

  forNext(key: string | null): void {
    let i = this.control.length - 1;
    for (; i >= 0; i--) {
      const f = this.control[i]!;
      if (f.k === 'gosub') {
        i = -1;
        break;
      }
      if (f.k === 'for' && (key === null || f.key === key)) break;
      if (key === null) {
        i = -1;
        break;
      }
    }
    if (i < 0) throw new BasicError(ErrorCode.NextWithoutFor);
    const f = this.control[i] as Extract<Frame, { k: 'for' }>;
    this.control.length = i + 1;
    const value = num(f.type, asNum(f.get(this)).n + f.step);
    f.set(this, value);
    if (f.step >= 0 ? value.n <= f.limit : value.n >= f.limit) {
      this.block = f.block;
      this.next = f.body;
    } else {
      this.control.length = i;
    }
  }

  whileStart(cond: boolean, skipTarget: number): void {
    if (cond) {
      this.push({ k: 'while', at: this.pc, block: this.block });
      return;
    }
    if (skipTarget < 0) throw new BasicError(ErrorCode.WhileWithoutWend);
    this.next = skipTarget;
  }

  wend(): void {
    let i = this.control.length - 1;
    while (i >= 0 && this.control[i]!.k === 'for') i--;
    if (i < 0 || this.control[i]!.k !== 'while') throw new BasicError(ErrorCode.WendWithoutWhile);
    const f = this.control[i] as Extract<Frame, { k: 'while' }>;
    this.control.length = i;
    this.block = f.block;
    this.next = f.at;
  }

  // ------------------------------------------------------------------ error handling

  resume(mode: 'RETRY' | 'NEXT' | 'LINE', line: number | null): void {
    if (!this.inHandler || !this.resumeAt) throw new BasicError(ErrorCode.ResumeWithoutError);
    const at = this.resumeAt;
    this.inHandler = false;
    this.resumeAt = null;
    if (mode === 'LINE') {
      this.jump(line!);
      return;
    }
    this.block = at.block;
    this.next = mode === 'RETRY' ? at.stmtStart : at.nextStmt;
  }

  setOnError(line: number): void {
    if (line === 0 && this.inHandler) {
      // ON ERROR GOTO 0 inside a handler: report the error being handled.
      this.onErrorLine = 0;
      throw new BasicError(this.err);
    }
    this.onErrorLine = line;
  }

  // ------------------------------------------------------------------ DATA

  private dataSource(): CodeBlock {
    const b = this.lineBlock();
    if (this.dataOwner !== b) {
      this.dataOwner = b;
      this.dataPtr = 0;
    }
    return b;
  }

  readData(): DataEntry {
    const b = this.dataSource();
    const d = b.data[this.dataPtr];
    if (!d) throw new BasicError(ErrorCode.OutOfData);
    this.dataPtr++;
    return d;
  }

  restore(line: number | null): void {
    const b = this.dataSource();
    if (line === null) {
      this.dataPtr = 0;
      return;
    }
    if (!b.lineStart.has(line)) throw new BasicError(ErrorCode.UndefinedLineNumber);
    const i = b.data.findIndex((d) => d.line >= line);
    this.dataPtr = i < 0 ? b.data.length : i;
  }

  // ------------------------------------------------------------------ arrays

  /** The array `key`, created with upper bound 10 per dimension on first use. */
  array(key: string, type: ValueType, dims: number): BasicArray {
    let a = this.vars.getArray(key);
    if (!a) {
      a = BasicArray.create(type, this.optionBase, new Array<number>(dims).fill(10));
      this.vars.setArray(key, a);
    }
    return a;
  }

  dim(key: string, type: ValueType, bounds: number[]): void {
    if (this.vars.getArray(key)) throw new BasicError(ErrorCode.DuplicateDefinition);
    this.vars.setArray(key, BasicArray.create(type, this.optionBase, bounds));
  }

  erase(key: string): void {
    if (!this.vars.deleteArray(key)) throw new BasicError(ErrorCode.IllegalFunctionCall);
  }

  setOptionBase(base: number): void {
    if (this.vars.arrayCount() > 0 || (this.optionBaseSet && this.optionBase !== base)) {
      throw new BasicError(ErrorCode.DuplicateDefinition);
    }
    this.optionBase = base;
    this.optionBaseSet = true;
  }

  // ------------------------------------------------------------------ DEF FN

  callFn(key: string, args: Value[]): Value {
    const def = this.functions.get(key);
    if (!def) throw new BasicError(ErrorCode.UndefinedUserFunction);
    if (args.length !== def.params.length) throw new BasicError(ErrorCode.SyntaxError);
    if (this.fnDepth >= MAX_FN_DEPTH) throw new BasicError(ErrorCode.OutOfMemory);
    const saved = def.params.map((p) => this.vars.getScalar(p.key));
    def.params.forEach((p, i) => this.vars.setScalar(p.key, convert(args[i]!, p.type)));
    this.fnDepth++;
    try {
      return convert(def.body(this), def.type);
    } finally {
      this.fnDepth--;
      def.params.forEach((p, i) => this.vars.setScalar(p.key, saved[i] ?? defaultValue(p.type)));
    }
  }

  // ------------------------------------------------------------------ Host namespaces

  nsGet(handler: NamespaceHandler, name: string, type: ValueType): Value {
    const r = handler.get(name, type);
    if ('error' in r) throw new BasicError(r.error);
    return r;
  }

  nsSet(handler: NamespaceHandler, name: string, v: Value): void {
    const r = handler.set(name, v);
    if (r && 'error' in r) throw new BasicError(r.error);
  }

  // ------------------------------------------------------------------ program commands

  /** Reset variables, arrays, DEF FN, DEFtype, OPTION BASE and the DATA pointer (CLEAR). */
  clearVariables(): void {
    this.vars.clear();
    this.functions.clear();
    this.defTypes.reset();
    this.optionBase = 0;
    this.optionBaseSet = false;
    this.dataOwner = null;
    this.dataPtr = 0;
    this.control = [];
    this.images.clear();
    this.fieldBindings.clear();
    this.files.closeAll();
  }

  /** RUN [line]. */
  runProgram(line: number | null): void {
    const block = this.programBlock();
    let at = 0;
    if (line !== null) {
      const i = block.lineStart.get(line);
      if (i === undefined) throw new BasicError(ErrorCode.UndefinedLineNumber);
      at = i;
    }
    this.clearVariables();
    this.onErrorLine = 0;
    this.inHandler = false;
    this.resumeAt = null;
    this.err = 0;
    this.erl = 0;
    this.cont = null;
    for (const t of [this.timerTrap, ...this.keyTraps]) Object.assign(t, newTrap());
    this.trapsArmed = false;
    this.block = block;
    this.next = at;
  }

  /** CONT. */
  continueProgram(): void {
    if (!this.cont || this.cont.version !== this.program.version) throw new BasicError(ErrorCode.CantContinue);
    this.block = this.cont.block;
    this.next = this.cont.pc;
    this.cont = null;
  }

  canContinue(): boolean {
    return this.cont !== null && this.cont.version === this.program.version;
  }

  list(range: LineRange): void {
    for (const text of this.program.list(range)) {
      this.out.write(text);
      this.out.newline();
    }
  }

  /** NEW. */
  newProgram(): void {
    this.program.clear();
    this.clearVariables();
    this.onErrorLine = 0;
    this.inHandler = false;
    this.cont = null;
  }
}
