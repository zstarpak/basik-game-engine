/** Draws a graphics SCREEN (1, 2, 7, 8, 9) on a canvas, plus the line being typed and the cursor. */
import { useEffect, useRef } from 'react';
import type { TextOutput } from '../basic';
import { FONT8X8 } from '../basic/screen/font8x8';

interface Props {
  readonly out: TextOutput;
  readonly buffer: string;
  readonly editing: boolean;
  readonly blinkOn: boolean;
}

export function GfxCanvas({ out, buffer, editing, blinkOn }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const g = out.gfx!;

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const img = ctx.createImageData(g.width, g.height);
    g.toRGBA(img.data);
    if (editing) {
      const fg = g.palette[g.mode.colors === 16 ? out.fg & 15 : g.maxColor] ?? 0xffffff;
      const bg = g.palette[0] ?? 0;
      let col = out.col;
      let row = out.row - 1;
      const glyph = (code: number, underline: boolean) => {
        const charH = g.mode.charH;
        const pad = Math.floor((charH - 8) / 2);
        for (let y = 0; y < charH; y++) {
          const gy = y - pad;
          let bits = gy >= 0 && gy < 8 ? FONT8X8[(code & 127) * 8 + gy]! : 0;
          if (underline && y === charH - 1) bits = 0xff;
          for (let x = 0; x < 8; x++) {
            const px = col * 8 + x;
            const py = row * charH + y;
            if (px >= g.width || py >= g.height) continue;
            const rgb = (bits >> x) & 1 ? fg : bg;
            const i = (py * g.width + px) * 4;
            img.data[i] = rgb >> 16;
            img.data[i + 1] = (rgb >> 8) & 0xff;
            img.data[i + 2] = rgb & 0xff;
          }
        }
      };
      for (const ch of buffer) {
        glyph(ch.charCodeAt(0), false);
        col++;
        if (col >= out.width) {
          col = 0;
          row++;
        }
      }
      if (blinkOn && out.cursorVisible) {
        // An underline cursor that leaves the character under it visible.
        const y = row * g.mode.charH + g.mode.charH - 1;
        for (let x = 0; x < 8; x++) {
          const i = (y * g.width + col * 8 + x) * 4;
          if (y >= g.height || col * 8 + x >= g.width) continue;
          img.data[i] = fg >> 16;
          img.data[i + 1] = (fg >> 8) & 0xff;
          img.data[i + 2] = fg & 0xff;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  });

  const scaleY = g.height === 200 ? 2 : 1;
  const scaleX = g.width === 320 ? 2 : 1;
  return (
    <canvas
      ref={canvas}
      className="gw-canvas"
      width={g.width}
      height={g.height}
      style={{ width: g.width * scaleX, height: g.height * scaleY * (g.height === 350 ? 1.14 : 1) }}
      aria-hidden="true"
    />
  );
}
