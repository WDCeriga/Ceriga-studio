import { BackButton } from '../components/ui/BackButton';
import { useEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { Check, ChevronDown, Download, PenLine, RefreshCw, Upload, X } from 'lucide-react';
import { IMPORT_HANDOFF_KEY } from '../components/builder/garmentImport/GarmentImportStudio';
import { WoolMark } from '../components/assistant/WoolMark';
import { renderRealGarment } from '../components/assistant/transport';
import { ProjectThumb } from '../components/studio/ProjectThumb';
import { findRealView, keepRealView } from '../lib/realView';
import { cropMockup, fingerprint, MOCKUP_ACCEPT, MOCKUP_FORMATS, readMockup, type MockupSource } from '../lib/mockupFile';
import { formatRelativeTime, type ProjectListItem } from '../lib/projectsDb';
import { useProjects } from '../hooks/useProjects';
import { builderPath } from '../lib/projectFlow';
import '../../styles/mockup-real-view.css';

type Box = { x: number; y: number; w: number; h: number };
type Side = 'front' | 'back';
type Phase = { kind: 'idle' } | { kind: 'working'; started: number } | { kind: 'ready'; url: string } | { kind: 'error'; message: string };

const STEPS = [
  { from: 0, label: 'Reading your mockup' },
  { from: 4, label: 'Planning the shoot' },
  { from: 18, label: 'Photographing the garment' },
  { from: 50, label: 'Finishing details' },
];

/** What the photo service is told about a mockup the customer brought (it already knows how to shoot a garment). */
/** Changes asked for after the first photo. Each one is a plain instruction to the photo service; everything else stays as drawn. */
export type PhotoChanges = { fabric?: string; colour?: { name: string; hex: string }; construction?: string[] };
export const changeLabel = (changes: PhotoChanges) => [changes.fabric, changes.colour?.name, ...(changes.construction ?? [])].filter(Boolean).join(' · ');
function changeLines(changes: PhotoChanges) {
  const lines = [
    changes.fabric ? `- Fabric: make the whole garment in ${changes.fabric}, with that fabric's real texture, weight and drape.` : '',
    changes.colour ? `- Colour: dye the main fabric ${changes.colour.name} (${changes.colour.hex}). Keep every print, embroidery, patch and label in its own colours.` : '',
    changes.construction?.length ? `- Construction: ${changes.construction.join('; ')}.` : '',
  ].filter(Boolean);
  return lines.length ? ['Change only these things. Keep everything else exactly as in image 1: shape, proportions, prints, labels and trims.', ...lines] : [];
}

/** 'match': this side's photo follows the finished photo of the other side, which is sent with it. */
export function mockupBrief(side: Side, notes: string, changes: PhotoChanges = {}, match = false) {
  return [
    `The customer uploaded their own mockup of a garment (image 1). Photograph this exact garment as a real, finished product.`,
    `Copy its shape, proportions, fit, colours, fabric look, construction, trims and every print, embroidery, patch and label exactly as drawn.`,
    `Copy every colour fade or gradient exactly where it is drawn: the same light and dark areas, direction and strength, made as a real fabric fade, not a flat single colour.`,
    `Ignore everything that is not the garment itself: notes, arrows, callout text, measurements, colour swatches, logos of design tools, rulers, grids and background.`,
    `If more than one view of the garment is shown, photograph only the ${side} view.`,
    match ? `If the mockup does not show the ${side}, photograph the ${side} of this same garment, worked out from the side that is shown. Do not copy prints, pockets or closures that belong to the other side unless the notes ask for them.` : '',
    notes.trim() ? `Customer's notes (follow them): ${notes.trim().slice(0, 800)}` : '',
    ...changeLines(changes),
  ].filter(Boolean).join('\n');
}

const isGarmentProject = (project: ProjectListItem) => !['labels', 'packaging', 'artwork'].includes(project.product_id) && project.flow_type !== 'packaging';

export function MockupRealView() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<'upload' | 'designs'>('upload');
  const [file, setFile] = useState<File | null>(null);
  const [source, setSource] = useState<MockupSource | null>(null);
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState('');
  const [box, setBox] = useState<Box | null>(null);
  const [side, setSide] = useState<Side>('front');
  // The other side is made by itself once the first photo is back, so it matches it.
  const [second, setSecond] = useState<{ side: Side; state: 'working' | 'failed' } | null>(null);
  const [notes, setNotes] = useState('');
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [over, setOver] = useState(false);
  // The photo's own studio backdrop colour, so the panel continues it instead of framing a box.
  const [shotBg, setShotBg] = useState('');
  const [changes, setChanges] = useState<PhotoChanges>({});
  // Every photo made from this mockup, so the customer can compare and go back to one.
  const [versions, setVersions] = useState<{ url: string; label: string; side: Side; changes: PhotoChanges }[]>([]);
  const [made, setMade] = useState<PhotoChanges>({});
  const abort = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const preview = useMemo(() => source?.canvas.toDataURL('image/jpeg', 0.85) ?? '', [source]);

  useEffect(() => () => abort.current?.abort(), []);

  const open = async (next: File, page = 1) => {
    setReading(true); setReadError('');
    try {
      const read = await readMockup(next, page);
      setFile(next); setSource(read); if (page === 1) setBox(null);
      setPhase(current => current.kind === 'working' ? current : { kind: 'idle' });
    } catch (error) { setReadError(error instanceof Error && error.message ? error.message : 'We couldn’t open this file. Export the mockup as PNG or JPG and try again.'); }
    finally { setReading(false); }
  };
  const clear = () => { abort.current?.abort(); setFile(null); setSource(null); setBox(null); setPhase({ kind: 'idle' }); setReadError(''); setVersions([]); setChanges({}); setMade({}); setSecond(null); };
  const show = (url: string, used: PhotoChanges, side: Side, quietly = false) => {
    if (!quietly) { setPhase({ kind: 'ready', url }); setMade(used); }
    const label = changeLabel(used) || 'Original';
    setVersions(list => list.some(version => version.url === url) ? list : [...list, { url, label, side, changes: used }].slice(-8));
  };

  const otherSide = async (photo: string, reference: string, used: PhotoChanges, controller: AbortController) => {
    const other: Side = side === 'front' ? 'back' : 'front';
    setSecond({ side: other, state: 'working' });
    try {
      const brief = mockupBrief(other, notes, used, true), key = await fingerprint(`${reference}\n${brief}\n${await fingerprint(photo)}`), kept = await findRealView(key);
      const image = kept ?? (await renderRealGarment({ reference, brief, view: other, otherSide: await asPicture(photo) }, controller.signal)).image;
      if (controller.signal.aborted) return;
      if (!kept) await keepRealView('mockups', other, key, image).catch(() => undefined);
      show(image, used, other, true); setSecond(null);
    } catch { if (!controller.signal.aborted) setSecond({ side: other, state: 'failed' }); }
  };
  const make = async (fresh = false, used: PhotoChanges = changes) => {
    if (!source) return;
    abort.current?.abort();
    const controller = new AbortController(); abort.current = controller;
    setPhase({ kind: 'working', started: Date.now() }); setSecond(null);
    try {
      const reference = cropMockup(source.canvas, box);
      const brief = mockupBrief(side, notes, used);
      const key = await fingerprint(`${reference}\n${brief}`);
      // The same mockup, framing, side and notes give the same photo back without making (and paying for) it again.
      const kept = fresh ? null : await findRealView(key);
      if (kept) { show(kept, used, side); await otherSide(kept, reference, used, controller); return; }
      const { image } = await renderRealGarment({ reference, brief, view: side }, controller.signal);
      if (controller.signal.aborted) return;
      await keepRealView('mockups', side, key, image).catch(() => undefined);
      show(image, used, side);
      await otherSide(image, reference, used, controller);
    } catch (error) {
      if (controller.signal.aborted) return;
      setPhase({ kind: 'error', message: error instanceof Error && error.message ? error.message : 'The photo wasn’t made. Please try again.' });
    }
  };
  const cancel = () => { abort.current?.abort(); setPhase({ kind: 'idle' }); };

  const download = () => {
    if (phase.kind !== 'ready') return;
    const link = document.createElement('a');
    link.href = phase.url; link.download = `${source?.name || 'mockup'} real view ${side}.jpg`;
    document.body.appendChild(link); link.click(); link.remove();
  };

  // The photo goes to the garment importer as its front image; the changes become the description and tech pack notes.
  const editable = () => {
    if (phase.kind !== 'ready') return;
    const name = `${source?.name || 'Mockup'} real view`;
    const pick = (wanted: Side) => [...versions].reverse().find(version => version.side === wanted && changeLabel(version.changes) === changeLabel(made))?.url;
    const front = pick('front') ?? phase.url, back = pick('back');
    sessionStorage.setItem(IMPORT_HANDOFF_KEY, JSON.stringify({ src: front, name: `${name}.jpg`, ...(back ? { back } : {}), notes: [changeLabel(made), notes.trim()].filter(Boolean).join('. ') }));
    navigate(`/builder/sh-001?import=design&workflow=editable&builder=redesign&name=${encodeURIComponent(source?.name || 'Real view garment')}`);
  };

  const onDrop = (event: DragEvent) => { event.preventDefault(); setOver(false); const dropped = event.dataTransfer.files?.[0]; if (dropped) void open(dropped); };

  return (
    <div className="cx mrv mrv-full">
      <header className="mrv-top">
        <BackButton to="/create" iconOnly>Back to Create</BackButton>
        <h1 className="mrv-title">Mockup to Real view</h1>
        <div className="mrv-switch" role="tablist" aria-label="Where the mockup comes from">
          <button type="button" role="tab" aria-selected={tab === 'upload'} onClick={() => setTab('upload')}>Upload a mockup</button>
          <button type="button" role="tab" aria-selected={tab === 'designs'} onClick={() => setTab('designs')}>From your designs</button>
        </div>
      </header>

      <main className="mrv-main">
        {tab === 'designs' ? <div className="mrv-designs-wrap"><YourDesigns onOpen={project => navigate(withRealView(builderPath(project.product_id, project.flow_type, project.id)))} /></div> : (
          <div className="mrv-studio">
            <div className="mrv-panels">
              <section className="mrv-panel" aria-label="Your mockup" data-empty={!source || undefined} data-over={over || undefined}
                data-illustrator="raw" onDragOver={event => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={onDrop}>
                <header className="mrv-panel-head">
                  <span className="mrv-panel-label">Mockup</span>
                  {source && <>
                    <span className="mrv-file" title={file?.name}>{file?.name}</span>
                    {source.pages > 1 && <select className="mrv-page" aria-label="Page" value={source.page} onChange={event => file && void open(file, Number(event.target.value))} disabled={reading}>
                      {Array.from({ length: source.pages }, (_, i) => <option key={i} value={i + 1}>Page {i + 1} of {source.pages}</option>)}
                    </select>}
                    <button type="button" className="mrv-chip" onClick={() => input.current?.click()}>Replace</button>
                    <button type="button" className="mrv-chip mrv-chip-icon" aria-label="Remove mockup" onClick={clear}><X size={14} /></button>
                  </>}
                </header>
                <div className="mrv-panel-body">
                  {!source ? (
                    <div className="mrv-drop">
                      <span className="mrv-drop-icon"><Upload size={18} aria-hidden="true" /></span>
                      <strong>{reading ? 'Opening your file…' : 'Drop your mockup here'}</strong>
                      <small>{MOCKUP_FORMATS}</small>
                      <button type="button" className="cx-btn cx-btn-dark" disabled={reading} onClick={() => input.current?.click()}>Choose file</button>
                      {readError && <p className="mrv-error" role="alert">{readError}</p>}
                    </div>
                  ) : <Framer src={preview} box={box} onBox={setBox} />}
                </div>
                {source && <footer className="mrv-panel-foot">
                  {box ? <>Only the framed area is used · <button type="button" className="mrv-link" onClick={() => setBox(null)}>Use whole mockup</button></> : 'Drag to frame one garment'}
                </footer>}
                <input ref={input} type="file" accept={MOCKUP_ACCEPT} data-illustrator="raw" className="sr-only" aria-label="Choose a mockup file"
                  onChange={event => { const picked = event.target.files?.[0]; event.target.value = ''; if (picked) void open(picked); }} />
              </section>

              <section className="mrv-panel" aria-label="Real view" data-phase={phase.kind} style={phase.kind === 'ready' && shotBg ? { background: shotBg } : undefined}>
                <header className="mrv-panel-head">
                  <span className="mrv-panel-label">Real view</span>
                  {phase.kind === 'ready' && <>
                    <span className="mrv-file">{side === 'front' ? 'Front' : 'Back'}</span>
                    <button type="button" className="mrv-chip" onClick={download}><Download size={13} aria-hidden="true" />Download</button>
                    <button type="button" className="mrv-chip" onClick={() => void make(true, made)}><RefreshCw size={13} aria-hidden="true" />Try again</button>
                    <button type="button" className="mrv-chip" onClick={editable}><PenLine size={13} aria-hidden="true" />Make it editable</button>
                  </>}
                </header>
                <div className="mrv-panel-body">
                  {phase.kind === 'idle' && <p className="mrv-empty">{source ? 'Ready when you are' : 'Your photo appears here'}</p>}
                  {phase.kind === 'working' && <Working started={phase.started} onCancel={cancel} />}
                  {phase.kind === 'error' && <div className="mrv-failed" role="alert"><p>{phase.message}</p><button type="button" className="cx-btn cx-btn-line cx-btn-sm" onClick={() => void make()}>Try again</button></div>}
                  {phase.kind === 'ready' && <img className="mrv-shot" crossOrigin="anonymous" src={phase.url} alt={`Real view of the ${side} of your garment`} onLoad={event => setShotBg(backdropOf(event.currentTarget))} />}
                </div>
                <footer className="mrv-panel-foot">AI photo for preview. Your mockup and tech pack are what get made.</footer>
              </section>
            </div>

            {(versions.length > 1 || second) && <div className="mrv-versions" role="list" aria-label="Photos made">{versions.map(version =>
              <button key={version.url} type="button" role="listitem" aria-pressed={phase.kind === 'ready' && phase.url === version.url}
                onClick={() => { setSide(version.side); setPhase({ kind: 'ready', url: version.url }); setMade(version.changes); }}>
                <img src={version.url} alt="" /><span>{version.side === 'front' ? 'Front' : 'Back'}{version.label === 'Original' ? '' : ` · ${version.label}`}</span>
              </button>)}
              {second && <span className="mrv-second" role="status">{second.state === 'working' ? <><WoolMark size={13} busy />Making the {second.side} to match</> : <>The {second.side} wasn’t made. <button type="button" className="mrv-link" onClick={() => void make(false, made)}>Try again</button></>}</span>}
              </div>}
            {(phase.kind === 'ready' || versions.length > 0) && <ChangeBar changes={changes} onChange={setChanges} busy={phase.kind === 'working'} onApply={() => void make(false, changes)} />}

            <div className="mrv-bar">
              <div className="mrv-seg" role="radiogroup" aria-label="Side to photograph">
                {(['front', 'back'] as Side[]).map(value => <button key={value} type="button" role="radio" aria-checked={side === value} onClick={() => { setSide(value); const last = [...versions].reverse().find(version => version.side === value && changeLabel(version.changes) === changeLabel(made)); if (last && phase.kind === 'ready') setPhase({ kind: 'ready', url: last.url }); }}>{value === 'front' ? 'Front' : 'Back'}</button>)}
              </div>
              <input className="mrv-notes" type="text" maxLength={800} value={notes} onChange={event => setNotes(event.target.value)}
                onKeyDown={event => { if (event.key === 'Enter' && source && phase.kind !== 'working') void make(false, phase.kind === 'ready' ? made : {}); }}
                placeholder="Notes (optional): fabric, wash, anything the mockup doesn’t show" aria-label="Notes" />
              <button type="button" className="mrv-make" disabled={!source || phase.kind === 'working'} onClick={() => void make(false, phase.kind === 'ready' ? made : {})}>
                <WoolMark size={14} busy={phase.kind === 'working'} />{phase.kind === 'working' ? 'Making…' : phase.kind === 'ready' ? 'Update photo' : 'Make Real view'}
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

/** A kept photo can be a link; the photo service needs the picture itself. */
async function asPicture(url: string) {
  if (url.startsWith('data:')) return url;
  const blob = await (await fetch(url)).blob();
  return new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(reader.error); reader.readAsDataURL(blob); });
}

/** Average colour of the photo's four corners (its studio backdrop). */
function backdropOf(image: HTMLImageElement) {
  try {
    const canvas = document.createElement('canvas'); canvas.width = 16; canvas.height = 16;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    context.drawImage(image, 0, 0, 16, 16);
    const pixels = [[0, 0], [15, 0], [0, 15], [15, 15]].map(([x, y]) => context.getImageData(x, y, 1, 1).data);
    const mean = (i: number) => Math.round(pixels.reduce((sum, p) => sum + p[i], 0) / pixels.length);
    return `rgb(${mean(0)}, ${mean(1)}, ${mean(2)})`;
  } catch { return ''; }
}

function withRealView(path: string) { return path + (path.includes('?') ? '&' : '?') + 'realView=1'; }

/** Drag on the mockup to frame the garment. Fractions of the picture, so it holds at any size. */
function Framer({ src, box, onBox }: { src: string; box: Box | null; onBox: (box: Box | null) => void }) {
  const area = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const point = (event: ReactPointerEvent) => {
    const r = area.current!.getBoundingClientRect();
    return { x: Math.max(0, Math.min(1, (event.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (event.clientY - r.top) / r.height)) };
  };
  const down = (event: ReactPointerEvent<HTMLDivElement>) => { if (event.button !== 0) return; event.currentTarget.setPointerCapture(event.pointerId); start.current = point(event); };
  const move = (event: ReactPointerEvent) => {
    if (!start.current) return;
    const p = point(event), s = start.current;
    if (Math.abs(p.x - s.x) < .01 && Math.abs(p.y - s.y) < .01) return;
    onBox({ x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) });
  };
  const up = () => { start.current = null; if (box && (box.w < .04 || box.h < .04)) onBox(null); };
  return <div className="mrv-frame" data-framed={box ? true : undefined} ref={area} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
    <img src={src} alt="Your mockup" draggable={false} />
    {box && <span className="mrv-box" style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }} aria-hidden="true" />}
  </div>;
}

function Working({ started, onCancel }: { started: number; onCancel: () => void }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const seconds = Math.floor((now - started) / 1000);
  const current = STEPS.reduce((at, step, index) => seconds >= step.from ? index : at, 0);
  return <div className="mrv-working" role="status" aria-live="polite">
    <WoolMark size={22} busy />
    <ol>{STEPS.map((step, index) => <li key={step.label} data-state={index < current ? 'done' : index === current ? 'now' : 'next'}>{step.label}</li>)}</ol>
    <p>Usually about a minute · {seconds}s</p>
    <button type="button" className="cx-btn cx-btn-line cx-btn-sm" onClick={onCancel}>Cancel</button>
  </div>;
}

function YourDesigns({ onOpen }: { onOpen: (project: ProjectListItem) => void }) {
  const { projects: all, loading } = useProjects();
  const projects = loading ? null : all.filter(isGarmentProject);
  if (!projects) return <p className="mrv-empty">Loading your designs…</p>;
  if (!projects.length) return <div className="mrv-none"><p>No garment designs yet.</p><Link to="/create/garment" className="cx-btn cx-btn-dark">Design a garment</Link></div>;
  return <>
    <p className="mrv-hint">Pick a design. It opens in the Builder with Real view on.</p>
    <ul className="mrv-designs">{projects.map(project => <li key={project.id}>
      <button type="button" onClick={() => onOpen(project)}>
        <span className="mrv-design-art"><ProjectThumb project={project} /></span>
        <span className="mrv-design-text"><b>{project.name || 'Untitled garment'}</b><small>{formatRelativeTime(project.updated_at)}</small></span>
      </button>
    </li>)}</ul>
  </>;
}

const FABRICS = ['Cotton jersey', 'Heavyweight cotton', 'French terry', 'Brushed fleece', 'Waffle knit', 'Corduroy', 'Denim', 'Nylon', 'Linen'];
const COLOURS: [string, string][] = [['Black', '#111111'], ['White', '#F5F4F0'], ['Heather grey', '#9A9A97'], ['Navy', '#1F2A44'], ['Olive', '#5B5E3A'], ['Sand', '#CDBB9A'], ['Burgundy', '#5E1A24'], ['Forest green', '#22392C'], ['Cream', '#EDE6D3'], ['Washed blue', '#7E93A8']];
const CONSTRUCTION = ['Raw hem', 'Ribbed cuffs and hem', 'Contrast stitching', 'Garment-dyed wash', 'Vintage fade', 'Oversized fit', 'Cropped length', 'Dropped shoulders'];

/** Fabric, colour and construction changes for the next photo. Chosen changes stay until the customer clears them. */
function ChangeBar({ changes, onChange, onApply, busy }: { changes: PhotoChanges; onChange: (changes: PhotoChanges) => void; onApply: () => void; busy: boolean }) {
  const [open, setOpen] = useState<null | 'fabric' | 'colour' | 'construction'>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(null); };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(null); };
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key); };
  }, [open]);
  const construction = changes.construction ?? [];
  const label = { fabric: changes.fabric ?? 'Fabric', colour: changes.colour?.name ?? 'Colour', construction: construction.length ? construction.length === 1 ? construction[0] : `${construction.length} changes` : 'Construction' };
  const set = { fabric: Boolean(changes.fabric), colour: Boolean(changes.colour), construction: construction.length > 0 };
  return <div className="mrv-change" ref={root}>
    <span className="mrv-change-label">Change</span>
    {(['fabric', 'colour', 'construction'] as const).map(kind => <div className="mrv-pick" key={kind}>
      <button type="button" className="mrv-pick-btn" aria-expanded={open === kind} aria-haspopup="menu" data-set={set[kind] || undefined} onClick={() => setOpen(open === kind ? null : kind)}>
        {kind === 'colour' && changes.colour && <i className="mrv-dot" style={{ background: changes.colour.hex }} aria-hidden="true" />}{label[kind]}<ChevronDown size={13} aria-hidden="true" />
      </button>
      {open === kind && <div className="mrv-menu" role="menu" data-kind={kind}>
        {kind === 'fabric' && FABRICS.map(fabric => <button key={fabric} type="button" role="menuitemradio" aria-checked={changes.fabric === fabric}
          onClick={() => { onChange({ ...changes, fabric: changes.fabric === fabric ? undefined : fabric }); setOpen(null); }}>{fabric}{changes.fabric === fabric && <Check size={13} aria-hidden="true" />}</button>)}
        {kind === 'colour' && COLOURS.map(([name, hex]) => <button key={name} type="button" role="menuitemradio" aria-checked={changes.colour?.name === name}
          onClick={() => { onChange({ ...changes, colour: changes.colour?.name === name ? undefined : { name, hex } }); setOpen(null); }}><i className="mrv-dot" style={{ background: hex }} aria-hidden="true" />{name}</button>)}
        {kind === 'construction' && CONSTRUCTION.map(item => <button key={item} type="button" role="menuitemcheckbox" aria-checked={construction.includes(item)}
          onClick={() => onChange({ ...changes, construction: construction.includes(item) ? construction.filter(value => value !== item) : [...construction, item] })}>{item}{construction.includes(item) && <Check size={13} aria-hidden="true" />}</button>)}
      </div>}
    </div>)}
    {changeLabel(changes) && <button type="button" className="mrv-clear" onClick={() => onChange({})}>Clear</button>}
    <button type="button" className="mrv-apply" disabled={busy || !changeLabel(changes)} onClick={onApply}>Apply changes</button>
  </div>;
}
