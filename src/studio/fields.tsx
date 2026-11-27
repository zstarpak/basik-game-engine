/** Labelled form fields for the Properties panel. */
import { useEffect, useId, useState, type ReactNode } from 'react';
import { EGA_RGB } from '../basic/screen/modes';
import type { AssetKind } from '../game/project';
import { renameAsset } from './commands';

export function Field({ label, children, error, hint }: { label: string; children: (id: string) => ReactNode; error?: string | null; hint?: string }) {
  const id = useId();
  return (
    <div className={`field${error ? ' has-error' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {hint && !error && <span className="field-hint">{hint}</span>}
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

export function TextField(props: { label: string; value: string; onChange: (v: string) => void; disabled?: boolean; hint?: string; mono?: boolean; placeholder?: string }) {
  return (
    <Field label={props.label} hint={props.hint}>
      {(id) => (
        <input
          id={id}
          className={props.mono ? 'mono' : undefined}
          value={props.value}
          placeholder={props.placeholder}
          disabled={props.disabled}
          spellCheck={false}
          onChange={(e) => props.onChange(e.target.value)}
        />
      )}
    </Field>
  );
}

/** A number input that only reports valid numbers within range. */
export function NumberField(props: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; disabled?: boolean }) {
  const [text, setText] = useState(String(props.value));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setText(String(props.value)), [props.value]);
  return (
    <Field label={props.label} error={error}>
      {(id) => (
        <input
          id={id}
          type="number"
          value={text}
          min={props.min}
          max={props.max}
          step={props.step ?? 1}
          disabled={props.disabled}
          aria-invalid={error !== null}
          onChange={(e) => {
            setText(e.target.value);
            const n = Number(e.target.value);
            if (e.target.value.trim() === '' || !Number.isFinite(n)) return setError('Enter a number.');
            if ((props.min !== undefined && n < props.min) || (props.max !== undefined && n > props.max)) {
              return setError(`Use ${props.min ?? '…'} to ${props.max ?? '…'}.`);
            }
            setError(null);
            props.onChange(n);
          }}
        />
      )}
    </Field>
  );
}

/** Rename an asset: validated, applied on Enter or when the field loses focus. */
export function NameField({ kind, id, name, disabled }: { kind: AssetKind; id: string; name: string; disabled?: boolean }) {
  const [text, setText] = useState(name);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setText(name);
    setError(null);
  }, [name, id]);
  const commit = () => {
    if (text === name) return setError(null);
    setError(renameAsset(kind, id, text.trim()));
  };
  return (
    <Field label="Name" error={error} hint="Used in BASIC, e.g. SPAWN or GHOST.X">
      {(fid) => (
        <input
          id={fid}
          value={text}
          disabled={disabled}
          aria-invalid={error !== null}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') {
              setText(name);
              setError(null);
            }
          }}
        />
      )}
    </Field>
  );
}

export const EGA_NAMES = [
  'Black', 'Blue', 'Green', 'Cyan', 'Red', 'Magenta', 'Brown', 'Light grey',
  'Dark grey', 'Light blue', 'Light green', 'Light cyan', 'Light red', 'Light magenta', 'Yellow', 'White',
];

export const hex = (rgb: number) => `#${rgb.toString(16).padStart(6, '0')}`;

/** The 16 EGA colours as a radio group. */
export function ColorField({ label, value, onChange, disabled }: { label: string; value: number; onChange: (c: number) => void; disabled?: boolean }) {
  return (
    <fieldset className="field color-field" disabled={disabled}>
      <legend>{label}</legend>
      <div className="swatches">
        {EGA_RGB.map((rgb, c) => (
          <label key={c} className={`swatch${c === value ? ' on' : ''}`} style={{ background: hex(rgb) }} title={`${c} ${EGA_NAMES[c]}`}>
            <input type="radio" name={label} className="sr-only" checked={c === value} onChange={() => onChange(c)} aria-label={`${c} ${EGA_NAMES[c]}`} />
          </label>
        ))}
      </div>
    </fieldset>
  );
}
