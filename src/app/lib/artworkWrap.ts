/** Print that runs off a sleeve, side or shoulder continues on the other side of the garment. */
export type WrapBox = { x: number; y: number; width: number; height: number; rotation?: number };
type Point = { x: number; y: number };

export function rotatedExtent(box: WrapBox) {
  const angle = (box.rotation ?? 0) * Math.PI / 180, cos = Math.abs(Math.cos(angle)), sin = Math.abs(Math.sin(angle)), halfWidth = (box.width * cos + box.height * sin) / 2, halfHeight = (box.width * sin + box.height * cos) / 2;
  return { left: box.x - halfWidth, right: box.x + halfWidth, top: box.y - halfHeight, bottom: box.y + halfHeight };
}

/** The garment's outer edges for every row, in mask pixels. Rows without garment are -1. */
export type MaskOutline = { width: number; height: number; left: Int32Array; right: Int32Array; minX: number; maxX: number; neck: boolean };
export function maskOutline(alpha: ArrayLike<number>, width: number, height: number): MaskOutline {
  const left = new Int32Array(height).fill(-1), right = new Int32Array(height).fill(-1);
  let minX = width, maxX = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (alpha[(y * width + x) * 4 + 3] > 32) {
    if (left[y] < 0) left[y] = x;
    right[y] = x + 1;
    if (x < minX) minX = x;
    if (x + 1 > maxX) maxX = x + 1;
  }
  return { width, height, left, right, minX, maxX, neck: hasNeck(alpha, width, height, left, right, minX, maxX) };
}

/** A neck shows as a dip in the middle of the top, or as sides that rise steeply out of flatter shoulders. A hat or a waistband has neither. */
function hasNeck(alpha: ArrayLike<number>, width: number, height: number, left: Int32Array, right: Int32Array, minX: number, maxX: number) {
  const span = maxX - minX, first = left.findIndex(x => x >= 0), centre = Math.min(width - 1, Math.round((minX + maxX) / 2));
  if (first < 0 || span <= 0) return false;
  let middle = first;
  while (middle < height && !(alpha[(middle * width + centre) * 4 + 3] > 32)) middle++;
  if (middle - first > span * .03) return true;
  for (const [edge, side] of [[left, -1], [right, 1]] as const) {
    const limit = side < 0 ? minX + span * .1 : maxX - span * .1;
    let end = first;
    while (end < height - 1 && edge[end] >= 0 && (edge[end] - limit) * side < 0) end++;
    const drop = (edge[end] - edge[first]) / Math.max(1, end - first);
    for (let row = first; row <= end; row++) if ((edge[first] + drop * (row - first) - edge[row]) * side > span * .03) return true;
  }
  return false;
}

/** `outline` is the side the art continues on; `source` is the side it was placed on, when that is known. */
export type WrapOutline = { outline: MaskOutline; width: number; height: number; source?: MaskOutline };
/** One part of the wrap: the art moved by `matrix`, shown inside `clip`. Both are in artwork units on the side it continues on. */
export type WrapPiece = { clip: Point[]; matrix: [number, number, number, number, number, number]; length: number };

/** The other side of a garment is the same shape seen from behind. */
export function mirrorOutline(outline: MaskOutline): MaskOutline {
  const flip = outline.minX + outline.maxX, side = (edge: Int32Array) => edge.map(x => x < 0 ? -1 : flip - x);
  return { ...outline, left: side(outline.right), right: side(outline.left) };
}

type EdgeNode = Point & { nx: number; ny: number };
const chainCache = new WeakMap<MaskOutline, Map<string, EdgeNode[][]>>();
/** The left and right edges as evenly spaced points with outward directions, cut wherever print cannot carry on: hems, cuffs, the neck. */
function edgeChains(outline: MaskOutline, sx: number, sy: number) {
  const key = `${sx}:${sy}`, saved = chainCache.get(outline)?.get(key);
  if (saved) return saved;
  const span = (outline.maxX - outline.minX) * sx, centre = (outline.minX + outline.maxX) / 2 * sx, step = Math.max(1, span / 200), chains: EdgeNode[][] = [];
  for (const side of [-1, 1]) {
    const edge = side < 0 ? outline.left : outline.right, lines: Point[][] = [[]];
    let last: Point | null = null;
    for (let row = 0; row < outline.height; row++) {
      if (edge[row] < 0) { last = null; continue; }
      const point = { x: edge[row] * sx, y: (row + .5) * sy };
      // Stepping inwards on the way down is the end of a sleeve: below it is another edge.
      if (!last || (last.x - point.x) * side > span * .05) lines.push([]);
      lines[lines.length - 1].push(point); last = point;
    }
    for (const line of lines) {
      if (line.length < 2) continue;
      const even: Point[] = [line[0]];
      let from = line[0], left = step;
      for (let i = 1; i < line.length;) {
        const length = Math.hypot(line[i].x - from.x, line[i].y - from.y);
        if (length < left) { left -= length; from = line[i++]; continue; }
        from = { x: from.x + (line[i].x - from.x) * left / length, y: from.y + (line[i].y - from.y) * left / length }; even.push(from); left = step;
      }
      if (even.length < 4) continue;
      let run: EdgeNode[] = [];
      even.forEach((point, index) => {
        const a = even[Math.max(0, index - 4)], b = even[Math.min(even.length - 1, index + 4)], length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const nx = side * (b.y - a.y) / length, ny = -side * (b.x - a.x) / length;
        // Facing down is a hem or cuff. Facing up near the middle is the neck opening.
        if (ny < .45 && !(outline.neck && ny < -.7 && Math.abs(point.x - centre) < span * .12)) run.push({ ...point, nx, ny });
        else { if (run.length > 3) chains.push(run); run = []; }
      });
      if (run.length > 3) chains.push(run);
    }
  }
  const byScale = chainCache.get(outline) ?? new Map<string, EdgeNode[][]>();
  byScale.set(key, chains); chainCache.set(outline, byScale);
  return chains;
}

/** Folds the art over the line through `p` facing `n`, then looks at it from behind. This turns art without bending it. */
function foldMatrix(p: Point, n: Point, flip: number, shift: Point): WrapPiece['matrix'] {
  const offset = 2 * (p.x * n.x + p.y * n.y);
  return [2 * n.x * n.x - 1, -2 * n.x * n.y, 2 * n.x * n.y, 1 - 2 * n.y * n.y, flip - offset * n.x + shift.x, offset * n.y + shift.y];
}
const applyMatrix = (m: WrapPiece['matrix'], x: number, y: number): Point => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] });

/**
 * Where art that runs past the garment's edge continues on the other side.
 * The garment is folded flat along its edge, so art keeps its shape and size and turns with the slope of that edge:
 * straight across on an upright side, tilted on a sloping one, upside down over a shoulder.
 */
export function wrapPieces(box: WrapBox, wrap: WrapOutline): WrapPiece[] {
  const target = wrap.outline;
  if (target.maxX <= target.minX) return [];
  const source = wrap.source ?? mirrorOutline(target), sx = wrap.width / target.width, sy = wrap.height / target.height, extent = rotatedExtent(box);
  const span = (source.maxX - source.minX) * sx, flip = (source.minX + source.maxX + target.minX + target.maxX) / 2 * sx, tolerance = span * .035, reach = Math.hypot(box.width, box.height);
  const angle = -(box.rotation ?? 0) * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
  const covered = (p: Point) => { const x = p.x - box.x, y = p.y - box.y; return Math.abs(x * cos - y * sin) < box.width / 2 && Math.abs(x * sin + y * cos) < box.height / 2; };
  // The two sides are drawn separately, so the edge can sit a little differently on the other one.
  const settle = (p: Point, n: Point): Point => {
    const row = Math.floor(p.y / sy), side = n.x > 0 ? target.left : target.right;
    if (Math.abs(n.x) < .5 || row < 0 || row >= target.height || side[row] < 0) return { x: 0, y: 0 };
    const x = side[row] * sx - (flip - p.x);
    return Math.abs(x) < span * .06 ? { x, y: 0 } : { x: 0, y: 0 };
  };
  // Pieces per garment edge, with how far the art's centre lies past that edge.
  const folds: { past: number; from: number; pieces: WrapPiece[] }[] = [], topRow = source.left.findIndex(x => x >= 0), crown = (source.right[topRow] - source.left[topRow]) * sx;
  for (const chain of edgeChains(source, sx, sy)) {
    let first = -1, last = -1;
    chain.forEach((node, index) => { if (covered(node)) { if (first < 0) first = index; last = index; } });
    if (first < 0) continue;
    const step = Math.hypot(chain[1].x - chain[0].x, chain[1].y - chain[0].y) || 1, nodes = chain.slice(Math.max(0, first - 3), last + 4);
    const middle = nodes.reduce((sum, node) => ({ x: sum.x + node.x / nodes.length, y: sum.y + node.y / nodes.length }), { x: 0, y: 0 });
    let xx = 0, xy = 0, yy = 0, outX = 0, outY = 0;
    for (const node of nodes) { const x = node.x - middle.x, y = node.y - middle.y; xx += x * x; xy += x * y; yy += y * y; outX += node.nx; outY += node.ny; }
    const along = Math.atan2(2 * xy, xx - yy) / 2;
    let n = { x: -Math.sin(along), y: Math.cos(along) };
    if (n.x * outX + n.y * outY < 0) n = { x: -n.x, y: -n.y };
    const pieces: WrapPiece[] = [];
    folds.push({ from: Math.floor(chain[0].y / sy), past: (box.x - middle.x) * n.x + (box.y - middle.y) * n.y, pieces });
    const off = Math.max(...nodes.map(node => Math.abs((node.x - middle.x) * n.x + (node.y - middle.y) * n.y)));
    if (off <= tolerance) {
      const t = { x: -n.y, y: n.x }, at = (node: Point) => (node.x - middle.x) * t.x + (node.y - middle.y) * t.y, matrix = foldMatrix(middle, n, flip, settle(middle, n));
      // Past the end of an edge (a hem, a cuff) nothing carries on.
      // The fold is straight and the edge slightly curved: show just enough of the art to fill that sliver.
      const inside = off * 2 + 1;
      const forwards = at(nodes[nodes.length - 1]) >= at(nodes[0]) ? 1 : -1, start = first <= 3 ? at(chain[0]) - forwards * (!source.neck && crown < span * .2 && chain[0].y < (topRow + 2) * sy ? crown / 2 + step : step) : at(nodes[0]) - forwards * reach, end = last >= chain.length - 4 ? at(chain[chain.length - 1]) + forwards * step : at(nodes[nodes.length - 1]) + forwards * reach;
      const corner = (u: number, d: number) => applyMatrix(matrix, middle.x + t.x * u + n.x * d, middle.y + t.y * u + n.y * d);
      pieces.push({ clip: [corner(start, -inside), corner(end, -inside), corner(end, reach), corner(start, reach)], matrix, length: last - first + 1 });
      continue;
    }
    // Large art over a curved edge: fold it in narrow strips that turn gradually along the curve.
    const more = Math.ceil(Math.min(reach, span * .3) / step), from = Math.max(0, first - more), to = Math.min(chain.length - 1, last + more), smooth = 20, depth = Math.min(reach, span * .35);
    const turned = (index: number) => { let x = 0, y = 0; for (let i = Math.max(0, index - smooth); i <= Math.min(chain.length - 1, index + smooth); i++) { x += chain[i].nx; y += chain[i].ny; } const length = Math.hypot(x, y) || 1; return { x: x / length, y: y / length }; };
    const joint = (index: number) => { const p = chain[index], normal = turned(index), matrix = foldMatrix(p, normal, flip, settle(p, normal)); return { p, n: normal, matrix, inner: applyMatrix(matrix, p.x - normal.x * tolerance / 2, p.y - normal.y * tolerance / 2), outer: applyMatrix(matrix, p.x + normal.x * depth, p.y + normal.y * depth) }; };
    let previous = joint(from);
    for (let index = from; index < to;) {
      const next = Math.min(to, index + 2), after = joint(next), p = { x: (previous.p.x + after.p.x) / 2, y: (previous.p.y + after.p.y) / 2 }, length = Math.hypot(previous.n.x + after.n.x, previous.n.y + after.n.y) || 1, normal = { x: (previous.n.x + after.n.x) / length, y: (previous.n.y + after.n.y) / length };
      const a = settle(previous.p, previous.n), b = settle(after.p, after.n), gap = Math.hypot(after.inner.x - previous.inner.x, after.inner.y - previous.inner.y) || 1, overlap = { x: (after.inner.x - previous.inner.x) / gap * .5, y: (after.inner.y - previous.inner.y) / gap * .5 };
      pieces.push({ clip: [previous.inner, { x: after.inner.x + overlap.x, y: after.inner.y + overlap.y }, { x: after.outer.x + overlap.x, y: after.outer.y + overlap.y }, previous.outer], matrix: foldMatrix(p, normal, flip, { x: (a.x + b.x) / 2, y: 0 }), length: 1 });
      previous = after; index = next;
    }
  }
  // Art placed on a sleeve that just brushes the body beside it does not go round the body.
  const onSleeve = (from: number) => { for (let row = Math.max(0, Math.floor(extent.top / sy)); row < from && row < source.height; row++) if (source.left[row] >= 0 && box.x > source.left[row] * sx && box.x < source.right[row] * sx) return true; return false; };
  return folds.filter(fold => fold.past <= 0 || !onSleeve(fold.from)).flatMap(fold => fold.pieces);
}

// Kept on the page so every copy of this module (including after a hot reload) shares the same outlines.
const rememberedOutlines: Map<string, WrapOutline> = ((globalThis as { __cerigaWrapOutlines?: Map<string, WrapOutline> }).__cerigaWrapOutlines ??= new Map());
/** The latest garment outline for each side, so art can be cut and continued exactly where that side ends. */
export function rememberWrapOutline(key: string, side: 'front' | 'back', entry: WrapOutline) { rememberedOutlines.set(`${key}|${side}`, entry); }
/** Pairs a side with the other one, unless the garment has changed shape since that side was last open. */
export function pairWrapOutline(key: string, side: 'front' | 'back', entry: WrapOutline): WrapOutline {
  const other = rememberedOutlines.get(`${key}|${side === 'front' ? 'back' : 'front'}`), own = entry.outline, close = (a: number, b: number) => Math.abs(a - b) < own.width * .03;
  const same = other && other.width === entry.width && other.height === entry.height && other.outline.width === own.width && other.outline.height === own.height && close(other.outline.maxX - other.outline.minX, own.maxX - own.minX);
  return { outline: own, width: entry.width, height: entry.height, source: same ? other.outline : undefined };
}
export function wrapOutlineFor(key: string, side: 'front' | 'back'): WrapOutline | null {
  const own = rememberedOutlines.get(`${key}|${side}`), other = rememberedOutlines.get(`${key}|${side === 'front' ? 'back' : 'front'}`);
  if (own) return pairWrapOutline(key, side, own);
  return other ? { ...other, outline: mirrorOutline(other.outline), source: other.outline } : null;
}

type Wrapped = WrapBox & { id: string; wrapOff?: boolean; clipToArtworkId?: string; clipToArtworkIds?: string[] };
/** A pattern or picture held inside a shape goes round, or is cut off, together with that shape. */
export function wrapLead<T extends Wrapped>(element: T, elements: T[]): T {
  const id = element.clipToArtworkIds?.length === 1 ? element.clipToArtworkIds[0] : element.clipToArtworkId, holder = id && id !== element.id ? elements.find(item => item.id === id) : undefined;
  return holder ? { ...holder, clipToArtworkId: undefined, clipToArtworkIds: undefined, wrapOff: holder.wrapOff || element.wrapOff } : element;
}

/** Cuts art off at the garment's edge, or lets it carry on round. Applies to the shape that holds a fill. */
export function setWrapOff<T extends Wrapped>(elements: T[], ids: string[], off: boolean): T[] {
  const chosen = new Set(ids.flatMap(id => { const element = elements.find(item => item.id === id); return element ? [id, wrapLead(element, elements).id] : []; }));
  return elements.map(item => chosen.has(item.id) ? { ...item, wrapOff: off || undefined } : item);
}

/** True when art runs past an edge it can continue over. Coordinates are in artwork units. */
export function crossesOutline(box: WrapBox, wrap: WrapOutline) { return wrapPieces(box, wrap).length > 0; }

/** Vector version of the wrap for print files. The source art is drawn once and reused in every piece. */
export function wrapProductionMarkup(sourceId: string, box: WrapBox, wrap: WrapOutline, prefix: string) {
  const n = (value: number) => Number(value.toFixed(4)), defs: string[] = [], parts: string[] = [];
  wrapPieces(box, wrap).forEach((piece, index) => {
    const id = `${prefix}-${index}`;
    defs.push(`<clipPath id="${id}" clipPathUnits="userSpaceOnUse"><path d="M${piece.clip.map(point => `${n(point.x)} ${n(point.y)}`).join('L')}Z"/></clipPath>`);
    parts.push(`<g clip-path="url(#${id})"><use href="#${sourceId}" transform="matrix(${piece.matrix.map(n).join(' ')})"/></g>`);
  });
  return { defs, markup: parts.join('') };
}
