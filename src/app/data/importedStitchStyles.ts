import type { StitchSettings, StitchStyle } from './tshirtStitching';
import { needsSewnInk, sewnInk, smoothRow } from './sewnStitch';

/*
 * An uploaded garment's stitching is a drawing of dashes. Dashes that follow one another are joined
 * into the seam they were sewn along; the stitch type, weight, density and row spacing chosen in the
 * Builder are then sewn along that seam without a break, so every setup reads on any uploaded garment.
 */

export type Dash = { x: number; y: number; angle: number; length: number; thickness: number };

/** The longest a single traced stitch can be, in the 2048 drawing. */
export const DASH_MAX = 24;
/** Drawing pixels per millimetre on a typical garment filling the 2048 canvas. */
const PX_PER_MM = 2.2;

type Matrix = [number, number, number, number, number, number];
const multiply = (a: Matrix, b: Matrix): Matrix => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];

function parseTransform(text: string): Matrix {
  let m: Matrix = [1, 0, 0, 1, 0, 0];
  for (const [, kind, args] of text.matchAll(/(translate|scale)\(([^)]*)\)/g)) {
    const [a = 0, b] = args.split(/[\s,]+/).filter(Boolean).map(Number);
    m = multiply(m, kind === 'translate' ? [1, 0, 0, 1, a, b ?? 0] : [a, 0, 0, b ?? a, 0, 0]);
  }
  return m;
}

/** Every point a path visits (end and control points), in its own units. */
export function pathPoints(d: string) {
  const tokens = d.match(/[MmLlCcHhVvZz]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  const points: [number, number][] = [];
  let x = 0, y = 0, startX = 0, startY = 0, cmd = '', i = 0;
  const take = (n: number) => { const values = tokens.slice(i, i + n).map(Number); i += n; return values; };
  while (i < tokens.length) {
    if (/[a-z]/i.test(tokens[i])) cmd = tokens[i++];
    if (cmd === 'Z' || cmd === 'z') { x = startX; y = startY; continue; }
    if (i >= tokens.length) break;
    const rel = cmd === cmd.toLowerCase();
    switch (cmd.toUpperCase()) {
      case 'M': { const [a, b] = take(2); x = rel ? x + a : a; y = rel ? y + b : b; startX = x; startY = y; cmd = rel ? 'l' : 'L'; break; }
      case 'L': { const [a, b] = take(2); x = rel ? x + a : a; y = rel ? y + b : b; break; }
      case 'H': { const [a] = take(1); x = rel ? x + a : a; break; }
      case 'V': { const [b] = take(1); y = rel ? y + b : b; break; }
      case 'C': { const v = take(6); const ox = rel ? x : 0, oy = rel ? y : 0;
        points.push([ox + v[0], oy + v[1]], [ox + v[2], oy + v[3]]); x = ox + v[4]; y = oy + v[5]; break; }
      default: return points;
    }
    points.push([x, y]);
  }
  return points;
}

const dashCache = new Map<string, Dash[]>();

/** The dashes of a traced stitch drawing, in the shared 2048 space. */
export function stitchDashes(svg: string | undefined): Dash[] {
  if (!svg) return [];
  const known = dashCache.get(svg);
  if (known) return known;
  const dashes: Dash[] = [];
  // Group transforms that wrap the paths (potrace flips and scales its own units).
  const head = svg.slice(0, svg.indexOf('<path'));
  const matrix = [...head.matchAll(/<g\b[^>]*\btransform="([^"]*)"/g)].reduce<Matrix>((m, [, t]) => multiply(m, parseTransform(t)), [1, 0, 0, 1, 0, 0]);
  for (const [, d] of svg.matchAll(/<path\b[^>]*\bd="([^"]*)"/g)) {
    const raw = pathPoints(d);
    if (raw.length < 2) continue;
    const pts = raw.map(([px, py]) => [matrix[0] * px + matrix[2] * py + matrix[4], matrix[1] * px + matrix[3] * py + matrix[5]]);
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    let sxx = 0, syy = 0, sxy = 0;
    for (const [px, py] of pts) { sxx += (px - cx) ** 2; syy += (py - cy) ** 2; sxy += (px - cx) * (py - cy); }
    const angle = Math.atan2(2 * sxy, sxx - syy) / 2, ux = Math.cos(angle), uy = Math.sin(angle);
    let lo = Infinity, hi = -Infinity, nlo = Infinity, nhi = -Infinity;
    for (const [px, py] of pts) {
      const along = (px - cx) * ux + (py - cy) * uy, across = -(px - cx) * uy + (py - cy) * ux;
      lo = Math.min(lo, along); hi = Math.max(hi, along); nlo = Math.min(nlo, across); nhi = Math.max(nhi, across);
    }
    const length = hi - lo, thickness = nhi - nlo;
    if (length > DASH_MAX || length <= 0) continue;
    dashes.push({ x: cx + ux * (lo + hi) / 2 - uy * (nlo + nhi) / 2, y: cy + uy * (lo + hi) / 2 + ux * (nlo + nhi) / 2, angle, length, thickness: Math.max(1.2, Math.min(thickness, 6)) });
  }
  if (dashCache.size > 24) dashCache.clear();
  dashCache.set(svg, dashes);
  return dashes;
}

/** True when the setup is the drawing's own stitch, so the traced drawing can be shown as it is. */
export const isTracedStitch = (settings: StitchSettings) => !needsSewnInk(settings) &&
  (settings.style ?? 'standard') === 'standard' && (settings.thread ?? 'regular') === 'regular' && (settings.density ?? 10) === 10;

const n = (value: number) => Math.round(value * 10) / 10;

/** One straight bar from (x1, y1) to (x2, y2), width w, as a filled path. */
function bar(x1: number, y1: number, x2: number, y2: number, w: number) {
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1, ox = -dy / len * w / 2, oy = dx / len * w / 2;
  return `M${n(x1 + ox)} ${n(y1 + oy)}L${n(x2 + ox)} ${n(y2 + oy)}L${n(x2 - ox)} ${n(y2 - oy)}L${n(x1 - ox)} ${n(y1 - oy)}Z`;
}

/** The marks for one dash in one stitch setup. */
export function dashMarks(dash: Dash, settings: StitchSettings): string {
  const style: StitchStyle = settings.style ?? 'standard';
  if (style === 'none') return '';
  const weight = { fine: .75, regular: 1, heavy: 1.45 }[settings.thread ?? 'regular'];
  const w = dash.thickness * weight, half = dash.length / 2;
  const gap = (settings.spacingMm ?? 6) * PX_PER_MM;
  const ux = Math.cos(dash.angle), uy = Math.sin(dash.angle), nx = -uy, ny = ux;
  // A point `a` along the seam and `b` across it, from the dash centre.
  const at = (a: number, b: number): [number, number] => [dash.x + ux * a + nx * b, dash.y + uy * a + ny * b];
  const row = (b: number, w2 = w, h = half) => bar(...at(-h, b), ...at(h, b), w2);
  const zig = (from: number, to: number) => bar(...at(-half, from), ...at(0, to), w * .8) + bar(...at(0, to), ...at(half, from), w * .8);
  switch (style) {
    case 'double': return row(-gap / 2) + row(gap / 2);
    case 'triple': return row(-gap / 2) + row(0) + row(gap / 2);
    // Two needle rows on top, with the looper's thread showing faintly between them.
    case 'coverstitch': return row(-gap / 2) + row(gap / 2) + bar(...at(-half, -gap / 2), ...at(half, gap / 2), w * .45);
    case 'overlock': return zig(-gap / 2, gap / 2) + row(-gap / 2, w * .7, dash.length / 2 + 1);
    case 'zigzag': return zig(-gap / 3, gap / 3);
    case 'flatlock': return zig(-gap / 2, gap / 2) + row(-gap / 2, w * .6, dash.length / 2 + 1) + row(gap / 2, w * .6, dash.length / 2 + 1);
    case 'chain': {
      // A linked loop: an open oval drawn as short bars.
      const rx = half, ry = Math.max(w * 1.5, half * .52), steps = 12;
      let d = '';
      for (let i = 0; i < steps; i++) {
        const t1 = i / steps * Math.PI * 2, t2 = (i + 1) / steps * Math.PI * 2;
        d += bar(...at(Math.cos(t1) * rx, Math.sin(t1) * ry), ...at(Math.cos(t2) * rx, Math.sin(t2) * ry), w * .85);
      }
      return d;
    }
    default: return row(0);
  }
}

type Run = { dashes: number[]; closed: boolean };
const runCache = new WeakMap<Dash[], { runs: Run[]; period: number }>();
const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const ends = (dash: Dash): [number, number][] => [-1, 1].map(side => [dash.x + Math.cos(dash.angle) * dash.length / 2 * side, dash.y + Math.sin(dash.angle) * dash.length / 2 * side]);

/** Dashes that carry on from one another, end to end, as the seams they were sewn along. */
export function stitchRuns(dashes: Dash[]) {
  const known = runCache.get(dashes);
  if (known) return known;
  const reach = Math.max(20, Math.min(34, 2.4 * (middle(dashes.map(dash => dash.length)) ?? 0)));
  const tips = dashes.flatMap((dash, index) => ends(dash).map(([x, y], side) => ({ index, side, x, y, ux: Math.cos(dash.angle) * (side ? 1 : -1), uy: Math.sin(dash.angle) * (side ? 1 : -1), dot: dash.length < 6 })));
  const cells = new Map<string, number[]>(), cell = (x: number, y: number) => `${Math.floor(x / reach)},${Math.floor(y / reach)}`;
  tips.forEach((tip, i) => { const key = cell(tip.x, tip.y); cells.set(key, [...(cells.get(key) ?? []), i]); });
  const pairs: { a: number; b: number; cost: number }[] = [];
  tips.forEach((tip, a) => {
    for (let gx = -1; gx <= 1; gx++) for (let gy = -1; gy <= 1; gy++) for (const b of cells.get(cell(tip.x + gx * reach, tip.y + gy * reach)) ?? []) {
      const other = tips[b];
      if (b <= a || other.index === tip.index) continue;
      const dx = other.x - tip.x, dy = other.y - tip.y, distance = Math.hypot(dx, dy);
      if (distance > reach) continue;
      // Each dash points at the next one; a second row beside it does not.
      const from = dashes[tip.index], to = dashes[other.index], cx = to.x - from.x, cy = to.y - from.y, centre = Math.hypot(cx, cy) || 1;
      const ahead = tip.dot ? 1 : (tip.ux * cx + tip.uy * cy) / centre, back = other.dot ? 1 : -(other.ux * cx + other.uy * cy) / centre;
      if (ahead < .78 || back < .78) continue;
      pairs.push({ a, b, cost: distance * (1 + (2 - ahead - back) * 4) + (tip.dot || other.dot ? 4 : 0) });
    }
  });
  const joined = new Map<number, number>();
  for (const { a, b } of pairs.sort((p, q) => p.cost - q.cost)) if (!joined.has(a) && !joined.has(b)) { joined.set(a, b); joined.set(b, a); }
  const seen = new Set<number>(), runs: Run[] = [];
  const walk = (start: number, side: number) => {
    const run: number[] = [];
    let index = start, enter = side;
    for (;;) {
      run.push(index); seen.add(index);
      const next = joined.get(index * 2 + 1 - enter);
      if (next === undefined) return runs.push({ dashes: run, closed: false });
      if (seen.has(next >> 1)) return runs.push({ dashes: run, closed: next >> 1 === start && run.length > 2 });
      index = next >> 1; enter = next & 1;
    }
  };
  dashes.forEach((_, index) => { for (const side of [0, 1]) if (!seen.has(index) && !joined.has(index * 2 + side)) walk(index, side); });
  dashes.forEach((_, index) => { if (!seen.has(index)) walk(index, 0); });
  // Every seam is sewn the same way round (left to right, top to bottom), so one-sided stitches face the same way along a hem.
  for (const run of runs) {
    const first = dashes[run.dashes[0]], last = dashes[run.dashes[run.dashes.length - 1]], dx = last.x - first.x, dy = last.y - first.y;
    const turn = run.closed ? run.dashes.reduce((sum, index, i) => { const next = dashes[run.dashes[(i + 1) % run.dashes.length]]; return sum + dashes[index].x * next.y - next.x * dashes[index].y; }, 0) : Math.abs(dx) >= Math.abs(dy) ? dx : dy;
    if (turn < 0) run.dashes.reverse();
  }
  const steps = runs.flatMap(run => run.dashes.slice(1).map((index, i) => Math.hypot(dashes[index].x - dashes[run.dashes[i]].x, dashes[index].y - dashes[run.dashes[i]].y)));
  const result = { runs, period: Math.max(14, Math.min(28, middle(steps) ?? 22)) };
  runCache.set(dashes, result);
  return result;
}

/** The chosen stitch sewn along one stretch of a seam. */
function sewn(points: [number, number][], thickness: number, period: number, settings: StitchSettings) {
  const at = [0];
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  const total = at[at.length - 1], style = settings.style ?? 'standard';
  if (!total) return '';
  const place = (distance: number): [number, number] => {
    const s = Math.max(0, Math.min(total, distance));
    let i = 1;
    while (i < at.length - 1 && at[i] < s) i++;
    const share = (s - at[i - 1]) / (at[i] - at[i - 1] || 1);
    return [points[i - 1][0] + (points[i][0] - points[i - 1][0]) * share, points[i - 1][1] + (points[i][1] - points[i - 1][1]) * share];
  };
  const count = Math.max(1, Math.round(total / Math.max(7, period * 10 / Math.max(4, settings.density ?? 10)))), pitch = total / count;
  // Looped and zigzag stitches run into each other; straight rows leave the gap between two stitches.
  const length = style === 'chain' ? pitch * 1.06 : ['zigzag', 'overlock', 'flatlock'].includes(style) ? pitch : pitch * .64;
  let d = '';
  for (let i = 0; i < count; i++) {
    const [ax, ay] = place(i * pitch), [bx, by] = place((i + 1) * pitch);
    const [x, y] = place((i + .5) * pitch);
    d += dashMarks({ x, y, angle: Math.atan2(by - ay, bx - ax), length, thickness }, settings);
  }
  return d;
}

const svgCache = new Map<string, string>();

/**
 * A stitch drawing redrawn in the chosen setups; `settingsFor` gives each dash its setup.
 * Dashes in the layer's own thread colour follow it; a part given its own colour keeps it.
 */
export function styledStitchSvg(source: string, dashes: Dash[], settingsFor: (dash: Dash, index: number) => StitchSettings, base: string, key: string) {
  const cacheKey = `${source.length}:${source.slice(-64)}:${base}:${key}`;
  const known = svgCache.get(cacheKey);
  if (known !== undefined) return known;
  const byColour = new Map<string, string>();
  const add = (settings: StitchSettings, d: string) => { const colour = (settings.color ?? base).toLowerCase(); byColour.set(colour, (byColour.get(colour) ?? '') + d); };
  const { runs, period } = stitchRuns(dashes);
  let thread = '';
  for (const run of runs) {
    const items = run.dashes.map(index => ({ dash: dashes[index], settings: settingsFor(dashes[index], index) }));
    // A mark on its own is a tack or a speck of ink, not a seam to sew along.
    if (items.length === 1) { const [{ dash, settings }] = items; if (settings.style !== 'none') add(settings, dashMarks(dash, { ...settings, style: 'standard' })); continue; }
    const thickness = Math.max(3.8, middle(items.map(item => item.dash.thickness)));
    const lines = items.map(({ dash }, i) => {
      const [a, z] = ends(dash), near = i ? items[i - 1].dash : null, next = items[i + 1]?.dash;
      const turned = near ? Math.hypot(z[0] - near.x, z[1] - near.y) < Math.hypot(a[0] - near.x, a[1] - near.y) : Math.hypot(a[0] - next!.x, a[1] - next!.y) < Math.hypot(z[0] - next!.x, z[1] - next!.y);
      return turned ? [z, a] : [a, z];
    });
    // Parts with their own setup change the stitch where the seam passes from one to the other.
    for (let from = 0; from < items.length;) {
      let to = from;
      while (to + 1 < items.length && (items[to + 1].settings === items[from].settings || JSON.stringify(items[to + 1].settings) === JSON.stringify(items[from].settings))) to++;
      const points = lines.slice(from, to + 1).flat();
      if (to + 1 < items.length) points.push(lines[to + 1][0]);
      else if (run.closed) points.push(lines[0][0]);
      const setup = items[from].settings;
      if (needsSewnInk(setup)) { const ink = sewnInk(smoothRow(points.map(([x, y]) => ({ x, y }))), setup, setup.color ?? base, { closed: run.closed }); thread += ink.sewn + ink.loose; }
      else if (setup.style !== 'none') add(items[from].settings, sewn(points, thickness, period, items[from].settings));
      from = to + 1;
    }
  }
  const groups = [...byColour].filter(([, d]) => d).map(([colour, d]) => colour === base.toLowerCase()
    ? `<g fill="#000000" stroke="none"><path d="${d}"/></g>` : `<g data-fixed-ink="" fill="${colour}" stroke="none"><path d="${d}"/></g>`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048">${groups.join('')}${thread && `<g data-fixed-ink="">${thread}</g>`}</svg>`;
  if (svgCache.size > 48) svgCache.clear();
  svgCache.set(cacheKey, svg);
  return svg;
}

/** Which region each dash sits in: the smallest region whose outline contains its centre. */
export function dashRegions(dashes: Dash[], regions: { id: string; path: string }[]): (string | undefined)[] {
  if (typeof Path2D === 'undefined' || typeof document === 'undefined' || !regions.length) return dashes.map(() => undefined);
  const context = document.createElement('canvas').getContext('2d');
  if (!context) return dashes.map(() => undefined);
  const shapes = regions.map(region => {
    const pts = pathPoints(region.path);
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    return { id: region.id, path: new Path2D(region.path), area: pts.length ? (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)) : Infinity };
  }).sort((a, b) => a.area - b.area);
  // A stitch rides on a seam, so look a little either side of it too.
  return dashes.map(dash => {
    const probes: [number, number][] = [[dash.x, dash.y], [dash.x - Math.sin(dash.angle) * 4, dash.y + Math.cos(dash.angle) * 4], [dash.x + Math.sin(dash.angle) * 4, dash.y - Math.cos(dash.angle) * 4]];
    return shapes.find(shape => probes.some(([x, y]) => context.isPointInPath(shape.path, x, y)))?.id;
  });
}
