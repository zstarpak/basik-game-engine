/** Pixel editor for sprites: 16 EGA colours plus transparent, pencil / fill / eraser, frames. */
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { EGA_RGB } from '../basic/screen/modes';
import type { Sprite } from '../game/project';
import { blankFrame, fillPixels, resizeFrame, setPixel } from '../game/sprites';
import { EGA_NAMES, hex } from './fields';
import { SpriteThumb } from './SpriteThumb';
import { store } from './store';

type Tool = 'pencil' | 'fill' | 'eraser';
const SIZES = [8, 16, 24, 32, 48, 64];

export function SpriteEditor({ sprite, disabled }: { sprite: Sprite; disabled: boolean }) {
  const [frame, setFrame] = useState(0);
  const [color, setColor] = useState(15);
  const [tool, setTool] = useState<Tool>('pencil');
  const [cursor, setCursor] = useState({ x: 0, y: 0 });
  const canvas = useRef<HTMLCanvasElement>(null);
  const painting = useRef<string | null>(null);
  const f = Math.min(frame, sprite.frames.length - 1);
  const zoom = Math.max(4, Math.floor(256 / Math.max(sprite.width, sprite.height)));

  const editSprite = (fn: (s: { width: number; height: number; frames: string[] }) => void, key?: string) =>
    store.edit((d) => {
      const s = d.sprites.find((x) => x.id === sprite.id);
      if (s) fn(s);
    }, key);

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const text = sprite.frames[f] ?? '';
    for (let y = 0; y < sprite.height; y++) {
      for (let x = 0; x < sprite.width; x++) {
        const ch = text[y * sprite.width + x] ?? '.';
        const c = '0123456789ABCDEF'.indexOf(ch.toUpperCase());
        // Transparent pixels show a checkerboard.
        ctx.fillStyle = c >= 0 ? hex(EGA_RGB[c]!) : (x + y) % 2 ? '#2a2a33' : '#3a3a45';
        ctx.fillRect(x * zoom, y * zoom, zoom, zoom);
      }
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    for (let i = 0; i <= sprite.width; i++) ctx.strokeRect(i * zoom, 0, 0, sprite.height * zoom);
    for (let i = 0; i <= sprite.height; i++) ctx.strokeRect(0, i * zoom, sprite.width * zoom, 0);
    ctx.strokeStyle = '#ffff55';
    ctx.lineWidth = 2;
    ctx.strokeRect(cursor.x * zoom + 1, cursor.y * zoom + 1, zoom - 2, zoom - 2);
    ctx.lineWidth = 1;
  }, [sprite, f, zoom, cursor]);

  const apply = (x: number, y: number, key: string) => {
    if (disabled || x < 0 || y < 0 || x >= sprite.width || y >= sprite.height) return;
    const c = tool === 'eraser' ? null : color;
    editSprite((s) => {
      const text = s.frames[f] ?? blankFrame(s.width, s.height);
      s.frames[f] = tool === 'fill' ? fillPixels(text, s.width, s.height, x, y, c) : setPixel(text, s.width, x, y, c);
    }, key);
  };

  const cell = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: Math.floor(((e.clientX - r.left) / r.width) * sprite.width), y: Math.floor(((e.clientY - r.top) / r.height) * sprite.height) };
  };

  const onKey = (e: KeyboardEvent<HTMLCanvasElement>) => {
    const mv: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const m = mv[e.key];
    if (m) {
      setCursor({ x: Math.max(0, Math.min(sprite.width - 1, cursor.x + m[0])), y: Math.max(0, Math.min(sprite.height - 1, cursor.y + m[1])) });
    } else if (e.key === ' ' || e.key === 'Enter') {
      apply(cursor.x, cursor.y, `key:${Date.now()}`);
    } else return;
    e.preventDefault();
  };

  return (
    <div className="sprite-editor">
      <div className="row2">
        <label className="field">
          Size
          <select
            value={sprite.width}
            disabled={disabled}
            onChange={(e) => {
              const n = Number(e.target.value);
              editSprite((s) => {
                s.frames = s.frames.map((fr) => resizeFrame(fr, s.width, s.height, n, n));
                s.width = n;
                s.height = n;
              });
            }}
          >
            {SIZES.map((n) => (
              <option key={n} value={n}>
                {n}×{n}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="field tools" disabled={disabled}>
          <legend>Tool</legend>
          {(['pencil', 'fill', 'eraser'] as Tool[]).map((t) => (
            <label key={t} className={`tool${tool === t ? ' on' : ''}`}>
              <input type="radio" name="sprite-tool" className="sr-only" checked={tool === t} onChange={() => setTool(t)} />
              {t === 'pencil' ? '✎ Pencil' : t === 'fill' ? '◧ Fill' : '⌫ Eraser'}
            </label>
          ))}
        </fieldset>
      </div>
      <fieldset className="field color-field" disabled={disabled}>
        <legend>Colour</legend>
        <div className="swatches">
          {EGA_RGB.map((rgb, c) => (
            <label key={c} className={`swatch${c === color && tool !== 'eraser' ? ' on' : ''}`} style={{ background: hex(rgb) }} title={`${c} ${EGA_NAMES[c]}`}>
              <input
                type="radio"
                name="sprite-colour"
                className="sr-only"
                checked={c === color}
                onChange={() => {
                  setColor(c);
                  if (tool === 'eraser') setTool('pencil');
                }}
                aria-label={`${c} ${EGA_NAMES[c]}`}
              />
            </label>
          ))}
        </div>
      </fieldset>
      <canvas
        ref={canvas}
        className="pixel-canvas"
        width={sprite.width * zoom}
        height={sprite.height * zoom}
        tabIndex={0}
        role="application"
        aria-label={`Pixel canvas ${sprite.width} by ${sprite.height}. Arrow keys move the cursor (now ${cursor.x}, ${cursor.y}); Space paints.`}
        onKeyDown={onKey}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          const c = cell(e);
          setCursor(c);
          painting.current = `paint:${Date.now()}`;
          apply(c.x, c.y, painting.current);
        }}
        onPointerMove={(e) => {
          if (!painting.current || tool === 'fill') return;
          const c = cell(e);
          apply(c.x, c.y, painting.current);
        }}
        onPointerUp={() => (painting.current = null)}
      />
      <div className="frames" role="group" aria-label="Frames">
        {sprite.frames.map((_, i) => (
          <button key={i} type="button" className={`frame${i === f ? ' on' : ''}`} onClick={() => setFrame(i)} aria-label={`Frame ${i}`} aria-pressed={i === f}>
            <SpriteThumb sprite={sprite} frame={i} size={32} />
            <span>{i}</span>
          </button>
        ))}
        <button type="button" disabled={disabled} onClick={() => editSprite((s) => void s.frames.push(s.frames[f] ?? blankFrame(s.width, s.height)))}>
          + Copy frame
        </button>
        <button
          type="button"
          disabled={disabled || sprite.frames.length <= 1}
          onClick={() => {
            editSprite((s) => void s.frames.splice(f, 1));
            setFrame(Math.max(0, f - 1));
          }}
        >
          − Remove frame
        </button>
      </div>
      <p className="field-hint">Show a frame in BASIC with SELF.FRAME = n (frames start at 0).</p>
    </div>
  );
}
