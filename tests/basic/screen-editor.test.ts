import { describe, expect, it } from 'vitest';
import { TextOutput } from '../../src/basic/output';

const screen = () => new TextOutput(undefined, () => {});
const type = (o: TextOutput, s: string, insert = false) => {
  for (const ch of s) o.typeChar(ch.charCodeAt(0), insert);
};

describe('TextOutput screen editing', () => {
  it('types, moves and reads the logical line', () => {
    const o = screen();
    type(o, '10 PRUNT 1');
    o.moveCursor(0, -5); // onto the U
    o.typeChar('I'.charCodeAt(0), false);
    expect(o.logicalLine()).toBe('10 PRINT 1');
    expect(o.col).toBe(6);
  });

  it('inserts, deletes and backspaces within the row', () => {
    const o = screen();
    type(o, 'PRNT');
    o.moveCursor(0, -2);
    type(o, 'I', true);
    expect(o.rowText(1)).toBe('PRINT');
    o.moveCursor(0, -2); // onto the R
    o.deleteChar();
    expect(o.rowText(1)).toBe('PINT');
    o.backspace();
    expect(o.rowText(1)).toBe('INT');
    o.endOfLine();
    expect(o.col).toBe(3);
  });

  it('erases lines and to the end', () => {
    const o = screen();
    type(o, 'HELLO WORLD');
    o.moveCursor(0, -6);
    o.eraseToEnd();
    expect(o.rowText(1)).toBe('HELLO');
    o.eraseLine();
    expect(o.rowText(1)).toBe('');
    expect(o.col).toBe(0);
  });

  it('wraps long lines and reads them back as one logical line', () => {
    const o = screen();
    const long = `10 PRINT "${'X'.repeat(85)}"`;
    type(o, long);
    expect(o.row).toBe(2);
    o.moveCursor(-1, 0);
    expect(o.logicalLine()).toBe(long);
    o.endLogicalLine();
    expect([o.row, o.col]).toEqual([3, 0]);
  });

  it('does not write to the transcript', () => {
    let transcript = '';
    const o = new TextOutput(undefined, (t) => (transcript += t));
    type(o, 'ABC');
    expect(transcript).toBe('');
  });

  it('edits on graphics screens too', () => {
    const o = screen();
    o.setMode(1);
    type(o, 'HI');
    expect(o.rowText(1)).toBe('HI');
    expect(o.gfx!.pixels.some((p) => p === 3)).toBe(true);
  });
});
