/**
 * Finds straight lettering in a flat picture and reads it by comparing each letter with real fonts.
 * Works on plain pixels, so it runs in the turnInto worker: nothing leaves the browser.
 */
type Pixels = { data: Uint8ClampedArray; width: number; height: number };
type Box = { x: number; y: number; width: number; height: number };
export const GRID_W = 14, GRID_H = 18;
/** One letter, stretched to fill a small grid. Top and bottom are measured from the baseline in capital heights. */
export type FontGlyph = { ch: string; grid: Float32Array; ratio: number; top: number; bottom: number };
export type FontSheet = { family: string; bold: boolean; glyphs: FontGlyph[]; ascender: number; small: number };
type Glyph = Box & { grid: Float32Array; ratio: number };
export type WordLine = {
  /** Centre and size of the ink in the line's own direction, as shares of the picture's width and height in pixels. */
  x: number; y: number; width: number; height: number; angle: number; colour: string; /** Has an outline or shadow of another colour round it. */ trimmed: boolean;
  glyphs: Glyph[]; /** The ink in the picture, for lifting it out. */ mask: Box & { on: Uint8Array }; /** The same ink turned level. The letters are boxes in it. */ level: { on: Uint8Array; width: number };
};
export type FoundLines = { lines: WordLine[]; width: number; height: number };
export type ReadLine = { text: string; font: number; miss: number; /** Letters after touching ones were parted. */ glyphs: Glyph[] };

/** Ink inside a box, averaged into the grid. */
export function gridOf(on: (x: number, y: number) => number, box: Box): Float32Array {
  const out = new Float32Array(GRID_W * GRID_H);
  for (let gy = 0; gy < GRID_H; gy++) for (let gx = 0; gx < GRID_W; gx++) {
    let sum = 0; for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) sum += on(box.x + Math.min(box.width - 1, Math.floor((gx + (a + .5) / 3) / GRID_W * box.width)), box.y + Math.min(box.height - 1, Math.floor((gy + (b + .5) / 3) / GRID_H * box.height)));
    out[gy * GRID_W + gx] = sum / 9;
  }
  return out;
}

type Part = Box & { area: number; id: number; kind: number };
/** Joined-up patches of the same label, corners included. Label 0 is skipped. */
function patches(label: Uint8Array, width: number, height: number, least: number) {
  const owner = new Int32Array(label.length), queue = new Int32Array(label.length), parts: Part[] = []; let id = 0;
  for (let start = 0; start < label.length; start++) {
    const kind = label[start]; if (!kind || owner[start]) continue;
    let head = 0, tail = 0, l = width, r = 0, t = height, b = 0; owner[start] = ++id; queue[tail++] = start;
    while (head < tail) {
      const i = queue[head++], x = i % width, y = (i - x) / width; if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue; const n = ny * width + nx; if (label[n] === kind && !owner[n]) { owner[n] = id; queue[tail++] = n; } }
    }
    if (tail >= least) parts.push({ x: l, y: t, width: r - l + 1, height: b - t + 1, area: tail, id, kind });
  }
  return { parts, owner };
}

/** The picture in its few main colours. 0 is see-through. */
function flatten({ data, width, height }: Pixels) {
  const bins = new Map<number, [number, number, number, number]>(), total = width * height; let solid = 0;
  for (let i = 0; i < total; i++) { const o = i * 4; if (data[o + 3] < 128) continue; solid++; const key = data[o] >> 4 << 8 | data[o + 1] >> 4 << 4 | data[o + 2] >> 4, bin = bins.get(key); if (bin) { bin[0] += data[o]; bin[1] += data[o + 1]; bin[2] += data[o + 2]; bin[3]++; } else bins.set(key, [data[o], data[o + 1], data[o + 2], 1]); }
  const far = (a: number[], b: number[]) => Math.sqrt(2 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + 3 * (a[2] - b[2]) ** 2) / 3;
  const colours: number[][] = [];
  for (const [r, g, b, n] of [...bins.values()].sort((a, b) => b[3] - a[3])) { if (n < solid * .0008 || colours.length >= 14) break; const colour = [r / n, g / n, b / n]; if (colours.every(other => far(other, colour) > 34)) colours.push(colour); }
  const near = new Map<number, number>(), label = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    const o = i * 4; if (data[o + 3] < 128) continue; const key = data[o] >> 3 << 10 | data[o + 1] >> 3 << 5 | data[o + 2] >> 3; let best = near.get(key);
    if (best === undefined) { best = 0; let least = Infinity; const own = [data[o], data[o + 1], data[o + 2]]; colours.forEach((colour, at) => { const d = far(colour, own); if (d < least) { least = d; best = at + 1; } }); near.set(key, best); }
    label[i] = best;
  }
  return { label, colours };
}
const median = (list: number[]) => { const sorted = [...list].sort((a, b) => a - b); return sorted[sorted.length >> 1] ?? 0; };
const hex = (colour: number[]) => '#' + colour.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');

export function findLines(pixels: Pixels): FoundLines {
  const { width, height } = pixels, { label, colours } = flatten(pixels), { parts, owner } = patches(label, width, height, 6), lines: WordLine[] = [], tallest = height * .75;
  for (let kind = 1; kind <= colours.length; kind++) {
    const own = parts.filter(part => part.kind === kind), big = own.filter(part => part.height >= 9 && part.height <= tallest && part.width < width * .6 && part.width < part.height * 4 && part.area > part.width * part.height * .08).sort((a, b) => b.area - a.area).slice(0, 700).sort((a, b) => a.x - b.x);
    const lead = big.map((_, i) => i), root = (i: number): number => { while (lead[i] !== i) i = lead[i] = lead[lead[i]]; return i; };
    for (let i = 0; i < big.length; i++) for (let j = i + 1; j < big.length; j++) {
      const a = big[i], b = big[j], tall = Math.max(a.height, b.height), low = Math.min(a.height, b.height), gap = b.x - a.x - a.width; if (gap > tall * 1.1) { if (b.x - a.x > width * .7) break; continue; }
      const shared = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y); if (gap < -.35 * Math.min(a.width, b.width) || low < tall * .42 || shared < low * .5) continue;
      lead[root(j)] = root(i);
    }
    const groups = new Map<number, Part[]>(); big.forEach((part, i) => { const r = root(i); (groups.get(r) ?? groups.set(r, []).get(r)!).push(part); });
    for (const group of groups.values()) { if (group.length < 2 || group.length > 60) continue; const line = lineOf(group, own, owner, label, width, height, colours); if (line) lines.push(line); }
  }
  // The gaps inside letters line up as well, but they sit inside the letters' own line.
  const inside = (a: WordLine, b: WordLine) => { const x = Math.min(a.mask.x + a.mask.width, b.mask.x + b.mask.width) - Math.max(a.mask.x, b.mask.x), y = Math.min(a.mask.y + a.mask.height, b.mask.y + b.mask.height) - Math.max(a.mask.y, b.mask.y); return x > 0 && y > 0 && x * y > a.mask.width * a.mask.height * .6; };
  return { lines: lines.filter(a => !lines.some(b => b !== a && b.mask.width * b.mask.height > a.mask.width * a.mask.height && b.glyphs.length >= a.glyphs.length * .6 && inside(a, b))).slice(0, 40), width, height };
}

function lineOf(group: Part[], own: Part[], owner: Int32Array, label: Uint8Array, width: number, height: number, colours: number[][]): WordLine | null {
  const tall = median(group.map(part => part.height)), left = Math.min(...group.map(part => part.x)), right = Math.max(...group.map(part => part.x + part.width)), pairs: number[] = [];
  // Slope from every pair of letters: a few with tails do not sway the middle value.
  for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) { const run = group[j].x + group[j].width / 2 - group[i].x - group[i].width / 2; if (run > tall * .6) pairs.push((group[j].y + group[j].height - group[i].y - group[i].height) / run, (group[j].y - group[i].y) / run); }
  let slope = group.length > 2 ? median(pairs) : 0; if (Math.abs(slope) * (right - left) < tall * .06) slope = 0;
  const angle = Math.atan(slope), cos = Math.cos(angle), sin = Math.sin(angle), at = (x: number) => { const near = group.reduce((a, b) => Math.abs(b.x + b.width / 2 - x) < Math.abs(a.x + a.width / 2 - x) ? b : a); return near; };
  // Dots, commas and accents belong to the letter they sit by.
  const ids = new Set(group.map(part => part.id)); for (const part of own) { if (ids.has(part.id) || part.height > tall * .5 || part.width > tall * .8) continue; const x = part.x + part.width / 2, y = part.y + part.height / 2; if (x < left - tall * .3 || x > right + tall * .4) continue; const near = at(x); if (y > near.y - tall * .5 && y < near.y + near.height + tall * .25) ids.add(part.id); }
  let l = width, r = 0, t = height, b = 0; for (const part of own) if (ids.has(part.id)) { l = Math.min(l, part.x); r = Math.max(r, part.x + part.width); t = Math.min(t, part.y); b = Math.max(b, part.y + part.height); }
  const mask = { x: l, y: t, width: r - l, height: b - t, on: new Uint8Array((r - l) * (b - t)) }; for (let y = t; y < b; y++) for (let x = l; x < r; x++) if (ids.has(owner[y * width + x])) mask.on[(y - t) * mask.width + x - l] = 1;
  // The line turned level, then cut into letters.
  const cx = l + mask.width / 2, cy = t + mask.height / 2, w = Math.ceil(mask.width * Math.abs(cos) + mask.height * Math.abs(sin)) + 2, h = Math.ceil(mask.width * Math.abs(sin) + mask.height * Math.abs(cos)) + 2, flat = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = x + .5 - w / 2, v = y + .5 - h / 2, px = Math.floor(cx + u * cos - v * sin) - l, py = Math.floor(cy + u * sin + v * cos) - t; if (px >= 0 && py >= 0 && px < mask.width && py < mask.height) flat[y * w + x] = mask.on[py * mask.width + px]; }
  const boxes: Box[] = [];
  for (const part of patches(flat, w, h, 4).parts.sort((a, b) => a.x - b.x)) {
    const last = boxes.at(-1), shared = last ? Math.min(last.x + last.width, part.x + part.width) - Math.max(last.x, part.x) : 0;
    if (last && shared > Math.min(last.width, part.width) * .55) { const x = Math.min(last.x, part.x), y = Math.min(last.y, part.y); boxes[boxes.length - 1] = { x, y, width: Math.max(last.x + last.width, part.x + part.width) - x, height: Math.max(last.y + last.height, part.y + part.height) - y }; }
    else boxes.push({ x: part.x, y: part.y, width: part.width, height: part.height });
  }
  if (boxes.length < 2) return null;
  // Arched or bouncing letters do not share a line, and are left as a picture.
  const full = boxes.filter(box => box.height > tall * .5), floor = median(full.map(box => box.y + box.height)), roof = median(full.map(box => box.y)); if (full.filter(box => Math.min(Math.abs(box.y + box.height - floor), Math.abs(box.y - roof)) < tall * .12).length < full.length * .7) return null;
  const x0 = Math.min(...boxes.map(box => box.x)), x1 = Math.max(...boxes.map(box => box.x + box.width)), y0 = Math.min(...boxes.map(box => box.y)), y1 = Math.max(...boxes.map(box => box.y + box.height)), u = (x0 + x1) / 2 - w / 2, v = (y0 + y1) / 2 - h / 2;
  const glyphs = boxes.map(box => ({ ...box, ratio: Math.log(box.width / box.height), grid: gridOf((x, y) => flat[y * w + x], box) }));
  return { x: cx + u * cos - v * sin, y: cy + u * sin + v * cos, width: x1 - x0, height: y1 - y0, angle: angle * 180 / Math.PI, colour: hex(colours[group[0].kind - 1]), trimmed: trimmed(mask, label, width, height, tall), glyphs, mask, level: { on: flat, width: w } };
}
/** A colour that hugs the letters but is gone a little further out is an outline or a shadow. */
function trimmed(mask: WordLine['mask'], label: Uint8Array, width: number, height: number, tall: number) {
  const near = new Map<number, number>(), far = new Map<number, number>(), out = Math.max(6, Math.round(tall * .3)); let edges = 0;
  for (let y = 0; y < mask.height; y += 2) for (let x = 0; x < mask.width; x++) {
    if (!mask.on[y * mask.width + x] || x && mask.on[y * mask.width + x - 1]) continue; let clear = true; for (let k = 1; k <= out && x - k >= 0; k++) if (mask.on[y * mask.width + x - k]) { clear = false; break; } if (!clear) continue;
    const px = mask.x + x, py = mask.y + y; if (px - out < 0) continue; edges++; const a = label[py * width + px - 3], b = label[py * width + px - out]; near.set(a, (near.get(a) ?? 0) + 1); far.set(b, (far.get(b) ?? 0) + 1);
  }
  const top = (map: Map<number, number>) => [...map].sort((a, b) => b[1] - a[1])[0]; if (edges < 5) return false; const a = top(near), b = top(far);
  return a[0] !== b[0] && a[1] > edges * .6 && b[1] > edges * .5;
}

const shapeMiss = (a: Float32Array, b: Float32Array) => { let sum = 0; for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]); return sum / a.length; };
/** Tries each way the line could sit in the font: all capitals, capitals with small letters, or small letters only. */
function fits(line: WordLine, sheet: FontSheet, pick: (at: number) => FontGlyph[]) {
  const { glyphs } = line, heights = glyphs.map(g => g.height), top = Math.max(...heights), mid = median(heights), floors = [median(glyphs.filter(g => g.height > mid * .6).map(g => g.y + g.height))];
  const shapes = glyphs.map((glyph, i) => pick(i).map(item => ({ item, miss: shapeMiss(glyph.grid, item.grid) + .16 * Math.min(1.5, Math.abs(glyph.ratio - item.ratio)) })));
  let best = { miss: Infinity, chosen: [] as FontGlyph[], each: [] as number[] };
  for (const cap of [top, mid, top / sheet.ascender, mid / sheet.small, top / sheet.small]) for (const floor of floors) {
    let sum = 0; const chosen: FontGlyph[] = [], each: number[] = [];
    glyphs.forEach((glyph, i) => { const high = (floor - glyph.y) / cap, low = (floor - glyph.y - glyph.height) / cap; let least = Infinity, at = shapes[i][0]?.item; for (const { item, miss } of shapes[i]) { const all = miss + .42 * Math.min(1, Math.abs(high - item.top) + Math.abs(low - item.bottom)); if (all < least) { least = all; at = item; } } sum += Math.min(1, least); chosen.push(at); each.push(least); });
    if (sum / glyphs.length < best.miss) best = { miss: sum / glyphs.length, chosen, each };
  }
  return best;
}
const spaced = (line: WordLine, letters: string[]) => {
  const { glyphs } = line, gaps = glyphs.slice(1).map((g, i) => g.x - glyphs[i].x - glyphs[i].width), usual = median(gaps), tall = Math.max(...glyphs.map(g => g.height)), least = Math.max(tall * .2, usual + tall * .16, usual * 1.7);
  return letters.map((ch, i) => (i && gaps[i - 1] > least ? ' ' : '') + ch).join('');
};
/** Shapes that look alike are settled by the letters round them. */
const settle = (text: string) => text.split(' ').map(word => {
  const digits = word.replace(/[^2-9]/g, '').length, letters = word.replace(/[^A-Za-z]/g, '').replace(/[OoIl]/g, '').length, upper = word.replace(/[^A-Z]/g, '').replace(/[IO]/g, '').length, lower = word.replace(/[^a-z]/g, '').replace(/[lo]/g, '').length;
  if (digits > letters) return word.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1');
  if (!letters && /^[01OoIl]+$/.test(word)) return word;
  let next = word.replace(/0/g, upper >= lower ? 'O' : 'o'); if (letters) next = next.replace(/[1|]/g, upper >= lower ? 'I' : 'l');
  // Letters drawn the same in both cases follow the ones that are not.
  const rest = next.slice(1), big = rest.replace(/[^ABDEFGHJLMNQRTY]/g, '').length, small = rest.replace(/[^abdefghijmnqrty]/g, '').length;
  if (small > big) next = next[0] + rest.replace(/[CKOPSUVWXZ]/g, ch => ch.toLowerCase()).replace(/I/g, 'l'); else if (big > small) next = next[0].toUpperCase() + rest.replace(/[ckopsuvwxz]/g, ch => ch.toUpperCase()).replace(/l/g, 'I');
  return next;
}).join(' ');

/** A shape too wide to be one letter is cut where its ink is thinnest. */
function parted(line: WordLine, at: number): Glyph[][] {
  const glyph = line.glyphs[at], { on, width } = line.level, ink = (x: number, y: number) => on[y * width + x], thick = Array.from({ length: glyph.width }, (_, x) => { let sum = 0; for (let y = 0; y < glyph.height; y++) sum += ink(glyph.x + x, glyph.y + y); return sum; });
  const cuts = thick.map((sum, x) => ({ sum, x })).filter(({ sum, x }) => x > glyph.width * .2 && x < glyph.width * .8 && sum <= (thick[x - 1] ?? 0) && sum <= (thick[x + 1] ?? 0) && sum < glyph.height * .5).sort((a, b) => a.sum - b.sum), chosen: number[] = [];
  for (const { x } of cuts) { if (chosen.every(other => Math.abs(other - x) > glyph.width * .07)) chosen.push(x); if (chosen.length === 4) break; }
  const piece = (from: number, to: number): Glyph | null => { let l = to, r = -1, t = glyph.height, b = -1; for (let y = 0; y < glyph.height; y++) for (let x = from; x < to; x++) if (ink(glyph.x + x, glyph.y + y)) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); } if (r < 0) return null; const box = { x: glyph.x + l, y: glyph.y + t, width: r - l + 1, height: b - t + 1 }; return { ...box, ratio: Math.log(box.width / box.height), grid: gridOf(ink, box) }; };
  return chosen.map(x => [piece(0, x), piece(x, glyph.width)]).filter((pair): pair is Glyph[] => pair.every(Boolean));
}
export function readLine(from: WordLine, sheets: FontSheet[]): ReadLine {
  let line = from, best = { font: 0, found: { miss: Infinity, chosen: [] as FontGlyph[], each: [] as number[] } };
  const read = () => { best = { font: 0, found: { miss: Infinity, chosen: [], each: [] } }; sheets.forEach((sheet, font) => { const found = fits(line, sheet, () => sheet.glyphs); if (found.miss < best.found.miss) best = { font, found }; }); };
  read(); if (!Number.isFinite(best.found.miss)) return { text: '', font: 0, miss: 1, glyphs: line.glyphs };
  for (let round = 0; round < 6; round++) {
    const sheet = sheets[best.font], doubt = best.found.each.map((miss, at) => ({ miss, at })).filter(({ miss, at }) => miss > .13 && line.glyphs[at].width > line.glyphs[at].height * .55).sort((a, b) => b.miss - a.miss).slice(0, 4); let better: WordLine | null = null, least = best.found.each.reduce((sum, miss) => sum + miss, 0);
    // One more letter must earn its place, or every wide letter would fall apart.
    for (const { at } of doubt) for (const pair of parted(line, at)) { const next = { ...line, glyphs: [...line.glyphs.slice(0, at), ...pair, ...line.glyphs.slice(at + 1)] }, found = fits(next, sheet, () => sheet.glyphs), sum = found.each.reduce((all, miss) => all + miss, 0) + .02; if (sum < least) { least = sum; better = next; } }
    if (!better) break; line = better; read();
  }
  return { text: settle(spaced(line, best.found.chosen.map(item => item.ch))), font: best.font, miss: best.found.miss, glyphs: line.glyphs };
}
/** The font closest to the line, once the words are known. */
export function closestFont(line: WordLine, text: string, sheets: FontSheet[]): { font: number; miss: number } | null {
  const letters = [...text.replace(/\s/g, '')]; if (letters.length !== line.glyphs.length) return null; let best = { font: -1, miss: Infinity };
  sheets.forEach((sheet, font) => { const known = letters.map(ch => sheet.glyphs.filter(item => item.ch === ch)); if (known.some(list => !list.length)) return; const { miss } = fits(line, sheet, i => known[i]); if (miss < best.miss) best = { font, miss }; });
  return best.font < 0 ? null : best;
}
