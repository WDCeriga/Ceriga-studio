import type { PatternPrimitive } from './generatedPatterns';

/** Shared drawing helpers for repeats: seeded randomness, noise that wraps, and shapes traced from it. */
export const f = (v: number) => Math.round(v * 10) / 10;
export const TAU = Math.PI * 2;
export const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
export const mod = (v: number, m: number) => ((v % m) + m) % m;
export function seeded(seed: number) {
  let state = seed >>> 0;
  return () => { state += 0x6D2B79F5; let word = Math.imul(state ^ state >>> 15, state | 1); word ^= word + Math.imul(word ^ word >>> 7, word | 61); return ((word ^ word >>> 14) >>> 0) / 4294967296; };
}
export function latticeHash(x: number, y: number, seed: number) {
  let n = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
/** Value noise that repeats exactly every `cells` cells across a 0–1 tile. */
export function periodic(u: number, v: number, cells: number, seed: number) {
  const x = mod(u, 1) * cells, y = mod(v, 1) * cells, ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), g = (a: number, b: number) => latticeHash(mod(a, cells), mod(b, cells), seed);
  return (g(ix, iy) * (1 - sx) + g(ix + 1, iy) * sx) * (1 - sy) + (g(ix, iy + 1) * (1 - sx) + g(ix + 1, iy + 1) * sx) * sy;
}
export function fbm(u: number, v: number, cells: number, octaves: number, seed: number) {
  let sum = 0, amp = .5, total = 0, c = Math.max(1, Math.round(cells));
  for (let i = 0; i < octaves; i++) { sum += periodic(u, v, c, seed + i * 17) * amp; total += amp; amp *= .5; c *= 2; }
  return sum / total;
}

export type Field = (u: number, v: number) => number;
/** Trace the area where a field is above a level into one filled path. */
export function isoPath(field: Field | Float32Array, res: number, size: number, level: number) {
  const values = field instanceof Float32Array ? field : sampleField(field, res), at = (x: number, y: number) => values[(y % res) * res + (x % res)], k = size / res, parts: string[] = [];
  for (let y = 0; y < res; y++) {
    let run = -1;
    const flush = (end: number) => { if (run >= 0) { parts.push(`M${f(run * k)} ${f(y * k)}H${f(end * k)}V${f((y + 1) * k)}H${f(run * k)}Z`); run = -1; } };
    for (let x = 0; x < res; x++) {
      const a = at(x, y), b = at(x + 1, y), c = at(x + 1, y + 1), d = at(x, y + 1), ia = a > level, ib = b > level, ic = c > level, id = d > level;
      if (ia && ib && ic && id) { if (run < 0) run = x; continue; }
      flush(x);
      if (!ia && !ib && !ic && !id) continue;
      const cut = (p: number, q: number) => clamp((level - p) / ((q - p) || 1e-6)), pts: [number, number][] = [];
      if (ia) pts.push([x, y]); if (ia !== ib) pts.push([x + cut(a, b), y]);
      if (ib) pts.push([x + 1, y]); if (ib !== ic) pts.push([x + 1, y + cut(b, c)]);
      if (ic) pts.push([x + 1, y + 1]); if (ic !== id) pts.push([x + 1 - cut(c, d), y + 1]);
      if (id) pts.push([x, y + 1]); if (id !== ia) pts.push([x, y + 1 - cut(d, a)]);
      if (pts.length > 2) parts.push('M' + pts.map(([px, py]) => `${f(px * k)} ${f(py * k)}`).join('L') + 'Z');
    }
    flush(res);
  }
  return parts.join('');
}
export function sampleField(field: Field, res: number) {
  const out = new Float32Array(res * res);
  for (let y = 0; y < res; y++) for (let x = 0; x < res; x++) out[y * res + x] = field(x / res, y / res);
  return out;
}
export const shape = (d: string, fill: number, extra: Partial<Extract<PatternPrimitive, { tag: 'path' }>> = {}): PatternPrimitive => ({ tag: 'path', d, fill, ...extra });

/** Evenly spread points on a tile that wraps. */
export function spread(count: number, size: number, random: () => number) {
  const out: [number, number][] = [];
  for (let i = 0; i < count; i++) {
    let best: [number, number] = [random() * size, random() * size], score = -1;
    for (let c = 0; c < 6; c++) {
      const p: [number, number] = [random() * size, random() * size]; let near = Infinity;
      for (const q of out) { const dx = Math.min(Math.abs(p[0] - q[0]), size - Math.abs(p[0] - q[0])), dy = Math.min(Math.abs(p[1] - q[1]), size - Math.abs(p[1] - q[1])); near = Math.min(near, dx * dx + dy * dy); }
      if (near > score) { score = near; best = p; }
    }
    out.push(best);
  }
  return out;
}
export function blobPath(random: () => number, radius: number, rough: number, stretch = 1, points = 10) {
  const row = Array.from({ length: points }, (_, i) => { const a = i / points * TAU, r = radius * (1 - rough * .5 + random() * rough); return [Math.cos(a) * r * stretch, Math.sin(a) * r] as [number, number]; });
  return smoothLoop(row);
}
export function smoothLoop(row: [number, number][]) {
  const mid = (a: [number, number], b: [number, number]) => `${f((a[0] + b[0]) / 2)} ${f((a[1] + b[1]) / 2)}`;
  return `M${mid(row[row.length - 1], row[0])}` + row.map((p, i) => `Q${f(p[0])} ${f(p[1])} ${mid(p, row[(i + 1) % row.length])}`).join('') + 'Z';
}
/** Toroidal Voronoi cells, inset so neighbours keep an even gap. */
export function voronoi(sites: [number, number][], size: number, gap: number) {
  const cells: [number, number][][] = [];
  for (const site of sites) {
    let poly: [number, number][] = [[site[0] - size, site[1] - size], [site[0] + size, site[1] - size], [site[0] + size, site[1] + size], [site[0] - size, site[1] + size]];
    for (const other of sites) for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
      if (other === site && !ox && !oy) continue;
      const qx = other[0] + ox * size, qy = other[1] + oy * size, dx = qx - site[0], dy = qy - site[1], len = Math.hypot(dx, dy);
      if (!len || len > size * 1.5) continue;
      const nx = dx / len, ny = dy / len, limit = len / 2 - gap / 2, side = (p: [number, number]) => (p[0] - site[0]) * nx + (p[1] - site[1]) * ny - limit, next: [number, number][] = [];
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length], sa = side(a), sb = side(b);
        if (sa <= 0) next.push(a);
        if ((sa < 0 && sb > 0) || (sa > 0 && sb < 0)) { const t = sa / (sa - sb); next.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
      }
      poly = next;
      if (poly.length < 3) break;
    }
    if (poly.length >= 3) cells.push(poly);
  }
  return cells;
}
export function roundedPolygon(poly: [number, number][], radius: number) {
  const n = poly.length, parts: string[] = [];
  for (let i = 0; i < n; i++) {
    const p = poly[i], a = poly[(i - 1 + n) % n], b = poly[(i + 1) % n], la = Math.hypot(a[0] - p[0], a[1] - p[1]) || 1, lb = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1, ra = Math.min(radius, la * .48), rb = Math.min(radius, lb * .48);
    const s = [p[0] + (a[0] - p[0]) / la * ra, p[1] + (a[1] - p[1]) / la * ra], e = [p[0] + (b[0] - p[0]) / lb * rb, p[1] + (b[1] - p[1]) / lb * rb];
    parts.push(`${i ? 'L' : 'M'}${f(s[0])} ${f(s[1])}Q${f(p[0])} ${f(p[1])} ${f(e[0])} ${f(e[1])}`);
  }
  return parts.join('') + 'Z';
}
export const circlePath = (x: number, y: number, r: number) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(r * 2)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-r * 2)} 0Z`;

/** Like `periodic`, with its own cell count each way, for stretched shapes. */
export function stretched(u: number, v: number, cx: number, cy: number, seed: number) {
  const x = mod(u, 1) * cx, y = mod(v, 1) * cy, ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), g = (a: number, b: number) => latticeHash(mod(a, cx), mod(b, cy), seed);
  return (g(ix, iy) * (1 - sx) + g(ix + 1, iy) * sx) * (1 - sy) + (g(ix, iy + 1) * (1 - sx) + g(ix + 1, iy + 1) * sx) * sy;
}
/** Contour lines at each whole step of a field, joined into long strokes of even weight. */
export function contourPath(field: Field, res: number, size: number, levels: number[]) {
  const values = sampleField(field, res), at = (x: number, y: number) => values[(y % res) * res + (x % res)], k = size / res, parts: string[] = [];
  for (const level of levels) {
    const links = new Map<string, string[]>(), join = (a: string, b: string) => { (links.get(a) ?? links.set(a, []).get(a)!).push(b); (links.get(b) ?? links.set(b, []).get(b)!).push(a); };
    for (let y = 0; y < res; y++) for (let x = 0; x < res; x++) {
      const a = at(x, y), b = at(x + 1, y), c = at(x + 1, y + 1), d = at(x, y + 1), cut = (p: number, q: number) => (level - p) / ((q - p) || 1e-6), hits: string[] = [];
      if (a > level !== b > level) hits.push(`${f((x + cut(a, b)) * k)} ${f(y * k)}`);
      if (b > level !== c > level) hits.push(`${f((x + 1) * k)} ${f((y + cut(b, c)) * k)}`);
      if (c > level !== d > level) hits.push(`${f((x + cut(d, c)) * k)} ${f((y + 1) * k)}`);
      if (d > level !== a > level) hits.push(`${f(x * k)} ${f((y + cut(a, d)) * k)}`);
      for (let i = 0; i + 1 < hits.length; i += 2) if (hits[i] !== hits[i + 1]) join(hits[i], hits[i + 1]);
    }
    const walk = (from: string) => { let point = from; const line = [from]; for (;;) { const next = links.get(point)?.pop(); if (!next) break; const back = links.get(next)!, i = back.indexOf(point); if (i >= 0) back.splice(i, 1); line.push(next); point = next; } if (line.length > 1) parts.push('M' + line.join('L')); };
    for (const [point, next] of links) if (next.length % 2) walk(point);
    for (const [point, next] of links) while (next.length) walk(point);
  }
  return parts.join('');
}
/** Colours in between, so dyes melt instead of stepping. */
export function melt(colors: string[], steps: number) {
  const rgb = colors.map(color => [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16))), last = colors.length - 1;
  return Array.from({ length: steps + 1 }, (_, i) => { const at = i / steps * last, k = Math.min(last - 1, Math.floor(at)), mix = at - k; return '#' + [0, 1, 2].map(c => Math.round(rgb[k][c] * (1 - mix) + rgb[k + 1][c] * mix).toString(16).padStart(2, '0')).join(''); });
}
