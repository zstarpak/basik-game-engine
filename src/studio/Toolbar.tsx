/** The top bar: project title, projects and files, undo/redo, Play/Pause/Stop, grid, and the console link. */
import { useEffect, useState } from 'react';
import { projectToJson } from '../game/project';
import { pause, play, stepFrame, stop } from './play';
import { store, useStudio } from './store';

function downloadFile(name: string, data: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const fileBase = (title: string) => title.replace(/[^A-Za-z0-9 _-]/g, '').trim() || 'game';

function useNow(ms: number) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function Toolbar() {
  const s = useStudio();
  const editing = s.play === 'edit';
  const now = useNow(10_000);
  const [exporting, setExporting] = useState(false);

  const exportGame = async () => {
    setExporting(true);
    try {
      const { exportStandalone } = await import('../storage/export');
      downloadFile(`${fileBase(s.project.title)}.html`, await exportStandalone(s.project), 'text/html');
    } catch (e) {
      window.alert(`Export failed: ${(e as Error).message}`);
    } finally {
      setExporting(false);
    }
  };

  const saved =
    s.library === 'loading' ? 'Opening library…' : s.savedAt === null ? 'Not saved yet' : now - s.savedAt < 15_000 ? 'Saved' : `Saved ${new Date(s.savedAt).toLocaleTimeString(undefined, { timeStyle: 'short' })}`;

  return (
    <header className="toolbar" aria-label="Studio toolbar">
      <span className="brand" aria-hidden="true">
        BASIK
      </span>
      <label className="title-field">
        <span className="sr-only">Game title</span>
        <input
          value={s.project.title}
          disabled={!editing}
          onChange={(e) => store.edit((d) => void (d.title = e.target.value.slice(0, 40)), 'title')}
        />
      </label>
      <span className="saved" role="status" title={s.library === 'unavailable' ? 'Saved in this tab only (IndexedDB unavailable)' : 'Saved in this browser'}>
        {saved}
        {s.library === 'unavailable' ? ' (this tab only)' : ''}
      </span>
      <div className="tool-group" role="group" aria-label="Project">
        <button type="button" onClick={() => store.set({ projectsOpen: true })} disabled={!editing}>
          Projects…
        </button>
        <button type="button" onClick={() => downloadFile(`${fileBase(s.project.title)}.basik.json`, projectToJson(s.project), 'application/json')}>
          Download
        </button>
        <button type="button" onClick={exportGame} disabled={exporting} title="One HTML file that plays the game anywhere, offline">
          {exporting ? 'Exporting…' : 'Export game'}
        </button>
      </div>
      <div className="tool-group" role="group" aria-label="Edit">
        <button type="button" onClick={() => store.undo()} disabled={!editing || s.past.length === 0} title="Undo (Ctrl+Z)">
          ↶ Undo
        </button>
        <button type="button" onClick={() => store.redo()} disabled={!editing || s.future.length === 0} title="Redo (Ctrl+Y)">
          ↷ Redo
        </button>
      </div>
      <div className="tool-group play-group" role="group" aria-label="Game">
        <button type="button" className="play" onClick={play} disabled={s.play === 'playing'} title="Play (F5)">
          ▶ Play
        </button>
        <button type="button" onClick={pause} disabled={s.play !== 'playing'} title="Pause (F6)">
          ❚❚ Pause
        </button>
        <button type="button" onClick={stepFrame} disabled={s.play !== 'paused'} title="Run one frame">
          ▶❚ Step
        </button>
        <button type="button" className="stop" onClick={stop} disabled={editing} title="Stop (Shift+F5)">
          ■ Stop
        </button>
        <span className={`play-status status-${s.play}`} role="status">
          {s.play === 'edit' ? 'Editing' : s.play === 'playing' ? 'Playing' : s.play === 'paused' ? 'Paused' : 'Stopped by an error'}
        </span>
      </div>
      <label className="grid-field">
        Grid{' '}
        <select value={s.grid} onChange={(e) => store.set({ grid: Number(e.target.value) as 0 | 4 | 8 | 16 })}>
          <option value={0}>off</option>
          <option value={4}>4 px</option>
          <option value={8}>8 px</option>
          <option value={16}>16 px</option>
        </select>
      </label>
      <a className="console-link" href="#console">
        GW-BASIC console ↗
      </a>
    </header>
  );
}
