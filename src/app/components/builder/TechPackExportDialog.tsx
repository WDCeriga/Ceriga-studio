import {resolveArtworkClips} from '../../lib/artworkClipping';
import { getArtworkScene } from './artwork-engine/state/scene';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Check, Download, ImagePlus, Info, X } from 'lucide-react';
import { itemsOf, useBrandKit } from '../../lib/brandKit';
import { listLocalAssetProjects } from '../../lib/assetLibrary';
import { friendlyError } from '../../lib/friendlyError';
import { AdvancedColorPopover } from './PrintStudioColorPopover';
import { buildTechPackSpec, type Check as ReadinessCheck, type TechPackLength, type TechPackSettings, type TechPackSource, type TechPackSpec } from '../../lib/techPack/spec';
import type { RealViewPhotos, TechPackAssets } from '../../lib/techPack/assets';
import './tech-pack-export.css';

export type StoredTechPackSettings = Partial<Omit<TechPackSettings, 'logo'>> & { logo?: string; history?: { version: number; date: string; length: string }[] };

const LENGTHS: { id: TechPackLength; name: string; pages: string; text: string }[] = [
  { id: 'short', name: 'Spec sheet', pages: '2–4 pages', text: 'Views, key facts, measurements, materials and a parts list. For quotes.' },
  { id: 'standard', name: 'Tech pack', pages: '6–10 pages', text: 'For the first sample: construction, every part and artwork placed in cm, labels.' },
  { id: 'full', name: 'Full production pack', pages: '10+ pages', text: 'For bulk: each part and artwork shown large with close-ups, quality control, labels at actual size, references and history.' },
];
const ACCENTS = ['#171717', '#CC2D24', '#1F3A5F', '#2F5D50', '#8A5A2B', '#6B4C9A'];
const LENGTH_NAMES: Record<TechPackLength, string> = { short: 'Spec sheet', standard: 'Tech pack', full: 'Full production pack' };

async function toPng(src: string): Promise<string | undefined> {
  try {
    const image = new Image(); image.crossOrigin = 'anonymous'; image.src = src; await image.decode();
    const scale = Math.min(1, 600 / Math.max(image.naturalWidth || 600, image.naturalHeight || 600));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round((image.naturalWidth || 600) * scale)); canvas.height = Math.max(1, Math.round((image.naturalHeight || 200) * scale));
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } catch { return undefined; }
}

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; name: string }[]; onChange: (value: T) => void }) {
  return <div className="tp-field"><span>{label}</span><div className="tp-segmented" role="group" aria-label={label}>{options.map(option => <button type="button" key={option.id} aria-pressed={value === option.id} onClick={() => onChange(option.id)}>{option.name}</button>)}</div></div>;
}
function Toggle({ label, hint, value, onChange }: { label: string; hint: string; value: boolean; onChange: (value: boolean) => void }) {
  return <button type="button" className="tp-toggle" role="switch" aria-checked={value} onClick={() => onChange(!value)}><span><strong>{label}</strong><small>{hint}</small></span><i><b /></i></button>;
}

/** A tech pack made from the customer's own pictures, with no Builder garment behind it. */
export type DesignPack = { name: string; unit: TechPackSettings['unit']; spec: (unit: TechPackSettings['unit']) => TechPackSpec; assets: (accent: string, onStep: (text: string) => void) => Promise<TechPackAssets> };

export function TechPackExportDialog({ source, design, stored, onSave, onClose, artworkSvgs, onGoTo, realViewPhotos, latestRealViewPhotos, measurementGuide, designShots }: {
  /** The Builder's garment. Without one, `design` says what goes in the same document. */
  source?: TechPackSource;
  design?: DesignPack;
  stored?: StoredTechPackSettings;
  onSave: (settings: StoredTechPackSettings) => void;
  onClose: () => void;
  /** Print-ready vector artwork (one SVG per side) for the files folder. */
  artworkSvgs?: () => Promise<{ fileName: string; svg: string }[]>;
  onGoTo?: (section: ReadinessCheck['section']) => void;
  /** The project's saved Real view photos (front and back), if any were made. */
  realViewPhotos?: () => Promise<import('../../lib/techPack/assets').RealViewPhotos>;
  /** At export: the photo of the design exactly as it is now, for each side; reused when it matches, otherwise made (AI) and kept on the project. */
  latestRealViewPhotos?: (views: ('front' | 'back')[], onMaking?: () => void) => Promise<{ photos: RealViewPhotos; problem: string }>;
  /** Pictures of the garment with its lettered measurement guides, taken from the Builder canvas. */
  measurementGuide?: (accent: string) => Promise<import('../../lib/techPack/assets').TechPackAssets['measureGuide']>;
  /** Close-ups of each part and artwork cut from the Builder canvas, with where each sits. */
  designShots?: (targets: (import('../../lib/techPack/assets').ShotTarget & { view: 'front' | 'back' })[]) => Promise<Record<string, import('../../lib/techPack/assets').Shot>>;
}) {
  const { kit, userId, authReady } = useBrandKit();
  const history = stored?.history ?? [];
  const defaultStyle = useMemo(() => 'CS-' + (source?.state.productId || 'STYLE').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6), [source?.state.productId]);
  const [settings, setSettings] = useState<TechPackSettings>(() => ({
    length: 'standard', brandName: kit?.name ?? '', accent: '#171717', styleNumber: defaultStyle, season: '', preparedFor: '', contact: '',
    paper: 'A4', unit: (source?.state.measurementUnit ?? design?.unit) === 'in' ? 'in' : 'cm', includeQuantities: true, includeSignOff: true, confidential: true, status: 'For sampling',
    ...stored, version: (history.at(-1)?.version ?? 0) + 1,
  }));
  const [photos, setPhotos] = useState<RealViewPhotos | null>(null);
  useEffect(() => { let off = false; void realViewPhotos?.().then(found => { if (!off) setPhotos(found); }).catch(() => { if (!off) setPhotos({}); }); return () => { off = true; }; }, [realViewPhotos]);
  const photoCount = photos ? Object.keys(photos).length : 0;
  const realSides: ('front' | 'back')[] = settings.realViewSides === 'front' ? ['front'] : ['front', 'back'];
  // On by default when the project already has a photo; otherwise the customer switches it on.
  const realViewOn = settings.includeRealView ?? photoCount > 0;
  const toMake = realSides.filter(view => !photos?.[view]?.current);
  const canMake = Boolean(latestRealViewPhotos);
  const withRealView = Boolean(realViewOn && (canMake || realSides.some(view => photos?.[view])));
  const [brandLogo, setBrandLogo] = useState<string | null>(null);
  const [phase, setPhase] = useState<{ busy: boolean; step?: string; error?: string }>({ busy: false });
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<TechPackSettings>) => setSettings(current => ({ ...current, ...patch }));

  // Brand kit: name, logo and colours are offered first.
  const logoItem = itemsOf(kit, 'logo').sort((a, b) => (a.role === 'primary' ? -1 : b.role === 'primary' ? 1 : 0))[0];
  const kitColours = itemsOf(kit, 'colour').map(item => item.data.hex).filter((hex): hex is string => Boolean(hex && /^#[\da-f]{6}$/i.test(hex))).slice(0, 6);
  useEffect(() => { if (!settings.brandName && kit?.name) set({ brandName: kit.name }); }, [kit?.name]);
  useEffect(() => {
    if (!authReady || !logoItem?.assetId) return;
    let off = false;
    void listLocalAssetProjects(userId).then(async all => { const preview = all.find(asset => asset.id === logoItem.assetId)?.preview; const png = preview ? await toPng(preview) : undefined; if (!off && png) setBrandLogo(png); }).catch(() => {});
    return () => { off = true; };
  }, [authReady, userId, logoItem?.assetId]);
  useEffect(() => { const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !phase.busy) onClose(); }; window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey); }, [phase.busy, onClose]);

  const spec = useMemo(() => source ? buildTechPackSpec(source, { unit: settings.unit }) : design!.spec(settings.unit), [source, design, settings.unit]);
  const sections = useMemo(() => {
    const list = settings.length === 'short' ? ['Spec sheet', 'Measurements', 'Materials & colour'] : ['Cover & contents', 'Measurements', 'Materials & colour', 'Construction'];
    if (withRealView) list.splice(1, 0, 'Real view');
    if ((measurementGuide || design) && settings.length !== 'short' && spec.measurements.length) list.splice(list.indexOf('Measurements'), 0, 'Measurement guide');
    if (settings.length !== 'short') {
      if (spec.details.length) list.push('Details & trims');
      for (const side of ['front', 'back'] as const) if (spec.artwork.some(item => item.side === side)) list.push(`Artwork · ${side}`);
      if (settings.length === 'full' && spec.artwork.length) list.push(`Artwork details (${spec.artwork.length})`);
      if (spec.labels.length || spec.packaging || spec.branding?.length) list.push('Labels & packaging');
      if (settings.length === 'full' && spec.labels.length) list.push(`Label artwork (${spec.labels.length})`);
      if (settings.length === 'full') list.push('Quality control');
      if (spec.references.length && (settings.length === 'full' || spec.originals)) list.push('References');
      list.push(settings.length === 'full' ? 'Notes, order & approval' : 'Order & approval');
    }
    return list;
  }, [settings.length, settings.includeSignOff, settings.includeQuantities, spec, withRealView, measurementGuide, design]);
  const missing = spec.checks.filter(check => check.level === 'missing');

  const upload = (file?: File) => {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = async () => { const png = await toPng(String(reader.result)); if (png) set({ logo: png, noLogo: false }); };
    reader.readAsDataURL(file);
  };

  const run = async () => {
    let realViewProblem = '';
    setPhase({ busy: true, step: 'Preparing' });
    try {
      const [{ techPackAssets }, { renderTechPack }] = await Promise.all([import('../../lib/techPack/assets'), import('../../lib/techPack/render')]);
      const { realViewPictures, printableReferences } = await import('../../lib/techPack/assets');
      const onStep = (step: string) => setPhase({ busy: true, step });
      const assets = !source ? await design!.assets(settings.accent, onStep) : await techPackAssets({ state: source.state, artwork: spec.artwork.map(item => item.element), artworkContext: source.artwork, details: spec.details, packaging: source.packaging, length: settings.length, onStep });
      if (designShots && (spec.details.length || spec.artwork.length)) {
        setPhase({ busy: true, step: 'Details & artwork close-ups' });
        assets.shots = await designShots([
          ...spec.details.map(item => ({ id: item.id, view: item.side, outline: true, selector: item.find.detail ? `[data-detail-id="${CSS.escape(item.find.detail)}"]` : `[data-layer-id="${CSS.escape(item.find.layer ?? '')}"]` })),
          ...spec.artwork.map(item => ({ id: item.id, view: item.side, outline: false, selector: `[data-print-id="${CSS.escape(item.id)}"]` })),
        ]).catch(() => undefined);
        for (const item of spec.details) { const shot = assets.shots?.[item.id]; if (shot?.closeUp) (assets.details[item.id] ??= {}).closeUp = shot.closeUp; }
        // An artwork whose own picture could not be drawn is shown as it looks on the garment.
        for (const item of spec.artwork) { const shot = assets.shots?.[item.id]; if (!assets.artwork[item.id] && shot?.closeUp) assets.artwork[item.id] = shot.closeUp; }
      }
      if (measurementGuide && spec.measurements.length) { setPhase({ busy: true, step: 'Measurement guide' }); assets.measureGuide = await measurementGuide(settings.accent).catch(() => undefined); }
      if (withRealView) {
        let found: RealViewPhotos = { ...photos };
        if (latestRealViewPhotos) {
          // Checked now, not when this window opened: the PDF always shows the design as it is at export.
          setPhase({ busy: true, step: 'Checking Real view' });
          const latest = await latestRealViewPhotos(realSides, () => setPhase({ busy: true, step: 'Making the latest Real view (about a minute)' }));
          // A side whose new photo could not be made keeps its older photo, marked as older in the PDF.
          found = { ...Object.fromEntries(Object.entries(found).map(([view, photo]) => [view, photo && { ...photo, current: false }])), ...latest.photos };
          realViewProblem = latest.problem;
          setPhotos(found);
        }
        setPhase({ busy: true, step: 'Real view photos' });
        assets.realView = await realViewPictures(Object.fromEntries(realSides.filter(view => found[view]).map(view => [view, found[view]])));
      }
      setPhase({ busy: true, step: 'Laying out pages' });
      const printed = await printableReferences(spec);
      const date = new Date(), garmentColour = source ? getArtworkScene().surfaceColour : '#ffffff', context = source?.artwork ?? spec.artwork.map(item => item.element);
      const nextHistory = [...history, { version: settings.version, date: date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }), length: LENGTH_NAMES[settings.length] }];
      // The brand-kit logo is shown in this window but not stored in settings; the PDF needs it too.
      const printLogo = settings.noLogo ? undefined : settings.logo ?? brandLogo ?? undefined;
      const result = renderTechPack({ spec: printed, settings: { ...settings, logo: printLogo }, assets, date, history: nextHistory });
      let download: { blob: Blob; fileName: string } = result;
      if (settings.includeFiles !== false) {
        // One folder for the factory: the PDF, and each logo, artwork, patch and label as its own file.
        const [{ techPackFolder }, { artworkFile }] = await Promise.all([import('../../lib/techPack/files'), import('../../lib/printFiles')]);
        const svgs = artworkSvgs && spec.artwork.length ? await artworkSvgs().catch(() => []) : [];
        download = await techPackFolder({ spec, assets, pdf: result, logo: printLogo, svgs, onStep: step => setPhase({ busy: true, step }),
          films: async id => { const item = spec.artwork.find(row => row.id === id); return item && (await import('../../lib/printFiles')).standardFilms(resolveArtworkClips(item.element, context), item.name, item.element.width / item.widthCm, garmentColour); },
          artworkFile: element => artworkFile(element, context) });
      }
      const url = URL.createObjectURL(download.blob), anchor = document.createElement('a');
      anchor.href = url; anchor.download = download.fileName; document.body.appendChild(anchor); anchor.click(); anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      void import('../../lib/builderTracking').then(t => t.trackBuilderEvent('techpack_exported'));
      const { length, brandName, logo, noLogo, accent, styleNumber, season, preparedFor, contact, paper, unit, includeQuantities, includeSignOff, includeFiles, includeRealView, realViewSides, confidential, status } = settings;
      onSave({ length, brandName, logo, noLogo, accent, styleNumber, season, preparedFor, contact, paper, unit, includeQuantities, includeSignOff, includeFiles, includeRealView, realViewSides, confidential, status, history: nextHistory.slice(-20) });
      // The PDF is downloaded either way; when its Real view page could not be made, say why and stay open.
      if (realViewProblem) {
        const older = realSides.some(view => assets.realView?.[view]);
        setPhase({ busy: false, error: `${older ? 'PDF downloaded with an older Real view photo.' : 'PDF downloaded without Real view.'} ${realViewProblem}` });
        return;
      }
      setPhase({ busy: false });
      onClose();
    } catch (error) {
      void import('../../lib/builderTracking').then(t => t.trackBuilderEvent('techpack_export_failed'));
      setPhase({ busy: false, error: friendlyError(error, 'The tech pack could not be made. Try again.') });
    }
  };

  const logo = settings.noLogo ? undefined : settings.logo ?? brandLogo ?? undefined;
  const hasLogo = Boolean(settings.logo ?? brandLogo);
  // Outside the page it opens from, so no page's own button styles reach it: the window is the same everywhere.
  return createPortal(<div className="tp-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !phase.busy) onClose(); }}>
    <div className="tp-dialog" role="dialog" aria-modal="true" aria-labelledby="tp-title">
      <header className="tp-head">
        <div><h2 id="tp-title">Export tech pack</h2><p>A PDF your factory can make the garment from.</p></div>
        <button type="button" className="tp-close" aria-label="Close" disabled={phase.busy} onClick={onClose}><X size={16} /></button>
      </header>
      <div className="tp-body">
        <div className="tp-options">
          <section>
            <h3>Length</h3>
            <div className="tp-lengths" role="radiogroup" aria-label="Tech pack length">
              {LENGTHS.map(item => <button type="button" role="radio" key={item.id} aria-checked={settings.length === item.id} onClick={() => set({ length: item.id })}>
                <span className={'tp-length-pages tp-length-' + item.id} aria-hidden="true"><i /><i /><i /></span>
                <strong>{item.name}</strong><small>{item.pages}</small><p>{item.text}</p>
              </button>)}
            </div>
          </section>
          <section>
            <h3>Branding</h3>
            <div className="tp-brand">
              <button type="button" className="tp-logo" onClick={() => fileRef.current?.click()} aria-label={logo ? 'Change logo' : 'Add logo'}>
                {logo ? <img src={logo} alt="" /> : <ImagePlus size={18} />}
                <span>{logo ? 'Change' : settings.noLogo ? 'No logo' : 'Logo'}</span>
              </button>
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" hidden onChange={event => { upload(event.target.files?.[0]); event.target.value = ''; }} />
              <label className="tp-input"><span>Brand name</span><input value={settings.brandName} placeholder="Your brand" onChange={event => set({ brandName: event.target.value })} /></label>
            </div>
            {hasLogo && <Segmented label="Logo" value={settings.noLogo ? 'none' : 'show'} onChange={choice => set({ noLogo: choice === 'none' })} options={[{ id: 'show', name: 'Show logo' }, { id: 'none', name: 'No logo' }]} />}
            <div className="tp-field"><span>Accent colour</span><div className="tp-accents">
              {[...new Set([...kitColours.map(hex => hex.toUpperCase()), ...ACCENTS])].slice(0, 9).map(hex => <button type="button" key={hex} aria-label={hex} aria-pressed={settings.accent.toUpperCase() === hex} style={{ background: hex }} onClick={() => set({ accent: hex })} />)}
              <AdvancedColorPopover value={settings.accent} onChange={accent => set({ accent })} colourLibrary={false}><button type="button" className="tp-accent-custom" aria-label="Custom accent colour">+</button></AdvancedColorPopover>
            </div></div>
          </section>
          <section>
            <h3>Details</h3>
            <div className="tp-grid">
              <label className="tp-input"><span>Style number</span><input value={settings.styleNumber} onChange={event => set({ styleNumber: event.target.value })} /></label>
              <label className="tp-input"><span>Season or collection</span><input value={settings.season} placeholder="SS27" onChange={event => set({ season: event.target.value })} /></label>
              <label className="tp-input"><span>Prepared for</span><input value={settings.preparedFor} placeholder="Factory name" onChange={event => set({ preparedFor: event.target.value })} /></label>
              <label className="tp-input"><span>Contact</span><input value={settings.contact} placeholder="Name or email" onChange={event => set({ contact: event.target.value })} /></label>
            </div>
            <Segmented label="Status" value={settings.status} onChange={status => set({ status })} options={[{ id: 'Draft', name: 'Draft' }, { id: 'For sampling', name: 'For sampling' }, { id: 'For production', name: 'For production' }]} />
          </section>
          {(realViewPhotos || canMake) && <section>
            <h3>Real view</h3>
            <Toggle label="Add a Real view page" hint="An AI photo of the finished garment, so the factory sees the look you want" value={realViewOn} onChange={includeRealView => set({ includeRealView })} />
            {realViewOn && <>
              <Segmented label="Sides" value={settings.realViewSides ?? 'both'} onChange={realViewSides => set({ realViewSides })} options={[{ id: 'both', name: 'Front and back' }, { id: 'front', name: 'Front only' }]} />
              <div className="tp-real">
                {realSides.map(view => <figure key={view}>
                  {photos?.[view] ? <img src={photos[view]!.url} alt={`Real view, ${view}`} /> : <span>{photos ? 'Made when you export' : 'Checking…'}</span>}
                  <figcaption>{view === 'front' ? 'Front' : 'Back'}{photos?.[view] && !photos[view]!.current ? (canMake ? ' · updated on export' : ' · older than the design') : ''}</figcaption>
                </figure>)}
              </div>
              {canMake && <p className="tp-note">Always the latest design: if it changed since the last photo, a new one is made when you export (about a minute) and saved to the project.</p>}
            </>}
          </section>}
          <section>
            <h3>Format</h3>
            <div className="tp-grid">
              <Segmented label="Units" value={settings.unit} onChange={unit => set({ unit })} options={[{ id: 'cm', name: 'cm' }, { id: 'in', name: 'inches' }]} />
              <Segmented label="Paper" value={settings.paper} onChange={paper => set({ paper })} options={[{ id: 'A4', name: 'A4' }, { id: 'Letter', name: 'Letter' }]} />
            </div>
            <Toggle label="Order quantities" hint="Sample and bulk sizes" value={settings.includeQuantities} onChange={includeQuantities => set({ includeQuantities })} />
            <Toggle label="Approval boxes" hint="Sign-off for brand and factory" value={settings.includeSignOff} onChange={includeSignOff => set({ includeSignOff })} />
            <Toggle label="Mark as confidential" hint="Printed on every page" value={settings.confidential} onChange={confidential => set({ confidential })} />
            <Toggle label="Separate files (ZIP)" hint="The PDF in a folder with every logo, artwork, patch and label as its own PNG" value={settings.includeFiles !== false} onChange={includeFiles => set({ includeFiles })} />
          </section>
        </div>
        <aside className="tp-summary">
          <div className="tp-preview" style={{ ['--tp-accent' as string]: settings.accent }}>
            <div className="tp-preview-page">
              
              <div className="tp-preview-head">{logo ? <img src={logo} alt="" /> : null}<strong>{settings.brandName || 'Your brand'}</strong><small>{source?.projectName ?? design?.name}</small></div>
              <div className="tp-preview-lines"><i /><i /><i /></div>
              <div className="tp-preview-block"><i /><i /><i /></div>
            </div>
          </div>
          <h3>What’s inside</h3>
          <ol className="tp-sections">{sections.map(section => <li key={section}>{section}</li>)}</ol>
          <h3>Before you send</h3>
          {spec.checks.length ? <ul className="tp-checks">{spec.checks.slice(0, 6).map(check => <li key={check.text} data-level={check.level}>
            {check.level === 'missing' ? <AlertCircle size={13} /> : <Info size={13} />}
            <span>{check.text}</span>
            {onGoTo && <button type="button" onClick={() => { onGoTo(check.section); onClose(); }}>Fix</button>}
          </li>)}</ul> : <p className="tp-ready"><Check size={13} /> Nothing missing. The factory has what it needs.</p>}
          {missing.length > 0 && <p className="tp-note">You can still export. Missing items are marked in the PDF for the factory to confirm.</p>}
        </aside>
      </div>
      <footer className="tp-foot">
        <span>{phase.error ? <em role="alert">{phase.error}</em> : phase.busy ? `${phase.step}…` : `Version ${settings.version} · ${LENGTH_NAMES[settings.length]} · ${settings.paper}`}</span>
        <button type="button" className="tp-secondary" disabled={phase.busy} onClick={onClose}>Cancel</button>
        <button type="button" className="tp-primary" disabled={phase.busy} onClick={() => void run()}><Download size={14} />{phase.busy ? 'Making tech pack' : settings.includeFiles !== false ? 'Download PDF + files' : 'Download PDF'}</button>
      </footer>
    </div>
  </div>, document.body);
}
