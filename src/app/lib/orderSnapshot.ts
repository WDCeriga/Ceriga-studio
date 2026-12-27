import { decorationOf } from './artworkFinishes';
import {designArtwork,designTechPackChecks} from './designTechPack';
import type { BuilderState } from '../pages/Builder';
import type { UserOrder } from '../data/userOrders';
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

async function hashId(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest).slice(0, 12)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

/** Copy the state with every large image replaced by a reference; collect each image once as a file. */
async function extractImages(state: unknown) {
  const files = new Map<string, File>();
  const walk = async (value: unknown, path: string): Promise<unknown> => {
    if (typeof value === 'string') {
      if (value.length < MIN_IMAGE_BYTES || !value.startsWith('data:image/')) return value;
      const id = await hashId(value);
      if (!files.has(id)) {
        const blob = await (await fetch(value)).blob();
        const role = path.split('.')[0] || 'image';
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
  return { packed, files };
}

const layerSummary = (layers: BuilderState['prints'] | undefined, fallbackMethod?: string) =>
  (layers ?? []).map((layer, index) => {
    const { content, ...rest } = layer as typeof layer & Record<string, unknown>;
    const look = decorationOf(layer).method, method = look !== 'DTG' ? look : (rest.printMethod as string | undefined) ?? fallbackMethod;
    return { ...rest, id: (rest.id as string) || String(index + 1), method, ...(layer.type === 'text' ? { text: content } : {}) };
  });

export async function buildOrderSnapshot(state: BuilderState, projectId?: string | null, defaultPrintMethod = 'DTG', presets?: Record<string, Record<string, string>>): Promise<OrderSnapshot> {
  const fit = state.fit || 'regular';
  const defaults = state.designMode?{}:presets??fitMeasurements[fit] ?? fitMeasurements.regular ?? {};
  const keys = [...new Set([...Object.keys(defaults), ...Object.keys(state.measurements ?? {})])];
  // A factory reads the name the customer gave, not our id.
  const ownNames = new Map((state.customMeasurements ?? []).map(item => [item.id, item.name.trim() || 'Own measurement']));
  const measurements = Object.fromEntries(keys.map(key => [ownNames.get(key) ?? key, Object.fromEntries(SIZES.map(size => [size, state.measurements?.[key]?.[size] || defaults[key]?.[size] || '']))]));
  const decoration = state.designMode?designArtwork(state).map(({content,...layer})=>({...layer,method:layer.printMethod??'To confirm',...(layer.type==='text'?{text:content}:{})})):layerSummary(state.prints, defaultPrintMethod);
  const studioCount = state.studioArtwork?.length ?? 0;
  const { packed, files } = await extractImages(state);

  const specifications: NonNullable<UserOrder['specifications']> = {
    schemaVersion: 3,
    source: 'builder',
    projectId: projectId ?? undefined,
    fit,
    fabricType: state.designMode?state.fabricAssignments?.garmentDefault??state.fabricType:state.fabricType,
    ...(state.designMode?{materialSpecs:state.materialSpecs,fabricAssignments:state.fabricAssignments,designTechPackReview:designTechPackChecks(state),importedMeasurements:state.importedGarment?.sizeMeasurements,measurementStatus:'Only explicitly supplied numeric values; diagram guides are not measurements'}:{}),
    gsm: Number(state.gsm) || undefined,
    color: state.colors[0]?.hex,
    colorName: state.colors[0]?.pantone,
    colours: state.colors,
    measurements,
    measurementUnit: 'cm',
    displayMeasurementUnit: state.measurementUnit,
    neckType: state.designMode?state.importedGarment?.constructionTypes?.neck:state.neckType,
    sleeveType: state.designMode?state.importedGarment?.constructionTypes?.sleeve:state.sleeveType,
    sleeveLength: state.designMode?state.importedGarment?.constructionTypes?.sleeveLength:state.sleeveLength,
    hemType: state.designMode?state.importedGarment?.constructionTypes?.hem:state.hemType,
    cuffType: state.designMode?state.importedGarment?.constructionTypes?.cuff:state.cuffType,
    pocketType: state.designMode?undefined:state.pocketType,
    zipType: state.designMode?undefined:state.zipType,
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
    constructionDetails: state.designMode?[state.importedGarment?.manifest.construction,state.extraDetails['designConstruction'],state.extraDetails['designFinish']].filter((value):value is string=>Boolean(value)):[
      state.hemType && `${state.hemType} hem`,
      state.cuffType && `${state.cuffType} cuffs`,
      state.pocketType && state.pocketType !== 'none' ? `${state.pocketType} pocket` : undefined,
      state.zipType && state.zipType !== 'none' ? `${state.zipType} zip` : undefined,
      state.stitchingType && `${state.stitchingType} stitching`,
      state.fadingType && state.fadingType !== 'none' ? `${state.fadingType} wash` : undefined,
    ].filter((item): item is string => Boolean(item)),
    requiredCapabilities: [...new Set([...decoration.map(layer => layer.method).filter((m): m is string => Boolean(m)&&(!state.designMode||m!=='To confirm')), ...(!state.designMode&&studioCount ? [defaultPrintMethod] : [])])],
    imageFiles: Object.fromEntries([...files].map(([id, file]) => [id, file.name])),
    builderState: packed,
  };
  return { specifications, files: [...files.values()] };
}
