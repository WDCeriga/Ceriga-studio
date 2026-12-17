import { products } from '../data/products';
import { getDefaultGarmentSelection, resolveGarmentPackFit, resolveProductSvgType } from '../data/garmentSvgCatalog';
import { initializeFabricDefaults } from '../data/garmentFabrics';
import { TANK_PRESET } from '../data/tankTop';

/** A base garment as the Builder starts it, in one colour (trims and stitching match), with nothing on it. */
export function plainGarmentState(productId: string, hex: string): Record<string, unknown> {
  const product = products.find((p) => p.id === productId) ?? products.find((p) => p.id === 'ts-001')!;
  const svgType = resolveProductSvgType(product.garmentType, product.svgPack);
  const tshirt = product.garmentType === 'tshirt';
  const tank = product.id === 'tk-001';
  return {
    productId: product.id, garmentType: product.garmentType,
    fit: tank ? 'regular' : (svgType && resolveGarmentPackFit(svgType)) || 'regular',
    measurementUnit: 'cm', measurements: {}, colors: [{ hex, pantone: '' }],
    partColors: tshirt && !tank ? { bodyHem: hex, sleeveHem: hex, sleeveHemLeft: hex, sleeveHemRight: hex } : undefined,
    stitchingColor: tshirt ? hex : undefined, tshirtStitching: tshirt ? { global: { color: hex } } : undefined,
    fabricAssignments: initializeFabricDefaults(product.garmentType), fabricTextureIntensity: { garment: 40, parts: {} },
    garmentPanels: [], extraDetails: {}, prints: [], labels: [], packaging: [], svgPack: product.svgPack,
    tshirtAssetSelection: tank ? { base: TANK_PRESET } : svgType ? getDefaultGarmentSelection(svgType, resolveGarmentPackFit(svgType)) : undefined,
  };
}

const drawn = new Map<string, Promise<string | null>>();
const KEEP = 'ceriga.plain-garment.v1:';

/** A sharp picture of a plain garment in one colour, drawn once per colour and kept on this device. */
export function plainGarmentPicture(productId: string, hex: string, max = 1000): Promise<string | null> {
  const key = `${productId}:${hex.toUpperCase()}:${max}`;
  const known = drawn.get(key);
  if (known) return known;
  let kept: string | null = null;
  try { kept = localStorage.getItem(KEEP + key); } catch { /* no storage */ }
  const job = kept ? Promise.resolve(kept) : import('./garmentHd').then(async ({ garmentPictureHd }) => {
    const product = products.find((p) => p.id === productId);
    const picture = await garmentPictureHd(plainGarmentState(productId, hex), product?.garmentType ?? 'tshirt', max);
    if (picture) try { localStorage.setItem(KEEP + key, picture); } catch { /* storage full: this visit still has it */ }
    return picture;
  }).catch(() => null);
  drawn.set(key, job);
  return job;
}
