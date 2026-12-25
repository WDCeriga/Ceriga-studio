import { contours } from 'd3-contour';
import { boxBlur } from './distanceField';
import { FOIL, cellWall, clamp, fbm, fract, hash, hex, noise, ramp, smooth, type RGB } from './materialMath';
import type { Form } from './printMaterials';
import { parseField } from './colourFieldSetting';
import { activeMesh } from '../components/builder/artwork-engine/geometry/colourField';
import { meshSampler } from '../components/builder/artwork-engine/geometry/colourMesh';
import type { SpecialMaterialId } from './specialMaterialList';

/** What printMaterials.ts shares with every material: the artwork's pixels, its light and its surface tools. */
export type MaterialContext = {
  out: Uint8ClampedArray; data: Uint8ClampedArray; w: number; h: number; scale: number; seed: number; size: number;
  lx: number; ly: number; lz: number; hx: number; hy: number; hz: number;
  n: (key: string) => number; p: (key: string) => number; col: (key: string) => RGB; text: (key: string) => string;
  castShadow: (height: number, strength: number, grow?: Float32Array) => void;
  strands: (form: Form, amount: number, width: number, longest: number, colour?: RGB, outward?: boolean) => void;
  paint: (i: number, r: number, g: number, b: number, level: number, shine: number, alpha: number) => void;
  surface: (form: Form, height: (j: number) => number, blur: number) => Float32Array;
  slopes: (z: Float32Array, x: number, y: number) => [number, number];
  inkOf: (form: Form, j: number) => [ArrayLike<number>, number];
  measure: (data: Uint8ClampedArray, w: number, h: number, scale: number, reach: number, split?: boolean) => Form;
  acrossField: (form: Form, w: number, h: number, scale: number) => Float32Array;
};
type Stone = { x: number; y: number; r: number; angle: number; id: number };
type Cut = 'round' | 'square' | 'emerald' | 'hex' | 'pear' | 'marquise' | 'heart' | 'star';

const TAU = Math.PI * 2, WHITE: RGB = [255, 255, 255];
const MORE_STOPS: Record<string, RGB[]> = {
  aurora: ['#8fe9ff', '#d7b5ff', '#ffc2e0', '#fff0b8', '#b4f5d2', '#8fe9ff'].map(hex), beetle: ['#0c5b46', '#1fb486', '#3f86c9', '#7a3fd0', '#3a1c74'].map(hex), sunset: ['#ff7a1f', '#ff4f6d', '#d936a8', '#7a2fc0'].map(hex),
  ocean: ['#0b2f7a', '#1767c8', '#15b5c7', '#5ff0c8'].map(hex), oil: ['#2a1f4f', '#1f7f8c', '#8ac04a', '#e0a53a', '#c5447f', '#40298f'].map(hex),
};
const over = (out: Uint8ClampedArray, i: number, r: number, g: number, b: number, alpha: number) => {
  if (alpha <= 0) return;
  const back = out[i + 3] / 255 * (1 - alpha), total = alpha + back; if (total <= 0) return;
  out[i] = (r * alpha + out[i] * back) / total; out[i + 1] = (g * alpha + out[i + 1] * back) / total; out[i + 2] = (b * alpha + out[i + 2] * back) / total; out[i + 3] = total * 255;
};
const behind = (out: Uint8ClampedArray, i: number, r: number, g: number, b: number, alpha: number) => {
  const front = out[i + 3] / 255, back = clamp(alpha) * (1 - front), total = front + back; if (back <= 0) return;
  out[i] = (out[i] * front + r * back) / total; out[i + 1] = (out[i + 1] * front + g * back) / total; out[i + 2] = (out[i + 2] * front + b * back) / total; out[i + 3] = total * 255;
};
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** Dark, true and pale versions of one ink, so any colour can be a metal. */
const inkStops = (c: RGB): RGB[] => [mix(c, [0, 0, 0], .78), mix(c, [0, 0, 0], .3), mix(c, WHITE, .35), mix(c, WHITE, .9), mix(c, [0, 0, 0], .15)];

/** 1 in the middle, 0 on the edge, less than 0 outside. */
function cutAt(cut: Cut, u: number, v: number): number {
  const au = Math.abs(u), av = Math.abs(v);
  switch (cut) {
    case 'square': return Math.min(1 - Math.max(au, av) / .86, (1.62 - au - av) / 1.62);
    case 'emerald': return Math.min(1 - au / .74, 1 - av, (1.5 - au - av) / 1.5);
    case 'hex': return 1 - Math.max(av / .88, (au * .866 + av * .5) / .88);
    case 'marquise': { const c = .85, r = 1.32; return Math.min(r - Math.hypot(u + c, v), r - Math.hypot(u - c, v)) / .47; }
    case 'pear': return v > .2 ? 1 - Math.hypot(u, v - .3) / .7 : Math.min(1, 1 - (au / Math.max(.001, .72 * Math.sin(clamp((v + 1) / 1.25) * Math.PI / 2) ** 1.2)));
    case 'heart': { const y = -v * 1.05 + .12, a = u * u * 1.25 + y * y - .62, f = a * a * a - u * u * 1.25 * y * y * y * 1.5; return clamp(-f * 5, -1, 1); }
    case 'star': { const a = Math.abs(((Math.atan2(u, -v) / TAU * 5) % 1 + 1.5) % 1 - .5) * TAU / 5, q = Math.hypot(u, v), x = q * Math.cos(a), y = q * Math.sin(a); return (1 - x - y * 1.95) / 1; }
    default: return 1 - Math.hypot(u, v);
  }
}

/** Where stones go. They follow the outline at an even spacing, like a real rhinestone template, or sit in an even fill. */
function placeStones(c: MaterialContext, form: Form, layout: string, radius: number, gap: number, vary = 0): Stone[] {
  const { w, h, seed, data, scale } = c, pitch = radius * 2 * (1 + gap), found: Stone[] = [], cell = pitch, grid = new Map<number, Stone[]>(), key = (x: number, y: number) => Math.floor(y / cell) * 65536 + Math.floor(x / cell);
  const LIMIT = 14000;
  const fits = (x: number, y: number, r: number, room: number) => { for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) for (const s of grid.get(key(x + ox * cell, y + oy * cell)) ?? []) if (Math.hypot(s.x - x, s.y - y) < (s.r + r) * (1 + gap) * room) return false; return true; };
  const add = (x: number, y: number, r: number, angle: number, room = .94) => {
    if (found.length >= LIMIT || !fits(x, y, r, room)) return;
    const s = { x, y, r, angle, id: found.length }, k = key(x, y); found.push(s); const list = grid.get(k); if (list) list.push(s); else grid.set(k, [s]);
  };
  const inside = (x: number, y: number) => { const u = Math.round(x), v = Math.round(y); return u < 0 || v < 0 || u >= w || v >= h || data[(v * w + u) * 4 + 3] < 40 ? 0 : form.d[v * w + u]; };
  if (layout === 'rows' || layout === 'outline') {
    // Outlines are traced on a small copy: plenty for stones, and quick on a large print.
    const step = Math.max(1, Math.ceil(Math.sqrt(w * h / 160000))), gw = Math.ceil(w / step), gh = Math.ceil(h / step), field = new Array<number>(gw * gh); let deepest = 0;
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const d = form.d[Math.min(h - 1, y * step) * w + Math.min(w - 1, x * step)]; field[y * gw + x] = d; if (d > deepest) deepest = d; }
    const levels: number[] = []; for (let at = radius * 1.04; at < deepest && levels.length < (layout === 'outline' ? 1 : 80); at += pitch * .92) levels.push(at);
    for (const level of levels) for (const polygon of contours().size([gw, gh]).contour(field, level).coordinates) for (const ring of polygon) {
      const points = ring.map(([x, y]) => [(x - .5) * step, (y - .5) * step] as const); let length = 0; const at = [0];
      for (let i = 1; i < points.length; i++) { length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]); at.push(length); }
      const count = Math.max(1, Math.floor(length / pitch)), every = length / count; if (length < pitch * .6) continue;
      let i = 1;
      for (let k = 0; k < count; k++) { const s = k * every; while (i < at.length - 1 && at[i] < s) i++; const t = (s - at[i - 1]) / Math.max(1e-6, at[i] - at[i - 1]), x = points[i - 1][0] + (points[i][0] - points[i - 1][0]) * t, y = points[i - 1][1] + (points[i][1] - points[i - 1][1]) * t; add(x, y, radius * (1 - vary * hash(k, Math.round(level), seed) * .55), Math.atan2(points[i][1] - points[i - 1][1], points[i][0] - points[i - 1][0])); }
    }
  } else if (layout === 'scatter') {
    const tries = Math.min(60000, Math.round(w * h / (radius * radius) * 2.2));
    for (let k = 0; k < tries; k++) { const x = hash(k, 1, seed + 3) * w, y = hash(k, 2, seed + 3) * h, r = radius * (.55 + hash(k, 3, seed) * .5); if (inside(x, y) >= r * .62) add(x, y, r, hash(k, 4, seed) * TAU, .92 + hash(k, 5, seed) * .5); }
  } else {
    const rowH = pitch * .87;
    for (let row = 0; row * rowH < h; row++) for (let k = 0; k * pitch < w; k++) { const x = (k + (row & 1) * .5) * pitch, y = row * rowH + radius; if (inside(x, y) >= radius * .72) add(x, y, radius * (1 - vary * hash(k, row, seed) * .5), 0); }
  }
  for (const s of ridgeStones(c, form, radius)) add(s.x, s.y, s.r, s.angle, .97);
  // Smaller stones close the gaps that full-size ones leave in corners and where rows meet.
  if (layout === 'rows' || layout === 'grid') for (const least of [.92, .72, .5]) {
    const step = Math.max(1, Math.round(radius * .28));
    for (let y = step; y < h - 1; y += step) for (let x = step; x < w - 1; x += step) {
      const d = form.d[y * w + x]; if (d < radius * least * .84) continue;
      let room = Math.min(radius, d * 1.16);
      for (let oy = -1; oy <= 1 && room >= radius * least; oy++) for (let ox = -1; ox <= 1; ox++) for (const s of grid.get(key(x + ox * cell, y + oy * cell)) ?? []) room = Math.min(room, Math.hypot(s.x - x, s.y - y) / (1 + gap * .7) - s.r);
      if (room >= radius * least) add(x, y, room, Math.atan2(form.d[y * w + x + 1] - form.d[y * w + x - 1], -(form.d[(y + 1) * w + x] - form.d[(y - 1) * w + x])), .9);
    }
  }
  return found;
}

/** Strokes thinner than one stone get a line of smaller stones down the middle, so fine lettering stays readable. */
function ridgeStones(c: MaterialContext, form: Form, radius: number): Stone[] {
  const { w, h, scale } = c, step = Math.max(1, Math.round(scale * .5)), found: Stone[] = [], d = form.d;
  for (let y = step; y < h - step; y += step) for (let x = step; x < w - step; x += step) {
    const j = y * w + x, own = d[j]; if (own < .7 || own > radius * .86) continue;
    const a = d[j - step], b = d[j + step], up = d[j - step * w], down = d[j + step * w]; if (!((own >= a && own > b && Math.min(a, b) < own - step * .45) || (own >= up && own > down && Math.min(up, down) < own - step * .45))) continue;
    found.push({ x, y, r: Math.max(radius * .3, Math.min(radius, own * 1.08)), angle: Math.atan2(b - a, up - down), id: found.length });
  }
  return found;
}
/** Visits each pixel of a stone, turned so its own top points up. */
function eachPixel(c: MaterialContext, s: Stone, reach: number, turn: number, run: (i: number, u: number, v: number) => void) {
  const { w, h } = c, r = s.r * reach, cos = Math.cos(turn), sin = Math.sin(turn);
  for (let y = Math.max(0, Math.floor(s.y - r)); y <= Math.min(h - 1, Math.ceil(s.y + r)); y++) for (let x = Math.max(0, Math.floor(s.x - r)); x <= Math.min(w - 1, Math.ceil(s.x + r)); x++) {
    const dx = (x - s.x) / s.r, dy = (y - s.y) / s.r; run((y * w + x) * 4, dx * cos + dy * sin, -dx * sin + dy * cos);
  }
}
/** The room each stone covers, for its shadow on the garment. */
function shadeStones(c: MaterialContext, height: number, strength: number) {
  const mask = new Float32Array(c.size); for (let j = 0; j < c.size; j++) mask[j] = c.out[j * 4 + 3] / 255; c.castShadow(height, strength, mask);
}
const inkAt = (c: MaterialContext, form: Form, s: Stone): RGB => {
  const x = Math.max(0, Math.min(c.w - 1, Math.round(s.x))), y = Math.max(0, Math.min(c.h - 1, Math.round(s.y))), j = y * c.w + x, [ink, at] = c.inkOf(form, j); return [ink[at], ink[at + 1], ink[at + 2]];
};
const flare = (c: MaterialContext, s: Stone, size: number, strength: number) => {
  const { w, h, out } = c, reach = s.r * size;
  for (let y = Math.max(0, Math.floor(s.y - reach)); y <= Math.min(h - 1, Math.ceil(s.y + reach)); y++) for (let x = Math.max(0, Math.floor(s.x - reach)); x <= Math.min(w - 1, Math.ceil(s.x + reach)); x++) {
    const dx = Math.abs(x - s.x) / reach, dy = Math.abs(y - s.y) / reach, ray = Math.max(0, 1 - dx) ** 2 * Math.exp(-((dy * 26) ** 2)) + Math.max(0, 1 - dy) ** 2 * Math.exp(-((dx * 26) ** 2)), core = Math.exp(-(dx * dx + dy * dy) * 90);
    over(out, (y * w + x) * 4, 255, 255, 255, clamp((ray * .9 + core) * strength));
  }
};

export function drawSpecialMaterial(type: SpecialMaterialId, c: MaterialContext): void {
  const { out, data, w, h, scale, seed, size, lx, ly, lz, hx, hy, hz, n, p, col, text, castShadow, strands, paint, surface, slopes, inkOf, measure, acrossField } = c;
  const alphaAt = (j: number) => data[j * 4 + 3] / 255;
  /** Metal from its slope: a dark floor, a bright horizon and a pale sky, turned to face the light. */
  const mirror = (stops: RGB[], nx: number, ny: number, contrast = .7, wave = 0): RGB => { const t = clamp(.46 + (nx * lx + ny * ly) * (.5 + contrast * .55) + wave), band = t < .42 ? t * .9 : t < .56 ? .38 + (t - .42) * 3.2 : .83 - (t - .56) * .55; return ramp(stops, clamp(band)); };
  const metalStops = (tone: string, ink: RGB) => tone === 'ink' ? inkStops(ink) : FOIL[tone] ?? FOIL.silver;
  const dome = (form: Form, depth: number, round: number, j: number) => { const r = Math.max(1, Math.min(form.r[j], depth * 2.4)), t = clamp(form.d[j] / r); return (1 - (1 - t) ** (1 + round * 1.6)) ** (.5 + (1 - round) * .2) * Math.min(depth, r); };

  switch (type) {
    case 'crystal-gems': {
      const form = measure(data, w, h, scale, 26), radius = n('size') * scale / 2, cut = text('cut'), stone = text('stone'), picked = col('color'), setting = text('setting'), sparkle = p('sparkle'), stones = placeStones(c, form, text('layout'), radius, p('gap')), CUTS: Cut[] = ['round', 'round', 'round', 'pear', 'marquise', 'square', 'round', 'emerald'];
      const claw = setting === 'none' ? undefined : FOIL[setting] ?? FOIL.silver;
      for (const s of stones) {
        const own = inkAt(c, form, s), base: RGB = stone === 'clear' || stone === 'aurora' ? [236, 242, 248] : stone === 'jet' ? [34, 35, 42] : stone === 'pick' ? picked : own, lum = (base[0] * .3 + base[1] * .59 + base[2] * .11) / 255, shape: Cut = cut === 'mixed' ? CUTS[Math.floor(hash(s.id, 3, seed) * CUTS.length)] : cut as Cut;
        const turn = shape === 'round' ? hash(s.id, 1, seed) * .8 : ['square', 'hex'].includes(shape) ? s.angle : s.angle + Math.PI / 2, sectors = shape === 'square' || shape === 'emerald' ? 4 : shape === 'hex' ? 6 : 8, cos = Math.cos(turn), sin = Math.sin(turn), aa = 1 / s.r, rim = claw ? .16 : 0, tilt = [hash(s.id, 5, seed) - .5, hash(s.id, 6, seed) - .5];
        eachPixel(c, s, 1.08, turn, (i, u, v) => {
          const e = cutAt(shape, u, v), cover = clamp(e / aa + .5); if (cover <= 0) return;
          const q = Math.hypot(u, v) || 1e-6;
          if (claw && e < rim) { const nx = (u / q) * (e < rim / 2 ? 1 : -1), ny = (v / q) * (e < rim / 2 ? 1 : -1), m = mirror(claw, nx * cos - ny * sin, nx * sin + ny * cos, .9); over(out, i, m[0], m[1], m[2], cover); return; }
          const inner = claw ? (e - rim) / (1 - rim) : e, a = Math.atan2(v, u) / TAU * sectors, sector = Math.floor(a), f = a - sector, table = inner > .46;
          // Crown facets lean outwards; the table shows the pavilion underneath as alternating light and dark wedges.
          let bright: number, facet: number, nx = 0, ny = 0;
          if (table) {
            const wedge = Math.floor(a * 2 + (inner > .74 ? .5 : 0)); facet = 40 + wedge + (inner > .74 ? 40 : 0);
            const mid = (wedge + .5) / 2 / sectors * TAU; nx = -Math.cos(mid) * .55; ny = -Math.sin(mid) * .55; bright = .5 + ((wedge & 1) ? .2 : -.14) + (hash(s.id * 7 + facet, 2, seed) - .5) * .55;
          } else {
            const split = inner < .2 ? (f < .5 ? 0 : 1) : Math.abs(f - .5) < .5 * (inner - .1) / .36 ? 2 : (f < .5 ? 3 : 4), mid = (sector + (split === 0 || split === 3 ? .22 : split === 2 ? .5 : .78)) / sectors * TAU; facet = (sector + 8) * 5 + split;
            nx = Math.cos(mid) * .72; ny = Math.sin(mid) * .72; bright = .52 + (hash(s.id * 5 + facet, 4, seed) - .5) * .35;
          }
          const wx = nx * cos - ny * sin + tilt[0] * .25, wy = nx * sin + ny * cos + tilt[1] * .25, lit = wx * lx + wy * ly;
          bright = clamp(bright + lit * .72);
          const glass = lum > .75 ? .34 + bright * .8 : .22 + bright * 1.15, spec = smooth((bright - .74) * 4) * .9, edge = inner < .06 ? .72 : 1;
          let r = base[0], g = base[1], b = base[2];
          if (stone === 'aurora') { const film = ramp(MORE_STOPS.aurora, fract(hash(facet, s.id, seed) * .6 + lit * .7 + .4)), m = .72; r += (film[0] - r) * m; g += (film[1] - g) * m; b += (film[2] - b) * m; }
          else if (stone === 'clear') { const fire = hash(facet, s.id, seed + 9); if (fire > .86) { const film = ramp(MORE_STOPS.aurora, fract(fire * 37)); r += (film[0] - r) * .55; g += (film[1] - g) * .55; b += (film[2] - b) * .55; } }
          const deep = stone === 'jet' ? .5 + bright * 1.6 : glass; r *= deep * edge; g *= deep * edge; b *= deep * edge;
          over(out, i, r + (255 - r) * spec, g + (255 - g) * spec, b + (255 - b) * spec, cover);
        });
      }
      shadeStones(c, Math.min(4 * scale, radius * .7), p('shadow'));
      if (sparkle > 0) for (const s of stones) { const chance = hash(s.id, 11, seed); if (chance < sparkle * .11) flare(c, s, 1.1 + hash(s.id, 12, seed) * 1.6 * sparkle, .35 + sparkle * .6); }
      return;
    }
    case 'pearl-beads': {
      const form = measure(data, w, h, scale, 26), radius = n('size') * scale / 2, tone = text('stone'), gloss = p('gloss'), TONES: Record<string, RGB> = { white: [244, 241, 236], cream: [240, 224, 196], pink: [242, 208, 204], black: [62, 62, 74] };
      for (const s of placeStones(c, form, text('layout'), radius, p('gap'), p('vary'))) {
        const base = TONES[tone] ?? inkAt(c, form, s), aa = 1 / s.r, odd = hash(s.id, 1, seed);
        eachPixel(c, s, 1.08, 0, (i, u, v) => {
          const q = Math.hypot(u, v), cover = clamp((1 - q) / aa + .5); if (cover <= 0) return;
          const z = Math.sqrt(Math.max(0, 1 - q * q)), diffuse = Math.max(0, u * lx + v * ly + z * lz), half = Math.max(0, u * hx + v * hy + z * hz), bounce = Math.max(0, -(u * lx + v * ly)) * (1 - z), level = .5 + diffuse * .56 + bounce * .32, spec = half ** 60 * gloss + half ** 9 * gloss * .2;
          // Nacre: a faint green and rose that shifts across the round.
          const film = ramp(MORE_STOPS.aurora, fract(.3 + (u * .5 - v * .4) * .6 + odd * .25)), m = (.08 + (1 - z) * .24) * (.4 + gloss * .8), r = (base[0] + (film[0] - base[0]) * m) * level, g = (base[1] + (film[1] - base[1]) * m) * level, b = (base[2] + (film[2] - base[2]) * m) * level;
          over(out, i, r + (255 - r) * clamp(spec), g + (255 - g) * clamp(spec), b + (255 - b) * clamp(spec), cover);
        });
      }
      shadeStones(c, Math.min(5 * scale, radius * .8), p('shadow'));
      return;
    }
    case 'metal-studs': {
      const form = measure(data, w, h, scale, 26), radius = n('size') * scale / 2, cut = text('cut'), tone = text('tone'), shine = p('shine');
      for (const s of placeStones(c, form, text('layout'), radius, p('gap'))) {
        const stops = metalStops(tone, inkAt(c, form, s)), aa = 1 / s.r, turn = cut === 'pyramid' ? s.angle : cut === 'star' ? s.angle + Math.PI : 0, cos = Math.cos(turn), sin = Math.sin(turn);
        eachPixel(c, s, 1.08, turn, (i, u, v) => {
          const q = Math.hypot(u, v) || 1e-6; let e = 1 - q, nx = u, ny = v, top = 0;
          if (cut === 'pyramid') { const m = Math.max(Math.abs(u), Math.abs(v)); e = 1 - m / .88; if (Math.abs(u) > Math.abs(v)) { nx = Math.sign(u) * .72; ny = 0; } else { nx = 0; ny = Math.sign(v) * .72; } if (Math.abs(Math.abs(u) - Math.abs(v)) < .05) top = .3; if (m < .1) top = .6; }
          else if (cut === 'spike') { nx = u / q * .82; ny = v / q * .82; if (q < .12) top = .8; if (q > .84) { nx *= -.8; ny *= -.8; } }
          else if (cut === 'star') { e = cutAt('star', u, v); const k = 5 / TAU, a = Math.atan2(u, -v) * k, near = Math.round(a) / k, side = Math.sign(a - Math.round(a)) || 1, d = near + side * TAU / 10 * .85; nx = Math.sin(d) * .7; ny = -Math.cos(d) * .7; }
          else if (cut === 'ring') { const t = (q - .72) / .28; e = Math.min(1 - q, q - .44); nx = u / q * clamp(t, -1, 1) * .95; ny = v / q * clamp(t, -1, 1) * .95; }
          else if (q > .86) { nx = -u / q * .4; ny = -v / q * .4; }
          const cover = clamp(e / aa + .5); if (cover <= 0) return;
          const wx = nx * cos - ny * sin, wy = nx * sin + ny * cos, z = Math.sqrt(Math.max(0, 1 - wx * wx - wy * wy)), half = Math.max(0, wx * hx + wy * hy + z * hz), m = mirror(stops, wx, wy, .55 + shine * .45), spec = clamp(half ** 46 * shine + top * shine);
          over(out, i, m[0] + (255 - m[0]) * spec, m[1] + (255 - m[1]) * spec, m[2] + (255 - m[2]) * spec, cover);
        });
      }
      shadeStones(c, Math.min(6 * scale, radius * .85), p('shadow'));
      return;
    }
    case 'sequins': {
      const form = measure(data, w, h, scale, 20), radius = n('size') * scale / 2, finish = text('finish'), flip = p('flip'), other = col('color'), sparkle = p('sparkle'), stepX = radius * 1.55, stepY = radius * 1.02; let id = 0;
      const matte = finish === 'matte', fine = radius < 3;
      const discs: { x: number; y: number; r: number; k: number; row: number }[] = [], taken = new Set<number>();
      for (let row = Math.ceil(h / stepY); row >= 0; row--) for (let k = 0; k * stepX < w + radius; k++) {
        const x = (k + (row & 1) * .5) * stepX + (hash(k, row, seed) - .5) * radius * .14, y = row * stepY + (hash(k, row, seed + 1) - .5) * radius * .14, px = Math.round(x), py = Math.round(y); if (px < 0 || py < 0 || px >= w || py >= h || form.d[py * w + px] < radius * .28) continue;
        discs.push({ x, y, r: radius, k, row });
      }
      for (const s of ridgeStones(c, form, radius * .5)) { const cell = Math.round(s.y / s.r / 1.1) * 40000 + Math.round(s.x / s.r / 1.1); if (taken.has(cell)) continue; taken.add(cell); discs.push({ x: s.x, y: s.y, r: s.r * 1.15, k: Math.round(s.x), row: Math.round(s.y) }); }
      // Rows are laid from the bottom up, so each one hangs over the next.
      discs.sort((a, b) => b.y - a.y);
      for (const { x, y, r, k, row } of discs) {
        const s: Stone = { x, y, r, angle: 0, id: id++ }, own = inkAt(c, form, s), flipped = flip > 0 && fbm(x / (26 * scale), y / (26 * scale), seed + 8) + (hash(k, row, seed + 4) - .5) * .12 < flip * 1.02, base = flipped ? other : own, tx = (hash(k, row, seed + 2) - .5) * .9, ty = (hash(k, row, seed + 3) - .5) * .9 - .12, aa = 1 / r, flash = Math.max(0, (tx * lx + ty * ly) * 1.6 + .1), hot = hash(k, row, seed + 6) < sparkle * .16;
        eachPixel(c, s, 1.1, 0, (i, u, v) => {
          const q = Math.hypot(u, v), cover = clamp((1 - q) / aa + .5); if (cover <= 0) return;
          const hole = fine ? 0 : clamp((.13 - Math.hypot(u, v + .55)) / aa + .5), nx = tx - u * .42, ny = ty - v * .42, lit = nx * lx + ny * ly, edge = q > .86 ? .28 : 0, band = matte ? 0 : Math.exp(-(((lit - .18) / .11) ** 2));
          let level = (matte ? .78 : .72) + lit * (matte ? .34 : .62) + flash * .25, spec = clamp(band * (.35 + sparkle * .5) + edge * Math.max(0, u * lx + v * ly) + (hot ? Math.exp(-q * q * 7) * .9 : 0)), r = base[0], g = base[1], b = base[2];
          if (finish === 'aurora') { const film = ramp(MORE_STOPS.aurora, fract(.2 + lit * .9 + hash(k, row, seed + 7) * .35)); r += (film[0] - r) * .6; g += (film[1] - g) * .6; b += (film[2] - b) * .6; }
          level *= 1 - hole * .8; spec *= 1 - hole;
          const shadow = 1 - .3 * smooth((v - .35) * 1.6); r *= level * shadow; g *= level * shadow; b *= level * shadow;
          over(out, i, r + (255 - r) * spec, g + (255 - g) * spec, b + (255 - b) * spec, cover);
          if (q > .93) { out[i] *= .8; out[i + 1] *= .8; out[i + 2] *= .8; }
        });
      }
      shadeStones(c, 2.2 * scale, p('shadow'));
      return;
    }
    case 'seed-beads': {
      const form = measure(data, w, h, scale, 26), r = n('size') * scale / 2, long = Math.max(.6, n('length') / 100), gloss = p('gloss'), layout = text('layout'), half = r * Math.max(1, long);
      const lay = layout === 'grid' ? (() => { const list: Stone[] = [], sx = half * 2.08, sy = r * 2.06; for (let row = 0; row * sy < h; row++) for (let k = 0; k * sx < w; k++) { const x = (k + (row & 1) * .5) * sx + half, y = row * sy + r, j = Math.round(y) * w + Math.round(x); if (Math.round(x) < w && Math.round(y) < h && form.d[j] > r * .6) list.push({ x, y, r, angle: 0, id: list.length }); } return list.slice(0, 14000); })() : placeStones(c, form, layout, half, .03);
      for (const s of lay) {
        const own = inkAt(c, form, s), tone = 1 + (hash(s.id, 1, seed) - .5) * p('vary') * .6, cos = Math.cos(s.angle), sin = Math.sin(s.angle), reach = Math.ceil(half * 1.1 + 1);
        for (let y = Math.max(0, Math.floor(s.y - reach)); y <= Math.min(h - 1, s.y + reach); y++) for (let x = Math.max(0, Math.floor(s.x - reach)); x <= Math.min(w - 1, s.x + reach); x++) {
          const dx = x - s.x, dy = y - s.y, u = (dx * cos + dy * sin) / half, v = (-dx * sin + dy * cos) / r, shape = (Math.abs(u) ** 3.2 + Math.abs(v) ** 2.4) ** (1 / 2.8), cover = clamp((1 - shape) * r + .5); if (cover <= 0) continue;
          const nx = Math.sign(u) * Math.abs(u) ** 2.2 * .8, ny = v * .95, wx = nx * cos - ny * sin, wy = nx * sin + ny * cos, z = Math.sqrt(Math.max(0, 1 - Math.min(1, wx * wx + wy * wy))), diffuse = Math.max(0, wx * lx + wy * ly + z * lz), hi = Math.max(0, wx * hx + wy * hy + z * hz), through = Math.max(0, -(wx * lx + wy * ly)) * .5, spec = clamp(hi ** 34 * gloss * 1.1 + hi ** 7 * gloss * .12), end = Math.abs(u) > .8 ? .6 : 1, level = (.4 + diffuse * .62 + through) * tone * end;
          const r1 = own[0] * level, g1 = own[1] * level, b1 = own[2] * level; over(out, (y * w + x) * 4, r1 + (255 - r1) * spec, g1 + (255 - g1) * spec, b1 + (255 - b1) * spec, cover);
        }
      }
      shadeStones(c, 2.4 * scale, p('shadow'));
      return;
    }
    case 'mirror-tiles': {
      const form = measure(data, w, h, scale, 20), tile = n('size') * scale, turn = n('angle') * Math.PI / 180, cos = Math.cos(turn), sin = Math.sin(turn), tilt = p('vary'), tone = text('tone'), sparkle = p('sparkle'), stars: Stone[] = [], seen = new Map<number, number>();
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, a = alphaAt(j); if (!a) continue;
        const u = (x * cos + y * sin) / tile, v = (-x * sin + y * cos) / tile, iu = Math.floor(u), iv = Math.floor(v), fu = u - iu - .5, fv = v - iv - .5, cu = (iu + .5) * tile, cv = (iv + .5) * tile, cx = cu * cos - cv * sin, cy = cu * sin + cv * cos, k = (iv + 4096) * 16384 + iu + 4096;
        let state = seen.get(k); if (state === undefined) { const px = Math.round(cx), py = Math.round(cy); state = px >= 0 && py >= 0 && px < w && py < h && form.d[py * w + px] > 0 ? hash(iu, iv, seed) : -1; seen.set(k, state); if (state >= 0 && hash(iu, iv, seed + 4) < sparkle * .06) stars.push({ x: cx, y: cy, r: tile * .5, angle: 0, id: k }); }
        const ink: RGB = [data[j * 4], data[j * 4 + 1], data[j * 4 + 2]], stops = tone === 'ink' ? inkStops(ink) : tone === 'holo' ? FOIL.holo : FOIL[tone] ?? FOIL.silver, edge = (.5 - Math.max(Math.abs(fu), Math.abs(fv))) * tile, face = clamp(edge - .35 * scale + .5);
        const tx = (hash(iu, iv, seed + 1) - .5) * 1.5 * tilt, ty = (hash(iu, iv, seed + 2) - .5) * 1.5 * tilt, sweep = (tx * lx + ty * ly) + (fu * lx + fv * ly) * .28 + (x / w - .5) * .25, t = clamp(.5 + sweep * .95), rgb = tone === 'holo' ? mix(ramp(stops, fract(t * 1.5 + state)), WHITE, clamp(t - .55)) : ramp(stops, t), bevel = edge < 1.1 * scale ? (fu * lx + fv * ly > 0 ? .25 : -.22) : 0, level = 1 + bevel, grout = .16;
        out[j * 4] = (rgb[0] * face + 26 * (1 - face)) * (face ? level : 1); out[j * 4 + 1] = (rgb[1] * face + 26 * (1 - face)) * (face ? level : 1); out[j * 4 + 2] = (rgb[2] * face + 30 * (1 - face)) * (face ? level : 1); out[j * 4 + 3] = 255 * a * (face + (1 - face) * (.7 + grout));
      }
      castShadow(2 * scale, .5); for (const s of stars) flare(c, s, 2.4, .5 + sparkle * .4);
      return;
    }
    case 'glitter-flake': {
      const form = measure(data, w, h, scale, 8, false), cell = n('size') * scale * 1.5, vary = p('vary'), sparkle = p('sparkle'), depth = p('depth'), tone = text('tone'), loose = p('edge') * 3 * scale, stops = tone === 'ink' ? undefined : FOIL[tone];
      const flake = (x: number, y: number, s: number, salt: number) => { const u = x / s, v = y / s, ix = Math.floor(u), iy = Math.floor(v); let best = 9, bi = 0, bj = 0; for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) { const px = ix + ox + hash(ix + ox, iy + oy, seed + salt), py = iy + oy + hash(ix + ox, iy + oy, seed + salt + 1), d = Math.max(Math.abs(u - px) + Math.abs(v - py) * .4, Math.abs(v - py) + Math.abs(u - px) * .4); if (d < best) { best = d; bi = ix + ox; bj = iy + oy; } } return [bi, bj, best] as const; };
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, i = j * 4, a = alphaAt(j); if (!a) continue;
        const big = flake(x, y, cell * (1.4 + vary), 31), use = hash(big[0], big[1], seed + 7) < .22 + vary * .25 && big[2] < .62, at = use ? big : flake(x, y, cell * .78, 41);
        if (loose && form.d[j] < loose * hash(at[0], at[1], seed + 12)) continue;
        const face = hash(at[0], at[1], seed + 2), glint = hash(at[0], at[1], seed + 3), level = .5 + depth * (face - .5) * 1.25 + .3, spec = glint > 1 - sparkle * .2 ? .35 + (glint - 1 + sparkle * .2) / (sparkle * .2) * .65 : 0, own: RGB = stops ? tone === 'holo' ? ramp(stops, fract(face * 2 + (x + y) / (90 * scale))) : ramp(stops, .22 + face * .6) : [data[i], data[i + 1], data[i + 2]], hue = 1 + (hash(at[0], at[1], seed + 5) - .5) * .16;
        paint(i, own[0] * hue, own[1], own[2] * (2 - hue), level * (use ? 1.08 : .94), spec, a);
      }
      castShadow(1.1 * scale, .3, Float32Array.from({ length: size }, (_, j) => out[j * 4 + 3] / 255));
      return;
    }
    case 'liquid-chrome': {
      const form = measure(data, w, h, scale, 30), depth = n('depth') * scale, round = p('round'), ripple = p('ripple'), contrast = p('contrast'), tone = text('tone'), z = surface(form, j => { const x = j % w, y = (j - x) / w; return dome(form, depth, round, j) + (noise(x / (13 * scale), y / (13 * scale), seed) - .5) * ripple * depth * .7 * clamp(form.d[j] / (3 * scale)); }, Math.max(1, Math.round(scale * 1.1)));
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, i = j * 4, a = alphaAt(j); if (!a) continue;
        const [gx, gy] = slopes(z, x, y), nn = Math.hypot(gx, gy, .8), nx = -gx / nn, ny = -gy / nn, nz = .8 / nn, [ink, at] = inkOf(form, j), stops = metalStops(tone, [ink[at], ink[at + 1], ink[at + 2]]);
        // A studio reflected in liquid metal: sky, a hard dark horizon, then floor bouncing back.
        const v = -ny * .8 + nx * lx * .35 + (y / h - .5) * -.12, wave = Math.sin(nx * 3.1 + x / (40 * scale)) * .05, t = v + wave; const sky = .62 + Math.max(0, t - .06) * .5, floor = t > -.32 ? .06 + Math.max(0, -t - .02) * 1.7 : .57 - (-t - .32) * .55; let shade = floor + (sky - floor) * smooth((t + .01) / .09);
        shade = clamp(.5 + (shade - .5) * (.45 + contrast * .8)); const rgb = ramp(stops, shade), half = Math.max(0, nx * hx + ny * hy + nz * hz), spec = clamp(half ** 90 * 1.1 + (1 - nz) ** 4 * .35);
        for (let k = 0; k < 3; k++) out[i + k] = rgb[k] + (255 - rgb[k]) * spec; out[i + 3] = a * 255;
      }
      castShadow(Math.min(9 * scale, depth * .7), p('shadow'));
      return;
    }
    case 'holo-film': {
      const pattern = text('pattern'), s = n('size') * scale, amount = p('mix'), shine = p('shine'), sweep = n('direction') * Math.PI / 180, cs = Math.cos(sweep), sn = Math.sin(sweep), span = Math.max(1, Math.abs(cs) * w + Math.abs(sn) * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, i = j * 4, a = alphaAt(j); if (!a) continue;
        const pos = ((x - w / 2) * cs + (y - h / 2) * sn) / span + .5, warp = fbm(x / (46 * scale), y / (46 * scale), seed) - .5; let phase = pos * 1.7 + warp * .9, bright = .5 + .5 * Math.sin((pos * 3 + warp * 2) * TAU), edge = 0;
        if (pattern === 'shards') { const u = x / s, v = y / s, ix = Math.floor(u), iy = Math.floor(v); let f = 9, g = 9, id = 0; for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) { const d = Math.hypot(u - ix - ox - hash(ix + ox, iy + oy, seed), v - iy - oy - hash(ix + ox, iy + oy, seed + 19)); if (d < f) { g = f; f = d; id = hash(ix + ox, iy + oy, seed + 5); } else if (d < g) g = d; } phase += id * 1.3 + (g - f) * .25; bright = .5 + .5 * Math.sin((id * 5 + pos * 2 + f * .4) * TAU); edge = clamp(1 - (g - f) * 9); }
        else if (pattern === 'dots') { const u = fract(x / s) - .5, v = fract(y / s) - .5, q = Math.hypot(u, v), id = hash(Math.floor(x / s), Math.floor(y / s), seed); if (q < .4) { phase += id * .5 + Math.atan2(v, u) / TAU; bright = .5 + .5 * Math.sin(Math.atan2(v, u) * 2 + pos * 9); } else bright *= .5; edge = clamp(1 - Math.abs(q - .4) * 14) * .5; }
        else if (pattern === 'waves') { phase += Math.sin(y / s * 1.3 + x / s * .35) * .16 + Math.sin(x / s * .6) * .1; bright = .5 + .5 * Math.sin((phase * 2.4) * TAU); }
        const film = ramp(FOIL.holo, fract(phase)), silver = 150 + bright * 75, ink = [data[i], data[i + 1], data[i + 2]], light = (ink[0] * .3 + ink[1] * .59 + ink[2] * .11) / 255;
        for (let k = 0; k < 3; k++) { const base = silver * .35 + ink[k] * .65, vivid = clamp((film[k] - 200) * 1.75 + 196, 0, 255), colour = base + (vivid * (.62 + light * .42) - base) * amount, lit = colour * (.86 + bright * .26), spec = clamp((bright ** 6 * .55 + edge * .5) * shine); out[i + k] = lit + (255 - lit) * spec; } out[i + 3] = a * 255;
      }
      return;
    }
    case 'crinkle-foil': {
      const tone = text('tone'), s = n('size') * scale, folds = p('creases'), shine = p('shine');
      const plane = (x: number, y: number, k: number, salt: number) => { const u = x / k + (noise(x / k * 1.7, y / k * 1.7, seed + salt) - .5) * .5, v = y / k + (noise(x / k * 1.7, y / k * 1.7, seed + salt + 1) - .5) * .5, ix = Math.floor(u), iy = Math.floor(v); let f = 9, g = 9, a = 0, b = 0; for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) { const cx = ix + ox, cy = iy + oy, dx = u - cx - hash(cx, cy, seed + salt), dy = v - cy - hash(cx, cy, seed + salt + 19), d = Math.hypot(dx, dy); if (d < f) { g = f; f = d; a = hash(cx, cy, seed + salt + 2) - .5 - dx * .35; b = hash(cx, cy, seed + salt + 3) - .5 - dy * .35; } else if (d < g) g = d; } return [a, b, g - f] as const; };
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, i = j * 4, a = alphaAt(j); if (!a) continue;
        const one = plane(x, y, s * 1.5, 0), two = plane(x, y, s * .55, 40), nx = (one[0] + two[0] * .55) * folds * 1.5, ny = (one[1] + two[1] * .55) * folds * 1.5, wave = (fbm(x / (60 * scale), y / (60 * scale), seed + 60) - .5) * .7, lit = nx * lx + ny * ly, rgb = ramp(metalStops(tone, [data[i], data[i + 1], data[i + 2]]), clamp(.4 + lit * .85 + wave * .35)), ridge = clamp(1 - one[2] * 11) * .5 + clamp(1 - two[2] * 9) * .22, spec = clamp((smooth((lit - .42) * 4) * .7 + ridge * folds * .55) * shine), dark = 1 - clamp(-lit) * .25;
        for (let k = 0; k < 3; k++) { const v = rgb[k] * dark; out[i + k] = v + (255 - v) * spec; } out[i + 3] = a * 255;
      }
      return;
    }
    case 'enamel-pin': {
      const form = measure(data, w, h, scale, 26), line = n('border') * scale, stops = FOIL[text('tone')] ?? FOIL.gold, gloss = p('gloss'), sprinkle = p('glitter'), raise = p('raise'), even = boxBlur(boxBlur(form.d, w, h, Math.max(1, Math.round(scale))), w, h, Math.max(1, Math.round(scale)));
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, i = j * 4, a = alphaAt(j); if (!a) continue;
        const width = Math.min(line, form.r[j] * .62), d = form.d[j], l = d > 0 && x > 0 && y > 0 && x < w - 1 && y < h - 1 ? [even[j + 1] - even[j - 1], even[j + w] - even[j - w]] : [0, 0], q = Math.hypot(l[0], l[1]) || 1, metal = clamp(width - d + .5);
        const t = clamp(d / Math.max(.5, width)) * 2 - 1, nx = l[0] / q * t, ny = l[1] / q * t, m = mirror(stops, nx * 1.05, ny * 1.05, .85, Math.sin((x + y) / (38 * scale)) * .05), inside = d - width, [ink, at] = inkOf(form, j), pool = Math.exp(-Math.max(0, inside) / (1.8 * scale)), facing = l[0] / q * lx + l[1] / q * ly, shade = 1 - pool * (.2 + raise * .35) * (facing < 0 ? 1.1 : .35), sweep = Math.exp(-((((x * .7 + y) / (h + w * .7) - .34) / .05) ** 2)) * .2 + Math.exp(-((((x * .7 + y) / (h + w * .7) - .47) / .016) ** 2)) * .16, rim = pool * Math.max(0, facing) * .5, glint = sprinkle && hash(Math.floor(x / scale / 1.1), Math.floor(y / scale / 1.1), seed) < sprinkle * .22 ? .25 + hash(Math.floor(x / scale / 1.1), Math.floor(y / scale / 1.1), seed + 1) * .6 : 0, spec = clamp((sweep + rim) * gloss + glint);
        for (let k = 0; k < 3; k++) { const e = ink[at + k] * shade * 1.03, enamel = e + (255 - e) * spec; out[i + k] = m[k] * metal + enamel * (1 - metal); } out[i + 3] = a * 255;
      }
      castShadow(3.4 * scale * (.4 + raise), p('shadow'));
      return;
    }
    case 'resin-dome': {
      const form = measure(data, w, h, scale, 34, false), depth = n('depth') * scale, gloss = p('gloss'), tint = p('tint'), z = surface(form, j => dome(form, depth, .8, j), Math.max(1, Math.round(scale * 2)));
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, i = j * 4, a = alphaAt(j); if (!a) continue;
        const [gx, gy] = slopes(z, x, y), nn = Math.hypot(gx, gy, 1), nx = -gx / nn, ny = -gy / nn, nz = 1 / nn, bend = depth * .35, u = Math.max(0, Math.min(w - 1, Math.round(x - nx * bend))), v = Math.max(0, Math.min(h - 1, Math.round(y - ny * bend))), from = data[(v * w + u) * 4 + 3] > 200 ? (v * w + u) * 4 : i, half = Math.max(0, nx * hx + ny * hy + nz * hz), facing = nx * lx + ny * ly;
        // A soft window near the light, and light gathered on the far side, as in a real drop of resin.
        const window = smooth((facing - .2) * 8) * (1 - smooth((facing - .5) * 8)), gather = smooth((-facing - .3) * 3) * .28, rim = (1 - nz) ** 2, spec = clamp(window * .8 * gloss + half ** 120 * gloss + gather * gloss + rim * .1), level = 1 - rim * .5 - Math.max(0, -facing) * .08;
        for (let k = 0; k < 3; k++) { const own = data[from + k], deep = own * (1 - tint * .28) + own * own / 255 * tint * .28, e = deep * level; out[i + k] = e + (255 - e) * spec; } out[i + 3] = a * 255;
      }
      castShadow(Math.min(8 * scale, depth * .7), p('shadow'));
      return;
    }
    case 'colour-shift': {
      const form = measure(data, w, h, scale, 20, false), tone = text('tone'), stops = tone === 'pick' ? [col('color'), col('color2'), col('color')] : MORE_STOPS[tone] ?? MORE_STOPS.beetle, bands = .5 + p('mix') * 3, flake = p('flake'), sweep = n('direction') * Math.PI / 180, cs = Math.cos(sweep), sn = Math.sin(sweep), span = Math.max(1, Math.abs(cs) * w + Math.abs(sn) * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, i = j * 4, a = alphaAt(j); if (!a) continue;
        const edge = Math.exp(-form.d[j] / (5 * scale)), pos = (((x - w / 2) * cs + (y - h / 2) * sn) / span + .5) * bands + (fbm(x / (52 * scale), y / (52 * scale), seed) - .5) * 1.1 + edge * .35, t = 1 - Math.abs(fract(pos / 2) * 2 - 1), speck = hash(Math.floor(x / scale * .9), Math.floor(y / scale * .9), seed + 4), lum = (data[i] * .3 + data[i + 1] * .59 + data[i + 2] * .11) / 255, rgb = ramp(stops, clamp(t)), sheen = Math.exp(-(((fract(pos) - .5) / .16) ** 2)) * .24;
        paint(i, rgb[0], rgb[1], rgb[2], (.62 + lum * .4) * (1 + (speck - .5) * flake * .6), sheen + (speck > 1 - flake * .12 ? .22 * flake : 0), a);
      }
      return;
    }
    case 'leather-patch': case 'croc-leather': {
      const form = measure(data, w, h, scale, 26), grain = text('grain'), s = n('size') * scale, relief = p('relief'), gloss = p('gloss'), raise = p('raise'), burnish = p('burnish'), TONES: Record<string, RGB> = { tan: [186, 124, 72], brown: [92, 56, 36], black: [38, 36, 38] }, fixed = TONES[text('tone')];
      const bump = (x: number, y: number) => {
        if (grain === 'smooth') return fbm(x / (s * 1.4), y / (s * 1.4), seed) * .35 + noise(x / (scale * 1.1), y / (scale * 1.1), seed + 3) * .1;
        if (grain === 'suede') return noise(x / (scale * .8), y / (scale * 1.6), seed) * .3 + fbm(x / (18 * scale), y / (18 * scale), seed + 2) * .5;
        if (grain === 'ostrich') { const k = s * 3.2, u = x / k, v = y / k, ix = Math.floor(u), iy = Math.floor(v); let f = 9; for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) f = Math.min(f, Math.hypot(u - ix - ox - .2 - hash(ix + ox, iy + oy, seed) * .6, v - iy - oy - .2 - hash(ix + ox, iy + oy, seed + 1) * .6)); return smooth(1 - f / .2) * 1.3 + fbm(x / (s * .9), y / (s * .9), seed + 5) * .3; }
        if (grain === 'snake') { const u = x / s * 1.5, v = y / s, row = Math.floor(v), a = u + (row & 1) * .5, fu = Math.abs(fract(a) - .5) * 2, fv = Math.abs(fract(v) - .5) * 2; return (1 - smooth((fu + fv * .55 - .72) * 3.4)) * .9 + (1 - fu) * .2; }
        if (grain === 'croc') { const bend = (noise(x / (s * 2.6), y / (s * 2.6), seed) - .5) * .9, belly = smooth((noise(x / (s * 7), y / (s * 9), seed + 21) - .25) * 2.2), k = s * (.62 + belly * .5), e = cellWall(x / (k * 1.25) + bend * .4, y / (k * .86) + bend, seed); return smooth(e * 3.4) * (.86 + Math.min(.5, e) * .5) + noise(x / (scale * 2), y / (scale * 2), seed + 3) * .05; }
        return smooth(cellWall(x / s, y / s, seed) * 2.2) * .8 + fbm(x / (s * 3), y / (s * 3), seed + 6) * .3;
      };
      const field = new Float32Array(size), body = surface(form, j => (1 - Math.exp(-form.d[j] / (2.2 * scale))) * 3 * scale * raise, 1), height = Math.min(s, 5 * scale) * relief * (grain === 'croc' ? .9 : .5);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const j = y * w + x; if (form.d[j] > 0) field[j] = bump(x, y) * height; }
      const thread = col('color'), sewn = text('stitch') === 'yes', across = sewn ? acrossField(form, w, h, scale) : undefined, steps = Math.PI / 36;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, i = j * 4, a = alphaAt(j); if (!a) continue;
        const [bx, by] = slopes(body, x, y), [fx, fy] = slopes(field, x, y), gx = bx + fx, gy = by + fy, nn = Math.hypot(gx, gy, 1), nx = -gx / nn, ny = -gy / nn, nz = 1 / nn, diffuse = Math.max(0, nx * lx + ny * ly + nz * lz), half = Math.max(0, nx * hx + ny * hy + nz * hz), [ink, at] = inkOf(form, j), low = height ? clamp(1 - field[j] / (height * .8)) : 0, edge = Math.exp(-form.d[j] / (3.6 * scale)) * burnish, mottled = 1 + (fbm(x / (40 * scale), y / (40 * scale), seed + 9) - .5) * .16, level = (.4 + diffuse * .76) * (1 - low * relief * .34) * (1 - edge * .6) * mottled, base = fixed ?? [ink[at], ink[at + 1], ink[at + 2]];
        paint(i, base[0], base[1], base[2], level, grain === 'suede' ? 0 : (half ** 22 * .5 + half ** 5 * .07) * gloss, a);
        if (across && form.r[j] > 5 * scale) {
          const inset = Math.min(4 * scale, form.r[j] * .4), off = form.d[j] - inset, width = 1.25 * scale; if (Math.abs(off) > width * 1.7) continue;
          const q = Math.round(across[j] / steps) * steps, run = (-x * Math.sin(q) + y * Math.cos(q)) / (5.2 * scale), cc = (fract(run) - .5) * 5.2 * scale, end = Math.max(0, Math.abs(cc) - 1.75 * scale + width * .4), dist = Math.hypot(end, off), cover = clamp(width * .5 + .5 - dist), press = clamp(1 - dist / (width * 1.7)) * .5;
          out[i] *= 1 - press; out[i + 1] *= 1 - press; out[i + 2] *= 1 - press; if (cover > 0) { const lit = .72 + .36 * Math.sqrt(Math.max(0, 1 - (dist / (width * .5 + .5)) ** 2)); over(out, i, thread[0] * lit, thread[1] * lit, thread[2] * lit, cover); }
        }
      }
      castShadow(3 * scale * (.35 + raise), .65);
      return;
    }
    case 'denim-patch': {
      const form = measure(data, w, h, scale, 26), TONES: Record<string, RGB> = { indigo: [52, 78, 124], light: [138, 166, 198], black: [48, 49, 54] }, fixed = TONES[text('tone')], s = n('size') * scale, fade = p('fade'), raise = p('raise'), thread = col('color'), sewn = text('stitch') === 'yes', across = sewn ? acrossField(form, w, h, scale) : undefined, z = surface(form, j => (1 - Math.exp(-form.d[j] / (1.8 * scale))) * 2.4 * scale * raise, 1), steps = Math.PI / 36, fray = p('fray');
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, i = j * 4, a = alphaAt(j); if (!a) continue;
        const [ink, at] = inkOf(form, j), base = fixed ?? [ink[at], ink[at + 1], ink[at + 2]], col0 = Math.floor(x / s), row0 = Math.floor(y / s), twill = ((col0 + row0 * 1) % 3 + 3) % 3, fx = fract(x / s) - .5, slub = noise(x / (s * 1.2), y / (26 * scale), seed) - .5, warp = 1 - fx * fx * 1.5, weft = twill === 0 ? 1 : 0, cloud = fbm(x / (34 * scale), y / (34 * scale), seed + 4), edge = Math.exp(-form.d[j] / (3.4 * scale)), wash = clamp(fade * (cloud * 1.15 - .22 + edge * .85)), pale = clamp(weft * .3 + wash * .62 + slub * .22), [gx, gy] = slopes(z, x, y), nn = Math.hypot(gx, gy, 1), diffuse = Math.max(0, (-gx * lx - gy * ly + lz) / nn), level = (.42 + diffuse * .76) * (.84 + warp * .18) * (weft ? .98 : 1.02), ragged = clamp(form.d[j] - hash(Math.floor((x + y) / s), Math.floor((x - y) / s), seed + 7) * fray * 3 * scale + .5);
        paint(i, base[0] + (226 - base[0]) * pale, base[1] + (230 - base[1]) * pale, base[2] + (232 - base[2]) * pale, level, 0, a * ragged);
        if (across && form.r[j] > 5 * scale) {
          const width = 1.35 * scale, inset = Math.min(4.6 * scale, form.r[j] * .42), q = Math.round(across[j] / steps) * steps, run = (-x * Math.sin(q) + y * Math.cos(q)) / (5.4 * scale);
          for (let k = 0; k < (form.r[j] > 11 * scale ? 2 : 1); k++) { const off = form.d[j] - inset - k * 3.2 * scale; if (Math.abs(off) > width * 1.6) continue; const cc = (fract(run + k * .5) - .5) * 5.4 * scale, dist = Math.hypot(Math.max(0, Math.abs(cc) - 1.9 * scale + width * .4), off), cover = clamp(width * .5 + .5 - dist), press = clamp(1 - dist / (width * 1.6)) * .42; out[i] *= 1 - press; out[i + 1] *= 1 - press; out[i + 2] *= 1 - press; if (cover > 0) { const lit = .72 + .36 * Math.sqrt(Math.max(0, 1 - (dist / (width * .5 + .5)) ** 2)); over(out, i, thread[0] * lit, thread[1] * lit, thread[2] * lit, cover); } }
        }
      }
      strands(form, fray * .9, .5, 4.5, [214, 219, 226], true); castShadow(2.6 * scale * (.4 + raise), .65);
      return;
    }
    case 'faux-fur': {
      const form = measure(data, w, h, scale, 20), length = n('length') * scale, dir = n('direction') * Math.PI / 180, curl = p('curl'), tips = p('tips'), start = -length * .9, stepX = Math.max(1.4, 1.5 * scale), stepY = Math.max(1.6, length * .22), radius = Math.max(.5, .62 * scale);
      // A dark, soft base, then every hair from the far side towards the near one, so tips overlap the roots behind.
      for (let j = 0; j < size; j++) { const a = alphaAt(j); if (!a) continue; const [ink, at] = inkOf(form, j); paint(j * 4, ink[at], ink[at + 1], ink[at + 2], .5, 0, a); }
      const cols = Math.ceil(w / stepX), rows = Math.ceil((h - start) / stepY), thin = Math.max(1, cols * rows / 60000);
      const down = Math.sin(dir) >= 0; void thin;
      const every = Math.sqrt(Math.max(1, thin));
      for (let k = 0; k < rows; k += every) { const row = Math.floor(down ? k : rows - 1 - k); for (let q = 0; q < cols; q += every) {
        const cq = Math.floor(q), x0 = (cq + hash(cq, row, seed)) * stepX, y0 = (row + hash(cq, row, seed + 1)) * stepY, px = Math.round(x0), py = Math.round(y0); if (px < 0 || py < 0 || px >= w || py >= h) continue;
        const j = py * w + px; if (form.d[j] < .6) continue;
        const [ink, at] = inkOf(form, j), clump = noise(x0 / (9 * scale), y0 / (9 * scale), seed + 2) - .5, tone = .72 + hash(cq, row, seed + 3) * .34 + clump * .5, long = length * (.55 + hash(cq, row, seed + 4) * .5); let angle = dir + clump * 2.1 * (.4 + curl) + (hash(cq, row, seed + 5) - .5) * .5, x = x0, y = y0; const bend = (noise(x0 / (15 * scale), y0 / (15 * scale), seed + 6) - .5) * curl * 3 / long, step = Math.max(.9, radius * 1.1);
        for (let t = 0; t < long; t += step) {
          angle += bend * step; x += Math.cos(angle) * step; y += Math.sin(angle) * step; const part = t / long, wide = radius * every ** .5 * (1 - part * .75), lit = tone * (.62 + part * .5) , pale = tips * part * part * .55, u0 = Math.max(0, Math.floor(x - wide)), u1 = Math.min(w - 1, Math.ceil(x + wide)), v0 = Math.max(0, Math.floor(y - wide)), v1 = Math.min(h - 1, Math.ceil(y + wide));
          for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) { const cover = clamp(wide + .45 - Math.hypot(u - x, v - y)) * .85; if (cover > 0) { const r = ink[at] * lit, g = ink[at + 1] * lit, b = ink[at + 2] * lit; over(out, (v * w + u) * 4, r + (255 - r) * pale, g + (255 - g) * pale, b + (255 - b) * pale, cover); } }
        }
      } }
      castShadow(4 * scale, p('shadow'), Float32Array.from({ length: size }, (_, j) => out[j * 4 + 3] / 255));
      return;
    }
    case 'tufted-rug': {
      const form = measure(data, w, h, scale, 26), s = n('size') * scale, loop = text('pile') === 'loop', carve = p('carve'), raise = p('raise'), vary = p('vary'), z = surface(form, j => { const t = clamp(form.d[j] / Math.max(1, Math.min(form.r[j], 6 * scale))); return (1 - (1 - t) ** 2) * 5 * scale * raise * (.4 + carve * .8); }, Math.max(1, Math.round(scale)));
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, i = j * 4, a = alphaAt(j); if (!a) continue;
        const rowH = loop ? s * .92 : s * .8, row = Math.floor(y / rowH), u = x / s + (row & 1) * .5 + (hash(row, 2, seed) - .5) * .3, k = Math.floor(u), dx = u - k - .5 - (hash(k, row, seed + 1) - .5) * .3, dy = fract(y / rowH) - .5 - (hash(k, row, seed + 2) - .5) * .25, q = Math.hypot(dx, dy) * 2, [gx, gy] = slopes(z, x, y), [ink, at] = inkOf(form, j), tone = 1 + (hash(k, row, seed + 3) - .5) * vary * .5 + (noise(x / (12 * scale), y / (12 * scale), seed + 4) - .5) * vary * .3;
        const twist = loop ? Math.sin((dx * 5 + dy * 3) * 2.4) * .12 : (hash(Math.floor(x / scale * 1.6), Math.floor(y / scale * 1.6), seed + 5) - .5) * .34, nx = -gx + dx * (loop ? 1.7 : 1.1), ny = -gy + dy * (loop ? 1.7 : 1.1), nn = Math.hypot(nx, ny, 1), diffuse = Math.max(0, (nx * lx + ny * ly + lz) / nn), deep = 1 - smooth((q - .55) * 1.5) * (loop ? .62 : .44), groove = 1 - Math.exp(-form.d[j] / (1.3 * scale)) * carve * .5, edge = clamp(form.d[j] - q * s * .16 + .6);
        paint(i, ink[at], ink[at + 1], ink[at + 2], (.4 + diffuse * .74 + twist * .5) * deep * groove * tone, 0, a * edge);
      }
      castShadow(4 * scale * (.4 + raise), .75);
      return;
    }
    case 'knitted-in': {
      const sw = n('size') * scale, sh = sw * .78, raise = p('raise'), fuzz = p('fluff'), vary = p('vary'), cols = Math.ceil(w / sw) + 1, rows = Math.ceil(h / sh) + 2;
      const ink = new Float32Array(cols * rows * 4);
      for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) { let R = 0, G = 0, B = 0, A = 0, c0 = 0; for (let k = 0; k < 9; k++) { const x = Math.floor((q + .2 + (k % 3) * .3) * sw), y = Math.floor((r + .2 + Math.floor(k / 3) * .3) * sh); c0++; if (x >= w || y >= h) continue; const i = (y * w + x) * 4, v = data[i + 3] / 255; R += data[i] * v; G += data[i + 1] * v; B += data[i + 2] * v; A += v; } if (A / c0 < .45) continue; const o = (r * cols + q) * 4; ink[o] = R / A; ink[o + 1] = G / A; ink[o + 2] = B / A; ink[o + 3] = 1; }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const q = Math.floor(x / sw), fx = x / sw - q; let best = -9, bo = -1, br = 0, bs = 0, bt = 0;
        // Each stitch is a V of two leaning loops; the one below tucks under it.
        for (let k = 1; k >= -1; k--) { const row = Math.floor(y / sh) - k; if (row < 0 || row >= rows) continue; const o = (row * cols + q) * 4; if (!ink[o + 3]) continue; const fy = y / sh - row, side = fx < .5 ? -1 : 1, along = (fy + .1) / 1.32, cx = .5 + side * (.09 + (1 - along) * .3), across = (fx - cx) / .23, ends = Math.abs(along - .5) * 2, round = 1 - across * across - Math.max(0, ends - .55) ** 2 * 5; if (round > 0 && (bo < 0 || round * .5 + k * .22 > best)) { best = round * .5 + k * .22; bo = o; br = round; bs = across * side; bt = along; } }
        if (bo < 0) { const o = (Math.min(rows - 1, Math.floor(y / sh)) * cols + q) * 4; if (ink[o + 3]) { const i = (y * w + x) * 4; paint(i, ink[o], ink[o + 1], ink[o + 2], .42, 0, 1); } continue; }
        const height = Math.sqrt(br), fibre = Math.sin((bt * 7 + bs * 1.6) * Math.PI) * .1, noiseF = (hash(Math.floor(x / scale * 1.5), Math.floor(y / scale * 1.5), seed) - .5) * fuzz * .24, tone = 1 + (hash(q, bo >> 2, seed + 1) - .5) * vary * .35, tilt = bs * (fx < .5 ? -1 : 1) * lx * .5 + (bt - .5) * ly * .3; paint((y * w + x) * 4, ink[bo], ink[bo + 1], ink[bo + 2], (.98 - raise * .5 + height * raise * .6 + tilt * raise * .8 + fibre + noiseF) * tone, 0, 1);
      }
      castShadow(1.4 * scale, .3, Float32Array.from({ length: size }, (_, j) => out[j * 4 + 3] / 255));
      return;
    }
    case 'tapestry-weave': {
      const s = n('size') * scale, raise = p('raise'), vary = p('vary'), form = measure(data, w, h, scale, 20, false), fringe = p('fringe');
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const row = Math.floor(y / (s * .8)), k = Math.floor(x / s + (row & 1) * .5), cx = Math.max(0, Math.min(w - 1, Math.round((k + .5 - (row & 1) * .5) * s))), cy = Math.max(0, Math.min(h - 1, Math.round((row + .5) * s * .8))), from = (cy * w + cx) * 4, j = y * w + x, solid = data[from + 3] / 255; if (solid < .5) continue;
        const fy = fract(y / (s * .8)) - .5, fx = fract(x / s + (row & 1) * .5) - .5, height = Math.sqrt(Math.max(0, 1 - (fy * 1.9) ** 2)) * Math.sqrt(Math.max(0, 1 - (fx * 1.72) ** 2)), nx = fx * 1.2 * raise, ny = fy * 1.8 * raise, nn = Math.hypot(nx, ny, 1), diffuse = Math.max(0, (nx * lx + ny * ly + lz) / nn), yarn = Math.sin((fx * 6 + fy * 5) * Math.PI) * .05, tone = 1 + (hash(k, row, seed) - .5) * vary * .34 + (hash(row, 7, seed) - .5) * vary * .18;
        paint(j * 4, data[from], data[from + 1], data[from + 2], (.4 + diffuse * .7 + yarn) * (1 - raise * .52 * (1 - height)) * tone, 0, 1);
      }
      if (fringe > 0) strands(form, fringe * .8, 1, 10, undefined, true);
      castShadow(2 * scale, .55, Float32Array.from({ length: size }, (_, j) => out[j * 4 + 3] / 255));
      return;
    }
    case 'mesh-print': {
      const form = measure(data, w, h, scale, 10, false), s = n('size') * scale, open = p('open'), edge = n('border') * scale, pattern = text('pattern');
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, i = j * 4, a = alphaAt(j); if (!a) continue; let e: number;
        if (pattern === 'diamond') { const u = Math.abs(fract((x + y * .62) / s) - .5), v = Math.abs(fract((x - y * .62) / s) - .5); e = (Math.max(u, v) - .5 * open - .02) * s; }
        else { const rowH = s * .866, row = Math.round(y / rowH), u = x / s - (row & 1) * .5, dx = (u - Math.round(u)) * s, dy = y - row * rowH; let q = Math.hypot(dx, dy); if (pattern === 'hex') q = Math.max(Math.abs(dx), Math.abs(dx) * .5 + Math.abs(dy) * .866); else { const other = (Math.round(y / rowH - Math.sign(-dy) * 0)); void other; } e = q - s * .5 * open; }
        const solid = Math.max(clamp(e + .5), clamp(edge - form.d[j] + .5)), rim = clamp(1 - Math.abs(e) / (1.1 * scale)) * .18; paint(i, data[i], data[i + 1], data[i + 2], 1 - rim, 0, a * solid);
      }
      return;
    }
    case 'fabric-emboss': {
      const form = measure(data, w, h, scale, 24), depth = n('depth') * scale, round = p('round'), strength = p('strength'), sign = text('mode') === 'raised' ? 1 : -1, z = surface(form, j => (1 - Math.exp(-form.d[j] / ((.7 + round * 4) * scale))) * depth, Math.max(1, Math.round(scale * (.6 + round * 1.6))));
      // No ink of its own: only light and shade are laid over whatever the garment already is.
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, i = j * 4, [gx, gy] = slopes(z, x, y); if (!z[j] && !gx && !gy) continue;
        const nn = Math.hypot(gx, gy, 1), light1 = ((-gx * lx - gy * ly) * sign + lz) / nn - lz, inside = sign < 0 ? clamp(form.d[j] / (2 * scale)) * .07 : 0, value = (light1 * 1.15 - inside) * strength; const v = value > 0 ? 255 : 0; out[i] = out[i + 1] = v; out[i + 2] = value > 0 ? 255 : 6; out[i + 3] = 255 * clamp(Math.abs(value) * (value > 0 ? .8 : 1.05), 0, .85);
      }
      if (sign > 0) castShadow(depth * .7, .4 * strength);
      return;
    }
    case 'burnout': {
      const form = measure(data, w, h, scale, 10, false), sheer = p('sheer'), s = n('size') * scale, edge = p('edge') * 6 * scale, uneven = p('patch');
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, i = j * 4, a = alphaAt(j); if (!a) continue;
        const u = fract(x / s + noise(x / (7 * scale), y / (7 * scale), seed) * .4) - .5, v = fract(y / s) - .5, net = Math.max(Math.exp(-((u * 5) ** 2)), Math.exp(-((v * 5) ** 2))), cloud = fbm(x / (30 * scale), y / (30 * scale), seed + 2) - .5, soft = edge ? smooth(form.d[j] / edge) : 1, cover = clamp((1 - sheer) + net * .34 * sheer + cloud * uneven * .5, .06, 1), rim = Math.exp(-((form.d[j] - 1.2 * scale) ** 2) / (2 * scale * scale)) * .22;
        paint(i, data[i], data[i + 1], data[i + 2], 1 - rim, 0, a * soft * clamp(cover + rim));
      }
      return;
    }
    case 'bleach': {
      const pale = col('color'), rust = col('color2'), spread = p('spread'), rough = p('rough'), splash = p('splash'), strength = p('strength'), mask = new Float32Array(size), reach = Math.max(1, Math.round((1.5 + spread * 7) * scale)); for (let j = 0; j < size; j++) mask[j] = alphaAt(j);
      if (splash > 0) { const inked: number[] = []; for (let j = 0; j < size; j += 7) if (mask[j] > .5) inked.push(j); const count = Math.round(splash * 60); if (inked.length) for (let k = 0; k < count; k++) { const from = inked[Math.floor(hash(k, 1, seed) * inked.length)], angle = hash(k, 2, seed) * TAU, far = (6 + hash(k, 3, seed) ** 2 * 26) * scale, x = from % w + Math.cos(angle) * far, y = Math.floor(from / w) + Math.sin(angle) * far, r = (.8 + hash(k, 4, seed) ** 3 * 5) * scale; for (let v = Math.max(0, Math.floor(y - r)); v <= Math.min(h - 1, y + r); v++) for (let u = Math.max(0, Math.floor(x - r)); u <= Math.min(w - 1, x + r); u++) if (Math.hypot(u - x, v - y) < r) mask[v * w + u] = 1; } }
      const soft = boxBlur(boxBlur(mask, w, h, reach), w, h, Math.max(1, reach >> 1)), form = measure(data, w, h, scale, 10, false);
      // Thin strokes would wash out completely: they keep enough bleach to stay readable.
      for (let j = 0; j < size; j++) if (form.d[j] > 0 && soft[j] < .72 && form.r[j] < reach) soft[j] = .72;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x; if (soft[j] < .02) continue; const wobble = (fbm(x / (7 * scale), y / (7 * scale), seed) - .5) * rough * .75 + (fbm(x / (2.2 * scale), y / (2.2 * scale), seed + 4) - .5) * rough * .3, v = soft[j] + wobble * (1 - Math.abs(soft[j] * 2 - 1) * .6) - (.5 - spread * .25), cover = smooth(v * 7 + .35); if (cover <= 0) continue;
        const core = smooth(v * 3.4 - .15), cloud = (fbm(x / (24 * scale), y / (24 * scale), seed + 8) - .5) * .5, rgb = mix(rust, pale, clamp(core + cloud * (1 - core * .5))), i = j * 4; out[i] = rgb[0]; out[i + 1] = rgb[1]; out[i + 2] = rgb[2]; out[i + 3] = 255 * cover * strength * (.62 + core * .38);
      }
      return;
    }
    case 'laser-etch': {
      const form = measure(data, w, h, scale, 10, false), tone = col('color'), strength = p('strength'), line = n('size') * scale, detail = p('detail'), burn = p('burnish'); let low = 255, high = 0;
      for (let j = 0; j < size; j++) if (data[j * 4 + 3] > 128) { const v = data[j * 4] * .3 + data[j * 4 + 1] * .59 + data[j * 4 + 2] * .11; if (v < low) low = v; if (v > high) high = v; }
      const flat = high - low < 24;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, i = j * 4, a = alphaAt(j); if (!a) continue;
        const v = flat ? 1 : ((data[i] * .3 + data[i + 1] * .59 + data[i + 2] * .11) - low) / (high - low), amount = 1 - detail + v * detail, scan = .84 + .16 * Math.cos(y / line * TAU), grain = .82 + noise(x / (1.1 * scale), y / (2.6 * scale), seed) * .3, singe = Math.exp(-form.d[j] / (1.5 * scale)) * burn; for (let k = 0; k < 3; k++) out[i + k] = tone[k] * (1 - singe * [.35, .55, .75][k]); out[i + 3] = 255 * clamp(a * amount * scan * grain * strength + singe * .3 * a);
      }
      return;
    }
    case 'colour-field': {
      const field = parseField(text('field')), box = inkBox(data, w, h), keep = p('keep'), rough = p('grain'), bw = Math.max(1, box.x1 - box.x0), bh = Math.max(1, box.y1 - box.y0), reach = Math.max(bw, bh);
      const spots = field.points.map(point => ({ x: box.x0 + point.x / 100 * bw, y: box.y0 + point.y / 100 * bh, r: Math.max(.5, point.size / 100 * reach), solid: 1 - clamp(point.softness / 100), alpha: clamp(point.opacity / 100), rgb: hex(point.colour) })), base = hex(field.base), mesh = activeMesh(field), sample = mesh && meshSampler(mesh, bw, bh);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, i = j * 4, a = alphaAt(j); if (!a) continue; let r = base[0], g = base[1], b = base[2];
        if (sample) [r, g, b] = sample((x + .5 - box.x0) / bw, (y + .5 - box.y0) / bh);
        else for (const spot of spots) { const d = Math.hypot(x - spot.x, y - spot.y) / spot.r; if (d >= 1) continue; const t = d <= spot.solid ? 0 : (d - spot.solid) / Math.max(1e-4, 1 - spot.solid), k = (1 - t * t * (3 - 2 * t)) * spot.alpha; r += (spot.rgb[0] - r) * k; g += (spot.rgb[1] - g) * k; b += (spot.rgb[2] - b) * k; }
        const shade = keep ? 1 + ((data[i] * .3 + data[i + 1] * .59 + data[i + 2] * .11) / 150 - 1) * keep : 1, speck = 1 + (hash(x, y, seed) - .5) * rough * .5;
        paint(i, r, g, b, shade * speck, 0, a);
      }
      return;
    }
    case 'tie-dye': {
      const box = inkBox(data, w, h), cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2, reach = Math.max(20 * scale, box.x1 - box.x0, box.y1 - box.y0) / 2, stops = [col('color1'), col('color2'), col('color3'), col('color4'), col('color1')], pattern = text('pattern'), size = .25 + p('size') * 1.5, white = p('white'), bleed = p('bleed');
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, a = alphaAt(j); if (!a) continue;
        const u = (x - cx) / reach, v = (y - cy) / reach, soft = (fbm(u * 5, v * 5, seed) - .5) * (.12 + bleed * .5), fine = (noise(u * 26, v * 26, seed + 4) - .5) * .09 * bleed, r = Math.hypot(u, v), angle = Math.atan2(v, u) / (Math.PI * 2) + .5;
        const t = pattern === 'burst' ? r / size * 1.6 + soft : pattern === 'stripe' ? (u * .35 + v) / size * 1.3 + soft * 1.4 + 4 : pattern === 'crumple' ? fbm(u / size * 2.2 + 8, v / size * 2.2, seed + 9) * 3.4 + soft : angle * 2 + r / size * 1.5 + soft, wheel = fract((t + fine) * .5), folds = pattern === 'spiral' ? fract(angle * 11 + r * 2.4 + soft * 2) : pattern === 'burst' ? fract(angle * 15 + soft * 2.4) : fract(t * 3.1 + soft * 2);
        const rgb = ramp(stops, wheel), pale = clamp((smooth((Math.abs(folds - .5) - .5 + .5 * white) * 5) * .75 + (fbm(u * 9, v * 9, seed + 2) - .52) * 1.1 * white) * (.5 + white * .5));
        paint(j * 4, rgb[0] + (250 - rgb[0]) * pale, rgb[1] + (247 - rgb[1]) * pale, rgb[2] + (240 - rgb[2]) * pale, .94 + noise(x / (1.6 * scale), y / (1.6 * scale), seed + 6) * .1, 0, a);
      }
      return;
    }
    case 'marble-ink': {
      const size = (14 + p('size') * 90) * scale, swirl = p('swirl') * 2.6, one = col('color1'), two = col('color2'), vein = col('color3'), veins = p('veins');
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, a = alphaAt(j); if (!a) continue; const u = x / size, v = y / size, qx = fbm(u, v, seed), qy = fbm(u + 5.2, v + 1.3, seed + 1), rx = fbm(u + swirl * qx + 1.7, v + swirl * qy + 9.2, seed + 2), f = fbm(u + swirl * rx, v + swirl * qx, seed + 3);
        const t = smooth((f - .3) * 2.6), rgb = mix(one, two, smooth((Math.sin((t * 2.2 + rx) * 6.2) * .5 + .5) * 1.2 - .1)), line = clamp(1 - Math.abs(fract(f * 5 + rx) - .5) * (30 - veins * 18)) * veins * 1.6, k = clamp(line);
        paint(j * 4, rgb[0] + (vein[0] - rgb[0]) * k, rgb[1] + (vein[1] - rgb[1]) * k, rgb[2] + (vein[2] - rgb[2]) * k, 1, k * .08, a);
      }
      return;
    }
    case 'camo': {
      const size = (8 + p('size') * 60) * scale, colours = [col('color1'), col('color2'), col('color3'), col('color4')], pattern = text('pattern'), cell = Math.max(1, size * .16);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, a = alphaAt(j); if (!a) continue; const px = pattern === 'pixel' ? Math.floor(x / cell) * cell : x, py = pattern === 'pixel' ? Math.floor(y / cell) * cell : y, u = px / size * (pattern === 'tiger' ? .42 : 1), v = py / size * (pattern === 'tiger' ? 2.1 : 1);
        let pick = 0; for (let k = 1; k < 4; k++) if (noise(u + k * 13.7, v + k * 7.1, seed + k) * .7 + noise(u * 2.3 + k * 3, v * 2.3, seed + k + 10) * .3 > (k === 3 ? .63 : .54)) pick = k;
        const rgb = colours[pick]; paint(j * 4, rgb[0], rgb[1], rgb[2], 1, 0, a);
      }
      return;
    }
    case 'watercolour': {
      const form = measure(data, w, h, scale, 16, false), size = (10 + p('size') * 60) * scale, edge = p('edge'), bloom = p('bloom'), thin = p('fade'), wobble = p('wobble');
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, i = j * 4, a = alphaAt(j); if (!a) continue;
        const d = form.d[j] / scale - (fbm(x / (7 * scale), y / (7 * scale), seed + 2) - .28) * wobble * 5; const soft = form.r[j] > 3 * scale ? clamp(d * scale + .5) : 1; if (!soft) continue;
        const wash = fbm(x / size, y / size, seed), ring = Math.abs(fbm(x / size * 1.4 + 6, y / size * 1.4, seed + 5) - .5), spread = clamp(1 - ring * 16) * bloom, rim = clamp(1 - Math.abs(d - 1) / 1.7) * edge, wet = clamp(.28 + (wash - .35) * 1.6 * bloom + rim * .8 + spread * .4 + .3), paper = (noise(x / (1.3 * scale), y / (1.3 * scale), seed + 8) - .5) * .16;
        const deep = clamp(wet + paper), pale = 1 - deep, rgb = [data[i], data[i + 1], data[i + 2]].map(v => v * (.72 + pale * .3) + (252 - v * (.72 + pale * .3)) * pale * .62) as RGB;
        paint(i, rgb[0], rgb[1], rgb[2], 1, 0, a * soft * clamp(1 - thin * (.3 + pale * .9)));
      }
      return;
    }
    case 'thick-paint': {
      const thick = n('size') * scale, raise = p('raise'), turn = n('direction') * Math.PI / 180, curve = p('swirl'), vary = p('vary'), gloss = p('gloss'), height = new Float32Array(size), tone = new Float32Array(size);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x; if (!data[j * 4 + 3]) continue; const angle = turn + (noise(x / (46 * scale), y / (46 * scale), seed) - .5) * curve * 4.4, ca = Math.cos(angle), sa = Math.sin(angle), along = x * ca + y * sa, over = -x * sa + y * ca;
        height[j] = noise(over / thick, along / (thick * 13), seed + 1) * .65 + noise(over / thick * 2.1, along / (thick * 9), seed + 2) * .35; tone[j] = noise(over / (thick * 2.6), along / (thick * 20), seed + 3);
      }
      const form = measure(data, w, h, scale, 6, false);
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const j = y * w + x, i = j * 4, a = alphaAt(j); if (!a) continue; const edge = clamp(form.d[j] / (2.4 * scale)), at = (k: number) => height[k] * clamp(form.d[k] / (2.4 * scale)), gx = (at(j + 1) - at(j - 1)) * thick / scale, gy = (at(j + w) - at(j - w)) * thick / scale, lit = -(gx * lx + gy * ly) * raise * 1.5, t = (tone[j] - .5) * vary;
        paint(i, clamp(data[i] + t * 90, 0, 255), clamp(data[i + 1] + t * 78, 0, 255), clamp(data[i + 2] + t * 70, 0, 255), .97 + clamp(lit, -.42, .4), clamp((lit - .16) * 1.6) * gloss * edge, a);
      }
      return;
    }
    case 'glow-ink': {
      const glows: Record<string, RGB> = { green: [170, 255, 150], blue: [120, 220, 255], pink: [255, 150, 215] }, tone = text('tone'), dark = text('show') === 'dark', bright = p('strength'), form = measure(data, w, h, scale, 14, false), reach = n('glow') * scale;
      for (let j = 0; j < size; j++) { const a = alphaAt(j); if (!a) continue; const i = j * 4, own: RGB = [data[i], data[i + 1], data[i + 2]], base = glows[tone] ?? own; if (!dark) { const pale = mix(base, [236, 240, 222], .72); paint(i, pale[0], pale[1], pale[2], .97, 0, a * .96); continue; } const core = clamp(form.d[j] / Math.max(1, Math.min(form.r[j], 6 * scale))), rgb = mix(base, WHITE, core * bright * .55); paint(i, rgb[0], rgb[1], rgb[2], .8 + bright * .25, 0, a); }
      if (dark && reach >= 1) { const mask = new Float32Array(size); for (let j = 0; j < size; j++) mask[j] = alphaAt(j); const near = boxBlur(boxBlur(mask, w, h, Math.max(1, Math.round(reach * .3))), w, h, Math.max(1, Math.round(reach * .3))), far = boxBlur(boxBlur(mask, w, h, Math.round(reach)), w, h, Math.round(reach)); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const j = y * w + x, g = (near[j] * .55 + far[j] * .6) * bright; if (g < .01) continue; const base = tone === 'ink' ? averageInk(data) : glows[tone]; behind(out, j * 4, base[0], base[1], base[2], g); } }
      return;
    }
  }
}
let averaged: { data: Uint8ClampedArray; ink: RGB } | undefined;
function averageInk(data: Uint8ClampedArray): RGB {
  if (averaged?.data === data) return averaged.ink;
  let r = 0, g = 0, b = 0, n = 0; for (let i = 0; i < data.length; i += 4 * 17) if (data[i + 3] > 128) { r += data[i]; g += data[i + 1]; b += data[i + 2]; n++; }
  averaged = { data, ink: n ? [r / n, g / n, b / n] : [255, 255, 255] }; return averaged.ink;
}
/** Where the artwork itself sits, so colours follow it and not the room round it. */
function inkBox(data: Uint8ClampedArray, w: number, h: number) {
  let x0 = w, y0 = h, x1 = 0, y1 = 0; const step = Math.max(1, Math.floor(Math.max(w, h) / 600));
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) if (data[(y * w + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 > x0 && y1 > y0 ? { x0, y0, x1, y1 } : { x0: 0, y0: 0, x1: w, y1: h };
}
