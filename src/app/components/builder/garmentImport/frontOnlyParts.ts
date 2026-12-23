import type { ImportedGarment } from '../../../data/importedGarment';

const HAT_WITH_PEAK = /\b(cap|peaked|visor|snapback|trucker)\b/i;

/** Parts that stick out at the front of a hat, so they cannot be seen from behind. A bucket hat's brim goes all the way round and stays. */
export function frontOnlyPartIds(garment: ImportedGarment): string[] {
  const type = garment.manifest.garmentType.replace(/[-_]/g, ' ');
  if (!/\b(cap|hat|beanie|visor|snapback|trucker)\b/i.test(type)) return [];
  const name = HAT_WITH_PEAK.test(type) ? /\b(peak|visor|bill|brim)\b/i : /\b(peak|visor|bill)\b/i;
  return garment.parts.filter(part => part.view === 'front' && part.colorable && name.test(part.userFacingName ?? '')).map(part => part.id);
}

const load = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = () => reject(new Error('part')); image.src = src; });
const LINE = 10;

/**
 * The front drawing (base64 PNG) without its front-only parts, for drawing the back from. The image AI copies
 * what it is shown, so a peak has to be gone from the picture, not just mentioned. Returns the drawing as it was
 * when there is nothing to remove or the removal does not look right.
 */
export async function drawingForBack(garment: ImportedGarment | undefined, drawing: string): Promise<string> {
  const hidden = new Set(garment ? frontOnlyPartIds(garment) : []);
  if (!garment || !hidden.size) return drawing;
  const kept = garment.parts.filter(part => part.view === 'front' && part.colorable && part.svg && !hidden.has(part.id) && !/construction.?ink|stitch/i.test(part.id));
  if (!kept.length) return drawing;
  try {
    const source = await load(`data:image/png;base64,${drawing}`);
    const canvas = (): [HTMLCanvasElement, CanvasRenderingContext2D] => { const made = document.createElement('canvas'); made.width = source.naturalWidth; made.height = source.naturalHeight; return [made, made.getContext('2d', { willReadFrequently: true })!]; };
    const [shape, shapes] = canvas(), [page, paint] = canvas(), { width, height } = page;
    for (const part of kept) {
      const url = URL.createObjectURL(new Blob([part.svg], { type: 'image/svg+xml' }));
      try { shapes.drawImage(await load(url), 0, 0, width, height); } finally { URL.revokeObjectURL(url); }
    }
    // Everything the other parts cover, grown by a line's width so their own outlines stay.
    const reach = LINE * width / 2048;
    for (let step = 0; step < 16; step++) paint.drawImage(shape, Math.cos(step * Math.PI / 8) * reach, Math.sin(step * Math.PI / 8) * reach);
    paint.drawImage(shape, 0, 0);
    const alpha = paint.getImageData(0, 0, width, height).data;
    let covered = 0; for (let i = 3; i < alpha.length; i += 4) if (alpha[i] > 128) covered++;
    if (covered < width * height * .05) return drawing;
    paint.globalCompositeOperation = 'source-in'; paint.drawImage(source, 0, 0);
    paint.globalCompositeOperation = 'destination-over'; paint.fillStyle = '#fff'; paint.fillRect(0, 0, width, height);
    return page.toDataURL('image/png').split(',')[1];
  } catch { return drawing; }
}
