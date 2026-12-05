import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Plus, Search } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { listAssetProjects, listLocalAssetProjects, type AssetProject } from '../lib/assetLibrary';
import { formatRelativeTime } from '../lib/projectsDb';
import '../../styles/projects.css';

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
    return (assets ?? []).filter((a) => !q || a.name.toLowerCase().includes(q));
  }, [assets, query]);

  return (
    <div className="cx-page pj">
      <div className="pj-wrap">
        <header className="pj-head">
          <div>
            <h1 className="cx-title">Artwork & assets</h1>
            <p className="cx-sub">Logos, prints and graphics saved in Artwork Studio. Place them on any garment.</p>
          </div>
          <label className="cx-search pj-search">
            <Search size={14} aria-hidden="true" />
            <span className="sr-only">Search artwork</span>
            <input type="search" placeholder="Search artwork" value={query} onChange={(e) => setParams((prev) => { const next = new URLSearchParams(prev); if (e.target.value) next.set('q', e.target.value); else next.delete('q'); return next; }, { replace: true })} />
          </label>
          <Link to={studio('new')} className="cx-btn cx-btn-dark"><Plus size={14} /> New artwork</Link>
        </header>

        {assets === null ? (
          <div className="pj-grid lb-grid" aria-busy="true" aria-label="Loading artwork">{[0, 1, 2, 3, 4].map((i) => <span key={i} className="pj-skel lb-skel" />)}</div>
        ) : shown.length === 0 ? (
          <div className="pj-empty">
            <strong>{failed ? 'Artwork could not be loaded' : assets.length ? 'Nothing matches' : 'No saved artwork yet'}</strong>
            <span>{failed ? 'This browser blocked local storage. Try again in a normal window.' : assets.length ? 'Try another search.' : 'Create a logo, print or graphic in Artwork Studio and save it to reuse it here.'}</span>
            {!failed && <Link to={assets.length ? '/library' : studio('new')} className="cx-btn cx-btn-line cx-btn-sm">{assets.length ? 'Show all artwork' : 'Open Artwork Studio'}</Link>}
          </div>
        ) : (
          <div className="pj-grid lb-grid">
            {shown.map((asset) => (
              <Link key={asset.id} to={studio(asset.id)} className="lb-card" aria-label={`Open ${asset.name}`}>
                <span className="lb-stage">
                  {asset.preview ? <img src={asset.preview} alt="" loading="lazy" decoding="async" /> : <span className="lb-none">No preview</span>}
                </span>
                <span className="lb-name">{asset.name}</span>
                <span className="pj-when">Edited {formatRelativeTime(asset.updatedAt)}</span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
