/** A small canvas preview of a sprite's first frame. */
import { useEffect, useRef } from 'react';
import { EGA_RGB } from '../basic/screen/modes';
import type { Sprite } from '../game/project';
import { decodeSprite } from '../game/sprites';

export function SpriteThumb({ sprite, size, frame = 0 }: { sprite: Sprite; size: number; frame?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    const img = ctx.createImageData(sprite.width, sprite.height);
    const frames = decodeSprite(sprite);
    const px = frames[frame % frames.length]!;
    for (let i = 0; i < px.length; i++) {
      const c = px[i]!;
      if (c < 0) continue;
      const rgb = EGA_RGB[c]!;
      img.data[i * 4] = rgb >> 16;
      img.data[i * 4 + 1] = (rgb >> 8) & 0xff;
      img.data[i * 4 + 2] = rgb & 0xff;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }, [sprite, frame]);
  const scale = size / Math.max(sprite.width, sprite.height);
  return (
    <canvas
      ref={ref}
      className="sprite-thumb"
      width={sprite.width}
      height={sprite.height}
      style={{ width: sprite.width * scale, height: sprite.height * scale }}
      aria-hidden="true"
    />
  );
}
