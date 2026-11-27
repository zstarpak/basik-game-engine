/** Classic short GW-BASIC programs, run headless with fixed input. */
import { describe, expect, it } from 'vitest';
import { run } from './test-host';

describe('sample programs', () => {
  it('guess the number', () => {
    const src = `
10 REM GUESS THE NUMBER
20 N = 42: T = 0
30 INPUT "YOUR GUESS"; G
40 T = T + 1
50 IF G < N THEN PRINT "TOO LOW": GOTO 30
60 IF G > N THEN PRINT "TOO HIGH": GOTO 30
70 PRINT "GOT IT IN"; T; "TRIES"
80 END`;
    const r = run(src, { inputs: ['50', '25', '42'] });
    expect(r.out).toBe(
      'YOUR GUESS? 50\nTOO HIGH\nYOUR GUESS? 25\nTOO LOW\nYOUR GUESS? 42\nGOT IT IN 3 TRIES\n',
    );
    expect(r.result).toEqual({ status: 'ended' });
  });

  it('times table with print zones', () => {
    const src = `
10 FOR I = 1 TO 3
20   FOR J = 1 TO 3
30     PRINT I * J,
40   NEXT J
50   PRINT
60 NEXT I`;
    const z = (n: number) => ` ${n} `.padEnd(14);
    expect(run(src).out).toBe(
      [1, 2, 3].map((i) => [1, 2, 3].map((j) => z(i * j)).join('').replace(/ +$/, (m) => m) + '\n').join(''),
    );
  });

  it('bubble sort with DATA and arrays', () => {
    const src = `
10 DIM A(7)
20 FOR I = 1 TO 7: READ A(I): NEXT
30 FOR I = 1 TO 6
40   FOR J = 1 TO 7 - I
50     IF A(J) > A(J + 1) THEN SWAP A(J), A(J + 1)
60   NEXT J
70 NEXT I
80 FOR I = 1 TO 7: PRINT A(I);: NEXT: PRINT
90 DATA 64, 25, 12, 22, 11, 90, 3`;
    expect(run(src).out).toBe(' 3  11  12  22  25  64  90 \n');
  });

  it('string reverse with MID$ and a WHILE loop', () => {
    const src = `
10 S$ = "KIROWEEN": R$ = "": I = LEN(S$)
20 WHILE I > 0
30   R$ = R$ + MID$(S$, I, 1): I = I - 1
40 WEND
50 PRINT R$`;
    expect(run(src).out).toBe('NEEWORIK\n');
  });

  it('error trapping survives a bad division', () => {
    const src = `
10 ON ERROR GOTO 100
20 FOR I = -1 TO 1
30   PRINT 10 / I;
40 NEXT I
50 PRINT : PRINT "DONE"
60 END
100 PRINT "(DIV0)";: RESUME NEXT`;
    expect(run(src).out).toBe('-10 (DIV0) 10 \nDONE\n');
  });
});
