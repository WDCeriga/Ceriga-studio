import { contours } from 'd3-contour';
import simplify from 'simplify-js';
import { boxBlur } from './distanceField';
import { growMask } from './fillBucket';
import { removeImageBackground } from './removeImageBackground';

/** Takes a flat picture apart. Works on plain pixels and runs in the turnInto worker. */
type Pixels = { data: Uint8ClampedArray; width: number; height: number };
export type SplitMode = 'objects' | 'areas';
/** `label` is the piece under each pixel, 0 for background. */
export type SplitMap = { mode: SplitMode; label: Uint16Array; width: number; height: number; count: number; /** Share of the picture, by piece. */ shares: number[] };
export type CutPiece = { x: number; y: number; width: number; height: number; data: Uint8ClampedArray };
export const MAX_OBJECTS = 40;
const MOST_PIECES = 400;

const seeThrough = ({ data }: Pixels) => { let clear = 0; for (let i = 3; i < data.length; i += 4) if (data[i] < 128) clear++; return clear > data.length / 4 * .01; };
/** The picture without its plain background; one that is already cut out stays as it is. */
const cutOut = (pixels: Pixels) => seeThrough(pixels) ? pixels.data : removeImageBackground(pixels.data, pixels.width, pixels.height, 38, 14);

/** Joined-up patches of a mask, biggest first, numbered from 1. */
function components(mask: Uint8Array, width: number, height: number, least: number) {
  const seen = new Int32Array(mask.length), queue = new Int32Array(mask.length), sizes: number[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    let head = 0, tail = 0; const id = sizes.length + 1; seen[start] = id; queue[tail++] = start;
    while (head < tail) { const i = queue[head++], x = i % width; for (let k = 0; k < 4; k++) { const n = k === 0 ? (x ? i - 1 : -1) : k === 1 ? (x < width - 1 ? i + 1 : -1) : k === 2 ? i - width : i + width; if (n >= 0 && n < mask.length && mask[n] && !seen[n]) { seen[n] = id; queue[tail++] = n; } } }
    sizes.push(tail);
  }
  return ranked(seen, sizes, least);
}
function ranked(raw: Int32Array, sizes: number[], least: number) {
  const order = sizes.map((size, i) => ({ size, i })).filter(item => item.size >= least).sort((a, b) => b.size - a.size).slice(0, MOST_PIECES), to = new Uint16Array(sizes.length + 1), label = new Uint16Array(raw.length);
  order.forEach((item, at) => { to[item.i + 1] = at + 1; });
  for (let i = 0; i < raw.length; i++) label[i] = to[raw[i]];
  return { label, count: order.length, shares: order.map(item => item.size / raw.length) };
}

/** Separate things on a plain or empty background. A finer detail keeps apart what sits close together. */
function findObjects(pixels: Pixels, detail: number) {
  const { width, height } = pixels, data = cutOut(pixels), mask = new Uint8Array(width * height), longest = Math.max(width, height);
  for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4 + 3] > 90 ? 1 : 0;
  const filled = mask.reduce((sum, v) => sum + v, 0), grown = mask.slice(); growMask(grown, width, height, Math.round((1 - detail / 100) ** 1.6 * longest * .035));
  return { ...components(grown, width, height, Math.max(16, mask.length * .00025)), filled: filled / mask.length };
}

/** Patches of one colour or shade, for things that touch (Felzenszwalb and Huttenlocher's region merging). */
function findAreas(pixels: Pixels, detail: number) {
  const { width, height, data } = pixels, total = width * height, alpha = new Uint8Array(total), planes = [0, 1, 2].map(c => { const plane = new Float32Array(total); for (let i = 0; i < total; i++) plane[i] = data[i * 4 + c]; return boxBlur(plane, width, height, 1); });
  for (let i = 0; i < total; i++) alpha[i] = data[i * 4 + 3] > 90 ? 1 : 0;
  const STEPS = 1024, weigh = (a: number, b: number) => Math.min(STEPS - 1, Math.round(Math.sqrt(.3 * (planes[0][a] - planes[0][b]) ** 2 + .59 * (planes[1][a] - planes[1][b]) ** 2 + .11 * (planes[2][a] - planes[2][b]) ** 2) * 4));
  const ways = [1, width, width + 1, width - 1], counts = new Uint32Array(STEPS + 1);
  const each = (visit: (a: number, way: number, weight: number) => void) => { for (let i = 0; i < total; i++) { if (!alpha[i]) continue; const x = i % width; for (let k = 0; k < 4; k++) { if ((k === 0 || k === 2) && x === width - 1 || k === 3 && !x) continue; const n = i + ways[k]; if (n < total && alpha[n]) visit(i, k, weigh(i, n)); } } };
  each((_, __, w) => { counts[w + 1]++; }); for (let i = 1; i <= STEPS; i++) counts[i] += counts[i - 1];
  const edges = new Uint32Array(counts[STEPS]); const at = counts.slice(); each((i, k, w) => { edges[at[w]++] = i * 4 + k; });
  const parent = new Int32Array(total).map((_, i) => i), size = new Int32Array(total).fill(1), inner = new Float32Array(total), k = 2600, least = Math.max(20, total * .0006);
  const root = (i: number) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const join = (a: number, b: number, w: number) => { if (size[a] < size[b]) [a, b] = [b, a]; parent[b] = a; size[a] += size[b]; inner[a] = w; };
  let w = 0;
  for (let e = 0; e < edges.length; e++) { while (e >= counts[w + 1]) w++; const a = root(edges[e] >> 2), b = root((edges[e] >> 2) + ways[edges[e] & 3]); if (a !== b && w <= Math.min(inner[a] + k / size[a], inner[b] + k / size[b])) join(a, b, w); }
  // Slivers along edges join the neighbour they look most like.
  for (let e = 0; e < edges.length; e++) { const a = root(edges[e] >> 2), b = root((edges[e] >> 2) + ways[edges[e] & 3]); if (a !== b && (size[a] < least || size[b] < least)) join(a, b, 0); }
  const raw = new Int32Array(total), ids = new Map<number, number>(), sizes: number[] = [];
  for (let i = 0; i < total; i++) { if (!alpha[i]) continue; const r = root(i); let id = ids.get(r); if (!id) { sizes.push(0); id = sizes.length; ids.set(r, id); } raw[i] = id; sizes[id - 1]++; }
  return merged(ranked(raw, sizes, 12), planes, width, height, Math.round(2 + (detail / 100) ** 1.7 * 48));
}
/** Joins the two most alike neighbours, again and again, until only as many areas are left as were asked for. */
function merged(found: ReturnType<typeof ranked>, planes: Float32Array[], width: number, height: number, most: number) {
  const { label, count } = found, mean = Array.from({ length: count + 1 }, () => [0, 0, 0, 0]), near = Array.from({ length: count + 1 }, () => new Set<number>());
  for (let i = 0; i < label.length; i++) {
    const a = label[i]; if (!a) continue; const m = mean[a]; m[0] += planes[0][i]; m[1] += planes[1][i]; m[2] += planes[2][i]; m[3]++;
    for (const n of [(i + 1) % width ? i + 1 : -1, i + width]) { const b = n > 0 && n < label.length ? label[n] : 0; if (b && b !== a) { near[a].add(b); near[b].add(a); } }
  }
  const to = Uint16Array.from({ length: count + 1 }, (_, i) => i), live = new Set(Array.from({ length: count }, (_, i) => i + 1));
  const cost = (a: number, b: number) => { const p = mean[a], q = mean[b], d = .3 * (p[0] / p[3] - q[0] / q[3]) ** 2 + .59 * (p[1] / p[3] - q[1] / q[3]) ** 2 + .11 * (p[2] / p[3] - q[2] / q[3]) ** 2; return d * p[3] * q[3] / (p[3] + q[3]); };
  while (live.size > most) {
    let best = Infinity, a = 0, b = 0; for (const p of live) for (const q of near[p]) if (q > p) { const c = cost(p, q); if (c < best) { best = c; a = p; b = q; } }
    if (!a) break; for (let k = 0; k < 4; k++) mean[a][k] += mean[b][k];
    for (const q of near[b]) { near[q].delete(b); if (q !== a) { near[q].add(a); near[a].add(q); } } live.delete(b); for (let i = 1; i <= count; i++) if (to[i] === b) to[i] = a;
  }
  const raw = new Int32Array(label.length), sizes = new Array<number>(count).fill(0); for (let i = 0; i < label.length; i++) if (label[i]) { raw[i] = to[label[i]]; sizes[raw[i] - 1]++; }
  return ranked(raw, sizes, 1);
}

/** Leave out `mode` to let the picture decide: things apart from each other, or areas of colour when everything touches. */
export function findPieces(pixels: Pixels, detail: number, mode?: SplitMode): SplitMap {
  const { width, height } = pixels;
  if (mode !== 'areas') {
    const { filled, ...found } = findObjects(pixels, detail);
    if (mode === 'objects' || found.shares.filter(share => share > .002).length > 1 && filled < .9) return { mode: 'objects', width, height, ...found };
  }
  return { mode: 'areas', width, height, ...findAreas(pixels, detail) };
}

/** Fills what is missing from what is round it: average the known colours down, then spread them back up. */
export function fillBehind(data: Uint8ClampedArray, hole: Uint8Array, width: number, height: number): Uint8ClampedArray {
  const most = 720, longest = Math.max(width, height);
  if (longest > most) {
    // The fill is soft all over, so a small copy gives the same result for a fraction of the memory.
    const step = Math.ceil(longest / most), w = Math.ceil(width / step), h = Math.ceil(height / step), sums = new Float32Array(w * h * 5), small = new Uint8ClampedArray(w * h * 4), gap = new Uint8Array(w * h);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const i = y * width + x; if (hole[i]) continue; const o = (Math.floor(y / step) * w + Math.floor(x / step)) * 5, a = data[i * 4 + 3]; for (let k = 0; k < 3; k++) sums[o + k] += data[i * 4 + k] * a; sums[o + 3] += a; sums[o + 4]++; }
    for (let i = 0; i < gap.length; i++) { const n = sums[i * 5 + 4], a = sums[i * 5 + 3]; if (!n) { gap[i] = 1; continue; } if (a) for (let k = 0; k < 3; k++) small[i * 4 + k] = sums[i * 5 + k] / a; small[i * 4 + 3] = a / n; }
    const filled = fillBehind(small, gap, w, h), out = new Uint8ClampedArray(data);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = y * width + x; if (!hole[i]) continue;
      const fx = Math.max(0, Math.min(w - 1, (x + .5) / step - .5)), fy = Math.max(0, Math.min(h - 1, (y + .5) / step - .5)), x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
      for (let k = 0; k < 4; k++) out[i * 4 + k] = (filled[(y0 * w + x0) * 4 + k] * (1 - tx) + filled[(y0 * w + x1) * 4 + k] * tx) * (1 - ty) + (filled[(y1 * w + x0) * 4 + k] * (1 - tx) + filled[(y1 * w + x1) * 4 + k] * tx) * ty;
    }
    return out;
  }
  type Level = { w: number; h: number; c: Float32Array };
  const base: Level = { w: width, h: height, c: new Float32Array(width * height * 5) }, levels = [base];
  for (let i = 0; i < hole.length; i++) if (!hole[i]) { const a = data[i * 4 + 3]; base.c[i * 5] = data[i * 4] * a; base.c[i * 5 + 1] = data[i * 4 + 1] * a; base.c[i * 5 + 2] = data[i * 4 + 2] * a; base.c[i * 5 + 3] = a; base.c[i * 5 + 4] = 1; }
  while (levels.at(-1)!.w > 1 || levels.at(-1)!.h > 1) {
    const from = levels.at(-1)!, w = Math.max(1, Math.ceil(from.w / 2)), h = Math.max(1, Math.ceil(from.h / 2)), c = new Float32Array(w * h * 5);
    for (let y = 0; y < from.h; y++) for (let x = 0; x < from.w; x++) { const i = (y * from.w + x) * 5, o = ((y >> 1) * w + (x >> 1)) * 5; for (let k = 0; k < 5; k++) c[o + k] += from.c[i + k]; }
    // A fully known cell counts once, or far-away colour would outweigh what is next to the hole.
    for (let o = 0; o < c.length; o += 5) if (c[o + 4] > 1) { const by = c[o + 4]; for (let k = 0; k < 5; k++) c[o + k] /= by; }
    levels.push({ w, h, c });
  }
  for (let l = levels.length - 2; l >= 0; l--) {
    const up = levels[l + 1], to = levels[l];
    for (let y = 0; y < to.h; y++) for (let x = 0; x < to.w; x++) {
      const i = (y * to.w + x) * 5, known = to.c[i + 4]; if (known >= 1) continue;
      const fx = Math.max(0, Math.min(up.w - 1, (x + .5) / 2 - .5)), fy = Math.max(0, Math.min(up.h - 1, (y + .5) / 2 - .5)), x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(up.w - 1, x0 + 1), y1 = Math.min(up.h - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
      for (let k = 0; k < 5; k++) to.c[i + k] += ((up.c[(y0 * up.w + x0) * 5 + k] * (1 - tx) + up.c[(y0 * up.w + x1) * 5 + k] * tx) * (1 - ty) + (up.c[(y1 * up.w + x0) * 5 + k] * (1 - tx) + up.c[(y1 * up.w + x1) * 5 + k] * tx) * ty) * (1 - known);
    }
  }
  const out = new Uint8ClampedArray(data);
  for (let i = 0; i < hole.length; i++) { if (!hole[i]) continue; const n = base.c[i * 5 + 4] || 1, a = base.c[i * 5 + 3] / n; for (let k = 0; k < 3; k++) out[i * 4 + k] = a ? base.c[i * 5 + k] / n / a : 0; out[i * 4 + 3] = a; }
  return out;
}

/** Which piece each full-size pixel belongs to. Near a border the pixel goes to the side whose own colour it matches. */
function sharpen(map: SplitMap, pixels: Pixels): Uint16Array {
  const { width, height, data } = pixels, out = new Uint16Array(width * height), sx = map.width / width, sy = map.height / height, reach = 2;
  const small = new Float32Array(map.width * map.height * 3), at = (x: number, y: number) => (Math.min(height - 1, Math.floor((y + .5) / sy)) * width + Math.min(width - 1, Math.floor((x + .5) / sx))) * 4;
  for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) { const i = at(x, y), o = (y * map.width + x) * 3; small[o] = data[i]; small[o + 1] = data[i + 1]; small[o + 2] = data[i + 2]; }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const mx = Math.min(map.width - 1, Math.floor((x + .5) * sx)), my = Math.min(map.height - 1, Math.floor((y + .5) * sy)), own = map.label[my * map.width + mx], o = y * width + x; out[o] = own;
    const x0 = Math.max(0, mx - reach), x1 = Math.min(map.width - 1, mx + reach), y0 = Math.max(0, my - reach), y1 = Math.min(map.height - 1, my + reach);
    if (map.label[y0 * map.width + x0] === own && map.label[y0 * map.width + x1] === own && map.label[y1 * map.width + x0] === own && map.label[y1 * map.width + x1] === own && map.label[y0 * map.width + mx] === own && map.label[y1 * map.width + mx] === own && map.label[my * map.width + x0] === own && map.label[my * map.width + x1] === own) continue;
    let best = Infinity; for (let b = y0; b <= y1; b++) for (let a = x0; a <= x1; a++) { const c = b * map.width + a, r = c * 3, far = (a - mx) ** 2 + (b - my) ** 2, score = Math.abs(small[r] - data[o * 4]) + Math.abs(small[r + 1] - data[o * 4 + 1]) + Math.abs(small[r + 2] - data[o * 4 + 2]) + far * 7; if (score < best) { best = score; out[o] = map.label[c]; } }
  }
  return out;
}

/** Takes lettering out of the picture and closes the holes. `left` is how much of each piece is still there. */
export function liftWords(pixels: Pixels, lines: { mask: { x: number; y: number; width: number; height: number; on: Uint8Array }; trimmed: boolean; height: number }[], from: { width: number; height: number }, map: SplitMap) {
  const { width, height } = pixels, kx = width / from.width, ky = height / from.height, all = new Uint8Array(width * height), kept = new Array<number>(map.count + 1).fill(0), size = new Array<number>(map.count + 1).fill(0);
  for (const { mask, trimmed, height: tall } of lines) {
    const hole = new Uint8Array(width * height), rim = Math.ceil(1.5 * kx) + 1 + (trimmed ? Math.round(tall * kx * .16) : 0);
    for (let y = Math.floor(mask.y * ky); y < Math.min(height, (mask.y + mask.height) * ky); y++) for (let x = Math.floor(mask.x * kx); x < Math.min(width, (mask.x + mask.width) * kx); x++) { const u = Math.floor((x + .5) / kx) - mask.x, v = Math.floor((y + .5) / ky) - mask.y; if (u >= 0 && v >= 0 && u < mask.width && v < mask.height && mask.on[v * mask.width + u]) hole[y * width + x] = 1; }
    growMask(hole, width, height, rim); for (let i = 0; i < all.length; i++) if (hole[i]) all[i] = 1;
  }
  const data = fillBehind(pixels.data, all, width, height); for (let i = 0; i < all.length; i++) if (all[i] && data[i * 4 + 3] < 60) data[i * 4 + 3] = 0;
  for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) { const piece = map.label[y * map.width + x], at = Math.min(height - 1, Math.floor((y + .5) / map.height * height)) * width + Math.min(width - 1, Math.floor((x + .5) / map.width * width)); size[piece]++; if (!all[at]) kept[piece]++; }
  return { data, width, height, left: kept.map((n, i) => n / Math.max(1, size[i])) };
}

/** `objects` lists the piece numbers that make each object. Returns every object cut to its own box, and what is left behind them. */
export function cutPieces(pixels: Pixels, map: SplitMap, objects: number[][]): { pieces: CutPiece[]; behind: Uint8ClampedArray | null; outline: { x: number; y: number }[][] } {
  const { width, height, data } = pixels, total = width * height, owner = new Uint16Array(map.count + 1); objects.forEach((list, at) => list.forEach(piece => { owner[piece] = at + 1; }));
  const label = map.mode === 'objects' ? null : sharpen(map, pixels), apart = map.mode === 'objects' ? cutOut(pixels) : data, solid = map.mode === 'objects' && apart !== data;
  const of = (x: number, y: number) => owner[label ? label[y * width + x] : map.label[Math.min(map.height - 1, Math.floor((y + .5) / height * map.height)) * map.width + Math.min(map.width - 1, Math.floor((x + .5) / width * map.width))]];
  const owned = new Uint16Array(total), hole = new Uint8Array(total); for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const i = y * width + x, id = of(x, y); if (id && apart[i * 4 + 3]) { owned[i] = id; hole[i] = 1; } }
  if (map.mode === 'areas') smoothEdges(owned, hole, width, height);
  const pieces = objects.map((_, at): CutPiece | null => {
    let left = width, top = height, right = -1, bottom = -1; for (let i = 0; i < total; i++) if (owned[i] === at + 1) { const x = i % width, y = (i - x) / width; if (x < left) left = x; if (x > right) right = x; if (y < top) top = y; bottom = y; }
    if (right < 0) return null; left = Math.max(0, left - 1); top = Math.max(0, top - 1); right = Math.min(width - 1, right + 1); bottom = Math.min(height - 1, bottom + 1);
    const w = right - left + 1, h = bottom - top + 1, out = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const px = x + left, py = y + top, i = py * width + px, o = (y * w + x) * 4; let share = 1;
      // Cut edges get a soft step, so they are not jagged when printed.
      if (map.mode === 'areas') { let near = 0, seen = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const nx = px + a, ny = py + b; if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue; seen++; if (owned[ny * width + nx] === at + 1) near++; } share = owned[i] === at + 1 ? Math.min(1, near / seen * 1.35) : 0; } else if (owned[i] !== at + 1) share = 0;
      if (!share) continue; out[o] = apart[i * 4]; out[o + 1] = apart[i * 4 + 1]; out[o + 2] = apart[i * 4 + 2]; out[o + 3] = apart[i * 4 + 3] * share;
    }
    return { x: left, y: top, width: w, height: h, data: out };
  }).filter((piece): piece is CutPiece => Boolean(piece));
  // The soft rim of each object is still in the picture behind it, so the hole reaches a little past it.
  const rim = map.mode === 'areas' ? Math.max(4, Math.ceil(Math.max(width / map.width * 2, Math.max(width, height) * .008))) : Math.max(2, Math.round(Math.max(width, height) * .004)); growMask(hole, width, height, rim);
  let behind: Uint8ClampedArray | null = null;
  if (solid || map.mode === 'areas') behind = seeThrough(pixels) ? clearHoles(data, hole) : fillBehind(data, hole, width, height);
  else { let rest = 0; for (let i = 0; i < total; i++) if (data[i * 4 + 3] > 90 && !hole[i]) rest++; if (rest > total * .0005) behind = clearHoles(data, hole); }
  if (behind) { let ink = 0; for (let i = 3; i < behind.length; i += 4) if (behind[i] > 90) ink++; if (ink < total * .0005) behind = null; }
  return { pieces, behind, outline: outlines(hole, width, height) };
}
/** Grain in a photo leaves nibbled borders. Each border pixel goes with most of its neighbours, twice. */
function smoothEdges(owned: Uint16Array, hole: Uint8Array, width: number, height: number) {
  for (let pass = 0; pass < 2; pass++) {
    const was = owned.slice();
    for (let y = 2; y < height - 2; y++) for (let x = 2; x < width - 2; x++) {
      const i = y * width + x, own = was[i]; if (was[i - 1] === own && was[i + 1] === own && was[i - width] === own && was[i + width] === own) continue;
      let same = 0, best = own, most = 0; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const id = was[i + b * width + a]; if (id === own) same++; else if (id === best || best === own) { best = id; most++; } }
      if (most > 13 && most > same) { owned[i] = best; hole[i] = best ? 1 : 0; }
    }
  }
}
const clearHoles = (data: Uint8ClampedArray, hole: Uint8Array) => { const out = new Uint8ClampedArray(data); for (let i = 0; i < hole.length; i++) if (hole[i]) out[i * 4 + 3] = 0; return out; };
/** The hole as simple loops, 0–1, to tell the AI where to redraw. */
function outlines(hole: Uint8Array, width: number, height: number) {
  const rings = contours().size([width, height]).thresholds([.5])(hole as unknown as number[])[0].coordinates.map(poly => poly[0]).sort((a, b) => b.length - a.length).slice(0, 30);
  return rings.map(ring => simplify(ring.map(([x, y]) => ({ x: x / width, y: y / height })), .003, true)).filter(ring => ring.length > 3);
}
