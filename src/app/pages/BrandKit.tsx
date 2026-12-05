import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Check, Copy, MoreHorizontal, Plus, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { listAssetProjects, listLocalAssetProjects, saveAssetProject, createAssetProjectId, type AssetProject } from '../lib/assetLibrary';
import { colourItem, itemsOf, newBrand, newItem, useBrandKit, type BrandItem, type BrandKit as Kit, type BrandProfile } from '../lib/brandKit';
import { STUDIO_FONTS, ensureStudioFont } from '../lib/studioFontCatalog';
import { importWorkspaceFont, setFontWorkspace, workspaceFonts } from '../lib/workspaceFonts';
import '../../styles/create.css';
import '../../styles/brand.css';

const LOGO_ROLES = [['primary', 'Primary'], ['secondary', 'Secondary'], ['wordmark', 'Wordmark'], ['mark', 'Mark'], ['emblem', 'Emblem']] as const;
const COLOUR_ROLES = [['primary', 'Primary'], ['accent', 'Accent'], ['neutral', 'Neutral']] as const;
const TYPE_ROLES = [['heading', 'Heading'], ['body', 'Body'], ['label', 'Labels']] as const;
const ART_ROLES = [['graphic', 'Graphic'], ['pattern', 'Pattern']] as const;
const SECTIONS = [['identity', 'Identity'], ['colours', 'Colours'], ['type', 'Type'], ['artwork', 'Artwork']] as const;
const labelOf = (list: readonly (readonly [string, string])[], id?: string) => list.find(([v]) => v === id)?.[1] ?? '';

/* ---------- Shared bits ---------- */

function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); return () => d?.close(); }, []);
  return (
    <dialog ref={ref} className={wide ? 'np-dialog bk-sheet bk-sheet-wide' : 'np-dialog bk-sheet'} aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <button type="button" className="np-close" aria-label="Close" onClick={onClose}><X size={16} /></button>
      <h2 className="bk-sheet-title">{title}</h2>
      {children}
    </dialog>
  );
}

function ItemMenu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="bk-menu" onClick={(e) => e.stopPropagation()}>
      <summary aria-label={label}><MoreHorizontal size={15} /></summary>
      <div className="bk-menu-pop" onClick={(e) => { if ((e.target as Element).closest('button')) (e.currentTarget.parentElement as HTMLDetailsElement).open = false; }}>{children}</div>
    </details>
  );
}

function useAssets(userId: string | null, ready: boolean) {
  const [assets, setAssets] = useState<AssetProject[] | null>(null);
  const load = () => {
    void listAssetProjects(userId).then(setAssets).catch(async () => {
      try { setAssets(await listLocalAssetProjects(userId)); } catch { setAssets([]); }
    });
  };
  useEffect(() => { if (ready) load(); }, [userId, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  return { assets, setAssets, reload: load };
}

/** An uploaded image becomes a normal library asset, so the kit only points at it. */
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

/* ---------- Add from library / upload ---------- */

function AssetPicker({ title, roles, defaultRole, assets, userId, onPick, onClose, onUploaded }: {
  title: string; roles: readonly (readonly [string, string])[]; defaultRole: string; assets: AssetProject[] | null; userId: string | null;
  onPick: (asset: AssetProject, role: string) => void; onClose: () => void; onUploaded: (asset: AssetProject) => void;
}) {
  const [role, setRole] = useState(defaultRole);
  const [busy, setBusy] = useState(false);
  const upload = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try { const asset = await imageToAsset(file, userId); onUploaded(asset); onPick(asset, role); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'That image could not be added.'); }
    finally { setBusy(false); }
  };
  return (
    <Sheet title={title} onClose={onClose} wide>
      <div className="bk-seg" role="radiogroup" aria-label="Use as">
        {roles.map(([id, label]) => <button key={id} type="button" role="radio" aria-checked={role === id} onClick={() => setRole(id)}>{label}</button>)}
      </div>
      <label className="bk-drop">
        <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" disabled={busy} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
        <Upload size={16} aria-hidden="true" />
        <span><b>{busy ? 'Adding…' : 'Upload an image'}</b><small>PNG, JPG, WebP or SVG. It is also saved to your Asset Library.</small></span>
      </label>
      <p className="bk-label">Or choose from your Asset Library</p>
      {assets === null ? <p className="bk-muted">Loading…</p> : assets.length === 0 ? (
        <p className="bk-muted">Nothing saved yet. <Link to="/create/new/artwork" onClick={onClose}>Make something in Artwork Studio</Link>.</p>
      ) : (
        <div className="bk-pick">
          {assets.map((a) => (
            <button key={a.id} type="button" className="bk-pick-item" onClick={() => onPick(a, role)}>
              <span className="bk-pick-stage">{a.preview ? <img src={a.preview} alt="" /> : null}</span>
              <span className="bk-pick-name">{a.name}</span>
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}

/* ---------- Editors ---------- */

function ProfileSheet({ kit, onSave, onClose }: { kit: Kit | null; onSave: (name: string, profile: BrandProfile) => void; onClose: () => void }) {
  const [name, setName] = useState(kit?.name ?? '');
  const [p, setP] = useState<BrandProfile>(kit?.profile ?? {});
  const field = (key: keyof BrandProfile, label: string, hint?: string, area?: boolean) => (
    <label className="np-field">
      <span className="np-label">{label}</span>
      {area ? <textarea className="np-input bk-area" rows={2} value={p[key] ?? ''} onChange={(e) => setP({ ...p, [key]: e.target.value })} />
        : <input className="np-input" value={p[key] ?? ''} onChange={(e) => setP({ ...p, [key]: e.target.value })} />}
      {hint && <span className="np-hint">{hint}</span>}
    </label>
  );
  const submit = (e: FormEvent) => { e.preventDefault(); onSave(name, p); onClose(); };
  return (
    <Sheet title="Brand profile" onClose={onClose}>
      <form className="np-form" onSubmit={submit}>
        <label className="np-field"><span className="np-label">Brand name</span><input className="np-input" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></label>
        {field('description', 'One line about the brand')}
        {field('website', 'Website')}
        <p className="bk-label bk-label-top">Label details <span>Used on care and neck labels</span></p>
        {field('company', 'Company name')}
        {field('address', 'Business address', undefined, true)}
        <div className="bk-two">{field('origin', 'Made in', 'e.g. Portugal')}{field('rn', 'RN number', 'US labels')}</div>
        {field('ca', 'CA number', 'Canadian labels')}
        <div className="np-actions"><button type="button" className="cx-btn cx-btn-line" onClick={onClose}>Cancel</button><button type="submit" className="cx-btn cx-btn-dark">Save</button></div>
      </form>
    </Sheet>
  );
}

function ColourSheet({ item, onSave, onRemove, onClose }: { item?: BrandItem; onSave: (item: BrandItem) => void; onRemove?: () => void; onClose: () => void }) {
  const [hex, setHex] = useState(item?.data.hex ?? '#1F3A2E');
  const [name, setName] = useState(item?.name ?? '');
  const [role, setRole] = useState(item?.role ?? 'primary');
  const suggested = useMemo(() => colourItem(/^#[0-9a-f]{6}$/i.test(hex) ? hex : '#000000'), [hex]);
  const [reference, setReference] = useState(item && !item.data.referenceApprox ? item.data.reference ?? '' : '');
  const valid = /^#[0-9a-f]{6}$/i.test(hex);
  const submit = (e: FormEvent) => {
    e.preventDefault(); if (!valid) return;
    const exact = reference.trim();
    const data = exact ? { hex: hex.toUpperCase(), reference: exact, referenceApprox: false } : { hex: hex.toUpperCase(), reference: suggested.data.reference, referenceApprox: true };
    onSave(item ? { ...item, name: name.trim(), role, data: { ...item.data, ...data } } : { ...suggested, name: name.trim(), role, data });
    onClose();
  };
  return (
    <Sheet title={item ? 'Edit colour' : 'Add a brand colour'} onClose={onClose}>
      <form className="np-form" onSubmit={submit}>
        <div className="bk-colour-edit">
          <label className="bk-colour-well" style={{ background: valid ? hex : '#fff' }}>
            <input type="color" value={valid ? hex : '#000000'} onChange={(e) => setHex(e.target.value.toUpperCase())} aria-label="Pick colour" />
          </label>
          <div className="np-form bk-grow">
            <label className="np-field"><span className="np-label">HEX</span><input className="np-input" value={hex} onChange={(e) => setHex(e.target.value.startsWith('#') ? e.target.value : '#' + e.target.value)} aria-invalid={!valid} /></label>
            <label className="np-field"><span className="np-label">Name</span><input className="np-input" value={name} placeholder="e.g. Forest" onChange={(e) => setName(e.target.value)} /></label>
          </div>
        </div>
        <label className="np-field">
          <span className="np-label">Pantone or TCX reference</span>
          <input className="np-input" value={reference} placeholder={suggested.data.reference ? `${suggested.data.reference} (suggested)` : 'e.g. 19-5918 TCX'} onChange={(e) => setReference(e.target.value)} />
          <span className="np-hint">Leave blank to use the suggestion. Suggestions are approximate, so add your exact reference for production.</span>
        </label>
        <div className="np-field"><span className="np-label">Role</span>
          <div className="bk-seg" role="radiogroup" aria-label="Role">{COLOUR_ROLES.map(([id, l]) => <button key={id} type="button" role="radio" aria-checked={role === id} onClick={() => setRole(id)}>{l}</button>)}</div>
        </div>
        <div className="np-actions">
          {onRemove && <button type="button" className="cx-btn cx-btn-line bk-danger" onClick={() => { onRemove(); onClose(); }}>Remove</button>}
          <span className="bk-grow" />
          <button type="button" className="cx-btn cx-btn-line" onClick={onClose}>Cancel</button>
          <button type="submit" className="cx-btn cx-btn-dark" disabled={!valid}>{item ? 'Save' : 'Add colour'}</button>
        </div>
      </form>
    </Sheet>
  );
}

function FontSheet({ item, onSave, onClose }: { item?: BrandItem; onSave: (item: BrandItem) => void; onClose: () => void }) {
  const [family, setFamily] = useState(item?.data.family ?? 'Inter');
  const [role, setRole] = useState(item?.role ?? 'heading');
  const [weights, setWeights] = useState(item?.data.weights ?? '400, 600');
  const [query, setQuery] = useState('');
  const [rights, setRights] = useState(false);
  const [uploaded, setUploaded] = useState(() => workspaceFonts());
  useEffect(() => { const on = () => setUploaded([...workspaceFonts()]); window.addEventListener('ceriga-font-library-change', on); return () => window.removeEventListener('ceriga-font-library-change', on); }, []);
  const families = useMemo(() => {
    const own = [...new Set(uploaded.map((f) => f.family))].map((f) => ({ family: f, category: 'Uploaded' }));
    const all = [...own, ...STUDIO_FONTS.map((f) => ({ family: f.family, category: f.category }))];
    const q = query.trim().toLowerCase();
    return all.filter((f) => !q || f.family.toLowerCase().includes(q)).slice(0, 60);
  }, [uploaded, query]);
  useEffect(() => { families.slice(0, 24).forEach((f) => void ensureStudioFont(f.family)); }, [families]);
  const upload = async (file?: File) => {
    if (!file) return;
    try { const font = await importWorkspaceFont(file, rights) as { family?: string } | undefined; setUploaded([...workspaceFonts()]); if (font?.family) setFamily(font.family); toast.success('Font added.'); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'That font could not be added.'); }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const fields = { name: family, role, data: { family, weights: weights.trim() } };
    onSave(item ? { ...item, ...fields } : newItem('font', fields)); onClose();
  };
  return (
    <Sheet title={item ? 'Edit brand font' : 'Add a brand font'} onClose={onClose} wide>
      <form className="np-form" onSubmit={submit}>
        <div className="np-field"><span className="np-label">Role</span>
          <div className="bk-seg" role="radiogroup" aria-label="Role">{TYPE_ROLES.map(([id, l]) => <button key={id} type="button" role="radio" aria-checked={role === id} onClick={() => setRole(id)}>{l}</button>)}</div>
        </div>
        <label className="np-field"><span className="np-label">Font</span><input className="np-input" type="search" placeholder="Search fonts" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        <div className="bk-fonts" role="radiogroup" aria-label="Font">
          {families.map((f) => (
            <button key={f.family} type="button" role="radio" aria-checked={family === f.family} className="bk-font" onClick={() => setFamily(f.family)}>
              <span style={{ fontFamily: `'${f.family}'` }}>{f.family}</span><small>{f.category}</small>{family === f.family && <Check size={14} aria-hidden="true" />}
            </button>
          ))}
        </div>
        <div className="bk-upload-font">
          <label className="bk-check"><input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} /> I have the rights to use this font</label>
          <label className={rights ? 'cx-btn cx-btn-line cx-btn-sm' : 'cx-btn cx-btn-line cx-btn-sm bk-disabled'}>
            <input type="file" accept=".ttf,.otf,.woff,.woff2" className="sr-only" disabled={!rights} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
            <Upload size={13} aria-hidden="true" /> Upload a font
          </label>
        </div>
        <label className="np-field"><span className="np-label">Weights</span><input className="np-input" value={weights} onChange={(e) => setWeights(e.target.value)} /></label>
        <div className="np-actions"><span className="bk-grow" /><button type="button" className="cx-btn cx-btn-line" onClick={onClose}>Cancel</button><button type="submit" className="cx-btn cx-btn-dark">{item ? 'Save' : 'Add font'}</button></div>
      </form>
    </Sheet>
  );
}

/* ---------- Page ---------- */

type Open = null | { t: 'profile' } | { t: 'logo' } | { t: 'art' } | { t: 'colour'; item?: BrandItem } | { t: 'font'; item?: BrandItem };

function BrandMark({ kit, logo, size = 44 }: { kit: Kit | null; logo?: AssetProject; size?: number }) {
  const bg = itemsOf(kit, 'colour').find((c) => c.role === 'primary')?.data.hex ?? '#1f1f1d';
  return (
    <span className="bk-mark" style={{ width: size, height: size, background: logo ? '#fff' : bg }} aria-hidden="true">
      {logo?.preview ? <img src={logo.preview} alt="" /> : <b>{(kit?.name ?? 'B').trim().charAt(0).toUpperCase()}</b>}
    </span>
  );
}

export function BrandKit() {
  const { kit, update, addItem, patchItem, removeItem, userId, authReady } = useBrandKit();
  const { assets, setAssets } = useAssets(userId, authReady);
  const [open, setOpen] = useState<Open>(null);
  const [section, setSection] = useState('identity');
  const [startName, setStartName] = useState('');
  const [copied, setCopied] = useState('');
  useEffect(() => { if (authReady) void setFontWorkspace(userId).catch(() => {}); }, [userId, authReady]);

  const assetById = useMemo(() => new Map((assets ?? []).map((a) => [a.id, a])), [assets]);
  const logos = itemsOf(kit, 'logo').sort((a, b) => (a.role === 'primary' ? -1 : b.role === 'primary' ? 1 : 0));
  const colours = itemsOf(kit, 'colour');
  const fonts = itemsOf(kit, 'font');
  const art = [...itemsOf(kit, 'graphic'), ...itemsOf(kit, 'pattern')].sort((a, b) => a.sort - b.sort);
  const markLogo = logos.find((l) => l.role === 'mark') ?? logos.find((l) => l.role === 'primary');
  const primaryHex = colours.find((c) => c.role === 'primary')?.data.hex ?? '#1f1f1d';
  useEffect(() => { fonts.forEach((f) => f.data.family && void ensureStudioFont(f.data.family)); }, [fonts]);

  // Highlight the section in view.
  useEffect(() => {
    const els = SECTIONS.map(([id]) => document.getElementById('bk-' + id)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver((entries) => { const v = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]; if (v) setSection(v.target.id.slice(3)); }, { rootMargin: '-20% 0px -60% 0px' });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [kit?.id]);

  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); setCopied(text); setTimeout(() => setCopied(''), 1400); } catch { toast.error('Copy is blocked in this browser.'); } };
  const pin = (asset: AssetProject, kind: 'logo' | 'graphic' | 'pattern', role: string) => {
    if (kit?.items.some((i) => i.assetId === asset.id && i.kind === kind && i.role === role)) { toast('Already in your brand kit.'); return; }
    // Only one primary logo: the old one becomes secondary.
    if (kind === 'logo' && role === 'primary') logos.filter((l) => l.role === 'primary').forEach((l) => patchItem(l.id, { role: 'secondary' }));
    addItem(newItem(kind, { assetId: asset.id, role, name: asset.name, data: { ground: 'light' } }));
    setOpen(null);
  };

  if (!kit) {
    return (
      <div className="cx-page bk">
        <div className="bk-start">
          <span className="bk-start-art" aria-hidden="true"><i style={{ background: '#1f3a2e' }} /><i style={{ background: '#d9c9ad' }} /><i style={{ background: '#b5603d' }} /><b>Aa</b></span>
          <h1 className="cx-title">Start your brand kit</h1>
          <p className="cx-sub">Keep your logos, colours, fonts and artwork in one place, ready in every Builder. Add as much or as little as you like.</p>
          <form className="bk-start-form" onSubmit={(e) => { e.preventDefault(); update(() => newBrand(startName)); }}>
            <input className="np-input" placeholder="Brand name" value={startName} onChange={(e) => setStartName(e.target.value)} aria-label="Brand name" autoFocus />
            <button type="submit" className="cx-btn cx-btn-dark">Start</button>
          </form>
        </div>
      </div>
    );
  }

  const p = kit.profile;
  const details = [['Company', p.company], ['Address', p.address], ['Made in', p.origin], ['RN', p.rn], ['CA', p.ca], ['Website', p.website]].filter(([, v]) => v) as [string, string][];

  return (
    <div className="cx-page bk">
      <div className="bk-wrap">
        <header className="bk-head">
          <BrandMark kit={kit} logo={markLogo?.assetId ? assetById.get(markLogo.assetId) : undefined} />
          <div className="bk-grow">
            <h1 className="cx-title">{kit.name}</h1>
            <p className="cx-sub">{p.description || 'Your logos, colours, type and artwork, ready in every Builder.'}</p>
          </div>
          <button type="button" className="cx-btn cx-btn-line" onClick={() => setOpen({ t: 'profile' })}>Edit profile</button>
        </header>

        <nav className="bk-tabs" aria-label="Brand kit sections">
          {SECTIONS.map(([id, label]) => {
            const n = id === 'colours' ? colours.length : id === 'type' ? fonts.length : id === 'artwork' ? art.length : logos.length;
            return <a key={id} href={'#bk-' + id} className="bk-tab" aria-current={section === id ? 'true' : undefined} onClick={(e) => { e.preventDefault(); document.getElementById('bk-' + id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); setSection(id); }}>{label}{n > 0 && <small>{n}</small>}</a>;
          })}
          <span className="bk-tab bk-tab-later" title="Coming next">Labels</span>
          <span className="bk-tab bk-tab-later" title="Coming next">Packaging</span>
        </nav>

        {/* Identity */}
        <section id="bk-identity" className="bk-sec" aria-labelledby="bk-h-logos">
          <div className="bk-sec-head"><h2 id="bk-h-logos">Logos {logos.length > 0 && <span>{logos.length}</span>}</h2><button type="button" className="bk-add" onClick={() => setOpen({ t: 'logo' })}><Plus size={13} /> Add logo</button></div>
          {logos.length === 0 ? (
            <button type="button" className="bk-empty bk-empty-tall" onClick={() => setOpen({ t: 'logo' })}><Plus size={16} /><b>Add your logo</b><span>Upload it, or choose one from your Asset Library</span></button>
          ) : (
            <div className="bk-logos" data-n={Math.min(logos.length, 5)}>
              {logos.map((logo, i) => {
                const asset = logo.assetId ? assetById.get(logo.assetId) : undefined;
                const ground = logo.data.ground ?? 'light';
                return (
                  <figure key={logo.id} className={i === 0 ? 'bk-logo bk-logo-main' : 'bk-logo'} data-ground={ground} style={ground === 'brand' ? { background: primaryHex } : undefined}>
                    {asset?.preview ? <img src={asset.preview} alt={logo.name || labelOf(LOGO_ROLES, logo.role)} /> : <span className="bk-missing">{assets === null ? '' : 'Not in your library any more'}</span>}
                    <figcaption><span className="bk-chip">{labelOf(LOGO_ROLES, logo.role)}</span>{i === 0 && logo.name && <span className="bk-cap">{logo.name}</span>}</figcaption>
                    <div className="bk-grounds" role="radiogroup" aria-label="Background">
                      {(['light', 'dark', 'brand'] as const).map((g) => <button key={g} type="button" role="radio" aria-checked={ground === g} aria-label={g === 'brand' ? 'Brand colour' : g} data-g={g} style={g === 'brand' ? { background: primaryHex } : undefined} onClick={() => patchItem(logo.id, { data: { ground: g } })} />)}
                    </div>
                    <ItemMenu label={`Options for ${logo.name || 'logo'}`}>
                      {LOGO_ROLES.filter(([r]) => r !== logo.role).map(([r, l]) => <button key={r} type="button" onClick={() => { if (r === 'primary') logos.filter((x) => x.role === 'primary').forEach((x) => patchItem(x.id, { role: 'secondary' })); patchItem(logo.id, { role: r }); }}>Use as {l.toLowerCase()}</button>)}
                      {logo.assetId && <Link to={`/artwork/${encodeURIComponent(logo.assetId)}`}>Edit in Artwork Studio</Link>}
                      <button type="button" className="bk-danger" onClick={() => removeItem(logo.id)}>Remove from kit</button>
                    </ItemMenu>
                  </figure>
                );
              })}
            </div>
          )}

          <div className="bk-profile">
            <div className="bk-sec-head"><h2>Label details</h2><button type="button" className="bk-add" onClick={() => setOpen({ t: 'profile' })}>{details.length ? 'Edit' : <><Plus size={13} /> Add</>}</button></div>
            {details.length ? (
              <dl className="bk-dl">{details.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            ) : <p className="bk-muted">Company, origin and RN details fill your care and neck labels automatically.</p>}
          </div>
        </section>

        {/* Colours */}
        <section id="bk-colours" className="bk-sec" aria-labelledby="bk-h-colours">
          <div className="bk-sec-head"><h2 id="bk-h-colours">Colours {colours.length > 0 && <span>{colours.length}</span>}</h2><button type="button" className="bk-add" onClick={() => setOpen({ t: 'colour' })}><Plus size={13} /> Add colour</button></div>
          <div className="bk-swatches">
            {colours.map((c) => (
              <div key={c.id} className="bk-sw">
                <button type="button" className="bk-sw-chip" style={{ background: c.data.hex }} onClick={() => void copy(c.data.hex ?? '')} aria-label={`Copy ${c.name || 'colour'} ${c.data.hex}`}>
                  <span className="bk-sw-copy">{copied === c.data.hex ? <><Check size={13} /> Copied</> : <><Copy size={13} /> Copy</>}</span>
                </button>
                <div className="bk-sw-text">
                  <b>{c.name || c.data.hex}</b>
                  <span>{c.data.hex}{c.data.reference ? ` · ${c.data.reference}${c.data.referenceApprox ? ' (approx.)' : ''}` : ''}</span>
                  <small>{labelOf(COLOUR_ROLES, c.role)}</small>
                </div>
                <button type="button" className="bk-sw-edit" onClick={() => setOpen({ t: 'colour', item: c })} aria-label={`Edit ${c.name || c.data.hex}`}><MoreHorizontal size={15} /></button>
              </div>
            ))}
            <button type="button" className="bk-sw bk-sw-add" onClick={() => setOpen({ t: 'colour' })}><span className="bk-sw-chip"><Plus size={18} /></span><span className="bk-sw-text"><b>Add colour</b><span>Pick, paste a HEX or a Pantone</span></span></button>
          </div>
          <p className="bk-sr" role="status" aria-live="polite">{copied ? `Copied ${copied}` : ''}</p>
        </section>

        {/* Type */}
        <section id="bk-type" className="bk-sec" aria-labelledby="bk-h-type">
          <div className="bk-sec-head"><h2 id="bk-h-type">Type {fonts.length > 0 && <span>{fonts.length}</span>}</h2><button type="button" className="bk-add" onClick={() => setOpen({ t: 'font' })}><Plus size={13} /> Add font</button></div>
          {fonts.length === 0 ? (
            <button type="button" className="bk-empty" onClick={() => setOpen({ t: 'font' })}><Plus size={16} /><b>Add your brand fonts</b><span>Pick one for headings, body text and labels</span></button>
          ) : (
            <div className="bk-type">
              {fonts.map((f) => (
                <div key={f.id} className="bk-spec">
                  <span className="bk-aa" style={{ fontFamily: `'${f.data.family}'` }}>Aa</span>
                  <div className="bk-grow">
                    <b>{f.data.family}</b>
                    <span className="bk-meta">{labelOf(TYPE_ROLES, f.role)}{f.data.weights ? ` · ${f.data.weights}` : ''}</span>
                    <span className="bk-sample" style={{ fontFamily: `'${f.data.family}'` }}>{f.role === 'heading' ? kit.name : f.role === 'label' ? `100% cotton · Made in ${p.origin || 'Portugal'} · Wash at 30°C` : 'Made slowly, worn for years.'}</span>
                  </div>
                  <ItemMenu label={`Options for ${f.data.family}`}>
                    <button type="button" onClick={() => setOpen({ t: 'font', item: f })}>Edit</button>
                    <button type="button" className="bk-danger" onClick={() => removeItem(f.id)}>Remove from kit</button>
                  </ItemMenu>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Artwork */}
        <section id="bk-artwork" className="bk-sec" aria-labelledby="bk-h-art">
          <div className="bk-sec-head"><h2 id="bk-h-art">Artwork {art.length > 0 && <span>{art.length}</span>}</h2><span className="bk-note">From your Asset Library</span><button type="button" className="bk-add" onClick={() => setOpen({ t: 'art' })}><Plus size={13} /> Add artwork</button></div>
          {art.length === 0 ? (
            <button type="button" className="bk-empty" onClick={() => setOpen({ t: 'art' })}><Plus size={16} /><b>Add graphics and patterns</b><span>Prints, patches and repeats you use again and again</span></button>
          ) : (
            <div className="bk-art">
              {art.map((a) => {
                const asset = a.assetId ? assetById.get(a.assetId) : undefined;
                return (
                  <figure key={a.id} className="bk-art-item" data-kind={a.kind}>
                    <span className="bk-art-stage" style={a.kind === 'pattern' && asset?.preview ? { backgroundImage: `url(${asset.preview})` } : undefined}>
                      {a.kind !== 'pattern' && asset?.preview && <img src={asset.preview} alt={a.name} />}
                    </span>
                    <figcaption>{a.name}<small>{a.kind === 'pattern' ? 'Pattern' : 'Graphic'}</small></figcaption>
                    <ItemMenu label={`Options for ${a.name}`}>
                      {a.assetId && <Link to={`/artwork/${encodeURIComponent(a.assetId)}`}>Edit in Artwork Studio</Link>}
                      <button type="button" onClick={() => patchItem(a.id, { kind: a.kind === 'pattern' ? 'graphic' : 'pattern' })}>Show as {a.kind === 'pattern' ? 'graphic' : 'pattern'}</button>
                      <button type="button" className="bk-danger" onClick={() => removeItem(a.id)}>Remove from kit</button>
                    </ItemMenu>
                  </figure>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {open?.t === 'profile' && <ProfileSheet kit={kit} onClose={() => setOpen(null)} onSave={(name, profile) => update((k) => ({ ...k, name: name.trim() || k.name, profile }))} />}
      {open?.t === 'colour' && <ColourSheet item={open.item} onClose={() => setOpen(null)} onSave={(item) => (open.item ? patchItem(item.id, item) : addItem(item))} onRemove={open.item ? () => removeItem(open.item!.id) : undefined} />}
      {open?.t === 'font' && <FontSheet item={open.item} onClose={() => setOpen(null)} onSave={(item) => (open.item ? patchItem(item.id, item) : addItem(item))} />}
      {open?.t === 'logo' && <AssetPicker title="Add a logo" roles={LOGO_ROLES} defaultRole={logos.some((l) => l.role === 'primary') ? 'secondary' : 'primary'} assets={assets} userId={userId} onClose={() => setOpen(null)} onUploaded={(a) => setAssets((list) => [a, ...(list ?? [])])} onPick={(a, role) => pin(a, 'logo', role)} />}
      {open?.t === 'art' && <AssetPicker title="Add artwork" roles={ART_ROLES} defaultRole="graphic" assets={assets} userId={userId} onClose={() => setOpen(null)} onUploaded={(a) => setAssets((list) => [a, ...(list ?? [])])} onPick={(a, role) => pin(a, role as 'graphic' | 'pattern', role)} />}
    </div>
  );
}
