import { fillStitchHoles } from './inkStitches';
import ClipperLib from 'clipper-lib';
import type { ConstructionRegion } from './importedConstructionRegions';

/** Small pieces sewn on top of a panel. They can be moved, resized or taken off. */
const MOVABLE = new Set(['pocket', 'flap', 'drawstring', 'label', 'decoration', 'belt-loop', 'patch', 'placket', 'button', 'rivet', 'tab']);
/** The main pieces that hold the garment together stay, so a removal never leaves a hole. */
const KEPT = new Set(['body', 'hood', 'sleeve']);
/** Half the width of the drawn lines, in the 2048 drawing. */
const LINE = 7;

export const isMovableImportedRegion = (region: ConstructionRegion) => MOVABLE.has(region.semanticType) || /(placket|button)/i.test(region.label);

function points(path: string): [number, number][] {
  if (/[^\d\s.,eEMLZ+-]/.test(path)) return [];
  const numbers = path.match(/[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?/gi)?.map(Number) ?? [];
  const result: [number, number][] = [];
  for (let index = 0; index + 1 < numbers.length; index += 2) result.push([numbers[index], numbers[index + 1]]);
  return result;
}

/** The panel that shares the most edge with this region. */
function neighbour(region: ConstructionRegion, others: ConstructionRegion[]): ConstructionRegion | undefined {
  const own = points(region.path);
  if (!own.length) return undefined;
  const step = Math.max(1, Math.floor(own.length / 400)), samples = own.filter((_, index) => index % step === 0);
  let best: ConstructionRegion | undefined, bestCount = 0;
  for (const other of others) {
    const grid = new Set<string>();
    for (const [x, y] of points(other.path)) grid.add(`${Math.floor(x / 12)},${Math.floor(y / 12)}`);
    let count = 0;
    for (const [x, y] of samples) {
      const cx = Math.floor(x / 12), cy = Math.floor(y / 12);
      if ([-1, 0, 1].some(dx => [-1, 0, 1].some(dy => grid.has(`${cx + dx},${cy + dy}`)))) count++;
    }
    if (count > bestCount) { best = other; bestCount = count; }
  }
  return bestCount > 3 ? best : undefined;
}

export interface ImportedRegionPlan {
  /** Regions taken off the garment. */
  removed: Set<string>;
  /** Pieces drawn on their own layer so they can move. */
  movable: ConstructionRegion[];
  /** Region id → the panel that takes over its area (directly beside it). */
  host: Map<string, ConstructionRegion>;
  /** Small pieces sewn onto a moving piece (buttons on a placket): they move and go with it. */
  attachedTo: Map<string, string>;
}

function box(path: string) {
  const all = points(path);
  if (!all.length) return undefined;
  const xs = all.map(point => point[0]), ys = all.map(point => point[1]);
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

/** The moving piece another moving piece sits on: its parent, or the smallest one around it. */
function attachments(regions: ConstructionRegion[]) {
  const movable = regions.filter(isMovableImportedRegion), boxes = new Map(movable.map(region => [region.id, box(region.path)]));
  const size = (id: string) => { const b = boxes.get(id); return b ? (b.maxX - b.minX) * (b.maxY - b.minY) : Infinity; };
  const result = new Map<string, string>();
  for (const region of movable) {
    const parent = movable.find(other => other.id === region.parentRegionId);
    const own = boxes.get(region.id);
    const around = own && movable.filter(other => other.id !== region.id && size(other.id) > size(region.id) * 1.5).filter(other => {
      const b = boxes.get(other.id);
      return b && own.minX >= b.minX - 4 && own.maxX <= b.maxX + 4 && own.minY >= b.minY - 4 && own.maxY <= b.maxY + 4;
    }).sort((a, b) => size(a.id) - size(b.id))[0];
    const on = parent ?? around;
    if (on) result.set(region.id, on.id);
  }
  // A chain (a button on a tab on a placket) goes to the outermost piece.
  for (const [id] of result) { let top = result.get(id)!; for (let guard = 0; guard < 6 && result.has(top); guard++) top = result.get(top)!; result.set(id, top); }
  return result;
}

const plans = new WeakMap<ConstructionRegion[], Map<string, ImportedRegionPlan>>();

export function importedRegionPlan(regions: ConstructionRegion[], removedIds: string[] = []): ImportedRegionPlan {
  const key = removedIds.slice().sort().join('|');
  const cached = plans.get(regions)?.get(key);
  if (cached) return cached;
  const attachedTo = attachments(regions);
  const removed = new Set(removedIds.filter(id => regions.some(region => region.id === id && canRemoveImportedRegion(region))));
  // Taking a placket off takes its buttons too.
  for (const [id, on] of attachedTo) if (removed.has(on)) removed.add(id);
  const byId = new Map(regions.map(region => [region.id, region]));
  const host = new Map<string, ConstructionRegion>();
  const panels = regions.filter(region => !isMovableImportedRegion(region) && !region.decorative);
  for (const region of regions) {
    if (!removed.has(region.id) && !isMovableImportedRegion(region)) continue;
    const parent = region.parentRegionId ? byId.get(region.parentRegionId) : undefined;
    const found = parent && !isMovableImportedRegion(parent) ? parent
      : neighbour(region, panels.filter(other => other.id !== region.id && other.parentRegionId !== region.id));
    if (found) host.set(region.id, found);
  }
  // Buttons on a placket hand their area to whatever the placket sits on.
  for (const [id, on] of attachedTo) { const below = host.get(on); if (below) host.set(id, below); }
  for (const id of [...removed]) if (!host.has(id)) removed.delete(id);
  const movable = regions.filter(region => isMovableImportedRegion(region) && !removed.has(region.id) && host.has(region.id));
  const plan = { removed, movable, host, attachedTo };
  const forRegions = plans.get(regions) ?? new Map<string, ImportedRegionPlan>();
  forRegions.set(key, plan);
  plans.set(regions, forRegions);
  return plan;
}

export const canRemoveImportedRegion = (region: ConstructionRegion) => !KEPT.has(region.semanticType);

/** Where a region finally hands its area: follows the chain through removed panels. */
export function importedRegionOwner(plan: ImportedRegionPlan, id: string): string {
  let current = id;
  for (let guard = 0; guard < 12 && (plan.removed.has(current) || plan.movable.some(region => region.id === current)) && plan.host.has(current); guard++) current = plan.host.get(current)!.id;
  return current;
}

const escape = (path: string) => path.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export type Ring = { X: number; Y: number }[];
export function rings(path: string): Ring[] {
  if (/[^\d\s.,eEMLZ+-]/.test(path)) return [];
  return path.split(/M/i).map(chunk => {
    const numbers = chunk.match(/[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?/gi)?.map(Number) ?? [];
    const ring: Ring = [];
    for (let index = 0; index + 1 < numbers.length; index += 2) ring.push({ X: Math.round(numbers[index]), Y: Math.round(numbers[index + 1]) });
    return ring;
  }).filter(ring => ring.length > 2);
}
export const pathOf = (paths: Ring[]) => paths.filter(ring => ring.length > 2).map(ring => `M${ring.map(point => `${point.X},${point.Y}`).join('L')}Z`).join('');
export function grow(paths: Ring[], by: number): Ring[] {
  const offset = new ClipperLib.ClipperOffset(2, .5), output: Ring[] = [];
  offset.AddPaths(paths, ClipperLib.JoinType.jtRound, ClipperLib.EndType.etClosedPolygon);
  offset.Execute(output, by);
  return output;
}
export function combine(subject: Ring[], clip: Ring[], type: number, fill = ClipperLib.PolyFillType.pftNonZero): Ring[] {
  const engine = new ClipperLib.Clipper(), output: Ring[] = [];
  engine.AddPaths(subject, ClipperLib.PolyType.ptSubject, true);
  engine.AddPaths(clip, ClipperLib.PolyType.ptClip, true);
  engine.Execute(type, output, fill, fill);
  return output;
}
export function hull(points: { X: number; Y: number }[]): Ring {
  const sorted = [...points].sort((a, b) => a.X - b.X || a.Y - b.Y);
  const cross = (o: { X: number; Y: number }, a: { X: number; Y: number }, b: { X: number; Y: number }) => (a.X - o.X) * (b.Y - o.Y) - (a.Y - o.Y) * (b.X - o.X);
  const lower: Ring = [], upper: Ring = [];
  for (const point of sorted) { while (lower.length > 1 && cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 0) lower.pop(); lower.push(point); }
  for (const point of sorted.reverse()) { while (upper.length > 1 && cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 0) upper.pop(); upper.push(point); }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}
export const evenOdd = (paths: Ring[]) => combine(paths, [], ClipperLib.ClipType.ctUnion, ClipperLib.PolyFillType.pftEvenOdd);
const owned = new Map<string, string>();
/** A piece's own area in the drawing: its inside plus the seam it shares with its host panel. */
export function importedOwnedPath(plan: ImportedRegionPlan, region: ConstructionRegion) {
  const hostRegion = plan.host.get(region.id);
  if (!hostRegion) return region.path;
  const key = `${region.id}|${hostRegion.id}|${region.path.length}|${hostRegion.path.length}`;
  const cached = owned.get(key);
  if (cached !== undefined) return cached;
  try {
    // Holes inside a piece are only its traced lines; the merged area is solid.
    const own = evenOdd(rings(region.path)).filter(ring => ClipperLib.Clipper.Orientation(ring)), host = evenOdd(rings(hostRegion.path));
    const seam = combine(grow(own, LINE * 3), grow(host, LINE * 3), ClipperLib.ClipType.ctIntersection);
    // A sewn-on piece also owns the lines inside its outer edge, such as a pocket's hand openings.
    const outer = isMovableImportedRegion(region) ? combine(grow([hull(own.flat())], LINE * 2), grow(host, LINE * 2), ClipperLib.ClipType.ctIntersection) : [];
    const result = pathOf(combine(own, [...seam, ...outer], ClipperLib.ClipType.ctUnion)) || region.path;
    owned.set(key, result);
    return result;
  } catch {
    return region.path;
  }
}

const moved = (plan: ImportedRegionPlan, region: ConstructionRegion) => (plan.removed.has(region.id) || plan.movable.some(item => item.id === region.id)) && plan.host.has(region.id);
const bounds = 'maskUnits="userSpaceOnUse" x="0" y="0" width="2048" height="2048"';

/** Mask for the shared line drawing: takes out removed and moved pieces and the seams around them. */
export function importedInkCutMask(plan: ImportedRegionPlan, regions: ConstructionRegion[], id: string) {
  const cut = regions.filter(region => moved(plan, region));
  if (!cut.length) return undefined;
  return `<mask id="${id}" ${bounds}><rect width="2048" height="2048" fill="#fff"/>${cut.map(region => `<path d="${escape(importedOwnedPath(plan, region))}" fill="#000"/>`).join('')}</mask>`;
}

/** Mask that keeps only a moved piece's own lines, so they travel with it. */
export function importedInkKeepMask(plan: ImportedRegionPlan, region: ConstructionRegion, id: string) {
  if (!plan.host.has(region.id)) return undefined;
  return `<mask id="${id}" ${bounds}><path d="${escape(importedOwnedPath(plan, region))}" fill="#fff"/></mask>`;
}

/** Areas a panel fills in for the pieces it took over, reaching under the old seam. */
export function importedHostedPaths(plan: ImportedRegionPlan, regions: ConstructionRegion[], id: string) {
  return regions.filter(region => moved(plan, region) && importedRegionOwner(plan, region.id) === id).map(region => importedOwnedPath(plan, region));
}

const hostedShapes = new Map<string, string>();
/** One shape for a panel and everything it took over, so it paints as a single piece. */
export function hostedRegionSvg(source: string, hosted: string[]) {
  const path = fillStitchHoles(source);
  const key = `${path.length}:${path.slice(0, 40)}|${hosted.map(item => `${item.length}:${item.slice(0, 40)}`).join('|')}`;
  let merged = hostedShapes.get(key);
  if (merged === undefined) {
    try {
      merged = pathOf(combine(evenOdd(rings(path)), hosted.flatMap(rings), ClipperLib.ClipType.ctUnion)) || path;
    } catch {
      merged = path;
    }
    hostedShapes.set(key, merged);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"><path fill="#000000" fill-rule="nonzero" stroke="#000000" stroke-width="4" stroke-linejoin="round" d="${escape(merged)}"/></svg>`;
}
