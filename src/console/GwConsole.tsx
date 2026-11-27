/**
 * The GW-BASIC console page: the screen (with full-screen editing), and a code editor
 * that shows the program and can run it. Behaviour lives in useConsole.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { BasicEditor } from '../editor/BasicEditor';
import { CGA_COLORS, cp437 } from './cp437';
import { GfxCanvas } from './GfxCanvas';
import { LocalFileStore } from './local-file-store';
import { SAMPLES } from './samples';
import { useConsole } from './useConsole';
import { WebSound } from './web-sound';

const ROWS = 25;

export function GwConsole() {
  const files = useMemo(() => new LocalFileStore(), []);
  const sound = useMemo(() => new WebSound(), []);
  const con = useConsole({ files, sound });
  const { session, editing, insert } = con;
  const out = session.screen;
  const screenRef = useRef<HTMLDivElement>(null);
  const [blinkOn, setBlinkOn] = useState(true);
  const [code, setCode] = useState('');
  const [showEditor, setShowEditor] = useState(true);

  useEffect(() => {
    screenRef.current?.focus();
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return; // steady cursor
    const t = setInterval(() => setBlinkOn((b) => !b), 500);
    return () => clearInterval(t);
  }, []);

  // Show the program in the editor when it changes (typed lines, LOAD, RENUM ...), but not while it runs.
  const programVersion = session.program.version;
  const running = session.running;
  useEffect(() => {
    if (!running) setCode(session.list().join('\n'));
  }, [programVersion, running, session]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (con.onKey(e)) e.preventDefault();
  };

  const onPaste = (e: ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    con.typeText(e.clipboardData.getData('text'));
  };

  const loadSample = (name: string) => {
    const sample = SAMPLES.find((s) => s.name === name);
    if (!sample) return;
    con.typeText(['NEW', ...sample.source.trim().split('\n'), 'LIST', ''].join('\n'));
    screenRef.current?.focus();
  };

  const run = useCallback(() => {
    con.runProgram(code);
    screenRef.current?.focus();
  }, [con, code]);

  // Compose the text screen with the cursor and the soft-key bar.
  const width = out.width;
  const cells = Uint16Array.from(out.cells);
  if (out.keyBar) {
    // Ten 8-column slots (five on a 40-column screen): the digit, then the first 6 characters
    // of the key in reverse video, then a gap. Enter shows as the CP437 arrow (code 27).
    const slots = width === 80 ? 10 : 5;
    const base = (ROWS - 1) * width;
    for (let c = 0; c < width; c++) cells[base + c] = 32 | (0x07 << 8);
    for (let i = 0; i < slots; i++) {
      const label = (session.softKeys[i] ?? '').replace(/\r/g, '\x1b').slice(0, 6).padEnd(6);
      const at = base + i * 8;
      cells[at] = (48 + ((i + 1) % 10)) | (0x07 << 8);
      for (let j = 0; j < 6; j++) cells[at + 1 + j] = (label.charCodeAt(j) & 0xff) | (0x70 << 8);
    }
  }
  const showCursor = editing && out.cursorVisible && blinkOn;
  const cursorRow = out.row - 1;
  const cursorCol = Math.min(out.col, width - 1);

  const rows = [];
  for (let r = 0; r < ROWS; r++) {
    const spans = [];
    let c = 0;
    while (c < width) {
      const start = c;
      const attr = cells[r * width + c]! >> 8;
      const atCursor = (col: number) => showCursor && r === cursorRow && col === cursorCol;
      let text = '';
      if (atCursor(c)) {
        text = cp437(cells[r * width + c]! & 0xff);
        c++;
      } else {
        while (c < width && cells[r * width + c]! >> 8 === attr && !atCursor(c)) {
          text += cp437(cells[r * width + c]! & 0xff);
          c++;
        }
      }
      spans.push(
        <span
          key={start}
          className={atCursor(start) ? (insert ? 'gw-cursor-insert' : 'gw-cursor') : undefined}
          style={{ color: CGA_COLORS[attr & 0x0f], backgroundColor: CGA_COLORS[(attr >> 4) & 0x07] }}
        >
          {text}
        </span>,
      );
    }
    rows.push(
      <div key={r} className="gw-row">
        {spans}
      </div>,
    );
  }

  return (
    <div className="gw-wrap">
      <div className="gw-toolbar">
        <strong>Basik · GW-BASIC console</strong>
        <label>
          Load example{' '}
          <select value="" onChange={(e) => loadSample(e.target.value)} aria-label="Load an example program">
            <option value="" disabled>
              choose…
            </option>
            {SAMPLES.map((s) => (
              <option key={s.name} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => setShowEditor((v) => !v)} aria-pressed={showEditor}>
          {showEditor ? 'Hide editor' : 'Show editor'}
        </button>
        <span className="gw-hint">F2 runs · Ctrl+C breaks · arrows move · Ins inserts · edit a listed line and press Enter</span>
      </div>
      <div className="gw-main">
        <div
          ref={screenRef}
          className="gw-screen"
          tabIndex={0}
          role="textbox"
          aria-label="GW-BASIC screen. Type BASIC statements and press Enter."
          aria-multiline="true"
          onKeyDown={onKeyDown}
          onPaste={onPaste}
        >
          {out.gfx ? <GfxCanvas out={out} buffer="" editing={editing} blinkOn={blinkOn} /> : rows}
        </div>
        {showEditor && (
          <section className="gw-editor" aria-label="Program editor">
            <div className="gw-editor-bar">
              <span>Program</span>
              <button type="button" onClick={run} title="Load this text as the program and RUN it (Ctrl+Enter)">
                ▶ Run
              </button>
            </div>
            <BasicEditor value={code} onChange={setCode} mode="program" label="GW-BASIC program editor" onRun={run} />
          </section>
        )}
      </div>
    </div>
  );
}
