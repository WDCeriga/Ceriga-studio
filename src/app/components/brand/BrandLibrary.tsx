import { recentColours } from '../../lib/recentColours';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Check, Download, Pencil, Plus, Star, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { getSupabase, isSupabaseConfigured } from '../../lib/supabaseClient';
import { listLocalProjects } from '../../lib/localProjects';
import { builderPath } from '../../lib/projectFlow';
import { fontWorkspaceScope, removeWorkspaceFont, workspaceFonts } from '../../lib/workspaceFonts';
import { readTextStyles, type SavedTextStyle } from '../../lib/textStyles';
import { loadCustomBrushes, storeCustomBrushes, type CustomBrush } from '../../lib/customBrushes';
import { brushTipIds, loadBrushTip } from '../../lib/brushTips';
import { BRUSH_PRESETS } from '../../lib/drawingBrush';
import { loadUploadLibrary, type SavedUpload } from '../builder/printsStudio/designLibrary';
import { StrokeSample } from '../builder/shell/DrawPaintStudio';
import './brand-library.css';

/**
 * Everything a brand has saved while working in the Builders, shown in Brand Kit so they can find, rename and
 * remove it. These are the same records the Builders read; the account sync (lib/accountLibrary.ts) backs them up.
 */

export type LibrarySection = 'colourways' | 'text-styles' | 'brushes' | 'uploads' | 'saved-colours' | 'uploaded-fonts';

/* ---------- storage helpers (same keys the Builders use) ---------- */
const readList = <T,>(key: string): T[] => { try { const v = JSON.parse(localStorage.getItem(key) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const writeList = (key: string, value: unknown[], event?: string) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { toast.error('That couldn’t be saved on this device.'); return false; }
  if (event) window.dispatchEvent(new Event(event));
  return true;
};
const KEYS = {
  inks: () => `ceriga-brand-inks:${fontWorkspaceScope()}`,
  patternColours: 'ceriga.patternSavedColors',
  recentColours: 'ceriga.sketch.recentColours',
  textStyles: () => `ceriga-text-styles:${fontWorkspaceScope()}`,
  savedBrushes: 'ceriga.print.savedBrushes',
  uploads: 'ceriga_print_upload_library',
  fontFavourites: 'ceriga-font-favourites',
};
const HEX = /^#[\da-f]{6}$/i;

function useRefresh(events: string[] = []) {
  const [version, setVersion] = useState(0);
  const bump = useCallback(() => setVersion(v => v + 1), []);
  useEffect(() => {
    const all = ['ceriga-account-library-change', ...events];
    all.forEach(e => window.addEventListener(e, bump));
    return () => all.forEach(e => window.removeEventListener(e, bump));
  }, [bump, events.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  return [version, bump] as const;
}

/* ---------- shared bits ---------- */
function Head({ title, count, hint, children }: { title: string; count?: number; hint?: string; children?: ReactNode }) {
  return (
    <header className="bl-head">
      <div>
        <h2>{title}{!!count && <small>{count}</small>}</h2>
        {hint && <p>{hint}</p>}
      </div>
      {children && <div className="bl-head-r">{children}</div>}
    </header>
  );
}
function Empty({ title, children }: { title: string; children: ReactNode }) {
  return <div className="bl-empty"><b>{title}</b><p>{children}</p></div>;
}
function IconButton({ label, onClick, children, tone }: { label: string; onClick: () => void; children: ReactNode; tone?: 'danger' }) {
  return <button type="button" className="bl-icon" data-tone={tone} aria-label={label} onClick={onClick}>{children}</button>;
}
function Rename({ value, label, onSave }: { value: string; label: string; onSave: (v: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  if (!editing) return <IconButton label={`Rename ${label}`} onClick={() => setEditing(true)}><Pencil size={13} /></IconButton>;
  const done = () => { const v = draft.trim(); if (v && v !== value) onSave(v.slice(0, 40)); setEditing(false); };
  return (
    <span className="bl-rename">
      <input autoFocus value={draft} maxLength={40} aria-label={`New name for ${label}`} onChange={e => setDraft(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') done(); if (e.key === 'Escape') { setDraft(value); setEditing(false); } }} onBlur={done} />
      <IconButton label="Save name" onClick={done}><Check size={13} /></IconButton>
    </span>
  );
}

/* ---------- Colourways across projects ---------- */
type ColourwayRow = { projectId: string; projectName: string; href: string; id: string; name: string; swatches: string[]; updated: string };
type ColourwayLike = { id?: string; name?: string; design?: { colors?: { hex?: string }[]; partColors?: Record<string, string | undefined> } };

function swatchesOf(design: ColourwayLike['design']): string[] {
  const all = [...(design?.colors ?? []).map(c => c?.hex), ...Object.values(design?.partColors ?? {})]
    .filter((h): h is string => typeof h === 'string' && HEX.test(h)).map(h => h.toUpperCase());
  return [...new Set(all)].slice(0, 6);
}
function rowsFrom(project: { id: string; name: string; product_id?: string; flow_type?: string | null; updated_at?: string }, list: unknown): ColourwayRow[] {
  if (!Array.isArray(list)) return [];
  return (list as ColourwayLike[]).filter(c => c?.id).map(c => ({
    projectId: project.id,
    projectName: project.name || 'Untitled project',
    href: builderPath(project.product_id ?? '', (project.flow_type as 'techpack') ?? 'techpack', project.id),
    id: c.id!,
    name: c.name || 'Colourway',
    swatches: swatchesOf(c.design),
    updated: project.updated_at ?? '',
  }));
}

export function ColourwaysSection() {
  const [rows, setRows] = useState<ColourwayRow[] | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        if (isSupabaseConfigured) {
          const { data, error } = await getSupabase().from('projects')
            .select('id,name,product_id,flow_type,updated_at,colourways:state->savedColourways')
            .order('updated_at', { ascending: false }).limit(200);
          if (error) throw error;
          const next = (data ?? []).flatMap((p: Record<string, unknown>) => rowsFrom(p as never, p.colourways));
          if (live) setRows(next);
        } else {
          const local = await listLocalProjects();
          const next = local.flatMap(p => rowsFrom(p, (p.state as { savedColourways?: unknown }).savedColourways));
          if (live) setRows(next.sort((a, b) => b.updated.localeCompare(a.updated)));
        }
      } catch { if (live) setRows([]); }
    })();
    return () => { live = false; };
  }, []);

  return (
    <section className="bl-section">
      <Head title="Colourways" count={rows?.length} hint="Every colourway saved in your projects. Open one to edit it in the Builder." />
      {rows && (rows.length ? (
        <div className="bl-grid bl-grid-cw">
          {rows.map(r => (
            <Link key={`${r.projectId}-${r.id}`} to={r.href} className="bl-card bl-cw">
              <span className="bl-cw-sw" aria-hidden="true">{(r.swatches.length ? r.swatches : ['#E6E5E1']).map((h, i) => <i key={i} style={{ background: h }} />)}</span>
              <span className="bl-card-t"><b>{r.name}</b><small>{r.projectName}</small></span>
            </Link>
          ))}
        </div>
      ) : <Empty title="No colourways yet">Save a colourway in a garment’s Materials & colour step and it shows up here.</Empty>)}
    </section>
  );
}

/* ---------- Text styles ---------- */
export function TextStylesSection() {
  const [version, bump] = useRefresh(['ceriga-text-styles-change']);
  const styles = useMemo(() => readTextStyles(), [version]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = (next: SavedTextStyle[]) => { if (writeList(KEYS.textStyles(), next, 'ceriga-text-styles-change')) bump(); };
  return (
    <section className="bl-section">
      <Head title="Text styles" count={styles.length} hint="Font, size and spacing you saved from the text tools. Use them from any text in the Builders." />
      {styles.length ? (
        <div className="bl-list">
          {styles.map(s => {
            const v = s.values as Record<string, unknown>;
            return (
              <div key={s.id} className="bl-row">
                <span className="bl-ts-sample" style={{ fontFamily: String(v.fontFamily ?? 'Inter'), fontWeight: v.fontWeight === 'bold' ? 700 : 400, fontStyle: v.fontStyle === 'italic' ? 'italic' : 'normal', textTransform: (v.textTransform as 'none') ?? 'none' }}>Aa</span>
                <span className="bl-row-t"><b>{s.name}</b><small>{String(v.fontDisplayName ?? v.fontFamily ?? 'Inter')}{v.fontWeight === 'bold' ? ' · Bold' : ''}{v.fontStyle === 'italic' ? ' · Italic' : ''}</small></span>
                <span className="bl-row-r">
                  <Rename value={s.name} label={s.name} onSave={name => save(styles.map(x => (x.id === s.id ? { ...x, name, updatedAt: new Date().toISOString() } : x)))} />
                  <IconButton tone="danger" label={`Delete ${s.name}`} onClick={() => save(styles.filter(x => x.id !== s.id))}><Trash2 size={13} /></IconButton>
                </span>
              </div>
            );
          })}
        </div>
      ) : <Empty title="No text styles yet">In the Builder, select some text and choose Save style. It will be listed here.</Empty>}
    </section>
  );
}

/* ---------- Brushes ---------- */
function TipThumb({ id }: { id: string }) {
  const [src, setSrc] = useState<string>('');
  useEffect(() => {
    let live = true;
    void loadBrushTip(id).then(tip => { if (live && tip) setSrc(tip.levels[Math.min(1, tip.levels.length - 1)].toDataURL()); });
    return () => { live = false; };
  }, [id]);
  return <span className="bl-tip">{src ? <img src={src} alt="" /> : null}</span>;
}

export function BrushesSection() {
  const [version, bump] = useRefresh();
  const custom = useMemo(() => loadCustomBrushes(), [version]); // eslint-disable-line react-hooks/exhaustive-deps
  const starred = useMemo(() => readList<string>(KEYS.savedBrushes).filter(id => BRUSH_PRESETS.some(p => p.id === id)), [version]);
  const [tips, setTips] = useState<string[]>([]);
  useEffect(() => { void brushTipIds().then(setTips).catch(() => setTips([])); }, [version]);
  const saveCustom = (next: CustomBrush[]) => { if (storeCustomBrushes(next)) bump(); else toast.error('That couldn’t be saved on this device.'); };
  const preset = (id: string) => BRUSH_PRESETS.find(p => p.id === id) ?? BRUSH_PRESETS[0];

  return (
    <section className="bl-section">
      <Head title="Brushes" count={custom.length + starred.length} hint="Brushes you tuned and named, and the ones you starred in the Draw panel." />
      {custom.length + starred.length + tips.length === 0 ? (
        <Empty title="No saved brushes yet">In Artwork, open Draw, tune a brush and save it, or star one you like.</Empty>
      ) : (
        <>
          {custom.length > 0 && <>
            <h3 className="bl-sub">Your brushes</h3>
            <div className="bl-grid bl-grid-brush">
              {custom.map(b => {
                const base = preset(b.base);
                return (
                  <div key={b.id} className="bl-card bl-brush">
                    <span className="bl-brush-sample"><StrokeSample preset={{ ...base, size: b.size, grain: b.grain, settings: { ...base.settings, ...b.settings } }} /></span>
                    <span className="bl-card-t"><b>{b.name}</b><small>Based on {base.label}</small></span>
                    <span className="bl-card-acts">
                      <Rename value={b.name} label={b.name} onSave={name => saveCustom(custom.map(x => (x.id === b.id ? { ...x, name } : x)))} />
                      <IconButton tone="danger" label={`Delete ${b.name}`} onClick={() => saveCustom(custom.filter(x => x.id !== b.id))}><Trash2 size={13} /></IconButton>
                    </span>
                  </div>
                );
              })}
            </div>
          </>}
          {starred.length > 0 && <>
            <h3 className="bl-sub">Starred</h3>
            <div className="bl-grid bl-grid-brush">
              {starred.map(id => {
                const p = preset(id);
                return (
                  <div key={id} className="bl-card bl-brush">
                    <span className="bl-brush-sample"><StrokeSample preset={p} /></span>
                    <span className="bl-card-t"><b>{p.label}</b><small>Built-in brush</small></span>
                    <span className="bl-card-acts">
                      <IconButton label={`Unstar ${p.label}`} onClick={() => { writeList(KEYS.savedBrushes, starred.filter(x => x !== id)); bump(); }}><Star size={13} fill="currentColor" /></IconButton>
                    </span>
                  </div>
                );
              })}
            </div>
          </>}
          {tips.length > 0 && <>
            <h3 className="bl-sub">Brush tips from images</h3>
            <div className="bl-tips">{tips.map(id => <TipThumb key={id} id={id} />)}</div>
          </>}
        </>
      )}
    </section>
  );
}

/* ---------- Uploads ---------- */
export function UploadsSection() {
  const [version, bump] = useRefresh();
  const uploads = useMemo(() => loadUploadLibrary(), [version]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = (next: SavedUpload[]) => { if (writeList(KEYS.uploads, next)) bump(); };
  return (
    <section className="bl-section">
      <Head title="Uploads" count={uploads.length} hint="Images you uploaded in Artwork. Reuse them from Artwork library → My artwork → Uploads.">
        <Link to="/library" className="bl-btn">Asset Library</Link>
      </Head>
      {uploads.length ? (
        <div className="bl-grid bl-grid-up">
          {uploads.map(u => (
            <div key={u.id ?? u.name} className="bl-card bl-up">
              <span className="bl-up-art bx-checker"><img src={u.dataUrl} alt={u.name} loading="lazy" /></span>
              <span className="bl-card-t"><b>{u.name}</b></span>
              <span className="bl-card-acts">
                <Rename value={u.name} label={u.name} onSave={name => save(uploads.map(x => (x === u ? { ...x, name } : x)))} />
                <a className="bl-icon" href={u.dataUrl} download={u.name} aria-label={`Download ${u.name}`}><Download size={13} /></a>
                <IconButton tone="danger" label={`Delete ${u.name}`} onClick={() => save(uploads.filter(x => x !== u))}><Trash2 size={13} /></IconButton>
              </span>
            </div>
          ))}
        </div>
      ) : <Empty title="No uploads yet">Images you upload in a Builder’s Artwork step are kept here so you can reuse them.</Empty>}
    </section>
  );
}

/* ---------- Saved colours (shown under the Colours tab) ---------- */
export function SavedColoursSection({ onAddToKit, kitHexes }: { onAddToKit: (hex: string) => void; kitHexes: string[] }) {
  const [version, bump] = useRefresh();
  const inks = useMemo(() => readList<{ hex: string; reference?: string }>(KEYS.inks()).filter(i => HEX.test(i?.hex ?? '')), [version]); // eslint-disable-line react-hooks/exhaustive-deps
  const pattern = useMemo(() => readList<string>(KEYS.patternColours).filter(h => HEX.test(h)), [version]);
  const recent = useMemo(() => [...new Set(recentColours().map(colour => colour.hex))].slice(0, 24), [version]);
  const inKit = new Set(kitHexes.map(h => h.toUpperCase()));
  if (!inks.length && !pattern.length && !recent.length) return null;

  const swatch = (hex: string, remove?: () => void, label?: string) => (
    <div key={hex + (label ?? '')} className="bl-sw">
      <span className="bl-sw-chip" style={{ background: hex }} />
      <span className="bl-sw-t"><b>{label ?? hex.toUpperCase()}</b>{label && <small>{hex.toUpperCase()}</small>}</span>
      <span className="bl-sw-acts">
        {inKit.has(hex.toUpperCase())
          ? <span className="bl-in-kit"><Check size={12} /> In kit</span>
          : <button type="button" className="bl-mini" onClick={() => onAddToKit(hex.toUpperCase())}><Plus size={12} /> Add to kit</button>}
        {remove && <IconButton tone="danger" label={`Remove ${hex}`} onClick={remove}><X size={13} /></IconButton>}
      </span>
    </div>
  );

  return (
    <section className="bl-section bl-section-tight">
      <Head title="Saved in the Builders" hint="Colours you saved while designing. Add any of them to your kit." />
      {inks.length > 0 && <><h3 className="bl-sub">Brand inks</h3><div className="bl-sws">{inks.map((ink, i) => swatch(ink.hex, () => { writeList(KEYS.inks(), inks.filter((_, j) => j !== i)); bump(); }, ink.reference))}</div></>}
      {pattern.length > 0 && <><h3 className="bl-sub">Pattern colours</h3><div className="bl-sws">{pattern.map(h => swatch(h, () => { writeList(KEYS.patternColours, pattern.filter(x => x !== h)); bump(); }))}</div></>}
      {recent.length > 0 && <><h3 className="bl-sub">Recently used</h3><div className="bl-sws">{recent.map(h => swatch(h))}</div></>}
    </section>
  );
}

/* ---------- Uploaded fonts (shown under the Type tab) ---------- */
export function UploadedFontsSection() {
  const [version, bump] = useRefresh(['ceriga-font-library-change']);
  const fonts = useMemo(() => workspaceFonts(), [version]); // eslint-disable-line react-hooks/exhaustive-deps
  const favourites = useMemo(() => readList<string>(KEYS.fontFavourites).filter(f => typeof f === 'string'), [version]);
  if (!fonts.length && !favourites.length) return null;
  return (
    <section className="bl-section bl-section-tight">
      <Head title="Fonts from the Builders" hint="Fonts you uploaded and fonts you starred in the font picker." />
      {fonts.length > 0 && <>
        <h3 className="bl-sub">Uploaded</h3>
        <div className="bl-list">
          {fonts.map(f => (
            <div key={f.id} className="bl-row">
              <span className="bl-ts-sample" style={{ fontFamily: f.family, fontWeight: f.weight, fontStyle: f.italic ? 'italic' : 'normal' }}>Aa</span>
              <span className="bl-row-t"><b>{f.displayFamily}</b><small>{f.style}{f.embeddingRestricted ? ' · check licence' : ''}</small></span>
              <span className="bl-row-r"><IconButton tone="danger" label={`Remove ${f.displayFamily}`} onClick={() => { void removeWorkspaceFont(f.id).then(bump); }}><Trash2 size={13} /></IconButton></span>
            </div>
          ))}
        </div>
      </>}
      {favourites.length > 0 && <>
        <h3 className="bl-sub">Starred</h3>
        <div className="bl-chips">
          {favourites.map(name => (
            <span key={name} className="bl-chip" style={{ fontFamily: name }}>
              {name}
              <button type="button" aria-label={`Unstar ${name}`} onClick={() => { writeList(KEYS.fontFavourites, favourites.filter(x => x !== name)); bump(); }}><X size={11} /></button>
            </span>
          ))}
        </div>
      </>}
    </section>
  );
}

export default function BrandLibrary({ section, onAddToKit, kitHexes = [] }: { section: LibrarySection; onAddToKit?: (hex: string) => void; kitHexes?: string[] }) {
  switch (section) {
    case 'colourways': return <ColourwaysSection />;
    case 'text-styles': return <TextStylesSection />;
    case 'brushes': return <BrushesSection />;
    case 'uploads': return <UploadsSection />;
    case 'saved-colours': return <SavedColoursSection onAddToKit={onAddToKit ?? (() => {})} kitHexes={kitHexes} />;
    case 'uploaded-fonts': return <UploadedFontsSection />;
    default: return null;
  }
}
