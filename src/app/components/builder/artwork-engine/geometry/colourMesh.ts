import { rgbPng } from '../../../../lib/inkAlphaPng';

/** A gradient mesh: a grid of colours that blend into each other. Points run 0–100 across the object, row by row. */
export type MeshPoint = { x: number; y: number; colour: string };
export type MeshSize = 3 | 4 | 5;
export type ColourMesh = { size: MeshSize; points: MeshPoint[] };
export const MESH_SIZES: MeshSize[] = [3, 4, 5];

const HEX = /^#[0-9a-f]{6}$/i, clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const validMesh = (mesh: unknown): mesh is ColourMesh => { const m = mesh as ColourMesh; return Boolean(m && MESH_SIZES.includes(m.size) && Array.isArray(m.points) && m.points.length === m.size * m.size && m.points.every(p => HEX.test(p?.colour) && Number.isFinite(p.x) && Number.isFinite(p.y))); };

/* Colours blend in OKLab, so yellow to blue passes through green and not through grey. */
type Three = [number, number, number];
const toLinear = (v: number) => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
const toByte = (v: number) => clamp((v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055) * 255, 0, 255);
function toLab(hex: string): Three {
  const n = parseInt(hex.slice(1), 16), r = toLinear(n >> 16 & 255), g = toLinear(n >> 8 & 255), b = toLinear(n & 255);
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
}
function toRgb([L, a, b]: Three): Three {
  const l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
  return [toByte(Math.max(0, 4.0767416621 * l - 3.3077115913 * m + .2309699292 * s)), toByte(Math.max(0, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s)), toByte(Math.max(0, -.0041960863 * l - .7034186147 * m + 1.707614701 * s))];
}
const toHex = (rgb: Three) => `#${rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

/** One smooth curve through every value, so no line shows where two patches meet. */
function through(at: (i: number) => number, size: number, t: number) {
  const place = clamp(t, 0, 1) * (size - 1), i = Math.min(size - 2, Math.floor(place)), f = place - i, b = at(i), c = at(i + 1), a = i ? at(i - 1) : 2 * b - c, d = i < size - 2 ? at(i + 2) : 2 * c - b;
  return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
}
function reader(mesh: ColourMesh) {
  const { size, points } = mesh, lab = points.map(p => toLab(p.colour)), value = (pick: (i: number) => number, u: number, v: number) => through(row => through(col => pick(row * size + col), size, u), size, v);
  return (u: number, v: number) => ({ x: clamp(value(i => points[i].x, u, v), 0, 100), y: clamp(value(i => points[i].y, u, v), 0, 100), rgb: toRgb([value(i => lab[i][0], u, v), value(i => lab[i][1], u, v), value(i => lab[i][2], u, v)]) });
}
/** The lines of the grid as they bend, for the canvas. */
export function meshLines(mesh: ColourMesh): { x: number; y: number }[][] {
  const at = reader(mesh), steps = Array.from({ length: 25 }, (_, i) => i / 24), lanes = Array.from({ length: mesh.size }, (_, i) => i / (mesh.size - 1));
  return [...lanes.map(v => steps.map(u => at(u, v))), ...lanes.map(u => steps.map(v => at(u, v)))];
}

export function meshPixels(mesh: ColourMesh, width: number, height: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4), at = reader(mesh), n = (mesh.size - 1) * 14, grid = Array.from({ length: (n + 1) ** 2 }, (_, i) => { const p = at((i % (n + 1)) / n, Math.floor(i / (n + 1)) / n); return { x: p.x / 100 * width, y: p.y / 100 * height, rgb: p.rgb }; });
  const triangle = (a: typeof grid[0], b: typeof grid[0], c: typeof grid[0]) => {
    const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y); if (Math.abs(area) < 1e-7) return;
    const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x) - .5)), x1 = Math.min(width - 1, Math.ceil(Math.max(a.x, b.x, c.x))), y0 = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y) - .5)), y1 = Math.min(height - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + .5 - a.x, py = y + .5 - a.y, q = (px * (c.y - a.y) - (c.x - a.x) * py) / area, r = ((b.x - a.x) * py - px * (b.y - a.y)) / area; if (q < -1e-6 || r < -1e-6 || q + r > 1 + 1e-6) continue;
      const i = (y * width + x) * 4, p = 1 - q - r; for (let k = 0; k < 3; k++) out[i + k] = a.rgb[k] * p + b.rgb[k] * q + c.rgb[k] * r; out[i + 3] = 255;
    }
  };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = grid[j * (n + 1) + i], b = grid[j * (n + 1) + i + 1], c = grid[(j + 1) * (n + 1) + i + 1], d = grid[(j + 1) * (n + 1) + i]; triangle(a, b, c); triangle(a, c, d); }
  return out;
}
/** Colour at any spot, 0–1 across and down, for effects that paint their own pixels. */
export function meshSampler(mesh: ColourMesh, width: number, height: number) {
  const fit = Math.min(1, 320 / Math.max(width, height)), w = Math.max(8, Math.round(width * fit)), h = Math.max(8, Math.round(height * fit)), data = meshPixels(mesh, w, h);
  return (u: number, v: number): Three => {
    const x = clamp(u * w - .5, 0, w - 1), y = clamp(v * h - .5, 0, h - 1), x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), out: Three = [0, 0, 0];
    for (let k = 0; k < 3; k++) out[k] = (data[(y0 * w + x0) * 4 + k] * (1 - fx) + data[(y0 * w + x1) * 4 + k] * fx) * (1 - fy) + (data[(y1 * w + x0) * 4 + k] * (1 - fx) + data[(y1 * w + x1) * 4 + k] * fx) * fy;
    return out;
  };
}

const made = new Map<string, string>();
/** The mesh as a small picture. It is soft all over, so it stays smooth when it is drawn larger. */
export function meshHref(mesh: ColourMesh, width = 1, height = 1): string {
  const side = 288, tall = height > width, ratio = clamp(Math.round(Math.min(width, height) / Math.max(width, height, 1e-6) * 8) / 8, .125, 1), w = tall ? Math.round(side * ratio) : side, h = tall ? side : Math.round(side * ratio), key = `${w}x${h}${JSON.stringify(mesh)}`, known = made.get(key);
  if (known) return known;
  const pixels = meshPixels(mesh, w, h); let href: string;
  if (typeof document === 'undefined') href = rgbPng(pixels, w, h);
  else { const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h; canvas.getContext('2d')!.putImageData(new ImageData(pixels as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0); href = canvas.toDataURL('image/png'); }
  if (made.size >= 24) made.delete(made.keys().next().value!);
  made.set(key, href); return href;
}

/** Corners stay put, edges slide along their side, and no point passes its neighbours, so the colours never fold over. */
export function moveMeshPoint(mesh: ColourMesh, index: number, x: number, y: number): ColourMesh {
  const { size, points } = mesh, col = index % size, row = Math.floor(index / size), gap = 3, across = col > 0 && col < size - 1, down = row > 0 && row < size - 1;
  const next = { ...points[index], x: across ? clamp(x, points[index - 1].x + gap, points[index + 1].x - gap) : col ? 100 : 0, y: down ? clamp(y, points[index - size].y + gap, points[index + size].y - gap) : row ? 100 : 0 };
  return { ...mesh, points: points.map((p, i) => i === index ? next : p) };
}
/** More or fewer points with the same colours in the same places. */
export function resizeMesh(mesh: ColourMesh, size: MeshSize): ColourMesh {
  if (size === mesh.size) return mesh; const at = reader(mesh), edge = (i: number, v: number) => i === 0 ? 0 : i === size - 1 ? 100 : v;
  return { size, points: Array.from({ length: size * size }, (_, i) => { const col = i % size, row = Math.floor(i / size), p = at(col / (size - 1), row / (size - 1)); return { x: edge(col, p.x), y: edge(row, p.y), colour: toHex(p.rgb) }; }) };
}
export const evenMesh = (size: MeshSize, colours: string[]): ColourMesh => ({ size, points: colours.map((colour, i) => ({ x: (i % size) / (size - 1) * 100, y: Math.floor(i / size) / (size - 1) * 100, colour })) });
const bent = (colours: string, x: number, y: number) => moveMeshPoint(evenMesh(3, colours.split(' ')), 4, x, y);
export const MESH_PRESETS: { id: string; label: string; mesh: ColourMesh }[] = [
  { id: 'silk', label: 'Silk', mesh: bent('#f7d9c4 #f3a683 #c9515a #fbeee0 #f6b8a0 #7a2f52 #e9a6a6 #b14a6b #2e1a3a', 58, 38) },
  { id: 'lagoon', label: 'Lagoon', mesh: bent('#0b2545 #13507a #1fa2a6 #0f4c6e #39b9b1 #b8f0d2 #0b2545 #1f7a8c #f3f7d4', 44, 60) },
  { id: 'peach', label: 'Peach', mesh: bent('#fff1d6 #ffd08a #ff9a76 #ffc9a3 #ff7f6b #e8506e #ffe3c4 #ff9f9a #b8407c', 40, 45) },
  { id: 'night', label: 'Night', mesh: bent('#0b0b16 #1a1446 #4326a8 #101030 #6a35d9 #e35bd0 #06060c #241a5c #ff9b6b', 62, 52) },
  { id: 'moss', label: 'Moss', mesh: bent('#e8ecd2 #a9bd7a #4f6b3a #cfdaa8 #6f8f4e #24401f #f4f1df #9bb06a #152a16', 46, 40) },
  { id: 'steel', label: 'Steel', mesh: bent('#f5f7f9 #9aa5b1 #3b444f #c9d1d9 #f9fbfc #6b7683 #525c68 #d8dee4 #1c2229', 52, 50) },
];
