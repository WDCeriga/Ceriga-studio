import { inYarn, isYarnKnit } from './productFabrics';
import { pathPoints } from './importedStitchStyles';
import type { ImportedGarment } from './importedGarment';
import { backPartsByPlace } from './importedBackMatch';
import { constructionRegionsForView, type ConstructionRegion } from './importedConstructionRegions';

/*
 * Knit ribbing on an uploaded garment is a fabric, not a drawing: the part takes the library's
 * rib knit, and the rib lines the drawing used to show it are left out so it is not ribbed twice.
 * Seams, panel edges, frayed joins and stitching always stay as drawn.
 */

type Stroke = { index: number; length: number; end: number; x: number; y: number; angle: number; points: [number, number][] };
type Region = Pick<ConstructionRegion, 'id' | 'path'>;

/** Shape of one path in the 2048 drawing: its middle, direction, length and thickness. */
function measure(points: [number, number][]) {
  const x = points.reduce((sum, p) => sum + p[0], 0) / points.length, y = points.reduce((sum, p) => sum + p[1], 0) / points.length;
  let xx = 0, yy = 0, xy = 0;
  for (const p of points) { xx += (p[0] - x) ** 2; yy += (p[1] - y) ** 2; xy += (p[0] - x) * (p[1] - y); }
  const angle = Math.atan2(2 * xy, xx - yy) / 2, ux = Math.cos(angle), uy = Math.sin(angle);
  let from = Infinity, to = -Infinity, low = Infinity, high = -Infinity;
  for (const p of points) {
    const along = (p[0] - x) * ux + (p[1] - y) * uy, across = (p[1] - y) * ux - (p[0] - x) * uy;
    from = Math.min(from, along); to = Math.max(to, along); low = Math.min(low, across); high = Math.max(high, across);
  }
  return { x, y, angle, length: to - from, width: high - low };
}

function drawingSpace(svg: string, first: number) {
  let scaleX = 1, scaleY = 1, moveX = 0, moveY = 0;
  for (const [, transform] of svg.slice(0, first).matchAll(/<g\b[^>]*\btransform="([^"]*)"/g)) {
    for (const [, kind, args] of transform.matchAll(/(translate|scale)\(([^)]*)\)/g)) {
      const [a = 0, b] = args.split(/[\s,]+/).filter(Boolean).map(Number);
      if (kind === 'translate') { moveX += scaleX * a; moveY += scaleY * (b ?? 0); }
      else { scaleX *= a; scaleY *= b ?? a; }
    }
  }
  return ([x, y]: [number, number]): [number, number] => [scaleX * x + moveX, scaleY * y + moveY];
}

const angleGap = (a: number, b: number) => { const gap = Math.abs(a - b) % Math.PI; return Math.min(gap, Math.PI - gap); };
const pathsOf = (svg: string) => [...svg.matchAll(/<path\b[^>]*\bd="([^"]*)"[^>]*\/>/g)];
/** At least this many side by side lines make ribbing; fewer are pleats, folds or gathers. */
const RIBS_MIN = 4;

const strokeCache = new Map<string, Map<string, Stroke[]>>();

/** The rib lines drawn inside each region: thin, separate strokes running side by side. */
function ribStrokes(svg: string, regions: readonly Region[]): Map<string, Stroke[]> {
  const key = `${svg.length}:${svg.slice(-80)}:${regions.map(region => `${region.id}${region.path.length}`).join(',')}`;
  const known = strokeCache.get(key);
  if (known) return known;
  const result = new Map<string, Stroke[]>();
  const context = typeof document === 'undefined' || typeof Path2D === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  const paths = pathsOf(svg);
  if (!context || !paths.length) return result;
  const place = drawingSpace(svg, paths[0].index!);
  const outlines = regions.map(region => ({ id: region.id, path: new Path2D(region.path) }));
  // Ink leaves a hole in the area it sits on, so look at the whole outline rather than the holes.
  const inside = (path: Path2D, x: number, y: number) => context.isPointInPath(path, x, y, 'nonzero') ||
    [[6, 0], [-6, 0], [0, 6], [0, -6]].some(([dx, dy]) => context.isPointInPath(path, x + dx, y + dy, 'evenodd'));
  const found = new Map<string, Stroke[]>(), specks = new Map<string, Stroke[]>();
  paths.forEach((match, index) => {
    if ((match[1].match(/[Mm]/g) ?? []).length > 1) return;
    const points = pathPoints(match[1]).map(place);
    if (points.length < 3) return;
    const shape = measure(points);
    const speck = shape.length < 9;
    if (!speck && shape.width > Math.max(9, shape.length * .16)) return;
    const home = outlines.find(outline => inside(outline.path, shape.x, shape.y));
    if (!home) return;
    const list = speck ? specks : found;
    list.set(home.id, [...(list.get(home.id) ?? []), { index, length: shape.length, end: shape.length / 2, x: shape.x, y: shape.y, angle: shape.angle, points }]);
  });
  for (const [id, strokes] of found) {
    // A rib has another beside it, running the same way. Topstitching runs end to end, so its neighbours are ahead of it.
    const ribs = strokes.filter(stroke => strokes.filter(other => {
      if (other === stroke || angleGap(other.angle, stroke.angle) > .2) return false;
      const dx = other.x - stroke.x, dy = other.y - stroke.y, ux = Math.cos(stroke.angle), uy = Math.sin(stroke.angle);
      const along = Math.abs(dx * ux + dy * uy), across = Math.abs(dy * ux - dx * uy);
      return across > 5 && across < 60 && along < stroke.end + other.end;
    }).length >= 2);
    // The dots a broken rib ends in go with it.
    if (ribs.length >= RIBS_MIN) result.set(id, [...ribs, ...(specks.get(id) ?? [])]);
  }
  if (strokeCache.size > 12) strokeCache.clear();
  strokeCache.set(key, result);
  return result;
}

const RIB = /\brib(?:s|bed|bing)?\b/i;
const inkOf = (garment: ImportedGarment, view: 'front' | 'back') =>
  garment.parts.find(part => part.view === view && part.structuralRole === 'source-ink')?.constructionSvg;

const BAND = /neck|collar|cuff|waist|hem|band/i;

/** Which parts are knit rib: named so, or described so with the ribs drawn on them. */
export function ribbedParts(garment: ImportedGarment): string[] {
  const found = (['front', 'back'] as const).flatMap(view => {
    const regions = (constructionRegionsForView(garment, view)?.regions ?? []).filter(region => region.view === view);
    if (!regions.length) return [];
    const drawn = ribStrokes(inkOf(garment, view) ?? '', regions);
    return regions.filter(region => {
      const part = garment.parts.find(item => item.id === region.id);
      if (!part?.colorable) return false;
      const name = `${region.label} ${region.fabricGroupId ?? ''} ${part.name} ${part.material}`.replace(/[_-]/g, ' ');
      if (/\b(plain|smooth)\b/i.test(name)) return false;
      return RIB.test(name) || drawn.has(region.id) && (RIB.test(part.evidence) || ['neckband', 'cuff', 'waistband', 'hem'].includes(region.semanticType));
    }).map(region => region.id);
  });
  // A back drawn from the front leaves its ribs out, so it takes them from the front part in the same place.
  const names = new Map(garment.parts.map(part => [part.id, `${part.name} ${part.semanticType}`]));
  const band = (id: string) => /neckband|cuff|waistband|hem/i.exec(names.get(id) ?? '')?.[0].toLowerCase();
  const drawn = [...backPartsByPlace(garment)].filter(([back, front]) => found.includes(front) && !found.includes(back) && band(back) === band(front)).map(([back]) => back);
  return [...found, ...drawn];
}

/** Each ribbed part's fabric. Rib rows drawn down a panel mean a chunky sweater rib; neckbands, cuffs and hems are fine rib. */
export function ribFabrics(garment: ImportedGarment, ribbed = ribbedParts(garment)): Record<string, string> {
  const fine = /2\s*[x×]\s*2|chunky.{0,12}rib/i.test(`${garment.manifest.material} ${garment.manifest.construction}`) ? 'rib-2x2' : 'rib-1x1';
  const front = (constructionRegionsForView(garment, 'front')?.regions ?? []).filter(region => region.view === 'front');
  const back = (constructionRegionsForView(garment, 'back')?.regions ?? []).filter(region => region.view === 'back');
  const wide = new Set([...ribStrokes(inkOf(garment, 'front') ?? '', front).keys(), ...ribStrokes(inkOf(garment, 'back') ?? '', back).keys()]);
  const byPlace = backPartsByPlace(garment);
  // A hat or a sweater is knitted from yarn; only cut-and-sewn garments take cotton rib by the metre.
  const knit = isYarnKnit(garment.manifest.garmentType) ? inYarn : (id: string) => id;
  return Object.fromEntries(ribbed.map(id => {
    const part = garment.parts.find(item => item.id === id);
    if (part && BAND.test(`${part.semanticType} ${part.name}`)) return [id, knit(fine)];
    return [id, knit(wide.has(id) || wide.has(byPlace.get(id) ?? '') ? 'rib-wide' : 'rib-2x2')];
  }));
}

const cleanCache = new Map<string, string>();

/** The drawing without the rib lines on parts that are now rib fabric. */
export function withoutRibLines(svg: string, regions: readonly Region[], ribbed: readonly string[] | undefined): string {
  if (!ribbed?.length || !regions.some(region => ribbed.includes(region.id))) return svg;
  const key = `${svg.length}:${svg.slice(-80)}:${ribbed.join(',')}:${regions.length}`;
  const known = cleanCache.get(key);
  if (known !== undefined) return known;
  const strokes = ribStrokes(svg, regions);
  const drop = new Set(ribbed.flatMap(id => (strokes.get(id) ?? []).map(stroke => stroke.index)));
  let last = 0, result = '';
  if (drop.size) pathsOf(svg).forEach((match, index) => {
    if (!drop.has(index)) return;
    result += svg.slice(last, match.index); last = match.index! + match[0].length;
  });
  result += svg.slice(last);
  if (cleanCache.size > 12) cleanCache.clear();
  cleanCache.set(key, result);
  return result;
}
