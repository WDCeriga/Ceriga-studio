import type { BuilderState } from '../pages/Builder';
import type { Picture, TechPackAssets } from './techPack/assets';
import type { TechPackSource } from './techPack/spec';

/** Where a print goes and how big it is on the base size, so a factory never has to guess from pixels. */
export type PrintSize = { widthCm: number; heightCm: number; placement: string };
/** The file names the database and both order pages recognise as the garment's pictures and its tech pack. */
export const ORDER_FRONT = 'submitted-mockup-front.png', ORDER_BACK = 'submitted-mockup-back.png', ORDER_TECH_PACK = 'submitted-tech-pack.pdf';
/** They show the design as it was ordered, so a reorder in another colour must not carry them. */
export const isOrderPicture = (name: string) => /submitted-(mockup(-front|-back)?\.png|tech-pack\.pdf)$/i.test(name);

const TILE = '#F5F5F4';
/** The PDF's pictures at the size it prints them: a tenth of the weight, and quicker to upload. Only the garment gets a background; artwork stays cut out, so white ink still shows on its own tile. */
async function lighter(picture: Picture, garment: boolean): Promise<Picture> {
  if (!picture.src.startsWith('data:image/png')) return picture;
  const bitmap = await createImageBitmap(await (await fetch(picture.src)).blob()), scale = Math.min(1, (garment ? 1600 : 900) / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas'), context = canvas.getContext('2d')!;
  canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  if (garment) { context.fillStyle = TILE; context.fillRect(0, 0, canvas.width, canvas.height); }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close();
  return { src: garment ? canvas.toDataURL('image/jpeg', .9) : canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height };
}
async function lighterAssets(assets: TechPackAssets): Promise<TechPackAssets> {
  const each = async <T extends string>(pictures: Partial<Record<T, Picture>>, garment = false) => Object.fromEntries(await Promise.all(Object.entries(pictures).map(async ([key, picture]) => [key, await lighter(picture as Picture, garment)])));
  return { ...assets, flats: await each(assets.flats, true), artwork: await each(assets.artwork) as Record<string, Picture>,
    labels: Object.fromEntries(await Promise.all(Object.entries(assets.labels).map(async ([id, faces]) => [id, await Promise.all(faces.map(face => lighter(face, false)))]))),
    ...(assets.packaging ? { packaging: await lighter(assets.packaging, false) } : {}) };
}

const asFile = async (src: string, name: string) => new File([await (await fetch(src)).blob()], name, { type: 'image/png' });

/** The size and position of every print, from the same figures the tech pack prints. */
export async function orderPrintSizes(source: TechPackSource): Promise<Map<string, PrintSize>> {
  const { buildTechPackSpec } = await import('./techPack/spec');
  const round = (value: number) => Math.round(value * 10) / 10;
  return new Map(buildTechPackSpec(source, { unit: 'cm' }).artwork.filter(item => item.widthCm > 0 && item.heightCm > 0)
    .map(item => [item.id, { widthCm: round(item.widthCm), heightCm: round(item.heightCm), placement: item.placement }]));
}

export function withPrintSizes(state: BuilderState, sizes: Map<string, PrintSize>): BuilderState {
  const add = <T extends { id: string }>(items: T[] | undefined) => items?.map(item => sizes.has(item.id) ? { ...item, printSize: sizes.get(item.id) } : item);
  return { ...state, ...(state.studioArtwork ? { studioArtwork: add(state.studioArtwork) } : {}), ...(state.prints ? { prints: add(state.prints) } : {}) } as BuilderState;
}

/**
 * What a factory works from: the front, the back and the tech pack. The customer's name, brand and contact details are
 * left out, because factories know clients only by a code. A picture that cannot be drawn never stops an order.
 */
export async function orderPaperwork(source: TechPackSource): Promise<File[]> {
  const { state } = source, files: File[] = [];
  const views = (['front', 'back'] as const).filter(view => !state.importedGarment || state.importedGarment.parts.some(part => part.view === view));
  let assets: TechPackAssets | undefined;
  if (!state.designMode) try {
    const [{ techPackAssets }, { renderTechPack }, { buildTechPackSpec }] = await Promise.all([import('./techPack/assets'), import('./techPack/render'), import('./techPack/spec')]);
    const spec = buildTechPackSpec({ ...source, projectName: source.garmentLabel }, { unit: 'cm' });
    assets = await techPackAssets({ state, artwork: spec.artwork.map(item => item.element), artworkContext: source.artwork, details: spec.details, packaging: source.packaging, length: 'standard', undecorated: false });
    const pdf = renderTechPack({ spec, assets: await lighterAssets(assets), date: new Date(), history: [], settings: { length: 'standard', brandName: '', noLogo: true, accent: '#171717', styleNumber: '', season: '', preparedFor: '', contact: '', paper: 'A4', unit: 'cm', includeQuantities: false, includeSignOff: false, confidential: true, status: 'For sampling', version: 1 } });
    files.push(new File([pdf.blob], ORDER_TECH_PACK, { type: 'application/pdf' }));
  } catch (error) { console.warn('[Order] tech pack left out', error); }
  else try {
    const { buildDesignTechPack } = await import('./exportDesignTechPack');
    files.push(new File([(await buildDesignTechPack(state, source.garmentLabel)).blob], ORDER_TECH_PACK, { type: 'application/pdf' }));
  } catch (error) { console.warn('[Order] tech pack left out', error); }
  for (const view of views) try {
    const picture = assets?.flats[view] ?? await (await import('./techPack/assets')).garmentPictureForTechPack(state, view);
    if (picture) files.push(await asFile(picture.src, view === 'front' ? ORDER_FRONT : ORDER_BACK));
  } catch (error) { console.warn(`[Order] ${view} picture left out`, error); }
  return files;
}
