import { fitMeasurements } from '../lib/builderMeasurementDefaults';
import { GARMENT_SIZES, type MeasurementValues } from '../lib/measurementGrading';
import type { ImportedGarment, ImportedGarmentView, ImportedPart } from './importedGarment';
import { importedConstructionTypes } from './importedConstructionTypes';
import { importedMeasurementGuides } from './importedGarmentMeasurements';

/*
 * The measurements an uploaded or AI-made product is specified with. One width that hardly changes between
 * designs (a hat opening, a chest, a hip) gives the drawing its scale; the other sizes follow the drawing's own
 * proportions, so a long beanie or a cropped jacket starts from its real shape instead of a T-shirt table.
 */

export type ProductKind = 'beanie' | 'cap' | 'hat' | 'flat' | 'bag' | 'socks' | 'gloves' | 'jumpsuit' | 'briefs' | 'trousers' | 'skirt' | 'dress' | 'top' | 'item';
type Point = [number, number];
type Line = { from: Point; to: Point; /** Where the dimension is drawn when it sits beside the product. */ atX?: number; atY?: number; /** Along a curved edge, longer than the straight line. */ length?: number };
type Lines = Record<string, Line>;
type Row = { id: string; cm: number; min: number; max: number; step: number; /** Stored as the full way round while the line is drawn flat. */ round?: boolean };
export type ProductGuide = { id: string; x1: number; y1: number; x2: number; y2: number; atX?: number; atY?: number };
export type ProductProfile = {
  kind: ProductKind;
  /** Slim, regular, oversized… only means something on clothes for the upper body. */
  hasFit: boolean;
  oneSize: boolean;
  /** The measurement that gives the drawing its scale, and the one that runs down it. */
  widthId: string;
  lengthId: string;
  /** The drawn product's full width compared with the line `widthId` is measured on. */
  widthRatio: number;
  sizes: Record<string, { cm: number; step: number }>;
  guides: Record<ImportedGarmentView, ProductGuide[]>;
};

type Piece = ImportedPart & { outline: Point[] };
type Box = { left: number; right: number; top: number; bottom: number };

const TOPS = /\b(tee|t ?shirt|shirt|overshirt|blouse|polo|hoodie|hoody|sweat ?shirt|sweat|crewneck|sweater|jumper|pullover|cardigan|knitwear|jersey|jacket|coat|overcoat|parka|anorak|windbreaker|bomber|blazer|puffer|gilet|vest|waistcoat|tank|camisole|cami|singlet|bodysuit|corset|bra|bralette|swimsuit|leotard|top|poncho|cape|kimono|robe|fleece|shacket)\b/;
const LEGS = /\b(shorts?|trousers?|pants?|sweat ?pants?|track ?pants?|jeans?|joggers?|leggings?|chinos?|cargos?|culottes?|slacks|capris?|boxers?|trunks)\b/;
const SLEEVELESS = /\b(tank|vest|gilet|waistcoat|camisole|cami|singlet|corset|bra|bralette|swimsuit|tube|halter|bodywarmer|cape|poncho|sleeveless|strapless)\b/;

export function productKind(garment: ImportedGarment): ProductKind {
  const type = garment.manifest.garmentType.toLowerCase().replace(/[_-]/g, ' ');
  const worn = TOPS.test(type) || /\b(dress|gown|skirt)\b/.test(type) || LEGS.test(type);
  const has = (role: string) => garment.parts.some(part => part.structuralRole !== 'source-ink' && words(part).includes(role));
  if (/beanie|balaclava|ski mask|toque|skull ?cap|watch cap|(knit(ted)?|bobble|pom pom) (hat|cap)/.test(type)) return 'beanie';
  if (!worn && /\b(cap|snapback|visor)\b/.test(type)) return 'cap';
  if (!worn && /\b(hat|sunhat|fedora|beret|headwear)\b/.test(type)) return 'hat';
  if (!worn && /\b(scarf|shawl|stole|snood|neck ?warmer|bandana|blanket|throw|towel|flag)\b/.test(type)) return 'flat';
  if (/\b(bag|tote|backpack|rucksack|pouch|purse|wallet|duffle|duffel|holdall|satchel|clutch|handbag)\b/.test(type)) return 'bag';
  if (/\b(socks?|stockings?)\b/.test(type)) return 'socks';
  if (/\b(gloves?|mittens?|mitts?)\b/.test(type)) return 'gloves';
  if (/\b(jumpsuit|overalls?|dungarees|boiler ?suit|romper|playsuit|onesie|coveralls?|salopettes?)\b/.test(type)) return 'jumpsuit';
  if (/\b(briefs?|knickers|panties|thong|underpants|bikini bottoms?)\b/.test(type)) return 'briefs';
  if (/\b(dress|gown|tunic)\b/.test(type) && !/dress (shirt|trousers|pants)/.test(type)) return 'dress';
  if (/\b(skirt|skort|kilt|sarong)\b/.test(type)) return 'skirt';
  // "Track pants with a jacket pocket": the leg words win only when no word for the upper body is there.
  if (LEGS.test(type) && !TOPS.test(type)) return 'trousers';
  if (TOPS.test(type)) return 'top';
  if (has('leg')) return 'trousers';
  if (has('skirt')) return 'skirt';
  return has('sleeve') || has('hood') ? 'top' : 'item';
}

const words = (part: ImportedPart) => [part.semanticType, part.structuralRole, part.name, part.userFacingName].join(' ').toLowerCase().replace(/[_-]/g, ' ');
const LOOSE = new Set(['zip', 'button', 'rivet', 'label', 'decoration', 'drawstring']);
const pieces = (garment: ImportedGarment, view: ImportedGarmentView) => garment.parts.filter((part): part is Piece =>
  part.view === view && part.structuralRole !== 'source-ink' && !LOOSE.has(part.semanticType) && Array.isArray(part.outline) && part.outline.length >= 3 && part.outline.every(point => Number.isFinite(point[0]) && Number.isFinite(point[1])));

function boxOf(parts: Piece[]): Box | undefined {
  if (!parts.length) return;
  const box: Box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  for (const part of parts) for (const [x, y] of part.outline) {
    if (x < box.left) box.left = x; if (x > box.right) box.right = x;
    if (y < box.top) box.top = y; if (y > box.bottom) box.bottom = y;
  }
  return box.right > box.left && box.bottom > box.top ? box : undefined;
}
const wide = (box: Box) => box.right - box.left, tall = (box: Box) => box.bottom - box.top;

/** Where a level line crosses the drawing, left to right. */
function crossings(parts: Piece[], y: number): number[] {
  return parts.flatMap(({ outline }) => outline.flatMap((a, index) => {
    const b = outline[(index + 1) % outline.length];
    return (a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y) ? [a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0])] : [];
  })).sort((a, b) => a - b);
}
function across(parts: Piece[], y: number, atY?: number): Line | undefined {
  const xs = crossings(parts, y);
  return xs.length > 1 && xs.at(-1)! > xs[0] ? { from: [xs[0], y], to: [xs.at(-1)!, y], ...(atY === undefined ? {} : { atY }) } : undefined;
}
const down = (x: number, top: number, bottom: number, atX?: number): Line => ({ from: [x, top], to: [x, bottom], ...(atX === undefined ? {} : { atX }) });
const GAP = .03;

function hatLines(parts: Piece[], brimmed: boolean): Lines {
  // A beanie's "folded brim" is its cuff; only a stiff peak sticking out is a brim there.
  const brims = parts.filter(part => /\b(brim|peak|visor|bill)\b/.test(words(part)) && (brimmed || !['cuff', 'hem'].includes(part.semanticType) && !/\b(cuff|band|fold|folded|ribbed|turn ?up)\b/.test(words(part))));
  const crown = parts.filter(part => !brims.includes(part)), box = boxOf(crown), brim = boxOf(brims), all = boxOf(parts);
  if (!box || !all) return {};
  const lines: Lines = {};
  const set = (id: string, line: Line | undefined) => { if (line) lines[id] = line; };
  set(brimmed ? 'crownWidth' : 'openingWidth', across(crown, box.bottom - tall(box) * .1, brimmed ? undefined : all.bottom + GAP));
  set(brimmed ? 'crownHeight' : 'hatHeight', down((box.left + box.right) / 2, box.top, box.bottom, all.left - GAP));
  if (brim) {
    set('brimWidth', { from: [brim.left, (brim.top + brim.bottom) / 2], to: [brim.right, (brim.top + brim.bottom) / 2], atY: all.bottom + GAP });
    set('brimLength', down((brim.left + brim.right) / 2, brim.top, brim.bottom));
  }
  if (!brimmed) {
    // The turned-up cuff or rib band: a wide piece along the bottom edge.
    const cuff = crown.map(part => ({ part, box: boxOf([part]) })).filter((item): item is { part: Piece; box: Box } => Boolean(item.box))
      .filter(item => /\b(hem|cuff|band|headband|turn ?up|fold|folded|brim)\b/.test(words(item.part)) && wide(item.box) >= wide(box) * .55 && tall(item.box) <= tall(box) * .7 && item.box.bottom >= box.bottom - tall(box) * .12)
      .sort((a, b) => wide(b.box) - wide(a.box))[0];
    if (cuff) {
      // Through the middle of the band: a curved band's outline is taller than the band itself.
      const x = (cuff.box.left + cuff.box.right) / 2, ys = crossings([{ ...cuff.part, outline: cuff.part.outline.map(([px, py]): Point => [py, px]) }], x);
      set('cuffHeight', ys.length > 1 ? down(x, ys[0], ys.at(-1)!, all.right + GAP) : down(cuff.box.right, cuff.box.top, cuff.box.bottom, all.right + GAP));
    }
  }
  return lines;
}

function bagLines(parts: Piece[]): Lines {
  const straps = parts.filter(part => /\b(strap|handle|webbing|sling)\b/.test(words(part))), body = parts.filter(part => !straps.includes(part));
  const box = boxOf(body.length ? body : parts), strap = boxOf(straps);
  if (!box) return {};
  const lines: Lines = { bagHeight: down((box.left + box.right) / 2, box.top, box.bottom, box.left - GAP) };
  const width = across(body.length ? body : parts, box.top + tall(box) * .5, box.bottom + GAP);
  if (width) lines.bagWidth = width;
  if (strap && strap.top < box.top - .01) lines.handleDrop = down((strap.left + strap.right) / 2, strap.top, box.top);
  return lines;
}

function pairLines(parts: Piece[], kind: 'socks' | 'gloves'): Lines {
  // A pair is often drawn side by side: one of them carries the measurements.
  const biggest = [...parts].sort((a, b) => { const one = boxOf([a]), two = boxOf([b]); return (two ? wide(two) * tall(two) : 0) - (one ? wide(one) * tall(one) : 0); })[0];
  if (!biggest) return {};
  const main = boxOf([biggest])!, own = parts.filter(part => { const box = boxOf([part]); return box && (box.left + box.right) / 2 > main.left - .01 && (box.left + box.right) / 2 < main.right + .01; });
  const box = boxOf(own);
  if (!box) return {};
  const lines: Lines = {}, set = (id: string, line: Line | undefined) => { if (line) lines[id] = line; };
  set(kind === 'socks' ? 'sockHeight' : 'gloveLength', down(box.left, box.top, box.bottom, box.left - GAP));
  if (kind === 'socks') {
    set('sockOpening', across(own, box.top + tall(box) * .05, box.top - GAP));
    set('footLength', { from: [box.left, box.bottom], to: [box.right, box.bottom], atY: box.bottom + GAP });
  } else set('palmWidth', across(own, box.top + tall(box) * .55));
  return lines;
}

/** Library line id → the id measurements are saved under in the Builder. */
const SHARED: Record<string, string> = { chest: 'chestWidth', 'body-length': 'halfLength', 'dress-length': 'dressLength', 'shoulder-width': 'shoulderWidth', 'sleeve-length': 'sleeveLength', 'cuff-opening': 'sleeveOpening',
  'neck-opening': 'neckOpening', 'hood-height': 'hoodHeight', waist: 'waist', hip: 'hip', 'front-rise': 'frontRise', 'back-rise': 'backRise', outseam: 'outseam', inseam: 'inseam', 'leg-opening': 'legOpening',
  'waistband-height': 'waistbandHeight', 'skirt-length': 'skirtLength' };

function clothesLines(garment: ImportedGarment, view: ImportedGarmentView, parts: Piece[], kind: ProductKind): Lines {
  const lines: Lines = {};
  for (const guide of importedMeasurementGuides(garment, view)) {
    const id = guide.id === 'hem-width' ? (kind === 'top' ? 'bottomWidth' : 'hemWidth') : SHARED[guide.id];
    if (!id || guide.length <= 0 || guide.points.length < 2) continue;
    const from = guide.points[0], to = guide.points.at(-1)!, straight = /opening|hem-width|sleeve/.test(guide.id);
    lines[id] = { from: [from[0], from[1]], to: [to[0], to[1]], ...(straight ? {} : { length: guide.length }) };
  }
  if (kind === 'top' || kind === 'dress') {
    // Sleeves drawn hanging against the body touch it down to the hem, which puts the chest line far too low.
    const torso = parts.filter(part => ['body', 'panel'].includes(part.semanticType) && !/\b(hood|sleeve|collar|cuff)\b/.test(words(part))), body = boxOf(torso);
    if (body && (!lines.chestWidth || kind === 'top' && lines.chestWidth.from[1] > body.top + tall(body) * .5 || lines.chestWidth.from[1] > body.bottom)) {
      const line = across(torso, body.top + tall(body) * .42);
      if (line) lines.chestWidth = line;
    }
  }
  const chest = lines.chestWidth, shoulder = lines.shoulderWidth;
  if (chest && shoulder && chest.to[1] > shoulder.from[1] + .02) lines.armhole = { from: shoulder.from[0] < shoulder.to[0] ? shoulder.from : shoulder.to, to: chest.from };
  if (lines.inseam) {
    const [crotchX, crotchY] = lines.inseam.from, hemY = lines.inseam.to[1], centre = (lines.hip ? (lines.hip.from[0] + lines.hip.to[0]) / 2 : crotchX);
    const leg = (y: number): Line | undefined => { const xs = crossings(parts, y).filter(x => x <= Math.max(crotchX, centre) + .004); return xs.length > 1 ? { from: [xs[0], y], to: [xs.at(-1)!, y] } : undefined; };
    const thigh = leg(crotchY + (hemY - crotchY) * .04), knee = leg((crotchY + hemY) / 2);
    if (thigh) lines.thigh = thigh;
    if (knee) lines.knee = knee;
  }
  if (kind === 'jumpsuit') { const box = boxOf(parts); if (box) lines.totalLength = down((box.left + box.right) / 2, box.top, box.bottom, box.left - GAP); }
  if (kind === 'top') {
    const collar = boxOf(parts.filter(part => part.semanticType === 'collar'));
    if (collar) lines.collarHeight = down((collar.left + collar.right) / 2, collar.top, collar.bottom, collar.right + GAP);
    const hood = boxOf(parts.filter(part => part.semanticType === 'hood'));
    if (hood && lines.hoodHeight) lines.hoodHeight = { ...lines.hoodHeight, atX: hood.right + GAP };
  }
  return lines;
}

function linesFor(garment: ImportedGarment, view: ImportedGarmentView, kind: ProductKind): Lines {
  const parts = pieces(garment, view), box = boxOf(parts);
  if (!box) return {};
  let lines: Lines;
  if (kind === 'beanie') lines = hatLines(parts, false);
  else if (kind === 'cap' || kind === 'hat') lines = hatLines(parts, true);
  else if (kind === 'bag') lines = bagLines(parts);
  else if (kind === 'socks' || kind === 'gloves') lines = pairLines(parts, kind);
  else if (kind === 'flat' || kind === 'item') {
    lines = { itemLength: down((box.left + box.right) / 2, box.top, box.bottom, box.left - GAP) };
    lines.itemWidth = across(parts, (box.top + box.bottom) / 2, box.bottom + GAP) ?? { from: [box.left, box.bottom], to: [box.right, box.bottom], atY: box.bottom + GAP };
  } else lines = clothesLines(garment, view, parts, kind);
  // The longest zip that runs down or across the product; pocket zips are shorter.
  const zips = garment.parts.filter((part): part is Piece => part.view === view && part.semanticType === 'zip' && Array.isArray(part.outline) && part.outline.length >= 3 && !/\bpocket\b/.test(words(part)))
    .map(part => boxOf([part])).filter((item): item is Box => Boolean(item)).sort((a, b) => Math.hypot(wide(b), tall(b)) - Math.hypot(wide(a), tall(a)));
  const zip = zips[0];
  if (zip && Math.max(wide(zip), tall(zip)) > tall(box) * .3) {
    // End to end, so a slanted or opened zip is measured along itself and not beside it.
    const upright = tall(zip) >= wide(zip), outline = garment.parts.filter((part): part is Piece => part.view === view && part.semanticType === 'zip' && Array.isArray(part.outline)).find(part => { const own = boxOf([part]); return own && own.left === zip.left && own.top === zip.top && own.right === zip.right; })!.outline;
    const topmost = outline.reduce((a, b) => b[1] < a[1] ? b : a), lowest = outline.reduce((a, b) => b[1] > a[1] ? b : a);
    lines.zipLength = upright ? wide(zip) > tall(zip) * .25 ? { from: topmost, to: lowest } : down((zip.left + zip.right) / 2, zip.top, zip.bottom) : { from: [zip.left, (zip.top + zip.bottom) / 2], to: [zip.right, (zip.top + zip.bottom) / 2] };
  }
  return lines;
}

const row = (id: string, cm: number, min: number, max: number, step = 0, round = false): Row => ({ id, cm, min, max, step, ...(round ? { round } : {}) });

/** What each product is measured by: the scale-giving width first, then typical sizes used when the drawing cannot say. */
function rowsFor(garment: ImportedGarment, kind: ProductKind, front: Lines, back: Lines): Row[] {
  const type = garment.manifest.garmentType.toLowerCase().replace(/[_-]/g, ' '), has = (id: string) => Boolean(front[id] ?? back[id]);
  const when = (id: string, value: Row) => has(id) ? [value] : [];
  const zip = when('zipLength', row('zipLength', 20, 5, 110, kind === 'top' ? 1.5 : 0));
  if (kind === 'beanie') {
    const mask = /balaclava|ski mask/.test(type);
    return [row('openingWidth', mask ? 24 : 21, 16, 30), row('hatHeight', mask ? 36 : 22, 12, 60), ...when('cuffHeight', row('cuffHeight', 6, 1, 20)),
      ...when('brimLength', row('brimLength', 6, 2, 12)), ...when('brimWidth', row('brimWidth', 18, 10, 30)), ...zip];
  }
  if (kind === 'cap') return [row('crownWidth', 18, 14, 24), row('crownHeight', 12, 7, 20), row('brimLength', 7, 3, 12), ...when('brimWidth', row('brimWidth', 18, 10, 26)), row('headCircumference', 58, 50, 66), ...zip];
  if (kind === 'hat') return [row('crownWidth', 19, 14, 26), row('crownHeight', 10, 5, 22), ...(/beret/.test(type) ? [] : [row('brimLength', 6, 2, 18)]), ...when('brimWidth', row('brimWidth', 32, 18, 60)), row('headCircumference', 58, 50, 66), ...zip];
  if (kind === 'flat') {
    const [width, length] = /bandana/.test(type) ? [55, 55] : /blanket|throw/.test(type) ? [130, 170] : /towel/.test(type) ? [70, 140] : /flag/.test(type) ? [150, 90] : /snood|warmer/.test(type) ? [25, 30] : [30, 180];
    return [row('itemWidth', width, width * .5, width * 2), row('itemLength', length, length * .6, length * 1.5)];
  }
  if (kind === 'bag') {
    const width = /backpack|rucksack/.test(type) ? 30 : /pouch|clutch|purse/.test(type) ? 22 : /wallet/.test(type) ? 11 : /duff|holdall/.test(type) ? 50 : /cross ?body|sling|belt|bum/.test(type) ? 24 : 38;
    return [row('bagWidth', width, width * .5, width * 2), row('bagHeight', width * 1.05, 6, 90), ...(/tote|pouch|clutch|wallet/.test(type) ? [] : [row('bagDepth', Math.round(width * .4), 2, 40)]), ...when('handleDrop', row('handleDrop', 28, 4, 75)), ...zip];
  }
  if (kind === 'socks') return [row('sockOpening', 8.5, 6, 12, .3), row('sockHeight', 24, 5, 75, .7), row('footLength', 23, 16, 32, 1.5)];
  if (kind === 'gloves') return [row('gloveLength', 24, 15, 45, .8), row('palmWidth', 10, 7, 14, .5)];
  if (kind === 'briefs') return [row('waist', 34, 26, 44, 2.5), row('hip', 44, 34, 56, 2.5), row('frontRise', 22, 10, 32, .7), row('legOpening', 46, 34, 60, 1.5, true)];
  if (kind === 'skirt') return [row('waist', 36, 28, 48, 2.5), row('hip', 49, 34, 90, 2.5), row('skirtLength', 55, 25, 115, 1), row('hemWidth', 60, 34, 180, 2.5), ...when('waistbandHeight', row('waistbandHeight', 4, 1.5, 12)), ...zip];
  if (kind === 'trousers' || kind === 'jumpsuit') {
    const short = /\b(shorts?|boxers?|trunks|romper|playsuit)\b/.test(type), one = kind === 'jumpsuit';
    return [row('hip', one ? 56 : 53, 42, 70, 2.5), ...(one ? [row('chestWidth', 54, 42, 72, 2.5), row('totalLength', short ? 95 : 152, 70, 175, 2)] : []), row('waist', one ? 46 : 37, 28, 60, 2.5),
      ...(one ? [] : [row('frontRise', 29, 18, 42, .7), row('backRise', 37, 24, 50, .7)]), row('thigh', short ? 33 : 31, 20, 50, 1.2), ...(short ? [] : [row('knee', 46, 26, 90, 1.5, true)]),
      row('legOpening', short ? 60 : 38, 18, 110, 1, true), row('inseam', short ? 18 : 76, 5, 95, 1), ...(one ? [] : [row('outseam', short ? 46 : 104, 25, 125, 1.5)]),
      ...(one && has('sleeveLength') ? [row('sleeveLength', 60, 10, 75, 1)] : []), ...when('waistbandHeight', row('waistbandHeight', 4, 1.5, 12)), ...zip];
  }
  if (kind === 'item') return [row('itemWidth', 40, 10, 200), row('itemLength', 40, 1, 400), ...zip];

  const types = importedConstructionTypes(garment), roles = new Set<string>(garment.parts.map(part => part.semanticType));
  // A drawing read as one flat piece has sleeves we could not separate; a separated body without any is sleeveless.
  const sleeves = roles.has('sleeve') || types.sleeve !== 'Sleeveless' && !SLEEVELESS.test(type) && !(kind === 'dress' && roles.has('body'));
  const long = types.sleeveLength ? types.sleeveLength === 'Long' : !/\b(tee|t ?shirt|polo)\b/.test(type);
  const sleeve = sleeves ? [row('sleeveLength', long ? 62 : 24, 8, 74, 1), row('sleeveOpening', long ? 10 : 18, 6, 40, .5)] : [];
  const hood = roles.has('hood') || !roles.has('collar') && /^Hood/.test(types.neck ?? '');
  const shoulder = /strapless|bandeau|\bslip\b/.test(type) ? [] : [row('shoulderWidth', kind === 'dress' ? 38 : 42, 24, 80, 1.5)];
  if (kind === 'dress') return [row('chestWidth', 47, 38, 70, 2.5), row('waist', 40, 30, 90, 2.5), row('hip', 51, 38, 110, 2.5), row('dressLength', 100, 60, 165, 1.5), ...shoulder, ...sleeve, row('neckOpening', 20, 12, 38, .5), row('hemWidth', 62, 38, 190, 2.5), ...zip];
  const coat = /\b(coat|overcoat|parka|robe|kimono)\b/.test(type), openNeck = !hood && !roles.has('collar') && !/collar|Funnel|Mock/.test(types.neck ?? '');
  return [row('chestWidth', 53, 38, 90, 2.5), row('halfLength', coat ? 98 : 69, /\bbra|bralette\b/.test(type) ? 14 : 34, coat ? 140 : 105, 2), ...shoulder, ...sleeve, row('bottomWidth', 48, 28, 110, 2.5),
    row('neckOpening', 18.5, 12, 28, .4), ...(openNeck ? [row('neckDrop', 8, 1, 30, .3)] : []), row('armhole', 25, 14, 48, 1.3), ...(hood ? [row('hoodHeight', 35, 24, 50, .5)] : []),
    ...when('collarHeight', row('collarHeight', 7, 2, 14)), ...zip];
}

const lineLength = (line: Line) => line.length ?? Math.hypot(line.to[0] - line.from[0], line.to[1] - line.from[1]);
const half = (value: number) => Math.max(.5, Math.round(value * 2) / 2);
/** How long a piece is drawn is a convention for these (a folded scarf, a foreshortened peak), so typical sizes are kept. */
const NOT_FROM_DRAWING = new Set(['headCircumference', 'bagDepth', 'neckDrop']);

/**
 * A drawing with strong knit or panel lines splits one part into many pieces, and its saved outline then follows
 * only one of them: a beanie's "crown" can be a single rib. The part's own paths still hold the whole shape.
 */
function wholeParts(garment: ImportedGarment, kind: ProductKind): ImportedGarment {
  const clothes = !['beanie', 'cap', 'hat', 'flat', 'bag', 'item'].includes(kind), legs = kind === 'trousers' || kind === 'jumpsuit';
  let changed = false;
  const parts = garment.parts.map(part => {
    if (part.structuralRole === 'source-ink' || LOOSE.has(part.semanticType) || !Array.isArray(part.outline) || part.outline.length < 3 || part.bounds?.length !== 4) return part;
    // A pair of cuffs or sleeves saved together is two shapes, not one split shape.
    if (clothes && ['sleeve', 'cuff', 'pocket'].includes(part.semanticType)) return part;
    const drawn = boxOf([part as Piece]), [left, top, right, bottom] = part.bounds;
    if (!drawn || !(right > left && bottom > top) || wide(drawn) * tall(drawn) >= (right - left) * (bottom - top) * .85) return part;
    let outline: Point[] | undefined;
    if (legs && part.semanticType === 'body') {
      // Joining across would fill the space between the legs; the drawing's own silhouette keeps it.
      const ink = garment.parts.find(item => item.view === part.view && item.structuralRole === 'source-ink')?.outline;
      if (Array.isArray(ink) && ink.length >= 3) outline = ink as Point[];
    } else {
      const pieces = [...(part.svg ?? '').matchAll(/\sd="([^"]+)"/g)].flatMap(match => match[1].split(/(?=M)/)).filter(path => !/[a-zC-KN-Y]/.test(path))
        .map(path => ({ outline: [...path.matchAll(/(-?[\d.]+)[ ,]+(-?[\d.]+)/g)].map(([, x, y]): Point => [Number(x) / 2048, Number(y) / 2048]) }) as Piece).filter(piece => piece.outline.length >= 3);
      const rows = Array.from({ length: 65 }, (_, index) => {
        const y = top + (bottom - top) * index / 64, xs = crossings(pieces, Math.min(bottom - .001, Math.max(top + .001, y)));
        return xs.length > 1 ? { y, left: xs[0], right: xs.at(-1)! } : undefined;
      }).filter(row => row !== undefined);
      if (rows.length > 8) outline = [...rows.map((row): Point => [row.right, row.y]), ...rows.reverse().map((row): Point => [row.left, row.y])];
    }
    if (!outline) return part;
    changed = true;
    return { ...part, outline };
  });
  return changed ? { ...garment, parts } : garment;
}

function buildProfile(source: ImportedGarment): ProductProfile {
  const kind = productKind(source), garment = wholeParts(source, kind), front = linesFor(garment, 'front', kind), back = linesFor(garment, 'back', kind), rows = rowsFor(garment, kind, front, back), anchor = rows[0];
  const scale = (lines: Lines) => lines[anchor.id] ? anchor.cm / lineLength(lines[anchor.id]) : undefined, scales = { front: scale(front), back: scale(back) };
  const type = garment.manifest.garmentType.toLowerCase(), scarf = kind === 'flat' && !/bandana|blanket|throw|towel|flag|snood|warmer/.test(type);
  // Flat drawings stretch clothes: anything read as bigger than usual on a top is met halfway.
  const settle = (item: Row, value: number) => kind === 'top' && item.id !== 'bottomWidth' && value > item.cm ? Math.sqrt(value * item.cm) : value;
  const drawn = (item: Row): number | undefined => {
    if (NOT_FROM_DRAWING.has(item.id) || (kind === 'cap' && item.id === 'brimLength')) return;
    for (const side of ['front', 'back'] as const) {
      const line = (side === 'front' ? front : back)[item.id], per = scales[side];
      if (line && per) return settle(item, lineLength(line) * per * (item.round ? 2 : 1));
    }
  };
  const sizes: ProductProfile['sizes'] = {}, misread = new Set<string>();
  for (const item of rows) {
    const value = item === anchor ? item.cm : drawn(item);
    // Slightly beyond what is made settles on the limit; far beyond means the line was misread.
    const usable = value !== undefined && value >= item.min * .7 && value <= item.max * 1.3 && !(scarf && item.id === 'itemLength' && value < 110);
    if (value !== undefined && !usable) misread.add(item.id);
    sizes[item.id] = { cm: half(usable ? Math.min(item.max, Math.max(item.min, value!)) : item.cm), step: item.step };
  }
  // A zip keeps its share of the length it runs along.
  const along = front.zipLength && front.halfLength ? front : back;
  if (sizes.zipLength && sizes.halfLength && along.zipLength && along.halfLength) sizes.zipLength.cm = half(sizes.halfLength.cm * lineLength(along.zipLength) / lineLength(along.halfLength));
  if (sizes.backRise && !back.backRise) sizes.backRise.cm = half(sizes.frontRise.cm + 7);
  // A line that was clearly misread would point at the wrong place, so only its number is shown.
  const guides = (lines: Lines): ProductGuide[] => rows.filter(item => !misread.has(item.id) && lines[item.id]).map(item => {
    const line = lines[item.id];
    return { id: item.id, x1: line.from[0] * 1000, y1: line.from[1] * 1000, x2: line.to[0] * 1000, y2: line.to[1] * 1000,
      ...(line.atX === undefined ? {} : { atX: line.atX * 1000 }), ...(line.atY === undefined ? {} : { atY: line.atY * 1000 }) };
  });
  const lengthId = ({ beanie: 'hatHeight', cap: 'crownHeight', hat: 'crownHeight', bag: 'bagHeight', flat: 'itemLength', item: 'itemLength', socks: 'sockHeight', gloves: 'gloveLength', trousers: 'outseam', briefs: 'frontRise', jumpsuit: 'totalLength', skirt: 'skirtLength', dress: 'dressLength', top: 'halfLength' } as const)[kind];
  const view = front[anchor.id] ? 'front' : 'back', line = (view === 'front' ? front : back)[anchor.id], body = boxOf(pieces(garment, view));
  const clothes = kind === 'top' || kind === 'dress' || kind === 'jumpsuit';
  return { kind, hasFit: kind === 'top', oneSize: ['beanie', 'cap', 'hat', 'flat', 'bag', 'item'].includes(kind), widthId: anchor.id, lengthId,
    widthRatio: !clothes && line && body && anchor.id !== 'gloveLength' && anchor.id !== 'sockOpening' ? Math.max(1, Math.min(3, wide(body) / lineLength(line))) : 1, sizes, guides: { front: guides(front), back: guides(back) } };
}

/** The cuts an uploaded top can have; "relaxed" is one the drawing reader often picks. */
export const PRODUCT_FITS = [{ id: 'slim', name: 'Slim' }, { id: 'regular', name: 'Regular' }, { id: 'relaxed', name: 'Relaxed' }, { id: 'boxy', name: 'Boxy' }, { id: 'oversized', name: 'Oversized' }] as const;

/** Recolouring or renaming makes a new garment object; the shape decides whether anything has to be measured again. */
const recent: { type: string; types: unknown; outlines: unknown[]; profile: ProductProfile }[] = [];
const cache = new WeakMap<ImportedGarment, ProductProfile>();
export function productProfile(garment: ImportedGarment): ProductProfile;
export function productProfile(garment: ImportedGarment | null | undefined): ProductProfile | undefined;
export function productProfile(garment: ImportedGarment | null | undefined): ProductProfile | undefined {
  if (!garment?.parts?.length || !garment.manifest?.garmentType) return;
  const known = cache.get(garment);
  if (known) return known;
  const outlines = garment.parts.map(part => part.outline), type = garment.manifest.garmentType, types = garment.constructionTypes;
  const same = recent.find(item => item.type === type && item.types === types && item.outlines.length === outlines.length && item.outlines.every((outline, index) => outline === outlines[index]));
  const profile = same?.profile ?? buildProfile(garment);
  if (!same) { recent.unshift({ type, types, outlines, profile }); recent.length = Math.min(recent.length, 6); }
  cache.set(garment, profile);
  return profile;
}

/** Starting sizes in centimetres. Upper-body clothes follow the chosen fit and grow by that fit's own steps. */
export function productMeasurementPresets(garment: ImportedGarment, fit = 'regular'): MeasurementValues {
  const profile = productProfile(garment);
  if (!profile) return fitMeasurements[fit] ?? fitMeasurements.regular;
  const table = profile.hasFit ? fitMeasurements[fit === 'custom' ? 'regular' : fit] ?? fitMeasurements.regular : undefined;
  return Object.fromEntries(Object.entries(profile.sizes).map(([id, { cm, step }]) => {
    const own = table?.[id], fitted = own ? cm + Number(own.m) - Number(fitMeasurements.regular[id].m) : cm;
    return [id, Object.fromEntries(GARMENT_SIZES.map((size, index) => [size, String(Math.max(.5, Math.round((fitted + (own ? Number(own[size]) - Number(own.m) : (index - 2) * step)) * 10) / 10))]))];
  }));
}

type SizedState = { importedGarment?: ImportedGarment | null; measurements?: MeasurementValues; fit?: string };
/** How wide the drawn product really is, so labels, details and artwork on it are shown to scale. */
export function productWidthCm(state: SizedState, size = 'm'): number | undefined {
  const profile = productProfile(state.importedGarment);
  if (!profile) return;
  const value = Number(state.measurements?.[profile.widthId]?.[size] ?? productMeasurementPresets(state.importedGarment!, state.fit || 'regular')[profile.widthId]?.[size]);
  return value > 0 ? value * profile.widthRatio : undefined;
}
