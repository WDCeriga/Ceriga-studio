import {resolveArtworkClips} from './artworkClipping';
/** Turns artwork into print films: draws it at print resolution, splits it into inks and packs the files. */
import type { DesignElement } from '../components/builder/PrintStudioEditor';
import { DesignGroupArtwork } from '../components/builder/printsStudio/DesignGroupArtwork';
import { waitForDrawingReplay } from '../components/builder/printsStudio/DrawingArtwork';
import { ArtworkExportContext, ArtworkResolutionContext } from '../components/builder/printsStudio/ArtworkResolutionContext';
import { ArtworkSurfaceContext } from '../components/builder/printsStudio/ArtworkSurfaceContext';
import { GarmentPatternReliefContext, GarmentPrintTextureContext } from '../components/builder/printsStudio/GarmentPrintTexture';
import { artworkEffectPadding } from './textEffectRendering';
import { waitForImageFilters } from './imageFilterRendering';
import { captureMounted } from './techPack/assets';
import { fileSafe, makeZip } from './techPack/zip';
import { inkLayerOf, inkName, isBase, isInkGroup, printColours } from './printColours';
import { alphaCover, DEFAULT_FILM, filmDpi, inkBox, type FilmJob, type FilmSettings, type Plate, type Sheet } from './printSeparations';

/** Ink only: material previews, tracing guides and hidden layers are not printed. */
const inkOnly = (element: DesignElement): DesignElement => ({ ...element, printMethod: undefined, artworkFinish: undefined, logoTrace: undefined, children: element.children?.map(inkOnly) });
export const printable = (elements: DesignElement[]) => elements.filter(element => !element.hidden && !element.tracingReference && element.type !== 'distress');

/** The artwork on a clear ground, with room for shadows and outlines that reach past its frame. */
function layout(elements: DesignElement[]) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const element of elements) {
    const pad = artworkEffectPadding(element) + Math.max(element.width, element.height) * .04, turn = (element.rotation || 0) * Math.PI / 180, cos = Math.abs(Math.cos(turn)), sin = Math.abs(Math.sin(turn));
    const quad = element.perspective?.flatMap(point => [Math.abs(point.x - .5), Math.abs(point.y - .5)]) ?? [], reach = Math.max(element.warp || element.perspective ? .5 : 0, ...quad.map(far => far - .5)) * Math.max(element.width, element.height) + pad, w = (element.width * cos + element.height * sin) / 2 + reach, h = (element.width * sin + element.height * cos) / 2 + reach;
    left = Math.min(left, element.x - w); right = Math.max(right, element.x + w); top = Math.min(top, element.y - h); bottom = Math.max(bottom, element.y + h);
  }
  return { left, top, width: right - left, height: bottom - top };
}

/** Draws the artwork `perUnit` pixels to each design unit. */
async function draw(elements: DesignElement[], perUnit: number, box = layout(elements)): Promise<ImageData> {
  const css = 1000 / Math.max(box.width, box.height), width = box.width * css, height = box.height * css, ratio = perUnit / css;
  const group = { id: 'print-files', type: 'group', content: 'print-files', x: 0, y: 0, width, height, rotation: 0, groupSourceWidth: box.width, groupSourceHeight: box.height,
    children: elements.map(element => ({ ...inkOnly(element), x: element.x - box.left, y: element.y - box.top })) } as DesignElement;
  const canvas = await captureMounted(<div style={{ width, height }}><ArtworkExportContext.Provider value={true}><ArtworkSurfaceContext.Provider value={null}><GarmentPrintTextureContext.Provider value={null}><GarmentPatternReliefContext.Provider value={null}><ArtworkResolutionContext.Provider value={Math.max(1, ratio)}>
    <DesignGroupArtwork element={group} />
  </ArtworkResolutionContext.Provider></GarmentPatternReliefContext.Provider></GarmentPrintTextureContext.Provider></ArtworkSurfaceContext.Provider></ArtworkExportContext.Provider></div>,
  { width, height }, host => Boolean(host.querySelector('[data-group-child]')), ratio, async host => { await waitForImageFilters(host, 60000); await waitForDrawingReplay(host); });
  if (!canvas) throw new Error('The artwork could not be drawn. Try again.');
  return canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, canvas.width, canvas.height);
}
/** One artwork on its own, about 3600 px on the long side, on a clear ground: the ink, without the fabric or stitch preview. */
export async function artworkFile(element: DesignElement, elements: DesignElement[] = [element]) {
  element = resolveArtworkClips(element, elements);
  const shown = [{ ...element, hidden: false }], box = layout(shown), all = await draw(shown, 3600 / Math.max(box.width, box.height), box), ink = inkBox(all.data, all.width, all.height);
  if (!ink) return undefined;
  const canvas = document.createElement('canvas'); canvas.width = ink.width; canvas.height = ink.height;
  canvas.getContext('2d')!.putImageData(all, -ink.x, -ink.y);
  return { src: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height };
}
function cut(image: ImageData, box: { x: number; y: number; width: number; height: number }) {
  const out = new Uint8ClampedArray(box.width * box.height * 4);
  for (let y = 0; y < box.height; y++) { const from = ((box.y + y) * image.width + box.x) * 4; out.set(image.data.subarray(from, from + box.width * 4), y * box.width * 4); }
  return out;
}

export type PrintSource = { data: Uint8ClampedArray; width: number; height: number; /** The inked area in design units. */ unitsWide: number; unitsHigh: number; /** A split picture keeps its own ink layers. */ plates?: Plate[] };
/** Artwork as pixels, cut to its ink. A picture already split into inks is read one layer at a time, so nothing is guessed. */
export async function readArtwork(elements: DesignElement[], perUnit: (box: { width: number; height: number }) => number): Promise<PrintSource> {
  const shown = printable(elements); if (!shown.length) throw new Error('This artwork is hidden. Show it to make print files.');
  const box = layout(shown), scale = perUnit(box), all = await draw(shown, scale, box), ink = inkBox(all.data, all.width, all.height);
  if (!ink) throw new Error('There is nothing to print here.');
  const source: PrintSource = { data: cut(all, ink), width: ink.width, height: ink.height, unitsWide: ink.width / scale, unitsHigh: ink.height / scale }, split = shown[0];
  if (shown.length === 1 && isInkGroup(split)) {
    source.plates = [];
    for (const child of split.children!.filter(child => !child.hidden)) {
      const own = await draw([{ ...split, opacity: 100, children: split.children!.map(item => item === child ? item : { ...item, hidden: true }) }], scale, box), colour = inkLayerOf(child)?.inkColor ?? '#171717';
      source.plates.push({ name: child.layerName ?? `${inkName(colour)} ink`, colour, base: isBase(child) || undefined, cover: alphaCover(cut(own, ink)) });
    }
  }
  return source;
}
export const previewScale = (box: { width: number; height: number }) => 1200 / Math.max(box.width, box.height);

export type PrintFilesRequest = { title: string; elements: DesignElement[]; /** Printed width of the ink, in cm. */ widthCm: number; preview: PrintSource; colours: { colour: string; name: string; keep: boolean }[]; film: FilmSettings; base: boolean; ground?: string; inkNames?: Record<string, string> };
/** Drawn again at print resolution, then separated in a worker so the page stays usable. */
export async function printFiles(request: PrintFilesRequest): Promise<{ path: string; data: Uint8Array }[]> {
  const { preview, widthCm } = request, widthMm = widthCm * 10, heightMm = widthMm * preview.unitsHigh / preview.unitsWide, dpi = filmDpi(widthMm, heightMm);
  // The whole drawing, margins included, has to fit in one picture.
  const source = await readArtwork(request.elements, box => Math.min(dpi / 25.4 * widthMm / preview.unitsWide, Math.sqrt(16_000_000 / box.width / box.height), 16000 / Math.max(box.width, box.height)));
  const sheet: Sheet = { width: source.width, height: source.height, widthMm };
  const job: FilmJob = { title: request.title, sheet, film: request.film, ground: request.ground, base: request.base, inkNames: request.inkNames, ...(source.plates ? { plates: source.plates } : { picture: { data: source.data, colours: request.colours } }) };
  const worker = new Worker(new URL('./printSeparations.worker.ts', import.meta.url), { type: 'module' });
  try {
    return await new Promise((resolve, reject) => {
      worker.onmessage = event => event.data.files ? resolve(event.data.files) : reject(new Error(event.data.error));
      worker.onerror = () => reject(new Error('The print files could not be made. Try again.'));
      worker.postMessage(job, [...new Set([job.picture?.data.buffer, ...(job.plates ?? []).map(plate => plate.cover.buffer)].filter(Boolean))] as Transferable[]);
    });
  } finally { worker.terminate(); }
}
export async function printFilesZip(request: PrintFilesRequest) {
  const name = fileSafe(request.title, 'Artwork'), files = await printFiles(request);
  return { blob: makeZip(files.map(file => ({ path: `${name} print files/${file.path}`, data: file.data }))), fileName: `${name} print files.zip` };
}

/** Films with the usual settings, for the tech pack folder. */
export async function standardFilms(element: DesignElement, title: string, unitsPerCm: number, ground?: string) {
  const preview = await readArtwork([element], previewScale), found = printColours(preview.data);
  const dark = ground ? [1, 3, 5].reduce((sum, at, i) => sum + parseInt(ground.slice(at, at + 2), 16) * [.299, .587, .114][i], 0) < 140 : false;
  return printFiles({ title, elements: [element], widthCm: preview.unitsWide / unitsPerCm, preview, colours: namedColours(found.colours), ground, base: preview.plates ? preview.plates.some(plate => plate.base) : dark, film: { ...DEFAULT_FILM, mode: found.suggested > 6 ? 'dots' : 'solid' } });
}
/** Two inks can share a name, so later ones are numbered. */
export function namedColours(colours: string[], left: string[] = []) {
  const used = new Map<string, number>();
  return colours.map(colour => { const name = `${inkName(colour)} ink`, count = (used.get(name) ?? 0) + 1; used.set(name, count); return { colour, name: count > 1 ? `${name} ${count}` : name, keep: !left.includes(colour) }; });
}
