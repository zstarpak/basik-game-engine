/** Interfaces the Host (console, game runtime, player, tests) supplies to the interpreter. */
import type { FileStore } from './files';
import type { Value, ValueType } from './values';

export type { FileStore };

export interface ClockHost {
  now(): Date;
}

export interface SoundHost {
  /** Queue a square-wave tone after earlier notes. */
  tone(freqHz: number, seconds: number): void;
  rest(seconds: number): void;
  /** Seconds of sound still queued. */
  queuedSeconds(): number;
  stop(): void;
}

/** Optional stream of printed text (the console reads the cell grid instead). */
export interface TextHost {
  write(text: string): void;
}

export interface NamespaceHandler {
  /** Read `name` (full dotted name with suffix, e.g. "SELF.X"). Return an error code to reject it. */
  get(name: string, type: ValueType): Value | { error: number };
  set(name: string, value: Value): { error: number } | void;
}

export interface ExtContext {
  /** True when the statement is being run again after it yielded. */
  readonly resumed: boolean;
}

/** Returned by an extension statement that must wait (for the next frame, a sound, ...). */
export interface ExtYield {
  readonly yield: 'frame' | 'extension';
}

export interface ExtensionDef {
  readonly name: string;
  readonly kind: 'statement' | 'function';
  readonly returns?: 'num' | 'str';
  readonly doc: string;
  run(ctx: ExtContext, args: Value[]): Value | ExtYield | void;
}

export interface Host {
  /** Data files for OPEN/KILL/NAME. Defaults to an in-memory store. */
  readonly files?: FileStore;
  readonly clock?: ClockHost;
  readonly sound?: SoundHost;
  readonly text?: TextHost;
  /** Variable prefixes handled by the Host, e.g. { 'SELF.': handler }. */
  readonly namespaces?: Readonly<Record<string, NamespaceHandler>>;
  readonly extensions?: readonly ExtensionDef[];
}

export const systemClock: ClockHost = { now: () => new Date() };
