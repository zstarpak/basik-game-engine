/**
 * Dev tool, not a check: with SNAPSHOT=1, renders demo frames to PNG files in snapshots/
 * so the pictures can be looked at. Run with scripts/snapshot.ps1.
 */
import { describe, it } from 'vitest';
import { renderFrame } from '../../src/game/render';
import { GameRuntime } from '../../src/game/runtime';
import { starterProject } from '../../src/game/starter';
import { encodePng } from './png';

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};

describe.skipIf(env.SNAPSHOT !== '1')('snapshots', () => {
  it('renders the demo title, game and game-over screens', async () => {
    const fs = (await import(/* @vite-ignore */ `node:${'fs'}`)) as { mkdirSync(p: string, o: object): void; writeFileSync(p: string, d: Uint8Array): void };
    fs.mkdirSync('snapshots', { recursive: true });
    const stamp = Date.now().toString(36);
    const rt = new GameRuntime(starterProject(), { seed: 3 });
    const save = (name: string) => {
      const v = rt.frameView();
      const rgba = new Uint8ClampedArray(v.width * v.height * 4);
      renderFrame(rgba, v);
      fs.writeFileSync(`snapshots/${name}-${stamp}.png`, encodePng(rgba, v.width, v.height, 2));
    };
    rt.step();
    save('1-title');
    rt.keyDownEvent('SPACE');
    rt.step();
    rt.keyUpEvent('SPACE');
    rt.keyDownEvent('RIGHT');
    for (let i = 0; i < 40; i++) rt.step();
    save('2-haunt');
    rt.vars.setScalar('LIVES!', { t: 'sng', n: 0 });
    rt.goScene('GameOver');
    rt.step();
    rt.step();
    save('3-gameover');
  });
});
