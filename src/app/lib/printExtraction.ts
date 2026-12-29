import { sameFabricColour } from './designSource';
import { cutArtwork, readPhotoArtwork, type ArtworkBox, type ContrastThread } from './photoArtwork';
/**
 * Finds the prints on an uploaded garment image and cuts each one out as a
 * transparent PNG at the image's own resolution. Runs on this device: no API call.
 *
 * 1. The background is flood-filled in from the image edges; what is left is the garment.
 * 2. The garment's main fabric colours are found with a small k-means.
 * 3. Pixels far from every fabric colour are print candidates. A small opening
 *    drops seam lines and shading, a larger closing joins letters into one print.
 * 4. Each large enough blob is cropped from the full image, with fabric made transparent.
 */

export interface ExtractedPrint {
  id: string;
  dataUrl: string;
  /** Pixel size of the PNG. */
  width: number;
  height: number;
  /** Where the print sits, as fractions of the source image. */
  box: { x: number; y: number; width: number; height: number };
  /** The garment's extent in the same fractions, for mapping onto the drawing. */
  garment: { x: number; y: number; width: number; height: number };
  /** Share of the garment the print covers, 0–1. */
  coverage: number;
}

type RGB = [number, number, number];

const ANALYSIS_SIZE = 640;

async function loadImage(source: string | Blob): Promise<HTMLImageElement> {
  const url = typeof source === 'string' ? source : URL.createObjectURL(source);
  try {
    const image = new Image();
    image.decoding = 'async';
    image.src = url;
    await image.decode();
    return image;
  } finally {
    if (typeof source !== 'string') setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

function canvasOf(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas is not available.');
  return { canvas, context };
}

/** Perceptual-ish distance: lightness counts half, so shading on the fabric is not a print. */
function distance(r: number, g: number, b: number, c: RGB) {
  const dr = r - c[0], dg = g - c[1], db = b - c[2];
  const light = (dr * .299 + dg * .587 + db * .114);
  const chroma = Math.hypot(dr - light, dg - light, db - light);
  return Math.hypot(light * .5, chroma * 1.15);
}

function backgroundMask(data: Uint8ClampedArray, width: number, height: number) {
  const border: RGB[] = [];
  for (let x = 0; x < width; x += 2) { for (const y of [0, height - 1]) { const i = (y * width + x) * 4; border.push([data[i], data[i + 1], data[i + 2]]); } }
  for (let y = 0; y < height; y += 2) { for (const x of [0, width - 1]) { const i = (y * width + x) * 4; border.push([data[i], data[i + 1], data[i + 2]]); } }
  const median = (channel: number) => border.map(c => c[channel]).sort((a, b) => a - b)[border.length >> 1];
  const bg: RGB = [median(0), median(1), median(2)];
  const mask = new Uint8Array(width * height);
  const stack: number[] = [];
  const push = (p: number) => { if (mask[p]) return; const i = p * 4; if (data[i + 3] < 20 || distance(data[i], data[i + 1], data[i + 2], bg) < 26) { mask[p] = 1; stack.push(p); } };
  for (let x = 0; x < width; x++) { push(x); push((height - 1) * width + x); }
  for (let y = 0; y < height; y++) { push(y * width); push(y * width + width - 1); }
  while (stack.length) {
    const p = stack.pop()!, x = p % width, y = (p / width) | 0;
    if (x > 0) push(p - 1); if (x < width - 1) push(p + 1); if (y > 0) push(p - width); if (y < height - 1) push(p + width);
  }
  return mask;
}

function erode(mask: Uint8Array, width: number, height: number, radius: number) {
  let current = mask;
  for (let step = 0; step < radius; step++) {
    const next = new Uint8Array(current.length);
    for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      next[p] = current[p] && current[p - 1] && current[p + 1] && current[p - width] && current[p + width] ? 1 : 0;
    }
    current = next;
  }
  return current;
}

function dilate(mask: Uint8Array, width: number, height: number, radius: number) {
  let current = mask;
  for (let step = 0; step < radius; step++) {
    const next = new Uint8Array(current);
    for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      if (!current[p] && (current[p - 1] || current[p + 1] || current[p - width] || current[p + width])) next[p] = 1;
    }
    current = next;
  }
  return current;
}

/** k-means on garment pixels; clusters holding a fair share of the garment are fabric. */
function fabricColours(data: Uint8ClampedArray, garment: Uint8Array): { fabric: RGB[]; main?: RGB } {
  const samples: RGB[] = [];
  for (let p = 0; p < garment.length; p += 3) if (garment[p]) samples.push([data[p * 4], data[p * 4 + 1], data[p * 4 + 2]]);
  if (!samples.length) return { fabric: [] };
  const k = Math.min(6, samples.length);
  let centres: RGB[] = Array.from({ length: k }, (_, i) => [...samples[Math.floor((i + .5) * samples.length / k)]] as RGB);
  let counts = new Array(k).fill(0);
  for (let round = 0; round < 10; round++) {
    const sums = centres.map(() => [0, 0, 0]); counts = new Array(k).fill(0);
    for (const s of samples) {
      let best = 0, bestDistance = Infinity;
      centres.forEach((c, i) => { const d = distance(s[0], s[1], s[2], c); if (d < bestDistance) { bestDistance = d; best = i; } });
      sums[best][0] += s[0]; sums[best][1] += s[1]; sums[best][2] += s[2]; counts[best]++;
    }
    centres = centres.map((c, i) => counts[i] ? [sums[i][0] / counts[i], sums[i][1] / counts[i], sums[i][2] / counts[i]] as RGB : c);
  }
  // Largest first, so the first colour is the garment's main fabric.
  const ranked = centres.map((colour, i) => ({ colour, share: counts[i] / samples.length })).sort((a, b) => b.share - a.share);
  const fabric = ranked.filter(item => item.share >= .12).map(item => item.colour);
  return { fabric: fabric.length ? fabric : [ranked[0].colour], main: mainFabric(ranked) };
}

const hexOf = (colour: RGB) => '#' + colour.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
/**
 * The garment's colour. A flat mockup is mostly one colour, so that is it. A photo of folded or knitted fabric
 * splits into many shades of one colour: take a well-lit shade of that fabric, not whichever shadow covers most.
 */
function mainFabric(ranked: { colour: RGB; share: number }[]): RGB {
  const [top] = ranked;
  if (top.share >= .5) return top.colour;
  const light = (c: RGB) => c[0] * .299 + c[1] * .587 + c[2] * .114;
  const shades = ranked.filter(item => item.share > 0 && sameFabricColour(hexOf(item.colour), hexOf(top.colour))).sort((a, b) => light(a.colour) - light(b.colour));
  const total = shades.reduce((sum, item) => sum + item.share, 0);
  let covered = 0;
  for (const item of shades) { covered += item.share; if (covered >= total * .65) return item.colour; }
  return top.colour;
}

function nearestFabric(r: number, g: number, b: number, fabric: RGB[]) {
  let best = Infinity;
  for (const c of fabric) best = Math.min(best, distance(r, g, b, c));
  return best;
}

const THRESHOLD = 42;

/** Clears stray bits (line ends, zip teeth) much smaller than the print's own shapes. */
function removeSpecks(px: Uint8ClampedArray, width: number, height: number) {
  const seen = new Uint8Array(width * height), pieces: number[][] = [];
  let total = 0;
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || px[start * 4 + 3] < 96) continue;
    const piece: number[] = [], stack = [start]; seen[start] = 1;
    while (stack.length) {
      const p = stack.pop()!, x = p % width, y = (p / width) | 0; piece.push(p);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const q = ny * width + nx; if (!seen[q] && px[q * 4 + 3] >= 96) { seen[q] = 1; stack.push(q); }
      }
    }
    pieces.push(piece); total += piece.length;
  }
  const largest = Math.max(0, ...pieces.map(piece => piece.length));
  for (const piece of pieces) if (piece.length < Math.max(6, total * .006, largest * .04)) for (const p of piece) {
    px[p * 4 + 3] = 0;
    // Its soft edge goes too.
    const x = p % width, y = (p / width) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < width && ny < height && px[(ny * width + nx) * 4 + 3] < 96) px[(ny * width + nx) * 4 + 3] = 0; }
  }
}

/**
 * Prints on a garment in an ordinary photo. Folds, ribs and frayed seams are as far from the fabric's colour as real
 * artwork is, so the flat-drawing rules invent prints. Here a print is a row of marks that stand out sharply from the
 * cloth right around them: lettering and logos. Anything less certain is left for the customer to add.
 */
function photoPrints(image: HTMLImageElement, garmentSmall: Uint8Array, sw: number, sh: number, garmentBox: ExtractedPrint['garment'], maxPrints: number): ExtractedPrint[] {
  const scale = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight)), w = Math.round(image.naturalWidth * scale), h = Math.round(image.naturalHeight * scale);
  const { context } = canvasOf(w, h); context.drawImage(image, 0, 0, w, h);
  const { data } = context.getImageData(0, 0, w, h), light = new Float32Array(w * h), on = new Uint8Array(w * h);
  const inner = erode(garmentSmall, sw, sh, 5);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = y * w + x; light[p] = data[p * 4] * .299 + data[p * 4 + 1] * .587 + data[p * 4 + 2] * .114; on[p] = inner[Math.min(sh - 1, Math.floor(y * sh / h)) * sw + Math.min(sw - 1, Math.floor(x * sw / w))]; }
  // The cloth's own lightness round each spot, from the garment only.
  const total = new Float64Array((w + 1) * (h + 1)), count = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let a = 0, b = 0; for (let x = 0; x < w; x++) { const p = y * w + x; if (on[p]) { a += light[p]; b++; } const q = (y + 1) * (w + 1) + x + 1; total[q] = total[q - w - 1] + a; count[q] = count[q - w - 1] + b; } }
  const radius = Math.max(8, Math.round(garmentBox.width * w * .03)), mark = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x; if (!on[p]) continue;
    const x0 = Math.max(0, x - radius), x1 = Math.min(w, x + radius + 1), y0 = Math.max(0, y - radius), y1 = Math.min(h, y + radius + 1);
    const box = (m: Float64Array) => m[y1 * (w + 1) + x1] - m[y0 * (w + 1) + x1] - m[y1 * (w + 1) + x0] + m[y0 * (w + 1) + x0];
    const round = box(total) / Math.max(1, box(count)), away = light[p] - round;
    if (away < -Math.max(26, round * .38) || away > Math.max(60, round * .55)) mark[p] = 1;
  }
  const garmentWidth = garmentBox.width * w;
  const pieces: { x0: number; y0: number; x1: number; y1: number; pixels: number[] }[] = [], seen = new Uint8Array(w * h);
  for (let start = 0; start < mark.length; start++) {
    if (!mark[start] || seen[start]) continue;
    const piece = { x0: w, y0: h, x1: 0, y1: 0, pixels: [start] }; seen[start] = 1;
    for (let head = 0; head < piece.pixels.length; head++) { const p = piece.pixels[head], x = p % w, y = (p - x) / w; piece.x0 = Math.min(piece.x0, x); piece.x1 = Math.max(piece.x1, x); piece.y0 = Math.min(piece.y0, y); piece.y1 = Math.max(piece.y1, y); for (const q of [p - 1, p + 1, p - w, p + w, p - w - 1, p - w + 1, p + w - 1, p + w + 1]) if (q >= 0 && q < mark.length && Math.abs(q % w - x) < 2 && mark[q] && !seen[q]) { seen[q] = 1; piece.pixels.push(q); } }
    pieces.push(piece);
  }
  // A shadow between ribs or in a fold keeps the strength of the cloth's own colour. Dark ink is much duller.
  const shadow = (item: (typeof pieces)[number]) => {
    const pad = Math.max(6, Math.round((item.y1 - item.y0 + 1) * .4)), cloth: number[][] = [];
    for (let y = Math.max(0, item.y0 - pad); y <= Math.min(h - 1, item.y1 + pad); y += 2) for (let x = Math.max(0, item.x0 - pad); x <= Math.min(w - 1, item.x1 + pad); x += 2) { const p = y * w + x; if (on[p] && !mark[p]) cloth.push([data[p * 4], data[p * 4 + 1], data[p * 4 + 2]]); }
    const dark = [...item.pixels].sort((a, b) => light[a] - light[b]).slice(0, Math.ceil(item.pixels.length / 2)).map(p => [data[p * 4], data[p * 4 + 1], data[p * 4 + 2]]);
    const mid = (values: number[][]) => [0, 1, 2].map(k => values.map(v => v[k]).sort((a, b) => a - b)[values.length >> 1] ?? 0);
    const a = mid(dark), b = mid(cloth), tone = (v: number[]) => v[0] * .299 + v[1] * .587 + v[2] * .114, colour = (v: number[]) => Math.max(...v) - Math.min(...v);
    return tone(a) < tone(b) && colour(b) > 30 && colour(a) > colour(b) * .74;
  };
  // Letter-sized marks: solid enough, not a long thin seam, fold or rib.
  const letters = pieces.filter(item => { const pw = item.x1 - item.x0 + 1, ph = item.y1 - item.y0 + 1; return ph > garmentWidth * .012 && ph < garmentWidth * .25 && pw < garmentWidth * .5 && pw / ph < 8 && ph / pw < 3 && item.pixels.length > pw * ph * .22 && item.pixels.length > 14 && !shadow(item); });
  const rows: (typeof letters)[] = [];
  for (const letter of [...letters].sort((a, b) => a.x0 - b.x0)) {
    const height = letter.y1 - letter.y0 + 1, middle = (letter.y0 + letter.y1) / 2;
    const row = rows.find(items => { const last = items[items.length - 1], lh = last.y1 - last.y0 + 1; return letter.x0 - last.x1 < Math.max(height, lh) * 1.3 && Math.abs(middle - (last.y0 + last.y1) / 2) < Math.max(height, lh) * .55 && Math.max(height, lh) / Math.min(height, lh) < 2.2; });
    if (row) row.push(letter); else rows.push([letter]);
  }
  const words = rows.filter(items => items.length >= 3).sort((a, b) => b.reduce((n, i) => n + i.pixels.length, 0) - a.reduce((n, i) => n + i.pixels.length, 0));
  const prints: ExtractedPrint[] = [];
  let garmentArea = 0; for (const value of garmentSmall) garmentArea += value; garmentArea *= w * h / (sw * sh);
  for (const word of words.slice(0, maxPrints)) {
    const x0 = Math.min(...word.map(i => i.x0)), x1 = Math.max(...word.map(i => i.x1)), y0 = Math.min(...word.map(i => i.y0)), y1 = Math.max(...word.map(i => i.y1)), tall = y1 - y0 + 1;
    // Small marks belonging to it (a ®, a date under it) come along; the seams and folds beside it do not.
    const own = pieces.filter(item => word.includes(item) || item.pixels.length > 5 && item.x0 >= x0 - tall * .5 && item.x1 <= x1 + tall * .6 && item.y0 >= y0 - tall * .4 && item.y1 <= y1 + tall * .7 && item.y1 - item.y0 < tall && item.x1 - item.x0 < tall * 1.5 && !shadow(item));
    const pad = 3, bx = Math.max(0, Math.min(...own.map(i => i.x0)) - pad), by = Math.max(0, Math.min(...own.map(i => i.y0)) - pad), bw = Math.min(w, Math.max(...own.map(i => i.x1)) + pad + 1) - bx, bh = Math.min(h, Math.max(...own.map(i => i.y1)) + pad + 1) - by;
    const keep = new Uint8Array(w * h); for (const item of own) for (const p of item.pixels) keep[p] = 1;
    const near = dilate(keep, w, h, 1), out = canvasOf(Math.round(bw / scale), Math.round(bh / scale));
    out.context.drawImage(image, bx / scale, by / scale, bw / scale, bh / scale, 0, 0, out.canvas.width, out.canvas.height);
    const pixels = out.context.getImageData(0, 0, out.canvas.width, out.canvas.height), inks: number[][] = [], cloth: number[][] = [];
    const smallAt = (x: number, y: number) => Math.min(h - 1, by + Math.floor(y * scale)) * w + Math.min(w - 1, bx + Math.floor(x * scale));
    for (let y = 0; y < out.canvas.height; y++) for (let x = 0; x < out.canvas.width; x++) { const i = (y * out.canvas.width + x) * 4, at = smallAt(x, y); (keep[at] ? inks : near[at] ? [] : cloth).push([pixels.data[i], pixels.data[i + 1], pixels.data[i + 2]]); }
    const middle = (values: number[][], k: number) => values.map(v => v[k]).sort((a, b) => a - b)[values.length >> 1] ?? 0;
    const fabric = [0, 1, 2].map(k => middle(cloth, k)), ink = [0, 1, 2].map(k => middle(inks, k)), axis = ink.map((v, k) => v - fabric[k]), length = Math.max(1, axis.reduce((n, v) => n + v * v, 0));
    for (let y = 0; y < out.canvas.height; y++) for (let x = 0; x < out.canvas.width; x++) {
      const i = (y * out.canvas.width + x) * 4, amount = axis.reduce((n, v, k) => n + v * (pixels.data[i + k] - fabric[k]), 0) / length;
      const alpha = near[smallAt(x, y)] ? Math.max(0, Math.min(1, (amount - .25) / .45)) : 0;
      // Part ink, part cloth at the edge: take the cloth back out so there is no halo.
      if (alpha > 0) for (let k = 0; k < 3; k++) pixels.data[i + k] = Math.max(0, Math.min(255, Math.round(alpha < 1 ? ink[k] : pixels.data[i + k])));
      pixels.data[i + 3] = Math.round(alpha * 255);
    }
    out.context.putImageData(pixels, 0, 0);
    prints.push({ id: `print-${prints.length + 1}`, dataUrl: out.canvas.toDataURL('image/png'), width: out.canvas.width, height: out.canvas.height, box: { x: bx / w, y: by / h, width: bw / w, height: bh / h }, garment: garmentBox, coverage: own.reduce((n, i) => n + i.pixels.length, 0) / Math.max(1, garmentArea) });
  }
  return prints;
}

/** `onFabric` gets the garment's main fabric colour as hex, even when no print is found. */
export type PhotoRead = {
  /** The garment in the picture, at the analysis size. */
  mask: { data: Uint8Array; width: number; height: number };
  /** Stitching in another colour than the cloth. */
  thread?: ContrastThread;
  /** The picture with its artwork painted over in the cloth's colour, so a print is never read as a part's fabric. */
  plain?: File;
};
type ExtractOptions = { maxPrints?: number; onFabric?: (hex: string) => void; preserveSmallDetails?: boolean; photo?: boolean;
  /** Where the photo reader saw artwork. Without it the picture decides alone. */
  boxes?: readonly ArtworkBox[]; onRead?: (read: PhotoRead) => void };

/** Coloured, large or edge-to-edge artwork on a photo, and the thread colour. Small dark or light lettering is left to `photoPrints`. */
async function colourArtwork(image: HTMLImageElement, garment: Uint8Array, sw: number, sh: number, garmentBox: ExtractedPrint['garment'], main: RGB, options: ExtractOptions) {
  const scale = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight)), w = Math.round(image.naturalWidth * scale), h = Math.round(image.naturalHeight * scale);
  const small = canvasOf(w, h); small.context.drawImage(image, 0, 0, w, h);
  const data = small.context.getImageData(0, 0, w, h), mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) mask[y * w + x] = garment[Math.min(sh - 1, Math.floor(y * sh / h)) * sw + Math.min(sw - 1, Math.floor(x * sw / w))];
  const { groups, thread } = readPhotoArtwork(data.data, mask, w, h, main, { boxes: options.boxes?.length ? options.boxes : undefined, maxGroups: options.maxPrints ?? 6 });
  let area = 0; for (const value of mask) area += value;
  const prints: ExtractedPrint[] = [];
  if (options.photo && groups.length) {
    const full = canvasOf(image.naturalWidth, image.naturalHeight); full.context.drawImage(image, 0, 0);
    const pixels = full.context.getImageData(0, 0, image.naturalWidth, image.naturalHeight);
    for (const group of groups) {
      const cut = cutArtwork(pixels, group, scale, w, h, main), out = canvasOf(cut.width, cut.height);
      out.context.putImageData(new ImageData(cut.data, cut.width, cut.height), 0, 0);
      prints.push({ id: `print-${prints.length + 1}`, dataUrl: out.canvas.toDataURL('image/png'), width: cut.width, height: cut.height, box: cut.box, garment: garmentBox, coverage: group.area / Math.max(1, area) });
    }
  }
  let plain: File | undefined;
  if (options.photo && groups.length) {
    const reach = 3;
    for (const group of groups) for (const p of group.pixels) { const x = p % w, y = (p - x) / w; for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) { const q = (y + dy) * w + x + dx; if (x + dx < 0 || x + dx >= w || q < 0 || q >= mask.length || !mask[q]) continue; for (let k = 0; k < 3; k++) data.data[q * 4 + k] = main[k]; } }
    small.context.putImageData(data, 0, 0);
    const blob = await new Promise<Blob | null>(resolve => small.canvas.toBlob(resolve, 'image/png'));
    if (blob) plain = new File([blob], 'fabric.png', { type: 'image/png' });
  }
  options.onRead?.({ mask: { data: garment, width: sw, height: sh }, thread, plain });
  return prints;
}

export async function extractPrints(source: string | Blob, options: ExtractOptions = {}): Promise<ExtractedPrint[]> {
  const image = await loadImage(source);
  const fullWidth = image.naturalWidth, fullHeight = image.naturalHeight;
  if (!fullWidth || !fullHeight) return [];
  const scale = Math.min(1, ANALYSIS_SIZE / Math.max(fullWidth, fullHeight));
  const width = Math.max(1, Math.round(fullWidth * scale)), height = Math.max(1, Math.round(fullHeight * scale));
  const small = canvasOf(width, height);
  small.context.drawImage(image, 0, 0, width, height);
  const { data } = small.context.getImageData(0, 0, width, height);

  const background = backgroundMask(data, width, height);
  const garmentRaw = new Uint8Array(background.length);
  for (let p = 0; p < garmentRaw.length; p++) garmentRaw[p] = background[p] ? 0 : 1;
  const garment = erode(garmentRaw, width, height, 3);
  let garmentArea = 0, gx0 = width, gy0 = height, gx1 = 0, gy1 = 0;
  for (let p = 0; p < garmentRaw.length; p++) if (garmentRaw[p]) {
    garmentArea++; const x = p % width, y = (p / width) | 0;
    if (x < gx0) gx0 = x; if (x > gx1) gx1 = x; if (y < gy0) gy0 = y; if (y > gy1) gy1 = y;
  }
  if (garmentArea < width * height * .03) return [];
  const { fabric, main } = fabricColours(data, garment);
  if (main) options.onFabric?.(hexOf(main));

  const extent = { x: gx0 / width, y: gy0 / height, width: (gx1 - gx0 + 1) / width, height: (gy1 - gy0 + 1) / height };
  const coloured = options.photo || options.onRead ? await colourArtwork(image, garmentRaw, width, height, extent, main ?? fabric[0], options) : [];
  if (options.photo) {
    if (options.boxes?.length && coloured.length) return coloured;
    const apart = (a: ExtractedPrint, b: ExtractedPrint) => a.box.x > b.box.x + b.box.width || b.box.x > a.box.x + a.box.width || a.box.y > b.box.y + b.box.height || b.box.y > a.box.y + a.box.height;
    const words = photoPrints(image, garmentRaw, width, height, extent, options.maxPrints ?? 4).filter(word => coloured.every(print => apart(word, print)));
    return [...coloured, ...words].slice(0, options.maxPrints ?? 6).map((print, index) => ({ ...print, id: `print-${index + 1}` }));
  }

  const candidate: Uint8Array = new Uint8Array(garment.length);
  // Drawing lines, seams, zips and shadows are dark and colourless. Those must be solid to count as a
  // print (a black logo is); anything coloured, or lighter than the fabric, keeps its fine detail.
  const ink: Uint8Array = new Uint8Array(garment.length), art: Uint8Array = new Uint8Array(garment.length);
  const fabricLight = Math.max(...fabric.map(c => c[0] * .299 + c[1] * .587 + c[2] * .114));
  for (let p = 0; p < garment.length; p++) {
    if (!garment[p]) continue;
    const r = data[p * 4], g = data[p * 4 + 1], b = data[p * 4 + 2];
    if (nearestFabric(r, g, b, fabric) <= THRESHOLD) continue;
    candidate[p] = 1;
    const light = r * .299 + g * .587 + b * .114, chroma = Math.max(r, g, b) - Math.min(r, g, b);
    if (chroma < 40 && light < fabricLight - 40) ink[p] = 1; else art[p] = 1;
  }
  const stroke = Math.max(2, Math.round((gx1 - gx0) / 110));
  const solidInk = dilate(erode(ink, width, height, stroke), width, height, stroke);
  const solidArt = dilate(erode(art, width, height, 1), width, height, 1);
  const solid: Uint8Array = new Uint8Array(garment.length);
  for (let p = 0; p < solid.length; p++) solid[p] = solidInk[p] || solidArt[p] ? 1 : 0;
  const joined = erode(dilate(solid, width, height, 4), width, height, 3); // join letters of one print
  // A print's own pixels: candidates near the solid core, so its letter edges stay but far-off lines do not.
  const near = dilate(solid, width, height, stroke + 1);
  const keep: Uint8Array = new Uint8Array(candidate.length);
  const nearInk = dilate(solidInk, width, height, stroke + 1);
  for (let p = 0; p < keep.length; p++) keep[p] = (art[p] && near[p]) || (ink[p] && nearInk[p]) ? 1 : 0;

  const seen = new Uint8Array(joined.length);
  const blobs: { x0: number; y0: number; x1: number; y1: number; area: number }[] = [];
  for (let start = 0; start < joined.length; start++) {
    if (!joined[start] || seen[start]) continue;
    const stack = [start]; seen[start] = 1;
    const blob = { x0: width, y0: height, x1: 0, y1: 0, area: 0 };
    while (stack.length) {
      const p = stack.pop()!, x = p % width, y = (p / width) | 0;
      blob.area++; if (x < blob.x0) blob.x0 = x; if (x > blob.x1) blob.x1 = x; if (y < blob.y0) blob.y0 = y; if (y > blob.y1) blob.y1 = y;
      for (const q of [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, y > 0 ? p - width : -1, y < height - 1 ? p + width : -1]) if (q >= 0 && joined[q] && !seen[q]) { seen[q] = 1; stack.push(q); }
    }
    const coverage = blob.area / garmentArea;
    const w = blob.x1 - blob.x0 + 1, h = blob.y1 - blob.y0 + 1;
    if (coverage < .004 || coverage > .45 || w < 8 || h < 8 || Math.max(w / h, h / w) > 12) continue;
    blobs.push(blob);
  }
  blobs.sort((a, b) => b.area - a.area);

  const garmentBox = { x: gx0 / width, y: gy0 / height, width: (gx1 - gx0 + 1) / width, height: (gy1 - gy0 + 1) / height };
  const prints: ExtractedPrint[] = [];
  for (const [index, blob] of blobs.slice(0, options.maxPrints ?? 8).entries()) {
    const pad = Math.round(Math.max(blob.x1 - blob.x0, blob.y1 - blob.y0) * .04) + 2;
    const x0 = Math.max(0, Math.floor((blob.x0 - pad) / scale)), y0 = Math.max(0, Math.floor((blob.y0 - pad) / scale));
    const x1 = Math.min(fullWidth, Math.ceil((blob.x1 + 1 + pad) / scale)), y1 = Math.min(fullHeight, Math.ceil((blob.y1 + 1 + pad) / scale));
    const cropWidth = x1 - x0, cropHeight = y1 - y0;
    if (cropWidth < 4 || cropHeight < 4) continue;
    const crop = canvasOf(cropWidth, cropHeight);
    crop.context.drawImage(image, x0, y0, cropWidth, cropHeight, 0, 0, cropWidth, cropHeight);
    const pixels = crop.context.getImageData(0, 0, cropWidth, cropHeight);
    const px = pixels.data;
    let ax0 = cropWidth, ay0 = cropHeight, ax1 = -1, ay1 = -1;
    for (let y = 0; y < cropHeight; y++) for (let x = 0; x < cropWidth; x++) {
      const i = (y * cropWidth + x) * 4;
      // Outside the print's own blob, or off the garment, is never part of the print.
      const sx = Math.min(width - 1, Math.floor((x0 + x) * scale)), sy = Math.min(height - 1, Math.floor((y0 + y) * scale));
      const foreign=options.preserveSmallDetails&&blobs.some(other=>other!==blob&&sx>=other.x0&&sx<=other.x1&&sy>=other.y0&&sy<=other.y1&&(sx<blob.x0-1||sx>blob.x1+1||sy<blob.y0-1||sy>blob.y1+1));
      const inBlob = !foreign&&(keep[sy * width + sx] || solid[sy * width + sx]);
      const d = nearestFabric(px[i], px[i + 1], px[i + 2], fabric);
      const alpha = !inBlob || !garmentRaw[sy * width + sx] ? 0 : Math.max(0, Math.min(1, (d - THRESHOLD * .55) / (THRESHOLD * .45)));
      px[i + 3] = Math.round(px[i + 3] * alpha);
      // Edge pixels are part fabric: take the fabric colour back out so the print has no halo.
      if (alpha > 0 && alpha < 1) {
        let best = fabric[0], bestDistance = Infinity;
        for (const c of fabric) { const dd = distance(px[i], px[i + 1], px[i + 2], c); if (dd < bestDistance) { bestDistance = dd; best = c; } }
        for (let k = 0; k < 3; k++) px[i + k] = Math.max(0, Math.min(255, Math.round((px[i + k] - (1 - alpha) * best[k]) / alpha)));
      }
      if (px[i + 3] > 24) { if (x < ax0) ax0 = x; if (x > ax1) ax1 = x; if (y < ay0) ay0 = y; if (y > ay1) ay1 = y; }
    }
    if (ax1 < ax0 || ay1 < ay0) continue;
    if(!options.preserveSmallDetails)removeSpecks(px, cropWidth, cropHeight);
    crop.context.putImageData(pixels, 0, 0);
    const outWidth = ax1 - ax0 + 1, outHeight = ay1 - ay0 + 1;
    const out = canvasOf(outWidth, outHeight);
    out.context.drawImage(crop.canvas, ax0, ay0, outWidth, outHeight, 0, 0, outWidth, outHeight);
    prints.push({
      id: `print-${index + 1}`,
      dataUrl: out.canvas.toDataURL('image/png'),
      width: outWidth, height: outHeight,
      box: { x: (x0 + ax0) / fullWidth, y: (y0 + ay0) / fullHeight, width: outWidth / fullWidth, height: outHeight / fullHeight },
      garment: garmentBox,
      coverage: blob.area / garmentArea,
    });
  }
  return prints;
}

/**
 * Maps a print found on the source image onto the redrawn garment, by lining up the garment's
 * extent in both. Returns fractions of the 2048 garment canvas.
 */
export function printPlacementOnDrawing(print: ExtractedPrint, drawing: { x: number; y: number; width: number; height: number }) {
  const sx = drawing.width / print.garment.width, sy = drawing.height / print.garment.height;
  return {
    x: drawing.x + (print.box.x - print.garment.x) * sx,
    y: drawing.y + (print.box.y - print.garment.y) * sy,
    width: print.box.width * sx,
    height: print.box.height * sy,
  };
}

export interface PrintReady {
  dataUrl: string;
  width: number;
  height: number;
  /** True when the print was rebuilt at print size from its flat colours. */
  rebuilt: boolean;
  /** Dots per inch at the print's estimated size on the garment. */
  dpi: number;
  /** Estimated print width on the garment, in cm. */
  widthCm: number;
}

const PRINT_DPI = 300;
const MAX_SIDE = 3000;

async function imageData(dataUrl: string) {
  const image = await loadImage(dataUrl);
  const { context } = canvasOf(image.naturalWidth, image.naturalHeight);
  context.drawImage(image, 0, 0);
  return context.getImageData(0, 0, image.naturalWidth, image.naturalHeight);
}

/**
 * The print's ink colours when it is flat colour (logos, type, spot colours), or null for
 * photos and gradients. Anti-aliased edge pixels are not colours of their own.
 */
function inkPalette(data: ImageData): RGB[] | null {
  const opaque: RGB[] = [];
  for (let i = 0; i < data.data.length; i += 4) if (data.data[i + 3] > 230) opaque.push([data.data[i], data.data[i + 1], data.data[i + 2]]);
  if (opaque.length < 50) return null;
  const step = Math.max(1, Math.floor(opaque.length / 6000));
  const sample = opaque.filter((_, index) => index % step === 0);
  let centres: RGB[] = Array.from({ length: Math.min(8, sample.length) }, (_, i) => [...sample[Math.floor((i + .5) * sample.length / Math.min(8, sample.length))]] as RGB);
  let counts: number[] = [];
  for (let round = 0; round < 12; round++) {
    const sums = centres.map(() => [0, 0, 0]); counts = centres.map(() => 0);
    for (const s of sample) { let best = 0, bd = Infinity; centres.forEach((c, i) => { const d = distance(s[0], s[1], s[2], c); if (d < bd) { bd = d; best = i; } }); sums[best][0] += s[0]; sums[best][1] += s[1]; sums[best][2] += s[2]; counts[best]++; }
    centres = centres.map((c, i) => counts[i] ? [sums[i][0] / counts[i], sums[i][1] / counts[i], sums[i][2] / counts[i]] as RGB : c);
  }
  // Merge near-identical inks, drop slivers (edge blends).
  const inks: { colour: RGB; count: number }[] = [];
  centres.map((colour, i) => ({ colour, count: counts[i] })).sort((a, b) => b.count - a.count).forEach(({ colour, count }) => { if (!count) return; const near = inks.find(ink => distance(colour[0], colour[1], colour[2], ink.colour) < 48); if (near) near.count += count; else inks.push({ colour, count }); });
  const kept = inks.filter(ink => ink.count / sample.length >= .06);
  if (!kept.length || kept.length > 6) return null;
  // Flat means almost every pixel sits right on one of the inks.
  let close = 0;
  for (const s of sample) if (kept.some(ink => distance(s[0], s[1], s[2], ink.colour) < 40)) close++;
  return close / sample.length >= .9 ? kept.sort((a, b) => b.count - a.count).map(ink => ink.colour) : null;
}

/**
 * Makes a found print ready to print. Flat-colour prints are rebuilt at 300 DPI for their size on
 * the garment: each ink's coverage is enlarged smoothly and re-sharpened to a crisp edge, which
 * removes pixel steps without the wobble of a trace. Photos and gradients keep the original's
 * full resolution, so nothing is invented.
 */
export async function makePrintReady(print: Pick<ExtractedPrint, 'dataUrl' | 'width' | 'height' | 'box' | 'garment'>, garmentWidthCm = 60): Promise<PrintReady> {
  const widthCm = Math.max(1, print.box.width / print.garment.width * garmentWidthCm);
  const native: PrintReady = { dataUrl: print.dataUrl, width: print.width, height: print.height, rebuilt: false, widthCm, dpi: Math.round(print.width / (widthCm / 2.54)) };
  try {
    const source = await imageData(print.dataUrl);
    const inks = inkPalette(source);
    const target = Math.min(MAX_SIDE, Math.round(widthCm / 2.54 * PRINT_DPI));
    if (!inks || target <= print.width * 1.15) return native;
    const scale = target / print.width;
    const width = Math.round(print.width * scale), height = Math.round(print.height * scale);
    const out = canvasOf(width, height);
    const result = out.context.createImageData(width, height);
    // Which ink each source pixel belongs to, weighted by its own coverage.
    const owner = new Uint8Array(print.width * print.height);
    for (let p = 0; p < owner.length; p++) {
      const i = p * 4; let best = 0, bd = Infinity;
      inks.forEach((c, k) => { const d = distance(source.data[i], source.data[i + 1], source.data[i + 2], c); if (d < bd) { bd = d; best = k; } });
      owner[p] = best;
    }
    const softness = Math.max(.04, .7 / scale); // about one output pixel of anti-aliasing
    const layers = inks.map((_, k) => {
      const mask = canvasOf(print.width, print.height);
      const pixels = mask.context.createImageData(print.width, print.height);
      // Faint edge pixels add nothing here: the rebuild makes its own edge.
      for (let p = 0; p < owner.length; p++) { const alpha = source.data[p * 4 + 3]; pixels.data[p * 4 + 3] = owner[p] === k && alpha >= 110 ? 255 : 0; }
      mask.context.putImageData(pixels, 0, 0);
      const big = canvasOf(width, height);
      big.context.imageSmoothingEnabled = true; big.context.imageSmoothingQuality = 'high';
      big.context.filter = `blur(${(scale * .85).toFixed(2)}px)`;
      big.context.drawImage(mask.canvas, 0, 0, width, height);
      return big.context.getImageData(0, 0, width, height).data;
    });
    for (let p = 0; p < width * height; p++) {
      // Inks are painted largest first, so a small ink on top of a big one keeps its shape.
      let r = 0, g = 0, b = 0, a = 0;
      layers.forEach((layer, k) => {
        const value = layer[p * 4 + 3] / 255;
        const t = Math.max(0, Math.min(1, (value - (.5 - softness)) / (2 * softness)));
        const coverage = t * t * (3 - 2 * t);
        if (!coverage) return;
        // Premultiplied "over", so a soft edge keeps its ink colour instead of darkening.
        r = r * (1 - coverage) + inks[k][0] * coverage; g = g * (1 - coverage) + inks[k][1] * coverage; b = b * (1 - coverage) + inks[k][2] * coverage;
        a = a * (1 - coverage) + coverage;
      });
      const i = p * 4;
      if (a > 0) { result.data[i] = Math.round(r / a); result.data[i + 1] = Math.round(g / a); result.data[i + 2] = Math.round(b / a); }
      result.data[i + 3] = Math.round(a * 255);
    }
    out.context.putImageData(result, 0, 0);
    return { dataUrl: out.canvas.toDataURL('image/png'), width, height, rebuilt: true, widthCm, dpi: Math.round(width / (widthCm / 2.54)) };
  } catch {
    return native;
  }
}
