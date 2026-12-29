import { isMaterial } from './printMaterials';
import {PixelCache,pixelBytes} from './pixelCache';
import { IMAGE_MATERIAL_ROOM, firstInk } from './finishMaterial';
import { MATERIAL_REFERENCE, activeLooks, applyImageLooks, lookSettings, lookStack, materialNeedsRoom, usesMaterial, type ImageFilterSettings } from './imageFilters';
import { applyImageGrade, gradeIsActive, type ImageGrade } from '../components/builder/artwork-engine/image/grade';

const CUT_SIZE = 1400;
type Pixels = { data: Uint8ClampedArray; width: number; height: number };
type FilteredPixels = Pixels & { original: Uint8ClampedArray; /** Each look's strength is already in the pixels. */ stacked?: boolean; /** Room added around the picture, in pixels, for stitches and shadows that reach past it. */ room?: number };
// Keep decoded/filtered working sets bounded on iPads, regardless of source upload size.
const sources = new PixelCache<Pixels>(24*1024*1024,4,p=>pixelBytes(p.data));
const thumbnails = new PixelCache<FilteredPixels>(16*1024*1024,64,p=>pixelBytes(p.data,p.original));
const artwork = new PixelCache<FilteredPixels>(32*1024*1024,4,p=>pixelBytes(p.data,p.original));
let worker: Worker | undefined;
let nextId = 0;
const requests = new Map<number, { resolve: (pixels: Uint8ClampedArray) => void; reject: (error: Error) => void }>();

/** `enlarge` redraws a small file bigger first, so stitches on it are sharp. A number is the longest side to grow to. */
export function sourcePixels(source: string, size: number, enlarge: boolean | number = false) {
  return sources.get(`${size}:${enlarge}:${source}`, async () => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.src = source;
    await image.decode();
    const ratio = Math.min(typeof enlarge==='number'?Math.max(1,enlarge/Math.max(image.naturalWidth,image.naturalHeight)):enlarge?12:1,size/Math.max(image.naturalWidth,image.naturalHeight),Math.sqrt(16_000_000/image.naturalWidth/image.naturalHeight));
    const width = Math.max(1, Math.round(image.naturalWidth * ratio));
    const height = Math.max(1, Math.round(image.naturalHeight * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Image processing is unavailable in this browser.');
    context.imageSmoothingQuality='high';
    context.drawImage(image, 0, 0, width, height);
    const data=context.getImageData(0,0,width,height).data;
    canvas.width=canvas.height=0;
    return {data,width,height};
  });
}

function processPixels(pixels: Pixels, settings: ImageFilterSettings, grade?: ImageGrade, original?: Uint8ClampedArray, materialScale?: number): Promise<Uint8ClampedArray> {
  if (typeof Worker === 'undefined') return Promise.resolve(grade ? applyImageGrade(pixels.data, pixels.width, pixels.height, grade) : applyImageLooks(pixels.data, pixels.width, pixels.height, settings, original, materialScale));
  if (!worker) {
    worker = new Worker(new URL('./imageFilter.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = event => {
      const request = requests.get(event.data.id);
      requests.delete(event.data.id);
      if (event.data.error) request?.reject(new Error(event.data.error));
      else request?.resolve(event.data.pixels);
    };
    worker.onerror = () => {
      for (const request of requests.values()) request.reject(new Error('Image filter processing failed. Choose the filter again to retry.'));
      requests.clear(); worker?.terminate(); worker = undefined;
    };
  }
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    const data = pixels.data.slice();
    requests.set(id, { resolve, reject });
    try {
      worker!.postMessage({ id, data, width: pixels.width, height: pixels.height, settings, grade, original, materialScale }, [data.buffer]);
    } catch (error) {
      requests.delete(id);
      reject(error);
    }
  });
}

/** One look renders at full strength and is blended when painted, so its strength slider is instant. Stacks render as set. */
export const cachedLooks = (settings: ImageFilterSettings): ImageFilterSettings => settings.layers?.length || settings.hidden || usesMaterial(settings) ? settings : { ...settings, intensity: 100 };

function padded(pixels: Pixels, room: number): Pixels {
  const width = pixels.width + room * 2, height = pixels.height + room * 2, data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < pixels.height; y++) data.set(pixels.data.subarray(y * pixels.width * 4, (y + 1) * pixels.width * 4), ((y + room) * width + room) * 4);
  return { data, width, height };
}
/** A colour over a picture is mixed in before its material, so stitches and shine stay visible. */
export function tintedLooks(settings: ImageFilterSettings | undefined, tint?: string): { settings?: ImageFilterSettings; tint?: string } {
  const colour = firstInk(tint);
  if (!settings || !colour || !usesMaterial(settings)) return { settings, tint };
  const looks = lookStack(settings), at = looks.findIndex(look => isMaterial(look.id));
  return { settings: lookSettings(looks.map((look, index) => index === at ? { ...look, tint: colour } : look)) };
}

export function filteredImagePixels(source: string, settings: ImageFilterSettings, size = 4096, imageGrade?: ImageGrade, enlarge = usesMaterial(settings)): Promise<FilteredPixels> {
  const full = cachedLooks(settings), looks = activeLooks(settings), material = usesMaterial(settings), stacked = Boolean(settings.layers?.length || settings.hidden || material), grade = gradeIsActive(imageGrade) ? imageGrade : undefined;
  const key = `${source}:${JSON.stringify([full,size,grade,enlarge&&!material])}`;
  return (size <= 256 ? thumbnails : artwork).get(key, async () => {
    // Retouching is kept as its own step, so changing an effect on top never paints every stroke again.
    const all = lookStack(settings), at = all.findIndex(look => look.id === 'retouch' && !look.hidden), later = at < 0 ? undefined : lookSettings(all.slice(at + 1));
    if (later && activeLooks(later).length) {
      const painted = await filteredImagePixels(source, lookSettings(all.slice(0, at + 1))!, size, grade, enlarge), space = materialNeedsRoom(later) ? Math.round(Math.max(painted.width, painted.height) * IMAGE_MATERIAL_ROOM) : 0;
      const base = space ? padded(painted, space) : painted, first = space ? padded({ data: painted.original, width: painted.width, height: painted.height }, space).data : painted.original;
      return { data: await processPixels(base, later, undefined, first, material ? Math.max(painted.width, painted.height) / MATERIAL_REFERENCE : undefined), width: base.width, height: base.height, original: first, stacked, room: space };
    }
    // Ink cut from a small picture is cut at a larger size, so its edge is a smooth line rather than steps.
    const file = await sourcePixels(source, size, enlarge || (looks.some(look => look.id === 'extract-light' || look.id === 'extract-dark') ? CUT_SIZE : false)), room = materialNeedsRoom(settings) ? Math.round(Math.max(file.width, file.height) * IMAGE_MATERIAL_ROOM) : 0, raw = room ? padded(file, room) : file;
    const original = grade ? { ...raw, data: await processPixels(raw, full, grade) } : raw;
    const data = !looks.length ? original.data : await processPixels(original, full, undefined, grade && looks.some(look => look.area) ? raw.data : undefined, material ? Math.max(file.width, file.height) / MATERIAL_REFERENCE : undefined);
    return { ...original, original: original.data, data, stacked, room };
  });
}

export function paintFilteredImage(canvas: HTMLCanvasElement, pixels: FilteredPixels, intensity: number) {
  const amount = pixels.stacked ? 1 : Math.max(0, Math.min(100, Number.isFinite(intensity) ? intensity : 100)) / 100;
  const data = amount===1?pixels.data:amount===0?pixels.original:new Uint8ClampedArray(pixels.data.length);
  if(amount!==0&&amount!==1)for (let index = 0; index < data.length; index += 4) {
    for (let channel = 0; channel < 3; channel++) data[index + channel] = pixels.original[index + channel] + (pixels.data[index + channel] - pixels.original[index + channel]) * amount;
    data[index + 3] = pixels.original[index + 3] + (pixels.data[index + 3] - pixels.original[index + 3]) * amount;
  }
  if(canvas.width!==pixels.width)canvas.width=pixels.width;
  if(canvas.height!==pixels.height)canvas.height=pixels.height;
  canvas.getContext('2d')!.putImageData(new ImageData(data.buffer instanceof ArrayBuffer ? data as Uint8ClampedArray<ArrayBuffer> : new Uint8ClampedArray(data), pixels.width, pixels.height), 0, 0);
}

/** Waits while effects are still being drawn, and says whether they finished. Failed effects show the plain picture, so they don't hold it up. */
export async function effectsDrawn(root: Element, timeout = 20000) {
  const deadline = performance.now() + timeout;
  const pending = () => root.querySelector('[data-image-filter-pending="true"], [data-text-effects-pending="true"]')
    || [...root.querySelectorAll<HTMLCanvasElement>('[data-warp-expected]')].some(canvas => canvas.dataset.warpReady !== canvas.dataset.warpExpected);
  while (pending()) { if (performance.now() > deadline) return false; await new Promise(resolve => setTimeout(resolve, 40)); }
  return true;
}

export async function waitForImageFilters(root: Element, timeout = 15000) {
  const deadline = performance.now() + timeout;
  while (true) {
    if (!root.isConnected) throw new Error('The artwork is no longer visible. Retry when the editor is open.');
    if (root.querySelector('[data-image-filter-error]')) throw new Error('An image filter could not be rendered. Retry it or choose Original before saving.');
    if (root.querySelector('[data-svg-font-error="true"]')) throw new Error('The selected typeface could not be exported. Retry or choose another font.');
    if (root.querySelector('[data-text-effects-error]')) throw new Error('Text effects could not be rendered. Retry or remove the effect before saving.');
    // A filtered child must finish its warp before its parent group can be captured.
    const pendingWarp = [...root.querySelectorAll<HTMLCanvasElement>('[data-warp-expected]')]
      .some(canvas => canvas.dataset.warpReady !== canvas.dataset.warpExpected);
    if (!root.querySelector('[data-image-filter-pending="true"], [data-text-effects-pending="true"], [data-svg-font-pending="true"], [data-drawing-ready="false"]') && !pendingWarp) return;
    if (performance.now() > deadline) throw new Error('Image filters, text effects or warped artwork are still rendering. Wait, then retry.');
    await new Promise(resolve => setTimeout(resolve, 20));
  }
}
