/** Centre panel: edit the open scene, or show and control the running game. */
import { useCallback, useEffect, useRef, useState, type DragEvent, type KeyboardEvent, type PointerEvent } from 'react';
import { keyName } from '../game/keys';
import { scenePreview, type ScenePreview } from '../game/preview';
import { renderFrame, type DrawItem } from '../game/render';
import type { Placed, Project, Scene } from '../game/project';
import { deleteInstance, duplicateInstance, moveInstance, placeInstance, screenSize } from './commands';
import { frameListeners } from './play';
import { store, useStudio } from './store';

function boundsOf(p: Project, i: Placed) {
  const o = p.objects.find((x) => x.id === i.objectId);
  const sp = p.sprites.find((x) => x.id === o?.spriteId);
  return { x: i.x, y: i.y, w: sp?.width ?? 16, h: sp?.height ?? 16, name: o?.name ?? '?' };
}

export function ScenePanel() {
  const s = useStudio();
  const canvas = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(2);
  const drag = useRef<{ id: string; dx: number; dy: number; key: string } | null>(null);
  const [preview, setPreview] = useState(true);
  const previewOn = useRef(true);
  previewOn.current = preview;
  const lastPreview = useRef<{ sceneId: string; preview: ScenePreview } | null>(null);
  const [previewProblem, setPreviewProblem] = useState<string | null>(null);
  const p = s.project;
  const scene: Scene | undefined = p.scenes.find((x) => x.id === s.openSceneId) ?? p.scenes[0];
  const [w, h] = screenSize(p);
  const playing = s.play !== 'edit' && s.runtime !== null;
  const selectedId = s.selection?.kind === 'instance' && s.selection.sceneId === scene?.id ? s.selection.id : null;

  // Largest whole-number scale that fits the panel.
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      // Whole-number zoom keeps pixels crisp; below 2x a fractional fit uses the space better.
      const fit = Math.min((el.clientWidth - 16) / w, (el.clientHeight - 16) / h);
      setScale(fit >= 2 ? Math.floor(fit) : Math.max(0.5, Math.floor(fit * 20) / 20));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [w, h]);

  const draw = useCallback(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const img = ctx.createImageData(w, h);
    const rt = store.state.runtime;
    if (rt && store.state.play !== 'edit') {
      renderFrame(img.data, rt.frameView());
      ctx.putImageData(img, 0, 0);
      return;
    }
    const proj = store.state.project;
    const sc = proj.scenes.find((x) => x.id === store.state.openSceneId) ?? proj.scenes[0];
    if (!sc) return;
    const items: DrawItem[] = sc.instances.map((i) => {
      const o = proj.objects.find((x) => x.id === i.objectId);
      return { sprite: proj.sprites.find((x) => x.id === o?.spriteId) ?? null, frame: 0, x: i.x, y: i.y, placeholder: true };
    });
    let base: Uint8ClampedArray | null = null;
    if (previewOn.current) {
      // While dragging, keep the last picture: moving an instance rarely changes what BASIC draws.
      const last = lastPreview.current;
      const pv = drag.current && last?.sceneId === sc.id ? last.preview : scenePreview(proj, sc.id);
      lastPreview.current = { sceneId: sc.id, preview: pv };
      if (pv.width === w && pv.height === h) base = pv.rgba;
      setPreviewProblem(pv.problem);
    } else setPreviewProblem(null);
    renderFrame(img.data, { width: w, height: h, gfx: null, base, background: sc.background, items });
    ctx.putImageData(img, 0, 0);
  }, [w, h]);

  useEffect(() => {
    draw();
  });
  useEffect(() => {
    frameListeners.add(draw);
    return () => void frameListeners.delete(draw);
  }, [draw]);

  // Give the game the keyboard when it starts.
  useEffect(() => {
    if (s.play === 'playing') canvas.current?.focus();
  }, [s.play]);

  const toScene = (e: { clientX: number; clientY: number }) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * w, y: ((e.clientY - r.top) / r.height) * h };
  };
  const snap = (v: number) => (s.grid ? Math.round(v / s.grid) * s.grid : Math.round(v));

  const hitTest = (x: number, y: number): Placed | undefined =>
    scene && [...scene.instances].reverse().find((i) => {
      const b = boundsOf(p, i);
      return x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
    });

  const onPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    canvas.current?.focus();
    const pt = toScene(e);
    if (playing) {
      s.runtime!.click(pt.x, pt.y);
      return;
    }
    if (!scene) return;
    const hit = hitTest(pt.x, pt.y);
    if (!hit) {
      store.select({ kind: 'scene', id: scene.id });
      return;
    }
    store.select({ kind: 'instance', sceneId: scene.id, id: hit.id });
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: hit.id, dx: pt.x - hit.x, dy: pt.y - hit.y, key: `drag:${hit.id}:${Date.now()}` };
  };

  const onPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const pt = toScene(e);
    if (playing) {
      s.runtime!.mouse = { x: Math.floor(pt.x), y: Math.floor(pt.y) };
      return;
    }
    const d = drag.current;
    if (!d || !scene) return;
    moveInstance(scene.id, d.id, snap(pt.x - d.dx), snap(pt.y - d.dy), d.key);
  };

  const onPointerUp = () => {
    drag.current = null;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLCanvasElement>) => {
    if (playing) {
      const k = keyName(e);
      if (k && !e.ctrlKey && !e.altKey && !e.metaKey) {
        s.runtime!.keyDownEvent(k);
        if (k !== 'TAB') e.preventDefault();
      }
      return;
    }
    if (!scene || !selectedId) return;
    const sel = scene.instances.find((i) => i.id === selectedId);
    if (!sel) return;
    const step = e.shiftKey ? 8 : 1;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const mv = moves[e.key];
    if (mv) {
      moveInstance(scene.id, sel.id, sel.x + mv[0], sel.y + mv[1], `keys:${sel.id}`);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      deleteInstance(scene.id, sel.id);
    } else if (e.key.toLowerCase() === 'd' && (e.ctrlKey || e.metaKey)) {
      duplicateInstance(scene.id, sel.id);
    } else if (e.key === 'Escape') {
      store.select({ kind: 'scene', id: scene.id });
    } else return;
    e.preventDefault();
  };

  const onKeyUp = (e: KeyboardEvent<HTMLCanvasElement>) => {
    const k = keyName(e);
    if (playing && k) s.runtime!.keyUpEvent(k);
  };

  const onDragOver = (e: DragEvent) => {
    if (!playing && e.dataTransfer.types.includes('application/x-basik-object')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  };
  const onDrop = (e: DragEvent) => {
    const objectId = e.dataTransfer.getData('application/x-basik-object');
    if (!objectId || !scene || playing) return;
    e.preventDefault();
    const pt = toScene(e);
    const o = p.objects.find((x) => x.id === objectId);
    const sp = p.sprites.find((x) => x.id === o?.spriteId);
    placeInstance(scene.id, objectId, snap(pt.x - (sp?.width ?? 16) / 2), snap(pt.y - (sp?.height ?? 16) / 2));
  };

  const sel = !playing && scene && selectedId ? scene.instances.find((i) => i.id === selectedId) : undefined;
  const selBox = sel ? boundsOf(p, sel) : null;

  return (
    <section className="panel scene-panel" aria-label="Scene">
      <div className="scene-head">
        <label>
          Scene{' '}
          <select value={scene?.id ?? ''} disabled={playing} onChange={(e) => store.set({ openSceneId: e.target.value })}>
            {p.scenes.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
                {x.id === p.startSceneId ? ' (start)' : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="preview-toggle" title="Run the scene's Create, Scene start and first Tick events to show what their BASIC draws">
          <input type="checkbox" checked={preview} disabled={playing} onChange={(e) => setPreview(e.target.checked)} /> BASIC preview
        </label>
        {previewProblem && !playing && (
          <span className="preview-problem" role="status">
            ⚠ {previewProblem}
          </span>
        )}
        <span className="hint">
          {playing ? 'Game has the keyboard: click the screen first, then use the keys your events listen for.' : 'Drag objects here from Assets. Click to select, drag or arrow keys to move, Delete removes, Ctrl+D duplicates.'}
        </span>
      </div>
      <div ref={wrap} className="scene-wrap" onDragOver={onDragOver} onDrop={onDrop}>
        <div className="scene-stage" style={{ width: w * scale, height: h * scale }}>
          <canvas
            ref={canvas}
            className={`scene-canvas${playing ? ' playing' : ''}`}
            width={w}
            height={h}
            style={{ width: w * scale, height: h * scale }}
            tabIndex={0}
            role="application"
            aria-label={playing ? 'Game screen. The game reads the keyboard while this has focus.' : `Scene ${scene?.name ?? ''}. ${sel ? `Selected: ${selBox?.name} at ${sel.x}, ${sel.y}.` : 'Nothing selected.'}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onKeyDown={onKeyDown}
            onKeyUp={onKeyUp}
            onBlur={() => playing && ['LEFT', 'RIGHT', 'UP', 'DOWN', 'SPACE'].forEach((k) => s.runtime!.keyUpEvent(k))}
          />
          {selBox && (
            <div
              className="selection-box"
              style={{ left: selBox.x * scale - 1, top: selBox.y * scale - 1, width: selBox.w * scale + 2, height: selBox.h * scale + 2 }}
              aria-hidden="true"
            >
              <span>{selBox.name}</span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
