/** React wrapper around a CodeMirror editor set up for GW-BASIC. */
import { autocompletion } from '@codemirror/autocomplete';
import { linter, lintGutter } from '@codemirror/lint';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { useEffect, useRef } from 'react';
import type { ExtensionDef } from '../basic';
import { basicCompletions, diagnosticsFor, toCmDiagnostics, type EditorMode } from './assist';
import { gwbasicHighlight, gwbasicLanguage } from './gwbasic-language';

export interface BasicEditorProps {
  readonly value: string;
  readonly onChange?: (text: string) => void;
  readonly mode?: EditorMode;
  readonly extensions?: readonly ExtensionDef[];
  readonly label: string;
  /** Ctrl+Enter / Cmd+Enter. */
  readonly onRun?: () => void;
  /** Show the text without allowing edits (it can still be selected and copied). */
  readonly readOnly?: boolean;
  /** Turn off error underlines (for generated or read-only text). */
  readonly lint?: boolean;
}

const theme = EditorView.theme(
  {
    '&': { backgroundColor: '#000060', color: '#ffffff', height: '100%', fontSize: '15px' },
    '.cm-content': { fontFamily: "'Px437 IBM VGA 8x16', 'Cascadia Mono', Consolas, monospace", caretColor: '#ffff55' },
    '.cm-gutters': { backgroundColor: '#00003a', color: '#5555ff', border: 'none' },
    '.cm-activeLine': { backgroundColor: '#0000aa55' },
    '.cm-activeLineGutter': { backgroundColor: '#0000aa' },
    '&.cm-focused .cm-cursor': { borderLeftColor: '#ffff55', borderLeftWidth: '2px' },
    '.cm-tooltip': { backgroundColor: '#101030', color: '#eee', border: '1px solid #5555ff' },
    '.cm-tooltip-autocomplete ul li[aria-selected]': { backgroundColor: '#0000aa', color: '#ffff55' },
  },
  { dark: true },
);

const NO_EXTENSIONS: readonly ExtensionDef[] = [];

export function BasicEditor({ value, onChange, mode = 'program', extensions = NO_EXTENSIONS, label, onRun, readOnly = false, lint = true }: BasicEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const callbacks = useRef({ onChange, onRun, extensions });
  callbacks.current = { onChange, onRun, extensions };
  // Rebuild the editor only when the set of extension names really changes, not on every render.
  const extensionKey = extensions.map((e) => `${e.name}:${e.kind}`).join(',');

  useEffect(() => {
    if (!host.current) return;
    const extensions = callbacks.current.extensions;
    const names = new Set(extensions.map((e) => e.name.toUpperCase()));
    const v = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          keymap.of([{ key: 'Mod-Enter', run: () => (callbacks.current.onRun?.(), true) }]),
          basicSetup,
          gwbasicLanguage(names),
          gwbasicHighlight,
          autocompletion({ override: [basicCompletions(extensions)], icons: false }),
          lint ? [linter((vw) => toCmDiagnostics(vw.state.doc, diagnosticsFor(vw.state.doc.toString(), mode, extensions)), { delay: 400 }), lintGutter()] : [],
          EditorState.readOnly.of(readOnly),
          theme,
          EditorView.contentAttributes.of({ 'aria-label': label }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) callbacks.current.onChange?.(u.state.doc.toString());
          }),
        ],
      }),
    });
    view.current = v;
    return () => {
      v.destroy();
      view.current = null;
    };
    // Created once per mode/label/extension set; text updates go through the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, extensionKey, label, readOnly, lint]);

  // Text changed from outside (e.g. the console's program): replace the document.
  useEffect(() => {
    const v = view.current;
    if (v && v.state.doc.toString() !== value) {
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } });
    }
  }, [value]);

  return <div ref={host} className="basic-editor" />;
}
