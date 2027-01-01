import type { ResolvedGarmentLayer } from '../../../data/garmentSvgCatalog';
import { fabricRings } from '../../../data/regularConstruction';
import { tintPotraceSvg } from '../../../lib/tshirtSvgUtils';
import { washSvg, type GarmentWash, type WashBounds } from '../../../data/garmentWash';

/** The customer's own garment, split so a wash can be drawn between its cloth and its seams. */
export type WashProduct = { under: string; cloth: string; over: string; bounds: WashBounds; viewBox: string; base: string };
/** Seam drawings keep the garment's own coordinates whatever part of it the picture shows. */
const ink = (raw: string, colour: string) => tintPotraceSvg(raw, colour, 'detail').replace(/<\?xml[^>]*>|<!DOCTYPE[^>]*>/gi, '').replace(/<svg\b([^>]*)>/, (_tag, rest: string) => `<svg${rest.replace(/\s(?:width|height|x|y|class|style)="[^"]*"/gi, '')} width="2048" height="2048">`);
const hex = (value: unknown): value is string => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);

/** `stitched: false` leaves its thread out, for pictures that sew their own. */
export function washProduct(layers: ResolvedGarmentLayer[], base: string, partColors?: Partial<Record<string, string>>, stitched = true): WashProduct | undefined {
  const sorted = layers.filter(layer => stitched || !/stitch/i.test(layer.id)).sort((a, b) => a.zIndex - b.zIndex), body = sorted.find(layer => layer.id === 'base')?.zIndex ?? sorted.find(layer => layer.kind === 'solid')?.zIndex ?? 0;
  const cloth: string[] = []; let under = '', over = '', minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const layer of sorted) {
    if (layer.kind !== 'solid') { over += ink(layer.svgRaw, hex(layer.tint) && /stitch/i.test(layer.id) ? layer.tint : '#141414'); continue; }
    const d = fabricRings(layer.svgRaw).map(ring => 'M' + ring.map(p => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L') + 'Z').join('');
    if (!d) continue;
    const fill = [partColors?.[layer.id], layer.tint].find(hex) ?? base, path = `<path fill-rule="evenodd" d="${d}" fill="${fill}"/>`;
    // Linings and the inside of the neck are not washed: behind the body they sit under it, otherwise over the wash.
    if (layer.fabricRegion?.interior || layer.id === 'innerBackNeck') { if (layer.zIndex <= body) under += path; else over += `<path fill-rule="evenodd" d="${d}" fill="${fill}"/>`; }
    else { under += path; cloth.push(`<path fill-rule="evenodd" d="${d}"/>`);
      for (const ring of fabricRings(layer.svgRaw)) for (const p of ring) { minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); } }
    if (layer.constructionSvg) over += ink(layer.constructionSvg, '#141414');
  }
  if (!cloth.length || maxX <= minX) return undefined;
  const size = Math.max(maxX - minX, maxY - minY) * 1.1, x = (minX + maxX - size) / 2, y = (minY + maxY - size) / 2;
  return { under, over, base, bounds: { minX, minY, maxX, maxY }, viewBox: [x, y, size, size].map(Math.round).join(' '),
    cloth: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"><g transform="matrix(1 0 0 1 0 0)" fill="#000000">${cloth.join('')}</g></svg>` };
}
export const washedProduct = (product: WashProduct, wash: GarmentWash, view: 'front' | 'back', id: string) =>
  product.under + washSvg(product.cloth, product.base, product.bounds, 'base', wash, view, id) + product.over;
