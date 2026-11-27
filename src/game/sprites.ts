/** Sprite frames: text in the project, colour indexes (-1 = transparent) at run time. */
import type { Sprite } from './project';

export const TRANSPARENT = '.';
export const COLOR_CHARS = '0123456789ABCDEF';

const cache = new WeakMap<Sprite, Int8Array[]>();

/** Colour index per pixel for each frame; -1 is transparent. Bad characters count as transparent. */
export function decodeSprite(s: Sprite): Int8Array[] {
  let frames = cache.get(s);
  if (!frames) {
    frames = s.frames.map((text) => {
      const px = new Int8Array(s.width * s.height).fill(-1);
      for (let i = 0; i < px.length && i < text.length; i++) px[i] = COLOR_CHARS.indexOf(text[i]!.toUpperCase());
      return px;
    });
    if (frames.length === 0) frames = [new Int8Array(s.width * s.height).fill(-1)];
    cache.set(s, frames);
  }
  return frames;
}

/** A blank frame of the given size. */
export const blankFrame = (w: number, h: number) => TRANSPARENT.repeat(w * h);

/** Set one pixel in a frame string. */
export function setPixel(frame: string, w: number, x: number, y: number, c: number | null): string {
  const i = y * w + x;
  const ch = c === null ? TRANSPARENT : COLOR_CHARS[c]!;
  return frame.slice(0, i) + ch + frame.slice(i + 1);
}

/** Flood fill in a frame string from (x, y). */
export function fillPixels(frame: string, w: number, h: number, x: number, y: number, c: number | null): string {
  const chars = frame.padEnd(w * h, TRANSPARENT).split('');
  const target = chars[y * w + x];
  const ch = c === null ? TRANSPARENT : COLOR_CHARS[c]!;
  if (target === ch) return frame;
  const stack = [y * w + x];
  while (stack.length) {
    const i = stack.pop()!;
    if (chars[i] !== target) continue;
    chars[i] = ch;
    const px = i % w;
    if (px > 0) stack.push(i - 1);
    if (px < w - 1) stack.push(i + 1);
    if (i >= w) stack.push(i - w);
    if (i + w < w * h) stack.push(i + w);
  }
  return chars.join('');
}

/** Resize keeping the top-left pixels. */
export function resizeFrame(frame: string, w: number, h: number, nw: number, nh: number): string {
  let out = '';
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) out += x < w && y < h ? (frame[y * w + x] ?? TRANSPARENT) : TRANSPARENT;
  return out;
}
