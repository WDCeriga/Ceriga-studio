import { Component, Suspense, lazy, memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ProjectGarmentPreview } from './ProjectGarmentPreview';
import { GarmentFlatIcon } from './GarmentFlatIcon';
import { packagingTemplate, type PackagingState } from '../../data/packaging';
import { garmentLabel } from '../../lib/appOverview';
import { STATE_PENDING, saveProjectCover, type ProjectListItem } from '../../lib/projectsDb';
import { requestProjectDesigns } from '../../hooks/useProjects';
import { isZipAsDrawn } from '../../data/importedZips';
import { isRowAsDrawn } from '../../data/importedButtons';
import { shapedState, type ReshapeState } from '../../data/importedReshape';
import type { GarmentDetail } from '../../data/garmentDetails';
import './project-thumb.css';

const ProjectLabelsPreview = lazy(() => import('./ProjectLabelsPreview').then((m) => ({ default: m.ProjectLabelsPreview })));
const ProjectPackagingPreview = lazy(() => import('./ProjectPackagingPreview').then((m) => ({ default: m.ProjectPackagingPreview })));

type Item = Pick<ProjectListItem, 'flow_type' | 'garment_type' | 'state'> & { product_id?: string; id?: string; updated_at?: string; cover?: string };

/** Packaging projects show the packaging itself; everything else shows the garment. */
/** One project's picture failing (an odd or old saved state) must never take the page down with it: show a plain flat instead. */
class ThumbBoundary extends Component<{ type: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { console.warn('Project preview could not be drawn', error); }
  render() { return this.state.failed ? <span className="pt-fallback"><GarmentFlatIcon type={this.props.type} /></span> : this.props.children; }
}

/** Redraws only when the project itself changes (not when its card opens a menu or is hovered). */
export const ProjectThumb = memo(function ProjectThumb({ project, onPicture }: { project: Item; onPicture?: () => void }) {
  const pending = Boolean((project.state as Record<string, unknown> | null)?.[STATE_PENDING]);
  // A project saved with its picture shows that picture: no design download, no drawing. If the picture
  // can't load, the card falls back to drawing the design.
  const [coverFailed, setCoverFailed] = useState(false);
  const cover = project.cover && !coverFailed ? project.cover : null;
  // Project lists load names first; a thumbnail on screen fetches its own design.
  useEffect(() => { if (!cover && pending && project.id) requestProjectDesigns([project.id]); }, [cover, pending, project.id]);
  if (cover) return <span className={project.product_id === 'design-techpack' ? 'pt-snap pt-paper' : 'pt-snap'}><img src={cover} alt="" draggable={false} decoding="async" onError={() => setCoverFailed(true)} /></span>;
  return <ThumbBoundary type={project.garment_type ?? 'tshirt'}><ProjectThumbInner project={project} onPicture={onPicture} /></ThumbBoundary>;
}, (a, b) => a.project === b.project || (a.project.id !== undefined && a.project.id === b.project.id && a.project.updated_at === b.project.updated_at && a.project.state === b.project.state && a.project.cover === b.project.cover));

function ProjectThumbInner({ project, onPicture }: { project: Item; onPicture?: () => void }) {
  // The design is still on its way (project lists load names first): leave the stage empty, never a default garment.
  if ((project.state as Record<string, unknown> | null)?.[STATE_PENDING]) {
    const kept = project.id && project.updated_at ? savedPicture(`${project.id}:${project.updated_at}:front`) : null;
    return kept ? <span className="pt-snap"><img src={kept} alt="" draggable={false} decoding="async" /></span> : <span className="pt-pending" aria-hidden="true" />;
  }
  if (project.product_id === 'design-techpack') { const image=(project.state as {designSpec?:{images?:{src:string;view:string}[]}})?.designSpec?.images?.find(i=>i.view==='front'); return image?<span className="pt-snap pt-paper"><img src={image.src} alt="Original design" draggable={false}/></span>:<span className="pt-pending"/>; }
  if (project.product_id === 'labels') return <Suspense fallback={null}><ProjectLabelsPreview state={project.state} /></Suspense>;
  if (project.flow_type === 'packaging') return <Suspense fallback={null}><ProjectPackagingPreview state={project.state} /></Suspense>;
  return <GarmentThumb project={project} onPicture={onPicture} />;
}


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
type Traced = { lineArtSvg?: string; cleanDrawing?: string; sourceImage?: string; sourceImages?: { front?: string }; manifest?: { frontView?: { lineArtSvg?: string; cleanDrawing?: string } }; parts?: { id: string; view?: string; svg?: string; color?: string; colorable?: boolean }[] };
/** The line drawing over its parts' colours, so a black jacket shows black, not white. Same 2048 frame for both. */
async function colouredTrace(svg: string, parts: NonNullable<Traced['parts']>, colours: Record<string, string | undefined>, main?: string): Promise<Blob | null> {
  const size = 700, canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
  const context = canvas.getContext('2d'); if (!context) return null;
  const draw = (markup: string) => new Promise<HTMLImageElement>((resolve, reject) => { const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' })); const image = new Image(); image.onload = () => { URL.revokeObjectURL(url); resolve(image); }; image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('part')); }; image.src = url; });
  const layer = document.createElement('canvas'); layer.width = layer.height = size; const paint = layer.getContext('2d')!;
  for (const part of parts) {
    const colour = colours[part.id] ?? main ?? part.color; // The Builder's rule: the garment's colour unless the part has its own.
    if (part.view === 'back' || !part.colorable || !part.svg || !colour) continue;
    try { const image = await draw(part.svg); paint.globalCompositeOperation = 'source-over'; paint.clearRect(0, 0, size, size); paint.drawImage(image, 0, 0, size, size); paint.globalCompositeOperation = 'source-in'; paint.fillStyle = colour; paint.fillRect(0, 0, size, size); context.drawImage(layer, 0, 0); } catch { /* one missing part leaves a gap, the outline still shows it */ }
  }
  context.drawImage(await draw(svg), 0, 0, size, size);
  return await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.9));
}
function TracedThumb({ project, stopgap = false }: { project: Item; /** Shown only until the finished design has been drawn, so never kept. */ stopgap?: boolean }) {
  const traced = useMemo(() => (shapedState((project.state ?? undefined) as ReshapeState | undefined) as { importedGarment?: Traced } | undefined)?.importedGarment, [project.state]);
  const svg = traced?.manifest?.frontView?.lineArtSvg || traced?.lineArtSvg;
  const still = traced?.manifest?.frontView?.cleanDrawing || traced?.cleanDrawing || traced?.sourceImages?.front || traced?.sourceImage;
  const [src, setSrc] = useState<string | null>(null);
  const colours = (project.state as { partColors?: Record<string, string | undefined> } | null)?.partColors;
  const main = (project.state as { colors?: { hex?: string }[] } | null)?.colors?.[0]?.hex;
  const finished = useRef(false);
  useEffect(() => {
    finished.current = false;
    if (!svg?.startsWith('<svg')) { setSrc(still ?? null); return; }
    let url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })), live = true;
    const parts = traced?.parts?.filter(part => part.colorable && part.view !== 'back' && part.svg) ?? [];
    if (parts.length) void colouredTrace(svg, parts, colours ?? {}, main).then(blob => { if (!live || !blob) return; URL.revokeObjectURL(url); url = URL.createObjectURL(blob); finished.current = true; setSrc(url); }).catch(() => undefined);
    else finished.current = true;
    setSrc(url);
    return () => { live = false; URL.revokeObjectURL(url); };
  }, [svg, still, traced?.parts, colours, main]);
  // Saved with the project as its picture, so lists stop downloading the (often megabytes of) trace.
  const keep = (img: HTMLImageElement) => {
    // The bare outline shows first: only the coloured picture is kept.
    if (stopgap || !finished.current || !project.id || !project.updated_at || !src?.startsWith('blob:') || !img.naturalWidth) return;
    const k = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * k)); canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
    canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => { if (blob) void saveProjectCover(project.id!, project.updated_at!, blob).catch(() => {}); }, 'image/webp', 0.86);
  };
  if (!src) return <span className="pt-fallback"><GarmentFlatIcon type={project.garment_type} /></span>;
  return <span className="pt-snap"><img src={src} alt="" draggable={false} decoding="async" onLoad={(e) => keep(e.currentTarget)} /></span>;
}

/*
 * Garment thumbnails reuse the Builder canvas, which is heavy (a t-shirt can take a few hundred ms). So:
 * - cards take turns, one garment at a time, so the page stays clickable while they draw;
 * - once drawn, each garment is kept as a small picture per save (this session, and on this device), so
 *   later visits and page changes show it at once.
 */
const pictures = new Map<string, string>();
const SNAP = 'ceriga.thumb.hd4:';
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
      if ((k?.startsWith(`${SNAP}${id}:`) && k !== SNAP + key) || /^ceriga\.thumb\.hd[23]:/.test(k ?? '')) localStorage.removeItem(k!);
    }
    localStorage.setItem(SNAP + key, picture);
  } catch { /* storage full: the session copy still works */ }
}
const turns: Array<() => void> = [];
let drawing = false;
function nextTurn() { if (drawing || !turns.length) return; drawing = true; const run = turns.shift()!; idle(run); }
function waitTurn(run: () => void) { turns.push(run); nextTurn(); return () => { const i = turns.indexOf(run); if (i >= 0) turns.splice(i, 1); }; }
function endTurn() { drawing = false; setTimeout(nextTurn, 0); }

function CachedGarment({ project, view = 'front', onPicture }: { project: Item; view?: 'front' | 'back'; onPicture?: () => void }) {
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
      void import('../../lib/garmentPicture').then(async ({ drawSvgLayers, captureElement, framePicture }) => {
        const box = el.getBoundingClientRect();
        if (!box.width) return;
        // Drawn again on its own, away from this card (and the Builder's interface size), about 1400px across,
        // then framed to the card's shape: every saved picture is the same size and sharpness.
        const ratio = Math.min(5, 1400 / box.width);
        const alone = await import('../../lib/garmentHd').then((m) => m.garmentCanvasHd(project.state as Record<string, unknown>, project.garment_type, 1400, view)).catch(() => null);
        // Artwork (pictures, masks) can't take the fast route: capture it once the long way, then it is kept,
        // so the card never rebuilds the whole design canvas again until the project is saved.
        const drawn = alone ?? await drawSvgLayers(el, ratio) ?? (live ? await captureElement(el, ratio) : null);
        if (!live || !drawn) return;
        const canvas = framePicture(drawn, box.width / box.height);
        const webp = canvas.toDataURL('image/webp', 0.86);
        keepPicture(key, project.id!, webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/png'));
        // Saved with the project too, so every list on every device shows it without drawing.
        if (project.updated_at) canvas.toBlob((blob) => { if (blob) void saveProjectCover(project.id!, project.updated_at!, blob).catch(() => {}).finally(() => onPicture?.()); else onPicture?.(); }, 'image/webp', 0.86);
        else onPicture?.();
      }).catch(() => {});
    }, 250);
    return () => { live = false; window.clearInterval(check); };
  }, [draw, key, project.id]);
  if (picture) return <span className="pt-snap"><img src={picture} alt="" draggable={false} decoding="async" /></span>;
  if (!key) return <ProjectGarmentPreview garmentType={project.garment_type} state={project.state} view={view} />;
  return <span ref={host} className="pt-snap">{draw && <ProjectGarmentPreview garmentType={project.garment_type} state={project.state} view={view} />}</span>;
}

/** An uploaded garment someone has designed on: its outline alone would leave out the artwork, fabrics, labels and moved zips. */
function workedOn(state: unknown): boolean {
  const design = (state ?? {}) as { studioArtwork?: { hidden?: boolean; sketchOnly?: boolean }[]; garmentLabels?: unknown[]; garmentWash?: unknown; fabricAssignments?: { parts?: object }; garmentDetails?: GarmentDetail[]; garmentPanels?: unknown[] };
  return Boolean(design.studioArtwork?.some(element => !element.hidden && !element.sketchOnly) || design.garmentLabels?.length || design.garmentWash || design.garmentPanels?.length
    || Object.keys(design.fabricAssignments?.parts ?? {}).length || design.garmentDetails?.some(detail => !isZipAsDrawn(detail) && !isRowAsDrawn(detail)));
}
/** The finished design, drawn once per save away from the page. Until it is ready the card shows the quick outline picture. */
function WorkedTrace({ project, onPicture }: { project: Item; onPicture?: () => void }) {
  const key = project.id && project.updated_at ? `${project.id}:${project.updated_at}:front` : null;
  const [picture, setPicture] = useState(() => savedPicture(key)), host = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const kept = savedPicture(key);
    setPicture(kept);
    if (kept || !key) return;
    let gone = false;
    const cancel = waitTurn(() => {
      if (gone) { endTurn(); return; }
      void Promise.all([import('../../lib/garmentHd'), import('../../lib/garmentPicture')]).then(async ([{ garmentCanvasHd }, { framePicture }]) => {
        const drawn = await garmentCanvasHd(project.state as Record<string, unknown>, project.garment_type, 1400), box = host.current?.getBoundingClientRect();
        if (gone || !drawn || !box?.width || !box.height) return;
        const canvas = framePicture(drawn, box.width / box.height), webp = canvas.toDataURL('image/webp', 0.86), shown = webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/png');
        keepPicture(key, project.id!, shown); setPicture(shown);
        canvas.toBlob(blob => { if (blob) void saveProjectCover(project.id!, project.updated_at!, blob).catch(() => {}).finally(() => onPicture?.()); else onPicture?.(); }, 'image/webp', 0.86);
      }).catch(() => {}).finally(endTurn);
    });
    return () => { gone = true; cancel(); };
  }, [key]);
  return <span ref={host} className="pt-snap">{picture ? <img src={picture} alt="" draggable={false} decoding="async" /> : <TracedThumb project={project} stopgap />}</span>;
}

/** One face only: no second (back or upload) look on hover, which redrew a whole garment each time. */
function GarmentThumb({ project, onPicture }: { project: Item; onPicture?: () => void }) {
  const imported = (project.state as { importedGarment?: { constructionVersion?: number } } | null)?.importedGarment;
  return imported?.constructionVersion === 2 ? workedOn(project.state) ? <WorkedTrace project={project} onPicture={onPicture} /> : <TracedThumb project={project} /> : <CachedGarment project={project} onPicture={onPicture} />;
}

/** "T-shirt", or for packaging the packaging style ("Kraft paper mailer"). */
export function projectTypeLabel(project: Item): string {
  // A tech pack made from an uploaded design: words only, its picture is already the card.
  if (project.product_id === 'design-techpack') return /^(unknown|other)?$/i.test(String(project.garment_type ?? '').trim()) ? 'Uploaded design' : (label => label.charAt(0).toUpperCase() + label.slice(1))(garmentLabel(project.garment_type));
  if (project.product_id === 'labels') {
    const n = ((project.state as { garmentLabels?: unknown[] } | null)?.garmentLabels ?? []).length;
    return n === 1 ? '1 label' : `${n} labels`;
  }
  // An uploaded garment the reader couldn't name shows as a plain garment, never "unknown".
  if (project.flow_type !== 'packaging') return /^(unknown|other)?$/i.test(String(project.garment_type ?? '').trim()) ? 'Garment' : (label => label.charAt(0).toUpperCase() + label.slice(1))(garmentLabel(project.garment_type));
  const saved = (project.state as { packagingDesign?: PackagingState } | null)?.packagingDesign;
  const design = saved?.designs?.[saved.active];
  return design ? packagingTemplate(design.templateId).name : 'Packaging';
}
