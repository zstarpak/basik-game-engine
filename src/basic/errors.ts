/** GW-BASIC 3.23 error numbers and messages. Codes not listed print "Unprintable error". */
export const ERROR_MESSAGES: ReadonlyMap<number, string> = new Map([
  [1, 'NEXT without FOR'],
  [2, 'Syntax error'],
  [3, 'RETURN without GOSUB'],
  [4, 'Out of DATA'],
  [5, 'Illegal function call'],
  [6, 'Overflow'],
  [7, 'Out of memory'],
  [8, 'Undefined line number'],
  [9, 'Subscript out of range'],
  [10, 'Duplicate Definition'],
  [11, 'Division by zero'],
  [12, 'Illegal direct'],
  [13, 'Type mismatch'],
  [14, 'Out of string space'],
  [15, 'String too long'],
  [16, 'String formula too complex'],
  [17, "Can't continue"],
  [18, 'Undefined user function'],
  [19, 'No RESUME'],
  [20, 'RESUME without error'],
  [22, 'Missing operand'],
  [23, 'Line buffer overflow'],
  [24, 'Device Timeout'],
  [25, 'Device Fault'],
  [26, 'FOR without NEXT'],
  [27, 'Out of paper'],
  [29, 'WHILE without WEND'],
  [30, 'WEND without WHILE'],
  [50, 'FIELD overflow'],
  [51, 'Internal error'],
  [52, 'Bad file number'],
  [53, 'File not found'],
  [54, 'Bad file mode'],
  [55, 'File already open'],
  [57, 'Device I/O Error'],
  [58, 'File already exists'],
  [61, 'Disk full'],
  [62, 'Input past end'],
  [63, 'Bad record number'],
  [64, 'Bad file name'],
  [66, 'Direct statement in file'],
  [67, 'Too many files'],
  [68, 'Device Unavailable'],
  [69, 'Communication buffer overflow'],
  [70, 'Permission Denied'],
  [71, 'Disk not Ready'],
  [72, 'Disk media error'],
  [73, 'Advanced Feature'],
  [74, 'Rename across disks'],
  [75, 'Path/File Access Error'],
  [76, 'Path not found'],
]);

/** Named codes used by the interpreter, so call sites read clearly. */
export const ErrorCode = {
  NextWithoutFor: 1,
  SyntaxError: 2,
  ReturnWithoutGosub: 3,
  OutOfData: 4,
  IllegalFunctionCall: 5,
  Overflow: 6,
  OutOfMemory: 7,
  UndefinedLineNumber: 8,
  SubscriptOutOfRange: 9,
  DuplicateDefinition: 10,
  DivisionByZero: 11,
  IllegalDirect: 12,
  TypeMismatch: 13,
  StringTooLong: 15,
  CantContinue: 17,
  UndefinedUserFunction: 18,
  NoResume: 19,
  ResumeWithoutError: 20,
  MissingOperand: 22,
  ForWithoutNext: 26,
  WhileWithoutWend: 29,
  WendWithoutWhile: 30,
  InternalError: 51,
  BadFileNumber: 52,
  FileNotFound: 53,
  BadFileMode: 54,
  FileAlreadyOpen: 55,
  FileAlreadyExists: 58,
  InputPastEnd: 62,
  BadFileName: 64,
  DirectStatementInFile: 66,
  FieldOverflow: 50,
  BadRecordNumber: 63,
  AdvancedFeature: 73,
} as const;

export function errorMessage(code: number): string {
  return ERROR_MESSAGES.get(code) ?? 'Unprintable error';
}

/** A GW-BASIC run-time or syntax error. `column` is set for syntax errors when known. */
export class BasicError extends Error {
  readonly code: number;
  readonly column: number | undefined;

  constructor(code: number, column?: number) {
    super(errorMessage(code));
    this.name = 'BasicError';
    this.code = code;
    this.column = column;
  }
}
