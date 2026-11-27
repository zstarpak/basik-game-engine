/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const PLAYER_ID = 'virtual:basik-player';
const RESOLVED = `\0${PLAYER_ID}`;

/**
 * Serves `virtual:basik-player`: the standalone player (src/player/player.ts) built into one
 * minified IIFE and exported as a string, so the studio can put it inside exported .html files.
 */
function basikPlayer(): Plugin {
  let root = '';
  let cache: string | null = null;
  return {
    name: 'basik-player',
    configResolved(config) {
      root = config.root;
    },
    resolveId(id) {
      return id === PLAYER_ID ? RESOLVED : undefined;
    },
    async load(id) {
      if (id !== RESOLVED) return undefined;
      if (cache === null) {
        const { build } = await import('vite');
        const result = await build({
          root,
          configFile: false,
          logLevel: 'warn',
          publicDir: false,
          build: {
            write: false,
            minify: true,
            emptyOutDir: false,
            lib: { entry: 'src/player/player.ts', formats: ['iife'], name: 'BasikPlayer', fileName: () => 'player.js' },
          },
        });
        const outputs = Array.isArray(result) ? result : [result];
        const chunk = outputs.flatMap((o) => ('output' in o ? o.output : [])).find((o) => o.type === 'chunk');
        if (!chunk || chunk.type !== 'chunk') throw new Error('basik-player: the player build produced no code');
        cache = chunk.code;
      }
      return `export default ${JSON.stringify(cache)};`;
    },
  };
}

export default defineConfig({
  plugins: [react(), basikPlayer()],
  // Relative base so the static build works on GitHub Pages or Cloudflare Pages sub-paths.
  base: './',
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 20000,
    environment: 'node',
  },
});
