import type { ImportedGarment } from '../../../data/importedGarment';

type View = 'front' | 'back';
const CELLS = 256;
const cloth = (garment: ImportedGarment, view: View) => garment.parts.filter(part => part.view === view && part.colorable && part.svg && !/construction.?ink|stitch/i.test(part.id));

/** Which part each point of the drawing belongs to, small parts over large ones. */
async function partMap(parts: ImportedGarment['parts']) {
  const owner = new Int16Array(CELLS * CELLS).fill(-1), canvas = document.createElement('canvas'); canvas.width = canvas.height = CELLS;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  for (const [index, part] of parts.entries()) {
    const image = new Image(); image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(part.svg)}`;
    await image.decode(); context.clearRect(0, 0, CELLS, CELLS); context.drawImage(image, 0, 0, CELLS, CELLS);
    const pixels = context.getImageData(0, 0, CELLS, CELLS).data;
    for (let p = 0; p < owner.length; p++) if (pixels[p * 4 + 3] > 127) owner[p] = index;
  }
  return owner;
}

/** A side drawn again keeps the colours and fabrics it had: each new part takes them from the old part it lies on. */
export async function carryLook(before: ImportedGarment, after: ImportedGarment, view: View): Promise<ImportedGarment> {
  const old = cloth(before, view).sort((a, b) => b.area - a.area), fresh = cloth(after, view);
  if (!old.length || !fresh.length) return after;
  try {
    const was = await partMap(old), now = await partMap(fresh), carriedFrom: Record<string, string> = {}, look = new Map<string, { color: string; sourceColor?: string }>();
    fresh.forEach((part, index) => {
      const votes = new Map<number, number>();
      for (let p = 0; p < now.length; p++) if (now[p] === index && was[p] >= 0) votes.set(was[p], (votes.get(was[p]) ?? 0) + 1);
      // A part of the same kind wins a close call: a new cuff takes the old cuff's colour, not the sleeve's.
      const best = [...votes].sort((a, b) => b[1] * (old[b[0]].semanticType === part.semanticType ? 2 : 1) - a[1] * (old[a[0]].semanticType === part.semanticType ? 2 : 1))[0];
      const source = best ? old[best[0]] : old.find(item => item.semanticType === part.semanticType) ?? old[0];
      carriedFrom[part.id] = source.id; look.set(part.id, { color: source.color, ...(source.sourceColor ? { sourceColor: source.sourceColor } : {}) });
    });
    return { ...after, carriedFrom, parts: after.parts.map(part => look.has(part.id) && part.view === view ? { ...part, ...look.get(part.id)! } : part) };
  } catch { return after; }
}

/** The colours the customer's words gave to parts beat what the picture shows. */
export const wantedColours = (garment: ImportedGarment, view: View): ImportedGarment => ({ ...garment,
  parts: garment.parts.map(part => part.view === view && part.colorable && /^#[0-9a-f]{6}$/i.test(part.wantedColour ?? '') ? { ...part, color: part.wantedColour!, sourceColor: part.wantedColour! } : part) });

/** The colour the words gave to most of the garment, when they named one for its main cloth. */
export function wantedMain(garment: ImportedGarment, view: View): string | undefined {
  const parts = cloth(garment, view), total = parts.reduce((sum, part) => sum + part.area, 0), share = new Map<string, number>();
  for (const part of parts) if (part.wantedColour) share.set(part.wantedColour, (share.get(part.wantedColour) ?? 0) + part.area);
  const [best] = [...share].sort((a, b) => b[1] - a[1]);
  return best && best[1] > total * .4 ? best[0] : undefined;
}
