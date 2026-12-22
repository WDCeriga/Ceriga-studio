import type { ShapePath, ShapePathNode } from './shapeGeometry';

/** Live edges and distortion for vector shapes. The original outline is always kept underneath. */
export type ShapeDistortStyle = 'rough' | 'wavy' | 'zigzag' | 'pinch' | 'puff' | 'twist';
export type ShapeDistort = { style: ShapeDistortStyle; /** 0–100 */ amount: number; /** 1–100, how many ridges */ detail?: number; seed?: number };
export const SHAPE_DISTORTS: { id: ShapeDistortStyle; label: string; amount: number; detail?: number }[] = [
  { id: 'rough', label: 'Rough', amount: 25, detail: 55 }, { id: 'wavy', label: 'Wavy', amount: 30, detail: 35 }, { id: 'zigzag', label: 'Zigzag', amount: 30, detail: 35 },
  { id: 'pinch', label: 'Pinch', amount: 40 }, { id: 'puff', label: 'Puff', amount: 40 }, { id: 'twist', label: 'Twist', amount: 30 },
];
type P = { x: number; y: number };
const MAX_POINTS = 1600;
const mix = (a: P, b: P, t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const cubic = (a: P, b: P, c: P, d: P, t: number) => { const u = 1 - t; return { x: u * u * u * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t * t * t * d.x, y: u * u * u * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t * t * t * d.y }; };
const contoursOf = (path: ShapePath): ShapePath[] => [{ ...path, subpaths: undefined }, ...(path.subpaths ?? []).flatMap(contoursOf)];
const random = (seed: number) => { let s = (seed * 2654435761) >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

/** Runs of points between real corners, so a square keeps its four corners. */
function runsOf(path: ShapePath): { runs: P[][]; loop: boolean } {
  const nodes = path.nodes, count = nodes.length, segments = path.closed ? count : count - 1, lines: P[][] = [];
  for (let i = 0; i < segments; i++) {
    const a = nodes[i], b = nodes[(i + 1) % count], steps = a.out || b.in ? 14 : 1;
    lines.push(Array.from({ length: steps + 1 }, (_, s) => s === 0 ? { x: a.x, y: a.y } : s === steps ? { x: b.x, y: b.y } : cubic(a, a.out ?? a, b.in ?? b, b, s / steps)));
  }
  const usable = lines.filter(line => line.some(p => Math.hypot(p.x - line[0].x, p.y - line[0].y) > 1e-6));
  if (!usable.length) return { runs: [], loop: false };
  const corner = (before: P[], after: P[]) => { const a = before.at(-1)!, b = before.at(-2)!, c = after[1], u = Math.atan2(a.y - b.y, a.x - b.x), v = Math.atan2(c.y - a.y, c.x - a.x); let turn = Math.abs(v - u); if (turn > Math.PI) turn = 2 * Math.PI - turn; return turn > .6; };
  const first = path.closed ? usable.findIndex((line, i) => corner(usable[(i - 1 + usable.length) % usable.length], line)) : 0;
  const ordered = first > 0 ? [...usable.slice(first), ...usable.slice(0, first)] : usable, runs: P[][] = [];
  ordered.forEach((line, i) => { if (!i || corner(ordered[i - 1], line)) runs.push([...line]); else runs.at(-1)!.push(...line.slice(1)); });
  return { runs, loop: path.closed && first < 0 };
}
const lengthOf = (points: P[]) => points.reduce((sum, p, i) => i ? sum + Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) : 0, 0);
/** Even points along a run, each with the direction pointing away from it. */
function walk(points: P[], offsets: number[]) {
  const total = lengthOf(points); let at = 1, passed = 0;
  return offsets.map(offset => {
    const want = offset * total;
    while (at < points.length - 1 && passed + Math.hypot(points[at].x - points[at - 1].x, points[at].y - points[at - 1].y) < want) { passed += Math.hypot(points[at].x - points[at - 1].x, points[at].y - points[at - 1].y); at++; }
    const a = points[at - 1], b = points[at], step = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { point: mix(a, b, Math.max(0, Math.min(1, (want - passed) / step))), normal: { x: -(b.y - a.y) / step, y: (b.x - a.x) / step } };
  });
}
/** Smooth handles through a list of points. */
function smooth(nodes: P[], closed: boolean): ShapePathNode[] {
  return nodes.map((p, i) => {
    const before = nodes[i - 1] ?? (closed ? nodes.at(-1)! : p), after = nodes[i + 1] ?? (closed ? nodes[0] : p), dx = (after.x - before.x) / 6, dy = (after.y - before.y) / 6;
    return { ...p, in: { x: p.x - dx, y: p.y - dy }, out: { x: p.x + dx, y: p.y + dy } };
  });
}

/** `path` is in percent of the box; the result stays inside the original outline's own bounds. */
export function distortPath(path: ShapePath, distort: ShapeDistort | undefined, width: number, height: number): ShapePath {
  const amount = Math.max(0, Math.min(100, distort?.amount ?? 0)) / 100;
  if (!distort || !amount || !path.nodes.length) return path;
  const sx = Math.max(1, width) / 100, sy = Math.max(1, height) / 100;
  const real = contoursOf(path).filter(part => part.nodes.length).map(part => ({ ...part, nodes: part.nodes.map(n => ({ x: n.x * sx, y: n.y * sy, ...(n.in ? { in: { x: n.in.x * sx, y: n.in.y * sy } } : {}), ...(n.out ? { out: { x: n.out.x * sx, y: n.out.y * sy } } : {}) })) }));
  const flat = real.map(part => ({ part, ...runsOf(part) })), box = boundsOf(flat.flatMap(item => item.runs.flat()));
  if (!box) return path;
  const size = Math.max(1, Math.min(...[box.w, box.h].filter(n => n > 1), Math.max(box.w, box.h))), centre = { x: box.x + box.w / 2, y: box.y + box.h / 2 }, next = random(distort.seed ?? 1);
  let result: ShapePath[];
  if (distort.style === 'pinch' || distort.style === 'puff') {
    // Points go one way and the curves between them go the other.
    const pull = (p: P, by: number) => ({ x: centre.x + (p.x - centre.x) * by, y: centre.y + (p.y - centre.y) * by }), sign = distort.style === 'pinch' ? 1 : -1, node = 1 + sign * amount * .35, curve = 1 - sign * amount * .75;
    result = real.map(part => ({ ...part, nodes: part.nodes.map((n, i) => {
      const count = part.nodes.length, before = part.nodes[i - 1] ?? (part.closed ? part.nodes.at(-1) : undefined), after = part.nodes[i + 1] ?? (part.closed ? part.nodes[0] : undefined);
      return { ...pull(n, node), ...(before && count > 1 ? { in: pull(n.in ?? mix(n, before, 1 / 3), curve) } : {}), ...(after && count > 1 ? { out: pull(n.out ?? mix(n, after, 1 / 3), curve) } : {}) };
    }) }));
  } else if (distort.style === 'twist') {
    const reach = Math.hypot(box.w, box.h) / 2, turn = (p: P) => { const dx = p.x - centre.x, dy = p.y - centre.y, a = amount * Math.PI * (1 - Math.min(1, Math.hypot(dx, dy) / reach)); return { x: centre.x + dx * Math.cos(a) - dy * Math.sin(a), y: centre.y + dx * Math.sin(a) + dy * Math.cos(a) }; };
    const total = flat.reduce((sum, item) => sum + item.runs.reduce((all, run) => all + lengthOf(run), 0), 0), spacing = Math.max(size / 14, total / MAX_POINTS);
    result = flat.map(({ part, runs, loop }) => build(part, runs, loop, run => { const n = Math.max(3, Math.ceil(lengthOf(run) / spacing)); return walk(run, Array.from({ length: n + 1 }, (_, i) => i / n)).map(item => turn(item.point)); }, true));
  } else {
    const detail = Math.max(1, Math.min(100, distort.detail ?? 40)), total = flat.reduce((sum, item) => sum + item.runs.reduce((all, run) => all + lengthOf(run), 0), 0);
    const spacing = Math.max(size / (2 + detail * (distort.style === 'rough' ? 1.1 : .4)), total / MAX_POINTS), rough = distort.style === 'rough';
    // Ridges never get so tall that neighbours fold over each other.
    const lift = Math.min(size * amount * (rough ? .12 : .1), spacing * (rough ? 1.1 : .8));
    result = flat.map(({ part, runs, loop }) => build(part, runs, loop, run => {
      let n = Math.max(1, Math.round(lengthOf(run) / spacing)); if (loop) n = Math.max(4, n + n % 2);
      if (rough) return walk(run, Array.from({ length: n + 1 }, (_, i) => i && i < n ? (i + (next() - .5) * .6) / n : i / n)).map(({ point, normal }) => { const by = (next() * 2 - 1) * lift; return { x: point.x + normal.x * by, y: point.y + normal.y * by }; });
      const steps = loop ? Array.from({ length: n + 1 }, (_, i) => i / n) : [0, ...Array.from({ length: n }, (_, i) => (i + .5) / n), 1];
      return walk(run, steps).map(({ point, normal }, i) => { const by = !loop && (!i || i === steps.length - 1) ? 0 : i % 2 ? lift : -lift; return { x: point.x + normal.x * by, y: point.y + normal.y * by }; });
    }, distort.style === 'wavy'));
  }
  // Fit back into the space the original filled, so the print size stays true.
  const now = boundsOf(result.flatMap(part => runsOf(part).runs.flat())); if (!now) return path;
  const place = (p: P) => ({ x: (now.w > 1e-6 ? box.x + (p.x - now.x) * (box.w > 1e-6 ? box.w / now.w : 1) : p.x) / sx, y: (now.h > 1e-6 ? box.y + (p.y - now.y) * (box.h > 1e-6 ? box.h / now.h : 1) : p.y) / sy });
  const parts = result.map(part => ({ ...part, nodes: part.nodes.map(n => ({ ...place(n), ...(n.in ? { in: place(n.in) } : {}), ...(n.out ? { out: place(n.out) } : {}) })) }));
  return { ...parts[0], ...(path.fillRule ? { fillRule: path.fillRule } : {}), ...(parts.length > 1 ? { subpaths: parts.slice(1) } : {}) };
}
function boundsOf(points: P[]) {
  if (!points.length) return null;
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const p of points) { left = Math.min(left, p.x); right = Math.max(right, p.x); top = Math.min(top, p.y); bottom = Math.max(bottom, p.y); }
  return { x: left, y: top, w: right - left, h: bottom - top };
}
function build(part: ShapePath, runs: P[][], loop: boolean, points: (run: P[]) => P[], curved: boolean): ShapePath {
  const nodes: ShapePathNode[] = [];
  for (const run of runs) {
    let row = points(run); if (loop) row = row.slice(0, -1);
    const shaped: ShapePathNode[] = curved ? smooth(row, loop) : row, last = nodes.at(-1);
    if (last && shaped.length) { nodes[nodes.length - 1] = { ...last, out: shaped[0].out }; nodes.push(...shaped.slice(1)); } else nodes.push(...shaped);
  }
  if (part.closed && !loop && nodes.length > 2) { const end = nodes.pop()!; nodes[0] = { ...nodes[0], in: end.in }; }
  if (!nodes.length) return part;
  return { ...part, nodes };
}
