import { createRoot } from 'react-dom/client';
import { ProjectGarmentPreview } from '../components/studio/ProjectGarmentPreview';
import { captureElement, drawSvgLayers, trimCanvas } from './garmentPicture';
import { resolveStudioArtwork } from './studioArtwork';
import { coversBothSides } from '../components/builder/PrintStudioEditor';

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
/** Artwork that shows on this side. Patterns on garment parts wait for the parts' shapes, so they arrive a second or so after the garment. */
function artworkOnSide(state: Record<string, unknown>, view: 'front' | 'back') {
  try {
    return resolveStudioArtwork(state as Parameters<typeof resolveStudioArtwork>[0]).some(element => !element.hidden && !element.sketchOnly && ((element.side ?? 'front') === view || coversBothSides(element)));
  } catch { return false; }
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
    if (artworkOnSide(state, view)) {
      for (let i = 0; i < 40 && !host.querySelector('[data-print-id]'); i++) await pause(200);
      let size = -1;
      for (let i = 0; i < 40; i++) { await pause(250); const next = host.innerHTML.length; if (next === size) break; size = next; }
      await frames();
    }
    await Promise.all([...host.querySelectorAll('img')].map(img => img.decode().catch(() => undefined)));
    const ratio = Math.min(4, (max * 1.15) / 760);
    const drawn = await drawSvgLayers(host, ratio).catch(() => null) ?? await captureElement(host, ratio).catch(() => null);
    if (!drawn) return null;
    const canvas = trimCanvas(drawn);
    const k = Math.min(1, max / Math.max(canvas.width, canvas.height));
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(canvas.width * k)); out.height = Math.max(1, Math.round(canvas.height * k));
    const ctx = out.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, 0, 0, out.width, out.height);
    return out;
  } finally { root.unmount(); host.remove(); }
}
