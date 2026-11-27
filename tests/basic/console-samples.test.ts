/** The console's example programs load cleanly and run headless. */
import { describe, expect, it } from 'vitest';
import { SAMPLES } from '../../src/console/samples';
import { newSession } from './test-host';

describe('console example programs', () => {
  it.each(SAMPLES.map((s) => [s.name, s.source] as const))('%s loads and runs', (_name, source) => {
    const s = newSession({
      inputs: Array.from({ length: 100 }, (_, i) => String(i + 1)),
      keys: ['a', 'b', 'Q'],
    });
    expect(s.loadProgram(source.trim())).toEqual([]);
    s.run();
    const r = s.runToCompletion(1_000_000, 1000);
    expect(r.status, s.transcript).not.toBe('error');
    expect(r.status).toBe('ended');
  });
});
