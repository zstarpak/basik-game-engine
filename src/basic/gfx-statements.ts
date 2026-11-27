/** Code generation for graphics statements: PSET, PRESET, LINE, CIRCLE, PAINT and DRAW. */
import type { Coord, Stmt, VarRef } from './ast';
import { expr, varAccess, type Builder, type Ev } from './compiler';
import { BasicError, ErrorCode } from './errors';
import { runDraw } from './screen/draw-string';
import type { GraphicsScreen } from './screen/graphics';
import { asNum, toInt, type Value } from './values';
import type { Vm } from './vm';

const fail = (code: number = ErrorCode.IllegalFunctionCall): never => {
  throw new BasicError(code);
};

/** The graphics screen, or Illegal function call in SCREEN 0. */
export function graphics(vm: Vm): GraphicsScreen {
  return vm.out.gfx ?? fail();
}

/** Default drawing colour: COLOR foreground in 16-colour modes, else the highest attribute. */
export function defaultColor(vm: Vm, g: GraphicsScreen): number {
  return g.mode.colors === 16 ? vm.out.fg & 15 : g.maxColor;
}

function colorArg(v: Value, g: GraphicsScreen): number {
  const c = toInt(v);
  if (c < 0 || c > 255) fail();
  return c & g.maxColor;
}

type CoordEv = { step: boolean; x: Ev; y: Ev };
const coordEv = (c: Coord, b: Builder): CoordEv => ({ step: c.step, x: expr(c.x, b), y: expr(c.y, b) });

type Point = { x: number; y: number };

/**
 * Resolve a coordinate in world units (WINDOW) or pixels; STEP is relative to `base`
 * (the last point by default). Without WINDOW, coordinates are rounded integers.
 */
function worldAt(vm: Vm, c: CoordEv, g: GraphicsScreen, base: Point = { x: g.worldX, y: g.worldY }): Point {
  const raw = (e: Ev) => (g.window ? asNum(e(vm)).n : toInt(e(vm)));
  const x = raw(c.x);
  const y = raw(c.y);
  return c.step ? { x: base.x + x, y: base.y + y } : { x, y };
}

/** Physical pixel corners of a VIEW/WINDOW/GET rectangle given as two coordinates. */
function rect(vm: Vm, from: CoordEv, to: CoordEv): [number, number, number, number] {
  const n = (e: Ev) => toInt(e(vm));
  const x0 = n(from.x);
  const y0 = n(from.y);
  return [x0, y0, n(to.x) + (to.step ? x0 : 0), n(to.y) + (to.step ? y0 : 0)];
}

/** The array a graphics GET/PUT names; images are kept beside the array, sized like GW-BASIC's. */
function imageArray(ref: VarRef, b: Builder) {
  const acc = varAccess({ ...ref, indexes: undefined }, b);
  return (vm: Vm) => {
    const type = acc.type(vm);
    if (type === 'str') fail(ErrorCode.TypeMismatch);
    const key = acc.key(vm);
    const array = vm.vars.getArray(key) ?? vm.array(key, type, 1);
    const bytes = array.size * (type === 'int' ? 2 : type === 'sng' ? 4 : 8);
    return { key, bytes };
  };
}

export function compileGraphics(s: Stmt, b: Builder): boolean {
  switch (s.k) {
    case 'pset': {
      const pos = coordEv(s.at, b);
      const color = s.color ? expr(s.color, b) : null;
      const reset = s.reset;
      b.emit((vm) => {
        const g = graphics(vm);
        const w = worldAt(vm, pos, g);
        const p = g.toPhysical(w.x, w.y);
        const c = color ? colorArg(color(vm), g) : reset ? 0 : defaultColor(vm, g);
        g.plot(p.x, p.y, c);
        g.setLast(w.x, w.y);
      });
      return true;
    }

    case 'line': {
      const from = s.from ? coordEv(s.from, b) : null;
      const to = coordEv(s.to, b);
      const color = s.color ? expr(s.color, b) : null;
      const style = s.style ? expr(s.style, b) : null;
      const box = s.box;
      b.emit((vm) => {
        const g = graphics(vm);
        const w0 = from ? worldAt(vm, from, g) : { x: g.worldX, y: g.worldY };
        const w1 = worldAt(vm, to, g, w0);
        const p0 = g.toPhysical(w0.x, w0.y);
        const p1 = g.toPhysical(w1.x, w1.y);
        const c = color ? colorArg(color(vm), g) : defaultColor(vm, g);
        const mask = style ? toInt(style(vm)) & 0xffff : 0xffff;
        if (box) g.box(p0.x, p0.y, p1.x, p1.y, c, box === 'BF', mask);
        else g.line(p0.x, p0.y, p1.x, p1.y, c, mask);
        g.setLast(w1.x, w1.y);
      });
      return true;
    }

    case 'circle': {
      const pos = coordEv(s.at, b);
      const radius = expr(s.radius, b);
      const [color, start, end, aspect] = [0, 1, 2, 3].map((i) => {
        const a = s.rest[i];
        return a ? expr(a, b) : null;
      });
      b.emit((vm) => {
        const g = graphics(vm);
        const w = worldAt(vm, pos, g);
        const p = g.toPhysical(w.x, w.y);
        const r = asNum(radius(vm)).n * g.worldScaleX;
        const c = color ? colorArg(color(vm), g) : defaultColor(vm, g);
        const angle = (e: Ev | null) => {
          if (!e) return null;
          const a = asNum(e(vm)).n;
          if (a < -2 * Math.PI - 1e-6 || a > 2 * Math.PI + 1e-6) fail();
          return a;
        };
        const ratio = aspect ? asNum(aspect(vm)).n : g.mode.aspect;
        if (ratio <= 0) fail();
        g.circle(p.x, p.y, Math.abs(r), c, angle(start ?? null), angle(end ?? null), ratio);
        g.setLast(w.x, w.y);
      });
      return true;
    }

    case 'paint': {
      const pos = coordEv(s.at, b);
      const paint = s.rest[0] ? expr(s.rest[0], b) : null;
      const border = s.rest[1] ? expr(s.rest[1], b) : null;
      b.emit((vm) => {
        const g = graphics(vm);
        const w = worldAt(vm, pos, g);
        const p = g.toPhysical(w.x, w.y);
        const pv = paint ? paint(vm) : null;
        if (pv?.t === 'str') fail(ErrorCode.AdvancedFeature); // tile patterns: not built
        const c = pv ? colorArg(pv, g) : defaultColor(vm, g);
        const edge = border ? colorArg(border(vm), g) : c;
        g.paint(p.x, p.y, c, edge);
        g.setLast(w.x, w.y);
      });
      return true;
    }

    case 'view': {
      const from = s.from ? coordEv(s.from, b) : null;
      const to = s.to ? coordEv(s.to, b) : null;
      const fill = s.fill ? expr(s.fill, b) : null;
      const border = s.border ? expr(s.border, b) : null;
      const absolute = s.screen;
      b.emit((vm) => {
        const g = graphics(vm);
        if (!from || !to) return g.setView(null);
        const [xa, ya, xb, yb] = rect(vm, from, to);
        const v = { x0: Math.min(xa, xb), y0: Math.min(ya, yb), x1: Math.max(xa, xb), y1: Math.max(ya, yb), absolute };
        if (v.x0 < 0 || v.y0 < 0 || v.x1 >= g.width || v.y1 >= g.height) fail();
        g.setView(null);
        if (border) g.box(v.x0 - 1, v.y0 - 1, v.x1 + 1, v.y1 + 1, colorArg(border(vm), g), false);
        if (fill) g.box(v.x0, v.y0, v.x1, v.y1, colorArg(fill(vm), g), true);
        g.setView(v);
      });
      return true;
    }

    case 'window': {
      const from = s.from ? coordEv(s.from, b) : null;
      const to = s.to ? coordEv(s.to, b) : null;
      const screen = s.screen;
      b.emit((vm) => {
        const g = graphics(vm);
        if (!from || !to) return g.setWindow(null);
        const n = (e: Ev) => asNum(e(vm)).n;
        const [xa, ya, xb, yb] = [n(from.x), n(from.y), n(to.x), n(to.y)];
        if (xa === xb || ya === yb) fail();
        g.setWindow({ x0: Math.min(xa, xb), y0: Math.min(ya, yb), x1: Math.max(xa, xb), y1: Math.max(ya, yb), screen });
      });
      return true;
    }

    case 'palette': {
      const attr = s.attr ? expr(s.attr, b) : null;
      const color = s.color ? expr(s.color, b) : null;
      b.emit((vm) => {
        const g = graphics(vm);
        if (!attr || !color) return g.resetPalette();
        if (!g.setPalette(toInt(attr(vm)), toInt(color(vm)))) fail();
      });
      return true;
    }

    case 'gget': {
      const from = coordEv(s.from, b);
      const to = coordEv(s.to, b);
      const array = imageArray(s.array, b);
      b.emit((vm) => {
        const g = graphics(vm);
        const w0 = worldAt(vm, from, g);
        const w1 = worldAt(vm, to, g, w0);
        const p0 = g.toPhysical(w0.x, w0.y);
        const p1 = g.toPhysical(w1.x, w1.y);
        const img = g.getImage(p0.x, p0.y, p1.x, p1.y) ?? fail();
        const target = array(vm);
        if (target.bytes < g.imageBytes(img.w, img.h)) fail();
        vm.images.set(target.key, img);
      });
      return true;
    }

    case 'gput': {
      const pos = coordEv(s.at, b);
      const array = imageArray(s.array, b);
      const action = s.action;
      b.emit((vm) => {
        const g = graphics(vm);
        const w = worldAt(vm, pos, g);
        const p = g.toPhysical(w.x, w.y);
        const img = vm.images.get(array(vm).key) ?? fail();
        if (!g.putImage(p.x, p.y, img, action)) fail();
        g.setLast(w.x, w.y);
      });
      return true;
    }

    case 'cmd':
      if (s.name !== 'DRAW') return false;
      {
        const arg = s.args[0] ? expr(s.args[0], b) : null;
        b.emit((vm) => {
          if (!arg) fail(ErrorCode.MissingOperand);
          const g = graphics(vm);
          const v = arg!(vm);
          if (v.t !== 'str') fail(ErrorCode.TypeMismatch);
          runDraw(g, vm.drawState, (v as { s: string }).s, defaultColor(vm, g));
          const world = g.toWorld(g.lastX, g.lastY);
          g.worldX = world.x;
          g.worldY = world.y;
        });
      }
      return true;

    default:
      return false;
  }
}
