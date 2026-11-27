/** Compose a frame: the Game Screen (or a plain background), sprites on top, then SAY bubbles. */
import { FONT8X8 } from '../basic/screen/font8x8';
import { EGA_RGB } from '../basic/screen/modes';
import type { GraphicsScreen } from '../basic/screen/graphics';
import type { Sprite } from './project';
import { decodeSprite } from './sprites';

export interface DrawItem {
  readonly sprite: Sprite | null;
  readonly frame: number;
  readonly x: number;
  readonly y: number;
  /** Edit mode: objects without a sprite are drawn as a dashed placeholder box. */
  readonly placeholder?: boolean;
}

export interface FrameView {
  readonly width: number;
  readonly height: number;
  /** The BASIC graphics screen while playing; null in edit mode. */
  readonly gfx: GraphicsScreen | null;
  /** Edit mode: a pre-rendered picture of what the scene's BASIC draws (RGBA, width*height*4). */
  readonly base?: Uint8ClampedArray | null;
  /** EGA colour of the background in edit mode. */
  readonly background: number;
  readonly items: readonly DrawItem[];
  readonly cameraX?: number;
  readonly cameraY?: number;
  readonly bubbles?: readonly { readonly x: number; readonly y: number; readonly text: string }[];
}

function put(rgba: Uint8ClampedArray, w: number, h: number, x: number, y: number, rgb: number): void {
  if (x < 0 || y < 0 || x >= w || y >= h) return;
  const i = (y * w + x) * 4;
  rgba[i] = rgb >> 16;
  rgba[i + 1] = (rgb >> 8) & 0xff;
  rgba[i + 2] = rgb & 0xff;
  rgba[i + 3] = 255;
}

export function renderFrame(rgba: Uint8ClampedArray, view: FrameView): void {
  const { width: w, height: h } = view;
  if (view.gfx && view.gfx.width === w && view.gfx.height === h) {
    view.gfx.toRGBA(rgba);
  } else if (view.base && view.base.length === rgba.length) {
    rgba.set(view.base);
  } else {
    const bg = EGA_RGB[view.background & 15]!;
    for (let i = 0; i < w * h; i++) {
      rgba[i * 4] = bg >> 16;
      rgba[i * 4 + 1] = (bg >> 8) & 0xff;
      rgba[i * 4 + 2] = bg & 0xff;
      rgba[i * 4 + 3] = 255;
    }
  }
  const cx = view.cameraX ?? 0;
  const cy = view.cameraY ?? 0;
  for (const item of view.items) {
    const x0 = Math.floor(item.x) - cx;
    const y0 = Math.floor(item.y) - cy;
    if (!item.sprite) {
      if (item.placeholder) {
        for (let k = 0; k < 16; k++) {
          const c = k % 4 < 2 ? 0xffffff : 0x555555;
          put(rgba, w, h, x0 + k, y0, c);
          put(rgba, w, h, x0 + k, y0 + 15, c);
          put(rgba, w, h, x0, y0 + k, c);
          put(rgba, w, h, x0 + 15, y0 + k, c);
        }
      }
      continue;
    }
    const frames = decodeSprite(item.sprite);
    const px = frames[((Math.floor(item.frame) % frames.length) + frames.length) % frames.length]!;
    const sw = item.sprite.width;
    for (let y = 0; y < item.sprite.height; y++) {
      for (let x = 0; x < sw; x++) {
        const c = px[y * sw + x]!;
        if (c >= 0) put(rgba, w, h, x0 + x, y0 + y, EGA_RGB[c]!);
      }
    }
  }
  for (const b of view.bubbles ?? []) drawBubble(rgba, w, h, b.x - cx, b.y - cy, b.text);
}

/** Text in a black box with a white border, centred on (x, y), kept on screen. */
function drawBubble(rgba: Uint8ClampedArray, w: number, h: number, x: number, y: number, text: string): void {
  const bw = text.length * 8 + 6;
  const bh = 12;
  const left = Math.max(0, Math.min(w - bw, Math.round(x - bw / 2)));
  const top = Math.max(0, Math.min(h - bh, Math.round(y - bh)));
  for (let yy = 0; yy < bh; yy++) {
    for (let xx = 0; xx < bw; xx++) {
      const edge = yy === 0 || yy === bh - 1 || xx === 0 || xx === bw - 1;
      put(rgba, w, h, left + xx, top + yy, edge ? 0xffffff : 0x000000);
    }
  }
  [...text].forEach((ch, i) => {
    const code = ch.charCodeAt(0) & 127;
    for (let gy = 0; gy < 8; gy++) {
      const bits = FONT8X8[code * 8 + gy]!;
      for (let gx = 0; gx < 8; gx++) if ((bits >> gx) & 1) put(rgba, w, h, left + 3 + i * 8 + gx, top + 2 + gy, 0xffff55);
    }
  });
}
