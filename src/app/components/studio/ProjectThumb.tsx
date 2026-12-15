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
  if ((project.state as Record<string, unknown> | null)?.[STATE_PENDING]) return <span className="pt-pending" aria-hidden="true" />;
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
  if (!upload && !hasBack) return traced ? <TracedThumb project={project} /> : <ProjectGarmentPreview garmentType={project.garment_type} state={project.state} />;
  return (
    <span ref={ref} className="pt-flip" data-armed={armed || undefined}>
      <span className="pt-face">{traced ? <TracedThumb project={project} /> : <ProjectGarmentPreview garmentType={project.garment_type} state={project.state} />}</span>
      {armed && (
        <span className="pt-face pt-alt">
          {upload
            ? <img src={upload} alt="" draggable={false} />
            : <ProjectGarmentPreview garmentType={project.garment_type} state={project.state} view="back" />}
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
