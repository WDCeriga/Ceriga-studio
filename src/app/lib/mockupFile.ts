/**
 * Reads a mockup someone already has, in whatever format they have it, into one picture on this device.
 * Images (PNG, JPEG, WebP, GIF, AVIF, BMP, ICO and, where the browser can, HEIC and TIFF), SVG drawings,
 * PDF pages and Illustrator artboards. Nothing is uploaded to read it.
 */
import { illustratorArtboardCount, illustratorToImage, isIllustratorFile, IllustratorFileError } from './illustrator';

export const MOCKUP_ACCEPT = [
  'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif', 'image/bmp', 'image/svg+xml', 'image/heic', 'image/heif', 'image/tiff',
  'application/pdf', '.pdf', '.svg', '.heic', '.heif', '.tif', '.tiff', '.ai', 'application/illustrator', 'application/postscript',
].join(',');
export const MOCKUP_FORMATS = 'PNG, JPG, WebP, GIF, AVIF, SVG, PDF or Illustrator';

const MAX_SIDE = 2400;

const isPdf = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
const isSvg = (file: File) => file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);

export type MockupSource = { canvas: HTMLCanvasElement; pages: number; page: number; name: string };

function toCanvas(image: CanvasImageSource, width: number, height: number) {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale)); canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser could not open the picture.');
  // White behind see-through mockups, as on a page.
  context.fillStyle = '#ffffff'; context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  try { return trimWhite(canvas); } catch { return canvas; }
}

/** Cut away the empty page around the mockup (artboards are often mostly blank), keeping a small margin. */
function trimWhite(canvas: HTMLCanvasElement) {
  const { width, height } = canvas;
  const data = canvas.getContext('2d')!.getImageData(0, 0, width, height).data;
  let top = height, left = width, right = -1, bottom = -1;
  for (let y = 0; y < height; y += 2) for (let x = 0; x < width; x += 2) {
    const i = (y * width + x) * 4;
    if (data[i] < 245 || data[i + 1] < 245 || data[i + 2] < 245) { if (x < left) left = x; if (x > right) right = x; if (y < top) top = y; if (y > bottom) bottom = y; }
  }
  if (right < 0) return canvas;
  const pad = Math.round(Math.max(right - left, bottom - top) * 0.05);
  left = Math.max(0, left - pad); top = Math.max(0, top - pad); right = Math.min(width - 1, right + pad); bottom = Math.min(height - 1, bottom + pad);
  const w = right - left + 1, h = bottom - top + 1;
  if (w > width * 0.92 && h > height * 0.92) return canvas;
  const out = document.createElement('canvas'); out.width = w; out.height = h;
  out.getContext('2d')!.drawImage(canvas, left, top, w, h, 0, 0, w, h);
  return out;
}

async function loadImage(url: string) {
  const image = new Image();
  image.decoding = 'async';
  image.src = url;
  await image.decode();
  return image;
}

/** One page (1 = first) of the mockup as a picture, plus how many pages the file has. */
export async function readMockup(file: File, page = 1): Promise<MockupSource> {
  const name = file.name.replace(/\.[^.]+$/, '');
  if (isIllustratorFile(file) || isPdf(file)) {
    try {
      const pages = await illustratorArtboardCount(file);
      const picture = await illustratorToImage(file, { background: '#ffffff', maxSide: MAX_SIDE, type: 'image/png' }, page);
      const bitmap = await createImageBitmap(picture);
      return { canvas: toCanvas(bitmap, bitmap.width, bitmap.height), pages, page: Math.min(page, pages), name };
    } catch (error) {
      if (error instanceof IllustratorFileError && isPdf(file) && !isIllustratorFile(file)) throw new Error('We couldn’t open this PDF. Try exporting the mockup page as PNG or JPG.');
      throw error;
    }
  }
  if (isSvg(file)) {
    const url = URL.createObjectURL(file.type ? file : new Blob([file], { type: 'image/svg+xml' }));
    try {
      const image = await loadImage(url);
      // SVGs without a size draw at the size of their drawing area.
      const width = image.naturalWidth || 1600, height = image.naturalHeight || 1600, grow = Math.max(1, 1600 / Math.max(width, height));
      return { canvas: toCanvas(image, width * grow, height * grow), pages: 1, page: 1, name };
    } catch { throw new Error('We couldn’t open this SVG. Try exporting it as PNG.'); }
    finally { URL.revokeObjectURL(url); }
  }
  try {
    const bitmap = await createImageBitmap(file);
    return { canvas: toCanvas(bitmap, bitmap.width, bitmap.height), pages: 1, page: 1, name };
  } catch {
    const url = URL.createObjectURL(file);
    try { const image = await loadImage(url); return { canvas: toCanvas(image, image.naturalWidth, image.naturalHeight), pages: 1, page: 1, name }; }
    catch {
      const kind = /\.(heic|heif)$/i.test(file.name) ? 'HEIC photos' : /\.(tif|tiff)$/i.test(file.name) ? 'TIFF files' : /\.psd$/i.test(file.name) ? 'Photoshop files' : 'this file';
      throw new Error(`This browser can’t open ${kind}. Export the mockup as PNG or JPG and upload that.`);
    } finally { URL.revokeObjectURL(url); }
  }
}

/** The framed part of the mockup (fractions of the picture) as a JPEG for the photo service. */
export function cropMockup(canvas: HTMLCanvasElement, box: { x: number; y: number; w: number; h: number } | null): string {
  const b = box ?? { x: 0, y: 0, w: 1, h: 1 };
  const sx = Math.round(b.x * canvas.width), sy = Math.round(b.y * canvas.height);
  const sw = Math.max(1, Math.round(b.w * canvas.width)), sh = Math.max(1, Math.round(b.h * canvas.height));
  const scale = Math.min(1, 2048 / Math.max(sw, sh));
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(sw * scale)); out.height = Math.max(1, Math.round(sh * scale));
  const context = out.getContext('2d')!;
  context.fillStyle = '#ffffff'; context.fillRect(0, 0, out.width, out.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(canvas, sx, sy, sw, sh, 0, 0, out.width, out.height);
  return out.toDataURL('image/jpeg', 0.92);
}

export async function fingerprint(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return 'mockup-' + [...new Uint8Array(digest)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
}
