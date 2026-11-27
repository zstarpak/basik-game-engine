import { describe, expect, it } from 'vitest';
import { BasicError, ERROR_MESSAGES, ErrorCode, errorMessage } from '../../src/basic/errors';

describe('error table', () => {
  it.each([
    [1, 'NEXT without FOR'],
    [2, 'Syntax error'],
    [5, 'Illegal function call'],
    [11, 'Division by zero'],
    [17, "Can't continue"],
    [53, 'File not found'],
    [73, 'Advanced Feature'],
    [76, 'Path not found'],
  ])('code %i is "%s"', (code, message) => {
    expect(errorMessage(code)).toBe(message);
  });

  it.each([0, 21, 28, 31, 49, 56, 59, 60, 65, 77, 255])('code %i is "Unprintable error"', (code) => {
    expect(errorMessage(code)).toBe('Unprintable error');
  });

  it('every named code has a message', () => {
    for (const code of Object.values(ErrorCode)) {
      expect(ERROR_MESSAGES.has(code)).toBe(true);
    }
  });

  it('BasicError carries code, message and column', () => {
    const e = new BasicError(ErrorCode.SyntaxError, 4);
    expect(e).toBeInstanceOf(Error);
    expect(e.code).toBe(2);
    expect(e.message).toBe('Syntax error');
    expect(e.column).toBe(4);
  });
});
