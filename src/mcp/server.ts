/**
 * Basik MCP server logic: JSON-RPC 2.0 messages in, responses out. `handle` is pure (no I/O),
 * so it is tested directly; main.ts connects it to stdin/stdout.
 */
import { BasicSession, KEYWORDS } from '../basic';
import { diagnosticsFor } from '../editor/assist';
import { ENGINE_EXTENSIONS } from '../game/engine-api';
import { projectFromJson, type Project } from '../game/project';
import { GameRuntime } from '../game/runtime';
import { starterProject } from '../game/starter';

export const PROTOCOL_VERSION = '2025-06-18';
const MAX_STEPS = 10_000_000;
const MAX_FRAMES = 18_000;

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
export interface RpcMessage {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

const TOOLS = [
  {
    name: 'run_basic',
    description: 'Run a numbered GW-BASIC program headless in the Basik interpreter. Returns the printed text and how it ended.',
    inputSchema: {
      type: 'object',
      properties: {
        program: { type: 'string', description: 'GW-BASIC program, one numbered line per row' },
        inputs: { type: 'array', items: { type: 'string' }, description: 'Lines typed for INPUT / LINE INPUT, in order' },
        maxSteps: { type: 'number', description: `Statement limit (default 1000000, at most ${MAX_STEPS})` },
      },
      required: ['program'],
    },
  },
  {
    name: 'check_basic',
    description: 'Check GW-BASIC source for syntax errors with the Basik parser. mode "program" needs line numbers; "script" is a Basik event script (no line numbers, engine words allowed).',
    inputSchema: {
      type: 'object',
      properties: { source: { type: 'string' }, mode: { type: 'string', enum: ['program', 'script'] } },
      required: ['source'],
    },
  },
  {
    name: 'run_game',
    description: 'Play a Basik project (.basik.json content, or the built-in demo when omitted) for some frames with scripted keys, and report scenes, globals, instances and any BASIC error.',
    inputSchema: {
      type: 'object',
      properties: {
        project: { type: 'string', description: 'Project JSON text; omit for the demo game' },
        frames: { type: 'number', description: `Frames to run (default 300, at most ${MAX_FRAMES})` },
        keys: {
          type: 'array',
          description: 'Key changes: { frame, key, down } with key names like LEFT, RIGHT, SPACE, A',
          items: { type: 'object', properties: { frame: { type: 'number' }, key: { type: 'string' }, down: { type: 'boolean' } }, required: ['frame', 'key', 'down'] },
        },
        seed: { type: 'number' },
      },
    },
  },
  {
    name: 'keywords',
    description: 'List GW-BASIC keywords and Basik engine words with syntax, build status and a description.',
    inputSchema: { type: 'object', properties: { filter: { type: 'string', description: 'Only words containing this text' } } },
  },
];

const text = (t: string, isError = false) => ({ content: [{ type: 'text', text: t }], isError });

function runBasic(args: Record<string, unknown>) {
  const program = String(args.program ?? '');
  const inputs = Array.isArray(args.inputs) ? args.inputs.map(String) : [];
  const maxSteps = Math.min(MAX_STEPS, Math.max(1, Number(args.maxSteps ?? 1_000_000)));
  const s = new BasicSession({ seed: 1 });
  for (const l of inputs) s.pushLine(l);
  const diags = s.loadProgram(program);
  if (diags.some((d) => d.code === 66)) return text(`Every program line needs a line number (row ${diags.find((d) => d.code === 66)!.row + 1}).`, true);
  s.run();
  const r = s.runToCompletion(maxSteps, 10_000);
  const status =
    r.status === 'ended' ? 'ended' : r.status === 'error' ? `error ${r.code}: ${r.message}${r.line !== null ? ` in ${r.line}` : ''}` : r.status === 'yield' ? `waiting for ${r.reason} (no more input given)` : r.status === 'running' ? `still running after ${maxSteps} statements (stopped)` : `stopped (STOP or Break) in ${r.line}`;
  return text(`STATUS: ${status}\nSTATEMENTS: ${s.statementCount}\n--- SCREEN ---\n${s.transcript.replace(/\f/g, '\n[CLS]\n')}`, r.status === 'error');
}

function checkBasic(args: Record<string, unknown>) {
  const mode = args.mode === 'script' ? 'script' : 'program';
  const diags = diagnosticsFor(String(args.source ?? ''), mode, ENGINE_EXTENSIONS);
  if (diags.length === 0) return text('No syntax errors.');
  return text(diags.map((d) => `row ${d.row + 1}${d.line !== null ? ` (line ${d.line})` : ''}, column ${d.column + 1}: ${d.message}`).join('\n'), true);
}

function runGame(args: Record<string, unknown>) {
  let project: Project;
  try {
    project = typeof args.project === 'string' && args.project.trim() ? projectFromJson(args.project) : starterProject();
  } catch (e) {
    return text((e as Error).message, true);
  }
  const frames = Math.min(MAX_FRAMES, Math.max(1, Number(args.frames ?? 300)));
  const keys = (Array.isArray(args.keys) ? args.keys : []) as { frame: number; key: string; down: boolean }[];
  const rt = new GameRuntime(project, { seed: Number(args.seed ?? 1) });
  const scenes: string[] = [rt.scene.name];
  for (let f = 1; f <= frames && rt.status === 'running'; f++) {
    for (const k of keys) {
      if (Number(k.frame) !== f) continue;
      if (k.down) rt.keyDownEvent(String(k.key).toUpperCase());
      else rt.keyUpEvent(String(k.key).toUpperCase());
    }
    rt.step();
    if (scenes[scenes.length - 1] !== rt.scene.name) scenes.push(rt.scene.name);
  }
  const globals = Object.fromEntries([...rt.vars.scalars()].map(([k, v]) => [k.replace(/!$/, ''), v.t === 'str' ? v.s : v.n]));
  const instances = rt.live().slice(0, 50).map((i) => ({ id: i.id, object: i.object.name, x: Math.round(i.x * 100) / 100, y: Math.round(i.y * 100) / 100, props: Object.fromEntries([...i.props].map(([k, v]) => [k, v.t === 'str' ? v.s : v.n])) }));
  const report = { frame: rt.frame, status: rt.status, scenes, problem: rt.problem, globals, instanceCount: rt.live().length, instances };
  return text(JSON.stringify(report, null, 2), rt.status === 'error');
}

function keywords(args: Record<string, unknown>) {
  const f = String(args.filter ?? '').toUpperCase();
  const rows = [
    ...KEYWORDS.map((k) => `${k.name} [${k.priority === 'HW' ? 'not in Basik: needs PC hardware' : k.priority}] ${k.syntax} - ${k.doc}`),
    ...ENGINE_EXTENSIONS.map((e) => `${e.name} [Basik engine ${e.kind}] ${e.doc}`),
  ].filter((r) => r.includes(f));
  return text(rows.join('\n') || 'No matching words.');
}

export async function handle(msg: RpcMessage): Promise<Json | null> {
  const id = (msg.id ?? null) as Json;
  const reply = (result: unknown) => ({ jsonrpc: '2.0', id, result }) as Json;
  const fail = (code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } }) as Json;
  if (msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return fail(-32600, 'Invalid request');
  const isNotification = msg.id === undefined;
  switch (msg.method) {
    case 'initialize':
      return reply({
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: 'basik', version: '1.0.0' },
        instructions: 'Run and check GW-BASIC, and play Basik games headless. Use check_basic before writing BASIC into a project, and run_game to see whether a game works.',
      });
    case 'notifications/initialized':
    case 'notifications/cancelled':
      return null;
    case 'ping':
      return reply({});
    case 'tools/list':
      return reply({ tools: TOOLS });
    case 'tools/call': {
      const name = String(msg.params?.name ?? '');
      const args = (msg.params?.arguments ?? {}) as Record<string, unknown>;
      try {
        if (name === 'run_basic') return reply(runBasic(args));
        if (name === 'check_basic') return reply(checkBasic(args));
        if (name === 'run_game') return reply(runGame(args));
        if (name === 'keywords') return reply(keywords(args));
        return reply(text(`Unknown tool: ${name}`, true));
      } catch (e) {
        return reply(text(`Tool failed: ${(e as Error).message}`, true));
      }
    }
    default:
      return isNotification ? null : fail(-32601, `Method not found: ${msg.method}`);
  }
}
