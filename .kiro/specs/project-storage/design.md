# Design Document: Project Storage and Export

## Library (`src/storage/library.ts`)

```ts
interface ProjectRecord { id: string; title: string; updated: number; size: number; project: Project }
interface KeyValueBackend {                // async, so IndexedDB fits behind it
  all(): Promise<ProjectRecord[]>; get(id): Promise<ProjectRecord | undefined>;
  put(r: ProjectRecord): Promise<void>; delete(id): Promise<void>;
}
class ProjectLibrary { constructor(backend); list(); load(id); save(id, project); remove(id); duplicate(id); create(project) }
```

- `IdbBackend`: one database `basik`, object store `projects` (key path `id`), written with plain IndexedDB requests wrapped in promises (no new dependency).
- `MemoryBackend`: for tests and as the fallback when IndexedDB cannot open.
- The current project id lives in `localStorage['basik:current']`; the existing `localStorage['basik:project']` stays as a fast, synchronous copy of the current project, so the studio can paint at once before IndexedDB answers.
- The store calls `persist.schedule(project)` on every change; it debounces 500 ms and writes both copies, and reports `savedAt` for the toolbar.

## Data files

`RuntimeOptions.files?: FileStore` is passed to every runner session (`Host.files`). The studio gives each Play a new `MemoryFileStore`; the player gives a `LocalFileStore` with prefix `basik:game:<title>:`.

## Standalone export

- `src/player/player.ts`: no React. Reads the project from `<script type="application/json" id="basik-project">`, creates the canvas, the runtime, keyboard/mouse handlers, a frame loop like `studio/play.ts`, a start overlay and an error overlay.
- **Bundling**: a small Vite plugin serves the module `virtual:basik-player`. Its `load` hook runs `vite.build` in library mode (IIFE, minified, `write: false`) on `src/player/player.ts` and returns the code as a string. The studio imports it with `import()` only when Export is clicked, so it is not in the main bundle. The build is cached per dev-server run.
- `buildStandaloneHtml(project, playerJs)`: a pure function. The project JSON is escaped (`<` → `\u003c`, and U+2028/U+2029 escaped) so nothing in it can close the script element; the player code has `</script` escaped the same way. The title is HTML-escaped.

## Testing

- Library: list/save/load/duplicate/remove on `MemoryBackend`, migration from the single autosave, and a property: after any sequence of saves and deletes, `list()` matches a reference map.
- Export: `buildStandaloneHtml` with hostile titles and strings (`</script>`, `<!--`, U+2028) parses back to the identical project (Correctness Property: **embedding round trip**), and contains no external URLs.
- The player bundle is built by the production build (`scripts/build.ps1`), which fails if the plugin fails.
