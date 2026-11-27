/** The top bar: project title, file buttons, undo/redo, Play/Pause/Stop, grid, and the console link. */
import { useRef, type ChangeEvent } from 'react';
import { projectFromJson, projectToJson } from '../game/project';
import { starterProject } from '../game/starter';
import { pause, play, stepFrame, stop } from './play';
import { store, useStudio } from './store';

export function Toolbar() {
  const s = useStudio();
  const fileInput = useRef<HTMLInputElement>(null);
  const editing = s.play === 'edit';

  const download = () => {
    const blob = new Blob([projectToJson(s.project)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${s.project.title.replace(/[^A-Za-z0-9 _-]/g, '').trim() || 'game'}.basik.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const open = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      store.load(projectFromJson(await file.text()));
    } catch (err) {
      window.alert((err as Error).message);
    }
  };

  const fresh = () => {
    if (window.confirm('Start again from the example project? Your current project will be replaced (download it first to keep it).')) {
      stop();
      store.load(starterProject());
    }
  };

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
      <div className="tool-group" role="group" aria-label="File">
        <button type="button" onClick={fresh} disabled={!editing}>
          New
        </button>
        <button type="button" onClick={() => fileInput.current?.click()} disabled={!editing}>
          Open…
        </button>
        <button type="button" onClick={download}>
          Download
        </button>
        <input ref={fileInput} type="file" accept=".json,.basik.json,application/json" hidden onChange={open} />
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
