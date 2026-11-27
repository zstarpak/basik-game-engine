/**
 * Event actions -> GW-BASIC. The script is unnumbered, so loadScript numbers row r as
 * 10 * (r + 1); `rows[r]` says which action produced row r, for errors and the editor.
 */
import type { Action, GameEvent, Project } from './project';

export interface GeneratedScript {
  readonly text: string;
  /** For each row: the index of the action it came from, or -1 for the final REM. */
  readonly rows: readonly number[];
}

export const lineOfRow = (row: number) => 10 * (row + 1);

const quote = (s: string) => `"${s.toUpperCase().replace(/"/g, '')}"`;

/** A blank field becomes 0, so a half-filled action still parses. */
const ex = (s: string) => (s.trim() === '' ? '0' : s.trim());

export function generateEvent(p: Project, event: GameEvent): GeneratedScript {
  const lines: string[] = [];
  const rows: number[] = [];
  // If rows, patched with their End If line once it is known.
  const pending: { row: number; cond: string }[] = [];
  const nameOf = (list: readonly { id: string; name: string }[], id: string) => list.find((x) => x.id === id)?.name ?? '';

  const add = (text: string, actionIndex: number) => {
    lines.push(text);
    rows.push(actionIndex);
  };

  event.actions.forEach((a: Action, i) => {
    switch (a.k) {
      case 'move':
        add(`SELF.X = SELF.X + (${ex(a.dx)}): SELF.Y = SELF.Y + (${ex(a.dy)})`, i);
        break;
      case 'setPos':
        add(`SELF.X = ${ex(a.x)}: SELF.Y = ${ex(a.y)}`, i);
        break;
      case 'setVar':
        add(`${a.target.trim() || 'X'} = ${ex(a.value)}`, i);
        break;
      case 'changeVar': {
        const t = a.target.trim() || 'X';
        add(`${t} = ${t} + (${ex(a.by)})`, i);
        break;
      }
      case 'if':
        pending.push({ row: lines.length, cond: ex(a.cond) });
        add('', i);
        break;
      case 'endIf': {
        const open = pending.pop();
        if (open) lines[open.row] = `IF (${open.cond}) = 0 THEN ${lineOfRow(lines.length)}`;
        add('REM END IF', i);
        break;
      }
      case 'playSound':
        add(`SOUNDFX ${quote(nameOf(p.sounds, a.soundId))}`, i);
        break;
      case 'spawn':
        add(`SPAWN ${quote(nameOf(p.objects, a.objectId))}, ${ex(a.x)}, ${ex(a.y)}`, i);
        break;
      case 'destroy':
        add('DESTROY', i);
        break;
      case 'goScene':
        add(`GOSCENE ${quote(nameOf(p.scenes, a.sceneId))}`, i);
        break;
      case 'say':
        add(`SAY ${a.text.trim() || '""'}, ${ex(a.seconds)}`, i);
        break;
      case 'wait':
        add(`DELAY ${ex(a.seconds)}`, i);
        break;
      case 'basic':
        for (const line of a.code.split(/\r\n|\r|\n/)) if (line.trim() !== '') add(line, i);
        break;
    }
  });
  // The last row always exists, so an If without End If jumps to the end.
  const endRow = lines.length;
  add('REM END', -1);
  for (const open of pending) lines[open.row] = `IF (${open.cond}) = 0 THEN ${lineOfRow(endRow)}`;
  return { text: lines.join('\n'), rows };
}

/** The generated script with its line numbers, for the read-only view. */
export function numberedListing(script: GeneratedScript): string {
  return script.text
    .split('\n')
    .map((l, r) => `${lineOfRow(r)} ${l}`)
    .join('\n');
}

export const scriptId = (objectId: string, eventId: string) => `${objectId}/${eventId}`;
