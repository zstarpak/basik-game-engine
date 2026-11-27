import { describe, expect, it } from 'vitest';
import type { Expr, Stmt, VarRef } from '../../src/basic/ast';
import { BasicError } from '../../src/basic/errors';
import { parseExpression, parseLine, type ExtensionKind } from '../../src/basic/parser';

/** Compact S-expression view of an expression, for readable assertions. */
function show(e: Expr | null): string {
  if (e === null) return '_';
  switch (e.k) {
    case 'num':
      return String(e.value.n);
    case 'str':
      return JSON.stringify(e.value);
    case 'var':
      return ref(e.ref);
    case 'fn':
      return `FN${e.name}${e.suffix}(${e.args.map(show).join(' ')})`;
    case 'call':
      return e.hasParens ? `${e.name}(${e.args.map(show).join(' ')})` : e.name;
    case 'unary':
      return `(${e.op} ${show(e.arg)})`;
    case 'binary':
      return `(${e.op} ${show(e.left)} ${show(e.right)})`;
  }
}
const ref = (r: VarRef) => `${r.name}${r.suffix}${r.indexes ? `[${r.indexes.map(show).join(' ')}]` : ''}`;
const ex = (src: string) => show(parseExpression(src));
const stmts = (src: string, ext?: Map<string, ExtensionKind>) => {
  const line = parseLine(src, { extensions: ext });
  expect(line.errors).toEqual([]);
  return line.stmts;
};
const one = (src: string): Stmt => {
  const s = stmts(src);
  expect(s).toHaveLength(1);
  return s[0]!;
};
const errorOf = (src: string) => parseLine(src).errors[0];

describe('expression precedence', () => {
  it.each([
    ['-2^2', '(- (^ 2 2))'],
    ['2^3^2', '(^ (^ 2 3) 2)'],
    ['1+2*3', '(+ 1 (* 2 3))'],
    ['(1+2)*3', '(* (+ 1 2) 3)'],
    ['8/2/2', '(/ (/ 8 2) 2)'],
    ['7\\2*3', '(\\ 7 (* 2 3))'],
    ['10 MOD 4\\2', '(MOD 10 (\\ 4 2))'],
    ['1+10 MOD 3', '(+ 1 (MOD 10 3))'],
    ['A=B+1', '(= A (+ B 1))'],
    ['A<B AND C>=D', '(AND (< A B) (>= C D))'],
    ['NOT A=B', '(NOT (= A B))'],
    ['A OR B AND C', '(OR A (AND B C))'],
    ['A XOR B OR C', '(XOR A (OR B C))'],
    ['A IMP B EQV C', '(IMP A (EQV B C))'],
    ['-A*B', '(* (- A) B)'],
    ['2^-1', '(^ 2 (- 1))'],
    ['A><B', '(<> A B)'],
    ['A=<B', '(<= A B)'],
    ['A=>B', '(>= A B)'],
  ])('%s parses as %s', (src, expected) => {
    expect(ex(src)).toBe(expected);
  });
});

describe('expression atoms', () => {
  it('reads variables, arrays and functions', () => {
    expect(ex('A$(I, J+1)')).toBe('A$[I (+ J 1)]');
    expect(ex('B[2]')).toBe('B[2]');
    expect(ex('LEFT$(N$, 3)')).toBe('LEFT$(N$ 3)');
    expect(ex('RND')).toBe('RND');
    expect(ex('RND(1)')).toBe('RND(1)');
    expect(ex('INKEY$')).toBe('INKEY$');
    expect(ex('TIMER')).toBe('TIMER');
    expect(ex('INPUT$(1, #2)')).toBe('INPUT$(1 2)');
    expect(ex('FNAREA(R)')).toBe('FNAREA(R)');
    expect(ex('FNX$')).toBe('FNX$()');
    expect(ex('PLAYER.X + SELF.HP%')).toBe('(+ PLAYER.X SELF.HP%)');
  });

  const codeOf = (src: string) => {
    try {
      parseExpression(src);
    } catch (e) {
      if (e instanceof BasicError) return e.code;
      throw e;
    }
    return undefined;
  };

  it('raises Missing operand for an incomplete expression', () => {
    for (const src of ['2 +', '(3 *', 'NOT', '-']) expect(codeOf(src), src).toBe(22);
  });

  it('raises Syntax error for misplaced keywords', () => {
    for (const src of ['PRINT', '1 2', 'LEFT$ 1', 'TAB(5)']) expect(codeOf(src), src).toBe(2);
  });

  it('keeps lexer errors (integer literal overflow)', () => {
    expect(codeOf('40000%')).toBe(6);
  });
});

describe('statements', () => {
  it('treats = as assignment at statement start and comparison elsewhere', () => {
    const s = one('A = B = C');
    expect(s.k).toBe('let');
    if (s.k === 'let') {
      expect(ref(s.target)).toBe('A');
      expect(show(s.expr)).toBe('(= B C)');
    }
    expect(one('LET X%(2) = 5')).toMatchObject({ k: 'let', target: { name: 'X', suffix: '%' } });
  });

  it('splits statements on colons and keeps comments', () => {
    expect(stmts('A=1:B=2 : :PRINT A \' done').map((s) => s.k)).toEqual(['let', 'let', 'print', 'rem']);
    expect(one('REM hello')).toMatchObject({ k: 'rem', text: ' hello' });
  });

  it('parses PRINT items, separators, TAB and SPC', () => {
    const s = one('PRINT "A"; B, TAB(10) SPC(2) C;');
    expect(s.k).toBe('print');
    if (s.k === 'print') {
      expect(s.items.map((i) => (i.k === 'sep' ? i.sep : `${i.k}:${show(i.expr)}`))).toEqual([
        'expr:"A"', ';', 'expr:B', ',', 'tab:10', 'spc:2', 'expr:C', ';',
      ]);
    }
    expect(one('?')).toMatchObject({ k: 'print', items: [] });
    expect(one('PRINT #1, USING "##.#"; X')).toMatchObject({ k: 'print', file: { k: 'num' }, using: { k: 'str' } });
  });

  it('parses INPUT prompts', () => {
    expect(one('INPUT A')).toMatchObject({ k: 'input', prompt: null, question: true, keepLine: false });
    expect(one('INPUT "Age"; A')).toMatchObject({ prompt: 'Age', question: true });
    expect(one('INPUT "Age", A, B$')).toMatchObject({ prompt: 'Age', question: false });
    expect(one('INPUT; "X"; A')).toMatchObject({ keepLine: true, prompt: 'X' });
    expect(one('INPUT #1, A, B')).toMatchObject({ k: 'input', file: { k: 'num' } });
    expect(one('LINE INPUT "Name: "; N$')).toMatchObject({ k: 'lineInput', prompt: 'Name: ', target: { name: 'N' } });
  });

  it('parses single-line IF with THEN, GOTO and ELSE', () => {
    const s = one('IF A > 1 THEN PRINT 1: B = 2 ELSE 300');
    expect(s.k).toBe('if');
    if (s.k === 'if') {
      expect(show(s.cond)).toBe('(> A 1)');
      expect(s.then.map((t) => t.k)).toEqual(['print', 'let']);
      expect(s.else).toEqual([{ k: 'goto', line: 300, col: expect.any(Number) }]);
    }
    expect(one('IF X THEN 100')).toMatchObject({ then: [{ k: 'goto', line: 100 }], else: null });
    expect(one('IF X GOTO 100 ELSE PRINT')).toMatchObject({ then: [{ k: 'goto', line: 100 }], else: [{ k: 'print' }] });
    expect(one('IF X, THEN Y = 1')).toMatchObject({ k: 'if', then: [{ k: 'let' }] });
    expect(one('IF X THEN100 ELSE200')).toMatchObject({ then: [{ k: 'goto', line: 100 }], else: [{ k: 'goto', line: 200 }] });
  });

  it('binds ELSE to the nearest IF', () => {
    const s = one('IF A THEN IF B THEN PRINT 1 ELSE PRINT 2 ELSE PRINT 3');
    expect(s).toMatchObject({
      k: 'if',
      then: [{ k: 'if', then: [{ k: 'print' }], else: [{ k: 'print' }] }],
      else: [{ k: 'print' }],
    });
  });

  it('skips the rest of the line after a stray ELSE', () => {
    expect(stmts('PRINT 1: ELSE PRINT 2').map((s) => s.k)).toEqual(['print', 'rem']);
  });

  it('parses jumps', () => {
    expect(one('GOTO 100')).toMatchObject({ k: 'goto', line: 100 });
    expect(one('GOSUB500')).toMatchObject({ k: 'gosub', line: 500 });
    expect(one('RETURN')).toMatchObject({ k: 'return', line: null });
    expect(one('RETURN 40')).toMatchObject({ k: 'return', line: 40 });
    expect(one('ON N GOSUB 10, 20, 30')).toMatchObject({ k: 'on', gosub: true, lines: [10, 20, 30] });
    expect(one('ON ERROR GOTO 1000')).toMatchObject({ k: 'onError', line: 1000 });
    expect(one('ON KEY(1) GOSUB 900')).toMatchObject({ k: 'onTrap', source: 'KEY', line: 900 });
    expect(one('ON TIMER(5) GOSUB 800')).toMatchObject({ k: 'onTrap', source: 'TIMER', line: 800 });
    expect(one('TIMER ON')).toMatchObject({ k: 'trapState', source: 'TIMER', state: 'ON' });
    expect(one('KEY(2) STOP')).toMatchObject({ k: 'trapState', source: 'KEY', state: 'STOP' });
    expect(one('RESUME')).toMatchObject({ k: 'resume', mode: 'RETRY' });
    expect(one('RESUME 0')).toMatchObject({ k: 'resume', mode: 'RETRY' });
    expect(one('RESUME NEXT')).toMatchObject({ k: 'resume', mode: 'NEXT' });
    expect(one('RESUME 70')).toMatchObject({ k: 'resume', mode: 'LINE', line: 70 });
  });

  it('rejects line numbers that are not plain numbers in range', () => {
    expect(errorOf('GOTO X')).toMatchObject({ code: 2 });
    expect(errorOf('GOTO 65530')).toMatchObject({ code: 2 });
    expect(errorOf('GOTO 1.5')).toMatchObject({ code: 2 });
  });

  it('parses loops', () => {
    expect(one('FOR I = 1 TO 10 STEP 2')).toMatchObject({ k: 'for', counter: { name: 'I' }, step: { k: 'num' } });
    expect(one('FOR I=1 TO N')).toMatchObject({ k: 'for', step: null });
    expect(one('NEXT')).toMatchObject({ k: 'next', counters: [] });
    expect(one('NEXT J, I')).toMatchObject({ k: 'next', counters: [{ name: 'J' }, { name: 'I' }] });
    expect(one('WHILE A < 10')).toMatchObject({ k: 'while' });
    expect(one('WEND')).toMatchObject({ k: 'wend' });
  });

  it('parses data statements', () => {
    expect(one('DATA 1, "a, b" , fred smith ,,-2.5')).toMatchObject({
      k: 'data',
      items: [
        { text: '1', quoted: false },
        { text: 'a, b', quoted: true },
        { text: 'fred smith', quoted: false },
        { text: '', quoted: false },
        { text: '-2.5', quoted: false },
      ],
    });
    expect(stmts('DATA 1,2:PRINT').map((s) => s.k)).toEqual(['data', 'print']);
    expect(one('READ A, B$(I)')).toMatchObject({ k: 'read', targets: [{ name: 'A' }, { name: 'B', indexes: [{}] }] });
    expect(one('RESTORE 200')).toMatchObject({ k: 'restore', line: 200 });
  });

  it('parses declarations', () => {
    expect(one('DIM A(10), B$(3, 4)')).toMatchObject({ k: 'dim', arrays: [{ name: 'A' }, { name: 'B', suffix: '$' }] });
    expect(errorOf('DIM A')).toMatchObject({ code: 2 });
    expect(one('ERASE A, B$')).toMatchObject({ k: 'erase' });
    expect(one('OPTION BASE 1')).toMatchObject({ k: 'optionBase', base: 1 });
    expect(errorOf('OPTION BASE 2')).toMatchObject({ code: 2 });
    expect(one('DEFINT I-N, X')).toMatchObject({ k: 'defType', type: 'int', ranges: [['I', 'N'], ['X', 'X']] });
    expect(errorOf('DEFSTR Z-A')).toMatchObject({ code: 2 });
    expect(one('DEF FNAREA(R) = 3.14159 * R ^ 2')).toMatchObject({ k: 'defFn', name: 'AREA', params: [{ name: 'R' }] });
    expect(one('DEF FN TWICE$(S$) = S$ + S$')).toMatchObject({ k: 'defFn', name: 'TWICE', suffix: '$' });
    expect(one('DEF SEG = &HB800')).toMatchObject({ k: 'advanced', name: 'DEF' });
    expect(one('SWAP A, B(1)')).toMatchObject({ k: 'swap' });
    expect(one('MID$(A$, 2, 1) = "X"')).toMatchObject({ k: 'midAssign', target: { name: 'A' }, length: { k: 'num' } });
  });

  it('parses graphics statements', () => {
    expect(one('PSET (10, 20), 3')).toMatchObject({ k: 'pset', reset: false, at: { step: false }, color: { k: 'num' } });
    expect(one('PRESET STEP(1,1)')).toMatchObject({ k: 'pset', reset: true, at: { step: true }, color: null });
    expect(one('LINE (0,0)-(10,10), 2, BF')).toMatchObject({ k: 'line', from: {}, box: 'BF', style: null });
    expect(one('LINE -(5,5)')).toMatchObject({ k: 'line', from: null, color: null, box: '' });
    expect(one('LINE (0,0)-(9,9),,B,&HFF00')).toMatchObject({ k: 'line', color: null, box: 'B', style: { k: 'num' } });
    expect(one('CIRCLE (160,100), 50, 1, , , .5')).toMatchObject({ k: 'circle', rest: [{}, null, null, {}] });
    expect(one('PAINT (5,5), 1, 3')).toMatchObject({ k: 'paint', rest: [{}, {}] });
  });

  it('parses plain commands with optional arguments', () => {
    expect(one('LOCATE , , 1')).toMatchObject({ k: 'cmd', name: 'LOCATE', args: [null, null, { k: 'num' }] });
    expect(one('COLOR 14')).toMatchObject({ k: 'cmd', name: 'COLOR', args: [{}] });
    expect(one('CLS')).toMatchObject({ k: 'cmd', name: 'CLS', args: [] });
    expect(one('SCREEN 1')).toMatchObject({ k: 'cmd', name: 'SCREEN' });
    expect(one('RUN 100')).toMatchObject({ k: 'cmd', name: 'RUN' });
    expect(one('CLOSE #1, #2')).toMatchObject({ k: 'cmd', name: 'CLOSE', args: [{}, {}] });
    expect(one('RANDOMIZE TIMER')).toMatchObject({ k: 'cmd', args: [{ k: 'call', name: 'TIMER' }] });
    expect(one('LIST 10-20')).toMatchObject({ k: 'range', name: 'LIST', from: 10, to: 20, dash: true });
    expect(one('LIST -50')).toMatchObject({ from: null, to: 50 });
    expect(one('LIST')).toMatchObject({ from: null, to: null, dash: false });
  });

  it('accepts hardware statements so old listings load', () => {
    for (const src of ['POKE 1047, 0', 'OUT &H3D8, 1', 'LPRINT "HI"', 'ON COM(1) GOSUB 10', 'CHAIN "MENU.BAS", 100']) {
      expect(one(src).k, src).toBe('advanced');
    }
    expect(stmts('POKE 1,2: PRINT').map((s) => s.k)).toEqual(['advanced', 'print']);
  });

  it('parses both OPEN forms and NAME', () => {
    expect(one('OPEN "O", #1, "F.DAT"')).toMatchObject({ k: 'open', mode: { k: 'str' } });
    expect(one('OPEN "F.DAT" FOR APPEND AS #2')).toMatchObject({ k: 'open', mode: 'A' });
    expect(one('OPEN F$ FOR INPUT ACCESS READ AS 3')).toMatchObject({ k: 'open', mode: 'I' });
    expect(one('NAME "A" AS "B"')).toMatchObject({ k: 'name' });
  });

  it('uses Host extension statements and functions', () => {
    const ext = new Map<string, ExtensionKind>([['SPAWN', 'statement'], ['DIST', 'function']]);
    expect(stmts('SPAWN "BAT", 10, 20', ext)).toMatchObject([{ k: 'ext', name: 'SPAWN', args: [{}, {}, {}] }]);
    expect(stmts('D = DIST(PLAYER.X, 5)', ext)).toMatchObject([{ k: 'let', expr: { k: 'call', name: 'DIST' } }]);
  });
});

describe('syntax errors', () => {
  it('keeps the statements before the error and records its column', () => {
    const line = parseLine('10 PRINT 1: X = : PRINT 2');
    expect(line.number).toBe(10);
    expect(line.stmts.map((s) => s.k)).toEqual(['print', 'syntaxError']);
    expect(line.errors).toEqual([{ code: 22, col: 16 }]); // the ':' after "X ="
  });

  it('reports a reserved word used as a variable', () => {
    expect(errorOf('PRINT = 5')).toMatchObject({ code: 2 });
    expect(errorOf('TO = 5')).toMatchObject({ code: 2 });
    expect(errorOf('LEFT$ = "A"')).toMatchObject({ code: 2 });
  });

  it('reports junk after a statement', () => {
    expect(errorOf('GOTO 10 20')).toMatchObject({ code: 2 });
    expect(errorOf('IF A THEN 10 20')).toMatchObject({ code: 2 });
    expect(errorOf('CLS 1 2')).toMatchObject({ code: 2 });
  });
});
