/**
 * DRAW string interpreter: U D L R E F G H, M, B and N prefixes, A, TA, C, S and P.
 * "X" and "=var;" forms need VARPTR$ and raise Advanced Feature.
 */
import { BasicError, ErrorCode } from '../errors';
import type { GraphicsScreen } from './graphics';

export interface DrawState {
  color: number | null;
  /** S: scale in quarter units (4 = 1:1). */
  scale: number;
  /** Rotation in degrees, counter-clockwise (A n = n * 90, TA n). */
  angle: number;
}

export const newDrawState = (): DrawState => ({ color: null, scale: 4, angle: 0 });

const fail = (code: number = ErrorCode.IllegalFunctionCall): never => {
  throw new BasicError(code);
};

const DIRS: Readonly<Record<string, readonly [number, number]>> = {
  U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0], E: [1, -1], F: [1, 1], G: [-1, 1], H: [-1, -1],
};

export function runDraw(g: GraphicsScreen, st: DrawState, text: string, defaultColor: number): void {
  const s = text.toUpperCase();
  let i = 0;
  const skipSpace = () => {
    while (s[i] === ' ' || s[i] === ';') i++;
  };
  const number = (signed: boolean): number | null => {
    skipSpace();
    if (s[i] === '=') fail(ErrorCode.AdvancedFeature);
    let j = i;
    if (signed && (s[j] === '+' || s[j] === '-')) j++;
    while (j < s.length && s[j]! >= '0' && s[j]! <= '9') j++;
    const t = s.slice(i, j);
    if (t === '' || t === '+' || t === '-') return null;
    i = j;
    return Number(t);
  };

  while (i < s.length) {
    skipSpace();
    if (i >= s.length) break;
    let blank = false;
    let back = false;
    for (;;) {
      if (s[i] === 'B') blank = true;
      else if (s[i] === 'N') back = true;
      else break;
      i++;
      skipSpace();
    }
    const cmd = s[i++];
    if (cmd === undefined) break;
    const color = st.color ?? defaultColor;
    const startX = g.lastX;
    const startY = g.lastY;

    const moveBy = (dx: number, dy: number) => {
      const k = st.scale / 4;
      const rad = (st.angle * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const rx = (dx * cos + dy * sin) * k;
      const ry = (-dx * sin + dy * cos) * k;
      moveTo(Math.round(g.lastX + rx), Math.round(g.lastY + ry));
    };
    const moveTo = (x: number, y: number) => {
      if (!blank) g.line(g.lastX, g.lastY, x, y, color);
      g.lastX = x;
      g.lastY = y;
      if (back) {
        g.lastX = startX;
        g.lastY = startY;
      }
    };

    const dir = cmd ? DIRS[cmd] : undefined;
    if (dir) {
      const n = number(false) ?? 1;
      moveBy(dir[0] * n, dir[1] * n);
      continue;
    }
    switch (cmd) {
      case 'M': {
        skipSpace();
        const relative = s[i] === '+' || s[i] === '-';
        const x = number(true) ?? fail();
        skipSpace();
        if (s[i] !== ',') fail();
        i++;
        const y = number(true) ?? fail();
        if (relative) moveBy(x, y);
        else moveTo(x, y);
        break;
      }
      case 'C': {
        const c = number(false) ?? fail();
        if (c > 255) fail();
        st.color = c & g.maxColor;
        break;
      }
      case 'S': {
        const n = number(false) ?? fail();
        if (n > 255) fail();
        st.scale = n === 0 ? 4 : n;
        break;
      }
      case 'A': {
        const n = number(false) ?? fail();
        if (n > 3) fail();
        st.angle = n * 90;
        break;
      }
      case 'T': {
        if (s[i] !== 'A') fail();
        i++;
        const n = number(true) ?? fail();
        if (n < -360 || n > 360) fail();
        st.angle = n;
        break;
      }
      case 'P': {
        const paint = number(false) ?? fail();
        skipSpace();
        if (s[i] !== ',') fail();
        i++;
        const border = number(false) ?? fail();
        g.paint(g.lastX, g.lastY, paint & g.maxColor, border & g.maxColor);
        break;
      }
      case 'X':
        fail(ErrorCode.AdvancedFeature);
        break;
      default:
        fail();
    }
  }
}
