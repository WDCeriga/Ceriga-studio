/**
 * Graphic looks for pictures: line engraving, stipple, contour lines, slice and stretch, and paper cut-outs.
 * Pure RGBA in, RGBA out. Distances are reference px (600 on the longest edge), so previews match the full-size result.
 */
type RGB = [number, number, number];
export type ProLookId = 'engraving' | 'stipple' | 'contour-lines' | 'slice-stretch' | 'paper-cut';
export const PRO_LOOKS: readonly string[] = ['engraving', 'stipple', 'contour-lines', 'slice-stretch', 'paper-cut'];
export type ProLookValues = { n: (key: string) => number; text: (key: string) => string; rgb: (key: string) => RGB; seed: number };

const clamp = (v: number, lo = 0, hi = 1) => v < lo ? lo : v > hi ? hi : v;
const hash = (x: number, y: number, seed: number) => {
  let n = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ (seed | 0);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
};
/** Smooth value noise, 0–1. */
const cloud = (x: number, y: number, size: number, seed: number) => {
  const gx = x / size, gy = y / size, ix = Math.floor(gx), iy = Math.floor(gy);
  let fx = gx - ix, fy = gy - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  return (hash(ix, iy, seed) * (1 - fx) + hash(ix + 1, iy, seed) * fx) * (1 - fy) + (hash(ix, iy + 1, seed) * (1 - fx) + hash(ix + 1, iy + 1, seed) * fx) * fy;
};
/** Box blur of one channel, run in place. */
function blurChannel(field: Float32Array, w: number, h: number, radius: number, passes = 2) {
  const r = Math.max(0, Math.round(radius));
  if (!r) return field;
  const line = new Float32Array(Math.max(w, h));
  const run = (start: number, step: number, count: number) => {
    let sum = 0;
    for (let k = -r; k <= r; k++) sum += field[start + clamp(k, 0, count - 1) * step];
    for (let k = 0; k < count; k++) { line[k] = sum / (2 * r + 1); sum += field[start + Math.min(count - 1, k + r + 1) * step] - field[start + Math.max(0, k - r) * step]; }
    for (let k = 0; k < count; k++) field[start + k * step] = line[k];
  };
  for (let pass = 0; pass < passes; pass++) {
    for (let y = 0; y < h; y++) run(y * w, 1, w);
    for (let x = 0; x < w; x++) run(x, w, h);
  }
  return field;
}
/** Brightness 0–1. Empty areas read as bare paper. */
function toneField(data: Uint8ClampedArray, w: number, h: number, contrast: number) {
  const tone = new Float32Array(w * h), gain = 1 + contrast / 40;
  for (let j = 0, i = 0; j < tone.length; j++, i += 4) {
    const light = (data[i] * .2126 + data[i + 1] * .7152 + data[i + 2] * .0722) / 255, a = data[i + 3] / 255;
    tone[j] = clamp((light - .5) * gain + .5) * a + 1 - a;
  }
  return tone;
}
/** Distance (px) to the nearest pixel where the mask is `target`. The outside of the picture counts as empty. */
function distanceTo(mask: Uint8Array, w: number, h: number, target: 0 | 1) {
  const d = new Float32Array(w * h), far = 1e6;
  const get = (x: number, y: number) => x < 0 || y < 0 || x >= w || y >= h ? target ? far : 0 : d[y * w + x];
  for (let j = 0; j < d.length; j++) d[j] = mask[j] === target ? 0 : far;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const j = y * w + x; if (d[j]) d[j] = Math.min(d[j], get(x - 1, y) + 1, get(x, y - 1) + 1, get(x - 1, y - 1) + Math.SQRT2, get(x + 1, y - 1) + Math.SQRT2); }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const j = y * w + x; if (d[j]) d[j] = Math.min(d[j], get(x + 1, y) + 1, get(x, y + 1) + 1, get(x + 1, y + 1) + Math.SQRT2, get(x - 1, y + 1) + Math.SQRT2); }
  return d;
}

/** Full strength. The caller blends the result with the picture. */
export function applyProLook(id: ProLookId, data: Uint8ClampedArray, w: number, h: number, { n, text, rgb, seed }: ProLookValues): Uint8ClampedArray {
  const out = new Uint8ClampedArray(data), scale = Math.max(w, h) / 600;
  if (id === 'slice-stretch') return sliceStretch(data, out, w, h, scale, n, text('pattern'), seed);
  if (id === 'paper-cut') return paperCut(data, out, w, h, scale, n, rgb('highlightColor'), seed);

  const ink = rgb('shadowColor'), paper = rgb('highlightColor'), tone = toneField(data, w, h, n('contrast'));
  const print = (j: number, cover: number) => { const i = j * 4; for (let c = 0; c < 3; c++) out[i + c] = paper[c] + (ink[c] - paper[c]) * cover; };

  if (id === 'engraving') {
    const spacing = n('spacing'), pattern = text('pattern'), angle = n('angle') * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle), weight = 2 ** ((n('amount') / 100 - .5) * 2);
    const cx = n('centerX') / 100 * w / scale, cy = n('centerY') / 100 * h / scale, relief = n('detail') / 100 * 26;
    // The lines bend over a soft copy of the picture, so they wrap round the form instead of lying flat on it.
    const form = relief ? blurChannel(tone.slice(), w, h, 9 * scale) : undefined;
    blurChannel(tone, w, h, Math.max(scale * .5, spacing * scale * .16), 1);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const j = y * w + x;
      if (!data[j * 4 + 3]) continue;
      const rx = (x + .5) / scale, ry = (y + .5) / scale, u = rx * cos + ry * sin, v = -rx * sin + ry * cos;
      const across = (pattern === 'rings' ? Math.hypot(rx - cx, ry - cy) : pattern === 'waves' ? v + Math.sin(u / 26) * 9 + Math.sin(u / 61 + 1.7) * 7 : v) + (form ? (form[j] - .5) * relief : 0);
      const fromLine = Math.abs(across / spacing - Math.round(across / spacing)) * spacing, dark = clamp((1 - tone[j]) * weight);
      print(j, dark < .03 ? 0 : clamp((dark * spacing * .5 - fromLine) * scale + .5));
    }
    return out;
  }
  if (id === 'stipple') {
    const spacing = n('spacing'), radius = n('dotSize') / 2, weight = 2 ** ((n('amount') / 100 - .5) * 3), cover = new Float32Array(w * h);
    // Draw each dot once: far quicker than asking every pixel which dots are near it.
    for (let gy = 0; gy * spacing * scale < h; gy++) for (let gx = 0; gx * spacing * scale < w; gx++) {
      const x = (gx + hash(gx, gy, seed)) * spacing * scale, y = (gy + hash(gx, gy, seed + 13)) * spacing * scale, sx = Math.floor(x), sy = Math.floor(y);
      if (sx >= w || sy >= h) continue;
      const dark = clamp((1 - tone[sy * w + sx]) * weight);
      if (hash(gx, gy, seed + 29) >= dark) continue;
      const r = Math.max(.6, radius * (.65 + hash(gx, gy, seed + 31) * .6 + (dark > .9 ? .5 : 0)) * scale);
      for (let py = Math.max(0, Math.floor(y - r - 1)); py <= Math.min(h - 1, y + r + 1); py++) for (let px = Math.max(0, Math.floor(x - r - 1)); px <= Math.min(w - 1, x + r + 1); px++)
        cover[py * w + px] = Math.max(cover[py * w + px], clamp(r + .5 - Math.hypot(px + .5 - x, py + .5 - y)));
    }
    for (let j = 0; j < cover.length; j++) if (data[j * 4 + 3]) print(j, cover[j]);
    return out;
  }
  // Contour lines: like the height lines on a map, drawn through equal brightness.
  const levels = n('colors'), width = n('lineWidth'), dark = n('threshold') / 100;
  const fine = dark ? tone.slice() : undefined;
  blurChannel(tone, w, h, n('softness') * scale);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const j = y * w + x;
    if (!data[j * 4 + 3]) continue;
    const left = tone[y * w + Math.max(0, x - 1)], right = tone[y * w + Math.min(w - 1, x + 1)], up = tone[Math.max(0, y - 1) * w + x], down = tone[Math.min(h - 1, y + 1) * w + x];
    const slope = Math.hypot(right - left, down - up) / 2 * levels, level = tone[j] * levels, near = Math.abs(level - .5 - Math.round(level - .5));
    // Flat areas have no line to draw; without this they would fill in.
    const line = slope < .004 / scale ? 0 : clamp(width * scale / 2 - near / slope + .5) * clamp(slope * scale / .012);
    print(j, Math.max(line, fine ? clamp((dark * .5 - fine[j]) * 14 + .5) * (dark > 0 ? 1 : 0) : 0));
  }
  return out;
}

function sliceStretch(data: Uint8ClampedArray, out: Uint8ClampedArray, w: number, h: number, scale: number, n: ProLookValues['n'], pattern: string, seed: number) {
  const size = n('spacing'), amount = n('amount') / 100, angle = n('angle') * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
  let mass = 0, middle = 0;
  for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) { const a = data[(y * w + x) * 4 + 3]; mass += a; middle += a * (x * cos + y * sin) / scale; }
  const reach = Math.max(0, w * cos) / scale + Math.max(0, h * sin) / scale;
  const centre = mass ? middle / mass : 0, pick = new Float32Array(4);
  const sample = (x: number, y: number) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0; pick.fill(0);
    for (let k = 0; k < 4; k++) {
      const px = x0 + (k & 1), py = y0 + (k >> 1);
      if (px < 0 || py < 0 || px >= w || py >= h) continue;
      const i = (py * w + px) * 4, weight = (k & 1 ? fx : 1 - fx) * (k >> 1 ? fy : 1 - fy) * data[i + 3];
      pick[0] += data[i] * weight; pick[1] += data[i + 1] * weight; pick[2] += data[i + 2] * weight; pick[3] += weight;
    }
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const rx = x / scale, ry = y / scale, u = rx * cos + ry * sin, v = -rx * sin + ry * cos;
    let from = u;
    if (pattern === 'liquid') from = u + Math.sin(v / size + Math.sin(v / (size * 2.7) + seed) * 1.8 + cloud(rx, ry, size * 4, seed) * 3) * amount * 46;
    else {
      // Uneven bands look cut by hand; equal ones look like a screen fault.
      const uneven = v + (cloud(0, v, size * 3, seed + 5) - .5) * size * 1.6, band = Math.floor(uneven / size), move = hash(band, 71, seed);
      if (pattern === 'stretch') { const start = centre + (hash(band, 17, seed) - .5) * 90; if (move > .3 && u > start) from = start + (u - start) * (1 - amount * (.55 + hash(band, 23, seed) * .43));
        // Streaks stop at different lengths, so they never look chopped off by the picture's edge.
        if (u > start && u > reach - 4 - hash(band, 31, seed) * 110 * amount && from < u - 1) from = 1e5; }
      else if (move > .28) from = u - (hash(band, 29, seed) - .5) * amount * 260;
    }
    const i = (y * w + x) * 4;
    sample((from * cos - v * sin) * scale, (from * sin + v * cos) * scale);
    if (pick[3] > 0) { out[i] = pick[0] / pick[3]; out[i + 1] = pick[1] / pick[3]; out[i + 2] = pick[2] / pick[3]; }
    out[i + 3] = pick[3];
  }
  return out;
}

function paperCut(data: Uint8ClampedArray, out: Uint8ClampedArray, w: number, h: number, scale: number, n: ProLookValues['n'], paper: RGB, seed: number) {
  const border = n('edgeShift') * scale, rough = n('detail') / 100, shadow = n('amount') / 100 * .55, mask = new Uint8Array(w * h);
  let empty = 0;
  for (let j = 0; j < mask.length; j++) { mask[j] = data[j * 4 + 3] > 127 ? 1 : 0; empty += 1 - mask[j]; }
  // A full rectangular photo has no room outside it, so its paper edge is cut into the picture instead.
  const solid = empty < mask.length * .004, drop = Math.round(n('separation') * scale), away = distanceTo(mask, w, h, solid ? 0 : 1), sheet = new Float32Array(w * h);
  const torn = (x: number, y: number) => ((cloud(x / scale, y / scale, 30, seed) - .5) * 1.5 + (cloud(x / scale, y / scale, 5, seed + 3) - .5) * .7) * rough * (6 * scale + border);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const j = y * w + x; sheet[j] = solid ? clamp(away[j] - drop - 1 - (torn(x, y) + rough * (3 * scale + border * .5))) : clamp(border + torn(x, y) * (border ? 1 : 0) + .5 - away[j]); }
  const soft = shadow && drop ? blurChannel(sheet.slice(), w, h, drop * .55) : undefined;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const j = y * w + x, i = j * 4, a = data[i + 3] / 255;
    const top = solid ? clamp(away[j] - drop - border - torn(x, y) * .6 - rough * 3 * scale) * a : a, under = Math.max(sheet[j], solid ? 0 : a);
    const cast = soft && y >= drop && x >= drop / 2 ? soft[(y - drop) * w + x - Math.round(drop / 2)] * shadow : 0, total = under + cast * (1 - under);
    for (let c = 0; c < 3; c++) out[i + c] = total ? ((data[i + c] * top + paper[c] * (1 - top)) * under + 16 * cast * (1 - under)) / total : data[i + c];
    out[i + 3] = total * 255;
  }
  return out;
}
