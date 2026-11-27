/** GW-BASIC built-in functions. Transcendental functions return single precision, as GW-BASIC does without /D. */
import { BasicError, ErrorCode } from './errors';
import { strNumber } from './format';
import { cvd, cvi, cvs, mkd, mki, mks } from './mbf';
import { parseNumberPrefix } from './numparse';
import {
  asNum, asStr, cintNumber, dbl, int, sng, str, toInt, type NumValue, type Value,
} from './values';
import { YieldRequest, type Vm } from './vm';

export interface Builtin {
  readonly min: number;
  readonly max: number;
  readonly fn: (vm: Vm, args: readonly Value[]) => Value;
}

const fail = (code: number = ErrorCode.IllegalFunctionCall): never => {
  throw new BasicError(code);
};

/** Integer argument in [lo, hi], else Illegal function call. */
function intArg(v: Value, lo: number, hi: number): number {
  const n = toInt(v);
  if (n < lo || n > hi) fail();
  return n;
}

/** Byte-sized count such as LEFT$(s, n): rounds, then 0..255. Large values are Illegal function call, not Overflow. */
function countArg(v: Value, lo = 0): number {
  const x = asNum(v).n;
  if (!(x >= lo - 0.5 && x < 255.5)) fail();
  return cintNumber(x);
}

/** Integer-or-single result for whole numbers, e.g. ERL 65535 or FRE. */
function whole(n: number): NumValue {
  return n >= -32768 && n <= 32767 ? int(n) : sng(n);
}

function keepType(v: NumValue, f: (n: number) => number): NumValue {
  const n = f(v.n);
  if (v.t === 'int') return whole(n);
  return v.t === 'sng' ? sng(n) : dbl(n);
}

const single = (f: (n: number) => number): Builtin['fn'] => (_vm, [x]) => sng(f(asNum(x!).n));

function radix(v: Value, base: number): string {
  const n = Math.trunc(asNum(v).n + (asNum(v).n >= 0 ? 0.5 : -0.5));
  if (n < -32768 || n > 65535) fail(ErrorCode.Overflow);
  return (n < 0 ? n + 65536 : n).toString(base).toUpperCase();
}

const pad2 = (n: number) => String(n).padStart(2, '0');

const B = (min: number, max: number, fn: Builtin['fn']): Builtin => ({ min, max, fn });

export const BUILTINS: ReadonlyMap<string, Builtin> = new Map<string, Builtin>([
  // Numeric
  ['ABS', B(1, 1, (_vm, [x]) => keepType(asNum(x!), Math.abs))],
  ['ATN', B(1, 1, single(Math.atan))],
  ['CDBL', B(1, 1, (_vm, [x]) => dbl(asNum(x!).n))],
  ['CINT', B(1, 1, (_vm, [x]) => int(cintNumber(asNum(x!).n)))],
  ['COS', B(1, 1, single(Math.cos))],
  ['CSNG', B(1, 1, (_vm, [x]) => sng(asNum(x!).n))],
  [
    'EXP',
    B(1, 1, (_vm, [x]) => sng(Math.exp(asNum(x!).n))),
  ],
  ['FIX', B(1, 1, (_vm, [x]) => keepType(asNum(x!), Math.trunc))],
  ['INT', B(1, 1, (_vm, [x]) => keepType(asNum(x!), Math.floor))],
  [
    'LOG',
    B(1, 1, (_vm, [x]) => {
      const n = asNum(x!).n;
      if (n <= 0) fail();
      return sng(Math.log(n));
    }),
  ],
  [
    'RND',
    B(0, 1, (vm, [x]) => {
      if (x === undefined) return sng(vm.rng.next());
      const n = asNum(x).n;
      if (n === 0) return sng(vm.rng.last());
      if (n < 0) vm.rng.reseedFromNumber(n);
      return sng(vm.rng.next());
    }),
  ],
  ['SGN', B(1, 1, (_vm, [x]) => int(Math.sign(asNum(x!).n)))],
  ['SIN', B(1, 1, single(Math.sin))],
  [
    'SQR',
    B(1, 1, (_vm, [x]) => {
      const n = asNum(x!).n;
      if (n < 0) fail();
      return sng(Math.sqrt(n));
    }),
  ],
  ['TAN', B(1, 1, single(Math.tan))],

  // Strings
  [
    'ASC',
    B(1, 1, (_vm, [s]) => {
      const t = asStr(s!);
      if (t.length === 0) fail();
      return int(t.charCodeAt(0));
    }),
  ],
  ['CHR$', B(1, 1, (_vm, [n]) => str(String.fromCharCode(intArg(n!, 0, 255))))],
  ['HEX$', B(1, 1, (_vm, [n]) => str(radix(n!, 16)))],
  ['OCT$', B(1, 1, (_vm, [n]) => str(radix(n!, 8)))],
  [
    'INSTR',
    B(2, 3, (_vm, args) => {
      const [startV, sV, tV] = args.length === 3 ? args : [int(1), args[0], args[1]];
      const start = countArg(startV!, 1);
      const s = asStr(sV!);
      const t = asStr(tV!);
      if (start > s.length) return int(0);
      if (t.length === 0) return int(start);
      return int(s.indexOf(t, start - 1) + 1);
    }),
  ],
  ['LEFT$', B(2, 2, (_vm, [s, n]) => str(asStr(s!).slice(0, countArg(n!))))],
  ['LEN', B(1, 1, (_vm, [s]) => int(asStr(s!).length))],
  [
    'MID$',
    B(2, 3, (_vm, [s, start, len]) => {
      const t = asStr(s!);
      const from = countArg(start!, 1);
      const count = len === undefined ? 255 : countArg(len);
      return str(t.slice(from - 1, from - 1 + count));
    }),
  ],
  [
    'RIGHT$',
    B(2, 2, (_vm, [s, n]) => {
      const t = asStr(s!);
      const k = countArg(n!);
      return str(k === 0 ? '' : t.slice(-k));
    }),
  ],
  ['SPACE$', B(1, 1, (_vm, [n]) => str(' '.repeat(countArg(n!))))],
  ['STR$', B(1, 1, (_vm, [n]) => str(strNumber(asNum(n!))))],
  [
    'STRING$',
    B(2, 2, (_vm, [n, c]) => {
      const count = countArg(n!);
      const ch = c!.t === 'str' ? c!.s[0] ?? fail() : String.fromCharCode(intArg(c!, 0, 255));
      return str(ch.repeat(count));
    }),
  ],
  [
    'VAL',
    B(1, 1, (_vm, [s]) => {
      const p = parseNumberPrefix(asStr(s!));
      if (!p) return int(0);
      if (!Number.isFinite(p.value.n)) fail(ErrorCode.Overflow);
      return p.value;
    }),
  ],

  // System
  ['ERR', B(0, 0, (vm) => int(vm.err))],
  ['ERL', B(0, 0, (vm) => whole(vm.erl))],
  ['FRE', B(0, 1, () => whole(60300))],
  ['POS', B(1, 1, (vm) => int(vm.out.col + 1))],
  ['CSRLIN', B(0, 0, (vm) => int(vm.out.row))],
  [
    'TIMER',
    B(0, 0, (vm) => {
      const d = vm.clock.now();
      return sng(d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000);
    }),
  ],
  [
    'DATE$',
    B(0, 0, (vm) => {
      const d = vm.clock.now();
      return str(`${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}-${d.getFullYear()}`);
    }),
  ],
  [
    'TIME$',
    B(0, 0, (vm) => {
      const d = vm.clock.now();
      return str(`${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`);
    }),
  ],
  [
    'POINT',
    B(1, 2, (vm, args) => {
      const g = vm.out.gfx ?? fail();
      if (args.length === 1) {
        // 0/1: last point in pixels; 2/3: last point in WINDOW coordinates.
        const n = intArg(args[0]!, 0, 3);
        if (n < 2) return int(n === 0 ? g.lastX : g.lastY);
        return sng(n === 2 ? g.worldX : g.worldY);
      }
      const coord = (v: Value) => (g.window ? asNum(v).n : toInt(v));
      const p = g.toPhysical(coord(args[0]!), coord(args[1]!));
      return int(g.point(p.x, p.y));
    }),
  ],
  [
    'PMAP',
    B(2, 2, (vm, [c, n]) => {
      const g = vm.out.gfx ?? fail();
      const v = asNum(c!).n;
      switch (intArg(n!, 0, 3)) {
        case 0:
          return whole(g.toPhysical(v, g.worldY).x);
        case 1:
          return whole(g.toPhysical(g.worldX, v).y);
        case 2:
          return sng(g.toWorld(v, g.lastY).x);
        default:
          return sng(g.toWorld(g.lastX, v).y);
      }
    }),
  ],
  [
    'SCREEN',
    B(2, 3, (vm, [row, col, z]) => {
      const r = intArg(row!, 1, 25);
      const c = intArg(col!, 1, vm.out.width);
      const cell = vm.out.cells[(r - 1) * vm.out.width + (c - 1)] ?? 32;
      return int(z !== undefined && toInt(z) !== 0 ? cell >> 8 : cell & 0xff);
    }),
  ],
  ['MKI$', B(1, 1, (_vm, [n]) => str(mki(toInt(n!))))],
  ['MKS$', B(1, 1, (_vm, [n]) => str(mks(Math.fround(asNum(n!).n))))],
  ['MKD$', B(1, 1, (_vm, [n]) => str(mkd(asNum(n!).n)))],
  ['CVI', B(1, 1, (_vm, [s]) => int(cvi(asStr(s!))))],
  ['CVS', B(1, 1, (_vm, [s]) => sng(cvs(asStr(s!))))],
  ['CVD', B(1, 1, (_vm, [s]) => dbl(cvd(asStr(s!))))],
  ['EOF', B(1, 1, (vm, [n]) => int(vm.files.eof(toInt(n!)) ? -1 : 0))],
  ['LOF', B(1, 1, (vm, [n]) => whole(vm.files.lof(toInt(n!))))],
  ['LOC', B(1, 1, (vm, [n]) => whole(vm.files.loc(toInt(n!))))],
  ['PLAY', B(1, 1, (vm) => int((vm.host.sound?.queuedSeconds() ?? 0) > 0 && vm.playState.background ? 1 : 0))],
  ['INKEY$', B(0, 0, (vm) => str(vm.keys.shift() ?? ''))],
  [
    'INPUT$',
    B(1, 2, (vm, [n, file]) => {
      if (file !== undefined) fail(ErrorCode.AdvancedFeature);
      const count = intArg(n!, 1, 255);
      if (vm.keys.length < count) throw new YieldRequest('key');
      return str(vm.keys.splice(0, count).join(''));
    }),
  ],
]);
