/**
 * Sequential files: OPEN, CLOSE, PRINT #, WRITE #, INPUT #, LINE INPUT #, EOF, LOF, LOC,
 * KILL and NAME, over a FileStore the Host supplies (in memory by default; the storage
 * spec persists it). Text is stored one byte per character, lines end with CR LF.
 */
import { BasicError, ErrorCode } from './errors';
import { ZONE_WIDTH } from './output';

export interface FileStore {
  read(name: string): Uint8Array | undefined;
  write(name: string, data: Uint8Array): void;
  remove(name: string): boolean;
  rename(from: string, to: string): boolean;
  list(): string[];
}

export class MemoryFileStore implements FileStore {
  private readonly files = new Map<string, Uint8Array>();
  read(name: string) {
    return this.files.get(name);
  }
  write(name: string, data: Uint8Array) {
    this.files.set(name, data);
  }
  remove(name: string) {
    return this.files.delete(name);
  }
  rename(from: string, to: string) {
    const d = this.files.get(from);
    if (!d || this.files.has(to)) return false;
    this.files.delete(from);
    this.files.set(to, d);
    return true;
  }
  list() {
    return [...this.files.keys()].sort();
  }
}

/** Anything PRINT can write to: the screen or a file. */
export interface Printer {
  readonly col: number;
  write(text: string): void;
  newline(): void;
  writeItem(text: string): void;
  nextZone(): void;
  tab(n: number): void;
  spc(n: number): void;
}

const fail = (code: number): never => {
  throw new BasicError(code);
};

export const bytesToText = (b: Uint8Array): string => String.fromCharCode(...b);
export const textToBytes = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff);

/** Upper-case 8.3-style name check; returns the normalised name. */
export function normaliseFileName(name: string): string {
  const n = name.trim().toUpperCase();
  if (n === '' || n.length > 64 || /[*?"<>|]/.test(n)) fail(ErrorCode.BadFileName);
  return n;
}

type Mode = 'I' | 'O' | 'A';

/** A random-access file: fixed-length records and one record buffer. */
class RandomFile {
  buffer: string;
  /** Last record read or written (LOC). */
  last = 0;
  /** The last GET was past the end of the file (EOF). */
  pastEnd = false;
  fielded = 0;

  constructor(
    readonly name: string,
    readonly reclen: number,
    public data: string,
  ) {
    this.buffer = ' '.repeat(reclen);
  }
}

class OpenFile implements Printer {
  col = 0;
  pos = 0;

  constructor(
    readonly name: string,
    readonly mode: Mode,
    public text: string,
  ) {}

  write(s: string): void {
    this.text += s;
    const nl = s.lastIndexOf('\n');
    this.col = nl === -1 ? this.col + s.length : s.length - nl - 1;
  }
  newline(): void {
    this.text += '\r\n';
    this.col = 0;
  }
  writeItem(s: string): void {
    this.write(s);
  }
  nextZone(): void {
    const next = (Math.floor(this.col / ZONE_WIDTH) + 1) * ZONE_WIDTH;
    this.write(' '.repeat(next - this.col));
  }
  tab(n: number): void {
    const target = Math.max(1, n) - 1;
    if (this.col > target) this.newline();
    this.write(' '.repeat(Math.max(0, target - this.col)));
  }
  spc(n: number): void {
    this.write(' '.repeat(Math.max(0, n)));
  }
}

export class FileTable {
  private readonly open = new Map<number, OpenFile>();
  private readonly random = new Map<number, RandomFile>();

  constructor(readonly store: FileStore) {}

  private get(n: number): OpenFile {
    if (n < 1 || n > 255) fail(ErrorCode.BadFileNumber);
    if (this.random.has(n)) fail(ErrorCode.BadFileMode);
    return this.open.get(n) ?? fail(ErrorCode.BadFileNumber);
  }

  private isOpen(name: string): boolean {
    return [...this.open.values(), ...this.random.values()].some((f) => f.name === name);
  }

  /** OPEN: mode is I, O, A or R (random access, with a record length). */
  openFile(mode: string, n: number, rawName: string, reclen = 128): void {
    const m = mode.toUpperCase()[0];
    if (m !== 'I' && m !== 'O' && m !== 'A' && m !== 'R') fail(ErrorCode.BadFileMode);
    if (n < 1 || n > 15) fail(ErrorCode.BadFileNumber);
    if (this.open.has(n) || this.random.has(n)) fail(ErrorCode.FileAlreadyOpen);
    const name = normaliseFileName(rawName);
    if (m === 'R') {
      if (reclen < 1 || reclen > 32767) fail(ErrorCode.IllegalFunctionCall);
      if (this.isOpen(name)) fail(ErrorCode.FileAlreadyOpen);
      const existing = this.store.read(name);
      this.random.set(n, new RandomFile(name, reclen, existing ? bytesToText(existing) : ''));
      if (!existing) this.store.write(name, new Uint8Array());
      return;
    }
    if (m !== 'I' && this.isOpen(name)) fail(ErrorCode.FileAlreadyOpen);
    const existing = this.store.read(name);
    if (m === 'I' && !existing) fail(ErrorCode.FileNotFound);
    const text = m === 'O' ? '' : existing ? bytesToText(existing) : '';
    this.open.set(n, new OpenFile(name, m as Mode, text));
    if (m === 'O') this.store.write(name, new Uint8Array());
  }

  close(n?: number): void {
    const numbers = n === undefined ? [...this.open.keys(), ...this.random.keys()] : [n];
    for (const k of numbers) {
      const r = this.random.get(k);
      if (r) {
        this.store.write(r.name, textToBytes(r.data));
        this.random.delete(k);
        continue;
      }
      const f = this.open.get(k);
      if (!f) continue;
      if (f.mode !== 'I') this.store.write(f.name, textToBytes(f.text));
      this.open.delete(k);
    }
  }

  // ------------------------------------------------------------ random access

  private randomFile(n: number): RandomFile {
    if (n < 1 || n > 255) fail(ErrorCode.BadFileNumber);
    if (this.open.has(n)) fail(ErrorCode.BadFileMode);
    return this.random.get(n) ?? fail(ErrorCode.BadFileNumber);
  }

  isRandom(n: number): boolean {
    return this.random.has(n);
  }

  /** FIELD: lay out widths in the record buffer; returns each field's offset. */
  field(n: number, widths: readonly number[]): number[] {
    const f = this.randomFile(n);
    let offset = 0;
    const offsets = widths.map((w) => {
      if (w < 0 || w > 255) fail(ErrorCode.IllegalFunctionCall);
      const at = offset;
      offset += w;
      return at;
    });
    if (offset > f.reclen) fail(ErrorCode.FieldOverflow);
    f.fielded = Math.max(f.fielded, offset);
    return offsets;
  }

  fieldText(n: number, offset: number, width: number): string {
    return this.randomFile(n).buffer.slice(offset, offset + width);
  }

  /** LSET / RSET into the record buffer. */
  setField(n: number, offset: number, width: number, text: string, right: boolean): string {
    const f = this.randomFile(n);
    const t = right ? text.slice(0, width).padStart(width) : text.slice(0, width).padEnd(width);
    f.buffer = f.buffer.slice(0, offset) + t + f.buffer.slice(offset + width);
    return t;
  }

  private record(f: RandomFile, rec: number | null): number {
    const r = rec ?? f.last + 1;
    if (r < 1 || r > 16777215) fail(ErrorCode.BadRecordNumber);
    return r;
  }

  /** GET #n [, record]: read a record into the buffer. */
  getRecord(n: number, rec: number | null): void {
    const f = this.randomFile(n);
    const r = this.record(f, rec);
    const start = (r - 1) * f.reclen;
    f.pastEnd = start >= f.data.length;
    f.buffer = f.data.slice(start, start + f.reclen).padEnd(f.reclen, '\0');
    f.last = r;
  }

  /** PUT #n [, record]: write the buffer as a record. */
  putRecord(n: number, rec: number | null): void {
    const f = this.randomFile(n);
    const r = this.record(f, rec);
    const start = (r - 1) * f.reclen;
    const data = f.data.padEnd(start, '\0');
    f.data = data.slice(0, start) + f.buffer + data.slice(start + f.reclen);
    f.last = r;
    this.store.write(f.name, textToBytes(f.data));
  }

  closeAll(): void {
    this.close();
  }

  /** The file as a PRINT target (must be open for output or append). */
  printer(n: number): Printer {
    const f = this.get(n);
    if (f.mode === 'I') fail(ErrorCode.BadFileMode);
    return f;
  }

  private reader(n: number): OpenFile {
    const f = this.get(n);
    if (f.mode !== 'I') fail(ErrorCode.BadFileMode);
    return f;
  }

  /** One INPUT # field: quoted, or up to the next comma or line end. */
  readField(n: number): { text: string; quoted: boolean } {
    const f = this.reader(n);
    const t = f.text;
    while (f.pos < t.length && ' \r\n\t'.includes(t[f.pos]!)) f.pos++;
    if (f.pos >= t.length || t[f.pos] === '\x1a') fail(ErrorCode.InputPastEnd);
    let text: string;
    let quoted = false;
    if (t[f.pos] === '"') {
      const close = t.indexOf('"', f.pos + 1);
      const end = close === -1 ? t.length : close;
      text = t.slice(f.pos + 1, end);
      quoted = true;
      f.pos = close === -1 ? t.length : close + 1;
    } else {
      let end = f.pos;
      while (end < t.length && t[end] !== ',' && t[end] !== '\r' && t[end] !== '\n') end++;
      text = t.slice(f.pos, end).trim();
      f.pos = end;
    }
    while (f.pos < t.length && t[f.pos] === ' ') f.pos++;
    // The field ends at a comma or at the end of the line; either way it is used up.
    if (t[f.pos] === ',') f.pos++;
    else if (t[f.pos] === '\r') f.pos += t[f.pos + 1] === '\n' ? 2 : 1;
    else if (t[f.pos] === '\n') f.pos++;
    return { text, quoted };
  }

  /** LINE INPUT #: the rest of the current line. */
  readLine(n: number): string {
    const f = this.reader(n);
    const t = f.text;
    if (f.pos >= t.length) fail(ErrorCode.InputPastEnd);
    let end = t.indexOf('\n', f.pos);
    if (end === -1) end = t.length;
    const line = t.slice(f.pos, end).replace(/\r$/, '');
    f.pos = end + 1;
    return line.slice(0, 255);
  }

  eof(n: number): boolean {
    const r = this.random.get(n);
    if (r) return r.pastEnd;
    const f = this.get(n);
    if (f.mode !== 'I') return true;
    let p = f.pos;
    while (p < f.text.length && (f.text[p] === '\r' || f.text[p] === '\n')) p++;
    return p >= f.text.length || f.text[p] === '\x1a';
  }

  lof(n: number): number {
    const r = this.random.get(n);
    if (r) return r.data.length;
    return this.get(n).text.length;
  }

  /** LOC: the last record for random files; 128-byte blocks read or written for sequential ones. */
  loc(n: number): number {
    const r = this.random.get(n);
    if (r) return r.last;
    const f = this.get(n);
    return Math.floor((f.mode === 'I' ? f.pos : f.text.length) / 128);
  }

  kill(rawName: string): void {
    const name = normaliseFileName(rawName);
    if (this.isOpen(name)) fail(ErrorCode.FileAlreadyOpen);
    if (!this.store.remove(name)) fail(ErrorCode.FileNotFound);
  }

  rename(rawFrom: string, rawTo: string): void {
    const from = normaliseFileName(rawFrom);
    const to = normaliseFileName(rawTo);
    if (!this.store.read(from)) fail(ErrorCode.FileNotFound);
    if (this.store.read(to)) fail(ErrorCode.FileAlreadyExists);
    this.store.rename(from, to);
  }
}
