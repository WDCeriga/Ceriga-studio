import type { DesignElement } from '../../PrintStudioEditor';
import { addLook, lookStack, MAX_LOOKS, type ImageLook } from '../../../../lib/imageFilters';
import { sourcePixels } from '../../../../lib/imageFilterRendering';
import { areaCover, blendArea, coverBox, type ImageArea } from '../../../../lib/imageArea';

export const effectsFull = (element: DesignElement) => lookStack(element.imageFilter).length >= MAX_LOOKS;
export const areaLook = (element: DesignElement, look: ImageLook): Partial<DesignElement> => ({ imageFilter: addLook(element.imageFilter, look) });
/** A new layer holding only the chosen part. The rest is hidden, not deleted, so the area can still be changed. */
export const copyArea = (element: DesignElement, area: ImageArea, id: string): DesignElement =>
  ({ ...element, ...areaLook(element, { id: 'area-clear', intensity: 100, area: { ...area, invert: area.invert ? undefined : true } }), id, locked: false, layerName: `${element.layerName ?? 'Picture'} part` });

/** Sends only the part around the area to the AI, then puts back the change inside the area. Everything else keeps its own pixels. */
export async function changeArea(source: string, area: ImageArea, change: string, signal: AbortSignal) {
  const raw = await sourcePixels(source, 4096), { width, height } = raw;
  const soft: ImageArea = { ...area, feather: Math.max(area.feather ?? 0, 6) }, cover = areaCover(soft, raw.data, width, height), box = coverBox(cover, width, height);
  if (!box) throw new Error('Choose an area first.');
  const room = Math.max(box.width, box.height) * .35, x = Math.max(0, Math.floor(box.x - room)), y = Math.max(0, Math.floor(box.y - room));
  const w = Math.min(width, Math.ceil(box.x + box.width + room)) - x, h = Math.min(height, Math.ceil(box.y + box.height + room)) - y;
  const canvas = document.createElement('canvas'), context = canvas.getContext('2d', { willReadFrequently: true })!; canvas.width = w; canvas.height = h;
  context.putImageData(new ImageData(new Uint8ClampedArray(raw.data), width, height), -x, -y);
  const at = (start: number, size: number, all: number) => Math.round((start + size / 2) / all * 100);
  const { editImage } = await import('../../../assistant/transport');
  const edited = await editImage({ source: canvas.toDataURL('image/png'), change: `${change}. Only change the part centred ${at(box.x - x, box.width, w)}% from the left and ${at(box.y - y, box.height, h)}% from the top; leave the rest exactly as it is.` }, signal);
  const picture = new Image(); picture.src = edited.image; await picture.decode();
  context.clearRect(0, 0, w, h); context.drawImage(picture, 0, 0, w, h);
  const part = context.getImageData(0, 0, w, h).data, changed = new Uint8ClampedArray(raw.data);
  for (let row = 0; row < h; row++) for (let col = 0; col < w; col++) {
    const to = ((y + row) * width + x + col) * 4, from = (row * w + col) * 4;
    changed[to] = part[from]; changed[to + 1] = part[from + 1]; changed[to + 2] = part[from + 2];
    // When the AI fills in an empty background, the picture keeps its own cut-out shape.
    changed[to + 3] = edited.transparent ? part[from + 3] : Math.min(part[from + 3], raw.data[to + 3]);
  }
  canvas.width = width; canvas.height = height;
  context.putImageData(new ImageData(blendArea(raw.data, changed, cover) as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0);
  return { content: canvas.toDataURL('image/png'), pixels: { width, height } };
}
