import { describe, expect, it } from 'vitest';
import { detokenize, lexLine, type Token } from '../../src/basic/lexer';

const kinds = (src: string) => lexLine(src).tokens.map((t) => `${t.kind}:${t.value}`);
const only = (src: string): Token => {
  const { tokens } = lexLine(src);
  expect(tokens).toHaveLength(1);
  return tokens[0]!;
};

describe('line numbers', () => {
  it('reads a leading line number', () => {
    const line = lexLine('10 PRINT "HI"');
    expect(line.lineNumber).toBe(10);
    expect(line.tokens.map((t) => t.kind)).toEqual(['keyword', 'string']);
  });

  it('has no line number in direct mode', () => {
    expect(lexLine('PRINT 1').lineNumber).toBeNull();
  });

  it('accepts a line number with nothing after it', () => {
    const line = lexLine('  250  ');
    expect(line.lineNumber).toBe(250);
    expect(line.tokens).toHaveLength(0);
  });

  it('keeps numbers above 65529 for the program store to reject', () => {
    expect(lexLine('70000 END').lineNumber).toBe(70000);
  });
});

describe('words', () => {
  it('upper-cases keywords and names', () => {
    expect(kinds('print score')).toEqual(['keyword:PRINT', 'ident:SCORE']);
  });

  it('needs a word boundary for keywords (FORI=1TO10 is a name)', () => {
    expect(kinds('FORI=1TO10')).toEqual(['ident:FORI', 'op:=', 'number:1', 'ident:TO10']);
  });

  it('keeps embedded reserved words inside names', () => {
    expect(only('TOTAL').kind).toBe('ident');
    expect(only('PRINTER').kind).toBe('ident');
    expect(only('ANDY').kind).toBe('ident');
  });

  it('accepts periods and digits in names, and type suffixes', () => {
    expect(kinds('PLAYER.X A1$ N% S! D#')).toEqual([
      'ident:PLAYER.X', 'ident:A1$', 'ident:N%', 'ident:S!', 'ident:D#',
    ]);
  });

  it('rejects names longer than 40 characters', () => {
    expect(only('A'.repeat(40)).kind).toBe('ident');
    expect(only('A'.repeat(41)).kind).toBe('error');
  });

  it('reads $ keywords as one token', () => {
    expect(kinds('CHR$(65)+LEFT$(A$,1)')).toEqual([
      'keyword:CHR$', 'op:(', 'number:65', 'op:)', 'op:+', 'keyword:LEFT$', 'op:(', 'ident:A$', 'op:,', 'number:1', 'op:)',
    ]);
  });

  it('does not take # as a suffix of a keyword (PRINT#1)', () => {
    expect(kinds('PRINT#1,A')).toEqual(['keyword:PRINT', 'op:#', 'number:1', 'op:,', 'ident:A']);
    expect(kinds('INPUT#2,B$')).toEqual(['keyword:INPUT', 'op:#', 'number:2', 'op:,', 'ident:B$']);
  });

  it('splits line-number keywords glued to digits (GOTO100)', () => {
    expect(kinds('IF A THEN100 ELSE200')).toEqual([
      'keyword:IF', 'ident:A', 'keyword:THEN', 'number:100', 'keyword:ELSE', 'number:200',
    ]);
    expect(kinds('GOSUB500')).toEqual(['keyword:GOSUB', 'number:500']);
  });

  it('does not split names that only look like keywords plus digits', () => {
    expect(only('LOG10').kind).toBe('ident');
    expect(only('TO1').kind).toBe('ident');
  });

  it('reads FN names as user function calls', () => {
    expect(kinds('FNAREA(R) FNX$')).toEqual(['fn:AREA', 'op:(', 'ident:R', 'op:)', 'fn:X$']);
    expect(kinds('DEF FN')).toEqual(['keyword:DEF', 'keyword:FN']);
  });

  it('uses registered extension names as keywords', () => {
    const keywords = new Set(['PRINT', 'SPAWN']);
    expect(lexLine('spawn "BAT"', { keywords }).tokens[0]).toMatchObject({ kind: 'keyword', value: 'SPAWN' });
  });
});

describe('shorthands and comments', () => {
  it('reads ? as PRINT', () => {
    expect(kinds('?A')).toEqual(['keyword:PRINT', 'ident:A']);
  });

  it("reads ' as a comment to the end of the line", () => {
    expect(kinds("X=1 ' set x: really")).toEqual(['ident:X', 'op:=', 'number:1', "comment: set x: really"]);
  });

  it('REM swallows the rest of the line, colons included', () => {
    expect(kinds('REM hello: PRINT 1')).toEqual(['keyword:REM', 'comment: hello: PRINT 1']);
    expect(kinds('REM')).toEqual(['keyword:REM']);
  });

  it('DATA keeps raw text up to an unquoted colon', () => {
    expect(kinds('DATA 1, "a:b", fred : PRINT')).toEqual([
      'keyword:DATA', 'data: 1, "a:b", fred ', 'op::', 'keyword:PRINT',
    ]);
  });
});

describe('numbers', () => {
  // A line that starts with digits is a line number, so lex the literal after PRINT.
  const num = (src: string) => {
    const { tokens } = lexLine(`PRINT ${src}`);
    expect(tokens).toHaveLength(2);
    const t = tokens[1]!;
    return { kind: t.kind, num: t.num, type: t.numType, err: t.errorCode };
  };

  it('types plain literals like GW-BASIC', () => {
    expect(num('42')).toMatchObject({ num: 42, type: 'int' });
    expect(num('32767')).toMatchObject({ num: 32767, type: 'int' });
    expect(num('32768')).toMatchObject({ num: 32768, type: 'sng' });
    expect(num('1.5')).toMatchObject({ num: 1.5, type: 'sng' });
    expect(num('.5')).toMatchObject({ num: 0.5, type: 'sng' });
    expect(num('12345678')).toMatchObject({ num: 12345678, type: 'dbl' });
  });

  it('reads exponents', () => {
    expect(num('1E3')).toMatchObject({ num: 1000, type: 'sng' });
    expect(num('2.5e-2')).toMatchObject({ num: Math.fround(0.025), type: 'sng' });
    expect(num('1D10')).toMatchObject({ num: 1e10, type: 'dbl' });
  });

  it('reads type suffixes', () => {
    expect(num('7%')).toMatchObject({ num: 7, type: 'int' });
    expect(num('7!')).toMatchObject({ num: 7, type: 'sng' });
    expect(num('0.1#')).toMatchObject({ num: 0.1, type: 'dbl' });
    expect(num('0.1!')).toMatchObject({ num: Math.fround(0.1), type: 'sng' });
  });

  it('raises Overflow for an integer literal out of range', () => {
    expect(num('40000%')).toMatchObject({ kind: 'error', err: 6 });
    expect(num('1E39')).toMatchObject({ kind: 'error', err: 6 });
  });

  it('reads hex and octal as 16-bit integers', () => {
    expect(num('&H1F')).toMatchObject({ num: 31, type: 'int' });
    expect(num('&hFFFF')).toMatchObject({ num: -1, type: 'int' });
    expect(num('&O17')).toMatchObject({ num: 15, type: 'int' });
    expect(num('&17')).toMatchObject({ num: 15, type: 'int' });
    expect(num('&H10000')).toMatchObject({ kind: 'error', err: 6 });
    expect(num('&H')).toMatchObject({ kind: 'error', err: 2 });
  });
});

describe('strings and operators', () => {
  it('reads closed and unclosed strings', () => {
    expect(only('"HELLO, WORLD"')).toMatchObject({ kind: 'string', value: 'HELLO, WORLD', closed: true });
    expect(only('"open to the end ')).toMatchObject({ kind: 'string', value: 'open to the end ', closed: false });
  });

  it('reads two-character operators', () => {
    expect(kinds('A<>B><C<=D=<E>=F=>G').filter((k) => k.startsWith('op'))).toEqual([
      'op:<>', 'op:><', 'op:<=', 'op:=<', 'op:>=', 'op:=>',
    ]);
  });

  it('records columns and whitespace', () => {
    const [a, eq, b] = lexLine('10  X =  5').tokens;
    expect(a).toMatchObject({ value: 'X', ws: '  ', start: 4, end: 5 });
    expect(eq).toMatchObject({ ws: ' ', start: 6 });
    expect(b).toMatchObject({ ws: '  ', start: 9 });
  });
});

describe('detokenize (LIST)', () => {
  const list = (src: string) => detokenize(lexLine(src));

  it('upper-cases code but keeps strings, comments and DATA', () => {
    expect(list('10 print "Hi there";name$ \' Comment')).toBe('10 PRINT "Hi there";NAME$ \' Comment');
    expect(list('20 rem Keep Me')).toBe('20 REM Keep Me');
    expect(list('30 data abc, "Def"')).toBe('30 DATA abc, "Def"');
  });

  it('keeps spacing and indentation, with at least one space after the line number', () => {
    expect(list('10PRINT  1')).toBe('10 PRINT  1');
    expect(list('10 X=1')).toBe('10 X=1');
    expect(list('40    FOR J = 1 TO 3')).toBe('40    FOR J = 1 TO 3');
  });

  it('lists ? as PRINT without fusing with what follows', () => {
    expect(list('10 ?A')).toBe('10 PRINT A');
    expect(list('10 ?"X"')).toBe('10 PRINT"X"');
  });

  it('keeps glued line-number keywords as typed', () => {
    expect(list('10 if a then100')).toBe('10 IF A THEN100');
  });

  it('lists a bare line number', () => {
    expect(list('10')).toBe('10');
  });
});
