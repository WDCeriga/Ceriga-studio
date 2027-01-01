import {zipRoute,mapZipCurve,refitZipCurve,zipClearance,zipShape,enterZip,fitZipCurve,zipPathPoints,MAX_ZIP_POINTS,type ZipAnchor,type ZipInward,type ZipShape} from '../lib/zipCurve';
import { collarSize, neckEdge, collarPoints, turnedNeckline, belowNeckline, buttonMouth, collarStandGap, buttonGapProfile, buttonNeckRise, buttonOpenAmount, neckbandDepth, isSplit } from './buttonRow';
import polygonClipping, { type MultiPolygon, type Ring } from 'polygon-clipping';
import svgpath from 'svgpath';
import { detailPlacement, detailRotation, type DetailBounds, type GarmentDetail, type ZipArtworkFit } from './garmentDetails';

export type OpeningPlacement = 'neckline' | 'shoulder' | 'side-seam' | 'hem' | 'full-front' | 'free';
export type OpeningPoint = { x: number; y: number };
export interface OpeningDefaults {
  curve?: ZipAnchor[];
  start: OpeningPoint; end: OpeningPoint; width: number; attachment: OpeningPlacement; facingColor: string;
}
/** A drawn zip opens along its own edges: how far each side sits from the centre, from the slider back to the open end. */
export interface ZipRails {
  minus: number[]; plus: number[];
  /** Where each side's tape begins along the zip when fully open. */
  minusStart: number; plusStart: number;
  /** Show the inside of the garment through the opening. */
  inside?: true;
  /** Where the garment's edge is, from the centre line out to each drawn side, so the tapes always end on it. */
  edges?: { minus: number[]; plus: number[] };
  /** The drawn topstitch beside the opening travels with it. */
  topstitch?: true;
}
export interface GarmentOpening extends OpeningDefaults {
  sizingVersion?:1;
  rails?: ZipRails;
  sourceSeamId?:string;
  version: 1;
  closure: 'zip' | 'buttons';
  defaults: OpeningDefaults;
  garmentAnchor?: {x:number;y:number};
  frontNeckJoin?: true;
}
export interface OpeningSource {
  id: string;
  raw: string;
  /** An aperture is a hole you look into (the face of a hood). It is never fabric. */
  role: 'body' | 'neck' | 'hem' | 'aperture';
  matrix?: DOMMatrix;
}
export interface OpeningGeometry {
  poloOpeningY?: number;
  version: 1;
  panels: { id: string; role: OpeningSource['role']; polygons: MultiPolygon }[];
  fabric: MultiPolygon;
  /** A drawn garment's own panels, one by one. */
  pieces?: MultiPolygon[];
  aperture?: MultiPolygon;
  unavailableReason?: string;
}
export interface OpeningConstructionGeometry {
  removed: MultiPolygon;
  inkCut: MultiPolygon;
  collarCut: MultiPolygon;
  collarInkCut: MultiPolygon;
  placketFill: MultiPolygon;
  remaining: MultiPolygon;
  facing: MultiPolygon;
  panels: Record<string, MultiPolygon>;
  active: GarmentDetail[];
}
const rawCache = new Map<string, MultiPolygon>();
const compiledGeometryCache: { sources: { id: string; role: OpeningSource['role']; raw: string; matrix: number[] }[]; geometry: OpeningGeometry }[] = [];
const constructionCache = new WeakMap<OpeningGeometry, WeakMap<GarmentDetail, { signature: string; result: OpeningConstructionGeometry }>>();
const precision = (value: number) => Math.round(value * 1000) / 1000;
const distance = (a: OpeningPoint, b: OpeningPoint) => Math.hypot(a.x - b.x, a.y - b.y);
const finite = (point: OpeningPoint | null | undefined) => Boolean(point && Number.isFinite(point.x) && Number.isFinite(point.y));
export const openingArea = (polygons: MultiPolygon) => polygons.reduce((sum, polygon) => sum + polygon.reduce((area, ring, index) => {
  const value = Math.abs(ring.reduce((total, p, i) => {
    const q = ring[(i + 1) % ring.length];
    return total + p[0] * q[1] - q[0] * p[1];
  }, 0)) / 2;
  return area + (index ? -value : value);
}, 0), 0);

/** Flatten source curves after their SVG transforms, not bounding boxes or a guessed neck. */
export function openingSourcePolygons(raw: string): MultiPolygon {
  const cached = rawCache.get(raw);
  if (cached) return cached;
  const parsed = new DOMParser().parseFromString(raw, 'image/svg+xml');
  if (parsed.querySelector('parsererror')) return [];
  const root = parsed.documentElement;
  const viewBox = (root.getAttribute('viewBox') ?? '0 0 2048 2048').split(/[\s,]+/).map(Number);
  const viewport = new DOMMatrix().scale(2048 / viewBox[2], 2048 / viewBox[3]).translate(-viewBox[0], -viewBox[1]);
  let result: MultiPolygon = [];
  for (const element of root.querySelectorAll('path[d]')) {
    if (element.closest('defs, clipPath, mask, [data-neck-support]') || element.getAttribute('fill') === 'none' || element.closest('[data-construction], [data-topology="attachmentInk"], [data-topology="innerBoundary"]')) continue;
    const ancestors: Element[] = [];
    for (let parent: Element | null = element; parent && parent !== root; parent = parent.parentElement) ancestors.unshift(parent);
    // Separate construction groups are not fabric; keep only the source's filled material.
    const fill = [...ancestors].reverse().map(parent => parent.getAttribute('fill')).find(Boolean);
    if (fill === 'none' || (fill && !['#000000', '#000', 'black', '#ffffff', '#fff', 'white'].includes(fill.toLowerCase()) && element.closest('g') !== root.querySelector('g'))) continue;
    let matrix = viewport;
    for (const parent of ancestors) {
      const transform = (parent as SVGGraphicsElement).transform?.baseVal.consolidate()?.matrix;
      if (transform) matrix = matrix.multiply(DOMMatrix.fromMatrix(transform));
    }
    const path = svgpath(element.getAttribute('d')!).matrix([matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f]).abs().unshort().unarc();
    const rings: Ring[] = [];
    let ring: Ring = [];
    let start = [0, 0];
    const finish = () => { if (ring.length >= 3) { if (ring[0][0] !== ring.at(-1)![0] || ring[0][1] !== ring.at(-1)![1]) ring.push([...ring[0]]); rings.push(ring); } ring = []; };
    path.iterate((segment, _index, x, y) => {
      const command = segment[0];
      const values = segment.slice(1) as number[];
      if (command === 'M') { finish(); start = [values[0], values[1]]; ring.push([precision(values[0]), precision(values[1])]); return; }
      const end = command === 'Z' ? start : command === 'H' ? [values[0], y] : command === 'V' ? [x, values[0]] : values.slice(-2);
      const controls = command === 'C' ? [[x, y], values.slice(0, 2), values.slice(2, 4), end] : command === 'Q' ? [[x, y], values.slice(0, 2), end] : [[x, y], end];
      const length = controls.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - controls[i][0], p[1] - controls[i][1]), 0);
      const steps = command === 'C' || command === 'Q' ? Math.max(1, Math.ceil(length / 2)) : 1;
      for (let step = 1; step <= steps; step++) {
        const t = step / steps;
        let curve = controls;
        while (curve.length > 1) curve = curve.slice(1).map((p, i) => [curve[i][0] * (1 - t) + p[0] * t, curve[i][1] * (1 - t) + p[1] * t]);
        ring.push([precision(curve[0][0]), precision(curve[0][1])]);
      }
      if (command === 'Z') finish();
    });
    finish();
    // Garment fabric is rendered with even-odd winding; preserve apertures and compound paths.
    // All contours go in together: one at a time took ten seconds on a detailed uploaded drawing.
    const contours = rings.filter(contour => openingArea([[contour]]) > .02).map(contour => [contour]);
    let filled: MultiPolygon = contours.length > 1 ? polygonClipping.xor(contours[0], ...contours.slice(1)) : contours;
    for (const ancestor of ancestors) {
      if (ancestor.hasAttribute('clip-path')) throw new Error('This source uses an unsupported fabric clip.');
      const reference = ancestor.getAttribute('mask')?.match(/^url\(#(.+)\)$/)?.[1];
      if (!reference) continue;
      const mask = parsed.getElementById(reference);
      // Raster alpha masks only trim sleeve areas away from the centre line, so the traced path is the fabric.
      if (mask?.querySelector('image') && !mask.querySelector('path')) continue;
      const background = mask?.querySelector('rect[fill="white"]');
      const cutouts = Array.from(mask?.querySelectorAll('path') ?? []);
      if (!mask || mask.getAttribute('maskUnits') !== 'userSpaceOnUse' || !background || cutouts.some(cutout => cutout.getAttribute('fill') !== 'black' || Number(cutout.getAttribute('stroke-width') ?? 0) !== 0)
        || ancestors.slice(0, ancestors.indexOf(ancestor) + 1).some(parent => parent.hasAttribute('transform'))) throw new Error('This source uses an unsupported fabric mask.');
      const cutRaw = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox.join(' ')}">${cutouts.map(cutout => new XMLSerializer().serializeToString(cutout)).join('')}</svg>`;
      const maskCut = openingSourcePolygons(cutRaw);
      if (maskCut.length && filled.length) filled = polygonClipping.difference(filled, maskCut);
    }
    if (filled.length) result = result.length ? polygonClipping.union(result, filled) : filled;
  }
  if (rawCache.size > 80) rawCache.delete(rawCache.keys().next().value!);
  rawCache.set(raw, result);
  return result;
}
export function transformOpeningPolygons(polygons: MultiPolygon, matrix: DOMMatrix): MultiPolygon {
  return polygons.map(polygon => polygon.map(ring => ring.map(([x, y]) => {
    const point = matrix.transformPoint({ x, y });
    return [point.x, point.y];
  })));
}
export function compileOpeningGeometry(sources: OpeningSource[]): OpeningGeometry {
  const signature = sources.map(source => { const m = source.matrix ?? new DOMMatrix();
    return { id: source.id, role: source.role, raw: source.raw, matrix: [m.a, m.b, m.c, m.d, m.e, m.f] }; });
  const cached = compiledGeometryCache.find(entry => entry.sources.length === signature.length && entry.sources.every((source, index) => {
    const other = signature[index];
    return source.id === other.id && source.role === other.role && source.raw === other.raw && source.matrix.every((value, axis) => value === other.matrix[axis]);
  }));
  if (cached) return cached.geometry;
  let geometry: OpeningGeometry;
  try {
    const compiled = sources.map(source => ({ id: source.id, role: source.role,
      polygons: transformOpeningPolygons(openingSourcePolygons(source.raw), source.matrix ?? new DOMMatrix()) })).filter(panel => panel.polygons.length);
    const panels = compiled.filter(panel => panel.role !== 'aperture');
    const aperture = compiled.filter(panel => panel.role === 'aperture').flatMap(panel => panel.polygons);
    if (sources.some(source => source.role === 'body') && !panels.some(panel => panel.role === 'body')) throw new Error('Body contour is unavailable.');
    geometry = { version: 1, panels, fabric: panels.length ? polygonClipping.union(panels[0].polygons, ...panels.slice(1).map(panel => panel.polygons)) : [],
      ...(aperture.length ? { aperture } : {}) };
  } catch {
    geometry = { version: 1, panels: [], fabric: [], unavailableReason: 'The source contour or mask is unsupported; fabric cutting is disabled for this template.' };
  }
  compiledGeometryCache.push({ sources: signature, geometry });
  if (compiledGeometryCache.length > 24) compiledGeometryCache.shift();
  return geometry;
}
export function openingPolygonPath(polygons: MultiPolygon): string {
  return polygons.map(polygon => polygon.map(ring => `M${ring.map(([x, y]) => `${+x.toFixed(3)},${+y.toFixed(3)}`).join('L')}Z`).join('')).join('');
}
/** The saved slider position is also the construction's open amount; no second state can drift. */
export function openingOpenAmount(detail: GarmentDetail): number {
  if (detail.buttonRow) return buttonOpenAmount(detail);
  if (detail.variant === 'zip-07' && detail.opening) return 0;
  const value = detail.zipSliderPosition ?? (detail.variant === 'zip-05' || detail.variant === 'zip-06' ? .34 : 0);
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
}

/** Shared local coordinates for fabric separation, zipper tapes, teeth and slider. */
export function openingGapProfile(detail: GarmentDetail, width: number, height: number) {
  if (detail.buttonRow) return buttonGapProfile(detail, width, height);
  const amount = openingOpenAmount(detail);
  const bottomAmount = detail.variant === 'zip-06' && Number.isFinite(detail.zipBottomOpening)
    ? Math.max(0, Math.min(Math.max(0, .9 - amount), detail.zipBottomOpening!)) : 0;
  const rails = detail.opening?.rails;
  const tip = rails ? height * amount : Math.max(height * .04, height * amount);
  const bottomTip = height * (1 - bottomAmount);
  // Opening travel controls depth; tape width caps separation even on full-length zips.
  const spread = Math.min(width * .65, height * .045) * amount;
  const bottomSpread = Math.min(width * .65, height * .045) * bottomAmount;
  const halfGap = (y: number) => width * .025 + spread * Math.pow(Math.max(0, 1 - Math.max(0, y) / tip), 1.25) +
    (bottomAmount ? bottomSpread * Math.pow(Math.max(0, 1 - Math.max(0, height - y) / (height * bottomAmount)), 1.25) : 0);
  const stations = [...Array.from({ length: 17 }, (_, index) => tip * index / 16),
    ...Array.from({ length: bottomAmount ? 16 : 0 }, (_, index) => bottomTip + (height - bottomTip) * index / 16), height];
  if (rails) {
    const unit = width / (detail.opening!.width || width);
    const startFor = (side: number) => {
      const drawn = side < 0 ? rails.minusStart : rails.plusStart, values = side < 0 ? rails.minus : rails.plus, edges = side < 0 ? rails.edges?.minus : rails.edges?.plus;
      if (!edges) return drawn * amount * unit;
      let from = edges[0] * unit;
      for (let i = 0; i < 3 && amount; i++) from = reach(edges, reach(values, (tip - from) / (height - drawn * unit)) / unit / (values[values.length - 1] || 1));
      return from;
    };
    const reach = (values: number[], at: number) => {
      const place = Math.max(0, Math.min(1, at)) * (values.length - 1), low = Math.floor(place), high = Math.min(values.length - 1, low + 1);
      return (values[low] + (values[high] - values[low]) * (place - low)) * unit;
    };
    // The opening keeps its drawn shape and travels with the slider.
    const railGap = (y: number, side = 1) => {
      const values = side < 0 ? rails.minus : rails.plus, full = height - (side < 0 ? rails.minusStart : rails.plusStart) * unit;
      return Math.max(width * .025, amount && y < tip ? reach(values, (tip - y) / full) : 0, bottomAmount && y > bottomTip ? reach(values, (y - bottomTip) / full) : 0);
    };
    const stationsFor = (side: number) => {
      const from = startFor(side);
      return [...Array.from({ length: 41 }, (_, index) => from + (tip - from) * index / 40),
        ...Array.from({ length: bottomAmount ? 17 : 0 }, (_, index) => bottomTip + (height - bottomTip) * index / 16), height];
    };
    return { amount, tip, bottomTip, halfGap: railGap, stations: stationsFor(1), stationsFor };
  }
  return { amount, tip, bottomTip, halfGap: (y: number, _side = 1) => halfGap(y), stations, stationsFor: (_side: number) => stations };
}

function strip(opening: OpeningDefaults, width = opening.width, extend = true): MultiPolygon {
  const route=zipRoute(opening);
  const length = route.length;
  if(opening.curve?.length){const sides=[-1,1].map(side=>route.points.map((_,i)=>{const at=route.points.slice(1,i+1).reduce((n,p,j)=>n+distance(p,route.points[j]),0);const p=route.at(at,side*width/2);return [p.x,p.y] as [number,number]}));const ring=[...sides[0],...sides[1].reverse()];return [[ [...ring,ring[0]] ]];}
  if (!length || !Number.isFinite(length) || !Number.isFinite(width) || width <= 0) return [];
  const dx = (opening.end.x - opening.start.x) / length, dy = (opening.end.y - opening.start.y) / length;
  const before = extend ? 2 : 0;
  const after = extend ? 2 : 0;
  const start = { x: opening.start.x - dx * before, y: opening.start.y - dy * before };
  const end = { x: opening.end.x + dx * after, y: opening.end.y + dy * after };
  const ring: Ring = [[start.x - dy * width / 2, start.y + dx * width / 2], [start.x + dy * width / 2, start.y - dx * width / 2],
    [end.x + dy * width / 2, end.y - dx * width / 2], [end.x - dy * width / 2, end.y + dx * width / 2]];
  return [[ [...ring, ring[0]] ]];
}
function intersections(polygons: MultiPolygon, value: number, axis: 'x' | 'y'): number[] {
  const index = axis === 'x' ? 0 : 1;
  const result: number[] = [];
  for (const polygon of polygons) for (const ring of polygon) for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1], b = ring[i];
    if ((a[index] <= value && b[index] > value) || (b[index] <= value && a[index] > value)) result.push(a[1 - index] + (value - a[index]) / (b[index] - a[index]) * (b[1 - index] - a[1 - index]));
  }
  return result.sort((a, b) => a - b);
}

export function centerTorsoSpan(geometry: OpeningGeometry | undefined, center: number, y: number) {
  const body = geometry?.panels.find(panel => panel.id === 'base');
  if (!body) return undefined;
  const edges = intersections(body.polygons, y, 'y');
  for (let i = 0; i + 1 < edges.length; i += 2) {
    if (edges[i] < center && edges[i + 1] > center) return 2 * Math.min(center - edges[i], edges[i + 1] - center);
  }
  return undefined;
}

export function garmentPanelSpanAtY(geometry: OpeningGeometry | undefined, id: string, y: number) {
  const panel = geometry?.panels.find(item => item.id === id);
  if (!panel) return undefined;
  const edges = intersections(panel.polygons, y, 'y');
  return edges.length > 1 ? [edges[0], edges.at(-1)!] as const : undefined;
}

const centerFrontX = (bounds: DetailBounds) => bounds.frontNeckCenterX ?? (bounds.minX + bounds.maxX) / 2;

function isCenterFrontOpening(opening: OpeningDefaults, bounds: DetailBounds) {
  return ['neckline', 'full-front'].includes(opening.attachment) &&
    Math.abs(opening.start.x - centerFrontX(bounds)) <= 12 &&
    Math.abs(opening.start.x - opening.end.x) <= 12 && opening.end.y > opening.start.y && !opening.curve?.length;
}

export function isIntegratedFrontZip(detail: GarmentDetail, bounds: DetailBounds) {
  const opening = detail.opening;
  return Boolean(bounds.tshirtFront && opening && isCenterFrontOpening(opening, bounds));
}

export const ZIP_TAPE = .45;

export function zipTapeMouth(detail: GarmentDetail, tape = ZIP_TAPE) {
  const opening = detail.opening;
  if (!opening) return undefined;
  const route = zipRoute(opening);
  const edge = detail.buttonRow ? buttonMouth(detail) : openingGapProfile(detail, opening.width, route.length).halfGap(0) + opening.width * tape;
  const [left, right] = [route.at(0, -edge), route.at(0, edge)].sort((a, b) => a.x - b.x);
  return { left, right };
}

/** Where the hood's two front edges meet a zip that starts at the middle of the hood seam.
 * The zip may bend or lean away below it; the hood still opens into both tapes. */
export function hoodZipMouth(detail: GarmentDetail, bounds: DetailBounds) {
  const opening = detail.opening, seam = bounds.hoodZipY;
  if (!opening || opening.rails || seam === undefined || !['neckline', 'full-front', 'free'].includes(opening.attachment)) return undefined;
  if (Math.abs(opening.start.x - centerFrontX(bounds)) > 30 || Math.abs(opening.start.y - seam) >= opening.width) return undefined;
  const route = zipRoute(opening), from = route.at(0), to = route.at(1);
  const down = to.y - from.y, lean = (to.x - from.x) / down;
  if (down < .35) return undefined;
  const edge = detail.buttonRow ? buttonMouth(detail) : openingGapProfile(detail, opening.width, route.length).halfGap(0) + opening.width * ZIP_TAPE;
  const [left, right] = [route.at(0, -edge), route.at(0, edge)].map(point => ({ x: point.x + (seam - point.y) * lean, y: seam })).sort((a, b) => a.x - b.x);
  return { left, right };
}

/** Sample the front collar band beside the tape, ignoring the rear band above it. */
function tshirtFrontThroat(bounds: DetailBounds, width: number, detail?: GarmentDetail) {
  if (!bounds.tshirtFront) return undefined;
  const neck = bounds.openingGeometry?.panels.find(panel => panel.id === 'neck')?.polygons;
  if (!neck?.length) {
    const body = bounds.openingGeometry?.panels.find(panel => panel.id === 'base')?.polygons;
    // The rear neck edge can be a separate island at centre front.
    // Use the start of the torso interval, which continues to the bottom.
    return bounds.necklineY ?? (body?.length ? intersections(body, centerFrontX(bounds), 'x').at(-2) : undefined);
  }

  const x = centerFrontX(bounds);
  const tapeEdge = width * (ZIP_TAPE + .025);
  // A placket keeps its place at the neck while its edges fall apart.
  const mouth = detail && !detail.buttonRow && zipTapeMouth(detail, ZIP_TAPE);
  const halfWidth = mouth ? (mouth.right.x - mouth.left.x) / 2 : tapeEdge;
  const throats = [x - halfWidth, x, x + halfWidth].flatMap(probe => {
    const edges = intersections(neck, probe, 'x');
    const front = edges.at(-2);
    return front !== undefined && (edges.length >= 4 || (bounds.necklineY ?? front) - front < 90) ? [front] : [];
  });
  if (bounds.polo) {
    const throat = openingAnchorY(bounds);
    if (throat !== undefined) return throat;
  }
  return throats.length ? Math.min(...throats) : bounds.necklineY;
}
/** Extend the insertion to the actual neck edge across the tape width, not a flat cap at its centre. */
export function openingNecklineReach(detail: GarmentDetail, bounds: DetailBounds): number {
  const opening = detail.opening;
  const geometry = bounds.openingGeometry;
  // Curved zips are joined along their own first stretch by zipEdgeFit.
  if (!opening || !geometry || opening.curve?.length) return 0;
  if (bounds.tshirtFront && isCenterFrontOpening(opening, bounds) && (opening.frontNeckJoin || bounds.polo)) return 0;
  // Hood lining is drawn over the shell. The top of that shell is the crown,
  // whereas a centre-front zip starts at the measured lower face opening.
  if ((bounds.hoodOpeningY ?? bounds.hoodZipY) !== undefined && ['neckline', 'full-front'].includes(opening.attachment)) return 0;
  const neck = geometry.panels.filter(panel => panel.role === 'neck').flatMap(panel => panel.polygons);
  if (!neck.length && !['neckline', 'full-front'].includes(opening.attachment)) return 0;
  const length = distance(opening.start, opening.end);
  if (!length) return 0;
  const axis = { x: (opening.end.x - opening.start.x) / length, y: (opening.end.y - opening.start.y) / length };
  const local = new DOMMatrix([axis.y, -axis.x, axis.x, axis.y, 0, 0]).translate(-opening.start.x, -opening.start.y);
  const localNeck = transformOpeningPolygons(neck.length ? neck : geometry.fabric, local);
  const central = intersections(localNeck, 0, 'x');
  if (!central.some(y => Math.abs(y) <= opening.width)) return 0;
  const profile = openingGapProfile(detail, opening.width, length);
  const radius = profile.halfGap(0) + opening.width * .5;
  const localFabric = transformOpeningPolygons(geometry.fabric, local);
  let top = 0;
  for (let i = 0; i <= 24; i++) {
    const hits = intersections(localFabric, -radius + 2 * radius * i / 24, 'x');
    // Select the torso interval, not a disconnected rear neck band.
    const intervals: number[][] = [];
    for (let j = 0; j + 1 < hits.length; j += 2) {
      const previous = intervals.at(-1);
      if (previous && hits[j] - previous[1] <= 3) previous[1] = hits[j + 1];
      else intervals.push([hits[j], hits[j + 1]]);
    }
    const torso = intervals.filter(([a, b]) => a <= length / 2 && b >= length / 2).sort((a, b) => b[1] - a[1])[0];
    if (torso) top = Math.min(top, torso[0]);
  }
  return Math.max(0, -top) + 2;
}

export interface ZipEdgeFit {
  /** How far the tape runs on past each end, so its whole width meets the edge. */
  top: number; bottom: number;
  /** Where the slider can sit without leaving the fabric. */
  enter: number;
  region: MultiPolygon;
  /** The tape as sewn: everything drawn for the zip stays inside this shape. */
  footprint: MultiPolygon;
}
const fitCache = new WeakMap<OpeningGeometry, Map<string, ZipEdgeFit | undefined>>();
const contains = (polygons: MultiPolygon, point: OpeningPoint) => {
  const hits = intersections(polygons, point.y, 'y').filter(x => x < point.x);
  return hits.length % 2 === 1;
};

const regionCache = new WeakMap<OpeningGeometry, { hood?: MultiPolygon; body?: MultiPolygon; top?: MultiPolygon }>();
/** A hood lies over the body, so a zip belongs to one or the other and stops at the seam between them. */
function zipRegion(route: ReturnType<typeof zipRoute>, geometry: OpeningGeometry, imported = false): MultiPolygon {
  const hood = geometry.panels.find(panel => panel.id === 'hood')?.polygons;
  let cache = regionCache.get(geometry);
  if (!cache) regionCache.set(geometry, cache = {});
  if (!hood?.length) {
    if (!geometry.aperture?.length) return geometry.fabric;
    // The neck hole shows the inside back, except where the front collar lies over it.
    const collar = geometry.panels.filter(panel => panel.role === 'neck').map(panel => panel.polygons);
    return cache.top ??= polygonClipping.difference(geometry.fabric, collar.length ? polygonClipping.difference(geometry.aperture, ...collar) : geometry.aperture);
  }
  const middle = route.at(route.length / 2);
  if (contains(hood, middle)) return cache.hood ??= geometry.aperture?.length ? polygonClipping.difference(hood, geometry.aperture) : hood;
  // An upload's cloth is already joined across the drawn seams; its separate panels leave the old waist line showing.
  if (imported) return cache.body ??= polygonClipping.difference(geometry.fabric, hood);
  const shell = geometry.panels.filter(panel => panel.id !== 'hood').map(panel => panel.polygons);
  return cache.body ??= shell.length ? polygonClipping.difference(polygonClipping.union(shell[0], ...shell.slice(1)), hood) : geometry.fabric;
}

/** Joins a zip to the shoulder, neck, hood seam or hem it starts from, at any angle and along any path.
 * Straight centre-front zips keep their own collar and hood joins. */
export function zipEdgeFit(detail: GarmentDetail, bounds: DetailBounds): ZipEdgeFit | undefined {
  const opening = detail.opening, geometry = bounds.openingGeometry;
  // A zip drawn with the garment already ends on its drawn edges.
  if (!opening || opening.rails || !geometry?.fabric.length || detail.customAsset) return undefined;
  if (isCenterFrontOpening(opening, bounds) && (bounds.tshirtFront || bounds.polo || bounds.hoodZipY !== undefined)) return undefined;
  const key = JSON.stringify([opening.start, opening.end, opening.curve, opening.width, opening.attachment, openingOpenAmount(detail), detail.zipBottomOpening, detail.variant === 'zip-06']);
  let cache = fitCache.get(geometry);
  if (!cache) fitCache.set(geometry, cache = new Map());
  if (cache.has(key)) return cache.get(key);
  let fit: ZipEdgeFit | undefined;
  if (openingNecklineReach(detail, bounds) === 0) try {
    const route = zipRoute(opening), { length } = route, { width } = opening;
    const profile = openingGapProfile(detail, width, length);
    let region = zipRegion(route, geometry, bounds.imported), stops = false;
    if (geometry.pieces) {
      // On a drawn garment the zip stops at the seam it was drawn up to: the yoke or flap past its end stays whole.
      const beside = [.12, .3, .5, .7, .88].flatMap(part => { const a = route.at(length * part), b = route.at(length * part + 1); return [-1, 1].map(side => ({ x: a.x - (b.y - a.y) * side * width, y: a.y + (b.x - a.x) * side * width })); });
      const past = [-1, length + 1].map(at => { const end = route.at(at < 0 ? 0 : length), next = route.at(at); return { x: end.x + (next.x - end.x) * width * .6, y: end.y + (next.y - end.y) * width * .6 }; });
      const ends = geometry.pieces.filter(piece => past.some(point => contains(piece, point)) && !beside.some(point => contains(piece, point)));
      if (ends.length) { region = polygonClipping.difference(region, ...ends); stops = true; }
    }
    const samples = Array.from({ length: 25 }, (_, i) => i / 12 - 1);
    const run = (bottom: boolean) => {
      const origin = route.at(bottom ? length : 0), beyond = route.at(bottom ? length + 1 : -1);
      const outward = { x: beyond.x - origin.x, y: beyond.y - origin.y };
      const radius = profile.halfGap(bottom ? length : 0) + width * ZIP_TAPE;
      // Local x runs across the tape, local y runs back along the zip from this end.
      const local = transformOpeningPolygons(region, new DOMMatrix([-outward.y, -outward.x, outward.x, -outward.y, 0, 0]).translate(-origin.x, -origin.y));
      const exits = samples.map(sample => {
        const hits = intersections(local, sample * radius, 'x');
        const intervals: number[][] = [];
        for (let i = 0; i + 1 < hits.length; i += 2) {
          const previous = intervals.at(-1);
          if (previous && hits[i] - previous[1] <= 3) previous[1] = hits[i + 1];
          else intervals.push([hits[i], hits[i + 1]]);
        }
        const inside = intervals.find(([, to]) => to > width * .6);
        return inside && inside[0] < width * 3 ? -inside[0] : undefined;
      });
      const known = exits.filter(value => value !== undefined);
      const center = exits[12];
      const attached = center !== undefined && (center <= width * .5 || known.some(value => value < 0));
      const hardware = exits.slice(9, 16).filter(value => value !== undefined);
      // An edge almost in line with the zip would pull the tape along it, so the reach follows the centre.
      return { extra: attached ? Math.max(0, Math.min(Math.max(...known), Math.max(0, center!) + radius * (stops ? .4 : 1.9))) + 2 : 0,
        enter: hardware.length ? Math.max(0, -Math.min(...hardware)) : 0 };
    };
    const top = run(false), bottom = run(true);
    const footprint = polygonClipping.intersection(region, openingGap(detail, width * ZIP_TAPE, top.extra, bottom.extra));
    // Keep the pieces the zip actually passes through, not a neighbouring panel its extension grazes.
    const pieces = footprint.filter(piece => openingArea(polygonClipping.intersection([piece], openingGap(detail, width * ZIP_TAPE, 0, 0))) > 1);
    if (pieces.length) fit = { top: top.extra, bottom: bottom.extra, enter: Math.min(top.enter, length / 2), region, footprint: pieces };
  } catch { fit = undefined; }
  if (cache.size > 60) cache.delete(cache.keys().next().value!);
  cache.set(key, fit);
  return fit;
}

function nearestEdge(region: MultiPolygon, point: OpeningPoint) {
  let nearest = point, gap = Infinity, normal = { x: 0, y: 0 };
  for (const polygon of region) for (const ring of polygon) for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1], dx = ring[i][0] - ax, dy = ring[i][1] - ay, size = dx * dx + dy * dy;
    const t = size ? Math.max(0, Math.min(1, ((point.x - ax) * dx + (point.y - ay) * dy) / size)) : 0;
    const candidate = { x: ax + dx * t, y: ay + dy * t }, reach = distance(candidate, point);
    if (size && reach < gap) { gap = reach; nearest = candidate; const long = Math.sqrt(size); normal = { x: -dy / long, y: dx / long }; }
  }
  return { nearest, gap, normal };
}
/** The way into the fabric from a point on its edge; nothing for a point inside. */
function inwardAt(region: MultiPolygon, point: OpeningPoint): OpeningPoint | undefined {
  const { nearest, gap, normal } = nearestEdge(region, point);
  if (gap > 4) return undefined;
  const side = [1, -1].find(sign => contains(region, { x: nearest.x + normal.x * 6 * sign, y: nearest.y + normal.y * 6 * sign }));
  return side && { x: normal.x * side, y: normal.y * side };
}
export const ZIP_EDGE_SNAP = 26;
/** Room a zip needs on the inside of a turn: its tape, with enough over for the zip to open. */
const zipHalfWidth = (opening: GarmentOpening) => opening.width * .9;
/** The centre front of a neck without a hood, which a zip leaves straight down before it bends. */
function neckMiddle(detail: GarmentDetail, bounds: DetailBounds): OpeningPoint | undefined {
  const x = centerFrontX(bounds), hole = bounds.openingGeometry?.aperture;
  const y = bounds.tshirtFront ? tshirtFrontThroat(bounds, detail.opening!.width)
    : bounds.hoodZipY === undefined && hole?.length ? intersections(hole, x, 'x').at(-1) : undefined;
  return y === undefined ? undefined : { x, y };
}
const squareStart = (detail: GarmentDetail, bounds: DetailBounds, start: OpeningPoint): ZipInward | undefined => {
  const middle = neckMiddle(detail, bounds);
  return middle && Math.abs(start.x - middle.x) < 14 && Math.abs(start.y - middle.y) < 60 ? { x: 0, y: 1, lean: .06 } : undefined;
};
/** Give a zip one of the ready-made paths, joined cleanly where it starts. */
export function shapeOpening(detail: GarmentDetail, bounds: DetailBounds, shape: ZipShape): GarmentDetail {
  if (!detail.opening) return detail;
  return squareOpening({ ...detail, opening: { ...detail.opening, curve: zipShape(detail.opening, shape) } }, bounds);
}
function squareOpening(detail: GarmentDetail, bounds: DetailBounds): GarmentDetail {
  const opening = detail.opening, first = opening?.curve?.[0];
  if (!opening?.curve || !first?.outgoing) return detail;
  const outgoing = enterZip(first, first.outgoing, squareStart(detail, bounds, first));
  return outgoing === first.outgoing ? detail : sync({ ...detail, opening: { ...opening, curve: [{ ...first, outgoing }, ...opening.curve.slice(1)] } }, bounds);
}
/** Round a path through its points, and cross the seams at its ends cleanly. */
function sewnPath(detail: GarmentDetail, bounds: DetailBounds, points: ZipAnchor[], around?: number) {
  const region = bounds.openingGeometry?.fabric.length ? zipRegion(zipRoute(detail.opening!), bounds.openingGeometry) : undefined;
  return fitZipCurve(points, zipHalfWidth(detail.opening!), around, region && [squareStart(detail, bounds, points[0]) ?? inwardAt(region, points[0]), inwardAt(region, points.at(-1)!)]);
}
/** Move one point of a zip path. Presets and straight zips turn into a custom path. */
export function moveZipPoint(detail: GarmentDetail, bounds: DetailBounds, index: number, point: OpeningPoint, snap = ZIP_EDGE_SNAP): GarmentDetail {
  const opening = detail.opening;
  if (!opening || opening.rails || !finite(point)) return detail;
  const points = zipPathPoints(opening), last = points.length - 1, end = index === last, from = points[index];
  if (!from) return detail;
  const geometry = bounds.openingGeometry, region = geometry?.fabric.length ? zipRegion(zipRoute(opening), geometry) : undefined;
  const catches = index === 0 || end ? snap : 0, middle = bounds.imported ? centerFrontX(bounds) : (bounds.minX + bounds.maxX) / 2;
  // Points stay on the garment. Ends also catch the nearest edge, so they stay sewn to it.
  const place = (at: OpeningPoint): OpeningPoint => {
    if (!region) return at;
    const edge = nearestEdge(region, at), placed = edge.gap <= catches || !contains(region, at) ? edge.nearest : at;
    const neck = index === 0 && snap ? neckMiddle(detail, bounds) : undefined;
    if (neck && Math.abs(placed.x - neck.x) < snap * 1.6 && Math.abs(placed.y - neck.y) < 60) return neck;
    // The start catches the centre of the hood seam, where the hood opens into the zip.
    return index === 0 && snap && bounds.hoodZipY !== undefined && Math.abs(placed.y - bounds.hoodZipY) < 12 && Math.abs(placed.x - middle) < snap * 1.6
      ? { x: middle, y: bounds.hoodZipY } : { x: placed.x, y: placed.y };
  };
  // Moving an end keeps a preset's own shape.
  if ((index === 0 || end) && !(opening.curve && opening.curve.length > 2)) {
    const moved = { ...opening, [end ? 'end' : 'start']: place(point) };
    return sync({ ...detail, opening: { ...moved, curve: refitZipCurve(opening, moved) } }, bounds);
  }
  const along = [0];
  for (let i = 1; i <= last; i++) along.push(along[i - 1] + distance(points[i - 1], points[i]));
  const shift = (anchor: ZipAnchor, x: number, y: number): ZipAnchor => ({ x: anchor.x + x, y: anchor.y + y,
    incoming: anchor.incoming && { x: anchor.incoming.x + x, y: anchor.incoming.y + y }, outgoing: anchor.outgoing && { x: anchor.outgoing.x + x, y: anchor.outgoing.y + y } });
  // A zip cannot fold flat. When a move would crease it, the points beside it follow along like cord.
  const follow = (at: OpeningPoint, share: number) => {
    const target = place(at), x = target.x - from.x, y = target.y - from.y;
    const moved = points.map((anchor, i) => {
      if (i === index) return shift(anchor, x, y);
      if (i === 0 || i === last || !share) return anchor;
      const weight = share * (i < index ? along[i] / along[index] : (along[last] - along[i]) / (along[last] - along[index]));
      return shift(anchor, x * weight, y * weight);
    });
    return sewnPath(detail, bounds, moved, share ? undefined : index);
  };
  const half = zipHalfWidth(opening), limit = Math.min(half, zipClearance({ start: points[0], end: points[last], curve: points }, half) - .5);
  for (const share of [0, .2, .4, .6, .8, 1]) {
    const tried = follow(point, share);
    if (tried.clear >= limit) return withZipPath(detail, bounds, tried.curve);
  }
  if (index === 0 || end) {
    // The whole path swings round with an end it cannot bend far enough to reach.
    const moved = { start: end ? points[0] : place(point), end: end ? place(point) : points[last] };
    const swung = refitZipCurve({ start: points[0], end: points[last], curve: points }, moved);
    const tried = swung && sewnPath(detail, bounds, swung);
    if (tried && tried.clear >= limit) return withZipPath(detail, bounds, tried.curve);
  }
  // Past that it stops at the tightest turn the tape can make.
  let near = 0, far = 1, best: ZipAnchor[] | undefined;
  for (let i = 0; i < 6; i++) {
    const t = (near + far) / 2, tried = follow({ x: from.x + (point.x - from.x) * t, y: from.y + (point.y - from.y) * t }, 1);
    if (tried.clear >= limit) { near = t; best = tried.curve; } else far = t;
  }
  return best ? withZipPath(detail, bounds, best) : detail;
}
/** Add a point halfway along the stretch after `index`. */
export function addZipPoint(detail: GarmentDetail, bounds: DetailBounds, index: number): GarmentDetail {
  const points = detail.opening ? zipPathPoints(detail.opening) : [];
  if (points.length < 2 || points.length >= MAX_ZIP_POINTS || !points[index + 1]) return detail;
  const stretch = zipRoute({ start: points[index], end: points[index + 1], curve: [points[index], points[index + 1]] });
  const middle = stretch.at(stretch.length / 2);
  return withZipPath(detail, bounds, sewnPath(detail, bounds, [...points.slice(0, index + 1), middle, ...points.slice(index + 1)], index + 1).curve);
}
export function removeZipPoint(detail: GarmentDetail, bounds: DetailBounds, index: number): GarmentDetail {
  const points = detail.opening ? zipPathPoints(detail.opening) : [];
  if (points.length <= 3 || index <= 0 || index >= points.length - 1) return detail;
  return withZipPath(detail, bounds, sewnPath(detail, bounds, points.filter((_, i) => i !== index)).curve);
}
function withZipPath(detail: GarmentDetail, bounds: DetailBounds, curve: ZipAnchor[]): GarmentDetail {
  const place = ({ x, y }: OpeningPoint) => ({ x, y });
  return sync({ ...detail, opening: { ...detail.opening!, curve, start: place(curve[0]), end: place(curve.at(-1)!) } }, bounds);
}

export function openingGap(detail: GarmentDetail, padding = 0, reach = 2, tail = 2): MultiPolygon {
 const opening=detail.opening!,route=zipRoute(opening),height=route.length;
 if(height<.001)return [];
 const profile=openingGapProfile(detail,opening.width,height);
 const stations=[-reach,...Array.from({length:97},(_,i)=>height*i/96),...profile.stations,height+tail].sort((a,b)=>a-b);
 const point=(y:number,side:number):[number,number]=>{const p=route.at(y,side*(profile.halfGap(y)+padding));return[p.x,p.y]};
 const ring=[...stations.map(y=>point(y,-1)),...stations.slice().reverse().map(y=>point(y,1))];
 return [[ [...ring,ring[0]] ]];
}

/** Close the topology cut through seam allowances hidden above and below a separating zip. */
export function panellingFullZipCut(details: GarmentDetail[], bounds: DetailBounds) {
  const full = details.find(detail => detail.opening?.attachment === 'full-front' && isCenterFrontOpening(detail.opening, bounds));
  if (!full?.opening) return '';
  const tape = ZIP_TAPE;
  return openingPolygonPath(openingGap(full, full.opening.width * tape, 2048, 2048));
}
function sync(detail: GarmentDetail, bounds: DetailBounds): GarmentDetail {
  const opening = detail.opening!;
  return { ...detail, x: ((opening.start.x + opening.end.x) / 2 - bounds.minX) / (bounds.maxX - bounds.minX),
    y: ((opening.start.y + opening.end.y) / 2 - bounds.minY) / (bounds.maxY - bounds.minY),
    rotation: (Math.atan2(opening.end.y - opening.start.y, opening.end.x - opening.start.x) * 180 / Math.PI - 90 + 360) % 360 };
}
/** The inner collar contour ends at the real throat opening. The outer
 * polo contour also contains the old button placket, which is not an anchor. */
export function openingAnchorY(bounds:DetailBounds):number|undefined {
  if (bounds.hoodZipY !== undefined) return bounds.hoodZipY;
  if(bounds.polo){
    if(Number.isFinite(bounds.openingGeometry?.poloOpeningY))return bounds.openingGeometry!.poloOpeningY;
    const holes=bounds.openingGeometry?.panels.filter(panel=>panel.role==='neck').flatMap(panel=>panel.polygons.flatMap(polygon=>polygon.slice(1)))??[];
    const central=holes.filter(ring=>Math.min(...ring.map(p=>p[0]))<(bounds.minX+bounds.maxX)/2&&Math.max(...ring.map(p=>p[0]))>(bounds.minX+bounds.maxX)/2);
    if(central.length)return Math.max(...central.flatMap(ring=>ring.map(p=>p[1])));
  }
  return bounds.necklineY;
}
export function createOpening(detail: GarmentDetail, bounds: DetailBounds, placement: OpeningPlacement): GarmentDetail {
  if (detail.type !== 'zip' && !detail.buttonRow || detail.customAsset) return detail;
  const geometry = bounds.openingGeometry;
  const fabric = geometry?.fabric ?? [];
  // Each leg is its own panel, so trousers are measured across both.
  const body = (bounds.trousers ? undefined : geometry?.panels.find(panel => panel.role === 'body')?.polygons) ?? fabric;
  // Measure the body itself: the garment's box can include artwork that sits outside it.
  const across = body.flatMap(polygon => polygon[0].map(point => point[0]));
  const left = across.length ? Math.max(bounds.minX, across.reduce((a, b) => Math.min(a, b))) : bounds.minX;
  const right = across.length ? Math.min(bounds.maxX, across.reduce((a, b) => Math.max(a, b))) : bounds.maxX;
  const center = ['neckline', 'full-front'].includes(placement) ? centerFrontX(bounds) : (left + right) / 2;
  const vertical = intersections(fabric, center, 'x');
  const bottom = vertical.at(-1) ?? bounds.maxY;
  // Ignore rear-band islands and merge sampling-scale joins between neck/body/hem.
  const intervals: number[][] = [];
  for (let i = 0; i + 1 < vertical.length; i += 2) {
    const previous = intervals.at(-1);
    if (previous && vertical[i] - previous[1] <= 3) previous[1] = vertical[i + 1];
    else intervals.push([vertical[i], vertical[i + 1]]);
  }
  const torso = intervals.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))[0];
  const original = detailPlacement(detail.opening?.start ? detail : { ...detail, opening: undefined }, bounds);
  const nominalWidth = detail.opening?.width ?? original.width;
  const width = Math.max(12, Math.min(nominalWidth, 80));
  const frontThroat = ['neckline', 'full-front'].includes(placement) ? tshirtFrontThroat(bounds, detail.opening?.width ?? width) : undefined;
  const top = frontThroat ?? bounds.hoodZipY ?? bounds.hoodOpeningY ?? (bounds.polo ? openingAnchorY(bounds) : undefined) ?? torso?.[0] ?? bounds.necklineY ?? bounds.minY;
  const height = bottom - top;
  let start = { x: center, y: top }, end = { x: center, y: top + height * .32 };
  if (placement === 'full-front') end.y = bottom;
  if (bounds.trousers && placement === 'neckline') {
    // A fly: from the waist seam down the front rise. The seam itself is a hairline between the legs.
    start.y = intersections(fabric, center + 16, 'x')[0] ?? top;
    end.y = start.y + (bounds.maxY - start.y) * .16;
  }
  if (placement === 'hem') { start.y = bottom; end.y = bottom - height * .27; }
  if (placement === 'shoulder') {
    const x = left + (right - left) * .22;
    start = { x, y: intersections(body, x, 'x')[0] ?? bounds.minY };
    end = { x: x + (center - x) * .3, y: start.y + height * .19 };
  }
  if (placement === 'side-seam') {
    const y = bounds.trousers ? bounds.minY + (bounds.maxY - bounds.minY) * .2 : top + height * .65;
    start = { x: intersections(body, y, 'y').at(-1) ?? bounds.maxX, y };
    end = { x: start.x - (right - left) * .22, y: y - (bounds.trousers ? 0 : height * .08) };
  }
  if (placement === 'free') {
    const radians = detailRotation(detail) * Math.PI / 180;
    const cx = original.left + original.width / 2, cy = original.top + original.height / 2;
    start = { x: cx + Math.sin(radians) * original.height / 2, y: cy - Math.cos(radians) * original.height / 2 };
    end = { x: cx - Math.sin(radians) * original.height / 2, y: cy + Math.cos(radians) * original.height / 2 };
  }
  const defaults: OpeningDefaults = { start, end, width, attachment: placement, facingColor: detail.fill };
  const frontNeckJoin = frontThroat !== undefined && isCenterFrontOpening(defaults, bounds) ? true : undefined;
  return sync({ ...detail, lockProportions: false, opening: { ...defaults, version: 1, closure: 'zip', defaults: structuredClone(defaults),
    frontNeckJoin, garmentAnchor:{x:center,y:frontNeckJoin ? frontThroat! : openingAnchorY(bounds)??top} } }, bounds);
}
/** Move a zip to another start, keeping the path the customer drew. */
export function placeOpening(detail: GarmentDetail, bounds: DetailBounds, placement: OpeningPlacement): GarmentDetail {
  const placed = createOpening(detail, bounds, placement);
  if (!placed.opening || !detail.opening?.curve?.length) return placed;
  return squareOpening({ ...placed, opening: { ...placed.opening, curve: refitZipCurve(detail.opening, placed.opening) } }, bounds);
}
/** Zips added to a drawn garment used to lie on top of it, hung from its highest point. Sew such a zip in where it was put. */
function sewLaidOnZip(detail: GarmentDetail, bounds: DetailBounds): GarmentDetail | undefined {
  const opening = detail.opening!, previous = opening.garmentAnchor, base = openingAnchorY(bounds);
  if (!previous || base === undefined || !bounds.openingGeometry?.fabric.length || Math.abs(previous.y - bounds.minY) > 8 || base - bounds.minY < 24) return undefined;
  const x = centerFrontX(bounds), anchor = { x, y: base }, hem = bounds.hemY ?? bounds.maxY;
  const straight = !opening.curve?.length && Math.abs(opening.start.x - opening.end.x) <= 12 && Math.abs(opening.start.x - x) < 60;
  if (!straight) return { ...detail, opening: { ...opening, garmentAnchor: anchor } };
  const untouched = Math.abs(opening.start.y - previous.y) < 2, start = untouched || Math.abs(opening.start.y - base) < 160 ? anchor : { x, y: opening.start.y };
  const full = opening.end.y > hem - 60, length = Math.max(opening.end.y - opening.start.y, opening.width * 1.5);
  const end = { x, y: full ? hem : Math.min(hem, untouched ? start.y + length : Math.max(opening.end.y, start.y + opening.width * 1.5)) }, attachment = full ? 'full-front' as const : opening.attachment;
  return sync({ ...detail, opening: { ...opening, attachment, start, end, garmentAnchor: anchor, defaults: { ...opening.defaults, attachment, start, end } } }, bounds);
}
/** Move attached hardware with a new fit without resetting its chosen length or width. */
export function reanchorOpening(detail:GarmentDetail,bounds:DetailBounds):GarmentDetail{
 let opening=detail.opening;
 if(!opening||!['neckline','full-front'].includes(opening.attachment))return detail;
 const span = Math.round(bounds.maxX - bounds.minX);
 if (detail.buttonRow && (Math.abs((detail.buttonRow.span ?? 0) - span) > 2 || Boolean(detail.buttonRow.collar) !== Boolean(bounds.polo) || detail.buttonRow.collarSize !== collarSize(bounds))) detail = { ...detail, buttonRow: { ...detail.buttonRow, span, collarSize: collarSize(bounds), collar: bounds.polo ? true : undefined } };
 if (detail.buttonRow) { const band = neckbandDepth(bounds, opening.start.x, opening.start.y) || undefined; if (Math.abs((detail.buttonRow.band ?? 0) - (band ?? 0)) > 2) detail = { ...detail, buttonRow: { ...detail.buttonRow, band } }; }
 if (detail.variant === 'zip-05' && detail.zipBottomOpening !== undefined) detail = { ...detail, variant: 'zip-06' };
 if (bounds.imported) { const sewn = sewLaidOnZip(detail, bounds); if (sewn) return sewn; }
 const previous=opening.garmentAnchor;
 const storedCenter = previous?.x ?? (bounds.minX + bounds.maxX) / 2;
 const followsCenter = Math.abs(opening.start.x - storedCenter) <= 12 && Math.abs(opening.start.x - opening.end.x) <= 12 && !opening.curve?.length;
 if (bounds.tshirtFront && followsCenter && opening.width === opening.defaults.width) {
   const span = centerTorsoSpan(bounds.openingGeometry, centerFrontX(bounds), bounds.minY + (bounds.maxY - bounds.minY) * .55);
   const width = Math.max(12, Math.min(detailPlacement({ ...detail, opening: undefined }, bounds).width, 80));
   if (span !== undefined && width > opening.width && Math.abs(opening.width - Math.max(12, span * .055)) < .1) {
     opening = { ...opening, width, defaults: { ...opening.defaults, width } };
     detail = sync({ ...detail, opening }, bounds);
   }
 }
 const frontThroat = isCenterFrontOpening(opening, bounds) || followsCenter ? tshirtFrontThroat(bounds, opening.width, detail) : undefined;
 // A curved or turned zip is still sewn at the throat, not at the bottom of the neckband.
 const shapedThroat = frontThroat === undefined ? tshirtFrontThroat(bounds, opening.width) : undefined;
 const base = openingAnchorY(bounds) ?? bounds.minY;
 const atThroat = shapedThroat !== undefined && previous && (Math.abs(previous.y - shapedThroat) < Math.abs(previous.y - base) ||
   Math.abs(opening.start.x - centerFrontX(bounds)) <= 12 && Math.abs(opening.start.y - previous.y) < 12);
 const throat = frontThroat ?? (atThroat ? shapedThroat : undefined);
 const anchor={x:throat === undefined && !bounds.imported ? (bounds.minX+bounds.maxX)/2 : centerFrontX(bounds),y:throat??base};
 // A saved opening can already carry the join flag while its start still
 // sits above the current collar (for example after changing necklines).
 if (frontThroat !== undefined && (!opening.frontNeckJoin || (bounds.tshirtFront && bounds.polo && opening.start.y < frontThroat - .5))) {
   const endY = opening.attachment === 'full-front' ? (intersections(bounds.openingGeometry!.fabric, anchor.x, 'x').at(-1) ?? opening.end.y)
     : Math.max(opening.end.y, frontThroat + 20);
   return sync({...detail, opening:{...opening, frontNeckJoin:true, start:anchor, end:{x:anchor.x,y:endY},
     defaults:{...opening.defaults,start:anchor}, garmentAnchor:anchor}},bounds);
 }
 if(!previous&&!bounds.polo&&bounds.hoodZipY===undefined)return {...detail,opening:{...opening,garmentAnchor:anchor}};
 const dx=anchor.x-(previous?.x??opening.start.x),dy=anchor.y-(previous?.y??opening.start.y);
 if(Math.abs(dx)<.01&&Math.abs(dy)<.01)return detail;
 const translate=(point:OpeningPoint)=>({x:point.x+dx,y:point.y+dy});
 const end = translate(opening.end);
 if (frontThroat !== undefined && opening.end.y - (opening.start.y + dy) >= Math.max(8, opening.width * 1.2)) {
   end.y = opening.end.y;
 }
 if ((bounds.hoodZipY !== undefined || frontThroat !== undefined) && opening.attachment === 'full-front' &&
     Math.abs(opening.end.y - (bounds.hemY ?? bounds.maxY)) < opening.width + 12) end.y = bounds.hemY ?? bounds.maxY;
 return sync({...detail,opening:{...opening,start:translate(opening.start),end,curve:mapZipCurve(opening,translate),defaults:{...opening.defaults,start:translate(opening.defaults.start),end:translate(opening.defaults.end),curve:mapZipCurve(opening.defaults,translate)},garmentAnchor:anchor}},bounds);
}
export function setOpeningEndpoint(detail: GarmentDetail, bounds: DetailBounds, endpoint: 'start' | 'end', point: OpeningPoint): GarmentDetail {
  if (!detail.opening || !finite(point)) return detail;
  const original=detail.opening[endpoint],dx=point.x-original.x,dy=point.y-original.y;const curve=detail.opening.curve?.map((a,i,all)=>i===(endpoint==='start'?0:all.length-1)?{...a,x:point.x,y:point.y,incoming:a.incoming?{x:a.incoming.x+dx,y:a.incoming.y+dy}:undefined,outgoing:a.outgoing?{x:a.outgoing.x+dx,y:a.outgoing.y+dy}:undefined}:a);
  return sync({ ...detail, opening: { ...detail.opening, curve, [endpoint]: { x: point.x, y: point.y } } }, bounds);
}
export function resetOpening(detail: GarmentDetail): GarmentDetail {
  if (!detail.opening) return detail;
  const current = detail.opening;
  const saved: Partial<OpeningDefaults> = current.defaults ?? {};
  const coordinate = (value: number | undefined, fallback: number | undefined, safe: number) =>
    Number.isFinite(value) ? value! : Number.isFinite(fallback) ? fallback! : safe;
  const start = { x: coordinate(saved.start?.x, current.start?.x, 1024), y: coordinate(saved.start?.y, current.start?.y, 512) };
  const end = { x: coordinate(saved.end?.x, current.end?.x, start.x), y: coordinate(saved.end?.y, current.end?.y, start.y + 320) };
  const usableWidth = (value: number | undefined) => Number.isFinite(value) && value! >= 2 && value! <= 600;
  const placements: OpeningPlacement[] = ['neckline', 'shoulder', 'side-seam', 'hem', 'full-front', 'free'];
  const attachment = placements.includes(saved.attachment!) ? saved.attachment! : placements.includes(current.attachment) ? current.attachment : 'free';
  const facingColor = [saved.facingColor, current.facingColor, detail.fill].find(color => typeof color === 'string' && /^#[\da-f]{6}$/i.test(color)) ?? '#777777';
  // Older saved defaults may be partial; never replace complete endpoints with partial objects.
  const defaults: OpeningDefaults = { curve:saved.curve, start, end, width: usableWidth(saved.width) ? saved.width! : usableWidth(current.width) ? current.width : 32, attachment, facingColor };
  const opening: GarmentOpening = { ...current, ...defaults, defaults: structuredClone(defaults) };
  return { ...detail, opening, rotation: (Math.atan2(opening.end.y - opening.start.y, opening.end.x - opening.start.x) * 180 / Math.PI - 90 + 360) % 360 };
}
export function transformOpening(detail: GarmentDetail, bounds: DetailBounds, patch: Partial<{ x: number; y: number; width: number; height: number; rotation: number }>): GarmentDetail {
  if (!detail.opening || Object.values(patch).some(value => !Number.isFinite(value))) return detail;
  const current = detailPlacement(detail, bounds);
  const width = patch.width ?? current.width, height = patch.height ?? current.height;
  if (width < 2 || height < 2 || width > 600 || height > 4096) return detail;
  const angle = (patch.rotation ?? detailRotation(detail)) * Math.PI / 180;
  const keepNeckJoin = detail.opening.frontNeckJoin && patch.x === undefined && patch.y === undefined && patch.rotation === undefined;
  if (keepNeckJoin && height < Math.max(8, width * 1.2)) return detail;
  const lengthChange = keepNeckJoin ? (height - current.height) / 2 : 0;
  const x = bounds.minX + (patch.x ?? current.x) * (bounds.maxX - bounds.minX) - Math.sin(angle) * lengthChange;
  const y = bounds.minY + (patch.y ?? current.y) * (bounds.maxY - bounds.minY) + Math.cos(angle) * lengthChange;
  const old=detail.opening,oldAngle=Math.atan2(old.end.y-old.start.y,old.end.x-old.start.x),oldLength=distance(old.start,old.end)||1;
  const curve=mapZipCurve(old,p=>{const rx=p.x-(old.start.x+old.end.x)/2,ry=p.y-(old.start.y+old.end.y)/2;const along=(rx*Math.cos(oldAngle)+ry*Math.sin(oldAngle))*height/oldLength,cross=(-rx*Math.sin(oldAngle)+ry*Math.cos(oldAngle))*width/old.width;return{x:x-Math.sin(angle)*along-Math.cos(angle)*cross,y:y+Math.cos(angle)*along-Math.sin(angle)*cross}});
  return sync({ ...detail, opening: { ...detail.opening, width, curve,
    start: { x: x + Math.sin(angle) * height / 2, y: y - Math.cos(angle) * height / 2 },
    end: { x: x - Math.sin(angle) * height / 2, y: y + Math.cos(angle) * height / 2 } } }, bounds);
}
export function validateOpening(detail: GarmentDetail, bounds: DetailBounds): { status: 'Valid' | 'Needs Review' | 'Invalid'; reasons: string[] } {
  const opening = detail.opening;
  if (!opening) return { status: 'Needs Review', reasons: ['Overlay zip: convert explicitly to cut the garment.'] };
  if(opening.curve?.some(a=>!finite(a)||(a.incoming&&!finite(a.incoming))||(a.outgoing&&!finite(a.outgoing))))return {status:'Invalid',reasons:['Curve coordinates must be finite.']};
  if (opening.version !== 1 || !['zip', 'buttons'].includes(opening.closure) || !finite(opening.start) || !finite(opening.end) || !Number.isFinite(opening.width) || opening.width < 2 || opening.width > 600 || distance(opening.start, opening.end) < Math.max(8, opening.width * 1.2)) return { status: 'Invalid', reasons: ['The opening needs finite, distinct endpoints and a usable width smaller than its length.'] };
  const fabric = bounds.openingGeometry?.fabric;
  if (!fabric?.length) return { status: 'Needs Review', reasons: [bounds.openingGeometry?.unavailableReason ?? 'Actual garment contour geometry is not available; no fabric cut is applied.'] };
  try {
    const cut = polygonClipping.intersection(fabric, strip(opening, opening.width, false));
    const coverage = openingArea(cut) / (opening.width * zipRoute(opening).length);
    if (coverage < .12) return { status: 'Invalid', reasons: ['The opening does not intersect enough garment fabric.'] };
    const reasons: string[] = [];
    if (coverage < .8) reasons.push('The opening crosses an existing aperture or extends outside the fabric.');
    // Attachment records the creation preset, not a constraint on later moves or rotations.
    return { status: reasons.length ? 'Needs Review' : 'Valid', reasons };
  } catch { return { status: 'Invalid', reasons: ['The contour cannot produce a reliable opening.'] }; }
}
/** A zip sewn into a neckline ends along that neckline, not in a square block above it. */
export function zipNeckFit(detail: GarmentDetail, bounds: DetailBounds): ZipArtworkFit | undefined {
  const opening = detail.opening;
  if (!opening?.frontNeckJoin || detail.buttonRow || bounds.polo || bounds.imported || !bounds.tshirtFront || opening.curve?.length || opening.rails || !isCenterFrontOpening(opening, bounds)) return undefined;
  const mouth = zipTapeMouth(detail), { x: cx, y: top } = opening.start;
  if (!mouth) return undefined;
  const neck = neckEdge(bounds, top), half = (mouth.right.x - mouth.left.x) / 2, gap = Math.max(0, half - opening.width * ZIP_TAPE);
  // The neckline only falls towards the centre. Where a V's own edge gives out near its point, its slope carries on.
  const steps = 24, sides = [-1, 1].map(way => { const ys: number[] = [];
    for (let i = 0; i <= steps; i++) { const y = neck(cx + way * half * (1 - i / steps)), last = ys[i - 1], fall = i > 3 ? (last - ys[i - 4]) / 3 : 0; ys.push(last !== undefined && (y < last - .5 || y > last + half / steps * 4) ? last + Math.max(0, fall) : Math.max(top, y)); }
    return ys; });
  const at = (x: number) => { const ys = sides[x < cx ? 0 : 1], i = Math.max(0, Math.min(steps, (1 - Math.abs(x - cx) / half) * steps)), j = Math.min(steps - 1, Math.floor(i)); return ys[j] + (ys[j + 1] - ys[j]) * (i - j); };
  const line = (from: number, to: number) => Array.from({ length: 13 }, (_, i) => { const x = cx + from + (to - from) * i / 12; return [x, at(x)]; });
  const across = [...line(-half, -gap), ...line(-gap, gap).slice(1), ...line(gap, half).slice(1)], low = opening.end.y + 200;
  if (Math.max(...across.map(point => point[1])) - top > opening.width * 2.5) return undefined;
  const ring = [[cx - half - 60, at(cx - half)], ...across, [cx + half + 60, at(cx + half)], [cx + half + 60, low], [cx - half - 60, low], [cx - half - 60, at(cx - half)]];
  return { top: 0, bottom: 0, enter: Math.max(0, at(cx) - top) + 5, footprint: [[ring]], edges: [line(-half, -gap - 1.5), line(gap + 1.5, half)] };
}
/** Where a zip meets a polo: the neckline runs from each collar point straight to the top of the tape, with only the inside showing above it. */
export function poloZipThroat(detail: GarmentDetail, bounds: DetailBounds): { line: string; above: MultiPolygon } | undefined {
  const opening = detail.opening;
  if (!opening || detail.buttonRow || !bounds.polo || !bounds.tshirtFront || opening.curve?.length || !isCenterFrontOpening(opening, bounds) || !['neckline', 'full-front'].includes(opening.attachment)) return undefined;
  const mouth = zipTapeMouth(detail), points = mouth && collarPoints(bounds, opening.start.x, opening.start.y), [left, right] = points ?? [];
  if (!mouth || !left || !right || left[1] >= mouth.left.y || right[1] >= mouth.right.y || left[0] > mouth.left.x + 40 || right[0] < mouth.right.x - 40) return undefined;
  const ends: [number, number][] = [[left[0], left[1]], [mouth.left.x, mouth.left.y], [mouth.right.x, mouth.right.y], [right[0], right[1]]];
  return { line: `M${ends[0]}L${ends[1]}M${ends[3]}L${ends[2]}`, above: [[[...ends, [right[0], right[1] - 12], [left[0], left[1] - 12], ends[0]]]] };
}
export function constructOpenings(details: GarmentDetail[], bounds: DetailBounds): OpeningConstructionGeometry {
  const geometry = bounds.openingGeometry;
  const fabric = geometry?.fabric ?? [];
  const candidates = details.filter(detail => !detail.hidden && detail.opening && fabric.length);
  const single = candidates.length === 1 ? candidates[0] : undefined;
  const signature = single ? JSON.stringify([single.opening, single.buttonRow, openingOpenAmount(single), single.zipBottomOpening, bounds.polo, bounds.hoodZipY, bounds.tshirtFront]) : '';
  const cached = geometry && single ? constructionCache.get(geometry)?.get(single) : undefined;
  if (cached?.signature === signature) return cached.result;
  const active = candidates.filter(detail => validateOpening(detail, bounds).status !== 'Invalid');
  let removed: MultiPolygon = [], facing: MultiPolygon = [], inkCut: MultiPolygon = [], placketCut: MultiPolygon = [], frontBandCut: MultiPolygon = [];
  let poloJoinInk: MultiPolygon = [], standCut: MultiPolygon = [];
  for (const detail of active) {
    const opening = detail.opening!;
    const fit = zipEdgeFit(detail, bounds);
    const rise = detail.buttonRow ? buttonNeckRise(detail, bounds) : 0;
    const reach = fit ? fit.top : Math.max(rise, openingNecklineReach(detail, bounds)), tail = Math.max(2, fit?.bottom ?? 0);
    const material = fit?.region ?? fabric;
    const shirtJoin = bounds.tshirtFront && opening.frontNeckJoin && isCenterFrontOpening(opening, bounds);
    // A separating hood zip uses the full tape opening. The shirt uses that
    // construction for its attached front zips at every length.
    const hoodFullZip = bounds.hoodZipY !== undefined && opening.attachment === 'full-front' &&
      Math.abs(opening.start.x - centerFrontX(bounds)) <= 12 &&
      Math.abs(opening.start.x - opening.end.x) <= 12 && !opening.curve?.length &&
      Math.abs(opening.start.y - bounds.hoodZipY) < opening.width;
    const integratedPlacket = isIntegratedFrontZip(detail, bounds);
    // The cloth runs on a little under the tape, so no sliver shows beside it.
    const cutPadding = detail.buttonRow && bounds.hoodZipY !== undefined ? 0 : integratedPlacket || hoodFullZip ? opening.width * ZIP_TAPE - (detail.buttonRow ? 0 : 2) : 0;
    let cut = polygonClipping.intersection(material, openingGap(detail, cutPadding, Math.max(2, reach), tail));
    if (reach > 0 && !fit) {
      const neck = geometry!.panels.filter(panel => panel.role === 'neck').flatMap(panel => panel.polygons);
      const insertion = polygonClipping.intersection(neck, openingGap(detail, detail.buttonRow && bounds.hoodZipY !== undefined ? 0 : detail.buttonRow && isSplit(detail) ? 30 : opening.width * .45, reach));
      if (insertion.length) cut = polygonClipping.union(cut, insertion);
    }
    // Only the front neckline moves with the buttons; the back collar behind it stays whole.
    const front = detail.buttonRow && belowNeckline(detail, bounds);
    if (front) cut = polygonClipping.intersection(cut, front);
    if (detail.buttonRow && bounds.polo) { const stand = collarStandGap(detail); if (stand.length) { cut = polygonClipping.union(cut, stand); standCut = polygonClipping.union(standCut, stand); } }
    const throat = poloZipThroat(detail, bounds);
    if (throat) cut = polygonClipping.union(cut, throat.above);
    removed = removed.length ? polygonClipping.union(removed, cut) : cut;
    // Ink extends beyond filled contours; clear the entire tape footprint, not only removed fabric.
    // Seams traced from an upload are one drawing on top, so they stop at the facing beside the tape.
    let ink = fit ? fit.footprint : openingGap(detail, detail.buttonRow && isSplit(detail) ? opening.width : bounds.imported ? opening.width / 2 + (detail.buttonRow ? 2 : 9) : opening.width * ZIP_TAPE + (integratedPlacket && !detail.buttonRow ? -2 : 1), Math.max(2, reach));
    if (front) ink = polygonClipping.intersection(ink, front);
    if (shirtJoin && !bounds.polo) {
      // Let the cut reach above the stops so a traced band cannot bridge the
      // mouth. Only the collar uses this extension; the body ends at the tape.
      const collarReach = bounds.polo ? 2 : Math.max(2, rise, opening.width * .18);
      const band = openingGap(detail, cutPadding, collarReach);
      frontBandCut = polygonClipping.union(frontBandCut, front ? polygonClipping.intersection(band, front) : band);
    }
    inkCut = inkCut.length ? polygonClipping.union(inkCut, ink) : ink;
    const band = polygonClipping.intersection(material, openingGap(detail, integratedPlacket ? cutPadding : opening.width / 2 + 9, Math.max(2, reach), tail));
    facing = facing.length ? polygonClipping.union(facing, band) : band;
  }
  // Retire the stock polo placket at its original throat, independently of
  // the replacement zip's position, width or opening amount.
  const poloThroat = bounds.polo ? openingAnchorY(bounds) : undefined;
  if (poloThroat !== undefined && candidates.some(({opening}) => opening &&
    (opening.attachment === 'neckline' || opening.attachment === 'full-front' || isCenterFrontOpening(opening, bounds)))) {
      const x = centerFrontX(bounds), y = poloThroat;
      const k = collarSize(bounds) ?? 1, half = 105 * k;
      const bottom = Math.max(y + 150, bounds.necklineY ?? y);
      const lowerHalf = 58 * k;
      const local: MultiPolygon = [[[[x-half,y],[x+half,y],[x+lowerHalf,bottom],[x-lowerHalf,bottom],[x-half,y]]]];
      // The original placket's topstitch can sit just above the fabric seam.
      // Clear that ink separately so the repair fabric never climbs into the collar.
      const topstitch: MultiPolygon = [[[[x-half,y-12],[x+half,y-12],[x+half,y+3],[x-half,y+3],[x-half,y-12]]]];
      const left = x - 76 * k, right = x + 76 * k;
      const join: MultiPolygon = [[[[left,y],[right,y],[right,y+32*k],[left,y+32*k],[left,y]]]];
      poloJoinInk = join;
      inkCut = polygonClipping.union(inkCut, local, topstitch, join);
      placketCut = polygonClipping.union(local, [[[
        [x - 52 * k, y - 7], [x + 52 * k, y - 7], [x + 64 * k, y + 1],
        [x - 64 * k, y + 1], [x - 52 * k, y - 7],
      ]]]);
  }
  let remaining: MultiPolygon | undefined;
  let panels: Record<string, MultiPolygon> | undefined;
  // The live renderer clips original layers with `removed`; only exports/tests need full panel reconstruction.
  const poloCollar = placketCut.length ? geometry?.panels.find(panel => panel.id === 'neck')?.polygons : undefined;
  let collarCut = frontBandCut.length ? polygonClipping.union(removed, frontBandCut) : removed;
  // The traced outline also contains the old button placket. Retire only
  // its narrow tails below the collar-to-placket junction.
  const turned = active.flatMap(detail => turnedNeckline(detail, bounds));
  let collarInkCut = turned.length ? polygonClipping.union(inkCut, turned) : inkCut;
  if (poloCollar?.length) {
    const legacyInk = polygonClipping.union(
      placketCut.map(polygon => polygon.map(ring =>
        ring.map(([x, y]) => [x, Math.max(y, ring[0][1] + 13)] as [number, number]))),
      poloJoinInk,
    );
    // The traced stroke extends beyond the collar fill. Protect both the
    // collar footprint and the small amount of ink outside its perimeter.
    const strokeAllowance = 3;
    const protectedEdges = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]].map(([dx, dy]) =>
      poloCollar.map(polygon => polygon.map(ring => ring.map(([x, y]) =>
        [x + dx * strokeAllowance, y + dy * strokeAllowance] as [number, number]))));
    // The stock asset includes the button-placket tails in its fill as well.
    // Protect the collar near the throat only, where its edges meet the zip.
    const collarLimit = poloThroat! - 7;
    const center = centerFrontX(bounds), k = collarSize(bounds) ?? 1;
    // The pointed leaves slope below the throat on either side. The stock
    // button-placket tails occupy the narrow centre below that same line.
    const collarZone: MultiPolygon = [[[
      [0, 0], [2048, 0], [2048, collarLimit + 80],
      [center + 180 * k, collarLimit + 90 * k], [center + 52 * k, collarLimit],
      [center - 52 * k, collarLimit], [center - 180 * k, collarLimit + 90 * k],
      [0, collarLimit + 80], [0, 0],
    ]]];
    const collarProtection = protectedEdges.length ? polygonClipping.intersection(polygonClipping.union(protectedEdges[0],...protectedEdges.slice(1)), collarZone) : [];
    // The traced button placket contains collar-coloured fabric as well as
    // ink. Remove both below the leaves and let the body repair show through.
    let retiredPlacket = polygonClipping.difference(placketCut, collarProtection);
    if (bounds.tshirtFront) {
      // The shirt trace includes two short button-placket returns immediately
      // below the throat. They sit inside the collar protection envelope.
      const y = poloThroat!;
      const returns: MultiPolygon = [[[
        [center - 120 * k, y + 12], [center - 67 * k, y - 16 * k],
        [center + 67 * k, y - 16 * k], [center + 120 * k, y + 12],
        [center + 120 * k, y + 42 * k], [center - 120 * k, y + 42 * k],
        [center - 120 * k, y + 12],
      ]]];
      retiredPlacket = polygonClipping.union(retiredPlacket, returns);
      placketCut = polygonClipping.union(placketCut, returns);
    }
    if (standCut.length) retiredPlacket = polygonClipping.union(retiredPlacket, standCut);
    collarCut = retiredPlacket;
    collarInkCut = polygonClipping.union(retiredPlacket, polygonClipping.difference(legacyInk, collarProtection));
    // No old placket ink may show through between open buttons.
    if (standCut.length) collarInkCut = polygonClipping.union(collarInkCut, polygonClipping.intersection(removed, [[[[0, poloThroat! + 20], [2048, poloThroat! + 20], [2048, 2048], [0, 2048], [0, poloThroat! + 20]]]]));
  }
  // Transfer the old placket footprint to the body fabric before cutting the
  // zip slit. This includes the stock collar tails that extend past the torso
  // contour, so removing those tails cannot expose white triangles.
  const placketFill = placketCut.length
    ? polygonClipping.difference(polygonClipping.intersection(placketCut, fabric), removed) : [];
  const result: OpeningConstructionGeometry = { active, removed, inkCut, collarInkCut, placketFill, collarCut, facing: facing.length ? polygonClipping.difference(facing, removed) : [],
    get remaining() { return remaining ??= removed.length ? polygonClipping.difference(fabric, removed) : fabric; },
    get panels() { return panels ??= Object.fromEntries((geometry?.panels ?? []).map(panel => [panel.id, removed.length ? polygonClipping.difference(panel.polygons, removed) : panel.polygons])); } };
  if (geometry && single) {
    let cache = constructionCache.get(geometry);
    if (!cache) constructionCache.set(geometry, cache = new WeakMap());
    cache.set(single, { signature, result });
  }
  return result;
}
/** Inverse-map the actual removed fabric into each independent layer, including its ink and wash. */
export function openingLayerClip(removed: MultiPolygon, inverse = new DOMMatrix()): string {
  const viewport: MultiPolygon = [[[[0, 0], [2048, 0], [2048, 2048], [0, 2048], [0, 0]]]];
  return openingPolygonPath(polygonClipping.difference(viewport, transformOpeningPolygons(removed, inverse)));
}
