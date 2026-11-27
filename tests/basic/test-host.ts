/** Test helpers: run BASIC headless with a fixed clock and queued input. */
import { BasicSession, type Host, type StepResult } from '../../src/basic';

export const FIXED_DATE = new Date(2026, 10, 26, 13, 45, 30, 500); // 26 Nov 2026 13:45:30.5

export interface RunOptions {
  readonly inputs?: readonly string[];
  readonly keys?: readonly string[];
  readonly budget?: number;
  readonly seed?: number;
  readonly host?: Host;
}

export interface RunResult {
  readonly out: string;
  readonly result: StepResult;
  readonly session: BasicSession;
}

export function newSession(opts: RunOptions = {}): BasicSession {
  const s = new BasicSession({ host: { clock: { now: () => FIXED_DATE }, ...opts.host }, seed: opts.seed });
  for (const line of opts.inputs ?? []) s.pushLine(line);
  for (const key of opts.keys ?? []) s.pushKey(key);
  return s;
}

/** Load a numbered program, RUN it, and run until it ends, stops, fails or waits. */
export function run(src: string, opts: RunOptions = {}): RunResult {
  const session = newSession(opts);
  const diags = session.loadProgram(src.trim());
  if (diags.some((d) => d.code === 66)) throw new Error(`Test program has unnumbered lines: ${JSON.stringify(diags)}`);
  session.run();
  const result = session.runToCompletion(5_000_000, opts.budget ?? 1000);
  return { out: session.transcript, result, session };
}

/** Type lines at the Ok prompt one after another, running each to completion. */
export function direct(lines: readonly string[], opts: RunOptions = {}): RunResult {
  const session = newSession(opts);
  let result: StepResult = { status: 'ended' };
  for (const line of lines) {
    session.enter(line);
    result = session.runToCompletion(5_000_000, opts.budget ?? 1000);
  }
  return { out: session.transcript, result, session };
}

/** Program source from lines, numbered 10, 20, 30 ... */
export function prog(...lines: string[]): string {
  return lines.map((l, i) => `${(i + 1) * 10} ${l}`).join('\n');
}
