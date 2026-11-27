/**
 * Property 3 (LIST round trip, structural part) and Property 20 (script numbering).
 * The behavioural half of Property 3 (same transcript) is added with the VM.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { LineAst } from '../../src/basic/ast';
import { loadScript, ProgramStore } from '../../src/basic/program';

const RUNS = { numRuns: 200 };

const names = fc.constantFrom('A', 'B1', 'X$', 'N%', 'SCORE', 'PLAYER.X', 'Q#', 'T!');
const numVar = fc.constantFrom('A', 'B1', 'N%', 'SCORE', 'PLAYER.X', 'Q#');
const sp = fc.constantFrom('', ' ', '  ');
const casing = fc.boolean();

const atom = fc.oneof(
  fc.integer({ min: 0, max: 32767 }).map(String),
  fc.constantFrom('1.5', '.25', '1E3', '&HFF', '3#'),
  numVar,
);
const expr: fc.Arbitrary<string> = fc.letrec((tie) => ({
  e: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    atom,
    fc.tuple(tie('e'), fc.constantFrom('+', '-', '*', '/', '^', ' MOD ', ' AND ', '<', '<>', '>='), tie('e')).map(([a, o, b]) => `${a}${o}${b}`),
    tie('e').map((a) => `(${a})`),
    tie('e').map((a) => `ABS(${a})`),
  ),
})).e as fc.Arbitrary<string>;

const text = fc.stringMatching(/^[A-Za-z0-9 ,.!?]{0,15}$/);

const stmt: fc.Arbitrary<string> = fc.oneof(
  fc.tuple(sp, expr).map(([s, e]) => `PRINT${s} ${e};`),
  fc.tuple(numVar, sp, expr).map(([v, s, e]) => `${v}${s}=${s}${e}`),
  fc.tuple(text).map(([t]) => `PRINT "${t}"`),
  fc.integer({ min: 1, max: 65529 }).map((n) => `GOTO ${n}`),
  fc.tuple(expr, fc.integer({ min: 1, max: 999 })).map(([e, n]) => `IF ${e} THEN ${n} ELSE PRINT 1`),
  fc.tuple(expr, expr).map(([a, b]) => `FOR I = ${a} TO ${b} STEP 2`),
  fc.constant('NEXT I'),
  text.map((t) => `REM ${t}`),
  text.map((t) => `' ${t}`),
  text.map((t) => `DATA 1, "${t}", ${t.replace(/,/g, '')}`),
  fc.tuple(names, expr).map(([n, e]) => `${n.endsWith('$') ? 'Y' : n} = ${e}`),
);

function randomCase(src: string, lower: boolean): string {
  // Only change case outside strings, comments and DATA, which LIST keeps as typed.
  return src.replace(/^[^"'R]*?(?=REM|DATA|"|'|$)/, (code) => (lower ? code.toLowerCase() : code));
}

const line = fc
  .tuple(fc.integer({ min: 0, max: 65529 }), fc.array(stmt, { minLength: 1, maxLength: 3 }), casing, sp)
  .map(([n, ss, lower, s]) => `${s}${n}${s} ${randomCase(ss.join(' : '), lower)}`);

const program = fc.array(line, { minLength: 1, maxLength: 15 });

/** AST without source columns and tokens, for structural comparison. */
function shape(lines: readonly LineAst[]): unknown {
  return JSON.parse(
    JSON.stringify(
      lines.map((l) => ({ number: l.number, stmts: l.stmts, errors: l.errors.map((e) => e.code) })),
      (key, value) => (key === 'col' ? undefined : value),
    ),
  );
}

describe('Property 3: LIST round trip', () => {
  it('re-entering the LIST output gives the same listing and the same parsed program', () => {
    fc.assert(
      fc.property(program, (rows) => {
        const first = new ProgramStore();
        first.load(rows.join('\n'));
        const listed = first.list();

        const second = new ProgramStore();
        second.load(listed.join('\n'));
        expect(second.list()).toEqual(listed);
        expect(shape(second.all())).toEqual(shape(first.all()));
      }),
      RUNS,
    );
  });
});

describe('Property 20: script numbering', () => {
  it('n unnumbered rows are numbered 10..10n', () => {
    fc.assert(
      fc.property(fc.array(stmt, { minLength: 1, maxLength: 30 }), (rows) => {
        const s = loadScript('s', rows.join('\n'));
        expect(s.lines.map((l) => l.number)).toEqual(rows.map((_, i) => 10 * (i + 1)));
      }),
      RUNS,
    );
  });

  it('a mix of numbered and unnumbered rows is error 2 at the first unnumbered row', () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(stmt, fc.boolean()), { minLength: 2, maxLength: 20 }),
        fc.integer({ min: 1, max: 9999 }),
        (rows, base) => {
          const flags = rows.map(([, numbered]) => numbered);
          fc.pre(flags.includes(true) && flags.includes(false));
          const src = rows.map(([s, numbered], i) => (numbered ? `${base + i} ${s}` : s)).join('\n');
          const result = loadScript('s', src);
          expect(result.lines).toEqual([]);
          expect(result.diagnostics).toHaveLength(1);
          expect(result.diagnostics[0]).toMatchObject({ code: 2, row: flags.indexOf(false) });
        },
      ),
      RUNS,
    );
  });
});
