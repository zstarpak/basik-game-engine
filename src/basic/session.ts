/** BasicSession: the public API Hosts use to run GW-BASIC. */
import type { CompileContext } from './compiler';
import { compileLines } from './compiler';
import { BasicError, errorMessage } from './errors';
import { isReservedWord } from './catalog';
import type { ExtensionDef, Host } from './host';
import type { ExtensionKind, ParseOptions } from './parser';
import { loadScript, ProgramStore, parseSourceLine, type Diagnostic, type LineRange } from './program';
import type { TextOutput } from './output';
import { MapVariableStore, type VariableStore } from './variables';
import { DEFAULT_SOFT_KEYS, Vm, type CodeBlock, type ConsoleRequest, type StepResult } from './vm';

export interface SessionOptions {
  readonly host?: Host;
  /** Pass the same store to several sessions to share global variables. */
  readonly vars?: VariableStore;
  readonly seed?: number;
  /** Called with every piece of printed text (a plain transcript). */
  readonly onPrint?: (text: string) => void;
  /** Print error and Break messages on the screen, as GW-BASIC does. Default true. */
  readonly printErrors?: boolean;
  /** Print the typed line on INPUT. A screen-editing Console sets this to false. Default true. */
  readonly echoInput?: boolean;
  /** Draw on an existing screen instead of a new one (shared by every game event). */
  readonly screen?: TextOutput;
}

export type EnterResult =
  | { readonly kind: 'stored'; readonly line: number }
  | { readonly kind: 'deleted'; readonly line: number }
  | { readonly kind: 'started' }
  | { readonly kind: 'error'; readonly code: number; readonly message: string };

export interface CompiledScript {
  readonly id: string;
  readonly block: CodeBlock;
  readonly diagnostics: readonly Diagnostic[];
}

export class BasicSession {
  readonly program: ProgramStore;
  private readonly vm: Vm;
  private readonly parseOptions: ParseOptions;
  private transcriptText = '';

  constructor(opts: SessionOptions = {}) {
    const host = opts.host ?? {};
    const extensions = new Map<string, ExtensionDef>();
    for (const def of host.extensions ?? []) {
      const name = def.name.toUpperCase();
      if (isReservedWord(name)) throw new Error(`Extension name ${name} is a GW-BASIC reserved word`);
      extensions.set(name, def);
    }
    const kinds = new Map<string, ExtensionKind>([...extensions].map(([n, d]) => [n, d.kind]));
    this.parseOptions = { extensions: kinds };
    const namespaces = Object.entries(host.namespaces ?? {})
      .map(([prefix, h]) => [prefix.toUpperCase(), h] as const)
      .sort((a, b) => b[0].length - a[0].length);
    const compile: CompileContext = { extensions, namespaces };

    this.program = new ProgramStore(this.parseOptions);
    this.vm = new Vm({
      host,
      vars: opts.vars ?? new MapVariableStore(),
      program: this.program,
      compile,
      seed: opts.seed,
      screen: opts.screen,
      onPrint: (text) => {
        this.transcriptText += text;
        opts.onPrint?.(text);
      },
    });
    this.vm.printErrors = opts.printErrors ?? true;
    this.vm.echoInput = opts.echoInput ?? true;
  }

  /** AUTO, EDIT or SYSTEM waiting for the Console (taken once). */
  takeConsoleRequest(): ConsoleRequest | null {
    const r = this.vm.consoleRequest;
    this.vm.consoleRequest = null;
    return r;
  }

  /** F1-F10 soft key texts ("\r" = Enter). */
  get softKeys(): readonly string[] {
    return this.vm.softKeys;
  }

  /** Clear the program, variables and screen state (SYSTEM / a fresh start). */
  reset(): void {
    this.vm.newProgram();
    this.vm.softKeys.splice(0, 10, ...DEFAULT_SOFT_KEYS);
    this.vm.out.setMode(0);
    this.vm.out.setKeyBar(true);
  }

  /** Everything printed so far (form feed for CLS). */
  get transcript(): string {
    return this.transcriptText;
  }

  get screen() {
    return this.vm.out;
  }

  get vars(): VariableStore {
    return this.vm.vars;
  }

  /** True while a program or direct statement is running (including while it waits for input). */
  get running(): boolean {
    return this.vm.active;
  }

  get canContinue(): boolean {
    return this.vm.canContinue();
  }

  /** Statements run since the session was created. */
  get statementCount(): number {
    return this.vm.opCount;
  }

  /** Open FOR, WHILE and GOSUB frames (for the debugger and tests). */
  get controlDepth(): number {
    return this.vm.control.length;
  }

  /** A line typed at the Ok prompt: store a numbered line, or start running a direct statement. */
  enter(text: string): EnterResult {
    const line = parseSourceLine(text, this.parseOptions);
    if (line.number !== null) {
      try {
        const deleting = line.lexed.tokens.length === 0;
        this.program.setLine(line);
        return deleting ? { kind: 'deleted', line: line.number } : { kind: 'stored', line: line.number };
      } catch (e) {
        if (!(e instanceof BasicError)) throw e;
        return { kind: 'error', code: e.code, message: errorMessage(e.code) };
      }
    }
    this.vm.startDirect(compileLines('direct', [line], this.vm.compileContext, true));
    return { kind: 'started' };
  }

  /** Replace the program with numbered source text. */
  loadProgram(text: string): Diagnostic[] {
    return this.program.load(text);
  }

  /** Compile an event script (line numbers optional). */
  loadScript(id: string, text: string): CompiledScript {
    const loaded = loadScript(id, text, this.parseOptions);
    return { id, block: compileLines(id, loaded.lines, this.vm.compileContext, false), diagnostics: loaded.diagnostics };
  }

  /** RUN: start the stored program (optionally at a line). Execution happens in step(). */
  run(line?: number): void {
    this.enter(line === undefined ? 'RUN' : `RUN ${line}`);
  }

  /** Start an event script. Variables are kept; the control stack starts empty. */
  runScript(script: CompiledScript): void {
    this.vm.startScript(script.block);
  }

  /** Run up to `budget` statements. */
  step(budget: number): StepResult {
    return this.vm.step(budget);
  }

  /** Run until the program ends, stops, fails or waits; for tests and tools. */
  runToCompletion(maxSteps = 10_000_000, budget = 10_000): StepResult {
    let result: StepResult = { status: 'running' };
    for (let done = 0; done < maxSteps && result.status === 'running'; done += budget) result = this.step(budget);
    return result;
  }

  /** A completed line for INPUT / LINE INPUT. */
  pushLine(text: string): void {
    this.vm.lines.push(text);
  }

  /** A key for INKEY$ / INPUT$: one character, or "\0" + scan-code character for extended keys. */
  pushKey(key: string): void {
    if (this.vm.keyEvent(key)) return; // taken by an ON KEY(n) trap
    this.vm.keys.push(key);
  }

  /** Ctrl+Break: stop at the next statement. */
  break(): void {
    if (this.vm.active) this.vm.breakRequested = true;
  }

  list(range: LineRange = { from: null, to: null }): string[] {
    return this.program.list(range);
  }
}
