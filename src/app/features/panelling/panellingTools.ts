import { fitVectorContour } from '../../lib/cleanSketchCurves';
import { bezierSplit, closestBoundaryPoint, distance, flattenSeam, pointInSurface, projectToSegment } from './panellingGeometry';
import { convertSeamToCurve, insertSeamAnchor, moveSeamAnchor, pointOnCurve, removeSeamAnchor, setAnchorMode } from './panellingSeams';
import type { BoundaryLoop, PanelRegion, PanellingPoint, PanellingSeam, SeamAnchor } from './panellingTypes';

export type PanelBox = { x: number; y: number; width: number; height: number };
const uid = () => crypto.randomUUID();
/** A point part way along a stretch. Straight stretches run evenly, which the cubic form does not. */
export const onStretch = (a: SeamAnchor, b: SeamAnchor, t: number): PanellingPoint => a.outgoing || b.incoming ? pointOnCurve(a, b, t) : { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
const add = (a: PanellingPoint, b: PanellingPoint) => ({ x: a.x + b.x, y: a.y + b.y });
const sub = (a: PanellingPoint, b: PanellingPoint) => ({ x: a.x - b.x, y: a.y - b.y });
const times = (a: PanellingPoint, n: number) => ({ x: a.x * n, y: a.y * n });
const unit = (a: PanellingPoint) => { const length = Math.hypot(a.x, a.y) || 1; return { x: a.x / length, y: a.y / length }; };

/** Everything a closed seam goes round, on every piece it crosses, so one circle over a hood and a body opens both. */
export function panelsInsideSeam(seam: PanellingSeam, panels: PanelRegion[]): PanelRegion[] {
  if (!isClosedSeam(seam)) return [];
  const ring = boxOf(flattenSeam(seam)), slack = 3;
  return panels.filter(panel => {
    if (!panel.seamIds.includes(seam.id)) return false;
    const box = boxOf(panel.points);
    return box.x >= ring.x - slack && box.y >= ring.y - slack && box.x + box.width <= ring.x + ring.width + slack && box.y + box.height <= ring.y + ring.height + slack;
  });
}
export function boxOf(points: PanellingPoint[]): PanelBox {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const point of points) { left = Math.min(left, point.x); right = Math.max(right, point.x); top = Math.min(top, point.y); bottom = Math.max(bottom, point.y); }
  return { x: left, y: top, width: right - left, height: bottom - top };
}
export const surfaceLoops = (boundaries: BoundaryLoop[], surfaceId: string) => boundaries.filter(loop => (loop.surfaceId ?? 'base') === surfaceId);
export function surfaceAt(point: PanellingPoint, boundaries: BoundaryLoop[]): string | undefined {
  return [...new Set(boundaries.map(loop => loop.surfaceId ?? 'base'))].reverse().find(id => pointInSurface(point, surfaceLoops(boundaries, id)));
}
export function seamLength(seam: Pick<PanellingSeam, 'anchors'>): number {
  const line = flattenSeam(seam as PanellingSeam);
  return line.slice(1).reduce((sum, point, index) => sum + distance(point, line[index]), 0);
}

// ---------------------------------------------------------------- closed shapes
/** A closed seam (an inset shape) repeats its first point at the end. */
export const isClosedSeam = (seam: Pick<PanellingSeam, 'anchors'>) => seam.anchors.length > 2 && distance(seam.anchors[0], seam.anchors[seam.anchors.length - 1]) < .01;
/** The points a person sees: a closed seam's repeated last point is not one of them. */
export const seamPoints = (seam: Pick<PanellingSeam, 'anchors'>) => isClosedSeam(seam) ? seam.anchors.slice(0, -1) : seam.anchors;

/** Move a closed seam's joint off the given point, so that point carries both of its handles. */
export function freeJoint(seam: PanellingSeam, anchorId: string): PanellingSeam {
  if (!isClosedSeam(seam)) return seam;
  const first = seam.anchors[0], last = seam.anchors[seam.anchors.length - 1];
  if (anchorId !== first.id && anchorId !== last.id) return seam;
  const [next, ...rest] = seam.anchors.slice(1, -1);
  return { ...seam, anchors: [{ ...next, incoming: undefined }, ...rest, { ...first, incoming: last.incoming }, { ...next, id: next.id + '~', outgoing: undefined }] };
}
/** Run a point edit anywhere on a seam, open or closed. */
const onPoint = (seam: PanellingSeam, id: string, edit: (seam: PanellingSeam) => PanellingSeam) => edit(freeJoint(seam, id));
const pointIndex = (seam: PanellingSeam, id: string) => seam.anchors.findIndex(anchor => anchor.id === id);

export const movePoint = (seam: PanellingSeam, id: string, point: PanellingPoint) => onPoint(seam, id, next => moveSeamAnchor(next, id, point));
export const canRemovePoint = (seam: PanellingSeam, id: string) => {
  if (isClosedSeam(seam)) return seamPoints(seam).length > 3;
  const index = pointIndex(seam, id);
  return index > 0 && index < seam.anchors.length - 1;
};
export const removePoint = (seam: PanellingSeam, id: string) => canRemovePoint(seam, id) ? onPoint(seam, id, next => removeSeamAnchor(next, id)) : seam;

export type PointKind = 'corner' | 'smooth' | 'balanced' | 'independent';
export const pointKind = (anchor: SeamAnchor): PointKind => {
  if (!anchor.incoming && !anchor.outgoing) return 'corner';
  if ((anchor.handleMode ?? 'independent') !== 'smooth') return anchor.handleMode === 'corner' ? 'corner' : 'independent';
  return anchor.incoming && anchor.outgoing && Math.abs(distance(anchor, anchor.incoming) - distance(anchor, anchor.outgoing)) < .5 ? 'balanced' : 'smooth';
};
export function setPointKind(seam: PanellingSeam, id: string, kind: PointKind): PanellingSeam {
  return onPoint(seam, id, next => {
    if (kind !== 'balanced' && kind !== 'independent') return setAnchorMode(next, id, kind);
    const smooth = setAnchorMode(next, id, 'smooth');
    if (kind === 'independent') return setAnchorMode(smooth, id, 'independent');
    return { ...smooth, anchors: smooth.anchors.map(anchor => {
      if (anchor.id !== id || !anchor.incoming || !anchor.outgoing) return anchor;
      const reach = (distance(anchor, anchor.incoming) + distance(anchor, anchor.outgoing)) / 2, way = unit(sub(anchor.outgoing, anchor.incoming));
      return { ...anchor, incoming: sub(anchor, times(way, reach)), outgoing: add(anchor, times(way, reach)) };
    }) };
  });
}

/** Replace a corner with an even curve that starts `radius` away from it on both sides. */
export function roundPoint(seam: PanellingSeam, id: string, radius: number): PanellingSeam {
  return onPoint(seam, id, next => {
    const index = pointIndex(next, id), corner = next.anchors[index], before = next.anchors[index - 1], after = next.anchors[index + 1];
    if (!before || !after || radius <= 0) return seam;
    const cut = (from: SeamAnchor, to: SeamAnchor, fromCorner: boolean) => {
      const length = seamLength({ anchors: [from, to] }), reach = Math.min(radius, length * .48), t = reach / (length || 1);
      return bezierSplit(from, to, fromCorner ? t : 1 - t);
    };
    const left = cut(before, corner, false), right = cut(corner, after, true);
    const straightIn = !before.outgoing && !corner.incoming, straightOut = !corner.outgoing && !after.incoming;
    const start = left.inserted, end = right.inserted, bend = .56;
    const entry: SeamAnchor = { id: uid(), x: start.x, y: start.y, handleMode: 'independent', incoming: straightIn ? undefined : start.incoming, outgoing: add(start, times(sub(corner, start), bend)) };
    const exit: SeamAnchor = { id: uid(), x: end.x, y: end.y, handleMode: 'independent', incoming: add(end, times(sub(corner, end), bend)), outgoing: straightOut ? undefined : end.outgoing };
    const anchors = [...next.anchors];
    anchors[index - 1] = straightIn ? before : left.start;
    anchors[index + 1] = straightOut ? after : right.end;
    anchors.splice(index, 1, entry, exit);
    return { ...next, anchors };
  });
}

/** Two seams that meet at a point, so each side can be moved, finished or removed alone. Opens a closed shape. */
export function splitSeamAt(seam: PanellingSeam, id: string): PanellingSeam[] {
  if (isClosedSeam(seam)) {
    const index = seam.anchors.findIndex(anchor => anchor.id === id);
    if (index < 0) return [seam];
    const ring = seam.anchors.slice(0, -1), last = seam.anchors[seam.anchors.length - 1];
    const turned = [...ring.slice(index), ...ring.slice(0, index)].map(anchor => anchor === seam.anchors[0] ? { ...anchor, incoming: last.incoming } : anchor);
    const middle = Math.floor(turned.length / 2), end: SeamAnchor = { ...turned[0], id: uid(), outgoing: undefined };
    return [
      { ...seam, anchors: [...turned.slice(0, middle).map((anchor, i) => i ? anchor : { ...anchor, incoming: undefined }), { ...turned[middle], outgoing: undefined }] },
      { ...seam, id: uid(), label: seam.label + ' B', mirrorGroupId: seam.mirrorLinked ? uid() : undefined, anchors: [{ ...turned[middle], id: uid(), incoming: undefined }, ...turned.slice(middle + 1), end] },
    ];
  }
  const index = pointIndex(seam, id);
  if (index <= 0 || index >= seam.anchors.length - 1) return [seam];
  const at = seam.anchors[index];
  return [
    { ...seam, anchors: [...seam.anchors.slice(0, index), { ...at, outgoing: undefined }] },
    { ...seam, id: uid(), label: seam.label + ' B', mirrorGroupId: seam.mirrorLinked ? uid() : undefined, anchors: [{ ...at, id: uid(), incoming: undefined }, ...seam.anchors.slice(index + 1)] },
  ];
}

// ---------------------------------------------------------------- whole seams
const mapAnchors = (seam: PanellingSeam, map: (point: PanellingPoint) => PanellingPoint): PanellingSeam => ({ ...seam, anchors: seam.anchors.map(anchor => ({
  ...anchor, ...map(anchor), incoming: anchor.incoming && map(anchor.incoming), outgoing: anchor.outgoing && map(anchor.outgoing), boundaryId: undefined,
})) });
const plain = (point: PanellingPoint) => ({ x: point.x, y: point.y });
export const moveSeam = (seam: PanellingSeam, dx: number, dy: number) => mapAnchors(seam, point => ({ x: point.x + dx, y: point.y + dy }));
export const seamBox = (seam: Pick<PanellingSeam, 'anchors'>) => boxOf(flattenSeam(seam as PanellingSeam));
export const seamCentre = (seam: Pick<PanellingSeam, 'anchors'>) => { const box = seamBox(seam); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; };
export function turnSeam(seam: PanellingSeam, degrees: number, centre = seamCentre(seam)): PanellingSeam {
  const angle = degrees * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
  return mapAnchors(seam, point => { const x = point.x - centre.x, y = point.y - centre.y; return { x: centre.x + x * cos - y * sin, y: centre.y + x * sin + y * cos }; });
}
export const scaleSeam = (seam: PanellingSeam, sx: number, sy: number, centre = seamCentre(seam)) =>
  mapAnchors(seam, point => ({ x: centre.x + (point.x - centre.x) * sx, y: centre.y + (point.y - centre.y) * sy }));
/** The same seam again, as an editable copy of its own. */
export const copySeam = (seam: PanellingSeam, label = seam.label + ' copy'): PanellingSeam => {
  const id = uid();
  return { ...seam, id, label, mirrorGroupId: seam.mirrorLinked ? id : undefined, anchors: seam.anchors.map(anchor => ({ ...anchor, id: uid() })) };
};

/** Fit clean, editable curves through a drawn line. */
export function curveThrough(points: PanellingPoint[], closed = false, tolerance = 5): SeamAnchor[] {
  const clean = points.filter((point, index) => !index || distance(point, points[index - 1]) > 2).map(plain);
  if (clean.length < 2) return clean.map(point => ({ id: uid(), ...point }));
  if (clean.length === 2) return clean.map(point => ({ id: uid(), handleMode: 'corner' as const, ...point }));
  // Hand shake out first: real corners survive, the wobble between them does not.
  const rows = smoothLine(resample(clean, 10), closed);
  const first = rows[0], last = rows[rows.length - 1], bow = Math.max(...rows.map(point => distance(point, projectToSegment(point, first, last).point)));
  if (!closed && bow < Math.max(7, distance(first, last) * .018)) return [first, last].map(point => ({ id: uid(), handleMode: 'corner' as const, ...point }));
  const path = fitVectorContour(rows, closed, tolerance, .8);
  const nodes = closed ? [...path.nodes, { ...path.nodes[0], out: undefined }] : path.nodes;
  return nodes.map((node, index) => {
    const incoming = closed && !index ? undefined : node.in && plain(node.in), outgoing = node.out && plain(node.out);
    const straight = !incoming || !outgoing || Math.abs(Math.atan2(cross(sub(node, incoming), sub(outgoing, node)), dot(sub(node, incoming), sub(outgoing, node)))) < .06;
    return { id: uid(), x: node.x, y: node.y, handleMode: !incoming && !outgoing ? 'corner' as const : straight ? 'smooth' as const : 'independent' as const, ...(incoming ? { incoming } : {}), ...(outgoing ? { outgoing } : {}) };
  });
}
const cross = (a: PanellingPoint, b: PanellingPoint) => a.x * b.y - a.y * b.x;
const dot = (a: PanellingPoint, b: PanellingPoint) => a.x * b.x + a.y * b.y;
function resample(points: PanellingPoint[], step: number): PanellingPoint[] {
  const result = [points[0]]; let left = step;
  for (let index = 1; index < points.length; index++) {
    let from = points[index - 1]; const to = points[index]; let length = distance(from, to);
    while (length >= left && length > 0) { const t = left / length; from = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }; result.push(from); length = distance(from, to); left = step; }
    left -= length;
  }
  if (distance(result[result.length - 1], points[points.length - 1]) > 1) result.push(points[points.length - 1]);
  return result;
}
function smoothLine(points: PanellingPoint[], closed: boolean): PanellingPoint[] {
  const n = points.length, at = (i: number) => closed ? points[(i + n) % n] : points[Math.max(0, Math.min(n - 1, i))];
  return points.map((point, i) => {
    if (!closed && (i === 0 || i === n - 1)) return point;
    const before = unit(sub(point, at(i - 4))), after = unit(sub(at(i + 4), point));
    if (dot(before, after) < .55) return point; // a corner the person meant
    let x = 0, y = 0, sum = 0;
    for (let k = -3; k <= 3; k++) { const weight = 4 - Math.abs(k), q = at(i + k); x += q.x * weight; y += q.y * weight; sum += weight; }
    return { x: x / sum, y: y / sum };
  });
}

/** An even curve through the same ends with fewer points. */
export function simplifySeam(seam: PanellingSeam, tolerance = 10): PanellingSeam {
  const closed = isClosedSeam(seam), line = flattenSeam(seam);
  const anchors = curveThrough(closed ? line.slice(0, -1) : line, closed, tolerance);
  return anchors.length >= 2 && anchors.length < seam.anchors.length ? { ...seam, anchors } : seam;
}
export const straightenSeam = (seam: PanellingSeam): PanellingSeam => ({ ...seam, anchors: seam.anchors.map(anchor => ({ ...anchor, handleMode: 'corner', incoming: undefined, outgoing: undefined })) });
export const smoothSeam = (seam: PanellingSeam): PanellingSeam => {
  let next = seam;
  // Clear old handles first so every point takes its direction from its neighbours.
  for (const id of seamPoints(seam).map(anchor => anchor.id)) next = onPoint(next, id, row => setAnchorMode({ ...row, anchors: row.anchors.map(anchor => anchor.id === id ? { ...anchor, incoming: undefined, outgoing: undefined } : anchor) }, id, 'smooth'));
  return next;
};
/** Even points along one stretch, without changing its shape. */
export function addPointsBetween(seam: PanellingSeam, index: number, count: number): PanellingSeam {
  const start = seam.anchors[index], end = seam.anchors[index + 1];
  if (!start || !end) return seam;
  let next = seam;
  for (let step = 1; step <= count; step++) next = insertSeamAnchor(next, onStretch(start, end, step / (count + 1)));
  return next;
}

/** How far a stretch bows from the straight line between its ends: 0 is straight, the sign is the side. */
export function stretchBow(seam: PanellingSeam, index: number): number {
  const a = seam.anchors[index], b = seam.anchors[index + 1];
  if (!a || !b || (!a.outgoing && !b.incoming)) return 0;
  const middle = onStretch(a, b, .5), length = distance(a, b) || 1, way = unit(sub(b, a));
  return cross(way, sub(middle, a)) / length * 100;
}
export function setStretchBow(seam: PanellingSeam, index: number, percent: number): PanellingSeam {
  const a = seam.anchors[index], b = seam.anchors[index + 1];
  if (!a || !b) return seam;
  if (Math.abs(percent) < .5) return { ...seam, anchors: seam.anchors.map((anchor, i) => i === index ? { ...anchor, outgoing: undefined } : i === index + 1 ? { ...anchor, incoming: undefined } : anchor) };
  const way = sub(b, a), side = { x: -way.y, y: way.x }, lift = percent / 100 / .75;
  const free = (anchor: SeamAnchor, other: PanellingPoint | undefined) => other ? 'independent' as const : anchor.handleMode ?? 'smooth';
  return { ...seam, anchors: seam.anchors.map((anchor, i) => i === index ? { ...anchor, handleMode: free(anchor, anchor.incoming), outgoing: add(add(a, times(way, .3)), times(side, lift)) }
    : i === index + 1 ? { ...anchor, handleMode: free(anchor, anchor.outgoing), incoming: add(add(b, times(way, -.3)), times(side, lift)) } : anchor) };
}

// ---------------------------------------------------------------- edges of the garment
type Crossing = { along: number; point: PanellingPoint };
function rayToEdge(from: PanellingPoint, way: PanellingPoint, loops: BoundaryLoop[]): Crossing | undefined {
  let nearest: Crossing | undefined;
  for (const loop of loops) for (let i = 0; i < loop.points.length; i++) {
    const a = loop.points[i], b = loop.points[(i + 1) % loop.points.length], edge = sub(b, a), denominator = cross(way, edge);
    if (Math.abs(denominator) < 1e-9) continue;
    const offset = sub(a, from), along = cross(offset, edge) / denominator, across = cross(offset, way) / denominator;
    if (along <= .01 || across < 0 || across > 1 || (nearest && along >= nearest.along)) continue;
    nearest = { along, point: { x: from.x + way.x * along, y: from.y + way.y * along } };
  }
  return nearest;
}
const isAttached = (point: PanellingPoint, loops: BoundaryLoop[], seams: PanellingSeam[] = []) => {
  const edge = closestBoundaryPoint(point, loops);
  return Boolean(edge && edge.distance < 1.5) || seams.some(seam => { const line = flattenSeam(seam); return line.slice(1).some((end, i) => distance(point, projectToSegment(point, line[i], end).point) <= 4); });
};
/** Which ends stop short of an edge or another seam, so the seam does not divide anything there. */
export function looseEnds(seam: PanellingSeam, boundaries: BoundaryLoop[], seams: PanellingSeam[]): ('start' | 'end')[] {
  if (isClosedSeam(seam)) return [];
  const loops = seam.parentSurfaceId && surfaceLoops(boundaries, seam.parentSurfaceId).length ? surfaceLoops(boundaries, seam.parentSurfaceId) : boundaries;
  const others = seams.filter(row => row.id !== seam.id);
  // The join step already closes gaps up to 12 units, and an end past the edge still cuts through it.
  const loose = (anchor: SeamAnchor) => pointInSurface(anchor, loops) && !isAttached(anchor, loops, others) && (closestBoundaryPoint(anchor, loops)?.distance ?? 0) > 12;
  return [loose(seam.anchors[0]) ? 'start' as const : undefined, loose(seam.anchors[seam.anchors.length - 1]) ? 'end' as const : undefined].filter(value => value !== undefined);
}
/** Run loose ends on, in the direction they already point, until they meet the edge of their piece or another seam. */
export function reachEdges(seam: PanellingSeam, boundaries: BoundaryLoop[], seams: PanellingSeam[] = []): PanellingSeam {
  const loose = looseEnds(seam, boundaries, seams);
  if (!loose.length) return seam;
  const own = seam.parentSurfaceId ? surfaceLoops(boundaries, seam.parentSurfaceId) : [], loops = own.length ? own : boundaries;
  const others: BoundaryLoop[] = seams.filter(row => row.id !== seam.id).map(row => { const line = flattenSeam(row); return { id: row.id, role: 'outer', points: isClosedSeam(row) ? line : [...line, ...line.slice(1, -1).reverse()] }; });
  const anchors = [...seam.anchors];
  for (const side of loose) {
    const last = anchors.length - 1, index = side === 'start' ? 0 : last, tip = anchors[index], beside = anchors[side === 'start' ? 1 : last - 1];
    const handle = side === 'start' ? tip.outgoing ?? beside.incoming ?? beside : tip.incoming ?? beside.outgoing ?? beside;
    const hit = rayToEdge(tip, unit(sub(tip, distance(tip, handle) > .01 ? handle : beside)), [...loops, ...others]);
    if (!hit) continue;
    const curved = side === 'start' ? tip.outgoing || beside.incoming : tip.incoming || beside.outgoing;
    if (!curved || hit.along < 40) anchors[index] = { ...tip, ...hit.point, incoming: undefined, outgoing: undefined, ...(curved ? side === 'start' ? { outgoing: tip.outgoing } : { incoming: tip.incoming } : {}) };
    else { const end: SeamAnchor = { id: uid(), ...hit.point, handleMode: 'corner' }; if (side === 'start') anchors.unshift(end); else anchors.push(end); }
  }
  return { ...seam, anchors };
}
/** Cut a seam where it leaves its piece. A line over a neckline becomes one seam on each side of it. */
export function trimToSurface(seam: PanellingSeam, loops: BoundaryLoop[]): PanellingSeam[] {
  if (isClosedSeam(seam) || !loops.length) return [seam];
  type Stretch = { index: number; from: number; to: number };
  const runs: Stretch[][] = []; let run: Stretch[] | undefined;
  for (let index = 0; index < seam.anchors.length - 1; index++) {
    const a = seam.anchors[index], b = seam.anchors[index + 1], steps = a.outgoing || b.incoming ? 48 : 1, cuts = [0, 1];
    for (let step = 0; step < steps; step++) {
      const from = onStretch(a, b, step / steps), to = onStretch(a, b, (step + 1) / steps), way = sub(to, from);
      for (const loop of loops) for (let i = 0; i < loop.points.length; i++) {
        const p = loop.points[i], q = loop.points[(i + 1) % loop.points.length], edge = sub(q, p), denominator = cross(way, edge);
        if (Math.abs(denominator) < 1e-9) continue;
        const offset = sub(p, from), t = cross(offset, edge) / denominator, u = cross(offset, way) / denominator;
        if (t >= 0 && t <= 1 && u >= 0 && u <= 1) cuts.push((step + t) / steps);
      }
    }
    cuts.sort((left, right) => left - right);
    for (let i = 0; i < cuts.length - 1; i++) {
      if (cuts[i + 1] - cuts[i] < 1e-6) continue;
      if (!pointInSurface(onStretch(a, b, (cuts[i] + cuts[i + 1]) / 2), loops)) { run = undefined; continue; }
      const last = run?.[run.length - 1];
      if (last && last.index === index) last.to = cuts[i + 1];
      else if (run) run.push({ index, from: cuts[i], to: cuts[i + 1] });
      else runs.push(run = [{ index, from: cuts[i], to: cuts[i + 1] }]);
    }
  }
  const pieces = runs.map(stretches => stretches.reduce<SeamAnchor[]>((anchors, { index, from, to }) => {
    let start: SeamAnchor = seam.anchors[index], end: SeamAnchor = seam.anchors[index + 1];
    const curved = Boolean(start.outgoing || end.incoming);
    if (curved && to < 1) { const cut = bezierSplit(start, end, to); start = cut.start; end = { ...cut.inserted, outgoing: undefined }; } else if (to < 1) end = { id: uid(), handleMode: 'corner', ...onStretch(start, end, to) };
    if (curved && from > 0) { const cut = bezierSplit(start, end, from / to); start = { ...cut.inserted, incoming: undefined }; end = cut.end; } else if (from > 0) start = { id: uid(), handleMode: 'corner', ...onStretch(seam.anchors[index], seam.anchors[index + 1], from) };
    const joined = anchors[anchors.length - 1];
    if (!joined) return [{ ...start, incoming: undefined }, end];
    return [...anchors.slice(0, -1), { ...joined, outgoing: start.outgoing }, end];
  }, [])).map(anchors => anchors.map((anchor, i) => i === anchors.length - 1 ? { ...anchor, outgoing: undefined } : anchor));
  return pieces.filter(anchors => seamLength({ anchors }) > 24).map((anchors, index) => index ? { ...seam, id: uid(), label: `${seam.label} ${index + 1}`, mirrorGroupId: seam.mirrorLinked ? uid() : undefined, anchors } : { ...seam, anchors });
}
/** The same seam a set distance to one side, for stripes, bands and twin seams. */
export function parallelSeam(seam: PanellingSeam, gap: number): PanellingSeam {
  const copy = copySeam(seam);
  if (isClosedSeam(seam)) {
    const box = seamBox(seam), grow = (size: number) => size ? Math.max(.1, (size + gap * 2) / size) : 1;
    return scaleSeam(copy, grow(box.width), grow(box.height));
  }
  if (!seam.anchors.some(anchor => anchor.incoming || anchor.outgoing) && seam.anchors.length === 2) {
    const [a, b] = seam.anchors, way = unit(sub(b, a)), side = { x: -way.y * gap, y: way.x * gap };
    return moveSeam(copy, side.x, side.y);
  }
  const line = flattenSeam(seam), shifted = line.map((point, i) => {
    const way = unit(sub(line[Math.min(line.length - 1, i + 1)], line[Math.max(0, i - 1)]));
    return { x: point.x - way.y * gap, y: point.y + way.x * gap };
  });
  // On the inside of a tight bend the offset folds over itself; drop the part that runs backwards.
  const kept = shifted.filter((point, i) => !i || dot(sub(point, shifted[i - 1]), sub(line[i], line[i - 1])) >= 0);
  return { ...copy, anchors: curveThrough(kept, false, 2.5) };
}

// ---------------------------------------------------------------- alignment while dragging
export type AlignGuide = { axis: 'x' | 'y'; at: number; from: PanellingPoint; centre?: boolean };
/** Line a point up with the centre line, or level or upright with other points, when it is already close. */
export function alignPoint(point: PanellingPoint, others: PanellingPoint[], axis: number, reach: number): { point: PanellingPoint; guides: AlignGuide[] } {
  const guides: AlignGuide[] = [], next = { x: point.x, y: point.y };
  const near = (key: 'x' | 'y') => others.reduce<PanellingPoint | undefined>((best, other) => Math.abs(other[key] - point[key]) <= reach && (!best || Math.abs(other[key] - point[key]) < Math.abs(best[key] - point[key])) ? other : best, undefined);
  if (Math.abs(point.x - axis) <= reach) { next.x = axis; guides.push({ axis: 'x', at: axis, from: { x: axis, y: 0 }, centre: true }); }
  else { const x = near('x'); if (x) { next.x = x.x; guides.push({ axis: 'x', at: x.x, from: x }); } }
  const y = near('y'); if (y) { next.y = y.y; guides.push({ axis: 'y', at: y.y, from: y }); }
  return { point: next, guides };
}

// ---------------------------------------------------------------- panels
/** Join two neighbouring panels by removing only the stretch of seam between them. */
export function mergePanels(seams: PanellingSeam[], first: PanelRegion, second: PanelRegion, axis: number): PanellingSeam[] {
  const shared = first.seamIds.filter(id => second.seamIds.includes(id));
  const onEdge = (point: PanellingPoint, panel: PanelRegion) => outline(panel).some(ring => ring.some((a, i) => distance(point, projectToSegment(point, a, ring[(i + 1) % ring.length]).point) < 2.5));
  let next = seams;
  for (const id of shared) {
    const source = next.find(seam => seam.id === id) ?? next.find(seam => seam.id === id.replace(/:mirror$/, '')); if (!source) continue;
    const mirrored = source.id !== id, place = (point: PanellingPoint) => mirrored ? { x: 2 * axis - point.x, y: point.y } : point;
    const count = source.anchors.length - 1, steps = 60, keep: boolean[] = [], line: PanellingPoint[] = [];
    for (let i = 0; i < count; i++) for (let step = 0; step < steps; step++) { const point = place(onStretch(source.anchors[i], source.anchors[i + 1], (step + .5) / steps)); line.push(point); keep.push(!(onEdge(point, first) && onEdge(point, second))); }
    // A seam that only ends on the shared line touches both panels at its tip. That tip stays.
    for (let i = 0; i < keep.length; i++) if (!keep[i]) { let end = i, long = 0; while (end + 1 < keep.length && !keep[end + 1]) { end++; long += distance(line[end], line[end - 1]); } if (long < 12) keep.fill(true, i, end + 1); i = end; }
    if (keep.every(Boolean)) continue;
    const pieces: PanellingSeam[] = []; let from = -1;
    for (let i = 0; i <= keep.length; i++) {
      if (keep[i] && from < 0) from = i;
      if (!keep[i] && from >= 0) { if (i - from > 2) pieces.push(seamStretch(source, from / steps, i / steps)); from = -1; }
    }
    next = next.flatMap(seam => seam !== source ? [seam] : pieces.map((piece, i) => i ? { ...piece, id: uid(), label: `${seam.label} ${i + 1}`, mirrorGroupId: seam.mirrorLinked ? uid() : undefined } : piece));
  }
  return next;
}
function seamStretch(seam: PanellingSeam, from: number, to: number): PanellingSeam {
  const anchors: SeamAnchor[] = [];
  for (let index = Math.floor(from); index < Math.ceil(to); index++) {
    const low = Math.max(0, from - index), high = Math.min(1, to - index);
    let start: SeamAnchor = seam.anchors[index], end: SeamAnchor = seam.anchors[index + 1];
    if (!start || !end) continue;
    const curved = Boolean(start.outgoing || end.incoming), a = start, b = end;
    if (high < 1) { if (curved) { const cut = bezierSplit(start, end, high); start = cut.start; end = cut.inserted; } else end = { id: uid(), handleMode: 'corner', ...onStretch(a, b, high) }; }
    if (low > 0) { if (curved) { const cut = bezierSplit(start, end, low / high); start = cut.inserted; end = cut.end; } else start = { id: uid(), handleMode: 'corner', ...onStretch(a, b, low) }; }
    if (anchors.length) anchors[anchors.length - 1] = { ...anchors[anchors.length - 1], outgoing: start.outgoing }; else anchors.push({ ...start, incoming: undefined });
    anchors.push(end);
  }
  if (anchors.length) anchors[anchors.length - 1] = { ...anchors[anchors.length - 1], outgoing: undefined };
  return { ...seam, anchors };
}
const outlines = new WeakMap<PanelRegion, PanellingPoint[][]>();
export function outline(panel: PanelRegion): PanellingPoint[][] {
  let rings = outlines.get(panel);
  if (!rings) {
    rings = [...panel.path.matchAll(/M([^Z]+)Z/gi)].map(match => {
      const values = match[1].match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi)?.map(Number) ?? [], ring: PanellingPoint[] = [];
      for (let i = 0; i + 1 < values.length; i += 2) ring.push({ x: values[i], y: values[i + 1] });
      return ring;
    }).filter(ring => ring.length > 2);
    outlines.set(panel, rings);
  }
  return rings;
}
export const neighbours = (panel: PanelRegion, panels: PanelRegion[]) => panels.filter(row => row.id !== panel.id && row.parentId === panel.parentId && row.seamIds.some(id => panel.seamIds.includes(id)));

/** Seams that divide a panel into equal strips: across, down, or on a slant. */
export function dividePanel(panel: PanelRegion, parts: number, direction: 'across' | 'down' | 'slant', labelled: string): PanellingSeam[] {
  const loops: BoundaryLoop[] = outline(panel).map((points, index) => ({ id: panel.id + index, role: 'outer', surfaceId: panel.parentId, points }));
  const angle = direction === 'across' ? 0 : direction === 'down' ? Math.PI / 2 : -Math.PI / 4, way = { x: Math.cos(angle), y: Math.sin(angle) }, normal = { x: -way.y, y: way.x };
  const spots = panel.points.map(point => dot(point, normal)), runs = panel.points.map(point => dot(point, way));
  const low = Math.min(...spots), high = Math.max(...spots), start = Math.min(...runs) - 40, end = Math.max(...runs) + 40;
  return Array.from({ length: parts - 1 }, (_, index) => {
    const at = low + (high - low) * (index + 1) / parts, on = (run: number): SeamAnchor => ({ id: uid(), handleMode: 'corner', ...add(times(way, run), times(normal, at)) });
    return trimToSurface({ id: uid(), label: `${labelled} ${index + 1}`, parentSurfaceId: panel.parentId, construction: 'standard', anchors: [on(start), on(end)] }, loops);
  }).flat();
}

export type PanelIssue = { id: string; kind: 'thin' | 'small'; seamId?: string; panelId?: string; text: string };
/** Things a sewing room would send back: seams that divide nothing, slivers and tiny pieces. */
export function panelIssues(boundaries: BoundaryLoop[], seams: PanellingSeam[], panels: PanelRegion[], cmPerUnit: number | undefined): PanelIssue[] {
  // A seam that stops short is a choice, not a mistake, so it is not listed here.
  const issues: PanelIssue[] = [];
  if (cmPerUnit) for (const panel of panels) {
    if (!panel.seamIds.length) continue;
    const ring = outline(panel)[0] ?? panel.points, around = ring.reduce((sum, point, i) => sum + distance(point, ring[(i + 1) % ring.length]), 0);
    const width = 2 * panel.area / around * cmPerUnit, area = panel.area * cmPerUnit * cmPerUnit;
    if (width < 1) issues.push({ id: 'thin:' + panel.id, kind: 'thin', panelId: panel.id, text: `${panel.label} is about ${Math.max(.1, width).toFixed(1)} cm wide. Under 1 cm is hard to sew.` });
    else if (area < 6) issues.push({ id: 'small:' + panel.id, kind: 'small', panelId: panel.id, text: `${panel.label} is very small (${area.toFixed(1)} cm²).` });
  }
  return issues;
}

// ---------------------------------------------------------------- inset shapes
export const INSET_SHAPES = [
  { id: 'circle', label: 'Circle' }, { id: 'rounded', label: 'Rounded' }, { id: 'rectangle', label: 'Rectangle' }, { id: 'triangle', label: 'Triangle' },
  { id: 'diamond', label: 'Diamond' }, { id: 'hexagon', label: 'Hexagon' }, { id: 'shield', label: 'Shield' }, { id: 'drop', label: 'Drop' }, { id: 'star', label: 'Star' }, { id: 'bolt', label: 'Bolt' },
] as const;
export type InsetShape = typeof INSET_SHAPES[number]['id'];
/** A closed, fully editable shape filling the given box. */
export function insetAnchors(shape: InsetShape, box: PanelBox): SeamAnchor[] {
  const on = (x: number, y: number) => ({ x: box.x + x * box.width, y: box.y + y * box.height });
  type Node = { at: [number, number]; in?: [number, number]; out?: [number, number] };
  const polygon = (points: [number, number][]): Node[] => points.map(at => ({ at }));
  const ring = (count: number, radius: (i: number) => number) => polygon(Array.from({ length: count }, (_, i) => { const angle = -Math.PI / 2 + i * 2 * Math.PI / count; return [.5 + Math.cos(angle) * radius(i), .5 + Math.sin(angle) * radius(i)]; }));
  const k = .2761, nodes: Node[] = shape === 'circle' ? [{ at: [.5, 0], in: [.5 - k, 0], out: [.5 + k, 0] }, { at: [1, .5], in: [1, .5 - k], out: [1, .5 + k] }, { at: [.5, 1], in: [.5 + k, 1], out: [.5 - k, 1] }, { at: [0, .5], in: [0, .5 + k], out: [0, .5 - k] }]
    : shape === 'rectangle' ? polygon([[0, 0], [1, 0], [1, 1], [0, 1]])
      : shape === 'triangle' ? polygon([[.5, 0], [1, 1], [0, 1]])
        : shape === 'diamond' ? polygon([[.5, 0], [1, .5], [.5, 1], [0, .5]])
          : shape === 'hexagon' ? polygon([[.5, 0], [1, .25], [1, .75], [.5, 1], [0, .75], [0, .25]])
            : shape === 'star' ? ring(10, i => i % 2 ? .21 : .5)
              : shape === 'bolt' ? polygon([[.62, 0], [.08, .56], [.46, .56], [.34, 1], [.92, .4], [.54, .4]])
                : shape === 'shield' ? [{ at: [0, .06] }, { at: [.5, 0] }, { at: [1, .06] }, { at: [1, .5], out: [1, .78] }, { at: [.5, 1], in: [.74, .93], out: [.26, .93] }, { at: [0, .5], in: [0, .78] }]
                  : shape === 'drop' ? [{ at: [.5, 0], in: [.42, .2], out: [.58, .2] }, { at: [1, .66], in: [1, .44], out: [1, .86] }, { at: [.5, 1], in: [.78, 1], out: [.22, 1] }, { at: [0, .66], in: [0, .86], out: [0, .44] }]
                    : (() => { const rx = Math.min(.5, .22 * Math.min(box.width, box.height) / (box.width || 1)), ry = Math.min(.5, .22 * Math.min(box.width, box.height) / (box.height || 1)), c = .45;
                      return [{ at: [rx, 0], in: [rx * c, 0] }, { at: [1 - rx, 0], out: [1 - rx * c, 0] }, { at: [1, ry], in: [1, ry * c] }, { at: [1, 1 - ry], out: [1, 1 - ry * c] }, { at: [1 - rx, 1], in: [1 - rx * c, 1] }, { at: [rx, 1], out: [rx * c, 1] }, { at: [0, 1 - ry], in: [0, 1 - ry * c] }, { at: [0, ry], out: [0, ry * c] }] as Node[]; })();
  const anchors = nodes.map(({ at, in: before, out }): SeamAnchor => ({ id: uid(), ...on(...at), handleMode: before && out && shape === 'circle' ? 'smooth' : before || out ? 'independent' : 'corner', ...(before ? { incoming: on(...before) } : {}), ...(out ? { outgoing: on(...out) } : {}) }));
  const [first] = anchors;
  return [{ ...first, incoming: undefined }, ...anchors.slice(1), { ...first, id: first.id + '~', outgoing: undefined }];
}
export { convertSeamToCurve };
