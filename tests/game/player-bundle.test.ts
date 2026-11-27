/** The standalone player bundle (built by the basik-player Vite plugin) is real, self-contained code. */
import { describe, expect, it } from 'vitest';
import playerJs from 'virtual:basik-player';

describe('player bundle', () => {
  it('is one script with the runtime inside and no imports or network calls', () => {
    expect(playerJs.length).toBeGreaterThan(20_000);
    expect(playerJs).toContain('basik-project');
    expect(playerJs).not.toMatch(/\bimport\s*\(|^\s*import\s|\brequire\(/m);
    expect(playerJs).not.toMatch(/\bfetch\(|XMLHttpRequest|https?:\/\/(?!www\.w3\.org)/);
    expect(() => new Function(playerJs)).not.toThrow(); // parses as plain script
  });
});
