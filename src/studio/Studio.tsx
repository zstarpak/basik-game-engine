/** The Basik Game Studio: toolbar, assets, scene, properties and the bottom panel. */
import { useEffect, useState } from 'react';
import { AssetsPanel } from './AssetsPanel';
import { BottomPanel } from './BottomPanel';
import { pause, play, stop } from './play';
import { PropertiesPanel } from './PropertiesPanel';
import { ScenePanel } from './ScenePanel';
import { startPersistence } from '../storage/persist';
import { ProjectsDialog } from './ProjectsDialog';
import { Splitter } from './Splitter';
import { store } from './store';
import { Toolbar } from './Toolbar';
import './studio.css';

const LAYOUT_KEY = 'basik:layout';

function savedLayout() {
  try {
    const v = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? '');
    if (typeof v.left === 'number' && typeof v.right === 'number' && typeof v.bottom === 'number') return v as { left: number; right: number; bottom: number };
  } catch {
    // first visit
  }
  return { left: 230, right: 420, bottom: 220 };
}

/** True when the key press belongs to a text field or the code editor. */
function typingIn(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable || !!el.closest('.cm-editor'));
}

export function Studio() {
  const [layout, setLayout] = useState(savedLayout);
  useEffect(() => {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
  }, [layout]);

  useEffect(() => {
    void startPersistence();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F5') {
        e.preventDefault(); // instead of reloading the page
        if (e.shiftKey) stop();
        else play();
        return;
      }
      if (e.key === 'F6') {
        e.preventDefault();
        pause();
        return;
      }
      if (typingIn(e.target)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) store.redo();
        else store.undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        store.redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="studio" style={{ gridTemplateColumns: `${layout.left}px 6px 1fr 6px ${layout.right}px` }}>
      <Toolbar />
      <AssetsPanel />
      <Splitter orientation="vertical" label="Resize the assets panel" value={layout.left} min={160} max={420} onChange={(left) => setLayout((l) => ({ ...l, left }))} />
      <div className="centre" style={{ gridTemplateRows: `1fr 6px ${layout.bottom}px` }}>
        <ScenePanel />
        <Splitter orientation="horizontal" label="Resize the bottom panel" value={layout.bottom} min={90} max={520} invert onChange={(bottom) => setLayout((l) => ({ ...l, bottom }))} />
        <BottomPanel />
      </div>
      <Splitter orientation="vertical" label="Resize the properties panel" value={layout.right} min={300} max={760} invert onChange={(right) => setLayout((l) => ({ ...l, right }))} />
      <PropertiesPanel />
      <ProjectsDialog />
    </div>
  );
}
