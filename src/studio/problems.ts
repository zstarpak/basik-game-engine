/** Syntax problems in every event, found with the interpreter's own parser. */
import { diagnosticsFor } from '../editor/assist';
import { generateEvent, lineOfRow, scriptId } from '../game/codegen';
import { ENGINE_EXTENSIONS } from '../game/engine-api';
import { EVENT_LABELS, type Project } from '../game/project';

export interface Problem {
  readonly objectId: string;
  readonly eventId: string;
  /** Index of the action in the event, or -1. */
  readonly actionIndex: number;
  readonly line: number;
  readonly message: string;
  readonly where: string;
}

const cache = new WeakMap<Project, Problem[]>();

export function projectProblems(p: Project): Problem[] {
  const hit = cache.get(p);
  if (hit) return hit;
  const out: Problem[] = [];
  for (const o of p.objects) {
    for (const e of o.events) {
      const gen = generateEvent(p, e);
      for (const d of diagnosticsFor(gen.text, 'script', ENGINE_EXTENSIONS, scriptId(o.id, e.id))) {
        out.push({
          objectId: o.id,
          eventId: e.id,
          actionIndex: gen.rows[d.row] ?? -1,
          line: d.line ?? lineOfRow(d.row),
          message: d.message,
          where: `${o.name} › ${EVENT_LABELS[e.type]}${e.param ? ` ${paramLabel(p, e.type, e.param)}` : ''}`,
        });
      }
      for (const [i, a] of e.actions.entries()) {
        const missing =
          (a.k === 'playSound' && !p.sounds.some((x) => x.id === a.soundId)) ||
          (a.k === 'spawn' && !p.objects.some((x) => x.id === a.objectId)) ||
          (a.k === 'goScene' && !p.scenes.some((x) => x.id === a.sceneId));
        if (missing) {
          out.push({ objectId: o.id, eventId: e.id, actionIndex: i, line: 0, message: 'Choose what this action uses', where: `${o.name} › ${EVENT_LABELS[e.type]}` });
        }
      }
    }
  }
  cache.set(p, out);
  return out;
}

export function paramLabel(p: Project, type: string, param: string): string {
  if (type === 'collision') return p.objects.find((o) => o.id === param)?.name ?? '(missing object)';
  if (type === 'timer') return `${param} s`;
  return param;
}
