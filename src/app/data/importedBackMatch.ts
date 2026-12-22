import type { ImportedGarment, ImportedPart } from './importedGarment';

const SIZE = 128, HARDWARE = ['zip', 'button', 'rivet', 'label', 'decoration', 'pocket'];
type Shape = { path?: string; svg: string };
const cache = new WeakMap<ImportedGarment['parts'], Map<string, string>>();

/** The part's own area as a small black and white picture, so two sides can be laid over each other. */
function footprint(part: ImportedPart, mirrored = false): Uint8Array | null {
  const { path, svg } = part as unknown as Shape, box = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg ?? '');
  if (!path || !box) return null;
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = SIZE;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  if (mirrored) { context.translate(SIZE, 0); context.scale(-1, 1); }
  context.scale(SIZE / Number(box[1]), SIZE / Number(box[2]));
  context.fill(new Path2D(path), 'evenodd');
  const pixels = context.getImageData(0, 0, SIZE, SIZE).data, mask = new Uint8Array(SIZE * SIZE);
  for (let i = 0; i < mask.length; i++) mask[i] = pixels[i * 4 + 3] > 90 ? 1 : 0;
  return mask;
}

/**
 * For a back drawn from the front: the front part lying in the same place as each back part. On a patchwork garment the
 * names say little ("upper back panel"), but the panels sit where they do on the front, or mirrored when seen from behind.
 */
export function backPartsByPlace(garment: ImportedGarment): Map<string, string> {
  const known = cache.get(garment.parts);
  if (known) return known;
  const result = new Map<string, string>();
  cache.set(garment.parts, result);
  if (!garment.manifest.backView?.inference || typeof document === 'undefined') return result;
  const usable = garment.parts.filter(part => part.colorable && !HARDWARE.includes(part.semanticType));
  const fronts = usable.filter(part => part.view === 'front').flatMap(part => { const mask = footprint(part); return mask ? [{ id: part.id, mask }] : []; });
  const match = (mirrored: boolean) => {
    const pairs: [string, string][] = []; let score = 0;
    for (const back of usable) {
      if (back.view !== 'back') continue;
      const mask = footprint(back, mirrored), area = mask?.reduce((sum, on) => sum + on, 0) ?? 0;
      if (!mask || !area) continue;
      let best = '', most = 0;
      for (const front of fronts) { let shared = 0; for (let i = 0; i < mask.length; i++) shared += mask[i] & front.mask[i]; if (shared > most) { most = shared; best = front.id; } }
      score += most;
      if (most / area >= .3) pairs.push([back.id, best]);
    }
    return { pairs, score };
  };
  const turned = match(true), same = garment.manifest.backView.inference.mirrored ? turned : match(false);
  (turned.score > same.score * 1.05 ? turned : same).pairs.forEach(([back, front]) => result.set(back, front));
  return result;
}
