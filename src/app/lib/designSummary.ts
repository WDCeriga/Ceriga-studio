/**
 * Reads an order's recorded specification the way a factory needs it: materials, parts, construction, artwork, labels.
 * An order also stores the whole saved design so it can be reopened (`builderState`, see orderSnapshot.ts). That design is
 * mostly drawing data (positions, shadows, frames); only what describes the garment itself is taken from it here.
 * Values are plain English option names, translated where they are shown. No React, no requests.
 */
import { decorationOf } from './artworkFinishes';
import { getMeasurementTolerance, type MeasurementToleranceValues } from './measurementTolerances';
import type { DesignElement } from '../components/builder/PrintsDesignStep';
import { packagingSummary, type PackagingDesign } from '../data/packaging';
import * as options from '../data/builderSteps';
import { FADE_LOOKS, type FadeLook } from '../data/garmentFades';
import { FABRIC_LIBRARY } from '../data/garmentFabrics';
import { LABEL_CATEGORIES, LABEL_FOLDS, LABEL_METHODS, LABEL_POSITIONS } from '../data/garmentLabels';
import { FABRIC_OPTIONS_FALLBACK } from './techPackLabels';

type Data = Record<string, unknown>;
export type SpecColour = { hex: string; name: string };
export type SpecPart = { id: string; colour: SpecColour | null; fabric: string };
/** `label` is a key of `orderPage.row_…`, or the recorded name itself when `own` is set. */
export type SpecRow = { label: string; own?: boolean; value: string; colour?: SpecColour };
export type SpecItem = { kind: 'image' | 'text' | 'named'; title: string; side: string; details: string[]; colours: SpecColour[] };
export type DesignSummary = {
  materials: SpecRow[]; colours: SpecColour[]; parts: SpecPart[]; construction: SpecRow[];
  artwork: SpecItem[]; labels: SpecItem[]; packaging: SpecItem[]; packagingRows: SpecRow[]; other: SpecRow[];
  /** Short values for the summaries beside the work. */
  fabric: string[]; methods: string[];
};

const object = (value: unknown): Data => value && typeof value === 'object' && !Array.isArray(value) ? value as Data : {};
const list = (value: unknown): Data[] => Array.isArray(value) ? value.filter(item => item && typeof item === 'object') as Data[] : [];
const text = (value: unknown): string => typeof value === 'string' ? value.trim() : typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
const unique = (values: string[]) => [...new Set(values.filter(Boolean))];
export const plain = (id: string) => id.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ').toLowerCase().replace(/^./, letter => letter.toUpperCase());

const catalogue = [...options.fitOptions, ...options.fadingOptions, ...options.stitchingOptions, ...options.sleeveTypeOptions, ...options.sleeveLengthOptions, ...options.hemOptions, ...options.cuffOptions, ...options.pocketOptions, ...options.zipOptions, ...options.printMethodOptions, ...Object.values(options.neckOptions).flat(), ...FABRIC_OPTIONS_FALLBACK];
/** The name of an option id. Names typed by the client, such as a fabric of their own, stay as written. */
const named = (value: unknown) => {
  const id = text(value);
  return catalogue.find(item => item.id === id)?.name ?? FABRIC_LIBRARY.find(item => item.id === id)?.name ?? (/^[a-z][a-z0-9]*(?:[-_][a-z0-9]+)*$/.test(id) ? plain(id) : id);
};
const picked = (value: unknown) => { const id = text(value); return !id || id === 'none' || id.startsWith('__') || id.includes('/') ? '' : id; };
const hex = (value: unknown) => /^#[0-9a-f]{3,8}$/i.test(text(value)) ? text(value).toUpperCase() : '';
const colour = (value: unknown, name = ''): SpecColour | null => hex(value) ? { hex: hex(value), name } : name ? { hex: '', name } : null;
const colourText = (value: SpecColour) => value.name || value.hex;

const SIDES: [string, string, string][] = [['sleeves', 'sleeveLeft', 'sleeveRight'], ['cuffs', 'sleeveHemLeft', 'sleeveHemRight'], ['underSleeves', 'underSleeveLeft', 'underSleeveRight'], ['underCuffs', 'underlayerHemLeft', 'underlayerHemRight']];
const PART_ORDER = ['base', 'hood', 'hoodLining', 'neck', 'sleeves', 'sleeveLeft', 'sleeveRight', 'cuffs', 'sleeveHemLeft', 'sleeveHemRight', 'bodyHem', 'trouserHem'];
/** Left and right become one line when they are the same. */
function merged<T>(entries: Map<string, T>, same: (left: T, right: T) => boolean) {
  const result = new Map(entries);
  for (const [both, left, right] of SIDES) {
    const first = result.get(left), second = result.get(right);
    if (first !== undefined && second !== undefined && same(first, second)) { result.delete(left); result.delete(right); result.set(both, first); }
  }
  const place = (id: string) => { const at = PART_ORDER.indexOf(id); return at < 0 ? PART_ORDER.length : at; };
  return [...result].sort(([left], [right]) => place(left) - place(right));
}

function garmentParts(state: Data, body: SpecColour | null): SpecPart[] {
  const colours = object(state.partColors), assigned = object(object(state.fabricAssignments).assignments), recorded = object(state.materialSpecs), defaults = object(object(state.fabricAssignments).categoryDefaults);
  const main = text(object(state.fabricAssignments).garmentDefault) || text(state.fabricType);
  const ids = unique([...(Object.keys(colours).length || Object.keys(assigned).length ? ['base'] : []), ...Object.keys(colours), ...Object.keys(assigned)])
    // The studio also keeps the hood's colour under `neck` for garments that can swap one for the other.
    .filter(id => !(id === 'neck' && (colours.hood || assigned.hood)));
  const fabric = (id: string) => {
    const own = text(assigned[id]);
    if (own) return named(own);
    // As in the Studio: a drawn garment's sleeve hems are cuffs; the plain outline makes them cuffs only when ribbed.
    const cuffs = text(object(state.tshirtAssetSelection).base) || state.cuffType === 'ribbed' ? 'cuffs' : 'sleeves';
    const group = id === 'bodyHem' ? 'hem' : id === 'neck' ? 'neck' : id === 'hoodLining' ? 'lining' : id === 'hood' ? 'hood' : id === 'base' ? 'body' : /^sleeve(Left|Right)$/.test(id) ? 'sleeves' : /^sleeveHem(Left|Right)$/.test(id) ? cuffs : '';
    return group ? named(defaults[group] ?? (group === 'lining' ? '' : main)) : '';
  };
  const parts = new Map(ids.map(id => [id, { id, colour: colour(colours[id], text(recorded['colour:' + id])) ?? (id === 'base' ? body : null), fabric: fabric(id) }]));
  return merged(parts, (left, right) => left.fabric === right.fabric && left.colour?.hex === right.colour?.hex && left.colour?.name === right.colour?.name).map(([id, part]) => ({ ...part, id }));
}

const CHOICES: [string, string, Record<string, string>?][] = [
  ['hoodieStyle', 'style'], ['hoodieType', 'hood'], ['hoodieProfile', 'hoodSeams', { standard: 'Centre seam' }], ['hoodiePosition', 'hoodPosition'], ['hoodieLining', 'hoodLining', { lined: 'Double layer', single: 'Single layer' }],
  ['hoodOpeningFinish', 'hoodOpening', { stitched: 'Stitched edge', raw: 'Raw opening' }], ['hoodieNeckline', 'neckline'], ['hoodieShoulder', 'shoulder', { original: 'Set-in' }], ['hoodieSleeve', 'sleeves'], ['hoodieCuff', 'cuffs'], ['hoodieHem', 'hem'],
];
const STITCHED: Record<string, string> = { sleeve: 'cuffs', bottom: 'hem', neckline: 'neckline', undersleeve: 'underCuffs' };

function hemRows(styles: Data): SpecRow[] {
  const regions = object(object(styles.editing).regions);
  const finishes = new Map(Object.entries(regions).flatMap(([id, value]) => {
    const settings = object(value), kind = picked(settings.construction) || picked(settings.finish), depth = Number(settings.depthCm);
    return kind && kind !== 'normal' ? [[id, unique([plain(kind), depth > 0 ? depth + ' cm' : '']).join(' · ')] as [string, string]] : [];
  }));
  return merged(finishes, (left, right) => left === right).map(([id, value]) => ({ label: 'part_' + id, value }));
}

function layer(item: Data, images: Data): SpecItem | null {
  if (item.hidden === true || item.visible === false) return null;
  const isText = item.type === 'text', words = text(item.text) || (isText ? text(item.content) : ''), pixels = object(item.imagePixels), name = text(images[text(item.content).replace('ceriga-image:', '')]);
  const print = object(item.printSize), sized = Number(print.widthCm) > 0 && Number(print.heightCm) > 0;
  const inks = list(item.colourSlots).map(slot => colour(object(slot.swatch).hex ?? slot.source)).filter((ink): ink is SpecColour => Boolean(ink));
  const own = isText ? colour(item.color) : null;
  return {
    kind: isText ? 'text' : 'image', title: words || (/^[^-]+-(?:[0-9a-f]{12,}|\d{1,5})\.\w+$/i.test(name) ? '' : name) || text(item.name),
    side: text(item.side) || text(item.view) || text(item.placement),
    details: unique([text(item.method) || text(item.printMethod), sized ? `${print.widthCm} × ${print.heightCm} cm` : '', text(print.placement), isText ? text(item.fontFamily) : '', /^artwork-\d+\.\w+$/.test(name) ? name : '', !sized && Number(pixels.width) > 0 && Number(pixels.height) > 0 ? `${pixels.width} × ${pixels.height} px` : '']),
    colours: inks.length ? inks : own ? [own] : [],
  };
}
const layers = (value: unknown, images: Data) => list(value).map(item => layer(item, images)).filter((item): item is SpecItem => Boolean(item));

function sewnLabel(item: Data): SpecItem {
  const look = <T extends Record<string, string>>(names: T, value: unknown) => names[text(value)] ?? named(value);
  const width = Number(item.widthMm), height = Number(item.heightMm);
  return {
    kind: 'named', title: look(LABEL_CATEGORIES, item.category), side: look(LABEL_POSITIONS, item.position),
    details: unique([look(LABEL_METHODS, item.method), width > 0 && height > 0 ? `${width} × ${height} mm` : '', look(LABEL_FOLDS, item.fold), text(item.brand), text(item.composition)]),
    colours: [colour(item.background), colour(item.foreground)].filter((value): value is SpecColour => Boolean(value)),
  };
}

/** Parts of the record that only the editor needs, or that another card already shows. */
const INTERNAL = new Set(['schemaVersion', 'techPackVersion', 'source', 'projectId', 'builderState', 'imageFiles', 'artworkFingerprint', 'artworkPieces', 'artworkRevision', 'supportingFiles', 'quantity', 'quantityPlan', 'garmentAssets', 'garmentTransforms', 'detailPositions', 'printZone', 'designTechPackReview', 'importedMeasurements', 'extraDetails', 'filePosition', 'fileRole', 'id']);
const SHOWN = new Set(['fit', 'fabric', 'fabricType', 'materials', 'gsm', 'color', 'colorName', 'colour', 'colourCode', 'colours', 'colourways', 'materialSpecs', 'fabricAssignments', 'neckType', 'neckline', 'sleeveType', 'sleeveStyle', 'sleeveLength', 'hemType', 'cuffType', 'pocketType', 'zipType', 'fadingType', 'stitchingType', 'stitchingColor', 'neckTrimColor', 'sleeveTrimColor', 'cuffTrimColor', 'pocketTrimColor', 'constructionDetails', 'construction', 'decoration', 'printing', 'embroidery', 'artwork', 'requiredCapabilities', 'labels', 'labelType', 'labelColor', 'packaging', 'packagingType', 'packagingColor', 'measurements', 'measurementLabels', 'measurementUnit', 'displayMeasurementUnit', 'measurementStatus', 'sizing', 'sizeChart', 'sizeGuide', 'tolerances']);
/** A field this page has no place for yet is still the client's instruction, so short ones are listed rather than dropped. */
function words(value: unknown): string {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return unique(value.map(words)).join(', ');
  if (value && typeof value === 'object') return Object.entries(value).map(([key, item]) => [plain(key), words(item)]).filter(([, item]) => item).map(([key, item]) => `${key}: ${item}`).join(' · ');
  return named(value);
}

/** The packaging made in the packaging studio, in the same words its own review uses. */
function packagingRows(value: unknown): SpecRow[] {
  const saved = object(value), design = object(saved.designs)[text(saved.active)];
  if (!design || !Array.isArray(object(design).elements)) return [];
  return packagingSummary(design as PackagingDesign).filter(([, said]) => said && !/^(none|not set)$/i.test(said)).map(([label, said]) => ({ label, value: said, own: true }));
}

/** How far off a finished measurement may be, in cm: what the customer set, or the allowance the Builder showed them. */
export function measurementTolerance(specs: Data, key: string, size: string): string {
  const state = object(specs.builderState);
  if (!Object.keys(state).length) return '';
  // The order lists a customer's own measurement by its name; the design keeps it under an id.
  const own = list(state.customMeasurements).find(item => (text(item.name) || 'Own measurement') === key);
  return getMeasurementTolerance(object(state.measurementTolerances) as MeasurementToleranceValues, own ? text(own.id) : key, size.toLowerCase()).valueCm;
}

export function designSummary(specs: Data): DesignSummary {
  const state = object(specs.builderState), images = object(specs.imageFiles), recorded = object(specs.materialSpecs ?? state.materialSpecs);
  const from = (key: string) => text(specs[key]) || text(state[key]);
  const row = (label: string, value: string, own?: boolean): SpecRow[] => value ? [{ label, value, ...(own ? { own } : {}) }] : [];
  const choice = (label: string, value: unknown) => row(label, picked(value) && named(value));
  const trim = (label: string, value: unknown): SpecRow[] => { const found = colour(value); return found ? [{ label, value: found.hex, colour: found }] : []; };

  const swatches = (list(specs.colours).length ? list(specs.colours) : list(state.colors)).map(item => colour(item.hex ?? item.code, text(item.name) || text(item.label) || text(item.colorName) || text(item.pantone)));
  const single = colour(specs.color ?? specs.colourCode, text(specs.colorName) || text(specs.colour) || text(object(specs.colour).name));
  const colours = (swatches.some(Boolean) ? swatches : [single]).filter((item): item is SpecColour => Boolean(item));
  const assignments = object(specs.fabricAssignments ?? state.fabricAssignments);
  const design = { ...state, fabricAssignments: assignments, materialSpecs: recorded };
  const parts = garmentParts(design, colours[0] ?? null);
  const fabricName = from('fabricType') || text(specs.fabric) || text(object(specs.fabric).name) || text(specs.materials) || text(assignments.garmentDefault);
  const weight = from('gsm'), fabric = unique([fabricName && named(fabricName), ...(fabricName ? [] : parts.map(part => part.fabric))]);

  const selection = object(state.tshirtAssetSelection), wash = object(state.garmentWash), washType = picked(wash.type);
  const construction = [
    ...choice('neckline', specs.neckType ?? specs.neckline ?? state.neckType), ...choice('sleeves', specs.sleeveType ?? specs.sleeveStyle ?? state.sleeveType), ...choice('sleeveLength', specs.sleeveLength ?? state.sleeveLength),
    ...choice('hem', specs.hemType ?? state.hemType), ...choice('cuffs', specs.cuffType ?? state.cuffType), ...choice('pockets', specs.pocketType ?? state.pocketType), ...choice('zip', specs.zipType ?? state.zipType),
    // Older records name the chosen garment pieces by their drawing, such as hoodie/hood/Hoodie-1.
    ...Object.entries(object(specs.garmentAssets)).filter(([key, value]) => key !== 'base' && text(value) && text(value) !== '__none__')
      .map(([key, value]) => ({ label: plain(key), own: true, value: plain(text(value).split('/').pop() ?? '') })),
    ...CHOICES.flatMap(([key, label, names]) => row(label, picked(selection[key]) && (names?.[text(selection[key])] ?? named(selection[key])))),
    ...(Number(state.torsoCrop) > 0 ? row('bodyCrop', `${text(state.torsoCrop)}%`) : []),
    ...hemRows(object(state.tshirtHemStyles)),
    ...choice('stitching', specs.stitchingType ?? state.stitchingType),
    ...Object.entries(object(state.tshirtStitching)).filter(([key]) => !['global', 'added', 'lines', 'hidden'].includes(key) && (!/^(hood|hoodSeam|pocket)$/.test(key) || [object(state.tshirtStitching).added].flat().includes(key))).flatMap(([key, value]) => row(STITCHED[key] ? 'stitch_' + STITCHED[key] : 'stitch_' + key, picked(object(value).style) && named(object(value).style))),
    ...choice('wash', specs.fadingType ?? state.fadingType), ...row('wash', washType && (/dye|wash/i.test(washType) ? plain(washType) : plain(washType) + ' wash')),
    ...row('fades', unique(list(wash.fades).filter(fade => !fade.hidden).map(fade => FADE_LOOKS[text(fade.look) as FadeLook]?.name ?? '')).join(', ')),
    ...trim('threadColour', specs.stitchingColor), ...trim('neckTrim', specs.neckTrimColor), ...trim('sleeveTrim', specs.sleeveTrimColor), ...trim('cuffTrim', specs.cuffTrimColor), ...trim('pocketTrim', specs.pocketTrimColor),
    ...list(state.garmentDetails).flatMap(item => { const patch = object(item.patch), found = colour(item.fill); return text(item.name) ? [{ label: 'detail', value: unique([text(item.name), text(patch.text) && `“${text(patch.text)}”`, text(patch.material) && plain(text(patch.material)), plain(text(item.view))]).join(' · '), ...(found ? { colour: found } : {}) }] : []; }),
  ];
  const written = Array.isArray(specs.constructionDetails) ? specs.constructionDetails.map(text).filter(Boolean).join(', ') : text(specs.construction);
  // The saved list repeats the choices above, so it only stands in when those are missing or the garment is an uploaded design.
  if (written && (state.designMode || !construction.length)) construction.push({ label: 'construction', value: written });

  // What the canvas shows wins: studio artwork replaces the older prints, even in orders that listed both.
  const studio = Array.isArray(state.studioArtwork) && !state.designMode, decorated = studio ? [] : layers(specs.decoration ?? specs.printing, images), artwork = decorated.length ? decorated : layers(studio ? list(state.studioArtwork).map(item => ({ ...item, method: decorationOf(item as unknown as DesignElement).method })) : state.studioArtwork ?? state.prints, images);
  const extra = (Array.isArray(specs.requiredCapabilities) ? specs.requiredCapabilities.map(text) : []).filter(Boolean);
  const methods = unique([...artwork.map(item => item.details[0] ?? ''), ...(artwork.length ? [] : extra)]);
  const sewn = list(state.garmentLabels).map(sewnLabel), printed = layers(specs.labels, images);
  const labels: SpecItem[] = [...sewn, ...printed];
  if (picked(specs.labelType)) labels.unshift({ kind: 'named', title: named(specs.labelType), side: '', details: [], colours: [colour(specs.labelColor)].filter((value): value is SpecColour => Boolean(value)) });

  return {
    materials: [...choice('fit', from('fit')), ...row('fabric', fabric.join(', ')), ...row('weight', weight && (/gsm/i.test(weight) ? weight : weight + ' gsm')), ...row('composition', text(recorded.composition)), ...row('blend', text(recorded.blendRecipe))],
    colours, parts, construction, artwork, labels,
    packaging: Array.isArray(specs.packaging) ? layers(specs.packaging, images) : [],
    packagingRows: [...choice('packaging', specs.packagingType ?? (typeof specs.packaging === 'string' ? specs.packaging : '')), ...trim('packagingColour', specs.packagingColor), ...packagingRows(state.packagingDesign)],
    other: Object.entries(specs).filter(([key]) => !INTERNAL.has(key) && !SHOWN.has(key)).flatMap(([key, value]) => { const said = words(value); return said && said.length <= 400 ? row(plain(key), said, true) : []; }),
    fabric, methods,
  };
}
export { colourText };
