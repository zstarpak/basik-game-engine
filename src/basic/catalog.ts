/**
 * The single source of truth for GW-BASIC reserved words.
 * The lexer, the editor (highlighting, autocomplete) and the tests all read this table.
 *
 * Priority:
 *  - P1/P2/P3: Basik build priority (see the gwbasic-interpreter spec).
 *  - HW: needs 1980s PC hardware; always raises error 73 "Advanced Feature".
 */

export type Role = 'statement' | 'function' | 'command' | 'operator' | 'keyword';
export type Priority = 'P1' | 'P2' | 'P3' | 'HW';

export interface KeywordInfo {
  readonly name: string;
  readonly roles: readonly Role[];
  readonly priority: Priority;
  readonly syntax: string;
  readonly doc: string;
}

const S: Role[] = ['statement'];
const F: Role[] = ['function'];
const C: Role[] = ['command'];
const SF: Role[] = ['statement', 'function'];
const OP: Role[] = ['operator'];
const KW: Role[] = ['keyword'];

function k(name: string, roles: Role[], priority: Priority, syntax: string, doc: string): KeywordInfo {
  return Object.freeze({ name, roles: Object.freeze([...roles]), priority, syntax, doc });
}

export const KEYWORDS: readonly KeywordInfo[] = Object.freeze([
  // Statements and commands
  k('AUTO', C, 'P2', 'AUTO [line][,increment]', 'Number new program lines automatically.'),
  k('BEEP', S, 'P1', 'BEEP', 'Sound the speaker at 800 Hz for a quarter of a second.'),
  k('BLOAD', S, 'HW', 'BLOAD file[,offset]', 'Load a memory image into RAM.'),
  k('BSAVE', S, 'HW', 'BSAVE file,offset,length', 'Save a block of RAM to a file.'),
  k('CALL', S, 'HW', 'CALL var[(args)]', 'Call a machine-language routine.'),
  k('CALLS', S, 'HW', 'CALLS var[(args)]', 'Call a machine-language routine with segmented addresses.'),
  k('CHAIN', S, 'HW', 'CHAIN [MERGE] file[,[line][,ALL][,DELETE range]]', 'Run another program file, keeping variables.'),
  k('CHDIR', S, 'P3', 'CHDIR path', 'Change the current directory.'),
  k('CIRCLE', S, 'P1', 'CIRCLE [STEP](x,y),r[,colour[,start,end[,aspect]]]', 'Draw a circle, ellipse or arc.'),
  k('CLEAR', S, 'P1', 'CLEAR', 'Reset all variables, arrays, DEF FN functions and the DATA pointer.'),
  k('CLOSE', S, 'P2', 'CLOSE [[#]n[,[#]n]...]', 'Close open files.'),
  k('CLS', S, 'P1', 'CLS', 'Clear the screen.'),
  k('COLOR', S, 'P1', 'COLOR [fg][,[bg][,border]]', 'Set the text and graphics colours.'),
  k('COM', S, 'HW', 'COM(n) ON|OFF|STOP', 'Enable serial port event trapping.'),
  k('COMMON', S, 'HW', 'COMMON var[,var]...', 'Pass variables to a CHAINed program.'),
  k('CONT', C, 'P1', 'CONT', 'Continue a program after STOP, END or Ctrl+Break.'),
  k('DATA', S, 'P1', 'DATA value[,value]...', 'Store constants to be read with READ.'),
  k('DATE$', SF, 'P1', 'DATE$', 'The current date as mm-dd-yyyy.'),
  k('DEF', S, 'P1', 'DEF FNname[(params)]=expression', 'Define a one-line user function.'),
  k('DEFDBL', S, 'P1', 'DEFDBL letter[-letter][,...]', 'Make names starting with these letters double precision.'),
  k('DEFINT', S, 'P1', 'DEFINT letter[-letter][,...]', 'Make names starting with these letters integers.'),
  k('DEFSNG', S, 'P1', 'DEFSNG letter[-letter][,...]', 'Make names starting with these letters single precision.'),
  k('DEFSTR', S, 'P1', 'DEFSTR letter[-letter][,...]', 'Make names starting with these letters strings.'),
  k('DELETE', C, 'P2', 'DELETE [line][-line]', 'Delete a range of program lines.'),
  k('DIM', S, 'P1', 'DIM name(size[,size]...)[,...]', 'Create arrays.'),
  k('DRAW', S, 'P2', 'DRAW string', 'Draw with the graphics macro language (U D L R E F G H M ...).'),
  k('EDIT', C, 'P2', 'EDIT line', 'Show a program line for editing.'),
  k('END', S, 'P1', 'END', 'End the program and close all files.'),
  k('ENVIRON', S, 'HW', 'ENVIRON string', 'Change a DOS environment variable.'),
  k('ERASE', S, 'P1', 'ERASE array[,array]...', 'Remove arrays so they can be dimensioned again.'),
  k('ERROR', S, 'P1', 'ERROR n', 'Raise error number n.'),
  k('FIELD', S, 'P3', 'FIELD [#]n,width AS var$[,...]', 'Lay out a random-access file buffer.'),
  k('FILES', C, 'P2', 'FILES [pattern]', 'List saved files.'),
  k('FOR', S, 'P1', 'FOR var=start TO end [STEP step]', 'Start a counted loop that ends at NEXT.'),
  k('GET', S, 'P3', 'GET [#]n[,record] | GET (x1,y1)-(x2,y2),array', 'Read a random-access record, or copy screen pixels into an array.'),
  k('GOSUB', S, 'P1', 'GOSUB line', 'Call a subroutine; RETURN comes back.'),
  k('GOTO', S, 'P1', 'GOTO line', 'Jump to a line.'),
  k('IF', S, 'P1', 'IF condition THEN statements|line [ELSE statements|line]', 'Run statements only when a condition is true.'),
  k('INPUT', S, 'P1', 'INPUT [;]["prompt";|,]var[,var]...', 'Ask the user to type values.'),
  k('IOCTL', S, 'HW', 'IOCTL [#]n,string', 'Send a control string to a device driver.'),
  k('KEY', S, 'P2', 'KEY n,string | KEY ON|OFF|LIST | KEY(n) ON|OFF|STOP', 'Define function keys or control key trapping.'),
  k('KILL', S, 'P2', 'KILL file', 'Delete a file.'),
  k('LET', S, 'P1', '[LET] var=expression', 'Assign a value to a variable.'),
  k('LINE', S, 'P1', 'LINE [(x1,y1)]-(x2,y2)[,[colour][,B[F]][,style]] | LINE INPUT', 'Draw a line or box, or read a whole line of input.'),
  k('LIST', C, 'P1', 'LIST [line][-line]', 'Show program lines.'),
  k('LLIST', C, 'HW', 'LLIST [line][-line]', 'Print program lines on the printer.'),
  k('LOAD', C, 'P1', 'LOAD file[,R]', 'Load a program.'),
  k('LOCATE', S, 'P1', 'LOCATE [row][,[col][,cursor]]', 'Move the text cursor.'),
  k('LOCK', S, 'HW', 'LOCK [#]n[,[record][TO record]]', 'Lock part of a shared file.'),
  k('LPRINT', S, 'HW', 'LPRINT [items]', 'Print on the printer.'),
  k('LSET', S, 'P3', 'LSET var$=string', 'Left-justify a string into a FIELD variable.'),
  k('MERGE', C, 'P2', 'MERGE file', 'Merge lines from a file into the program.'),
  k('MID$', SF, 'P1', 'MID$(s$,start[,length]) | MID$(var$,start[,length])=s$', 'Part of a string, or replace part of a string variable.'),
  k('MKDIR', S, 'P3', 'MKDIR path', 'Create a directory.'),
  k('MOTOR', S, 'HW', 'MOTOR [state]', 'Turn the cassette motor on or off.'),
  k('NAME', S, 'P2', 'NAME old AS new', 'Rename a file.'),
  k('NEW', C, 'P1', 'NEW', 'Delete the program and clear all variables.'),
  k('NEXT', S, 'P1', 'NEXT [var[,var]...]', 'End a FOR loop.'),
  k('ON', S, 'P1', 'ON n GOTO|GOSUB lines | ON ERROR GOTO line | ON KEY(n)|TIMER(s) GOSUB line', 'Branch by value, or set up error and event trapping.'),
  k('OPEN', S, 'P2', 'OPEN file FOR mode AS [#]n | OPEN mode,[#]n,file', 'Open a file.'),
  k('OPTION', S, 'P1', 'OPTION BASE 0|1', 'Set the lowest array index.'),
  k('OUT', S, 'HW', 'OUT port,value', 'Send a byte to an I/O port.'),
  k('PAINT', S, 'P1', 'PAINT [STEP](x,y)[,paint[,border]]', 'Fill an area up to a border colour.'),
  k('PALETTE', S, 'P3', 'PALETTE [attribute,colour] | PALETTE USING array', 'Change the screen palette.'),
  k('PCOPY', S, 'P3', 'PCOPY source,destination', 'Copy one screen page to another.'),
  k('PEN', SF, 'HW', 'PEN ON|OFF|STOP | PEN(n)', 'Light pen.'),
  k('PLAY', SF, 'P2', 'PLAY string', 'Play music in the music macro language.'),
  k('POKE', S, 'HW', 'POKE address,value', 'Write a byte into memory.'),
  k('PRESET', S, 'P1', 'PRESET [STEP](x,y)[,colour]', 'Draw a point in the background colour (or the given colour).'),
  k('PRINT', S, 'P1', 'PRINT [items] | ? [items]', 'Print text and numbers on the screen.'),
  k('PSET', S, 'P1', 'PSET [STEP](x,y)[,colour]', 'Draw a point.'),
  k('PUT', S, 'P3', 'PUT [#]n[,record] | PUT (x,y),array[,action]', 'Write a random-access record, or draw an array image on the screen.'),
  k('RANDOMIZE', S, 'P1', 'RANDOMIZE [seed]', 'Reseed the random number generator.'),
  k('READ', S, 'P1', 'READ var[,var]...', 'Read the next values from DATA statements.'),
  k('REM', S, 'P1', "REM comment | ' comment", 'A comment; the rest of the line is ignored.'),
  k('RENUM', C, 'P2', 'RENUM [new][,[old][,increment]]', 'Renumber program lines.'),
  k('RESET', S, 'P2', 'RESET', 'Close all files.'),
  k('RESTORE', S, 'P1', 'RESTORE [line]', 'Make READ start again from the first (or given) DATA line.'),
  k('RESUME', S, 'P1', 'RESUME [0|NEXT|line]', 'Leave an error handler and continue.'),
  k('RETURN', S, 'P1', 'RETURN [line]', 'Return from a subroutine.'),
  k('RMDIR', S, 'P3', 'RMDIR path', 'Remove a directory.'),
  k('RSET', S, 'P3', 'RSET var$=string', 'Right-justify a string into a FIELD variable.'),
  k('RUN', C, 'P1', 'RUN [line|file]', 'Run the program.'),
  k('SAVE', C, 'P1', 'SAVE file[,A|,P]', 'Save the program.'),
  k('SCREEN', SF, 'P1', 'SCREEN mode | SCREEN(row,col[,z])', 'Set the screen mode, or read a character from the screen.'),
  k('SHELL', S, 'HW', 'SHELL [command]', 'Run a DOS command.'),
  k('SOUND', S, 'P1', 'SOUND frequency,duration', 'Play a tone; duration is in clock ticks (18.2 per second).'),
  k('STOP', S, 'P1', 'STOP', 'Stop the program; CONT resumes it.'),
  k('STRIG', SF, 'HW', 'STRIG ON|OFF | STRIG(n)', 'Joystick buttons.'),
  k('SWAP', S, 'P1', 'SWAP var1,var2', 'Exchange the values of two variables.'),
  k('SYSTEM', C, 'P1', 'SYSTEM', 'Leave BASIC.'),
  k('TIME$', SF, 'P1', 'TIME$', 'The current time as hh:mm:ss.'),
  k('TIMER', SF, 'P1', 'TIMER | TIMER ON|OFF|STOP', 'Seconds since midnight, or control timer event trapping.'),
  k('TROFF', S, 'P1', 'TROFF', 'Stop tracing line numbers.'),
  k('TRON', S, 'P1', 'TRON', 'Trace: print each line number as it runs.'),
  k('UNLOCK', S, 'HW', 'UNLOCK [#]n[,[record][TO record]]', 'Unlock part of a shared file.'),
  k('VIEW', S, 'P3', 'VIEW [[SCREEN](x1,y1)-(x2,y2)[,[fill][,border]]] | VIEW PRINT', 'Set the graphics or text viewport.'),
  k('WAIT', S, 'HW', 'WAIT port,and[,xor]', 'Wait for an I/O port bit pattern.'),
  k('WEND', S, 'P1', 'WEND', 'End a WHILE loop.'),
  k('WHILE', S, 'P1', 'WHILE condition', 'Repeat statements up to WEND while a condition is true.'),
  k('WIDTH', S, 'P1', 'WIDTH 40|80', 'Set the number of text columns.'),
  k('WINDOW', S, 'P3', 'WINDOW [[SCREEN](x1,y1)-(x2,y2)]', 'Set your own graphics coordinates.'),
  k('WRITE', S, 'P1', 'WRITE [items]', 'Print values separated by commas, strings in quotes.'),

  // Functions
  k('ABS', F, 'P1', 'ABS(x)', 'Absolute value.'),
  k('ASC', F, 'P1', 'ASC(s$)', 'Character code of the first character.'),
  k('ATN', F, 'P1', 'ATN(x)', 'Arctangent in radians.'),
  k('CDBL', F, 'P1', 'CDBL(x)', 'Convert to double precision.'),
  k('CHR$', F, 'P1', 'CHR$(code)', 'The character with this code (0-255).'),
  k('CINT', F, 'P1', 'CINT(x)', 'Round to the nearest integer.'),
  k('COS', F, 'P1', 'COS(x)', 'Cosine of an angle in radians.'),
  k('CSNG', F, 'P1', 'CSNG(x)', 'Convert to single precision.'),
  k('CSRLIN', F, 'P1', 'CSRLIN', 'The cursor row.'),
  k('CVD', F, 'P3', 'CVD(8-byte$)', 'Convert a string from MKD$ back to a double.'),
  k('CVI', F, 'P3', 'CVI(2-byte$)', 'Convert a string from MKI$ back to an integer.'),
  k('CVS', F, 'P3', 'CVS(4-byte$)', 'Convert a string from MKS$ back to a single.'),
  k('ENVIRON$', F, 'HW', 'ENVIRON$(name$|n)', 'A DOS environment variable.'),
  k('EOF', F, 'P2', 'EOF(n)', 'True (-1) at the end of a file.'),
  k('ERDEV', F, 'HW', 'ERDEV', 'Device error code.'),
  k('ERDEV$', F, 'HW', 'ERDEV$', 'Name of the device that failed.'),
  k('ERL', F, 'P1', 'ERL', 'The line where the last error happened.'),
  k('ERR', F, 'P1', 'ERR', 'The number of the last error.'),
  k('EXP', F, 'P1', 'EXP(x)', 'e raised to the power x.'),
  k('EXTERR', F, 'HW', 'EXTERR(n)', 'Extended DOS error information.'),
  k('FIX', F, 'P1', 'FIX(x)', 'Drop the fraction (truncate toward zero).'),
  k('FRE', F, 'P1', 'FRE(x)', 'Free memory in bytes.'),
  k('HEX$', F, 'P1', 'HEX$(x)', 'Hexadecimal text of a number.'),
  k('INKEY$', F, 'P1', 'INKEY$', 'The next key pressed, or "" if none (does not wait).'),
  k('INP', F, 'HW', 'INP(port)', 'Read a byte from an I/O port.'),
  k('INPUT$', F, 'P1', 'INPUT$(n[,[#]file])', 'Wait for n characters without echo.'),
  k('INSTR', F, 'P1', 'INSTR([start,]s$,find$)', 'Position of find$ in s$, or 0.'),
  k('INT', F, 'P1', 'INT(x)', 'Largest integer not above x.'),
  k('IOCTL$', F, 'HW', 'IOCTL$([#]n)', 'Read a control string from a device driver.'),
  k('LEFT$', F, 'P1', 'LEFT$(s$,n)', 'The first n characters.'),
  k('LEN', F, 'P1', 'LEN(s$)', 'Number of characters.'),
  k('LOC', F, 'P2', 'LOC(n)', 'Current position in a file.'),
  k('LOF', F, 'P2', 'LOF(n)', 'Length of a file in bytes.'),
  k('LOG', F, 'P1', 'LOG(x)', 'Natural logarithm.'),
  k('LPOS', F, 'HW', 'LPOS(n)', 'Printer head position.'),
  k('MKD$', F, 'P3', 'MKD$(x#)', 'An 8-byte string holding a double.'),
  k('MKI$', F, 'P3', 'MKI$(x%)', 'A 2-byte string holding an integer.'),
  k('MKS$', F, 'P3', 'MKS$(x!)', 'A 4-byte string holding a single.'),
  k('OCT$', F, 'P1', 'OCT$(x)', 'Octal text of a number.'),
  k('PEEK', F, 'HW', 'PEEK(address)', 'Read a byte from memory.'),
  k('PMAP', F, 'P3', 'PMAP(coordinate,n)', 'Convert between WINDOW and screen coordinates.'),
  k('POINT', F, 'P1', 'POINT(x,y) | POINT(n)', 'Colour of a pixel, or the last graphics position.'),
  k('POS', F, 'P1', 'POS(0)', 'The cursor column.'),
  k('RIGHT$', F, 'P1', 'RIGHT$(s$,n)', 'The last n characters.'),
  k('RND', F, 'P1', 'RND[(x)]', 'A random number from 0 up to (not including) 1.'),
  k('SGN', F, 'P1', 'SGN(x)', 'Sign: -1, 0 or 1.'),
  k('SIN', F, 'P1', 'SIN(x)', 'Sine of an angle in radians.'),
  k('SPACE$', F, 'P1', 'SPACE$(n)', 'A string of n spaces.'),
  k('SPC', F, 'P1', 'SPC(n)', 'In PRINT: print n spaces.'),
  k('SQR', F, 'P1', 'SQR(x)', 'Square root.'),
  k('STICK', F, 'HW', 'STICK(n)', 'Joystick position.'),
  k('STR$', F, 'P1', 'STR$(x)', 'A number as text.'),
  k('STRING$', F, 'P1', 'STRING$(n,code|s$)', 'n copies of one character.'),
  k('TAB', F, 'P1', 'TAB(n)', 'In PRINT: move to column n.'),
  k('TAN', F, 'P1', 'TAN(x)', 'Tangent of an angle in radians.'),
  k('USR', F, 'HW', 'USR[n](x)', 'Call a machine-language function.'),
  k('VAL', F, 'P1', 'VAL(s$)', 'The number at the start of a string.'),
  k('VARPTR', F, 'HW', 'VARPTR(var)', 'Memory address of a variable.'),
  k('VARPTR$', F, 'HW', 'VARPTR$(var)', 'Memory address of a variable as a 3-byte string.'),

  // Operators
  k('AND', OP, 'P1', 'a AND b', 'Bitwise and logical AND.'),
  k('EQV', OP, 'P1', 'a EQV b', 'Bitwise equivalence.'),
  k('IMP', OP, 'P1', 'a IMP b', 'Bitwise implication.'),
  k('MOD', OP, 'P1', 'a MOD b', 'Remainder of integer division.'),
  k('NOT', OP, 'P1', 'NOT a', 'Bitwise and logical NOT.'),
  k('OR', OP, 'P1', 'a OR b', 'Bitwise and logical OR.'),
  k('XOR', OP, 'P1', 'a XOR b', 'Bitwise exclusive OR.'),

  // Words used inside other statements
  k('ACCESS', KW, 'P2', 'OPEN ... ACCESS READ|WRITE', 'Part of OPEN.'),
  k('APPEND', KW, 'P2', 'OPEN ... FOR APPEND', 'Part of OPEN: add to the end of a file.'),
  k('AS', KW, 'P2', 'OPEN ... AS #n | NAME a AS b', 'Part of OPEN, NAME and FIELD.'),
  k('BASE', KW, 'P1', 'OPTION BASE n', 'Part of OPTION BASE.'),
  k('ELSE', KW, 'P1', 'IF ... THEN ... ELSE ...', 'Part of IF.'),
  k('FN', KW, 'P1', 'DEF FNname | FNname(args)', 'Marks a user function.'),
  k('OFF', KW, 'P2', 'KEY OFF | TIMER OFF', 'Turns a feature or trap off.'),
  k('OUTPUT', KW, 'P2', 'OPEN ... FOR OUTPUT', 'Part of OPEN: write a new file.'),
  k('SHARED', KW, 'HW', 'OPEN ... SHARED', 'Part of OPEN: file sharing.'),
  k('STEP', KW, 'P1', 'FOR ... STEP n | PSET STEP(dx,dy)', 'Loop increment, or relative graphics coordinates.'),
  k('THEN', KW, 'P1', 'IF ... THEN ...', 'Part of IF.'),
  k('TO', KW, 'P1', 'FOR v=a TO b', 'Part of FOR and other ranges.'),
  k('USING', KW, 'P2', 'PRINT USING format$; items', 'Formatted printing.'),
]);

const byName = new Map(KEYWORDS.map((kw) => [kw.name, kw]));

/** Upper-case names of every GW-BASIC reserved word. */
export const RESERVED_WORDS: ReadonlySet<string> = new Set(byName.keys());

export function keywordInfo(name: string): KeywordInfo | undefined {
  return byName.get(name.toUpperCase());
}

export function isReservedWord(name: string): boolean {
  return RESERVED_WORDS.has(name.toUpperCase());
}
