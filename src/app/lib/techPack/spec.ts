/**
 * Tech pack content: turns a Builder project into the facts a factory needs, and nothing else.
 *
 * Everything here is plain data. The PDF renderer decides what each export length shows;
 * this file decides what is true, what is missing and how it is worded for a manufacturer.
 */
import type { BuilderState } from '../../pages/Builder';
import type { DesignElement } from '../../components/builder/PrintStudioEditor';
import type { GarmentFabric } from '../../data/garmentFabrics';
import type { PackagingDesign } from '../../data/packaging';
import { packagingSummary } from '../../data/packaging';
import {
  CARE_OPTIONS, LABEL_CATEGORIES, LABEL_FOLDS, LABEL_METHODS, labelPositionName, labelWarnings, unfoldedLabelSize,
  type CareCategory, type GarmentLabel,
} from '../../data/garmentLabels';
import { measurementLabelsForPresets } from '../../components/builder/shell/NewMeasurementOverlay';
import { getMeasurementTolerance } from '../measurementTolerances';
import { GARMENT_SIZES, baseSize } from '../measurementGrading';
import { formatMeasurementDisplay } from '../measurements';
import { describeStudioArtwork } from '../studioArtwork';
import { artworkColours } from '../artworkColourSlots';
import { washSpecification } from '../../data/garmentWash';
import { resolveStitchSettings, TSHIRT_STITCH_OPTIONS, TSHIRT_STITCH_REGIONS, STITCH_THREAD_OPTIONS, type StitchRegion } from '../../data/tshirtStitching';
import { ORDER_SIZE_KEYS, type OrderSizeKey } from '../../data/builderSteps';
import { resolveHemSettings } from '../../data/tshirtHemStyles';
import { resolveHoodieFinish } from '../../data/hoodieFinishes';
import { HOODIE_NECKLINES, HOODIE_POSITIONS, HOODIE_PROFILES, HOODIE_TYPES } from '../../data/hoodieNecklines';
import { HOODIE_SLEEVES } from '../../data/regularHoodie';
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
  /** A page with the Real view photos (AI photo of the finished garment), when the project has any. */
  includeRealView?: boolean;
  /** Which sides the Real view page shows. */
  realViewSides?: 'both' | 'front';
  confidential: boolean;
  /** Draft / Sample / Production — printed on every page. */
  status: 'Draft' | 'For sampling' | 'For production';
};

export type Check = { level: 'missing' | 'advice'; text: string; section: 'Fit & Measurements' | 'Materials & Colour' | 'Construction' | 'Artwork & Graphics' | 'Labels & Branding' | 'Packaging' | 'Quantities' };

export type MeasurementRow = { code: string; id: string; name: string; howTo: string; tolerance: string; values: Record<string, string>; edited: boolean };
export type BomRow = { component: string; material: string; colour?: string; reference?: string; placement: string; note?: string };
export type ArtworkSpec = {
  number: number; id: string; name: string; side: 'front' | 'back'; method: string; widthCm: number; heightCm: number;
  colours: string[]; finish: string; placement: string; fonts: string[]; notes?: string; element: DesignElement;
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
  labels: LabelSpec[];
  packaging?: { design: PackagingDesign; rows: Row[] };
  quantities: { label: string; bySize: Record<OrderSizeKey, number>; total: number }[];
  notes: Row[];
  references: { title: string; text: string; files: { name: string; src?: string }[] }[];
  checks: Check[];
};

const cap = (value: string) => value ? value[0].toUpperCase() + value.slice(1) : value;
const text = (value: unknown) => typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '';
const hexOf = (value?: string) => value && /^#[\da-f]{6}$/i.test(value) ? value.toUpperCase() : undefined;

/** Plain words a factory measures with. Keyed by point-of-measure id. */
const HOW_TO: Record<string, string> = {
  chestWidth: 'Straight across, 2.5 cm below the armhole, side seam to side seam.',
  halfLength: 'From the high point of shoulder straight down to the hem edge.',
  bodyLength: 'From the high point of shoulder straight down to the hem edge.',
  shoulderWidth: 'Shoulder point to shoulder point, straight across the back.',
  sleeveLength: 'From the shoulder point along the top of the sleeve to the sleeve edge.',
  bottomWidth: 'Straight across the hem edge, side to side.',
  hemWidth: 'Straight across the hem edge, side to side.',
  sleeveOpening: 'Straight across the sleeve opening, edge to edge.',
  cuffWidth: 'Straight across the cuff, edge to edge, relaxed.',
  neckOpening: 'Seam to seam across the neck opening, at the high point of shoulder.',
  neckDrop: 'From the line between both high shoulder points down to the front neck seam.',
  backNeckDrop: 'From the line between both high shoulder points down to the back neck seam.',
  armhole: 'Straight from the shoulder point to the underarm point.',
  hoodHeight: 'From the neck seam at the high shoulder point to the top of the hood.',
  hoodOpening: 'Along the hood opening edge, from neck seam to neck seam.',
  zipLength: 'Visible zip length, top stop to bottom stop.',
  waist: 'Straight across the top of the waistband, relaxed.',
  hip: 'Straight across, 18 cm below the top of the waistband.',
  frontRise: 'From the crotch seam to the top of the front waistband.',
  backRise: 'From the crotch seam to the top of the back waistband.',
  thigh: 'Straight across the leg, 2.5 cm below the crotch.',
  knee: 'Straight across the leg, halfway down the inseam.',
  legOpening: 'Straight across the leg opening, edge to edge.',
  inseam: 'From the crotch seam down the inside leg to the hem.',
  outseam: 'From the top of the waistband down the side seam to the hem.',
  cuffOpening: 'Straight across the cuff opening, relaxed.',
  waistbandHeight: 'Top edge to bottom edge of the waistband.',
};
const humanise = (id: string) => cap(id.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase());

function measurementRows(source: TechPackSource, unit: 'cm' | 'in'): MeasurementRow[] {
  const { state, measurementPresets: presets } = source;
  const labelled = measurementLabelsForPresets(presets).filter(row => presets[row.id] || state.measurements?.[row.id]);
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
      code: String.fromCharCode(65 + index), id: row.id, name: row.name, howTo: HOW_TO[row.id] ?? 'Measure flat, relaxed, as shown on the diagram.',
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

function bomRows(source: TechPackSource, spec: Pick<TechPackSpec, 'stitching' | 'stitchingHidden' | 'labels' | 'packaging' | 'trims'>): BomRow[] {
  const { state } = source;
  const rows: BomRow[] = [];
  const groups = new Map<string, BomRow>();
  for (const part of source.parts) {
    const fabric = part.fabric;
    const name = fabric ? `${fabric.name} · ${state.materialSpecs?.composition && part.role === 'body' ? state.materialSpecs.composition : fabric.composition} · ${part.role === 'body' && Number(state.gsm) > 0 ? state.gsm : fabric.gsm} GSM` : 'Fabric to confirm';
    const colour = hexOf(part.colour);
    const key = `${name}|${colour}`;
    const existing = groups.get(key);
    if (existing) { existing.placement += ', ' + part.label; continue; }
    const row: BomRow = {
      component: part.interior ? 'Inside fabric' : part.role === 'body' ? 'Main fabric' : part.role === 'neck' ? 'Neck trim' : part.role === 'cuff' ? 'Cuffs / rib' : part.role === 'waistband' ? 'Waistband' : cap(part.role),
      material: name, colour, reference: state.materialSpecs?.['colour:' + part.id] || undefined, placement: part.label,
    };
    groups.set(key, row); rows.push(row);
  }
  if (!rows.length) rows.push({ component: 'Main fabric', material: [text(state.fabricType).replaceAll('-', ' '), state.gsm ? state.gsm + ' GSM' : ''].filter(Boolean).join(' · ') || 'Fabric to confirm', colour: hexOf(state.colors?.[0]?.hex), reference: state.colors?.[0]?.pantone || undefined, placement: 'Whole garment' });
  if (!spec.stitchingHidden) {
    const threads = new Map<string, string[]>();
    for (const stitch of spec.stitching) { const key = stitch.colour ?? ''; threads.set(key, [...(threads.get(key) ?? []), stitch.area]); }
    for (const [colour, areas] of threads) rows.push({ component: 'Sewing thread', material: `${state.tshirtStitching?.global?.material === 'cotton' ? 'Cotton' : state.tshirtStitching?.global?.material === 'nylon' ? 'Nylon' : state.tshirtStitching?.global?.material === 'polyester' ? 'Polyester' : 'Core-spun polyester'} thread`, colour: hexOf(colour) ?? hexOf(state.stitchingColor), placement: areas.join(', '), note: hexOf(colour) || hexOf(state.stitchingColor) ? undefined : 'Match to body colour' });
  }
  for (const trim of spec.trims) rows.push({ component: 'Trim', material: trim.label, colour: trim.swatch, placement: trim.value });
  for (const label of spec.labels) rows.push({ component: label.title, material: `${LABEL_METHODS[label.label.method]} · ${label.label.widthMm} × ${label.label.heightMm} mm`, colour: hexOf(label.label.background), placement: labelPositionName(label.label.position, source.trousers) });
  if (spec.packaging && spec.packaging.design.category !== 'none') rows.push({ component: 'Packaging', material: `${spec.packaging.rows.find(row => row.label === 'Variation')?.value ?? 'Packaging'} · ${spec.packaging.design.material}`, colour: hexOf(spec.packaging.design.exterior), placement: 'Per unit' });
  return rows;
}

function stitchingRows(source: TechPackSource) {
  const settings = source.state.tshirtStitching ?? {};
  const label = (region: StitchRegion) => source.trousers ? ({ neckline: 'Waistband', armhole: 'Pocket openings', bottom: 'Leg hems', side: 'Leg seams' } as Record<string, string>)[region] ?? TSHIRT_STITCH_REGIONS[region] : TSHIRT_STITCH_REGIONS[region];
  const describe = (region?: StitchRegion) => {
    const value = region ? resolveStitchSettings({ ...settings, hidden: false }, region) : settings.global ?? {};
    return {
      style: TSHIRT_STITCH_OPTIONS.find(option => option.value === (value.style ?? 'standard'))?.label ?? 'Single needle',
      thread: STITCH_THREAD_OPTIONS[value.thread ?? 'regular'],
      density: `${value.density ?? 10} SPI${['double', 'triple', 'coverstitch'].includes(value.style ?? '') ? ` · ${value.spacingMm ?? 6} mm gauge` : ''}`,
      colour: hexOf(value.color) ?? hexOf(source.state.partColors?.stitching) ?? hexOf(source.state.stitchingColor),
    };
  };
  const overrides = (Object.keys(TSHIRT_STITCH_REGIONS) as StitchRegion[]).filter(region => settings[region]);
  const rows = [{ area: overrides.length ? 'All other seams' : 'All seams', ...describe() }];
  for (const region of overrides) {
    const row = { area: label(region), ...describe(region) };
    if (row.style !== rows[0].style || row.thread !== rows[0].thread || row.density !== rows[0].density || row.colour !== rows[0].colour) rows.push(row);
  }
  if (rows.length === 1) rows[0].area = 'All seams';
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
  const area = side === 'back' ? (top / body.height < .25 ? 'Upper back' : 'Centre back')
    : Math.abs(cx - .5) > .12 && element.width / body.width < .4 ? (cx > .5 ? 'Left chest' : 'Right chest')
      : top / body.height < .3 ? 'Centre chest' : 'Centre front';
  const across = Math.abs(offset) < .3 ? 'centred' : `centre ${Math.abs(offset).toFixed(1)} cm ${offset > 0 === (side === 'front') ? 'to wearer’s left' : 'to wearer’s right'}`;
  return `${area} · top edge ${Math.max(0, down).toFixed(1)} cm below shoulder line · ${across}`;
}

function artworkSpecs(source: TechPackSource): ArtworkSpec[] {
  const items = source.artwork.filter(element => !element.hidden && !element.sketchOnly && !element.tracingReference && element.type !== 'distress');
  const notes = source.state.extraDetails as Record<string, string | undefined>;
  return items.map((element, index) => {
    const units = element.artworkUnitsPerCm ?? 10;
    const fonts = [...new Set([element.fontFamily, ...(element.textCharacterStyles ?? []).map(style => style.style.fontDisplayName ?? style.style.fontFamily), ...(element.children ?? []).map(child => child.fontFamily)].filter((font): font is string => Boolean(font)))];
    return {
      number: index + 1, id: element.id, name: describeStudioArtwork(element) || `Artwork ${index + 1}`, side: element.side ?? 'front',
      method: element.printMethod ?? 'DTG', widthCm: element.width / units, heightCm: element.height / units,
      colours: artworkColours(element).map(colour => colour.toUpperCase()),
      finish: [element.artworkFinish?.type, element.artworkFinish?.heightMm ? `${element.artworkFinish.heightMm} mm raised` : ''].filter(Boolean).join(' · ') || 'Standard ink',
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

const HEM_NAMES: Record<string, string> = { 'single-fold': 'Single fold hem', 'double-fold': 'Double fold hem', raw: 'Raw edge', distressed: 'Distressed edge', binding: 'Bound edge', rib: 'Rib band', 'extended-rib': 'Extended rib band', elasticated: 'Elasticated cuff', adjustable: 'Adjustable cuff', 'turn-up': 'Turn-up' };
const STITCH_NAMES = Object.fromEntries(TSHIRT_STITCH_OPTIONS.map(option => [option.value, option.label])) as Record<string, string>;

/** Each hem in words a machinist can follow: construction, finished depth, folds and stitch. */
function hemRows(source: TechPackSource): Row[] {
  return (source.hems ?? []).map(region => {
    const hoodie = source.selection?.hoodieFit || source.selection?.base?.includes('hoodie');
    const hem = hoodie ? resolveHoodieFinish(source.selection ?? {}, source.state.tshirtHemStyles, region.id) : resolveHemSettings(source.state.tshirtHemStyles, region.id);
    const construction = hem.construction ?? (hem.finish === 'ribbed' ? 'rib' : hem.finish === 'none' ? 'raw' : 'single-fold');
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
function hoodieRows(selection: Partial<Record<string, string>>): Row[] {
  const crewneck = selection.hoodieStyle === 'crewneck';
  const rows: Row[] = [
    { label: 'Style', value: crewneck ? 'Crewneck sweatshirt' : selection.hoodieStyle ? words(selection.hoodieStyle) : 'Pullover hoodie' },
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
      { label: 'Hood lining', value: selection.hoodieLining === 'single' ? 'Single layer' : 'Double layer (self-lined)' },
      { label: 'Drawcord', value: selection.hoodieDrawcord === 'on' ? 'Yes, with eyelets' : 'None' },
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
  const hems = hemRows(source), hemNames = new Set(hems.map(row => row.label));
  const construction: Row[] = [
    ...(source.selection?.hoodieFit || source.selection?.base?.includes('hoodie') ? hoodieRows(source.selection) : []),
    ...(source.trousers && source.selection ? trouserRows(source.selection) : []),
    ...source.constructionRows.map(row => ({ label: words(row.label), value: text(row.value) }))
      // Generic rows can hold raw ids or empty choices; those tell a factory nothing.
      .filter(row => row.value && !/^none$/i.test(row.value) && !row.value.includes(':') && row.label !== 'Base' && !hemNames.has(row.label) && !(hems.length && /^hem construction$/i.test(row.label)) && !/^stitching$/i.test(row.label) && !row.label.startsWith('Wash')),
    ...hems,
    { label: 'Other seams', value: source.trousers ? 'Factory standard for this fabric (for knits, 4-thread overlock; crotch seam reinforced). Confirm on the sample.' : 'Factory standard for this fabric (for knits, 4-thread overlock with shoulder tape). Confirm on the sample.' },
  ];
  const washRows: Row[] = state.garmentWash && state.garmentWash.type !== 'none' ? [
    { label: 'Wash', value: washSpecification(state.garmentWash) },
    ...(state.garmentWash.specification?.notes ? [{ label: 'Wash notes', value: state.garmentWash.specification.notes }] : []),
  ] : [];
  const colours = colourSpecs(source);
  const measurements = measurementRows(source, settings.unit);
  const artwork = artworkSpecs(source);
  const main = source.parts.find(part => part.role === 'body')?.fabric;
  const quantities = [state.orderQuantities?.sample, ...(state.orderQuantities?.bulkRuns ?? [])].filter(Boolean).map((line, index) => {
    const bySize = Object.fromEntries(ORDER_SIZE_KEYS.map(size => [size, Math.max(0, Math.floor(Number(line!.bySize[size]) || 0))])) as Record<OrderSizeKey, number>;
    return { label: index === 0 ? 'Sample' : `Bulk ${index}`, bySize, total: Object.values(bySize).reduce((sum, value) => sum + value, 0) };
  }).filter(line => line.total > 0);
  const notes: Row[] = Object.entries(state.extraDetails ?? {})
    .filter(([key, value]) => typeof value === 'string' && value.trim() && !key.startsWith('designConfirmed:') && !key.startsWith('designPrint:'))
    .map(([key, value]) => ({ label: NOTE_NAMES[key] ?? humanise(key), value: (value as string).trim() }));
  const references = Object.values(state.pageReferences ?? {}).map(entry => ({
    title: entry.title, text: [entry.specification, entry.notes].filter(Boolean).join('\n'),
    files: entry.files.map(file => ({ name: file.name, src: file.src?.startsWith('data:image/') ? file.src : undefined })),
  })).filter(entry => entry.text || entry.files.length);
  const composition = state.materialSpecs?.composition || main?.composition;
  const gsm = Number(state.gsm) > 0 ? state.gsm : main?.gsm ? String(main.gsm) : '';
  const base = baseSize(state.measurementGrading).toUpperCase();
  const overview: Row[] = [
    { label: 'Garment', value: source.garmentLabel },
    { label: 'Fit', value: cap(source.fitLabel) },
    { label: 'Main fabric', value: [main?.name ?? text(state.fabricType).replaceAll('-', ' '), composition, gsm ? gsm + ' GSM' : ''].filter(Boolean).join(' · ') || 'To confirm' },
    { label: 'Colourway', value: colours.slice(0, 3).map(colour => colour.reference ? `${colour.hex} (${colour.reference})` : colour.hex).join(', ') + (colours.length > 3 ? ` +${colours.length - 3}` : ''), swatch: colours[0]?.hex },
    { label: 'Sizes', value: `${GARMENT_SIZES.map(size => size.toUpperCase()).join(', ')} · base ${base}` },
    { label: 'Decoration', value: artwork.length ? `${artwork.length} placement${artwork.length > 1 ? 's' : ''} · ${[...new Set(artwork.map(item => item.method))].join(', ')}` : 'Plain, no decoration' },
    ...(stitchingHidden ? [{ label: 'Stitching', value: 'No visible stitching' }] : []),
    ...(washRows.length ? [{ label: 'Finish', value: washRows[0].value.split('.')[0] }] : []),
    { label: 'Labels', value: labels.length ? labels.map(label => label.title).join(', ') : 'No branded labels' },
    { label: 'Packaging', value: packaging && packaging.design.category !== 'none' ? packaging.rows.find(row => row.label === 'Variation')?.value ?? 'Custom' : 'Standard polybag' },
  ];
  const spec: TechPackSpec = {
    title: source.projectName || 'Untitled style', garment: source.garmentLabel, fit: cap(source.fitLabel), baseSize: base,
    sizes: GARMENT_SIZES.map(size => size.toUpperCase()), unitLabel: settings.unit === 'in' ? 'inches' : 'cm',
    overview, colours, bom: [], measurements, measurementNote: state.extraDetails?.measurements?.trim() || undefined,
    construction, stitching, stitchingHidden, wash: washRows, trims, artwork, labels, packaging, quantities, notes, references, checks: [],
  };
  spec.bom = bomRows(source, spec);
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
