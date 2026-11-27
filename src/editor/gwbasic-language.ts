/**
 * GW-BASIC for CodeMirror 6: a stream tokenizer that follows the interpreter's lexer rules
 * and reads keywords from the same catalogue, plus a retro highlight style.
 */
import { HighlightStyle, StreamLanguage, syntaxHighlighting, type StreamParser } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { keywordInfo } from '../basic';

interface State {
  /** Inside REM/' (to the end of the line) or DATA (to the next unquoted colon). */
  rest: 'rem' | 'data' | null;
  atLineStart: boolean;
}

const GLUED = /^(GOTO|GOSUB|THEN|ELSE|RETURN|RESTORE|RESUME|RUN|LIST)(\d+)$/;

/** Token names used by the tokenizer (CodeMirror legacy names). */
export type TokenName = 'labelName' | 'keyword' | 'builtin' | 'atom' | 'variableName' | 'string' | 'number' | 'comment' | 'operator' | 'punctuation' | null;

export function gwbasicParser(extensions: ReadonlySet<string> = new Set()): StreamParser<State> {
  const classify = (word: string): TokenName | undefined => {
    if (extensions.has(word)) return 'atom';
    const info = keywordInfo(word);
    if (!info) return undefined;
    return info.roles.includes('function') && !info.roles.includes('statement') ? 'builtin' : 'keyword';
  };

  return {
    name: 'gwbasic',
    startState: () => ({ rest: null, atLineStart: true }),
    token(stream, state): TokenName {
      if (stream.sol()) {
        state.rest = null; // REM and DATA end with the line
        state.atLineStart = true;
      }
      if (state.rest === 'rem') {
        stream.skipToEnd();
        return 'comment';
      }
      if (state.rest === 'data') {
        let inString = false;
        while (!stream.eol()) {
          const ch = stream.peek();
          if (ch === '"') inString = !inString;
          if (ch === ':' && !inString) break;
          stream.next();
        }
        state.rest = null;
        return 'string';
      }
      if (stream.eatSpace()) return null;
      if (state.atLineStart) {
        state.atLineStart = false;
        if (stream.match(/^\d+/)) return 'labelName';
      }
      if (stream.match(/^"[^"]*"?/)) return 'string';
      if (stream.peek() === "'") {
        stream.skipToEnd();
        return 'comment';
      }
      if (stream.match(/^&[Hh][0-9A-Fa-f]+/) || stream.match(/^&[Oo]?[0-7]+/)) return 'number';
      if (stream.match(/^(\d+\.?\d*|\.\d+)([EeDd][+-]?\d+)?[%!#]?/)) return 'number';

      const m = stream.match(/^[A-Za-z][A-Za-z0-9.]*([$%!#])?/) as RegExpMatchArray | null;
      if (m) {
        const full = m[0].toUpperCase();
        const suffix = m[1] ?? '';
        const base = suffix ? full.slice(0, -1) : full;
        let kind = classify(full);
        if (!kind && suffix && suffix !== '$' && classify(base)) {
          // PRINT#1: the # belongs to the file number, not the keyword.
          stream.backUp(1);
          kind = classify(base);
        }
        if (!kind) {
          const glued = GLUED.exec(full);
          if (glued) {
            stream.backUp(glued[2]!.length);
            return 'keyword';
          }
        }
        if (kind && (base === 'REM' || full === 'REM')) state.rest = 'rem';
        if (kind && full === 'DATA') state.rest = 'data';
        if (kind) return kind;
        return base.startsWith('FN') && base.length > 2 ? 'builtin' : 'variableName';
      }
      if (stream.eat('?')) return 'keyword';
      if (stream.match(/^(<>|><|<=|=<|>=|=>|[-+*/\\^=<>])/)) return 'operator';
      if (stream.match(/^[:;,()[\]#]/)) return 'punctuation';
      stream.next();
      return null;
    },
    languageData: { commentTokens: { line: "'" } },
  };
}

export function gwbasicLanguage(extensions: ReadonlySet<string> = new Set()) {
  return StreamLanguage.define(gwbasicParser(extensions));
}

/** Colours in the spirit of the GW-BASIC/EGA palette. */
export const gwbasicHighlight = syntaxHighlighting(
  HighlightStyle.define([
    { tag: tags.labelName, color: '#55ffff' },
    { tag: tags.keyword, color: '#ffff55', fontWeight: 'bold' },
    { tag: tags.standard(tags.variableName), color: '#55ff55' },
    { tag: tags.atom, color: '#ff55ff', fontWeight: 'bold' },
    { tag: tags.variableName, color: '#ffffff' },
    { tag: tags.string, color: '#ff9955' },
    { tag: tags.number, color: '#55ffff' },
    { tag: tags.comment, color: '#8a8aff', fontStyle: 'italic' },
    { tag: tags.operator, color: '#aaaaaa' },
    { tag: tags.punctuation, color: '#aaaaaa' },
  ]),
);
