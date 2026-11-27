import { StringStream } from '@codemirror/language';
import { Text } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { completionOptions, diagnosticsFor, toCmDiagnostics } from '../../src/editor/assist';
import { gwbasicParser } from '../../src/editor/gwbasic-language';

/** Tokenize lines with the stream parser: [text, token][] per line (whitespace dropped). */
function tokens(source: string, ext: string[] = []): [string, string | null][] {
  const parser = gwbasicParser(new Set(ext));
  const state = parser.startState!(2);
  const out: [string, string | null][] = [];
  for (const line of source.split('\n')) {
    const stream = new StringStream(line, 4, 2);
    while (!stream.eol()) {
      const style = parser.token(stream, state);
      const text = stream.current();
      if (text.trim()) out.push([text, style]);
      stream.start = stream.pos;
    }
  }
  return out;
}

describe('GW-BASIC highlighting', () => {
  it('classifies line numbers, keywords, functions, variables, strings and numbers', () => {
    expect(tokens('10 PRINT LEFT$(A$, 2); "HI": X = &HFF + 1.5E3')).toEqual([
      ['10', 'labelName'], ['PRINT', 'keyword'], ['LEFT$', 'builtin'], ['(', 'punctuation'], ['A$', 'variableName'],
      [',', 'punctuation'], ['2', 'number'], [')', 'punctuation'], [';', 'punctuation'], ['"HI"', 'string'],
      [':', 'punctuation'], ['X', 'variableName'], ['=', 'operator'], ['&HFF', 'number'], ['+', 'operator'], ['1.5E3', 'number'],
    ]);
  });

  it('treats REM and apostrophe comments and DATA text specially', () => {
    expect(tokens("10 REM GOTO 20: PRINT\n20 DATA 1, \"A:B\", C: PRINT ' note")).toEqual([
      ['10', 'labelName'], ['REM', 'keyword'], [' GOTO 20: PRINT', 'comment'],
      ['20', 'labelName'], ['DATA', 'keyword'], [' 1, "A:B", C', 'string'], [':', 'punctuation'], ['PRINT', 'keyword'], ["' note", 'comment'],
    ]);
  });

  it('splits PRINT#1 and GOTO100 like the lexer, and marks engine words', () => {
    expect(tokens('PRINT#1, X: GOTO100: SPAWN "BAT"', ['SPAWN']).map(([t, s]) => `${t}:${s}`)).toEqual([
      'PRINT:keyword', '#:punctuation', '1:number', ',:punctuation', 'X:variableName', '::punctuation',
      'GOTO:keyword', '100:number', '::punctuation', 'SPAWN:atom', '"BAT":string',
    ]);
  });

  it('keeps TOTAL a variable and FN names as functions', () => {
    expect(tokens('TOTAL = FNAREA(R)').map(([t, s]) => `${t}:${s}`)).toEqual([
      'TOTAL:variableName', '=:operator', 'FNAREA:builtin', '(:punctuation', 'R:variableName', '):punctuation',
    ]);
  });
});

describe('completion and lint', () => {
  it('offers catalogue words with syntax and marks hardware words', () => {
    const options = completionOptions([{ name: 'spawn', kind: 'statement', doc: 'Spawn an object', run: () => {} }]);
    expect(options.find((o) => o.label === 'CIRCLE')).toMatchObject({ type: 'keyword', detail: expect.stringContaining('CIRCLE') });
    expect(options.find((o) => o.label === 'LEFT$')).toMatchObject({ type: 'function' });
    expect(String(options.find((o) => o.label === 'POKE')!.info)).toContain('Not available in Basik');
    expect(options[0]).toMatchObject({ label: 'SPAWN', info: 'Spawn an object (Basik engine)' });
  });

  it('underlines parser errors at the right place', () => {
    const text = '10 PRINT "OK"\n20 X = 2 +\nPRINT 3';
    const doc = Text.of(text.split('\n'));
    const diags = toCmDiagnostics(doc, diagnosticsFor(text, 'program'));
    expect(diags.map((d) => [doc.sliceString(d.from, d.to), d.message])).toEqual([
      ['', 'Missing operand in 20'],
      ['PRINT', 'Direct statement in file: every line of a program needs a line number'],
    ]);
  });

  it('checks event scripts with script rules', () => {
    expect(diagnosticsFor('X = 1\nGOTO X', 'script').map((d) => [d.line, d.message])).toEqual([[20, 'Syntax error']]);
    expect(diagnosticsFor('SPAWN "A"', 'script', [{ name: 'SPAWN', kind: 'statement', doc: '', run: () => {} }])).toEqual([]);
  });
});
