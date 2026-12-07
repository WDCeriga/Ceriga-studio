import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Search, Star, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { fontCatalog, loadFontWeight, weightName, type CatalogFont } from '../../lib/fontCatalog';
import { importWorkspaceFont } from '../../lib/workspaceFonts';
import { ensureStudioFont } from '../../lib/studioFontCatalog';
import { Seg } from './Overlay';
import '../builder/printsStudio/clothing-fonts.css';
import '../../../styles/brand-ui.css';
import { friendlyError } from '../../lib/friendlyError';

/** Shared with the Builder's font picker, so favourites and recents follow the customer everywhere. */
const FAV = 'ceriga-font-favourites';
const RECENT = 'ceriga-font-recents';
const readList = (key: string): string[] => { try { const v = JSON.parse(localStorage.getItem(key) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; } };
const writeList = (key: string, v: string[]) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode */ } };

const SIZES = { s: 22, m: 34, l: 52 } as const;

/**
 * A full font browser: large live specimens, your own preview text, search, collections and categories,
 * real weights per family, uploads with a rights check, and licence notes.
 */
export function FontBrowser({ value, weight = 400, onChange, kitFamilies = [], sample = 'Made slowly, worn for years.' }: {
  value?: string; weight?: number; onChange: (family: string, weight: number) => void; kitFamilies?: string[]; sample?: string;
}) {
  const [version, setVersion] = useState(0);
  useEffect(() => { const on = () => setVersion((v) => v + 1); window.addEventListener('ceriga-font-library-change', on); return () => window.removeEventListener('ceriga-font-library-change', on); }, []);
  const catalog = useMemo(() => fontCatalog(), [version]); // eslint-disable-line react-hooks/exhaustive-deps
  const [q, setQ] = useState('');
  const [text, setText] = useState(sample);
  const [size, setSize] = useState<keyof typeof SIZES>('m');
  const [filter, setFilter] = useState('All');
  const [fav, setFav] = useState(() => readList(FAV));
  const [recent, setRecent] = useState(() => readList(RECENT));
  const [rights, setRights] = useState(false);
  const list = useRef<HTMLDivElement>(null);

  const categories = useMemo(() => [...new Set(catalog.filter((f) => f.source !== 'uploaded').map((f) => f.category))].sort(), [catalog]);
  const collections: [string, number][] = [
    ['All', catalog.length], ['Favourites', fav.length], ['Recent', recent.length], ['In this kit', kitFamilies.length],
  ];
  const fonts = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let out = catalog.filter((f) => !needle || `${f.family} ${f.category}`.toLowerCase().includes(needle));
    if (filter === 'Favourites') out = out.filter((f) => fav.includes(f.family));
    else if (filter === 'Recent') out = recent.map((r) => out.find((f) => f.family === r)).filter(Boolean) as CatalogFont[];
    else if (filter === 'In this kit') out = out.filter((f) => kitFamilies.includes(f.family));
    else if (filter === 'Uploaded') out = out.filter((f) => f.source === 'uploaded');
    else if (filter !== 'All') out = out.filter((f) => f.category === filter);
    return out;
  }, [catalog, q, filter, fav, recent, kitFamilies]);

  // Load faces as rows scroll into view.
  useEffect(() => {
    const root = list.current; if (!root) return;
    const io = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { const fam = (e.target as HTMLElement).dataset.family; if (fam) void ensureStudioFont(fam)?.catch(() => {}); io.unobserve(e.target); } }), { root, rootMargin: '200px' });
    root.querySelectorAll('[data-family]').forEach((n) => io.observe(n));
    return () => io.disconnect();
  }, [fonts]);
  useEffect(() => { if (value) void loadFontWeight(value, weight); }, [value, weight]);

  const choose = (family: string, w: number) => {
    const next = [family, ...recent.filter((r) => r !== family)].slice(0, 12);
    setRecent(next); writeList(RECENT, next);
    void loadFontWeight(family, w);
    onChange(family, w);
  };
  const toggleFav = (family: string) => { const next = fav.includes(family) ? fav.filter((f) => f !== family) : [...fav, family]; setFav(next); writeList(FAV, next); };
  const upload = async (file?: File) => {
    if (!file) return;
    try {
      const font = await importWorkspaceFont(file, rights) as { family?: string; weight?: number } | undefined;
      toast.success('Font uploaded to your workspace.');
      setFilter('Uploaded');
      if (font?.family) choose(font.family, font.weight ?? 400);
    } catch (error) { toast.error(friendlyError(error, 'This font couldn’t be added. Upload a TTF, OTF or WOFF file.')); }
  };

  return (
    <div className="bx-fonts">
      <div className="bx-fonts-top">
        <label className="bx-search"><Search size={14} /><input type="search" placeholder="Search fonts" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search fonts" /></label>
        <input className="bx-preview-text" value={text} onChange={(e) => setText(e.target.value)} aria-label="Preview text" placeholder="Type to preview" />
        <Seg<keyof typeof SIZES> label="Preview size" size="sm" value={size} onChange={setSize} options={[['s', 'S'], ['m', 'M'], ['l', 'L']] as const} />
      </div>
      <div className="bx-fonts-main">
        <nav className="bx-rail" aria-label="Font filters">
          {collections.map(([c, n]) => <button key={c} type="button" aria-pressed={filter === c} onClick={() => setFilter(c)}>{c}<small>{n}</small></button>)}
          <span className="bx-rail-label">Categories</span>
          {categories.map((c) => <button key={c} type="button" aria-pressed={filter === c} onClick={() => setFilter(c)}>{c}</button>)}
          <span className="bx-rail-label">Your fonts</span>
          <button type="button" aria-pressed={filter === 'Uploaded'} onClick={() => setFilter('Uploaded')}>Uploaded<small>{catalog.filter((f) => f.source === 'uploaded').length}</small></button>
          <div className="bx-upload">
            <label className="bx-check"><input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} /> I have the rights to use this font</label>
            <label className={rights ? 'bx-btn bx-btn-line' : 'bx-btn bx-btn-line bx-off'} aria-disabled={!rights}>
              <input type="file" accept=".ttf,.otf,.woff,.woff2" className="sr-only" disabled={!rights} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
              <Upload size={13} /> Upload font
            </label>
          </div>
        </nav>
        <div className="bx-specimens" ref={list} role="listbox" aria-label="Fonts">
          {fonts.length === 0 && <p className="bx-muted bx-pad">{filter === 'Favourites' ? 'Star fonts to keep them here.' : filter === 'Recent' ? 'Fonts you pick show up here.' : filter === 'Uploaded' ? 'No fonts uploaded yet. Upload a TTF, OTF or WOFF you have the rights to use.' : 'No fonts match.'}</p>}
          {fonts.map((f) => {
            const on = f.family === value;
            const w = on && f.weights.includes(weight) ? weight : f.weights.includes(400) ? 400 : f.weights[0];
            return (
              <div key={f.family} className="bx-spec" data-family={f.family} data-on={on || undefined} role="option" aria-selected={on}>
                <button type="button" className="bx-spec-pick" onClick={() => choose(f.family, w)}>
                  <span className="bx-spec-meta"><b>{f.label}</b><small>{f.category} · {f.weights.length} {f.weights.length === 1 ? 'weight' : 'weights'}{f.italic ? ' · italic' : ''}</small></span>
                  <span className="bx-spec-sample" style={{ fontFamily: `'${f.family}', Inter, system-ui, sans-serif`, fontSize: SIZES[size], fontWeight: w }}>{text || f.family}</span>
                </button>
                <button type="button" className="bx-star" aria-pressed={fav.includes(f.family)} aria-label={fav.includes(f.family) ? `Remove ${f.family} from favourites` : `Add ${f.family} to favourites`} onClick={() => toggleFav(f.family)}><Star size={14} /></button>
                {on && (
                  <div className="bx-spec-detail">
                    <div className="bx-weights" role="radiogroup" aria-label="Weight">
                      {f.weights.map((x) => <button key={x} type="button" role="radio" aria-checked={x === w} style={{ fontFamily: `'${f.family}'`, fontWeight: x }} onClick={() => choose(f.family, x)}>{weightName(x)} <small>{x}</small></button>)}
                    </div>
                    {f.weights.length > 2 && (
                      <label className="bx-slider"><span>Weight <b>{w}</b></span>
                        <input type="range" min={0} max={f.weights.length - 1} step={1} value={Math.max(0, f.weights.indexOf(w))} onChange={(e) => choose(f.family, f.weights[Number(e.target.value)])} aria-valuetext={`${weightName(w)} ${w}`} />
                      </label>
                    )}
                    <p className="bx-licence"><Check size={12} /> {f.licence}{f.licenceUrl && <> · <a href={f.licenceUrl} target="_blank" rel="noreferrer">Licence</a></>}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
