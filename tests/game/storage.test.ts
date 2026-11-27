import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { projectFromJson, type Project } from '../../src/game/project';
import { GameRuntime } from '../../src/game/runtime';
import { blankProject, starterProject } from '../../src/game/starter';
import { MemoryFileStore } from '../../src/basic';
import { MemoryBackend, ProjectLibrary } from '../../src/storage/library';
import { buildStandaloneHtml, scriptSafeCode } from '../../src/storage/standalone';
import { basic, event, object, project } from './helpers';

describe('project library', () => {
  it('saves, lists newest first, loads, duplicates and removes', async () => {
    const lib = new ProjectLibrary(new MemoryBackend());
    const a = await lib.create(starterProject());
    const b = await lib.create(blankProject());
    await lib.save(a, { ...starterProject(), title: 'Edited' }, Date.now() + 1000);
    expect((await lib.list()).map((r) => r.title)).toEqual(['Edited', 'New game']);
    expect((await lib.load(b))?.title).toBe('New game');
    const c = await lib.duplicate(a);
    expect((await lib.load(c!))?.title).toBe('Edited copy');
    await lib.remove(a);
    expect((await lib.list()).map((r) => r.id).sort()).toEqual([b, c].sort());
    expect(await lib.load('nope')).toBeUndefined();
  });

  it('matches a reference map after any saves and deletes', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.tuple(fc.boolean(), fc.integer({ min: 0, max: 4 }), fc.string({ maxLength: 10 })), { maxLength: 30 }), async (ops) => {
        const lib = new ProjectLibrary(new MemoryBackend());
        const ref = new Map<string, string>();
        let t = 0;
        for (const [save, slot, title] of ops) {
          const id = `p${slot}`;
          if (save) {
            await lib.save(id, { ...blankProject(), title }, ++t);
            ref.set(id, title);
          } else {
            await lib.remove(id);
            ref.delete(id);
          }
        }
        const list = await lib.list();
        expect(new Map(list.map((r) => [r.id, r.title]))).toEqual(ref);
        expect(list.map((r) => r.updated)).toEqual([...list.map((r) => r.updated)].sort((x, y) => y - x));
      }),
      { numRuns: 100 },
    );
  });
});

describe('standalone export', () => {
  /** Pull the embedded project back out the way the browser would. */
  function embedded(html: string): Project {
    const m = /<script type="application\/json" id="basik-project">([\s\S]*?)<\/script>/.exec(html);
    expect(m).not.toBeNull();
    return projectFromJson(m![1]!);
  }

  it('embeds a project that cannot break out of its script element', () => {
    const hostile = fc.oneof(
      fc.string({ maxLength: 30 }),
      fc.constantFrom('</script><script>alert(1)</script>', '<!--', '</SCRIPT >', '\u2028\u2029', '"; alert(1); "', '<b>x</b>&amp;'),
    );
    fc.assert(
      fc.property(hostile, hostile, (title, code) => {
        const p = project([object('Evil', [event('tick', '', basic(code))])], [['Evil', 0, 0]], { title });
        const html = buildStandaloneHtml(p, 'console.log("player")');
        expect(embedded(html)).toEqual(p);
        // Exactly the two script elements we wrote, and nothing loaded from elsewhere.
        expect(html.match(/<script/gi)).toHaveLength(2);
        expect(html.match(/<\/script/gi)).toHaveLength(2);
        expect(html).not.toMatch(/\b(src|href)=/i);
        expect(html).not.toMatch(/https?:\/\//);
      }),
      { numRuns: 200 },
    );
  });

  it('keeps player code from closing the script element', () => {
    expect(scriptSafeCode('a="</script>"; b="<!--"')).toBe('a="<\\/script>"; b="<\\!--"');
  });
});

describe('data files in game BASIC', () => {
  it('OPEN, PRINT # and INPUT # use the file store the runtime is given', () => {
    const files = new MemoryFileStore();
    const p = project(
      [object('Saver', [event('create', '', basic('OPEN "O", 1, "HI.DAT": PRINT #1, 1234: CLOSE 1\nOPEN "I", 1, "HI.DAT": INPUT #1, SCORE: CLOSE 1'))])],
      [['Saver', 0, 0]],
    );
    const rt = new GameRuntime(p, { files });
    expect(rt.problem).toBeNull();
    expect(rt.vars.getScalar('SCORE!')).toEqual({ t: 'sng', n: 1234 });
    expect(files.list()).toEqual(['HI.DAT']);
    // Without a store, each Play starts empty.
    expect(new GameRuntime(project([object('Reader', [event('create', '', basic('OPEN "I", 1, "HI.DAT"'))])], [['Reader', 0, 0]])).problem?.message).toContain('File not found');
  });
});
