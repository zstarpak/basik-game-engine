/** Example programs for the console's "Load example" menu. */
export interface Sample {
  readonly name: string;
  readonly source: string;
}

export const SAMPLES: readonly Sample[] = [
  {
    name: 'Guess the number',
    source: `
10 REM GUESS THE NUMBER
20 RANDOMIZE TIMER
30 N = INT(RND * 100) + 1: T = 0
40 PRINT "I'M THINKING OF A NUMBER FROM 1 TO 100."
50 INPUT "YOUR GUESS"; G
60 T = T + 1
70 IF G < N THEN PRINT "TOO LOW": GOTO 50
80 IF G > N THEN PRINT "TOO HIGH": GOTO 50
90 PRINT "GOT IT IN"; T; "TRIES!"
100 BEEP
110 END`,
  },
  {
    name: 'Haunted multiplication table',
    source: `
10 CLS: COLOR 10
20 PRINT "     THE HAUNTED TIMES TABLE": PRINT
30 FOR I = 1 TO 9
40   COLOR 2 + (I MOD 2) * 8
50   FOR J = 1 TO 9: PRINT TAB(J * 5) I * J;: NEXT J
60   PRINT
70 NEXT I
80 COLOR 7
90 END`,
  },
  {
    name: 'Bubble sort',
    source: `
10 DIM A(9)
20 FOR I = 1 TO 9: READ A(I): NEXT
30 FOR I = 1 TO 8
40   FOR J = 1 TO 9 - I
50     IF A(J) > A(J + 1) THEN SWAP A(J), A(J + 1)
60   NEXT J
70 NEXT I
80 FOR I = 1 TO 9: PRINT A(I);: NEXT: PRINT
90 DATA 31, 10, 1031, 13, 666, 7, 99, 2026, 42`,
  },
  {
    name: 'Ghost in the keyboard (INKEY$)',
    source: `
10 CLS: PRINT "PRESS KEYS. THE GHOST REPEATS THEM. PRESS Q TO QUIT."
20 K$ = INKEY$: IF K$ = "" THEN 20
30 IF K$ = "Q" OR K$ = "q" THEN PRINT: PRINT "BOO!": END
40 COLOR 15: PRINT K$;: COLOR 8: PRINT K$;: COLOR 7
50 SOUND 200 + ASC(K$) * 4, 1
60 GOTO 20`,
  },
  {
    name: 'Haunted house (graphics + PLAY)',
    source: `
10 SCREEN 7: CLS
20 REM SKY, MOON AND GROUND
30 LINE (0, 0)-(319, 150), 1, BF
40 CIRCLE (260, 40), 22, 15: PAINT (260, 40), 14, 15
50 LINE (0, 151)-(319, 199), 2, BF
60 REM THE HOUSE
70 LINE (90, 80)-(210, 150), 8, BF
80 LINE (80, 80)-(150, 30), 4: LINE -(220, 80), 4: LINE -(80, 80), 4: PAINT (150, 60), 4, 4
90 FOR W = 0 TO 2: LINE (105 + W * 35, 95)-(125 + W * 35, 115), 14, BF: NEXT
100 LINE (140, 125)-(160, 150), 6, BF
110 REM A BAT, DRAWN WITH DRAW
120 PSET (40, 40), 1: DRAW "C0 E6 F6 E6 F6 BL12 G3 H3"
130 LOCATE 24, 6: COLOR 15: PRINT USING "WELCOME, VISITOR ###"; 1031;
140 PLAY "T100 O2 L8 E G B- A G E. P8 E G B- A G E."
150 K$ = INPUT$(1): SCREEN 0: END`,
  },
  {
    name: 'Error trap',
    source: `
10 ON ERROR GOTO 100
20 FOR I = -2 TO 2
30   PRINT "10 /"; I; "="; 10 / I
40 NEXT I
50 END
100 PRINT "  ... "; ERR; "AT LINE"; ERL; "(DIVISION BY ZERO)": RESUME NEXT`,
  },
];
