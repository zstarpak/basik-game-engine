/**
 * What a scene's BASIC draws, for the scene editor: run the scene's Create and Scene start
 * events (and one frame, so Tick drawing such as a score line shows) in a throwaway runtime,
 * with no sound and no input, and keep the picture. Sprites are drawn on top by the editor
 * from the edited positions, so dragging stays instant.
 */
import type { Project } from './project';
import { GameRuntime } from './runtime';

export interface ScenePreview {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8ClampedArray;
  /** A BASIC error raised while drawing, if any. */
  readonly problem: string | null;
}

const cache = new WeakMap<Project, Map<string, ScenePreview>>();

function snapshot(rt: GameRuntime): Uint8ClampedArray {
  const g = rt.screen.gfx!;
  const rgba = new Uint8ClampedArray(g.width * g.height * 4);
  g.toRGBA(rgba);
  return rgba;
}

export function scenePreview(p: Project, sceneId: string): ScenePreview {
  let perScene = cache.get(p);
  if (!perScene) {
    perScene = new Map();
    cache.set(p, perScene);
  }
  const hit = perScene.get(sceneId);
  if (hit) return hit;
  let preview: ScenePreview;
  try {
    const rt = new GameRuntime(p, { sceneId, seed: 1 });
    const g = rt.screen.gfx!;
    let rgba = snapshot(rt);
    if (rt.status === 'running') {
      rt.step();
      // Keep the first frame only if the scene did not switch away (GOSCENE) or fail.
      if (rt.scene.id === sceneId && rt.status === 'running') rgba = snapshot(rt);
    }
    preview = { width: g.width, height: g.height, rgba, problem: rt.problem?.message ?? null };
  } catch (e) {
    preview = { width: 0, height: 0, rgba: new Uint8ClampedArray(), problem: (e as Error).message };
  }
  perScene.set(sceneId, preview);
  return preview;
}
