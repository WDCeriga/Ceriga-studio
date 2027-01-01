import polygonClipping from 'polygon-clipping';
import { constructionColor } from '../lib/tshirtSvgUtils';
import { createOpening, openingPolygonPath, setOpeningEndpoint } from './garmentOpenings';
import { createGarmentDetail, detailSvg, GARMENT_DETAIL_OPTIONS, type DetailBounds, type GarmentDetail } from './garmentDetails';

/**
 * A row of buttons that opens the garment. The fabric is cut by the same opening a zip uses; this file says how far the
 * two edges fall apart for the buttons that are undone, and draws the placket, buttonholes and buttons over the cut.
 */
export type PlacketStyle = 'classic' | 'clean' | 'hidden' | 'ribbed' | 'piped';
export type PlacketEnd = 'square' | 'point' | 'box';
/** The four ways a front opens. The last two have no buttons: a placket left loose, or a plain faced slit. */
export type ButtonRowLength = 'henley' | 'full' | 'placket' | 'split';
export interface ButtonRow {
  version: 1;
  placket: PlacketStyle;
  end: PlacketEnd;
  hole: 'vertical' | 'horizontal';
  /** Which side lies on top, as seen on screen. */
  over: 'left' | 'right';
  /** None at all makes an open placket. */
  count: number;
  size: number;
  /** Follows the garment until a colour is picked. */
  colour?: string;
  piping?: string;
  undone: number[];
  /** How far the first button sits below the neckband, in placket widths. */
  first?: number;
  /** Where the AI drew each button, down the row. Used while the row still has that many. */
  stops?: number[];
  /** How wide the body is drawn, so the tech pack can give real sizes. */
  span?: number;
  /** How deep the neckband is at the front. The placket starts under it. */
  band?: number;
  /** Sits under a polo collar, which only parts as far as its own points. */
  collar?: boolean;
  /** The polo collar's size against the T-shirt's, when smaller. */
  collarSize?: number;
  /** Only while the fabric is moving; never saved. */
  motion?: { from: number[]; at: number };
}
export const PLACKETS: { value: PlacketStyle; label: string }[] = [
  { value: 'classic', label: 'Classic' }, { value: 'clean', label: 'Clean' }, { value: 'hidden', label: 'Hidden' },
  { value: 'ribbed', label: 'Ribbed' }, { value: 'piped', label: 'Piped' },
];
export const PLACKET_ENDS: { value: PlacketEnd; label: string }[] = [
  { value: 'square', label: 'Square' }, { value: 'point', label: 'Pointed' }, { value: 'box', label: 'Boxed' },
];
export const BUTTON_COLOUR = '#F2EEE3';
export const PLACKET_WIDTH = { min: 28, max: 78 };
export const BUTTON_SIZE = { min: .5, max: 1.35 };

const all = (count: number) => Array.from({ length: count }, (_, index) => index);
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** Buttons can only open the front of a top. Anywhere else they are decoration. */
export const canOpenWithButtons = (bounds: DetailBounds | undefined, view = 'front') =>
  Boolean(bounds && view === 'front' && !bounds.trousers && (bounds.tshirtFront || bounds.hoodZipY !== undefined) && bounds.openingGeometry?.fabric.length);

export const isFullRow = (detail: GarmentDetail) => detail.opening?.attachment === 'full-front';
export const rowLength = (detail: GarmentDetail) => detail.opening ? Math.hypot(detail.opening.end.x - detail.opening.start.x, detail.opening.end.y - detail.opening.start.y) : 0;
/** Rows without buttons open and close as one piece. */
export const isBare = (detail: GarmentDetail) => detail.buttonRow?.count === 0;
export const isSplit = (detail: GarmentDetail) => isBare(detail) && detail.buttonRow!.placket === 'clean' && !isFullRow(detail);
export const openingKind = (detail: GarmentDetail): ButtonRowLength => isFullRow(detail) ? 'full' : isSplit(detail) ? 'split' : isBare(detail) ? 'placket' : 'henley';
/** The two sides of a split neck meet edge to edge; plackets lie one over the other. */
const seat = (detail: GarmentDetail) => isSplit(detail) ? detail.opening!.width / 2 : 0;
/** The stitched-down base of the placket. The front never opens below it. */
const baseDepth = (detail: GarmentDetail) => isFullRow(detail) ? 0 : detail.opening!.width * (isSplit(detail) ? .5 : detail.buttonRow!.end === 'box' ? .95 : .62);
export const maxButtons = (detail: GarmentDetail) => Math.max(1, Math.min(12, Math.floor((rowLength(detail) - (detail.buttonRow?.band ?? 0) - (detail.opening?.width ?? 50) * .8) / ((detail.opening?.width ?? 50) * .85))));

const FIRST_BUTTON = .56;
const lastStop = (detail: GarmentDetail) => rowLength(detail) - detail.opening!.width * (isFullRow(detail) ? 1.35 : .8) - baseDepth(detail);
/** The first button can move from right under the neckband down to where the buttons would crowd. */
export function firstButtonRange(detail: GarmentDetail) {
  const width = detail.opening!.width, min = (detail.buttonRow!.band ?? 0) + width * FIRST_BUTTON, count = clamp(Math.round(detail.buttonRow!.count), 1, maxButtons(detail));
  return { min, max: Math.max(min, lastStop(detail) - (count - 1) * width * .85) };
}
export const setFirstButton = (detail: GarmentDetail, at: number): GarmentDetail => {
  const range = firstButtonRange(detail);
  return { ...detail, buttonRow: { ...detail.buttonRow!, stops: undefined, first: (clamp(at, range.min, range.max) - (detail.buttonRow!.band ?? 0)) / detail.opening!.width } };
};
/** Where each button sits, measured down the row. */
export function buttonStops(detail: GarmentDetail): number[] {
  const row = detail.buttonRow, width = detail.opening?.width ?? 0, length = rowLength(detail);
  if (!row || !length) return [];
  if (row.stops?.length === row.count && row.stops.at(-1)! < length) return row.stops;
  const count = clamp(Math.round(row.count), 1, maxButtons(detail)), range = firstButtonRange(detail);
  const first = clamp((row.band ?? 0) + (row.first ?? FIRST_BUTTON) * width, range.min, range.max), last = Math.max(first, lastStop(detail));
  return count === 1 ? [first] : all(count).map(index => first + (last - first) * index / (count - 1));
}

/** Half the space between a polo collar's points. */
const COLLAR_POINT = 70;
/** A sweatshirt's polo collar is drawn smaller than the T-shirt's these sizes were measured on. */
export function collarSize(bounds: DetailBounds): number | undefined {
  if (!bounds.polo || bounds.imported) return undefined;
  const xs = (bounds.openingGeometry?.panels.find(panel => panel.id === 'neck')?.polygons ?? []).flat(2).map(point => point[0]);
  const size = xs.length ? (xs.reduce((a, b) => Math.max(a, b)) - xs.reduce((a, b) => Math.min(a, b))) / 473 : 1;
  return size < .9 ? Math.max(.6, Math.round(size * 100) / 100) : undefined;
}
function gapeWith(detail: GarmentDetail, undone: number[]) {
  const stops = buttonStops(detail), length = rowLength(detail), full = isFullRow(detail), open = new Set(undone.filter(index => index < stops.length)), base = seat(detail), foot = length - baseDepth(detail);
  const fastened = stops.flatMap((at, index) => open.has(index) ? [] : [{ at, index }]);
  // The collar stays whole: the neck never opens wider than the gap between its points.
  const room = detail.buttonRow!.collar ? COLLAR_POINT * (detail.buttonRow!.collarSize ?? 1) + detail.opening!.width / 2 - base : Infinity;
  return (y: number) => {
    const u = clamp(y, 0, length);
    if (!open.size) return base;
    if (full && !fastened.length) return Math.min(length * .062, room) + length * .06 * u / length;
    const first = fastened[0], bottom = fastened.at(-1);
    const topEnd = first?.at ?? foot;
    // Fabric hangs almost straight from the neck, then curves in to where it is held.
    if (u <= topEnd) return first?.index === 0 ? 0 : base + Math.min(topEnd * .21, length * (full ? .062 : .21), room) * (1 - .4 * u / topEnd - .6 * Math.pow(u / topEnd, 2.4));
    if (!first) return base;
    if (u >= bottom!.at) {
      if (!full || bottom!.index === stops.length - 1) {
        if (!open.has(stops.length - 1)) return 0;
        const span = foot - bottom!.at;
        return u >= foot ? 0 : Math.min(span * .16, detail.opening!.width * .8) * Math.sin(Math.PI * (u - bottom!.at) / span);
      }
      const span = length - bottom!.at;
      return Math.min(span * .26, length * .14) * Math.pow((u - bottom!.at) / span, 1.12);
    }
    const next = fastened.findIndex(item => item.at >= u), a = fastened[next - 1], b = fastened[next];
    if (b.index - a.index < 2) return 0;
    return Math.min((b.at - a.at) * .17, length * .11) * Math.sin(Math.PI * (u - a.at) / (b.at - a.at));
  };
}
/** How far each front edge has moved from its closed place, down the row. */
export function buttonGape(detail: GarmentDetail): (y: number) => number {
  const row = detail.buttonRow!, to = gapeWith(detail, row.undone);
  if (!row.motion) return to;
  const from = gapeWith(detail, row.motion.from), at = row.motion.at;
  return y => from(y) + (to(y) - from(y)) * at;
}
/** The bare gap between the two plackets, in the terms the fabric cut uses. */
export function buttonGapProfile(detail: GarmentDetail, width: number, height: number) {
  const gape = buttonGape(detail), scale = rowLength(detail) ? height / rowLength(detail) : 1;
  const halfGap = (y: number, _side = 1) => Math.max(isSplit(detail) ? 1 : width * .025, gape(y / scale) * scale - width / 2);
  const stations = Array.from({ length: 65 }, (_, index) => height * index / 64);
  const open = buttonOpenAmount(detail);
  return { amount: open, tip: height, bottomTip: height, halfGap, stations, stationsFor: (_side: number) => stations };
}
/** Half the space at the neck a hood or collar opens into: the placket's hanging edges, or its full width while done up. */
export const buttonMouth = (detail: GarmentDetail) => {
  const width = detail.opening!.width, gape = buttonGape(detail)(0);
  return Math.max(gape - width / 2, (width - gape) / 2);
};
/** Nothing undone at the neck, so the neckband lies closed across the front. */
export const neckShut = (detail: GarmentDetail) => buttonGape(detail)(0) <= seat(detail) + .01;
export const buttonOpenAmount = (detail: GarmentDetail) => {
  const count = buttonStops(detail).length;
  return count ? detail.buttonRow!.undone.filter(index => index < count).length / count : 0;
};
/** The widest the neck falls open, so the collar is cut as high as the edges travel. */
export function buttonNeckRise(detail: GarmentDetail, bounds: DetailBounds) {
  const opening = detail.opening!, reach = buttonGape(detail)(0) + opening.width / 2, top = neckEdge(bounds, opening.start.y);
  return Math.max(2, ...[-1, -.6, 0, .6, 1].map(at => opening.start.y - top(opening.start.x + at * reach) + 6));
}

/** The lower half of each polo collar leaf, straight from its point along its bottom edge. The traced leaf also carries old placket tails, so only its clean outer part is measured. */
function collarLeaves(bounds: DetailBounds, cx: number, y: number): [number, number][][][] {
  const leaf = (bounds.openingGeometry?.panels.find(panel => panel.id === 'neck')?.polygons ?? []) as number[][][][], k = collarSize(bounds) ?? 1, inner = (COLLAR_POINT - 2) * k, outer = 190 * k;
  return [-1, 1].map(way => {
    const near = crossings(leaf, cx + way * 115 * k).at(-1), far = crossings(leaf, cx + way * 165 * k).at(-1);
    const slope = near !== undefined && far !== undefined && far > near && far - near < 60 * k ? (far - near) / (50 * k) : .53;
    const at = near !== undefined && Math.abs(near - y - 8) < 40 ? near : y + 7, edge = (x: number) => at + (x - 115 * k) * slope;
    return [[[inner, edge(inner)], [outer, edge(outer)], [outer, y - 200], [inner, y - 200], [inner, edge(inner)]].map(([x, py]) => [cx + way * x, py] as [number, number])];
  });
}
/** The inner points of a polo collar, where its two leaves come nearest each other above the placket. */
export function collarPoints(bounds: DetailBounds, cx: number, y: number) {
  const leaf = (bounds.openingGeometry?.panels.find(panel => panel.id === 'neck')?.polygons ?? []) as number[][][][];
  const k = collarSize(bounds) ?? 1;
  // Down the leaf's inner edge until it turns to run along the stand.
  return [-1, 1].map(way => {
    const edge = (out: number) => crossings(leaf, cx + way * out + .01).find(at => at > y - 95 * k);
    for (let out = 105 * k; out > 45 * k; out -= 3) { const here = edge(out), next = edge(out - 3); if (here === undefined || next === undefined) return undefined; if (next - here < 1.6 && here > y - 40 * k) return [cx + way * out, here]; }
    return undefined;
  });
}
/** The bottom edge of each collar leaf from its point outwards. Taking the old placket away also takes some of this line, so it is drawn again. */
export function collarLeafEdge(bounds: DetailBounds, cx: number, y: number) {
  const leaf = (bounds.openingGeometry?.panels.find(panel => panel.id === 'neck')?.polygons ?? []) as number[][][][], points = collarPoints(bounds, cx, y), k = collarSize(bounds) ?? 1;
  const n = (value: number) => +value.toFixed(2);
  return [-1, 1].map((way, i) => {
    const point = points[i]; if (!point) return '';
    const from = Math.max(Math.abs(point[0] - cx) + 12 * k, 122 * k), rest = Array.from({ length: 13 }, (_, step) => from + step * 5 * k).map(out => [cx + way * out, crossings(leaf, cx + way * out).at(-1)] as const);
    if (rest.some(([, at], step) => at === undefined || at < point[1] || step > 0 && Math.abs(at - rest[step - 1][1]!) > 7)) return '';
    // Down the last of the inner edge first, so the point closes.
    const lead = [12, 6].map(out => [point[0] + way * out * k, crossings(leaf, point[0] + way * out * k).find(at => at > y - 95 * k)] as const).filter(([, at]) => at !== undefined && at < point[1] && at > point[1] - 30 * k);
    return [...lead, point].map(([x, at], step) => `${step ? 'L' : 'M'}${n(x)},${n(at!)}`).join('') + rest.map(([x, at]) => `L${n(x)},${n(at!)}`).join('');
  }).join('');
}
/** A polo's collar stand parts with the placket below it. */
export function collarStandGap(detail: GarmentDetail): [number, number][][][] {
  const { start, width } = detail.opening!, apart = buttonGape(detail)(0) - width / 2;
  if (apart <= 1) return [];
  const x = start.x, y = start.y;
  return [[[[x - apart, y - 26], [x + apart, y - 26], [x + apart, y + 14], [x - apart, y + 14], [x - apart, y - 26]]]];
}
/** Everything under the front neckline, a stroke's width above it. */
export function belowNeckline(detail: GarmentDetail, bounds: DetailBounds): [number, number][][][] {
  const { start, width } = detail.opening!, seam = neckShut(detail) && detail.buttonRow!.band ? bandSeam(bounds) : undefined, neck = neckEdge(bounds, start.y);
  // A closed neckband is left whole; it only parts once the top is undone.
  const top = seam ? (x: number) => seam(x) + 4 : neck, half = Math.max(buttonGape(detail)(0), rowLength(detail) * .2) + width * 2;
  // A drawn garment's cloth runs on a little under its outline, and that sliver goes too.
  const clear = bounds.imported && !seam ? 16 : 7;
  const edge = Array.from({ length: 49 }, (_, i): [number, number] => { const x = start.x - half + half * i / 24; return [x, top(x) - clear]; });
  return [[[...edge, [start.x + half, 2048], [start.x - half, 2048], edge[0]]]];
}
function crossings(polygons: number[][][][], x: number) {
  const hits: number[] = [];
  for (const polygon of polygons) for (const ring of polygon) for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1], [bx, by] = ring[i];
    if ((ax <= x && bx > x) || (bx <= x && ax > x)) hits.push(ay + (x - ax) / (bx - ax) * (by - ay));
  }
  return hits.sort((a, b) => a - b);
}
/** The top of the front neckline above any point, so a placket meets it instead of ending in a flat line. */
export function neckEdge(bounds: DetailBounds, fallback: number) {
  const panels = bounds.openingGeometry?.panels ?? [];
  const neck = bounds.polo || bounds.hoodZipY !== undefined ? undefined : panels.find(panel => panel.id === 'neck')?.polygons;
  const body = bounds.polo || bounds.hoodZipY !== undefined ? undefined : panels.find(panel => panel.id === 'base')?.polygons;
  // A placket under a hood meets the hood seam, which climbs towards the shoulders.
  const hood = bounds.hoodZipY !== undefined ? panels.find(panel => panel.id === 'hood')?.polygons : undefined;
  if (hood?.length) return (x: number) => { const at = crossings(hood as number[][][][], x).at(-1); return at !== undefined && at <= fallback + 4 && at > fallback - 90 ? at - 2 : fallback; };
  return (x: number) => {
    const at = neck?.length ? crossings(neck as number[][][][], x).at(-2) : body?.length ? crossings(body as number[][][][], x).at(-2) : undefined;
    return at !== undefined && at < fallback + 30 && at > fallback - 420 ? at : fallback;
  };
}
/** How deep the neckband is at the centre front. */
export function neckbandDepth(bounds: DetailBounds, x: number, y: number) {
  if (bounds.polo || bounds.hoodZipY !== undefined) return 0;
  const seam = bandSeam(bounds)?.(x);
  return seam === undefined ? 0 : Math.round(clamp(seam - Math.min(y, neckEdge(bounds, y)(x)), 0, 110));
}
/** Where the front neckband is sewn to the body, or nothing when the neck has no band. */
function bandSeam(bounds: DetailBounds) {
  const neck = bounds.openingGeometry?.panels.find(panel => panel.id === 'neck')?.polygons as number[][][][] | undefined;
  return neck?.length ? (x: number) => crossings(neck, x).at(-1) ?? bounds.minY : undefined;
}
/** How far the neckband runs to either side before it meets the shoulders. */
function bandReach(bounds: DetailBounds, cx: number) {
  const xs = (bounds.openingGeometry?.panels.find(panel => panel.id === 'neck')?.polygons ?? []).flat(2).map(point => point[0]);
  return xs.length ? Math.min(cx - xs.reduce((a, b) => Math.min(a, b)), xs.reduce((a, b) => Math.max(a, b)) - cx) : Infinity;
}
/** Points along one `M x,y C …` curve. */
function cubic(d: string): number[][] {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = d.match(/-?[\d.]+/g)!.map(Number);
  return Array.from({ length: 25 }, (_, i) => { const t = i / 24, u = 1 - t, mix = (a: number, b: number, c: number, e: number) => u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * e; return [mix(x0, x1, x2, x3), mix(y0, y1, y2, y3)]; });
}
function hemEdge(bounds: DetailBounds, fallback: number) {
  const fabric = bounds.openingGeometry?.fabric as number[][][][] | undefined;
  return (x: number) => { const at = fabric && crossings(fabric, x).at(-1); return at !== undefined && Math.abs(at - fallback) < 70 ? at : fallback; };
}

export function createButtonRow(details: GarmentDetail[], bounds: DetailBounds, length: ButtonRowLength, from?: GarmentDetail): GarmentDetail {
  const bare = length === 'placket' || length === 'split', before = from?.opening && from.buttonRow ? openingKind(from) : undefined, count = bare ? 0 : length === 'full' ? 7 : 3;
  const base = from ?? createGarmentDetail('button', details, BUTTON_COLOUR, 'button-02');
  const row: ButtonRow = { version: 1, placket: 'classic', end: 'square', hole: 'vertical', over: 'right', count, size: .76, undone: [],
    ...from?.buttonRow, span: Math.round(bounds.maxX - bounds.minX), collar: bounds.polo ? true : undefined, collarSize: collarSize(bounds), ...(from?.buttonRow ? { count, undone: [], first: undefined, stops: undefined } : {}),
    // Without buttons there is nothing to press shut, so it starts open.
    ...(bare ? { undone: [0] } : {}) };
  if (length === 'split') row.placket = 'clean';
  else if (before === 'split' || bare && (row.placket === 'clean' || row.placket === 'hidden')) row.placket = 'classic';
  const width = length === 'split' ? 38 : before && before !== 'split' ? from!.opening!.width : clamp((bounds.maxX - bounds.minX) * .068, 40, 62);
  const usual = /^(Button|Henley|Button front|Open placket|Split neck)( \d+)?$/.test(base.name);
  const seed = { ...base, view: 'front' as const, selected: true, rotation: 0, flipX: false, flipY: false, sourceLayerId: undefined, arrangementId: undefined,
    name: usual ? { full: 'Button front', henley: 'Henley', placket: 'Open placket', split: 'Split neck' }[length] : base.name, buttonRow: row, opening: { width } as GarmentDetail['opening'] };
  const placed = createOpening(seed, bounds, length === 'full' ? 'full-front' : 'neckline');
  const { start } = placed.opening!;
  return { ...placed, buttonRow: { ...row, band: neckbandDepth(bounds, start.x, start.y) || undefined }, opening: { ...placed.opening!, closure: 'buttons' } };
}
/** Only one thing can open the centre front. */
export const opensCentreFront = (detail: GarmentDetail) => (detail.view ?? 'front') === 'front' && !detail.importedClosureId
  && ['neckline', 'full-front'].includes(detail.opening?.attachment ?? '');

export function setRowLength(detail: GarmentDetail, bounds: DetailBounds, length: number): GarmentDetail {
  const { start, width } = detail.opening!, hem = hemEdge(bounds, bounds.maxY)(start.x);
  const next = setOpeningEndpoint(detail, bounds, 'end', { x: start.x, y: start.y + clamp(length, (detail.buttonRow!.band ?? 0) + width * 2.6, (hem - start.y) * .72) });
  const count = Math.min(detail.buttonRow!.count, maxButtons(next));
  return withButtons(next, { count });
}
export function rowLengthRange(detail: GarmentDetail, bounds: DetailBounds) {
  const { start, width } = detail.opening!;
  return { min: (detail.buttonRow!.band ?? 0) + width * 2.6, max: (hemEdge(bounds, bounds.maxY)(start.x) - start.y) * .72 };
}
/** One button more or less. Taking the last one off leaves an open placket. */
export const setButtonCount = (detail: GarmentDetail, count: number) => withButtons(detail, { count, ...(!count && ['clean', 'hidden'].includes(detail.buttonRow!.placket) ? { placket: 'classic' as const } : {}) });
/** Changes the row while keeping it open or closed the way it was. */
export function withButtons(detail: GarmentDetail, patch: Partial<ButtonRow>): GarmentDetail {
  const before = detail.buttonRow!, wasOpen = before.undone.length >= buttonStops(detail).length;
  const next = { ...detail, buttonRow: { ...before, ...patch } }, count = buttonStops(next).length;
  return { ...next, buttonRow: { ...next.buttonRow, undone: wasOpen && !patch.undone ? all(count) : next.buttonRow.undone.filter(index => index < count) } };
}
export const rowStates = (detail: GarmentDetail) => {
  const count = buttonStops(detail).length;
  return [{ label: isBare(detail) ? 'Closed' : 'Done up', undone: [] as number[] },
    ...(count > 2 ? [{ label: 'Top open', undone: all(Math.max(1, Math.round(count * .3))) }] : []),
    ...(count > 5 ? [{ label: 'Halfway', undone: all(Math.round(count * .6)) }] : []),
    { label: 'Open', undone: all(count) }];
};
export const sameButtons = (a: number[], b: number[]) => a.length === b.length && a.every(index => b.includes(index));
export const toggleButton = (undone: number[], index: number) => undone.includes(index) ? undone.filter(item => item !== index) : [...undone, index].sort((a, b) => a - b);

let moving = 0;
/** The fabric falls open (or closes) over a moment. A second press takes over from wherever it is. */
export function moveButtons(detail: GarmentDetail, undone: number[], onDraft: ((detail: GarmentDetail | null) => void) | undefined, onDone: (detail: GarmentDetail) => void) {
  cancelAnimationFrame(moving);
  const row = detail.buttonRow!, final = { ...detail, buttonRow: { ...row, undone, motion: undefined } };
  const finish = () => { onDone(final); onDraft?.(null); };
  if (!onDraft || matchMedia('(prefers-reduced-motion: reduce)').matches) { finish(); return; }
  const started = performance.now(), time = 260;
  const step = (now: number) => {
    const t = clamp((now - started) / time, 0, 1);
    if (t >= 1) { finish(); return; }
    onDraft({ ...final, buttonRow: { ...final.buttonRow, motion: { from: row.undone, at: 1 - Math.pow(1 - t, 3) } } });
    moving = requestAnimationFrame(step);
  };
  moving = requestAnimationFrame(step);
}

const hex = (value: string | undefined, fallback: string) => /^#[\da-f]{6}$/i.test(value ?? '') ? value! : fallback;
const luma = (colour: string) => { const n = parseInt(colour.slice(1), 16); return (.299 * (n >> 16) + .587 * (n >> 8 & 255) + .114 * (n & 255)) / 255; };

function bandTurns(detail: GarmentDetail, bounds: DetailBounds) {
  const { start, width } = detail.opening!, half = width / 2, band = detail.buttonRow!.band, wide = buttonGape(detail)(0), under = (band ? bandSeam(bounds) : undefined) ?? neckEdge(bounds, start.y);
  return bounds.hoodZipY === undefined && wide - seat(detail) > half * .6 && start.y + (band ?? 0) - Math.min(under(start.x - wide - half), under(start.x + wide + half)) > width * .25;
}
/** How far from the centre the neckband's top and bottom edges leave the neckline to run down into the placket. */
function turnFrom(detail: GarmentDetail, bounds: DetailBounds): [number, number] {
  const { start, width } = detail.opening!, cx = start.x, band = detail.buttonRow!.band, reach = bandReach(bounds, cx), drop = buttonGape(detail)(band ?? 0), half = width / 2;
  const leave = (end: number, room: number) => Math.max(end + 2, Math.min(end + Math.max(width * .5, (reach - room - end) * .62), reach - width * .3));
  const top = leave(drop - half, width), foot = leave(drop + half, 0), seam = band ? bandSeam(bounds) : undefined;
  if (!seam || bounds.imported) return [top, foot];
  const neck = neckEdge(bounds, start.y), limit = reach - width * .3;
  const across = (edge: (x: number) => number, x: number, y: number, from: number) => Array.from({ length: 60 }, (_, i) => from + i * 3).filter(out => out < limit)
    .reduce<[number, number]>((best, out) => { const away = Math.hypot(out - x, edge(cx + out) - y); return away < best[1] ? [out, away] : best; }, [from, Infinity])[0];
  const square = across(seam, top, neck(cx + top), Math.max(2, top - 30)), least = Math.min(limit, drop + half + width * .45);
  // Too tight a turn would kink the lower edge, so both edges then leave a little sooner.
  return square >= least ? [top, square] : [Math.max(top, across(neck, least, seam(cx + least), top)), least];
}
/** Where the neckband used to run before it turned down: its old edge must not show beside the new one. */
export function turnedNeckline(detail: GarmentDetail, bounds: DetailBounds): [number, number][][][] {
  if (!detail.buttonRow?.band || bounds.imported) return [];
  const { start, width } = detail.opening!, turns = bandTurns(detail, bounds), wide = buttonGape(detail)(0);
  // Hanging level, the band's two ends are drawn again over their own line.
  if (!turns && neckShut(detail)) return [];
  const neck = neckEdge(bounds, start.y), out = turns ? turnFrom(detail, bounds)[0] - 1 : wide + width / 2 + 13;
  const edge = Array.from({ length: 25 }, (_, i) => { const x = start.x - out + out * 2 * i / 24; return [x, neck(x)]; });
  const ring = [...edge.map(([x, y]) => [x, y - 15] as [number, number]), ...edge.reverse().map(([x, y]) => [x, y + 13] as [number, number])];
  return [[[...ring, ring[0]]]];
}

export interface ButtonSpot { index: number; x: number; y: number; done: boolean; hole: { x: number; y: number } }
/** Everything drawn for the row, in the garment's own 2048 square, plus where to press. */
export function drawButtonRow(detail: GarmentDetail, bounds: DetailBounds, fabric: string, neckband = fabric, ribPitch = 0): { art: string; spots: ButtonSpot[]; radius: number; outline: string; colour: string; bandColour: string } {
  const row = detail.buttonRow!, { start, width } = detail.opening!, length = rowLength(detail), full = isFullRow(detail);
  const gape = buttonGape(detail), side = row.over === 'right' ? 1 : -1, cx = start.x, half = width / 2;
  const colour = hex(row.colour, hex(fabric, '#D9D9D6')), dark = luma(colour) < .3, line = constructionColor(colour, hex(detail.outline, '#141414'));
  const thread = detail.stitch === 'none' ? 'none' : detail.stitch.toLowerCase() === '#707070' && dark ? '#A8A8A4' : hex(detail.stitch, '#707070');
  const split = isSplit(detail), neck = neckEdge(bounds, start.y), wide = gape(0), seamOf = row.band ? bandSeam(bounds) : undefined, under = seamOf ?? neck, seamY = start.y + (row.band ?? 0);
  /** On a deep neckline the band itself bends down to meet the placket, instead of the placket climbing up to the band. */
  const bends = bandTurns(detail, bounds), points = bounds.polo ? collarPoints(bounds, cx, start.y) : [], level = points[0] && points[1] ? start.y - (points[0][1] + points[1][1]) / 2 : 0, tuck = bounds.polo && collarSize(bounds) ? Math.max(6, level) : bounds.polo ? Math.max(8 + 14 * Math.min(1, wide / (COLLAR_POINT * (collarSize(bounds) ?? 1) + half)), Math.min(level, 30)) : 0, top = (x: number) => tuck ? start.y - tuck : bends ? seamY : under(x) - (seamOf && !bounds.imported ? 3 : 0), hem = hemEdge(bounds, start.y + length), n = (value: number) => +value.toFixed(2);
  const at = (y: number, offset: number, way: number) => cx + way * gape(y - start.y) + offset;
  const rowsOf = 56, bottom = start.y + length;
  /** A line running down one placket, `offset` from its middle. */
  const run = (way: number, offset: number, from = 0, to = 0) => {
    const x0 = at(seamY, offset, way), y0 = top(x0) + from, y1 = (full ? hem(at(bottom, offset, way)) : bottom) - to;
    return Array.from({ length: rowsOf + 1 }, (_, i) => { const y = y0 + (y1 - y0) * i / rowsOf; return [at(y, offset, way), y]; });
  };
  const across = (way: number, y: (x: number) => number, from: number) => Array.from({ length: 9 }, (_, i) => { const x = at(from, -half + width * i / 8, way); return [x, y(x)]; });
  const path = (points: number[][]) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${n(x)},${n(y)}`).join('');
  const ends = (way: number) => full ? across(way, hem, bottom) : row.end === 'point' ? [[cx - half, bottom], [cx, bottom + half * .8], [cx + half, bottom]] : [[cx - half, bottom], [cx + half, bottom]];
  const around = (way: number) => [...across(way, top, seamY), ...run(way, half), ...ends(way).reverse(), ...run(way, -half).reverse()];
  const strip = (way: number) => path(around(way)) + 'Z', ring = (way: number) => [[around(way) as [number, number][]]];
  // As heavy as the outlines of the garment it is sewn to.
  const ink = bounds.imported ? 2 : 3.2;
  const stroke = (d: string, extra = '', weight = ink) => `<path d="${d}" fill="none" stroke="${line}" stroke-width="${weight}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
  const stitch = (d: string) => thread === 'none' ? '' : `<path d="${d}" fill="none" stroke="${thread}" stroke-width="1.5" stroke-dasharray="6 4.5" stroke-linecap="round"/>`;
  const inset = width * .13;
  // The edge that hangs free when the row is open; the other edge is sewn to the body.
  const placket = (way: number) => {
    const free = -way * half, sewn = way * half, onTop = way === side;
    let art = `<path data-cloth="placket" d="${strip(way)}" fill="${colour}"/>`;
    if (row.placket === 'ribbed') {
      const ribs: string[] = [], gap = 7;
      for (let y = (bends ? seamY : start.y) + gap / 2; y < bottom - 3; y += gap) if (y > top(at(y, -half, way)) && y > top(at(y, half, way))) ribs.push(`M${n(at(y, -half, way) + 2)},${n(y)}L${n(at(y, half, way) - 2)},${n(y)}`);
      art += `<path data-texture="" d="${ribs.join('')}" fill="none" stroke="${line}" stroke-opacity=".34" stroke-width="1.2"/>`;
    }
    art += stroke(path(across(way, top, seamY))) + stroke(path(run(way, free))) + (split ? '' : stroke(path(ends(way))));
    if (row.placket !== 'clean' && row.placket !== 'hidden') art += stroke(path(run(way, sewn)));
    if (row.placket === 'classic') art += stitch(path(run(way, free + way * inset, 7, 7))) + stitch(path(run(way, sewn - way * inset, 7, 7)));
    if (row.placket === 'clean') art += stitch(path(run(way, sewn - way * 2, 7, 7)));
    if (row.placket === 'hidden') art += stitch(path(run(way, sewn - way * 2, 7, 7))) + (onTop ? '' : stitch(path(run(way, free + way * inset, 7, 7))));
    if (row.placket === 'piped') {
      const pipe = hex(row.piping, pipingFor(colour)), d = path(run(way, free + way * 3));
      art += `<g data-garment-piping=""><path d="${d}" fill="none" stroke="${line}" stroke-width="9"/><path d="${d}" fill="none" stroke="${pipe}" stroke-width="6"/></g>` + stitch(path(run(way, free + way * (inset + 4), 7, 7))) + stitch(path(run(way, sewn - way * inset, 7, 7)));
    }
    if (!full && row.placket !== 'ribbed') {
      const y = bottom - baseDepth(detail) + 5;
      if (split) art += stitch(`M${n(cx + way * seat(detail) - half + (way < 0 ? 2 : 0))},${n(bottom - 2)}h${n(width - 2)}`);
      else if (row.end === 'box') art += stitch(`M${n(cx - half + inset)},${n(y)}H${n(cx + half - inset)}V${n(bottom - 7)}H${n(cx - half + inset)}ZL${n(cx + half - inset)},${n(bottom - 7)}M${n(cx + half - inset)},${n(y)}L${n(cx - half + inset)},${n(bottom - 7)}`);
      else if (row.end === 'point') art += stitch(`M${n(cx - half + 5)},${n(bottom - 6)}L${n(cx)},${n(bottom + half * .8 - 8)}L${n(cx + half - 5)},${n(bottom - 6)}`);
      // The base is stitched down as a closed box, so the opening always ends on something solid.
      else art += stitch(`M${n(cx - half + inset)},${n(y)}H${n(cx + half - inset)}V${n(bottom - 7)}H${n(cx - half + inset)}Z`);
    }
    return `<g data-placket="${onTop ? 'over' : 'under'}">${art}</g>`;
  };
  const bandColour = hex(neckband, colour);
  const bandLine = bounds.imported ? 2 : 3.4;
  /** The neckband's ribs carry on where it turns down, square to its two edges. */
  const ribsBetween = (upper: number[][], lower: number[][]) => {
    if (!ribPitch) return '';
    const along = [0], point = (line: number[][], at: number) => { const i = Math.min(line.length - 2, Math.floor(at)), t = at - i; return [line[i][0] + (line[i + 1][0] - line[i][0]) * t, line[i][1] + (line[i + 1][1] - line[i][1]) * t]; };
    for (let i = 1; i < upper.length; i++) along.push(along[i - 1] + (Math.hypot(upper[i][0] - upper[i - 1][0], upper[i][1] - upper[i - 1][1]) + Math.hypot(lower[i][0] - lower[i - 1][0], lower[i][1] - lower[i - 1][1])) / 2);
    let d = '';
    for (let at = ribPitch / 2, i = 1; at < along.at(-1)!; at += ribPitch) { while (along[i] < at) i++; const share = i - 1 + (at - along[i - 1]) / (along[i] - along[i - 1] || 1), [ax, ay] = point(upper, share), [bx, by] = point(lower, share); d += `M${n(ax + (bx - ax) * .06)},${n(ay + (by - ay) * .06)}L${n(ax + (bx - ax) * .94)},${n(ay + (by - ay) * .94)}`; }
    return `<path data-fixed-ink="true" data-rib-weight="${n(Math.max(1, ribPitch * .24))}" d="${d}" fill="none" stroke="#141414" stroke-opacity=".36" stroke-width="${n(Math.max(1, ribPitch * .24))}"/>`;
  };
  // Opened wide, the neckband is still one band: it leaves its usual line and runs down into the placket.
  const reachOf = bandReach(bounds, cx);
  const band = !bends ? '' : [-1, 1].map(way => {
    const curve = (edge: (x: number) => number, end: number, from: number, tuckIn = 0) => {
      const x = cx + way * (from - tuckIn), y = edge(cx + way * from), step = 6;
      // Leave along the band's own direction and arrive along the placket's.
      const dx = -step, dy = edge(cx + way * (from - step)) - y, long = Math.hypot(dx, dy) || 1, pull = (seamY - y) * .4;
      const settle = (gape((row.band ?? 0) + 24) - gape(row.band ?? 0)) / 24;
      // Some necklines are cut a little short of the turn, so this line starts on top of them.
      const lead = path([9, 6, 3, 0].map(more => Math.min(more, Math.max(0, reachOf - from - 6))).map(more => [x + way * more, edge(cx + way * (from + more))]));
      return { x, y, from, lead, d: `C${n(x + way * dx / long * pull)},${n(y + dy / long * pull)} ${n(cx + way * (end - settle * pull))},${n(seamY - pull)} ${n(cx + way * end)},${n(seamY)}` };
    };
    const drop = gape(row.band ?? 0);
    // Both edges leave the neckline straight across from each other, so the ribs carry on without a twist.
    const [innerFrom, outerFrom] = turnFrom(detail, bounds), tidy = seamOf && !bounds.imported;
    const inner = curve(neck, drop - half, innerFrom, tidy ? -1.6 : 0), outer = curve(under, drop + half, outerFrom, tidy ? 2.6 : 0);
    const back = `M${n(outer.x)},${n(outer.y)}${outer.d}`;
    const low = cubic(back), high = cubic(`M${n(inner.x)},${n(inner.y)}${inner.d}`), side = path([...low, ...[...high].reverse()]) + 'Z';
    return `<g data-placket-neckband=""><path data-cloth="${seamOf ? 'band' : 'placket'}" d="${side}" fill="${seamOf ? bandColour : colour}"/>${seamOf ? ribsBetween(high, low) : ''}${stroke(`${inner.lead}${inner.d}`, '', bandLine)}${seamOf ? stroke(`${outer.lead}${outer.d}`, '', bandLine) : ''}</g>`;
  }).join('');
  // A shallow neckband keeps its own line: its two ends cross over while closed, and hang level with the placket once open.
  const lap = Math.max(0, 1 - (wide - seat(detail)) / half), cross = bends || !seamOf ? '' : split || !neckShut(detail) ? neckShut(detail) ? stroke(`M${n(cx)},${n(neck(cx))}L${n(cx)},${n(seamOf(cx))}`) : [-side, side].map(way => {
      // Each end of the band is drawn to finish exactly on its placket's edge.
      const x = at(start.y, -way * half, way), foot = at(seamY, -way * half, way), far = Array.from({ length: 9 }, (_, i) => i / 8 * (width + 14));
      const sit = bounds.imported ? 0 : 1.8, upper = far.map(out => [x + way * out, neck(x + way * out) + sit]), lower = far.map(out => [foot + way * out, seamOf(foot + way * out) - sit]);
      return `<path data-cloth="band" d="${path([...upper, ...[...lower].reverse()])}Z" fill="${bandColour}"/>${ribsBetween(upper, lower)}${stroke(path([...[...upper].reverse(), ...lower]))}`; }).join('')
    : (() => { const x = at(start.y, -side * half, side), up = x + side * half * 1.15 * lap;
      // The two sides of a V meet in a straight seam at its point.
      if (neck(cx) - neck(cx + half) > half * .6) return stroke(`M${n(cx)},${n(neck(cx))}L${n(cx)},${n(seamOf(cx))}`);
      return stroke(`M${n(up)},${n(neck(up))}C${n(up - side * half * .5 * lap)},${n(neck(up) + row.band! * .3)} ${n(x)},${n(seamOf(x) - row.band! * .35)} ${n(x)},${n(seamOf(x))}`); })();
  const radius = width * .31 * clamp(row.size, BUTTON_SIZE.min, BUTTON_SIZE.max), stops = buttonStops(detail);
  const settled = row.motion && row.motion.at < .5 ? row.motion.from : row.undone;
  const bare = isBare(detail), shut = !settled.includes(0), reachY = length * .5;
  const spots = bare ? [{ index: 0, done: shut, x: cx - side * gape(reachY), y: start.y + reachY, hole: { x: cx + side * gape(reachY), y: start.y + reachY } }] : stops.map((y, index): ButtonSpot => { const apart = gape(y), done = !settled.includes(index);
    return { index, done, x: cx - side * apart, y: start.y + y, hole: { x: cx + side * apart, y: start.y + y } }; });
  const face = detailSvg({ ...detail, opening: undefined, buttonRow: undefined }).replace(/<svg\b/, `<svg data-button-face="" width="${n(radius * 2)}" height="${n(radius * 2)}" overflow="visible"`);
  const button = (spot: ButtonSpot) => `<g data-zip-shade="" transform="translate(${n(spot.x - radius)} ${n(spot.y - radius)})">${spot.done ? `<circle cx="${n(radius)}" cy="${n(radius + 2.5)}" r="${n(radius)}" fill="#000" fill-opacity=".16"/>` : ''}${face}</g>`;
  const snaps = detail.variant === 'button-06', reach = radius * 1.18;
  const hole = ({ hole: { x, y } }: ButtonSpot) => snaps
    ? `<circle cx="${n(x)}" cy="${n(y)}" r="${n(radius * .62)}" fill="${hex(detail.fill, BUTTON_COLOUR)}" stroke="${line}" stroke-width="1.6"/><circle cx="${n(x)}" cy="${n(y)}" r="${n(radius * .28)}" fill="none" stroke="${line}" stroke-width="1.4"/>`
    : `<rect x="${n(x - (row.hole === 'vertical' ? 2.6 : reach))}" y="${n(y - (row.hole === 'vertical' ? reach : 2.6))}" width="${n(row.hole === 'vertical' ? 5.2 : reach * 2)}" height="${n(row.hole === 'vertical' ? reach * 2 : 5.2)}" rx="2.6" fill="${dark ? '#000' : '#fff'}" fill-opacity=".3" stroke="${thread === 'none' ? line : thread}" stroke-width="1.7"/>`;
  const hidden = row.placket === 'hidden', apart = !split && gape(0) + gape(length) + gape(length / 2) > 1;
  const tacks = hidden && !bare ? stops.slice(1).map((y, i) => (y + stops[i]) / 2).map(y => { const x = at(start.y + y, side * half * .62, side); return `<path d="M${n(x - 5)},${n(start.y + y)}h10" stroke="${thread === 'none' ? line : thread}" stroke-width="2.2" stroke-linecap="round"/>`; }).join('') : '';
  // The back hem shows between the two sides of an open front.
  const across0 = full ? [at(bottom, -half, 1), at(bottom, half, -1)] : [0, 0];
  const backHem = across0[0] - across0[1] > 2 ? stroke(path(Array.from({ length: 13 }, (_, i) => { const x = across0[1] + (across0[0] - across0[1]) * i / 12; return [x, hem(x)]; }))) : '';
  const buttons = bare ? [] : spots;
  // Done up, the collar stand runs from each collar point straight to the placket.
  const stand = wide > half ? '' : [-1, 1].map((way, i) => points[i] ? stroke(`M${n(points[i]![0])},${n(points[i]![1])}L${n(at(start.y, way * half, way))},${n(start.y - tuck)}`) : '').join('');
  const art = backHem + stand + band + cross + placket(-side) + buttons.filter(spot => !spot.done || hidden).map(button).join('')
    + (apart ? `<path d="${path(run(side, -side * half))}" fill="none" stroke="#000" stroke-opacity=".1" stroke-width="13" stroke-linejoin="round"/>` : '')
    + placket(side) + tacks + (hidden ? '' : buttons.map(hole).join('') + buttons.filter(spot => spot.done).map(button).join(''));
  // Polo leaves lie over the placket; only their old button tails are left out of the way.
  const collar = bounds.polo ? collarLeaves(bounds, cx, start.y) : [];
  const clip = `placket-under-${detail.id.replace(/[^\w-]/g, '')}`;
  const placed = collar.length ? `<defs><clipPath id="${clip}"><path d="M-200,-200H2248V2248H-200Z${openingPolygonPath(collar)}" clip-rule="evenodd"/></clipPath></defs><g clip-path="url(#${clip})">${art}</g>` : art;
  return { art: placed, spots, radius, colour, bandColour, outline: openingPolygonPath(collar.length ? polygonClipping.difference(polygonClipping.union(ring(-1), ring(1)), collar) : polygonClipping.union(ring(-1), ring(1))) };
}

/** Piping starts as a clear contrast to its placket. */
export const pipingFor = (placket: string) => luma(hex(placket, '#D9D9D6')) < .3 ? '#F2EEE3' : '#1B1B1A';

/** One line for the Review screen. */
export function buttonRowSummary(detail: GarmentDetail) {
  if (isSplit(detail)) return 'Split neck, no buttons';
  if (isBare(detail)) return `${PLACKETS.find(item => item.value === detail.buttonRow!.placket)?.label ?? 'Classic'} placket, no buttons`;
  const count = buttonStops(detail).length, piece = detail.variant === 'button-06' ? 'press stud' : 'button';
  return `${PLACKETS.find(item => item.value === detail.buttonRow!.placket)?.label ?? 'Classic'} placket, ${count} ${piece}${count === 1 ? '' : 's'}`;
}

/** What a factory needs to make the row. `cm` turns drawing units into centimetres. */
export function buttonRowSpec(detail: GarmentDetail, cm: number) {
  const row = detail.buttonRow!, stops = buttonStops(detail), size = (value: number) => cm ? `${(value * cm).toFixed(1)} cm` : undefined;
  const width = detail.opening!.width, across = width * .62 * row.size * cm * 10;
  return { count: stops.length, length: size(rowLength(detail)), width: size(width), spacing: stops.length > 1 ? size(stops[1] - stops[0]) : undefined, first: size(stops[0] - (row.band ?? 0)),
    // Button sizes are ordered in ligne: 40 to the inch.
    button: cm ? `${across.toFixed(0)} mm (${Math.round(across / .635)}L)` : undefined, over: row.over === 'right' ? 'Wearer’s left over right' : 'Wearer’s right over left' };
}

/** What Ceriga AI may ask for. Everything left out keeps its current setting. */
export interface FrontOpeningRequest {
  opening?: ButtonRowLength | 'none'; state?: 'closed' | 'top' | 'halfway' | 'open'; placket?: PlacketStyle; bottom?: PlacketEnd; buttons?: number; button?: string;
  button_size?: number; placket_colour?: string; button_colour?: string; piping_colour?: string; stitch_colour?: string; length?: number; first_button?: number;
}
const colourOf = (value: string | undefined, name: string) => {
  if (value !== undefined && !/^#[\da-f]{6}$/i.test(value)) throw new Error(`Give ${name} as a six-digit hex colour.`);
  return value;
};
/** Adds, changes or removes the front opening with the same steps the panel uses. */
export function editFrontOpening(details: GarmentDetail[], bounds: DetailBounds | undefined, ask: FrontOpeningRequest, fabric: string): { details: GarmentDetail[]; id?: string } {
  const now = details.find(item => item.buttonRow && !item.hidden);
  if (ask.opening === 'none') {
    if (!now) throw new Error('This garment has no button opening to remove.');
    return { details: details.filter(item => item !== now) };
  }
  if (!bounds || !canOpenWithButtons(bounds)) throw new Error('Only the front of a T-shirt, polo or hoodie can open this way. Buttons anywhere else are decoration: use edit_detail.');
  const kind = ask.opening ?? (now && openingKind(now));
  if (!kind) throw new Error('Choose an opening: henley, full, placket or split.');
  let row = now && openingKind(now) === kind ? now : createButtonRow(details, bounds, kind, now);
  if (ask.button && !GARMENT_DETAIL_OPTIONS.button.some(option => option.id === ask.button)) throw new Error('Choose a button style from the catalogue.');
  if (ask.button) row = { ...row, variant: ask.button as GarmentDetail['variant'] };
  const fill = colourOf(ask.button_colour, 'the button colour'), stitch = colourOf(ask.stitch_colour, 'the stitch colour');
  row = { ...row, ...(fill ? { fill } : {}), ...(stitch ? { stitch } : {}) };
  if (ask.length !== undefined && !isFullRow(row)) { const range = rowLengthRange(row, bounds); row = setRowLength(row, bounds, range.min + (range.max - range.min) * clamp(ask.length, 0, 1)); }
  if (ask.buttons !== undefined && !isSplit(row)) row = setButtonCount(row, clamp(Math.round(ask.buttons), 0, maxButtons(row)));
  if (ask.placket && isBare(row) && (isSplit(row) || ['clean', 'hidden'].includes(ask.placket))) throw new Error(isSplit(row) ? 'A split neck is faced and has no placket.' : 'An open placket can be classic, ribbed or piped.');
  const colour = colourOf(ask.placket_colour, 'the placket colour'), piping = colourOf(ask.piping_colour, 'the piping colour');
  row = withButtons(row, { ...(ask.placket ? { placket: ask.placket } : {}), ...(ask.bottom ? { end: ask.bottom } : {}), ...(colour ? { colour } : {}), ...(ask.button_size !== undefined ? { size: clamp(ask.button_size, BUTTON_SIZE.min, BUTTON_SIZE.max) } : {}),
    ...(piping ? { piping } : ask.placket === 'piped' && !row.buttonRow!.piping ? { piping: pipingFor(colour ?? row.buttonRow!.colour ?? fabric) } : {}) });
  if (ask.first_button !== undefined && !isBare(row)) { const range = firstButtonRange(row); row = setFirstButton(row, range.min + (range.max - range.min) * clamp(ask.first_button, 0, 1)); }
  if (ask.state) {
    const states = rowStates(row), wanted = { closed: 0, top: 1, halfway: states.length - 2, open: states.length - 1 }[ask.state];
    row = { ...row, buttonRow: { ...row.buttonRow!, undone: states[Math.max(0, Math.min(wanted, states.length - 1))].undone } };
  }
  return { id: row.id, details: [...details.filter(item => item.id !== row.id && !opensCentreFront(item)).map(item => item.selected ? { ...item, selected: false } : item), { ...row, selected: true }] };
}
/** The same words back, so the AI can read what is on the garment. */
export function describeFrontOpening(detail: GarmentDetail) {
  const row = detail.buttonRow!, states = rowStates(detail), at = states.findIndex(state => sameButtons(state.undone, row.undone)), names = isBare(detail) ? ['closed', 'open'] : ['closed', 'top', 'halfway', 'open'];
  return { opening: openingKind(detail), state: at < 0 ? 'some buttons undone' : at === states.length - 1 ? 'open' : names[at], ...(isSplit(detail) ? {} : { placket: row.placket, bottom: row.end }), buttons: row.count,
    ...(isBare(detail) ? {} : { button: detail.variant, button_colour: detail.fill }), ...(row.colour ? { placket_colour: row.colour } : {}), ...(row.piping ? { piping_colour: row.piping } : {}) };
}
