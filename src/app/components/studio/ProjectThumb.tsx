import { Suspense, lazy } from 'react';
import { ProjectGarmentPreview } from './ProjectGarmentPreview';
import { packagingTemplate, type PackagingState } from '../../data/packaging';
import { garmentLabel } from '../../lib/appOverview';
import type { ProjectListItem } from '../../lib/projectsDb';

const ProjectLabelsPreview = lazy(() => import('./ProjectLabelsPreview').then((m) => ({ default: m.ProjectLabelsPreview })));
const ProjectPackagingPreview = lazy(() => import('./ProjectPackagingPreview').then((m) => ({ default: m.ProjectPackagingPreview })));

type Item = Pick<ProjectListItem, 'flow_type' | 'garment_type' | 'state'> & { product_id?: string };

/** Packaging projects show the packaging itself; everything else shows the garment. */
export function ProjectThumb({ project }: { project: Item }) {
  if (project.product_id === 'labels') return <Suspense fallback={null}><ProjectLabelsPreview state={project.state} /></Suspense>;
  if (project.flow_type === 'packaging') return <Suspense fallback={null}><ProjectPackagingPreview state={project.state} /></Suspense>;
  return <ProjectGarmentPreview garmentType={project.garment_type} state={project.state} />;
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
