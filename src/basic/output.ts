/**
 * SCREEN 0 text output with the GW-BASIC cursor rules: an 80x25 (or 40x25) cell grid,
 * line wrap, scrolling, 14-column print zones, TAB, SPC, LOCATE and COLOR.
 * Every write also goes to `listener` as plain text, which tests use as a transcript.
 */
import type { TextHost } from './host';
import { GraphicsScreen } from './screen/graphics';
import { GRAPHICS_MODES } from './screen/modes';

export const ZONE_WIDTH = 14;
export const ROWS = 25;

export class TextOutput {
  /** 0-based cursor column. */
  col = 0;
  /** 1-based cursor row. */
  row = 1;
  width = 80;
  fg = 7;
  bg = 0;
  cursorVisible = true;
  /** The function-key bar takes row 25 while it is on (KEY ON), so text scrolls in rows 1-24. */
  keyBar = true;
  /** char code | attribute << 8, where attribute = fg | bg << 4. */
  cells: Uint16Array;
  /** Bumped on every change, so a renderer can skip unchanged frames. */
  version = 0;
  /** Current SCREEN mode; `gfx` is set for graphics modes. */
  mode = 0;
  gfx: GraphicsScreen | null = null;

  constructor(
    private readonly host: TextHost | undefined,
    private readonly listener: (text: string) => void,
  ) {
    this.cells = new Uint16Array(this.width * ROWS);
    this.clearCells();
  }

  get bottom(): number {
    return this.keyBar ? ROWS - 1 : ROWS;
  }

  private attr(): number {
    return (this.fg & 0x1f) | ((this.bg & 0x7) << 4);
  }

  private clearCells(): void {
    this.cells.fill(32 | (this.attr() << 8));
    this.version++;
  }

  private emit(text: string): void {
    if (text.length === 0) return;
    this.host?.write(text);
    this.listener(text);
  }

  private putChar(code: number): void {
    this.cells[(this.row - 1) * this.width + this.col] = (code & 0xff) | (this.attr() << 8);
    this.gfx?.drawChar(this.col, this.row - 1, code & 0xff, this.textColor(), 0);
    this.col++;
  }

  /** Text colour on a graphics screen: the highest attribute in SCREEN 1/2, COLOR fg in SCREEN 7-9. */
  private textColor(): number {
    if (!this.gfx) return this.fg;
    return this.gfx.mode.colors === 16 ? this.fg & 15 : this.gfx.maxColor;
  }

  private lineFeed(): void {
    this.col = 0;
    if (this.row < this.bottom) {
      this.row++;
      return;
    }
    // Scroll rows 1..bottom up by one.
    const w = this.width;
    this.cells.copyWithin(0, w, this.bottom * w);
    this.cells.fill(32 | (this.attr() << 8), (this.bottom - 1) * w, this.bottom * w);
    this.gfx?.scrollText(this.bottom);
  }

  /**
   * SCREEN mode. Returns false for an unknown mode. Changing the mode clears the screen;
   * asking for the current mode does nothing, as in GW-BASIC.
   */
  setMode(mode: number): boolean {
    if (mode !== 0 && !GRAPHICS_MODES.has(mode)) return false;
    if (mode === this.mode) return true;
    this.mode = mode;
    const info = GRAPHICS_MODES.get(mode);
    this.gfx = info ? new GraphicsScreen(info) : null;
    this.fg = info && info.colors === 16 ? 15 : 7;
    this.bg = 0;
    this.width = info ? info.cols : 80;
    this.cells = new Uint16Array(this.width * ROWS);
    this.col = 0;
    this.row = 1;
    this.clearCells();
    return true;
  }

  /** Print text, wrapping at the screen width. "\n" moves to a new line. */
  write(text: string): void {
    let out = '';
    for (const ch of text) {
      if (ch === '\n') {
        out += '\n';
        this.lineFeed();
        continue;
      }
      this.putChar(ch.charCodeAt(0));
      out += ch;
      if (this.col >= this.width) {
        out += '\n';
        this.lineFeed();
      }
    }
    this.version++;
    this.emit(out);
  }

  newline(): void {
    this.lineFeed();
    this.version++;
    this.emit('\n');
  }

  /** Numbers are not split across lines: start a new line first if it will not fit. */
  writeItem(text: string): void {
    if (this.col > 0 && this.col + text.length > this.width) this.newline();
    this.write(text);
  }

  /** PRINT ",": move to the next 14-column zone, or to a new line if none is left. */
  nextZone(): void {
    const next = (Math.floor(this.col / ZONE_WIDTH) + 1) * ZONE_WIDTH;
    if (next + ZONE_WIDTH > this.width) this.newline();
    else this.write(' '.repeat(next - this.col));
  }

  /** TAB(n): move to column n (1-based); to a new line first if already past it. */
  tab(n: number): void {
    const target = (Math.max(1, n) - 1) % this.width;
    if (this.col > target) this.newline();
    if (target > this.col) this.write(' '.repeat(target - this.col));
  }

  /** SPC(n): n spaces (modulo the width). */
  spc(n: number): void {
    this.write(' '.repeat(Math.max(0, n) % this.width));
  }

  cls(): void {
    this.col = 0;
    this.row = 1;
    this.clearCells();
    this.gfx?.clear();
    this.emit('\f');
  }

  /** Returns false when the position is out of range (Illegal function call). */
  locate(row: number | null, col: number | null, cursor: number | null): boolean {
    const r = row ?? this.row;
    const c = col ?? this.col + 1;
    if (r < 1 || r > (this.keyBar ? ROWS - 1 : ROWS) || c < 1 || c > this.width) return false;
    if (cursor !== null && cursor !== 0 && cursor !== 1) return false;
    this.row = r;
    this.col = c - 1;
    if (cursor !== null) this.cursorVisible = cursor === 1;
    this.version++;
    return true;
  }

  /**
   * COLOR. SCREEN 0: foreground (0-31), background (0-15). SCREEN 1: background, palette.
   * SCREEN 7-9: foreground (0-15), background (0-15). SCREEN 2 does not allow COLOR.
   * Returns false for out-of-range values (Illegal function call).
   */
  color(a: number | null, b: number | null): boolean {
    const g = this.gfx;
    if (!g) {
      if ((a !== null && (a < 0 || a > 31)) || (b !== null && (b < 0 || b > 15))) return false;
      if (a !== null) this.fg = a;
      if (b !== null) this.bg = b;
      return true;
    }
    if (g.mode.colors === 2) return false;
    if ((a !== null && (a < 0 || a > 15)) || (b !== null && (b < 0 || b > 255))) return false;
    if (g.mode.colors === 4) {
      g.setCgaColors(a, b);
      return true;
    }
    if (b !== null && b > 15) return false;
    if (a !== null) this.fg = a;
    if (b !== null) g.setBackground(b);
    return true;
  }

  /** WIDTH 40 or 80: clears the screen (in graphics modes it picks the matching mode). */
  setWidth(w: 40 | 80): void {
    if (this.gfx) {
      if (w === this.width) return;
      const swap: Record<number, number> = { 1: 2, 2: 1, 7: 8, 8: 7, 9: 9 };
      if (this.mode === 9) return;
      this.setMode(swap[this.mode]!);
      return;
    }
    this.width = w;
    this.cells = new Uint16Array(w * ROWS);
    this.col = 0;
    this.row = 1;
    this.clearCells();
  }

  setKeyBar(on: boolean): void {
    this.keyBar = on;
    if (this.row > this.bottom) this.row = this.bottom;
    this.version++;
  }

  // ------------------------------------------------------------ screen editor
  // These change the screen without writing to the transcript: the Console uses them
  // for GW-BASIC's full-screen editing, where the text on screen is the edit buffer.

  private setCell(row: number, col: number, cell: number): void {
    this.cells[(row - 1) * this.width + col] = cell;
    if (this.gfx) {
      const attr = cell >> 8;
      const fg = this.gfx.mode.colors === 16 ? attr & 15 : this.gfx.maxColor;
      this.gfx.drawChar(col, row - 1, cell & 0xff, fg, 0);
    }
  }

  private cellAt(row: number, col: number): number {
    return this.cells[(row - 1) * this.width + col] ?? 32;
  }

  private blank(): number {
    return 32 | (this.attr() << 8);
  }

  /** Type a character at the cursor (shifting the row right in insert mode) and advance. */
  typeChar(code: number, insert: boolean): void {
    if (insert) {
      for (let c = this.width - 1; c > this.col; c--) this.setCell(this.row, c, this.cellAt(this.row, c - 1));
    }
    this.setCell(this.row, this.col, (code & 0xff) | (this.attr() << 8));
    this.col++;
    if (this.col >= this.width) this.lineFeed();
    this.version++;
  }

  /** Delete the character under the cursor, pulling the rest of the row left. */
  deleteChar(): void {
    for (let c = this.col; c < this.width - 1; c++) this.setCell(this.row, c, this.cellAt(this.row, c + 1));
    this.setCell(this.row, this.width - 1, this.blank());
    this.version++;
  }

  /** Backspace: delete left of the cursor. */
  backspace(): void {
    if (this.col === 0) {
      if (this.row === 1) return;
      this.row--;
      this.col = this.width - 1;
    } else {
      this.col--;
    }
    this.deleteChar();
  }

  /** Esc: blank the cursor row and go to its start. */
  eraseLine(): void {
    for (let c = 0; c < this.width; c++) this.setCell(this.row, c, this.blank());
    this.col = 0;
    this.version++;
  }

  /** Ctrl+End: blank from the cursor to the end of the row. */
  eraseToEnd(): void {
    for (let c = this.col; c < this.width; c++) this.setCell(this.row, c, this.blank());
    this.version++;
  }

  /** Arrow keys. Left at column 1 goes to the end of the row above; right at the end to the next row. */
  moveCursor(dRow: number, dCol: number): void {
    let col = this.col + dCol;
    let row = this.row + dRow;
    if (col < 0) {
      col = this.width - 1;
      row--;
    } else if (col >= this.width) {
      col = 0;
      row++;
    }
    this.row = Math.max(1, Math.min(this.bottom, row));
    this.col = row < 1 ? 0 : row > this.bottom ? this.width - 1 : col;
    this.version++;
  }

  home(): void {
    this.row = 1;
    this.col = 0;
    this.version++;
  }

  /** End: just past the last non-blank character of the row. */
  endOfLine(): void {
    this.col = Math.min(this.width - 1, this.rowText(this.row).length);
    this.version++;
  }

  /** Text of a row (1-based), trimmed at the right. */
  rowText(row: number, fromCol = 0): string {
    let s = '';
    for (let c = fromCol; c < this.width; c++) s += String.fromCharCode(this.cellAt(row, c) & 0xff);
    return s.replace(/[ \0]+$/, '');
  }

  /** The logical line under the cursor: its row joined with following rows that it wrapped into. */
  logicalLine(fromCol = 0): string {
    let text = this.rowText(this.row, fromCol);
    let r = this.row;
    while (r < this.bottom && (this.cellAt(r, this.width - 1) & 0xff) !== 32 && this.rowText(r + 1) !== '') {
      r++;
      text += this.rowText(r);
    }
    return text;
  }

  /** Move to the start of the row after the logical line under the cursor (Enter). */
  endLogicalLine(): void {
    while (this.row < this.bottom && (this.cellAt(this.row, this.width - 1) & 0xff) !== 32 && this.rowText(this.row + 1) !== '') {
      this.row++;
    }
    this.lineFeed();
    this.version++;
  }

  /** Character code at a 1-based position (for SCREEN(row, col)). */
  charAt(row: number, col: number): number {
    return (this.cells[(row - 1) * this.width + (col - 1)] ?? 32) & 0xff;
  }
}
