import { getPotraceSvgBBox, getPotraceSvgBBoxFast, isValidBBox, type PotraceSvgBBox } from '../../lib/tshirtSvgUtils';
import type { ImportedGarment } from '../../data/importedGarment';
import type { ResolvedGarmentLayer } from '../../data/garmentSvgCatalog';

export function garmentPreviewLayerBounds(layer: Pick<ResolvedGarmentLayer, 'id' | 'svgRaw' | 'assetId'>, importedGarment?: ImportedGarment): PotraceSvgBBox | null {
  const part = importedGarment?.parts.find(part => part.id === layer.id);
  if (part) {
    // Imported polygons/paths need not contain the transformed group required by the Potrace measurer.
    const outlineBounds = part.outline?.length ? [
      Math.min(...part.outline.map(point => point[0])), Math.min(...part.outline.map(point => point[1])),
      Math.max(...part.outline.map(point => point[0])), Math.max(...part.outline.map(point => point[1])),
    ] : undefined;
    for (const bounds of [part.geometryBounds, outlineBounds, part.bounds]) {
      if (!bounds || bounds.length !== 4 || !bounds.every(Number.isFinite)) continue;
      const [minX, minY, maxX, maxY] = bounds.map(value => value * 2048);
      if (maxX > minX && maxY > minY) return { minX, minY, maxX, maxY, centerX: (minX + maxX) / 2, centerY: (minY + maxY) / 2 };
    }
  }
  if (layer.assetId?.startsWith('studio-tank:') || layer.assetId?.startsWith('studio-hoodie:') || layer.assetId?.startsWith('studio-sweatpants:')) {
    // These editable paths carry their own transforms instead of a Potrace group transform.
    const markup = layer.svgRaw.replace(/(<svg[^>]*>)([\s\S]*)(<\/svg>)/,
      '$1<g transform="scale(1 1)">$2</g>$3');
    return getPotraceSvgBBoxFast(markup);
  }
  const measured = getPotraceSvgBBox(layer.svgRaw);
  if (measured && isValidBBox(measured)) return measured;
  // Uploaded parts are plain paths in the 2048 drawing, without a Potrace group transform.
  if (!/<g[^>]*\stransform=/.test(layer.svgRaw)) return getPotraceSvgBBoxFast(layer.svgRaw.replace(/(<svg[^>]*>)([\s\S]*)(<\/svg>)/, '$1<g transform="scale(1 1)">$2</g>$3'));
  return measured;
}

export function garmentPreviewBounds(candidates: (PotraceSvgBBox | null)[]) {
  const bounds = candidates.filter((bound): bound is PotraceSvgBBox => bound !== null && isValidBBox(bound));
  return bounds.length ? {
    minX: Math.min(...bounds.map(bound => bound.minX)),
    minY: Math.min(...bounds.map(bound => bound.minY)),
    maxX: Math.max(...bounds.map(bound => bound.maxX)),
    maxY: Math.max(...bounds.map(bound => bound.maxY)),
  } : undefined;
}

const measuredDom = new Map<string, PotraceSvgBBox | null>();
/**
 * The true drawn bounds of a garment layer in the 2048 drawing, measured by the browser (all nested transforms
 * applied). Used where position must match what the user sees, e.g. centring a fade on the body.
 */
export function measuredLayerBounds(raw: string): PotraceSvgBBox | null {
  if (typeof document === 'undefined') return null;
  const cached = measuredDom.get(raw);
  if (cached !== undefined) return cached;
  let result: PotraceSvgBBox | null = null;
  const host = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  host.setAttribute('viewBox', '0 0 2048 2048');
  host.setAttribute('width', '2048'); host.setAttribute('height', '2048');
  host.style.cssText = 'position:absolute;left:-99999px;top:0;visibility:hidden;pointer-events:none';
  try {
    const inner = new DOMParser().parseFromString(raw, 'image/svg+xml').documentElement;
    if (inner && inner.nodeName.toLowerCase() === 'svg') {
      const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      const viewBox = inner.getAttribute('viewBox')?.split(/[\s,]+/).map(Number);
      // Map the layer's own viewBox onto the 2048 drawing, as the preview does.
      if (viewBox?.length === 4 && viewBox.every(Number.isFinite) && viewBox[2] > 0 && viewBox[3] > 0)
        group.setAttribute('transform', `scale(${2048 / viewBox[2]} ${2048 / viewBox[3]}) translate(${-viewBox[0]} ${-viewBox[1]})`);
      for (const child of [...inner.childNodes]) if (child.nodeName.toLowerCase() !== 'defs') group.appendChild(document.importNode(child, true));
      host.appendChild(group);
      document.body.appendChild(host);
      const box = group.getBoundingClientRect(), frame = host.getBoundingClientRect();
      if (box.width > 0 && box.height > 0) {
        const k = 2048 / frame.width;
        const minX = (box.left - frame.left) * k, minY = (box.top - frame.top) * k, maxX = (box.right - frame.left) * k, maxY = (box.bottom - frame.top) * k;
        result = { minX, minY, maxX, maxY, centerX: (minX + maxX) / 2, centerY: (minY + maxY) / 2 };
      }
    }
  } catch { result = null; } finally { host.remove(); }
  measuredDom.set(raw, result);
  return result;
}
