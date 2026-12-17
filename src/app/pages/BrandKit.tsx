import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ILLUSTRATOR_ACCEPT } from '../lib/illustrator';
import { Link, useSearchParams } from 'react-router';
import { AlertTriangle, ArrowRight, Check, ChevronRight, Download, FileText, GripVertical, ImagePlus, Info, Library as LibraryIcon, Pencil, Plus, Replace, Sparkles, Trash2, Upload, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import { listAssetProjects, listLocalAssetProjects, saveAssetProject, createAssetProjectId, type AssetProject } from '../lib/assetLibrary';
import { colourItem, confirmedReference, itemsOf, newBrand, newItem, useBrandKit, type BrandItem, type BrandKit as Kit, type BrandProfile, type BrandStamp } from '../lib/brandKit';
import { contrast, extractPalette, hexToRgb, isHex, readableOn } from '../lib/colourMath';
import { fontInfo, loadFontWeight, weightName } from '../lib/fontCatalog';
import { setFontWorkspace } from '../lib/workspaceFonts';
import { downloadBrandSheet, SHEET_SECTIONS, type SheetSection } from '../lib/brandSheet';
import { useProjects } from '../hooks/useProjects';
import { getProject } from '../lib/projectsDb';
import { getLocalProject } from '../lib/localProjects';
import { isSupabaseConfigured } from '../lib/supabaseClient';
import { screenColourName } from '../data/colourReferences';
import { ColourPicker } from '../components/brand/ColourPicker';
import { FontBrowser } from '../components/brand/FontBrowser';
import { Drawer, Pop, Seg, useIsPhone } from '../components/brand/Overlay';
import { UseInProject } from '../components/brand/UseInProject';
import type { GarmentLabel } from '../data/garmentLabels';
import type { PackagingState } from '../data/packaging';
import '../../styles/brand.css';
import { friendlyError } from '../lib/friendlyError';

const LabelThumbs = lazy(() => import('../components/brand/LabelThumbs'));
const BrandLibrary = lazy(() => import('../components/brand/BrandLibrary'));

const LOGO_ROLES = [['primary', 'Primary'], ['secondary', 'Secondary'], ['wordmark', 'Wordmark'], ['mark', 'Mark']] as const;
const COLOUR_ROLES = [['primary', 'Primary'], ['secondary', 'Secondary'], ['accent', 'Accent'], ['neutral', 'Neutral']] as const;
const TYPE_ROLES = [['display', 'Display'], ['body', 'Body'], ['label', 'Label']] as const;
type Ground = 'checker' | 'light' | 'dark' | 'brand' | 'garment';
const TABS = [['overview', 'Overview'], ['logos', 'Logos'], ['colours', 'Colours'], ['type', 'Type'], ['artwork', 'Artwork'], ['labels', 'Labels'], ['packaging', 'Packaging'], ['company', 'Company'], ['colourways', 'Colourways'], ['text-styles', 'Text styles'], ['brushes', 'Brushes'], ['uploads', 'Uploads']] as const;
type Tab = (typeof TABS)[number][0];
const nameOf = (list: readonly (readonly [string, string])[], id?: string) => list.find(([v]) => v === id)?.[1] ?? '';
const TYPE_DEFAULTS: Record<string, { size: number; weight: number; tracking: number; upper: boolean; sample: (k: Kit) => string }> = {
  display: { size: 40, weight: 500, tracking: -10, upper: false, sample: (k) => k.profile.description || k.name },
  body: { size: 15, weight: 400, tracking: 0, upper: false, sample: () => 'Every piece is cut, sewn and finished with care, then checked before it ships.' },
  label: { size: 11, weight: 600, tracking: 140, upper: true, sample: () => '100% organic cotton · Machine wash 30°' },
};
const PLACEHOLDER = newBrand('My brand');

/* ---------------- Data helpers ---------------- */

function useAssets(userId: string | null, ready: boolean) {
  const [assets, setAssets] = useState<AssetProject[] | null>(null);
  useEffect(() => {
    if (!ready) return;
    void listAssetProjects(userId).then(setAssets).catch(async () => { try { setAssets(await listLocalAssetProjects(userId)); } catch { setAssets([]); } });
  }, [userId, ready]);
  return { assets, setAssets };
}

/** An uploaded image becomes a normal Asset Library item; the kit only points at it. */
async function imageToAsset(file: File, userId: string | null): Promise<AssetProject> {
  if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type)) throw new Error('Choose a PNG, JPG, WebP or SVG image.');
  if (file.size > 8 * 1024 * 1024) throw new Error('This image is larger than 8 MB.');
  const src = await new Promise<string>((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => reject(r.error); r.readAsDataURL(file); });
  const img = new Image(); img.src = src; await img.decode();
  const scale = Math.min(1, 1200 / Math.max(img.naturalWidth || 600, img.naturalHeight || 600));
  const width = Math.round((img.naturalWidth || 600) * scale), height = Math.round((img.naturalHeight || 600) * scale);
  const t = new Date().toISOString();
  const asset: AssetProject = {
    id: createAssetProjectId(), name: file.name.replace(/\.[a-z0-9]+$/i, ''), width, height, preview: src, createdAt: t, updatedAt: t,
    elements: [{ id: crypto.randomUUID(), type: 'image', content: src, layerName: file.name, x: width / 2, y: height / 2, width, height, rotation: 0, aspectLocked: true, imagePixels: { width: img.naturalWidth, height: img.naturalHeight } } as AssetProject['elements'][number]],
  };
  return saveAssetProject(asset, userId);
}

async function hasTransparency(src: string): Promise<boolean> {
  try {
    const img = new Image(); img.crossOrigin = 'anonymous'; img.src = src; await img.decode();
    const c = document.createElement('canvas'); c.width = 48; c.height = 48;
    const ctx = c.getContext('2d')!; ctx.drawImage(img, 0, 0, 48, 48);
    const d = ctx.getImageData(0, 0, 48, 48).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
    return false;
  } catch { return false; }
}

async function loadProjectState(id: string): Promise<Record<string, unknown> | null> {
  try {
    if (!isSupabaseConfigured || id.startsWith('local-')) return ((await getLocalProject<Record<string, unknown>>(id))?.state as Record<string, unknown>) ?? null;
    return (await getProject(id))?.state ?? null;
  } catch { return null; }
}

/** Saved label sets and packaging the kit points at, loaded for previews and the Brand sheet. */
function useLinkedProjects(items: BrandItem[]) {
  const [states, setStates] = useState<Map<string, Record<string, unknown> | null>>(new Map());
  const ids = items.map((i) => i.data.projectId).filter(Boolean).join(',');
  useEffect(() => {
    let cancelled = false;
    const list = ids ? ids.split(',') : [];
    void Promise.all(list.map(async (id) => [id, await loadProjectState(id)] as const)).then((rows) => { if (!cancelled) setStates(new Map(rows)); });
    return () => { cancelled = true; };
  }, [ids]);
  return states;
}

const groundStyle = (g: Ground, brand: string) => (g === 'light' ? '#F4F3F0' : g === 'dark' ? '#1B1C1E' : g === 'brand' ? brand : undefined);

/* ---------------- Small pieces ---------------- */

function Art({ src, alt = '', className = 'bk-img' }: { src?: string; alt?: string; className?: string }) {
  return src ? <img className={className} src={src} alt={alt} draggable={false} /> : <span className="bk-img-missing">Not in your library</span>;
}

/** The Builder's own t-shirt in the brand colour (drawn sharp once per colour); a simple flat shows while it draws. */
function Tee({ fill, children }: { fill: string; children: ReactNode }) {
  const [picture, setPicture] = useState<{ hex: string; src: string } | null>(null);
  useEffect(() => {
    let live = true;
    void import('../lib/plainGarment').then(({ plainGarmentPicture }) => plainGarmentPicture('ts-001', fill)).then((src) => { if (live && src) setPicture({ hex: fill, src }); });
    return () => { live = false; };
  }, [fill]);
  if (picture?.hex === fill) {
    return (
      <span className="bk-tee" data-real="">
        <img src={picture.src} alt="" draggable={false} />
        <span className="bk-tee-print">{children}</span>
      </span>
    );
  }
  return (
    <span className="bk-tee">
      <svg viewBox="0 0 120 120" aria-hidden="true"><g stroke="rgba(0,0,0,.16)" strokeWidth=".8" strokeLinejoin="round"><path d="M47 14 Q60 19 73 14 L92 20 L112 42 L101 53 L90 43 L90 104 Q60 107 30 104 L30 43 L19 53 L8 42 L28 20 Z" fill={fill} /><path d="M47 14 Q60 31 73 14 Q60 19 47 14 Z" fill={fill} /><path d="M50 15.5 Q60 27 70 15.5 M30 43 Q31 32 28 20 M90 43 Q89 32 92 20" fill="none" /></g></svg>
      <span className="bk-tee-print">{children}</span>
    </span>
  );
}

function TileHead({ title, count, children, dark }: { title: string; count?: ReactNode; children?: ReactNode; dark?: boolean }) {
  return (
    <div className="bk-th" data-dark={dark || undefined}>
      <h2>{title}{count != null && count !== 0 && <small>{count}</small>}</h2>
      <span className="bk-th-r">{children}</span>
    </div>
  );
}

function Slot({ icon, title, text, children, span }: { icon: ReactNode; title: string; text: string; children: ReactNode; span?: number }) {
  return (
    <div className="bk-slot" style={span ? { gridColumn: `span ${span}` } : undefined}>
      <span className="bk-slot-ic" aria-hidden="true">{icon}</span>
      <b>{title}</b><p>{text}</p>
      <div className="bk-slot-acts">{children}</div>
    </div>
  );
}

/* ---------------- Logo: add popover + drawer ---------------- */

function AddAsset({ label, assets, userId, onAdd, onUploaded, kind, trigger }: {
  label: string; assets: AssetProject[] | null; userId: string | null; onAdd: (a: AssetProject) => void; onUploaded: (a: AssetProject) => void; kind: 'logo' | 'artwork'; trigger: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'menu' | 'library'>('menu');
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const upload = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try { const a = await imageToAsset(file, userId); onUploaded(a); onAdd(a); setOpen(false); }
    catch (error) { toast.error(friendlyError(error, 'That image could not be added.')); }
    finally { setBusy(false); }
  };
  const list = (assets ?? []).filter((a) => a.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Pop label={label} open={open} onOpenChange={(o) => { setOpen(o); if (o) setMode('menu'); }} width={mode === 'library' ? 420 : 300} align="end" trigger={trigger}>
      {mode === 'menu' ? (
        <div className="bk-addmenu">
          <label className="bk-menu-item">
            <input type="file" accept={`image/png,image/jpeg,image/webp,image/svg+xml,${ILLUSTRATOR_ACCEPT}`} className="sr-only" disabled={busy} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
            <Upload size={15} /><span><b>{busy ? 'Adding…' : 'Upload'}</b><small>SVG or transparent PNG works best</small></span>
          </label>
          <button type="button" className="bk-menu-item" onClick={() => setMode('library')}><LibraryIcon size={15} /><span><b>From Asset Library</b><small>{assets === null ? 'Loading…' : `${assets.length} saved`}</small></span><ChevronRight size={14} /></button>
          <Link className="bk-menu-item" to="/create/new/artwork" onClick={() => setOpen(false)}><Wand2 size={15} /><span><b>Create in Artwork Studio</b><small>Then pin it here from the Asset Library</small></span></Link>
        </div>
      ) : (
        <div className="bk-lib">
          <div className="bk-lib-top"><button type="button" className="bx-btn bx-btn-line" onClick={() => setMode('menu')}>Back</button><input className="bx-input" placeholder="Search assets" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search assets" /></div>
          {list.length === 0 ? <p className="bx-muted">{assets?.length ? 'Nothing matches.' : 'Your Asset Library is empty.'}</p> : (
            <div className="bk-lib-grid">
              {list.map((a) => <button key={a.id} type="button" onClick={() => { onAdd(a); setOpen(false); }}><span className="bx-checker"><Art src={a.preview} /></span><small>{a.name}</small></button>)}
            </div>
          )}
          <p className="bx-fine">{kind === 'logo' ? 'The logo stays in your Asset Library. The kit points at it, so edits show up everywhere.' : 'Pinned artwork stays in your Asset Library.'}</p>
        </div>
      )}
    </Pop>
  );
}

function LogoDrawer({ kit, item, assets, userId, primaryHex, usage, onClose, patch, remove, onUploaded }: {
  kit: Kit; item: BrandItem; assets: AssetProject[] | null; userId: string | null; primaryHex: string; usage: number;
  onClose: () => void; patch: (p: Partial<BrandItem>) => void; remove: () => void; onUploaded: (a: AssetProject) => void;
}) {
  const asset = assets?.find((a) => a.id === item.assetId);
  const reversed = assets?.find((a) => a.id === item.data.reversedAssetId);
  const [ground, setGround] = useState<Ground>((item.data.ground as Ground) ?? 'checker');
  const [info, setInfo] = useState<{ transparent: boolean; ink: string | null } | null>(null);
  const [name, setName] = useState(item.name);
  useEffect(() => setName(item.name), [item.name]);
  useEffect(() => {
    let off = false;
    if (!asset?.preview) { setInfo(null); return; }
    void Promise.all([hasTransparency(asset.preview), extractPalette(asset.preview, 2).catch(() => [])]).then(([transparent, pal]) => { if (!off) setInfo({ transparent, ink: pal[0]?.hex ?? null }); });
    return () => { off = true; };
  }, [asset?.preview]);
  const bg = ground === 'garment' ? primaryHex : groundStyle(ground, primaryHex);
  const shown = (ground === 'dark' || ground === 'brand' || ground === 'garment') && reversed ? reversed : asset;
  const low = !reversed && info?.ink && bg && contrast(info.ink, bg) < 1.6;
  const replaceFile = async (file?: File) => { if (!file) return; try { const a = await imageToAsset(file, userId); onUploaded(a); patch({ assetId: a.id, name: item.name || a.name }); toast.success('Logo replaced. The old file stays in your Asset Library.'); } catch (e) { toast.error(friendlyError(e, 'This image can’t be used here. Upload a PNG, JPG or SVG.')); } };
  return (
    <Drawer open onOpenChange={(o) => { if (!o) onClose(); }} title={item.name || 'Logo'} sub={`${nameOf(LOGO_ROLES, item.role) || 'Logo'} · version ${item.version} · saved automatically`}
      footer={<><button type="button" className="bx-btn bx-btn-line bx-btn-danger" onClick={() => { remove(); onClose(); }}><Trash2 size={13} /> Remove from kit</button><span className="bx-grow" /><button type="button" className="bx-btn bx-btn-dark" onClick={onClose}>Done</button></>}>
      <div className={ground === 'checker' ? 'bk-ld-stage bx-checker' : 'bk-ld-stage'} style={ground === 'garment' ? { background: '#ECEAE5' } : ground !== 'checker' ? { background: bg } : undefined}>
        {ground === 'garment' ? <Tee fill={primaryHex}><Art src={shown?.preview} alt={item.name} /></Tee> : <Art src={shown?.preview} alt={item.name} />}
      </div>
      <div className="bk-ld-grounds">
        <Seg<Ground> label="Preview background" size="sm" value={ground} onChange={(g) => { setGround(g); if (g !== 'garment') patch({ data: { ground: g } }); }} options={[['checker', 'Clear'], ['light', 'Light'], ['dark', 'Dark'], ['brand', 'Brand'], ['garment', 'Garment']] as const} />
      </div>
      {low && <p className="bk-warn"><AlertTriangle size={13} /> Low contrast on this background. Add a reversed version below for dark grounds.</p>}
      <p className="bk-ld-facts">{asset ? <>{asset.width} × {asset.height}px · {info ? (info.transparent ? 'Transparent background' : 'Solid background, so it shows as a box on coloured grounds') : 'Checking…'}</> : 'This file is no longer in your Asset Library.'}</p>

      <label className="bx-field"><span>Name</span><input className="bx-input" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name !== item.name && patch({ name: name.trim() })} /></label>
      <div className="bx-field"><span>Role</span><Seg label="Logo role" value={(item.role ?? 'secondary') as (typeof LOGO_ROLES)[number][0]} onChange={(r) => patch({ role: r })} options={LOGO_ROLES} /></div>

      <p className="bx-label">Versions</p>
      <div className="bk-versions">
        <div className="bk-version"><span className="bx-checker"><Art src={asset?.preview} /></span><b>Positive</b><small>For light grounds</small></div>
        <div className="bk-version"><span style={{ background: '#1B1C1E' }}>{reversed ? <Art src={reversed.preview} /> : <Plus size={16} color="#fff" />}</span><b>Reversed</b>
          <select className="bk-version-pick" value={item.data.reversedAssetId ?? ''} onChange={(e) => patch({ data: { reversedAssetId: e.target.value || undefined } })} aria-label="Reversed version">
            <option value="">{reversed ? 'Remove' : 'Choose from library…'}</option>
            {(assets ?? []).filter((a) => a.id !== item.assetId).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </div>
      </div>

      <p className="bx-label">Actions</p>
      <div className="bk-actions">
        {item.assetId && <Link className="bk-act" to={`/artwork/${encodeURIComponent(item.assetId)}`}><Pencil size={14} /> Edit in Artwork Studio</Link>}
        {asset?.preview && <a className="bk-act" href={asset.preview} download={`${(item.name || 'logo').replace(/[^\w-]+/g, '-')}.png`}><Download size={14} /> Download</a>}
        <label className="bk-act"><input type="file" accept={`image/png,image/jpeg,image/webp,image/svg+xml,${ILLUSTRATOR_ACCEPT}`} className="sr-only" onChange={(e) => { void replaceFile(e.target.files?.[0]); e.target.value = ''; }} /><Replace size={14} /> Replace file</label>
      </div>
      <p className="bk-usage">{usage ? `Applied to ${usage} ${usage === 1 ? 'project' : 'projects'}. Each keeps its copy until you apply again.` : `Not applied to a project yet. ${kit.name} logos show first in the Builder’s saved assets.`}</p>
    </Drawer>
  );
}

/* ---------------- Colour popover ---------------- */

function ColourEditor({ item, logos, onSave, onImport, onRemove, onDone }: {
  item?: BrandItem; logos: { name: string; src: string }[]; onSave: (patch: Partial<BrandItem>) => void; onImport: (hexes: string[]) => void; onRemove?: () => void; onDone: () => void;
}) {
  const [hex, setHex] = useState(item?.data.hex ?? '#1F3A2E');
  const [name, setName] = useState(item?.name ?? '');
  const [role, setRole] = useState<(typeof COLOUR_ROLES)[number][0]>((item?.role as (typeof COLOUR_ROLES)[number][0]) ?? 'primary');
  const [reference, setReference] = useState(item?.data.reference ?? '');
  const [confirmed, setConfirmed] = useState(Boolean(item?.data.confirmed));
  const [showRef, setShowRef] = useState(Boolean(item?.data.reference));
  const suggestion = screenColourName(hex);
  const save = () => {
    if (!isHex(hex)) return;
    onSave({ name: name.trim() || suggestion || '', role, data: { hex: hex.toUpperCase(), reference: reference.trim() || undefined, confirmed: Boolean(reference.trim()) && confirmed, referenceApprox: undefined } });
    onDone();
  };
  return (
    <div className="bk-ce">
      <ColourPicker value={hex} onChange={setHex} onImport={(h) => { onImport(h); onDone(); }} imageSources={logos} showBrand={false} />
      <div className="bk-ce-row">
        <span className="bk-ce-sw" style={{ background: hex }} />
        <input className="bx-input" value={name} onChange={(e) => setName(e.target.value)} placeholder={suggestion || 'Name, e.g. Forest'} aria-label="Colour name" />
      </div>
      <div className="bx-field"><span>Role</span><Seg<(typeof COLOUR_ROLES)[number][0]> label="Colour role" size="sm" value={role} onChange={setRole} options={COLOUR_ROLES} /></div>
      {!showRef ? (
        <button type="button" className="bk-ref-add" onClick={() => setShowRef(true)}><Plus size={13} /> Add production reference <span>Pantone or TCX</span></button>
      ) : <div className="bk-ref">
        <p className="bk-ref-h">Production reference</p>
        <input className="bx-input" value={reference} onChange={(e) => { setReference(e.target.value); if (!e.target.value.trim()) setConfirmed(false); }} placeholder="e.g. 19-5918 TCX, from your swatch book" aria-label="Production reference" />
        <label className="bx-check"><input type="checkbox" checked={confirmed} disabled={!reference.trim()} onChange={(e) => setConfirmed(e.target.checked)} /> Confirmed against a physical swatch</label>
        <p className="bk-ref-note" data-ok={(reference.trim() && confirmed) || undefined}>{reference.trim() && confirmed ? <><Check size={12} /> Used as the production spec on tech packs.</> : reference.trim() ? 'Saved as a note. It becomes a spec once confirmed.' : 'Ceriga doesn’t guess Pantone or TCX codes. Screens and fabric differ, so use the code from your own swatch.'}</p>
      </div>}
      <div className="bk-ce-foot">
        {onRemove && <button type="button" className="bx-btn bx-btn-line bx-btn-danger" onClick={() => { onRemove(); onDone(); }}>Remove</button>}
        <span className="bx-grow" />
        <button type="button" className="bx-btn bx-btn-dark" disabled={!isHex(hex)} onClick={save}>{item ? 'Save' : 'Add colour'}</button>
      </div>
    </div>
  );
}

function ColourPop({ item, trigger, logos, onSave, onImport, onRemove }: { item?: BrandItem; trigger: ReactNode; logos: { name: string; src: string }[]; onSave: (p: Partial<BrandItem>) => void; onImport: (h: string[]) => void; onRemove?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Pop label={item ? `Edit ${item.name || item.data.hex}` : 'Add a colour'} open={open} onOpenChange={setOpen} width={330} trigger={trigger}>
      {open && <ColourEditor item={item} logos={logos} onSave={onSave} onImport={onImport} onRemove={onRemove} onDone={() => setOpen(false)} />}
    </Pop>
  );
}

function RefChip({ item }: { item: BrandItem }) {
  const ref = confirmedReference(item);
  if (ref) return <span className="bk-ref-chip" data-ok><i />{ref}</span>;
  if (item.data.reference) return <span className="bk-ref-chip" title="Not yet confirmed against a physical swatch"><i />{item.data.reference} · unconfirmed</span>;
  return <span className="bk-ref-chip" title="No production reference yet"><i />Screen only</span>;
}

/* ---------------- Type drawer ---------------- */

function TypeDrawer({ kit, item, role, onClose, onSave }: { kit: Kit; item?: BrandItem; role: string; onClose: () => void; onSave: (fields: Partial<BrandItem>) => void }) {
  const phone = useIsPhone();
  const d = TYPE_DEFAULTS[role] ?? TYPE_DEFAULTS.body;
  const [family, setFamily] = useState(item?.data.family ?? 'Inter');
  const [weight, setWeight] = useState(item?.data.weight ?? d.weight);
  const [size, setSize] = useState(item?.data.size ?? d.size);
  const [tracking, setTracking] = useState(item?.data.tracking ?? d.tracking);
  const [upper, setUpper] = useState(item?.data.upper ?? d.upper);
  const kitFamilies = itemsOf(kit, 'font').map((f) => f.data.family).filter(Boolean) as string[];
  return (
    <Drawer open onOpenChange={(o) => { if (!o) onClose(); }} width={820} full={phone} title={`${nameOf(TYPE_ROLES, role)} type`} sub="Pick a font, then set the style. Builders offer it first in their font pickers."
      footer={
        <div className="bk-td-foot">
          <span className="bk-td-current" style={{ fontFamily: `'${family}', Inter, sans-serif`, fontWeight: weight, letterSpacing: `${tracking / 1000}em`, textTransform: upper ? 'uppercase' : 'none' }}>{family}</span>
          <label className="bk-td-num"><span>Size</span><input type="number" min={6} max={120} value={size} onChange={(e) => setSize(Number(e.target.value) || d.size)} /></label>
          <label className="bk-td-num"><span>Tracking</span><input type="number" min={-100} max={400} step={10} value={tracking} onChange={(e) => setTracking(Number(e.target.value) || 0)} /></label>
          <label className="bx-check"><input type="checkbox" checked={upper} onChange={(e) => setUpper(e.target.checked)} /> Caps</label>
          <span className="bx-grow" />
          <button type="button" className="bx-btn bx-btn-dark" onClick={() => { onSave({ name: family, role, data: { family, weight, size, tracking, upper, weights: undefined } }); onClose(); }}>Use for {nameOf(TYPE_ROLES, role)}</button>
        </div>
      }>
      <FontBrowser value={family} weight={weight} onChange={(f, w) => { setFamily(f); setWeight(w); }} kitFamilies={kitFamilies} sample={d.sample(kit)} />
    </Drawer>
  );
}

/* ---------------- Brand sheet ---------------- */

function SheetButton({ kit, previews, projectLines }: { kit: Kit; previews: Map<string, string>; projectLines: Map<string, string[]> }) {
  const [open, setOpen] = useState(false);
  const has: Record<SheetSection, boolean> = {
    logos: itemsOf(kit, 'logo').length > 0, colours: itemsOf(kit, 'colour').length > 0, type: itemsOf(kit, 'font').length > 0,
    artwork: itemsOf(kit, 'graphic').length + itemsOf(kit, 'pattern').length > 0, labels: itemsOf(kit, 'label').length > 0,
    packaging: itemsOf(kit, 'packaging').length > 0, company: Boolean(kit.profile.company || kit.profile.address),
  };
  const available = SHEET_SECTIONS.filter(([s]) => has[s]);
  const [chosen, setChosen] = useState<Set<SheetSection>>(new Set(SHEET_SECTIONS.map(([s]) => s)));
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try { await downloadBrandSheet({ kit, sections: available.map(([s]) => s).filter((s) => chosen.has(s)), previews, projectLines }); toast.success('Brand sheet downloaded.'); setOpen(false); }
    catch { toast.error('The brand sheet could not be made. Try again.'); }
    finally { setBusy(false); }
  };
  return (
    <Pop label="Brand sheet" open={open} onOpenChange={setOpen} width={300} align="end" trigger={<button type="button" className="cx-btn cx-btn-line"><FileText size={14} /> Brand sheet</button>}>
      <p className="bk-pop-h">Brand sheet (PDF)</p>
      <p className="bx-muted" style={{ marginTop: 0 }}>An A4 identity document for factories, agencies and your team.</p>
      {available.length === 0 ? <p className="bx-muted">Add logos, colours or type first.</p> : (
        <div className="bk-sheet-opts">
          {available.map(([s, label]) => <label key={s} className="bx-check"><input type="checkbox" checked={chosen.has(s)} onChange={(e) => { const n = new Set(chosen); if (e.target.checked) n.add(s); else n.delete(s); setChosen(n); }} /> {label}</label>)}
        </div>
      )}
      <button type="button" className="bx-btn bx-btn-dark bk-full" disabled={busy || !available.some(([s]) => chosen.has(s))} onClick={() => void go()}><Download size={14} /> {busy ? 'Making PDF…' : 'Download PDF'}</button>
    </Pop>
  );
}

/* ---------------- Company ---------------- */

function CompanyFields({ profile, onSave }: { profile: BrandProfile; onSave: (p: BrandProfile) => void }) {
  const [p, setP] = useState(profile);
  useEffect(() => setP(profile), [profile]);
  const field = (key: keyof BrandProfile, label: string, hint?: string, area?: boolean) => (
    <label className="bk-cf">
      <span>{label}{hint && <small>{hint}</small>}</span>
      {area ? <textarea rows={2} value={p[key] ?? ''} onChange={(e) => setP({ ...p, [key]: e.target.value })} onBlur={() => onSave(p)} placeholder="Add" />
        : <input value={p[key] ?? ''} onChange={(e) => setP({ ...p, [key]: e.target.value })} onBlur={() => onSave(p)} placeholder="Add" />}
    </label>
  );
  return (
    <div className="bk-company">
      {field('company', 'Legal name')}
      {field('address', 'Registered address', undefined, true)}
      {field('website', 'Website')}
      {field('rn', 'RN number', 'US')}
      {field('ca', 'CA number', 'Canada')}
    </div>
  );
}

function PerProductNote() {
  return <p className="bk-note"><Info size={14} /><span><b>Set per product, never here:</b> country of manufacture, fibre content and care. They change with each garment, so the Labels step asks for them and checks them before you order.</span></p>;
}

/* ---------------- Page ---------------- */

export function BrandKit() {
  const { kit, update, addItem, patchItem, removeItem, moveItem, userId, authReady,syncStatus,syncError,retrySync } = useBrandKit();
  const { assets, setAssets } = useAssets(userId, authReady);
  const { projects } = useProjects({ designs: true });
  const phone = useIsPhone();
  const [params, setParams] = useSearchParams();
  const tab = (TABS.find(([t]) => t === params.get('tab'))?.[0] ?? 'overview') as Tab;
  const setTab = (t: Tab) => setParams((prev) => { const n = new URLSearchParams(prev); if (t === 'overview') n.delete('tab'); else n.set('tab', t); return n; });
  const [logoOpen, setLogoOpen] = useState<string | null>(null);
  const [focusLogo, setFocusLogo] = useState<string | null>(null);
  const [groundPick, setGround] = useState<Ground | null>(null);
  const [typeOpen, setTypeOpen] = useState<{ role: string; item?: BrandItem } | null>(null);
  const [useOpen, setUseOpen] = useState(false);
  const [drag, setDrag] = useState<string | null>(null);
  useEffect(() => { if (authReady) void setFontWorkspace(userId).catch(() => {}); }, [userId, authReady]);

  const k = kit ?? PLACEHOLDER;
  const assetById = useMemo(() => new Map((assets ?? []).map((a) => [a.id, a])), [assets]);
  const logos = itemsOf(kit, 'logo').sort((a, b) => (a.role === 'primary' ? -1 : b.role === 'primary' ? 1 : a.sort - b.sort));
  const colours = itemsOf(kit, 'colour');
  const fonts = itemsOf(kit, 'font');
  const art = [...itemsOf(kit, 'graphic'), ...itemsOf(kit, 'pattern')].sort((a, b) => a.sort - b.sort);
  const labelSets = itemsOf(kit, 'label');
  const packs = itemsOf(kit, 'packaging');
  const linked = useLinkedProjects([...labelSets, ...packs]);
  const primaryHex = colours.find((c) => c.role === 'primary')?.data.hex ?? colours[0]?.data.hex ?? '#1F1F1D';
  const mainLogo = logos.find((l) => l.id === focusLogo) ?? logos[0];
  const markAsset = (logos.find((l) => l.role === 'mark') ?? logos[0])?.assetId;
  const logoSources = logos.map((l) => ({ name: l.name || 'Logo', src: assetById.get(l.assetId ?? '')?.preview ?? '' })).filter((s) => s.src);
  const fontKey = fonts.map((f) => `${f.data.family}:${f.data.weight}`).join('|');
  useEffect(() => { fonts.forEach((f) => f.data.family && void loadFontWeight(f.data.family, f.data.weight ?? 400)); }, [fontKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const usageOf = (id: string) => projects.filter((p) => (p.state as { brand?: BrandStamp })?.brand?.items?.some((i) => i.id === id)).length;
  const previews = useMemo(() => new Map((assets ?? []).map((a) => [a.id, a.preview])), [assets]);
  const projectLines = useMemo(() => new Map([...linked.entries()].map(([id, st]) => {
    const labels = (st?.garmentLabels as GarmentLabel[] | undefined) ?? [];
    const pk = st?.packagingDesign as PackagingState | undefined;
    const design = pk?.designs?.[pk.active];
    const lines = labels.length ? labels.map((l) => `${l.name || l.category} · ${l.widthMm} × ${l.heightMm} mm`) : design ? [`${design.category} · ${design.dimensions.width} × ${design.dimensions.height} × ${design.dimensions.depth} mm · ${design.material}`] : [];
    return [id, lines] as const;
  })), [linked]);

  const addLogo = (a: AssetProject) => {
    if (kit?.items.some((i) => i.kind === 'logo' && i.assetId === a.id)) { toast('That logo is already in your kit.'); return; }
    const role = logos.some((l) => l.role === 'primary') ? 'secondary' : 'primary';
    const item = newItem('logo', { assetId: a.id, role, name: a.name, data: { ground: 'checker' } });
    addItem(item);
    setLogoOpen(item.id);
  };
  const addArt = (a: AssetProject) => {
    if (kit?.items.some((i) => (i.kind === 'graphic' || i.kind === 'pattern') && i.assetId === a.id)) { toast('Already in your kit.'); return; }
    addItem(newItem('graphic', { assetId: a.id, role: 'graphic', name: a.name }));
  };
  const onUploaded = (a: AssetProject) => setAssets((list) => [a, ...(list ?? [])]);
  const patchLogo = (item: BrandItem, p: Partial<BrandItem>) => {
    if (p.role === 'primary') logos.filter((l) => l.role === 'primary' && l.id !== item.id).forEach((l) => patchItem(l.id, { role: 'secondary' }));
    patchItem(item.id, p);
  };
  const addColour = (p: Partial<BrandItem>) => addItem(colourItem(p.data?.hex ?? '#000000', { ...p, role: p.role ?? (colours.length ? 'accent' : 'primary') }));
  const importColours = (hexes: string[]) => {
    const have = new Set(colours.map((c) => c.data.hex?.toUpperCase()));
    const fresh = hexes.filter((h) => !have.has(h.toUpperCase()));
    update((x) => ({ ...x, items: [...x.items, ...fresh.map((h, i) => colourItem(h, { role: !colours.length && i === 0 ? 'primary' : colours.length + i < 3 ? 'secondary' : 'accent', name: screenColourName(h) }))] }));
    toast.success(fresh.length ? `${fresh.length} colour${fresh.length > 1 ? 's' : ''} added. Rename them and add references when you have swatches.` : 'Those colours are already in your kit.');
  };
  const suggestFromLogo = async () => {
    const src = logoSources[0]?.src; if (!src) return;
    const pal: { hex: string }[] = await extractPalette(src, 5).catch(() => []);
    if (!pal.length) { toast.error('No solid colours found in your logo.'); return; }
    importColours(pal.map((p) => p.hex));
  };
  const saveType = (item: BrandItem | undefined, fields: Partial<BrandItem>) => { if (item) patchItem(item.id, fields); else addItem(newItem('font', fields)); };

  // Labels and packaging come from saved projects.
  const savedLabels = projects.filter((p) => p.product_id === 'labels');
  const savedPacks = projects.filter((p) => p.product_id === 'packaging' || p.flow_type === 'packaging');
  const pinProject = (kind: 'label' | 'packaging', id: string) => {
    const p = projects.find((x) => x.id === id); if (!p) return;
    if (kit?.items.some((i) => i.kind === kind && i.data.projectId === id)) { toast('Already in your kit.'); return; }
    addItem(newItem(kind, { name: p.name, data: { projectId: id } }));
  };

  const nothing = !logos.length && !colours.length && !fonts.length && !art.length && !labelSets.length && !packs.length;
  const counts: Partial<Record<Tab, number>> = { logos: logos.length, colours: colours.length, type: fonts.length, artwork: art.length, labels: labelSets.length, packaging: packs.length };
  const addTrigger = () => <button type="button" className="bk-add"><Plus size={13} /> Add</button>;
  const colourAdd = (trigger: ReactNode) => <ColourPop logos={logoSources} onSave={addColour} onImport={importColours} trigger={trigger} />;
  const colourEdit = (c: BrandItem, trigger: ReactNode) => <ColourPop key={c.id} item={c} logos={logoSources} onSave={(p) => patchItem(c.id, p)} onImport={importColours} onRemove={() => removeItem(c.id)} trigger={trigger} />;
  const logoAdd = (trigger: ReactNode) => <AddAsset kind="logo" label="Add a logo" assets={assets} userId={userId} onAdd={addLogo} onUploaded={onUploaded} trigger={trigger} />;
  const artAdd = (trigger: ReactNode) => <AddAsset kind="artwork" label="Add artwork" assets={assets} userId={userId} onAdd={addArt} onUploaded={onUploaded} trigger={trigger} />;

  /* ---------- Header ---------- */
  if(!authReady||(userId&&syncStatus==='loading'&&!kit))return <div className="cx-page bk"><div className="bk-wrap"><p role="status">Loading your account’s brand kit…</p></div></div>;
  if(userId&&syncStatus==='error'&&!kit)return <div className="cx-page bk"><div className="bk-wrap"><p role="alert">Your brand kit could not be loaded. Your saved kit has not been changed.</p><button className="cx-btn cx-btn-line" onClick={retrySync}>Retry sync</button></div></div>;

  const header = (
    <header className="bk-head">
      <span className="bk-mark" style={{ background: markAsset ? '#fff' : kit ? primaryHex : undefined }} data-empty={!kit || undefined} aria-hidden="true">
        {markAsset && assetById.get(markAsset)?.preview ? <Art src={assetById.get(markAsset)?.preview} /> : <b style={{ color: kit ? readableOn(primaryHex) : undefined }}>{kit ? kit.name.charAt(0).toUpperCase() : <Plus size={18} />}</b>}
      </span>
      <div className="bk-head-text">
        <div role={syncStatus==='error'?'alert':'status'} style={{fontSize:12,color:syncStatus==='error'?'#a32924':'#74776e',marginBottom:10}}>{syncStatus==='error'?<>Saved on this device. Cloud sync needs attention. <button type="button" className="cx-btn cx-btn-line" onClick={retrySync}>Retry sync</button><span style={{display:'block'}}>{syncError}</span></>:syncStatus==='loading'?'Loading your account’s brand kit…':syncStatus==='saving'?'Syncing your brand kit…':syncStatus==='saved'?'Synced across devices':'Saved on this device'}</div>
        <InlineText value={kit?.name ?? ''} placeholder="Name your brand" className="bk-name" label="Brand name" onSave={(v) => update((x) => ({ ...x, name: v.trim() || x.name }))} />
        <InlineText value={kit?.profile.description ?? ''} placeholder={kit ? 'Add a one-line description' : 'Your logos, colours, type and labels, ready in every Builder.'} className="bk-desc" label="Description" onSave={(v) => update((x) => ({ ...x, profile: { ...x.profile, description: v.trim() } }))} />
      </div>
      {kit && !nothing && (
        <div className="bk-head-acts">
          <SheetButton kit={kit} previews={previews} projectLines={projectLines} />
          <button type="button" className="cx-btn cx-btn-dark" onClick={() => setUseOpen(true)}>Use in a project</button>
        </div>
      )}
    </header>
  );

  /* ---------- Visual tiles (each falls back to a compact "add" slot, so the board grows as you add) ---------- */
  const ground: Ground = groundPick ?? (mainLogo?.data.ground as Ground | undefined) ?? 'checker';
  const tileDark = ground === 'dark' || (ground === 'brand' && readableOn(primaryHex) === '#FFFFFF');
  const logosTile = (span: number) => mainLogo ? (
    <div className="bk-tile bk-logos" data-ground={ground} data-dark={tileDark || undefined} style={{ gridColumn: `span ${span}`, background: ground === 'checker' ? undefined : ground === 'garment' ? '#ECEAE5' : groundStyle(ground, primaryHex) }}>
      {ground === 'checker' && <span className="bk-logos-bg bx-checker" aria-hidden="true" />}
      <TileHead title="Logos" count={logos.length} dark={tileDark}>
        <Seg<Ground> label="Logo background" size="sm" value={ground} onChange={setGround} options={[['checker', <span key="c" className="bk-gd bx-checker" title="Transparent" />], ['light', <span key="l" className="bk-gd" style={{ background: '#F4F3F0' }} title="Light" />], ['dark', <span key="d" className="bk-gd" style={{ background: '#1B1C1E' }} title="Dark" />], ['brand', <span key="b" className="bk-gd" style={{ background: primaryHex }} title="Brand colour" />], ['garment', <span key="g" className="bk-gd bk-gd-tee" title="On a garment" />]] as const} />
        {logoAdd(addTrigger())}
      </TileHead>
      <button type="button" className="bk-logo-stage" onClick={() => setLogoOpen(mainLogo.id)} aria-label={`Open ${mainLogo.name || 'logo'} details`}>
        {(() => {
          const rev = (ground === 'dark' || ground === 'brand' || ground === 'garment') && mainLogo.data.reversedAssetId ? assetById.get(mainLogo.data.reversedAssetId) : undefined;
          const src = (rev ?? assetById.get(mainLogo.assetId ?? ''))?.preview;
          return ground === 'garment' ? <Tee fill={primaryHex}><Art src={src} alt={mainLogo.name} /></Tee> : <Art src={src} alt={mainLogo.name} className="bk-img bk-logo-img" />;
        })()}
      </button>
      {logos.length > 1 && (
        <div className="bk-logo-strip" role="list" aria-label="All logos">
          {logos.map((l) => (
            <button key={l.id} type="button" role="listitem" className="bk-lthumb bx-checker" aria-pressed={l.id === mainLogo.id} onClick={() => setFocusLogo(l.id)} title={l.name}>
              <Art src={assetById.get(l.assetId ?? '')?.preview} alt={l.name} />
            </button>
          ))}
        </div>
      )}
      <div className="bk-logo-foot"><span className="bk-chip">{nameOf(LOGO_ROLES, mainLogo.role)}</span><span className="bk-trunc">{mainLogo.name}</span><button type="button" className="bk-link" onClick={() => setLogoOpen(mainLogo.id)}>Details</button></div>
    </div>
  ) : (
    <Slot span={span} icon={<ImagePlus size={18} />} title="Logos" text="Upload your logo, or pin one from your Asset Library.">
      {logoAdd(<button type="button" className="bx-btn bx-btn-dark"><Plus size={13} /> Add logo</button>)}
    </Slot>
  );

  const bandCount = phone ? 3 : 4;
  const coloursTile = (span: number) => colours.length ? (
    <div className="bk-tile bk-palette" style={{ gridColumn: `span ${span}` }}>
      <TileHead title="Colours" count={colours.length}>{colourAdd(addTrigger())}</TileHead>
      <div className="bk-bands" data-n={Math.min(colours.length, bandCount)}>
        {colours.slice(0, bandCount).map((c, i) => colourEdit(c,
          <button type="button" className="bk-band" data-big={i === 0 || undefined} style={{ background: c.data.hex, color: readableOn(c.data.hex ?? '#FFFFFF') }}>
            <span className="bk-band-t"><b>{c.name || c.data.hex}</b><span>{[c.name && c.name !== c.data.hex ? c.data.hex : '', i === 0 ? `RGB ${hexToRgb(c.data.hex ?? '#000000').join(' ')}` : ''].filter(Boolean).join(' · ')}</span></span>
            <RefChip item={c} />
          </button>,
        ))}
        {colours.length > bandCount && (
          <div className="bk-chips-row">
            {colours.slice(bandCount, bandCount + 10).map((c) => colourEdit(c, <button type="button" className="bk-chip-sw" style={{ background: c.data.hex }} title={`${c.name || ''} ${c.data.hex}`} aria-label={`Edit ${c.name || c.data.hex}`} />))}
            <button type="button" className="bk-link" onClick={() => setTab('colours')}>All {colours.length}</button>
          </div>
        )}
      </div>
    </div>
  ) : (
    <Slot span={span} icon={<span className="bk-slot-sw"><i /><i /><i /></span>} title="Colours" text={logos.length ? 'Pull a palette from your logo, then confirm each colour.' : 'Pick, paste a HEX, or pull colours from an image.'}>
      {logos.length > 0 && <button type="button" className="bx-btn bx-btn-dark" onClick={() => void suggestFromLogo()}><Sparkles size={13} /> From my logo</button>}
      {colourAdd(<button type="button" className={logos.length ? 'bx-btn bx-btn-line' : 'bx-btn bx-btn-dark'}><Plus size={13} /> Add colour</button>)}
    </Slot>
  );

  const typeTile = (span: number) => fonts.length ? (
    <div className="bk-tile bk-type" style={{ gridColumn: `span ${span}` }}>
      <TileHead title="Typography" count={`${fonts.length} ${fonts.length === 1 ? 'style' : 'styles'}`} />
      {TYPE_ROLES.map(([role, label]) => {
        const f = fonts.find((x) => x.role === role);
        const d = TYPE_DEFAULTS[role];
        if (!f) return <button key={role} type="button" className="bk-trow bk-trow-empty" onClick={() => setTypeOpen({ role })}><span className="bk-role">{label}</span><span>Add a {label.toLowerCase()} style</span><Plus size={14} /></button>;
        return (
          <button key={role} type="button" className="bk-trow" onClick={() => setTypeOpen({ role, item: f })}>
            <span className="bk-role">{label}</span>
            <span className="bk-tsample" style={{ fontFamily: `'${f.data.family}', Inter, sans-serif`, fontWeight: f.data.weight ?? d.weight, fontSize: Math.min(f.data.size ?? d.size, phone ? 28 : 40), letterSpacing: `${(f.data.tracking ?? d.tracking) / 1000}em`, textTransform: f.data.upper ?? d.upper ? 'uppercase' : 'none' }}>{d.sample(k)}</span>
            <span className="bk-spec">{f.data.family} · {weightName(f.data.weight ?? d.weight)} · {f.data.size ?? d.size}{fontInfo(f.data.family) ? '' : ' · font missing'}</span>
          </button>
        );
      })}
    </div>
  ) : (
    <Slot span={span} icon={<span className="bk-slot-aa">Aa</span>} title="Typography" text="Browse fonts or upload your own, then set display, body and label styles.">
      <button type="button" className="bx-btn bx-btn-dark" onClick={() => setTypeOpen({ role: 'display' })}>Choose fonts</button>
    </Slot>
  );

  const artMax = phone ? 6 : art.length > 4 ? 5 : 4;
  const toggleArt = (a: BrandItem) => patchItem(a.id, { kind: a.kind === 'pattern' ? 'graphic' : 'pattern', role: a.kind === 'pattern' ? 'graphic' : 'pattern' });
  const artTile = (span: number) => art.length ? (
    <div className="bk-tile bk-art" style={{ gridColumn: `span ${span}` }}>
      <TileHead title="Artwork" count={art.length}>
        {art.length > artMax && <button type="button" className="bk-add" onClick={() => setTab('artwork')}>View all</button>}
        {artAdd(addTrigger())}
      </TileHead>
      <div className="bk-art-grid" data-n={Math.min(art.length + (art.length > artMax ? 1 : 0), artMax + 1)}>
        {art.slice(0, artMax).map((a) => <ArtCell key={a.id} item={a} asset={assetById.get(a.assetId ?? '')} onToggle={() => toggleArt(a)} onRemove={() => removeItem(a.id)} />)}
        {art.length > artMax && <button type="button" className="bk-art-more" onClick={() => setTab('artwork')}>+{art.length - artMax}<small>View all</small></button>}
      </div>
    </div>
  ) : (
    <Slot span={span} icon={<ImagePlus size={18} />} title="Artwork" text="Prints, patches and repeats you use again and again.">
      {artAdd(<button type="button" className="bx-btn bx-btn-line"><Plus size={13} /> Add artwork</button>)}
    </Slot>
  );

  /* ---------- Physical tiles ---------- */
  const labelsTile = (
    <div className="bk-tile bk-labels">
      <TileHead title="Labels" count={labelSets.length}>
        <ProjectPicker label="Add a label set" list={savedLabels.filter((p) => !labelSets.some((l) => l.data.projectId === p.id))} empty="No label sets yet. Design one and it can be added here." newHref="/create/new/labels" onPick={(id) => pinProject('label', id)} />
      </TileHead>
      {labelSets.length === 0 ? <p className="bk-tile-empty">Save a label set in Labels Studio, then add it here. Builders can copy it into any garment.</p> : labelSets.map((l) => {
        const st = linked.get(l.data.projectId ?? '');
        const labs = (st?.garmentLabels as GarmentLabel[] | undefined) ?? [];
        return (
          <div key={l.id} className="bk-labset">
            <div className="bk-labset-h"><b>{l.name}</b><span>{st === null ? 'Project not found' : st === undefined ? 'Loading…' : `${labs.length} ${labs.length === 1 ? 'label' : 'labels'}`}</span>
              <span className="bk-th-r"><Link className="bk-add" to={`/labels?projectId=${encodeURIComponent(l.data.projectId ?? '')}`}>Edit</Link><button type="button" className="bk-add" onClick={() => removeItem(l.id)} aria-label={`Remove ${l.name} from kit`}><Trash2 size={13} /></button></span></div>
            {labs.length > 0 && <div className="bk-labs"><Suspense fallback={<span className="bx-muted">Loading…</span>}><LabelThumbs labels={labs} max={phone ? 3 : 5} /></Suspense></div>}
          </div>
        );
      })}
    </div>
  );

  const packTile = (
    <div className="bk-tile bk-pack">
      <TileHead title="Packaging" count={packs.length}>
        <ProjectPicker label="Add packaging" list={savedPacks.filter((p) => !packs.some((x) => x.data.projectId === p.id))} empty="No packaging yet. Design some and it can be added here." newHref="/create/new/packaging" onPick={(id) => pinProject('packaging', id)} />
      </TileHead>
      {packs.length === 0 ? <p className="bk-tile-empty">Save a mailer, box or polybag in Packaging, then add it here as a template.</p> : (
        <div className="bk-pack-grid">
          {packs.map((p) => {
            const st = linked.get(p.data.projectId ?? '');
            const pk = st?.packagingDesign as PackagingState | undefined;
            const d = pk?.designs?.[pk.active];
            const bg = d?.exterior && isHex(d.exterior) ? d.exterior : '#ECEAE5';
            return (
              <div key={p.id} className="bk-packcell" style={{ background: bg, color: readableOn(bg) }}>
                <Link className="bk-packcell-open" to={`/packaging?projectId=${encodeURIComponent(p.data.projectId ?? '')}`} aria-label={`Open ${p.name}`} />
                <span className="bk-packcell-t"><b>{p.name}</b><small>{d ? `${d.category} · ${d.dimensions.width} × ${d.dimensions.height} mm` : st === null ? 'Project not found' : 'Loading…'}</small></span>
                <button type="button" className="bk-packcell-x" onClick={() => removeItem(p.id)} aria-label={`Remove ${p.name} from kit`}><Trash2 size={13} /></button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  const companyTile = (
    <div className="bk-tile bk-co">
      <TileHead title="Company details"><span className="bk-th-note">Reused on every label</span></TileHead>
      <CompanyFields profile={k.profile} onSave={(p) => update((x) => ({ ...x, profile: { ...x.profile, ...p } }))} />
      <PerProductNote />
    </div>
  );

  const materialsTile = (
    <div className="bk-tile bk-mat">
      <TileHead title="Materials & trims"><span className="bk-soon">Coming later</span></TileHead>
      <p className="bk-tile-empty">Preferred fabrics and trims, offered first in Materials. Not available yet, so nothing here changes your garments.</p>
    </div>
  );

  /* ---------- Section views (tabs) ---------- */
  const detail = () => {
    switch (tab) {
      case 'logos':
        return (
          <section className="bk-detail">
            <TileHead title="Logos" count={logos.length}>{logoAdd(<button type="button" className="cx-btn cx-btn-dark cx-btn-sm"><Plus size={13} /> Add logo</button>)}</TileHead>
            {logos.length === 0 ? <p className="bx-muted">Add your logo to use it in every Builder.</p> : (
              <div className="bk-dgrid">
                {logos.map((l) => (
                  <button key={l.id} type="button" className="bk-dcard" onClick={() => setLogoOpen(l.id)}>
                    <span className="bk-dcard-art bx-checker"><Art src={assetById.get(l.assetId ?? '')?.preview} alt={l.name} /></span>
                    <span className="bk-dcard-t"><b className="bk-trunc">{l.name || 'Logo'}</b><small>{nameOf(LOGO_ROLES, l.role)}{l.data.reversedAssetId ? ' · reversed version' : ''}</small></span>
                  </button>
                ))}
              </div>
            )}
          </section>
        );
      case 'colours':
        return (
          <section className="bk-detail">
            <TileHead title="Colours" count={colours.length}>{colourAdd(<button type="button" className="cx-btn cx-btn-dark cx-btn-sm"><Plus size={13} /> Add colour</button>)}</TileHead>
            {colours.length === 0 ? <p className="bx-muted">Add your brand colours to find them first in every colour picker.</p> : <>
              <p className="bk-hint">Drag to reorder. Your palette shows in this order in every Builder.</p>
              <ol className="bk-clist">
                {colours.map((c, i) => (
                  <li key={c.id} draggable onDragStart={() => setDrag(c.id)} onDragEnd={() => setDrag(null)} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag && drag !== c.id) moveItem(drag, c.id); setDrag(null); }} data-drag={drag === c.id || undefined}>
                    <GripVertical size={14} className="bk-grip" aria-hidden="true" />
                    <span className="bk-clist-sw" style={{ background: c.data.hex }} />
                    <span className="bk-clist-t"><b>{c.name || c.data.hex}</b><small>{nameOf(COLOUR_ROLES, c.role)} · {c.data.hex} · RGB {hexToRgb(c.data.hex ?? '#000000').join(' ')}</small></span>
                    <RefChip item={c} />
                    <span className="bk-clist-move">
                      <button type="button" disabled={i === 0} aria-label={`Move ${c.name || c.data.hex} up`} onClick={() => moveItem(c.id, colours[i - 1].id)}>↑</button>
                      <button type="button" disabled={i === colours.length - 1} aria-label={`Move ${c.name || c.data.hex} down`} onClick={() => moveItem(c.id, colours[i + 2]?.id ?? null)}>↓</button>
                    </span>
                    {colourEdit(c, <button type="button" className="bx-btn bx-btn-line">Edit</button>)}
                  </li>
                ))}
              </ol>
            </>}
            <Suspense fallback={null}><BrandLibrary section="saved-colours" kitHexes={colours.map((c) => c.data.hex ?? '')} onAddToKit={(hex) => addColour({ name: screenColourName(hex) || '', data: { hex } })} /></Suspense>
          </section>
        );
      case 'type': return <section className="bk-detail bk-grid-1">{typeTile(12)}<Suspense fallback={null}><BrandLibrary section="uploaded-fonts" /></Suspense></section>;
      case 'artwork':
        return (
          <section className="bk-detail">
            <TileHead title="Artwork" count={art.length}>{artAdd(<button type="button" className="cx-btn cx-btn-dark cx-btn-sm"><Plus size={13} /> Add artwork</button>)}</TileHead>
            {art.length === 0 ? <p className="bx-muted">Pin artwork you reuse often, like a crest or slogan.</p> : <div className="bk-art-grid bk-art-all">{art.map((a) => <ArtCell key={a.id} item={a} asset={assetById.get(a.assetId ?? '')} onToggle={() => toggleArt(a)} onRemove={() => removeItem(a.id)} />)}</div>}
          </section>
        );
      case 'labels': return <section className="bk-detail bk-grid-1">{labelsTile}</section>;
      case 'packaging': return <section className="bk-detail bk-grid-1">{packTile}</section>;
      case 'company': return <section className="bk-detail bk-grid-1">{companyTile}</section>;
      case 'colourways': case 'text-styles': case 'brushes': case 'uploads':
        return <section className="bk-detail"><Suspense fallback={null}><BrandLibrary section={tab} /></Suspense></section>;
      default: return null;
    }
  };

  const tabs = (
    <nav className="bk-tabs" aria-label="Brand kit sections">
      {TABS.map(([id, label], i) => (
        <span key={id} className="bk-tabwrap">
          {(i === 1 || i === 5 || i === 8) && <span className="bk-tabsep" aria-hidden="true" />}
          <button type="button" className="bk-tab" aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>{label}{counts[id] ? <small>{counts[id]}</small> : null}</button>
        </span>
      ))}
    </nav>
  );

  const overlays = (
    <>
      {logoOpen && kit && (() => { const it = kit.items.find((i) => i.id === logoOpen); return it ? <LogoDrawer kit={kit} item={it} assets={assets} userId={userId} primaryHex={primaryHex} usage={usageOf(it.id)} onClose={() => setLogoOpen(null)} patch={(p) => patchLogo(it, p)} remove={() => removeItem(it.id)} onUploaded={onUploaded} /> : null; })()}
      {typeOpen && <TypeDrawer kit={k} role={typeOpen.role} item={typeOpen.item} onClose={() => setTypeOpen(null)} onSave={(f) => saveType(typeOpen.item, f)} />}
      {kit && <UseInProject kit={kit} open={useOpen} onOpenChange={setUseOpen} />}
    </>
  );

  /* ---------- Empty: a considered start, no skeleton ---------- */
  if (nothing && tab === 'overview') {
    return (
      <div className="cx-page bk">
        <div className="bk-wrap">
          {header}
          <section className="bk-start" aria-label="Start your brand kit">
            <div className="bk-start-hero">
              <div className="bk-start-copy">
                <span className="bk-over">Fastest start</span>
                <h2>Start from your logo</h2>
                <p>Add your logo. Ceriga checks its background and suggests a palette from its colours, and you confirm each one.</p>
                <div className="bk-start-acts">{logoAdd(<button type="button" className="bk-btn-light"><Upload size={14} /> Add your logo</button>)}</div>
              </div>
              <div className="bk-start-art" aria-hidden="true">
                <span className="bk-sa-logo bx-checker"><span /></span>
                <span className="bk-sa-arrow"><ArrowRight size={16} /></span>
                <span className="bk-sa-pal"><i /><i /><i /><i /></span>
              </div>
            </div>
            <div className="bk-start-side">
              {colourAdd(<button type="button" className="bk-start-card"><span className="bk-sc-art bk-sc-sw" aria-hidden="true"><i /><i /><i /></span><span className="bk-sc-t"><b>Colours</b><small>Pick, paste a HEX or pull them from an image</small></span><Plus size={15} /></button>)}
              <button type="button" className="bk-start-card" onClick={() => setTypeOpen({ role: 'display' })}><span className="bk-sc-art bk-sc-aa" aria-hidden="true">Aa</span><span className="bk-sc-t"><b>Typography</b><small>Browse fonts or upload your own</small></span><Plus size={15} /></button>
            </div>
          </section>
          <section className="bk-also">
            <p className="bk-over">Also part of your kit</p>
            <div className="bk-also-row">
              {artAdd(<button type="button" className="bk-also-item"><b>Artwork</b><small>Prints, patches, repeats</small><Plus size={14} /></button>)}
              <button type="button" className="bk-also-item" onClick={() => setTab('labels')}><b>Labels</b><small>From Labels Studio</small><ChevronRight size={14} /></button>
              <button type="button" className="bk-also-item" onClick={() => setTab('packaging')}><b>Packaging</b><small>Mailers, boxes, polybags</small><ChevronRight size={14} /></button>
              <button type="button" className="bk-also-item" onClick={() => setTab('company')}><b>Company details</b><small>Reused on every label</small><ChevronRight size={14} /></button>
              <button type="button" className="bk-also-item" onClick={() => setTab('colourways')}><b>Saved in the Builders</b><small>Colourways, text styles, brushes, uploads</small><ChevronRight size={14} /></button>
            </div>
          </section>
        </div>
        {overlays}
      </div>
    );
  }

  return (
    <div className="cx-page bk">
      <div className="bk-wrap">
        {header}
        {tabs}
        {tab === 'overview' ? (
          <>
            <section className="bk-group" aria-labelledby="bk-visual">
              <div className="bk-ghead"><h2 id="bk-visual" className="bk-over">Visual identity</h2><p>What people see on the garment, the tag and the screen</p></div>
              {phone ? (
                <div className="bk-mobile">
                  {logosTile(12)}
                  {coloursTile(12)}
                  {typeTile(12)}
                  {artTile(12)}
                </div>
              ) : (
                <div className="bk-board">
                  {logosTile(7)}
                  {coloursTile(5)}
                  {typeTile(7)}
                  {artTile(5)}
                </div>
              )}
            </section>
            <section className="bk-group" aria-labelledby="bk-physical">
              <div className="bk-ghead"><h2 id="bk-physical" className="bk-over">Physical identity</h2><p>What a factory makes: labels, packaging, materials and the company behind them</p></div>
              {phone ? (
                <div className="bk-quick">
                  {([['labels', 'Labels', labelSets.length ? `${labelSets.length} saved` : 'Add from Labels Studio'], ['packaging', 'Packaging', packs.length ? `${packs.length} saved` : 'Add a mailer or box'], ['company', 'Company details', k.profile.company || 'Legal name, address, RN']] as [Tab, string, string][]).map(([t, title, sub]) => (
                    <button key={t} type="button" className="bk-quick-row" onClick={() => setTab(t)}><span><b>{title}</b><small>{sub}</small></span><ChevronRight size={16} /></button>
                  ))}
                </div>
              ) : (
                <div className="bk-phys">{labelsTile}{packTile}{companyTile}{materialsTile}</div>
              )}
            </section>
          </>
        ) : detail()}
      </div>
      {overlays}
    </div>
  );
}

function ArtCell({ item, asset, onToggle, onRemove }: { item: BrandItem; asset?: AssetProject; onToggle: () => void; onRemove: () => void }) {
  return (
    <figure className="bk-acell" data-kind={item.kind}>
      <span className="bk-acell-art" style={item.kind === 'pattern' && asset?.preview ? { backgroundImage: `url(${asset.preview})` } : undefined}>
        {item.kind !== 'pattern' && <Art src={asset?.preview} alt={item.name} />}
      </span>
      <figcaption><span className="bk-trunc">{item.name}</span><small>{item.kind === 'pattern' ? 'Pattern' : 'Graphic'}</small></figcaption>
      <span className="bk-acell-acts">
        {item.assetId && <Link to={`/artwork/${encodeURIComponent(item.assetId)}`} aria-label={`Edit ${item.name} in Artwork Studio`} title="Edit in Artwork Studio"><Pencil size={13} /></Link>}
        <button type="button" onClick={onToggle} title={item.kind === 'pattern' ? 'Show as a single graphic' : 'Show as a repeat pattern'} aria-label={item.kind === 'pattern' ? 'Show as graphic' : 'Show as pattern'}>{item.kind === 'pattern' ? 'G' : 'P'}</button>
        <button type="button" onClick={onRemove} title="Remove from kit" aria-label={`Remove ${item.name} from kit`}><Trash2 size={13} /></button>
      </span>
    </figure>
  );
}

function ProjectPicker({ label, list, empty, newHref, onPick }: { label: string; list: { id: string; name: string; updated_at: string }[]; empty: string; newHref: string; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Pop label={label} open={open} onOpenChange={setOpen} width={300} align="end" trigger={<button type="button" className="bk-add"><Plus size={13} /> Add</button>}>
      <p className="bk-pop-h">{label}</p>
      {list.length === 0 ? <p className="bx-muted">{empty}</p> : (
        <ul className="bk-projects">
          {list.map((p) => <li key={p.id}><button type="button" onClick={() => { onPick(p.id); setOpen(false); }}><span className="bk-projects-name">{p.name}<small>Saved {new Date(p.updated_at).toLocaleDateString()}</small></span><Plus size={14} /></button></li>)}
        </ul>
      )}
      <Link className="bx-btn bx-btn-line bk-full" to={newHref}>Make a new one</Link>
    </Pop>
  );
}

/** Text that reads like a heading and edits in place. Enter saves, Esc cancels. */
function InlineText({ value, placeholder, className, label, onSave }: { value: string; placeholder: string; className: string; label: string; onSave: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  const ref = useRef<HTMLInputElement>(null);
  const cancel = useRef(false);
  useEffect(() => setDraft(value), [value]);
  return (
    <input ref={ref} className={`bk-inline ${className}`} value={draft} placeholder={placeholder} aria-label={label}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => { if (cancel.current) { cancel.current = false; setDraft(value); return; } if (draft.trim() !== value.trim() && draft.trim()) onSave(draft); else setDraft(value); }}
      onKeyDown={(e) => { if (e.key === 'Enter') ref.current?.blur(); if (e.key === 'Escape') { cancel.current = true; ref.current?.blur(); } }} />
  );
}
