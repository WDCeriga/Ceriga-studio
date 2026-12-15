import { Component, Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react';
import { ProjectGarmentPreview } from './ProjectGarmentPreview';
import { GarmentFlatIcon } from './GarmentFlatIcon';
import { packagingTemplate, type PackagingState } from '../../data/packaging';
import { garmentLabel } from '../../lib/appOverview';
import { STATE_PENDING, type ProjectListItem } from '../../lib/projectsDb';
import './project-thumb.css';

const ProjectLabelsPreview = lazy(() => import('./ProjectLabelsPreview').then((m) => ({ default: m.ProjectLabelsPreview })));
const ProjectPackagingPreview = lazy(() => import('./ProjectPackagingPreview').then((m) => ({ default: m.ProjectPackagingPreview })));

type Item = Pick<ProjectListItem, 'flow_type' | 'garment_type' | 'state'> & { product_id?: string };

/** Packaging projects show the packaging itself; everything else shows the garment. */
/** One project's picture failing (an odd or old saved state) must never take the page down with it: show a plain flat instead. */
class ThumbBoundary extends Component<{ type: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { console.warn('Project preview could not be drawn', error); }
  render() { return this.state.failed ? <span className="pt-fallback"><GarmentFlatIcon type={this.props.type} /></span> : this.props.children; }
}

export function ProjectThumb({ project }: { project: Item }) {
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
  const upload = imported ? [imported.sourceImages?.front, imported.sourceImage].find(isImage) : undefined;
  const hasBack = !imported;
  if (!upload && !hasBack) return <ProjectGarmentPreview garmentType={project.garment_type} state={project.state} />;
  return (
    <span ref={ref} className="pt-flip" data-armed={armed || undefined}>
      <span className="pt-face"><ProjectGarmentPreview garmentType={project.garment_type} state={project.state} /></span>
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
