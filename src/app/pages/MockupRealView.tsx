import { useEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowLeft, Download, RefreshCw, Upload, X } from 'lucide-react';
import { WoolMark } from '../components/assistant/WoolMark';
import { renderRealGarment } from '../components/assistant/transport';
import { ProjectGarmentPreview } from '../components/studio/ProjectGarmentPreview';
import { findRealView, keepRealView } from '../lib/realView';
import { cropMockup, fingerprint, MOCKUP_ACCEPT, MOCKUP_FORMATS, readMockup, type MockupSource } from '../lib/mockupFile';
import { listProjects, formatRelativeTime, type ProjectListItem } from '../lib/projectsDb';
import { builderPath } from '../lib/projectFlow';
import { isSupabaseConfigured } from '../lib/supabaseClient';
import { friendlyError } from '../lib/friendlyError';
import '../../styles/create.css';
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
export function mockupBrief(side: Side, notes: string) {
  return [
    `The customer uploaded their own mockup of a garment (image 1). Photograph this exact garment as a real, finished product.`,
    `Copy its shape, proportions, fit, colours, fabric look, construction, trims and every print, embroidery, patch and label exactly as drawn.`,
    `Ignore everything that is not the garment itself: notes, arrows, callout text, measurements, colour swatches, logos of design tools, rulers, grids and background.`,
    `If more than one view of the garment is shown, photograph only the ${side} view.`,
    notes.trim() ? `Customer's notes (follow them): ${notes.trim().slice(0, 800)}` : '',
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
  const [notes, setNotes] = useState('');
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [over, setOver] = useState(false);
  // The photo's own studio backdrop colour, so the panel continues it instead of framing a box.
  const [shotBg, setShotBg] = useState('');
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
  const clear = () => { abort.current?.abort(); setFile(null); setSource(null); setBox(null); setPhase({ kind: 'idle' }); setReadError(''); };

  const make = async (fresh = false) => {
    if (!source) return;
    abort.current?.abort();
    const controller = new AbortController(); abort.current = controller;
    setPhase({ kind: 'working', started: Date.now() });
    try {
      const reference = cropMockup(source.canvas, box);
      const brief = mockupBrief(side, notes);
      const key = await fingerprint(`${reference}\n${brief}`);
      // The same mockup, framing, side and notes give the same photo back without making (and paying for) it again.
      const kept = fresh ? null : await findRealView(key);
      if (kept) { setPhase({ kind: 'ready', url: kept }); return; }
      const { image } = await renderRealGarment({ reference, brief, view: side }, controller.signal);
      if (controller.signal.aborted) return;
      await keepRealView('mockups', side, key, image).catch(() => undefined);
      setPhase({ kind: 'ready', url: image });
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

  const onDrop = (event: DragEvent) => { event.preventDefault(); setOver(false); const dropped = event.dataTransfer.files?.[0]; if (dropped) void open(dropped); };

  return (
    <div className="cx-page cr mrv">
      <div className="cr-wrap">
        <header className="cr-head">
          <Link to="/create" className="cr-crumb"><ArrowLeft size={13} aria-hidden="true" /> Create</Link>
          <h1 className="cx-title">Mockup to Real view</h1>
          <p className="cx-sub">Turn a mockup into a photo of the real garment.</p>
        </header>

        <div className="cx-tabs mrv-tabs" role="tablist" aria-label="Where the mockup comes from">
          <button type="button" role="tab" className="cx-tab" aria-selected={tab === 'upload'} onClick={() => setTab('upload')}>Upload a mockup</button>
          <button type="button" role="tab" className="cx-tab" aria-selected={tab === 'designs'} onClick={() => setTab('designs')}>From your designs</button>
        </div>

        {tab === 'designs' ? <YourDesigns onOpen={project => navigate(withRealView(builderPath(project.product_id, project.flow_type, project.id)))} /> : (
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
                    <button type="button" className="mrv-chip" onClick={() => void make(true)}><RefreshCw size={13} aria-hidden="true" />New photo</button>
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

            <div className="mrv-bar">
              <div className="mrv-seg" role="radiogroup" aria-label="Side to photograph">
                {(['front', 'back'] as Side[]).map(value => <button key={value} type="button" role="radio" aria-checked={side === value} onClick={() => setSide(value)}>{value === 'front' ? 'Front' : 'Back'}</button>)}
              </div>
              <input className="mrv-notes" type="text" maxLength={800} value={notes} onChange={event => setNotes(event.target.value)}
                onKeyDown={event => { if (event.key === 'Enter' && source && phase.kind !== 'working') void make(); }}
                placeholder="Notes (optional): fabric, wash, anything the mockup doesn’t show" aria-label="Notes" />
              <button type="button" className="mrv-make" disabled={!source || phase.kind === 'working'} onClick={() => void make()}>
                <WoolMark size={14} busy={phase.kind === 'working'} />{phase.kind === 'working' ? 'Making…' : phase.kind === 'ready' ? 'Make again' : 'Make Real view'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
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
  const [projects, setProjects] = useState<ProjectListItem[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!isSupabaseConfigured) { setProjects([]); return; }
    let live = true;
    listProjects().then(list => { if (live) setProjects(list.filter(isGarmentProject)); }).catch(failure => { if (live) { setProjects([]); setError(friendlyError(failure, 'Your designs didn’t load. Refresh to try again.')); } });
    return () => { live = false; };
  }, []);
  if (!projects) return <p className="mrv-empty">Loading your designs…</p>;
  if (error) return <p className="mrv-error" role="alert">{error}</p>;
  if (!projects.length) return <div className="mrv-none"><p>No garment designs yet.</p><Link to="/create/garment" className="cx-btn cx-btn-dark">Design a garment</Link></div>;
  return <>
    <p className="mrv-hint">Pick a design. It opens in the Builder with Real view on.</p>
    <ul className="mrv-designs">{projects.map(project => <li key={project.id}>
      <button type="button" onClick={() => onOpen(project)}>
        <span className="mrv-design-art"><ProjectGarmentPreview garmentType={project.garment_type} state={project.state} /></span>
        <span className="mrv-design-text"><b>{project.name || 'Untitled garment'}</b><small>{formatRelativeTime(project.updated_at)}</small></span>
      </button>
    </li>)}</ul>
  </>;
}
