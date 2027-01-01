import ClipperLib from 'clipper-lib';
import type { MultiPolygon } from 'polygon-clipping';
import type { ResolvedGarmentLayer } from './garmentSvgCatalog';
import type { DetailBounds, GarmentDetail } from './garmentDetails';
import { openingSourcePolygons, transformOpeningPolygons, type OpeningGeometry, type OpeningPoint } from './garmentOpenings';
import { isRowAsDrawn } from './importedButtons';
import { isZipAsDrawn } from './importedZips';
import { combine, evenOdd, grow, rings, type Ring } from './importedRegionEdits';

/** Lets a zip be sewn into a drawn or uploaded garment: which of its traced parts are cloth, where the hood or neck joins, and where the hem ends. */

const { ctUnion, ctDifference } = ClipperLib.ClipType;
/** Neighbouring parts are traced up to the line between them; this closes that line. */
const SEAM = 7;
const TRIMS = new Set(['button', 'rivet', 'label', 'drawstring', 'decoration', 'belt-loop']);
const INSIDE = /\b(inner|inside|interior|lining|facing|backing)\b/i;

/** A zip that cuts the cloth itself. One still shown as the AI drew it, or drawn open with its own shape, does not. */
export const isSewnZip = (detail: GarmentDetail) => !detail.opening?.rails && !isZipAsDrawn(detail) && !isRowAsDrawn(detail);

/** Cloth you see the inside of, such as a hood's inner panels: an outside zip never cuts it. */
export const isInsideLayer = (layer: ResolvedGarmentLayer) => layer.id === 'innerBackNeck' || layer.category === 'lining' || Boolean(layer.fabricRegion?.interior || layer.openingInside)
  || ['hood', 'collar', 'neckband', 'panel', 'body'].includes(layer.category) && INSIDE.test(layer.displayName);

const roleOf = (layer: ResolvedGarmentLayer): 'base' | 'sleeves' | 'neck' | 'hood' | 'bodyHem' | 'aperture' | undefined => {
  if (layer.kind !== 'solid' || TRIMS.has(layer.category) || layer.category === 'construction-detail') return undefined;
  if (isInsideLayer(layer)) return 'aperture';
  if (!layer.fabricRegion && !['zip'].includes(layer.category)) return undefined;
  if (layer.category === 'hood') return 'hood';
  if (layer.category === 'neckband' || layer.category === 'collar') return 'neck';
  if (layer.category === 'sleeve' || layer.category === 'cuff') return 'sleeves';
  if (layer.category === 'hem' || layer.category === 'waistband') return 'bodyHem';
  return 'base';
};

const shapes = new Map<string, Ring[]>();
function clothOf(raw: string): Ring[] {
  const known = shapes.get(raw);
  if (known) return known;
  let shape: Ring[] = [];
  const paths = [...raw.matchAll(/\sd="([^"]+)"/g)].map(match => match[1]);
  if (!/transform=|<mask|clip-path/.test(raw)) shape = evenOdd(paths.flatMap(rings));
  if (!shape.length) try { shape = toRings(openingSourcePolygons(raw)); } catch { /* A part that cannot be read is left out of the cut. */ }
  shape = ClipperLib.Clipper.CleanPolygons(shape, 1.2).filter((ring: Ring) => ring.length > 2 && Math.abs(ClipperLib.Clipper.Area(ring)) > 12);
  if (shapes.size > 80) shapes.delete(shapes.keys().next().value!);
  shapes.set(raw, shape);
  return shape;
}
const toRings = (polygons: MultiPolygon): Ring[] => polygons.flat().map(ring => ring.slice(0, -1).map(([X, Y]) => ({ X: Math.round(X), Y: Math.round(Y) })));
/** Outer edges with their own holes, the way the opening maths reads them. */
export function toPolygons(paths: Ring[]): MultiPolygon {
  const engine = new ClipperLib.Clipper(), tree = new ClipperLib.PolyTree();
  engine.AddPaths(paths, ClipperLib.PolyType.ptSubject, true);
  engine.Execute(ctUnion, tree, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
  return ClipperLib.JS.PolyTreeToExPolygons(tree).map((item: { outer: Ring; holes: Ring[] | null }) => [item.outer, ...(item.holes ?? [])].filter(ring => ring.length > 2)
    .map(ring => [...ring, ring[0]].map(p => [p.X, p.Y] as [number, number])));
}
const joined = (paths: Ring[], by = SEAM) => grow(grow(paths, by), -by);
/** Where the cloth starts and stops along one upright line, ignoring the thin lines between parts. */
function runsAt(shape: Ring[], x: number) {
  const hits: number[] = [];
  for (const ring of shape) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i];
    if ((a.X <= x) !== (b.X <= x)) hits.push(a.Y + (x - a.X) / (b.X - a.X) * (b.Y - a.Y));
  }
  hits.sort((a, b) => a - b);
  const runs: [number, number][] = [];
  for (let i = 0; i + 1 < hits.length; i += 2) runs.push([hits[i], hits[i + 1]]);
  return runs;
}
function acrossAt(shape: Ring[], y: number) {
  return runsAt(shape.map(ring => ring.map(p => ({ X: p.Y, Y: p.X }))), y);
}

/** The seam where the back of a hood is sewn to the back of the neck, as it hangs behind an open zip. */
const REACH = 170;
const neckSeam = (x: number, y: number) => ({ x, path: `M${x - REACH},${y - 6}Q${x},${y + 58} ${x + REACH},${y - 6}`, at: (px: number) => { const t = Math.min(1, Math.max(0, (px - x + REACH) / (2 * REACH))); return y - 6 + 2 * t * (1 - t) * 64; } });
/** Upright seams between neighbouring lining panels, continued in their own direction until the neck. */
function panelSeams(panels: Ring[][], neck: ReturnType<typeof neckSeam>) {
  const seams: string[] = [];
  panels.forEach((a, i) => panels.slice(i + 1).forEach(b => {
    const ys = [...a, ...b].flat().map(p => p.Y);
    if (!a.length || !b.length) return;
    const line: OpeningPoint[] = [];
    for (let y = Math.min(...ys) + 2.5; y < Math.max(...ys); y += 4) {
      const left = acrossAt(a, y), right = acrossAt(b, y);
      const meets = left.flatMap(p => right.flatMap(q => Math.abs(p[1] - q[0]) < 16 ? [(p[1] + q[0]) / 2] : Math.abs(q[1] - p[0]) < 16 ? [(q[1] + p[0]) / 2] : []));
      if (meets.length) line.push({ x: meets[0], y });
    }
    if (line.length < 14) return;
    // The last few steps run round the panel's corner, not along the seam.
    const from = line[line.length - 5], above = line[line.length - 14], lean = (from.x - above.x) / Math.max(1, from.y - above.y);
    // They draw together towards the neck without ever crossing.
    const x = neck.x + (from.x - neck.x) * .55, y = neck.at(x), down = y - from.y;
    if (down < 8) return;
    const aim = from.x + lean * down * .4, bend = from.x < x ? Math.min(aim, x) : Math.max(aim, x);
    seams.push(`M${from.x},${from.y}Q${bend},${from.y + down * .4} ${x},${y}`);
  }));
  return seams;
}

export interface ImportedOpenings extends Pick<DetailBounds, 'imported' | 'frontNeckCenterX' | 'necklineY' | 'hoodZipY' | 'hemY' | 'tshirtFront'> {
  openingGeometry: OpeningGeometry;
  /** The hood's lining as it shows, the part of it seen just above the zip, and the seams between its panels carried on towards the neck. */
  hoodLining?: MultiPolygon; hoodInsideId?: string; hoodSeams?: string[];
}
type Placed = { layer: ResolvedGarmentLayer; matrix: DOMMatrix };

let last: { key: { layer: string; role: string; matrix: string }[]; result: ImportedOpenings | undefined }[] = [];
export function importedOpenings(placed: Placed[], view: 'front' | 'back', trousers = false): ImportedOpenings | undefined {
  const sources = [...placed].sort((a, b) => a.layer.zIndex - b.layer.zIndex).flatMap(({ layer, matrix }) => { const role = roleOf(layer); return role ? [{ role, layer, raw: layer.closedSvg ?? layer.svgRaw, matrix }] : []; });
  const key = [{ layer: '', role: `${view}${trousers}`, matrix: '' }, ...sources.map(({ role, raw, matrix }) => ({ layer: raw, role, matrix: [matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f].map(n => n.toFixed(4)).join() }))];
  const known = last.find(item => item.key.length === key.length && item.key.every((entry, i) => entry.role === key[i].role && entry.matrix === key[i].matrix && entry.layer === key[i].layer));
  if (known) return known.result;
  const by: Record<string, Ring[]> = {}, pieces: Ring[][] = [];
  // What you see of the inside: painted in the order the parts lie, so cloth folded over the front of a hood hides it again.
  let inside: Ring[] = [], lining: Ring[] = [];
  const linings: { id: string; hood: boolean; shape: Ring[] }[] = [];
  for (const { role, layer, raw, matrix } of sources) {
    const still = matrix.isIdentity || Math.abs(matrix.a - 1) + Math.abs(matrix.d - 1) + Math.abs(matrix.b) + Math.abs(matrix.c) + Math.abs(matrix.e) + Math.abs(matrix.f) < .01, shape = clothOf(raw);
    const put = still ? shape : toRings(transformOpeningPolygons(shape.map(ring => [[...ring, ring[0]].map(p => [p.X, p.Y] as [number, number])]), matrix));
    (by[role] ??= []).push(...put);
    if (role === 'base' || role === 'hood' || role === 'neck') pieces.push(put);
    const hoodPanel = role === 'aperture' && layer.category === 'hood';
    if (role === 'aperture') inside = combine(inside, put, ctUnion); else if (inside.length) inside = combine(inside, put, ctDifference);
    if (hoodPanel) lining = combine(lining, put, ctUnion); else if (lining.length && role !== 'aperture') lining = combine(lining, put, ctDifference);
    if (role === 'aperture') linings.push({ id: layer.id, hood: hoodPanel && !/facing|edge|binding|tape/i.test(layer.displayName), shape: put });
  }
  let result: ImportedOpenings | undefined;
  if (by.base?.length) {
    const base = joined(by.base), hood = by.hood ? joined(by.hood) : [], neck = by.neck ? joined(by.neck) : [], hem = by.bodyHem ? joined(by.bodyHem) : [], sleeves = by.sleeves ? joined(by.sleeves) : [];
    const fabric = joined([...base, ...hood, ...neck, ...hem, ...sleeves], SEAM * 2);
    // The inside is only a hole where no outer cloth lies over it: it often runs on behind a drawn zip.
    const aperture = by.aperture ? combine(joined(inside), joined([...base, ...hem], SEAM * 2), ctDifference).filter(ring => Math.abs(ClipperLib.Clipper.Area(ring)) > 60) : [];
    const ys = base.flat().map(p => p.Y), top = Math.min(...ys), bottom = Math.max(...ys);
    const middles = [.3, .4, .5, .6, .7, .8].flatMap(share => { const runs = acrossAt(base, top + (bottom - top) * share + .5); return runs.length ? [(runs[0][0] + runs.at(-1)![1]) / 2] : []; }).sort((a, b) => a - b);
    const center = middles.length ? middles[Math.floor(middles.length / 2)] : (Math.min(...base.flat().map(p => p.X)) + Math.max(...base.flat().map(p => p.X))) / 2;
    const body = [...base, ...hem], down = runsAt(joined(body), center), hemY = down.length ? down.at(-1)![1] : bottom;
    const front = view === 'front' && !trousers, // A hood drawn open to the seam has no cloth on the middle line itself, only on either side of it.
      hoodEnds = front && hood.length ? Array.from({ length: 21 }, (_, i) => runsAt(hood, center + (i - 10) * 6 + .3).at(-1)?.[1]).filter(y => y !== undefined) : [], hoodZipY = hoodEnds.length ? Math.max(...hoodEnds) : undefined;
    const neckRuns = front && neck.length ? runsAt(neck, center) : [];
    // A collar drawn open has nothing on the middle line: the front starts where its own cloth does.
    const collarY = front && neck.length && !neckRuns.length && down.length ? down[0][0] : undefined;
    const panels = ([['base', 'body', base], ['sleeves', 'body', sleeves], ['hood', 'neck', hood], ['neck', 'neck', neck], ['bodyHem', 'hem', hem]] as const)
      .filter(([, , shape]) => shape.length).map(([id, role, shape]) => ({ id, role, polygons: toPolygons(shape) }));
    const seen = hoodZipY === undefined ? undefined : Array.from({ length: 40 }, (_, i) => hoodZipY - 12 - i * 6)
      .map(y => linings.filter(item => [12.3, -12.3].some(aside => runsAt(item.shape, center + aside).some(([from, to]) => from < y && to > y))).at(-1)).find(Boolean);
    const hoodSeams = hoodZipY === undefined ? [] : panelSeams(linings.filter(item => item.hood).map(item => item.shape), neckSeam(center, hoodZipY));
    result = { imported: true, ...(lining.length ? { hoodLining: toPolygons(joined(lining)) } : {}), ...(seen ? { hoodInsideId: seen.id } : {}), ...(hoodSeams.length ? { hoodSeams } : {}), frontNeckCenterX: center, hemY, ...(hoodZipY !== undefined ? { hoodZipY, necklineY: hoodZipY } : neckRuns.length ? { necklineY: neckRuns.at(-1)![1] } : collarY !== undefined ? { necklineY: collarY } : {}),
      ...(front && hoodZipY === undefined && (neckRuns.length || collarY !== undefined) ? { tshirtFront: true } : {}),
      openingGeometry: { version: 1, panels, pieces: pieces.map(toPolygons), fabric: toPolygons(fabric), ...(aperture.length ? { aperture: toPolygons(aperture) } : {}) } };
  }
  last = [{ key, result }, ...last].slice(0, 12);
  return result;
}

/**
 * Where the front of a hood parts above a zip: each front edge leaves its tape at the hood seam and runs up until it meets
 * the edge the hood already has. Whatever the hood folded across the middle is cut away with it.
 */
export function hoodParting(mouth: { left: OpeningPoint; right: OpeningPoint }, geometry: OpeningGeometry, lining?: MultiPolygon): { cut: MultiPolygon; ink: MultiPolygon; edges: string } | undefined {
  if (!geometry.aperture || !geometry.panels.some(panel => panel.id === 'hood')) return undefined;
  const hole = toRings(geometry.aperture), seam = Math.max(mouth.left.y, mouth.right.y), center = (mouth.left.x + mouth.right.x) / 2;
  const rows: { y: number; from: number; to: number }[] = [];
  for (let y = Math.round(seam) - 6; y > seam - 320; y -= 4) {
    const run = acrossAt(hole, y + .5).find(([from, to]) => from < center && to > center);
    if (run) rows.push({ y, from: run[0], to: run[1] });
  }
  // No opening above the zip, or its face is too far away to belong to it.
  if (!rows.length || seam - rows[0].y > 260) return undefined;
  const side = (tape: number, reach: (row: typeof rows[number]) => number) => {
    const half = Math.abs(tape - center), room = Math.max(16, half * .35);
    const wide = rows.findIndex(row => reach(row) >= half + 2);
    const widest = rows.reduce((best, row, i) => reach(row) > reach(rows[best]) ? i : best, 0);
    const from = wide < 0 ? widest : wide, meet = rows.slice(from).find(row => rows[from].y - row.y >= room) ?? rows.at(-1)!;
    // Meets the middle of the drawn edge line, which lies just outside the opening itself.
    return { x: center + Math.sign(tape - center) * (Math.max(0, reach(meet)) + 4), y: meet.y, bend: wide < 0 ? undefined : rows[wide].y };
  };
  const line = (tape: number, end: { x: number; y: number; bend?: number }) => Array.from({ length: 21 }, (_, i) => {
    const t = i / 20, u = 1 - t, bend = end.bend ?? seam - (seam - end.y) * .55;
    return { X: Math.round(u * u * tape + 2 * u * t * tape + t * t * end.x), Y: Math.round(u * u * (seam + 3) + 2 * u * t * bend + t * t * end.y) };
  });
  const left = line(mouth.left.x, side(mouth.left.x, row => center - row.from)), right = line(mouth.right.x, side(mouth.right.x, row => row.to - center));
  const path = (points: Ring) => `M${points.map(p => `${p.X},${p.Y}`).join('L')}`;
  const cut = combine([[...left, ...[...right].reverse()]], [], ctUnion);
  // Seams drawn on the lining itself stay; the hood's old edge and stitching across the gap go.
  return { cut: toPolygons(cut), ink: toPolygons(lining ? combine(cut, grow(toRings(lining), -10), ctDifference) : cut), edges: path(left) + path(right) };
}

/** The back of the neck, seen through a parted hood: the hood's inside carries on down to the seam that joins it to the body. */
export function hoodBack(cloth: ImportedOpenings | undefined, cut: MultiPolygon) {
  if (cloth?.hoodZipY === undefined || cloth.frontNeckCenterX === undefined) return undefined;
  const x = cloth.frontNeckCenterX, y = cloth.hoodZipY, neck = neckSeam(x, y);
  const hang = Array.from({ length: 35 }, (_, i) => { const X = Math.round(x - REACH + i * 10); return { X, Y: Math.round(neck.at(X)) }; });
  const back: Ring = [...hang, { X: hang[34].X, Y: Math.round(y - 330) }, { X: hang[0].X, Y: Math.round(y - 330) }];
  return { seam: neck.path, shape: toPolygons(combine([back], toRings(cut), ctUnion)), seams: (cloth.hoodSeams ?? []).join('') };
}
