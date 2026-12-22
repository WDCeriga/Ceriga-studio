import polygonClipping from 'polygon-clipping';
import { canAcceptImportedConstruction, hasImportedGarmentView, isImportedHardware, normalizeImportedGarment, type ImportedGarment, type ImportedPart, type ImportedPoint, type ImportedViewMetadata } from './importedGarment';
import { importedGarmentFamily } from './importedGarmentMeasurements';
import { constructionRegionCategory, type ConstructionRegions } from './importedConstructionRegions';
import { structuredBackParts, type BackStructureReport } from './importedGarmentBackStructure';
import { friendlyError } from '../lib/friendlyError';

type Point = ImportedPoint;
export type EstimatedBackResult = { available: true; garment: ImportedGarment } | { available: false; reason: string };
export const estimatedBackNotice = 'ESTIMATED BACK — essential construction inferred from front geometry. Hidden rear details remain unknown. Edit or replace with a real back reference.';
const emptySvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"></svg>';
const evidence = 'User-requested estimated rear outline derived from front silhouette; not back-image evidence.';
const role = (part: ImportedPart) => (part.semanticType === 'panel' ? part.structuralRole || part.measurementRole || 'panel' : part.semanticType).toLowerCase().replace(/[_-]/g, ' ');
const box = (points: Point[]) => [Math.min(...points.map(p => p[0])), Math.min(...points.map(p => p[1])), Math.max(...points.map(p => p[0])), Math.max(...points.map(p => p[1]))];
const signedArea = (points: Point[]) => points.reduce((sum, p, i) => { const q = points[(i + 1) % points.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
const cross = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
function validOutline(points: Point[]): boolean {
  if (points.length < 3 || points.length > 4096 || !points.every(p => p.length === 2 && p.every(n => Number.isFinite(n) && n >= 0 && n <= 1)) || Math.abs(signedArea(points)) < 1e-6) return false;
  for (let i = 0; i < points.length; i++) for (let j = i + 2; j < points.length; j++) {
    if (i === 0 && j === points.length - 1) continue;
    const a = points[i], b = points[(i + 1) % points.length], c = points[j], d = points[(j + 1) % points.length];
    if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) return false;
  }
  return true;
}
function cleanOutline(points: Point[]): Point[] {
  return points.filter((p, i) => (i === 0 || p[0] !== points[i - 1][0] || p[1] !== points[i - 1][1]) && (i !== points.length - 1 || p[0] !== points[0][0] || p[1] !== points[0][1])).map(p => [...p]);
}
const path = (points: Point[]) => `M${points.map(([x, y]) => `${+(x * 2048).toFixed(4)},${+(y * 2048).toFixed(4)}`).join('L')}Z`;
const svg = (points: Point[], outline = false) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"><path d="${path(points)}" fill="${outline ? 'none' : '#000000'}"${outline ? ' stroke="#172033" stroke-width="2"' : ''}/></svg>`;

function topArcs(points: Point[], left: number, right: number) {
  const walk = (a: number, b: number) => { const result = [points[a]]; for (let i = (a + 1) % points.length; i !== b; i = (i + 1) % points.length) result.push(points[i]); return [...result, points[b]]; };
  const forward = walk(left, right), backward = walk(right, left);
  const upper = Math.max(...forward.map(p => p[1])) <= Math.max(...backward.map(p => p[1])) ? forward : backward;
  return { upper, rest: upper === forward ? backward : forward };
}
/** Replace only the upper arc between geometric anchors; the sides and hem are untouched. */
function replaceTop(points: Point[], left: number, right: number, depth: number, maximumY: number): Point[] | undefined {
  if (left === right) return;
  const { upper, rest } = topArcs(points, left, right);
  if (upper.some(p => p[1] > maximumY)) return;
  const a = upper[0], b = upper[upper.length - 1];
  const edge: Point[] = depth ? [a, [a[0] + (b[0] - a[0]) / 3, a[1] + (b[1] - a[1]) / 3 + depth], [a[0] + (b[0] - a[0]) * 2 / 3, a[1] + (b[1] - a[1]) * 2 / 3 + depth], b] : [a, b];
  return cleanOutline([...edge, ...rest.slice(1, -1)]);
}
function rearNeck(points: Point[], neck?: ImportedPart): Point[] | undefined {
  const [left, top, right, bottom] = box(points), width = right - left, height = bottom - top, middle = (left + right) / 2;
  const neckBounds = neck?.outline && validOutline(cleanOutline(neck.outline)) ? box(neck.outline) : undefined;
  const candidates = points.map((p, index) => ({ p, index })).filter(({ p }) => p[1] <= top + height * .22 && Math.abs(p[0] - middle) < width * .36);
  const pick = (side: 'left' | 'right') => candidates.filter(({ p }) => side === 'left' ? p[0] < middle : p[0] > middle).sort((a, b) => {
    if (neckBounds) return Math.hypot(a.p[0] - neckBounds[side === 'left' ? 0 : 2], a.p[1] - neckBounds[1]) - Math.hypot(b.p[0] - neckBounds[side === 'left' ? 0 : 2], b.p[1] - neckBounds[1]);
    return a.p[1] - b.p[1] || (side === 'left' ? a.p[0] - b.p[0] : b.p[0] - a.p[0]);
  })[0];
  const a = pick('left'), b = pick('right');
  if (!a || !b || b.p[0] - a.p[0] < width * .12 || b.p[0] - a.p[0] > width * .65) return;
  // A deliberately shallow technical rear neckline, not a prediction of exact neck depth.
  return replaceTop(points, a.index, b.index, Math.min(height * .012, (b.p[0] - a.p[0]) * .08), top + height * .28);
}
function rearSleevelessNeck(points: Point[]): Point[] | undefined {
  const [left, top, right, bottom] = box(points), width = right - left, height = bottom - top, middle = (left + right) / 2;
  const pick = (side: 'left' | 'right') => {
    const candidates = points.map((p, index) => ({ p, index })).filter(({ p }) => side === 'left' ? p[0] < middle : p[0] > middle);
    const shoulderY = Math.min(...candidates.map(({ p }) => p[1]));
    // Inner corners of the two strap caps, independent of winding or edge sampling.
    return candidates.filter(({ p }) => p[1] <= shoulderY + height * .015)
      .sort((a, b) => side === 'left' ? b.p[0] - a.p[0] : a.p[0] - b.p[0])[0];
  };
  const a = pick('left'), b = pick('right');
  if (!a || !b || Math.abs(a.p[1] - b.p[1]) > height * .2 || b.p[0] - a.p[0] < width * .12 || b.p[0] - a.p[0] > width * .85) return;
  const { upper, rest } = topArcs(points, a.index, b.index);
  if (upper.some(p => p[1] > top + height * .85)) return;
  const start = upper[0], end = upper[upper.length - 1];
  const frontDepth = Math.max(...upper.map(([x, y]) => y - (start[1] + (end[1] - start[1]) * (x - start[0]) / (end[0] - start[0]))));
  if (frontDepth <= height * .02) return;
  // Keep the scoop family and exposed straps, not a high crew-neck block. The depth
  // remains an explicitly estimated fraction of the observed opening, never a rear measurement.
  const depth = Math.min(frontDepth * .55, height * .32);
  const edge: Point[] = Array.from({ length: 49 }, (_, i) => {
    if (i === 0) return start;
    if (i === 48) return end;
    const angle = Math.PI * i / 48, t = (1 - Math.cos(angle)) / 2;
    return [start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t + depth * Math.sin(angle)];
  });
  return cleanOutline([...edge, ...rest.slice(1, -1)]);
}

function shoulderFastenings(source: ImportedPart[], body: ImportedPart, bodyIds: string[]): ImportedPart[] {
  const [left, top, right, bottom] = box(body.outline!), width = right - left, height = bottom - top, middle = (left + right) / 2;
  const result: ImportedPart[] = [];
  for (const part of source) {
    if (!isImportedHardware(part) || !/\b(buckle|clasp|fastenings?)\b/.test(role(part)) || ['label', 'decoration', 'button'].includes(part.semanticType)) continue;
    if (!part.outline || !validOutline(cleanOutline(part.outline)) || (part.transform && (part.transform.x !== 0 || part.transform.y !== 0 || part.transform.scale !== 1 || part.transform.rotation !== 0))) continue;
    const parent = source.find(candidate => candidate.id === part.attachmentTo);
    // A clasp may attach to a visible rear shoulder fold in the front photo. Only
    // its contact with the approved body is evidence; the lining/fold is not copied.
    if (!parent || (!bodyIds.includes(parent.id) && !/\bshoulder straps?\b/.test(role(parent)))) continue;
    const bounds = box(part.outline), centre = (bounds[0] + bounds[2]) / 2;
    if (bounds[2] - bounds[0] > width * .2 || bounds[3] - bounds[1] > height * .22 || bounds[1] < top - height * .22 || bounds[3] > top + height * .15 || Math.abs(centre - middle) < width * .15) continue;
    if (result.some(other => ((other.bounds[0] + other.bounds[2]) / 2 < middle) === (centre < middle))) continue;
    try {
      if (!polygonClipping.intersection([cleanOutline(part.outline)], [body.outline!]).length) continue;
    } catch { continue; }
    const [x0, y0, x1, y1] = bounds, radius = Math.min(x1 - x0, y1 - y0) * .16;
    const points: Point[] = [[x0 + radius, y0], [x1 - radius, y0], [x1, y0 + radius], [x1, y1 - radius], [x1 - radius, y1], [x0 + radius, y1], [x0, y1 - radius], [x0, y0 + radius]];
    result.push(geometry({ ...part, name: `${centre < middle ? 'left' : 'right'} shoulder clasp`, userFacingName: 'shoulder clasp',
      structuralRole: 'estimated shoulder clasp', measurementRole: 'shoulder fastening', semanticType: 'panel', layerKind: 'detail', structural: false,
      attachmentTo: body.id, builderCategory: 'trims-details' }, points));
  }
  return result;
}
function rearWaist(points: Point[]): Point[] | undefined {
  const [left, top, right, bottom] = box(points), height = bottom - top;
  const upper = points.map((p, index) => ({ p, index })).filter(({ p }) => p[1] <= top + height * .25);
  const a = [...upper].sort((a, b) => a.p[0] - b.p[0])[0], b = [...upper].sort((a, b) => b.p[0] - a.p[0])[0];
  if (!a || !b || b.p[0] - a.p[0] < (right - left) * .35) return;
  return replaceTop(points, a.index, b.index, 0, top + height * .25);
}
function rearHood(points: Point[]): Point[] {
  // Exterior envelope only: no front opening, drawstrings, invented centre seam or rear panels.
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (input: Point[]) => { const result: Point[] = []; for (const point of input) { while (result.length >= 2 && cross(result[result.length - 2], result[result.length - 1], point) <= 0) result.pop(); result.push(point); } return result.slice(0, -1); };
  return [...half(sorted), ...half([...sorted].reverse())];
}
function geometry(part: ImportedPart, points: Point[]): ImportedPart {
  const bounds = box(points);
  const mask = part.structuralRole === 'estimated shoulder clasp'
    ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"><path d="${path(points)}" fill="none" stroke="#000000" stroke-width="${Math.min(bounds[2] - bounds[0], bounds[3] - bounds[1]) * 2048 * .14}" stroke-linejoin="round"/></svg>`
    : svg(points);
  return { ...part, outline: points, bounds, geometryBounds: bounds, svg: mask, constructionSvg: svg(points, true), stitchSvg: emptySvg,
    seed: [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2], area: Math.abs(signedArea(points)) * 2048 * 2048,
    measurement: { unit: 'relative', width: bounds[2] - bounds[0], height: bounds[3] - bounds[1] } };
}

function assembleBody(panels: ImportedPart[], source: ImportedPart[]): Point[] | undefined {
  const polygons = panels.map(part => [cleanOutline(part.outline!)]);
  const [left, top, right, bottom] = box(polygons.flat(2));
  const width = right - left, height = bottom - top;
  try {
    let merged = polygonClipping.union(polygons[0], ...polygons.slice(1));
    if (merged.length > 1) {
      // Only observed, body-attached central closures may bridge separated front halves.
      const ids = new Set(panels.map(part => part.id));
      const clip: Point[][] = [[[left, top], [right, top], [right, bottom], [left, bottom]]];
      for (const part of source) {
        if (!/\b(zip|placket)\b/.test(role(part)) || !ids.has(part.attachmentTo ?? '') || !part.outline || !validOutline(cleanOutline(part.outline))) continue;
        if (part.transform && (part.transform.x !== 0 || part.transform.y !== 0 || part.transform.scale !== 1 || part.transform.rotation !== 0)) continue;
        const bounds = box(part.outline);
        if (bounds[2] - bounds[0] > width * .15 || bounds[3] - bounds[1] < height * .5 || Math.abs(bounds[0] + bounds[2] - left - right) > width * .3) continue;
        const bridge = polygonClipping.intersection([cleanOutline(part.outline)], clip);
        if (bridge.length) merged = polygonClipping.union(merged, bridge);
      }
    }
    if (merged.length !== 1 || merged[0].length !== 1) return;
    return cleanOutline(merged[0][0]);
  } catch {
    return;
  }
}

const tracedSilhouetteRole = 'estimated source silhouette';
const resolvedTransform = (part: ImportedPart) => !part.transform || part.transform.x === 0 && part.transform.y === 0 && part.transform.scale === 1 && part.transform.rotation === 0;

/** Semantic fills are inset trace cells, not a partition of the exterior. Use the
 * original outer contour instead of joining cells or carrying front seams over. */
function tracedBackGeometry(part: ImportedPart, points: Point[], source: ImportedPart[]): ImportedPart {
  const result = geometry(part, points);
  const hood = source.filter(item => item.semanticType === 'hood' && resolvedTransform(item) && item.outline && validOutline(cleanOutline(item.outline)));
  const neck = hood.length ? hood : source.filter(item => ['neckband', 'collar'].includes(item.semanticType) && resolvedTransform(item) && item.outline && validOutline(cleanOutline(item.outline)));
  if (!neck.length) return result;
  const [left, top, right, bottom] = box(neck.flatMap(item => item.outline!));
  const width = right - left, height = bottom - top;
  const start: Point = [left + width * .08, hood.length ? bottom - height * .16 : top + height * .15];
  const end: Point = [right - width * .08, start[1]];
  const control: Point = [(left + right) / 2, hood.length ? bottom + height * .08 : top + height * .45];
  const coordinate = (point: Point) => point.map(n => +(n * 2048).toFixed(4)).join(',');
  // The clipped, open curve is an explicitly estimated neck/hood cue, not a
  // copied opening, centre seam, lining, drawstring or extra rear panel.
  const clipId = `rear-neck-${part.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  result.constructionSvg = result.constructionSvg.replace('</svg>', `<defs><clipPath id="${clipId}"><path d="${path(points)}"/></clipPath></defs><path data-estimated-neck="${hood.length ? 'hood' : 'neck'}" d="M${coordinate(start)}Q${coordinate(control)} ${coordinate(end)}" fill="none" stroke="#172033" stroke-width="2" clip-path="url(#${clipId})"/></svg>`);
  return result;
}

function estimateTracedSilhouette(value: ImportedGarment, ink: ImportedPart[], source: ImportedPart[]): EstimatedBackResult {
  const unavailable = (reason: string): EstimatedBackResult => ({ available: false, reason: `Estimated back unavailable: ${reason}` });
  if (ink.length !== 1 || !ink[0].outline) return unavailable('a single source exterior outline is required.');
  const points = cleanOutline(ink[0].outline);
  if (!validOutline(points)) return unavailable('the source exterior outline is missing, degenerate or intersecting.');
  if (!resolvedTransform(ink[0])) return unavailable('transformed front ink needs a resolved outline first.');
  const id = 'estimated-back-1';
  if (value.parts.some(part => part.id === id)) return unavailable('estimated part IDs conflict with an existing part.');
  const fabric = source.find(part => part.semanticType === 'body') ?? ink[0];
  const part = tracedBackGeometry({ ...ink[0], id, view: 'back', name: 'Estimated back silhouette', userFacingName: 'Estimated back silhouette',
    semanticType: 'body', structuralRole: tracedSilhouetteRole, measurementRole: 'estimated silhouette', material: fabric.material, color: fabric.color,
    structural: true, layerKind: 'structural', builderCategory: 'fabric-colour', colorable: true, editableIndependently: true,
    evidence, boundary: { boundaryType: 'silhouette', confidence: .35, evidence }, attachmentTo: null, symmetryPartner: null,
    colourGroup: id, fabricGroup: id, layerOrder: value.parts.length, transform: { x: 0, y: 0, scale: 1, rotation: 0 },
  }, points, source);
  return finishEstimate(value, [part], [
    'The complete front outer contour is retained as an approximate rear silhouette, including its hood, sleeves, cuffs and hem; semantic fill cells do not define new rear panels.',
    'A neck or hood curve, where front semantic regions identify one, is an estimated rear cue only. The actual rear neckline, hood drape, seams and fit are unknown.',
    'All front ink and internal details are omitted. No pockets, hardware, stitching or hidden construction are invented.',
  ]);
}

/** Local, opt-in estimation only. It never contacts a provider or mutates the front/source record. */
export function generateEstimatedBack(value: ImportedGarment): EstimatedBackResult {
  const unavailable = (reason: string): EstimatedBackResult => ({ available: false, reason: `Estimated back unavailable: ${reason}` });
  if (hasImportedGarmentView(value, 'back')) return unavailable('a back view already exists. Upload a real back reference to replace it.');
  if (!canAcceptImportedConstruction(value) || !hasImportedGarmentView(value, 'front')) return unavailable('reviewed structural front outlines are required.');
  try {
    const structured = structuredBackParts(value);
    if (structured) return finishEstimate(value, structured.parts, [
      'Essential back anatomy is inferred from front component proportions; these are not observed rear seams.',
      'The technical exterior is simplified and smoothed before shared anatomical cuts. Raw photo texture and front ink are never copied.',
      'Source-confirmed fabric cuff tabs retain their outlines as separate regions; their rear orientation and fastening mechanism are unobserved.',
      'Rear pockets, graphics, hidden zips and unsupported decorative panels remain unknown and are omitted.',
    ], true, structured.report);
  } catch (error) {
    return unavailable(friendlyError(error, 'essential rear construction could not be generated.'));
  }
  const source = value.parts.filter(part => part.view === 'front');
  const ink = source.filter(part => part.structuralRole === 'source-ink');
  if (ink.length) return estimateTracedSilhouette(value, ink, source);
  const family = importedGarmentFamily(value.manifest.garmentType === 'other' ? value.manifest.subtype : value.manifest.garmentType);
  if (family === 'unknown') return unavailable('this garment family has no conservative rear-outline rule.');
  const excluded = /\b(pocket|flap|fly|placket|button|rivet|zip|label|decoration|belt loop|collar|neckband|yoke|lining|drawstring)\b/;
  const attachedToLining = (part: ImportedPart): boolean => {
    const visited = new Set<string>();
    let current: ImportedPart | undefined = part;
    while (current && !visited.has(current.id)) {
      if (current.semanticType === 'lining') return true;
      visited.add(current.id);
      current = source.find(candidate => candidate.id === current!.attachmentTo);
    }
    return false;
  };
  const structural = source.filter(part => part.layerKind === 'structural' && !excluded.test(role(part)) && !isImportedHardware(part) && !attachedToLining(part));
  const sleeveless = family === 'top' && /\b(tank|camisole|singlet|sleeveless|racerback|vest)\b/i.test(`${value.manifest.garmentType} ${value.manifest.subtype}`) && !structural.some(part => /\bsleeve\b/.test(role(part)));
  const main = structural.filter(part => family === 'bifurcated' ? /\b(leg|panel)\b/.test(role(part)) : family === 'skirt' ? /\b(skirt|panel)\b/.test(role(part)) : /\b(body|torso|bodice)\b/.test(role(part)));
  if (!main.length) return unavailable('the main body or leg silhouette cannot be separated confidently.');
  const bodyPanels = [...main];
  if (sleeveless) {
    const attached = new Set(main.map(part => part.id));
    const supports = structural.filter(part => !main.includes(part) && /\b(straps?|bindings?)\b/.test(role(part)));
    let remaining = supports;
    while (remaining.length) {
      const connected = remaining.filter(part => attached.has(part.attachmentTo ?? ''));
      if (!connected.length) return unavailable('the sleeveless straps or bindings lack a body attachment.');
      connected.forEach(part => { attached.add(part.id); main.push(part); });
      remaining = remaining.filter(part => !attached.has(part.id));
    }
  }
  if (!structural.every(part => main.includes(part) || /\b(body|torso|bodice|leg|panel|skirt|sleeve|cuff|hem|waistband|hood)\b/.test(role(part)))) return unavailable('an unidentified structural panel could change the rear silhouette.');
  for (const part of structural) {
    if (!part.outline || !validOutline(cleanOutline(part.outline))) return unavailable(`the ${part.name} outline is missing, degenerate or intersecting.`);
    if (part.transform && (part.transform.x !== 0 || part.transform.y !== 0 || part.transform.scale !== 1 || part.transform.rotation !== 0)) return unavailable('transformed front parts need resolved outlines first.');
  }
  // Integral straps already define the approved exterior; overlay binding widths
  // must not inflate its armholes, side seams or hem. Separate straps still assemble.
  const silhouette = sleeveless && main.every(part => bodyPanels.includes(part) || /\bbindings?\b/.test(role(part))) ? bodyPanels : main;
  const combinedBody = (family === 'top' || family === 'dress') && main.length > 1
    ? silhouette.length === 1 ? cleanOutline(silhouette[0].outline!) : assembleBody(silhouette, source) : undefined;
  if ((family === 'top' || family === 'dress') && main.length > 1 && !combinedBody) return unavailable('the body panels do not form a connected silhouette with an observed closure.');
  const hoods = structural.filter(part => /\bhood\b/.test(role(part)));
  const groups: { part: ImportedPart; sourceIds: string[]; isMain: boolean }[] = [];
  for (const part of structural) {
    if (combinedBody && main.includes(part)) {
      if (part !== main[0]) continue;
      const fabric = [...main].sort((a, b) => Number(b.semanticType === 'body') - Number(a.semanticType === 'body') || Math.abs(signedArea(b.outline!)) - Math.abs(signedArea(a.outline!)))[0];
      groups.push({ part: geometry({ ...fabric, name: 'body', userFacingName: 'body', semanticType: 'body', structuralRole: 'body', measurementRole: 'body outline', attachmentTo: null, symmetryPartner: null }, combinedBody), sourceIds: main.map(item => item.id), isMain: true });
    } else if (hoods.length > 1 && hoods.includes(part)) {
      if (part !== hoods[0]) continue;
      groups.push({ part: geometry({ ...part, name: 'hood', userFacingName: 'hood', structuralRole: 'hood exterior', measurementRole: 'hood outline', attachmentTo: null, symmetryPartner: null }, rearHood(hoods.flatMap(item => item.outline!))), sourceIds: hoods.map(item => item.id), isMain: false });
    } else groups.push({ part, sourceIds: [part.id], isMain: main.includes(part) });
  }
  if (sleeveless) {
    const body = groups.find(group => group.isMain)!;
    for (const part of shoulderFastenings(source, body.part, body.sourceIds)) groups.push({ part, sourceIds: [part.id], isMain: false });
  }
  const neck = source.find(part => /\b(neckband|collar)\b/.test(role(part)));
  const ids = new Map(groups.flatMap(({ sourceIds }, index) => sourceIds.map(id => [id, `estimated-back-${index + 1}`] as const)));
  if ([...ids.values()].some(id => value.parts.some(part => part.id === id))) return unavailable('estimated part IDs conflict with an existing part.');
  const parts: ImportedPart[] = [];
  for (const { part, isMain } of groups) {
    let points: Point[] | undefined = cleanOutline(part.outline!);
    if (isMain && (family === 'top' || family === 'dress')) points = sleeveless ? rearSleevelessNeck(points) : rearNeck(points, neck);
    else if (/\bhood\b/.test(role(part))) points = rearHood(points);
    // Separate waistbands retain their validated perimeter; flattening a thin or tilted band can erase it.
    else if (family === 'skirt' && main.includes(part)) points = rearWaist(points);
    if (!points || !validOutline(points)) return unavailable(`the ${part.name} upper edge lacks usable rear anchors.`);
    const id = ids.get(part.id)!, hardware = part.structuralRole === 'estimated shoulder clasp';
    const partEvidence = hardware ? 'User-requested estimated shoulder fastening: simplified attachment carryover from front contact, not observed rear hardware or mechanism.' : evidence;
    parts.push(geometry({ ...part, id, view: 'back', name: `Estimated back ${part.name.replace(/\bfront\b/gi, '').trim()}`,
      userFacingName: `Estimated ${part.userFacingName ?? part.name}`, evidence: partEvidence, boundary: { boundaryType: hardware ? 'hardware-edge' : 'silhouette', confidence: .35, evidence: partEvidence },
      structuralRole: part.structuralRole?.replace(/front/gi, 'back'), measurementRole: part.measurementRole?.replace(/front/gi, 'back'),
      attachmentTo: ids.get(part.attachmentTo ?? '') ?? null, symmetryPartner: ids.get(part.symmetryPartner ?? '') ?? null,
      layerOrder: value.parts.length + parts.length, editableIndependently: true, colourGroup: id,
      transform: { x: 0, y: 0, scale: 1, rotation: 0 } }, points));
  }
  return finishEstimate(value, parts, [
      'Rear neckline/skirt waistline is a conservative technical approximation; hood uses only its exterior envelope. Separate waistband perimeters are inherited from the front, not observed at the back.',
      ...(sleeveless ? ['Sleeveless strap caps, outer armholes, side seams and crop hem retain the approved front silhouette. A shallower smooth rear scoop is estimated, not observed.',
        'Only shoulder clasps with validated front-body contact are carried over as simplified estimated loops attached to the rear body. Their mechanism, rear strap folds, bindings and racerback shape require a real back reference.'] : []),
      'Front-only details, branding, pockets, labels, buttons and stitching are omitted. Other than qualified shoulder attachment loops, fasteners and unknown rear details are not generated.',
  ]);
}

function estimatedConstruction(parts: ImportedPart[]): ConstructionRegions {
  const content = (raw: string) => raw.replace(/^[\s\S]*?<svg\b[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  return {
    version: 1, status: 'needs-review',
    regions: parts.map(part => ({
      id: part.id, label: part.userFacingName ?? part.name, semanticType: part.semanticType,
      builderCategory: part.builderCategory ?? constructionRegionCategory(part.semanticType), view: 'back',
      path: [...part.svg.matchAll(/<path\b[^>]*\bd="([^"]+)"/g)].map(match => match[1]).join(' ') || path(part.outline!),
      confidence: .35, parentRegionId: part.attachmentTo, mirroredPairId: part.symmetryPartner,
      colourGroupId: `colour:${part.id}`, fabricGroupId: `fabric:${part.id}`,
      editableIndependently: true, zIndex: part.layerOrder,
    })),
    constructionInk: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048">${parts.map(part => content(part.constructionSvg)).join('')}</svg>`,
    stitchingPaths: [], hardware: [], closures: [], seams: [],
    warnings: [estimatedBackNotice, 'Essential region boundaries are estimates, not observed rear seams. No hidden pockets, graphics or fasteners are inferred.'],
  };
}

function finishEstimate(value: ImportedGarment, parts: ImportedPart[], limitations: string[], essential = false, structure?: BackStructureReport): EstimatedBackResult {
  const ids = new Set(value.parts.map(part => part.id));
  for (const part of parts) {
    if (ids.has(part.id)) return { available: false, reason: 'Estimated back unavailable: estimated part IDs conflict with an existing part.' };
    ids.add(part.id);
  }
  const inference: NonNullable<ImportedViewMetadata['inference']> = { kind: 'estimated-back', method: structure ? 'structured-front-v3' : essential ? 'essential-construction-v2' : 'conservative-outline-v1', ...(structure ? { structure } : {}), basedOnView: 'front', notice: estimatedBackNotice,
    limitations: ['Silhouette proportions are inherited assumptions, not back observations or production dimensions.', ...limitations,
      'No back photograph or physical calibration is supplied. A real back upload replaces this estimate.'] };
  const measurementCalibrations = { ...value.measurementCalibrations }; delete measurementCalibrations.back;
  return { available: true, garment: normalizeImportedGarment({ ...value, parts: [...value.parts, ...parts],
    manifest: { ...value.manifest, backView: { view: 'back', partIds: parts.map(part => part.id), detailLayerIds: [], inference, ...(essential ? { constructionRegions: estimatedConstruction(parts) } : {}) }, uncertainties: [...value.manifest.uncertainties, estimatedBackNotice] },
    measurementCalibration: value.measurementCalibration && (value.measurementCalibration.view ?? value.manifest.view) === 'back' ? undefined : value.measurementCalibration,
    measurementCalibrations, commonCalibrationDimensions: value.commonCalibrationDimensions?.filter(item => !item.views.includes('back')),
    calibration: value.calibration && value.parts.some(part => part.id === value.calibration!.partId && part.view === 'front') ? value.calibration : undefined,
    reviewNotes: [...value.reviewNotes, estimatedBackNotice], revision: (value.revision ?? 0) + 1, reviewed: false, accepted: false,
  }) };
}

/** A back drawn from the front flat. It stays labelled as an estimate until a back photo replaces it. */
export function markEstimatedBack(value: ImportedGarment): ImportedGarment {
  const notice = 'ESTIMATED BACK — drawn from the front. Hidden rear details are unknown. Edit it or replace it with a back photo.';
  return normalizeImportedGarment({ ...value, sourceImage: '', sourceImages: {}, manifest: { ...value.manifest, backView: { ...value.manifest.backView!, sourceImage: undefined, sourceImageHash: undefined,
    inference: { kind: 'estimated-back', method: 'ai-front-v1', basedOnView: 'front', ...((value as { process?: { frontMirrored?: boolean } }).process?.frontMirrored ? { mirrored: true } : {}), notice,
      limitations: ['The outline is matched to the front; rear seams and details are estimated, not observed.', 'A real back upload replaces this estimate.'] } } } });
}

/** Never replaces an observed back; refreshing an estimate leaves the front untouched. */
export function regenerateEstimatedBack(value: ImportedGarment): EstimatedBackResult {
  if (value.manifest.backView?.inference?.kind !== 'estimated-back') return { available: false, reason: 'Only an estimated back can be regenerated.' };
  const oldNotice = value.manifest.backView.inference.notice;
  return generateEstimatedBack({ ...value, parts: value.parts.filter(part => part.view !== 'back'),
    detailLayers: value.detailLayers?.filter(detail => detail.view !== 'back'),
    reviewNotes: value.reviewNotes.filter(note => note !== oldNotice),
    manifest: { ...value.manifest, backView: undefined, views: ['front'], uncertainties: value.manifest.uncertainties.filter(note => note !== oldNotice) },
  });
}

/** Explicit edits remain inferred and invalidate only this view's calibration. */
export function editEstimatedBackOutline(value: ImportedGarment, id: string, outline: Point[]): ImportedGarment {
  if (value.manifest.backView?.inference?.kind !== 'estimated-back' || !value.parts.some(part => part.id === id && part.view === 'back')) throw new Error('Select an estimated back part.');
  const points = cleanOutline(outline);
  if (!validOutline(points)) throw new Error('Outline must be a non-intersecting polygon inside the canvas.');
  const measurementCalibrations = { ...value.measurementCalibrations }; delete measurementCalibrations.back;
  const parts = value.parts.map(part => part.id === id
    ? part.structuralRole === tracedSilhouetteRole ? tracedBackGeometry(part, points, value.parts.filter(item => item.view === 'front')) : geometry(part, points)
    : part);
  const previous = value.manifest.backView.constructionRegions;
  const construction = previous ? estimatedConstruction(parts.filter(part => part.view === 'back')) : undefined;
  if (construction) construction.regions = construction.regions.map(region => ({
    ...previous?.regions.find(old => old.id === region.id), ...region,
    colourGroupId: previous?.regions.find(old => old.id === region.id)?.colourGroupId ?? region.colourGroupId,
    fabricGroupId: previous?.regions.find(old => old.id === region.id)?.fabricGroupId ?? region.fabricGroupId,
  }));
  return normalizeImportedGarment({ ...value, parts,
    manifest: { ...value.manifest, backView: { ...value.manifest.backView, ...(construction ? { constructionRegions: construction } : {}) } }, measurementCalibrations,
    measurementCalibration: value.measurementCalibration && (value.measurementCalibration.view ?? value.manifest.view) === 'back' ? undefined : value.measurementCalibration,
    calibration: value.calibration?.partId === id ? undefined : value.calibration,
    commonCalibrationDimensions: value.commonCalibrationDimensions?.filter(item => !item.views.includes('back')),
    revision: (value.revision ?? 0) + 1, reviewed: false });
}
