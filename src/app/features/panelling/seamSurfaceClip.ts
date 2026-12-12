import type {BoundaryLoop, PanellingSeam} from './panellingTypes';

/** A seam belongs to one exposed fabric surface, never the union with its lining. */
export function seamSurfaceClip(seam: PanellingSeam, boundaries: BoundaryLoop[]): string {
  const scoped = seam.parentSurfaceId
    ? boundaries.filter(loop => loop.surfaceId === seam.parentSurfaceId)
    : boundaries;
  return scoped.map(loop => 'M' + loop.points.map(point => point.x + ',' + point.y).join('L') + 'Z').join(' ');
}
