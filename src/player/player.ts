/**
 * The standalone Basik player: plays the project embedded in the page, with no studio and
 * no React. Bundled into one script and put inside exported .html files.
 */
import { LocalFileStore } from '../console/local-file-store';
import { WebSound } from '../console/web-sound';
import { keyName } from '../game/keys';
import { projectFromJson, type Project } from '../game/project';
import { renderFrame } from '../game/render';
import { GameRuntime } from '../game/runtime';

function boot(): void {
  const data = document.getElementById('basik-project');
  const canvas = document.getElementById('screen') as HTMLCanvasElement | null;
  const overlay = document.getElementById('overlay');
  if (!data || !canvas || !overlay) return;

  let project: Project;
  try {
    project = projectFromJson(data.textContent ?? '');
  } catch (e) {
    overlay.textContent = `This game file is damaged: ${(e as Error).message}`;
    return;
  }

  const sound = new WebSound();
  const files = new LocalFileStore(window.localStorage, `basik:game:${project.title.toUpperCase()}:`);
  let runtime = new GameRuntime(project, { sound, files, seed: (Date.now() % 1000003) + 1 });
  const { width: w, height: h } = runtime.frameView();
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  let started = false;
  let paused = false;

  const fit = () => {
    const scale = Math.max(1, Math.floor(Math.min(window.innerWidth / w, (window.innerHeight - 24) / h)));
    canvas.style.width = `${w * scale}px`;
    canvas.style.height = `${h * scale}px`;
  };
  window.addEventListener('resize', fit);
  fit();

  const draw = () => {
    renderFrame(img.data, runtime.frameView());
    ctx.putImageData(img, 0, 0);
  };

  const show = (text: string | null) => {
    overlay.textContent = text ?? '';
    overlay.hidden = text === null;
  };

  const restart = () => {
    runtime.stop();
    runtime = new GameRuntime(project, { sound, files, seed: (Date.now() % 1000003) + 1 });
    paused = false;
    show(null);
    draw();
  };

  const start = () => {
    if (started) return;
    started = true;
    sound.tone(1, 0.001); // unlock audio inside a user gesture
    show(null);
    canvas.focus();
  };

  let last = performance.now();
  let carry = 0;
  const loop = (now: number) => {
    const frameMs = 1000 / runtime.fps();
    if (started && !paused && runtime.status === 'running') {
      carry = Math.min(carry + (now - last), frameMs * 5);
      while (carry >= frameMs && runtime.status === 'running') {
        runtime.step();
        carry -= frameMs;
      }
      // (status can become 'error' during step(); TypeScript narrowed it above.)
      if ((runtime.status as string) === 'error') {
        const pr = runtime.problem;
        show(`${pr?.message ?? 'The game stopped.'}${pr && pr.actionIndex >= 0 ? ` (action ${pr.actionIndex + 1})` : ''}\n\nPress F5 to restart.`);
      }
    }
    last = now;
    draw();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  window.addEventListener('keydown', (e) => {
    if (e.key === 'F5') {
      e.preventDefault();
      if (started) restart();
      else start();
      return;
    }
    if (e.key === 'F6') {
      e.preventDefault();
      if (!started || runtime.status === 'error') return;
      paused = !paused;
      if (paused) sound.stop();
      show(paused ? 'Paused. Press F6 to continue.' : null);
      return;
    }
    if (!started) {
      start();
      e.preventDefault();
      return;
    }
    const k = keyName(e);
    if (k && !e.ctrlKey && !e.altKey && !e.metaKey) {
      runtime.keyDownEvent(k);
      if (k !== 'TAB') e.preventDefault();
    }
  });
  window.addEventListener('keyup', (e) => {
    const k = keyName(e);
    if (k) runtime.keyUpEvent(k);
  });
  window.addEventListener('blur', () => ['LEFT', 'RIGHT', 'UP', 'DOWN', 'SPACE'].forEach((k) => runtime.keyUpEvent(k)));

  const point = (e: MouseEvent) => {
    const r = canvas.getBoundingClientRect();
    return { x: Math.floor(((e.clientX - r.left) / r.width) * w), y: Math.floor(((e.clientY - r.top) / r.height) * h) };
  };
  canvas.addEventListener('pointermove', (e) => (runtime.mouse = point(e)));
  canvas.addEventListener('pointerdown', (e) => {
    if (!started) return start();
    const p = point(e);
    runtime.click(p.x, p.y);
  });
  overlay.addEventListener('pointerdown', start);

  show(`${project.title}\n\nClick or press a key to start\n\nF5 restarts · F6 pauses`);
  draw();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
