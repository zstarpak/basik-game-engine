/** Autocomplete and error underlines for GW-BASIC, from the interpreter's catalogue and parser. */
import type { Completion, CompletionContext, CompletionResult } from '@codemirror/autocomplete';
import type { Diagnostic as CmDiagnostic } from '@codemirror/lint';
import type { Text } from '@codemirror/state';
import { KEYWORDS, type Diagnostic, type ExtensionDef } from '../basic';
import type { ExtensionKind } from '../basic/parser';
import { loadScript, ProgramStore } from '../basic/program';

export type EditorMode = 'program' | 'script';

export function completionOptions(extensions: readonly ExtensionDef[] = []): Completion[] {
  const fromCatalogue = KEYWORDS.filter((k) => !k.roles.includes('keyword') || ['THEN', 'ELSE', 'TO', 'STEP'].includes(k.name)).map(
    (k): Completion => ({
      label: k.name,
      type: k.roles.includes('function') && !k.roles.includes('statement') ? 'function' : 'keyword',
      detail: k.syntax,
      info: k.priority === 'HW' ? `${k.doc} (Not available in Basik: needs PC hardware.)` : k.doc,
      boost: k.priority === 'HW' ? -10 : k.priority === 'P1' ? 2 : 0,
    }),
  );
  const fromHost = extensions.map(
    (e): Completion => ({
      label: e.name.toUpperCase(),
      type: e.kind === 'function' ? 'function' : 'keyword',
      detail: e.kind === 'function' ? `${e.name.toUpperCase()}(...)` : e.name.toUpperCase(),
      info: `${e.doc} (Basik engine)`,
      boost: 5,
    }),
  );
  return [...fromHost, ...fromCatalogue];
}

/** Completion source: the word before the cursor, matched case-insensitively. */
export function basicCompletions(extensions: readonly ExtensionDef[] = []) {
  const options = completionOptions(extensions);
  return (ctx: CompletionContext): CompletionResult | null => {
    const word = ctx.matchBefore(/[A-Za-z][A-Za-z0-9$]*/);
    if (!word || (word.from === word.to && !ctx.explicit)) return null;
    const line = ctx.state.doc.lineAt(ctx.pos);
    const before = line.text.slice(0, ctx.pos - line.from);
    // No completions inside strings or comments.
    if ((before.split('"').length - 1) % 2 === 1 || /(^|[:\s])(REM\b|')/i.test(before.slice(0, word.from - line.from))) return null;
    return { from: word.from, options, validFor: /^[A-Za-z0-9$]*$/ };
  };
}

export function diagnosticsFor(text: string, mode: EditorMode, extensions: readonly ExtensionDef[] = [], scriptId = 'editor'): Diagnostic[] {
  const kinds = new Map<string, ExtensionKind>(extensions.map((e) => [e.name.toUpperCase(), e.kind]));
  const options = { extensions: kinds };
  if (mode === 'script') return [...loadScript(scriptId, text, options).diagnostics];
  return new ProgramStore(options).load(text, scriptId);
}

/** Map interpreter diagnostics (row, column) to CodeMirror ranges. */
export function toCmDiagnostics(doc: Text, diags: readonly Diagnostic[]): CmDiagnostic[] {
  return diags.map((d) => {
    const line = doc.line(Math.min(doc.lines, d.row + 1));
    const from = Math.min(line.to, line.from + d.column);
    const rest = line.text.slice(from - line.from);
    const len = Math.max(1, /^\S+/.exec(rest)?.[0].length ?? 1);
    const message =
      d.code === 66 ? 'Direct statement in file: every line of a program needs a line number' : d.line !== null ? `${d.message} in ${d.line}` : d.message;
    return { from, to: Math.min(line.to, from + len) || from, severity: 'error', message, source: 'GW-BASIC' };
  });
}
