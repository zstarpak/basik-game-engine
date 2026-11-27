import { describe, expect, it } from 'vitest';
import { projectToJson } from '../../src/game/project';
import { starterProject } from '../../src/game/starter';
import { handle, PROTOCOL_VERSION } from '../../src/mcp/server';

const call = async (name: string, args: Record<string, unknown>) => {
  const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })) as {
    result: { content: { text: string }[]; isError: boolean };
  };
  return { text: r.result.content[0]!.text, isError: r.result.isError };
};

describe('Basik MCP server', () => {
  it('initializes and lists its tools', async () => {
    expect(await handle({ jsonrpc: '2.0', id: 0, method: 'initialize', params: {} })).toMatchObject({ result: { protocolVersion: PROTOCOL_VERSION, serverInfo: { name: 'basik' } } });
    expect(await handle({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull();
    const list = (await handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' })) as { result: { tools: { name: string }[] } };
    expect(list.result.tools.map((t) => t.name)).toEqual(['run_basic', 'check_basic', 'run_game', 'keywords']);
  });

  it('runs BASIC with input and a statement limit', async () => {
    const ok = await call('run_basic', { program: '10 INPUT A\n20 PRINT A * 2', inputs: ['21'] });
    expect(ok).toEqual({ text: 'STATUS: ended\nSTATEMENTS: 3\n--- SCREEN ---\n? 21\n 42 \n', isError: false });
    expect((await call('run_basic', { program: '10 GOTO 10', maxSteps: 500 })).text).toContain('still running after 500 statements');
    expect(await call('run_basic', { program: '10 PRINT 1/0' })).toMatchObject({ isError: true, text: expect.stringContaining('error 11: Division by zero in 10') });
  });

  it('checks programs and event scripts', async () => {
    expect(await call('check_basic', { source: '10 PRINT "OK"' })).toEqual({ text: 'No syntax errors.', isError: false });
    expect((await call('check_basic', { source: 'X = 2 +', mode: 'script' })).text).toBe('row 1 (line 10), column 8: Missing operand');
    expect((await call('check_basic', { source: 'SPAWN "GHOST", 1, 2', mode: 'script' })).isError).toBe(false);
  });

  it('plays a game with scripted keys', async () => {
    const r = await call('run_game', { frames: 30, keys: [{ frame: 1, key: 'SPACE', down: true }, { frame: 2, key: 'space', down: false }, { frame: 3, key: 'RIGHT', down: true }] });
    const report = JSON.parse(r.text);
    expect(report.scenes).toEqual(['Title', 'Haunt']);
    expect(report.problem).toBeNull();
    expect(report.instances.find((i: { object: string }) => i.object === 'Player').x).toBe(20 + 2 * 28);
    expect((await call('run_game', { project: projectToJson(starterProject()), frames: 5 })).isError).toBe(false);
    expect(await call('run_game', { project: '{not json' })).toMatchObject({ isError: true });
  });

  it('lists keywords and reports unknown tools and bad requests without crashing', async () => {
    expect((await call('keywords', { filter: 'SPAWN' })).text).toContain('SPAWN [Basik engine statement]');
    expect(await call('nope', {})).toEqual({ text: 'Unknown tool: nope', isError: true });
    expect(await handle({ id: 5, method: 'tools/list' })).toMatchObject({ error: { code: -32600 } });
    expect(await handle({ jsonrpc: '2.0', id: 6, method: 'what' })).toMatchObject({ error: { code: -32601 } });
  });
});
