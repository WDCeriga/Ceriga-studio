import svgpath from 'svgpath';
import type { ResolvedGarmentLayer } from './garmentSvgCatalog';
import { flattenPathContours, pointInLoop, signedArea } from '../features/panelling/panellingGeometry';

/*
 * Ribs for a drawn neckband. The outline leaves each piece of the band (front, back, or the two halves of a V)
 * as its own closed shape, so ribs are laid along the middle of that shape: evenly spaced, square to the
 * band, and running from edge to edge right up into the shoulders and the point of a V.
 */
type P = { x: number; y: number };
const gap = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);

/** Every closed shape in a drawing, with all of its transforms applied. */
function shapes(raw: string): P[][] {
  const root = new DOMParser().parseFromString(raw, 'image/svg+xml').documentElement;
  return [...root.querySelectorAll('path')].flatMap(path => {
    if (path.closest('defs,clipPath,mask') || path.getAttribute('fill') === 'none') return [];
    let curve = svgpath(path.getAttribute('d') ?? '');
    for (let at: Element | null = path; at && at !== root; at = at.parentElement) {
      const move = at.getAttribute('transform');
      if (move) curve = svgpath(curve.toString()).transform(move);
    }
    return flattenPathContours(curve.toString(), 4);
  }).filter(ring => ring.length > 8 && Math.abs(signedArea(ring)) > 300);
}

/** Points spread evenly along a line. */
function spread(run: P[], count: number): P[] {
  const along = [0];
  for (let i = 1; i < run.length; i++) along.push(along[i - 1] + gap(run[i - 1], run[i]));
  const total = along[along.length - 1];
  let from = 0;
  return Array.from({ length: count + 1 }, (_, k) => {
    const want = total * k / count;
    while (from < along.length - 2 && along[from + 1] < want) from++;
    const t = (want - along[from]) / (along[from + 1] - along[from] || 1), a = run[from], b = run[from + 1];
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  });
}

/** The line down the middle of a long, narrow shape. */
function middleLine(ring: P[]): { line: P[]; width: number } {
  const N = 120, round = spread([...ring, ring[0]], N).slice(0, N);
  let best = { cost: Infinity, from: 0, to: 0 };
  // The ends are where splitting the outline in two leaves its sides closest together.
  for (let from = 0; from < N; from++) for (let to = from + 20; to <= from + N - 20 && to < N + from; to++) {
    if (to >= N) break;
    let cost = 0;
    for (let k = 1; k < 12; k++) {
      const a = round[Math.round(from + (to - from) * k / 12) % N], b = round[(Math.round(from - (N - to + from) * k / 12) + N * 2) % N];
      cost += gap(a, b);
      if (cost >= best.cost) break;
    }
    if (cost < best.cost) best = { cost, from, to };
  }
  const { from, to } = best, one: P[] = [], other: P[] = [];
  for (let i = from; i <= to; i++) one.push(round[i]);
  for (let i = from; i >= to - N; i--) other.push(round[(i + N) % N]);
  const K = 160, a = spread(one, K), b = spread(other, K);
  let line = a.map((p, i) => ({ x: (p.x + b[i].x) / 2, y: (p.y + b[i].y) / 2 }));
  for (let pass = 0; pass < 6; pass++) line = line.map((p, i) => i && i < K ? { x: (line[i - 1].x + p.x * 2 + line[i + 1].x) / 4, y: (line[i - 1].y + p.y * 2 + line[i + 1].y) / 4 } : p);
  return { line, width: best.cost / 11 };
}

function ribsAcross(ring: P[], pitch: number): string {
  const { line, width } = middleLine(ring), last = line.length - 1;
  let length = 0;
  for (let i = 1; i <= last; i++) length += gap(line[i - 1], line[i]);
  const count = Math.max(1, Math.round(length / pitch)), reach = Math.max(2, Math.round(width * .7 / (length / last)));
  let result = '';
  for (const [index, at] of spread(line, count * 2).entries()) {
    if (index % 2 === 0) continue;
    const near = index / (count * 2) * last, a = line[Math.max(0, Math.floor(near - reach))], b = line[Math.min(last, Math.ceil(near + reach))];
    const size = gap(a, b) || 1, nx = -(b.y - a.y) / size, ny = (b.x - a.x) / size;
    let up = Infinity, down = Infinity;
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i], q = ring[(i + 1) % ring.length], ex = q.x - p.x, ey = q.y - p.y, cross = nx * ey - ny * ex;
      if (Math.abs(cross) < 1e-9) continue;
      const t = ((p.x - at.x) * ey - (p.y - at.y) * ex) / cross, s = ((p.x - at.x) * ny - (p.y - at.y) * nx) / cross;
      if (s < 0 || s > 1) continue;
      if (t >= 0) up = Math.min(up, t); else down = Math.min(down, -t);
    }
    // Tuck both ends just under the outline, so no rib stops short of it.
    if (up > width * 2 || down > width * 2) continue;
    const point = (t: number) => `${(at.x + nx * t).toFixed(2)},${(at.y + ny * t).toFixed(2)}`;
    result += `M${point(up + 2.5)}L${point(-down - 2.5)}`;
  }
  return result;
}

const cache = new Map<string, string>();
/** Rib lines for the whole neckband, or nothing when the outline does not close around it. */
export function neckBandRibs(layers: readonly ResolvedGarmentLayer[], pitch: number): string {
  const neck = layers.find(layer => layer.id === 'neck');
  const ink = layers.filter(layer => layer.id === 'outline' || layer.id === 'neckOutline');
  if (!neck || !ink.length || typeof DOMParser === 'undefined') return '';
  const key = [pitch, neck.svgRaw, ...ink.map(layer => layer.svgRaw)].join('|'), known = cache.get(key);
  if (known !== undefined) return known;
  const [outer, ...rest] = shapes(neck.svgRaw).sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)));
  let result = '';
  if (outer) {
    const holes = rest.filter(ring => pointInLoop(ring[0], outer));
    const bands = ink.flatMap(layer => shapes(layer.svgRaw)).filter(ring => {
      const some = ring.filter((_, i) => i % 3 === 0), share = (test: (p: P) => boolean) => some.filter(test).length / some.length;
      return share(p => pointInLoop(p, outer)) > .92 && holes.every(hole => share(p => pointInLoop(p, hole)) < .08
        && !pointInLoop({ x: hole.reduce((sum, p) => sum + p.x, 0) / hole.length, y: hole.reduce((sum, p) => sum + p.y, 0) / hole.length }, ring));
    });
    result = bands.map(ring => ribsAcross(ring, pitch)).join('');
  }
  if (cache.size > 40) cache.clear();
  cache.set(key, result);
  return result;
}
