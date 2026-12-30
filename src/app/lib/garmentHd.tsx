import { createRoot } from 'react-dom/client';
import { ProjectGarmentPreview } from '../components/studio/ProjectGarmentPreview';
import { preloadGarmentSvgAssets } from '../data/garmentSvgCatalog';
import { calmMoment } from './calmMoment';
import { captureElement, drawSvgLayers, trimCanvas } from './garmentPicture';
import { resolveStudioArtwork } from './studioArtwork';
import { coversBothSides } from '../components/builder/PrintStudioEditor';

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
/** Artwork that shows on this side. Patterns on garment parts wait for the parts' shapes, so they arrive a second or so after the garment. */
function artworkOnSide(state: Record<string, unknown>, view: 'front' | 'back'): string[] {
  try {
    return resolveStudioArtwork(state as Parameters<typeof resolveStudioArtwork>[0]).filter(element => !element.hidden && !element.sketchOnly && ((element.side ?? 'front') === view || coversBothSides(element))).map(element => element.id);
  } catch { return []; }
}

/** Where the garment's drawing sits inside its box, in page pixels (hidden definitions left out). */
function drawnArea(host: HTMLElement) {
  const box = host.getBoundingClientRect();
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const shape of host.querySelectorAll('svg path, svg rect, svg polygon, svg image, svg use, img')) {
    if (shape.closest('defs, mask, clipPath, pattern, symbol, marker, filter')) continue;
    const r = shape.getBoundingClientRect();
    if (!r.width && !r.height) continue;
    left = Math.min(left, r.left); top = Math.min(top, r.top); right = Math.max(right, r.right); bottom = Math.max(bottom, r.bottom);
  }
  if (right < left) return null;
  const clamp = (value: number, size: number) => Math.min(size, Math.max(0, value));
  return { left: clamp(left - box.left, box.width), top: clamp(top - box.top, box.height), right: clamp(right - box.left, box.width), bottom: clamp(bottom - box.top, box.height) };
}
/**
 * iPhones can draw a garment with artwork too large, so the sides are cut off. True when the picture stays inside
 * the area the garment covers on the page (masks may make it smaller, never larger).
 */
function pictureFits(picture: HTMLCanvasElement, host: HTMLElement): boolean {
  const area = drawnArea(host);
  if (!area) return true;
  const probe = document.createElement('canvas'); probe.width = probe.height = 380;
  const ctx = probe.getContext('2d', { willReadFrequently: true })!; ctx.drawImage(picture, 0, 0, 380, 380);
  const data = ctx.getImageData(0, 0, 380, 380).data, k = 380 / host.clientWidth, slack = 6;
  let outside = 0, edge = 0;
  for (let y = 0; y < 380; y++) for (let x = 0; x < 380; x++) {
    if (data[(y * 380 + x) * 4 + 3]! <= 40) continue;
    if (x === 0 || y === 0 || x === 379 || y === 379) edge++;
    if ((x < area.left * k - slack || x > area.right * k + slack || y < area.top * k - slack || y > area.bottom * k + slack)) outside++;
  }
  // A garment always has room around it: one that runs into the edge has been cut.
  return outside < 40 && edge < 12;
}

const frames = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

/**
 * The garment drawn again from its design at full size, for pages people look at closely (share links).
 * List cards keep a small picture; copying that would look soft. Returns WebP (PNG where WebP isn't supported).
 */
export async function garmentPictureHd(state: Record<string, unknown>, garmentType: string | null | undefined, max = 1600, view: 'front' | 'back' = 'front'): Promise<string | null> {
  const out = await garmentCanvasHd(state, garmentType, max, view);
  if (!out) return null;
  const webp = out.toDataURL('image/webp', 0.9);
  return webp.startsWith('data:image/webp') ? webp : out.toDataURL('image/png');
}

/**
 * The garment alone (trimmed), drawn in its own box on the page body, so nothing around it (the Builder's
 * interface size, card scaling) changes its size or sharpness. Longest side is at most `max` pixels.
 */
export async function garmentCanvasHd(state: Record<string, unknown>, garmentType: string | null | undefined, max = 1600, view: 'front' | 'back' = 'front'): Promise<HTMLCanvasElement | null> {
  // Fetch the garment's drawings first: the wait below gives up after 5 s, too short for them on a slow connection.
  await preloadGarmentSvgAssets(Object.values(state.tshirtAssetSelection ?? {}).filter((id): id is string => typeof id === 'string')).catch(() => undefined);
  await calmMoment();
  const host = document.createElement('div');
  Object.assign(host.style, { position: 'fixed', left: '0', top: '0', zIndex: '-2147483647', width: '760px', height: '760px', pointerEvents: 'none', background: 'transparent' });
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    root.render(<ProjectGarmentPreview state={state} garmentType={garmentType ?? 'tshirt'} view={view} fill={false} className="h-full w-full" />);
    for (let i = 0; i < 100 && !host.querySelector('svg path'); i++) await new Promise(r => setTimeout(r, 50));
    if (!host.querySelector('svg path')) return null;
    // Wait until the drawing stops changing (parts, fabric and artwork arrive over a few frames).
    await document.fonts.ready;
    let prior = '', stable = 0;
    for (let i = 0; i < 80 && stable < 3; i++) { await frames(); const markup = host.innerHTML; stable = markup === prior ? stable + 1 : 0; prior = markup; }
    // Artwork on this side: wait for it to appear and finish drawing, or the picture shows a bare garment.
    const expected = artworkOnSide(state, view);
    if (expected.length) {
      // Prints on a garment part appear one by one as the parts' shapes are ready: wait for all of them.
      const here = () => { const shown = new Set([...host.querySelectorAll<HTMLElement>('[data-print-id]')].map(node => node.dataset.printId)); return expected.every(id => shown.has(id)); };
      for (let i = 0; i < 40 && !here(); i++) await pause(200);
      let size = -1;
      for (let i = 0; i < 40; i++) { await pause(250); const next = host.innerHTML.length; if (next === size) break; size = next; }
      await frames();
    }
    await Promise.all([...host.querySelectorAll('img')].map(img => img.decode().catch(() => undefined)));
    await calmMoment();
    const ratio = Math.min(4, (max * 1.15) / 760);
    let drawn = await drawSvgLayers(host, ratio).catch(() => null) ?? await captureElement(host, ratio).catch(() => null);
    // Drawn at its own size there is nothing to scale wrongly. Still wrong: no picture is better than half a garment.
    if (drawn && !pictureFits(drawn, host)) drawn = await captureElement(host, 1).catch(() => null);
    if (!drawn || !pictureFits(drawn, host)) return null;
    const canvas = trimCanvas(drawn);
    // Nothing was drawn (a garment with no back): there is no picture to give.
    if (canvas === drawn) return null;
    const k = Math.min(1, max / Math.max(canvas.width, canvas.height));
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(canvas.width * k)); out.height = Math.max(1, Math.round(canvas.height * k));
    const ctx = out.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, 0, 0, out.width, out.height);
    return out;
  } finally { root.unmount(); host.remove(); }
}
