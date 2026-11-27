/** Variable storage: scalars and arrays, keyed by NAME + type suffix (e.g. "SCORE!", "NAME$"). */
import { BasicError, ErrorCode } from './errors';
import { EMPTY_STRING, convert, type Value, type ValueType, ZERO_INT } from './values';

export const SUFFIX_OF: Readonly<Record<ValueType, string>> = { int: '%', sng: '!', dbl: '#', str: '$' };
export const TYPE_OF_SUFFIX: Readonly<Record<string, ValueType>> = { '%': 'int', '!': 'sng', '#': 'dbl', $: 'str' };

export function defaultValue(type: ValueType): Value {
  if (type === 'str') return EMPTY_STRING;
  return type === 'int' ? ZERO_INT : { t: type, n: 0 };
}

export class BasicArray {
  readonly size: number;

  private constructor(
    readonly type: ValueType,
    readonly base: number,
    /** Upper bound of each dimension. */
    readonly bounds: readonly number[],
    private readonly data: Value[],
  ) {
    this.size = data.length;
  }

  static create(type: ValueType, base: number, bounds: readonly number[]): BasicArray {
    let size = 1;
    for (const b of bounds) {
      if (b < base) throw new BasicError(ErrorCode.SubscriptOutOfRange);
      size *= b - base + 1;
    }
    if (size > 65535) throw new BasicError(ErrorCode.OutOfMemory);
    return new BasicArray(type, base, bounds, new Array<Value>(size).fill(defaultValue(type)));
  }

  private offset(indexes: readonly number[]): number {
    if (indexes.length !== this.bounds.length) throw new BasicError(ErrorCode.SubscriptOutOfRange);
    let off = 0;
    for (let d = 0; d < indexes.length; d++) {
      const i = indexes[d]!;
      const upper = this.bounds[d]!;
      if (i < this.base || i > upper) throw new BasicError(ErrorCode.SubscriptOutOfRange);
      off = off * (upper - this.base + 1) + (i - this.base);
    }
    return off;
  }

  get(indexes: readonly number[]): Value {
    return this.data[this.offset(indexes)]!;
  }

  set(indexes: readonly number[], v: Value): void {
    this.data[this.offset(indexes)] = convert(v, this.type);
  }
}

export interface VariableStore {
  getScalar(key: string): Value | undefined;
  setScalar(key: string, v: Value): void;
  getArray(key: string): BasicArray | undefined;
  setArray(key: string, a: BasicArray): void;
  deleteArray(key: string): boolean;
  arrayCount(): number;
  clear(): void;
  /** Scalar names and values, for the variable watch and tests. */
  scalars(): IterableIterator<[string, Value]>;
}

export class MapVariableStore implements VariableStore {
  private readonly scalarMap = new Map<string, Value>();
  private readonly arrayMap = new Map<string, BasicArray>();

  getScalar(key: string) {
    return this.scalarMap.get(key);
  }
  setScalar(key: string, v: Value) {
    this.scalarMap.set(key, v);
  }
  getArray(key: string) {
    return this.arrayMap.get(key);
  }
  setArray(key: string, a: BasicArray) {
    this.arrayMap.set(key, a);
  }
  deleteArray(key: string) {
    return this.arrayMap.delete(key);
  }
  arrayCount() {
    return this.arrayMap.size;
  }
  clear() {
    this.scalarMap.clear();
    this.arrayMap.clear();
  }
  scalars() {
    return this.scalarMap.entries();
  }
}

/** DEFINT/DEFSNG/DEFDBL/DEFSTR table: default type for names by first letter. */
export class DefTypes {
  private readonly table: ValueType[] = new Array<ValueType>(26).fill('sng');

  typeOf(name: string): ValueType {
    return this.table[name.charCodeAt(0) - 65] ?? 'sng';
  }

  set(type: ValueType, from: string, to: string): void {
    for (let c = from.charCodeAt(0); c <= to.charCodeAt(0); c++) this.table[c - 65] = type;
  }

  reset(): void {
    this.table.fill('sng');
  }
}
