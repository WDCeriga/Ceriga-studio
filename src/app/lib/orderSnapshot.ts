import { decorationOf } from './artworkFinishes';
import {designArtwork,designTechPackChecks} from './designTechPack';
import type { BuilderState } from '../pages/Builder';
import type { UserOrder } from '../data/userOrders';
import { productMeasurementPresets, productProfile } from '../data/productMeasurements';
import { importedConstructionTypes } from '../data/importedConstructionTypes';
import { measurementLabelsForPresets, labelName } from './measurementLabels';
import { baseSize } from './measurementGrading';
import { FABRIC_LIBRARY } from '../data/fabricLibrary';
import { fitMeasurements } from './builderMeasurementDefaults';

/**
 * What an order carries from the Builder, frozen at the moment it is placed.
 *
 * - The summary fields (fit, fabric, colours, measurements, construction, decoration) are what the admin and
 *   factory portals read to match, quote and produce.
 * - `builderState` is the whole design, so Ceriga can reopen it or build the tech pack exactly as the customer saw it.
 *   Large images inside it are swapped for `ceriga-image:<id>` and travel as order files instead (`imageFiles`
 *   maps each id to its file name), so the order row stays small and factories get the original artwork.
 */
export type OrderSnapshot = { specifications: NonNullable<UserOrder['specifications']>; files: File[] };

const REF = 'ceriga-image:';
const MIN_IMAGE_BYTES = 8 * 1024;
const SIZES = ['xs', 's', 'm', 'l', 'xl', 'xxl'];
const EXTENSIONS: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/gif': 'gif' };

/** Which part of the design a picture belongs to, in the words order files use. */
const ROLES: Record<string, string> = { studioArtwork: 'artwork', prints: 'artwork', garmentLabels: 'label', labels: 'label', packaging: 'packaging', packagingDesign: 'packaging' };

async function hashId(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest).slice(0, 12)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

/** Copy the state with every large image replaced by a reference; collect each image once as a file. */
export async function extractImages(state: unknown) {
  const files = new Map<string, File>(), uses: { id: string; role: string; path: string }[] = [];
  const walk = async (value: unknown, path: string): Promise<unknown> => {
    if (typeof value === 'string') {
      if (value.length < MIN_IMAGE_BYTES || !value.startsWith('data:image/')) return value;
      const id = await hashId(value);
      const root = path.split('.')[0] || 'image', role = ROLES[root] ?? root;
      if (ROLES[root]) uses.push({ id, role, path });
      if (!files.has(id)) {
        const blob = await (await fetch(value)).blob();
        files.set(id, new File([blob], `${role}-${id}.${EXTENSIONS[blob.type] ?? 'png'}`, { type: blob.type }));
      }
      return REF + id;
    }
    if (Array.isArray(value)) return Promise.all(value.map((item, index) => walk(item, `${path}.${index}`)));
    if (value && typeof value === 'object') {
      const entries = await Promise.all(Object.entries(value).map(async ([key, item]) => [key, await walk(item, path ? `${path}.${key}` : key)] as const));
      return Object.fromEntries(entries);
    }
    return value;
  };
  const packed = await walk(state, '');
  // "artwork-2.png" tells a factory what a file is, and is the name the order page looks for.
  // A picture used in several places is named after the garment first, then its labels, then its packaging.
  const counts = new Map<string, number>(), named = new Set<string>(), order = ['artwork', 'label', 'packaging'];
  for (const { id, role } of uses.sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role) || a.path.localeCompare(b.path, undefined, { numeric: true }))) {
    if (named.has(id)) continue;
    named.add(id);
    const file = files.get(id)!, number = (counts.get(role) ?? 0) + 1;
    counts.set(role, number);
    files.set(id, new File([file], `${role}-${number}.${EXTENSIONS[file.type] ?? 'png'}`, { type: file.type }));
  }
  return { packed, files };
}

const layerSummary = (layers: BuilderState['prints'] | undefined, fallbackMethod?: string) =>
  (layers ?? []).map((layer, index) => {
    const { content, ...rest } = layer as typeof layer & Record<string, unknown>;
    const look = decorationOf(layer).method, method = look !== 'DTG' ? look : (rest.printMethod as string | undefined) ?? fallbackMethod;
    return { ...rest, id: (rest.id as string) || String(index + 1), method, ...(layer.type === 'text' ? { text: content } : {}) };
  });

/** A factory must be able to tell a number the customer chose from one we started them with. */
function startingSizesNote(state: BuilderState, keys: string[]): string {
  const presets = productMeasurementPresets(state.importedGarment!, state.fit || 'regular');
  const labels = new Map(measurementLabelsForPresets(presets, state.customMeasurements).map(row => [row.id, labelName(row.label)]));
  const chosen = keys.filter(key => Object.values(state.measurements?.[key] ?? {}).some(value => value?.trim())).map(key => labels.get(key) ?? key);
  return chosen.length ? `Set by the customer: ${chosen.join(', ')}. The others are starting sizes in proportion to the drawing, to confirm on a sample.` : 'Starting sizes in proportion to the drawing, to confirm on a sample.';
}

export async function buildOrderSnapshot(state: BuilderState, projectId?: string | null, defaultPrintMethod = 'DTG', presets?: Record<string, Record<string, string>>): Promise<OrderSnapshot> {
  const fit = state.fit || 'regular';
  const defaults = state.designMode?productProfile(state.importedGarment)?productMeasurementPresets(state.importedGarment!,fit):{}:presets??fitMeasurements[fit] ?? fitMeasurements.regular ?? {};
  const product = productProfile(state.importedGarment), productIds = product && new Set([...Object.keys(product.sizes), ...(state.customMeasurements ?? []).map(item => item.id)]);
  // Numbers saved under a T-shirt's names before the product had its own must not reach a factory.
  const keys = [...new Set([...Object.keys(defaults), ...Object.keys(state.measurements ?? {})])].filter(key => !productIds || productIds.has(key));
  const base = baseSize(state.measurementGrading), oneSize = Boolean(product?.oneSize);
  // A factory reads the name the customer gave, not our id.
  const ownNames = new Map((state.customMeasurements ?? []).map(item => [item.id, item.name.trim() || 'Own measurement']));
  const measurements = Object.fromEntries(keys.map(key => [ownNames.get(key) ?? key, oneSize ? { m: state.measurements?.[key]?.[base] || defaults[key]?.[base] || '' } : Object.fromEntries(SIZES.map(size => [size, state.measurements?.[key]?.[size] || defaults[key]?.[size] || '']))]));
  // The neck, sleeves and hem read from the upload; a hat or a bag has none.
  const read = product && (product.kind === 'top' || product.kind === 'dress') ? importedConstructionTypes(state.importedGarment!) : undefined;
  const decoration = state.designMode?designArtwork(state).map(({content,...layer})=>({...layer,method:layer.printMethod??'To confirm',...(layer.type==='text'?{text:content}:{})})):layerSummary(state.studioArtwork ? [] : state.prints, defaultPrintMethod); // The studio's artwork replaces the older prints, as on the canvas.
  const studioCount = state.studioArtwork?.length ?? 0;
  // Embroidered or puffed artwork needs a factory that does it, not one that prints.
  const studioMethods = layerSummary((state.studioArtwork ?? []).filter(element => !element.hidden) as BuilderState['prints'], defaultPrintMethod).map(layer => layer.method).filter((method): method is string => Boolean(method));
  const { packed, files } = await extractImages(state);

  // The fabric page shows this name, weight and blend, so the factory gets the same even if nobody touched it.
  const fabric = FABRIC_LIBRARY.find(item => item.id === state.fabricAssignments?.garmentDefault);
  const composition = state.materialSpecs?.composition || (!state.fabricType || state.fabricType === fabric?.id || state.fabricType === fabric?.name ? fabric?.composition : undefined);

  const specifications: NonNullable<UserOrder['specifications']> = {
    schemaVersion: 3,
    source: 'builder',
    projectId: projectId ?? undefined,
    fit: product && !product.hasFit ? undefined : fit,
    ...(product ? { garmentType: state.importedGarment!.manifest.garmentType.replace(/[-_]/g, ' '), measurementLabels: Object.fromEntries(measurementLabelsForPresets(Object.fromEntries(keys.filter(key => product.sizes[key]).map(key => [key, {}]))).map(row => [row.id, labelName(row.label)])) } : {}),
    ...(oneSize ? { sizing: 'One size' } : {}),
    fabricType: state.designMode?state.fabricAssignments?.garmentDefault??state.fabricType:state.fabricType||fabric?.id,
    ...(composition && !state.designMode ? { materialSpecs: { composition } } : {}),
    ...(state.designMode?{materialSpecs:{...state.materialSpecs,...(composition?{composition}:{})},fabricAssignments:state.fabricAssignments,designTechPackReview:designTechPackChecks(state),importedMeasurements:state.importedGarment?.sizeMeasurements,measurementStatus:startingSizesNote(state,keys)}:{}),
    gsm: Number(state.gsm) || fabric?.gsm,
    color: state.colors[0]?.hex,
    colorName: state.colors[0]?.pantone,
    colours: state.colors,
    measurements,
    measurementUnit: 'cm',
    displayMeasurementUnit: state.measurementUnit,
    neckType: state.designMode?state.importedGarment?.constructionTypes?.neck:product?read?.neck:state.neckType,
    sleeveType: state.designMode?state.importedGarment?.constructionTypes?.sleeve:product?read?.sleeve:state.sleeveType,
    sleeveLength: state.designMode?state.importedGarment?.constructionTypes?.sleeveLength:product?read?.sleeveLength:state.sleeveLength,
    hemType: state.designMode?state.importedGarment?.constructionTypes?.hem:product?read?.hem:state.hemType,
    cuffType: state.designMode?state.importedGarment?.constructionTypes?.cuff:product?read?.cuff:state.cuffType,
    pocketType: state.designMode||product?undefined:state.pocketType,
    zipType: state.designMode||product?undefined:state.zipType,
    fadingType: state.designMode?undefined:state.fadingType,
    stitchingType: state.designMode?undefined:state.stitchingType,
    stitchingColor: state.stitchingColor,
    neckTrimColor: state.neckTrimColor,
    sleeveTrimColor: state.sleeveTrimColor,
    cuffTrimColor: state.cuffTrimColor,
    pocketTrimColor: state.pocketTrimColor,
    extraDetails: { ...state.extraDetails },
    labelType: state.labelType,
    labelColor: state.labelColor,
    packagingType: state.packagingType,
    packagingColor: state.packagingColor,
    labels: layerSummary(state.labels),
    packaging: layerSummary(state.packaging),
    decoration: decoration as NonNullable<UserOrder['specifications']>['decoration'],
    artworkPieces: decoration.length + (state.designMode?0:studioCount),
    constructionDetails: state.designMode?[state.importedGarment?.manifest.construction,state.extraDetails['designConstruction'],state.extraDetails['designFinish']].filter((value):value is string=>Boolean(value)):product?[state.importedGarment!.manifest.construction].filter((value):value is string=>Boolean(value)):[
      state.hemType && `${state.hemType} hem`,
      state.cuffType && `${state.cuffType} cuffs`,
      state.pocketType && state.pocketType !== 'none' ? `${state.pocketType} pocket` : undefined,
      state.zipType && state.zipType !== 'none' ? `${state.zipType} zip` : undefined,
      state.stitchingType && `${state.stitchingType} stitching`,
      state.fadingType && state.fadingType !== 'none' ? `${state.fadingType} wash` : undefined,
    ].filter((item): item is string => Boolean(item)),
    requiredCapabilities: [...new Set([...decoration.map(layer => layer.method).filter((m): m is string => Boolean(m)&&(!state.designMode||m!=='To confirm')), ...(state.designMode ? [] : studioMethods)])],
    imageFiles: Object.fromEntries([...files].map(([id, file]) => [id, file.name])),
    builderState: packed,
  };
  return { specifications, files: [...files.values()] };
}
