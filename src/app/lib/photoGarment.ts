/**
 * Cuts the garment out of an ordinary photo: a wall, shelf, hanger or floor behind it is painted one plain colour, so
 * none of it can be read as fabric or as a print. Runs on this device. Pictures on a plain background do not need it.
 */
const BINS = 16;
const bin = (r: number, g: number, b: number) => (r * BINS >> 8) * BINS * BINS + (g * BINS >> 8) * BINS + (b * BINS >> 8);

function components(on: (p: number) => boolean, w: number, h: number) {
  const label = new Int32Array(w * h).fill(-1), queue = new Int32Array(w * h);
  const found: { area: number; x0: number; y0: number; x1: number; y1: number; edge: boolean }[] = [];
  for (let start = 0; start < label.length; start++) {
    if (label[start] >= 0 || !on(start)) continue;
    const id = found.length, item = { area: 0, x0: w, y0: h, x1: 0, y1: 0, edge: false }; found.push(item);
    let head = 0, tail = 0; queue[tail++] = start; label[start] = id;
    while (head < tail) {
      const p = queue[head++], x = p % w, y = (p - x) / w;
      item.area++; if (x < item.x0) item.x0 = x; if (x > item.x1) item.x1 = x; if (y < item.y0) item.y0 = y; if (y > item.y1) item.y1 = y;
      if (!x || !y || x === w - 1 || y === h - 1) item.edge = true;
      for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < label.length && label[q] < 0 && on(q)) { label[q] = id; queue[tail++] = q; }
    }
  }
  return { label, found };
}

function blur(source: Float32Array, w: number, h: number, radius: number) {
  let from = source;
  for (const [step, run, lines, across] of [[1, w, h, w], [w, h, w, 1]]) {
    const to = new Float32Array(from.length);
    for (let line = 0; line < lines; line++) {
      const at = line * across; let sum = 0, n = 0;
      for (let i = 0; i < Math.min(radius, run); i++) { sum += from[at + i * step]; n++; }
      for (let i = 0; i < run; i++) {
        if (i + radius < run) { sum += from[at + (i + radius) * step]; n++; }
        if (i - radius - 1 >= 0) { sum -= from[at + (i - radius - 1) * step]; n--; }
        to[at + i * step] = sum / n;
      }
    }
    from = to;
  }
  return from;
}

/** 1 where the garment is, or null when it cannot be told from what is behind it. */
export function photoGarmentMask(px: Uint8ClampedArray, w: number, h: number): Uint8Array | null {
  const n = w * h, rim = Math.max(3, Math.round(Math.min(w, h) * .05));
  let behind = new Float32Array(BINS ** 3), garment = new Float32Array(BINS ** 3), mask: Uint8Array | null = null;
  // First guess: colours round the rim are the background, colours in the middle are the garment.
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, k = bin(px[i], px[i + 1], px[i + 2]);
    if (x < rim || y < rim || x >= w - rim || y >= h - rim) behind[k]++;
    else if (Math.abs(x / w - .5) < .2 && Math.abs(y / h - .5) < .25) garment[k]++;
  }
  for (let round = 0; round < 4; round++) {
    // A colour is judged with its neighbours, so a shade seen once still counts as its fabric.
    const spread = (counts: Float32Array) => { const out = new Float32Array(counts.length); let total = 0; for (let r = 0; r < BINS; r++) for (let g = 0; g < BINS; g++) for (let b = 0; b < BINS; b++) { const v = counts[r * BINS * BINS + g * BINS + b]; if (!v) continue; total += v; for (let dr = -1; dr <= 1; dr++) for (let dg = -1; dg <= 1; dg++) for (let db = -1; db <= 1; db++) { const R = r + dr, G = g + dg, B = b + db; if (R >= 0 && G >= 0 && B >= 0 && R < BINS && G < BINS && B < BINS) out[R * BINS * BINS + G * BINS + B] += v / (1 + Math.abs(dr) + Math.abs(dg) + Math.abs(db)); } } for (let k = 0; k < out.length; k++) out[k] = out[k] / Math.max(1, total); return out; };
    const a = spread(garment), z = spread(behind), score = new Float32Array(n);
    for (let p = 0; p < n; p++) { const k = bin(px[p * 4], px[p * 4 + 1], px[p * 4 + 2]); score[p] = Math.max(-3, Math.min(3, Math.log((a[k] + 1e-4) / (z[k] + 1e-4)))); }
    const smooth = blur(score, w, h, Math.max(1, Math.round(Math.max(w, h) / 400)));
    const { label, found } = components(p => smooth[p] > 0, w, h);
    const main = found.reduce((best, item, i) => item.area > (found[best]?.area ?? 0) ? i : best, -1);
    if (main < 0) return null;
    mask = new Uint8Array(n); for (let p = 0; p < n; p++) if (label[p] === main) mask[p] = 1;
    garment = new Float32Array(BINS ** 3); behind = new Float32Array(BINS ** 3);
    for (let p = 0; p < n; p++) { const k = bin(px[p * 4], px[p * 4 + 1], px[p * 4 + 2]); (mask[p] ? garment : behind)[k]++; }
  }
  if (!mask) return null;
  let area = 0, x0 = w, y0 = h, x1 = 0, y1 = 0, rimHit = 0;
  for (let p = 0; p < n; p++) if (mask[p]) { const x = p % w, y = (p - x) / w; area++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); if (!x || !y || x === w - 1 || y === h - 1) rimHit++; }
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  // Not a garment standing apart from its surroundings: leave the photo alone rather than cut it wrongly.
  if (area < n * .08 || area > n * .92 || bw < w * .25 || bh < h * .25 || rimHit > (w + h) * 2 * .3) return null;
  // Closed gaps: lettering and prints on the body belong to the garment; the wall seen under an arm or inside the neck does not.
  const cut = mask, gaps = components(p => !cut[p], w, h);
  const keep = gaps.found.map(gap => { if (gap.edge) return false; if (gap.area < area * .0004) return true; const cx = ((gap.x0 + gap.x1) / 2 - x0) / bw, cy = ((gap.y0 + gap.y1) / 2 - y0) / bh; return gap.area < area * .35 && Math.abs(cx - .5) < .22 && cy > .2 && cy < .85; });
  for (let p = 0; p < n; p++) if (!mask[p] && keep[gaps.label[p]]) mask[p] = 1;
  return mask;
}

/** The photo with everything but the garment painted in a colour the garment does not have, or null. */
export function isolateGarment(image: CanvasImageSource & { width: number; height: number }): HTMLCanvasElement | null {
  const scale = Math.min(1, 640 / Math.max(image.width, image.height)), w = Math.max(8, Math.round(image.width * scale)), h = Math.max(8, Math.round(image.height * scale));
  const make = (width: number, height: number) => { const c = document.createElement('canvas'); c.width = width; c.height = height; return c; };
  const small = make(w, h), ctx = small.getContext('2d', { willReadFrequently: true })!; ctx.drawImage(image, 0, 0, w, h);
  const px = ctx.getImageData(0, 0, w, h).data, mask = photoGarmentMask(px, w, h); if (!mask) return null;
  const plain = [[255, 255, 255], [0, 255, 0], [0, 0, 255], [255, 0, 255], [0, 255, 255]].map(colour => {
    let near = 0, count = 0;
    for (let p = 0; p < mask.length; p += 3) if (mask[p]) { count++; if (Math.hypot(px[p * 4] - colour[0], px[p * 4 + 1] - colour[1], px[p * 4 + 2] - colour[2]) < 110) near++; }
    return { colour, near: near / Math.max(1, count) };
  }).sort((a, b) => a.near - b.near)[0].colour;
  const page = make(image.width, image.height), paint = page.getContext('2d', { willReadFrequently: true })!; paint.drawImage(image, 0, 0, page.width, page.height);
  const data = paint.getImageData(0, 0, page.width, page.height);
  for (let y = 0; y < page.height; y++) { const sy = Math.min(h - 1, Math.floor(y / page.height * h)); for (let x = 0; x < page.width; x++) { if (mask[sy * w + Math.min(w - 1, Math.floor(x / page.width * w))]) continue; const i = (y * page.width + x) * 4; data.data[i] = plain[0]; data.data[i + 1] = plain[1]; data.data[i + 2] = plain[2]; data.data[i + 3] = 255; } }
  paint.putImageData(data, 0, 0);
  return page;
}
