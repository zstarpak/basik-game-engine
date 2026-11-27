/** Basik MCP server over stdio: one JSON-RPC message per line. Logs go to stderr only. */
import { handle, type RpcMessage } from './server';

interface Stream {
  on(event: 'data', cb: (chunk: { toString(): string }) => void): void;
  on(event: 'end', cb: () => void): void;
  setEncoding?(e: string): void;
  write(s: string): void;
}
const proc = (globalThis as unknown as { process: { stdin: Stream; stdout: Stream; stderr: Stream; exit(code: number): void } }).process;

let buffer = '';
proc.stdin.setEncoding?.('utf8');
proc.stdin.on('data', (chunk) => {
  buffer += chunk.toString();
  let nl: number;
  while ((nl = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, nl).trim();
    buffer = buffer.slice(nl + 1);
    if (!line) continue;
    let msg: RpcMessage;
    try {
      msg = JSON.parse(line) as RpcMessage;
    } catch {
      proc.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })}\n`);
      continue;
    }
    void handle(msg).then((res) => {
      if (res !== null) proc.stdout.write(`${JSON.stringify(res)}\n`);
    });
  }
});
proc.stdin.on('end', () => proc.exit(0));
proc.stderr.write('basik mcp server ready\n');
