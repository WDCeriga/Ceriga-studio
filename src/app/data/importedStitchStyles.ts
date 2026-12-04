import type { StitchSettings, StitchStyle } from './tshirtStitching';

/*
 * An uploaded garment's stitching is a drawing of dashes. Each dash keeps its place and angle;
 * the stitch type, weight, density and row spacing chosen in the Builder redraw it, so every
 * Builder stitch setup reads on any uploaded garment.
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
export const isTracedStitch = (settings: StitchSettings) =>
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
  const w = dash.thickness * weight, half = dash.length / 2 * Math.sqrt(10 / Math.max(4, settings.density ?? 10));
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
      const rx = half, ry = Math.max(w * 1.3, gap / 5), steps = 10;
      let d = '';
      for (let i = 0; i < steps; i++) {
        const t1 = i / steps * Math.PI * 2, t2 = (i + 1) / steps * Math.PI * 2;
        d += bar(...at(Math.cos(t1) * rx, Math.sin(t1) * ry), ...at(Math.cos(t2) * rx, Math.sin(t2) * ry), w * .7);
      }
      return d;
    }
    default: return row(0);
  }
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
  dashes.forEach((dash, index) => {
    const settings = settingsFor(dash, index), colour = (settings.color ?? base).toLowerCase();
    byColour.set(colour, (byColour.get(colour) ?? '') + dashMarks(dash, settings));
  });
  const groups = [...byColour].filter(([, d]) => d).map(([colour, d]) => colour === base.toLowerCase()
    ? `<g fill="#000000" stroke="none"><path d="${d}"/></g>` : `<g data-fixed-ink="" fill="${colour}" stroke="none"><path d="${d}"/></g>`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048">${groups.join('')}</svg>`;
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
