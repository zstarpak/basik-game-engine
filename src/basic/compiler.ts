/**
 * Compiler: LineAst[] -> CodeBlock of ops. Expressions become closures once, so a
 * running program never walks the syntax tree. FOR/NEXT and WHILE/WEND are matched
 * statically for the "skip the loop" case, as GW-BASIC scans forward at run time.
 */
import type { Expr, LineAst, Stmt, VarRef } from './ast';
import { BUILTINS } from './builtins';
import { BasicError, ErrorCode } from './errors';
import type { ExtensionDef, NamespaceHandler } from './host';
export type { Printer } from './files';
import { SUFFIX_OF, TYPE_OF_SUFFIX } from './variables';
import { compileStatement } from './statements';
import {
  arith, asNum, compare, convert as convertTo, logic, negate, not, str, toInt,
  type ArithOp, type LogicOp, type RelOp, type Value, type ValueType,
} from './values';
import { defaultValue } from './variables';
import { DIRECT_LINE, type CodeBlock, type DataEntry, type Op, type OpSignal, type Vm } from './vm';

export interface CompileContext {
  readonly extensions: ReadonlyMap<string, ExtensionDef>;
  /** Host namespaces, longest prefix first. */
  readonly namespaces: readonly (readonly [string, NamespaceHandler])[];
}

export type Ev = (vm: Vm) => Value;
export type Setter = (vm: Vm, v: Value) => void;

export interface VarAccess {
  readonly get: Ev;
  readonly set: Setter;
  /** Storage key such as "SCORE!" (resolved through DEFtype when there is no suffix). */
  readonly key: (vm: Vm) => string;
  readonly type: (vm: Vm) => ValueType;
}

const throwing = (code: number): Ev => () => {
  throw new BasicError(code);
};

type Tag = { readonly k: 'for' | 'next' | 'while' | 'wend' };

export class Builder {
  readonly ops: Op[] = [];
  readonly tags: (Tag | undefined)[] = [];
  readonly lineStart = new Map<number, number>();
  readonly data: DataEntry[] = [];
  /** Skip targets to fill in once the block is complete. */
  readonly loopTargets: { index: number; kind: 'for' | 'while'; target: { v: number } }[] = [];

  constructor(
    readonly ctx: CompileContext,
    readonly direct: boolean,
  ) {}

  line = DIRECT_LINE;

  emit(run: (vm: Vm) => OpSignal | void, tag?: Tag['k']): Op {
    const op: Op = { run, line: this.line, lineFirst: false, stmtStart: -1, nextStmt: -1 };
    this.ops.push(op);
    this.tags.push(tag ? { k: tag } : undefined);
    return op;
  }

  /** Register a FOR/WHILE op whose skip target is resolved at the end. */
  loop(kind: 'for' | 'while'): { v: number } {
    const target = { v: -1 };
    this.loopTargets.push({ index: this.ops.length, kind, target });
    return target;
  }

  get length(): number {
    return this.ops.length;
  }
}

export function compileLines(id: string, lines: readonly LineAst[], ctx: CompileContext, direct: boolean): CodeBlock {
  const b = new Builder(ctx, direct);
  for (const line of lines) {
    b.line = direct || line.number === null ? DIRECT_LINE : line.number;
    if (!direct && line.number !== null) b.lineStart.set(line.number, b.length);
    const first = b.length;
    for (const s of line.stmts) {
      if (s.k === 'data') for (const item of s.items) b.data.push({ item, line: b.line });
      statement(s, b);
    }
    if (b.length > first) b.ops[first]!.lineFirst = true;
  }
  resolveLoops(b);
  return { id, direct, ops: b.ops, lineStart: b.lineStart, data: b.data };
}

/** Compile one statement and record its source range on the ops it produced. */
export function statement(s: Stmt, b: Builder): void {
  const start = b.length;
  compileStatement(s, b);
  const end = b.length;
  for (let i = start; i < end; i++) {
    const op = b.ops[i]!;
    if (op.stmtStart < 0) {
      op.stmtStart = start;
      op.nextStmt = end;
    }
  }
}

function resolveLoops(b: Builder): void {
  for (const { index, kind, target } of b.loopTargets) {
    const open = kind === 'for' ? 'for' : 'while';
    const close = kind === 'for' ? 'next' : 'wend';
    let depth = 0;
    for (let j = index + 1; j < b.tags.length; j++) {
      const t = b.tags[j]?.k;
      if (t === open) depth++;
      else if (t === close) {
        if (depth === 0) {
          target.v = j + 1;
          break;
        }
        depth--;
      }
    }
  }
}

// ---------------------------------------------------------------- variables

export function varAccess(ref: VarRef, b: Builder): VarAccess {
  const fixed = ref.suffix ? TYPE_OF_SUFFIX[ref.suffix]! : null;
  const name = ref.name;
  const type = fixed ? () => fixed : (vm: Vm) => vm.defTypes.typeOf(name);
  const fixedKey = fixed ? name + ref.suffix : null;
  const key = fixedKey !== null ? () => fixedKey : (vm: Vm) => name + SUFFIX_OF[vm.defTypes.typeOf(name)];

  const ns = b.ctx.namespaces.find(([prefix]) => name.startsWith(prefix));
  if (ns) {
    const [, handler] = ns;
    const full = name + ref.suffix;
    if (ref.indexes) {
      const reject = () => {
        throw new BasicError(ErrorCode.TypeMismatch); // namespace variables are scalars only
      };
      return { get: reject, set: reject, key, type };
    }
    return {
      get: (vm) => vm.nsGet(handler, full, type(vm)),
      set: (vm, v) => vm.nsSet(handler, full, v),
      key: () => full,
      type,
    };
  }

  if (ref.indexes) {
    const idx = ref.indexes.map((e) => expr(e, b));
    const dims = idx.length;
    const indexes = (vm: Vm) => idx.map((f) => toInt(f(vm)));
    return {
      get: (vm) => vm.array(key(vm), type(vm), dims).get(indexes(vm)),
      set: (vm, v) => vm.array(key(vm), type(vm), dims).set(indexes(vm), v),
      key,
      type,
    };
  }

  if (fixedKey !== null) {
    const t = fixed!;
    const empty = defaultValue(t);
    return {
      get: (vm) => vm.vars.getScalar(fixedKey) ?? empty,
      set: (vm, v) => vm.vars.setScalar(fixedKey, convertTo(v, t)),
      key,
      type,
    };
  }
  return {
    get: (vm) => vm.vars.getScalar(key(vm)) ?? defaultValue(type(vm)),
    set: (vm, v) => vm.vars.setScalar(key(vm), convertTo(v, type(vm))),
    key,
    type,
  };
}

// ---------------------------------------------------------------- expressions

const ARITH = new Set(['^', '*', '/', '\\', 'MOD', '+', '-']);
const REL = new Set(['=', '<>', '<', '>', '<=', '>=']);

export function expr(e: Expr, b: Builder): Ev {
  switch (e.k) {
    case 'num': {
      const v = e.value;
      return () => v;
    }
    case 'str': {
      if (e.value.length > 255) return throwing(ErrorCode.StringTooLong);
      const v = str(e.value);
      return () => v;
    }
    case 'var':
      return varAccess(e.ref, b).get;
    case 'unary': {
      const a = expr(e.arg, b);
      if (e.op === '-') return (vm) => negate(a(vm));
      if (e.op === 'NOT') return (vm) => not(a(vm));
      return (vm) => asNum(a(vm));
    }
    case 'binary': {
      const l = expr(e.left, b);
      const r = expr(e.right, b);
      const op = e.op;
      if (ARITH.has(op)) return (vm) => arith(op as ArithOp, l(vm), r(vm));
      if (REL.has(op)) return (vm) => compare(op as RelOp, l(vm), r(vm));
      return (vm) => logic(op as LogicOp, l(vm), r(vm));
    }
    case 'fn': {
      const args = e.args.map((a) => expr(a, b));
      const { name, suffix } = e;
      const fixed = suffix ? TYPE_OF_SUFFIX[suffix]! : null;
      return (vm) => {
        const t = fixed ?? vm.defTypes.typeOf(name);
        return vm.callFn(name + SUFFIX_OF[t], args.map((a) => a(vm)));
      };
    }
    case 'call':
      return call(e.name, e.args, b);
  }
}

function call(name: string, rawArgs: readonly (Expr | null)[], b: Builder): Ev {
  const args = rawArgs.map((a) => (a ? expr(a, b) : throwing(ErrorCode.MissingOperand)));
  const ext = b.ctx.extensions.get(name);
  if (ext && ext.kind === 'function') {
    return (vm) => {
      const r = ext.run({ resumed: vm.resumed }, args.map((a) => a(vm)));
      if (!r || !('t' in r)) throw new BasicError(ErrorCode.IllegalFunctionCall);
      return r;
    };
  }
  const builtin = BUILTINS.get(name);
  if (!builtin) return throwing(ErrorCode.AdvancedFeature);
  if (args.length < builtin.min || args.length > builtin.max) return throwing(ErrorCode.SyntaxError);
  const fn = builtin.fn;
  switch (args.length) {
    case 0:
      return (vm) => fn(vm, []);
    case 1: {
      const [a] = args as [Ev];
      return (vm) => fn(vm, [a(vm)]);
    }
    default:
      return (vm) => fn(vm, args.map((a) => a(vm)));
  }
}

export const truthy = (v: Value): boolean => asNum(v).n !== 0;
