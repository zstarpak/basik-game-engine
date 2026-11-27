/**
 * Indexed-colour graphics screen. Every pixel write goes through `plot`, which clips,
 * so nothing ever draws outside the screen. Changes are collected in a dirty rectangle.
 */
import { FONT8X8 } from './font8x8';
import { CGA_PALETTES, EGA_RGB, type ScreenMode } from './modes';

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** VIEW: the clipping viewport; coordinates are relative to its corner unless `absolute` (VIEW SCREEN). */
export interface Viewport {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly absolute: boolean;
}

/** WINDOW: world coordinates mapped onto the viewport. y grows upwards unless `screen` (WINDOW SCREEN). */
export interface WorldWindow {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly screen: boolean;
}

/** An image captured by graphics GET. */
export interface Image {
  readonly w: number;
  readonly h: number;
  readonly pixels: Uint8Array;
}

export type PutAction = 'PSET' | 'PRESET' | 'AND' | 'OR' | 'XOR';

/** 64-colour EGA palette entry: bits rgbRGB (low bits are 2/3 intensity, high bits 1/3). */
export function ega64(c: number): number {
  const ch = (hi: number, lo: number) => ((c >> hi) & 1) * 0x55 + ((c >> lo) & 1) * 0xaa;
  return (ch(5, 2) << 16) | (ch(4, 1) << 8) | ch(3, 0);
}

export class GraphicsScreen {
  readonly pixels: Uint8Array;
  /** Colour attribute -> 0xRRGGBB. */
  readonly palette: number[];
  /** Last point referenced, in physical pixels (for DRAW and POINT(0/1)). */
  lastX: number;
  lastY: number;
  /** Last point in world coordinates (for STEP, LINE without a start, POINT(2/3)). */
  worldX: number;
  worldY: number;
  view: Viewport | null = null;
  window: WorldWindow | null = null;
  dirty: Rect | null = null;
  version = 0;

  constructor(readonly mode: ScreenMode) {
    this.pixels = new Uint8Array(mode.width * mode.height);
    this.lastX = this.worldX = Math.floor(mode.width / 2);
    this.lastY = this.worldY = Math.floor(mode.height / 2);
    this.palette = this.defaultPalette(1);
    this.markAll();
  }

  /** The clipping rectangle: the viewport, or the whole screen. */
  private clip(): Rect {
    return this.view ?? { x0: 0, y0: 0, x1: this.width - 1, y1: this.height - 1 };
  }

  /** World coordinates to physical pixels (WINDOW, then VIEW offset). */
  toPhysical(x: number, y: number): { x: number; y: number } {
    const v = this.clip();
    const w = this.window;
    if (w) {
      const px = v.x0 + ((x - w.x0) * (v.x1 - v.x0)) / (w.x1 - w.x0);
      const py = w.screen ? v.y0 + ((y - w.y0) * (v.y1 - v.y0)) / (w.y1 - w.y0) : v.y0 + ((w.y1 - y) * (v.y1 - v.y0)) / (w.y1 - w.y0);
      return { x: Math.round(px), y: Math.round(py) };
    }
    if (this.view && !this.view.absolute) return { x: Math.round(v.x0 + x), y: Math.round(v.y0 + y) };
    return { x: Math.round(x), y: Math.round(y) };
  }

  /** Physical pixels to world coordinates (PMAP 2 and 3). */
  toWorld(px: number, py: number): { x: number; y: number } {
    const v = this.clip();
    const w = this.window;
    if (w) {
      const x = w.x0 + ((px - v.x0) * (w.x1 - w.x0)) / (v.x1 - v.x0);
      const y = w.screen ? w.y0 + ((py - v.y0) * (w.y1 - w.y0)) / (v.y1 - v.y0) : w.y1 - ((py - v.y0) * (w.y1 - w.y0)) / (v.y1 - v.y0);
      return { x, y };
    }
    if (this.view && !this.view.absolute) return { x: px - v.x0, y: py - v.y0 };
    return { x: px, y: py };
  }

  /** Horizontal scale from world units to pixels (for CIRCLE radii). */
  get worldScaleX(): number {
    const w = this.window;
    if (!w) return 1;
    const v = this.clip();
    return (v.x1 - v.x0) / Math.abs(w.x1 - w.x0);
  }

  /** Remember a point given in world coordinates. */
  setLast(wx: number, wy: number): void {
    this.worldX = wx;
    this.worldY = wy;
    const p = this.toPhysical(wx, wy);
    this.lastX = p.x;
    this.lastY = p.y;
  }

  setView(view: Viewport | null): void {
    this.view = view;
    const v = this.clip();
    const c = this.toWorld(Math.floor((v.x0 + v.x1) / 2), Math.floor((v.y0 + v.y1) / 2));
    this.setLast(c.x, c.y);
  }

  setWindow(window: WorldWindow | null): void {
    this.window = window;
    const v = this.clip();
    const c = this.toWorld(Math.floor((v.x0 + v.x1) / 2), Math.floor((v.y0 + v.y1) / 2));
    this.setLast(c.x, c.y);
  }

  /** PALETTE attribute, colour: colour is 0-15 (or 0-63 in SCREEN 9); -1 leaves it unchanged. */
  setPalette(attr: number, color: number): boolean {
    const max = this.mode.mode === 9 ? 63 : 15;
    if (attr < 0 || attr > this.maxColor || color < -1 || color > max) return false;
    if (color >= 0) this.palette[attr] = this.mode.mode === 9 ? ega64(color) : EGA_RGB[color]!;
    this.markAll();
    return true;
  }

  resetPalette(): void {
    const p = this.defaultPalette(1);
    for (let i = 0; i < p.length; i++) this.palette[i] = p[i]!;
    this.markAll();
  }

  /** Graphics GET of a physical rectangle; null when it is not fully on screen. */
  getImage(x0: number, y0: number, x1: number, y1: number): Image | null {
    const xa = Math.min(x0, x1);
    const xb = Math.max(x0, x1);
    const ya = Math.min(y0, y1);
    const yb = Math.max(y0, y1);
    if (xa < 0 || ya < 0 || xb >= this.width || yb >= this.height) return null;
    const w = xb - xa + 1;
    const h = yb - ya + 1;
    const pixels = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) pixels.set(this.pixels.subarray((ya + y) * this.width + xa, (ya + y) * this.width + xa + w), y * w);
    return { w, h, pixels };
  }

  /** Graphics PUT at a physical top-left corner; false when it does not fit on screen. */
  putImage(x: number, y: number, img: Image, action: PutAction): boolean {
    if (x < 0 || y < 0 || x + img.w > this.width || y + img.h > this.height) return false;
    const max = this.maxColor;
    for (let j = 0; j < img.h; j++) {
      for (let i = 0; i < img.w; i++) {
        const src = img.pixels[j * img.w + i]!;
        const k = (y + j) * this.width + (x + i);
        const dst = this.pixels[k]!;
        const c =
          action === 'PSET' ? src : action === 'PRESET' ? ~src & max : action === 'AND' ? dst & src : action === 'OR' ? dst | src : dst ^ src;
        this.plot(x + i, y + j, c);
      }
    }
    return true;
  }

  /** Bytes GW-BASIC needs to hold a w x h image (for the array size check). */
  imageBytes(w: number, h: number): number {
    if (this.mode.colors === 16) return 4 + Math.floor((w + 7) / 8) * 4 * h;
    const bpp = this.mode.colors === 4 ? 2 : 1;
    return 4 + Math.floor((w * bpp + 7) / 8) * h;
  }

  get width(): number {
    return this.mode.width;
  }
  get height(): number {
    return this.mode.height;
  }
  /** Highest colour attribute. */
  get maxColor(): number {
    return this.mode.colors - 1;
  }
  /** Default drawing colour: the highest attribute. */
  get defaultColor(): number {
    return this.maxColor;
  }

  private defaultPalette(cgaPalette: number): number[] {
    if (this.mode.colors === 16) return [...EGA_RGB];
    if (this.mode.colors === 2) return [EGA_RGB[0]!, EGA_RGB[15]!];
    return [EGA_RGB[0]!, ...CGA_PALETTES[cgaPalette]!.map((c) => EGA_RGB[c + 8]!)];
  }

  /** SCREEN 1 COLOR background, palette. */
  setCgaColors(background: number | null, palette: number | null): void {
    if (palette !== null) {
      const p = this.defaultPalette(palette % 2);
      for (let i = 1; i < 4; i++) this.palette[i] = p[i]!;
    }
    if (background !== null) this.palette[0] = EGA_RGB[background & 15]!;
    this.markAll();
  }

  /** SCREEN 7-9 COLOR ,background: changes attribute 0. */
  setBackground(color: number): void {
    this.palette[0] = EGA_RGB[color & 15]!;
    this.markAll();
  }

  /** Blank the screen (or just the viewport) to attribute 0. */
  clear(): void {
    const v = this.view;
    if (v) this.box(v.x0, v.y0, v.x1, v.y1, 0, true);
    else this.pixels.fill(0);
    const c = this.clip();
    const mid = this.toWorld(Math.floor((c.x0 + c.x1) / 2), Math.floor((c.y0 + c.y1) / 2));
    this.setLast(mid.x, mid.y);
    this.markAll();
  }

  takeDirty(): Rect | null {
    const d = this.dirty;
    this.dirty = null;
    return d;
  }

  private markAll(): void {
    this.dirty = { x0: 0, y0: 0, x1: this.width - 1, y1: this.height - 1 };
    this.version++;
  }

  private mark(x: number, y: number): void {
    const d = this.dirty;
    if (!d) this.dirty = { x0: x, y0: y, x1: x, y1: y };
    else {
      if (x < d.x0) d.x0 = x;
      if (x > d.x1) d.x1 = x;
      if (y < d.y0) d.y0 = y;
      if (y > d.y1) d.y1 = y;
    }
  }

  // ------------------------------------------------------------ primitives

  plot(x: number, y: number, c: number): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const v = this.view;
    if (v && (x < v.x0 || x > v.x1 || y < v.y0 || y > v.y1)) return;
    this.pixels[y * this.width + x] = c & this.maxColor;
    this.mark(x, y);
    this.version++;
  }

  /** POINT(x, y): colour attribute, or -1 off screen. */
  point(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return -1;
    return this.pixels[y * this.width + x]!;
  }

  /** Bresenham line with an optional 16-bit style mask (bit 15 first). */
  line(x0: number, y0: number, x1: number, y1: number, c: number, style = 0xffff): void {
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    let bit = 15;
    let x = x0;
    let y = y0;
    // Clip the walk to a region slightly larger than the screen so huge lines stay fast.
    const limit = dx - dy + 1;
    for (let i = 0; i < limit; i++) {
      if ((style >> bit) & 1) this.plot(x, y, c);
      bit = (bit + 15) % 16;
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y += sy;
      }
    }
  }

  box(x0: number, y0: number, x1: number, y1: number, c: number, fill: boolean, style = 0xffff): void {
    if (fill) {
      const xa = Math.max(0, Math.min(x0, x1));
      const xb = Math.min(this.width - 1, Math.max(x0, x1));
      const ya = Math.max(0, Math.min(y0, y1));
      const yb = Math.min(this.height - 1, Math.max(y0, y1));
      for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) this.plot(x, y, c);
      return;
    }
    this.line(x0, y0, x1, y0, c, style);
    this.line(x1, y0, x1, y1, c, style);
    this.line(x1, y1, x0, y1, c, style);
    this.line(x0, y1, x0, y0, c, style);
  }

  /**
   * CIRCLE: ellipse or arc. Angles in radians; a negative angle also draws a radius
   * from the centre to that end of the arc. `aspect` is y-radius / x-radius.
   */
  circle(cx: number, cy: number, r: number, c: number, start: number | null, end: number | null, aspect: number): void {
    let rx = r;
    let ry = r * aspect;
    if (aspect > 1) {
      ry = r;
      rx = r / aspect;
    }
    const a0 = start === null ? 0 : Math.abs(start);
    let a1 = end === null ? 2 * Math.PI : Math.abs(end);
    if (a1 < a0) a1 += 2 * Math.PI;
    const steps = Math.max(16, Math.ceil(Math.max(rx, ry) * 8 * ((a1 - a0) / (2 * Math.PI))));
    let px = Math.round(cx + rx * Math.cos(a0));
    let py = Math.round(cy - ry * Math.sin(a0));
    const first = { x: px, y: py };
    for (let i = 1; i <= steps; i++) {
      const a = a0 + ((a1 - a0) * i) / steps;
      const x = Math.round(cx + rx * Math.cos(a));
      const y = Math.round(cy - ry * Math.sin(a));
      this.line(px, py, x, y, c);
      px = x;
      py = y;
    }
    if (start !== null && start < 0) this.line(cx, cy, first.x, first.y, c);
    if (end !== null && end < 0) this.line(cx, cy, px, py, c);
  }

  /** PAINT: fill the region around (x, y) up to pixels of the border colour. */
  paint(x: number, y: number, c: number, border: number): void {
    if (this.point(x, y) < 0) return;
    const w = this.width;
    const h = this.height;
    border &= this.maxColor;
    const seen = new Uint8Array(w * h);
    const stack: number[] = [y * w + x];
    while (stack.length > 0) {
      const i = stack.pop()!;
      if (seen[i] || this.pixels[i] === border) continue;
      seen[i] = 1;
      const px = i % w;
      const py = (i - px) / w;
      this.plot(px, py, c);
      if (px > 0) stack.push(i - 1);
      if (px < w - 1) stack.push(i + 1);
      if (py > 0) stack.push(i - w);
      if (py < h - 1) stack.push(i + w);
    }
  }

  // ------------------------------------------------------------ text

  /** Draw a character cell (8 wide, charH high). Characters above 127 draw as a solid block for now. */
  drawChar(col: number, row: number, code: number, fg: number, bg: number): void {
    const charH = this.mode.charH;
    const x0 = col * 8;
    const y0 = row * charH;
    const pad = Math.floor((charH - 8) / 2);
    for (let yy = 0; yy < charH; yy++) {
      const gy = yy - pad;
      const bits = gy >= 0 && gy < 8 ? (code < 128 ? FONT8X8[code * 8 + gy]! : code === 219 ? 0xff : 0) : 0;
      for (let xx = 0; xx < 8; xx++) this.plot(x0 + xx, y0 + yy, (bits >> xx) & 1 ? fg : bg);
    }
  }

  /** Scroll text rows [0, rows) up by one character row. */
  scrollText(rows: number): void {
    const charH = this.mode.charH;
    const w = this.width;
    const end = rows * charH * w;
    this.pixels.copyWithin(0, charH * w, end);
    this.pixels.fill(0, end - charH * w, end);
    this.markAll();
  }

  /** RGBA bytes for a canvas ImageData of the whole screen. */
  toRGBA(target: Uint8ClampedArray): void {
    for (let i = 0; i < this.pixels.length; i++) {
      const rgb = this.palette[this.pixels[i]!] ?? 0;
      target[i * 4] = rgb >> 16;
      target[i * 4 + 1] = (rgb >> 8) & 0xff;
      target[i * 4 + 2] = rgb & 0xff;
      target[i * 4 + 3] = 255;
    }
  }
}
