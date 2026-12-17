import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { useUrlText } from '../hooks/useUrlText';
import { Link, useSearchParams } from 'react-router';
import { Check, Copy, Plus, Search, Sparkles, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { newItem, useBrandKit } from '../lib/brandKit';
import { useAuth } from '../contexts/AuthContext';
import { deleteAssetProjects, duplicateAssetProjects, listAssetProjects, listLocalAssetProjects, type AssetProject } from '../lib/assetLibrary';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { friendlyError } from '../lib/friendlyError';
import { formatRelativeTime } from '../lib/projectsDb';
import '../../styles/projects.css';
import '../../styles/brand.css';

/** Artwork Studio (/artwork) runs in the Builder's Asset Workspace, without the garment. */
const studio = (asset: string) => (asset === 'new' ? '/artwork' : `/artwork/${encodeURIComponent(asset)}`);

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
  const { kit, addItem, update } = useBrandKit();
  const pinned = useMemo(() => new Map((kit?.items ?? []).filter((i) => i.assetId).map((i) => [i.assetId!, i])), [kit]);
  const saveToBrand = (asset: AssetProject, kind: 'logo' | 'graphic' | 'pattern') => {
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
    return (assets ?? []).filter((a) => (!q || a.name.toLowerCase().includes(q)) && (!brandOnly || pinned.has(a.id)));
  }, [assets, query, brandOnly, pinned]);

  // Selecting: tick artwork (shift-click for a run, Ctrl+A for all), then act on all of it from the bar.
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [selecting, setSelecting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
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
  const endSelect = useCallback(() => { setSelected(new Set()); setSelecting(false); anchor.current = null; }, []);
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
  const pick = (id: string) => (e: ReactMouseEvent) => { if (!selectMode || e.ctrlKey || e.metaKey) return; e.preventDefault(); toggle(id, e.shiftKey); };

  const removeSelected = async () => {
    const ids = picked.map((a) => a.id), before = assets;
    // Gone at once; back again if the account didn't confirm it.
    setAssets((list) => (list ?? []).filter((a) => !ids.includes(a.id)));
    setSelected(new Set());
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
  const duplicateSelected = async () => {
    const note = toast.loading(picked.length === 1 ? 'Duplicating…' : `Duplicating ${picked.length} pieces…`);
    try {
      const copies = await duplicateAssetProjects(picked, userId);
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

  return (
    <div className="cx-page pj">
      <div className="pj-wrap">
        <header className="pj-head">
          <div>
            <h1 className="cx-title">Asset Library</h1>
            <p className="cx-sub">Every logo, print and graphic you have saved. Pin the ones that define your brand to your Brand Kit.</p>
          </div>
          <label className="cx-search pj-search">
            <Search size={14} aria-hidden="true" />
            <span className="sr-only">Search artwork</span>
            <input type="search" placeholder="Search artwork" value={queryText} onChange={(e) => setQueryText(e.target.value)} />
          </label>
          <Link to={studio('new')} className="cx-btn cx-btn-dark cx-desk-only"><Plus size={14} /> New artwork</Link>
        </header>
        <div className="lb-bar">
        <div className="lb-filter" role="toolbar" aria-label="Show">
          <button type="button" aria-pressed={!brandOnly} onClick={() => setParams((prev) => { const next = new URLSearchParams(prev); next.delete('show'); return next; }, { replace: true })}>All</button>
          <button type="button" aria-pressed={brandOnly} onClick={() => setParams((prev) => { const next = new URLSearchParams(prev); next.set('show', 'brand'); return next; }, { replace: true })}>In Brand Kit{pinned.size ? ` · ${pinned.size}` : ''}</button>
        </div>
        <button type="button" className="pj-selectbtn" aria-pressed={selectMode} disabled={!shown.length} onClick={() => (selectMode ? endSelect() : setSelecting(true))}>{selectMode ? 'Done' : 'Select'}</button>
        </div>

        {assets === null ? (
          <div className="pj-grid lb-grid" aria-busy="true" aria-label="Loading artwork">{[0, 1, 2, 3, 4].map((i) => <span key={i} className="pj-skel lb-skel" />)}</div>
        ) : shown.length === 0 ? (
          <div className="pj-empty">
            <strong>{failed ? 'Artwork could not be loaded' : assets.length ? 'Nothing matches' : 'No saved artwork yet'}</strong>
            <span>{failed ? 'This browser blocked local storage. Try again in a normal window.' : assets.length ? 'Try another search.' : <>Create a logo, print or graphic in Artwork Studio and save it to reuse it here.<span className="cx-phone-only"> Artwork Studio opens on iPad or computer.</span></>}</span>
            {!failed && <Link to={assets.length ? '/library' : studio('new')} className={`cx-btn cx-btn-line cx-btn-sm${assets.length ? '' : ' cx-desk-only'}`}>{assets.length ? 'Show all artwork' : 'Open Artwork Studio'}</Link>}
          </div>
        ) : (
          <div className="pj-grid lb-grid">
            {shown.map((asset) => (
              <div key={asset.id} className="lb-cell" data-checked={selected.has(asset.id) || undefined} data-selecting={selectMode || undefined}>
                <Link to={studio(asset.id)} className="lb-card" aria-label={`Open ${asset.name}`} onClick={pick(asset.id)}>
                  <span className="lb-stage">
                    {asset.preview ? <img src={asset.preview} alt="" loading="lazy" decoding="async" /> : <span className="lb-none">No preview</span>}
                    {pinned.has(asset.id) && <span className="lb-brand">Brand</span>}
                  </span>
                  <span className="lb-name">{asset.name}</span>
                  <span className="pj-when">Edited {formatRelativeTime(asset.updatedAt)}</span>
                </Link>
                <button type="button" role="checkbox" aria-checked={selected.has(asset.id)} aria-label={`Select ${asset.name}`} className="pj-check"
                  onClick={(e) => { e.preventDefault(); toggle(asset.id, e.shiftKey); }}>
                  {selected.has(asset.id) && <Check size={12} strokeWidth={3} />}
                </button>
                {!pinned.has(asset.id) && !selectMode && (
                  <details className="bk-menu lb-menu">
                    <summary aria-label={`Save ${asset.name} to Brand Kit`}><Plus size={15} /></summary>
                    <div className="bk-menu-pop" onClick={(e) => { if ((e.target as Element).closest('button')) (e.currentTarget.parentElement as HTMLDetailsElement).open = false; }}>
                      <button type="button" onClick={() => saveToBrand(asset, 'logo')}>Save as brand logo</button>
                      <button type="button" onClick={() => saveToBrand(asset, 'graphic')}>Save to Brand Kit as graphic</button>
                      <button type="button" onClick={() => saveToBrand(asset, 'pattern')}>Save to Brand Kit as pattern</button>
                    </div>
                  </details>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {selectMode && (
        <div className="pj-bulk" role="toolbar" aria-label="Selected artwork">
          <span className="pj-bulk-count" aria-live="polite">{selected.size ? `${selected.size} selected` : 'Select artwork'}</span>
          <button type="button" className="pj-bulk-btn" onClick={() => setSelected(allSelected ? new Set() : new Set(shownIds))}>{allSelected ? 'Clear' : `Select all ${shownIds.length}`}</button>
          <span className="pj-bulk-sep" aria-hidden="true" />
          <button type="button" className="pj-bulk-btn" disabled={!picked.length} onClick={() => void duplicateSelected()}><Copy size={13} />Duplicate</button>
          <button type="button" className="pj-bulk-btn" disabled={!unpinned.length} onClick={pinSelected}><Sparkles size={13} />Add to Brand Kit</button>
          <button type="button" className="pj-bulk-btn pj-bulk-danger" disabled={!picked.length} onClick={() => setConfirmDelete(true)}><Trash2 size={13} />Delete</button>
          <button type="button" className="pj-bulk-close" aria-label="Stop selecting" onClick={endSelect}><X size={14} /></button>
        </div>
      )}
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={picked.length === 1 ? 'Delete this artwork?' : `Delete ${picked.length} pieces of artwork?`}
        description={`${picked.some((a) => pinned.has(a.id)) ? 'They also leave your Brand Kit. ' : ''}Projects that already use them keep their copy. This can’t be undone.`}
        confirmLabel="Delete"
        tone="danger"
        onConfirm={() => { void removeSelected(); setConfirmDelete(false); }}
      />
    </div>
  );
}
