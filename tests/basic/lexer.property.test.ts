/**
 * Property tests for the lexer.
 * Property 4 (case does not matter) and the lexer part of Property 21 (catalogue consistency)
 * from the gwbasic-interpreter design.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { KEYWORDS, isReservedWord } from '../../src/basic/catalog';
import { detokenize, lexLine } from '../../src/basic/lexer';

const RUNS = { numRuns: 300 };

// Keywords that do not swallow the rest of the line.
const plainKeywords = KEYWORDS.map((k) => k.name).filter((n) => n !== 'REM' && n !== 'DATA');

type Piece = { text: string; caseFree: boolean };

const keywordPiece = fc.constantFrom(...plainKeywords).map((text): Piece => ({ text, caseFree: true }));

const identPiece = fc
  .tuple(
    fc.stringMatching(/^[A-Za-z][A-Za-z0-9]{0,7}$/),
    fc.constantFrom('', '$', '%', '!', '#'),
  )
  .filter(([base]) => !isReservedWord(base) && !base.toUpperCase().startsWith('FN'))
  .filter(([base, suffix]) => !isReservedWord(base + suffix))
  .map(([base, suffix]): Piece => ({ text: base + suffix, caseFree: true }));

const numberPiece = fc.integer({ min: 0, max: 32767 }).map((n): Piece => ({ text: String(n), caseFree: false }));

const stringPiece = fc
  .stringMatching(/^[ -!#-~]{0,12}$/) // printable ASCII without the double quote
  .map((s): Piece => ({ text: `"${s}"`, caseFree: false }));

const opPiece = fc
  .constantFrom('+', '-', '*', '/', '=', '<', '>', '(', ')', ',', ';', ':', '^', '\\')
  .map((text): Piece => ({ text, caseFree: false }));

const pieces = fc.array(fc.oneof(keywordPiece, identPiece, numberPiece, stringPiece, opPiece), {
  minLength: 1,
  maxLength: 20,
});

function randomCase(text: string, flips: boolean[]): string {
  return [...text].map((ch, i) => (flips[i % Math.max(flips.length, 1)] ? ch.toLowerCase() : ch.toUpperCase())).join('');
}

const shape = (src: string) => lexLine(src).tokens.map((t) => `${t.kind}:${t.value}`);

describe('Property 4: case does not matter', () => {
  it('changing the case of keywords and names leaves LIST output unchanged', () => {
    fc.assert(
      fc.property(pieces, fc.array(fc.boolean(), { minLength: 1, maxLength: 16 }), fc.integer({ min: 1, max: 65529 }), (ps, flips, n) => {
        const original = `${n} ${ps.map((p) => p.text).join(' ')}`;
        const variant = `${n} ${ps.map((p) => (p.caseFree ? randomCase(p.text, flips) : p.text)).join(' ')}`;
        expect(detokenize(lexLine(variant))).toBe(detokenize(lexLine(original)));
      }),
      RUNS,
    );
  });

  it('lexing the LIST output gives the same tokens again', () => {
    fc.assert(
      fc.property(pieces, fc.integer({ min: 0, max: 65529 }), (ps, n) => {
        const src = `${n} ${ps.map((p) => p.text).join(' ')}`;
        const listed = detokenize(lexLine(src));
        expect(shape(listed)).toEqual(shape(src));
        expect(detokenize(lexLine(listed))).toBe(listed);
      }),
      RUNS,
    );
  });
});

describe('Property 21 (lexer part): catalogue consistency', () => {
  it('every catalogue word lexes as that keyword', () => {
    for (const { name } of KEYWORDS) {
      for (const text of [name, name.toLowerCase()]) {
        const first = lexLine(text).tokens[0];
        expect(first, text).toMatchObject({ kind: 'keyword', value: name });
      }
    }
  });

  it('a name that merely contains a keyword lexes as one identifier', () => {
    const embeddable = KEYWORDS.map((k) => k.name).filter((n) => !n.endsWith('$'));
    fc.assert(
      fc.property(
        fc.stringMatching(/^[QXZ]{1,3}$/),
        fc.constantFrom(...embeddable),
        fc.stringMatching(/^[QXZ]{0,3}$/),
        (prefix, keyword, suffix) => {
          const name = prefix + keyword + suffix;
          fc.pre(!isReservedWord(name));
          const { tokens } = lexLine(name);
          expect(tokens).toHaveLength(1);
          expect(tokens[0]).toMatchObject({ kind: 'ident', value: name });
        },
      ),
      RUNS,
    );
  });
});
