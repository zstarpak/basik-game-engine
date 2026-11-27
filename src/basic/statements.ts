/** Statement code generation. Each statement becomes one or more ops. */
import type { PrintItem, Stmt } from './ast';
import { expr, statement, truthy, varAccess, type Builder, type Ev, type VarAccess } from './compiler';
import { BasicError, ErrorCode } from './errors';
import { printNumber, strNumber } from './format';
import { parseWholeNumber, splitInputFields } from './numparse';
import { compileCommand } from './commands';
import { compileGraphics } from './gfx-statements';
import type { Printer } from './files';
import { printUsing } from './print-using';
import { SUFFIX_OF, TYPE_OF_SUFFIX } from './variables';
import { asNum, asStr, convert, str, toInt, type Value } from './values';
import { yieldFor, type Vm } from './vm';

const fail = (code: number): never => {
  throw new BasicError(code);
};

const advanced = (b: Builder) =>
  b.emit(() => {
    throw new BasicError(ErrorCode.AdvancedFeature);
  });

export function compileStatement(s: Stmt, b: Builder): void {
  switch (s.k) {
    case 'rem':
    case 'data':
      return;

    case 'let': {
      const target = varAccess(s.target, b);
      const value = expr(s.expr, b);
      const scalar = !s.target.indexes;
      b.emit((vm) => {
        target.set(vm, value(vm));
        // LET on a FIELD variable unlinks it from the record buffer, as in GW-BASIC.
        if (scalar && vm.fieldBindings.size > 0) vm.fieldBindings.delete(target.key(vm));
      });
      return;
    }

    case 'print': {
      const file = s.file ? expr(s.file, b) : null;
      const sink = (vm: Vm): Printer => (file ? vm.files.printer(toInt(file(vm))) : vm.out);
      if (s.using) return compilePrintUsing(expr(s.using, b), s.items, sink, b);
      return compilePrint(s.items, sink, b);
    }

    case 'write': {
      const file = s.file ? expr(s.file, b) : null;
      const exprs = s.exprs.map((e) => expr(e, b));
      b.emit((vm) => {
        const p: Printer = file ? vm.files.printer(toInt(file(vm))) : vm.out;
        const text = exprs
          .map((e) => {
            const v = e(vm);
            return v.t === 'str' ? `"${v.s}"` : strNumber(v).trimStart();
          })
          .join(',');
        p.write(text);
        p.newline();
      });
      return;
    }

    case 'input': {
      const targets = s.targets.map((t) => varAccess(t, b));
      if (s.file) {
        const file = expr(s.file, b);
        b.emit((vm) => {
          const n = toInt(file(vm));
          for (const t of targets) {
            const field = vm.files.readField(n);
            if (t.type(vm) === 'str') t.set(vm, str(field.text.slice(0, 255)));
            else t.set(vm, parseWholeNumber(field.quoted ? '' : field.text) ?? fail(ErrorCode.TypeMismatch));
          }
        });
        return;
      }
      return compileInput(s.prompt ?? '', s.question, s.keepLine, targets, b);
    }

    case 'lineInput': {
      if (s.file) {
        const file = expr(s.file, b);
        const t = varAccess(s.target, b);
        b.emit((vm) => {
          if (t.type(vm) !== 'str') throw new BasicError(ErrorCode.TypeMismatch);
          t.set(vm, str(vm.files.readLine(toInt(file(vm)))));
        });
        return;
      }
      const target = varAccess(s.target, b);
      const prompt = s.prompt ?? '';
      const keepLine = s.keepLine;
      b.emit((vm) => {
        if (target.type(vm) !== 'str') throw new BasicError(ErrorCode.TypeMismatch);
        const line = readLine(vm, prompt);
        if (line === undefined) return yieldFor('input');
        if (!keepLine) vm.out.newline();
        target.set(vm, str(line.slice(0, 255)));
      });
      return;
    }

    case 'if': {
      const cond = expr(s.cond, b);
      const elseAt = { v: -1 };
      b.emit((vm) => {
        if (!truthy(cond(vm))) vm.next = elseAt.v;
      });
      for (const t of s.then) statement(t, b);
      if (s.else) {
        const endAt = { v: -1 };
        b.emit((vm) => {
          vm.next = endAt.v;
        });
        elseAt.v = b.length;
        for (const t of s.else) statement(t, b);
        endAt.v = b.length;
      } else {
        elseAt.v = b.length;
      }
      return;
    }

    case 'goto': {
      const line = s.line;
      b.emit((vm) => vm.jump(line));
      return;
    }

    case 'gosub': {
      const line = s.line;
      b.emit((vm) => vm.gosub(line, vm.op!.nextStmt));
      return;
    }

    case 'on': {
      const sel = expr(s.selector, b);
      const { lines, gosub } = s;
      b.emit((vm) => {
        const k = toInt(sel(vm));
        if (k < 0 || k > 255) throw new BasicError(ErrorCode.IllegalFunctionCall);
        const line = lines[k - 1];
        if (line === undefined) return;
        if (gosub) vm.gosub(line, vm.op!.nextStmt);
        else vm.jump(line);
      });
      return;
    }

    case 'onError': {
      const line = s.line;
      b.emit((vm) => vm.setOnError(line));
      return;
    }

    case 'return': {
      const line = s.line;
      b.emit((vm) => vm.doReturn(line));
      return;
    }

    case 'resume': {
      const { mode, line } = s;
      b.emit((vm) => vm.resume(mode, line));
      return;
    }

    case 'for': {
      const counter = varAccess(s.counter, b);
      const from = expr(s.from, b);
      const to = expr(s.to, b);
      const step = s.step ? expr(s.step, b) : null;
      const skip = b.loop('for');
      b.emit((vm) => {
        const type = counter.type(vm);
        if (type === 'str') throw new BasicError(ErrorCode.TypeMismatch);
        const start = convert(from(vm), type);
        const limit = asNum(convert(to(vm), type)).n;
        const inc = step ? asNum(convert(step(vm), type)).n : 1;
        vm.forStart(counter.key(vm), type, counter.get, counter.set, start, limit, inc, skip.v);
      }, 'for');
      return;
    }

    case 'next': {
      if (s.counters.length === 0) {
        b.emit((vm) => vm.forNext(null), 'next');
        return;
      }
      for (const c of s.counters) {
        const counter = varAccess(c, b);
        b.emit((vm) => vm.forNext(counter.key(vm)), 'next');
      }
      return;
    }

    case 'while': {
      const cond = expr(s.cond, b);
      const skip = b.loop('while');
      b.emit((vm) => vm.whileStart(truthy(cond(vm)), skip.v), 'while');
      return;
    }

    case 'wend':
      b.emit((vm) => vm.wend(), 'wend');
      return;

    default:
      compileDeclaration(s, b);
  }
}

// ---------------------------------------------------------------- PRINT

function compilePrint(items: readonly PrintItem[], sink: (vm: Vm) => Printer, b: Builder): void {
  const parts = items.map((item): ((vm: Vm, p: Printer) => void) => {
    switch (item.k) {
      case 'sep':
        return item.sep === ',' ? (_vm, p) => p.nextZone() : () => {};
      case 'tab': {
        const e = expr(item.expr, b);
        return (vm, p) => p.tab(countArg(e(vm)));
      }
      case 'spc': {
        const e = expr(item.expr, b);
        return (vm, p) => p.spc(countArg(e(vm)));
      }
      case 'expr': {
        const e = expr(item.expr, b);
        return (vm, p) => {
          const v = e(vm);
          if (v.t === 'str') p.write(v.s);
          else p.writeItem(printNumber(v));
        };
      }
    }
  });
  const newline = items.length === 0 || items[items.length - 1]!.k !== 'sep';
  b.emit((vm) => {
    const p = sink(vm);
    // Resume after a yield (e.g. INPUT$ inside PRINT) without printing earlier items again.
    for (let i = (vm.opState as number | undefined) ?? 0; i < parts.length; i++) {
      vm.opState = i;
      parts[i]!(vm, p);
    }
    if (newline) p.newline();
  });
}

function compilePrintUsing(format: Ev, items: readonly PrintItem[], sink: (vm: Vm) => Printer, b: Builder): void {
  const values = items.flatMap((item) => (item.k === 'expr' ? [expr(item.expr, b)] : item.k === 'sep' ? [] : [null]));
  const newline = items.length === 0 || items[items.length - 1]!.k !== 'sep';
  b.emit((vm) => {
    if (values.includes(null)) throw new BasicError(ErrorCode.SyntaxError); // TAB/SPC are not allowed with USING
    const p = sink(vm);
    p.write(printUsing(asStr(format(vm)), values.map((e) => e!(vm))));
    if (newline) p.newline();
  });
}

function countArg(v: Value): number {
  const n = toInt(v);
  if (n < 0 || n > 255) throw new BasicError(ErrorCode.IllegalFunctionCall);
  return n;
}

// ---------------------------------------------------------------- INPUT

interface InputState {
  prompted: boolean;
}

/** Print the prompt once, then take a typed line (echoing it), or undefined to wait. */
function readLine(vm: Vm, prompt: string): string | undefined {
  let st = vm.opState as InputState | undefined;
  if (!st) {
    st = { prompted: false };
    vm.opState = st;
  }
  if (!st.prompted) {
    vm.out.write(prompt);
    st.prompted = true;
  }
  const line = vm.lines.shift();
  if (line === undefined) return undefined;
  if (vm.echoInput) vm.out.write(line);
  return line;
}

function redo(vm: Vm): void {
  vm.out.write('?Redo from start');
  vm.out.newline();
  (vm.opState as InputState).prompted = false;
}

export function compileInput(prompt: string, question: boolean, keepLine: boolean, targets: VarAccess[], b: Builder): void {
  const promptText = prompt + (question ? '? ' : '');
  b.emit((vm) => {
    for (;;) {
      const line = readLine(vm, promptText);
      if (line === undefined) return yieldFor('input');
      if (!keepLine) vm.out.newline();
      const values = parseInputValues(vm, line, targets);
      if (values) {
        targets.forEach((t, i) => t.set(vm, values[i]!));
        return;
      }
      redo(vm); // then try the next typed line, if there is one
    }
  });
}

/** Values for each INPUT target, or null when the line has to be typed again. */
function parseInputValues(vm: Vm, line: string, targets: VarAccess[]): Value[] | null {
  const fields = splitInputFields(line);
  if (fields.length !== targets.length) return null;
  const values: Value[] = [];
  for (let i = 0; i < targets.length; i++) {
    const field = fields[i]!;
    const type = targets[i]!.type(vm);
    if (type === 'str') {
      values.push(str(field.text.slice(0, 255)));
      continue;
    }
    const n = field.quoted ? null : parseWholeNumber(field.text);
    if (!n) return null;
    try {
      values.push(convert(n, type));
    } catch {
      return null;
    }
  }
  return values;
}

// ---------------------------------------------------------------- declarations and data

function compileDeclaration(s: Stmt, b: Builder): void {
  if (compileGraphics(s, b)) return;
  switch (s.k) {
    case 'read': {
      const targets = s.targets.map((t) => varAccess(t, b));
      b.emit((vm) => {
        for (const t of targets) {
          const { item } = vm.readData();
          const type = t.type(vm);
          if (type === 'str') {
            t.set(vm, str(item.text));
            continue;
          }
          const n = item.quoted ? null : parseWholeNumber(item.text);
          if (!n) throw new BasicError(ErrorCode.SyntaxError);
          t.set(vm, n);
        }
      });
      return;
    }

    case 'restore': {
      const line = s.line;
      b.emit((vm) => vm.restore(line));
      return;
    }

    case 'dim': {
      const arrays = s.arrays.map((ref) => {
        const acc = varAccess({ ...ref, indexes: undefined }, b);
        const bounds = ref.indexes!.map((e) => expr(e, b));
        return { acc, bounds };
      });
      b.emit((vm) => {
        for (const { acc, bounds } of arrays) vm.dim(acc.key(vm), acc.type(vm), bounds.map((e) => toInt(e(vm))));
      });
      return;
    }

    case 'erase': {
      const keys = s.names.map((ref) => varAccess(ref, b));
      b.emit((vm) => {
        for (const k of keys) vm.erase(k.key(vm));
      });
      return;
    }

    case 'optionBase': {
      const base = s.base;
      b.emit((vm) => vm.setOptionBase(base));
      return;
    }

    case 'defType': {
      const { type, ranges } = s;
      b.emit((vm) => {
        for (const [from, to] of ranges) vm.defTypes.set(type, from, to);
      });
      return;
    }

    case 'defFn': {
      if (b.direct) {
        b.emit(() => {
          throw new BasicError(ErrorCode.IllegalDirect);
        });
        return;
      }
      const { name, suffix } = s;
      const params = s.params.map((p) => varAccess(p, b));
      const body = expr(s.body, b);
      b.emit((vm) => {
        const type = suffix ? TYPE_OF_SUFFIX[suffix]! : vm.defTypes.typeOf(name);
        vm.functions.set(name + SUFFIX_OF[type], {
          type,
          params: params.map((p) => ({ key: p.key(vm), type: p.type(vm) })),
          body,
        });
      });
      return;
    }

    case 'swap': {
      const a = varAccess(s.a, b);
      const c = varAccess(s.b, b);
      b.emit((vm) => {
        if (a.type(vm) !== c.type(vm)) throw new BasicError(ErrorCode.TypeMismatch);
        const va = a.get(vm);
        const vc = c.get(vm);
        a.set(vm, vc);
        c.set(vm, va);
      });
      return;
    }

    case 'midAssign': {
      const target = varAccess(s.target, b);
      const start = expr(s.start, b);
      const length = s.length ? expr(s.length, b) : null;
      const value = expr(s.expr, b);
      b.emit((vm) => {
        const t = asStr(target.get(vm));
        const from = toInt(start(vm));
        if (from < 1 || from > 255 || from > t.length) throw new BasicError(ErrorCode.IllegalFunctionCall);
        const len = length ? toInt(length(vm)) : 255;
        if (len < 0 || len > 255) throw new BasicError(ErrorCode.IllegalFunctionCall);
        const repl = asStr(value(vm));
        const n = Math.min(len, repl.length, t.length - from + 1);
        target.set(vm, str(t.slice(0, from - 1) + repl.slice(0, n) + t.slice(from - 1 + n)));
      });
      return;
    }

    case 'open': {
      const mode = typeof s.mode === 'string' ? s.mode : expr(s.mode, b);
      const file = expr(s.file, b);
      const num = expr(s.num, b);
      const reclen = s.reclen ? expr(s.reclen, b) : null;
      b.emit((vm) => {
        const m = typeof mode === 'string' ? mode : asStr(mode(vm));
        vm.files.openFile(m, toInt(num(vm)), asStr(file(vm)), reclen ? toInt(reclen(vm)) : 128);
      });
      return;
    }

    case 'field': {
      const file = expr(s.file, b);
      const fields = s.fields.map((f) => ({ width: expr(f.width, b), target: varAccess(f.target, b) }));
      b.emit((vm) => {
        const n = toInt(file(vm));
        const widths = fields.map((f) => toInt(f.width(vm)));
        const offsets = vm.files.field(n, widths);
        fields.forEach((f, i) => {
          if (f.target.type(vm) !== 'str') throw new BasicError(ErrorCode.TypeMismatch);
          const binding = { file: n, offset: offsets[i]!, width: widths[i]! };
          vm.fieldBindings.set(f.target.key(vm), binding);
          f.target.set(vm, str(vm.files.fieldText(n, binding.offset, binding.width)));
        });
      });
      return;
    }

    case 'lset': {
      const target = varAccess(s.target, b);
      const value = expr(s.expr, b);
      const right = s.right;
      b.emit((vm) => {
        const text = asStr(value(vm));
        const binding = vm.fieldBindings.get(target.key(vm));
        if (!binding) {
          // Not a FIELD variable: justify within the variable's current length.
          const len = asStr(target.get(vm)).length;
          target.set(vm, str(right ? text.slice(0, len).padStart(len) : text.slice(0, len).padEnd(len)));
          return;
        }
        target.set(vm, str(vm.files.setField(binding.file, binding.offset, binding.width, text, right)));
      });
      return;
    }

    case 'record': {
      const file = expr(s.file, b);
      const record = s.record ? expr(s.record, b) : null;
      const put = s.put;
      b.emit((vm) => {
        const n = toInt(file(vm));
        const rec = record ? asNum(record(vm)).n : null;
        if (put) {
          vm.files.putRecord(n, rec === null ? null : Math.round(rec));
          return;
        }
        vm.files.getRecord(n, rec === null ? null : Math.round(rec));
        for (const [key, f] of vm.fieldBindings) {
          if (f.file === n) vm.vars.setScalar(key, str(vm.files.fieldText(n, f.offset, f.width)));
        }
      });
      return;
    }

    case 'name': {
      const from = expr(s.from, b);
      const to = expr(s.to, b);
      b.emit((vm) => vm.files.rename(asStr(from(vm)), asStr(to(vm))));
      return;
    }

    case 'onTrap': {
      const { source, line } = s;
      const arg = expr(s.arg, b);
      b.emit((vm) => vm.setTrapLine(source, asNum(arg(vm)).n, line));
      return;
    }

    case 'trapState': {
      const { source, state } = s;
      const arg = s.arg ? expr(s.arg, b) : null;
      const st = state === 'ON' ? 'on' : state === 'OFF' ? 'off' : 'stop';
      b.emit((vm) => vm.setTrapState(source, arg ? toInt(arg(vm)) : null, st));
      return;
    }

    case 'syntaxError': {
      const code = s.code;
      b.emit(() => {
        throw new BasicError(code);
      });
      return;
    }

    case 'advanced':
      advanced(b);
      return;

    default:
      compileCommand(s, b);
  }
}

export type { Ev };
