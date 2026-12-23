import {pointInSurface} from './panellingGeometry';
import {pointOnCurve} from './panellingSeams';
import type {BoundaryLoop, PanellingPoint, PanellingSeam, SeamAnchor} from './panellingTypes';

/** Points along a seam, away from its ends: the ends sit on panel edges, where inside or outside is a coin toss. */
function seamSamples(anchors: SeamAnchor[]): PanellingPoint[] {
  return anchors.slice(1).flatMap((anchor, index) => [.1, .3, .5, .7, .9].map(t => pointOnCurve(anchors[index], anchor, t)));
}

/** The fabric piece most of a seam runs through. Uploaded garments name their own pieces, so there is no default. */
export function surfaceForSeam(anchors: SeamAnchor[], boundaries: BoundaryLoop[]): string | undefined {
  const samples = seamSamples(anchors);
  let best: string | undefined, most = 0;
  for (const id of new Set(boundaries.flatMap(loop => loop.surfaceId ? [loop.surfaceId] : []))) {
    const loops = boundaries.filter(loop => loop.surfaceId === id);
    const inside = samples.filter(point => pointInSurface(point, loops)).length;
    if (inside > most) { best = id; most = inside; }
  }
  return best;
}

/** A seam belongs to one exposed fabric surface, never the union with its lining. */
export function seamSurfaceClip(seam: PanellingSeam, boundaries: BoundaryLoop[]): string {
  const own = boundaries.filter(loop => loop.surfaceId === seam.parentSurfaceId);
  // A seam saved under a piece it never touches (or its mirrored copy) would be clipped away entirely.
  const lost = Boolean(seam.parentSurfaceId) && !(own.length && seamSamples(seam.anchors).some(point => pointInSurface(point, own)));
  const surface = lost ? surfaceForSeam(seam.anchors, boundaries) : seam.parentSurfaceId;
  const scoped = surface ? boundaries.filter(loop => loop.surfaceId === surface) : lost && own.length ? own : boundaries;
  return scoped.map(loop => 'M' + loop.points.map(point => point.x + ',' + point.y).join('L') + 'Z').join(' ');
}
