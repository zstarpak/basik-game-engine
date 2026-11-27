/** Play / Pause / Stop, and the frame loop that steps the runtime at the project's frame rate. */
import { WebSound } from '../console/web-sound';
import { GameRuntime } from '../game/runtime';
import { store } from './store';

export const studioSound = new WebSound();

let raf = 0;
let last = 0;
let carry = 0;
/** Called after every frame that ran, so the scene can redraw. */
export const frameListeners = new Set<() => void>();

function loop(now: number): void {
  const { runtime, play } = store.state;
  if (!runtime || play !== 'playing') {
    raf = 0;
    return;
  }
  const frameMs = 1000 / runtime.fps();
  carry = Math.min(carry + (now - last), frameMs * 5); // never try to catch up more than 5 frames
  last = now;
  let ran = false;
  while (carry >= frameMs && runtime.status === 'running') {
    runtime.step();
    carry -= frameMs;
    ran = true;
  }
  if (ran) for (const f of frameListeners) f();
  if (runtime.status === 'error') {
    store.set({ play: 'error', bottomTab: 'problems' });
    raf = 0;
    return;
  }
  raf = requestAnimationFrame(loop);
}

function startLoop(): void {
  if (raf) return;
  last = performance.now();
  carry = 0;
  raf = requestAnimationFrame(loop);
}

export function play(): void {
  const s = store.state;
  if (s.play === 'playing') return;
  if (s.play === 'paused' && s.runtime) {
    s.runtime.resume();
    store.set({ play: 'playing' });
    startLoop();
    return;
  }
  s.runtime?.stop();
  // A fresh in-memory file store each Play (the runtime default): data files vanish on Stop.
  const runtime = new GameRuntime(s.project, { sound: studioSound, seed: (Date.now() % 1000003) + 1 });
  const failed = runtime.status === 'error';
  store.set({ runtime, play: failed ? 'error' : 'playing', bottomTab: failed ? 'problems' : s.bottomTab });
  for (const f of frameListeners) f();
  if (!failed) startLoop();
}

export function pause(): void {
  const s = store.state;
  if (s.play !== 'playing' || !s.runtime) return;
  s.runtime.pause();
  store.set({ play: 'paused' });
}

export function stop(): void {
  const s = store.state;
  s.runtime?.stop();
  studioSound.stop();
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
  store.set({ runtime: null, play: 'edit' });
}

/** Run exactly one frame while paused (the "step" button). */
export function stepFrame(): void {
  const { runtime, play } = store.state;
  if (!runtime || play !== 'paused') return;
  runtime.resume();
  runtime.step();
  if (runtime.status === 'running') runtime.pause();
  for (const f of frameListeners) f();
  if (runtime.status === 'error') store.set({ play: 'error', bottomTab: 'problems' });
}
