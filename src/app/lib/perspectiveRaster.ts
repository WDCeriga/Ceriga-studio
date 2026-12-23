import { quadMap, UNIT_QUAD, type Quad } from './designGeometry';

/** The most a distort enlarges any part of the artwork, along either direction. 1 means nowhere larger than its own size. */
export function quadStretch(quad: Quad, width: number, height: number) {
  const map = quadMap(quad), step = .001;
  return UNIT_QUAD.reduce((most, corner) => {
    const at = map.project(corner), across = map.project({ x: corner.x + (corner.x ? -step : step), y: corner.y }), down = map.project({ x: corner.x, y: corner.y + (corner.y ? -step : step) });
    return Math.max(most, Math.hypot((across.x - at.x) * width, (across.y - at.y) * height) / (step * width), Math.hypot((down.x - at.x) * width, (down.y - at.y) * height) / (step * height));
  }, 1);
}

export type Raster = { data: Uint8ClampedArray; width: number; height: number };
export type Box = { x: number; y: number; width: number; height: number };

/** Where flat artwork with `padding` around it lands once distorted, in the artwork's own units. */
export function projectedBox(quad: Quad, width: number, height: number, padding: number): Box {
  const map = quadMap(quad), px = padding / width, py = padding / height, points: { x: number; y: number }[] = [];
  // Padding past the vanishing line has no place on the page, so each side keeps only the reach that does.
  for (const u of [-px, 0, 1, 1 + px]) for (const v of [-py, 0, 1, 1 + py]) { const m = map.project({ x: u, y: v }), back = map.inverse(m); if (Math.abs(back.x - u) < 1e-6 && Math.max(Math.abs(m.x), Math.abs(m.y)) < 12) points.push(m); }
  const xs = points.map(p => p.x * width), ys = points.map(p => p.y * height), x = Math.floor(Math.min(...xs)) - 1, y = Math.floor(Math.min(...ys)) - 1;
  return { x, y, width: Math.ceil(Math.max(...xs)) + 1 - x, height: Math.ceil(Math.max(...ys)) + 1 - y };
}

/** One output pixel: the average of n × n reads of the source, spread over the area that pixel covers there. */
function sample({ data, width: sw, height: sh }: Raster, u: number, v: number, ux: number, vx: number, uy: number, vy: number, n: number, out: Uint8ClampedArray, q: number) {
  let r = 0, g = 0, b = 0, a = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const dx = (i + .5) / n - .5, dy = (j + .5) / n - .5, x = u + ux * dx + uy * dy - .5, y = v + vx * dx + vy * dy - .5;
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    for (let k = 0; k < 4; k++) {
      const px = x0 + (k & 1), py = y0 + (k >> 1); if (px < 0 || py < 0 || px >= sw || py >= sh) continue;
      const p = (py * sw + px) * 4, w = data[p + 3] * (k & 1 ? fx : 1 - fx) * (k >> 1 ? fy : 1 - fy); if (!w) continue;
      r += data[p] * w; g += data[p + 1] * w; b += data[p + 2] * w; a += w;
    }
  }
  const alpha = Math.round(a / (n * n));
  // Where a bend folds over itself, or two mesh cells share an edge, the more solid ink stays.
  if (!alpha || alpha < out[q + 3]) return;
  out[q] = r / a; out[q + 1] = g / a; out[q + 2] = b / a; out[q + 3] = alpha;
}
const reads = (shrink: number) => Math.min(8, Math.max(1, Math.ceil(shrink - .25)));

/**
 * Bends artwork through a fine mesh, one output pixel at a time. Clipped canvas triangles leave hairline cracks through
 * solid ink where they meet, which would print. `map` takes a point of the source (0–1) to output pixels.
 */
export async function meshRaster(source: Raster, map: (x: number, y: number) => { x: number; y: number }, width: number, height: number, segments: number, cancelled: () => boolean = () => false): Promise<Raster | undefined> {
  const out = new Uint8ClampedArray(width * height * 4), { width: sw, height: sh } = source;
  // One source pixel beyond each side, so artwork that reaches its own edge still ends smoothly.
  const line = (i: number, size: number) => i === 0 ? -1 / size : i === segments ? 1 + 1 / size : i / segments;
  const row = (j: number) => Array.from({ length: segments + 1 }, (_, i) => { const x = line(i, sw), y = line(j, sh); return { ...map(x, y), u: x * sw, v: y * sh }; });
  let above = row(0), began = performance.now();
  for (let j = 1; j <= segments; j++) {
    const next = row(j);
    for (let i = 0; i < segments; i++) for (const [a, b, c] of [[above[i], above[i + 1], next[i + 1]], [above[i], next[i + 1], next[i]]]) {
      const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y); if (Math.abs(area) < 1e-6) continue;
      const ux = ((b.u - a.u) * (c.y - a.y) - (c.u - a.u) * (b.y - a.y)) / area, uy = ((c.u - a.u) * (b.x - a.x) - (b.u - a.u) * (c.x - a.x)) / area;
      const vx = ((b.v - a.v) * (c.y - a.y) - (c.v - a.v) * (b.y - a.y)) / area, vy = ((c.v - a.v) * (b.x - a.x) - (b.v - a.v) * (c.x - a.x)) / area;
      const n = reads(Math.max(Math.hypot(ux, vx), Math.hypot(uy, vy)));
      const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))), x1 = Math.min(width - 1, Math.ceil(Math.max(a.x, b.x, c.x))), y0 = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))), y1 = Math.min(height - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const px = x + .5, py = y + .5, w1 = ((px - a.x) * (c.y - a.y) - (c.x - a.x) * (py - a.y)) / area, w2 = ((b.x - a.x) * (py - a.y) - (px - a.x) * (b.y - a.y)) / area;
        if (w1 < -1e-9 || w2 < -1e-9 || w1 + w2 > 1 + 1e-9) continue;
        sample(source, a.u + ux * (px - a.x) + uy * (py - a.y), a.v + vx * (px - a.x) + vy * (py - a.y), ux, vx, uy, vy, n, out, (y * width + x) * 4);
      }
    }
    above = next;
    if (performance.now() - began > 14) { await new Promise(resolve => setTimeout(resolve)); if (cancelled()) return undefined; began = performance.now(); }
  }
  return { data: out, width, height };
}

/**
 * Draws flat artwork through a perspective, one output pixel at a time. Browsers stretch a small copy instead, which goes
 * blurry at the enlarged end. Parts that shrink are averaged, so small lettering stays smooth. Alpha is weighted, so
 * edges never pick up a dark or light rim. Yields between rows to keep the editor responsive.
 */
export async function projectRaster(source: Raster, quad: Quad, frame: { width: number; height: number; padding: number }, box: Box, scale: number, cancelled: () => boolean = () => false): Promise<Raster | undefined> {
  const width = Math.max(1, Math.round(box.width * scale)), height = Math.max(1, Math.round(box.height * scale)), out = new Uint8ClampedArray(width * height * 4);
  const { inverse } = quadMap(quad), sx = source.width / (frame.width + frame.padding * 2), sy = source.height / (frame.height + frame.padding * 2), sw = source.width, sh = source.height;
  const at = (x: number, y: number) => { const p = inverse({ x: (box.x + x / scale) / frame.width, y: (box.y + y / scale) / frame.height }); return { u: (p.x * frame.width + frame.padding) * sx, v: (p.y * frame.height + frame.padding) * sy }; };
  let began = performance.now();
  for (let y = 0; y < height; y++) {
    if (performance.now() - began > 14) { await new Promise(resolve => setTimeout(resolve)); if (cancelled()) return undefined; began = performance.now(); }
    for (let x = 0; x < width; x++) {
      const centre = at(x + .5, y + .5);
      if (!(centre.u >= -2) || centre.u < -2 || centre.v < -2 || centre.u > sw + 2 || centre.v > sh + 2) continue;
      const right = at(x + 1.5, y + .5), below = at(x + .5, y + 1.5);
      const shrink = Math.max(Math.hypot(right.u - centre.u, right.v - centre.v), Math.hypot(below.u - centre.u, below.v - centre.v)), n = reads(shrink);
      sample(source, centre.u, centre.v, right.u - centre.u, right.v - centre.v, below.u - centre.u, below.v - centre.v, n, out, (y * width + x) * 4);
    }
  }
  return { data: out, width, height };
}
