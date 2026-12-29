import { contours } from 'd3-contour';
import simplify from 'simplify-js';
import type { DesignElement } from '../components/builder/PrintStudioEditor';
import { fitPenPath, mapShapePath, shapeWorldPath } from './artworkPathOperations';
import { fitVectorContour } from './cleanSketchCurves';
import { replayDrawingToCanvas } from './drawingRaster';
import { shapeIsClosed, shapePathData } from './shapeGeometry';

type Point = { x: number; y: number };
const SIDE = 900;

/** Everything reachable from one pixel without crossing a wall. `null` when it runs out of the picture: the space is not closed. */
export function floodSpace(walls: Uint8Array, width: number, height: number, start: number): Uint8Array | null {
  if (walls[start]) return null;
  const inside = new Uint8Array(walls.length), queue = new Int32Array(walls.length);
  let head = 0, tail = 0; inside[start] = 1; queue[tail++] = start;
  while (head < tail) {
    const i = queue[head++], x = i % width;
    if (!x || x === width - 1 || i < width || i >= walls.length - width) return null;
    for (const next of [i - 1, i + 1, i - width, i + width]) if (!inside[next] && !walls[next]) { inside[next] = 1; queue[tail++] = next; }
  }
  return inside;
}
/** Grows a mask by whole pixels, one ring at a time. */
export function growMask(mask: Uint8Array, width: number, height: number, steps: number, allowed?: Uint8Array) {
  let edge: number[] = [];
  for (let i = 0; i < mask.length; i++) if (mask[i]) edge.push(i);
  for (let step = 0; step < steps && edge.length; step++) {
    const next: number[] = [];
    for (const i of edge) { const x = i % width; const l = x ? 1 : 0, r = x < width - 1 ? 1 : 0; for (const n of [l ? i - 1 : -1, r ? i + 1 : -1, i - width, i + width, ...(step % 2 ? [l ? i - width - 1 : -1, r ? i - width + 1 : -1, l ? i + width - 1 : -1, r ? i + width + 1 : -1] : [])]) if (n >= 0 && n < mask.length && !mask[n] && (!allowed || allowed[n])) { mask[n] = 1; next.push(n); } }
    edge = next;
  }
  return mask;
}

const canWall = (element: DesignElement) => !element.hidden && !element.tracingReference && (element.type === 'shape' || element.type === 'drawing' && Boolean(element.drawing));

/**
 * The closed space under a tap, as an editable shape that sits behind the lines around it.
 * Small gaps in a drawing are bridged, so a sketch does not have to be perfect.
 */
export async function fillSpaceAt(elements: DesignElement[], at: Point, colour: string, side: 'front' | 'back'): Promise<{ shape: DesignElement; index: number } | 'open' | 'none'> {
  const walls = elements.filter(element => canWall(element) && (element.side ?? 'front') === side);
  if (!walls.length) return 'none';
  // Only what surrounds the tap matters: a box round every line that could enclose it.
  const box = walls.reduce((all, item) => { const r = Math.hypot(item.width, item.height) / 2 + (item.borderWidth ?? 4); return { l: Math.min(all.l, item.x - r), t: Math.min(all.t, item.y - r), r: Math.max(all.r, item.x + r), b: Math.max(all.b, item.y + r) }; }, { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity });
  if (at.x <= box.l || at.y <= box.t || at.x >= box.r || at.y >= box.b) return 'none';
  const scale = SIDE / Math.max(box.r - box.l, box.b - box.t), pad = 3, width = Math.ceil((box.r - box.l) * scale) + pad * 2, height = Math.ceil((box.b - box.t) * scale) + pad * 2;
  if (!Number.isFinite(scale)) return 'none';
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true }); if (!ctx) return 'none';
  ctx.lineCap = ctx.lineJoin = 'round';
  const place = (p: Point) => ({ x: (p.x - box.l) * scale + pad, y: (p.y - box.t) * scale + pad });
  for (const item of walls) {
    if (item.type === 'shape') {
      const path = new Path2D(shapePathData(mapShapePath(shapeWorldPath(item), place)));
      if (item.shapeFilled && shapeIsClosed(item)) ctx.fill(path, item.shapeFillRule ?? 'evenodd');
      if (!item.shapeFilled || (item.borderWidth ?? 0) > 0) { ctx.lineWidth = Math.max(1.5, (item.borderWidth ?? 4) * scale); ctx.stroke(path); }
    } else {
      const drawn = await replayDrawingToCanvas(item.drawing!, Math.min(2, item.width * scale / Math.max(1, item.drawing!.width)), '#000000');
      if (!drawn) continue;
      const centre = place(item); ctx.save(); ctx.translate(centre.x, centre.y); ctx.rotate(item.rotation * Math.PI / 180); ctx.scale(item.flipHorizontal ? -1 : 1, item.flipVertical ? -1 : 1);
      ctx.drawImage(drawn, -item.width * scale / 2, -item.height * scale / 2, item.width * scale, item.height * scale); ctx.restore();
    }
  }
  const alpha = ctx.getImageData(0, 0, width, height).data, solid = new Uint8Array(width * height);
  for (let i = 0; i < solid.length; i++) solid[i] = alpha[i * 4 + 3] >= 90 ? 1 : 0;
  const tap = place(at), start = Math.floor(tap.y) * width + Math.floor(tap.x);
  let space = floodSpace(solid, width, height, start), bridged = 0;
  for (const gap of [3, 7, 13]) { if (space) break; const thick = growMask(solid.slice(), width, height, gap); space = floodSpace(thick, width, height, start); bridged = gap; }
  if (!space) return 'open';
  // Back out to the real edge, then a little under the line, so no pale rim shows.
  if (bridged) growMask(space, width, height, bridged + 2, solid.map(v => v ? 0 : 1));
  growMask(space, width, height, bridged ? 5 : 3, solid);
  const rings = contours().size([width, height]).thresholds([.5])(space as unknown as number[])[0].coordinates.flat();
  const paths = rings.flatMap(ring => { const points = simplify(ring.map(([x, y]) => ({ x, y })), .7, true).slice(0, -1); return points.length >= 3 ? [fitVectorContour(points, true, .55, .95, 22)] : []; });
  if (!paths.length) return 'open';
  const world = mapShapePath({ ...paths[0], subpaths: paths.slice(1) }, p => ({ x: box.l + (p.x - pad) / scale, y: box.t + (p.y - pad) / scale }));
  const fitted = fitPenPath(world), touching = walls.filter(item => Math.abs(item.x - fitted.x) < (item.width + fitted.width) / 2 + 1 && Math.abs(item.y - fitted.y) < (item.height + fitted.height) / 2 + 1), base = touching[0] ?? walls[0];
  const shape: DesignElement = { ...fitted, id: crypto.randomUUID(), type: 'shape', content: 'custom-path', layerName: 'Fill', rotation: 0, color: colour, opacity: 100, shapeGeometry: 'bounds', shapeFilled: true, shapeFillColor: colour, shapeFillRule: 'evenodd', borderWidth: 0, side: base.side, behindTrims: base.behindTrims, frameId: base.frameId, printMethod: base.printMethod };
  return { shape, index: Math.max(0, elements.indexOf(base)) };
}
