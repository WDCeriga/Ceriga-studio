import type { DesignElement } from '../../PrintStudioEditor';
import { createBrushTip } from '../../../../lib/brushTips';
import { loadCustomBrushes, storeCustomBrushes, type CustomBrush } from '../../../../lib/customBrushes';
import { normalizeCrop } from '../../../../lib/artworkCrop';
import { fitPenPath, mapShapePath } from '../../../../lib/artworkPathOperations';
import { filteredImagePixels, sourcePixels } from '../../../../lib/imageFilterRendering';
import { CUT_LOOKS, lookSettings, lookStack } from '../../../../lib/imageFilters';
import type { MaterialId } from '../../../../lib/printMaterials';
import { customPatternSettings, initialPatternSettings } from '../../../../lib/patternEditing';
import { noteColour } from '../../../../lib/recentColours';
import { materialOf, setMaterial } from '../../../../lib/artworkMaterial';
import { TRACE_DEFAULTS, expandTrace, runTraceWorker, tracePalette } from '../../../../lib/imageTracing';
import { isFlat, isSolid } from '../../../../lib/turnInto';
import type { cleanLines, contentBox, cutLinePath, findSheet, Pixels, TurnJob } from '../../../../lib/turnInto';
import type { ShapePath } from '../../../../lib/shapeGeometry';
import { setImageVersion } from '../../../../lib/assistant/artworkOps';
import { extractPalette } from './grade';
import type { PictureWords } from './wordActions';
import type { cutPieces, CutPiece, SplitMap, SplitMode } from '../../../../lib/splitObjects';

export type TurnKind = 'vector' | 'lines' | 'silhouette' | 'stencil' | 'sticker' | 'stitches' | 'gems' | 'pattern' | 'brush' | 'colours' | 'trim';
export type TurnResult = { elements?: DesignElement[]; selectedId?: string; message?: string; brush?: CustomBrush };

/** The heavy part runs off the page, so the editor never freezes. */
export function turn<T>(pixels: Pixels, job: TurnJob): Promise<T> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../../../../lib/turnInto.worker.ts', import.meta.url), { type: 'module' }), done = () => worker.terminate(), fail = () => { done(); reject(new Error('This picture could not be converted.')); };
    worker.onmessage = event => { if (event.data.error) fail(); else { done(); resolve(event.data.result as T); } }; worker.onerror = fail;
    worker.postMessage({ pixels: { data: pixels.data, width: pixels.width, height: pixels.height }, job });
  });
}
const toUrl = ({ data, width, height }: Pixels) => { const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height; canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0); return canvas; };

/** The picture as it is cut out and cropped now, without finishes on top. */
export async function visiblePixels(element: DesignElement, size: number, grade = element.imageGrade): Promise<Pixels> {
  const cut = lookSettings(lookStack(element.imageFilter).filter(look => CUT_LOOKS.includes(look.id) || look.id === 'retouch')) ?? { id: 'none' as const };
  const pixels = await filteredImagePixels(element.content, cut, size, grade), { width, height } = pixels, crop = normalizeCrop(element), data = new Uint8ClampedArray(pixels.data);
  const l = Math.floor(crop.cropLeft / 100 * width), r = Math.ceil((1 - crop.cropRight / 100) * width), t = Math.floor(crop.cropTop / 100 * height), b = Math.ceil((1 - crop.cropBottom / 100) * height);
  if (l || t || r < width || b < height) for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (x < l || x >= r || y < t || y >= b) data[(y * width + x) * 4 + 3] = 0;
  return { data, width, height };
}

/** Curves in picture pixels, placed exactly over the picture on the canvas. */
function shapeOver(element: DesignElement, path: ShapePath, size: { width: number; height: number }, pad: number, colour: string, layerName: string): DesignElement {
  const angle = element.rotation * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
  const world = mapShapePath(path, p => { const x = ((p.x - pad) / size.width - .5) * element.width * (element.flipHorizontal ? -1 : 1), y = ((p.y - pad) / size.height - .5) * element.height * (element.flipVertical ? -1 : 1); return { x: element.x + x * cos - y * sin, y: element.y + x * sin + y * cos }; });
  return { ...fitPenPath(world), id: crypto.randomUUID(), type: 'shape', content: 'custom-path', layerName, rotation: 0, color: colour, opacity: 100, shapeGeometry: 'bounds', shapeFilled: true, shapeFillColor: colour, shapeFillRule: 'evenodd', borderWidth: 0, side: element.side, behindTrims: element.behindTrims, frameId: element.frameId, printMethod: element.printMethod };
}
const beside = (elements: DesignElement[], id: string, next: DesignElement, below = false) => { const at = elements.findIndex(item => item.id === id); return [...elements.slice(0, below ? at : at + 1), next, ...elements.slice(below ? at : at + 1)]; };
/** The new layer takes the picture's place. The picture stays in Layers, hidden, so nothing is lost. */
const instead = (elements: DesignElement[], id: string, next: DesignElement) => beside(elements, id, next).map(item => item.id === id ? { ...item, hidden: true } : item);
const KEPT = 'The original is hidden in Layers.';

/** Puts a finish on a picture. A flat logo that still has its background loses it first, so the finish is on the logo and not on the box round it. */
export async function finishPicture(element: DesignElement, id: MaterialId | null): Promise<Partial<DesignElement> | null> {
  const patch = setMaterial(element, id); if (!patch || !id || materialOf(element) || element.imageGrade?.cutout) return patch;
  const pixels = await visiblePixels(element, 240).catch(() => null);
  return pixels && isSolid(pixels) && isFlat(pixels) ? { ...patch, imageGrade: { ...element.imageGrade, cutout: { id: 'remove-background', intensity: 100 } } } : patch;
}

/** `current` is read again after the wait, so edits made meanwhile are kept. */
export async function turnInto(kind: TurnKind, element: DesignElement, current: () => DesignElement[], ink: string): Promise<TurnResult> {
  // Stitches and gems swap: stones on top of thread only make a muddle.
  const finish = async (id: 'satin-embroidery' | 'crystal-gems', message: string): Promise<TurnResult> => {
    const on = materialOf(element) === id, patch = await finishPicture(element, on ? null : id), rows = current(), item = rows.find(row => row.id === element.id);
    return patch ? { elements: rows.map(row => row === item ? { ...row, ...patch } : row), selectedId: element.id, message: on ? undefined : message } : { message: 'This picture has all the effects it can hold. Remove one first.' };
  };
  if (kind === 'stitches') return finish('satin-embroidery', 'Adjust the thread in Effects.');
  if (kind === 'gems') return finish('crystal-gems', 'Change the stones in Effects.');
  if ((kind === 'silhouette' || kind === 'stencil' || kind === 'sticker') && (element.warp || element.perspective)) return { message: 'Reset the reshape on this picture first.' };
  if (kind === 'vector') {
    let pixels = await visiblePixels(element, 1000);
    // A flat logo on a plain box becomes the logo only, not the box.
    if (isSolid(pixels) && isFlat(pixels)) pixels = await visiblePixels({ ...element, imageGrade: { ...element.imageGrade, cutout: { id: 'remove-background', intensity: 100 } } }, 1000);
    const { width, height } = pixels, settings = { ...TRACE_DEFAULTS, colours: 16, autoColours: true, detail: 80, ignoreWhite: false };
    const { svg } = await runTraceWorker(new ImageData(new Uint8ClampedArray(pixels.data), width, height), settings);
    const made = expandTrace({ ...element, cropLeft: undefined, cropTop: undefined, cropRight: undefined, cropBottom: undefined, cropShape: undefined, imageGrade: undefined, imageVersions: undefined, imageTrace: { sourceImage: element.content, settings, svg, palette: tracePalette(svg), width, height } });
    const count = made.children?.length ?? 0, vector = { ...made, id: crypto.randomUUID(), layerName: `${(element.layerName ?? 'Picture').slice(0, 32)} vector` };
    return { elements: instead(current(), element.id, vector), selectedId: vector.id, message: `Now ${count} vector shape${count === 1 ? '' : 's'} that stay sharp at any size. ${KEPT}` };
  }
  if (kind === 'lines') {
    const made = await turn<ReturnType<typeof cleanLines>>(await sourcePixels(element.content, 2200), { kind: 'lines' });
    return { ...setImageVersion(current(), element.id, { content: toUrl(made).toDataURL('image/png'), label: 'Clean lines', pixels: { width: made.width, height: made.height } }), message: 'Lines cleaned. The original is under Versions.' };
  }
  const pixels = await visiblePixels(element, 1000), rows = current();
  if (kind === 'trim') {
    const box = await turn<ReturnType<typeof contentBox>>(pixels, { kind: 'trim' }); if (!box) return { message: 'There are no empty edges to trim.' };
    return { elements: current().map(item => item.id === element.id ? { ...item, cropLeft: box.x * 100, cropTop: box.y * 100, cropRight: (1 - box.x - box.width) * 100, cropBottom: (1 - box.y - box.height) * 100 } : item), selectedId: element.id };
  }
  if (kind === 'silhouette') {
    const path = await turn<ShapePath | null>(pixels, { kind: 'silhouette' }); if (!path) return { message: 'No clear shape was found. Try Remove background first.' };
    const shape = shapeOver(element, path, pixels, 0, ink, 'Silhouette'); return { elements: instead(current(), element.id, shape), selectedId: shape.id, message: KEPT };
  }
  if (kind === 'stencil') {
    const made = await turn<{ path: ShapePath | null; bridges: number }>(pixels, { kind: 'stencil', bridge: Math.max(5, Math.max(pixels.width, pixels.height) * .011) }); if (!made.path) return { message: 'No dark shapes were found for a stencil.' };
    const shape = shapeOver(element, made.path, pixels, 0, ink, 'Stencil'); return { elements: instead(current(), element.id, shape), selectedId: shape.id, message: `${made.bridges ? `${made.bridges} bridge${made.bridges > 1 ? 's' : ''} added so no piece falls out. ` : ''}${KEPT}` };
  }
  if (kind === 'sticker') {
    const made = await turn<ReturnType<typeof cutLinePath>>(pixels, { kind: 'cutline', gap: Math.max(pixels.width, pixels.height) * .025 }); if (!made) return { message: 'No clear edge was found. Try Remove background first.' };
    const shape = shapeOver(element, made.path, pixels, made.pad, '#ffffff', 'Sticker border'); // A picture that still has its background would cover the border.
    const cut = isSolid(pixels) ? { imageGrade: { ...element.imageGrade, cutout: { id: 'remove-background' as const, intensity: 100 } } } : {};
    return { elements: beside(current(), element.id, shape, true).map(item => item.id === element.id ? { ...item, ...cut } : item), selectedId: shape.id, message: 'Border added behind the picture.' };
  }
  if (kind === 'colours') {
    const colours = extractPalette(pixels.data, 6); colours.slice().reverse().forEach(colour => noteColour(colour)); return { message: `${colours.length} colours added to your recent colours.` };
  }
  const box = await turn<ReturnType<typeof contentBox>>(pixels, { kind: 'trim' }), sharp = await visiblePixels(element, 1600), whole = toUrl(sharp), canvas = document.createElement('canvas'), area = box ?? { x: 0, y: 0, width: 1, height: 1 };
  canvas.width = Math.max(1, Math.round(area.width * sharp.width)); canvas.height = Math.max(1, Math.round(area.height * sharp.height)); canvas.getContext('2d')!.drawImage(whole, -area.x * sharp.width, -area.y * sharp.height);
  const name = (element.layerName ?? 'Picture').slice(0, 32);
  if (kind === 'pattern') {
    const side = Math.max(element.width, element.height), id = crypto.randomUUID();
    const pattern = { ...initialPatternSettings('custom'), ...customPatternSettings({ src: canvas.toDataURL('image/png'), name, width: canvas.width, height: canvas.height }), id, type: 'pattern', content: 'custom', layerName: `${name} pattern`, x: element.x, y: element.y, width: side, height: side, rotation: 0, opacity: 100, side: element.side, behindTrims: element.behindTrims, frameId: element.frameId, printMethod: element.printMethod } as DesignElement;
    return { elements: instead(current(), element.id, pattern), selectedId: id, message: KEPT };
  }
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png')); if (!blob || !rows.length) throw new Error('This picture could not be made into a brush.');
  const tip = await createBrushTip(new File([blob], `${name}.png`, { type: 'image/png' })), brush: CustomBrush = { id: crypto.randomUUID(), name, base: 'pen', size: 80, grain: 0, settings: { brushTip: tip.id, brushTipFollow: false, brushSpacing: 110, brushRotation: 0, taperStart: 0, taperEnd: 0, texture: 'smooth' } };
  if (!storeCustomBrushes([brush, ...loadCustomBrushes()])) return { message: 'This brush could not be saved in your browser.' };
  return { brush, message: 'Brush ready. Draw to stamp it.' };
}

export const findPage = async (element: DesignElement) => turn<ReturnType<typeof findSheet>>(await sourcePixels(element.content, 500), { kind: 'sheet' });
export async function straighten(element: DesignElement, corners: { x: number; y: number }[], elements: () => DesignElement[]): Promise<TurnResult> {
  const flat = await turn<Pixels>(await sourcePixels(element.content, 3200), { kind: 'flatten', corners }), next = setImageVersion(elements(), element.id, { content: toUrl(flat).toDataURL('image/png'), label: 'Straightened', pixels: { width: flat.width, height: flat.height } });
  // Areas kept on the angled photo no longer point at the same things.
  const size = Math.sqrt(element.width * element.height * flat.width / flat.height);
  return { elements: next.elements.map(item => item.id === element.id ? { ...item, width: size, height: size * flat.height / flat.width, cropLeft: 0, cropTop: 0, cropRight: 0, cropBottom: 0, savedAreas: undefined } : item), selectedId: element.id };
}

/** Colour changes stay editable on every new layer, so the pieces are cut from the picture before them. */
export const onlyCut = (element: DesignElement) => element.imageGrade?.cutout ? { cutout: element.imageGrade.cutout } : undefined;
export const splitIssue = (element: DesignElement) => element.warp || element.perspective ? 'Reset the reshape on this picture first.' : element.eraseContours?.length ? 'This picture has rubbed-out parts. Split it before using the eraser.' : null;
export const findObjects = async (element: DesignElement, detail: number, mode?: SplitMode) => turn<SplitMap>(await visiblePixels(element, 560, onlyCut(element)), { kind: 'pieces', detail, mode });
/** Every object becomes its own picture layer in the same place, with what was behind it filled in. */
export async function splitObjects(element: DesignElement, map: SplitMap, objects: number[][], current: () => DesignElement[], redraw?: (source: string, outline: { x: number; y: number }[][]) => Promise<string | null>, words?: PictureWords): Promise<TurnResult> {
  let pixels = await visiblePixels(element, 2600, onlyCut(element)); const lines = words?.lines.filter(word => word.on && word.text.trim()) ?? [];
  // The words come out first and turn into text, so the rest is split without them.
  if (lines.length) { const lifted = await turn<Pixels & { left: number[] }>(pixels, { kind: 'lift', lines: lines.map(word => word.line), from: { width: words!.width, height: words!.height }, map }); pixels = lifted; objects = objects.map(list => list.filter(piece => lifted.left[piece] > .4)).filter(list => list.length); }
  const texts = lines.length ? await (await import('./wordActions')).wordLayers(element, words!) : [], made = objects.length ? await turn<ReturnType<typeof cutPieces>>(pixels, { kind: 'split', map, objects }) : { pieces: [], behind: texts.length ? pixels.data : null, outline: [] }; if (!made.pieces.length && !texts.length) return { message: 'Those parts are empty. Pick others.' };
  const angle = element.rotation * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle), looks = lookStack(element.imageFilter).filter(look => !CUT_LOOKS.includes(look.id) && look.id !== 'retouch' && look.id !== 'area-clear' && !look.area), { cutout: _, ...grade } = element.imageGrade ?? {};
  const layer = (piece: Pick<CutPiece, 'x' | 'y' | 'width' | 'height'>, content: string, layerName: string): DesignElement => {
    const x = ((piece.x + piece.width / 2) / pixels.width - .5) * element.width * (element.flipHorizontal ? -1 : 1), y = ((piece.y + piece.height / 2) / pixels.height - .5) * element.height * (element.flipVertical ? -1 : 1);
    return { ...element, id: crypto.randomUUID(), layerName, content, x: element.x + x * cos - y * sin, y: element.y + x * sin + y * cos, width: piece.width / pixels.width * element.width, height: piece.height / pixels.height * element.height, imagePixels: { width: piece.width, height: piece.height },
      imageFilter: lookSettings(looks), imageGrade: Object.keys(grade).length ? grade : undefined, imageVersions: undefined, savedAreas: undefined, cropLeft: 0, cropTop: 0, cropRight: 0, cropBottom: 0, cornerRadius: undefined, artworkFade: undefined, locked: false, hidden: false };
  };
  const whole = { x: 0, y: 0, width: pixels.width, height: pixels.height }; let behind = made.behind && toUrl({ ...whole, data: made.behind }).toDataURL('image/png'), kept = false;
  if (behind && redraw) { const better = await redraw(behind, made.outline).catch(error => { if ((error as Error)?.name === 'AbortError') throw error; kept = true; return null; }); if (better) behind = better; }
  const layers = [...(behind ? [layer(whole, behind, 'Background')] : []), ...made.pieces.map((piece, i) => layer(piece, toUrl(piece).toDataURL('image/png'), `Object ${i + 1}`)), ...texts], rows = current(), at = rows.findIndex(item => item.id === element.id); if (at < 0 || rows[at].content !== element.content) return { message: 'The picture changed while it was being split, so nothing was replaced.' };
  return { elements: [...rows.slice(0, at), { ...rows[at], hidden: true }, ...layers, ...rows.slice(at + 1)], selectedId: layers.at(-1)!.id, message: `${made.pieces.length ? `${made.pieces.length} object${made.pieces.length > 1 ? 's' : ''} on ${made.pieces.length > 1 ? 'their' : 'its'} own layer${made.pieces.length > 1 ? 's' : ''}. ` : ''}${texts.length ? `${texts.length} line${texts.length > 1 ? 's' : ''} of words you can edit. ` : ''}${kept ? 'The background could not be redrawn, so it was filled softly. ' : ''}${KEPT}` };
}
