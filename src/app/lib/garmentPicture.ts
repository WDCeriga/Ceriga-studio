import { captureCanvas } from './captureCanvas';

/**
 * Pictures of garments exactly as the Builder draws them, taken from a rendered thumbnail on the page
 * (any element marked data-ls-thumb="<projectId>"). Used by the line sheet and by share links.
 */

/** Crop a picture to what is actually drawn, so every garment fills its tile whatever its length. */
export function trimCanvas(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;
  const { width: w, height: h } = canvas;
  const data = ctx.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    if (data[(y * w + x) * 4 + 3]! > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < x0 || y1 < y0) return canvas;
  const out = document.createElement('canvas');
  out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
  out.getContext('2d')!.drawImage(canvas, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

/**
 * The garment trimmed out of its drawing and set on a clear canvas of the card's shape, filling 88% of its
 * height (or 90% of its width), so every saved card picture is framed the same, whatever box it was drawn in.
 */
export function framePicture(drawn: HTMLCanvasElement, aspect: number): HTMLCanvasElement {
  const garment = trimCanvas(drawn);
  if (garment === drawn || !garment.width || !garment.height || !(aspect > 0)) return drawn;
  // The frame is sized so the garment keeps its own pixels (never enlarged, so never soft).
  const height = Math.max(garment.height / 0.88, garment.width / (aspect * 0.9));
  const scale = Math.min((height * 0.88) / garment.height, (height * aspect * 0.9) / garment.width);
  const out = document.createElement('canvas');
  out.height = Math.round(height); out.width = Math.round(height * aspect);
  const w = garment.width * scale, h = garment.height * scale;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(garment, (out.width - w) / 2, (out.height - h) / 2, w, h);
  return out;
}

const BLEND = new Set(['multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity']);

/**
 * Garment thumbnails are stacks of SVG layers. Drawing each layer straight onto a canvas takes well under a
 * second, where cloning the whole DOM (html-to-image) can take over ten for a detailed garment.
 * Returns null when the thumbnail holds anything else, so the caller falls back to the general route.
 */
/** Flatten a drawn garment's SVG layers into a canvas (fast; no web fonts or html-to-image). Null when it can't be done faithfully. */
export async function drawSvgLayers(el: HTMLElement, ratio: number): Promise<HTMLCanvasElement | null> {
  if (el.querySelector('img, canvas, video, iframe, foreignObject')) return null;
  // Pictures linked from storage can't load inside an SVG drawn as an image: let the general route inline them.
  if ([...el.querySelectorAll('image')].some((image) => !/^data:/.test(image.getAttribute('href') ?? image.getAttribute('xlink:href') ?? ''))) return null;
  for (const node of [el, ...el.querySelectorAll<HTMLElement>('*:not(svg *)')]) {
    const cs = getComputedStyle(node);
    if (cs.backgroundImage !== 'none' || cs.maskImage !== 'none' || cs.filter !== 'none' || cs.clipPath !== 'none') return null;
  }
  const box = el.getBoundingClientRect();
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(box.width * ratio));
  canvas.height = Math.max(1, Math.round(box.height * ratio));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const layers = [...el.querySelectorAll('svg')].filter((svg) => !svg.parentElement?.closest('svg'));
  for (const svg of layers) {
    const cs = getComputedStyle(svg);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
    const r = svg.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const copy = svg.cloneNode(true) as SVGSVGElement;
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    copy.setAttribute('width', String(r.width * ratio));
    copy.setAttribute('height', String(r.height * ratio));
    copy.style.color = cs.color;
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }));
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      ctx.globalAlpha = Number(cs.opacity) || 1;
      ctx.globalCompositeOperation = (BLEND.has(cs.mixBlendMode) ? cs.mixBlendMode : 'source-over') as GlobalCompositeOperation;
      ctx.drawImage(img, (r.x - box.x) * ratio, (r.y - box.y) * ratio);
    } finally { URL.revokeObjectURL(url); }
  }
  return canvas;
}

/** Any element as a canvas (html-to-image, without web fonts); gives up after 10 s. */
export async function captureElement(el: HTMLElement, ratio: number): Promise<HTMLCanvasElement | null> {
  try {
    return await Promise.race([
      captureCanvas(el, { pixelRatio: ratio, cacheBust: false, skipFonts: true }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 10000)),
    ]);
  } catch { return null; }
}

/**
 * Draw one garment thumbnail at about `targetPx` tall and crop it to the garment.
 * Web fonts are skipped (garment pictures have no text, and embedding them is slow), and one slow
 * picture gives up after 10 s rather than holding everything up.
 */
export async function captureGarment(projectId: string, targetPx = 1800): Promise<HTMLCanvasElement | null> {
  const el = document.querySelector<HTMLElement>(`[data-ls-thumb="${CSS.escape(projectId)}"]`);
  if (!el) return null;
  try {
    const ratio = Math.min(12, Math.max(2, targetPx / Math.max(1, el.clientHeight)));
    const fast = await drawSvgLayers(el, ratio).catch(() => null);
    if (fast) return trimCanvas(fast);
    const canvas = await Promise.race([
      captureCanvas(el, { pixelRatio: ratio, cacheBust: false, skipFonts: true }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 10000)),
    ]);
    return canvas ? trimCanvas(canvas) : null;
  } catch { return null; }
}

/** A web-sized picture for a share page: longest side `max` px, WebP (PNG where WebP isn't supported). */
export async function garmentImageForWeb(projectId: string, max = 1100): Promise<string | null> {
  const canvas = await captureGarment(projectId, max * 1.1);
  if (!canvas) return null;
  const k = Math.min(1, max / Math.max(canvas.width, canvas.height));
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(canvas.width * k)); out.height = Math.max(1, Math.round(canvas.height * k));
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(canvas, 0, 0, out.width, out.height);
  const webp = out.toDataURL('image/webp', 0.86);
  return webp.startsWith('data:image/webp') ? webp : out.toDataURL('image/png');
}
