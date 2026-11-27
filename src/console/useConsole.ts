/**
 * Console behaviour: GW-BASIC's full-screen editor, the Ok prompt, INPUT, AUTO, EDIT,
 * soft keys, paste and Break, driving a BasicSession one time slice per animation frame.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BasicSession, type FileStore, type SoundHost } from '../basic';

const FRAME_MS = 10;
const BUDGET = 2000;
const PASTE_CHARS_PER_FRAME = 4000;

export const BANNER = ['Basik BASIC 1.0 (GW-BASIC 3.23 compatible) - runs entirely in your browser', '60300 Bytes free'];

const SCAN: Record<string, number> = {
  ArrowUp: 72, ArrowDown: 80, ArrowLeft: 75, ArrowRight: 77, Home: 71, End: 79, PageUp: 73, PageDown: 81, Insert: 82, Delete: 83,
};

export interface ConsoleKey {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
}

export interface ConsoleApi {
  readonly session: BasicSession;
  readonly insert: boolean;
  readonly editing: boolean;
  readonly tick: number;
  /** Handle a key; returns true when it was used (so the page should not act on it). */
  onKey(e: ConsoleKey): boolean;
  /** Type text as if from the keyboard; "\n" presses Enter. */
  typeText(text: string): void;
  /** Replace the program with `text` and RUN it. */
  runProgram(text: string): void;
}

export function useConsole(opts: { files: FileStore; sound: SoundHost }): ConsoleApi {
  const session = useMemo(
    () => new BasicSession({ host: { files: opts.files, sound: opts.sound }, echoInput: false }),
    [opts.files, opts.sound],
  );
  const out = session.screen;
  const [tick, setTick] = useState(0);
  const [insert, setInsert] = useState(false);
  const running = useRef(false);
  /** Where INPUT started typing, while the program waits for a line. */
  const inputStart = useRef<{ row: number; col: number } | null>(null);
  const auto = useRef<{ next: number; step: number } | null>(null);
  const pending = useRef('');
  const lastVersion = useRef(-1);

  const ok = useCallback(() => {
    if (out.col > 0) out.newline();
    out.write('Ok');
    out.newline();
  }, [out]);

  const banner = useCallback(() => {
    for (const line of BANNER) {
      out.write(line);
      out.newline();
    }
    ok();
  }, [out, ok]);

  const showAutoNumber = useCallback(() => {
    const a = auto.current;
    if (!a) return;
    if (a.next > 65529) {
      auto.current = null;
      ok();
      return;
    }
    const prefix = `${a.next}${session.program.has(a.next) ? '*' : ' '}`;
    for (const ch of prefix) out.typeChar(ch.charCodeAt(0), false);
  }, [out, ok, session]);

  /** After a program or direct statement finishes: act on AUTO/EDIT/SYSTEM, else print Ok. */
  const finished = useCallback(() => {
    running.current = false;
    inputStart.current = null;
    const req = session.takeConsoleRequest();
    if (req?.kind === 'auto') {
      auto.current = { next: req.next, step: req.step };
      showAutoNumber();
    } else if (req?.kind === 'edit') {
      if (out.col > 0) out.newline();
      const startRow = out.row;
      out.write(req.text);
      const rows = Math.floor(req.text.length / out.width);
      out.row = Math.max(1, Math.min(startRow, out.row - rows));
      out.col = 0;
    } else if (req?.kind === 'system') {
      session.reset();
      out.cls();
      banner();
    } else {
      ok();
    }
  }, [session, out, ok, banner, showAutoNumber]);

  const submit = useCallback(
    (line: string) => {
      if (line.trim() === '') return;
      const r = session.enter(line);
      if (r.kind === 'started') running.current = true;
      else if (r.kind === 'error') {
        out.write(r.message);
        out.newline();
      }
    },
    [session, out],
  );

  const enter = useCallback(() => {
    const start = inputStart.current;
    if (running.current && start) {
      // INPUT: the text typed since the prompt.
      const savedRow = out.row;
      out.row = start.row;
      const text = out.logicalLine(start.col);
      out.row = savedRow;
      out.endLogicalLine();
      inputStart.current = null;
      session.pushLine(text);
      return;
    }
    if (running.current) return;
    const line = out.logicalLine();
    out.endLogicalLine();
    const a = auto.current;
    if (a) {
      const m = /^\s*(\d+)[ *]?(.*)$/.exec(line);
      const body = m?.[2]?.trim() ?? '';
      if (m && Number(m[1]) === a.next && body === '') {
        // Enter on an AUTO number alone keeps any existing line.
      } else {
        submit(m && Number(m[1]) === a.next ? `${m[1]} ${m[2]}` : line);
      }
      a.next += a.step;
      if (!running.current) showAutoNumber();
      return;
    }
    submit(line);
  }, [out, session, submit, showAutoNumber]);

  const typeChar = useCallback(
    (ch: string) => {
      if (ch === '\r' || ch === '\n') enter();
      else out.typeChar(ch.charCodeAt(0) & 0xff, insert);
    },
    [enter, out, insert],
  );

  // Start-up banner, once per session. (StrictMode runs effects twice, and hot reloading
  // can create a new session while keeping refs, so remember which session got it.)
  const bannerShown = useRef<BasicSession | null>(null);
  useEffect(() => {
    if (bannerShown.current === session) return;
    bannerShown.current = session;
    banner();
  }, [banner, session]);

  // Interpreter loop: a time slice per animation frame, plus pasted text.
  useEffect(() => {
    let frame = 0;
    const loop = () => {
      if (running.current) {
        const until = performance.now() + FRAME_MS;
        let status = 'running';
        while (status === 'running' && performance.now() < until) {
          const r = session.step(BUDGET);
          status = r.status;
          if (r.status === 'yield' && r.reason === 'input' && !inputStart.current) {
            inputStart.current = { row: out.row, col: out.col };
          }
        }
        if (status === 'ended' || status === 'error' || status === 'stopped') finished();
      }
      let budget = PASTE_CHARS_PER_FRAME;
      while (pending.current.length > 0 && budget-- > 0 && (!running.current || inputStart.current)) {
        const ch = pending.current[0]!;
        pending.current = pending.current.slice(1);
        typeChar(ch);
      }
      const version = out.version + (out.gfx?.version ?? 0) * 1e6;
      if (version !== lastVersion.current) {
        lastVersion.current = version;
        setTick((t) => t + 1);
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [session, out, finished, typeChar]);

  const editing = !running.current || inputStart.current !== null;

  const onKey = useCallback(
    (e: ConsoleKey): boolean => {
      const { key } = e;
      if ((e.ctrlKey && (key === 'c' || key === 'C')) || key === 'Pause' || key === 'Cancel') {
        if (running.current) session.break();
        else {
          // Ctrl+Break at the prompt or in AUTO: drop the line being typed.
          pending.current = '';
          if (auto.current) {
            auto.current = null;
            out.endLogicalLine();
            ok();
          } else out.endLogicalLine();
        }
        return true;
      }
      const fn = /^F(\d+)$/.exec(key);
      if (fn && Number(fn[1]) <= 10) {
        const n = Number(fn[1]);
        if (editing) for (const ch of session.softKeys[n - 1] ?? '') typeChar(ch);
        else session.pushKey(`\0${String.fromCharCode(58 + n)}`);
        return true;
      }
      if (!editing) {
        // A running program reads keys with INKEY$, INPUT$ and ON KEY.
        if (key.length === 1 && !e.ctrlKey && !e.metaKey) session.pushKey(key);
        else if (key === 'Enter') session.pushKey('\r');
        else if (key === 'Escape') session.pushKey('\x1b');
        else if (key === 'Backspace') session.pushKey('\b');
        else if (key === 'Tab') session.pushKey('\t');
        else if (SCAN[key] !== undefined) session.pushKey(`\0${String.fromCharCode(SCAN[key]!)}`);
        else return false;
        return true;
      }
      switch (key) {
        case 'Enter':
          enter();
          return true;
        case 'Backspace':
          out.backspace();
          return true;
        case 'Delete':
          out.deleteChar();
          return true;
        case 'Escape':
          out.eraseLine();
          return true;
        case 'Insert':
          setInsert((v) => !v);
          return true;
        case 'ArrowLeft':
          out.moveCursor(0, -1);
          return true;
        case 'ArrowRight':
          out.moveCursor(0, 1);
          return true;
        case 'ArrowUp':
          if (!inputStart.current) out.moveCursor(-1, 0);
          return true;
        case 'ArrowDown':
          if (!inputStart.current) out.moveCursor(1, 0);
          return true;
        case 'Home':
          if (e.ctrlKey && !inputStart.current) out.cls();
          else if (!inputStart.current) out.home();
          return true;
        case 'End':
          if (e.ctrlKey) out.eraseToEnd();
          else out.endOfLine();
          return true;
        case 'Tab':
          return false; // leave focus navigation to the browser
        default:
          if (key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
            typeChar(key);
            return true;
          }
          return false;
      }
    },
    [session, out, editing, typeChar, enter, ok],
  );

  const typeText = useCallback((text: string) => {
    pending.current += text.replace(/\r\n?/g, '\n');
  }, []);

  const runProgram = useCallback(
    (text: string) => {
      if (running.current) session.break();
      auto.current = null;
      const diags = session.loadProgram(text);
      if (out.col > 0) out.newline();
      // Show the run on screen, as if RUN had been typed at the prompt.
      out.write('RUN');
      out.newline();
      for (const d of diags) {
        out.write(`${d.message}${d.line !== null ? ` in ${d.line}` : ` (row ${d.row + 1})`}`);
        out.newline();
      }
      session.run();
      running.current = true;
    },
    [session, out],
  );

  return { session, insert, editing, tick, onKey, typeText, runProgram };
}
