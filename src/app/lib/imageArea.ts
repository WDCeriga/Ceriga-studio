/**
 * A chosen part of a picture, kept as the shapes that made it rather than as pixels: it stays editable,
 * weighs almost nothing in a saved project and is sharp at any size. Points run 0–1 across the picture.
 */
export type AreaPoint = { x: number; y: number };
export type AreaPart =
  | { kind: 'shape'; points: AreaPoint[]; cut?: true }
  /** Size is a share of the picture's longest edge. */
  | { kind: 'brush'; points: AreaPoint[]; size: number; cut?: true }
  /** Everything close to the tapped colour: touching the tap, or anywhere in the picture. */
  | { kind: 'colour'; x: number; y: number; colour: [number, number, number]; tolerance: number; everywhere?: true; cut?: true }
  /** Full strength at one end, nothing at the other. It limits the parts above it, or the whole picture. */
  | { kind: 'fade'; from: AreaPoint; to: AreaPoint; round?: true }
  /** A whole area kept earlier, with its own soft edge and fade. */
  | { kind: 'area'; area: ImageArea; cut?: true };
export type ImageArea = { parts: AreaPart[]; /** 0–100 */ feather?: number; invert?: true };
/** An area kept on the picture under a name, ready to use again. */
export type SavedArea = { id: string; name: string; area: ImageArea };
export const MAX_SAVED_AREAS = 20;
export const MAX_AREA_PARTS = 40;
export const areaIsEmpty = (area?: ImageArea) => !area?.parts.length;

/** Drops points that add nothing, so a long pencil line stays small when saved. */
export function thinPoints(points: AreaPoint[], tolerance = .0012): AreaPoint[] {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length); keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!, p = points[a], q = points[b], dx = q.x - p.x, dy = q.y - p.y, length = Math.hypot(dx, dy);
    let far = 0, at = 0;
    for (let i = a + 1; i < b; i++) { const d = length ? Math.abs((points[i].x - p.x) * dy - (points[i].y - p.y) * dx) / length : Math.hypot(points[i].x - p.x, points[i].y - p.y); if (d > far) { far = d; at = i; } }
    if (far > tolerance) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return points.filter((_, i) => keep[i]).map(point => ({ x: Math.round(point.x * 1e4) / 1e4, y: Math.round(point.y * 1e4) / 1e4 }));
}

function fillShape(points: AreaPoint[], width: number, height: number) {
  const out = new Uint8Array(width * height); if (points.length < 3) return out;
  const LINES = 4, row = new Float32Array(width + 1);
  for (let y = 0; y < height; y++) {
    let used = false; row.fill(0);
    for (let s = 0; s < LINES; s++) {
      const at = y + (s + .5) / LINES, hits: [number, number][] = [];
      for (let i = 0; i < points.length; i++) {
        const a = points[i], b = points[(i + 1) % points.length], ay = a.y * height, by = b.y * height;
        if (ay <= at === by <= at) continue;
        hits.push([(a.x + (b.x - a.x) * (at - ay) / (by - ay)) * width, ay < by ? 1 : -1]);
      }
      hits.sort((a, b) => a[0] - b[0]);
      // A loop that crosses itself stays filled.
      let wind = 0;
      for (let k = 0; k + 1 < hits.length; k++) {
        wind += hits[k][1]; if (!wind) continue;
        const from = Math.max(0, hits[k][0]), to = Math.min(width, hits[k + 1][0]); if (to <= from) continue;
        used = true;
        const first = Math.floor(from), last = Math.min(width - 1, Math.floor(to));
        if (first === last) row[first] += to - from;
        else { row[first] += first + 1 - from; for (let x = first + 1; x < last; x++) row[x] += 1; row[last] += to - last; }
      }
    }
    if (used) for (let x = 0; x < width; x++) out[y * width + x] = Math.min(255, row[x] / LINES * 255 + .5);
  }
  return out;
}

function fillBrush(points: AreaPoint[], size: number, width: number, height: number) {
  const out = new Uint8Array(width * height), radius = Math.max(.5, size * Math.max(width, height) / 2);
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[i + 1] ?? a; if (i && i === points.length - 1) break;
    const ax = a.x * width, ay = a.y * height, dx = b.x * width - ax, dy = b.y * height - ay, length = dx * dx + dy * dy;
    const x0 = Math.max(0, Math.floor(Math.min(ax, ax + dx) - radius - 1)), x1 = Math.min(width - 1, Math.ceil(Math.max(ax, ax + dx) + radius + 1));
    const y0 = Math.max(0, Math.floor(Math.min(ay, ay + dy) - radius - 1)), y1 = Math.min(height - 1, Math.ceil(Math.max(ay, ay + dy) + radius + 1));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + .5 - ax, py = y + .5 - ay, t = length ? Math.max(0, Math.min(1, (px * dx + py * dy) / length)) : 0;
      const value = Math.max(0, Math.min(1, radius + .5 - Math.hypot(px - dx * t, py - dy * t))) * 255, at = y * width + x;
      if (value > out[at]) out[at] = value;
    }
  }
  return out;
}

/** 0–100, weighted the way eyes see: green differences count most. */
const difference = (data: Uint8ClampedArray, i: number, c: [number, number, number]) =>
  Math.sqrt(.3 * (data[i] - c[0]) ** 2 + .59 * (data[i + 1] - c[1]) ** 2 + .11 * (data[i + 2] - c[2]) ** 2) / 2.55;

function fillColour(part: Extract<AreaPart, { kind: 'colour' }>, data: Uint8ClampedArray, width: number, height: number) {
  const out = new Uint8Array(width * height), limit = Math.max(1, part.tolerance);
  const near = (at: number) => data[at * 4 + 3] > 8 && difference(data, at * 4, part.colour) <= limit;
  if (part.everywhere) for (let at = 0; at < out.length; at++) { if (near(at)) out[at] = 255; }
  else {
    // The tap may fall on a soft edge at another size, so start from the closest matching pixel.
    const cx = Math.min(width - 1, Math.floor(part.x * width)), cy = Math.min(height - 1, Math.floor(part.y * height)), reach = Math.max(2, Math.round(Math.max(width, height) * .008));
    let seed = -1, best = Infinity;
    for (let y = Math.max(0, cy - reach); y <= Math.min(height - 1, cy + reach); y++) for (let x = Math.max(0, cx - reach); x <= Math.min(width - 1, cx + reach); x++) {
      const d = (x - cx) ** 2 + (y - cy) ** 2; if (d < best && near(y * width + x)) { best = d; seed = y * width + x; }
    }
    const stack = seed < 0 ? [] : [seed];
    while (stack.length) {
      const start = stack.pop()!; if (out[start]) continue;
      const y = Math.floor(start / width), row = y * width; let left = start, right = start;
      while (left > row && !out[left - 1] && near(left - 1)) left--;
      while (right < row + width - 1 && !out[right + 1] && near(right + 1)) right++;
      out.fill(255, left, right + 1);
      for (const step of [-width, width]) {
        if (step < 0 ? !y : y === height - 1) continue;
        let open = false;
        for (let at = left + step; at <= right + step; at++) { const free = !out[at] && near(at); if (free && !open) stack.push(at); open = free; }
      }
    }
  }
  // Blended edge pixels join by how much of the colour they hold, so no rim is left behind.
  const soft: number[] = [];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const at = y * width + x; if (out[at] || !data[at * 4 + 3]) continue;
    if (!(x && out[at - 1] || x < width - 1 && out[at + 1] || y && out[at - width] || y < height - 1 && out[at + width])) continue;
    let far = 1; const own = difference(data, at * 4, part.colour);
    for (let b = Math.max(0, y - 2); b <= Math.min(height - 1, y + 2); b++) for (let a = Math.max(0, x - 2); a <= Math.min(width - 1, x + 2); a++) far = Math.max(far, data[(b * width + a) * 4 + 3] ? difference(data, (b * width + a) * 4, part.colour) : 0);
    // Against nothing at all, the edge is only see-through, not another colour.
    const value = own <= limit * 1.5 && far <= limit * 1.5 ? 255 : Math.max(0, 1 - own / far) * 255;
    if (value >= 1) soft.push(at, value);
  }
  for (let i = 0; i < soft.length; i += 2) out[soft[i]] = soft[i + 1];
  return out;
}

function blur(cover: Uint8Array, width: number, height: number, radius: number) {
  const size = radius * 2 + 1; let from = cover, to = new Uint8Array(cover.length) as Uint8Array;
  const pass = (lines: number, length: number, step: number, next: number) => {
    for (let line = 0; line < lines; line++) {
      const start = line * next, first = from[start], last = from[start + (length - 1) * step]; let sum = first * (radius + 1);
      for (let k = 0; k < radius; k++) sum += from[start + Math.min(length - 1, k) * step];
      for (let at = 0; at < length; at++) {
        sum += at + radius < length ? from[start + (at + radius) * step] : last;
        to[start + at * step] = sum / size + .5;
        sum -= at - radius >= 0 ? from[start + (at - radius) * step] : first;
      }
    }
    [from, to] = [to, from === cover ? new Uint8Array(cover.length) : from];
  };
  for (let i = 0; i < 2; i++) { pass(height, width, 1, width); pass(width, height, width, 1); }
  return from;
}

/** How much of each pixel the area holds, 0–255. Colours are always read from the original picture. */
export function areaCover(area: ImageArea, data: Uint8ClampedArray, width: number, height: number): Uint8Array {
  let cover = new Uint8Array(width * height) as Uint8Array;
  const solid = area.parts.filter(part => part.kind !== 'fade'), fades = area.parts.filter(part => part.kind === 'fade');
  if (!solid.length && fades.length || solid[0] && 'cut' in solid[0] && solid[0].cut) cover.fill(255);
  for (const part of solid) {
    const own = part.kind === 'shape' ? fillShape(part.points, width, height) : part.kind === 'brush' ? fillBrush(part.points, part.size, width, height) : part.kind === 'area' ? areaCover(part.area, data, width, height) : fillColour(part as Extract<AreaPart, { kind: 'colour' }>, data, width, height);
    const cut = 'cut' in part && part.cut;
    for (let i = 0; i < cover.length; i++) { const value = own[i]; if (value) cover[i] = cut ? Math.min(cover[i], 255 - value) : Math.max(cover[i], value); }
  }
  const radius = Math.round((area.feather ?? 0) / 100 * .06 * Math.max(width, height));
  if (radius > 0 && solid.length) cover = blur(cover, width, height, radius);
  for (const part of fades) {
    if (part.kind !== 'fade') continue;
    const ax = part.from.x * width, ay = part.from.y * height, dx = part.to.x * width - ax, dy = part.to.y * height - ay, length = Math.max(1, dx * dx + dy * dy);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const px = x + .5 - ax, py = y + .5 - ay, t = Math.max(0, Math.min(1, part.round ? Math.sqrt((px * px + py * py) / length) : (px * dx + py * dy) / length)), at = y * width + x;
      cover[at] = cover[at] * (1 - t * t * (3 - 2 * t)) + .5;
    }
  }
  if (area.invert) for (let i = 0; i < cover.length; i++) cover[i] = 255 - cover[i];
  return cover;
}

/** Puts `changed` over `before` only where the area is. */
export function blendArea(before: Uint8ClampedArray, changed: Uint8ClampedArray, cover: Uint8Array): Uint8ClampedArray {
  const out = new Uint8ClampedArray(before);
  for (let p = 0, i = 0; p < cover.length; p++, i += 4) {
    if (!cover[p]) continue;
    const t = cover[p] / 255, a = before[i + 3] * (1 - t), b = changed[i + 3] * t, alpha = a + b;
    if (alpha) for (let c = 0; c < 3; c++) out[i + c] = (before[i + c] * a + changed[i + c] * b) / alpha;
    out[i + 3] = alpha;
  }
  return out;
}
/** The box around the chosen area, or null when it holds nothing. */
export function coverBox(cover: Uint8Array, width: number, height: number, over = 12) {
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (cover[y * width + x] > over) { if (x < left) left = x; if (x > right) right = x; if (y < top) top = y; bottom = y; }
  return right < 0 ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}
