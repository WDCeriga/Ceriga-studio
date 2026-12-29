import { closestFont, findLines, readLine, type FontSheet, type WordLine } from './readWords';
import { cutPieces, findPieces, liftWords, type SplitMap, type SplitMode } from './splitObjects';
import { contours } from 'd3-contour';
import simplify from 'simplify-js';
import { fitVectorContour } from './cleanSketchCurves';
import { growMask } from './fillBucket';
import { boxBlur } from './distanceField';
import { removeImageBackground } from './removeImageBackground';
import type { ShapePath } from './shapeGeometry';

/** One-tap conversions of a picture. Everything here works on plain pixels, so it can be tested without a browser. */
export type Pixels = { data: Uint8ClampedArray; width: number; height: number };
const lightAt = (data: Uint8ClampedArray, i: number) => { const a = data[i + 3] / 255; return (.2126 * data[i] + .7152 * data[i + 1] + .0722 * data[i + 2]) * a + 255 * (1 - a); };
const clearShare = ({ data }: Pixels) => { let clear = 0; for (let i = 3; i < data.length; i += 4) if (data[i] < 128) clear++; return clear / (data.length / 4); };

/** Logos and lettering use a few flat colours; photos do not. */
export function isFlat({ data }: Pixels) {
  const bins = new Uint32Array(512); let seen = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 200) { bins[(data[i] >> 5) << 6 | (data[i + 1] >> 5) << 3 | data[i + 2] >> 5]++; seen++; }
  return seen > 0 && [...bins].sort((a, b) => b - a).slice(0, 5).reduce((sum, n) => sum + n, 0) / seen > .93;
}
export const isSolid = (pixels: Pixels) => clearShare(pixels) <= .01;
/** What is artwork and what is background: its own see-through parts, or the flat colour round the edge. */
export function subjectMask(pixels: Pixels, holes = false): Uint8Array {
  const { width, height } = pixels, data = clearShare(pixels) > .01 ? pixels.data : removeImageBackground(pixels.data, width, height, 38, 14, undefined, { inner: holes && isFlat(pixels) }), mask = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4 + 3] > 110 ? 1 : 0;
  return dropSpecks(mask, width, height, Math.max(12, mask.length * .00025));
}

type Part = { size: number; value: number; edge: boolean; cells: Int32Array };
/** Every joined-up patch of the mask, inked or empty. */
function patches(mask: Uint8Array, width: number, height: number): { label: Int32Array; parts: Part[] } {
  const label = new Int32Array(mask.length).fill(-1), queue = new Int32Array(mask.length), parts: Part[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (label[start] >= 0) continue;
    const id = parts.length, value = mask[start]; let head = 0, tail = 0, edge = false; label[start] = id; queue[tail++] = start;
    while (head < tail) {
      const i = queue[head++], x = i % width; if (!x || x === width - 1 || i < width || i >= mask.length - width) edge = true;
      for (const n of [x ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) if (n >= 0 && n < mask.length && label[n] < 0 && mask[n] === value) { label[n] = id; queue[tail++] = n; }
    }
    parts.push({ size: tail, value, edge, cells: queue.slice(0, tail) });
  }
  return { label, parts };
}
export function dropSpecks(mask: Uint8Array, width: number, height: number, least: number) {
  for (const part of patches(mask, width, height).parts) if (part.size < least && !(part.edge && !part.value)) for (const i of part.cells) mask[i] = part.value ? 0 : 1;
  return mask;
}

/** A mask as smooth editable curves, in mask pixels. */
export function maskPath(mask: ArrayLike<number>, width: number, height: number, level = .5): ShapePath | null {
  // Room round the outside, so artwork that touches the edge still closes there.
  const w = width + 2, h = height + 2, padded = new Float32Array(w * h);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) padded[(y + 1) * w + x + 1] = mask[y * width + x];
  const smooth = boxBlur(padded, w, h, 1), rings = contours().size([w, h]).thresholds([level])(smooth as unknown as number[])[0].coordinates.flat();
  const paths = rings.flatMap(ring => { const points = simplify(ring.map(([x, y]) => ({ x: x - 1, y: y - 1 })), .55, true).slice(0, -1); return points.length >= 3 ? [fitVectorContour(points, true, .5, .95, 22)] : []; });
  return paths.length ? { ...paths[0], subpaths: paths.slice(1) } : null;
}

/** The solid shape of the picture. See-through holes stay open, and so does the middle of an O. */
export const silhouettePath = (pixels: Pixels) => maskPath(subjectMask(pixels, true), pixels.width, pixels.height);

/** The line a sticker or patch is cut along: round the artwork, a little outside it, with no inner holes. */
export function cutLinePath(pixels: Pixels, gap: number): { path: ShapePath; pad: number; width: number; height: number } | null {
  const mask = subjectMask(pixels), pad = Math.ceil(gap) + 4, width = pixels.width + pad * 2, height = pixels.height + pad * 2, out = new Uint8Array(width * height);
  for (let y = 0; y < pixels.height; y++) out.set(mask.subarray(y * pixels.width, (y + 1) * pixels.width), (y + pad) * width + pad);
  growMask(out, width, height, Math.round(gap));
  for (const part of patches(out, width, height).parts) if (!part.value && !part.edge) for (const i of part.cells) out[i] = 1;
  // Round off the corners a blade cannot turn in.
  const soft = boxBlur(Float32Array.from(out), width, height, Math.max(1, Math.round(gap * .45))), path = maskPath(soft, width, height);
  return path && { path, pad, width, height };
}

/** Evens out shadows and paper colour in a photo of a drawing: 0 is paper, 1 is ink. */
export function inkMap({ data, width, height }: Pixels): Float32Array {
  const light = new Float32Array(width * height), reach = Math.max(6, Math.round(Math.max(width, height) / 28));
  for (let i = 0; i < light.length; i++) light[i] = lightAt(data, i * 4);
  // Paper is the light part nearby: lift each patch to its bright side, then soften that into a lighting map.
  const cell = Math.max(4, Math.round(reach / 2)), cw = Math.ceil(width / cell), ch = Math.ceil(height / cell), paper = new Float32Array(cw * ch);
  for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) { const values: number[] = []; for (let y = cy * cell; y < Math.min(height, (cy + 1) * cell); y += 2) for (let x = cx * cell; x < Math.min(width, (cx + 1) * cell); x += 2) values.push(light[y * width + x]); values.sort((a, b) => a - b); paper[cy * cw + cx] = values[Math.floor(values.length * .85)] ?? 255; }
  const grown = paper.map((_, i) => { const x = i % cw, y = Math.floor(i / cw); let most = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (x + dx >= 0 && y + dy >= 0 && x + dx < cw && y + dy < ch) most = Math.max(most, paper[(y + dy) * cw + x + dx]); return most; }), even = boxBlur(boxBlur(grown, cw, ch, 2), cw, ch, 2), out = new Float32Array(light.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const gx = Math.max(0, Math.min(cw - 1, x / cell - .5)), gy = Math.max(0, Math.min(ch - 1, y / cell - .5)), x0 = Math.floor(gx), y0 = Math.floor(gy), x1 = Math.min(cw - 1, x0 + 1), y1 = Math.min(ch - 1, y0 + 1), fx = gx - x0, fy = gy - y0;
    const base = (even[y0 * cw + x0] * (1 - fx) + even[y0 * cw + x1] * fx) * (1 - fy) + (even[y1 * cw + x0] * (1 - fx) + even[y1 * cw + x1] * fx) * fy;
    out[y * width + x] = Math.max(0, Math.min(1, 1 - light[y * width + x] / Math.max(24, base)));
  }
  return out;
}

/** The best split between two groups of values (Otsu), used to tell ink from paper. */
export function splitLevel(values: Float32Array) {
  const bins = new Uint32Array(256); for (const v of values) bins[Math.max(0, Math.min(255, Math.round(v * 255)))]++;
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * bins[i];
  let below = 0, sumBelow = 0, best = 0, at = 90;
  for (let i = 0; i < 256; i++) { below += bins[i]; if (!below || below === values.length) continue; sumBelow += i * bins[i]; const a = sumBelow / below, b = (sum - sumBelow) / (values.length - below), score = below * (values.length - below) * (a - b) ** 2; if (score > best) { best = score; at = i; } }
  return at / 255;
}

/** A photographed or scanned sketch as clean black lines on nothing. */
export function cleanLines(pixels: Pixels, strength = 50): Pixels {
  const { width, height } = pixels, ink = inkMap(pixels), level = Math.max(.07, Math.min(.6, splitLevel(ink) * (1.35 - strength / 100 * .9))), soft = Math.max(.05, level * .55), solid = new Uint8Array(ink.length);
  for (let i = 0; i < ink.length; i++) solid[i] = ink[i] > level - soft * .4 ? 1 : 0;
  // Paper grain and dust go; anything joined to a real line stays.
  const kept = patches(solid, width, height), least = Math.max(14, ink.length * .00006), rim = Math.max(3, Math.round(Math.max(width, height) * .012)), data = new Uint8ClampedArray(ink.length * 4);
  // The edge of the page or the photo is not part of the drawing.
  const drop = kept.parts.map(part => part.value === 1 && (part.size < least || part.cells.every(i => { const x = i % width, y = Math.floor(i / width); return x < rim || y < rim || x >= width - rim || y >= height - rim; })));
  for (let i = 0; i < ink.length; i++) { if (!solid[i] || drop[kept.label[i]]) continue; data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 20; data[i * 4 + 3] = Math.max(0, Math.min(255, (ink[i] - level + soft * .5) / soft * 255)); }
  return { data, width, height };
}

/**
 * One-colour stencil: the dark parts become the holes that are cut out. Every light piece left floating inside
 * a hole is tied back with a bridge, so the sheet stays in one piece when it is cut.
 */
export function stencilMask(pixels: Pixels, bridge: number): { mask: Uint8Array; bridges: number } {
  const { width, height, data } = pixels, values = new Float32Array(width * height), opaque = clearShare(pixels) < .01;
  for (let i = 0; i < values.length; i++) values[i] = 1 - lightAt(data, i * 4) / 255;
  // A photo of a drawing is read against its own paper, so a shadow across the page is not cut out.
  if (opaque) { const drawn = inkMap(pixels), line = splitLevel(drawn); let share = 0; for (const v of drawn) if (v > line) share++; if (share < drawn.length * .3) values.set(drawn); }
  const soft = boxBlur(values, width, height, 1), level = splitLevel(soft), mask = new Uint8Array(values.length);
  for (let i = 0; i < mask.length; i++) mask[i] = soft[i] > level && (opaque || data[i * 4 + 3] > 90) ? 1 : 0;
  dropSpecks(mask, width, height, Math.max(20, mask.length * .0004));
  // The sheet carries on past the picture.
  for (let x = 0; x < width; x++) mask[x] = mask[(height - 1) * width + x] = 0; for (let y = 0; y < height; y++) mask[y * width] = mask[y * width + width - 1] = 0;
  const { label, parts } = patches(mask, width, height), sheet = label[0]; let bridges = 0;
  // Pieces that hold each other share a group; the work ends when every group has reached the sheet.
  const group = parts.map((_, id) => id), half = Math.max(1, bridge / 2), floating = parts.map((part, id) => ({ part, id })).filter(({ part, id }) => !part.value && id !== sheet).sort((a, b) => b.part.size - a.part.size).slice(0, 80);
  const carve = (from: number, to: number) => { const ax = from % width, ay = Math.floor(from / width), bx = to % width, by = Math.floor(to / width), steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * 2)); for (let s = 0; s <= steps; s++) { const cx = ax + (bx - ax) * s / steps, cy = ay + (by - ay) * s / steps; for (let y = Math.floor(cy - half); y <= cy + half; y++) for (let x = Math.floor(cx - half); x <= cx + half; x++) if (x >= 0 && y >= 0 && x < width && y < height && (x - cx) ** 2 + (y - cy) ** 2 <= half * half) mask[y * width + x] = 0; } };
  const seen = new Int32Array(mask.length).fill(-1), source = new Int32Array(mask.length), queue = new Int32Array(mask.length);
  for (let turn = 0; turn < floating.length; turn++) {
    const next = floating.find(({ id }) => group[id] !== group[sheet]); if (!next) break;
    // Walk out through the hole to the nearest light part that is not already in this group.
    const own = group[next.id]; let head = 0, tail = 0, found = -1;
    for (let id = 0; id < parts.length; id++) if (group[id] === own && !parts[id].value) for (const i of parts[id].cells) { seen[i] = turn; source[i] = i; queue[tail++] = i; }
    while (head < tail && found < 0) { const i = queue[head++], x = i % width; for (const n of [x ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) { if (n < 0 || n >= mask.length || seen[n] === turn) continue; seen[n] = turn; source[n] = source[i]; if (!parts[label[n]].value) { found = n; break; } queue[tail++] = n; } }
    const joined = found < 0 ? group[sheet] : group[label[found]];
    if (found >= 0) { carve(source[found], found); bridges++; }
    for (let id = 0; id < group.length; id++) if (group[id] === own) group[id] = joined;
  }
  return { mask, bridges };
}

/** The part of the picture that has something in it. `null` when nothing can be trimmed. */
export function contentBox(pixels: Pixels): { x: number; y: number; width: number; height: number } | null {
  const { width, height } = pixels, mask = subjectMask(pixels); let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (mask[y * width + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < x0) return null;
  const room = Math.max(1, Math.round(Math.max(width, height) * .004)); x0 = Math.max(0, x0 - room); y0 = Math.max(0, y0 - room); x1 = Math.min(width - 1, x1 + room); y1 = Math.min(height - 1, y1 + room);
  const box = { x: x0 / width, y: y0 / height, width: (x1 - x0 + 1) / width, height: (y1 - y0 + 1) / height };
  return box.width > .985 && box.height > .985 ? null : box;
}

type Corner = { x: number; y: number };
/** Finds a sheet of paper in a photo: the biggest bright patch, by its four outermost corners. */
export function findSheet(pixels: Pixels): [Corner, Corner, Corner, Corner] {
  const { width, height, data } = pixels, inset: [Corner, Corner, Corner, Corner] = [{ x: .08, y: .08 }, { x: .92, y: .08 }, { x: .92, y: .92 }, { x: .08, y: .92 }], light = new Float32Array(width * height);
  for (let i = 0; i < light.length; i++) light[i] = lightAt(data, i * 4) / 255;
  const cornersOf = (mask: Uint8Array) => {
    const best = patches(mask, width, height).parts.filter(part => part.value).sort((a, b) => b.size - a.size)[0]; if (!best || best.size < mask.length * .12) return null;
    const pick = (score: (x: number, y: number) => number) => { let most = -Infinity, at = 0; for (const i of best.cells) { const s = score(i % width, Math.floor(i / width)); if (s > most) { most = s; at = i; } } return { x: (at % width) / width, y: Math.floor(at / width) / height }; };
    const found: [Corner, Corner, Corner, Corner] = [pick((x, y) => -x - y), pick((x, y) => x - y), pick((x, y) => x + y), pick((x, y) => y - x)];
    const area = Math.abs(found.reduce((sum, p, i) => { const q = found[(i + 1) % 4]; return sum + p.x * q.y - q.x * p.y; }, 0)) / 2;
    // A sheet fills its own four corners; anything else is not a page.
    return area < .15 || area > .97 || best.size / mask.length < area * .85 ? null : found;
  };
  // First as whatever differs from the table round it, so a shadow over the page does not hide a corner. Then by brightness.
  const away = removeImageBackground(pixels.data, width, height, 34, 8), apart = new Uint8Array(light.length); for (let i = 0; i < apart.length; i++) apart[i] = away[i * 4 + 3] > 128 ? 1 : 0;
  const soft = boxBlur(light, width, height, 3), level = splitLevel(soft), bright = new Uint8Array(light.length); for (let i = 0; i < bright.length; i++) bright[i] = soft[i] > level ? 1 : 0;
  return cornersOf(apart) ?? cornersOf(bright) ?? inset;
}

/** Looks at the picture straight on: the four corners become the corners of a new flat picture. */
export function flattenSheet(pixels: Pixels, corners: Corner[], most = 2600): Pixels {
  const { width: sw, height: sh, data } = pixels, p = corners.map(c => ({ x: c.x * sw, y: c.y * sh })), side = (a: Corner, b: Corner) => Math.hypot(a.x - b.x, a.y - b.y);
  let width = Math.max(side(p[0], p[1]), side(p[3], p[2])), height = Math.max(side(p[0], p[3]), side(p[1], p[2])); const fit = Math.min(1, most / Math.max(width, height)); width = Math.max(1, Math.round(width * fit)); height = Math.max(1, Math.round(height * fit));
  const dx1 = p[1].x - p[2].x, dx2 = p[3].x - p[2].x, sx = p[0].x - p[1].x + p[2].x - p[3].x, dy1 = p[1].y - p[2].y, dy2 = p[3].y - p[2].y, sy = p[0].y - p[1].y + p[2].y - p[3].y, den = dx1 * dy2 - dx2 * dy1 || 1e-9, g = (sx * dy2 - dx2 * sy) / den, h = (dx1 * sy - sx * dy1) / den;
  const a = p[1].x - p[0].x + g * p[1].x, b = p[3].x - p[0].x + h * p[3].x, d = p[1].y - p[0].y + g * p[1].y, e = p[3].y - p[0].y + h * p[3].y, out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = (x + .5) / width, v = (y + .5) / height, w = g * u + h * v + 1, px = (a * u + b * v + p[0].x) / w - .5, py = (d * u + e * v + p[0].y) / w - .5, x0 = Math.floor(px), y0 = Math.floor(py), fx = px - x0, fy = py - y0, o = (y * width + x) * 4; let r = 0, gr = 0, bl = 0, al = 0;
    for (let k = 0; k < 4; k++) { const cx = Math.max(0, Math.min(sw - 1, x0 + (k & 1))), cy = Math.max(0, Math.min(sh - 1, y0 + (k >> 1))), i = (cy * sw + cx) * 4, m = data[i + 3] * (k & 1 ? fx : 1 - fx) * (k >> 1 ? fy : 1 - fy); r += data[i] * m; gr += data[i + 1] * m; bl += data[i + 2] * m; al += m; }
    if (al) { out[o] = r / al; out[o + 1] = gr / al; out[o + 2] = bl / al; out[o + 3] = al; }
  }
  return { data: out, width, height };
}

export type TurnJob = { kind: 'lines' } | { kind: 'silhouette' } | { kind: 'cutline'; gap: number } | { kind: 'stencil'; bridge: number } | { kind: 'trim' } | { kind: 'sheet' } | { kind: 'flatten'; corners: Corner[] } | { kind: 'pieces'; detail: number; mode?: SplitMode } | { kind: 'split'; map: SplitMap; objects: number[][] } | { kind: 'words' } | { kind: 'read'; lines: WordLine[]; sheets: FontSheet[] } | { kind: 'match'; items: { line: WordLine; text: string }[]; sheets: FontSheet[] } | { kind: 'lift'; lines: WordLine[]; from: { width: number; height: number }; map: SplitMap };
export function runTurn(pixels: Pixels, job: TurnJob) {
  switch (job.kind) {
    case 'lines': return cleanLines(pixels);
    case 'silhouette': return silhouettePath(pixels);
    case 'cutline': return cutLinePath(pixels, job.gap);
    case 'stencil': { const { mask, bridges } = stencilMask(pixels, job.bridge); return { path: maskPath(mask, pixels.width, pixels.height), bridges }; }
    case 'trim': return contentBox(pixels);
    case 'sheet': return findSheet(pixels);
    case 'pieces': return findPieces(pixels, job.detail, job.mode);
    case 'words': return findLines(pixels);
    case 'read': return job.lines.map(line => readLine(line, job.sheets));
    case 'match': return job.items.map(item => closestFont(item.line, item.text, job.sheets));
    case 'lift': return liftWords(pixels, job.lines, job.from, job.map);
    case 'split': return cutPieces(pixels, job.map, job.objects);
    case 'flatten': return flattenSheet(pixels, job.corners);
  }
}
