import ClipperLib from 'clipper-lib';
import type { ImportedGarment, ImportedGarmentView } from './importedGarment';
import { constructionRegionsForView, type ConstructionRegion } from './importedConstructionRegions';
import { BUTTON_COLOUR } from './buttonRow';
import { detailAsset } from './garmentDetails';
import { drawnButtons } from './importedButtons';
import { combine, evenOdd, grow, pathOf, rings, type Ring } from './importedRegionEdits';

/** A flap the AI drew fastened across a front by one button or snap, such as the neck of a wrap hoodie. */
export interface DrawnFlap {
  /** The button or snap that holds it. */
  id: string;
  part: string;
  at: Point;
  radius: number;
  /** The end that comes loose, as drawn. */
  loose: string;
  /** What shows where it lay: the cloth under it, or the inside of the garment (''). */
  under: Map<string, Ring[]>;
  /** The loose end folded back, and where the fastener sits on it. */
  turned: string;
  turnedAt: Point;
  ink: string;
  turnedStitch: string;
  cut: string;
  /** The fastener as drawn, and whether it was drawn as a button. */
  fastener: string;
  button: boolean;
}
type Point = { x: number; y: number };
type Box = { minX: number; maxX: number; minY: number; maxY: number };
const FLAPS = new Set(['hood', 'collar', 'neckband', 'flap', 'placket', 'tab', 'strap']);
const FASTENER = /\b(buttons?|snaps?|press[- ]?studs?|poppers?|fasteners?|rivets?)\b/i;
const LINE = 3.6, STEP = 4, TILT = 12 * Math.PI / 180;
const { ctUnion, ctIntersection, ctDifference } = ClipperLib.ClipType;

const boxOf = (shape: Ring[]): Box => shape.flat().reduce<Box>((box, p) => ({ minX: Math.min(box.minX, p.X), maxX: Math.max(box.maxX, p.X), minY: Math.min(box.minY, p.Y), maxY: Math.max(box.maxY, p.Y) }), { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
const holds = (shape: Ring[], x: number, y: number) => {
  let odd = false;
  for (const ring of shape) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a.Y > y) !== (b.Y > y) && x < (b.X - a.X) * (y - a.Y) / (b.Y - a.Y) + a.X) odd = !odd;
  }
  return odd;
};
const toRing = (points: Point[]): Ring => points.map(p => ({ X: Math.round(p.x), Y: Math.round(p.y) }));
const line = (points: Point[]) => points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('');
const disc = ({ x, y }: Point, r: number) => `M${(x - r).toFixed(1)},${y.toFixed(1)}a${r},${r} 0 1 0 ${r * 2},0a${r},${r} 0 1 0 ${-r * 2},0Z`;
/** The outline in even steps, each with the direction that leads out of the shape. */
function walk(ring: Ring, shape: Ring[]) {
  const steps: (Point & { nx: number; ny: number })[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], size = Math.hypot(b.X - a.X, b.Y - a.Y);
    for (let at = 0; at < size; at += STEP) steps.push({ x: a.X + (b.X - a.X) * at / size, y: a.Y + (b.Y - a.Y) * at / size, nx: 0, ny: 0 });
  }
  // Directions come from neighbours a little apart, so traced wobble does not turn them.
  return steps.map((p, i) => {
    const before = steps[(i - 3 + steps.length) % steps.length], after = steps[(i + 3) % steps.length], dx = after.x - before.x, dy = after.y - before.y, size = Math.hypot(dx, dy) || 1;
    const out = holds(shape, p.x + dy / size * 5, p.y - dx / size * 5) ? -1 : 1;
    return { ...p, nx: dy / size * out, ny: -dx / size * out };
  });
}

const known = new WeakMap<object, DrawnFlap[]>();
export function drawnFlaps(garment: ImportedGarment | undefined, view: ImportedGarmentView): DrawnFlap[] {
  const data = garment && view === 'front' ? constructionRegionsForView(garment, 'front') : undefined;
  if (!garment || !data) return [];
  if (!known.has(data)) {
    let found: DrawnFlap[] = [];
    try { found = measure(garment, data.regions.filter(item => item.path && (!item.view || item.view === 'front')), data.hardware as ConstructionRegion[]); } catch { /* A flap that cannot be measured stays as drawn. */ }
    known.set(data, found);
  }
  return known.get(data)!;
}

function measure(garment: ImportedGarment, regions: ConstructionRegion[], hardware: ConstructionRegion[]): DrawnFlap[] {
  const rowed = new Set(drawnButtons(garment)?.parts), areas = regions.map(region => ({ region, shape: evenOdd(rings(region.path)) })).filter(item => item.shape.length);
  const fasteners = [...new Map([...hardware, ...regions].filter(item => item?.path && (!item.view || item.view === 'front') && !rowed.has(item.id)).map(item => [item.id, item])).values()].flatMap(item => {
    const named = item.semanticType === 'button' || FASTENER.test(item.label ?? '');
    // A snap is small enough to be read as some other trim.
    if (!named && !['rivet', 'drawstring', 'decoration'].includes(item.semanticType)) return [];
    const box = boxOf(rings(item.path)), wide = box.maxX - box.minX, tall = box.maxY - box.minY;
    return wide >= 10 && tall >= 10 && wide <= 75 && tall <= 75 && Math.max(wide, tall) < Math.min(wide, tall) * 2 ? [{ item, box, at: { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 }, radius: Math.min(wide, tall) / 2 }] : [];
  });
  const flaps: DrawnFlap[] = [];
  for (const { item, box, at, radius } of fasteners) {
    // Two alike on one piece are a pair, such as the eyelets of a hood.
    if (fasteners.some(other => other.item !== item && Math.abs(other.at.y - at.y) < 40)) continue;
    for (const { region, shape } of areas) {
      if (region.id === item.id || !FLAPS.has(region.semanticType)) continue;
      const around = Array.from({ length: 16 }, (_, i) => i * Math.PI / 8).filter(turn => holds(shape, at.x + Math.cos(turn) * ((box.maxX - box.minX) / 2 + 10), at.y + Math.sin(turn) * ((box.maxY - box.minY) / 2 + 10))).length;
      if (around < 11) continue;
      // Short lines drawn on the cloth leave slits in it; they are not its edge.
      const whole = grow(grow(combine(shape, grow(rings(item.path), 9), ctUnion), 7), -7).filter(ring => ClipperLib.Clipper.Area(ring) > 0);
      const reach = (side: 1 | -1) => { let gap = 0; while (gap < 900 && holds(whole, at.x + side * gap, at.y)) gap += 2; return gap; };
      const left = reach(-1), right = reach(1), side = left < right ? -1 : 1, near = Math.min(left, right), far = Math.max(left, right);
      if (near > 90 || near < radius * .8 || far < near * 2.5) break;
      const tip = { x: at.x + side * near, y: at.y }, others = areas.filter(other => other.region.id !== region.id && other.region.id !== item.id && !['drawstring', 'label', 'button', 'rivet'].includes(other.region.semanticType));
      if (!others.some(other => holds(other.shape, tip.x + side * 14, tip.y))) break;
      const flap = fold(item.id, region.id, at, Math.max(11, Math.min(20, radius)), whole, tip, side, Math.max(70, Math.min(170, near * 2.5)), others);
      if (flap) flaps.push({ ...flap, fastener: pathOf(grow(rings(item.path).filter(ring => ring.length > 2), 7)), button: item.semanticType === 'button' && !/\b(snaps?|studs?|poppers?)\b/i.test(item.label ?? '') });
      break;
    }
  }
  return flaps;
}

function fold(id: string, part: string, at: Point, radius: number, whole: Ring[], tip: Point, side: 1 | -1, depth: number, others: { region: ConstructionRegion; shape: Ring[] }[]): Omit<DrawnFlap, 'fastener' | 'button'> | undefined {
  const pivot = { x: tip.x - side * depth, y: at.y }, d = { x: side * Math.sin(TILT), y: Math.cos(TILT) }, out = { x: side * Math.cos(TILT), y: -Math.sin(TILT) };
  const offFold = (p: Point) => (p.x - pivot.x) * out.x + (p.y - pivot.y) * out.y;
  const mirror = (p: Point): Point => { const by = offFold(p) * 2; return { x: p.x - out.x * by, y: p.y - out.y * by }; };
  const far = 3000, half = (from: Point, along: Point, across: Point) => toRing([[-far, 0], [far, 0], [far, far], [-far, far]].map(([a, b]) => ({ x: from.x + along.x * a + across.x * b, y: from.y + along.y * a + across.y * b })));
  const loose = combine(whole, [half(pivot, d, out)], ctIntersection).filter(ring => holds([ring], at.x, at.y));
  if (loose.length !== 1) return undefined;
  const size = boxOf(loose);
  if (size.maxY - size.minY > 420 || size.maxX - size.minX > 260) return undefined;
  // What the outline runs beside, from the top of the fold round to the bottom.
  const all = walk(loose[0], loose), starts = all.findIndex((p, i) => offFold(p) > 5 && offFold(all[(i - 1 + all.length) % all.length]) <= 5);
  if (starts < 0) return undefined;
  let edge = [...all.slice(starts), ...all.slice(0, starts)].filter(p => offFold(p) > 5);
  if (edge[0].y > edge.at(-1)!.y) edge = edge.reverse();
  const beside = edge.map(p => others.find(other => holds(other.shape, p.x + p.nx * 11, p.y + p.ny * 11))?.region.id ?? '');
  const runs: { id: string; from: number; to: number }[] = [];
  beside.forEach((name, i) => { const last = runs.at(-1); if (last?.id === name) last.to = i; else runs.push({ id: name, from: i, to: i }); });
  const sides = runs.filter((run, i) => i === 0 || i === runs.length - 1 || run.to - run.from >= (run.id ? 5 : 16)).reduce<typeof runs>((list, run) => { const last = list.at(-1); if (last?.id === run.id) last.to = run.to; else list.push({ ...run }); return list; }, []);
  const shapeOf = (name: string) => others.find(other => other.region.id === name)?.shape;
  const clear = grow(loose, 12);
  const under = new Map<string, Ring[]>(), seams: string[] = [];
  const give = (name: string, piece: Ring[]) => { if (piece.length) under.set(name, [...(under.get(name) ?? []), ...piece]); };
  let rest: Ring[] = loose, rested: string | undefined;
  sides.slice(1).forEach((next, i) => {
    const last = sides[i], meets = edge[next.from], a = shapeOf(last.id), b = shapeOf(next.id), main = b ?? a;
    if (!main) return;
    // The edge between the two pieces carries on under the flap in the direction it was going.
    const shared = main.flatMap(ring => walk(ring, main)).filter(p => { const away = Math.hypot(p.x - meets.x, p.y - meets.y); if (away > 95) return false;
      const over = { x: p.x + p.nx * 11, y: p.y + p.ny * 11 }, other = b ? a : b;
      return !holds(clear, p.x, p.y) && (other ? holds(other, over.x, over.y) : !others.some(item => holds(item.shape, over.x, over.y)) && !holds(whole, over.x, over.y)); });
    if (shared.length < 4) return;
    // It starts where it reaches the flap, and is going the way its far end points.
    const gap = (p: Point) => Math.min(...edge.map(q => Math.hypot(p.x - q.x, p.y - q.y))), from = shared.reduce((best, p) => gap(p) < gap(best) ? p : best), away = shared.map(p => ({ p, by: Math.hypot(p.x - from.x, p.y - from.y) })).filter(item => item.by > 20 && item.by < 70).map(item => item.p);
    if (away.length < 3) return;
    const mean = { x: away.reduce((sum, p) => sum + p.x, 0) / away.length, y: away.reduce((sum, p) => sum + p.y, 0) / away.length }, long = Math.hypot(from.x - mean.x, from.y - mean.y);
    if (long < 8) return;
    const u = { x: (from.x - mean.x) / long, y: (from.y - mean.y) / long };
    if (![14, 24, 34, 44].some(by => holds(rest, from.x + u.x * by, from.y + u.y * by))) return;
    const before = edge[Math.max(0, next.from - 8)], after = edge[Math.min(edge.length - 1, next.from + 8)], n = { x: -u.y, y: u.x };
    // A seam that runs along the flap's own edge does not pass under it.
    if (Math.abs((after.x - before.x) * n.x + (after.y - before.y) * n.y) < Math.hypot(after.x - before.x, after.y - before.y) * .4) return;
    const lean = (p: Point) => (p.x - from.x) * n.x + (p.y - from.y) * n.y, sign = lean(before) - lean(after) >= 0 ? 1 : -1;
    give(last.id, combine(rest, [half(from, u, { x: n.x * sign, y: n.y * sign })], ctIntersection));
    rest = combine(rest, [half(from, u, { x: n.x * sign, y: n.y * sign })], ctDifference);
    let end = 44; while (end < 600 && holds(loose, from.x + u.x * end, from.y + u.y * end)) end += 2;
    seams.push(line([{ x: from.x, y: from.y }, { x: from.x + u.x * end, y: from.y + u.y * end }]));
    last.to = next.from;
    rested = next.id;
  });
  give(rested ?? sides[0].id, rest);
  // Where the flap lay over the edge of something else, that edge is a seam again.
  let run: Point[] = [];
  const close = () => { if (run.length > 4) seams.push(line(run)); run = []; };
  edge.forEach((p, i) => {
    const inner = { x: p.x - p.nx * 6, y: p.y - p.ny * 6 }, owner = [...under].find(([, piece]) => holds(piece, inner.x, inner.y))?.[0];
    if (owner !== undefined && owner !== beside[i]) run.push(p); else close();
  });
  close();
  const flip = (shape: Ring[]) => shape.map(ring => toRing(ring.map(p => mirror({ x: p.X, y: p.Y }))));
  // The stitching stops short of the fastener.
  const back = mirror(at), stitched = flip(grow(loose, -17)).flatMap(ring => {
    const list: Point[][] = [[]];
    for (const p of [...ring, ring[0]].filter(Boolean)) { const point = { x: p.X, y: p.Y }; if (-offFold(point) > 24 && Math.hypot(point.x - back.x, point.y - back.y) > radius * 1.7) list.at(-1)!.push(point); else if (list.at(-1)!.length) list.push([]); }
    return list.filter(points => points.length > 3).map(line);
  });
  return { id, part, at, radius, loose: pathOf(loose), under, turned: pathOf(flip(loose)), turnedAt: mirror(at), ink: seams.join(''), turnedStitch: stitched.join(''), cut: pathOf(grow(loose, 5)) };
}

export interface FlapFastener { variant?: string; size?: number }
export const FASTENER_SIZE = { min: .6, max: 1.8 };
/** How a flap's button or snap looks now: as chosen, or the nearest to what the AI drew. */
export function flapFastener(garment: ImportedGarment, flap: DrawnFlap, colors?: Partial<Record<string, string>>) {
  const chosen = garment.flapFasteners?.[flap.id], variant = chosen?.variant ?? (flap.button ? 'button-02' : 'button-06'), colour = colors?.[flap.id];
  return { variant, size: chosen?.size ?? 1, colour: colour && /^#[\da-f]{6}$/i.test(colour) ? colour : flap.button ? BUTTON_COLOUR : SNAP_METAL, snap: variant === 'button-06', name: variant === 'button-06' ? 'Snap' : 'Button' };
}
const SNAP_METAL = '#C9CCCF';
/** The lines of a button from the Builder's own set, drawn round one point. */
function face(variant: string, { x, y }: Point, r: number) {
  const svg = detailAsset({ type: 'button', variant }).svg.replace(/var\(--detail-(\w+), (?:none|black)\)/g, (_all, channel: string) => channel === 'fill' ? 'none' : '#000000');
  return `<g transform="translate(${(x - r).toFixed(1)} ${(y - r).toFixed(1)})">${svg.replace(/^[\s\S]*?<svg\b/, '<svg').replace(/<svg\b([^>]*)>/, (_all, rest: string) => `<svg${rest.replace(/\s(?:width|height)="[^"]*"/g, '')} width="${(r * 2).toFixed(1)}" height="${(r * 2).toFixed(1)}" overflow="visible">`)}</g>`;
}

/** What a garment's fastened flaps change in the drawing: a clean button or snap, and the folded end while one is undone. */
export function workingFlaps(garment: ImportedGarment, view: ImportedGarmentView, colors?: Partial<Record<string, string>>) {
  const all = drawnFlaps(garment, view).filter(flap => !garment.removedRegions?.includes(flap.id) && !garment.removedRegions?.includes(flap.part));
  if (!all.length) return null;
  const open = all.filter(flap => garment.openFlaps?.includes(flap.id)), shut = all.filter(flap => !open.includes(flap));
  const key = all.map(flap => flap.id + (open.includes(flap) ? '-open' : '')).join('-').replace(/[^\w-]/g, '');
  const cut = [...open.map(flap => flap.cut), ...shut.map(flap => flap.fastener)].join('');
  return {
    /** The drawn fastener itself: its place is taken by the working one. */
    hidden: new Set(all.map(flap => flap.id)),
    isOpen: (id: string) => open.some(flap => flap.part === id),
    panel: (id: string, path: string) => {
      const own = open.filter(flap => flap.part === id), gained = open.flatMap(flap => flap.under.get(id) ?? []), filled = shut.filter(flap => flap.part === id).flatMap(flap => grow(rings(flap.fastener), 2));
      if (!own.length && !gained.length && !filled.length) return path;
      const shape = own.length ? combine(evenOdd(rings(path)), own.flatMap(flap => grow(rings(flap.cut), 4)), ctDifference) : evenOdd(rings(path)), more = [...grow(gained, 5), ...filled];
      return pathOf(more.length ? combine(shape, more, ctUnion) : shape) || 'M0 0Z';
    },
    lines: (svg: string, thread = false) => svg.includes('</svg>') ? svg.replace(/^([\s\S]*?<svg\b[^>]*>)([\s\S]*)<\/svg>\s*$/, (_all, head: string, body: string) => {
      const id = `flap-lines-${thread ? 'thread-' : ''}${key}`;
      return `${head}<defs><mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="2048" height="2048" style="mask-type:luminance"><rect width="2048" height="2048" fill="#fff"/><path d="${cut}" fill="#000"/></mask></defs><g mask="url(#${id})">${body}</g></svg>`;
    }) : svg,
    pieces: all.map(flap => {
      const look = flapFastener(garment, flap, colors), r = flap.radius * look.size, undone = open.includes(flap), on = undone ? flap.turnedAt : flap.at, socket = flap.at;
      const stroke = (d: string, width: number, more = '') => `<path d="${d}" fill="none" stroke="#000000" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"${more}/>`;
      return { flap, undone, look, inside: undone && flap.under.has('') ? pathOf(grow(flap.under.get('')!, 5)) : '',
        seams: undone ? stroke(flap.ink, LINE) : '', edge: stroke(flap.turned, LINE), thread: stroke(flap.turnedStitch, 3, ' stroke-dasharray="12 9"'),
        // The other half stays behind: a stud for a snap, a button for a buttonhole.
        metal: look.snap ? disc(on, r * .97) + (undone ? disc(socket, r * .72) : '') : disc(undone ? socket : on, r * .97),
        ink: look.snap ? face(look.variant, on, r) + (undone ? stroke(disc(socket, r * .72), 2.6) + stroke(disc(socket, r * .32), 2.2) : '')
          : face(look.variant, undone ? socket : on, r) + (undone ? stroke(`M${on.x.toFixed(1)},${(on.y - r * 1.1).toFixed(1)}v${(r * 2.2).toFixed(1)}`, 4) : '') };
    }),
  };
}
export const toggleFlap = (garment: ImportedGarment, id: string): ImportedGarment => {
  const open = garment.openFlaps ?? [];
  return { ...garment, openFlaps: open.includes(id) ? open.filter(item => item !== id) : [...open, id] };
};
export const styleFlap = (garment: ImportedGarment, id: string, patch: FlapFastener): ImportedGarment => ({ ...garment, flapFasteners: { ...garment.flapFasteners, [id]: { ...garment.flapFasteners?.[id], ...patch } } });
