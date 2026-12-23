import { contours } from 'd3-contour';
import type { ZipPullArt } from '../data/zipLook';

const LONGEST = 480;

/** Clears a plain background (a product photo on white) by filling inwards from the edges. */
function clearBackground(data: Uint8ClampedArray, width: number, height: number) {
  const at = (x: number, y: number) => (y * width + x) * 4;
  const corners = [at(0, 0), at(width - 1, 0), at(0, height - 1), at(width - 1, height - 1)];
  const base = [0, 1, 2].map(channel => corners.reduce((sum, i) => sum + data[i + channel], 0) / 4);
  const far = (i: number) => Math.hypot(data[i] - base[0], data[i + 1] - base[1], data[i + 2] - base[2]);
  if (corners.some(i => far(i) > 26)) return;
  const queue: number[] = [], seen = new Uint8Array(width * height);
  const visit = (x: number, y: number) => { const cell = y * width + x; if (x < 0 || y < 0 || x >= width || y >= height || seen[cell] || far(cell * 4) > 34) return; seen[cell] = 1; queue.push(cell); };
  for (let x = 0; x < width; x++) { visit(x, 0); visit(x, height - 1); }
  for (let y = 0; y < height; y++) { visit(0, y); visit(width - 1, y); }
  while (queue.length) { const cell = queue.pop()!, x = cell % width, y = (cell - x) / width; visit(x - 1, y); visit(x + 1, y); visit(x, y - 1); visit(x, y + 1); }
  seen.forEach((value, cell) => { if (value) data[cell * 4 + 3] = 0; });
}

/** Reads a customer's picture of a zip pull: cut out, trimmed, with its outline so it can be made in a material. */
export async function readZipPull(file: File): Promise<ZipPullArt> {
  if (!/\.(png|jpe?g|webp|svg)$/i.test(file.name)) throw new Error('Choose a PNG, JPG, WebP or SVG picture.');
  if (file.size > 8 * 1024 * 1024) throw new Error('Choose a picture smaller than 8 MB.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => { throw new Error('This picture couldn’t be opened. Try a PNG, JPG or SVG.'); });
    // An SVG without a size of its own still has a shape.
    const wide = image.naturalWidth || 300, tall = image.naturalHeight || 300, scale = /\.svg$/i.test(file.name) ? LONGEST * 1.5 / Math.max(wide, tall) : Math.min(1, LONGEST * 1.5 / Math.max(wide, tall));
    const width = Math.max(1, Math.round(wide * scale)), height = Math.max(1, Math.round(tall * scale));
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, width, height);
    const pixels = context.getImageData(0, 0, width, height), { data } = pixels;
    const clear = () => { for (let i = 3; i < data.length; i += 4) if (data[i] < 128) return true; return false; };
    if (!clear()) { clearBackground(data, width, height); context.putImageData(pixels, 0, 0); }
    let left = width, right = -1, top = height, bottom = -1;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (data[(y * width + x) * 4 + 3] > 127) { left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y); }
    if (right - left < 4 || bottom - top < 4) throw new Error('No pull was found in this picture. Use one on a plain or see-through background.');
    const w = right - left + 1, h = bottom - top + 1, fit = Math.min(1, LONGEST / Math.max(w, h));
    const cut = document.createElement('canvas'); cut.width = Math.max(1, Math.round(w * fit)); cut.height = Math.max(1, Math.round(h * fit));
    const cutContext = cut.getContext('2d', { willReadFrequently: true })!;
    cutContext.imageSmoothingQuality = 'high';
    cutContext.drawImage(canvas, left, top, w, h, 0, 0, cut.width, cut.height);
    // The outline is traced with a clear margin so it closes at the edges.
    const pad = 2, gridHeight = 140, gridWidth = Math.max(8, Math.min(280, Math.round(gridHeight * w / h)));
    const mask = document.createElement('canvas'); mask.width = gridWidth + pad * 2; mask.height = gridHeight + pad * 2;
    const maskContext = mask.getContext('2d', { willReadFrequently: true })!;
    maskContext.imageSmoothingQuality = 'high';
    maskContext.drawImage(cut, pad, pad, gridWidth, gridHeight);
    const alpha = maskContext.getImageData(0, 0, mask.width, mask.height).data, values = Array.from({ length: mask.width * mask.height }, (_, i) => alpha[i * 4 + 3] / 255);
    const ratio = w / h, area = (ring: number[][]) => Math.abs(ring.reduce((sum, p, i) => { const q = ring[(i + 1) % ring.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
    const rings = (contours().size([mask.width, mask.height]).thresholds([.5])(values)[0]?.coordinates ?? []).flat().filter(ring => area(ring) > gridWidth * gridHeight * .0015);
    const path = rings.map(ring => `M${ring.filter((_, i) => i % Math.max(1, Math.round(ring.length / 160)) === 0).map(([x, y]) => `${(Math.max(0, Math.min(1, (x - pad) / gridWidth)) * ratio * 100).toFixed(1)} ${(Math.max(0, Math.min(1, (y - pad) / gridHeight)) * 100).toFixed(1)}`).join('L')}Z`).join('');
    return { name: file.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'Your pull', image: cut.toDataURL('image/png'), path, ratio, finish: 'picture' };
  } finally { URL.revokeObjectURL(url); }
}
