/** Left panel: scenes, objects, sprites, sounds and global variables. */
import { useState, type KeyboardEvent } from 'react';
import type { AssetKind } from '../game/project';
import { addAsset, duplicateAsset, removeAsset, renameAsset } from './commands';
import { SpriteThumb } from './SpriteThumb';
import { store, useStudio } from './store';

const GROUPS: { kind: AssetKind; title: string; icon: string }[] = [
  { kind: 'scene', title: 'Scenes', icon: '▦' },
  { kind: 'object', title: 'Objects', icon: '◆' },
  { kind: 'sprite', title: 'Sprites', icon: '▣' },
  { kind: 'sound', title: 'Sounds', icon: '♪' },
  { kind: 'global', title: 'Global variables', icon: '$' },
];

export function AssetsPanel() {
  const s = useStudio();
  const [renaming, setRenaming] = useState<{ kind: AssetKind; id: string; value: string; error: string | null } | null>(null);
  const editing = s.play === 'edit';
  const p = s.project;

  const items = (kind: AssetKind) =>
    kind === 'scene' ? p.scenes : kind === 'object' ? p.objects : kind === 'sprite' ? p.sprites : kind === 'sound' ? p.sounds : p.globals;

  const commitRename = () => {
    if (!renaming) return;
    const error = renameAsset(renaming.kind, renaming.id, renaming.value.trim());
    if (error) setRenaming({ ...renaming, error });
    else setRenaming(null);
  };

  const onItemKey = (kind: AssetKind, id: string, name: string) => (e: KeyboardEvent) => {
    if (!editing) return;
    if (e.key === 'F2') {
      e.preventDefault();
      setRenaming({ kind, id, value: name, error: null });
    } else if (e.key === 'Delete') {
      e.preventDefault();
      removeAsset(kind, id);
    } else if (e.key.toLowerCase() === 'd' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      duplicateAsset(kind, id);
    }
  };

  return (
    <nav className="panel assets" aria-label="Assets">
      <h2 className="panel-title">Assets</h2>
      {GROUPS.map((g) => (
        <section key={g.kind} className="asset-group" aria-label={g.title}>
          <div className="asset-group-head">
            <h3>{g.title}</h3>
            <button type="button" className="add" onClick={() => addAsset(g.kind)} disabled={!editing} aria-label={`Add ${g.title.toLowerCase()}`}>
              +
            </button>
          </div>
          <ul>
            {items(g.kind).map((item) => {
              const selected = s.selection?.kind === g.kind && s.selection.id === item.id;
              const isRenaming = renaming?.kind === g.kind && renaming.id === item.id;
              const obj = g.kind === 'object' ? p.objects.find((o) => o.id === item.id) : null;
              const sprite = g.kind === 'sprite' ? p.sprites.find((x) => x.id === item.id) : obj ? p.sprites.find((x) => x.id === obj.spriteId) : null;
              const isStart = g.kind === 'scene' && p.startSceneId === item.id;
              return (
                <li key={item.id}>
                  {isRenaming ? (
                    <span className="rename">
                      <input
                        autoFocus
                        aria-label={`New name for ${item.name}`}
                        aria-invalid={renaming.error !== null}
                        value={renaming.value}
                        onChange={(e) => setRenaming({ ...renaming, value: e.target.value, error: null })}
                        onBlur={commitRename}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitRename();
                          if (e.key === 'Escape') setRenaming(null);
                        }}
                      />
                      {renaming.error && <span className="field-error">{renaming.error}</span>}
                    </span>
                  ) : (
                    <button
                      type="button"
                      className={`asset-item${selected ? ' selected' : ''}`}
                      aria-current={selected ? 'true' : undefined}
                      draggable={g.kind === 'object' && editing}
                      onDragStart={(e) => {
                        e.dataTransfer.setData('application/x-basik-object', item.id);
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                      onClick={() => store.select({ kind: g.kind, id: item.id })}
                      onDoubleClick={() => editing && setRenaming({ kind: g.kind, id: item.id, value: item.name, error: null })}
                      onKeyDown={onItemKey(g.kind, item.id, item.name)}
                      title={g.kind === 'object' ? 'Drag onto the scene to place it. F2 renames, Delete removes, Ctrl+D duplicates.' : 'F2 renames, Delete removes, Ctrl+D duplicates.'}
                    >
                      {sprite ? <SpriteThumb sprite={sprite} size={16} /> : <span className="asset-icon" aria-hidden="true">{g.icon}</span>}
                      <span className="asset-name">
                        {item.name}
                        {g.kind === 'global' && p.globals.find((x) => x.id === item.id)?.type === 'str' ? '$' : ''}
                      </span>
                      {isStart && <span className="badge">start</span>}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </nav>
  );
}
