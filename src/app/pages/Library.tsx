import { useEffect, useMemo, useState } from 'react';
import { useUrlText } from '../hooks/useUrlText';
import { Link, useSearchParams } from 'react-router';
import { Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { newItem, useBrandKit } from '../lib/brandKit';
import { useAuth } from '../contexts/AuthContext';
import { listAssetProjects, listLocalAssetProjects, type AssetProject } from '../lib/assetLibrary';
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
  const { kit, addItem } = useBrandKit();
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
        <div className="lb-filter" role="toolbar" aria-label="Show">
          <button type="button" aria-pressed={!brandOnly} onClick={() => setParams((prev) => { const next = new URLSearchParams(prev); next.delete('show'); return next; }, { replace: true })}>All</button>
          <button type="button" aria-pressed={brandOnly} onClick={() => setParams((prev) => { const next = new URLSearchParams(prev); next.set('show', 'brand'); return next; }, { replace: true })}>In Brand Kit{pinned.size ? ` · ${pinned.size}` : ''}</button>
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
              <div key={asset.id} className="lb-cell">
                <Link to={studio(asset.id)} className="lb-card" aria-label={`Open ${asset.name}`}>
                  <span className="lb-stage">
                    {asset.preview ? <img src={asset.preview} alt="" loading="lazy" decoding="async" /> : <span className="lb-none">No preview</span>}
                    {pinned.has(asset.id) && <span className="lb-brand">Brand</span>}
                  </span>
                  <span className="lb-name">{asset.name}</span>
                  <span className="pj-when">Edited {formatRelativeTime(asset.updatedAt)}</span>
                </Link>
                {!pinned.has(asset.id) && (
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
    </div>
  );
}
