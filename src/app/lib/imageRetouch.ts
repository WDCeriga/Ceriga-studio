/**
 * Retouching kept as brush strokes rather than as changed pixels: every stroke can be undone later, weighs almost
 * nothing in a saved project and is drawn again at whatever size is needed. The live brush and the final picture use
 * the same code, so what is painted is what prints.
 */
export type RetouchKind = 'push' | 'twirl' | 'pinch' | 'bloat' | 'restore' | 'heal' | 'clone' | 'smudge' | 'lighten' | 'darken' | 'saturate' | 'desaturate' | 'blur' | 'sharpen';
export type RetouchStroke = {
  kind: RetouchKind;
  /** x, y, x, y… across the picture, 0–10000. The same point twice means the brush was held still. */
  points: number[];
  /** Brush width as a share of the picture's longest edge. */
  size: number;
  /** 0–100 */
  strength: number;
  /** Where cloned or healed pixels come from, relative to the brush, 0–10000. */
  from?: [number, number];
};
export const MAX_RETOUCH_STROKES = 200;
export const RETOUCH_WARPS: RetouchKind[] = ['push', 'twirl', 'pinch', 'bloat'];
type Rect = { x: number; y: number; w: number; h: number };
type Pixels = Uint8ClampedArray;
const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v;
const smooth = (t: number) => { const v = clamp(t, 0, 1); return v * v * (3 - 2 * v); };
/** Reshaping is smooth, so it is worked out on a small grid whatever the picture's size. */
const GRID = 1024;

/** Drops points that add nothing, but keeps the ones where the brush was held still. */
export function thinRetouch(points: number[], tolerance = 8): number[] {
  const count = points.length / 2; if (count < 3) return points;
  const keep = new Uint8Array(count); keep[0] = keep[count - 1] = 1;
  for (let i = 1; i < count; i++) if (points[i * 2] === points[i * 2 - 2] && points[i * 2 + 1] === points[i * 2 - 1]) keep[i] = keep[i - 1] = 1;
  const stack = [[0, count - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!, px = points[a * 2], py = points[a * 2 + 1], dx = points[b * 2] - px, dy = points[b * 2 + 1] - py, length = Math.hypot(dx, dy); let far = 0, at = 0;
    for (let i = a + 1; i < b; i++) { const x = points[i * 2] - px, y = points[i * 2 + 1] - py, d = length ? Math.abs(x * dy - y * dx) / length : Math.hypot(x, y); if (d > far) { far = d; at = i; } }
    if (far > tolerance) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return points.filter((_, i) => keep[i >> 1]);
}

const joined = (a: Rect | undefined, b: Rect): Rect => { if (!a) return b; const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }; };

/** A soft copy of one part, with colour weighted by how solid it is so clear edges don't turn dark. */
function softened(data: Pixels, width: number, height: number, area: Rect, radius: number) {
  const pad = radius * 2, x0 = Math.max(0, area.x - pad), y0 = Math.max(0, area.y - pad), w = Math.min(width, area.x + area.w + pad) - x0, h = Math.min(height, area.y + area.h + pad) - y0;
  let from = new Float32Array(w * h * 4), to = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((y + y0) * width + x + x0) * 4, o = (y * w + x) * 4, a = data[i + 3] / 255; from[o] = data[i] * a; from[o + 1] = data[i + 1] * a; from[o + 2] = data[i + 2] * a; from[o + 3] = data[i + 3]; }
  const pass = (lines: number, length: number, step: number, next: number) => {
    const size = radius * 2 + 1;
    for (let line = 0; line < lines; line++) for (let c = 0; c < 4; c++) {
      const s = line * next * 4 + c, one = step * 4, end = s + (length - 1) * one; let sum = from[s] * (radius + 1);
      for (let k = 1; k <= radius; k++) sum += from[Math.min(end, s + k * one)];
      for (let k = 0; k < length; k++) { to[s + k * one] = sum / size; sum += from[Math.min(end, s + (k + radius + 1) * one)] - from[Math.max(s, s + (k - radius) * one)]; }
    }
    [from, to] = [to, from];
  };
  for (let i = 0; i < 2; i++) { pass(h, w, 1, w); pass(w, h, w, 1); }
  return { data: from, x: x0, y: y0, w };
}

type Stroke = RetouchStroke & { radius: number; /** Pixels before this stroke, where it can reach. */ before?: { rect: Rect; data: Pixels; mask: Uint8Array }; last?: { x: number; y: number }; dab?: { x: number; y: number }; carried?: Float32Array; tones?: Float32Array };
/** Lighter or darker versions of every level, in 64 strengths, so no power is worked out per pixel. */
function toneTable(kind: 'lighten' | 'darken') {
  const out = new Float32Array(64 * 256);
  for (let k = 0; k < 64; k++) { const p = kind === 'lighten' ? 1 - k / 63 * .5 : 1 + k / 63 * .9; for (let v = 0; v < 256; v++) out[k * 256 + v] = 255 * (v / 255) ** p; }
  return out;
}

export class Retoucher {
  /** The picture with every stroke so far. */
  readonly out: Pixels;
  private grid = 1; private gw = 0; private gh = 0;
  /** While reshaping: the picture before it, and how far each grid point looks for its colour. */
  private warp?: { base: Pixels; dx: Float32Array; dy: Float32Array };
  private painted = false;
  private stroke?: Stroke;
  constructor(private readonly original: Pixels, readonly width: number, readonly height: number) {
    this.out = new Uint8ClampedArray(original);
    this.grid = Math.min(1, GRID / Math.max(width, height)); this.gw = Math.max(2, Math.ceil(width * this.grid) + 1); this.gh = Math.max(2, Math.ceil(height * this.grid) + 1);
  }

  begin(stroke: RetouchStroke, reach?: Rect) {
    const longest = Math.max(this.width, this.height), live: Stroke = { ...stroke, radius: Math.max(1.5, stroke.size * longest / 2) }; this.stroke = live;
    const warps = RETOUCH_WARPS.includes(stroke.kind) || stroke.kind === 'restore' && this.warp && !this.painted;
    if (warps) { this.warp ??= { base: this.out.slice(), dx: new Float32Array(this.gw * this.gh), dy: new Float32Array(this.gw * this.gh) }; return; }
    this.warp = undefined; this.painted = true;
    if (stroke.kind === 'smudge') return;
    const x = clamp(Math.floor(reach?.x ?? 0), 0, this.width - 1), y = clamp(Math.floor(reach?.y ?? 0), 0, this.height - 1), rect = { x, y, w: clamp(Math.ceil(reach ? reach.x + reach.w : this.width), x + 1, this.width) - x, h: clamp(Math.ceil(reach ? reach.y + reach.h : this.height), y + 1, this.height) - y };
    live.before = { rect, data: this.copy(this.out, rect), mask: new Uint8Array(rect.w * rect.h) };
  }

  /** Carries the brush on to the next points. Returns the part of the picture that changed. */
  move(points: number[]): Rect | undefined {
    const s = this.stroke; if (!s) return; let dirty: Rect | undefined;
    for (let i = 0; i < points.length; i += 2) {
      const x = points[i] / 1e4 * this.width, y = points[i + 1] / 1e4 * this.height, held = s.last && s.last.x === x && s.last.y === y;
      if (s.before) { dirty = joined(dirty, this.cover(s, s.last ?? { x, y }, { x, y })); s.last = { x, y }; continue; }
      const step = Math.max(.75, s.radius * (s.kind === 'smudge' ? .045 : .14));
      if (!s.dab) { s.dab = { x, y }; const box = this.touch(s, x, y, 0, 0); if (box) dirty = joined(dirty, box); }
      else if (held) { const box = this.touch(s, x, y, 0, 0); if (box) dirty = joined(dirty, box); }
      else for (;;) {
        const dx = x - s.dab.x, dy = y - s.dab.y, d = Math.hypot(dx, dy); if (d < step) break;
        const mx = dx / d * step, my = dy / d * step; s.dab = { x: s.dab.x + mx, y: s.dab.y + my };
        const box = this.touch(s, s.dab.x, s.dab.y, mx, my); if (box) dirty = joined(dirty, box);
      }
      s.last = { x, y };
    }
    if (!dirty) return;
    const x = clamp(Math.floor(dirty.x), 0, this.width), y = clamp(Math.floor(dirty.y), 0, this.height), part = { x, y, w: clamp(Math.ceil(dirty.x + dirty.w), x, this.width) - x, h: clamp(Math.ceil(dirty.y + dirty.h), y, this.height) - y };
    if (!part.w || !part.h) return;
    if (this.warp) this.bend(part); else if (s.before && s.kind !== 'heal') this.paint(s, part);
    return part;
  }

  /** Ends the stroke. Healing happens now, once the whole spot is known; its source is kept so it never changes later. */
  end(): { from?: [number, number]; changed?: Rect } {
    const s = this.stroke; this.stroke = undefined; if (s?.kind !== 'heal' || !s.before) return {};
    return this.heal(s);
  }

  private copy(data: Pixels, r: Rect) {
    if (r.w === this.width && r.h === this.height) return data.slice();
    const out = new Uint8ClampedArray(r.w * r.h * 4);
    for (let y = 0; y < r.h; y++) { const at = ((y + r.y) * this.width + r.x) * 4; out.set(data.subarray(at, at + r.w * 4), y * r.w * 4); }
    return out;
  }

  /* ── Reshaping ── */
  private touch(s: Stroke, x: number, y: number, mx: number, my: number): Rect | undefined {
    const k = clamp(s.strength, 0, 100) / 100;
    if (s.kind === 'smudge') return this.smudge(s, x, y, k);
    const warp = this.warp; if (!warp) return;
    if (s.kind === 'push' && !mx && !my) return;
    const g = this.grid, cx = x * g, cy = y * g, r = Math.max(1.2, s.radius * g), x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(this.gw - 1, Math.ceil(cx + r)), y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(this.gh - 1, Math.ceil(cy + r));
    if (x1 < x0 || y1 < y0) return;
    const w = x1 - x0 + 1, h = y1 - y0 + 1, { dx, dy } = warp, oldX = new Float32Array(w * h), oldY = new Float32Array(w * h);
    for (let row = 0; row < h; row++) { const at = (row + y0) * this.gw + x0; oldX.set(dx.subarray(at, at + w), row * w); oldY.set(dy.subarray(at, at + w), row * w); }
    const read = (from: Float32Array, u: number, v: number) => { const a = clamp(u - x0, 0, w - 1), b = clamp(v - y0, 0, h - 1), i = Math.min(w - 2, Math.floor(a)), j = Math.min(h - 2, Math.floor(b)); if (w < 2 || h < 2) return from[0]; const fx = a - i, fy = b - j, o = j * w + i; return (from[o] * (1 - fx) + from[o + 1] * fx) * (1 - fy) + (from[o + w] * (1 - fx) + from[o + w + 1] * fx) * fy; };
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const u = i - cx, v = j - cy, d = (u * u + v * v) / (r * r); if (d >= 1) continue;
      const f = (1 - d) * (1 - d), at = j * this.gw + i; let qx = i, qy = j;
      if (s.kind === 'restore') { const t = 1 - f * k * .35, o = (j - y0) * w + i - x0; dx[at] = oldX[o] * t; dy[at] = oldY[o] * t; continue; }
      if (s.kind === 'push') { qx -= mx * g * f * k; qy -= my * g * f * k; }
      else if (s.kind === 'twirl') { const a = -f * k * .08, c = Math.cos(a), n = Math.sin(a); qx = cx + u * c - v * n; qy = cy + u * n + v * c; }
      else { const t = 1 + (s.kind === 'pinch' ? 1 : -1) * f * k * .06; qx = cx + u * t; qy = cy + v * t; }
      dx[at] = read(oldX, qx, qy) + qx - i; dy[at] = read(oldY, qx, qy) + qy - j;
    }
    const pad = 2 / g; return { x: x - s.radius - pad, y: y - s.radius - pad, w: (s.radius + pad) * 2, h: (s.radius + pad) * 2 };
  }
  private bend(part: Rect) {
    const { base, dx, dy } = this.warp!, { width, height, gw, gh, grid: g, out } = this;
    for (let y = part.y; y < part.y + part.h; y++) for (let x = part.x; x < part.x + part.w; x++) {
      const a = Math.min(gw - 1.001, x * g), b = Math.min(gh - 1.001, y * g), i = a | 0, j = b | 0, fx = a - i, fy = b - j, o = j * gw + i, A = (1 - fx) * (1 - fy), B = fx * (1 - fy), C = (1 - fx) * fy, D = fx * fy, to = (y * width + x) * 4;
      const mx = (dx[o] * A + dx[o + 1] * B + dx[o + gw] * C + dx[o + gw + 1] * D) / g, my = (dy[o] * A + dy[o + 1] * B + dy[o + gw] * C + dy[o + gw + 1] * D) / g;
      if (Math.abs(mx) < .01 && Math.abs(my) < .01) { out[to] = base[to]; out[to + 1] = base[to + 1]; out[to + 2] = base[to + 2]; out[to + 3] = base[to + 3]; continue; }
      this.sample(base, clamp(x + mx, 0, width - 1), clamp(y + my, 0, height - 1), to);
    }
  }
  /** Reads between pixels, letting clear ones add no colour. */
  private sample(from: Pixels, x: number, y: number, to: number) {
    const w = this.width, i = Math.min(w - 1, x | 0), j = Math.min(this.height - 1, y | 0), fx = x - i, fy = y - j, r = i < w - 1 ? 4 : 0, d = j < this.height - 1 ? w * 4 : 0, o = (j * w + i) * 4;
    const a = (1 - fx) * (1 - fy) * from[o + 3], b = fx * (1 - fy) * from[o + r + 3], c = (1 - fx) * fy * from[o + d + 3], e = fx * fy * from[o + d + r + 3], alpha = a + b + c + e, out = this.out;
    if (alpha > 0) for (let k = 0; k < 3; k++) out[to + k] = (from[o + k] * a + from[o + r + k] * b + from[o + d + k] * c + from[o + d + r + k] * e) / alpha;
    out[to + 3] = alpha;
  }

  /* ── Painting ── */
  private cover(s: Stroke, a: { x: number; y: number }, b: { x: number; y: number }): Rect {
    const { rect, mask } = s.before!, r = s.radius, hard = s.kind === 'heal' ? .8 : s.kind === 'clone' ? .6 : .15, dx = b.x - a.x, dy = b.y - a.y, length = dx * dx + dy * dy;
    const x0 = Math.max(rect.x, Math.floor(Math.min(a.x, b.x) - r - 1)), x1 = Math.min(rect.x + rect.w - 1, Math.ceil(Math.max(a.x, b.x) + r + 1)), y0 = Math.max(rect.y, Math.floor(Math.min(a.y, b.y) - r - 1)), y1 = Math.min(rect.y + rect.h - 1, Math.ceil(Math.max(a.y, b.y) + r + 1));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + .5 - a.x, py = y + .5 - a.y, t = length ? clamp((px * dx + py * dy) / length, 0, 1) : 0, d = Math.hypot(px - dx * t, py - dy * t) / r; if (d >= 1) continue;
      const v = 255 * smooth((1 - d) / (1 - hard)), at = (y - rect.y) * rect.w + x - rect.x; if (v > mask[at]) mask[at] = v;
    }
    return { x: x0, y: y0, w: Math.max(0, x1 - x0 + 1), h: Math.max(0, y1 - y0 + 1) };
  }
  private paint(s: Stroke, part: Rect) {
    const { rect, data, mask } = s.before!, k = clamp(s.strength, 0, 100) / 100, { out, width } = this, longest = Math.max(width, this.height);
    const ox = Math.round((s.from?.[0] ?? 0) / 1e4 * width), oy = Math.round((s.from?.[1] ?? 0) / 1e4 * this.height), local = { x: part.x - rect.x, y: part.y - rect.y, w: part.w, h: part.h };
    const soft = s.kind === 'blur' ? softened(data, rect.w, rect.h, local, Math.max(1, Math.round(s.radius * .2))) : s.kind === 'sharpen' ? softened(data, rect.w, rect.h, local, Math.max(1, Math.round(longest * .002))) : undefined;
    const tones = s.kind === 'lighten' || s.kind === 'darken' ? s.tones ??= toneTable(s.kind) : undefined;
    for (let y = part.y; y < part.y + part.h; y++) for (let x = part.x; x < part.x + part.w; x++) {
      const lx = x - rect.x, ly = y - rect.y, m = mask[ly * rect.w + lx]; if (!m) continue;
      const t = m / 255 * k, o = (ly * rect.w + lx) * 4, to = (y * width + x) * 4;
      if (s.kind === 'clone') { const sx = lx + ox, sy = ly + oy; if (sx < 0 || sy < 0 || sx >= rect.w || sy >= rect.h) continue; this.mix(to, data, o, data, (sy * rect.w + sx) * 4, t); continue; }
      if (s.kind === 'restore') { this.mix(to, data, o, this.original, to, t); continue; }
      const alpha = data[o + 3]; if (!alpha && s.kind !== 'blur') continue;
      const r = data[o], g = data[o + 1], b = data[o + 2];
      if (soft) {
        const at = ((ly - soft.y) * soft.w + lx - soft.x) * 4, sa = soft.data[at + 3];
        if (s.kind === 'blur') { const a = alpha * (1 - t), c = sa * t, all = a + c; if (all) for (let q = 0; q < 3; q++) out[to + q] = (data[o + q] * a + (sa ? soft.data[at + q] / sa * 255 : data[o + q]) * c) / all; out[to + 3] = all; }
        else for (let q = 0; q < 3; q++) out[to + q] = data[o + q] + (data[o + q] - (sa ? soft.data[at + q] / sa * 255 : data[o + q])) * t * 1.8;
      } else if (tones) { const row = (t * 63 + .5 | 0) * 256; out[to] = tones[row + r]; out[to + 1] = tones[row + g]; out[to + 2] = tones[row + b]; }
      else { const l = r * .3 + g * .59 + b * .11, p = s.kind === 'saturate' ? 1 + t * 1.1 : 1 - t; out[to] = l + (r - l) * p; out[to + 1] = l + (g - l) * p; out[to + 2] = l + (b - l) * p; }
    }
  }
  private mix(to: number, a: Pixels, i: number, b: Pixels, j: number, t: number) {
    const x = a[i + 3] * (1 - t), y = b[j + 3] * t, all = x + y, out = this.out;
    if (all) for (let k = 0; k < 3; k++) out[to + k] = (a[i + k] * x + b[j + k] * y) / all;
    out[to + 3] = all;
  }
  /** A wet finger: carries colour along and leaves a little behind at every step. Steps are short, or a line smeared fast shows up as ripples. */
  private smudge(s: Stroke, cx: number, cy: number, k: number): Rect {
    const { out, width, height } = this, r = Math.max(1, Math.round(s.radius)), size = r * 2 + 1, first = !s.carried, kept = s.carried ??= new Float32Array(size * size * 4), hold = .8 + k * .19, x0 = Math.round(cx) - r, y0 = Math.round(cy) - r;
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const d = ((i - r) ** 2 + (j - r) ** 2) / (r * r); if (d >= 1) continue;
      const x = clamp(x0 + i, 0, width - 1), y = clamp(y0 + j, 0, height - 1), at = (y * width + x) * 4, o = (j * size + i) * 4, a = out[at + 3] / 255;
      if (first) { kept[o] = out[at] * a; kept[o + 1] = out[at + 1] * a; kept[o + 2] = out[at + 2] * a; kept[o + 3] = out[at + 3]; continue; }
      if (x !== x0 + i || y !== y0 + j) continue;
      const f = smooth((1 - Math.sqrt(d)) * 1.6) * k * .6, alpha = out[at + 3] * (1 - f) + kept[o + 3] * f;
      for (let c = 0; c < 3; c++) { const here = out[at + c] * a, next = here * (1 - f) + kept[o + c] * f; kept[o + c] = kept[o + c] * hold + here * (1 - hold); if (alpha > 0) out[at + c] = next / alpha * 255; }
      kept[o + 3] = kept[o + 3] * hold + a * 255 * (1 - hold); out[at + 3] = alpha;
    }
    return { x: x0, y: y0, w: size, h: size };
  }

  /* ── Healing ── */
  private heal(s: Stroke): { from?: [number, number]; changed?: Rect } {
    const { rect, mask } = s.before!, { width, height, out } = this; let left = rect.w, top = rect.h, right = -1, bottom = -1;
    for (let y = 0; y < rect.h; y++) for (let x = 0; x < rect.w; x++) if (mask[y * rect.w + x]) { left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y); }
    if (right < 0) return {};
    const pad = Math.max(3, Math.round(s.radius * .45)), x0 = Math.max(0, rect.x + left - pad), y0 = Math.max(0, rect.y + top - pad), x1 = Math.min(width, rect.x + right + 1 + pad), y1 = Math.min(height, rect.y + bottom + 1 + pad), w = x1 - x0, h = y1 - y0;
    const covered = (x: number, y: number) => { const a = x - rect.x, b = y - rect.y; return a >= 0 && b >= 0 && a < rect.w && b < rect.h ? mask[b * rect.w + a] : 0; };
    const from = s.from ?? this.source(covered, x0, y0, w, h), ox = Math.round(from[0] / 1e4 * width), oy = Math.round(from[1] / 1e4 * height);
    // The copied texture keeps its grain but takes the light and colour found round the edge of the spot.
    const cols = clamp(Math.ceil(w / 4), 3, 48), rows = clamp(Math.ceil(h / 4), 3, 48), sum = new Float32Array(cols * rows * 4), count = new Float32Array(cols * rows), before = this.copy(out, { x: x0, y: y0, w, h });
    const source = this.copy(out, { x: clamp(x0 + ox, 0, width - w), y: clamp(y0 + oy, 0, height - h), w, h }), pre = (d: Pixels, i: number, c: number) => c === 3 ? d[i + 3] : d[i + c] * d[i + 3] / 255;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (covered(x + x0, y + y0)) continue; const cell = Math.min(rows - 1, y * rows / h | 0) * cols + Math.min(cols - 1, x * cols / w | 0), i = (y * w + x) * 4; count[cell]++; for (let c = 0; c < 4; c++) sum[cell * 4 + c] += pre(before, i, c) - pre(source, i, c); }
    const all = [0, 0, 0, 0]; let known = 0; for (let i = 0; i < count.length; i++) if (count[i]) { known++; for (let c = 0; c < 4; c++) { sum[i * 4 + c] /= count[i]; all[c] += sum[i * 4 + c]; } }
    for (let i = 0; i < count.length; i++) if (!count[i]) for (let c = 0; c < 4; c++) sum[i * 4 + c] = known ? all[c] / known : 0;
    for (let round = 0; round < cols + rows; round++) for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const at = j * cols + i; if (count[at]) continue; for (let c = 0; c < 4; c++) sum[at * 4 + c] = (sum[(j * cols + Math.max(0, i - 1)) * 4 + c] + sum[(j * cols + Math.min(cols - 1, i + 1)) * 4 + c] + sum[(Math.max(0, j - 1) * cols + i) * 4 + c] + sum[(Math.min(rows - 1, j + 1) * cols + i) * 4 + c]) / 4; }
    const k = clamp(s.strength, 0, 100) / 100, v = [0, 0, 0, 0];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const m = covered(x + x0, y + y0); if (!m) continue;
      const t = m / 255 * k, i = (y * w + x) * 4, a = clamp((x + .5) * cols / w - .5, 0, cols - 1.001), b = clamp((y + .5) * rows / h - .5, 0, rows - 1.001), p = a | 0, q = b | 0, fx = a - p, fy = b - q, o = (q * cols + p) * 4;
      for (let c = 0; c < 4; c++) { const light = (sum[o + c] * (1 - fx) + sum[o + 4 + c] * fx) * (1 - fy) + (sum[o + cols * 4 + c] * (1 - fx) + sum[o + cols * 4 + 4 + c] * fx) * fy; v[c] = pre(before, i, c) * (1 - t) + (pre(source, i, c) + light) * t; }
      const to = ((y + y0) * width + x + x0) * 4, alpha = clamp(v[3], 0, 255); if (alpha > .5) for (let c = 0; c < 3; c++) out[to + c] = v[c] / alpha * 255; out[to + 3] = alpha;
    }
    return { from, changed: { x: x0, y: y0, w, h } };
  }
  /** The nearby patch whose surroundings look most like the ones round the spot. */
  private source(covered: (x: number, y: number) => number, x0: number, y0: number, w: number, h: number): [number, number] {
    const { width, height, out } = this, ring: number[] = [], step = Math.max(1, Math.round(Math.sqrt(w * h / 900)));
    for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) if (!covered(x + x0, y + y0)) ring.push(x + x0, y + y0);
    let best = Infinity, pick: [number, number] = [x0 + w * 2 <= width ? w : -w, 0];
    for (const reach of [1, 1.35, 1.9, 2.8]) for (let turn = 0; turn < 24; turn++) {
      const angle = turn / 24 * Math.PI * 2 + reach, c = Math.cos(angle), n = Math.sin(angle), far = Math.min(Math.abs(w / (c || 1e-6)), Math.abs(h / (n || 1e-6))) * reach, ox = Math.round(c * far), oy = Math.round(n * far);
      if (x0 + ox < 0 || y0 + oy < 0 || x0 + w + ox > width || y0 + h + oy > height) continue;
      let error = 0; for (let i = 0; i < ring.length; i += 2) { const a = (ring[i + 1] * width + ring[i]) * 4, b = ((ring[i + 1] + oy) * width + ring[i] + ox) * 4; for (let q = 0; q < 4; q++) error += (out[a + q] - out[b + q]) ** 2; if (error > best) break; }
      error *= 1 + (reach - 1) * .08; if (error < best) { best = error; pick = [ox, oy]; }
    }
    return [Math.round(pick[0] / width * 1e4), Math.round(pick[1] / height * 1e4)];
  }
}

/** Every stroke in order, on a copy of the picture. */
export function applyRetouch(data: Pixels, width: number, height: number, strokes: RetouchStroke[] = []): Pixels {
  if (!strokes.length || !width || !height) return new Uint8ClampedArray(data);
  const work = new Retoucher(data, width, height), longest = Math.max(width, height);
  for (const stroke of strokes.slice(0, MAX_RETOUCH_STROKES)) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const pad = stroke.size * longest / 2 + 3 + (stroke.kind === 'blur' ? stroke.size * longest * .25 : longest * .006);
    for (let i = 0; i < stroke.points.length; i += 2) { const x = stroke.points[i] / 1e4 * width, y = stroke.points[i + 1] / 1e4 * height; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (!Number.isFinite(x0)) continue;
    let reach: Rect = { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
    if (stroke.kind === 'clone' && stroke.from) reach = joined(reach, { ...reach, x: reach.x + stroke.from[0] / 1e4 * width, y: reach.y + stroke.from[1] / 1e4 * height });
    work.begin(stroke, reach); work.move(stroke.points); work.end();
  }
  return work.out;
}
