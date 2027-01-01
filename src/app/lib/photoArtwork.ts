import { colourGap } from './photoGarment';

/**
 * Artwork and contrast stitching on a garment photo, told apart by colour and by how solid they are: lettering and
 * logos are filled shapes, stitching is a thin line. Works on plain pixels, so it can be checked without a browser.
 */
type RGB = [number, number, number];
export type Piece = { x0: number; y0: number; x1: number; y1: number; area: number; colour: RGB; rim: number; pixels: number[] };
export type ArtworkGroup = { x0: number; y0: number; x1: number; y1: number; area: number; pixels: number[] };
/** weight is the thread's width as a share of the garment's width. */
export type ContrastThread = { colour: string; weight: number };
/** Fractions of the picture: left, top, right, bottom. */
export type ArtworkBox = readonly [number, number, number, number];
/** Whether a found print lies where the reader saw artwork. */
export const onArtwork = (print: { x: number; y: number; width: number; height: number }, boxes: readonly ArtworkBox[]) =>
  boxes.some(([x0, y0, x1, y1]) => Math.min(x1, print.x + print.width) > Math.max(x0, print.x) && Math.min(y1, print.y + print.height) > Math.max(y0, print.y));

const tone = (r: number, g: number, b: number) => r * .299 + g * .587 + b * .114;
const hex = (colour: readonly number[]) => '#' + colour.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
const median = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1] ?? 0;

/** Grows or shrinks a mask by a square of the given radius, in one pass each way whatever the radius. */
function spread(mask: Uint8Array, w: number, h: number, radius: number, grow: boolean) {
  let from = mask;
  for (const [step, run, lines, across] of [[1, w, h, w], [w, h, w, 1]]) {
    const to = new Uint8Array(from.length);
    for (let line = 0; line < lines; line++) {
      const at = line * across; let sum = 0;
      for (let i = 0; i < Math.min(radius, run); i++) sum += from[at + i * step];
      for (let i = 0; i < run; i++) {
        if (i + radius < run) sum += from[at + (i + radius) * step];
        if (i - radius - 1 >= 0) sum -= from[at + (i - radius - 1) * step];
        const size = Math.min(run - 1, i + radius) - Math.max(0, i - radius) + 1;
        to[at + i * step] = grow ? Number(sum > 0) : Number(sum === size);
      }
    }
    from = to;
  }
  return from;
}

function piecesOf(on: Uint8Array, px: Uint8ClampedArray, mask: Uint8Array, w: number, h: number): Piece[] {
  const seen = new Uint8Array(on.length), found: Piece[] = [];
  for (let start = 0; start < on.length; start++) {
    if (!on[start] || seen[start]) continue;
    const pixels = [start], piece: Piece = { x0: w, y0: h, x1: 0, y1: 0, area: 0, colour: [0, 0, 0], rim: 0, pixels }; seen[start] = 1;
    let edge = 0, rim = 0;
    for (let head = 0; head < pixels.length; head++) {
      const p = pixels[head], x = p % w, y = (p - x) / w;
      piece.x0 = Math.min(piece.x0, x); piece.x1 = Math.max(piece.x1, x); piece.y0 = Math.min(piece.y0, y); piece.y1 = Math.max(piece.y1, y);
      for (const [q, far] of [[x ? p - 1 : -1, x > 3 ? p - 4 : -1], [x < w - 1 ? p + 1 : -1, x < w - 4 ? p + 4 : -1], [p - w, p - 4 * w], [p + w, p + 4 * w]]) {
        const inside = q >= 0 && q < on.length;
        if (inside && on[q]) { if (!seen[q]) { seen[q] = 1; pixels.push(q); } continue; }
        edge++; if (far < 0 || far >= on.length || !mask[far]) rim++;
      }
    }
    piece.area = pixels.length; piece.rim = rim / Math.max(1, edge);
    const some = pixels.filter((_, i) => i % Math.max(1, Math.floor(pixels.length / 400)) === 0);
    piece.colour = [0, 1, 2].map(k => median(some.map(p => px[p * 4 + k]))) as RGB;
    found.push(piece);
  }
  return found;
}

const alike = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 70;

export function readPhotoArtwork(px: Uint8ClampedArray, mask: Uint8Array, w: number, h: number, fabric: readonly number[], options: { boxes?: readonly ArtworkBox[]; maxGroups?: number } = {}): { groups: ArtworkGroup[]; thread?: ContrastThread } {
  let garmentArea = 0, left = w, right = 0;
  for (let p = 0; p < mask.length; p++) if (mask[p]) { garmentArea++; const x = p % w; if (x < left) left = x; if (x > right) right = x; }
  if (!garmentArea) return { groups: [] };
  const width = right - left + 1, base = tone(fabric[0], fabric[1], fabric[2]), inner = spread(mask, w, h, 2, false), marks = new Uint8Array(mask.length), dark = new Uint8Array(mask.length);
  const colourful = Math.max(...fabric) - Math.min(...fabric) > 40;
  for (let p = 0; p < mask.length; p++) {
    if (!inner[p]) continue;
    const r = px[p * 4], g = px[p * 4 + 1], b = px[p * 4 + 2], away = tone(r, g, b) - base;
    // Another hue, or far lighter or darker than any fold of this cloth.
    const gap = colourGap(r, g, b, fabric);
    if (gap > 58 && Math.max(r, g, b) > 45 || away > 105) marks[p] = 1;
    // A deep shadow keeps the cloth's own hue; black ink does not.
    else if (away < -Math.min(105, base * .72) && (base > 140 || !colourful && base > 90 || colourful && gap > 25)) marks[p] = dark[p] = 1;
  }
  // Solid shapes survive losing a stitch's width from their edge; stitching does not.
  const radius = Math.max(2, Math.round(width * .0065)), core = spread(marks, w, h, radius, false), near = spread(core, w, h, radius + 1, true), solid = new Uint8Array(mask.length);
  for (let p = 0; p < solid.length; p++) solid[p] = marks[p] && near[p] ? 1 : 0;

  const groups: ArtworkGroup[] = [];
  const join = (items: { pixels: number[]; x0: number; y0: number; x1: number; y1: number; area: number }[]) => groups.push({ x0: Math.min(...items.map(i => i.x0)), y0: Math.min(...items.map(i => i.y0)), x1: Math.max(...items.map(i => i.x1)), y1: Math.max(...items.map(i => i.y1)), area: items.reduce((n, i) => n + i.area, 0), pixels: items.flatMap(i => i.pixels) });
  if (options.boxes) {
    // The reader saw where the artwork is: everything of another colour inside that box is it, small lettering included.
    for (const [bx0, by0, bx1, by1] of options.boxes) {
      const padX = (bx1 - bx0) * .06 + .008, padY = (by1 - by0) * .06 + .008, x0 = Math.max(0, Math.floor((bx0 - padX) * w)), x1 = Math.min(w - 1, Math.ceil((bx1 + padX) * w)), y0 = Math.max(0, Math.floor((by0 - padY) * h)), y1 = Math.min(h - 1, Math.ceil((by1 + padY) * h));
      const cut = (from: Uint8Array) => { const own = new Uint8Array(mask.length); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) own[y * w + x] = from[y * w + x]; return piecesOf(own, px, mask, w, h).filter(piece => piece.area > Math.max(8, garmentArea * .00004)); };
      // A seam that runs through the box reaches both of its sides and is not part of the artwork.
      const thin = (piece: Piece) => piece.area < (piece.x1 - piece.x0 + 1) * (piece.y1 - piece.y0 + 1) * .3 && (piece.x1 - piece.x0 > (x1 - x0) * .7 || piece.y1 - piece.y0 > (y1 - y0) * .7);
      const large = cut(solid), solidArea = large.reduce((n, i) => n + i.area, 0), items = solidArea > (x1 - x0) * (y1 - y0) * .1 ? large : cut(marks).filter(piece => !thin(piece));
      if (items.length) join(items);
    }
  } else {
    const pieces = piecesOf(solid, px, mask, w, h).filter(piece => piece.area > garmentArea * .0006), used = new Set<Piece>();
    // Letters: a row of alike shapes of about one height. A row may run off the garment's edge, as across a hood.
    const letters = pieces.filter(piece => { const pw = piece.x1 - piece.x0 + 1, ph = piece.y1 - piece.y0 + 1; return piece.area < garmentArea * .06 && pw / ph < 2.6 && ph / pw < 6; }).sort((a, b) => a.x0 - b.x0), rows: Piece[][] = [];
    for (const letter of letters) {
      const tall = letter.y1 - letter.y0 + 1;
      const row = rows.find(items => { const last = items[items.length - 1], other = last.y1 - last.y0 + 1, high = Math.max(tall, other); return alike(letter.colour, last.colour) && letter.x0 - last.x1 < high * .9 && Math.abs((letter.y0 + letter.y1 - last.y0 - last.y1) / 2) < high * .5 && high / Math.min(tall, other) < 2.4; });
      if (row) row.push(letter); else rows.push([letter]);
    }
    for (const row of rows) if (row.length >= 3) { join(row); row.forEach(piece => used.add(piece)); }
    // Anything else must stand clear of the garment's edge: a sleeve, rib or pocket in another colour is a panel.
    const alone = pieces.filter(piece => !used.has(piece) && piece.rim < .06 && piece.area > garmentArea * .003 && piece.area < garmentArea * .2 && Math.max((piece.x1 - piece.x0 + 1) / (piece.y1 - piece.y0 + 1), (piece.y1 - piece.y0 + 1) / (piece.x1 - piece.x0 + 1)) < 7);
    const reach = width * .03, sets: Piece[][] = [];
    for (const piece of alone) {
      const close = sets.filter(items => items.some(item => piece.x0 - item.x1 < reach && item.x0 - piece.x1 < reach && piece.y0 - item.y1 < reach && item.y0 - piece.y1 < reach));
      sets.push([piece, ...close.flat()]); for (const old of close) sets.splice(sets.indexOf(old), 1);
    }
    sets.forEach(items => join(items));
  }
  groups.sort((a, b) => b.area - a.area);

  // Thin lines of one colour, away from the artwork and from the garment's own edge, are contrast stitching.
  const clear = spread(solid, w, h, radius + 2, true), within = spread(mask, w, h, Math.max(3, radius), false), thin: number[] = [];
  for (let p = 0; p < marks.length; p++) if (marks[p] && !dark[p] && !clear[p] && within[p]) thin.push(p);
  let thread: ContrastThread | undefined;
  if (thin.length > width * 1.5) {
    const strength = (p: number) => colourGap(px[p * 4], px[p * 4 + 1], px[p * 4 + 2], fabric) + Math.abs(tone(px[p * 4], px[p * 4 + 1], px[p * 4 + 2]) - base) * .5;
    // A thread's edge is blended with the cloth: its own colour is in the strongest marks.
    const strong = [...thin].sort((a, b) => strength(b) - strength(a)).slice(Math.floor(thin.length * .02), Math.max(20, Math.floor(thin.length * .12)));
    const colour = [0, 1, 2].map(k => median(strong.map(p => px[p * 4 + k])));
    const axis = colour.map((v, k) => v - fabric[k]), long = axis.reduce((n, v) => n + v * v, 0) || 1;
    // Every other mark should lie between the cloth and that one thread, or the lines are not one stitching.
    const agree = thin.filter(p => { const d = [0, 1, 2].map(k => px[p * 4 + k] - fabric[k]), share = d.reduce((n, v, k) => n + v * axis[k], 0) / long; return share > .2 && Math.hypot(...d.map((v, k) => v - axis[k] * share)) < 60; }).length;
    const lines = new Uint8Array(mask.length); for (const p of thin) lines[p] = 1;
    const outline = thin.filter(p => !lines[p - 1] || !lines[p + 1] || !lines[p - w] || !lines[p + w]).length;
    // Thread this fine is never seen pure in a photo. A print in the same hue has its real colour; otherwise follow the blend on a little.
    const same = groups.map(group => { const some = group.pixels.filter((_, i) => i % Math.max(1, Math.floor(group.pixels.length / 400)) === 0); return [0, 1, 2].map(k => median(some.map(p => px[p * 4 + k]))); })
      .find(ink => { const d = ink.map((v, k) => v - fabric[k]); return d.reduce((n, v, k) => n + v * axis[k], 0) / (Math.hypot(...d) * Math.sqrt(long) || 1) > .9; });
    const further = Math.min(1.7, ...axis.map((v, k) => Math.abs(v) < 4 ? 9 : ((v > 0 ? 238 : 18) - fabric[k]) / v));
    if (agree > thin.length * .6) thread = { colour: hex(same ?? axis.map((v, k) => fabric[k] + v * Math.max(1, further))), weight: Math.min(.02, 2 * thin.length / Math.max(1, outline) / width) };
  }
  return { groups: groups.slice(0, options.maxGroups ?? 6), ...(thread ? { thread } : {}) };
}

/** A group cut out of the full-size picture: its own pixels only, with the cloth taken back out of the blended edge. */
export function cutArtwork(source: { data: Uint8ClampedArray; width: number; height: number }, group: ArtworkGroup, scale: number, w: number, h: number, fabric: readonly number[]) {
  const pad = 2, x0 = Math.max(0, group.x0 - pad), y0 = Math.max(0, group.y0 - pad), x1 = Math.min(w, group.x1 + pad + 1), y1 = Math.min(h, group.y1 + pad + 1), gw = x1 - x0, gh = y1 - y0;
  const own = new Uint8Array(gw * gh); for (const p of group.pixels) { const x = p % w; own[((p - x) / w - y0) * gw + x - x0] = 1; }
  const near = spread(own, gw, gh, 2, true), sure = spread(own, gw, gh, 2, false);
  const left = Math.round(x0 / scale), top = Math.round(y0 / scale), width = Math.min(source.width - left, Math.round(gw / scale)), height = Math.min(source.height - top, Math.round(gh / scale)), data = new Uint8ClampedArray(width * height * 4);
  const cell = (x: number, y: number) => Math.min(gh - 1, Math.floor(y * scale)) * gw + Math.min(gw - 1, Math.floor(x * scale));
  const at = (x: number, y: number) => ((top + y) * source.width + left + x) * 4;
  // The solid ink closest to each cell, spread outwards from the inside of the shapes.
  const ink = new Int32Array(gw * gh).fill(-1); let ring: number[] = [];
  const seeds = sure.some(Boolean) ? sure : own;
  for (let c = 0; c < ink.length; c++) if (seeds[c]) { ink[c] = c; ring.push(c); }
  while (ring.length) { const next: number[] = []; for (const c of ring) { const x = c % gw; for (const q of [x ? c - 1 : -1, x < gw - 1 ? c + 1 : -1, c - gw, c + gw]) if (q >= 0 && q < ink.length && ink[q] < 0 && near[q]) { ink[q] = ink[c]; next.push(q); } } ring = next; }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const c = cell(x, y), i = (y * width + x) * 4, s = at(x, y);
    if (!near[c]) continue;
    if (sure[c]) { for (let k = 0; k < 3; k++) data[i + k] = source.data[s + k]; data[i + 3] = 255; continue; }
    const from = ink[c]; if (from < 0) continue;
    const sx = Math.min(width - 1, Math.floor((from % gw + .5) / scale)), sy = Math.min(height - 1, Math.floor((Math.floor(from / gw) + .5) / scale)), d = at(sx, sy);
    const axis = [0, 1, 2].map(k => source.data[d + k] - fabric[k]), long = axis.reduce((n, v) => n + v * v, 0) || 1;
    const share = axis.reduce((n, v, k) => n + v * (source.data[s + k] - fabric[k]), 0) / long, alpha = Math.max(0, Math.min(1, (share - .3) / .4));
    if (alpha <= 0) continue;
    for (let k = 0; k < 3; k++) data[i + k] = source.data[d + k];
    data[i + 3] = Math.round(alpha * 255);
  }
  return { data, width, height, box: { x: left / source.width, y: top / source.height, width: width / source.width, height: height / source.height } };
}

/**
 * A sleeve lying differently in the photo pulls the whole fit sideways. Level with the print, its own part of the garment
 * (the hood, the chest) says better where the middle is: the print keeps its place between that part's two edges.
 */
export function centrePrint(photo: Mask, drawing: Mask, extent: Frame, box: Frame, print: Frame): Frame {
  const sx = box.width / extent.width, sy = box.height / extent.height, spans: { middle: number; width: number }[] = [];
  // The one stretch of garment under the print's middle, on both pictures.
  const span = (mask: Mask, x: number, y: number) => { const row = Math.floor(y * mask.height) * mask.width, on = (at: number) => at >= 0 && at < mask.width && mask.data[row + at] > 0; let a = Math.floor(x * mask.width); if (y < 0 || y >= 1 || !on(a)) return; let b = a; while (on(a - 1)) a--; while (on(b + 1)) b++; return { left: a / mask.width, right: (b + 1) / mask.width, cut: a === 0 || b === mask.width - 1 }; };
  const middle = print.x + print.width / 2;
  for (let i = 1; i < 24; i++) {
    const y = print.y + print.height * i / 24, a = span(photo, middle, y), b = span(drawing, box.x + (middle - extent.x) * sx, box.y + (y - extent.y) * sy);
    if (a && b && !a.cut) spans.push({ middle: (b.left + b.right) / 2 - (box.x + ((a.left + a.right) / 2 - extent.x) * sx), width: (b.right - b.left) / ((a.right - a.left) * sx) });
  }
  if (spans.length < 8) return extent;
  // The width goes by the tighter rows, so lettering that reaches the edge is not pushed over it.
  const at4 = (values: number[], quarter: number) => values.sort((a, b) => a - b)[Math.floor(values.length * quarter / 4)], shift = at4(spans.map(item => item.middle), 2), width = at4(spans.map(item => item.width), 1);
  if (Math.abs(shift) > .08 || width < .75 || width > 1.35) return extent;
  // The same frame, moved and sized so that this print lands right.
  const next = sx * width, at = box.x + (middle - extent.x) * sx + shift;
  return { ...extent, width: box.width / next, x: middle - (at - box.x) / next };
}

type Mask = { data: Uint8Array; width: number; height: number };
type Frame = { x: number; y: number; width: number; height: number };
/**
 * Where the photo's garment sits against the drawing's. A photo often crops the garment (the top of a hood, the ends of
 * the sleeves) while the drawing shows all of it, so lining up the two extents would squash everything. The shapes
 * themselves are laid over each other instead. Returns the photo garment's extent as it would be if nothing were cropped.
 */
export function alignPhotoGarment(photo: Mask, drawing: Mask, extent: Frame, box: Frame): Frame {
  const points: [number, number][] = [], step = Math.max(1, Math.round(Math.max(photo.width, photo.height) / 110));
  let inPhoto = 0;
  for (let y = 0; y < photo.height; y += step) for (let x = 0; x < photo.width; x += step) if (photo.data[y * photo.width + x]) { points.push([(x + .5) / photo.width, (y + .5) / photo.height]); inPhoto++; }
  let drawn = 0; for (const value of drawing.data) drawn += value ? 1 : 0;
  if (!inPhoto || !drawn) return extent;
  // Drawing = photo * size + offset, in fractions of each picture. Only the part of the drawing the photo can show counts.
  type Fit = [number, number, number, number];
  const cellPhoto = step * step / (photo.width * photo.height), cellDrawing = 1 / (drawing.width * drawing.height);
  const score = ([sx, sy, ox, oy]: Fit) => {
    let hit = 0;
    for (const [x, y] of points) { const X = Math.floor((x * sx + ox) * drawing.width), Y = Math.floor((y * sy + oy) * drawing.height); if (X >= 0 && Y >= 0 && X < drawing.width && Y < drawing.height && drawing.data[Y * drawing.width + X]) hit++; }
    let seen = 0;
    for (let Y = 0; Y < drawing.height; Y += 2) for (let X = 0; X < drawing.width; X += 2) if (drawing.data[Y * drawing.width + X]) { const x = ((X + .5) / drawing.width - ox) / sx, y = ((Y + .5) / drawing.height - oy) / sy; if (x >= 0 && y >= 0 && x <= 1 && y <= 1) seen += 4; }
    const both = hit * cellPhoto * sx * sy, all = inPhoto * cellPhoto * sx * sy + seen * cellDrawing - both;
    return both / Math.max(1e-6, all) - .15 * Math.abs(Math.log(sy * photo.width / (sx * photo.height)));
  };
  const straight: Fit = [box.width / extent.width, box.height / extent.height, 0, 0]; straight[2] = box.x - extent.x * straight[0]; straight[3] = box.y - extent.y * straight[1];
  // The same scale both ways, held at the bottom, at the top and in the middle.
  const even = straight[0] * photo.height / photo.width, starts: Fit[] = [straight, ...[0, .5, 1].map((hold): Fit => [straight[0], even, straight[2], box.y + box.height * hold - (extent.y + extent.height * hold) * even])];
  let best = starts[0], top = -Infinity;
  for (const start of starts) {
    let now = start, value = score(now);
    for (let pace = .06; pace > .003; pace /= 2) for (let again = true, rounds = 0; again && rounds < 12; rounds++) {
      again = false;
      for (const k of [3, 2, 1, 0]) for (const sign of [1, -1]) {
        const next = [...now] as Fit;
        if (k < 2) { next[k] *= 1 + sign * pace; const middle = k ? extent.y + extent.height / 2 : extent.x + extent.width / 2; next[k + 2] += middle * (now[k] - next[k]); } else next[k] += sign * pace;
        const got = score(next); if (got > value + 1e-4) { now = next; value = got; again = true; }
      }
    }
    if (value > top) { top = value; best = now; }
  }
  if (top < .6) return extent;
  return { x: (box.x - best[2]) / best[0], y: (box.y - best[3]) / best[1], width: box.width / best[0], height: box.height / best[1] };
}
