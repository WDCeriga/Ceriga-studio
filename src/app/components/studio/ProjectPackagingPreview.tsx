import { PackagingArtwork } from '../builder/PackagingArtwork';
import type { PackagingState } from '../../data/packaging';

/** Thumbnail of a saved packaging project: the active design, closed, as it ships. */
export function ProjectPackagingPreview({ state }: { state: unknown }) {
  const saved = (state as { packagingDesign?: PackagingState } | null)?.packagingDesign;
  const design = saved?.designs?.[saved.active];
  if (!design) return null;
  return <PackagingArtwork design={design} fit view={design.category === 'box' || design.category === 'none' ? 'closed' : 'front'} />;
}
