import type { DesignElement } from '../components/builder/PrintStudioEditor';
import { checkCreases, clamp, coarse, facets, noiseField, smooth, SURFACE_STYLES, surfaceShade, writePicture, type Crease, type SurfaceStyle } from './surfaceTexture';

/** Everything the background can be. `uses` lists the controls that change it, so nothing on show does nothing. */
export const BACKDROP_ARTS = [
  { id: 'solid', label: 'Plain', uses: [] }, { id: 'gradient', label: 'Gradient', uses: ['angle', 'softness', 'warp'] }, { id: 'glow', label: 'Glow', uses: ['position', 'scale', 'softness', 'warp'] },
  { id: 'mesh', label: 'Colour mix', uses: ['scale', 'warp'] }, { id: 'clouds', label: 'Haze', uses: ['scale', 'softness', 'warp'] }, { id: 'liquid', label: 'Liquid', uses: ['scale', 'softness', 'warp'] },
  { id: 'paint', label: 'Brushed paint', uses: ['angle', 'scale', 'softness', 'warp'] }, { id: 'rays', label: 'Rays', uses: ['position', 'angle', 'scale', 'softness', 'warp'] }, { id: 'rings', label: 'Rings', uses: ['position', 'scale', 'softness', 'warp'] },
  { id: 'stripes', label: 'Stripes', uses: ['angle', 'scale', 'softness', 'warp'] }, { id: 'waves', label: 'Waves', uses: ['angle', 'scale', 'softness', 'warp'] }, { id: 'checks', label: 'Checks', uses: ['angle', 'scale', 'warp'] },
  { id: 'dots', label: 'Dot fade', uses: ['angle', 'scale', 'warp'] }, { id: 'grid', label: 'Grid lines', uses: ['angle', 'scale', 'warp'] }, { id: 'shards', label: 'Shards', uses: ['scale', 'warp'] },
  { id: 'picture', label: 'Picture', uses: ['position', 'scale', 'softness'] },
] as const;
export const BACKDROP_EDGES = [{ id: 'none', label: 'None' }, { id: 'shade', label: 'Dark' }, { id: 'faded', label: 'Faded' }, { id: 'border', label: 'Worn border' }] as const;
export const BACKDROP_SURFACES = [{ id: 'smooth', label: 'Smooth' }, ...SURFACE_STYLES.filter(item => item.id !== 'grain')] as const;
export type BackdropArt = typeof BACKDROP_ARTS[number]['id'];
export type BackdropSettings = {
  art: BackdropArt; colours: string[]; angle: number; scale: number; x: number; y: number; softness: number; warp: number; seed: number;
  grain: number; grainSize: number; surface: 'smooth' | Exclude<SurfaceStyle, 'grain'>; surfaceAmount: number; edge: typeof BACKDROP_EDGES[number]['id']; edgeAmount: number;
  /** Fine tuning, kept out of older designs. Left out means the look they were saved with. */
  grainPatchy?: number; grainColour?: number; surfaceScale?: number; creases?: Crease[];
  /** Picture only: the picture itself, and whether it keeps its colours or takes the background's. */
  picture?: string; tint?: boolean;
};
export const BACKDROP_RANGES = { angle: [-180, 180], scale: [10, 300], x: [-50, 150], y: [-50, 150], softness: [0, 100], warp: [0, 100], seed: [0, 999999], grain: [0, 100], grainSize: [.5, 6], surfaceAmount: [0, 100], edgeAmount: [0, 100] } as const;
/** Lowest, highest and what an older design means by leaving it out. */
export const BACKDROP_EXTRAS = { grainPatchy: [0, 100, 50], grainColour: [0, 100, 0], surfaceScale: [.5, 8, 1] } as const;

const base: BackdropSettings = { art: 'gradient', colours: ['#f2542d', '#7d1d5a', '#1b1238'], angle: 90, scale: 100, x: 50, y: 50, softness: 60, warp: 20, seed: 7, grain: 35, grainSize: 1.2, surface: 'smooth', surfaceAmount: 60, edge: 'none', edgeAmount: 45 };
export const defaultBackdrop = (): BackdropSettings => ({ ...base, colours: [...base.colours] });
const look = (id: string, label: string, settings: Partial<BackdropSettings>) => ({ id, label, settings: { ...base, ...settings } });
/** Starting points, not a fixed set: each one only fills in the same controls. */
export const BACKDROP_LOOKS = [
  look('poster-red', 'Poster red', { art: 'solid', colours: ['#c4311f'], surface: 'folds', surfaceAmount: 80, grain: 30, edge: 'shade', edgeAmount: 40 }),
  look('washed-blue', 'Washed blue', { art: 'clouds', colours: ['#4b6fae', '#7f9fcd'], scale: 160, softness: 90, surface: 'worn', surfaceAmount: 38, grain: 50, seed: 21 }),
  look('dusk', 'Dusk', { angle: 100, colours: ['#ff9a3d', '#e8364f', '#5a1a78', '#150f33'], warp: 38, grain: 60 }),
  look('heat', 'Heat', { art: 'glow', colours: ['#fff0a8', '#ff7a1a', '#d4152a', '#1a0710'], x: 50, y: 62, scale: 115, warp: 45, grain: 65, grainSize: 1.6 }),
  look('aurora', 'Aurora', { art: 'mesh', colours: ['#0b1030', '#1fd6b5', '#5c4dff', '#ff5fa2'], scale: 110, warp: 55, grain: 45, seed: 12 }),
  look('sunburst', 'Sunburst', { art: 'rays', colours: ['#e33125', '#f5d23b'], x: 50, y: 70, scale: 100, softness: 0, warp: 6, surface: 'worn', surfaceAmount: 55, grain: 45 }),
  look('board', 'Racing check', { art: 'checks', colours: ['#f1ead9', '#17171a'], scale: 130, angle: -12, warp: 32, surface: 'worn', surfaceAmount: 45, grain: 35 }),
  look('dot-fade', 'Dot fade', { art: 'dots', colours: ['#f3c21b', '#d92b2b'], angle: 90, scale: 90, warp: 0, surface: 'paper', surfaceAmount: 70, grain: 30 }),
  look('molten', 'Molten', { art: 'liquid', colours: ['#120a24', '#7a1fd1', '#ff3d81', '#ffc36b'], scale: 120, softness: 65, warp: 70, grain: 35, seed: 4 }),
  look('brushed', 'Brushed', { art: 'paint', colours: ['#1f4a3a', '#2f7a55', '#d9c89a'], angle: -18, scale: 110, softness: 35, warp: 45, surface: 'paper', grain: 25 }),
  look('crumpled', 'Crumpled', { art: 'solid', colours: ['#e9e1cf'], surface: 'crumpled', surfaceAmount: 85, grain: 25, edge: 'faded', edgeAmount: 25 }),
  look('xerox', 'Photocopy', { art: 'clouds', colours: ['#dcdad4', '#8d8b87'], scale: 180, softness: 55, surface: 'photocopy', surfaceAmount: 85, grain: 70, grainSize: 1.5 }),
  look('night', 'Night light', { art: 'glow', colours: ['#3fa7ff', '#123a8a', '#05070f'], x: 78, y: 18, scale: 130, warp: 30, grain: 60, surface: 'dust', surfaceAmount: 45 }),
  look('echo', 'Echo rings', { art: 'rings', colours: ['#f26b3a', '#f7e3c4', '#20304f'], x: 30, y: 105, scale: 120, softness: 0, warp: 10, surface: 'paper', surfaceAmount: 70, grain: 35 }),
  look('groove', 'Groove', { art: 'waves', colours: ['#f4a52c', '#d9481c', '#6d1f2a', '#f4e4c2'], angle: 60, scale: 130, softness: 0, warp: 45, surface: 'paper', surfaceAmount: 65, grain: 35 }),
  look('split', 'Shards', { art: 'shards', colours: ['#12151f', '#273ae0', '#e2352b', '#efe7d6'], scale: 150, warp: 0, surface: 'folds', surfaceAmount: 55, grain: 40, seed: 3 }),
];

const channel = (hex: string, at: number) => { const value = parseInt(hex.slice(at, at + 2), 16) / 255; return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4; };
type Lab = [number, number, number];
const toLab = (hex: string): Lab => {
  const r = channel(hex, 1), g = channel(hex, 3), b = channel(hex, 5), l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
};
const GAMMA = Uint8ClampedArray.from({ length: 4097 }, (_, i) => { const v = i / 4096; return 255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055) + .5; });
const gamma = (value: number) => GAMMA[value <= 0 ? 0 : value >= 1 ? 4096 : (value * 4096) | 0];
/** Colours are mixed the way the eye sees them, so a blend passes through clean colours instead of grey. */
const writeLab = (out: Uint8ClampedArray, at: number, L: number, a: number, b: number) => {
  const l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
  out[at] = gamma(4.0767416621 * l - 3.3077115913 * m + .2309699292 * s); out[at + 1] = gamma(-1.2684380046 * l + 2.6097574011 * m - .3413193965 * s); out[at + 2] = gamma(-.0041960863 * l - .7034186147 * m + 1.707614701 * s); out[at + 3] = 255;
};

export function backdropPixels(width: number, height: number, settings: BackdropSettings, picture?: Uint8ClampedArray): Uint8ClampedArray {
  const { art, seed, grainSize } = settings, colours = settings.colours.map(toLab).sort((a, b) => art === 'picture' ? a[0] - b[0] : 0), count = colours.length, noise = noiseField(seed), out = new Uint8ClampedArray(width * height * 4), longest = Math.max(width, height);
  const turn = settings.angle * Math.PI / 180, cos = Math.cos(turn), sin = Math.sin(turn), size = settings.scale / 100, soft = settings.softness / 100, warp = settings.warp / 100, grain = settings.grain / 100, cx = settings.x / 100 * width / longest, cy = settings.y / 100 * height / longest;
  const reach = Math.abs(cos) * width / longest + Math.abs(sin) * height / longest, midX = width / longest / 2, midY = height / longest / 2, dot = 1 / longest;
  const lab: Lab = [0, 0, 0], set = (colour: Lab) => { lab[0] = colour[0]; lab[1] = colour[1]; lab[2] = colour[2]; };
  const mix = (from: Lab, to: Lab, t: number) => { lab[0] = from[0] + (to[0] - from[0]) * t; lab[1] = from[1] + (to[1] - from[1]) * t; lab[2] = from[2] + (to[2] - from[2]) * t; };
  /** Smooth run through every colour; less softness pulls each step into a harder band. */
  const ramp = (value: number) => { const at = clamp(value, 0, 1) * (count - 1), i = Math.min(count - 2, Math.floor(at)); if (count < 2) return set(colours[0]); const t = at - i, half = .5 * Math.max(.02, soft); mix(colours[i], colours[i + 1], soft >= .99 ? t : smooth(.5 - half, .5 + half, t)); };
  /** Repeating bands with clean edges at any size. */
  const bands = (value: number, step: number) => { const i = Math.floor(value), t = value - i, half = Math.max(step, soft * .5), at = ((i % count) + count) % count; if (count < 2) return set(colours[0]); mix(colours[at], colours[(at + 1) % count], smooth(1 - half * 2, 1, t)); };
  const spots = colours.map((_, i) => { const around = i / count * Math.PI * 2 + noise.pick(1) * 6.3, far = .22 + noise.pick(i * 3 + 5) * .34; return { x: midX + Math.cos(around) * far * width / longest * 1.25, y: midY + Math.sin(around) * far * height / longest * 1.25, r: (.26 + noise.pick(i * 3 + 7) * .2) * size }; });
  const shade = settings.surface !== 'smooth' && settings.surfaceAmount > 0 ? surfaceShade(width, height, settings.surface, settings.surfaceScale ?? 1, seed + 5, settings.surfaceAmount / 100, { creases: settings.creases }) : null, press = settings.surfaceAmount / 100, edgePower = settings.edgeAmount / 100;
  const slow = (step: number, make: (u: number, v: number) => number) => coarse(width, height, step * longest, (column, row) => make(column / longest, row / longest));
  const pushX = slow(.012, (u, v) => (noise.cloud(u * 2.1 + 3, v * 2.1, 3) - .5) * warp * .55), pushY = slow(.012, (u, v) => (noise.cloud(u * 2.1 + 50, v * 2.1 + 17, 3) - .5) * warp * .55), cloudy = (settings.grainPatchy ?? 50) / 50, density = slow(.016, (u, v) => Math.max(0, 1 + (noise.cloud(u * 4.76 + 8, v * 4.76, 2) * .8 - .4) * (cloudy <= 1 ? cloudy : 1 + (cloudy - 1) * 3.2))), chroma = (settings.grainColour ?? 0) / 100 * grain * .22;
  const rim = settings.edge === 'shade' ? slow(.012, (u, v) => (noise.cloud(u * 7.7, v * 7.7, 3) - .5) * .35) : null;
  const paper = toLab('#efe9dc'), worn = settings.surface === 'worn';
  const warpNeeded = warp > 0 && art !== 'solid' && art !== 'picture';
  for (let row = 0, at = 0, index = 0; row < height; row++) for (let column = 0; column < width; column++, at += 4, index++) {
    let u = column / longest, v = row / longest; const px = u * 1000, py = v * 1000;
    if (warpNeeded) { u += pushX(column, row); v += pushY(column, row); }
    // Grain breaks up the blend itself as well as the light, which is what stops a gradient looking digital.
    const fine = grain ? noise.value(px / grainSize, py / grainSize + 7) - .5 + (noise.value(px / grainSize * .41 + 90, py / grainSize * .41) - .5) * .6 : 0, uneven = grain ? density(column, row) : 0, speckle = fine * uneven * grain;
    const along = ((u - midX) * cos + (v - midY) * sin), over = (-(u - midX) * sin + (v - midY) * cos);
    if (art === 'picture' && picture) {
      if (settings.tint) ramp((picture[at] * .3 + picture[at + 1] * .59 + picture[at + 2] * .11) / 255 + speckle * .16);
      else { const pr = GAMMA_IN[picture[at]], pg = GAMMA_IN[picture[at + 1]], pb = GAMMA_IN[picture[at + 2]], l = Math.cbrt(.4122214708 * pr + .5363325363 * pg + .0514459929 * pb), m = Math.cbrt(.2119034982 * pr + .6806995451 * pg + .1073969566 * pb), s = Math.cbrt(.0883024619 * pr + .2817188376 * pg + .6299787005 * pb); lab[0] = .2104542553 * l + .793617785 * m - .0040720468 * s; lab[1] = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s; lab[2] = .0259040371 * l + .7827717662 * m - .808675766 * s; }
    } else if (art === 'gradient') ramp(along / reach + .5 + speckle * .42);
    else if (art === 'glow') ramp(Math.sqrt((u - cx) * (u - cx) + (v - cy) * (v - cy)) / (.75 * size) + speckle * .4);
    else if (art === 'clouds') ramp((noise.cloud(u * 3 / size + 5, v * 3 / size, 5) - .5) * 2.1 + .5 + speckle * .4);
    else if (art === 'liquid') { const a = noise.cloud(u * 2.4 / size, v * 2.4 / size + 9, 3), b = noise.cloud(u * 2.4 / size + a * 2.6 + 20, v * 2.4 / size + a * 1.9, 3); ramp(.5 + .5 * Math.sin((b * 5.5 + a * 2.5) * Math.PI) + speckle * .22); }
    else if (art === 'paint') { const strand = noise.cloud(over * 62 / size, along * 2.1 / size + 3, 3), stroke = noise.cloud(over * 8 / size + 40, along * 1.3 / size, 3); ramp((stroke - .5) * 2 + (strand - .5) * 1.15 + .5 + speckle * .2); lab[0] += (strand - .5) * .16; }
    else if (art === 'mesh') { let total = .0001, L = 0, A = 0, B = 0; for (let i = 0; i < count; i++) { const s = spots[i], d = (u - s.x) ** 2 + (v - s.y) ** 2, w = Math.exp(-d / (s.r * s.r) * (1 + speckle * .9)) + (i ? 0 : .035); total += w; L += colours[i][0] * w; A += colours[i][1] * w; B += colours[i][2] * w; } lab[0] = L / total; lab[1] = A / total; lab[2] = B / total; }
    else if (art === 'rays') { const slices = Math.max(count, Math.round(28 / size / count) * count), d = Math.sqrt((u - cx) * (u - cx) + (v - cy) * (v - cy)); bands(((Math.atan2(v - cy, u - cx) - turn) / (Math.PI * 2) + 1) * slices, slices * dot / (Math.PI * 2 * Math.max(d, dot))); }
    else if (art === 'rings') bands(Math.sqrt((u - cx) * (u - cx) + (v - cy) * (v - cy)) / (.09 * size), dot / (.09 * size));
    else if (art === 'stripes') bands(along / (.085 * size) + 400, dot / (.085 * size));
    else if (art === 'waves') bands((along + Math.sin(over * 7 / size) * .07 * size) / (.075 * size) + 400, dot * 1.3 / (.075 * size));
    else if (art === 'checks') { const cell = .1 * size, a = along / cell + 400, b = over / cell + 400, fa = Math.abs(a - Math.round(a)) * cell / dot, fb = Math.abs(b - Math.round(b)) * cell / dot, odd = (Math.floor(a) + Math.floor(b)) & 1, near = clamp(Math.min(fa, fb), 0, 1), t = odd ? .5 + near / 2 : .5 - near / 2; mix(colours[0], colours[1 % count], t); }
    else if (art === 'dots') { const cell = .024 * size, a = (u + v) * .7071 / cell + 400, b = (v - u) * .7071 / cell + 400, d = Math.hypot(a - Math.floor(a) - .5, b - Math.floor(b) - .5), r = clamp(along / reach + .5, 0, 1) * .76; const t = smooth(r + dot / cell, r - dot / cell, d) * (r > .02 ? 1 : 0); mix(colours[0], colours[1 % count], t); if (count > 2 && t < 1) { const from: Lab = [lab[0], lab[1], lab[2]]; mix(from, colours[2], (1 - t) * smooth(.35, 1, 1 - r / .76)); } }
    else if (art === 'grid') { const cell = .075 * size, a = along / cell + 400, b = over / cell + 400, line = (value: number, w: number) => smooth(w + dot / cell, w - dot / cell * .2, Math.abs(value - Math.round(value))), heavy = Math.max(Math.round(a) % 4 === 0 ? line(a, .035) : 0, Math.round(b) % 4 === 0 ? line(b, .035) : 0); mix(colours[0], colours[1 % count], Math.max(heavy, Math.max(line(a, .014), line(b, .014)) * .6)); }
    else if (art === 'shards') { const cell = .34 * size, piece = facets(noise, (u * .92 + v * .55) / cell + 60, (v * .62 - u * .2) / cell + 60), pick = (value: number) => Math.min(count - 1, Math.floor(value * count)); mix(colours[pick(piece.other)], colours[pick(piece.mine)], .5 + .5 * smooth(0, dot / cell, piece.edge)); lab[0] *= 1 + piece.tilt * .12; }
    else set(colours[0]);
    if (grain) lab[0] += speckle * .3;
    if (chroma) { lab[1] += (noise.value(px / grainSize * .8 + 31, py / grainSize * .8) - .5) * chroma * uneven; lab[2] += (noise.value(px / grainSize * .8, py / grainSize * .8 + 77) - .5) * chroma * uneven; }
    const nearest = settings.edge === 'none' ? 1 : Math.min(column, row, width - 1 - column, height - 1 - row) / longest;
    if (settings.edge === 'shade') { const dx = (column / width - .5) * 2, dy = (row / height - .5) * 2; lab[0] *= 1 - smooth(.35, 1.45, Math.sqrt(dx * dx + dy * dy) + rim!(column, row)) * edgePower * .85; }
    else if (settings.edge === 'faded' || settings.edge === 'border') {
      const rough = noise.cloud(px / 28, py / 28, 4) - .5, bite = noise.cloud(px / 5, py / 5 + 60, 2) - .5;
      const gone = settings.edge === 'faded' ? smooth(.2 * edgePower + .02, 0, nearest + rough * .13) * .8 : smooth(.004, -.004, nearest - edgePower * .09 + rough * .012 + bite * .012);
      if (gone > 0) mix([lab[0], lab[1], lab[2]], paper, gone);
    }
    if (shade) { const value = shade[index] * (worn ? 1 : press); if (value < 0) { lab[0] *= 1 + value * .75; } else mix([lab[0], lab[1], lab[2]], paper, Math.min(1, value)); }
    writeLab(out, at, lab[0], lab[1], lab[2]);
  }
  return out;
}
const GAMMA_IN = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });

/** Reads saved or suggested settings; anything out of range is refused with a reason rather than quietly changed. */
export function checkBackdrop(value: BackdropSettings): BackdropSettings {
  const has = (list: readonly { id: string }[], id: string) => list.some(item => item.id === id);
  if (!has(BACKDROP_ARTS, value.art)) throw new Error('Choose one of the background styles: ' + BACKDROP_ARTS.map(item => item.id).join(', ') + '.');
  if (!has(BACKDROP_SURFACES, value.surface) || !has(BACKDROP_EDGES, value.edge)) throw new Error('Choose one of the offered surfaces and edges.');
  if (!Array.isArray(value.colours) || !value.colours.length || value.colours.length > 5 || value.colours.some(colour => !/^#[\da-f]{6}$/i.test(colour))) throw new Error('A background takes 1 to 5 colours, each like #1A2B3C.');
  if (value.colours.length < 2 && !(value.art === 'solid' || value.art === 'picture' && !value.tint)) throw new Error('This background needs at least two colours.');
  for (const [key, [low, high]] of Object.entries(BACKDROP_RANGES)) { const number = value[key as keyof typeof BACKDROP_RANGES]; if (!Number.isFinite(number) || number < low || number > high) throw new Error(`Background ${key} must be from ${low} to ${high}.`); }
  for (const [key, [low, high]] of Object.entries(BACKDROP_EXTRAS)) { const number = value[key as keyof typeof BACKDROP_EXTRAS]; if (number !== undefined && (!Number.isFinite(number) || number < low || number > high)) throw new Error(`Background ${key} must be from ${low} to ${high}.`); }
  checkCreases(value.creases);
  if (value.art === 'picture' && !value.picture) throw new Error('Choose a picture for the background first.');
  return value;
}

/** The artwork without its canvas: no background and no canvas textures. */
export const artOnly = (elements: DesignElement[]) => elements.filter(element => !element.canvasBackdrop && !element.canvasTexture);
/** The canvas background and its texture: set from the Background panel, never handled like a picture. */
export const isCanvasLayer = (element?: DesignElement | null) => Boolean(element?.canvasBackdrop || element?.canvasTexture);
const PICTURE_ONLY = ['imageFilter', 'imageGrade', 'imageTrace', 'cropLeft', 'cropTop', 'cropRight', 'cropBottom', 'cropShape', 'warp', 'perspective'] as const;
/** Keeps the background locked in place and drops picture edits made to it by accident, such as Remove background. */
export function tidyCanvasLayers(elements: DesignElement[]): DesignElement[] {
  const off = (element: DesignElement) => isCanvasLayer(element) && (!element.locked || PICTURE_ONLY.some(key => element[key] !== undefined));
  return elements.some(off) ? elements.map(element => off(element) ? { ...element, ...Object.fromEntries(PICTURE_ONLY.map(key => [key, undefined])), locked: true } : element) : elements;
}
export const backdropLayer = (elements: DesignElement[]) => elements.find(element => element.canvasBackdrop);
/** Background first, then textures that sit behind the artwork, then the artwork. */
export const canvasOrder = (elements: DesignElement[]) => { const rank = (element: DesignElement) => element.canvasBackdrop ? 0 : element.canvasTexture?.placement === 'behind' ? 1 : 2; return elements.some(rank0 => rank(rank0) < 2) ? [...elements].sort((a, b) => rank(a) - rank(b)) : elements; };

const FULL = 1280, DRAFT = 420;
const pictures = new Map<string, HTMLImageElement>();
/** Pictures have to be decoded before the background can be drawn from them. */
export async function readyBackdrop(settings: BackdropSettings) {
  if (settings.art !== 'picture' || !settings.picture || pictures.has(settings.picture)) return;
  const image = new Image(); image.src = settings.picture; await image.decode();
  if (pictures.size > 3) pictures.delete(pictures.keys().next().value!);
  pictures.set(settings.picture, image);
}
export function drawBackdrop(width: number, height: number, settings: BackdropSettings, longest: number): HTMLCanvasElement {
  const ratio = longest / Math.max(width, height), w = Math.max(1, Math.round(width * ratio)), h = Math.max(1, Math.round(height * ratio)), canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  const context = canvas.getContext('2d')!; let pixels: Uint8ClampedArray | undefined;
  if (settings.art === 'picture') {
    const image = pictures.get(settings.picture ?? ''); if (!image) throw new Error('The background picture is still loading. Try again in a moment.');
    const fit = Math.max(w / image.naturalWidth, h / image.naturalHeight) * Math.max(1, settings.scale / 100), iw = image.naturalWidth * fit, ih = image.naturalHeight * fit, blur = settings.softness / 100 * longest * .03;
    if (blur > .4) context.filter = `blur(${blur}px)`;
    context.drawImage(image, (w - iw) * clamp(settings.x / 100, 0, 1), (h - ih) * clamp(settings.y / 100, 0, 1), iw, ih); context.filter = 'none';
    pixels = context.getImageData(0, 0, w, h).data;
  }
  context.putImageData(new ImageData(backdropPixels(w, h, settings, pixels) as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
  return canvas;
}
/** Adds, changes or (with null) removes the background layer. `draft` draws it small and fast while a control is dragged. */
export function putBackdrop(elements: DesignElement[], frame: { width: number; height: number; x?: number; y?: number }, settings: BackdropSettings | null, draft = false): DesignElement[] {
  const previous = backdropLayer(elements), others = elements.filter(element => element !== previous);
  if (!settings) return others;
  checkBackdrop(settings);
  if (![frame.width, frame.height].every(value => Number.isFinite(value) && value >= 1)) throw new Error('The canvas has no size yet.');
  const next: DesignElement = {
    opacity: 100, ...previous, id: previous?.id ?? crypto.randomUUID(), type: 'image', content: writePicture(drawBackdrop(frame.width, frame.height, settings, draft ? DRAFT : FULL), true),
    x: (frame.x ?? 0) + frame.width / 2, y: (frame.y ?? 0) + frame.height / 2, width: frame.width, height: frame.height, rotation: 0, locked: true, layerOrderExplicit: true, canvasBackdrop: { ...settings, colours: [...settings.colours] }, layerName: 'Background',
  };
  return canvasOrder([next, ...others]);
}
