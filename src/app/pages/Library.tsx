import { BackButton } from '../components/ui/BackButton';
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { useUrlText } from '../hooks/useUrlText';
import { Link, useSearchParams } from 'react-router';
import { Copy, Folder, FolderMinus, FolderPlus, Plus, Search, Sparkles, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { newItem, useBrandKit } from '../lib/brandKit';
import { useAuth } from '../contexts/AuthContext';
import { deleteAssetProjects, duplicateAssetProjects, listAssetProjects, listLocalAssetProjects, updateAssetDetails, type AssetProject } from '../lib/assetLibrary';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { friendlyError } from '../lib/friendlyError';
import { useItem } from '../components/projects/projectItem';
import { AssetCard, AssetGroupCard, AssetGroupDrawer, AssetGroupMenu, dragAssets, piecesText, studioHref as studio, useAssetDrop, type AssetActions, type BrandUse } from '../components/library/AssetCards';
import '../../styles/projects.css';
import '../../styles/brand.css';
import '../../styles/drops.css';

/** Artwork & assets: logos, prints and graphics saved from Artwork Studio, ready to reuse. */
export function Library() {
  const { user, authReady } = useAuth();
  const userId = user?.id ?? null;
  const [assets, setAssets] = useState<AssetProject[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const [queryText, setQueryText] = useUrlText(query, (v) => setParams((prev) => { const next = new URLSearchParams(prev); if (v) next.set('q', v); else next.delete('q'); return next; }, { replace: true }));
  const brandOnly = params.get('show') === 'brand';
  // Groups are folders: one is open when the address names it. Newest work first, like the artwork.
  const openGroup = params.get('group');
  const inside = useMemo(() => {
    const map = new Map<string, AssetProject[]>();
    for (const a of assets ?? []) if (a.group) map.set(a.group, [...(map.get(a.group) ?? []), a]);
    return map;
  }, [assets]);
  const groups = useMemo(() => [...inside.keys()].sort((a, b) => a.localeCompare(b)), [inside]);
  const [drawer, setDrawer] = useState<{ group: string | null; ids: string[] } | null>(null);
  const [ungrouping, setUngrouping] = useState<string | null>(null);
  const [bulkGroups, setBulkGroups] = useState(false);
  const { kit, addItem, update } = useBrandKit();
  const pinned = useMemo(() => new Map((kit?.items ?? []).filter((i) => i.assetId).map((i) => [i.assetId!, i])), [kit]);
  const saveToBrand = (asset: AssetProject, kind: BrandUse) => {
    const hasPrimary = (kit?.items ?? []).some((i) => i.kind === 'logo' && i.role === 'primary');
    addItem(newItem(kind, { assetId: asset.id, name: asset.name, role: kind === 'logo' ? (hasPrimary ? 'secondary' : 'primary') : kind, data: { ground: 'light' } }));
    toast.success(kind === 'logo' ? `${asset.name} saved as a brand logo.` : `${asset.name} added to your Brand Kit.`, { action: { label: 'Open Brand Kit', onClick: () => { window.location.assign('/brand'); } } });
  };

  useEffect(() => {
    if (!authReady) return;
    let cancelled = false;
    // Same order as the Asset Workspace: the account's cloud list, else what this browser holds.
    void listAssetProjects(userId)
      .then((list) => { if (!cancelled) setAssets(list); })
      .catch(async () => {
        try { const list = await listLocalAssetProjects(userId); if (!cancelled) setAssets(list); }
        catch { if (!cancelled) { setFailed(true); setAssets([]); } }
      });
    return () => { cancelled = true; };
  }, [userId, authReady]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    // The front page shows what isn't in a group; searching or filtering looks inside the groups too.
    return (assets ?? []).filter((a) => (openGroup ? a.group === openGroup : q || brandOnly || !a.group) && (!q || a.name.toLowerCase().includes(q)) && (!brandOnly || pinned.has(a.id)));
  }, [assets, query, brandOnly, pinned, openGroup]);
  const shownGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return openGroup || brandOnly ? [] : [...inside].filter(([name]) => !q || name.toLowerCase().includes(q));
  }, [inside, query, brandOnly, openGroup]);

  // Selecting: tick artwork (shift-click for a run, Ctrl+A for all), then act on all of it from the bar.
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [selecting, setSelecting] = useState(false);
  const [deleting, setDeleting] = useState<string[]>([]);
  const anchor = useRef<string | null>(null);
  const selectMode = (selecting || selected.size > 0) && shown.length > 0;
  const shownIds = useMemo(() => shown.map((a) => a.id), [shown]);
  const shownRef = useRef(shownIds);
  shownRef.current = shownIds;
  useEffect(() => {
    setSelected((prev) => { const keep = new Set([...prev].filter((id) => shownIds.includes(id))); return keep.size === prev.size ? prev : keep; });
  }, [shownIds]);
  const toggle = useCallback((id: string, range: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      const ids = shownRef.current;
      if (range && anchor.current && ids.includes(anchor.current)) {
        const a = ids.indexOf(anchor.current), b = ids.indexOf(id);
        for (const x of ids.slice(Math.min(a, b), Math.max(a, b) + 1)) next.add(x);
      } else if (next.has(id)) next.delete(id);
      else next.add(id);
      anchor.current = id;
      return next;
    });
  }, []);
  const allSelected = shownIds.length > 0 && shownIds.every((id) => selected.has(id));
  const endSelect = useCallback(() => { setSelected(new Set()); setSelecting(false); setBulkGroups(false); anchor.current = null; }, []);
  useEffect(() => endSelect(), [openGroup, endSelect]);
  useEffect(() => {
    if (!selectMode) return;
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement | null)?.closest('input, textarea, [contenteditable=true]');
      if (e.key === 'Escape' && !typing && !document.querySelector('[role=dialog]')) endSelect();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && !typing) { e.preventDefault(); setSelected(new Set(shownRef.current)); }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [selectMode, endSelect]);
  const picked = (assets ?? []).filter((a) => selected.has(a.id));
  const unpinned = picked.filter((a) => !pinned.has(a.id));
  const doomed = (assets ?? []).filter((a) => deleting.includes(a.id));

  // Every change shows at once; the save happens behind it and is undone if it fails.
  const assetsRef = useRef(assets);
  assetsRef.current = assets;
  const saveDetails = async (ids: string[], change: { name?: string; group?: string | null }, failed: string) => {
    const before = new Map((assetsRef.current ?? []).filter((a) => ids.includes(a.id)).map((a) => [a.id, a]));
    setAssets((list) => (list ?? []).map((a) => (before.has(a.id) ? { ...a, ...(change.name ? { name: change.name } : {}), ...(change.group === undefined ? {} : { group: change.group ?? undefined }) } : a)));
    try { await updateAssetDetails(ids, change, userId); return true; } catch (err) {
      // Some may have been saved: show what is really there, or put everything back if that can't be read.
      const real = await listAssetProjects(userId).catch(() => null);
      setAssets((list) => real ?? (list ?? []).map((a) => before.get(a.id) ?? a));
      toast.error(friendlyError(err, failed));
      return false;
    }
  };
  /** Moves artwork and says so, with a way back to where each piece was. */
  const moveTo = async (ids: string[], group: string | null) => {
    const was = (assetsRef.current ?? []).filter((a) => ids.includes(a.id) && (a.group ?? null) !== group).map((a) => [a.id, a.group ?? null] as const);
    if (!was.length) return;
    if (!(await saveDetails(was.map(([id]) => id), { group }, 'That move wasn’t saved. Try again in a moment.'))) return;
    toast.success(group ? `${was.length === 1 ? 'Asset' : `${was.length} assets`} moved to ${group}` : `${was.length === 1 ? 'Asset' : `${was.length} assets`} moved out of the group`, { action: { label: 'Undo', onClick: () => {
      void (async () => { for (const from of new Set(was.map(([, g]) => g))) await saveDetails(was.filter(([, g]) => g === from).map(([id]) => id), { group: from }, 'That wasn’t undone. Try again in a moment.'); })();
    } } });
  };
  const renameGroup = async (from: string, to: string) => {
    const name = to.trim().slice(0, 80);
    if (!name || name === from) return;
    if (groups.some((g) => g !== from && g.toLowerCase() === name.toLowerCase())) { toast.error(`You already have a group called ${name}.`); return; }
    if (openGroup === from) setParams((prev) => { const next = new URLSearchParams(prev); next.set('group', name); return next; }, { replace: true });
    if (!(await saveDetails((inside.get(from) ?? []).map((a) => a.id), { group: name }, 'The new name wasn’t saved. Try again in a moment.')) && openGroup === from) setParams({ group: from }, { replace: true });
  };
  const groupActions = { onRenameGroup: (from: string, to: string) => void renameGroup(from, to), onAdd: (name: string) => setDrawer({ group: name, ids: [] }), onUngroup: setUngrouping };
  const headItem = useItem({ id: openGroup ?? '', name: openGroup ?? '' }, groupActions.onRenameGroup, 'Group name');
  const outside = useAssetDrop((ids) => void moveTo(ids, null));
  /** Dragging a ticked piece takes every ticked one with it. */
  const drag = (event: DragEvent, id: string) => dragAssets(event, selected.has(id) ? [...selected] : [id]);

  const remove = async (ids: string[]) => {
    const before = assets;
    // Gone at once; back again if the account didn't confirm it.
    setAssets((list) => (list ?? []).filter((a) => !ids.includes(a.id)));
    setSelected((prev) => new Set([...prev].filter((id) => !ids.includes(id))));
    try {
      await deleteAssetProjects(ids, userId);
      // Artwork pinned to the Brand Kit goes with it, so the kit never points at something deleted.
      if ((kit?.items ?? []).some((i) => i.assetId && ids.includes(i.assetId))) update((k) => ({ ...k, items: k.items.filter((i) => !i.assetId || !ids.includes(i.assetId)) }));
      toast.success(ids.length === 1 ? 'Artwork deleted' : `${ids.length} pieces of artwork deleted`);
    } catch (err) {
      setAssets(before);
      toast.error(friendlyError(err, 'The artwork wasn’t deleted. Try again in a moment.'));
    }
  };
  const duplicate = async (ids: string[]) => {
    const originals = (assetsRef.current ?? []).filter((a) => ids.includes(a.id));
    const note = toast.loading(originals.length === 1 ? 'Duplicating…' : `Duplicating ${originals.length} pieces…`);
    try {
      const copies = await duplicateAssetProjects(originals, userId);
      setAssets((list) => [...copies, ...(list ?? [])]);
      toast.success(copies.length === 1 ? `Duplicated as “${copies[0]!.name}”` : `${copies.length} copies made`, { id: note });
    } catch (err) {
      toast.error(friendlyError(err, 'The copies weren’t made. Try again in a moment.'), { id: note });
    }
  };
  const pinSelected = () => {
    update((k) => ({ ...k, items: [...k.items, ...unpinned.map((a) => newItem('graphic', { assetId: a.id, name: a.name, role: 'graphic', data: { ground: 'light' } }))] }));
    toast.success(unpinned.length === 1 ? `${unpinned[0]!.name} added to your Brand Kit.` : `${unpinned.length} pieces added to your Brand Kit.`);
  };
  const download = (asset: AssetProject) => {
    const link = document.createElement('a');
    link.href = asset.preview;
    link.download = `${asset.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'artwork'}.${asset.preview.startsWith('data:image/webp') ? 'webp' : 'png'}`;
    link.click();
  };
  const latest = {
    onRename: (id: string, name: string) => void saveDetails([id], { name: name.slice(0, 120) }, 'The new name wasn’t saved. Try again in a moment.'),
    onDuplicate: (ids: string[]) => void duplicate(ids), onDelete: setDeleting, onMove: (ids: string[], group: string | null) => void moveTo(ids, group), onNewGroup: (ids: string[]) => setDrawer({ group: null, ids }),
    onBrand: (asset: AssetProject, use: BrandUse | null) => {
      if (use) { saveToBrand(asset, use); return; }
      update((k) => ({ ...k, items: k.items.filter((i) => i.assetId !== asset.id) }));
      toast.success(`${asset.name} removed from your Brand Kit. It stays in your library.`);
    },
    onDownload: download, onDrag: drag,
  };
  // Steady functions, so a change to one card never redraws the others.
  const latestRef = useRef(latest);
  latestRef.current = latest;
  const [actions] = useState<AssetActions & { onDrag: typeof drag }>(() => ({
    onRename: (...a) => latestRef.current.onRename(...a), onDuplicate: (...a) => latestRef.current.onDuplicate(...a), onDelete: (...a) => latestRef.current.onDelete(...a), onMove: (...a) => latestRef.current.onMove(...a),
    onNewGroup: (...a) => latestRef.current.onNewGroup(...a), onBrand: (...a) => latestRef.current.onBrand(...a), onDownload: (...a) => latestRef.current.onDownload(...a), onDrag: (...a) => latestRef.current.onDrag(...a),
  }));
  const groupSize = openGroup ? inside.get(openGroup)?.length ?? 0 : 0;

  return (
    <div className="cx-page pj">
      <div className="pj-wrap">
        {openGroup && <BackButton to="/library" draggable={false} {...outside}>Asset Library</BackButton>}
        <header className={openGroup ? 'pj-head pg-head' : 'pj-head'}>
          <div>
            {openGroup && headItem.editing ? headItem.nameField : <h1 className="cx-title">{openGroup && groupSize ? <button type="button" className="pg-title" aria-label={`Rename ${openGroup}`} onClick={() => headItem.setEditing(true)}>{openGroup}</button> : openGroup ?? 'Asset Library'}</h1>}
            <p className="cx-sub">{openGroup ? (assets === null ? 'Loading…' : piecesText(groupSize)) : 'Every logo, print and graphic you have saved. Pin the ones that define your brand to your Brand Kit.'}</p>
          </div>
          <label className="cx-search pj-search">
            <Search size={14} aria-hidden="true" />
            <span className="sr-only">Search artwork</span>
            <input type="search" placeholder="Search artwork" value={queryText} onChange={(e) => setQueryText(e.target.value)} />
          </label>
          {openGroup && groupSize ? <>
            <button type="button" className="cx-btn cx-btn-dark" onClick={() => setDrawer({ group: openGroup, ids: [] })}><Plus size={14} /> Add assets</button>
            <span className="pg-head-menu"><AssetGroupMenu item={headItem} name={openGroup} {...groupActions} /></span>
          </> : <Link to={studio('new')} className="cx-btn cx-btn-dark cx-desk-only"><Plus size={14} /> New artwork</Link>}
        </header>
        <div className="lb-bar">
        <div className="lb-filter" role="toolbar" aria-label="Show">
          <button type="button" aria-pressed={!brandOnly} onClick={() => setParams((prev) => { const next = new URLSearchParams(prev); next.delete('show'); return next; }, { replace: true })}>All</button>
          <button type="button" aria-pressed={brandOnly} onClick={() => setParams((prev) => { const next = new URLSearchParams(prev); next.set('show', 'brand'); return next; }, { replace: true })}>In Brand Kit{pinned.size ? ` · ${pinned.size}` : ''}</button>
        </div>
        <div className="lb-tools">
        {!openGroup && <button type="button" className="pj-selectbtn pg-new" aria-label="New group" disabled={!assets?.length} onClick={() => setDrawer({ group: null, ids: [] })}><FolderPlus size={14} /><span>New group</span></button>}
        <button type="button" className="pj-selectbtn" aria-pressed={selectMode} disabled={!shown.length} onClick={() => (selectMode ? endSelect() : setSelecting(true))}>{selectMode ? 'Done' : 'Select'}</button>
        </div>
        </div>

        {assets === null ? (
          <div className="pj-grid lb-grid" aria-busy="true" aria-label="Loading artwork">{[0, 1, 2, 3, 4].map((i) => <span key={i} className="pj-skel lb-skel" />)}</div>
        ) : shown.length === 0 && shownGroups.length === 0 ? (
          <div className="pj-empty">
            <strong>{failed ? 'Artwork could not be loaded' : openGroup && !groupSize ? 'Nothing in this group' : assets.length ? 'Nothing matches' : 'No saved artwork yet'}</strong>
            <span>{failed ? 'This browser blocked local storage. Try again in a normal window.' : openGroup && !groupSize ? 'A group goes away when its last asset leaves it.' : assets.length ? 'Try another search.' : <>Create a logo, print or graphic in Artwork Studio and save it to reuse it here.<span className="cx-phone-only"> Artwork Studio opens on iPad or computer.</span></>}</span>
            {!failed && <Link to={assets.length ? '/library' : studio('new')} className={`cx-btn cx-btn-line cx-btn-sm${assets.length ? '' : ' cx-desk-only'}`}>{assets.length ? 'Show all artwork' : 'Open Artwork Studio'}</Link>}
          </div>
        ) : (
          <div className="pj-grid lb-grid">
            {shownGroups.map(([name, list]) => <AssetGroupCard key={name} name={name} assets={list} actions={groupActions} onDropAssets={(ids, to) => void moveTo(ids, to)} />)}
            {shown.map((asset) => <AssetCard key={asset.id} asset={asset} pinned={pinned.has(asset.id)} groups={groups} showGroup={!openGroup} checked={selected.has(asset.id)} selecting={selectMode} actions={actions} onToggle={toggle} onDrag={actions.onDrag} />)}
          </div>
        )}
      </div>

      {selectMode && (
        <div className="pj-bulk" role="toolbar" aria-label="Selected artwork">
          <span className="pj-bulk-count" aria-live="polite">{selected.size ? `${selected.size} selected` : 'Select artwork'}</span>
          <button type="button" className="pj-bulk-btn" onClick={() => setSelected(allSelected ? new Set() : new Set(shownIds))}>{allSelected ? 'Clear' : `Select all ${shownIds.length}`}</button>
          <span className="pj-bulk-sep" aria-hidden="true" />
          <button type="button" className="pj-bulk-btn" disabled={!picked.length} onClick={() => void duplicate(picked.map((a) => a.id))}><Copy size={13} />Duplicate</button>
          <span className="pj-bulk-drop">
            <button type="button" className="pj-bulk-btn" aria-haspopup="menu" aria-expanded={bulkGroups} disabled={!picked.length} onClick={() => (groups.length ? setBulkGroups((o) => !o) : setDrawer({ group: null, ids: picked.map((a) => a.id) }))}><Folder size={13} />Move to group</button>
            {bulkGroups && picked.length > 0 && (
              <div className="cx-menu pj-menu pj-bulk-menu" role="menu">
                {groups.filter((g) => g !== openGroup).map((g) => <button key={g} type="button" role="menuitem" onClick={() => { const ids = picked.map((a) => a.id); endSelect(); void moveTo(ids, g); }}><Folder size={13} />{g}</button>)}
                <button type="button" role="menuitem" onClick={() => { setBulkGroups(false); setDrawer({ group: null, ids: picked.map((a) => a.id) }); }}><Plus size={13} />New group…</button>
                {picked.some((a) => a.group) && <button type="button" role="menuitem" onClick={() => { const ids = picked.map((a) => a.id); endSelect(); void moveTo(ids, null); }}><FolderMinus size={13} />Take out of group</button>}
              </div>
            )}
          </span>
          <button type="button" className="pj-bulk-btn" disabled={!unpinned.length} onClick={pinSelected}><Sparkles size={13} />Add to Brand Kit</button>
          <button type="button" className="pj-bulk-btn pj-bulk-danger" disabled={!picked.length} onClick={() => setDeleting(picked.map((a) => a.id))}><Trash2 size={13} />Delete</button>
          <button type="button" className="pj-bulk-close" aria-label="Stop selecting" onClick={endSelect}><X size={14} /></button>
        </div>
      )}
      {drawer && <AssetGroupDrawer group={drawer.group} preselect={drawer.ids} assets={assets ?? []} groups={groups} onClose={() => setDrawer(null)} onDone={(name, ids) => { setDrawer(null); endSelect(); void moveTo(ids, name); }} />}
      <ConfirmDialog
        open={ungrouping !== null}
        onOpenChange={(open) => !open && setUngrouping(null)}
        title="Delete this group?"
        description={ungrouping ? `“${ungrouping}” will be removed. Its assets are kept and go back to the Asset Library.` : ''}
        confirmLabel="Delete group"
        tone="danger"
        onConfirm={() => { if (ungrouping) { const ids = (inside.get(ungrouping) ?? []).map((a) => a.id); if (openGroup === ungrouping) setParams({}, { replace: true }); void moveTo(ids, null); } setUngrouping(null); }}
      />
      <ConfirmDialog
        open={doomed.length > 0}
        onOpenChange={(open) => !open && setDeleting([])}
        title={doomed.length === 1 ? 'Delete this artwork?' : `Delete ${doomed.length} pieces of artwork?`}
        description={`${doomed.length === 1 ? `“${doomed[0]!.name}” will be removed. ` : ''}${doomed.some((a) => pinned.has(a.id)) ? `${doomed.length === 1 ? 'It also leaves' : 'They also leave'} your Brand Kit. ` : ''}Projects that already use ${doomed.length === 1 ? 'it' : 'them'} keep their copy. This can’t be undone.`}
        confirmLabel="Delete"
        tone="danger"
        onConfirm={() => { void remove(deleting); setDeleting([]); }}
      />
    </div>
  );
}
