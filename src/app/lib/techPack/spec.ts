/**
 * Tech pack content: turns a Builder project into the facts a factory needs, and nothing else.
 *
 * Everything here is plain data. The PDF renderer decides what each export length shows;
 * this file decides what is true, what is missing and how it is worded for a manufacturer.
 */
import { decorationOf } from '../artworkFinishes';
import type { BuilderState } from '../../pages/Builder';
import type { DesignElement } from '../../components/builder/PrintStudioEditor';
import type { GarmentFabric } from '../../data/garmentFabrics';
import type { PackagingDesign } from '../../data/packaging';
import { packagingSummary } from '../../data/packaging';
import {
  CARE_OPTIONS, LABEL_CATEGORIES, LABEL_FOLDS, LABEL_METHODS, labelPositionName, labelWarnings, unfoldedLabelSize,
  type CareCategory, type GarmentLabel,
} from '../../data/garmentLabels';
import { measurementLabelsForPresets } from '../measurementLabels';
import { MEASUREMENT_HOW_TO } from '../measurementHowTo';
import { getMeasurementTolerance } from '../measurementTolerances';
import { GARMENT_SIZES, baseSize } from '../measurementGrading';
import { productProfile, productWidthCm } from '../../data/productMeasurements';
import { formatMeasurementDisplay } from '../measurements';
import { describeStudioArtwork } from '../studioArtwork';
import { artworkColours } from '../artworkColourSlots';
import { washSpecification } from '../../data/garmentWash';
import { fadeSpecification, normaliseFades } from '../../data/garmentFades';
import { resolveStitchSettings, type StitchSettings, TSHIRT_STITCH_OPTIONS, TSHIRT_STITCH_REGIONS, STITCH_THREAD_OPTIONS, type StitchRegion } from '../../data/tshirtStitching';
import { normaliseStitchLines } from '../../data/stitchLines';
import { ORDER_SIZE_KEYS, type OrderSizeKey } from '../../data/builderSteps';
import { resolveHemSettings } from '../../data/tshirtHemStyles';
import { resolveHoodieFinish } from '../../data/hoodieFinishes';
import { HOODIE_NECKLINES, HOODIE_POSITIONS, HOODIE_PROFILES, HOODIE_TYPES } from '../../data/hoodieNecklines';
import { cordPull, EYELET_STYLES, TIP_STYLES } from '../../data/hoodieTrimAssets';
import { HOODIE_SLEEVES } from '../../data/regularHoodie';
import { PLACKETS, PLACKET_ENDS, buttonRowSpec, isBare, isSplit } from '../../data/buttonRow';
import { GARMENT_DETAIL_ASSETS, GARMENT_DETAIL_OPTIONS, ZIP_PULL_MATERIALS, ZIP_TEETH, detailAsset, type GarmentDetail } from '../../data/garmentDetails';
import { PATCH_TYPES, PATCH_SHAPES, PATCH_FINISHES, PATCH_EDGES, PATCH_DEPTHS, PATCH_STITCHES, PATCH_APPLICATIONS, PATCH_PLATINGS, isEnamel, patchSettings } from '../../data/garmentPatches';
import { PATCH_MOTIFS } from '../../data/patchMotifs';
import { SWEATPANTS_OPTIONS, SWEATPANTS_SHORT_LEGS, sweatpantsBlock, sweatpantsDrawstring } from '../../data/sweatpants';

export type TechPackLength = 'short' | 'standard' | 'full';
export type Row = { label: string; value: string; note?: string; swatch?: string };

/** What the Builder already worked out, so the tech pack says exactly what the Builder shows. */
export type TechPackSource = {
  state: BuilderState;
  projectName: string;
  garmentLabel: string;
  fitLabel: string;
  /** Every fabric part on the garment, with the fabric and colour the Builder resolved for it. */
  parts: { id: string; label: string; role: string; interior?: boolean; fabric?: GarmentFabric; colour?: string }[];
  /** Construction facts as the Review panel lists them. */
  constructionRows: { label: string; value: unknown }[];
  measurementPresets: Record<string, Record<string, string>>;
  artwork: DesignElement[];
  packaging?: PackagingDesign;
  trousers?: boolean;
  /** Hems and cuffs on this garment, as the Hem & cuffs page lists them. */
  hems?: { id: string; name: string; adjustable: boolean }[];
  /** Garment shape choices (hood, sleeves, shoulder…) for the hoodie Builder. */
  selection?: Partial<Record<string, string>>;
};

export type TechPackSettings = {
  length: TechPackLength;
  brandName: string;
  /** Data URL of the logo shown in the header and on the cover. */
  logo?: string;
  /** The customer chose no logo: none is printed, not even the brand kit's. */
  noLogo?: boolean;
  accent: string;
  styleNumber: string;
  season: string;
  version: number;
  preparedFor: string;
  contact: string;
  paper: 'A4' | 'Letter';
  unit: 'cm' | 'in';
  includeQuantities: boolean;
  includeSignOff: boolean;
  /** Download a folder (ZIP) with the PDF and every logo, artwork and part as separate files. */
  includeFiles?: boolean;
  /** A page with the Real view photos (AI photo of the finished garment), when the project has any. */
  includeRealView?: boolean;
  /** Which sides the Real view page shows. */
  realViewSides?: 'both' | 'front';
  confidential: boolean;
  /** Draft / Sample / Production — printed on every page. */
  status: 'Draft' | 'For sampling' | 'For production';
};

export const ONE_SIZE = 'One size';
export type Check = { level: 'missing' | 'advice'; text: string; section: 'Fit & Measurements' | 'Materials & Colour' | 'Construction' | 'Artwork & Graphics' | 'Labels & Branding' | 'Packaging' | 'Quantities' };

export type MeasurementRow = { code: string; id: string; name: string; howTo: string; tolerance: string; values: Record<string, string>; edited: boolean };
export type BomRow = { component: string; material: string; colour?: string; reference?: string; placement: string; note?: string };
export type ArtworkSpec = {
  number: number; id: string; name: string; side: 'front' | 'back'; method: string; widthCm: number; heightCm: number;
  colours: string[]; finish: string; placement: string; fonts: string[]; notes?: string; element: DesignElement;
  /** The size in the customer's own words, when it was written down instead of placed on a drawing. */
  sizeText?: string;
};
/** A part added to the garment (pocket, zip, patch, hardware) or uploaded by the customer (custom collar, sleeve, hood). */
export type DetailSpec = {
  number: number; id: string; kind: string; name: string; side: 'front' | 'back'; rows: Row[];
  /** Custom upload: the drawing the customer's photo was turned into. */
  svg?: string;
  /** On the garment drawing: `data-detail-id` for added parts, `data-layer-id` for uploaded parts. */
  find: { detail?: string; layer?: string };
  /** The customer's own logo on a patch. */
  patchArtwork?: string;
};
export type LabelSpec = { label: GarmentLabel; title: string; rows: Row[]; warnings: string[] };
export type ColourSpec = { hex: string; reference?: string; parts: string[] };

export type TechPackSpec = {
  title: string; garment: string; fit: string; baseSize: string; sizes: string[]; unitLabel: string;
  overview: Row[];
  colours: ColourSpec[];
  bom: BomRow[];
  measurements: MeasurementRow[];
  measurementNote?: string;
  construction: Row[];
  stitching: { area: string; style: string; thread: string; density: string; colour?: string }[];
  stitchingHidden: boolean;
  wash: Row[];
  trims: Row[];
  artwork: ArtworkSpec[];
  details: DetailSpec[];
  labels: LabelSpec[];
  packaging?: { design: PackagingDesign; rows: Row[] };
  quantities: { label: string; bySize: Record<OrderSizeKey, number>; total: number }[];
  notes: Row[];
  /** Base size body width and length (cm), to turn drawn positions into measurements. */
  scale: { bodyWidth: number; bodyLength: number };
  references: { title: string; text: string; files: { name: string; src?: string }[] }[];
  /** The customer's own design pictures: printed in every pack a sample is made from, not only the full one. */
  originals?: boolean;
  /** Labels and packaging written down as instructions rather than designed. */
  branding?: { title: string; rows: Row[] }[];
  /** Views the customer never supplied, so the page says so instead of calling it a missing preview. */
  missingViews?: ('front' | 'back')[];
  checks: Check[];
};

const cap = (value: string) => value ? value[0].toUpperCase() + value.slice(1) : value;
const text = (value: unknown) => typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '';
const hexOf = (value?: string) => value && /^#[\da-f]{6}$/i.test(value) ? value.toUpperCase() : undefined;

const humanise = (id: string) => cap(id.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase());

function measurementRows(source: TechPackSource, unit: 'cm' | 'in'): MeasurementRow[] {
  const { state, measurementPresets: presets } = source;
  const labelled = measurementLabelsForPresets(presets, state.customMeasurements).filter(row => presets[row.id] || state.measurements?.[row.id]);
  const known = new Set(labelled.map(row => row.id as string));
  const extra = Object.keys(presets).filter(id => !known.has(id));
  const rows = [...labelled.map(row => ({ id: row.id as string, name: String(row.label).split('. ').slice(1).join('. ') || humanise(row.id) })), ...extra.map(id => ({ id, name: humanise(id) }))];
  return rows.map((row, index) => {
    const values: Record<string, string> = {};
    let edited = false;
    for (const size of GARMENT_SIZES) {
      const value = state.measurements?.[row.id]?.[size] ?? presets[row.id]?.[size] ?? '';
      if (value !== (presets[row.id]?.[size] ?? '')) edited = true;
      values[size] = value.trim() === '' ? '' : formatMeasurementDisplay(value, unit);
    }
    const tolerance = getMeasurementTolerance(state.measurementTolerances, row.id, baseSize(state.measurementGrading));
    return {
      code: String.fromCharCode(65 + index), id: row.id, name: row.name, howTo: MEASUREMENT_HOW_TO[row.id] ?? (state.customMeasurements?.find(item => item.id === row.id)?.howTo || undefined) ?? 'Measure flat, relaxed, as shown on the diagram.',
      tolerance: tolerance.valueCm === '' ? '' : '± ' + formatMeasurementDisplay(tolerance.valueCm, unit), values, edited,
    };
  });
}

function colourSpecs(source: TechPackSource): ColourSpec[] {
  const specs = new Map<string, ColourSpec>();
  for (const part of source.parts) {
    const hex = hexOf(part.colour);
    if (!hex) continue;
    const reference = source.state.materialSpecs?.['colour:' + part.id] || undefined;
    const entry = specs.get(hex) ?? { hex, reference, parts: [] };
    if (!entry.reference && reference) entry.reference = reference;
    if (!entry.parts.includes(part.label)) entry.parts.push(part.label);
    specs.set(hex, entry);
  }
  if (!specs.size) for (const colour of source.state.colors ?? []) {
    const hex = hexOf(colour.hex);
    if (hex) specs.set(hex, { hex, reference: colour.pantone || undefined, parts: ['Body'] });
  }
  return [...specs.values()];
}

/** Which hem a fabric part is (left cuff, right cuff, bottom hem), so its material can follow the chosen hem construction. */
const hemKey = (label: string) => {
  const l = label.toLowerCase(), side = /\bleft\b/.test(l) ? 'left' : /\bright\b/.test(l) ? 'right' : '';
  return /cuff|sleeve ?hem/.test(l) ? `cuff:${side}` : /bottom ?hem|body ?hem|^hem|waistband|hem band/.test(l) ? 'hem' : '';
};

/** A hat or a panelled garment has no piece called the body: whatever is cut from the garment's own fabric is the main fabric. */
const mainParts = ({ parts, state }: Pick<TechPackSource, 'parts' | 'state'>) => {
  const body = parts.some(part => part.role === 'body'), own = state.fabricAssignments?.garmentDefault;
  return (part: TechPackSource['parts'][number]) => body ? part.role === 'body' : !part.interior && part.fabric?.id === own && !/cuff|hem|waistband|neck|collar|pocket|zip/.test(part.role);
};

function bomRows(source: TechPackSource, spec: Pick<TechPackSpec, 'stitching' | 'stitchingHidden' | 'labels' | 'packaging' | 'trims'>, hemBuild: Map<string, string> = new Map()): BomRow[] {
  const { state } = source;
  const rows: BomRow[] = [];
  const groups = new Map<string, BomRow>();
  const isMain = mainParts(source), mainFabric = source.parts.find(isMain)?.fabric;
  for (const part of source.parts) {
    // A cuff or hem sewn as a fold is cut from the body fabric; one sewn as a rib band needs rib. The construction decides.
    const build = hemBuild.get(hemKey(part.label));
    const ribBand = build && /rib/.test(build), folded = build && !ribBand && build !== 'raw' && build !== 'distressed' && build !== 'binding';
    const fabric = folded && mainFabric ? mainFabric : part.fabric;
    const ribMissing = ribBand && !/rib/i.test(part.fabric?.name ?? '');
    const name = ribMissing ? `Rib knit (1×1 or 2×2, to match ${mainFabric?.name ?? 'body'}) · weight to confirm` : fabric ? `${fabric.name} · ${state.materialSpecs?.composition && (isMain(part) || part.fabric?.id.startsWith('yarn-') && state.fabricAssignments?.garmentDefault?.startsWith('yarn-')) ? state.materialSpecs.composition : fabric.composition} · ${isMain(part) && Number(state.gsm) > 0 ? state.gsm : fabric.gsm} GSM` : 'Fabric to confirm';
    const colour = hexOf(part.colour);
    const key = `${name}|${colour}`;
    const existing = groups.get(key);
    if (existing) { existing.placement += ', ' + part.label; continue; }
    const row: BomRow = {
      component: part.interior ? 'Inside fabric' : isMain(part) || folded ? 'Main fabric' : part.role === 'neck' ? 'Neck trim' : ribBand ? 'Rib' : part.role === 'cuff' ? 'Cuffs / rib' : part.role === 'waistband' ? 'Waistband' : cap(part.role),
      material: name, colour, reference: state.materialSpecs?.['colour:' + part.id] || undefined, placement: part.label,
    };
    groups.set(key, row); rows.push(row);
  }
  if (!rows.length) rows.push({ component: 'Main fabric', material: [text(state.fabricType).replaceAll('-', ' '), state.gsm ? state.gsm + ' GSM' : ''].filter(Boolean).join(' · ') || 'Fabric to confirm', colour: hexOf(state.colors?.[0]?.hex), reference: state.colors?.[0]?.pantone || undefined, placement: 'Whole garment' });
  if (!spec.stitchingHidden) {
    const threads = new Map<string, string[]>();
    for (const stitch of spec.stitching) { const key = stitch.colour ?? ''; threads.set(key, [...(threads.get(key) ?? []), stitch.area]);
      const second = stitch.thread.match(/second thread (#[\dA-F]{6})/)?.[1]; if (second) threads.set(second, [...(threads.get(second) ?? []), `${stitch.area} (second thread)`]); }
    for (const [colour, areas] of threads) rows.push({ component: 'Sewing thread', material: `${state.garmentWash?.threadFade || state.tshirtStitching?.global?.material === 'cotton' ? 'Cotton' : state.tshirtStitching?.global?.material === 'nylon' ? 'Nylon' : state.tshirtStitching?.global?.material === 'polyester' ? 'Polyester' : 'Core-spun polyester'} thread`, colour: hexOf(colour) ?? hexOf(state.stitchingColor), placement: areas.join(', '), note: hexOf(colour) || hexOf(state.stitchingColor) ? undefined : 'Match to body colour' });
  }
  for (const trim of spec.trims) rows.push({ component: 'Trim', material: trim.label, colour: trim.swatch, placement: trim.value });
  for (const label of spec.labels) rows.push({ component: label.title, material: `${LABEL_METHODS[label.label.method]} · ${label.label.widthMm} × ${label.label.heightMm} mm`, colour: hexOf(label.label.background), placement: labelPositionName(label.label.position, source.trousers) });
  if (spec.packaging && spec.packaging.design.category !== 'none') rows.push({ component: 'Packaging', material: `${spec.packaging.rows.find(row => row.label === 'Variation')?.value ?? 'Packaging'} · ${spec.packaging.design.material}`, colour: hexOf(spec.packaging.design.exterior), placement: 'Per unit' });
  return rows;
}

function stitchingRows(source: TechPackSource) {
  const settings = source.state.tshirtStitching ?? {};
  const label = (region: StitchRegion) => source.trousers ? ({ neckline: 'Waistband', armhole: 'Pocket openings', bottom: 'Leg hems', side: 'Leg seams' } as Record<string, string>)[region] ?? TSHIRT_STITCH_REGIONS[region] : TSHIRT_STITCH_REGIONS[region];
  const colourName = (value: string | undefined) => hexOf(value)?.toUpperCase();
  const spell = (value: StitchSettings) => {
    const extras = [value.weight && Math.abs(value.weight - 1) > .05 ? `${Math.round(value.weight * 100)}% thickness` : '', value.sheen === 'shiny' ? 'shiny' : '', colourName(value.color2) ? `second thread ${colourName(value.color2)}` : ''].filter(Boolean);
    const ends = [value.bartacks ? 'bartacks at both ends' : '', value.looseEnds ? 'thread ends left loose' : ''].filter(Boolean);
    return {
      style: TSHIRT_STITCH_OPTIONS.find(option => option.value === (value.style ?? 'standard'))?.label + (ends.length ? `, ${ends.join(', ')}` : ''),
      thread: [STITCH_THREAD_OPTIONS[value.thread ?? 'regular'], ...extras].join(', '),
      density: `${value.density ?? 10} SPI${['double', 'triple', 'coverstitch', 'flatlock', 'sashiko'].includes(value.style ?? '') ? ` · ${value.spacingMm ?? 6} mm gauge` : ''}`,
      colour: hexOf(value.color) ?? hexOf(source.state.partColors?.stitching) ?? hexOf(source.state.stitchingColor),
    };
  };
  const describe = (region?: StitchRegion) => spell(region ? resolveStitchSettings({ ...settings, hidden: false }, region) : settings.global ?? {});
  const has = (part: RegExp) => source.parts.some(item => part.test(item.id));
  // Seams the customer chose to topstitch, when this garment has them.
  const added = (source.trousers ? [] : settings.added ?? []).filter(region => (!/^hood/.test(region) || has(/hood/i)) && (region !== 'pocket' || has(/pocket/i)) && resolveStitchSettings({ ...settings, hidden: false }, region).style !== 'none');
  const plain = (region: StitchRegion) => !source.trousers && !added.includes(region) && (/^(hood|hoodSeam|pocket|side)$/.test(region) || (has(/hood/i) && /^(neckline|shoulder)$/.test(region)));
  const overrides = (Object.keys(TSHIRT_STITCH_REGIONS) as StitchRegion[]).filter(region => settings[region] && !plain(region));
  const rows = [{ area: overrides.length ? 'All other seams' : 'All seams', ...describe() }];
  for (const region of overrides) {
    const row = { area: label(region), ...describe(region) };
    if (row.style !== rows[0].style || row.thread !== rows[0].thread || row.density !== rows[0].density || row.colour !== rows[0].colour) rows.push(row);
  }
  if (rows.length === 1) rows[0].area = 'All seams';
  const same = added.filter(region => !rows.some(row => row.area === label(region)));
  if (same.length) rows[0].area += `, including topstitching on: ${same.map(region => label(region).toLowerCase()).join(', ')}`;
  normaliseStitchLines(settings.lines).filter(line => !line.hidden).forEach((line, index) => rows.push({
    area: `Drawn line ${index + 1}, ${line.view === 'both' ? 'front and back' : line.view}${line.mirror ? ', mirrored' : ''} (follow the garment drawing)`, ...spell({ ...line.settings, color: line.settings.color ?? settings.global?.color }) }));
  return rows;
}

function artworkPlacement(element: DesignElement, state: BuilderState): string {
  const side = element.side ?? 'front';
  const frames = state.artworkLayoutFrames?.[side]?.frames;
  const body = frames && (frames.base ?? frames.body ?? Object.values(frames).sort((a, b) => b.width * b.height - a.width * a.height)[0]);
  const units = element.artworkUnitsPerCm ?? 10;
  if (!body || !(body.width > 0)) return side === 'back' ? 'Back, as shown' : 'Front, as shown';
  const cx = (element.x - body.x) / body.width, top = element.y - element.height / 2 - body.y;
  const offset = (element.x - (body.x + body.width / 2)) / units, down = top / units;
  // A hat, bag or pair of trousers has no chest or shoulder line to measure from.
  const kind = productProfile(state.importedGarment)?.kind ?? (/trouser|pant|short|jogger/i.test(state.garmentType) ? 'trousers' : 'top'), worn = kind === 'top' || kind === 'dress';
  const area = !worn ? side === 'back' ? 'Back' : 'Front' : side === 'back' ? (top / body.height < .25 ? 'Upper back' : 'Centre back')
    : Math.abs(cx - .5) > .12 && element.width / body.width < .4 ? (cx > .5 ? 'Left chest' : 'Right chest')
      : top / body.height < .3 ? 'Centre chest' : 'Centre front';
  const across = Math.abs(offset) < .3 ? 'centred' : `centre ${Math.abs(offset).toFixed(1)} cm ${offset > 0 === (side === 'front') ? 'to wearer’s left' : 'to wearer’s right'}`;
  return `${area} · top edge ${Math.max(0, down).toFixed(1)} cm below ${worn ? 'shoulder line' : 'the top edge'} · ${across}`;
}

/** The finish chosen as a look (embroidery, puff) when no production finish was set. Plain DTG adds nothing. */
const made = (element: ArtworkSpec['element']) => { const { method, finish } = decorationOf(element); return method === 'DTG' || method === element.printMethod ? undefined : finish; };

function artworkSpecs(source: TechPackSource): ArtworkSpec[] {
  const items = source.artwork.filter(element => !element.hidden && !element.sketchOnly && !element.tracingReference && element.type !== 'distress');
  const notes = source.state.extraDetails as Record<string, string | undefined>;
  return items.map((element, index) => {
    const units = element.artworkUnitsPerCm ?? 10;
    const fonts = [...new Set([element.fontFamily, ...(element.textCharacterStyles ?? []).map(style => style.style.fontDisplayName ?? style.style.fontFamily), ...(element.children ?? []).map(child => child.fontFamily)].filter((font): font is string => Boolean(font)))];
    return {
      number: index + 1, id: element.id, name: describeStudioArtwork(element) || `Artwork ${index + 1}`, side: element.side ?? 'front',
      method: decorationOf(element).method, widthCm: element.width / units, heightCm: element.height / units,
      colours: artworkColours(element).map(colour => colour.toUpperCase()),
      finish: [(element.artworkFinish ?? made(element))?.type, (element.artworkFinish ?? made(element))?.heightMm ? `${(element.artworkFinish ?? made(element))!.heightMm} mm raised` : ''].filter(Boolean).join(' · ') || 'Standard ink',
      placement: artworkPlacement(element, source.state), fonts: element.type === 'text' || fonts.length ? fonts : [],
      notes: notes['designPrint:' + element.id]?.trim() || undefined, element,
    };
  });
}

function labelSpecs(source: TechPackSource): LabelSpec[] {
  return (source.state.garmentLabels ?? []).map((label, index) => {
    const unfolded = unfoldedLabelSize(label);
    const care = label.careConfirmed && label.care ? Object.entries(label.care).map(([key, value]) => (CARE_OPTIONS[key as CareCategory] as Record<string, string>)[value]).filter(value => value && value !== 'Incomplete').join(' · ') : '';
    const rows: Row[] = [
      { label: 'Method', value: LABEL_METHODS[label.method] },
      { label: 'Finished size', value: `${label.widthMm} × ${label.heightMm} mm` },
      ...(unfolded.width !== label.widthMm || unfolded.height !== label.heightMm ? [{ label: 'Cut size', value: `${unfolded.width} × ${unfolded.height} mm` }] : []),
      { label: 'Fold', value: LABEL_FOLDS[label.fold] },
      { label: 'Position', value: labelPositionName(label.position, source.trousers) },
      { label: 'Colours', value: `Ground ${label.background.toUpperCase()} · Text ${label.foreground.toUpperCase()}`, swatch: hexOf(label.background) },
      ...(label.brand ? [{ label: 'Brand text', value: label.brand }] : []),
      ...(label.size ? [{ label: 'Size shown', value: label.size }] : []),
      ...(label.composition ? [{ label: 'Composition', value: label.composition }] : []),
      ...(label.origin ? [{ label: 'Country of origin', value: label.origin }] : []),
      { label: 'Care', value: care || 'Factory to add care symbols for the final fabric' },
      ...(label.stitchingPlacement && label.stitchingPlacement !== 'none' ? [{ label: 'Attachment', value: `Sewn · ${label.stitchingPlacement.replace('-', ' & ')}` }] : []),
    ];
    return { label, title: `${LABEL_CATEGORIES[label.category].replace(/s$/, '')} ${index + 1}`, rows, warnings: labelWarnings(label) };
  });
}

function trimRows(source: TechPackSource): Row[] {
  return (source.state.garmentDetails ?? []).filter(detail => detail.name).map(detail => ({
    label: detail.name,
    value: [cap(detail.view ?? 'front'), detail.zipTeethColor ? `teeth ${detail.zipTeethColor.toUpperCase()}` : '', detail.zipPullColor ? `pull ${detail.zipPullColor.toUpperCase()}` : ''].filter(Boolean).join(' · '),
    swatch: hexOf((detail as { fill?: string }).fill),
  }));
}

const hexName = (value?: string) => hexOf(value) ? value!.toUpperCase() : undefined;

/** The base size's body width and length in cm: the scale for placing parts and artwork. */
export function bodyScale(source: TechPackSource) {
  const { state } = source;
  const base = baseSize(state.measurementGrading);
  const cm = (ids: string[]) => { for (const id of ids) { const value = parseFloat(state.measurements?.[id]?.[base] ?? source.measurementPresets[id]?.[base] ?? ''); if (value > 0) return value; } return 0; };
  const product = productProfile(state.importedGarment);
  if (product) return { bodyWidth: productWidthCm(state, base) ?? 0, bodyLength: cm([product.lengthId]) };
  return { bodyWidth: cm(source.trousers ? ['hip', 'waist'] : ['chestWidth', 'bottomWidth', 'hemWidth']), bodyLength: cm(source.trousers ? ['outseam', 'frontRise'] : ['bodyLength', 'halfLength']) };
}

/** How a buttoned front is made: placket, buttons and which side goes on top. */
export function buttonRowRows(detail: GarmentDetail, bodyWidth: number) {
  const rows: { label: string; value: string; swatch?: string }[] = [];
  if (!detail.buttonRow || !detail.opening) return rows;
  const row = detail.buttonRow, made = buttonRowSpec(detail, row.span && bodyWidth ? bodyWidth / row.span : 0), snaps = detail.variant === 'button-06', piece = snaps ? 'press studs' : 'buttons';
  if (isSplit(detail)) return [{ label: 'Neck opening', value: ['Split neck, faced inside and topstitched, no buttons', made.length && `${made.length} long`, made.width && `${made.width} facing`].filter(Boolean).join(' · '), swatch: hexOf(row.colour) }];
  const placket = `${PLACKETS.find(item => item.value === row.placket)?.label ?? 'Classic'} placket`, under = row.placket === 'hidden' ? ', buttons covered by a flap' : '';
  rows.push({ label: 'Placket', value: [placket + under, made.width && `${made.width} wide`, made.length && `${made.length} long`, detail.opening.attachment !== 'full-front' && row.placket !== 'ribbed' && `${(PLACKET_ENDS.find(item => item.value === row.end)?.label ?? 'Square').toLowerCase()} bottom`].filter(Boolean).join(' · '), swatch: hexOf(row.colour) });
  if (row.colour) rows.push({ label: 'Placket colour', value: hexName(row.colour) ?? row.colour, swatch: hexOf(row.colour) });
  if (row.placket === 'piped') rows.push({ label: 'Piping', value: row.piping ? hexName(row.piping) ?? row.piping : 'Contrast piping on the edge, colour as drawn', swatch: hexOf(row.piping) });
  if (isBare(detail)) return [...rows, { label: 'Fastening', value: `None, the placket hangs open · ${made.over}` }];
  rows.push({ label: snaps ? 'Press studs' : 'Buttons', value: [`${made.count} ${made.count === 1 ? piece.slice(0, -1) : piece} per garment`, made.button && `about ${made.button}`, made.spacing && `${made.spacing} apart`, made.first && `first ${made.first} below the ${row.band ? 'neckband' : 'neck edge'}`].filter(Boolean).join(' · ') });
  rows.push({ label: 'Fastening', value: [made.over, !snaps && `${row.hole === 'vertical' ? 'upright' : 'horizontal'} buttonholes`].filter(Boolean).join(' · ') });
  return rows;
}

/** Every pocket, zip, patch, piece of hardware and uploaded part, with what a factory needs to make it. */
function detailSpecs(source: TechPackSource): DetailSpec[] {
  const { state } = source;
  const out: Omit<DetailSpec, 'number'>[] = [];
  // Parts are placed as fractions of the body; the base size's chest width and body length turn that into cm.
  const base = baseSize(state.measurementGrading);
  const { bodyWidth, bodyLength } = bodyScale(source);
  // An uploaded product's only zip is already in the measurement table; a second length would contradict it.
  const product = productProfile(state.importedGarment), zips = (state.garmentDetails ?? []).filter(detail => detail.type === 'zip' && !detail.hidden && detail.view !== 'back');
  const measuredZip = product?.sizes.zipLength && zips.length === 1 ? zips[0].id : undefined, sized = product?.oneSize ? '' : `, size ${base.toUpperCase()}`;
  const where = (x: number, y: number, view: 'front' | 'back') => {
    const offset = (x - .5) * bodyWidth, across = Math.abs(offset) < 1 ? 'centred' : `${Math.abs(offset).toFixed(1)} cm to the wearer’s ${(offset > 0) === (view === 'front') ? 'left' : 'right'} of centre`;
    return bodyWidth && bodyLength ? `Centre ${(y * bodyLength).toFixed(1)} cm below the top of the body · ${across}` : (x < .42 ? (view === 'front' ? 'Wearer’s right' : 'Wearer’s left') : x > .58 ? (view === 'front' ? 'Wearer’s left' : 'Wearer’s right') : 'Centre') + (y < .35 ? ', upper body' : y > .65 ? ', lower body' : ', mid body');
  };
  for (const detail of state.garmentDetails ?? []) {
    if (detail.hidden) continue;
    const base = GARMENT_DETAIL_ASSETS[detail.type]?.label ?? words(String(detail.type));
    const variant = (GARMENT_DETAIL_OPTIONS[detail.type] as readonly { id: string; label?: string; name?: string }[] | undefined)?.find(option => option.id === detail.variant);
    const style = variant ? variant.label ?? variant.name ?? words(variant.id) : undefined;
    const custom = detail.customAsset;
    const rows: Row[] = [
      { label: 'Type', value: custom ? `Custom ${(custom.detailType ?? 'pocket')}, from the customer’s ${custom.source}` : base },
      ...(style && style !== base ? [{ label: 'Style', value: style }] : []),
      ...(custom?.analysis.construction ? [{ label: 'Construction', value: custom.analysis.construction }] : []),
      { label: 'Side', value: cap(detail.view ?? 'front') },
      ...(hexName(detail.fill) ? [{ label: 'Colour', value: hexName(detail.fill)!, swatch: hexOf(detail.fill) }] : []),
    ];
    if (detail.patch) {
      const patch = patchSettings(detail.patch), cut = patch.designMode === 'logo', plated = isEnamel(patch.material) ? detail.outline : patch.material === 'metal' ? detail.fill : undefined, stitched = !cut && patch.stitchedEdge && (patch.finish === 'sewOn' || patch.finish === 'stitched');
      rows.push({ label: 'Patch', value: [PATCH_TYPES[patch.material], cut ? `Cut round the design${patch.cutBorder ? ', with a border' : ''}` : patch.shape === 'custom' ? 'Custom outline, as drawn' : PATCH_SHAPES[patch.shape]].filter(Boolean).join(' · ') });
      const make = [!cut && PATCH_EDGES[patch.edgeStyle], PATCH_DEPTHS[patch.depth], PATCH_FINISHES[patch.finish], stitched && PATCH_STITCHES[patch.stitchStyle]].filter(Boolean).join(' · ');
      if (make) rows.push({ label: 'Edge & attach', value: make });
      if (plated) rows.push({ label: 'Plating', value: `${PATCH_PLATINGS.find(([, hex]) => hex === plated.toUpperCase())?.[0] ?? hexName(plated) ?? plated}, ${patch.surfaceFinish}${isEnamel(patch.material) && patch.enamelFinish !== 'gloss' ? ` · ${patch.enamelFinish} enamel` : ''}`, swatch: hexOf(plated) });
      if (!plated && (cut ? patch.cutBorder > 0 : patch.borderThickness > 0) && hexName(detail.outline)) rows.push({ label: 'Border colour', value: hexName(detail.outline)!, swatch: hexOf(detail.outline) });
      if (patch.motif) { const emblem = PATCH_MOTIFS[patch.motif]; rows.push({ label: 'Emblem', value: `${emblem.label} · ${PATCH_APPLICATIONS[patch.application]} · ${[...new Set(emblem.parts.map(part => part.ink))].map(ink => [patch.motifColour, patch.motifColour2, patch.motifColour3][ink - 1]).join(', ')}`, swatch: hexOf(patch.motifColour) }); }
      if (patch.text) rows.push({ label: 'Text', value: `“${patch.text}”${patch.textMethod ? ' · ' + words(patch.textMethod) : ''}${patch.textFont ? ' · ' + patch.textFont : ''}`, swatch: hexOf(patch.textColour) });
      if (patch.text2) rows.push({ label: 'Second line', value: `“${patch.text2}”`, swatch: hexOf(patch.text2Colour ?? patch.textColour) });
      if (patch.artwork) rows.push({ label: 'Logo', value: `${patch.artworkName || 'Customer logo'} · supplied as a PNG file` });
    }
    if (detail.type === 'drawstring') {
      const trim = detail.hoodieTrim ?? {}, pick = (options: readonly (readonly [string, string])[], id: string) => options.find(([key]) => key === id)?.[1] ?? words(id);
      if (detail.variant !== 'cord-elastic') rows.push({ label: 'Cord ends', value: pick(TIP_STYLES, trim.tip ?? 'cylinder') });
      rows.push({ label: 'Cord holes', value: pick(EYELET_STYLES, trim.eyelet ?? 'stitched') });
      if (cordPull(trim)) rows.push({ label: 'Drawing shows', value: 'The hood with its cord pulled. Cut and measure the hood with the cord loose.' });
    }
    if (detail.type === 'zip') {
      const parts = [hexName(detail.zipTeethColor) && `teeth ${hexName(detail.zipTeethColor)}`, hexName(detail.zipSliderColor) && `slider ${hexName(detail.zipSliderColor)}`, hexName(detail.zipPullColor) && `pull ${hexName(detail.zipPullColor)}`, detail.zipPullArt ? `own pull “${detail.zipPullArt.name}”` : detail.zipPullStyle && words(String(detail.zipPullStyle)) + ' pull'].filter(Boolean);
      const made = [detail.zipTeeth && `${ZIP_TEETH.find(type => type.id === detail.zipTeeth)?.label} zip`, detail.zipPullArt?.finish === 'picture' ? 'pull made as pictured' : detail.zipPullMaterial && `${ZIP_PULL_MATERIALS.find(material => material.id === detail.zipPullMaterial)?.label} pull`].filter(Boolean);
      if (made.length) rows.push({ label: 'Zip type', value: made.join(' · ') });
      if (parts.length) rows.push({ label: 'Zip', value: parts.join(' · ') });
    }
    if (detail.opening) {
      const where = ({ neckline: 'From the neckline', shoulder: 'At the shoulder', 'side-seam': 'In the side seam', hem: 'From the hem', 'full-front': 'Full-length centre front, hem to neck', free: 'As drawn' } as Record<string, string>)[detail.opening.attachment] ?? words(detail.opening.attachment);
      rows.push({ label: 'Opening', value: where });
    }
    rows.push(...buttonRowRows(detail, bodyWidth));
    if (detail.type === 'zip') {
      // What the zip supplier needs; the drawing cannot say these, so they are asked for, not guessed.
      rows.push({ label: 'Zip spec', value: `${detail.opening?.attachment === 'full-front' || /separating|open[- ]end/i.test(detail.name ?? '') ? 'Open-ended (separating)' : detail.importedClosureId ? 'Open or closed end to confirm' : 'Closed-end'} · #5 coil or metal to confirm · tape colour ${hexName(detail.fill) ?? 'to match body'} · length from ${detail.id === measuredZip ? '“Zipper length” in the measurements' : 'the Size row'}, 1 per garment` });
    }
    if (!(detail.patch && !custom && (patchSettings(detail.patch).designMode === 'logo' || !['sewOn', 'stitched'].includes(patchSettings(detail.patch).finish) || !detail.patch.stitchedEdge)) && hexName(detail.stitch) && GARMENT_DETAIL_ASSETS[detail.type] && 'stitch' in GARMENT_DETAIL_ASSETS[detail.type] && (GARMENT_DETAIL_ASSETS[detail.type] as { stitch?: boolean }).stitch) rows.push({ label: 'Stitch colour', value: hexName(detail.stitch)!, swatch: hexOf(detail.stitch) });
    try {
      const asset = detailAsset(detail);
      const w = asset.width * (detail.scaleX ?? detail.scale ?? 1) * bodyWidth, h = asset.ratio ? w / asset.ratio * ((detail.scaleY ?? detail.scale ?? 1) / (detail.scaleX ?? detail.scale ?? 1)) : 0;
      if (w > .3 && h > .3 && detail.placementArea !== 'canvas' && !detail.buttonRow && detail.id !== measuredZip) rows.splice(1, 0, { label: 'Size', value: `about ${w.toFixed(1)} × ${h.toFixed(1)} cm (W × H)${sized}` });
    } catch { /* Unknown part: the drawing shows its size. */ }
    if (detail.placementArea !== 'canvas' && !detail.buttonRow) rows.splice(rows.findIndex(row => row.label === 'Side') + 1, 0, { label: 'Placement', value: where(detail.x, detail.y, detail.view === 'back' ? 'back' : 'front') });
    if (detail.rotation) rows.push({ label: 'Angle', value: `${Math.round(detail.rotation)}°` });
    if (detail.flipX || detail.flipY) rows.push({ label: 'Mirrored', value: detail.flipX && detail.flipY ? 'Both ways' : detail.flipX ? 'Left to right' : 'Top to bottom' });
    out.push({ id: detail.id, kind: custom ? 'Custom part' : base, name: detail.name || base, side: detail.view === 'back' ? 'back' : 'front', rows, svg: custom?.svg, find: { detail: detail.id }, patchArtwork: detail.patch?.artwork });
  }
  // Uploaded collars, sleeves and hoods sit on the garment as layers.
  const seen = new Set<string>();
  for (const instance of Object.values(state.customAssetInstances ?? {})) {
    const definition = state.customAssets?.find(item => item.id === instance.definitionId);
    if (!definition || definition.category === 'pocket' || seen.has(definition.id + instance.view)) continue;
    seen.add(definition.id + instance.view);
    const kind = `Custom ${definition.category}`;
    out.push({ id: `${definition.id}-${instance.view}`, kind, name: definition.name || kind, side: instance.view === 'back' ? 'back' : 'front', svg: definition.svg, find: { layer: definition.registration.layerId },
      rows: [
        { label: 'Type', value: `${kind}, from the customer’s ${definition.source}` },
        ...(definition.analysis.construction ? [{ label: 'Construction', value: definition.analysis.construction }] : []),
        ...(definition.registration.side ? [{ label: 'Side', value: `${cap(instance.view)} · ${cap(definition.registration.side)} as worn` }] : [{ label: 'Side', value: cap(instance.view) }]),
        { label: 'Make to', value: 'The drawing beside this, fitted to the garment as shown. Pattern to be confirmed on the sample.' },
      ] });
  }
  return out.map((item, index) => ({ ...item, number: index + 1 }));
}

const HEM_NAMES: Record<string, string> = { 'single-fold': 'Single fold hem', 'double-fold': 'Double fold hem', raw: 'Raw edge', distressed: 'Distressed edge', binding: 'Bound edge', rib: 'Rib band', 'extended-rib': 'Extended rib band', elasticated: 'Elasticated cuff', adjustable: 'Adjustable cuff', 'turn-up': 'Turn-up' };
const STITCH_NAMES = Object.fromEntries(TSHIRT_STITCH_OPTIONS.map(option => [option.value, option.label])) as Record<string, string>;

/** Each hem in words a machinist can follow: construction, finished depth, folds and stitch. */
function hemRows(source: TechPackSource, build?: Map<string, string>): Row[] {
  return (source.hems ?? []).map(region => {
    const hoodie = source.selection?.hoodieFit || source.selection?.base?.includes('hoodie');
    const hem = hoodie ? resolveHoodieFinish(source.selection ?? {}, source.state.tshirtHemStyles, region.id) : resolveHemSettings(source.state.tshirtHemStyles, region.id);
    const construction = hem.construction ?? (hem.finish === 'ribbed' ? 'rib' : hem.finish === 'none' ? 'raw' : 'single-fold');
    build?.set(hemKey(region.name), construction);
    if (!region.adjustable) return { label: region.name, value: 'As supplied in the uploaded design' };
    const depth = hem.depthCm ?? Math.round((hem.depth ?? 1) * 25) / 10;
    const parts = [HEM_NAMES[construction] ?? construction];
    if (construction === 'distressed') parts.push(`unevenness ${hem.distressAmount ?? 58}/100, tears ${hem.distressDepth ?? 65}/100, fibres ${hem.frayAmount ?? 75}/100`);
    else if (construction !== 'raw') parts.push(`${depth} cm finished`);
    if (construction === 'double-fold') parts.push(`first fold ${Math.min(hem.firstFoldCm ?? .8, depth - .2)} cm`);
    if (hem.openingCm) parts.push(`opening ${hem.openingCm} cm`);
    if (hem.stitchStyle && construction !== 'raw' && construction !== 'distressed') parts.push(hem.stitchStyle === 'none' ? 'no visible stitch' : STITCH_NAMES[hem.stitchStyle] ?? hem.stitchStyle);
    return { label: region.name, value: parts.join(' · '), swatch: hexOf(hem.color) };
  });
}

const words = (value: string) => value.replace(/[-_]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase());
const pick = (options: readonly (readonly [string, string])[], value: string | undefined, fallback: string) => (options.find(([id]) => id === (value ?? fallback)) ?? options[0])[1];

/** The hoodie keeps its shape choices outside the generic garment rows. */
function hoodieRows(selection: Partial<Record<string, string>>, source?: TechPackSource): Row[] {
  const crewneck = selection.hoodieStyle === 'crewneck';
  const zip = (source?.state.garmentDetails ?? []).find(detail => detail.type === 'zip' && !detail.hidden && (detail.view ?? 'front') === 'front');
  const cord = (source?.state.garmentDetails ?? []).find(detail => detail.type === 'drawstring' && !detail.hidden);
  const lining = source?.parts.find(part => /hood/i.test(part.label) && (part.interior || /lining/i.test(part.label)))?.fabric;
  const body = source?.parts.find(part => part.role === 'body')?.fabric;
  const rows: Row[] = [
    { label: 'Style', value: crewneck ? (zip ? 'Zip-front sweatshirt' : 'Crewneck sweatshirt') : zip ? 'Zip-up hoodie (front zip, see Details & trims)' : selection.hoodieStyle ? words(selection.hoodieStyle) : 'Pullover hoodie' },
    { label: 'Shoulder', value: selection.hoodieShoulder ? words(selection.hoodieShoulder) : 'Set-in shoulder' },
    { label: 'Sleeves', value: pick(HOODIE_SLEEVES, selection.hoodieSleeve, 'full') },
  ];
  if (crewneck) {
    const neck = HOODIE_NECKLINES[(selection.hoodieNeckline ?? 'crew') as keyof typeof HOODIE_NECKLINES];
    rows.push({ label: 'Neckline', value: neck?.label ?? words(selection.hoodieNeckline ?? 'crew') });
  } else {
    rows.push(
      { label: 'Hood', value: `${pick(HOODIE_TYPES, selection.hoodieType, 'regular')} · ${pick(HOODIE_PROFILES, selection.hoodieProfile, 'standard')} · ${pick(HOODIE_POSITIONS, selection.hoodiePosition, 'raised')}` },
      { label: 'Hood opening', value: selection.hoodOpeningFinish === 'raw' ? 'Raw opening' : 'Stitched edge' },
      { label: 'Hood lining', value: selection.hoodieLining === 'single' ? 'Single layer' : lining && body && lining.name !== body.name ? `Double layer, lined in ${lining.name} (see Materials)` : 'Double layer, lined in the body fabric' },
      { label: 'Drawcord', value: cord ? 'Yes, see Details & trims' : selection.hoodieDrawcord === 'on' ? 'Yes, with eyelets' : 'None' },
    );
    if (selection.hoodOverlap === 'on') rows.push({ label: 'Hood front', value: 'Overlapping at the neck' });
  }
  return rows;
}

/** Trousers keep their shape choices in the garment selection, like the hoodie. */
function trouserRows(selection: Partial<Record<string, string>>): Row[] {
  const block = sweatpantsBlock(selection);
  const option = (key: keyof typeof SWEATPANTS_OPTIONS, value: string) => pick(SWEATPANTS_OPTIONS[key].options, value, value);
  const cord = sweatpantsDrawstring(selection);
  const front = selection.pantsFrontPocket ?? 'side-seam', back = selection.pantsBackPocket ?? 'none';
  const pockets = [front !== 'none' && `${words(front)} front pockets`, back !== 'none' && `${words(back)} back pocket`].filter(Boolean).join(' · ') || 'No pockets';
  return [
    { label: 'Rise', value: option('pantsRise', selection.pantsRise ?? 'mid') },
    { label: 'Length', value: block.short ? 'Shorts' : 'Full length' },
    { label: 'Leg shape', value: block.short ? pick(SWEATPANTS_SHORT_LEGS, block.leg, 'straight') : option('pantsLeg', block.leg) },
    { label: 'Waistband', value: option('pantsWaist', block.waist) },
    { label: 'Drawcord', value: cord === 'none' ? 'None' : cord === 'internal' ? 'Internal drawcord' : 'External drawcord with eyelets' },
    { label: 'Pockets', value: pockets },
    { label: 'Fly', value: selection.pantsFly === 'none' || !selection.pantsFly ? 'No fly' : 'Faux fly seam (stitched, not opening)' },
    { label: 'Leg opening', value: option('pantsHem', block.hem) + (selection.pantsHemDepth ? ` · ${selection.pantsHemDepth} cm` : '') },
  ];
}

const NOTE_NAMES: Record<string, string> = {
  measurements: 'Fit & measurements', fabric: 'Fabric', neck: 'Neck', sleeves: 'Sleeves', hem: 'Hems', pockets: 'Pockets', labels: 'Labels',
  packaging: 'Packaging', fading: 'Fading', stitching: 'Stitching', referenceUploadNotes: 'Reference notes', designFabric: 'Fabric requirements',
  designTrims: 'Trims & lining', designColours: 'Colour matching', designConstruction: 'Construction', designFinish: 'Wash & finishing', designDecoration: 'Decoration',
};

export function buildTechPackSpec(source: TechPackSource, settings: Pick<TechPackSettings, 'unit'>): TechPackSpec {
  const { state } = source;
  const stitching = stitchingRows(source);
  const stitchingHidden = Boolean(state.tshirtStitching?.hidden);
  const labels = labelSpecs(source);
  const packaging = source.packaging ? { design: source.packaging, rows: packagingSummary(source.packaging).map(([label, value]) => ({ label, value })) } : undefined;
  const trims = trimRows(source);
  // Added parts have their own page (Details & trims); the generic rows only repeat them as colour and position.
  const detailNames = new Set((state.garmentDetails ?? []).map(detail => detail.name.toLowerCase()));
  const hemBuild = new Map<string, string>();
  const hems = hemRows(source, hemBuild), hemNames = new Set(hems.map(row => row.label));
  const construction: Row[] = [
    ...(source.selection?.hoodieFit || source.selection?.base?.includes('hoodie') ? hoodieRows(source.selection, source) : []),
    ...(source.trousers && source.selection ? trouserRows(source.selection) : []),
    ...source.constructionRows.map(row => ({ label: words(row.label), value: text(row.value) }))
      // Generic rows can hold raw ids or empty choices; those tell a factory nothing.
      .filter(row => !detailNames.has(row.label.toLowerCase()) && !/^#[\da-f]{6}\s*·\s*-?\d/i.test(row.value))
      .filter(row => row.value && !/^none$/i.test(row.value) && !row.value.includes(':') && row.label !== 'Base' && !hemNames.has(row.label) && !(hems.length && /^hem construction$/i.test(row.label)) && !/^stitching$/i.test(row.label) && !row.label.startsWith('Wash')),
    ...hems,
    { label: 'Other seams', value: source.trousers || (productProfile(state.importedGarment)?.kind ?? 'top') === 'trousers' ? 'Inside seams joined with a 4-thread overlock (crotch seam reinforced). Visible topstitching is only as listed under Stitching.' : state.importedGarment && !/^(top|dress)$/.test(productProfile(state.importedGarment)?.kind ?? '') ? 'Inside seams neatly finished to suit the fabric. Visible topstitching is only as listed under Stitching. Confirm on the sample.' : 'Inside seams joined with a 4-thread overlock, shoulder seams taped. Visible topstitching is only as listed under Stitching. Confirm on the sample.' },
  ];
  const fades = normaliseFades(state.garmentWash?.fades).filter(fade => !fade.hidden);
  const partName = (id: string) => source.parts.find(part => part.id === id)?.label.toLowerCase() ?? id;
  const washRows: Row[] = state.garmentWash && (state.garmentWash.type !== 'none' || fades.length) ? [
    ...(state.garmentWash.type !== 'none' ? [{ label: 'Wash', value: washSpecification(state.garmentWash) }] : []),
    ...fades.map((fade, index) => { const row = fadeSpecification(fade, undefined, partName); return { label: fades.length > 1 ? `Fade ${index + 1}: ${row.label}` : row.label, value: row.value }; }),
    ...(source.artwork.length ? [{ label: 'Prints', value: state.garmentWash.printFade ? 'Print before washing, so the prints fade with the garment.' : 'Print after washing, so the prints stay fresh.' }] : []),
    { label: 'Thread', value: state.garmentWash.threadFade ? 'Cotton thread, sewn before washing, so it fades with the garment.' : 'Colourfast thread, so it keeps its colour.' },
    ...(state.garmentWash.specification?.notes ? [{ label: 'Wash notes', value: state.garmentWash.specification.notes }] : []),
  ] : [];
  const colours = colourSpecs(source);
  const measurements = measurementRows(source, settings.unit);
  const artwork = artworkSpecs(source);
  const details = detailSpecs(source);
  const main = source.parts.find(mainParts(source))?.fabric;
  const quantities = [state.orderQuantities?.sample, ...(state.orderQuantities?.bulkRuns ?? [])].filter(Boolean).map((line, index) => {
    const bySize = Object.fromEntries(ORDER_SIZE_KEYS.map(size => [size, Math.max(0, Math.floor(Number(line!.bySize[size]) || 0))])) as Record<OrderSizeKey, number>;
    return { label: index === 0 ? 'Sample' : `Bulk ${index}`, bySize, total: Object.values(bySize).reduce((sum, value) => sum + value, 0) };
  }).filter(line => line.total > 0);
  const notes: Row[] = Object.entries(state.extraDetails ?? {})
    .filter(([key, value]) => typeof value === 'string' && value.trim() && !key.startsWith('designConfirmed:') && !key.startsWith('designPrint:'))
    .map(([key, value]) => ({ label: NOTE_NAMES[key] ?? humanise(key), value: (value as string).trim() }));
  // A garment made from the customer's own picture carries that picture, so the factory can compare the drawing with it.
  const upload = state.importedGarment, originals = upload ? (['front', 'back'] as const).flatMap(view => {
    const src = upload.sourceImages?.[view] ?? (upload.manifest.view === view ? upload.sourceImage : undefined);
    return src?.startsWith('data:image/') ? [{ name: `Original ${view}`, src }] : [];
  }) : [];
  if (upload?.manifest.backView?.inference && upload.parts.some(part => part.view === 'back')) notes.push({ label: 'Back view', value: 'Drawn from the front, because no picture of the back was supplied. Confirm it before sampling.' });
  if (upload && measurements.some(row => !row.edited)) notes.push({ label: 'Starting sizes', value: 'Measurements the customer has not changed follow typical proportions for this product. Confirm them on the first sample.' });
  const references = [...(originals.length ? [{ title: 'Original design', text: 'The picture this garment was made from.', files: originals as { name: string; src?: string }[] }] : []), ...Object.values(state.pageReferences ?? {}).map(entry => ({
    title: entry.title, text: [entry.specification, entry.notes].filter(Boolean).join('\n'),
    files: entry.files.map(file => ({ name: file.name, src: file.src?.startsWith('data:image/') ? file.src : undefined })),
  }))].filter(entry => entry.text || entry.files.length);
  const product = productProfile(state.importedGarment), oneSize = Boolean(product?.oneSize);
  if (oneSize) {
    // One column: every size carries the same number, and every unit ordered is that size.
    for (const item of measurements) item.values[ONE_SIZE.toLowerCase()] = item.values[baseSize(state.measurementGrading)];
    for (const line of quantities) Object.assign(line.bySize, { [ONE_SIZE.toLowerCase()]: line.total });
  }
  const composition = state.materialSpecs?.composition || main?.composition;
  const gsm = Number(state.gsm) > 0 ? state.gsm : main?.gsm ? String(main.gsm) : '';
  const base = oneSize ? ONE_SIZE : baseSize(state.measurementGrading).toUpperCase();
  const overview: Row[] = [
    { label: 'Garment', value: source.garmentLabel },
    ...(product && !product.hasFit ? [] : [{ label: 'Fit', value: cap(source.fitLabel) }]),
    { label: 'Main fabric', value: [main?.name ?? text(state.fabricType).replaceAll('-', ' '), composition, gsm ? gsm + ' GSM' : ''].filter(Boolean).join(' · ') || 'To confirm' },
    { label: 'Colourway', value: colours.slice(0, 3).map(colour => colour.reference ? `${colour.hex} (${colour.reference})` : colour.hex).join(', ') + (colours.length > 3 ? ` +${colours.length - 3}` : ''), swatch: colours[0]?.hex },
    { label: 'Sizes', value: oneSize ? ONE_SIZE : `${GARMENT_SIZES.map(size => size.toUpperCase()).join(', ')} · base ${base}` },
    { label: 'Decoration', value: artwork.length ? `${artwork.length} placement${artwork.length > 1 ? 's' : ''} · ${[...new Set(artwork.map(item => item.method))].join(', ')}` : 'Plain, no decoration' },
    ...(details.length ? [{ label: 'Details & trims', value: details.map(item => item.name).slice(0, 4).join(', ') + (details.length > 4 ? ` +${details.length - 4}` : '') }] : []),
    ...(stitchingHidden ? [{ label: 'Stitching', value: 'No visible stitching' }] : []),
    ...(washRows.length ? [{ label: 'Finish', value: washRows[0].value.split('.')[0] }] : []),
    { label: 'Labels', value: labels.length ? labels.map(label => label.title).join(', ') : 'No branded labels' },
    { label: 'Packaging', value: packaging && packaging.design.category !== 'none' ? packaging.rows.find(row => row.label === 'Variation')?.value ?? 'Custom' : 'Standard polybag' },
  ];
  const spec: TechPackSpec = {
    title: source.projectName || 'Untitled style', garment: source.garmentLabel, fit: product && !product.hasFit ? '' : cap(source.fitLabel), baseSize: base,
    sizes: oneSize ? [ONE_SIZE] : GARMENT_SIZES.map(size => size.toUpperCase()), unitLabel: settings.unit === 'in' ? 'inches' : 'cm',
    overview, colours, bom: [], measurements, measurementNote: state.extraDetails?.measurements?.trim() || undefined,
    construction, stitching, stitchingHidden, wash: washRows, trims, artwork, details, labels, packaging, quantities, notes, scale: bodyScale(source), references, originals: originals.length > 0,
    missingViews: upload ? (['front', 'back'] as const).filter(view => !upload.parts.some(part => part.view === view)) : [], checks: [],
  };
  spec.bom = bomRows(source, spec, hemBuild);
  spec.checks = readinessChecks(source, spec);
  return spec;
}

/** What a factory would otherwise email back about. Missing = they cannot quote or sample without it. */
function readinessChecks(source: TechPackSource, spec: TechPackSpec): Check[] {
  const { state } = source;
  const checks: Check[] = [];
  if (!spec.measurements.length) checks.push({ level: 'missing', section: 'Fit & Measurements', text: 'No measurements yet' });
  else if (spec.measurements.some(row => !row.tolerance)) checks.push({ level: 'advice', section: 'Fit & Measurements', text: 'Some measurements have no tolerance' });
  if (!source.parts.some(part => part.fabric) && !state.fabricType) checks.push({ level: 'missing', section: 'Materials & Colour', text: 'Main fabric not chosen' });
  if (!spec.colours.some(colour => colour.reference)) checks.push({ level: 'advice', section: 'Materials & Colour', text: 'Add a Pantone or TCX reference so the colour can be matched' });
  for (const item of spec.artwork) {
    if (!item.method || item.method === 'To confirm') checks.push({ level: 'missing', section: 'Artwork & Graphics', text: `${item.name}: choose a print method` });
    if (item.element.type === 'image' && item.element.imagePixels && item.element.imagePixels.width / item.widthCm < 59) checks.push({ level: 'advice', section: 'Artwork & Graphics', text: `${item.name}: image is below 150 dpi at print size` });
  }
  for (const label of spec.labels) if (label.warnings.length) checks.push({ level: 'advice', section: 'Labels & Branding', text: `${label.title}: ${label.warnings[0]}` });
  if (!spec.quantities.length) checks.push({ level: 'advice', section: 'Quantities', text: 'No sample or bulk quantities yet' });
  return checks;
}
