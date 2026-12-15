import { Component, Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react';
import { ProjectGarmentPreview } from './ProjectGarmentPreview';
import { GarmentFlatIcon } from './GarmentFlatIcon';
import { packagingTemplate, type PackagingState } from '../../data/packaging';
import { garmentLabel } from '../../lib/appOverview';
import { STATE_PENDING, type ProjectListItem } from '../../lib/projectsDb';
import { requestProjectDesigns } from '../../hooks/useProjects';
import './project-thumb.css';

const ProjectLabelsPreview = lazy(() => import('./ProjectLabelsPreview').then((m) => ({ default: m.ProjectLabelsPreview })));
const ProjectPackagingPreview = lazy(() => import('./ProjectPackagingPreview').then((m) => ({ default: m.ProjectPackagingPreview })));

type Item = Pick<ProjectListItem, 'flow_type' | 'garment_type' | 'state'> & { product_id?: string; id?: string; updated_at?: string };

/** Packaging projects show the packaging itself; everything else shows the garment. */
/** One project's picture failing (an odd or old saved state) must never take the page down with it: show a plain flat instead. */
class ThumbBoundary extends Component<{ type: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { console.warn('Project preview could not be drawn', error); }
  render() { return this.state.failed ? <span className="pt-fallback"><GarmentFlatIcon type={this.props.type} /></span> : this.props.children; }
}

export function ProjectThumb({ project }: { project: Item }) {
  const pending = Boolean((project.state as Record<string, unknown> | null)?.[STATE_PENDING]);
  // Project lists load names first; a thumbnail on screen fetches its own design.
  useEffect(() => { if (pending && project.id) requestProjectDesigns([project.id]); }, [pending, project.id]);
  return <ThumbBoundary type={project.garment_type ?? 'tshirt'}><ProjectThumbInner project={project} /></ThumbBoundary>;
}

function ProjectThumbInner({ project }: { project: Item }) {
  // The design is still on its way (project lists load names first): leave the stage empty, never a default garment.
  if ((project.state as Record<string, unknown> | null)?.[STATE_PENDING]) {
    const kept = project.id && project.updated_at ? savedPicture(`${project.id}:${project.updated_at}:front`) : null;
    return kept ? <span className="pt-snap"><img src={kept} alt="" draggable={false} decoding="async" /></span> : <span className="pt-pending" aria-hidden="true" />;
  }
  if (project.product_id === 'labels') return <Suspense fallback={null}><ProjectLabelsPreview state={project.state} /></Suspense>;
  if (project.flow_type === 'packaging') return <Suspense fallback={null}><ProjectPackagingPreview state={project.state} /></Suspense>;
  return <GarmentThumb project={project} />;
}

const isImage = (v: unknown): v is string => typeof v === 'string' && /^(data:image\/|https?:|blob:)/.test(v);

/**
 * The garment as the Builder draws it. On hover it shows a second look:
 * the original upload for uploaded garments, otherwise the back of the garment.
 * The second look is only drawn after the first hover.
 */
/*
 * Garments traced from an upload can hold thousands of drawn paths: rebuilding one in a list card blocks the
 * page for seconds. Lists show the trace's own saved line drawing as a plain picture instead (the browser
 * decodes images off the main thread); the Builder still draws the full garment.
 */
type Traced = { lineArtSvg?: string; cleanDrawing?: string; sourceImage?: string; sourceImages?: { front?: string }; manifest?: { frontView?: { lineArtSvg?: string; cleanDrawing?: string } } };
function TracedThumb({ project }: { project: Item }) {
  const traced = (project.state as { importedGarment?: Traced } | null)?.importedGarment;
  const svg = traced?.manifest?.frontView?.lineArtSvg || traced?.lineArtSvg;
  const still = traced?.manifest?.frontView?.cleanDrawing || traced?.cleanDrawing || traced?.sourceImages?.front || traced?.sourceImage;
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!svg?.startsWith('<svg')) { setSrc(still ?? null); return; }
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [svg, still]);
  if (!src) return <span className="pt-fallback"><GarmentFlatIcon type={project.garment_type} /></span>;
  return <span className="pt-snap"><img src={src} alt="" draggable={false} decoding="async" /></span>;
}

/*
 * Garment thumbnails reuse the Builder canvas, which is heavy (a t-shirt can take a few hundred ms). So:
 * - cards take turns, one garment at a time, so the page stays clickable while they draw;
 * - once drawn, each garment is kept as a small picture per save (this session, and on this device), so
 *   later visits and page changes show it at once.
 */
const pictures = new Map<string, string>();
const SNAP = 'ceriga.thumb:';
const idle = (run: () => void) => { if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(run, { timeout: 400 }); else setTimeout(run, 30); };
function savedPicture(key: string | null): string | null {
  if (!key) return null;
  const kept = pictures.get(key);
  if (kept) return kept;
  try { const stored = localStorage.getItem(SNAP + key); if (stored) pictures.set(key, stored); return stored; } catch { return null; }
}
function keepPicture(key: string, id: string, picture: string) {
  pictures.set(key, picture);
  try {
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const k = localStorage.key(i);
      if (k?.startsWith(`${SNAP}${id}:`) && k !== SNAP + key) localStorage.removeItem(k);
    }
    localStorage.setItem(SNAP + key, picture);
  } catch { /* storage full: the session copy still works */ }
}
const turns: Array<() => void> = [];
let drawing = false;
function nextTurn() { if (drawing || !turns.length) return; drawing = true; const run = turns.shift()!; idle(run); }
function waitTurn(run: () => void) { turns.push(run); nextTurn(); return () => { const i = turns.indexOf(run); if (i >= 0) turns.splice(i, 1); }; }
function endTurn() { drawing = false; setTimeout(nextTurn, 0); }

function CachedGarment({ project, view = 'front' }: { project: Item; view?: 'front' | 'back' }) {
  const key = project.id && project.updated_at ? `${project.id}:${project.updated_at}:${view}` : null;
  const [picture, setPicture] = useState(() => savedPicture(key));
  const [draw, setDraw] = useState(false);
  const host = useRef<HTMLSpanElement>(null);
  const turn = useRef(false);
  const release = () => { if (turn.current) { turn.current = false; endTurn(); } };
  useEffect(() => {
    const kept = savedPicture(key);
    setPicture(kept);
    if (kept) return;
    setDraw(false);
    let gone = false;
    // A card that left before its turn came passes the turn straight on.
    const cancel = waitTurn(() => { if (gone) { endTurn(); return; } turn.current = true; setDraw(true); });
    return () => { gone = true; cancel(); release(); };
  }, [key]);
  useEffect(() => {
    if (!draw || !key || !project.id) return;
    let live = true;
    // Hand the turn on once this garment has painted, then keep a picture of it when its parts stop arriving.
    requestAnimationFrame(() => requestAnimationFrame(release));
    const el = host.current;
    let last = -1, steady = 0, tries = 0;
    const check = window.setInterval(() => {
      if (!live || !el) return;
      const size = el.querySelectorAll('*').length;
      steady = size === last && size > 20 ? steady + 1 : 0;
      last = size;
      tries += 1;
      if (steady < 2 && tries < 16) return;
      window.clearInterval(check);
      if (steady < 2) return;
      void import('../../lib/garmentPicture').then(async ({ drawSvgLayers }) => {
        const box = el.getBoundingClientRect();
        const canvas = box.width ? await drawSvgLayers(el, Math.min(2, 520 / box.width)) : null;
        if (!live || !canvas) return;
        const webp = canvas.toDataURL('image/webp', 0.86);
        keepPicture(key, project.id!, webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/png'));
      }).catch(() => {});
    }, 250);
    return () => { live = false; window.clearInterval(check); };
  }, [draw, key, project.id]);
  if (picture) return <span className="pt-snap"><img src={picture} alt="" draggable={false} decoding="async" /></span>;
  if (!key) return <ProjectGarmentPreview garmentType={project.garment_type} state={project.state} view={view} />;
  return <span ref={host} className="pt-snap">{draw && <ProjectGarmentPreview garmentType={project.garment_type} state={project.state} view={view} />}</span>;
}

function GarmentThumb({ project }: { project: Item }) {
  const [armed, setArmed] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  // Arm when the pointer reaches the card, not just the picture, so the second look is ready in time.
  useEffect(() => {
    const card = ref.current?.closest('a, button') ?? ref.current;
    if (!card || armed) return;
    const on = () => setArmed(true);
    card.addEventListener('pointerenter', on);
    card.addEventListener('focusin', on);
    return () => { card.removeEventListener('pointerenter', on); card.removeEventListener('focusin', on); };
  }, [armed]);
  const imported = (project.state as { importedGarment?: { sourceImages?: { front?: string }; sourceImage?: string } } | null)?.importedGarment;
  const traced = (imported as { constructionVersion?: number } | undefined)?.constructionVersion === 2;
  const upload = imported ? [imported.sourceImages?.front, imported.sourceImage].find(isImage) : undefined;
  const hasBack = !imported;
  if (!upload && !hasBack) return traced ? <TracedThumb project={project} /> : <CachedGarment project={project} />;
  return (
    <span ref={ref} className="pt-flip" data-armed={armed || undefined}>
      <span className="pt-face">{traced ? <TracedThumb project={project} /> : <CachedGarment project={project} />}</span>
      {armed && (
        <span className="pt-face pt-alt">
          {upload
            ? <img src={upload} alt="" draggable={false} />
            : <CachedGarment project={project} view="back" />}
          <span className="pt-tag">{upload ? 'Your upload' : 'Back'}</span>
        </span>
      )}
    </span>
  );
}

/** "T-shirt", or for packaging the packaging style ("Kraft paper mailer"). */
export function projectTypeLabel(project: Item) {
  if (project.product_id === 'labels') {
    const n = ((project.state as { garmentLabels?: unknown[] } | null)?.garmentLabels ?? []).length;
    return n === 1 ? '1 label' : `${n} labels`;
  }
  if (project.flow_type !== 'packaging') return garmentLabel(project.garment_type);
  const saved = (project.state as { packagingDesign?: PackagingState } | null)?.packagingDesign;
  const design = saved?.designs?.[saved.active];
  return design ? packagingTemplate(design.templateId).name : 'Packaging';
}
