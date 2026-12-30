import { isStandIn } from './redrawPrints';
import {canUseInkWear} from '../artworkInkWear';
import {remapTextStyles,remapTextKerning} from '../richArtworkText';
import {effectiveArtworkFinish,productionMethodPatch} from '../artworkFinishes';
import {PRODUCTION_METHODS} from '../artworkProduction';
import {productionOptions} from '../artworkProduction';
import {placeOnGarment,garmentPlacements,type PlacementId} from '../../components/builder/artwork-engine/geometry/placement';
import type { DesignElement } from '../../components/builder/PrintStudioEditor';
import { DEFAULT_PRINT_METHOD, PRINT_METHODS } from '../../components/builder/PrintStudioEditor';
import { PATTERN_CATALOG, patternDefinition } from '../patternCatalog';
import { LIBRARY_SHAPE_IDS, REPLACED_SHAPES } from '../../components/builder/artwork-engine/geometry/shapes/registry';
import { studioShapeDefaults } from '../studioShapePresets';
import { initialPatternSettings, patternAppearance, garmentPatternPlacement, customPatternSettings } from '../patternEditing';
import { PARAMETRIC_SHAPES } from '../../components/builder/artwork-engine/geometry/shapes/registry';
import { createShapeEffect, createTextEffect, shapeEffectControls, textEffectControls, SHAPE_EFFECTS, TEXT_EFFECTS, RETIRED_EFFECTS, type TextEffectId } from '../textEffects';
import { ONE_INK_LOOKS, imageFilterControls, IMAGE_FILTERS, MAX_LOOKS, CUT_LOOKS, SYSTEM_LOOKS, addLook, lookStack, lookSettings, setCutLook, setTopLook, type ImageFilterId, type ImageLook } from '../imageFilters';
import { updateTextCurve } from '../textCurveControls';
import { CLOTHING_FONT_NAMES,CLOTHING_FONTS } from '../displayFonts';
import { STUDIO_FONTS, studioFontIdentity } from '../studioFontCatalog';

/**
 * Ceriga AI artwork operations: pure functions over the Artwork document, building the same objects
 * Artwork Studio's own buttons create (text template, shape defaults, pattern settings, live effects, image filters).
 * No React, no DOM: the adapter decides where the result is written.
 */
export type ArtworkScene = {
  parts?:Record<string,{x:number;y:number;width:number;height:number}>;
  side: 'front' | 'back';
  /** Printable area in artwork units. */
  area: { x: number; y: number; width: number; height: number };
  unitsPerCm: number;
  /** Readable default ink on the current garment or canvas colour. */
  ink: string;
  /** Asset Studio canvases have no garment sides. */
  sided: boolean;
  /** The whole garment canvas (what "Apply across whole garment" fills). */
  canvas?: { width: number; height: number };
};
export type ArtworkResult = { elements: DesignElement[]; selectedId?: string | null; summary: string; data?: Record<string, unknown> };
export class ArtworkOpError extends Error {}

export const ARTWORK_PRINT_METHODS=PRODUCTION_METHODS.map(row=>row[0]);
export const ARTWORK_FONTS = ['Inter', 'Montserrat', 'Poppins', ...CLOTHING_FONT_NAMES];
export const ARTWORK_FONT_VARIANTS=CLOTHING_FONTS.map(font=>({font:font.family,category:font.category,weights:[font.weight>=600?'bold':'normal'],note:'Use the supplied face; simulated bold cannot be outlined faithfully.'}));
/** Display type by character, so the AI reaches past the usual condensed caps. Every family is in the font picker. */
export const ARTWORK_FONT_LOOKS: Record<string, string[]> = {
  'fat and soft': ['Bagel Fat One', 'Chango', 'Modak', 'Titan One', 'Rubik Bubbles', 'Lilita One'], 'heavy and wide': ['Dela Gothic One', 'Unbounded', 'Krona One', 'Rubik Mono One', 'Climate Crisis', 'Archivo Black'],
  'tall and tight': ['Six Caps', 'League Gothic', 'Big Shoulders Display', 'Antonio', 'Anton'], 'blocky and strange': ['Gasoek One', 'Tilt Warp', 'Kablammo', 'Rubik Puddles', 'Bungee Shade'],
  'worn or sprayed': ['Rubik Distressed', 'Rubik Spray Paint', 'Rubik Wet Paint', 'Lacquer', 'Special Elite'], 'written by hand': ['Rock Salt', 'Reenie Beanie', 'Covered By Your Grace', 'Sedgwick Ave Display', 'Permanent Marker'],
  'script and swash': ['Shrikhand', 'Yellowtail', 'Lobster', 'Pinyon Script'], 'techno and pixel': ['Zen Dots', 'Orbitron', 'Syne', 'Silkscreen', 'Pixelify Sans', 'Rubik 80s Fade'],
  'dark and gothic': ['Pirata One', 'UnifrakturCook', 'New Rocker', 'Grenze Gotisch', 'Metal Mania'], 'old print': ['Ultra', 'Abril Fatface', 'Alfa Slab One', 'Rye', 'Londrina Solid'],
};
/** Whether a real bold face exists in the picker's catalogue. */
const studioBold = (family?: string) => STUDIO_FONTS.find(font => font.family === family)?.weights.includes(700);
function validateNativeWeight(family:string|undefined,weight:string|undefined){const font=CLOTHING_FONTS.find(font=>font.family===family);if(font&&weight==='bold'&&font.weight<600)throw new ArtworkOpError(`${family} has a regular face only. Use weight normal to keep its actual editable glyphs.`);if(!font&&weight==='bold'&&studioBold(family)===false)throw new ArtworkOpError(`${family} has one weight. Use weight normal.`);}
export const ARTWORK_SHAPES = LIBRARY_SHAPE_IDS;
export const ARTWORK_PATTERNS = PATTERN_CATALOG.filter(pattern => pattern.id !== 'custom' && !pattern.retired).map(pattern => pattern.id);
export const ARTWORK_TEXT_EFFECTS = TEXT_EFFECTS.filter(effect => !RETIRED_EFFECTS.has(effect.id) && effect.id !== 'image-fill' && effect.id !== 'texture-fill').map(effect => effect.id);
export const ARTWORK_SHAPE_EFFECTS = SHAPE_EFFECTS.filter(effect => !RETIRED_EFFECTS.has(effect.id) && effect.id !== 'image-fill' && effect.id !== 'texture-fill').map(effect => effect.id);
export const ARTWORK_FILTERS = IMAGE_FILTERS.map(filter => filter.id).filter(id => !SYSTEM_LOOKS.includes(id));
/** Cap height is about 70% of the font size for most display faces. */
const CAP = 0.7;

const newId = () => `ai-${crypto.randomUUID().slice(0, 8)}`;
const round = (value: number) => Math.round(value * 10) / 10;
const fontOf = (font?: string) => {
  if (!font) return undefined;
  const wanted = font.trim().toLowerCase(), match = ARTWORK_FONTS.find(name => name.toLowerCase() === wanted) ?? STUDIO_FONTS.find(item => item.family.toLowerCase() === wanted)?.family;
  if (!match) throw new ArtworkOpError(`Font "${font}" is not available. Choose one of: ${[...new Set([...ARTWORK_FONTS, ...Object.values(ARTWORK_FONT_LOOKS).flat()])].join(', ')}.`);
  return match;
};
/** The picker's own font record, so saved projects and exports load the right file. */
const fontRecord = (family?: string) => family && !ARTWORK_FONTS.includes(family) ? studioFontIdentity(family) ?? {} : {};
const centre = (scene: ArtworkScene) => ({ x: scene.area.x + scene.area.width / 2, y: scene.area.y + scene.area.height / 2 });
const onSide = (scene: ArtworkScene, side?: 'front' | 'back') => scene.sided ? side ?? scene.side : undefined;
const visibleOnSide = (element: DesignElement, scene: ArtworkScene) => !scene.sided || (element.side ?? 'front') === scene.side;
function find(elements: DesignElement[], id: string) {
  const element = elements.find(item => item.id === id);
  if (!element) throw new ArtworkOpError(`No artwork object has id ${id}. Read the design state for current ids.`);
  return element;
}
const replace = (elements: DesignElement[], next: DesignElement) => elements.map(item => item.id === next.id ? next : item);
const describe = (element: DesignElement) => element.type === 'text' ? `text "${element.content.slice(0, 40)}"` : `${element.type}${element.layerName ? ` "${element.layerName}"` : ''}`;

/** A compact, model-readable list of the objects on the current side. */
export function artworkSummary(elements: DesignElement[], scene: ArtworkScene, full: boolean) {
  const shown = elements.filter(element => visibleOnSide(element, scene));
  return shown.slice(-60).map(element => ({
    id: element.id, type: element.type, name: element.layerName,...(isStandIn(element)?{rough_stand_in:'Rough shapes from the user\u2019s design. Redraw this print, then finish_redraw.'}:{}),print_method:element.printMethod,finish:effectiveArtworkFinish(element)??null,
    ...(element.cutOut?.ids.length?{cut_by:element.cutOut.ids,cut_gap:element.cutOut.gap}:{}),...(element.overlapOf?{crossing_of:[element.overlapOf.a,element.overlapOf.b]}:{}),...(element.clipToArtworkIds?.length?{shown_inside:element.clipToArtworkIds}:{}),
    ...(element.garmentAnchorPart?{part_anchor:element.garmentAnchorPart,clip_to_part:element.garmentClipPart??null}:{}),
    ...(element.type === 'text' ? { text: element.content.slice(0, 120), font: element.fontFamily, weight: element.fontWeight, cap_height_cm: round((element.fontSize ?? 30) * CAP / scene.unitsPerCm), colour: element.color, curve: element.textCurveAmount ? (element.textCurveDirection === 'down' ? -1 : 1) * element.textCurveAmount : undefined } : {}),
    ...(element.type === 'shape' ? { shape: element.content, fill: element.shapeFilled ? element.shapeFillColor : undefined, stroke: element.borderWidth ? element.shapeStrokeColor : undefined } : {}),
    ...(element.type === 'pattern' ? { pattern: element.content, target: element.patternTarget, coverage:element.patternCoverage, colours:element.patternColors??[element.color], repeat_cm:element.patternTileCm, sett:element.patternSett, repeat_rotation:element.patternRotation, print_method:element.printMethod } : {}),
    ...(element.type === 'image' ? { raster: true, filter: lookStack(element.imageFilter)[0]?.id, filters: element.imageFilter?.layers?.length ? lookStack(element.imageFilter).map(look => `${look.id} ${look.intensity ?? 100}%${look.hidden ? ' (hidden)' : ''}`) : undefined, generated: element.layerName?.startsWith('AI ') || undefined } : {}),
    x: round(element.x), y: round(element.y), width: round(element.width), height: round(element.height),
    width_cm: round(element.width / scene.unitsPerCm), ...(element.rotation ? { rotation: round(element.rotation) } : {}),
    ...(full ? { opacity: element.opacity, effects: [...(element.textEffects ?? []), ...(element.shapeEffects ?? [])].filter(effect => effect.enabled).map(effect => effect.type), hidden: element.hidden || undefined, locked: element.locked || undefined } : {}),
  }));
}

let measureCanvas: CanvasRenderingContext2D | null | undefined;
/**
 * A text box wide enough for its words on one line. The editor wraps curved text to its box (less side margins),
 * so a guessed width breaks "ceriga" onto two lines. Measured with the real font, plus slack in case it is still loading.
 */
function fitTextBox(element: DesignElement): DesignElement {
  if (element.type !== 'text' || element.textFrameMode !== 'point' || element.textPath) return element;
  const size = element.fontSize ?? 30, lines = element.content.split(String.fromCharCode(10));
  if (measureCanvas === undefined) measureCanvas = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  const widest = Math.max(...lines.map(line => {
    const tracking = Math.max(0, line.length - 1) * (element.letterSpacing ?? 0);
    if (!measureCanvas) return line.length * size * 0.72 + tracking;
    measureCanvas.font = `${element.fontStyle === 'italic' ? 'italic ' : ''}${element.fontWeight === 'bold' ? 700 : 400} ${size}px "${element.fontFamily ?? 'Inter'}", Inter, sans-serif`;
    const text = element.textTransform === 'uppercase' ? line.toUpperCase() : line;
    return measureCanvas.measureText(text).width * 1.1 + tracking;
  }));
  const curved = (element.textCurveAmount ?? 0) > 0;
  // Curved rows get width - 2·min(8%, size) - size/2 in the editor; give that room back.
  const width = curved ? widest + size * 2.5 : widest + size * 0.2;
  return { ...element, width: Math.max(element.width ?? 0, round(width)) };
}

export function createText(elements: DesignElement[], scene: ArtworkScene, args: { text: string; font?: string; height_cm?: number; font_size?: number; colour?: string; x?: number; y?: number; weight?: 'normal' | 'bold'; align?: 'left' | 'center' | 'right'; letter_spacing?: number; curve?: number; rotation?: number; outline?: boolean; name?: string; side?: 'front' | 'back' }): ArtworkResult {
  const text = args.text.trim();
  if (!text) throw new ArtworkOpError('Text cannot be empty.');
  validateNativeWeight(args.font,args.weight);
  const fontSize = args.height_cm ? args.height_cm * scene.unitsPerCm / CAP : args.font_size ?? Math.min(scene.area.width / Math.max(4, text.length) * 1.4, 4 * scene.unitsPerCm / CAP);
  const at = centre(scene), colour = args.colour ?? scene.ink;
  let next: DesignElement = {
    id: newId(), type: 'text', content: text, layerName: args.name ?? text.slice(0, 32),
    x: args.x ?? at.x, y: args.y ?? at.y, width: Math.max(20, fontSize * text.length * 0.6), height: fontSize * 1.2,
    autoHeight: true, autoWidth: true, textFrameMode: 'point', rotation: args.rotation ?? 0,
    fontSize: round(fontSize), fontFamily: fontOf(args.font) ?? 'Inter', ...fontRecord(fontOf(args.font)), color: colour, borderWidth: args.outline ? Math.max(0.6, fontSize / 40) : 0, borderColor: args.outline ? colour : '#FFFFFF',
    opacity: 100, locked: false, textAlign: args.align ?? 'center', fontStyle: 'normal', textTransform: 'none', letterSpacing: args.letter_spacing ?? 0, lineSpacing: 115,
    fontWeight: args.weight ?? 'normal', textFillMode: args.outline ? 'outline' : 'filled', textCurveAmount: 0, textCurveShape: 'arc', textCurveDirection: 'up', textCurveRadius: 260,
    textCurveSpacing: 0, textCurveSide: 'outside', printMethod: DEFAULT_PRINT_METHOD, side: onSide(scene, args.side),
  };
  if (args.curve) next = { ...next, ...updateTextCurve(next, { textCurveAmount: Math.abs(args.curve) }), textCurveDirection: args.curve < 0 ? 'down' : 'up' };
  next = fitTextBox(next);
  return { elements: [...elements, next], selectedId: next.id, summary: `Added ${describe(next)}`, data: { id: next.id } };
}

const shapeName = (id: string) => PARAMETRIC_SHAPES[id]?.label ?? (id === 'rect' ? 'Rectangle' : id.charAt(0).toUpperCase() + id.slice(1).replace(/-/g, ' '));
export function createShape(elements: DesignElement[], scene: ArtworkScene, args: { shape: string; x?: number; y?: number; width?: number; height?: number; fill?: string; stroke?: string; stroke_width?: number; filled?: boolean; rotation?: number; opacity?: number; name?: string; side?: 'front' | 'back' }): ArtworkResult {
  const id = ARTWORK_SHAPES.find(shape => shape === args.shape) ?? REPLACED_SHAPES[args.shape] ?? ARTWORK_SHAPES.find(shape => shape === ({ rectangle: 'rect', square: 'rect', oval: 'ellipse', circle: 'ellipse' } as Record<string, string>)[args.shape]);
  if (!id) throw new ArtworkOpError(`Shape "${args.shape}" is not available. Choose one of: ${ARTWORK_SHAPES.join(', ')}.`);
  const defaults = studioShapeDefaults(id), at = centre(scene);
  const filled = args.filled ?? (args.fill ? true : defaults.shapeFilled);
  const next: DesignElement = {
    id: newId(), type: 'shape', content: id, layerName: args.name ?? shapeName(id),
    x: args.x ?? at.x, y: args.y ?? at.y, rotation: args.rotation ?? 0, color: args.fill ?? scene.ink, opacity: args.opacity ?? 100, locked: false,
    printMethod: DEFAULT_PRINT_METHOD, aspectLocked: false, side: onSide(scene, args.side),
    ...defaults,
    width: args.width ?? defaults.width, height: args.height ?? defaults.height,
    shapeFilled: filled, shapeFillColor: args.fill ?? scene.ink,
    borderWidth: args.stroke_width ?? (args.stroke ? 2 : filled ? 0 : 2), shapeStrokeColor: args.stroke ?? args.fill ?? scene.ink,
  };
  return { elements: [...elements, next], selectedId: next.id, summary: `Added a ${id} shape`, data: { id: next.id } };
}

type PatternArgs = {
  pattern: string; colours?: string[]; scale?: number; target?: string; parts?: string[]; cover?: 'garment' | 'parts' | 'area';
  both_sides?: boolean; keep_collar_plain?: boolean; ground?: string; stripe_cm?: number; repeat_cm?: number; opacity?: number; side?: 'front' | 'back';
  /** A generated tile for pattern "custom", set by the adapter before this runs. */
  source?: { src: string; width: number; height: number; name: string }; layout?: 'grid' | 'brick' | 'half-drop' | 'mirror' | 'random' | 'toss'; name?: string;
};

/** Everyday and older names, so a request made with one still finds the drawing that replaced it. */
const PATTERN_NAMES: Record<string, string> = {
  stripes: 'stripe-even', stripe: 'stripe-even', 'stripes-h': 'stripe-even', diagonal: 'stripe-even', breton: 'stripe-breton', pinstripe: 'stripe-pin', pinstripes: 'stripe-pin',
  plaid: 'check-flannel', flannel: 'check-flannel', tartan: 'tartan-builder', checks: 'check-board', check: 'check-board', checkerboard: 'check-board', gingham: 'check-vichy', 'check-gingham': 'check-vichy', windowpane: 'check-window', houndstooth: 'check-houndstooth',
  herringbone: 'weave-herringbone', argyle: 'knit-argyle', 'warped-check': 'graphic-wavy-check', dots: 'dot-polka', 'polka-dots': 'dot-polka', 'polka-dot': 'dot-polka', paisley: 'print-paisley', bandana: 'print-bandana', chevron: 'knit-zigzag',
  halftone: 'graphic-halftone', topographic: 'graphic-contour', marble: 'dye-marble', 'acid-wash': 'dye-acid', 'mineral-wash': 'dye-acid', 'dye-mineral': 'dye-acid', 'cloud-dye': 'dye-mist', 'dye-cloud': 'dye-mist', 'tie-dye': 'dye-spiral', 'tie-dye-spiral': 'dye-spiral', leopard: 'coat-leopard', 'fur-leopard': 'coat-leopard', 'fur-zebra': 'coat-zebra', 'fur-tiger': 'coat-tiger', cheetah: 'fur-cheetah', zebra: 'coat-zebra', tiger: 'coat-tiger', snake: 'skin-python', cow: 'hide-cow',
  camo: 'camo-field', camouflage: 'camo-field', 'camo-tiger': 'camo-jungle', 'camo-desert': 'camo-dune', 'camo-abstract': 'camo-splinter', 'camo-shard': 'camo-splinter', 'camo-urban': 'camo-city', 'urban-camo': 'camo-city', 'camo-woodland': 'camo-field', 'digital-camo': 'camo-pixel',
  hearts: 'street-hearts', stars: 'street-stars', flames: 'street-flames', fire: 'street-flames', 'barbed-wire': 'street-barbed', chains: 'street-chain', chain: 'street-chain', skulls: 'street-skull', crosses: 'street-cross', tribal: 'street-tribal', lightning: 'street-bolt', cherries: 'street-cherry', butterflies: 'street-butterfly', smileys: 'street-smiley', smiley: 'street-smiley',
  floral: 'floral-hibiscus', flowers: 'floral-daisy', roses: 'floral-rose', rose: 'floral-rose', daisies: 'floral-daisy', hibiscus: 'floral-hibiscus', hawaiian: 'floral-hibiscus', damask: 'floral-damask', 'print-damask': 'floral-damask', neps: 'texture-fleck', 'texture-neps': 'texture-fleck', splatter: 'texture-splat', noise: 'texture-splat', grain: 'texture-fleck', 'texture-spray': 'texture-splat',
};
/** `stripes` always meant upright lines; the drawing that replaced it runs across until it is turned. */
const PATTERN_TURN: Record<string, number> = { stripes: 90, stripe: 90, diagonal: 45 };

/**
 * A repeating pattern, the way the Builder applies one: across the whole garment ("Apply across whole garment"),
 * filling chosen garment parts, or as a free block in the print area. Stripe width and repeat can be given in cm.
 */
export function createPattern(elements: DesignElement[], scene: ArtworkScene, args: PatternArgs, targets: string[]): ArtworkResult {
  const asked = args.pattern.trim().toLowerCase().replace(/[\s_]+/g, '-'), turn = ARTWORK_PATTERNS.includes(args.pattern) ? undefined : PATTERN_TURN[asked];
  if (args.pattern !== 'custom' && !ARTWORK_PATTERNS.includes(args.pattern)) args = { ...args, pattern: ARTWORK_PATTERNS.includes(asked) ? asked : PATTERN_NAMES[asked] ?? args.pattern };
  const custom = args.pattern === 'custom' && Boolean(args.source);
  if (args.pattern === 'custom' && !custom) throw new ArtworkOpError('A custom pattern needs a motif to draw.');
  if (!custom && !ARTWORK_PATTERNS.includes(args.pattern)) throw new ArtworkOpError(`Pattern "${args.pattern}" is not available. Choose one of: ${ARTWORK_PATTERNS.join(', ')}.`);
  const parts = [...(args.parts ?? []), ...(args.target ? [args.target] : [])].filter((part, i, all) => all.indexOf(part) === i);
  const unknown = parts.filter(part => !targets.includes(part));
  if (unknown.length) throw new ArtworkOpError(`${unknown.join(', ')} ${unknown.length > 1 ? 'are not garment parts' : 'is not a garment part'} a pattern can fill here. Parts: ${targets.join(', ') || 'none'}.`);
  const cover = parts.length ? 'parts' : args.cover ?? (scene.sided ? 'garment' : 'area');
  if (cover === 'parts' && !parts.length) throw new ArtworkOpError('Say which parts to fill.');
  const settings = { ...initialPatternSettings(args.pattern, args.colours?.[0] ?? scene.ink),
    ...(custom && args.source ? { ...customPatternSettings(args.source), patternRepeat: args.layout ?? 'half-drop' } : {}) };
  const title = custom ? args.name?.trim() || 'Custom pattern' : `${args.pattern} pattern`;
  const multicolour = Boolean(settings.patternColors);
  const canvas = scene.canvas ?? { width: 800, height: 700 }, at = centre(scene);
  // Real-world sizing: one repeat (stripe + gap) and the stripe itself, in cm.
  const sizing: Partial<DesignElement> = {};
  if (args.repeat_cm) { sizing.patternTileCm={width:args.repeat_cm,height:args.repeat_cm};sizing.artworkUnitsPerCm=scene.unitsPerCm;sizing.patternCount = 10; sizing.patternReferenceSize = round(args.repeat_cm * scene.unitsPerCm * 10); sizing.patternScale = 100; sizing.patternSpacing = 0; }
  else if (args.scale) sizing.patternCount = Math.round(args.scale);
  const cloth = patternDefinition(args.pattern), has = (key: string) => cloth?.options?.some(option => option.key === key);
  if (cloth?.pro && has('width') && args.stripe_cm) {
    // Drawn cloths take the stripe as a share of its repeat, so one stripe per repeat keeps both sizes true.
    const repeat = args.repeat_cm ?? args.stripe_cm * 2;
    Object.assign(sizing, { patternTileCm: { width: repeat, height: repeat }, artworkUnitsPerCm: scene.unitsPerCm, patternCount: 10, patternReferenceSize: round(repeat * scene.unitsPerCm * 10), patternScale: 100, patternSpacing: 0,
      patternOptions: { width: Math.max(5, Math.min(90, Math.round(args.stripe_cm / repeat * 100))), ...(has('repeats') ? { repeats: 1 } : {}) } });
  } else if (args.stripe_cm) sizing.patternThickness = round(args.stripe_cm * scene.unitsPerCm);
  else if (args.repeat_cm && has('repeats')) sizing.patternOptions = { repeats: 1 };
  if (turn && has('turn')) sizing.patternOptions = { ...sizing.patternOptions, turn };
  // These drawings list their ground first, while a request names the stripe or check first and the ground on its own.
  const inks = args.colours?.length && cloth?.pro && cloth.colors?.[0] === 'Ground' && (args.ground || args.colours.length < cloth.colors.length) && args.colours[0].toLowerCase() !== args.ground?.toLowerCase()
    ? [args.ground ?? settings.patternColors?.[0] ?? '#FFFFFF', ...args.colours.filter(colour => colour.toLowerCase() !== args.ground?.toLowerCase())] : args.colours;
  const base = (part?: string): DesignElement => ({
    id: newId(), type: 'pattern', content: args.pattern, layerName: `${title}${part ? ` · ${part}` : cover === 'garment' ? ' · whole garment' : ''}`,
    rotation: 0, borderWidth: 0, locked: false, aspectLocked: false, ...settings,
    ...(args.colours?.length ? { color: args.colours[0], patternColors: multicolour ? inks : undefined } : {}),
    ...sizing, opacity: args.opacity ?? 100,
    ...(cover === 'area'
      ? { x: at.x, y: at.y, width: scene.area.width, height: scene.area.height, printMethod: DEFAULT_PRINT_METHOD, side: onSide(scene, args.side) }
      : { x: canvas.width / 2, y: canvas.height / 2, width: canvas.width, height: canvas.height, printMethod: 'Fabric Print' as DesignElement['printMethod'], patternAlignment: 'continuous' as const,
          ...garmentPatternPlacement(canvas,part?{id:part}:undefined,args.keep_collar_plain??true),...sizing, side: onSide(scene, args.side), patternOneSide: args.both_sides === false ? true : undefined,
          ...(part ? { patternTarget: part } : { patternCoverage: 'garment' as const, patternKeepNeckPlain: args.keep_collar_plain ?? true }) }),
  });
  const added = cover === 'parts' ? parts.map(part => base(part)) : [base()];
  const where = cover === 'parts' ? ` on ${parts.join(', ')}` : cover === 'garment' ? ` across the whole garment${args.both_sides === false ? ' (this side)' : ''}` : '';
  return { elements: [...elements, ...added], selectedId: added[0].id, summary: `Added ${custom ? title.toLowerCase() : args.pattern}${where}`, data: { ids: added.map(item => item.id) } };
}

export function updateObject(elements: DesignElement[], scene: ArtworkScene, args: { id: string; text?: string; font?: string; font_size?: number; height_cm?: number; colour?: string; fill?: string; stroke?: string; stroke_width?: number; opacity?: number; weight?: 'normal' | 'bold'; letter_spacing?: number; curve?: number; outline?: boolean; shadow?: { enabled: boolean; colour?: string; blur?: number; x?: number; y?: number; opacity?: number }; name?: string; hidden?: boolean; locked?: boolean;print_method?:string }): ArtworkResult {
  const element = find(elements, args.id);
  if(element.locked&&!(args.locked===false&&Object.keys(args).every(key=>key==='id'||key==='locked')))throw new ArtworkOpError('This object is locked. Unlock it first.');
  let next: DesignElement = { ...element };
  const textOnly = ['text', 'font', 'font_size', 'height_cm', 'weight', 'letter_spacing', 'curve', 'outline'].filter(key => (args as Record<string, unknown>)[key] !== undefined);
  if (element.type !== 'text' && textOnly.length) throw new ArtworkOpError(`${textOnly.join(', ')} only apply to text; ${args.id} is a ${element.type}.`);
  if (args.text !== undefined) { if (!args.text.trim()) throw new ArtworkOpError('Text cannot be empty.'); next={...next,content:args.text,textCharacterStyles:remapTextStyles(element.content,args.text,element.textCharacterStyles),textKerningPairs:remapTextKerning(element.content,args.text,element.textKerningPairs),textGlyphTransforms:undefined,...(element.textBadge?{textBadge:{...element.textBadge,top:args.text}}:{})}; }
  if (args.font) { next.fontFamily = fontOf(args.font); Object.assign(next, { fontId: undefined, fontPostscriptName: undefined, fontDisplayName: undefined }, fontRecord(next.fontFamily)); }
  if(args.font!==undefined||args.weight!==undefined)validateNativeWeight(next.fontFamily,args.weight??next.fontWeight);
  if (args.height_cm) next.fontSize = round(args.height_cm * scene.unitsPerCm / CAP);
  else if (args.font_size) next.fontSize = args.font_size;
  if (args.weight) next.fontWeight = args.weight;
  if (args.letter_spacing !== undefined) next.letterSpacing = args.letter_spacing;
  if (args.colour) { next.color = args.colour; if (element.type === 'shape') next.shapeFillColor = args.colour; if (element.textFillMode === 'outline') next.borderColor = args.colour; }
  if (args.fill) { next.shapeFillColor = args.fill; next.shapeFilled = true; if (element.type !== 'text') next.color = args.fill; }
  if (args.stroke) { next.shapeStrokeColor = args.stroke; next.borderColor = args.stroke; if (!next.borderWidth) next.borderWidth = 2; }
  if (args.stroke_width !== undefined) next.borderWidth = args.stroke_width;
  if (args.opacity !== undefined) next.opacity = args.opacity;
  if (args.outline !== undefined) { next.textFillMode = args.outline ? 'outline' : 'filled'; if (args.outline) { next.borderColor = next.color; next.borderWidth = Math.max(next.borderWidth ?? 0, (next.fontSize ?? 30) / 40); } }
  if (args.curve !== undefined) next = { ...next, ...updateTextCurve(next, { textCurveAmount: Math.abs(args.curve) }), textCurveDirection: args.curve < 0 ? 'down' : 'up' };
  if (element.type === 'text' && textOnly.some(key => key !== 'outline')) next = fitTextBox(next);
  if (args.shadow) {
    const { enabled, colour, blur, x, y, opacity } = args.shadow, text = element.type === 'text', clamp = (v: number) => text ? Math.max(-8, Math.min(8, v)) : v;
    next = enabled
      ? { ...next, textShadowEnabled: text ? true : next.textShadowEnabled, shadowColor: colour ?? (next.shadowColor && /^#/.test(next.shadowColor) ? next.shadowColor : '#000000'),
          shadowBlur: blur ?? (next.shadowBlur || 4), shadowOffsetX: clamp(x ?? next.shadowOffsetX ?? 2), shadowOffsetY: clamp(y ?? next.shadowOffsetY ?? 3), shadowOpacity: opacity ?? next.shadowOpacity ?? 60 }
      : { ...next, textShadowEnabled: false, shadowBlur: 0 };
  }
  if(args.print_method){if(!productionOptions(element).some(option=>option.id===args.print_method&&option.available))throw new ArtworkOpError('That method is not offered for this object in the manual print controls.');next={...next,...productionMethodPatch(args.print_method)};}
  if (args.name) next.layerName = args.name;
  if (args.hidden !== undefined) next.hidden = args.hidden;
  if (args.locked !== undefined) next.locked = args.locked;
  return { elements: replace(elements, next), selectedId: next.id, summary: `Updated ${describe(next)}` };
}

export function transformObjects(elements: DesignElement[], args: { ids: string[]; x?: number; y?: number; dx?: number; dy?: number; width?: number; height?: number; scale?: number; rotation?: number; rotate_by?: number }): ArtworkResult {
  const ids = new Set(args.ids);
  for (const id of ids) find(elements, id);
  const locked = elements.filter(element => ids.has(element.id) && element.locked);
  if (locked.length) throw new ArtworkOpError(`${locked.map(describe).join(', ')} is locked. Unlock it first (update_object locked false) if the user wants it moved.`);
  const next = elements.map(element => {
    if (!ids.has(element.id)) return element;
    const ratio = element.width ? element.height / element.width : 1;
    let width = args.width ?? element.width * (args.scale ?? 1);
    let height = args.height ?? (args.width && !args.height ? args.width * ratio : element.height * (args.scale ?? 1));
    if (args.height && !args.width) width = args.height / ratio;
    const scaleText = element.type === 'text' ? width / Math.max(1, element.width) : 1;
    return { ...element, x: args.x ?? element.x + (args.dx ?? 0), y: args.y ?? element.y + (args.dy ?? 0), width, height,
      ...(element.type === 'text' && (width!==element.width||height!==element.height) ? {...(Math.abs(height/Math.max(1,element.height)/scaleText-1)<.001&&element.textFrameMode==='point'?{}:{autoWidth:false,autoHeight:false}),fontSize:round((element.fontSize??30)*scaleText),textScaleY:(element.textScaleY??100)*(height/Math.max(1,element.height))/scaleText} : {}),
      rotation: args.rotation ?? element.rotation + (args.rotate_by ?? 0) };
  });
  return { elements: next, summary: `Moved or resized ${ids.size} object${ids.size === 1 ? '' : 's'}` };
}

export function alignObjects(elements: DesignElement[], scene: ArtworkScene, args: { ids: string[]; align: string; to?: 'area' | 'selection'; gap?: number }): ArtworkResult {
  const chosen = args.ids.map(id => find(elements, id));
  if(chosen.some(row=>row.locked))throw new ArtworkOpError('Unlock the selected objects before aligning them.');
  const box = (element: DesignElement) => ({ left: element.x - element.width / 2, right: element.x + element.width / 2, top: element.y - element.height / 2, bottom: element.y + element.height / 2 });
  const bounds = args.to === 'selection' && chosen.length > 1
    ? chosen.map(box).reduce((a, b) => ({ left: Math.min(a.left, b.left), right: Math.max(a.right, b.right), top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom) }))
    : { left: scene.area.x, right: scene.area.x + scene.area.width, top: scene.area.y, bottom: scene.area.y + scene.area.height };
  const moved = new Map<string, Partial<DesignElement>>();
  if (args.align === 'stack' || args.align.startsWith('distribute')) {
    const vertical = args.align !== 'distribute-horizontal';
    const sorted = [...chosen].sort((a, b) => vertical ? a.y - b.y : a.x - b.x);
    const total = sorted.reduce((sum, element) => sum + (vertical ? element.height : element.width), 0);
    const span = vertical ? bounds.bottom - bounds.top : bounds.right - bounds.left;
    const gap = args.align === 'stack' ? args.gap ?? 0.8 * scene.unitsPerCm : sorted.length > 1 ? (span - total) / (sorted.length - 1) : 0;
    let cursor = args.align === 'stack' ? (vertical ? (bounds.top + bounds.bottom) / 2 - (total + gap * (sorted.length - 1)) / 2 : (bounds.left + bounds.right) / 2 - (total + gap * (sorted.length - 1)) / 2) : vertical ? bounds.top : bounds.left;
    for (const element of sorted) {
      const size = vertical ? element.height : element.width;
      moved.set(element.id, vertical ? { y: cursor + size / 2, ...(args.align === 'stack' ? { x: (bounds.left + bounds.right) / 2 } : {}) } : { x: cursor + size / 2 });
      cursor += size + gap;
    }
  } else for (const element of chosen) {
    const half = { w: element.width / 2, h: element.height / 2 };
    const patch: Partial<DesignElement> = ({
      left: { x: bounds.left + half.w }, center: { x: (bounds.left + bounds.right) / 2 }, right: { x: bounds.right - half.w },
      top: { y: bounds.top + half.h }, middle: { y: (bounds.top + bounds.bottom) / 2 }, bottom: { y: bounds.bottom - half.h },
    } as Record<string, Partial<DesignElement>>)[args.align] ?? {};
    moved.set(element.id, patch);
  }
  return { elements: elements.map(element => moved.has(element.id) ? { ...element, ...moved.get(element.id) } : element), summary: `Aligned ${chosen.length} object${chosen.length === 1 ? '' : 's'} (${args.align})` };
}

export function arrangeLayer(elements: DesignElement[], args: { id: string; to: 'front' | 'back' | 'forward' | 'backward' }): ArtworkResult {
  const element = find(elements, args.id), index = elements.indexOf(element), rest = elements.filter(item => item !== element);
  if(element.locked)throw new ArtworkOpError('Unlock this object first.');
  const position = { front: rest.length, back: 0, forward: Math.min(rest.length, index + 1), backward: Math.max(0, index - 1) }[args.to];
  return { elements: [...rest.slice(0, position), { ...element, layerOrderExplicit: true }, ...rest.slice(position)], summary: `Moved ${describe(element)} ${args.to === 'front' || args.to === 'back' ? `to the ${args.to}` : args.to}` };
}

export function applyEffect(elements: DesignElement[], args: { id: string; effect: string; amount?: number; seed?:number; settings?:Record<string,number|string>; picture_id?: string; remove?: boolean }): ArtworkResult {
  const element = find(elements, args.id);
  if(element.locked)throw new ArtworkOpError('Unlock this object first.');
  if (element.type !== 'text' && element.type !== 'shape' && element.type !== 'drawing' && !(args.effect==='faded'&&canUseInkWear(element))) throw new ArtworkOpError(`Effects apply to text and shapes. For images use apply_image_filter.`);
  const allowed = element.type === 'text' ? ARTWORK_TEXT_EFFECTS : ARTWORK_SHAPE_EFFECTS;
  const picture = args.effect === 'image-fill' && args.picture_id ? find(elements, args.picture_id) : undefined;
  if (picture && picture.type !== 'image') throw new ArtworkOpError('Choose a placed image to put inside.');
  if (args.effect === 'image-fill' && !args.remove && !picture) throw new ArtworkOpError('image-fill needs picture_id: place or generate the picture first.');
  if (args.effect !== 'image-fill' && !allowed.includes(args.effect as TextEffectId)) throw new ArtworkOpError(`Effect "${args.effect}" is not available for ${element.type}. Choose one of: ${allowed.join(', ')}.`);
  const key = element.type === 'text' ? 'textEffects' : 'shapeEffects';
  const current = element[key] ?? [];
  if (args.remove) return { elements: replace(elements, { ...element, [key]: current.filter(effect => effect.type !== args.effect) }), summary: `Removed ${args.effect} from ${describe(element)}` };
  const base = current.find(effect=>effect.type===args.effect)??(element.type === 'text' ? createTextEffect(args.effect as TextEffectId) : createShapeEffect(args.effect as TextEffectId));
  const controls=element.type==='text'?textEffectControls(args.effect as TextEffectId):shapeEffectControls(args.effect as TextEffectId);
  for(const [key,value]of Object.entries(args.settings??{})){
    const control=controls.find(control=>control.key===key);
    if(!control||(control.type==='range'?typeof value!=='number'||!Number.isFinite(value)||value<control.min||value>control.max:control.type==='select'?!control.options.some(option=>option.value===value):!/^#[0-9a-f]{6}$/i.test(String(value))))throw new ArtworkOpError(`Invalid ${args.effect} control ${key}. Read the native effect controls first.`);
  }
  if(args.seed!==undefined&&(!Number.isInteger(args.seed)||args.seed<0||args.seed>4294967295))throw new ArtworkOpError('Use a non-negative 32-bit effect seed.');
  const amount = args.amount;
  // A native amount knob is the strength, not a second multiplier of the same value.
  const nativeAmount=amount!==undefined&&'amount' in base.settings;
  const effect = {...base,enabled:true,...(args.seed===undefined?{}:{seed:args.seed}),...(amount===undefined?{}:{intensity:nativeAmount?100:amount}),settings:{...base.settings,...args.settings,...(nativeAmount?{amount:args.settings?.amount??amount}:{})},...(picture?{source:picture.content}:{})};
  if (picture) return { elements: replace(replace(elements, { ...element, [key]: [...current.filter(item => item.type !== 'image-fill'), effect], ...(element.type === 'shape' ? { shapeFilled: true } : {}) }), { ...picture, hidden: true }), selectedId: element.id, summary: `Put ${describe(picture)} inside ${describe(element)}` };
  return { elements: replace(elements, { ...element, [key]: [...current.filter(item => item.type !== args.effect), effect] }), summary: `Applied ${args.effect} to ${describe(element)}` };
}

/** Checks fine settings against the look's own controls. */
function lookValues(id: ImageFilterId, settings: Record<string, number | string> = {}) {
  const controls = imageFilterControls(id);
  for (const [key, value] of Object.entries(settings)) {
    const control = controls.find(item => item.key === key);
    const fits = control && (control.type === 'range' ? typeof value === 'number' && value >= control.min && value <= control.max : control.type === 'choice' ? control.options.some(option => option.id === value) : /^#[0-9a-f]{6}$/i.test(String(value)));
    if (!fits) throw new ArtworkOpError(`${id} has no setting ${key} = ${value}. It takes: ${controls.map(item => `${item.key} (${item.type === 'range' ? `${item.min}–${item.max}` : item.type === 'choice' ? item.options.map(option => option.id).join(', ') : 'colour'})`).join('; ') || 'none'}.`);
  }
  return settings;
}
export function applyImageFilter(elements: DesignElement[], args: { id: string; filter: string; ink?: string; background?: string; intensity?: number; add?: boolean; cloth?: string; settings?: Record<string, number | string>; index?:number; remove?:boolean; hidden?:boolean; move_to?:number; duplicate?:boolean; area?:{points:{x:number;y:number}[];feather?:number;invert?:boolean}; clear_area?:boolean }): ArtworkResult {
  const element = find(elements, args.id);
  if(element.locked)throw new ArtworkOpError('Unlock this object first.');
  if (element.type !== 'image') throw new ArtworkOpError(`${describe(element)} is not an image. Use apply_effect for text and shapes.`);
  if (!ARTWORK_FILTERS.includes(args.filter as ImageFilterId)) throw new ArtworkOpError(`Filter "${args.filter}" is not available. Choose one of: ${ARTWORK_FILTERS.join(', ')}.`);
  const id = args.filter as ImageFilterId, current = element.imageFilter;
  if(args.add&&args.index!==undefined)throw new ArtworkOpError('Add a new effect or edit an existing index, not both.');
  if((args.remove||args.hidden!==undefined||args.move_to!==undefined||args.duplicate)&&args.index===undefined)throw new ArtworkOpError('Choose an effect index first.');
  const stack=lookStack(current);
  if(args.index!==undefined&&(!Number.isInteger(args.index)||args.index<0||args.index>=stack.length))throw new ArtworkOpError('Read the image effects and choose an existing index.');
  if(args.area&&args.clear_area)throw new ArtworkOpError('Set an area or clear it, not both.');
  const area=args.area;
  if(area&&(area.points.length<3||area.points.length>120||area.points.some(point=>![point.x,point.y].every(value=>Number.isFinite(value)&&value>=0&&value<=1))||area.feather!==undefined&&(!Number.isFinite(area.feather)||area.feather<0||area.feather>100)))throw new ArtworkOpError('Image area needs 3–120 points within 0–1, with feather 0–100.');
  const areaPatch=area?{area:{parts:[{kind:'shape' as const,points:area.points.map(point=>({...point}))}],...(area.feather!==undefined?{feather:area.feather}:{}),...(area.invert?{invert:true as const}:{})}}:args.clear_area?{area:undefined}:{};
  if(args.index!==undefined){
    const index=args.index;
    if(args.remove){stack.splice(index,1);return{elements:replace(elements,{...element,imageFilter:lookSettings(stack)}),summary:'Removed the image effect'};}
    if(args.duplicate){if(stack.length>=MAX_LOOKS)throw new ArtworkOpError(`An image can have up to ${MAX_LOOKS} effects.`);stack.splice(index+1,0,structuredClone(stack[index]));return{elements:replace(elements,{...element,imageFilter:lookSettings(stack)}),summary:'Duplicated the editable image effect'};}
    if(args.move_to!==undefined){if(!Number.isInteger(args.move_to)||args.move_to<0||args.move_to>=stack.length)throw new ArtworkOpError('Choose a valid destination index.');stack.splice(args.move_to,0,...stack.splice(index,1));return{elements:replace(elements,{...element,imageFilter:lookSettings(stack)}),summary:'Reordered the image effect'};}
    if(id==='none')throw new ArtworkOpError('Use remove to remove one effect; none clears styling effects.');
    const previous=stack[index];
    const settings={...lookValues(id,args.settings),...(args.intensity!==undefined?{intensity:args.intensity}:{}),...(args.ink?CUT_LOOKS.includes(id)?{inkColor:args.ink}:{shadowColor:args.ink}:{}),...(args.background?CUT_LOOKS.includes(id)?{backgroundColor:args.background}:{highlightColor:args.background}:{}),...(args.cloth?{cloth:args.cloth}:{}),...(args.hidden!==undefined?{hidden:args.hidden}:{}),...areaPatch};
    stack[index]={...(previous.id===id?previous:{id,intensity:previous.intensity,hidden:previous.hidden,area:previous.area}),...settings};
    return{elements:replace(elements,{...element,imageFilter:lookSettings(stack)}),summary:`Updated ${id} at effect ${index}`};
  }

  if (id === 'none') return { elements: replace(elements, { ...element, imageFilter: setTopLook(current, 'none') }), summary: 'Cleared the image effects' };
  const settings = { ...(args.intensity !== undefined ? { intensity: args.intensity } : {}), ...(args.ink ? CUT_LOOKS.includes(id) ? { inkColor: args.ink } : { shadowColor: args.ink } : {}), ...(args.background ? CUT_LOOKS.includes(id) ? { backgroundColor: args.background } : { highlightColor: args.background } : {}), ...(args.cloth && (ONE_INK_LOOKS.includes(id) || id === 'see-through-halftone' && args.cloth !== 'paper') ? { cloth: args.cloth } : {}), ...lookValues(id, args.settings), ...(id === 'remove-background' ? { backgroundAuto: true } : {}), ...areaPatch };
  let imageFilter = current;
  if (CUT_LOOKS.includes(id)) imageFilter = setCutLook(current, { id, intensity: 100, ...settings });
  else if (args.add && lookStack(current).length) {
    if (lookStack(current).length >= MAX_LOOKS) throw new ArtworkOpError(`An image can have up to ${MAX_LOOKS} effects. Replace or clear one first.`);
    imageFilter = addLook(current, { id, intensity: 100, ...settings });
  } else {
    const withStyle = lookStack(setTopLook(current, id)), at = withStyle.findLastIndex(look => look.id === id);
    const [first, ...layers] = withStyle.map((look, i): ImageLook => i === at ? { ...look, ...settings } : look);
    imageFilter = { ...first, ...(layers.length ? { layers } : {}) };
  }
  return { elements: replace(elements, { ...element, imageFilter }), summary: args.add ? `Added ${id} to the image effects` : `Applied ${id} to the image` };
}

const MAX_VERSIONS = 6;
/** Why a picture cannot be changed by asking, in words the user can act on. */
export function imageEditIssue(element: DesignElement): string | null {
  if (element.locked) return 'Unlock this picture first.';
  if (element.type === 'group' && element.content === 'ink-layers') return 'This picture is split into print colours. Choose Back to one picture first, or recolour an ink.';
  if (element.type !== 'image') return `${describe(element)} is not a picture. Use its own editing tools.`;
  if (element.imageTrace) return 'This picture has been turned into shapes. Edit the shapes instead.';
  return null;
}
/** Swaps in a new picture and keeps the earlier ones. Effects, size, crop and position stay. */
export function setImageVersion(elements: DesignElement[], id: string, version: { content: string; label: string; pixels?: { width: number; height: number } }, clearBackground = false): ArtworkResult {
  const element = find(elements, id), versions = element.imageVersions?.length ? element.imageVersions : [{ content: element.content, label: 'Original', pixels: element.imagePixels }];
  // Keep the original and the newest changes.
  const kept = versions.length >= MAX_VERSIONS ? [versions[0], ...versions.slice(-(MAX_VERSIONS - 2))] : versions;
  const cutout = clearBackground && !element.imageGrade?.cutout ? { imageGrade: { ...element.imageGrade, cutout: { id: 'remove-background' as ImageFilterId, intensity: 100, backgroundAuto: true } } } : {};
  const next: DesignElement = { ...element, ...cutout, content: version.content, imagePixels: version.pixels, imageVersions: [...kept, { ...version, label: version.label.slice(0, 80) }] };
  return { elements: replace(elements, next), selectedId: id, summary: `Changed ${describe(element)}: ${version.label.slice(0, 80)}` };
}

/** Places a raster image (attachment or generated) at its natural aspect ratio. */
export function placeImage(elements: DesignElement[], scene: ArtworkScene, args: { src: string; pixels: { width: number; height: number }; x?: number; y?: number; width?: number; name: string; remove_background?: boolean; side?: 'front' | 'back' }): ArtworkResult {
  const at = centre(scene), width = args.width ?? Math.min(scene.area.width * 0.6, 26 * scene.unitsPerCm), height = width * args.pixels.height / Math.max(1, args.pixels.width);
  const next: DesignElement = {
    id: newId(), type: 'image', content: args.src, layerName: args.name, x: args.x ?? at.x, y: args.y ?? at.y, width, height, rotation: 0, opacity: 100,
    aspectLocked: true, locked: false, printMethod: DEFAULT_PRINT_METHOD, side: onSide(scene, args.side), imagePixels: args.pixels,
    ...(args.remove_background ? { imageFilter: { id: 'remove-background' as ImageFilterId, intensity: 100, backgroundAuto: true } } : {}),
  };
  return { elements: [...elements, next], selectedId: next.id, summary: `Placed image "${args.name}"`, data: { id: next.id, width_cm: round(width / scene.unitsPerCm), raster: true } };
}

/** Holes, abrasion or rips on the garment: the Artwork page's Wear tools, each mark its own editable object. */
export function addDistress(elements: DesignElement[], scene: ArtworkScene, args: { kind: 'holes' | 'abrasion' | 'rips'; marks: { x: number; y: number; size_cm?: number; width?:number;height?:number; rotation?: number }[]; roughness?: number; fray?: number; side?: 'front' | 'back' }): ArtworkResult {
  if (!['holes', 'abrasion', 'rips'].includes(args.kind)) throw new ArtworkOpError('Wear can be holes, abrasion or rips.');
  if (!args.marks?.length) throw new ArtworkOpError('Give at least one position.');
  const base = args.kind === 'rips' ? { width: 120, height: 26 } : args.kind === 'holes' ? { width: 36, height: 30 } : { width: 90, height: 60 };
  const added = args.marks.slice(0, 16).map((mark, index): DesignElement => {
    const scale = mark.size_cm ? mark.size_cm * scene.unitsPerCm / base.width : 1;
    return {
      id: newId(), type: 'distress', content: args.kind, layerName: `${args.kind === 'holes' ? 'Hole' : args.kind === 'rips' ? 'Rip' : 'Abrasion'} ${index + 1}`,
      x: mark.x, y: mark.y, width: round(mark.width??base.width * scale), height: round(mark.height??base.height * scale), rotation: mark.rotation ?? 0,
      color: scene.ink, borderWidth: 0, opacity: 100, locked: false, aspectLocked: false, side: onSide(scene, args.side),
      wearDetail: { roughness: args.roughness ?? 65, fray: args.fray ?? 55, seed: 100 + Math.floor(Math.random() * 900) },
    };
  });
  return { elements: [...elements, ...added], selectedId: added[0].id, summary: `Added ${added.length} ${args.kind === 'holes' ? (added.length === 1 ? 'hole' : 'holes') : args.kind === 'rips' ? (added.length === 1 ? 'rip' : 'rips') : 'abrasion marks'}`, data: { ids: added.map(item => item.id) } };
}

export function deleteObjects(elements: DesignElement[], args: { ids: string[] }): ArtworkResult {
  const ids = new Set(args.ids);
  for (const id of ids) find(elements, id);
  return { elements: elements.filter(element => !ids.has(element.id)), selectedId: null, summary: `Removed ${ids.size} object${ids.size === 1 ? '' : 's'}` };
}

export function clearSide(elements: DesignElement[], scene: ArtworkScene, side: 'front' | 'back'): ArtworkResult {
  const kept = elements.filter(element => scene.sided ? (element.side ?? 'front') !== side : false);
  return { elements: kept, selectedId: null, summary: `Cleared ${elements.length - kept.length} objects from the ${scene.sided ? side : 'canvas'}` };
}

/** Production checks for artwork, from the objects' real sizes. */
export function artworkProductionIssues(elements: DesignElement[], unitsPerCm: number) {
  const issues: { level: 'warning' | 'error' | 'info'; message: string }[] = [];
  for (const element of elements) {
    if (element.hidden) continue;
    if(element.printMethod&&!productionOptions(element).some(option=>option.id===element.printMethod&&option.available))issues.push({level:'error',message:`${element.layerName??element.type}: the saved production method is not available for this object.`});
    if (element.type === 'text') {
      const capMm = (element.fontSize ?? 30) * CAP / unitsPerCm * 10;
      if (capMm < 3) issues.push({ level: 'warning', message: `Text "${element.content.slice(0, 30)}" is ${capMm.toFixed(1)} mm tall: too small for most screen printing (about 3–5 mm minimum) and embroidery (about 5–6 mm).` });
      if (element.textFillMode === 'outline' && (element.borderWidth ?? 0) / unitsPerCm * 10 < 0.5) issues.push({ level: 'warning', message: `The outline on "${element.content.slice(0, 30)}" is thinner than about 0.5 mm and may not print cleanly.` });
    }
    if (element.type === 'shape' && element.borderWidth && !element.shapeFilled && element.borderWidth / unitsPerCm * 10 < 0.5) issues.push({ level: 'warning', message: `A ${element.content} outline is under 0.5 mm and may break up when printed.` });
    if (element.type === 'image') {
      const pixels = element.imagePixels;
      const dpi = pixels ? pixels.width / (element.width / unitsPerCm / 2.54) : undefined;
      if (dpi !== undefined && dpi < 150) issues.push({ level: 'error', message: `Image "${element.layerName ?? 'image'}" is about ${Math.round(dpi)} DPI at its printed size; 300 DPI is recommended (150 is the practical minimum). Make it smaller or supply a larger file.` });
      else if (dpi !== undefined && dpi < 300) issues.push({ level: 'warning', message: `Image "${element.layerName ?? 'image'}" is about ${Math.round(dpi)} DPI at its printed size; 300 DPI is recommended.` });
      if (element.layerName?.startsWith('AI ')) issues.push({ level: 'info', message: `"${element.layerName}" is generated raster artwork. It suits DTG/DTF; for screen print or embroidery it needs tracing and separation first.` });
    }
  }
  const inks = new Set(elements.filter(element => !element.hidden && element.type !== 'image').flatMap(element => [element.color, element.shapeFilled ? element.shapeFillColor : undefined, element.borderWidth ? element.shapeStrokeColor ?? element.borderColor : undefined]).filter((value): value is string => Boolean(value)).map(value => value.toLowerCase()));
  if (inks.size > 6) issues.push({ level: 'info', message: `The artwork uses about ${inks.size} solid colours; screen printing needs one screen per colour, so DTG/DTF or a reduced palette may cost less.` });
  return issues;
}

/** Uses the same appearance validator and fields as the manual Pattern editor. */
export function updatePattern(elements: DesignElement[], scene: ArtworkScene, args: {
  id:string; colours?:string[]; ground?:string; repeat_cm?:number; stripe_cm?:number; rotation?:number;
  scale?:number; keep_collar_plain?:boolean; both_sides?:boolean; opacity?:number;
  sett?:{colour:number;width:number}[]; print_method?:string;
}): ArtworkResult {
  const element=find(elements,args.id);
  if(element.locked)throw new ArtworkOpError('This pattern is locked. Unlock it first.');
  if(element.type!=='pattern')throw new ArtworkOpError('Select a pattern to edit.');
  const patch:Partial<DesignElement>={};
  if(args.colours){patch.patternColors=args.colours;patch.color=args.colours[0];}
  if(args.ground)patch.patternGround=args.ground;
  if(args.rotation!==undefined)patch.patternRotation=args.rotation;
  if(args.scale!==undefined)patch.patternCount=args.scale;
  if(args.opacity!==undefined)patch.opacity=args.opacity;
  if(args.keep_collar_plain!==undefined)patch.patternKeepNeckPlain=args.keep_collar_plain;
  if(args.both_sides!==undefined)patch.patternOneSide=args.both_sides?undefined:true;
  if(args.repeat_cm!==undefined){patch.patternTileCm={width:args.repeat_cm,height:args.repeat_cm};patch.artworkUnitsPerCm=scene.unitsPerCm;patch.patternCount=10;patch.patternReferenceSize=round(args.repeat_cm*scene.unitsPerCm*10);patch.patternScale=100;patch.patternSpacing=0;}
  if(args.stripe_cm!==undefined)patch.patternThickness=round(args.stripe_cm*scene.unitsPerCm);
  if(args.sett){const palette=args.colours??element.patternColors??[element.color];if(args.sett.length<2||args.sett.some(row=>!Number.isInteger(row.colour)||row.colour<0||row.colour>=palette.length))throw new ArtworkOpError('Every sett band must refer to an existing palette colour, with at least two bands.');patch.patternSett={stripes:args.sett.map(row=>({color:row.colour,width:row.width})),mirror:true,twill:true};}
  if(args.print_method){if(!productionOptions(element).some(option=>option.id===args.print_method&&option.available))throw new ArtworkOpError('That method is not offered for this object in the manual print controls.');Object.assign(patch,productionMethodPatch(args.print_method));}
  const next={...element,...patternAppearance(patch),...patch};
  return {elements:elements.map(item=>item.id===element.id?next:item),selectedId:element.id,summary:`Updated pattern "${element.layerName??element.content}"`,data:{id:element.id,repeat_cm:args.repeat_cm,editable:true}};
}

/** The manual garment placement presets; retains the native object's identity. */
export function placeArtwork(elements:DesignElement[],scene:ArtworkScene,args:{id:string;placement?:PlacementId;part?:string;x_fraction?:number;y_fraction?:number;width_fraction?:number;height_fraction?:number;rotation?:number;clip_to_part?:boolean}):ArtworkResult{
 if(!scene.sided)throw new ArtworkOpError('Garment placement presets need a garment.');
 const element=find(elements,args.id);if(element.locked)throw new ArtworkOpError('Unlock this object first.');
 if(args.part){const part=scene.parts?.[args.part];if(!part)throw new ArtworkOpError('Read the current garment artwork view first. This part has no current artwork frame.');const width=args.width_fraction!==undefined?part.width*args.width_fraction:element.width,height=args.height_fraction!==undefined?part.height*args.height_fraction:width*element.height/Math.max(1,element.width);const patch={x:part.x+part.width*(args.x_fraction??.5),y:part.y+part.height*(args.y_fraction??.5),width,height,rotation:args.rotation??element.rotation};const result=transformObjects(elements,{ids:[args.id],...patch});return {...result,elements:result.elements.map(row=>row.id===args.id?{...row,garmentAnchorPart:args.part,garmentClipPart:args.clip_to_part===false?undefined:args.part,garmentAllowEdgeWrap:true}:row),selectedId:args.id,summary:`Placed editable artwork relative to ${args.part}`,data:{id:args.id,part:args.part,...patch}};}
 if(!args.placement)throw new ArtworkOpError('Choose a placement preset or a real garment part.');
 if(!garmentPlacements(scene.side).some(p=>p.id===args.placement))throw new ArtworkOpError('Switch to the matching garment side first.');
 const patch=placeOnGarment(element,args.placement,scene.area,scene.unitsPerCm);
 return {elements:replace(elements,{...element,...patch,garmentAnchorPart:scene.parts?.base?'base':undefined,garmentAllowEdgeWrap:false,garmentClipPart:undefined,side:scene.side}),selectedId:element.id,summary:`Applied the native ${args.placement} placement`,data:{id:element.id,...patch,preset:true}};
}
