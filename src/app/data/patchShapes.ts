/**
 * Patch outlines and the stitches that follow them.
 * Every outline is drawn once in its own units, fitted to the patch size, then walked point by point, so borders,
 * hems and fraying always sit square to the real edge instead of being a scaled copy of the shape.
 */
export type Point = [number, number];
type Outline = { label: string; ratio: number; group: 'Basic' | 'Badges' | 'Banners' | 'Fun'; round?: number } & ({ poly: Point[] } | { path: string } | { petals: [count: number, inner: number, bulge: number] } | { ellipse: true });
/** One point on an outline. `in` and `out` bend the lines either side; `r` rounds this corner on its own (0 to 100). */
export interface ShapeNode { x: number; y: number; in?: Point; out?: Point; r?: number }

const regular = (sides: number, turn = 0): Point[] => Array.from({ length: sides }, (_, index) => {
  const angle = (index / sides + turn) * Math.PI * 2 - Math.PI / 2;
  return [Math.cos(angle), Math.sin(angle)];
});
const spiked = (points: number, inner: number): Point[] => Array.from({ length: points * 2 }, (_, index) => {
  const angle = index / points * Math.PI - Math.PI / 2, radius = index % 2 ? inner : 1;
  return [Math.cos(angle) * radius, Math.sin(angle) * radius];
});
const box: Point[] = [[0, 0], [1, 0], [1, 1], [0, 1]];

/** `ratio` is the outline's natural width to height; picking a shape in the panel sizes the patch to it. */
export const PATCH_OUTLINES = {
  rectangle: { label: 'Rectangle', ratio: 1.5, group: 'Basic', round: 0, poly: box },
  rounded: { label: 'Rounded rectangle', ratio: 1.25, group: 'Basic', round: 1, poly: box },
  square: { label: 'Square', ratio: 1, group: 'Basic', round: 0, poly: box },
  circle: { label: 'Circle', ratio: 1, group: 'Basic', ellipse: true },
  oval: { label: 'Oval', ratio: 1.55, group: 'Basic', ellipse: true },
  pill: { label: 'Pill', ratio: 2.6, group: 'Basic', round: 99, poly: box },
  triangle: { label: 'Triangle', ratio: 1.12, group: 'Basic', round: .6, poly: [[.5, 0], [1, 1], [0, 1]] },
  diamond: { label: 'Diamond', ratio: 1, group: 'Basic', round: .5, poly: [[.5, 0], [1, .5], [.5, 1], [0, .5]] },
  hexagon: { label: 'Hexagon', ratio: .87, group: 'Basic', round: .5, poly: regular(6) },
  octagon: { label: 'Octagon', ratio: 1, group: 'Basic', round: .3, poly: regular(8, 1 / 16) },
  shield: { label: 'Shield', ratio: .86, group: 'Badges', path: 'M0 9C18 9 36 6 50 0C64 6 82 9 100 9V52C100 78 78 92 50 104C22 92 0 78 0 52Z' },
  crest: { label: 'Crest', ratio: .84, group: 'Badges', path: 'M6 0C18 7 34 8 50 2C66 8 82 7 94 0C95 8 98 13 104 17C97 30 98 44 101 56C104 84 74 92 50 110C26 92 -4 84 -1 56C2 44 3 30 -4 17C2 13 5 8 6 0Z' },
  police: { label: 'Uniform shield', ratio: .82, group: 'Badges', path: 'M50 0C60 7 74 9 90 6C93 14 99 19 108 21C100 34 100 47 104 60C108 82 78 98 50 112C22 98 -8 82 -4 60C0 47 0 34 -8 21C1 19 7 14 10 6C26 9 40 7 50 0Z' },
  seal: { label: 'Scalloped seal', ratio: 1, group: 'Badges', petals: [18, .93, 1.08] },
  burst: { label: 'Starburst', ratio: 1, group: 'Badges', round: .08, poly: spiked(20, .87) },
  arch: { label: 'Arch', ratio: .95, group: 'Badges', path: 'M0 100V50C0 22 22 0 50 0C78 0 100 22 100 50V100Z' },
  keystone: { label: 'Keystone', ratio: 1.05, group: 'Badges', round: .35, poly: [[0, 0], [1, 0], [.84, 1], [.16, 1]] },
  plaque: { label: 'Plaque', ratio: 1.45, group: 'Badges', path: 'M12 0H133C133 7 138 12 145 12V88C138 88 133 93 133 100H12C12 93 7 88 0 88V12C7 12 12 7 12 0Z' },
  plate: { label: 'Home plate', ratio: 1.05, group: 'Badges', round: .4, poly: [[0, 0], [1, 0], [1, .56], [.5, 1], [0, .56]] },
  banner: { label: 'Banner', ratio: 2.4, group: 'Banners', round: .12, poly: [[0, 0], [1, 0], [.9, .5], [1, 1], [0, 1], [.1, .5]] },
  rockerTop: { label: 'Top rocker', ratio: 2.35, group: 'Banners', path: 'M0 66C22 22 58 0 100 0C142 0 178 22 200 66L172 94C154 62 130 46 100 46C70 46 46 62 28 94Z' },
  rockerBottom: { label: 'Bottom rocker', ratio: 2.35, group: 'Banners', path: 'M0 28C22 72 58 94 100 94C142 94 178 72 200 28L172 0C154 32 130 48 100 48C70 48 46 32 28 0Z' },
  ribbon: { label: 'Waved ribbon', ratio: 2.5, group: 'Banners', path: 'M0 14C34 -8 66 -4 100 8C134 20 166 22 200 4V66C166 88 134 84 100 72C66 60 34 58 0 76Z' },
  pennant: { label: 'Pennant', ratio: 2, group: 'Banners', round: .2, poly: [[0, 0], [1, .5], [0, 1]] },
  flag: { label: 'Swallowtail flag', ratio: 1.7, group: 'Banners', round: .12, poly: [[0, 0], [1, .1], [.8, .5], [1, .9], [0, 1]] },
  ticket: { label: 'Ticket', ratio: 1.9, group: 'Banners', path: 'M8 0H182C186 0 190 4 190 8V36C182 36 176 42 176 50C176 58 182 64 190 64V92C190 96 186 100 182 100H8C4 100 0 96 0 92V64C8 64 14 58 14 50C14 42 8 36 0 36V8C0 4 4 0 8 0Z' },
  tag: { label: 'Swing tag', ratio: 1.75, group: 'Banners', round: .5, poly: [[0, .5], [.18, 0], [1, 0], [1, 1], [.18, 1]] },
  star: { label: 'Star', ratio: 1.05, group: 'Fun', round: .3, poly: spiked(5, .5) },
  heart: { label: 'Heart', ratio: 1.1, group: 'Fun', path: 'M50 94C24 74 0 56 0 29C0 11 13 0 27 0C38 0 46 6 50 15C54 6 62 0 73 0C87 0 100 11 100 29C100 56 76 74 50 94Z' },
  bolt: { label: 'Lightning bolt', ratio: .68, group: 'Fun', round: .14, poly: [[.56, 0], [.04, .57], [.42, .57], [.3, 1], [.96, .38], [.55, .38], [.84, 0]] },
  flower: { label: 'Flower', ratio: 1, group: 'Fun', petals: [6, .68, 1.3] },
  cloud: { label: 'Cloud', ratio: 1.55, group: 'Fun', path: 'M30 100C12 100 0 88 0 73C0 59 10 49 23 47C23 28 37 14 55 14C62 5 74 0 86 0C107 0 122 14 125 33C142 34 155 48 155 66C155 86 140 100 122 100Z' },
  flame: { label: 'Flame', ratio: .72, group: 'Fun', path: 'M38 0C44 18 68 30 74 60C80 92 60 112 36 112C12 112 -4 94 1 68C4 54 12 48 14 34C20 38 24 44 25 52C36 40 42 20 38 0Z' },
  speech: { label: 'Speech bubble', ratio: 1.3, group: 'Fun', path: 'M20 0H110C122 0 130 8 130 20V58C130 70 122 78 110 78H58L30 100L34 78H20C8 78 0 70 0 58V20C0 8 8 0 20 0Z' },
  cross: { label: 'Cross', ratio: 1, group: 'Fun', round: .3, poly: [[.33, 0], [.67, 0], [.67, .33], [1, .33], [1, .67], [.67, .67], [.67, 1], [.33, 1], [.33, .67], [0, .67], [0, .33], [.33, .33]] },
} satisfies Record<string, Outline>;
export type PatchOutline = keyof typeof PATCH_OUTLINES;

const round = (value: number) => Math.round(value * 100) / 100;
export const pathOf = (points: Point[], closed = true) => points.map((point, index) => `${index ? 'L' : 'M'}${round(point[0])} ${round(point[1])}`).join('') + (closed ? 'Z' : '');

/** Absolute M, L, H, V, C and Z only: enough for the outlines above. */
function pathNodes(d: string): ShapeNode[] {
  const out: ShapeNode[] = []; let x = 0, y = 0;
  const add = (node: ShapeNode) => { out.push(node); x = node.x; y = node.y; };
  for (const [, command, body] of d.matchAll(/([MLHVCZ])([^MLHVCZ]*)/g)) {
    const n = (body.match(/-?\d*\.?\d+/g) ?? []).map(Number);
    if (command === 'M' || command === 'L') for (let i = 0; i + 1 < n.length; i += 2) add({ x: n[i], y: n[i + 1] });
    else if (command === 'H') add({ x: n[0], y });
    else if (command === 'V') add({ x, y: n[0] });
    else if (command === 'C') for (let i = 0; i + 5 < n.length; i += 6) { out[out.length - 1].out = [n[i], n[i + 1]]; add({ x: n[i + 4], y: n[i + 5], in: [n[i + 2], n[i + 3]] }); }
  }
  const first = out[0], last = out[out.length - 1];
  if (out.length > 3 && Math.hypot(first.x - last.x, first.y - last.y) < .01) { first.in = last.in; out.pop(); }
  return out;
}

const bend = (points: Point[], pull = 1 / 6): ShapeNode[] => points.map(([x, y], index) => {
  const before = points[(index + points.length - 1) % points.length], after = points[(index + 1) % points.length], dx = (after[0] - before[0]) * pull, dy = (after[1] - before[1]) * pull;
  return { x, y, in: [x - dx, y - dy], out: [x + dx, y + dy] };
});
const round4 = (value: number) => Math.round(value * 1e4) / 1e4;

/** Any built-in shape as editable points, each between 0 and 1 across the patch. */
export function shapeNodes(shape: string): ShapeNode[] {
  const outline: Outline = PATCH_OUTLINES[(shape in PATCH_OUTLINES ? shape : 'rounded') as PatchOutline];
  let nodes: ShapeNode[];
  if ('poly' in outline) nodes = outline.poly.map(([x, y]) => ({ x, y }));
  else if ('path' in outline) nodes = pathNodes(outline.path);
  else if ('ellipse' in outline) nodes = bend([[0, -1], [1, 0], [0, 1], [-1, 0]], .27614);
  else {
    // Petals meet in sharp creases; the handles push each one out into a round lobe.
    const [count, inner, bulge] = outline.petals, at = (turn: number, radius: number): Point => [Math.sin(turn / count * Math.PI * 2) * radius, -Math.cos(turn / count * Math.PI * 2) * radius];
    nodes = Array.from({ length: count }, (_, index) => { const [x, y] = at(index + .5, inner); return { x, y, in: at(index + .4, bulge), out: at(index + .6, bulge) }; });
  }
  const points = traceNodes(nodes, 0), xs = points.map(point => point[0]), ys = points.map(point => point[1]);
  const left = Math.min(...xs), top = Math.min(...ys), w = Math.max(...xs) - left, h = Math.max(...ys) - top, fit = ([x, y]: Point): Point => [round4((x - left) / w), round4((y - top) / h)];
  return nodes.map(node => { const [x, y] = fit([node.x, node.y]); return { x, y, ...(node.in && { in: fit(node.in) }), ...(node.out && { out: fit(node.out) }) }; });
}

/** Points round the outline. Corners are rounded after fitting, so they stay true circles on a stretched patch. */
export function traceNodes(nodes: ShapeNode[], radius: number, shorter = 1): Point[] {
  const out: Point[] = [], count = nodes.length;
  nodes.forEach((node, index) => {
    const before = nodes[(index + count - 1) % count], after = nodes[(index + 1) % count], r = node.r === undefined ? radius : shorter * node.r / 200;
    if (r > .01 && !node.in && !node.out && !before.out && !after.in) out.push(...roundCorner([before.x, before.y], [node.x, node.y], [after.x, after.y], r));
    else out.push([node.x, node.y]);
    if (node.out || after.in) {
      const a = node.out ?? [node.x, node.y], b = after.in ?? [after.x, after.y];
      for (let step = 1; step < 16; step++) { const t = step / 16, u = 1 - t;
        out.push([u ** 3 * node.x + 3 * u * u * t * a[0] + 3 * u * t * t * b[0] + t ** 3 * after.x, u ** 3 * node.y + 3 * u * u * t * a[1] + 3 * u * t * t * b[1] + t ** 3 * after.y]); }
    }
  });
  return out;
}

function roundCorner(before: Point, corner: Point, after: Point, radius: number): Point[] {
  const a = [before[0] - corner[0], before[1] - corner[1]], b = [after[0] - corner[0], after[1] - corner[1]];
  const la = Math.hypot(a[0], a[1]), lb = Math.hypot(b[0], b[1]);
  if (la < .01 || lb < .01) return [corner];
  const half = Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1]) / (la * lb)))) / 2;
  if (half > 1.54) return [corner];
  const cut = Math.min(radius / Math.max(.05, Math.tan(half)), la / 2, lb / 2), reach = cut / Math.max(.05, Math.cos(half)), r = cut * Math.tan(half);
  const length = Math.hypot(a[0] / la + b[0] / lb, a[1] / la + b[1] / lb) || 1;
  const centre: Point = [corner[0] + (a[0] / la + b[0] / lb) / length * reach, corner[1] + (a[1] / la + b[1] / lb) / length * reach];
  const from = Math.atan2(corner[1] + a[1] / la * cut - centre[1], corner[0] + a[0] / la * cut - centre[0]);
  let sweep = Math.atan2(corner[1] + b[1] / lb * cut - centre[1], corner[0] + b[0] / lb * cut - centre[0]) - from;
  while (sweep > Math.PI) sweep -= Math.PI * 2; while (sweep < -Math.PI) sweep += Math.PI * 2;
  const steps = Math.max(2, Math.ceil(Math.abs(sweep) / .16));
  return Array.from({ length: steps + 1 }, (_, step): Point => [centre[0] + Math.cos(from + sweep * step / steps) * r, centre[1] + Math.sin(from + sweep * step / steps) * r]);
}

export function patchOutline(shape: string, x: number, y: number, width: number, height: number, cornerRadius: number, contour?: number[][], own?: ShapeNode[]): Point[] {
  if (shape === 'auto' && contour?.length) return clockwise(contour.map(point => [x + point[0] * width, y + point[1] * height]));
  if (shape === 'circle' || shape === 'square') { const side = Math.min(width, height); x += (width - side) / 2; y += (height - side) / 2; width = height = side; }
  const custom = shape === 'custom' && own && own.length > 2, nodes = custom ? own : shapeNodes(shape);
  const place = ([px, py]: Point): Point => [x + px * width, y + py * height];
  const fitted = nodes.map((node): ShapeNode => { const [px, py] = place([node.x, node.y]); return { x: px, y: py, r: node.r, ...(node.in && { in: place(node.in) }), ...(node.out && { out: place(node.out) }) }; });
  const shorter = Math.min(width, height), outline: Outline = PATCH_OUTLINES[(shape in PATCH_OUTLINES ? shape : 'rounded') as PatchOutline];
  return clockwise(traceNodes(fitted, shape === 'pill' ? shorter / 2 : shorter * Math.max(0, Math.min(50, cornerRadius)) / 100 * (custom ? 1 : outline.round ?? 0), shorter));
}

function clockwise(points: Point[]) {
  const area = points.reduce((sum, point, index) => { const next = points[(index + 1) % points.length]; return sum + point[0] * next[1] - next[0] * point[1]; }, 0);
  return area < 0 ? [...points].reverse() : points;
}

export interface Walk { x: number; y: number; nx: number; ny: number }
/** Evenly spaced places round the edge, each with the direction that points into the patch. */
export function walkOutline(points: Point[], pitch: number): Walk[] {
  const lengths = points.map((point, index) => { const next = points[(index + 1) % points.length]; return Math.hypot(next[0] - point[0], next[1] - point[1]); });
  const total = lengths.reduce((sum, length) => sum + length, 0), count = Math.max(8, Math.min(1400, Math.round(total / pitch))), out: Walk[] = [];
  let segment = 0, passed = 0;
  const at = (distance: number): Point => {
    while (segment < points.length - 1 && passed + lengths[segment] < distance) passed += lengths[segment++];
    const t = lengths[segment] ? Math.min(1, (distance - passed) / lengths[segment]) : 0, a = points[segment], b = points[(segment + 1) % points.length];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  const places = Array.from({ length: count }, (_, index) => at(total * index / count));
  // Looking a little either side turns stitches smoothly round a corner.
  const reach = Math.max(1, Math.round(1.6 / (total / count)));
  for (let index = 0; index < count; index++) {
    const before = places[(index - reach + count) % count], after = places[(index + reach) % count], length = Math.hypot(after[0] - before[0], after[1] - before[1]) || 1;
    out.push({ x: places[index][0], y: places[index][1], nx: -(after[1] - before[1]) / length, ny: (after[0] - before[0]) / length });
  }
  return out;
}

/** A line running `distance` inside the edge. Tight corners drop the points that would cross over. */
export function insetLine(points: Point[], distance: number): Point[] {
  const walk = walkOutline(points, 1.5), moved = walk.map((place): Point => [place.x + place.nx * distance, place.y + place.ny * distance]);
  const kept = moved.filter(point => walk.every(place => (place.x - point[0]) ** 2 + (place.y - point[1]) ** 2 > (distance * .93) ** 2));
  return kept.length > 7 ? kept : moved;
}

/** Pinking shears: an even zigzag cut into the cloth. */
export function pinkedLine(points: Point[], tooth: number): Point[] {
  const walk = walkOutline(points, tooth / 2), even = walk.length - walk.length % 2;
  return walk.slice(0, even).map((place, index): Point => index % 2 ? [place.x + place.nx * tooth * .55, place.y + place.ny * tooth * .55] : [place.x, place.y]);
}

/** The points to edit for the shape a patch has now. A traced logo outline is thinned to a workable number. */
export function editableNodes(shape: string, cornerRadius: number, contour?: number[][], own?: ShapeNode[]): { nodes: ShapeNode[]; cornerRadius: number } {
  if (shape === 'custom' && own && own.length > 2) return { nodes: own, cornerRadius };
  if (shape === 'auto' && contour && contour.length > 7) { const step = Math.max(1, contour.length / 24); return { nodes: bend(Array.from({ length: Math.min(24, contour.length) }, (_, index): Point => contour[Math.floor(index * step)] as Point)), cornerRadius: 0 }; }
  const outline: Outline = PATCH_OUTLINES[(shape in PATCH_OUTLINES ? shape : 'rounded') as PatchOutline];
  return { nodes: shapeNodes(shape), cornerRadius: shape === 'pill' ? 50 : Math.min(50, cornerRadius * ('poly' in outline ? outline.round ?? 0 : 0)) };
}

/** Adds a point halfway along the line after `index` without changing the outline. */
export function splitNode(nodes: ShapeNode[], index: number): ShapeNode[] {
  const a = nodes[index], b = nodes[(index + 1) % nodes.length], mid = (p: Point, q: Point): Point => [round4((p[0] + q[0]) / 2), round4((p[1] + q[1]) / 2)];
  const start: Point = [a.x, a.y], end: Point = [b.x, b.y];
  if (!a.out && !b.in) { const [x, y] = mid(start, end); return [...nodes.slice(0, index + 1), { x, y }, ...nodes.slice(index + 1)]; }
  const p1 = a.out ?? start, p2 = b.in ?? end, q0 = mid(start, p1), q1 = mid(p1, p2), q2 = mid(p2, end), r0 = mid(q0, q1), r1 = mid(q1, q2), [x, y] = mid(r0, r1);
  const next = nodes.map((node, at) => at === index ? { ...node, out: q0 } : at === (index + 1) % nodes.length ? { ...node, in: q2 } : node);
  return [...next.slice(0, index + 1), { x, y, in: r0, out: r1 }, ...next.slice(index + 1)];
}

/** Turns a point into a smooth bend, or back into a corner. */
export function bendNode(nodes: ShapeNode[], index: number, smooth: boolean): ShapeNode[] {
  const count = nodes.length, before = nodes[(index + count - 1) % count], after = nodes[(index + 1) % count];
  return nodes.map((node, at) => { if (at !== index) return node; if (!smooth) return { x: node.x, y: node.y, r: node.r }; const dx = (after.x - before.x) / 5, dy = (after.y - before.y) / 5; return { x: node.x, y: node.y, in: [round4(node.x - dx), round4(node.y - dy)], out: [round4(node.x + dx), round4(node.y + dy)] }; });
}
