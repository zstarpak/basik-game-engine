import { describe, expect, it } from 'vitest';
import { direct, newSession, prog, run } from './test-host';

const out = (...lines: string[]) => run(prog(...lines)).out;

describe('PRINT', () => {
  it('prints strings and numbers the GW-BASIC way', () => {
    expect(out('PRINT "HELLO, WORLD"')).toBe('HELLO, WORLD\n');
    expect(out('PRINT 1;2;-3')).toBe(' 1  2 -3 \n');
    expect(out('PRINT 1/3, 300*300')).toBe(` .3333333${' '.repeat(6)}90000 \n`);
    expect(out('PRINT "A";', 'PRINT "B"')).toBe('AB\n');
    expect(out('PRINT')).toBe('\n');
    expect(out('? -2^2')).toBe('-4 \n');
  });

  it('uses 14-column zones, TAB and SPC', () => {
    expect(out('PRINT "A","B","C"')).toBe(`A${' '.repeat(13)}B${' '.repeat(13)}C\n`);
    expect(out('PRINT TAB(5);"X";SPC(3);"Y"')).toBe('    X   Y\n');
  });

  it('WRITE quotes strings and drops number padding', () => {
    expect(out('WRITE 1, "A", -2.5')).toBe('1,"A",-2.5\n');
  });
});

describe('variables, types and arrays', () => {
  it('assigns and reads typed variables', () => {
    expect(out('A% = 7.6: B$ = "X": C# = 1/3#: PRINT A%; B$; C#')).toBe(' 8 X .3333333333333333 \n');
    expect(out('PRINT Z; "["; Z$; "]"')).toBe(' 0 []\n');
    expect(out('A = 1: A! = 2: PRINT A')).toBe(' 2 \n'); // A and A! are the same single variable
  });

  it('applies DEFINT ranges', () => {
    expect(out('DEFINT I-N', 'I = 2.5: X = 2.5: PRINT I; X')).toBe(' 3  2.5 \n');
  });

  it('auto-dimensions arrays to 10 and checks bounds', () => {
    expect(out('A(10) = 5: PRINT A(10) + A(0)')).toBe(' 5 \n');
    expect(out('A(11) = 1')).toBe('Subscript out of range in 10\n');
    expect(out('DIM B$(2, 3): B$(2, 3) = "Q": PRINT B$(2, 3)')).toBe('Q\n');
    expect(out('DIM A(5): DIM A(5)')).toBe('Duplicate Definition in 10\n');
    expect(out('OPTION BASE 1: DIM A(3): A(0) = 1')).toBe('Subscript out of range in 10\n');
  });

  it('SWAP and MID$ assignment', () => {
    expect(out('A = 1: B = 2: SWAP A, B: PRINT A; B')).toBe(' 2  1 \n');
    expect(out('A$ = "HELLO": MID$(A$, 2, 3) = "IPPY": PRINT A$')).toBe('HIPPO\n');
  });
});

describe('control flow', () => {
  it('runs FOR loops, including STEP and nested loops', () => {
    expect(out('FOR I = 1 TO 3: PRINT I;: NEXT')).toBe(' 1  2  3 ');
    expect(out('FOR I = 10 TO 1 STEP -4: PRINT I;: NEXT I')).toBe(' 10  6  2 ');
    expect(out('FOR I = 1 TO 2: FOR J = 1 TO 2: PRINT I*10+J;: NEXT J, I')).toBe(' 11  12  21  22 ');
    expect(out('FOR I = 1 TO 3', 'S = S + I', 'NEXT I', 'PRINT S; I')).toBe(' 6  4 \n');
  });

  it('skips a FOR loop whose start is past its limit', () => {
    expect(out('FOR I = 5 TO 1: PRINT "NO": NEXT: PRINT "DONE"')).toBe('DONE\n');
    expect(out('FOR I = 5 TO 1', 'PRINT "NO"')).toBe('FOR without NEXT in 10\n');
  });

  it('runs WHILE loops', () => {
    expect(out('WHILE N < 3: N = N + 1: PRINT N;: WEND')).toBe(' 1  2  3 ');
    expect(out('WHILE 0', 'PRINT "NO"', 'WEND', 'PRINT "OK"')).toBe('OK\n');
  });

  it('runs IF / THEN / ELSE and skips the rest of the line when false', () => {
    expect(out('A = 5: IF A > 3 THEN PRINT "BIG" ELSE PRINT "SMALL"')).toBe('BIG\n');
    expect(out('IF 0 THEN PRINT "A": PRINT "B"', 'PRINT "C"')).toBe('C\n');
    expect(out('IF 1 THEN 40', 'PRINT "NO"', 'END', 'PRINT "YES"')).toBe('YES\n');
    expect(out('IF "A" < "B" THEN PRINT "LESS"')).toBe('LESS\n');
  });

  it('runs GOTO, GOSUB, RETURN and ON ... GOTO/GOSUB', () => {
    expect(out('GOSUB 40', 'PRINT "BACK"', 'END', 'PRINT "SUB";', 'RETURN')).toBe('SUBBACK\n');
    expect(out('ON 2 GOTO 30, 40', 'END', 'PRINT "ONE": END', 'PRINT "TWO"')).toBe('TWO\n');
    expect(out('ON 3 GOSUB 40, 40', 'PRINT "SKIPPED"', 'END', 'PRINT "X": RETURN')).toBe('SKIPPED\n');
    expect(out('FOR K = 1 TO 2: ON K GOSUB 20, 30: NEXT: END', 'PRINT "A";: RETURN', 'PRINT "B": RETURN'))
      .toBe('AB\n');
  });

  it('reports control-flow errors with GW-BASIC messages', () => {
    expect(out('NEXT')).toBe('NEXT without FOR in 10\n');
    expect(out('RETURN')).toBe('RETURN without GOSUB in 10\n');
    expect(out('WEND')).toBe('WEND without WHILE in 10\n');
    expect(out('WHILE 1')).toBe(''); // a true WHILE with no WEND just runs on to the end
    expect(out('WHILE 0')).toBe('WHILE without WEND in 10\n');
    expect(out('GOTO 99')).toBe('Undefined line number in 10\n');
    expect(out('GOSUB 10')).toBe('Out of memory in 10\n');
  });

  it('STOP prints Break and CONT continues', () => {
    const r = direct(['10 PRINT "A": STOP: PRINT "B"', 'RUN', 'CONT']);
    expect(r.out).toBe('A\nBreak in 10\nB\n');
  });
});

describe('functions, DATA and DEF FN', () => {
  it('evaluates built-in functions', () => {
    expect(out('PRINT LEN("ABC"); ASC("A"); CHR$(66); LEFT$("HELLO", 2); RIGHT$("HELLO", 3); MID$("HELLO", 2, 2)'))
      .toBe(' 3  65 BHELLOEL\n');
    expect(out('PRINT INSTR("HELLO", "L"); INSTR(4, "HELLO", "L"); VAL(" 1 2.5X"); STR$(5)')).toBe(' 3  4  12.5  5\n');
    expect(out('PRINT INT(-2.5); FIX(-2.5); ABS(-3); SGN(-9); SQR(16); HEX$(255); OCT$(8)')).toBe('-3 -2  3 -1  4 FF10\n');
    expect(out('PRINT STRING$(3, "*"); SPACE$(2); "|"')).toBe('***  |\n');
    expect(out('PRINT DATE$; " "; TIME$; TIMER')).toBe('11-26-2026 13:45:30 49530.5 \n');
  });

  it('raises Illegal function call for bad arguments', () => {
    expect(out('PRINT SQR(-1)')).toBe('Illegal function call in 10\n');
    expect(out('PRINT CHR$(256)')).toBe('Illegal function call in 10\n');
    expect(out('PRINT LOG(0)')).toBe('Illegal function call in 10\n');
  });

  it('reads DATA in order, restores, and reports Out of DATA', () => {
    expect(out('READ A, B$, C', 'PRINT A; B$; C', 'DATA 10, "X, Y"', 'DATA -2.5')).toBe(' 10 X, Y-2.5 \n');
    expect(out('READ A: RESTORE: READ B: PRINT A; B', 'DATA 7, 8')).toBe(' 7  7 \n');
    expect(out('READ A, B', 'DATA 1')).toBe('Out of DATA in 10\n');
    expect(out('READ A', 'DATA ABC')).toBe('Syntax error in 10\n');
  });

  it('defines and calls DEF FN with local parameters', () => {
    expect(out('DEF FNSQ(X) = X * X', 'X = 5: PRINT FNSQ(3); X')).toBe(' 9  5 \n');
    expect(out('DEF FNJ$(A$, B$) = A$ + "-" + B$', 'PRINT FNJ$("A", "B")')).toBe('A-B\n');
    expect(out('PRINT FNNOPE(1)')).toBe('Undefined user function in 10\n');
    expect(out('DEF FNR(X) = FNR(X)', 'PRINT FNR(1)')).toBe('Out of memory in 20\n');
  });

  it('gives the same RND sequence for the same seed', () => {
    const a = run(prog('FOR I = 1 TO 5: PRINT RND;: NEXT'), { seed: 42 }).out;
    const b = run(prog('FOR I = 1 TO 5: PRINT RND;: NEXT'), { seed: 42 }).out;
    expect(a).toBe(b);
    expect(out('X = RND: PRINT X = RND(0)')).toBe('-1 \n');
  });
});

describe('errors', () => {
  it('stops with "<message> in <line>"', () => {
    expect(out('PRINT 1', 'PRINT 1/0', 'PRINT 3')).toBe(' 1 \nDivision by zero in 20\n');
    expect(out('A% = 40000')).toBe('Overflow in 10\n');
    expect(out('A = "X"')).toBe('Type mismatch in 10\n');
    expect(out('X = 2 +')).toBe('Missing operand in 10\n');
    expect(out('POKE 1, 2')).toBe('Advanced Feature in 10\n');
  });

  it('traps errors with ON ERROR and resumes', () => {
    expect(out('ON ERROR GOTO 50', 'PRINT 1/0', 'PRINT "NEXT"', 'END', 'PRINT "ERR"; ERR; "AT"; ERL: RESUME NEXT'))
      .toBe('ERR 11 AT 20 \nNEXT\n');
    expect(out('ON ERROR GOTO 40', 'X = 0: PRINT 10 / X', 'END', 'X = 2: RESUME')).toBe(' 5 \n');
    expect(out('ON ERROR GOTO 40', 'ERROR 200', 'END', 'PRINT ERR: RESUME 60', 'END', 'PRINT "SIX"')).toBe(' 200 \nSIX\n');
    expect(out('ERROR 200')).toBe('Unprintable error in 10\n');
    expect(out('RESUME')).toBe('RESUME without error in 10\n');
    expect(out('ON ERROR GOTO 30', 'ERROR 5', 'PRINT "IN HANDLER"')).toBe('IN HANDLER\nNo RESUME in 30\n');
    expect(out('ON ERROR GOTO 30', 'ERROR 5', 'ON ERROR GOTO 0')).toBe('Illegal function call in 30\n');
  });
});

describe('INPUT', () => {
  it('prompts, reads values and redoes bad input', () => {
    const r = run(prog('INPUT "NAME"; N$', 'INPUT A, B', 'PRINT N$; A + B'), { inputs: ['ALI', 'X, 2', '1, 2'] });
    expect(r.out).toBe('NAME? ALI\n? X, 2\n?Redo from start\n? 1, 2\nALI 3 \n');
  });

  it('waits when no input has been typed yet', () => {
    const r = run(prog('INPUT "AGE", A', 'PRINT A * 2'));
    expect(r.result).toEqual({ status: 'yield', reason: 'input' });
    expect(r.out).toBe('AGE');
    r.session.pushLine('21');
    expect(r.session.runToCompletion()).toEqual({ status: 'ended' });
    expect(r.session.transcript).toBe('AGE21\n 42 \n');
  });

  it('LINE INPUT keeps commas', () => {
    expect(run(prog('LINE INPUT "> "; L$', 'PRINT L$'), { inputs: ['a, b, c'] }).out).toBe('> a, b, c\na, b, c\n');
  });

  it('INKEY$ and INPUT$ read queued keys', () => {
    expect(run(prog('K$ = INKEY$: PRINT "[" + K$ + "]"; INKEY$'), { keys: ['Q'] }).out).toBe('[Q]\n');
    const r = run(prog('PRINT "PRESS"; INPUT$(1)'));
    expect(r.result).toEqual({ status: 'yield', reason: 'key' });
    r.session.pushKey('Z');
    r.session.runToCompletion();
    expect(r.session.transcript).toBe('PRESSZ\n');
  });
});

describe('direct mode', () => {
  it('runs typed statements and stores numbered lines', () => {
    expect(direct(['PRINT 2 + 2']).out).toBe(' 4 \n');
    expect(direct(['10 PRINT "HI"', '20 END', 'LIST', 'RUN']).out).toBe('10 PRINT "HI"\n20 END\nHI\n');
    expect(direct(['X = 5', 'PRINT X * 2']).out).toBe(' 10 \n');
    expect(direct(['PRINT 1/0']).out).toBe('Division by zero\n');
    expect(direct(['DEF FNA(X) = X']).out).toBe('Illegal direct\n');
  });

  it('GOTO from direct mode runs the program without clearing variables', () => {
    expect(direct(['10 PRINT A', 'A = 7', 'GOTO 10']).out).toBe(' 7 \n');
    expect(direct(['10 PRINT A', 'A = 7', 'RUN']).out).toBe(' 0 \n');
  });

  it('NEW clears the program and CONT fails after an edit', () => {
    expect(direct(['10 PRINT 1', 'NEW', 'LIST', 'RUN']).out).toBe('');
    expect(direct(['10 STOP', '20 PRINT 2', 'RUN', '20 PRINT 3', 'CONT']).out).toBe("Break in 10\nCan't continue\n");
  });

  it('TRON traces line numbers', () => {
    expect(direct(['10 X = 1', '20 PRINT X', 'TRON', 'RUN']).out).toBe('[10][20] 1 \n');
  });
});

describe('budgeted execution', () => {
  const started = (src: string) => {
    const s = newSession();
    s.loadProgram(src);
    s.run();
    return s;
  };

  it('never blocks on an endless loop', () => {
    const s = started('10 GOTO 10');
    for (let i = 0; i < 100; i++) expect(s.step(50)).toEqual({ status: 'running' });
  });

  it('Break stops at the next statement and CONT resumes', () => {
    const s = started('10 X = X + 1: GOTO 10');
    s.step(11);
    s.break();
    expect(s.step(10)).toEqual({ status: 'stopped', line: 10 });
    expect(s.transcript).toBe('Break in 10\n');
    s.enter('CONT');
    expect(s.step(5)).toEqual({ status: 'running' });
  });
});
