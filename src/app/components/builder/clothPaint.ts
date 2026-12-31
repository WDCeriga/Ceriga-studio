import { useMemo } from 'react';
import type { GarmentFabric } from '../../data/garmentFabrics';
import { renderTexturedFabricSvg } from '../../lib/fabricRendering';
import { getFabricScanAssetRevision } from '../../lib/fabricTextureScans';

/** A piece of the garment's own cloth, for parts drawn on top of it such as a placket. */
export interface Cloth { fabric?: GarmentFabric; interior?: boolean; intensity?: number }

/** The weave as a pattern to fill with, so a drawn piece never looks paler than the fabric beside it. The plain colour is kept as a stand-in. */
export function useClothPaint(id: string, colour: string, cloth: Cloth | undefined) {
  const revision = getFabricScanAssetRevision(), { fabric, interior = false, intensity = 40 } = cloth ?? {};
  return useMemo(() => {
    if (!fabric || !/^#[\da-f]{6}$/i.test(colour)) return { defs: '', fill: colour };
    const swatch = renderTexturedFabricSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"><path fill="#000000" d="M0 0H1V1H0Z"/></svg>', colour, fabric, id, interior, 0, intensity);
    const defs = swatch.match(/<defs\b[\s\S]*<\/defs>/)?.[0], name = defs?.match(/<pattern\b[^>]*\bid="([^"]+)"/)?.[1];
    return defs && name ? { defs, fill: `url(#${name}) ${colour}` } : { defs: '', fill: colour };
  }, [id, colour, fabric, interior, intensity, revision]);
}
