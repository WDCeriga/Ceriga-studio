import { memo, useEffect, useMemo, useState, type DragEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { Link } from 'react-router';
import { Check, ChevronLeft, Copy, Download, Folder, FolderMinus, MoreHorizontal, Pencil, PenTool, Plus, Shirt, Sparkles, Trash2 } from 'lucide-react';
import type { AssetProject } from '../../lib/assetLibrary';
import { formatRelativeTime } from '../../lib/projectsDb';
import { Drawer } from '../brand/Overlay';
import { useItem, useMenuUp } from '../projects/projectItem';
import '../projects/project-groups.css';
import './asset-cards.css';

/** Artwork Studio (/artwork) runs in the Builder's Asset Workspace, without the garment. */
export const studioHref = (asset: string) => (asset === 'new' ? '/artwork' : `/artwork/${encodeURIComponent(asset)}`);
export const assetGroupHref = (name: string) => `/library?group=${encodeURIComponent(name)}`;
export const piecesText = (n: number) => `${n} ${n === 1 ? 'asset' : 'assets'}`;
export type BrandUse = 'logo' | 'graphic' | 'pattern';

/* Dragging artwork onto a group (or back out of it). */
const DRAG_TYPE = 'application/x-ceriga-library';
export function dragAssets(event: DragEvent, ids: string[]) {
  event.dataTransfer.setData(DRAG_TYPE, JSON.stringify(ids));
  event.dataTransfer.effectAllowed = 'move';
  const stage = event.currentTarget.querySelector<HTMLElement>('.lb-stage');
  if (stage) event.dataTransfer.setDragImage(stage, stage.clientWidth / 2, stage.clientHeight / 2);
}
export function useAssetDrop(onAssets: (ids: string[]) => void) {
  const [over, setOver] = useState(false);
  const holds = (event: DragEvent) => event.dataTransfer.types.includes(DRAG_TYPE);
  return {
    'data-over': over || undefined,
    onDragOver: (event: DragEvent) => { if (!holds(event)) return; event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setOver(true); },
    onDragLeave: (event: DragEvent) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false); },
    onDrop: (event: DragEvent) => {
      if (!holds(event)) return;
      event.preventDefault();
      setOver(false);
      try { onAssets(JSON.parse(event.dataTransfer.getData(DRAG_TYPE)) as string[]); } catch { /* not ours */ }
    },
  };
}

export type AssetActions = {
  onRename: (id: string, name: string) => void; onDuplicate: (ids: string[]) => void; onDelete: (ids: string[]) => void;
  onMove: (ids: string[], group: string | null) => void; onNewGroup: (ids: string[]) => void;
  onBrand: (asset: AssetProject, use: BrandUse | null) => void; onDownload: (asset: AssetProject) => void;
};

function AssetMenu({ item, asset, pinned, groups, actions }: { item: ReturnType<typeof useItem>; asset: AssetProject; pinned: boolean; groups: string[]; actions: AssetActions }) {
  const [sub, setSub] = useState<'group' | 'brand' | null>(null);
  useEffect(() => { if (!item.menu) setSub(null); }, [item.menu]);
  const up = useMenuUp(item, sub);
  const run = (action: () => void) => () => { item.setMenu(false); action(); };
  return (
    <div ref={item.menuRef} className="pj-menu-wrap">
      <button type="button" className="pj-more" aria-label={`Actions for ${asset.name}`} aria-haspopup="menu" aria-expanded={item.menu} onClick={() => item.setMenu(!item.menu)}><MoreHorizontal size={15} /></button>
      {item.menu && (sub === 'group' ? (
        <div className="cx-menu pj-menu pj-menu-drops" data-up={up || undefined} role="menu" aria-label="Move to group">
          <button type="button" role="menuitem" className="pj-menu-back" onClick={() => setSub(null)}><ChevronLeft size={13} />Move to group</button>
          {groups.map((name) => <button key={name} type="button" role="menuitemradio" aria-checked={asset.group === name} onClick={run(() => { if (asset.group !== name) actions.onMove([asset.id], name); })}><span className="pj-menu-tick">{asset.group === name && <Check size={13} />}</span><span className="pj-trunc">{name}</span></button>)}
          <button type="button" role="menuitem" onClick={run(() => actions.onNewGroup([asset.id]))}><Plus size={13} />New group…</button>
          {asset.group && <button type="button" role="menuitem" onClick={run(() => actions.onMove([asset.id], null))}><FolderMinus size={13} />Take out of group</button>}
        </div>
      ) : sub === 'brand' ? (
        <div className="cx-menu pj-menu" data-up={up || undefined} role="menu" aria-label="Add to Brand Kit">
          <button type="button" role="menuitem" className="pj-menu-back" onClick={() => setSub(null)}><ChevronLeft size={13} />Add to Brand Kit</button>
          {(['logo', 'graphic', 'pattern'] as const).map((use) => <button key={use} type="button" role="menuitem" onClick={run(() => actions.onBrand(asset, use))}>{use === 'logo' ? 'As a logo' : use === 'graphic' ? 'As a graphic' : 'As a pattern'}</button>)}
        </div>
      ) : (
        <div className="cx-menu pj-menu" data-up={up || undefined} role="menu">
          <Link role="menuitem" className="cx-desk-only" to={studioHref(asset.id)}><PenTool size={13} />Edit artwork</Link>
          <button type="button" role="menuitem" onClick={run(() => item.setEditing(true))}><Pencil size={13} />Rename</button>
          <button type="button" role="menuitem" onClick={run(() => actions.onDuplicate([asset.id]))}><Copy size={13} />Duplicate</button>
          <button type="button" role="menuitem" onClick={() => (groups.length ? setSub('group') : run(() => actions.onNewGroup([asset.id]))())}><Folder size={13} />Move to group</button>
          <Link role="menuitem" className="cx-desk-only" to={studioHref(asset.id)} state={{ addToGarment: true }}><Shirt size={13} />Use on garment</Link>
          <button type="button" role="menuitem" onClick={() => (pinned ? run(() => actions.onBrand(asset, null))() : setSub('brand'))}><Sparkles size={13} />{pinned ? 'Remove from Brand Kit' : 'Add to Brand Kit'}</button>
          <button type="button" role="menuitem" disabled={!asset.preview} onClick={run(() => actions.onDownload(asset))}><Download size={13} />Download PNG</button>
          <button type="button" role="menuitem" className="cx-danger" onClick={run(() => actions.onDelete([asset.id]))}><Trash2 size={13} />Delete</button>
        </div>
      ))}
    </div>
  );
}

export const AssetCard = memo(function AssetCard({ asset, pinned, groups, showGroup, checked, selecting, actions, onToggle, onDrag }: {
  asset: AssetProject; pinned: boolean; groups: string[]; showGroup: boolean; checked: boolean; selecting: boolean; actions: AssetActions;
  onToggle: (id: string, range: boolean) => void; onDrag: (event: DragEvent, id: string) => void;
}) {
  const item = useItem(asset, actions.onRename, 'Artwork name');
  const pick = (e: ReactMouseEvent) => { if (!selecting || e.ctrlKey || e.metaKey) return; e.preventDefault(); onToggle(asset.id, e.shiftKey); };
  return (
    <article className="lb-cell pj-card" draggable={!item.editing} onDragStart={(e) => onDrag(e, asset.id)} data-checked={checked || undefined} data-selecting={selecting || undefined}>
      <Link to={studioHref(asset.id)} className="lb-card" draggable={false} aria-label={`Open ${asset.name}`} onClick={pick}>
        <span className="lb-stage">
          {asset.preview ? <img src={asset.preview} alt="" loading="lazy" decoding="async" draggable={false} /> : <span className="lb-none">No preview</span>}
          {pinned && <span className="lb-brand">Brand</span>}
        </span>
      </Link>
      <button type="button" role="checkbox" aria-checked={checked} aria-label={`Select ${asset.name}`} className="pj-check" onClick={(e) => onToggle(asset.id, e.shiftKey)}>
        {checked && <Check size={12} strokeWidth={3} />}
      </button>
      <div className="pj-info">
        {item.editing ? item.nameField : <Link to={studioHref(asset.id)} className="pj-name" draggable={false} onClick={pick}>{asset.name}</Link>}
        <span className="pj-when pj-trunc">Edited {formatRelativeTime(asset.updatedAt)}{showGroup && asset.group ? ` · In ${asset.group}` : ''}</span>
        <AssetMenu item={item} asset={asset} pinned={pinned} groups={groups} actions={actions} />
      </div>
    </article>
  );
});

export type AssetGroupActions = { onRenameGroup: (from: string, to: string) => void; onAdd: (name: string) => void; onUngroup: (name: string) => void };

export function AssetGroupMenu({ item, name, onAdd, onUngroup }: { item: ReturnType<typeof useItem>; name: string } & Pick<AssetGroupActions, 'onAdd' | 'onUngroup'>) {
  const up = useMenuUp(item);
  const run = (action: () => void) => () => { item.setMenu(false); action(); };
  return (
    <div ref={item.menuRef} className="pj-menu-wrap">
      <button type="button" className="pj-more" aria-label={`Actions for ${name}`} aria-haspopup="menu" aria-expanded={item.menu} onClick={() => item.setMenu(!item.menu)}><MoreHorizontal size={15} /></button>
      {item.menu && (
        <div className="cx-menu pj-menu" data-up={up || undefined} role="menu">
          <button type="button" role="menuitem" onClick={run(() => item.setEditing(true))}><Pencil size={13} />Rename</button>
          <button type="button" role="menuitem" onClick={run(() => onAdd(name))}><Plus size={13} />Add assets</button>
          <button type="button" role="menuitem" className="cx-danger" onClick={run(() => onUngroup(name))}><FolderMinus size={13} />Delete group</button>
        </div>
      )}
    </div>
  );
}

export function AssetGroupCard({ name, assets, actions, onDropAssets }: { name: string; assets: AssetProject[]; actions: AssetGroupActions; onDropAssets: (ids: string[], name: string) => void }) {
  const item = useItem({ id: name, name }, actions.onRenameGroup, 'Group name');
  const drop = useAssetDrop((ids) => onDropAssets(ids, name));
  const shown = assets.slice(0, assets.length > 4 ? 3 : 4);
  return (
    <article className="pj-card pg-card lb-cell" {...drop}>
      <Link to={assetGroupHref(name)} className="lb-card" draggable={false} aria-label={`Open group ${name}, ${piecesText(assets.length)}`}>
        <span className="lb-stage lb-group-stage pg-stage">
          <span className="pg-tiles" data-n={assets.length}>
            {shown.map((asset) => <span key={asset.id} className="pg-tile lb-tile">{asset.preview && <img src={asset.preview} alt="" loading="lazy" decoding="async" draggable={false} />}</span>)}
            {assets.length > 4 && <span className="pg-tile pg-more">+{assets.length - 3}</span>}
          </span>
        </span>
      </Link>
      <div className="pj-info">
        {item.editing ? item.nameField : <Link to={assetGroupHref(name)} className="pj-name" draggable={false}>{name}</Link>}
        <span className="pj-line"><Folder size={12} aria-hidden="true" /><span className="pj-trunc">Group · {piecesText(assets.length)}</span></span>
        <AssetGroupMenu item={item} name={name} onAdd={actions.onAdd} onUngroup={actions.onUngroup} />
      </div>
    </article>
  );
}

/** Make a group (name it and tick artwork), or add artwork to one that exists. */
export function AssetGroupDrawer({ group, preselect, assets, groups, onClose, onDone }: { group: string | null; preselect: string[]; assets: AssetProject[]; groups: string[]; onClose: () => void; onDone: (name: string, ids: string[]) => void }) {
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<string[]>(preselect);
  // Loose artwork first: those are the ones being tidied away.
  const list = useMemo(() => assets.filter((a) => !group || a.group !== group).sort((a, b) => Number(Boolean(a.group)) - Number(Boolean(b.group))), [assets, group]);
  const taken = !group && groups.some((g) => g.toLowerCase() === name.trim().toLowerCase());
  const moving = list.filter((a) => a.group && picked.includes(a.id)).length;
  const ready = picked.length > 0 && (group ? true : Boolean(name.trim()) && !taken);
  const done = () => { if (ready) onDone(group ?? name.trim(), picked); };
  const note = taken ? 'You already have a group with this name.' : moving ? (moving === 1 ? '1 will leave its current group.' : `${moving} will leave their current groups.`) : !group && !picked.length ? 'Tick at least one asset.' : '';
  return (
    <Drawer open onOpenChange={(open) => !open && onClose()} title={group ? 'Add assets' : 'New group'} sub={group ? `To ${group}` : 'A folder for your artwork. Each asset can be in one group at a time.'}
      footer={<>
        {note && <span className="dr-muted pg-moving" role="status">{note}</span>}
        <button type="button" className="bx-btn bx-btn-dark" disabled={!ready} onClick={done}>{group ? `Add${picked.length ? ` ${picked.length}` : ''}` : `Create group${picked.length ? ` with ${picked.length}` : ''}`}</button>
      </>}>
      {!group && <label className="dr-field"><span>Name</span><input className="bx-input" autoFocus maxLength={80} placeholder="Logos, summer drop, client" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') done(); }} /></label>}
      {list.length ? (
        <div className="dr-pick" role="group" aria-label="Assets">
          {list.map((asset) => {
            const on = picked.includes(asset.id);
            return (
              <button key={asset.id} type="button" className="dr-pick-item" aria-pressed={on} onClick={() => setPicked((prev) => (on ? prev.filter((id) => id !== asset.id) : [...prev, asset.id]))}>
                <span className="dr-pick-thumb lb-tile">{asset.preview && <img src={asset.preview} alt="" loading="lazy" decoding="async" />}</span>
                <span className="dr-pick-name">{asset.name}</span>
                {asset.group && <span className="dr-pick-note">In {asset.group}</span>}
                <span className="dr-check" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      ) : <p className="dr-muted">Every asset is already in this group.</p>}
    </Drawer>
  );
}
