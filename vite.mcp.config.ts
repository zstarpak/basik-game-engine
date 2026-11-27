/** Builds the Basik MCP server (src/mcp/main.ts) into one Node ES module: dist-mcp/basik-mcp.mjs. */
import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'dist-mcp',
    emptyOutDir: true,
    target: 'node22',
    minify: false,
    lib: { entry: 'src/mcp/main.ts', formats: ['es'], fileName: () => 'basik-mcp.mjs' },
  },
});
