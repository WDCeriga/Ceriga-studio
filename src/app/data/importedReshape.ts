import type { ImportedGarment, ImportedGarmentView, ImportedPoint } from './importedGarment';
import type { MeasurementValues } from '../lib/measurementGrading';
import { productMeasurementPresets, productProfile, type ProductGuide, type ProductKind } from './productMeasurements';

/**
 * Uploaded and AI-made products follow their measurements. The saved drawing is never changed: a reshaped copy is made
 * for showing it, so putting a number back puts the drawing back exactly.
 */
type Point = [number, number];
type Ratio = (id: string) => number;
type Move = (x: number, y: number, part: 'body' | 'sleeve' | 'mixed') => Point;
export type ReshapeState = { importedGarment?: ImportedGarment | null; measurements?: MeasurementValues; measurementGrading?: { baseSize?: string }; measurementsShapeGarment?: boolean; fit?: string };

/** Beyond these the drawing stops moving; the number itself is still kept. */
const LIMITS: [number, number] = [.55, 1.7];
const clamp = (value: number, low = 0, high = 1) => Math.max(low, Math.min(high, value));

const SHAPING: Record<ProductKind, string[]> = {
  beanie: ['openingWidth', 'hatHeight', 'cuffHeight'], cap: ['crownWidth', 'crownHeight', 'brimLength', 'brimWidth'], hat: ['crownWidth', 'crownHeight', 'brimLength', 'brimWidth'],
  bag: ['bagWidth', 'bagHeight', 'handleDrop'], flat: ['itemWidth', 'itemLength'], item: ['itemWidth', 'itemLength'], socks: ['footLength', 'sockHeight'], gloves: ['palmWidth', 'gloveLength'],
  skirt: ['waist', 'hip', 'hemWidth', 'skirtLength', 'waistbandHeight'], briefs: ['waist', 'hip', 'frontRise'],
  trousers: ['waist', 'hip', 'frontRise', 'thigh', 'knee', 'legOpening', 'inseam', 'outseam', 'waistbandHeight'],
  jumpsuit: ['chestWidth', 'waist', 'hip', 'thigh', 'knee', 'legOpening', 'inseam', 'totalLength', 'sleeveLength'],
  dress: ['chestWidth', 'waist', 'hip', 'hemWidth', 'dressLength', 'shoulderWidth', 'neckOpening', 'armhole', 'sleeveLength', 'sleeveOpening'],
  top: ['chestWidth', 'halfLength', 'bottomWidth', 'shoulderWidth', 'neckOpening', 'armhole', 'hoodHeight', 'sleeveLength', 'sleeveOpening'],
};

/** The measurements that move this product's drawing: only ones found on it. */
export function productShaping(garment: ImportedGarment | null | undefined): string[] {
  const profile = productProfile(garment);
  if (!profile) return [];
  const drawn = new Set([...profile.guides.front, ...profile.guides.back].map(guide => guide.id));
  return SHAPING[profile.kind].filter(id => drawn.has(id));
}

function changedRatios(state: ReshapeState): Record<string, number> | undefined {
  const garment = state.importedGarment;
  if (!garment || !state.measurementsShapeGarment || !state.measurements) return;
  const ids = productShaping(garment).filter(id => state.measurements![id]);
  if (!ids.length) return;
  const presets = productMeasurementPresets(garment, state.fit || 'regular'), size = state.measurementGrading?.baseSize ?? 'm', found: Record<string, number> = {};
  for (const id of ids) {
    const value = Number(state.measurements[id]?.[size]), from = Number(presets[id]?.[size]);
    if (value > 0 && from > 0 && Math.abs(value / from - 1) > .002) found[id] = clamp(value / from, ...LIMITS);
  }
  return Object.keys(found).length ? found : undefined;
}

const usable = (outline: unknown): outline is Point[] => Array.isArray(outline) && outline.length >= 3 && Array.isArray(outline[0]);
const LOOSE = new Set(['zip', 'button', 'rivet', 'label', 'decoration', 'drawstring']);
const boxOf = (points: Point[]) => {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const [x, y] of points) { if (x < left) left = x; if (x > right) right = x; if (y < top) top = y; if (y > bottom) bottom = y; }
  return { left, right, top, bottom };
};

/** Straight lines between [position, value] pairs, level beyond both ends. */
const steps = (pairs: (readonly [number, number] | undefined)[]) => {
  const list = pairs.filter((pair): pair is [number, number] => Boolean(pair)).sort((a, b) => a[0] - b[0]);
  return (at: number) => {
    if (!list.length) return 1;
    if (at <= list[0][0]) return list[0][1];
    for (let i = 1; i < list.length; i++) if (at <= list[i][0]) { const [a, from] = list[i - 1], [b, to] = list[i]; return b - a < 1e-6 ? to : from + (to - from) * (at - a) / (b - a); }
    return list.at(-1)![1];
  };
};
/** Bands of the drawing that get taller or shorter; everything below a band moves with it. */
const bands = (list: { from: number; to: number; scale: number }[]) => (y: number) => list.reduce((sum, band) => sum + (band.scale - 1) * clamp(y - band.from, 0, Math.max(0, band.to - band.from)), y);

function buildMove(garment: ImportedGarment, view: ImportedGarmentView, ratios: Record<string, number>): { fit: number; seams: Point[][]; place: (scale: number) => Move } | undefined {
  const profile = productProfile(garment)!, kind = profile.kind, r: Ratio = id => ratios[id] ?? 1;
  const parts = garment.parts.filter(part => part.view === view && part.structuralRole !== 'source-ink' && usable(part.outline));
  const solid = parts.filter(part => !LOOSE.has(part.semanticType));
  const corners = (solid.length ? solid : parts).flatMap((part): Point[] => part.bounds?.length === 4 ? [[part.bounds[0], part.bounds[1]], [part.bounds[2], part.bounds[3]]] : part.outline as Point[]);
  if (!corners.length) return;
  const box = boxOf(corners), guides = new Map(profile.guides[view].map(guide => [guide.id, guide]));
  const line = (id: string) => { const guide = guides.get(id); return guide && toUnit(guide); };
  const height = box.bottom - box.top;
  const middle = (id: string) => { const own = line(id); return own && (own.left + own.right) / 2; };
  let centre = (box.left + box.right) / 2, wide: (y: number) => number = () => 1, tall: (y: number) => number = y => y;
  // A deeper armhole lowers the underarm, on the body and the sleeve alike; the hem stays where it is.
  let drop: (y: number) => number = () => 0;
  // The width without the shoulders' own number: what a sleeve follows before the shoulders move it.
  let plain: ((y: number) => number) | undefined;
  let legs: { crotch: number; hem: number; hip: number; width: (y: number) => number } | undefined;

  if (kind === 'beanie') {
    wide = () => r('openingWidth');
    const cuff = line('cuffHeight'), total = height * r('hatHeight');
    if (cuff && cuff.bottom - cuff.top > .005) {
      const old = cuff.bottom - cuff.top, next = Math.min(old * r('cuffHeight'), total * .7);
      tall = bands([{ from: box.top, to: cuff.top, scale: Math.max(.25, (total - next) / Math.max(.01, height - old)) }, { from: cuff.top, to: cuff.bottom, scale: next / old }]);
    } else tall = bands([{ from: box.top, to: box.bottom, scale: r('hatHeight') }]);
  } else if (kind === 'cap' || kind === 'hat') {
    const crown = line('crownHeight'), brim = line('brimLength'), end = crown ? brim ? Math.min(crown.bottom, Math.max(brim.top, crown.top + .02)) : crown.bottom : box.bottom;
    wide = brim ? steps([[end, r('crownWidth')], guides.has('brimWidth') ? [Math.max(end + .005, (line('brimWidth')!.top + line('brimWidth')!.bottom) / 2), r('brimWidth')] : [brim.bottom, r('crownWidth')]]) : () => r('crownWidth');
    tall = bands([{ from: crown?.top ?? box.top, to: end, scale: r('crownHeight') }, ...(brim ? [{ from: end, to: brim.bottom, scale: r('brimLength') }] : [])]);
  } else if (kind === 'bag') {
    const body = line('bagHeight'), strap = line('handleDrop');
    wide = () => r('bagWidth');
    tall = bands([...(strap ? [{ from: strap.top, to: Math.min(strap.bottom, body?.top ?? strap.bottom), scale: r('handleDrop') }] : []), { from: body?.top ?? box.top, to: body?.bottom ?? box.bottom, scale: r('bagHeight') }]);
  } else if (kind === 'flat' || kind === 'item' || kind === 'socks' || kind === 'gloves') {
    const [width, length] = kind === 'socks' ? ['footLength', 'sockHeight'] : kind === 'gloves' ? ['palmWidth', 'gloveLength'] : ['itemWidth', 'itemLength'];
    wide = () => r(width); tall = bands([{ from: box.top, to: box.bottom, scale: r(length) }]);
  } else {
    centre = middle('chestWidth') ?? middle('hip') ?? middle('waist') ?? centre;
    const at = (id: string): [number, number] | undefined => { const own = line(id); return own && [(own.top + own.bottom) / 2, r(id)]; };
    const band = line('waistbandHeight'), bandEnd = band && band.bottom < box.top + height * .3 ? band.bottom : undefined;
    const waistband = bandEnd ? [{ from: box.top, to: bandEnd, scale: r('waistbandHeight') }] : [], bandNow = bandEnd ? bandEnd - box.top : 0, bandNext = bandNow * r('waistbandHeight');
    const inseam = line('inseam');
    if ((kind === 'trousers' || kind === 'jumpsuit') && inseam && inseam.bottom > inseam.top + .02) {
      const crotch = inseam.top, hem = Math.max(inseam.bottom, box.bottom - .02), rise = crotch - box.top, leg = hem - crotch;
      let riseNext = rise * r('frontRise'), legNext = leg * r('inseam');
      // An outseam on its own lengthens the legs; an inseam says so more exactly.
      if (ratios.outseam && !ratios.inseam) legNext = Math.max(leg * .3, (rise + leg) * r('outseam') - riseNext);
      if (ratios.totalLength) { const total = height * r('totalLength'); if (ratios.inseam) riseNext = Math.max(rise * .5, total - legNext); else { riseNext = rise * r('totalLength'); legNext = leg * r('totalLength'); } }
      tall = bands([...waistband, { from: box.top + bandNow, to: crotch, scale: Math.max(.3, (riseNext - bandNext) / Math.max(.01, rise - bandNow)) }, { from: crotch, to: hem, scale: legNext / leg }]);
      // A thigh or knee nobody changed follows the hip and the hem, so the leg keeps one clean line.
      const thigh = ratios.thigh ?? (r('hip') * 4 + r('legOpening')) / 5;
      wide = steps([at('chestWidth'), at('waist'), at('hip'), [crotch, thigh]]);
      legs = { crotch, hem, hip: r('hip'), width: steps([[crotch, thigh], ratios.knee ? at('knee') : undefined, [hem, r('legOpening')]]) };
    } else if (kind === 'skirt' || kind === 'briefs' || kind === 'trousers' || kind === 'jumpsuit') {
      const id = kind === 'skirt' ? 'skirtLength' : kind === 'jumpsuit' ? 'totalLength' : kind === 'briefs' ? 'frontRise' : 'outseam';
      tall = bands([...waistband, { from: box.top + bandNow, to: box.bottom, scale: Math.max(.3, (height * r(id) - bandNext) / Math.max(.01, height - bandNow)) }]);
      wide = steps([at('chestWidth'), at('waist'), at('hip'), at('hemWidth')]);
    } else {
      const chest = line('chestWidth'), length = line(kind === 'dress' ? 'dressLength' : 'halfLength'), from = chest?.bottom ?? box.top + height * .38;
      const hems = solid.filter(part => part.semanticType === 'hem' || part.semanticType === 'waistband').map(part => part.bounds?.[1] ?? 1).filter(y => y > from + height * .2);
      const bottom = length?.bottom ?? box.bottom, to = hems.length ? Math.min(...hems) : bottom - height * .04;
      const longer = (r(kind === 'dress' ? 'dressLength' : 'halfLength') - 1) * ((length?.bottom ?? box.bottom) - (length?.top ?? box.top));
      const lower = to > from + .02 ? bands([{ from, to, scale: Math.max(.2, 1 + longer / (to - from)) }]) : (y: number) => y;
      const shoulder = line('shoulderWidth'), neck = line('neckOpening'), hood = line('hoodHeight');
      const shoulderY = shoulder && (shoulder.top + shoulder.bottom) / 2, armTops = solid.filter(part => part.semanticType === 'sleeve').map(part => part.bounds?.[1] ?? 1);
      // A taller hood grows upwards from where the shoulders start, so the body under it stays put.
      const hoodEnd = hood ? Math.max(hood.top + (hood.bottom - hood.top) * .5, Math.min(hood.bottom, ...armTops, shoulderY ?? 1)) : box.top, rise = hood ? (r('hoodHeight') - 1) * (hood.bottom - hood.top) : 0;
      // The neck and the shoulders follow the chest until they are given a number of their own.
      const neckRatio = ratios.neckOpening ?? r('chestWidth'), shoulderRatio = ratios.shoulderWidth ?? r('chestWidth');
      const level = shoulderY !== undefined && shoulderY < from - .02 ? shoulderY : undefined, neckY = Math.min(neck ? (neck.top + neck.bottom) / 2 : hood ? hoodEnd : box.top, (level ?? from) - .02);
      wide = steps([[neckY, neckRatio], level === undefined ? undefined : [level, shoulderRatio], [from, r('chestWidth')], at('waist'), at('hip'), [bottom, r(kind === 'dress' ? 'hemWidth' : 'bottomWidth')]]);
      plain = steps([[from, r('chestWidth')], at('waist'), at('hip'), [bottom, r(kind === 'dress' ? 'hemWidth' : 'bottomWidth')]]);
      const armhole = guides.get('armhole');
      if (armhole && ratios.armhole && to > from + .02) {
        const top = Math.min(armhole.y1, armhole.y2) / 1000, end = Math.max(armhole.y1, armhole.y2) / 1000, x = (value: number, y: number) => (value / 1000 - centre) * wide(y);
        const run = x(armhole.x2, armhole.y2 / 1000) - x(armhole.x1, armhole.y1 / 1000), long = Math.hypot(armhole.x2 - armhole.x1, armhole.y2 - armhole.y1) / 1000 * ratios.armhole;
        const deeper = Math.max(-(end - top) * .6, Math.min((to - end) * .6, Math.sqrt(Math.max(0, long * long - run * run)) - (end - top)));
        drop = y => deeper * clamp((y - top) / Math.max(.01, end - top)) * (1 - clamp((y - end) / Math.max(.01, to - end)));
      }
      tall = y => lower(y) + drop(y) - (rise ? rise * (1 - clamp((y - box.top) / Math.max(.01, hoodEnd - box.top))) : 0);
    }
  }

  const rows = 160, edges = Array.from({ length: rows + 1 }, () => ({ outer: [Infinity, -Infinity] as Point, inner: [-Infinity, Infinity] as Point }));
  const torso = solid.filter(part => !['sleeve', 'cuff'].includes(part.semanticType));
  const mark = (x: number, y: number) => { const row = edges[Math.round(clamp(y) * rows)]; row.outer[0] = Math.min(row.outer[0], x); row.outer[1] = Math.max(row.outer[1], x); if (x < centre) row.inner[0] = Math.max(row.inner[0], x); else row.inner[1] = Math.min(row.inner[1], x); };
  for (const part of torso) (part.outline as Point[]).forEach((a, index, all) => { const b = all[(index + 1) % all.length], count = Math.max(1, Math.ceil(Math.abs(b[1] - a[1]) * rows * 1.5)); for (let i = 0; i < count; i++) mark(a[0] + (b[0] - a[0]) * i / count, a[1] + (b[1] - a[1]) * i / count); });
  const edgeAt = (y: number) => { const row = edges[Math.round(clamp(y) * rows)]; return Number.isFinite(row.outer[0]) && Number.isFinite(row.outer[1]) ? row : undefined; };

  // The last row where the leg still has its full width: a slanted hem is cut away below it.
  let lastRow = legs ? legs.hem - .004 : 1;
  if (legs) for (let y = (legs.crotch + legs.hem) / 2, width = 0; y < legs.hem; y += 1 / rows) { const row = edgeAt(y), next = row ? row.inner[0] - row.outer[0] : 0, other = row ? row.outer[1] - row.inner[1] : 0; if (Math.min(next, other) < width * .93) { lastRow = y - 2 / rows; break; } width = Math.min(next, other); }
  const body = (x: number, y: number): Point => {
    if (!legs || y <= legs.crotch) return [centre + (x - centre) * wide(y), tall(y)];
    const side = x < centre ? 0 : 1, row = edgeAt(Math.min(y, lastRow)), outer = row?.outer[side] ?? x, inner = row && Number.isFinite(row.inner[side]) ? row.inner[side] : centre;
    // The leg swells from its inside edge at the crotch, and evenly around its own middle by the hem.
    const down = clamp((y - legs.crotch) / (legs.hem - legs.crotch)), hold = inner + ((outer + inner) / 2 - inner) * down;
    const w = legs.width(y), sign = side ? 1 : -1, gap = (inner - centre) * sign, now = ((hold - centre) * legs.hip + (inner - hold) * w) * sign;
    // Wide legs grow outwards once they meet in the middle.
    return [centre + (hold - centre) * legs.hip + (x - hold) * w + Math.max(0, Math.min(gap, .004) - now) * sign, tall(y)];
  };

  // The body's side is followed down to its hem, and straight on from there.
  const fullest = Math.max(...edges.map(row => Number.isFinite(row.outer[0]) ? row.outer[1] - row.outer[0] : 0));
  let lowest = rows; while (lowest > 0 && !(edges[lowest].outer[1] - edges[lowest].outer[0] > fullest * .85)) lowest--;
  const sleeved = solid.filter(part => part.semanticType === 'sleeve' || part.semanticType === 'cuff'), chest = line('chestWidth');
  const arms = !chest || !sleeved.length ? [] : ([-1, 1] as const).flatMap(side => {
    const points = sleeved.filter(part => { const own = boxOf(part.outline as Point[]); return ((own.left + own.right) / 2 - centre) * side > 0; }).flatMap(part => part.outline as Point[]);
    if (points.length < 4) return [];
    // The measuring lines are drawn on one sleeve; the other one mirrors them.
    const own = (id: string): [Point, Point] | undefined => { const guide = guides.get(id); if (!guide) return; const flip = ((guide.x1 + guide.x2) / 2000 - centre) * side < 0, x = (value: number) => flip ? 2 * centre - value / 1000 : value / 1000; return [[x(guide.x1), guide.y1 / 1000], [x(guide.x2), guide.y2 / 1000]]; };
    const run = own('sleeveLength'), shoulder = run?.[0] ?? points.reduce((best, point) => point[1] < best[1] ? point : best), under: Point = [side < 0 ? chest.left : chest.right, (chest.top + chest.bottom) / 2];
    const nx = under[1] - shoulder[1], ny = shoulder[0] - under[0], size = Math.hypot(nx, ny) || 1, face = nx * side >= 0 ? 1 : -1;
    const away = (x: number, y: number) => face * ((x - shoulder[0]) * nx + (y - shoulder[1]) * ny) / size;
    const reach = Math.max(...points.map(point => away(...point)));
    if (reach < .02) return [];
    const far = points.filter(point => away(...point) > reach * .97), start: Point = [(shoulder[0] + under[0]) / 2, (shoulder[1] + under[1]) / 2];
    const opening = own('sleeveOpening'), cuff: Point = opening ? [(opening[0][0] + opening[1][0]) / 2, (opening[0][1] + opening[1][1]) / 2] : [far.reduce((sum, point) => sum + point[0], 0) / far.length, far.reduce((sum, point) => sum + point[1], 0) / far.length];
    const along: Point = [cuff[0] - start[0], cuff[1] - start[1]], length = Math.hypot(...along) || 1;
    let edge: Point = [-along[1] / length, along[0] / length];
    if (opening) { const dx = opening[1][0] - opening[0][0], dy = opening[1][1] - opening[0][1], long = Math.hypot(dx, dy); if (long > .005 && Math.abs(dx * along[1] - dy * along[0]) / long / length > .4) edge = [dx / long, dy / long]; }
    const cross = along[0] * edge[1] - along[1] * edge[0], grow: Point = run ? [run[1][0] - run[0][0], run[1][1] - run[0][1]] : along;
    const outwards = Math.sign(cross) || 1, toCuff = (x: number, y: number) => Math.max(0, ((cuff[0] - x) * edge[1] - (cuff[1] - y) * edge[0]) * outwards);
    const share = (from: number, to: number) => from <= 0 ? 0 : from / (from + to);
    const longer = r('sleeveLength') - 1, wider = r('sleeveOpening') - 1, even = plain ?? wide, base = even(under[1]) - 1;
    // Wider shoulders carry the top edge of the sleeve out; it comes back evenly to the cuff, and the underarm stays.
    const out = (shoulder[0] - centre) * (wide(shoulder[1]) - even(shoulder[1])), acrossOf = (x: number, y: number) => (x - start[0]) * -along[1] + (y - start[1]) * along[0], topSide = acrossOf(...shoulder), lowSide = acrossOf(...under);
    const middleRow = edgeAt(under[1] + (cuff[1] - under[1]) * .5), ownRow = points.filter(point => Math.abs(point[1] - (under[1] + (cuff[1] - under[1]) * .5)) < .02).map(point => point[0]);
    const hangs = cuff[1] > under[1] + .1 && Boolean(middleRow && ownRow.length) && (side < 0 ? middleRow!.outer[0] - Math.max(...ownRow) : Math.min(...ownRow) - middleRow!.outer[1]) < .05;
    // 0 at the armhole and 1 at the opening; a hanging sleeve gets longer from the underarm down.
    const below = (x: number, y: number) => ((x - under[0]) * along[0] + (y - under[1]) * along[1]) / length;
    return [{ side, move: (x: number, y: number): Point => {
      const gone = away(x, y), rest = toCuff(x, y), t = share(gone, rest), stretch = hangs ? share(below(x, y), rest) : t, free = clamp(gone / reach * 5);
      const across = ((y - start[1]) * along[0] - (x - start[0]) * along[1]) / (cross || 1);
      let shift = ((1 - free) * (x - centre) + free * (start[0] - centre)) * base;
      if (hangs && y > under[1]) { // A hanging sleeve rests against the body, so it follows the body's side.
        const down = Math.min(y, lowest / rows), row = edgeAt(down), pushed = row ? (row.outer[side < 0 ? 0 : 1] - centre) * (wide(down) - 1) : 0;
        if (row) shift += (pushed - shift) * clamp((y - under[1]) * 12);
      }
      if (out) {
        const near = 1 - clamp(gone / reach * 5), seam = (x - centre) * (wide(y) - even(y)), high = clamp((acrossOf(x, y) - lowSide) / (topSide - lowSide || 1)), carried = out * high * (1 - t);
        shift += seam * near * near + carried * (1 - near * near);
      }
      return [x + shift + grow[0] * longer * stretch + edge[0] * across * wider * t, y + grow[1] * longer * stretch + edge[1] * across * wider * t + drop(y) * (1 - t)];
    } }];
  });

  const near = arms.length ? nearest(solid.map(part => ({ outline: part.outline as Point[], sleeve: sleeved.includes(part) }))) : undefined;
  const free: Move = (x, y, part) => {
    const arm = part === 'body' || !arms.length || part === 'mixed' && !near!.sleeve(x, y) ? undefined : arms.find(item => (x - centre) * item.side > 0);
    return arm ? arm.move(x, y) : body(x, y);
  };

  // A product that outgrows the drawing area is shown a little smaller, so nothing is cut off.
  const after = boxOf(solid.flatMap(part => { const sleeve = sleeved.includes(part), points = part.outline as Point[], pace = Math.max(1, Math.floor(points.length / 200)); return points.filter((_, index) => index % pace === 0).map(([x, y]) => free(x, y, sleeve ? 'sleeve' : 'body')); }));
  const room = { left: Math.min(.06, box.left), right: Math.max(.94, box.right), top: Math.min(.05, box.top), bottom: Math.max(.95, box.bottom) };
  const fit = Math.min(1, (room.right - room.left) / (after.right - after.left), (room.bottom - room.top) / (after.bottom - after.top));
  // Where a sleeve lies along the body the drawing has one shared line. It stays with the body, so the sleeve needs its own.
  const seams = near ? sleeved.flatMap(part => { const under = (chest!.top + chest!.bottom) / 2, runs: Point[][] = [[]]; for (const point of part.outline as Point[]) if (point[1] > under && near.beside(...point)) runs.at(-1)!.push(point); else if (runs.at(-1)!.length) runs.push([]); return runs.filter(run => run.length > 2); }) : [];
  return { fit, seams, place: scale => {
    const hold = (low: number, high: number, min: number, max: number) => low * scale < min ? min - low * scale : high * scale > max ? max - high * scale : 0;
    const mx = scale < 1 ? (room.left + room.right) / 2 - (after.left + after.right) / 2 * scale : hold(after.left, after.right, room.left, room.right), my = hold(after.top, after.bottom, room.top, room.bottom);
    return (x, y, part) => { const moved = free(x, y, part); return [moved[0] * scale + mx, moved[1] * scale + my]; };
  } };
}

const toUnit = (guide: ProductGuide) => ({ left: Math.min(guide.x1, guide.x2) / 1000, right: Math.max(guide.x1, guide.x2) / 1000, top: Math.min(guide.y1, guide.y2) / 1000, bottom: Math.max(guide.y1, guide.y2) / 1000 });

/** Whether a point of the drawing's ink belongs to a sleeve: the part it is on, or the closest one. */
function nearest(parts: { outline: Point[]; sleeve: boolean }[]) {
  const size = 400, grid = new Uint8Array(size * size);
  // Sleeves last: along a shared armhole both answers move the same way.
  for (const { outline, sleeve } of [...parts].sort((a, b) => Number(a.sleeve) - Number(b.sleeve))) for (let row = 0; row < size; row++) {
    const y = (row + .5) / size, xs: number[] = [];
    for (let i = 0; i < outline.length; i++) { const a = outline[i], b = outline[(i + 1) % outline.length]; if (a[1] <= y && b[1] > y || b[1] <= y && a[1] > y) xs.push(a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) for (let column = Math.max(0, Math.round(xs[i] * size)); column < Math.min(size, Math.round(xs[i + 1] * size)); column++) grid[row * size + column] = sleeve ? 2 : 1;
  }
  const real = grid.slice(), around = (cell: number, reach: number, kind: number) => { const row = Math.floor(cell / size), column = cell % size; for (let y = Math.max(0, row - reach); y <= Math.min(size - 1, row + reach); y++) for (let x = Math.max(0, column - reach); x <= Math.min(size - 1, column + reach); x++) if (real[y * size + x] === kind) return true; return false; };
  for (let cell = 0; cell < grid.length; cell++) if (real[cell] !== 1 && around(cell, 2, 1)) grid[cell] = 1;
  let edge: number[] = [];
  for (let cell = 0; cell < grid.length; cell++) if (grid[cell]) edge.push(cell);
  while (edge.length) {
    const next: number[] = [];
    for (const cell of edge) { const column = cell % size; for (const other of [column ? cell - 1 : -1, column < size - 1 ? cell + 1 : -1, cell - size, cell + size]) if (other >= 0 && other < grid.length && !grid[other]) { grid[other] = grid[cell]; next.push(other); } }
    edge = next;
  }
  const cellAt = (x: number, y: number) => Math.floor(clamp(y, 0, .999) * size) * size + Math.floor(clamp(x, 0, .999) * size);
  return { sleeve: (x: number, y: number) => grid[cellAt(x, y)] === 2, beside: (x: number, y: number) => around(cellAt(x, y), 4, 1) };
}

const FRAME = 2048, SPLIT = 48;
const short = (value: number) => String(Math.round(value * 100) / 100);
/** Offset and scale of a group inside the 2048 drawing. */
type Frame = readonly [number, number, number, number];
const WHOLE: Frame = [0, 0, 1, 1];
function within([tx, ty, sx, sy]: Frame, transform = ''): Frame {
  for (const [, name, list] of transform.matchAll(/(\w+)\(([^)]*)\)/g)) {
    const n = list.trim().split(/[\s,]+/).map(Number);
    if (name === 'translate') { tx += n[0] * sx; ty += (n[1] ?? 0) * sy; } else if (name === 'scale') { sx *= n[0]; sy *= n[1] ?? n[0]; }
  }
  return [tx, ty, sx, sy];
}
const put = (x: number, y: number, [tx, ty, sx, sy]: Frame, map: (x: number, y: number) => Point) => { const [a, b] = map((x * sx + tx) / FRAME, (y * sy + ty) / FRAME); return `${short((a * FRAME - tx) / sx)},${short((b * FRAME - ty) / sy)}`; };
/** Moves one path in the 2048 drawing space. Long straight lines are split first, so a side seam can bend. */
function movePath(d: string, map: (x: number, y: number) => Point, frame: Frame): string {
  const tokens = d.match(/[a-z]|[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?/gi);
  if (!tokens || /[^mlhvcsqtz]/i.test(d.replace(/[\d\s.,+-]|e(?=[-+\d])/gi, ''))) return d;
  const out: string[] = [], at2048 = (x: number, y: number) => put(x, y, frame, map), split = SPLIT / Math.abs(frame[2]);
  let index = 0, command = '', x = 0, y = 0, startX = 0, startY = 0, handleX = 0, handleY = 0, before = '';
  const lineTo = (toX: number, toY: number) => { const count = Math.max(1, Math.ceil(Math.hypot(toX - x, toY - y) / split)); for (let i = 1; i <= count; i++) out.push(`L${at2048(x + (toX - x) * i / count, y + (toY - y) * i / count)}`); x = toX; y = toY; };
  while (index < tokens.length) {
    if (/^[a-z]$/i.test(tokens[index])) command = tokens[index++]; else if (!command) return d;
    const upper = command.toUpperCase(), relative = command !== upper, number = () => Number(tokens[index++]);
    if (upper === 'Z') { if (Math.hypot(startX - x, startY - y) > split) lineTo(startX, startY); out.push('Z'); x = startX; y = startY; before = 'Z'; command = ''; continue; }
    const at = (): Point => { const px = number(), py = number(); return relative ? [x + px, y + py] : [px, py]; };
    if (upper === 'M') { [x, y] = at(); startX = x; startY = y; out.push(`M${at2048(x, y)}`); command = relative ? 'l' : 'L'; }
    else if (upper === 'L') lineTo(...at());
    else if (upper === 'H') { const to = number(); lineTo(relative ? x + to : to, y); }
    else if (upper === 'V') { const to = number(); lineTo(x, relative ? y + to : to); }
    else if (upper === 'C' || upper === 'S') { const first: Point = upper === 'C' ? at() : /[CS]/.test(before) ? [2 * x - handleX, 2 * y - handleY] : [x, y], second = at(), to = at(); out.push(`C${at2048(...first)} ${at2048(...second)} ${at2048(...to)}`); [handleX, handleY] = second; [x, y] = to; }
    else { const control: Point = upper === 'Q' ? at() : /[QT]/.test(before) ? [2 * x - handleX, 2 * y - handleY] : [x, y], to = at(); out.push(`Q${at2048(...control)} ${at2048(...to)}`); [handleX, handleY] = control; [x, y] = to; }
    if (!Number.isFinite(x) || !Number.isFinite(y)) return d;
    before = upper;
  }
  return out.join('');
}

const done = new WeakSet<object>();
const kept = new WeakMap<ImportedGarment, Map<string, { garment: ImportedGarment; moves: Partial<Record<ImportedGarmentView, Move>>; scale: number }>>();

function reshaped(state: ReshapeState) {
  const garment = state.importedGarment;
  if (!garment?.parts?.length || done.has(garment) || garment.parts.some(part => typeof part.outline === 'string')) return;
  const ratios = changedRatios(state);
  if (!ratios) return;
  const key = JSON.stringify(ratios);
  let own = kept.get(garment);
  if (!own) kept.set(garment, own = new Map());
  const known = own.get(key);
  if (known) return known;

  // Front and back keep one scale, so turning the product round never changes its size.
  const plans = { front: buildMove(garment, 'front', ratios), back: buildMove(garment, 'back', ratios) }, scale = Math.min(plans.front?.fit ?? 1, plans.back?.fit ?? 1);
  const moves = { front: plans.front?.place(scale), back: plans.back?.place(scale) };
  const seamInk = (view: ImportedGarmentView) => {
    const move = moves[view]; if (!move) return [];
    return (plans[view]?.seams ?? []).flatMap((run): Point[][] => {
      const line = run.map(([x, y]) => ({ own: move(x, y, 'sleeve'), body: move(x, y, 'body') }));
      if (!line.some(({ own, body }) => Math.hypot(own[0] - body[0], own[1] - body[1]) > .003)) return [];
      const left: Point[] = [], right: Point[] = [], half = 3.4 / FRAME;
      line.forEach(({ own }, i) => { const a = line[Math.max(0, i - 1)].own, b = line[Math.min(line.length - 1, i + 1)].own, long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / long * half, ny = (b[0] - a[0]) / long * half; left.push([own[0] + nx, own[1] + ny]); right.unshift([own[0] - nx, own[1] - ny]); });
      return [[...left, ...right]];
    });
  };
  const extra = { front: seamInk('front'), back: seamInk('back') };
  const paths = new Map<string, string>();
  const partMove = (view: ImportedGarmentView, type?: string, ink = false) => { const move = moves[view], part = ink ? 'mixed' as const : type === 'sleeve' || type === 'cuff' ? 'sleeve' as const : 'body' as const; return { key: `${view}${part}`, map: move && ((x: number, y: number) => move(x, y, part)) }; };
  type Mover = ReturnType<typeof partMove>;
  const path = (d: string, mover: Mover, frame = WHOLE) => { if (!mover.map) return d; const id = `${mover.key}|${frame.join()}|${d}`; let next = paths.get(id); if (next === undefined) paths.set(id, next = movePath(d, mover.map, frame)); return next; };
  const svg = (raw: string | undefined, mover: Mover, view?: ImportedGarmentView) => {
    if (!raw || !mover.map) return raw;
    // Traced drawings sit inside a scaled group: points are taken to the drawing, moved, and put back.
    const groups: Frame[] = [WHOLE]; let last = WHOLE;
    const moved = raw.replace(/<g\b[^>]*>|<\/g>|(\sd=")([^"]+)"|(\spoints=")([^"]+)"/g, (all, start: string, d: string, pointStart: string, list: string) => {
      const frame = groups[groups.length - 1];
      if (all === '</g>') { if (groups.length > 1) groups.pop(); return all; }
      if (all.startsWith('<g')) { if (!all.endsWith('/>')) groups.push(within(frame, /\stransform="([^"]*)"/.exec(all)?.[1])); return all; }
      if (d) { last = frame; return `${start}${path(d, mover, frame)}"`; }
      const n = list.trim().split(/[\s,]+/).map(Number), next: string[] = [];
      for (let i = 0; i + 1 < n.length; i += 2) next.push(put(n[i], n[i + 1], frame, mover.map!));
      return `${pointStart}${next.join(' ')}"`;
    });
    // Added beside the drawing's own lines, in their group, so stitches and zips are still read the same way.
    const end = view && extra[view].length ? /<path\b[^>]*\/>(?![\s\S]*<path\b)/.exec(moved) : null;
    if (!end) return moved;
    const at = end.index + end[0].length, [tx, ty, sx, sy] = last;
    return moved.slice(0, at) + extra[view!].map(ring => `<path d="M${ring.map(([x, y]) => `${short((x * FRAME - tx) / sx)},${short((y * FRAME - ty) / sy)}`).join('L')}Z"/>`).join('') + moved.slice(at);
  };
  const points = <T extends ImportedPoint>(list: T[] | undefined, mover: Mover) => usable(list) && mover.map ? list.map(([x, y]) => mover.map!(x, y) as T) : list;
  const bounds = (box: number[] | undefined, outline: unknown, mover: Mover) => {
    if (box?.length !== 4 || !mover.map) return box;
    const around: Point[] = []; for (let i = 0; i <= 8; i++) { const x = box[0] + (box[2] - box[0]) * i / 8, y = box[1] + (box[3] - box[1]) * i / 8; around.push([x, box[1]], [x, box[3]], [box[0], y], [box[2], y]); }
    // The outline is exact when it covers the part; a fragment of a split part is not.
    const own = usable(outline) ? boxOf(outline) : undefined, whole = own && (own.right - own.left) * (own.bottom - own.top) >= (box[2] - box[0]) * (box[3] - box[1]) * .85;
    const next = boxOf((whole ? outline as Point[] : around).map(([x, y]) => mover.map!(x, y)));
    return [next.left, next.top, next.right, next.bottom];
  };
  const shape = <T extends object>(item: T, view: ImportedGarmentView): T => {
    const old = item as Record<string, unknown>, mover = partMove(view, old.semanticType as string, old.structuralRole === 'source-ink'), next: Record<string, unknown> = { ...old };
    if (typeof old.path === 'string') next.path = path(old.path, mover);
    for (const field of ['svg', 'constructionSvg', 'stitchSvg']) if (typeof old[field] === 'string') next[field] = svg(old[field] as string, mover, field === 'constructionSvg' && old.structuralRole === 'source-ink' ? view : undefined);
    if (usable(old.outline)) next.outline = points(old.outline as ImportedPoint[], mover);
    for (const field of ['bounds', 'geometryBounds']) if (Array.isArray(old[field])) next[field] = bounds(old[field] as number[], old.outline, mover);
    if (Array.isArray(old.seed) && old.seed.length === 2 && mover.map) next.seed = mover.map(old.seed[0] as number, old.seed[1] as number);
    return next as T;
  };
  const regions = <T extends ImportedGarment['constructionRegions']>(data: T, view: ImportedGarmentView): T => data && {
    ...data, constructionInk: svg(data.constructionInk, partMove(view, undefined, true), view) ?? data.constructionInk, regions: data.regions.map(region => shape(region, view)), candidates: data.candidates?.map(cell => shape(cell, view)),
    closures: data.closures?.map(item => shape(item as object, view)), hardware: data.hardware?.map(item => shape(item as object, view)),
    seams: data.seams?.map(seam => ({ ...seam, parts: seam.parts.map(part => shape(part, view)) })),
  };
  const viewData = (view: ImportedGarmentView) => { const data = garment.manifest[view === 'front' ? 'frontView' : 'backView'], ink = partMove(view, undefined, true); return data && { ...data, constructionRegions: regions(data.constructionRegions, view), lineArtSvg: svg(data.lineArtSvg, ink, view), stitchSvg: svg(data.stitchSvg, ink) }; };
  const parts = garment.parts.map(part => shape(part, part.view)), main = garment.manifest.view, mainInk = partMove(main, undefined, true), frontView = viewData('front'), backView = viewData('back');
  const next: ImportedGarment = {
    ...garment, parts, lineArtSvg: svg(garment.lineArtSvg, mainInk, main)!, stitchSvg: svg(garment.stitchSvg, mainInk)!,
    ...(garment.constructionRegions ? { constructionRegions: (main === 'front' ? frontView : backView)?.constructionRegions ?? regions(garment.constructionRegions, main) } : {}),
    detailLayers: garment.detailLayers?.map(detail => { const mover = partMove(detail.view, garment.parts.find(part => part.id === detail.partId)?.semanticType); return { ...detail, constructionSvg: svg(detail.constructionSvg, mover)!, stitchSvg: svg(detail.stitchSvg, mover)!, visibleEdges: detail.visibleEdges?.map(edge => ({ ...edge, points: mover.map ? edge.points.map(([x, y]) => mover.map!(x, y)) : edge.points })) }; }),
    manifest: { ...garment.manifest, regions: garment.manifest.regions.map(region => garment.parts.includes(region as never) ? parts[garment.parts.indexOf(region as never)] : region), ...(frontView ? { frontView } : {}), ...(backView ? { backView } : {}) },
    // Drawings are remembered by version, so another shape needs another name.
    provenance: { ...garment.provenance, garmentVersion: `${garment.provenance.garmentVersion}-shape-${Object.entries(ratios).map(([id, value]) => id + Math.round(value * 1000)).join('-')}` },
  };
  done.add(next);
  const result = { garment: next, moves, scale };
  own.set(key, result);
  if (own.size > 4) own.delete(own.keys().next().value!);
  return result;
}

/** The state to draw: the same one, or one whose uploaded garment follows the numbers. */
export function shapedState<T extends ReshapeState>(state: T): T;
export function shapedState<T extends ReshapeState>(state: T | undefined): T | undefined;
export function shapedState<T extends ReshapeState>(state: T | undefined): T | undefined {
  const result = state && reshaped(state);
  return result ? { ...state, importedGarment: result.garment } as T : state;
}

/** How much smaller a product is shown when its numbers outgrow the drawing area. */
export const shapedScale = (state: ReshapeState) => reshaped(state)?.scale ?? 1;

/** Guide lines on the drawing as it is shown. */
export function shapedGuides(state: ReshapeState, view: ImportedGarmentView): ProductGuide[] | undefined {
  const guides = productProfile(state.importedGarment)?.guides[view], move = reshaped(state)?.moves[view];
  if (!guides || !move) return guides;
  return guides.map(guide => {
    const part = /^sleeve/.test(guide.id) ? 'sleeve' as const : 'body' as const, [x1, y1] = move(guide.x1 / 1000, guide.y1 / 1000, part), [x2, y2] = move(guide.x2 / 1000, guide.y2 / 1000, part);
    const beside = (at: number, a: number, b: number, a2: number, b2: number) => at < Math.min(a, b) ? Math.min(a2, b2) - (Math.min(a, b) - at) : at > Math.max(a, b) ? Math.max(a2, b2) + at - Math.max(a, b) : at;
    const next = { ...guide, x1: x1 * 1000, y1: y1 * 1000, x2: x2 * 1000, y2: y2 * 1000 };
    // Lines beside the drawing keep their distance from its edge.
    const edge = productEdges(state, view);
    if (guide.atX !== undefined) next.atX = edge ? edge.x(guide.atX) : beside(guide.atX, guide.x1, guide.x2, next.x1, next.x2);
    if (guide.atY !== undefined) next.atY = edge ? edge.y(guide.atY) : beside(guide.atY, guide.y1, guide.y2, next.y1, next.y2);
    return next;
  });
}
function productEdges(state: ReshapeState, view: ImportedGarmentView) {
  const all = (garment: ImportedGarment) => { const boxes = garment.parts.filter(part => part.view === view && part.structuralRole !== 'source-ink' && part.bounds?.length === 4).flatMap((part): Point[] => [[part.bounds[0], part.bounds[1]], [part.bounds[2], part.bounds[3]]]); return boxes.length ? boxOf(boxes) : undefined; };
  const old = all(state.importedGarment!), next = all(reshaped(state)!.garment);
  if (!old || !next) return;
  const move = (low: number, high: number, low2: number, high2: number) => (at: number) => { const v = at / 1000; return (v <= low ? low2 - (low - v) : v >= high ? high2 + v - high : low2 + (v - low) / (high - low) * (high2 - low2)) * 1000; };
  return { x: move(old.left, old.right, next.left, next.right), y: move(old.top, old.bottom, next.top, next.bottom) };
}
