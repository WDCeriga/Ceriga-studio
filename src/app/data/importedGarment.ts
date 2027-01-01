import { splitInkStitches } from './inkStitches';
import { withoutRibLines } from './importedRibs';
import { dashMarks, dashRegions, isTracedStitch, stitchDashes, stitchRuns, styledStitchSvg, type Dash } from './importedStitchStyles';
import type { StitchSettings } from './tshirtStitching';
import type { ResolvedGarmentLayer } from './garmentSvgCatalog';
import { importedZipClosures, isolatedZipSvg, maskImportedZipInk } from './importedClosures';
import type { GarmentDetail } from './garmentDetails';
import { replacedButtons, withoutDrawnButtons } from './importedButtons';
import { workingFlaps, type FlapFastener } from './importedFlaps';
import { withoutDrawnZips, workingZips, zipFabric } from './importedZips';
import { constructionRegionSvg, constructionRegionsForView, isConstructionInk, normalizeConstructionRegions, type ConstructionRegions } from './importedConstructionRegions';
export type { ConstructionCandidate, ConstructionRegion, ConstructionRegions, ConstructionSeam } from './importedConstructionRegions';
import { deriveImportedMeasurementSchema } from './importedGarmentMeasurements';
import { importedBodyPart, importedNeckBackingLayer, isInsidePart } from './importedGarmentNeckBacking';
import { lighterInteriorColour } from './interiorColour';
import { hostedRegionSvg, importedHostedPaths, importedInkCutMask, importedInkKeepMask, importedRegionPlan } from './importedRegionEdits';
import { importedColourPanels, importedColourParts } from './importedGarmentColourPanels';

export type ImportedGarmentView = 'front' | 'back';
export type ImportedPoint = [number, number];
export const importedRegionTypes = ['panel', 'waistband', 'pocket', 'flap', 'fly', 'belt-loop', 'hem', 'button', 'rivet', 'zip', 'label', 'decoration', 'body', 'sleeve', 'cuff', 'collar', 'neckband', 'hood', 'yoke', 'placket', 'skirt', 'lining', 'drawstring'] as const;
export type ImportedRegionType = typeof importedRegionTypes[number];
export const importedBuilderCategories = {
  'fabric-colour': { title: 'Fabric & Colour', step: 2 },
  'hem-cuffs': { title: 'Hem & Cuffs', step: 5 },
  'pockets-zips': { title: 'Openings & Closures', step: 6 },
  'trims-details': { title: 'Openings & Closures', step: 6 },
  'neck-hood': { title: 'Neck / Hood', step: 3 },
  sleeves: { title: 'Sleeves', step: 4 },
  'custom-details': { title: 'Garment Details', step: 6 },
} as const;
export interface ConstructionBoundary {
  boundaryType: 'silhouette' | 'seam' | 'panel-edge' | 'pocket-edge' | 'waistband-edge' | 'hem-edge' | 'overlay-edge' | 'fly-edge' | 'hardware-edge';
  confidence: number;
  evidence: string;
}
export interface ImportedRegion {
  id: string;
  name: string;
  semanticType: ImportedRegionType;
  material: string;
  evidence: string;
  colorable: boolean;
  structural: boolean;
  bounds: number[];
  seed: number[];
  attachmentTo: string | null;
  symmetryPartner: string | null;
  outline?: [number, number][];
  boundary?: ConstructionBoundary;
  layerKind?: 'structural' | 'detail';
  structuralRole?: string;
  builderCategory?: keyof typeof importedBuilderCategories;
  userFacingName?: string;
  colourGroup?: string;
  fabricGroup?: string;
  measurementRole?: string;
  editableIndependently?: boolean;
  /** Default appearance source only; estimated rear geometry remains independently editable. */
  estimatedFromPartId?: string;
  inferenceLevel?: 'essential' | 'likely';
  view?: ImportedGarmentView;
}
export type ImportedInputType = 'auto' | 'photo' | 'trace-only';
export interface ImportedInputDetection {
  mode: 'photo' | 'trace-only';
  confidence: number;
  reason: string;
}
export interface ImportedTracePreview {
  technicalRaster?: string;
  comparisonSource?: 'technical-redraw';
  sourceRaster: string;
  cleanedRaster: string;
  keyedRaster: string;
  tracedSvg: string;
  overlayRaster: string;
  metrics: Record<string, unknown>;
}
export interface ImportedViewMetadata {
  constructionRegions?: ConstructionRegions;
  processingMode?: 'photo' | 'trace-only';
  inputDetection?: ImportedInputDetection;
  tracePreview?: ImportedTracePreview;
  view: ImportedGarmentView;
  partIds: string[];
  detailLayerIds: string[];
  sourceImageHash?: string;
  sourceImage?: string;
  cleanDrawing?: string;
  lineArtSvg?: string;
  stitchSvg?: string;
  /** Explicit user-requested geometry estimate, never an observed/source-backed view. */
  inference?: {
    kind: 'estimated-back';
    method: 'conservative-outline-v1' | 'essential-construction-v2' | 'structured-front-v3' | 'ai-front-v1';
    structure?: import('./importedGarmentBackStructure').BackStructureReport;
    basedOnView: 'front';
    /** Drawn from the front turned left to right, so its parts always sit mirrored to the front's. */
    mirrored?: boolean;
    notice: string;
    limitations: string[];
  };
  provenance?: ImportedGarment['provenance'];
}
export interface ImportedPartGroup {
  id: string;
  partIds: string[];
  role?: string;
  material?: string;
}
export interface ImportedManifest {
  garmentType: string;
  material: string;
  subtype: string;
  fit: string;
  construction: string;
  materialEvidence: string;
  confidence: number;
  view: 'front' | 'back';
  uncertainties: string[];
  regions: ImportedRegion[];
  views?: ImportedGarmentView[];
  frontView?: ImportedViewMetadata;
  backView?: ImportedViewMetadata;
  measurementSchema?: ImportedMeasurementDefinition[];
  builderCategories?: (keyof typeof importedBuilderCategories)[];
  structuralParts?: string[];
  detailLayers?: string[];
  colourGroups?: ImportedPartGroup[];
  symmetryGroups?: ImportedPartGroup[];
}
export interface ImportedPart extends ImportedRegion {
  svg: string;
  constructionSvg: string;
  stitchSvg: string;
  area: number;
  color: string;
  sourceColor?: string;
  /** The colour the customer's own words gave this part. */
  wantedColour?: string;
  parentGarment: string;
  layerOrder: number;
  view: 'front' | 'back';
  geometryBounds: number[];
  measurement: { unit: 'relative'; width: number; height: number };
  transform: { x: number; y: number; scale: number; rotation: number };
}
/** Thread for an uploaded garment: the Builder's stitch setup, plus the older show/weight controls. */
export interface ImportedStitchSettings extends Omit<StitchSettings, 'color'> {
  visible: boolean;
  color: string;
  weight: number;
}
export interface ImportedConstructionDetail {
  id: string;
  partId: string;
  name: string;
  builderCategory: keyof typeof importedBuilderCategories;
  userFacingName: string;
  view: 'front' | 'back';
  constructionSvg: string;
  stitchSvg: string;
  visibleEdges: (ConstructionBoundary & { id: string; points: [number, number][]; style: 'solid' | 'stitch' })[];
}
export type ImportedMeasurementId = 'waist' | 'hip' | 'front-rise' | 'back-rise' | 'outseam' | 'inseam' | 'leg-opening' | 'waistband-height' | 'pocket-opening' | 'chest' | 'body-length' | 'shoulder-width' | 'sleeve-length' | 'cuff-opening' | 'hem-width' | 'neck-opening' | 'hood-height' | 'skirt-length' | 'dress-length' | (string & {});
export interface ImportedMeasurementLandmark {
  id: string;
  partId: string;
  point: ImportedPoint;
  source: 'outline' | 'detail-edge';
  edgeId?: string;
}
export interface ImportedMeasurementDefinition {
  id: ImportedMeasurementId;
  label: string;
  view: ImportedGarmentView;
  startLandmark: ImportedMeasurementLandmark | null;
  endLandmark: ImportedMeasurementLandmark | null;
  measurementType: 'width' | 'length' | 'contour';
  unit: 'mm';
  confidence: number;
  calibrationDependency: { view: ImportedGarmentView; kind: 'view-scale' };
  /** Normalized SVG coordinates; multiply by 2048 for the existing Builder canvas. */
  points: ImportedPoint[];
  method: string;
}
export interface ImportedMeasurementCalibration {
  measurementId: ImportedMeasurementId;
  millimetres: number;
  /** Omitted means the primary manifest view, not whichever view is displayed. */
  view?: ImportedGarmentView;
}
export interface ImportedCommonCalibrationDimension {
  measurementId: ImportedMeasurementId;
  views: ImportedGarmentView[];
  /** Explicit evidence that this dimension is physically identical in both images. */
  evidence: string;
}
export const importedGarmentSizes = ['XS', 'S', 'M', 'L', 'XL', 'XXL'] as const;
export type ImportedGarmentSize = typeof importedGarmentSizes[number];
export type ImportedSizeMeasurements = Partial<Record<ImportedGarmentView, Record<string, Partial<Record<ImportedGarmentSize, number>>>>>;

export interface ImportedGarment {
  constructionRegions?: ConstructionRegions;
  source: 'azure-garment-reconstruction-v1';
  processingMode?: 'photo' | 'trace-only';
  inputDetection?: ImportedInputDetection;
  tracePreview?: ImportedTracePreview;
  parts: ImportedPart[];
  lineArtSvg: string;
  stitchSvg: string;
  partCount: number;
  manifest: ImportedManifest;
  sourceManifest: ImportedManifest;
  sourceImage: string;
  sourceImages?: Partial<Record<ImportedGarmentView, string>>;
  cleanDrawing: string;
  reviewNotes: string[];
  provenance: { sourceImageHash: string; analysisId: string; drawingId: string; segmentationId: string; garmentVersion: string };
  accepted: boolean;
  constructionVersion?: 2;
  proposedBoundaries?: ImportedRegion[];
  detailLayers?: ImportedConstructionDetail[];
  hiddenDetailGroups?: string[];
  /** Construction regions taken off in the Builder; their area goes to the panel beside them. */
  removedRegions?: string[];
  /** Snapped or buttoned flaps that are undone, by their fastener. */
  openFlaps?: string[];
  /** The button or snap chosen for each of those flaps. */
  flapFasteners?: Record<string, FlapFastener>;
  /** Colours and prints read from the upload, kept until the garment is opened so a refresh does not lose them. */
  uploadFindings?: { prints: unknown[]; colour: Partial<Record<ImportedGarmentView, string>>; views: ImportedGarmentView[]; notes?: string; /** Prints already on the garment, so opening the check again never adds them twice. */ placed?: string[] };
  /** Opened in the Builder at least once: going back to the check keeps everything changed since. */
  openedOnce?: boolean;
  /** After a side was drawn again: new part id to the old part it replaces. */
  carriedFrom?: Record<string, string>;
  /** Parts shown as rib knit fabric; the rib lines traced on them are left out of the drawing. */
  ribParts?: string[];
  revision?: number;
  reviewed?: boolean;
  stitches?: ImportedStitchSettings;
  stitchOverrides?: Record<string, Partial<ImportedStitchSettings>>;
  /** Neck, sleeve and hem types the person set (the reading's guess fills the rest). */
  constructionTypes?: Partial<Record<'neck' | 'sleeve' | 'sleeveLength' | 'hem' | 'cuff', string>>;
  calibration?: { partId: string; axis: 'width' | 'height'; millimetres: number };
  measurementCalibration?: ImportedMeasurementCalibration;
  measurementGuidePlacements?:Partial<Record<ImportedGarmentView,Record<string,{points:ImportedPoint[];geometryKey:string}>>>;
  measurementCalibrations?: Partial<Record<ImportedGarmentView, ImportedMeasurementCalibration>>;
  /** User-supplied size specifications in millimetres, independent of photo calibration. */
  sizeMeasurements?: ImportedSizeMeasurements;
  commonCalibrationDimensions?: ImportedCommonCalibrationDimension[];
  fixtureProvenance?: { synthetic: true; description: string };
}

export function isImportedHardware(part: ImportedRegion): boolean {
  return ['button', 'rivet', 'zip'].includes(part.semanticType) || part.boundary?.boundaryType === 'hardware-edge' ||
    part.semanticType === 'panel' && /\b(hardware|metalware|metal ware|buckles?|clasps?|sliders?|adjusters?|rings?|eyelets?|grommets?|hooks?|snaps?|fasteners?|fastenings?|zippers?)\b/.test(`${part.structuralRole ?? ''} ${part.measurementRole ?? ''}`.toLowerCase().replace(/[_-]/g, ' '));
}

export function importedPartColor(part: ImportedPart, colors?: Partial<Record<string, string>>): string {
  return colors?.[part.id] ?? (part.estimatedFromPartId ? colors?.[part.estimatedFromPartId] : undefined) ?? part.color;
}

/** Thread colour for stitching lifted out of a traced drawing: the drawing's own ink until changed. */
export const INK_THREAD = '#141414';
const hasInk = (svg?: string) => Boolean(svg && /<path\b/.test(svg));
/** True when the garment's stitching comes from its traced drawing. */
export const importedStitchesFromInk = (garment: ImportedGarment) =>
  garment.parts.some(part => isConstructionInk(part) && !hasInk(part.stitchSvg) && Boolean(splitInkStitches(part.constructionSvg)));

/** One part's stitch setup: the garment's, with anything set on that part on top. */
export function importedStitchSetup(garment: ImportedGarment, id?: string, fallbackColour = '#b09c72'): ImportedStitchSettings {
  const setup = { visible: true, color: fallbackColour, weight: 1, ...garment.stitches, ...(id ? garment.stitchOverrides?.[id] : {}) };
  return setup.visible === false ? { ...setup, style: 'none' } : setup;
}

const dashRegionCache = new Map<string, (string | undefined)[]>();

/** The setup of every dash: the part it sits on, or the whole layer's. A dash just off its part follows its neighbour on the seam. */
function dashSetups(garment: ImportedGarment, dashes: Dash[], sourceKey: string, partId: string, fallbackColour: string, regions?: { id: string; path: string }[]) {
  if (!regions?.length || !garment.stitchOverrides || !Object.keys(garment.stitchOverrides).length) return null;
  const key = `${sourceKey}:${dashes.length}:${regions.map(region => region.id).join(',')}`;
  let ids = dashRegionCache.get(key);
  if (!ids) {
    ids = dashRegions(dashes, regions);
    for (const run of stitchRuns(dashes).runs) for (const order of [run.dashes, [...run.dashes].reverse()]) {
      let last: string | undefined;
      for (const index of order) { if (ids[index]) last = ids[index]; else ids[index] = last; }
    }
    if (dashRegionCache.size > 12) dashRegionCache.clear();
    dashRegionCache.set(key, ids);
  }
  const setups = new Map<string | undefined, ImportedStitchSettings>();
  return ids.map(id => { if (!setups.has(id)) setups.set(id, importedStitchSetup(garment, id ?? partId, fallbackColour)); return setups.get(id)!; });
}

/**
 * A layer's stitching in its setup. The drawing's own stitch is shown as traced; any other setup is
 * sewn along the drawing's seams. With `regions`, the stitch follows the part it sits on.
 */
function setupStitchSvg(garment: ImportedGarment, source: string | undefined, partId: string, fallbackColour: string,
  regions?: { id: string; path: string }[], dashes?: Dash[]): string | undefined {
  if (!source) return source;
  const own = importedStitchSetup(garment, partId, fallbackColour);
  if (!/<path\b/.test(source)) return own.style === 'none' ? undefined : source;
  const marks = dashes ?? stitchDashes(source), sourceKey = `${source.length}:${source.slice(-48)}`;
  const setups = dashSetups(garment, marks, sourceKey, partId, fallbackColour, regions);
  const all = setups ?? [own];
  if (all.every(setup => setup.style === 'none')) return undefined;
  if (all.every(setup => isTracedStitch(setup) && setup.color === own.color)) return source;
  // Stitching drawn as whole lines has no single stitches to sew again.
  if (!marks.length) return source;
  const key = JSON.stringify([own, garment.stitchOverrides ?? {}, Boolean(setups), marks.length]);
  return styledStitchSvg(source, marks, (_dash, index) => setups?.[index] ?? own, own.color, key);
}

const svgBody = (svg: string) => svg.replace(/^[\s\S]*?<svg\b[^>]*>/, '').replace(/<\/svg>\s*$/, '');
const plainDashes = new WeakMap<Dash[], string>();
const hemDashSets = new Map<string, { hem: Dash[]; inside: Dash[] }>();

/** Drawn stitching together with the hem a zip opens through, so one stitch runs along the hem right up to the zip. */
function hemStitchSvg(garment: ImportedGarment, source: string, moved: NonNullable<ReturnType<typeof workingZips>>, partId: string, fallbackColour: string, regions?: { id: string; path: string }[]) {
  const hem = moved.hemStitches!, key = `${source.length}:${source.slice(-48)}:${hem.key}`;
  let sets = hemDashSets.get(key);
  if (!sets) {
    const drawn = stitchDashes(source);
    sets = { hem: [...drawn.filter(dash => hem.keeps(dash) && !hem.inside(dash)), ...hem.dashes], inside: drawn.filter(hem.inside) };
    if (hemDashSets.size > 8) hemDashSets.clear();
    hemDashSets.set(key, sets);
  }
  if (!plainDashes.has(hem.dashes)) plainDashes.set(hem.dashes, hem.dashes.map(dash => dashMarks(dash, { style: 'standard' })).join(''));
  const marked = (dashes: Dash[], name: string) => dashes.length ? setupStitchSvg(garment, source.replace(/<\/svg>\s*$/, `<!--${name}${hem.key}--></svg>`), partId, fallbackColour, regions, dashes) : undefined;
  let outer = marked(sets.hem, 'hem'), inner = marked(sets.inside, 'inside');
  const mask = `zip-hem-thread-${moved.key}`;
  // Left as drawn: the traced dashes, with plain ones carrying the hem on to the zip.
  if (outer?.includes('<!--hem') && (!inner || inner.includes('<!--inside'))) return { traced: true, svg: join(withoutDrawnZips(source, moved, true), `<g fill="#000000" stroke="none"><path d="${plainDashes.get(hem.dashes)}"/></g>`) };
  function join(under: string, over: string) { return under.replace(/<\/svg>\s*$/, `<defs>${hem.mask(mask)}</defs><g mask="url(#${mask})">${over}</g></svg>`); }
  if (!outer && !inner) return undefined;
  // Only one of the two was changed: the other keeps its drawn dashes.
  const drawn = (dashes: Dash[]) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"><g fill="#000000" stroke="none"><path d="${dashes.map(dash => dashMarks(dash, { style: 'standard' })).join('')}"/></g></svg>`;
  if (outer?.includes('<!--hem')) outer = drawn(sets.hem);
  if (inner?.includes('<!--inside')) inner = drawn(sets.inside);
  return { traced: false, svg: join(inner ? withoutDrawnZips(inner, moved, true) : '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"></svg>', outer ? svgBody(outer) : '') };
}

export function importedGarmentLayers(garment: ImportedGarment, view: 'front' | 'back', colors?: Partial<Record<string, string>>, details: GarmentDetail[] = []): ResolvedGarmentLayer[] {
  const zips = importedZipClosures(garment, view).filter(zip => zip.status === 'reviewed');
  const converted = new Set(details.filter(detail => (detail.view ?? 'front') === view && !detail.hidden && detail.type === 'zip').map(detail => detail.importedClosureId));
  const moved = workingZips(garment, view, details), whole = zipFabric(garment, view, details);
  const pressed = replacedButtons(details, view), flaps = workingFlaps(garment, view, colors);
  const panels = importedColourPanels(garment);
  const allRegions = constructionRegionsForView(garment, view)?.regions ?? [];
  const regions = allRegions.filter(region => region.view === view);
  const plan = importedRegionPlan(allRegions, garment.removedRegions);
  const maskKey = `${garment.provenance.garmentVersion}-${view}-${[...plan.removed].sort().join('.')}`.replace(/[^\w-]/g, '');
  const stitchCut = importedInkCutMask(plan, regions, `imported-ink-${maskKey}`);
  const topOrder = Math.max(0, ...garment.parts.map(part => part.layerOrder));
  const inkPart = garment.parts.find(part => part.view === view && isConstructionInk(part));
  const fabricRegions = new Map(regions.filter(region => {
    const part = garment.parts.find(part => part.view === view && part.id === region.id);
    return part?.colorable && !isConstructionInk(part) && !isImportedHardware(part) && !region.decorative &&
      // Sewn-on patches are fabric like a pocket; woven labels stay as drawn.
      !['button', 'rivet', 'zip', 'label', 'drawstring'].includes(region.semanticType) && !['label', 'drawstring'].includes(part.semanticType);
  }).map(region => [region.id, region]));
  const bodyPart = importedBodyPart(garment, view);
  // The inside of a hood or a lining follows the body in its lighter shade until it is given its own colour.
  const insideColour = (part: ImportedPart) => bodyPart && part.id !== bodyPart.id && !colors?.[part.id] && !part.sourceColor && part.color === bodyPart.color && isInsidePart(part)
    ? lighterInteriorColour(importedPartColor(bodyPart, colors)) : undefined;
  const layers: ResolvedGarmentLayer[] = garment.parts.filter(part => part.view === view && !plan.removed.has(part.id) && !moved?.replaced.has(part.id) && !pressed.has(part.id) && !flaps?.hidden.has(part.id)).map(part => {
    // A traced drawing has its stitching in the ink: lift it out so the thread controls reach it.
    const movable = plan.movable.find(item => item.id === part.id);
    // A movable piece draws its own cut of the ink, so it carries its own cut of the stitching too.
    const inkSource = isConstructionInk(part) ? part : movable ? inkPart : undefined;
    const inkDrawing = inkSource?.constructionSvg && withoutRibLines(inkSource.constructionSvg, regions, garment.ribParts);
    const inkSplit = inkSource && !hasInk(inkSource.stitchSvg) ? splitInkStitches(inkDrawing) : null;
    const stitches = importedStitchSetup(garment, part.id, inkSplit ? INK_THREAD : '#b09c72');
    const stitchSource = inkSplit ? maskImportedZipInk(inkSplit.stitches, zips) : part.stitchSvg;
    // The traced drawing's stitching spans every part: each dash takes the setup of the part it sits on.
    const stitchRegions = isConstructionInk(part) ? regions.map(region => ({ id: region.id, path: region.path })) : undefined;
    const hemmed = isConstructionInk(part) && inkSplit && stitchSource && moved?.hemStitches ? hemStitchSvg(garment, stitchSource, moved, part.id, INK_THREAD, stitchRegions) : null;
    const styledStitches = hemmed === null ? setupStitchSvg(garment, stitchSource, part.id, inkSplit ? INK_THREAD : '#b09c72', stitchRegions) : hemmed?.svg;
    const zippedStitches = hemmed === null && inkSplit && styledStitches ? withoutDrawnZips(styledStitches, moved, true) : styledStitches;
    const stitchSvg = flaps && zippedStitches && isConstructionInk(part) ? flaps.lines(zippedStitches, true) : zippedStitches;
    const undone = (svg: string) => flaps ? flaps.lines(svg) : svg;
    // A redrawn upload already has full-weight lines; the extra boldness is only for thin traced drawings.
    const viewMode = garment.manifest[part.view === 'front' ? 'frontView' : 'backView']?.processingMode ?? garment.processingMode;
    const inkWeight = (svg: string) => viewMode === 'photo' ? svg.replace(/^(\s*(?:<\?xml[^>]*>\s*)?<svg)(?![^>]*data-tech-ink-boldness)/, '$1 data-tech-ink-boldness="0"') : svg;
    const region = fabricRegions.get(part.id);
    const foundRegion = !isConstructionInk(part) && part.colorable && regions.find(region => region.id === part.id);
    const zippedRegion = foundRegion && moved ? { ...foundRegion, path: moved.panel(part.id, foundRegion.path) } : foundRegion;
    const editableRegion = zippedRegion && flaps ? { ...zippedRegion, path: flaps.panel(part.id, zippedRegion.path) } : zippedRegion;
    const closedPath = foundRegion && whole?.closed(part.id, foundRegion.path);
    const linkedFabricGroup = region?.fabricGroupId && [...fabricRegions.values()].some(other => other.id !== region.id && other.fabricGroupId === region.fabricGroupId);
    const hosted = editableRegion && !flaps?.isOpen(part.id) ? importedHostedPaths(plan, regions, part.id) : [];
    const ink = isConstructionInk(part) ? importedInkCutMask(plan, regions, `imported-ink-${maskKey}`)
      : movable && inkPart?.constructionSvg ? importedInkKeepMask(plan, movable, `imported-piece-${maskKey}-${part.id.replace(/[^\w-]/g, '')}`) : undefined;
    return {
      ...(closedPath ? { closedSvg: hosted.length ? hostedRegionSvg(closedPath, hosted) : constructionRegionSvg(closedPath) } : {}), ...(whole?.inside(part.id) ? { openingInside: true } : {}), ...(editableRegion && moved ? { shownPath: editableRegion.path } : {}),
      id: part.id, assetId: `${garment.provenance.garmentVersion}:${part.id}`, category: part.semanticType,
      displayName: part.name, svgRaw: isConstructionInk(part) ? maskImportedZipInk(part.svg, zips) : editableRegion ? hosted.length ? hostedRegionSvg(editableRegion.path, hosted) : constructionRegionSvg(editableRegion.path) : part.svg, kind: 'solid', zIndex: movable ? topOrder + (plan.attachedTo.has(part.id) ? 2 : 1) : part.layerOrder, ...(plan.attachedTo.has(part.id) ? { transformLayerId: plan.attachedTo.get(part.id) } : {}),
      tint: isConstructionInk(part) ? undefined : part.colorable ? insideColour(part) ?? importedPartColor(part, colors) : part.color,
      ...(fabricRegions.size && !region && !isConstructionInk(part) && (part.layerKind === 'detail' || isImportedHardware(part)) ? { trim: true as const } : {}),
      ...(region ? { fabricRegion: { role: region.semanticType,
        ...(part.estimatedFromPartId ? { defaultFromId: part.estimatedFromPartId } : {}),
        ...(linkedFabricGroup ? { group: region.fabricGroupId } : {}),
        ...(['lining', 'inner'].includes(region.semanticType) || /\binner\b/.test((part.structuralRole ?? '').replace(/[_-]/g, ' ')) ? { interior: true } : {}),
      } } : {}),
      colourPanels: isConstructionInk(part) ? [] : panels.filter(panel => panel.partId === part.id).map(panel => ({ id: panel.id, svgRaw: panel.svg, tint: colors?.[panel.id] ?? importedPartColor(part, colors) })),
      constructionSvg: isConstructionInk(part) && part.constructionSvg ? inkWeight(undone(withoutDrawnButtons(withoutDrawnZips(maskImportedZipInk(inkSplit?.solid ?? inkDrawing ?? part.constructionSvg, zips), moved), garment, pressed)))
        : movable && inkPart?.constructionSvg && ink ? inkWeight(maskImportedZipInk(inkSplit?.solid ?? inkDrawing ?? inkPart.constructionSvg, zips)) : part.constructionSvg,
      ...(ink ? { constructionMask: ink } : {}),
      ...(inkSplit && ink ? { stitchMask: ink.replace(/imported-(ink|piece)-/g, 'imported-$1-thread-') } : !movable && part.stitchSvg && stitchCut ? { stitchMask: stitchCut.replace(/imported-ink-/g, `imported-stitch-${part.id.replace(/[^\w-]/g, '')}-`) } : {}),
      stitchSvg, stitchColor: stitches.color, stitchWeight: hemmed?.traced || styledStitches === stitchSource ? stitches.weight : 1,
      washable: part.structuralRole !== 'source-ink' && ((garment.manifest[part.view === 'front' ? 'frontView' : 'backView']?.processingMode ?? garment.processingMode) !== 'trace-only' || Boolean(constructionRegionsForView(garment, part.view)?.regions.some(region => region.id === part.id && region.editableIndependently && !region.decorative))) && !isImportedHardware(part) && !['label', 'decoration', 'drawstring'].includes(part.semanticType),
    };
  });
  const zipInk = constructionRegionsForView(garment, view)?.constructionInk;
  if (zipInk) for (const zip of zips.filter(zip => !converted.has(zip.id))) layers.push({
    id: zip.id, assetId: `${garment.provenance.garmentVersion}:${zip.id}`, category: 'zip', displayName: zip.label,
    svgRaw: isolatedZipSvg(zipInk, zip), kind: 'detail', zIndex: Math.max(0, ...garment.parts.map(part => part.layerOrder)) + 1,
    tint: colors?.[zip.id] ?? '#141414', washable: false,
  });
  // Where a drawn slider or strap sat, the cloth underneath keeps its seam.
  if (moved?.seams) layers.push({ id: 'zip-seam', assetId: `${garment.provenance.garmentVersion}:${moved.key}-seam`, category: 'construction-detail', displayName: 'Zip seam',
    svgRaw: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048">${moved.seams}</svg>`, kind: 'detail', zIndex: topOrder + 1, tint: '#141414', washable: false });
  const backing = importedNeckBackingLayer(garment, view, colors);
  if (backing) layers.unshift(moved ? { ...backing, svgRaw: backing.svgRaw.replace(/ d="([^"]+)"/g, (_all, d: string) => ` d="${moved.trim(d)}"`) } : backing);
  // A fastened flap: its button or snap and, undone, what it covered with its loose end folded back on top.
  for (const { flap, undone, look, inside, seams, edge, thread, metal, ink } of flaps?.pieces ?? []) {
    const own = garment.parts.find(part => part.view === view && part.id === flap.part), colour = lighterInteriorColour(own ? importedPartColor(own, colors) : '#ffffff'), stitches = importedStitchSetup(garment, flap.part, '#141414');
    const piece = (name: string, body: string, tint: string, above: number) => { if (body) layers.push({ id: `flap-${name}-${flap.id}`, assetId: `${garment.provenance.garmentVersion}:flap-${name}-${flap.id}`, category: 'construction-detail', displayName: look.name, kind: 'detail', zIndex: topOrder + above, tint, washable: false,
      svgRaw: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048">${body}</svg>` }); };
    if (undone) {
      piece('inside', inside && `<path d="${inside}" fill="#000000"/>`, backing?.tint ?? colour, 1);
      piece('seam', seams, '#141414', 2);
      piece('back', `<path d="${flap.turned}" fill="#000000"/>`, colour, 3);
      if (stitches.visible !== false) piece('thread', thread, stitches.color ?? '#141414', 4);
      piece('edge', edge, '#141414', 4);
    }
    piece('metal', `<path d="${metal}" fill="#000000"/>`, look.colour, 5);
    piece('ink', ink, '#141414', 6);
  }
  const detailOrder = Math.max(0, ...garment.parts.map(part => part.layerOrder)) + 1;
  return layers.concat((garment.detailLayers ?? []).filter(detail => detail.view === view && !plan.removed.has(detail.partId) && !garment.hiddenDetailGroups?.includes(`${detail.builderCategory}:${detail.userFacingName}`)).map((detail, index) => {
    const stitches = { ...importedStitchSetup(garment, detail.partId), ...garment.stitchOverrides?.[detail.id] };
    const detailStitches = setupStitchSvg(garment, detail.stitchSvg, garment.stitchOverrides?.[detail.id] ? detail.id : detail.partId, '#b09c72');
    return { id: detail.id, assetId: `${garment.provenance.garmentVersion}:${detail.id}`, category: 'construction-detail',
      displayName: detail.name, svgRaw: detail.constructionSvg, kind: 'detail' as const, tint: '#141414', washable: false,
      zIndex: detailOrder + index, stitchSvg: detailStitches,
      stitchColor: stitches.color, stitchWeight: detailStitches === detail.stitchSvg ? stitches.weight : 1 };
  }));
}

export function recolorImportedParts(garment: ImportedGarment, id: string, color: string, scope: 'part' | 'symmetry' | 'material' | 'group', previous: Partial<Record<string, string>> = {}) {
  if ((['front', 'back'] as const).some(view => importedZipClosures(garment, view).some(zip => zip.id === id && zip.status === 'reviewed'))) return { ...previous, [id]: color };
  const parts = [...garment.parts, ...importedColourParts(garment).filter(part => !garment.parts.some(original => original.id === part.id))];
  const selected = parts.find(part => part.id === id);
  if (!selected?.colorable || isConstructionInk(selected)) return previous;
  const regions = constructionRegionsForView(garment, selected.view)?.regions.filter(region => region.view === selected.view) ?? [];
  const semantic = regions.find(region => region.id === id);
  const sharesColourGroup = (part: ImportedPart) => {
    if (semantic) return Boolean(semantic.colourGroupId) && regions.some(region => region.id === part.id && region.colourGroupId === semantic.colourGroupId);
    return !selected.editableIndependently && !part.editableIndependently && Boolean(selected.colourGroup) &&
      selected.colourGroup === part.colourGroup && constructionRole(selected) === constructionRole(part);
  };
  const targets = parts.filter(part => part.colorable && !isConstructionInk(part) && (!semantic || part.view === selected.view) &&
    (part.id === id || scope === 'group' && sharesColourGroup(part) ||
      scope === 'symmetry' && selected.symmetryPartner === part.id || scope === 'material' && selected.material === part.material));
  const children = importedColourPanels(garment).filter(panel => targets.some(part => part.id === panel.partId));
  return { ...previous, ...Object.fromEntries([...targets, ...children].map(part => [part.id, color])) };
}

export function importedPartDimensions(garment: ImportedGarment, part: ImportedPart) {
  const calibration = garment.calibration;
  const reference = garment.parts.find(item => item.id === calibration?.partId);
  const extent = reference && calibration ? reference.measurement[calibration.axis] : 0;
  if (!calibration || reference?.view !== part.view || !Number.isFinite(calibration.millimetres) || calibration.millimetres <= 0 || !extent) return null;
  const scale = calibration.millimetres / extent;
  return { width: part.measurement.width * scale, height: part.measurement.height * scale };
}

export function importedControlGroups(garment: ImportedGarment, colourControls = false, colors?: Partial<Record<string, string>>) {
  const groups = new Map<string, { id: string; name: string; category: keyof typeof importedBuilderCategories; parts: ImportedPart[]; details: ImportedConstructionDetail[] }>();
  if (garment.constructionVersion !== 2) return [];
  for (const part of colourControls ? importedColourParts(garment, colors) : garment.parts) {
    if (isConstructionInk(part)) continue;
    const category = part.builderCategory ?? 'custom-details';
    const region = colourControls ? constructionRegionsForView(garment, part.view)?.regions.find(region => region.id === part.id) : undefined;
    const name = region?.semanticType === 'lining' && category === 'neck-hood' ? 'Inner hood'
      : region?.semanticType === 'hem' && !part.estimatedFromPartId ? 'Bottom hem'
      : part.editableIndependently ? part.name : part.userFacingName ?? part.name;
    const id = region?.colourGroupId ? `${part.view}:${category}:${region.colourGroupId}` : `${category}:${name}`;
    const group = groups.get(id) ?? { id, name, category, parts: [], details: [] };
    group.parts.push(part);
    groups.set(id, group);
  }
  for (const detail of garment.detailLayers ?? []) {
    const category = detail.builderCategory;
    const name = detail.userFacingName;
    const id = `${category}:${name}`;
    const group = groups.get(id) ?? { id, name, category, parts: [], details: [] };
    group.details.push(detail);
    groups.set(id, group);
  }
  return [...groups.values()];
}

export function canAcceptImportedConstruction(garment: ImportedGarment) {
  return garment.constructionVersion === 2 && garment.parts.some(part => part.layerKind === 'structural') &&
    garment.parts.every(part => {
      const construction = constructionRegionsForView(garment, part.view);
      const region = construction?.version === 1 && construction.constructionInk?.trim() &&
        construction.regions.find(region => region.id === part.id && region.view === part.view && region.path?.trim() &&
          Number.isFinite(region.confidence) && region.confidence > 0 && region.confidence <= 1);
      return part.boundary && Number.isFinite(part.boundary.confidence) &&
        (part.boundary.confidence >= .8 || Boolean(region) && part.boundary.confidence > 0 ||
          part.view === 'back' && garment.manifest.backView?.inference?.kind === 'estimated-back' && part.boundary.confidence > 0) &&
        part.boundary.evidence.trim() && part.layerKind && part.builderCategory && part.outline?.length &&
        (!['button', 'rivet', 'zip'].includes(part.semanticType) || part.layerKind === 'detail');
    });
}

/** A declared view without reconstructed parts is not an available view. */
export function hasImportedGarmentView(garment: ImportedGarment, view: ImportedGarmentView): boolean {
  return garment.parts.some(part => part.view === view && (Boolean(part.svg?.trim()) || Boolean(part.outline && part.outline.length >= 3)));
}

function constructionRole(part: ImportedPart): string {
  if (part.semanticType !== 'panel') return part.semanticType;
  const text = `${part.structuralRole ?? ''} ${part.measurementRole ?? ''}`.toLowerCase().replace(/[_-]/g, ' ');
  for (const [pattern, role] of [
    [/\bwaistband\b/, 'waistband'], [/\bhood\b/, 'hood'], [/\b(neckband|collar|neck)\b/, 'neck'], [/\bcuff\b/, 'cuff'],
    [/\bhem\b/, 'hem'], [/\bpocket\b/, 'pocket'], [/\bsleeve\b/, 'sleeve'], [/\bleg\b/, 'leg'], [/\bskirt\b/, 'skirt'], [/\b(body|torso|bodice|main)\b/, 'body'],
  ] as const) if (pattern.test(text)) return role;
  return part.structuralRole?.replace(/\b(front|back|left|right)[-_ ]?/g, '') || part.semanticType;
}

export function categoryForPart(part: ImportedPart): keyof typeof importedBuilderCategories {
  if (isImportedHardware(part)) return part.semanticType === 'zip' ? 'pockets-zips' : 'trims-details';
  const role = ['collar','neckband','hood','sleeve','cuff','hem','pocket','flap','fly','zip','button','rivet','label','decoration','belt-loop','drawstring'].includes(part.semanticType)?part.semanticType:constructionRole(part);
  if (['neck', 'neckband', 'collar', 'hood'].includes(role)) return 'neck-hood';
  if (role === 'sleeve') return 'sleeves';
  if (['cuff', 'hem'].includes(role)) return 'hem-cuffs';
  if (['pocket', 'flap', 'zip', 'fly', 'placket'].includes(role)) return 'pockets-zips';
  if (['button', 'rivet', 'label', 'decoration', 'belt-loop','drawstring'].includes(role)) return 'trims-details';
  return part.colorable ? 'fabric-colour' : 'custom-details';
}

/** Derive editable metadata from reconstructed geometry without changing source evidence or copying views. */
export function normalizeImportedGarment(garment: ImportedGarment): ImportedGarment {
  const constructionByView = Object.fromEntries((['front', 'back'] as const).map(view => {
    const data = constructionRegionsForView(garment, view);
    return [view, data ? normalizeConstructionRegions(data) : undefined];
  })) as Partial<Record<ImportedGarmentView, ConstructionRegions>>;
  const parts = garment.parts.map(part => {
    if (isConstructionInk(part)) return part;
    const region = constructionByView[part.view]?.regions.find(region => region.id === part.id && region.view === part.view);
    return { ...part,
      layerKind: part.layerKind ?? (part.structural ? 'structural' : 'detail'),
      builderCategory: (isImportedHardware(part)||['neck','collar','neckband','hood','sleeve','cuff','hem','pocket','flap','fly','zip','button','rivet','label','decoration','belt-loop','drawstring'].includes(constructionRole(part))||['collar','neckband','hood','sleeve','cuff','hem','pocket','flap','fly','zip','button','rivet','label','decoration','belt-loop','drawstring'].includes(region?.semanticType??part.semanticType))?categoryForPart({...part,semanticType:region?.semanticType??part.semanticType}):region?.builderCategory ?? part.builderCategory ?? categoryForPart(part),
      colourGroup: region?.colourGroupId ?? part.colourGroup ?? (part.editableIndependently ? part.id : `${constructionRole(part)}:${part.material}`),
      ...(region ? { name: region.label, userFacingName: region.label, semanticType: region.semanticType,
        svg: region.editableIndependently && !region.decorative ? constructionRegionSvg(region.path) : part.svg,
        fabricGroup: region.fabricGroupId, symmetryPartner: region.mirroredPairId, attachmentTo: region.parentRegionId,
        editableIndependently: region.editableIndependently, layerOrder: region.zIndex,
        colorable: region.editableIndependently && !region.decorative && region.semanticType !== 'label',
        ...(isImportedHardware({ ...part, semanticType: region.semanticType }) ? { layerKind: 'detail' as const, structural: false } : {}) } : {}),
    } satisfies ImportedPart;
  });
  const normalized: ImportedGarment = { ...garment, parts, partCount: parts.length, constructionRegions: constructionByView[garment.manifest.view] };
  const views = (['front', 'back'] as const).filter(view => hasImportedGarmentView(normalized, view));
  normalized.sourceImages = Object.fromEntries(views.filter(view => !garment.manifest[view === 'front' ? 'frontView' : 'backView']?.inference).map(view => [view, garment.sourceImages?.[view] ||
    garment.manifest[view === 'front' ? 'frontView' : 'backView']?.sourceImage || (view === garment.manifest.view ? garment.sourceImage : '')]));
  normalized.proposedBoundaries = garment.proposedBoundaries?.map(region => ({ ...region,
    view: region.view ?? parts.find(part => part.id === region.id || part.id === region.attachmentTo)?.view ??
      garment.sourceManifest.regions.find(source => source.id === region.id)?.view ?? (views.length === 1 ? views[0] : undefined),
  }));
  const viewMetadata = (view: ImportedGarmentView): ImportedViewMetadata | undefined => views.includes(view) ? {
    ...garment.manifest[view === 'front' ? 'frontView' : 'backView'],
    ...(view === garment.manifest.view ? {
      processingMode: garment.processingMode ?? garment.manifest[view === 'front' ? 'frontView' : 'backView']?.processingMode,
      inputDetection: garment.inputDetection ?? garment.manifest[view === 'front' ? 'frontView' : 'backView']?.inputDetection,
      tracePreview: garment.tracePreview ?? garment.manifest[view === 'front' ? 'frontView' : 'backView']?.tracePreview,
    } : {}), view, sourceImage: normalized.sourceImages?.[view], constructionRegions: constructionByView[view],
    partIds: parts.filter(part => part.view === view).map(part => part.id),
    detailLayerIds: (garment.detailLayers ?? []).filter(detail => detail.view === view).map(detail => detail.id),
  } : undefined;
  const colourGroups = new Map<string, ImportedPartGroup>();
  const symmetryGroups = new Map<string, ImportedPartGroup>();
  for (const part of parts) {
    if (part.colorable) {
      const id = constructionByView[part.view]?.regions.some(region => region.id === part.id) ? part.colourGroup! : `${part.editableIndependently ? part.id : constructionRole(part)}:${part.colourGroup}:${part.material}`;
      const group = colourGroups.get(id) ?? { id, partIds: [], role: constructionRole(part), material: part.material };
      group.partIds.push(part.id);
      colourGroups.set(id, group);
    }
    const partner = parts.find(candidate => candidate.id === part.symmetryPartner && candidate.view === part.view &&
      candidate.material === part.material && constructionRole(candidate) === constructionRole(part));
    if (partner) {
      const partIds = [part.id, partner.id].sort(), id = `${part.view}:${partIds.join(':')}`;
      symmetryGroups.set(id, { id, partIds, role: constructionRole(part), material: part.material });
    }
  }
  normalized.manifest = { ...garment.manifest, views, frontView: viewMetadata('front'), backView: viewMetadata('back'),
    regions: parts, structuralParts: parts.filter(part => part.layerKind === 'structural').map(part => part.id),
    detailLayers: (garment.detailLayers ?? []).map(detail => detail.id),
    builderCategories: [...new Set([...parts.filter(part => !isConstructionInk(part)).map(part => part.builderCategory), ...(garment.detailLayers ?? []).map(detail => detail.builderCategory)])],
    colourGroups: [...colourGroups.values()], symmetryGroups: [...symmetryGroups.values()],
    measurementSchema: deriveImportedMeasurementSchema(normalized),
  };
  return normalized;
}

function normalizedGarmentClassification(value: string): string {
  const classification = value.toLowerCase().replace(/[_-]/g, ' ').replace(/\s+/g, ' ').trim();
  if (['tee', 'tshirt', 't shirt', 't shirts', 'tees'].includes(classification)) return 'tshirt';
  if (['pant', 'pants', 'trouser', 'trousers'].includes(classification)) return 'trousers';
  if (['short', 'shorts'].includes(classification)) return 'shorts';
  if (['jean', 'jeans'].includes(classification)) return 'jeans';
  return classification;
}

/** Replace only the requested view. Existing other-view IDs, edits, colours and source evidence survive unchanged. */
/** What the photo reader saw on this view (labels, artwork, stitching) stays with the view when two uploads become one garment. */
const readerNotes = (garment: ImportedGarment) => Object.fromEntries(['insideLabels', 'artwork', 'stitching', 'fading'].flatMap(key => { const value = (garment.sourceManifest as unknown as Record<string, unknown>)[key]; return value === undefined ? [] : [[key, value]]; }));
export function mergeImportedGarmentView(existing: ImportedGarment, incoming: ImportedGarment, view: ImportedGarmentView): ImportedGarment {
  existing = normalizeImportedGarment({...existing,measurementGuidePlacements:{...existing.measurementGuidePlacements,[view]:undefined}});
  incoming = normalizeImportedGarment(incoming);
  // A back drawn from the front is the same garment by definition, whatever name the drawing step gave it.
  const estimated = incoming.manifest[view === 'front' ? 'frontView' : 'backView']?.inference?.kind === 'estimated-back';
  if (estimated) incoming = { ...incoming, manifest: { ...incoming.manifest, garmentType: existing.manifest.garmentType } };
  if (!estimated && existing.processingMode !== 'trace-only' && incoming.processingMode !== 'trace-only' &&
    normalizedGarmentClassification(existing.manifest.garmentType) !== normalizedGarmentClassification(incoming.manifest.garmentType))
    throw new Error('Cannot merge views with mismatched garment classification.');
  if (!hasImportedGarmentView(incoming, view)) throw new Error(`The import does not contain reconstructed ${view} geometry.`);
  const retainedParts = existing.parts.filter(part => part.view !== view);
  const incomingParts = incoming.parts.filter(part => part.view === view);
  const retainedDetails = (existing.detailLayers ?? []).filter(detail => detail.view !== view);
  const incomingDetails = (incoming.detailLayers ?? []).filter(detail => detail.view === view);
  const parts = [...retainedParts, ...incomingParts], detailLayers = [...retainedDetails, ...incomingDetails];
  const allIds = [...parts, ...detailLayers].map(item => item.id);
  if (new Set(allIds).size !== allIds.length) throw new Error('Cannot merge colliding part or detail IDs; imports must use unique view-namespaced IDs.');
  const incomingIds = new Set([...incomingParts, ...incomingDetails].map(item => item.id));
  const retainedIds = new Set([...retainedParts, ...retainedDetails].map(item => item.id));
  const replacedIds = new Set([
    ...existing.parts.filter(part => part.view === view).map(part => part.id),
    ...(existing.detailLayers ?? []).filter(detail => detail.view === view).map(detail => detail.id),
    ...(existing.sourceManifest[view === 'front' ? 'frontView' : 'backView']?.partIds ?? []),
  ]);
  const regionView = (region: ImportedRegion) => region.view;
  // Legacy source IDs predate segmentation and may not match any editable part ID.
  const sourceRegionView = (garment: ImportedGarment, region: ImportedRegion): ImportedGarmentView => region.view ??
    (['front', 'back'] as const).find(candidate => garment.sourceManifest[candidate === 'front' ? 'frontView' : 'backView']?.partIds?.includes(region.id)) ??
    garment.parts.find(part => part.id === region.id)?.view ??
    garment.detailLayers?.find(detail => detail.id === region.id)?.view ?? garment.sourceManifest.view;
  const incomingRegions = incoming.sourceManifest.regions.filter(region => sourceRegionView(incoming, region) === view)
    .map(region => ({ ...region, view }));
  const sourceRegions = [...existing.sourceManifest.regions
    .map(region => ({ ...region, view: sourceRegionView(existing, region) }))
    .filter(region => region.view !== view && !replacedIds.has(region.id)), ...incomingRegions];
  // Newer analyses name their source regions without IDs; only real IDs can collide.
  const sourceIds = sourceRegions.map(region => region.id).filter(Boolean);
  if (new Set(sourceIds).size !== sourceIds.length)
    throw new Error('Cannot merge colliding source-region IDs; imports must use unique view-namespaced IDs.');
  const metadata = (garment: ImportedGarment, selectedView: ImportedGarmentView): ImportedViewMetadata => {
    const supplied = garment.manifest[selectedView === 'front' ? 'frontView' : 'backView'];
    return { ...(garment.manifest.view === selectedView ? {
      sourceImage: garment.sourceImage, sourceImageHash: garment.provenance.sourceImageHash, cleanDrawing: garment.cleanDrawing,
      lineArtSvg: garment.lineArtSvg, stitchSvg: garment.stitchSvg, provenance: garment.provenance,
      processingMode: garment.processingMode, inputDetection: garment.inputDetection, tracePreview: garment.tracePreview,
    } : {}), ...supplied, view: selectedView,
    partIds: garment.parts.filter(part => part.view === selectedView).map(part => part.id),
    detailLayerIds: (garment.detailLayers ?? []).filter(detail => detail.view === selectedView).map(detail => detail.id) };
  };
  const viewKey = view === 'front' ? 'frontView' : 'backView';
  const otherView = view === 'front' ? 'back' : 'front';
  const otherKey = otherView === 'front' ? 'frontView' : 'backView';
  const measurementCalibration = existing.measurementCalibration && (existing.measurementCalibration.view ?? existing.manifest.view) !== view ?
    { ...existing.measurementCalibration, view: existing.measurementCalibration.view ?? existing.manifest.view } : undefined;
  const calibration = existing.calibration && retainedParts.some(part => part.id === existing.calibration!.partId) ? existing.calibration : undefined;
  const measurementCalibrations = { ...existing.measurementCalibrations };
  delete measurementCalibrations[view];
  const incomingCalibration = incoming.measurementCalibrations?.[view] ??
    ((incoming.measurementCalibration?.view ?? incoming.manifest.view) === view ? incoming.measurementCalibration : undefined);
  if (incomingCalibration && (!incomingCalibration.view || incomingCalibration.view === view)) measurementCalibrations[view] = { ...incomingCalibration, view };
  const primaryReplaced = existing.manifest.view === view;
  const incomingViewMetadata = metadata(incoming, view);
  const replacedInferenceNotice = existing.manifest[viewKey]?.inference?.notice;
  const merged: ImportedGarment = {
    ...existing, parts, detailLayers, partCount: parts.length,
    sourceImages: { ...existing.sourceImages, [view]: incoming.sourceImages?.[view] ?? '' },
    manifest: { ...existing.manifest, [viewKey]: metadata(incoming, view),
      ...(hasImportedGarmentView(existing, otherView) ? { [otherKey]: metadata(existing, otherView) } : {}),
      uncertainties: [...new Set([...existing.manifest.uncertainties.filter(note => note !== replacedInferenceNotice), ...incoming.manifest.uncertainties])] },
    sourceManifest: { ...existing.sourceManifest, regions: sourceRegions, [viewKey]: { ...metadata(incoming, view), ...readerNotes(incoming) } },
    ...(primaryReplaced ? { constructionRegions: incomingViewMetadata.constructionRegions, processingMode: incomingViewMetadata.processingMode, inputDetection: incomingViewMetadata.inputDetection,
      tracePreview: incomingViewMetadata.tracePreview, sourceImage: incomingViewMetadata.sourceImage ?? '', cleanDrawing: incomingViewMetadata.cleanDrawing ?? '',
      lineArtSvg: incomingViewMetadata.lineArtSvg ?? '', stitchSvg: incomingViewMetadata.stitchSvg ?? '',
      provenance: incomingViewMetadata.provenance ?? { ...incoming.provenance, sourceImageHash: incomingViewMetadata.sourceImageHash ?? '' } } : {}),
    proposedBoundaries: [
      ...(existing.proposedBoundaries ?? []).filter(region => regionView(region) !== view && !replacedIds.has(region.id)),
      ...(incoming.proposedBoundaries ?? []).filter(region => regionView(region) === view || incomingIds.has(region.id) || !regionView(region) && incoming.manifest.view === view),
    ],
    stitchOverrides: Object.fromEntries([
      ...Object.entries(existing.stitchOverrides ?? {}).filter(([id]) => retainedIds.has(id)),
      ...Object.entries(incoming.stitchOverrides ?? {}).filter(([id]) => incomingIds.has(id)),
    ]),
    measurementCalibration, measurementCalibrations, calibration,
    commonCalibrationDimensions: existing.commonCalibrationDimensions?.filter(dimension => !dimension.views.includes(view)),
    reviewNotes: [...new Set([...existing.reviewNotes.filter(note => note !== replacedInferenceNotice), ...incoming.reviewNotes, `Imported ${view} geometry requires construction review.`])],
    accepted: false, reviewed: false, revision: (existing.revision ?? 0) + 1,
    constructionVersion: existing.constructionVersion === 2 && incoming.constructionVersion === 2 ? 2 : undefined,
  };
  return normalizeImportedGarment(merged);
}