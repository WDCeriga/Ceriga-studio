import {removeImageBackground} from './removeImageBackground';
import {PRO_LOOKS,applyProLook,type ProLookId} from './imageLooksPro';
import {applyRetouch,type RetouchStroke} from './imageRetouch';
import {areaCover,blendArea,type ImageArea} from './imageArea';
import { MATERIALS, isMaterial, materialControls, materialReaches, type MaterialId } from './printMaterials';
import { applyTextEffects } from './textEffects';
/** Pure RGBA filters. Distances use a 600px longest-edge reference; angles use degrees.
 * Intensity is 0–100 (default 100). Alpha and fully transparent RGB are never changed.
 * Outputs are independent copies, suitable for caching at intensity 100 and blending later.
 */
export const IMAGE_FILTERS = [
  { id: 'none', label: 'Original / None' },
  { id: 'extract-light', label: 'Extract light ink' },
  { id: 'extract-dark', label: 'Extract dark ink' },
  { id: 'remove-background', label: 'Remove image background' },
  { id: 'remove-colour', label: 'Remove background colour' },
  { id: 'bw', label: 'B&W' },
  { id: 'high-contrast-bw', label: 'High Contrast B&W' },
  { id: 'grayscale', label: 'Grayscale' },
  { id: 'vintage', label: 'Vintage' },
  { id: 'sepia', label: 'Sepia' },
  { id: 'washed', label: 'Washed' },
  { id: 'faded', label: 'Faded' },
  { id: 'film', label: 'Film' },
  { id: 'grain', label: 'Grain' },
  { id: 'disposable', label: 'Disposable' },
  { id: 'polaroid', label: 'Polaroid' },
  { id: 'cold', label: 'Cold' },
  { id: 'warm', label: 'Warm' },
  { id: 'muted', label: 'Muted' },
  { id: 'vibrant', label: 'Vibrant' },
  { id: 'dark', label: 'Dark' },
  { id: 'soft', label: 'Soft' },
  { id: 'dreamy', label: 'Dreamy' },
  { id: 'retro', label: 'Retro' },
  { id: 'y2k', label: 'Y2K' },
  { id: 'posterize', label: 'Posterize' },
  { id: 'duotone', label: 'Duotone' },
  { id: 'tritone', label: 'Tritone' },
  { id: 'threshold', label: 'Threshold' },
  { id: 'invert', label: 'Invert' },
  { id: 'halftone', label: 'Halftone' },
  { id: 'see-through-halftone', label: 'See-through dots' },
  { id: 'dither', label: 'Dither' },
  { id: 'comic', label: 'Comic' },
  { id: 'photocopy', label: 'Photocopy' },
  { id: 'newsprint', label: 'Newsprint' },
  { id: 'engraving', label: 'Line engraving' },
  { id: 'stipple', label: 'Stipple' },
  { id: 'contour-lines', label: 'Contour lines' },
  { id: 'slice-stretch', label: 'Slice & stretch' },
  { id: 'paper-cut', label: 'Paper cut-out' },
  { id: 'pixelate', label: 'Pixelate' },
  { id: 'glitch', label: 'Glitch' },
  { id: 'chromatic', label: 'Chromatic' },
  { id: 'thermal', label: 'Thermal' },
  { id: 'emboss', label: 'Emboss' },
  { id: 'screen-print', label: 'Screen Print' },
  ...MATERIALS.map(({ id, label }): { id: MaterialId; label: string } => ({ id, label })),
  { id: 'retouch', label: 'Retouching' },
  { id: 'ink-layer', label: 'Ink layer' },
  { id: 'area-fill', label: 'Colour fill' },
  { id: 'area-clear', label: 'Erased area' },
] as const;

export type ImageFilterId = (typeof IMAGE_FILTERS)[number]['id'];
export type ImageFilterSettings = {
  id: ImageFilterId;
  intensity?: number;
  dotSize?: number;
  spacing?: number;
  angle?: number;
  shadowColor?: string;
  midtoneColor?: string;
  highlightColor?: string;
  threshold?: number;
  softness?: number;
  inkColor?: string;
  backgroundColor?: string;
  backgroundAuto?: boolean;
  inkChroma?: number;
  inkCleanup?: number;
  backgroundTolerance?: number;
  backgroundInner?: boolean;
  edgeShift?: number;
  edgeFeather?: number;
  specks?: number;
  defringe?: number;
  pixelSize?: number;
  amount?: number;
  separation?: number;
  direction?: number;
  colors?: number;
  contrast?: number;
  detail?: number;
  grain?: number;
  fade?: number;
  saturation?: number;
  seed?: number;
  /** Halftone dot shape. `cloth` is what a one-ink look prints on: its own paper, or straight onto light or dark cloth. */
  shape?: string;
  cloth?: string;
  pattern?: string;
  /** Middle of the engraving rings, in percent of the picture. */
  centerX?: number;
  centerY?: number;
  lineWidth?: number;
  /** One print colour of a split picture: the picture's colours, and which one this layer keeps. */
  plateColours?: string[];
  plateIndex?: number;
  /** Stitch, puff and specialty materials share their settings with text and shape effects. */
  slant?: number; length?: number; thread?: number; raise?: number; sheen?: number; wear?: number; loose?: number; light?: number; border?: number; size?: number; fluff?: number; color?: string; fill?: string; tone?: string;
  inset?: number; rows?: number; gap?: number; edge?: string | number; weave?: number; fray?: number; depth?: number; round?: number; gloss?: number; texture?: number; shadow?: number; wrinkle?: number; cracks?: number; clear?: number;
  pile?: number; flash?: number; creases?: number; shine?: number; under?: string; stretch?: number; flakes?: number; lift?: number; patch?: number; tint?: string;
  /** A freeform gradient, as saved by the colour field effect. */
  field?: string;
  /** Brush strokes of the retouch tool. */
  strokes?: RetouchStroke[];
  /** Works only on this part of the picture. */
  area?: ImageArea;
  /** Switched off without losing its settings. */
  hidden?: boolean;
  /** More looks applied on top of this one, in order. */
  layers?: ImageLook[];
};
export type ImageLook = Omit<ImageFilterSettings, 'layers'>;
export type ImageFilterControl =
  | { key: string; label: string; type: 'range'; min: number; max: number; step: number; default: number; suffix?: string }
  | { key: string; label: string; type: 'color'; default: string }
  | { key: string; label: string; type: 'choice'; default: string; options: { id: string; label: string }[] };

type SettingKey = Exclude<keyof ImageFilterSettings, 'id' | 'layers' | 'hidden' | 'area' | 'strokes'>;
const range = (key: SettingKey, label: string, min: number, max: number, value: number, suffix?: string): ImageFilterControl =>
  ({ key, label, type: 'range', min, max, step: 1, default: value, ...(suffix ? { suffix } : {}) });
const color = (key: SettingKey, label: string, value: string): ImageFilterControl => ({ key, label, type: 'color', default: value });
const choice = (key: SettingKey, label: string, value: string, options: [string, string][]): ImageFilterControl =>
  ({ key, label, type: 'choice', default: value, options: options.map(([id, name]) => ({ id, label: name })) });
const DOT_SHAPES: [string, string][] = [['round', 'Round'], ['line', 'Lines'], ['diamond', 'Diamond'], ['square', 'Square']];
const inks = (shadow = '#182344', highlight = '#ffe6b0'): ImageFilterControl[] => [
  color('shadowColor', 'Shadow Colour', shadow), color('highlightColor', 'Highlight Colour', highlight),
];
/** Looks made with a single ink. On cloth the paper drops out, so only the ink prints. */
export const ONE_INK_LOOKS: ImageFilterId[] = ['halftone', 'newsprint', 'dither', 'threshold', 'photocopy', 'engraving', 'stipple', 'contour-lines'];
export const DARK_CLOTH_INK = '#f3efe4';
const oneInk = (ink = '#141414', paper = '#ffffff', on = 'paper'): ImageFilterControl[] => [
  choice('cloth', 'Print on', on, [['paper', 'Paper'], ['light', 'Light cloth'], ['dark', 'Dark cloth']]), color('shadowColor', 'Ink', ink), color('highlightColor', 'Paper', paper),
];
const dots = (): ImageFilterControl[] => [
  choice('shape', 'Dot shape', 'round', DOT_SHAPES),
  range('dotSize', 'Dot size', 1, 40, 12, 'px'), range('spacing', 'Spacing', 2, 60, 12, 'px'),
  range('angle', 'Angle', -180, 180, 45, '°'),
];
const texture = (grain: number, fade: number): ImageFilterControl[] => [
  range('grain', 'Grain', 0, 100, grain, '%'), range('fade', 'Fade', 0, 100, fade, '%'),
];
const CONTROLS: Partial<Record<ImageFilterId, ImageFilterControl[]>> = {
  'extract-light': [range('threshold','Ink threshold',0,255,155),range('softness','Edge softness',1,100,25),range('inkChroma','Maximum ink colour spread',0,255,255),range('inkCleanup','Clean ink edges',0,100,0),color('backgroundColor','Reject background colour','#344357'),range('backgroundTolerance','Background rejection',0,255,0),color('inkColor','Ink colour','#ece8db')],
  'extract-dark': [range('threshold','Ink threshold',0,255,110),range('softness','Edge softness',1,100,25),range('inkChroma','Maximum ink colour spread',0,255,255),range('inkCleanup','Clean ink edges',0,100,0),color('backgroundColor','Reject background colour','#344357'),range('backgroundTolerance','Background rejection',0,255,0),color('inkColor','Ink colour','#171717')],
  'remove-background': [range('threshold','Tolerance',1,180,45),range('softness','Edge softness',1,80,18),range('edgeShift','Move edge',-20,20,0),range('edgeFeather','Feather',0,20,0),range('specks','Clean specks',0,100,0),range('defringe','Remove fringe',0,100,100)],
  'remove-colour': [color('backgroundColor','Background colour','#344357'),range('threshold','Colour tolerance',0,255,50),range('softness','Edge softness',1,100,20)],
  bw: [range('contrast', 'Contrast', 0, 100, 20)],
  'high-contrast-bw': [range('contrast', 'Contrast', 0, 100, 70)],
  vintage: texture(18, 22), washed: texture(0, 38), faded: texture(0, 48),
  grain:[range('amount','Grain strength',0,100,45,'%'),range('size','Grain size',.5,12,1.5,'px'),range('detail','Density',0,100,70,'%'),range('seed','Variation',0,999999,7)],
  film: [...texture(25, 10), range('contrast', 'Contrast', 0, 100, 22)],
  disposable: texture(42, 16), polaroid: texture(12, 18), retro: texture(12, 12),
  muted: [range('saturation', 'Saturation', 0, 200, 45, '%')],
  vibrant: [range('saturation', 'Saturation', 0, 200, 155, '%')],
  cold: [range('amount', 'Cooling', 0, 100, 55, '%')], warm: [range('amount', 'Warmth', 0, 100, 55, '%')],
  dark: [range('amount', 'Darkening', 0, 100, 40, '%')],
  soft: [range('amount', 'Softness', 0, 100, 45, '%')],
  dreamy: [range('amount', 'Glow', 0, 100, 60, '%')],
  y2k: [range('saturation', 'Saturation', 0, 200, 140, '%')],
  posterize: [range('colors', 'Levels per channel', 2, 16, 5)],
  duotone: inks(), tritone: [...inks(), color('midtoneColor', 'Midtone Colour', '#ce597d')],
  threshold: [range('threshold', 'Threshold', 0, 255, 128), ...oneInk('#000000')],
  halftone: [...dots(), ...oneInk()],
  newsprint: [...dots(), range('grain', 'Paper grain', 0, 100, 20, '%'), ...oneInk('#24221e', '#f4eddb')],
  'see-through-halftone': [choice('cloth', 'Garment', 'dark', [['dark', 'Dark'], ['light', 'Light']]), choice('shape', 'Dot shape', 'round', DOT_SHAPES),
    range('spacing', 'Spacing', 2, 60, 8, 'px'), range('angle', 'Angle', -180, 180, 45, '°'), range('amount', 'Ink amount', 0, 100, 50, '%')],
  dither: [choice('pattern', 'Pattern', 'grid', [['grid', 'Grid'], ['grain', 'Grain']]), range('pixelSize', 'Pixel size', 1, 20, 3, 'px'), range('contrast', 'Contrast', 0, 100, 20), ...oneInk()],
  comic: [range('colors', 'Levels per channel', 2, 12, 5), range('contrast', 'Contrast', 0, 100, 25), range('detail', 'Ink detail', 0, 100, 55)],
  photocopy: [range('threshold', 'Threshold', 0, 255, 145), range('contrast', 'Contrast', 0, 100, 55), range('grain', 'Grain', 0, 100, 30, '%'), range('detail', 'Detail', 0, 100, 45), ...oneInk('#000000')],
  engraving: [choice('pattern', 'Lines', 'rings', [['rings', 'Rings'], ['straight', 'Straight'], ['waves', 'Waves']]), range('spacing', 'Line spacing', 3, 30, 6, 'px'), range('amount', 'Line weight', 0, 100, 50, '%'), range('detail', 'Follow the form', 0, 100, 30, '%'),
    range('contrast', 'Contrast', 0, 100, 30), range('angle', 'Angle', -180, 180, 0, '°'), range('centerX', 'Rings centre across', -50, 150, 50, '%'), range('centerY', 'Rings centre down', -50, 150, 40, '%'), ...oneInk('#141414', '#ffffff', 'light')],
  stipple: [range('spacing', 'Dot spacing', 2, 16, 3, 'px'), range('dotSize', 'Dot size', 1, 12, 3, 'px'), range('amount', 'Ink amount', 0, 100, 50, '%'), range('contrast', 'Contrast', 0, 100, 35), ...oneInk('#141414', '#ffffff', 'light')],
  'contour-lines': [range('colors', 'Number of lines', 3, 24, 9), range('lineWidth', 'Line width', 1, 8, 2, 'px'), range('softness', 'Smoothness', 1, 20, 5), range('threshold', 'Solid shadows', 0, 100, 0, '%'), range('contrast', 'Contrast', 0, 100, 25), ...oneInk('#141414', '#ffffff', 'light')],
  'slice-stretch': [choice('pattern', 'Style', 'slices', [['slices', 'Slices'], ['stretch', 'Stretch'], ['liquid', 'Liquid']]), range('amount', 'Amount', 0, 100, 45, '%'), range('spacing', 'Band size', 4, 120, 26, 'px'), range('angle', 'Angle', -180, 180, 0, '°'), range('seed', 'Variation', 1, 99, 7)],
  'paper-cut': [range('edgeShift', 'Paper edge', 0, 40, 9, 'px'), range('detail', 'Rough edge', 0, 100, 25, '%'), range('amount', 'Shadow', 0, 100, 45, '%'), range('separation', 'Shadow distance', 0, 30, 7, 'px'), color('highlightColor', 'Paper', '#ffffff')],
  pixelate: [range('pixelSize', 'Pixel size', 1, 100, 18, 'px')],
  glitch: [range('amount', 'Amount', 0, 100, 45, '%'), range('separation', 'RGB separation', 0, 50, 8, 'px'), range('direction', 'Direction', -180, 180, 0, '°')],
  chromatic: [range('separation', 'RGB separation', 0, 50, 6, 'px'), range('direction', 'Direction', -180, 180, 0, '°')],
  emboss: [range('amount', 'Depth', 0, 100, 50, '%'), range('direction', 'Light direction', -180, 180, 135, '°')],
  'screen-print': [range('colors', 'Number of Colours', 2, 12, 4), range('contrast', 'Contrast', 0, 100, 40), range('detail', 'Detail', 0, 100, 50), ...inks('#142d3b', '#fff0cd')],
};

/** Fresh descriptors on every call; changing UI state cannot mutate engine defaults. */
export function imageFilterControls(id: ImageFilterId): ImageFilterControl[] {
  const material = materialControls(id);
  if (material) return material.map(control => control.type === 'select' ? { key: control.key, label: control.label, type: 'choice', default: control.default, options: control.options.map(option => ({ id: option.value, label: option.label })) } : { ...control });
  return (CONTROLS[id] ?? []).map(control => ({ ...control }));
}

const clamp = (n: number, min = 0, max = 255): number => Math.min(max, Math.max(min, n));
const luma = (r: number, g: number, b: number): number => r * 0.2126 + g * 0.7152 + b * 0.0722;
const quantize = (value: number, levels: number): number => Math.round(clamp(value) * (levels - 1) / 255) * 255 / (levels - 1);
type RGB = [number, number, number];
function parseColor(value: unknown, fallback: string): RGB {
  const text = typeof value === 'string' && /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value) ? value : fallback;
  const hex = text.length === 4 ? text.slice(1).split('').map(c => c + c).join('') : text.slice(1);
  const n = Number.parseInt(hex, 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}
function noise(x: number, y: number, seed: number): number {
  let n = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ (seed | 0);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/** Signed distance (reference px, positive inside the ink) from a point in a dot cell to the dot's edge. */
function dotEdge(shape: string, a: number, b: number, spacing: number, ink: number, scale = 1): number {
  if (shape === 'line') return spacing * ink / 2 * scale - Math.abs(b);
  if (shape === 'square') return spacing * Math.sqrt(ink) / 2 * scale - Math.max(Math.abs(a), Math.abs(b));
  if (shape === 'diamond') return (spacing * Math.sqrt(ink / 2) * scale - Math.abs(a) - Math.abs(b)) * Math.SQRT1_2;
  return spacing * Math.sqrt(ink / Math.PI) * scale - Math.hypot(a, b);
}
const BAYER = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21];

/** Separable alpha-weighted box blur, O(width * height), independent of radius. */
function blur(data: Uint8ClampedArray, width: number, height: number, radius: number): Float32Array {
  const horizontal = new Float32Array(data.length);
  const result = new Float32Array(data.length);
  for (let y = 0; y < height; y++) {
    const sums = [0, 0, 0, 0];
    const add = (x: number, sign: number) => {
      if (x < 0 || x >= width) return;
      const i = (y * width + x) * 4, a = data[i + 3] / 255;
      for (let c = 0; c < 3; c++) sums[c] += sign * data[i + c] * a;
      sums[3] += sign * a;
    };
    for (let x = 0; x <= Math.min(radius, width - 1); x++) add(x, 1);
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      for (let c = 0; c < 4; c++) horizontal[i + c] = sums[c];
      add(x - radius, -1); add(x + radius + 1, 1);
    }
  }
  for (let x = 0; x < width; x++) {
    const sums = [0, 0, 0, 0];
    const add = (y: number, sign: number) => {
      if (y < 0 || y >= height) return;
      const i = (y * width + x) * 4;
      for (let c = 0; c < 4; c++) sums[c] += sign * horizontal[i + c];
    };
    for (let y = 0; y <= Math.min(radius, height - 1); y++) add(y, 1);
    for (let y = 0; y < height; y++) {
      const i = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) result[i + c] = sums[3] > 1e-6 ? sums[c] / sums[3] : data[i + c];
      add(y - radius, -1); add(y + radius + 1, 1);
    }
  }
  return result;
}

type Profile = { saturation?: number; contrast?: number; exposure?: number; tint?: RGB; fade?: number; grain?: number };
const PROFILES: Partial<Record<ImageFilterId, Profile>> = {
  bw: { saturation: 0, contrast: 20 }, 'high-contrast-bw': { saturation: 0, contrast: 70 }, grayscale: { saturation: 0 },
  vintage: { saturation: 72, contrast: 8, tint: [17, 5, -19], fade: 22, grain: 18 },
  washed: { saturation: 62, contrast: -20, exposure: 1.06, fade: 38 },
  faded: { saturation: 82, contrast: -10, fade: 48 },
  film: { saturation: 90, contrast: 22, tint: [5, 7, -6], fade: 10, grain: 25 },
  disposable: { saturation: 115, contrast: 32, tint: [8, 13, -10], fade: 16, grain: 42 },
  polaroid: { saturation: 78, contrast: 12, tint: [16, 5, -8], fade: 18, grain: 12 },
  cold: { tint: [-12, 3, 22] }, warm: { tint: [23, 6, -17] },
  muted: { saturation: 45 }, vibrant: { saturation: 155, contrast: 8 }, dark: { saturation: 90 },
  soft: { saturation: 92, contrast: -12, exposure: 1.03 }, dreamy: { saturation: 85, contrast: -10, tint: [9, 1, 10] },
  retro: { saturation: 125, contrast: 20, tint: [22, 9, -23], fade: 12, grain: 12 },
  y2k: { saturation: 140, contrast: 22, tint: [14, -8, 24] },
};
const THERMAL: RGB[] = [[8, 0, 38], [32, 24, 170], [0, 182, 219], [48, 224, 82], [255, 222, 0], [248, 35, 12], [255, 245, 233]];

/** Invalid geometry throws RangeError. Non-finite options use defaults; ranges clamp.
 * Colors accept #RGB / #RRGGBB. Unknown runtime IDs safely return an independent copy.
 * Seed defaults to 1337; textures are stable in reference coordinates at every resolution.
 */
export function applyImageFilter(data: Uint8ClampedArray, width: number, height: number, settings: ImageFilterSettings, materialScale?: number): Uint8ClampedArray {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 0 || height < 0 ||
      !Number.isSafeInteger(width * height * 4) || data.length !== width * height * 4) {
    throw new RangeError('Image dimensions must be nonnegative integers matching the RGBA buffer.');
  }
  const output = new Uint8ClampedArray(data);
  const id = settings.id;
  const intensity = (Number.isFinite(settings.intensity) ? clamp(settings.intensity!, 0, 100) : 100) / 100;
  if (!data.length || id === 'none' || intensity === 0 || !IMAGE_FILTERS.some(filter => filter.id === id)) return output;
  if(id==='grain'){
    const value=(n:unknown,f:number,min:number,max:number)=>typeof n==='number'&&Number.isFinite(n)?clamp(n,min,max):f;
    return applyTextEffects(data,width,height,[{id:'image-grain',type:'grain',enabled:true,intensity:intensity*100,seed:value(settings.seed,7,0,999999),settings:{amount:value(settings.amount,45,0,100),size:value(settings.size,1.5,.5,12),density:value(settings.detail,70,0,100),opacity:100}}],{},materialScale??Math.max(width,height)/600);
  }
  if (id === 'retouch') return applyRetouch(data, width, height, settings.strokes);
  if (isMaterial(id)) {
    const { id: _id, area: _area, layers: _layers, hidden: _hidden, intensity: _intensity, seed: chosen, plateColours: _colours, ...values } = settings;
    return applyTextEffects(data, width, height, [{ id, type: id, enabled: true, intensity: intensity * 100, seed: chosen ?? 7, settings: values as Record<string, number | string> }], {}, materialScale ?? Math.max(width, height) / MATERIAL_REFERENCE);
  }
  const controls = CONTROLS[id] ?? [];
  if (ONE_INK_LOOKS.includes(id)) {
    const chosen = settings.cloth ?? controls.find(control => control.key === 'cloth')?.default;
    if (chosen === 'light' || chosen === 'dark') return printOnCloth(data, width, height, settings, chosen === 'dark', intensity);
  }
  const number = (key: SettingKey, fallback: number, min: number, max: number): number => {
    const control = controls.find(c => c.key === key && c.type === 'range');
    const value = settings[key];
    return typeof value === 'number' && Number.isFinite(value) ? clamp(value, min, max) :
      control?.type === 'range' ? control.default : fallback;
  };
  const ink = (key: 'shadowColor' | 'midtoneColor' | 'highlightColor', fallback: string): RGB => {
    const control = controls.find(c => c.key === key && c.type === 'color');
    return parseColor(settings[key], control?.type === 'color' ? control.default : fallback);
  };
  const shadow = ink('shadowColor', '#182344'), midtone = ink('midtoneColor', '#ce597d'), highlight = ink('highlightColor', '#ffe6b0');
  const scale = Math.max(width, height) / 600;
  const seed = number('seed', 1337, -2147483648, 2147483647);
  const grain = number('grain', 0, 0, 100);
  const fade = number('fade', 0, 0, 100) / 100;
  const amount = number('amount', 50, 0, 100) / 100;
  const contrast = number('contrast', PROFILES[id]?.contrast ?? 0, 0, 100);
  const contrastFactor = 1 + contrast / 40;
  const detail = number('detail', 50, 0, 100) / 100;
  const levels = Math.round(number('colors', 5, 2, id === 'posterize' ? 16 : 12));
  const threshold = number('threshold', 128, 0, 255);
  const direction = number('direction', 0, -180, 180) * Math.PI / 180;
  const dx = Math.cos(direction), dy = Math.sin(direction);
  const separation = number('separation', 6, 0, 50) * scale;

  // Quantize before blending so cached full-effect blending is byte-for-byte equivalent.
  const pixel = new Uint8ClampedArray(3);
  const write = (i: number, r: number, g: number, b: number) => {
    if (!data[i + 3]) return;
    pixel[0] = r; pixel[1] = g; pixel[2] = b;
    for (let c = 0; c < 3; c++) output[i + c] = data[i + c] + (pixel[c] - data[i + c]) * intensity;
  };
  const palette = (i: number, t: number, a = shadow, b = highlight) => {
    t = clamp(t, 0, 1);
    write(i, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
  };
  // Bilinear, alpha-weighted samples avoid fringes from hidden RGB at transparent edges.
  const sample = (x: number, y: number, c: number, fallback: number): number => {
    x = clamp(x, 0, width - 1); y = clamp(y, 0, height - 1);
    const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(width - 1, x0 + 1), y1 = Math.min(height - 1, y0 + 1);
    const fx = x - x0, fy = y - y0;
    let sum = 0, weight = 0;
    for (let yy = 0; yy < 2; yy++) for (let xx = 0; xx < 2; xx++) {
      const j = ((yy ? y1 : y0) * width + (xx ? x1 : x0)) * 4;
      const w = (xx ? fx : 1 - fx) * (yy ? fy : 1 - fy) * data[j + 3] / 255;
      sum += data[j + c] * w; weight += w;
    }
    return weight > 1e-6 ? sum / weight : fallback;
  };
  const lum = (x: number, y: number, fallback: number): number => {
    x = clamp(x, 0, width - 1); y = clamp(y, 0, height - 1);
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    let value = 0;
    for (let yy = 0; yy < 2; yy++) for (let xx = 0; xx < 2; xx++) {
      const i = (Math.min(height - 1, y0 + yy) * width + Math.min(width - 1, x0 + xx)) * 4;
      const a = data[i + 3] / 255;
      value += (luma(data[i], data[i + 1], data[i + 2]) * a + fallback * (1 - a)) * (xx ? fx : 1 - fx) * (yy ? fy : 1 - fy);
    }
    return value;
  };
  const edgeStep = scale * 1.5;
  const edge = (x: number, y: number, center: number): number => {
    const s = edgeStep;
    const tl = lum(x - s, y - s, center), tc = lum(x, y - s, center), tr = lum(x + s, y - s, center);
    const ml = lum(x - s, y, center), mr = lum(x + s, y, center);
    const bl = lum(x - s, y + s, center), bc = lum(x, y + s, center), br = lum(x + s, y + s, center);
    return Math.hypot(-tl - 2 * ml - bl + tr + 2 * mr + br, -tl - 2 * tc - tr + bl + 2 * bc + br) / 4;
  };

  if (PRO_LOOKS.includes(id)) {
    const look = applyProLook(id as ProLookId, data, width, height, {
      n: key => { const control = controls.find(item => item.key === key); return control?.type === 'range' ? number(key as SettingKey, control.default, control.min, control.max) : 0; },
      text: key => { const control = controls.find(item => item.key === key), value = settings[key as SettingKey]; return control?.type !== 'choice' ? '' : control.options.some(option => option.id === value) ? String(value) : control.default; },
      rgb: key => ink(key as 'shadowColor' | 'highlightColor', '#ffffff'), seed,
    });
    if (intensity === 1) return look;
    for (let i = 0; i < output.length; i++) output[i] = data[i] + (look[i] - data[i]) * intensity;
    return output;
  }

  if (id === 'pixelate') {
    const size = Math.max(1, number('pixelSize', 18, 1, 100) * scale);
    // Reference-space boundaries retain the same block count in thumbnails and originals.
    for (let by = 0; by < Math.ceil(height / size); by++) for (let bx = 0; bx < Math.ceil(width / size); bx++) {
      const x0 = Math.round(bx * size), x1 = Math.min(width, Math.round((bx + 1) * size));
      const y0 = Math.round(by * size), y1 = Math.min(height, Math.round((by + 1) * size));
      let r = 0, g = 0, b = 0, weight = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const i = (y * width + x) * 4, a = data[i + 3];
        r += data[i] * a; g += data[i + 1] * a; b += data[i + 2] * a; weight += a;
      }
      if (weight) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) write((y * width + x) * 4, r / weight, g / weight, b / weight);
    }
    return output;
  }

  if (id === 'area-clear') {
    for (let i = 3; i < output.length; i += 4) output[i] = data[i] * (1 - intensity);
    return output;
  }
  if (id === 'area-fill') {
    // Shading kept: the fill gets lighter and darker with the picture, as if the ink itself changed.
    const ink = parseColor(settings.inkColor ?? '#c8102e', '#c8102e'), shade = number('detail', 0, 0, 100) / 100;
    for (let i = 0; i < data.length; i += 4) {
      const light = shade ? 1 + ((.299 * data[i] + .587 * data[i + 1] + .114 * data[i + 2]) / 128 - 1) * shade : 1;
      for (let c = 0; c < 3; c++) output[i + c] = data[i + c] + ((light > 1 ? ink[c] + (255 - ink[c]) * (light - 1) : ink[c] * light) - data[i + c]) * intensity;
    }
    return output;
  }

  if (id === 'ink-layer') {
    paintInkLayer(data, output, (settings.plateColours ?? []).map(value => parseColor(value, '#000000')), settings.plateIndex ?? 0, settings.inkColor ? parseColor(settings.inkColor, '#000000') : undefined, intensity);
    if (settings.plateIndex === -1) pullIn(output, width, height, Math.round(number('edgeShift', 0, 0, 20) * scale / 2));
    return output;
  }

  if (id === 'halftone' || id === 'newsprint' || id === 'see-through-halftone') {
    const seeThrough = id === 'see-through-halftone', lightCloth = settings.cloth === 'light';
    const spacing = number('spacing', 12, 2, 60);
    const dotSize = number('dotSize', 12, 1, 40);
    const shape = settings.shape ?? 'round';
    const gain = 2 ** ((0.5 - amount) * 4);
    const angle = number('angle', 45, -180, 180) * Math.PI / 180;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    // How much ink a pixel needs: darkness on paper, brightness on dark cloth, or distance from white on light cloth.
    const need = (i: number) => !seeThrough ? 1 - luma(data[i], data[i + 1], data[i + 2]) / 255
      : lightCloth ? 1 - Math.min(data[i], data[i + 1], data[i + 2]) / 255 : Math.max(data[i], data[i + 1], data[i + 2]) / 255;
    const cells = new Map<number, { sum: number; weight: number }>();
    // Rotated coordinates lie within +/-849 at this reference size; integer keys are unique.
    const key = (u: number, v: number) => (Math.floor(u / spacing) + 1024) * 2048 + Math.floor(v / spacing) + 1024;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (!data[i + 3]) continue;
      const u = ((x + 0.5) * cos + (y + 0.5) * sin) / scale;
      const v = (-(x + 0.5) * sin + (y + 0.5) * cos) / scale;
      const k = key(u, v), cell = cells.get(k) ?? { sum: 0, weight: 0 };
      cell.sum += need(i) * data[i + 3]; cell.weight += data[i + 3];
      cells.set(k, cell);
    }
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (!data[i + 3]) continue;
      const u = ((x + 0.5) * cos + (y + 0.5) * sin) / scale;
      const v = (-(x + 0.5) * sin + (y + 0.5) * cos) / scale;
      const cell = cells.get(key(u, v))!;
      const across = u - (Math.floor(u / spacing) + 0.5) * spacing, down = v - (Math.floor(v / spacing) + 0.5) * spacing;
      if (seeThrough) {
        const ink = clamp(cell.sum / cell.weight, 0, 1) ** gain;
        // Past half cover the dots join up, so the cloth shows through round holes and full ink is solid.
        const joined = shape === 'round' && ink > 0.5;
        const edgeDistance = joined ? -dotEdge(shape, spacing / 2 - Math.abs(across), spacing / 2 - Math.abs(down), spacing, 1 - ink) : dotEdge(shape, across, down, spacing, ink);
        const coverage = ink <= 0.004 ? 0 : ink >= 0.996 ? 1 : clamp(edgeDistance * scale + 0.5, 0, 1);
        // The cloth supplies the dark (or white) part of the tone, so the ink itself prints at full colour.
        const own = Math.max(0.06, need(i)), full = (value: number) => lightCloth ? 255 - (255 - value) / own : value / own;
        write(i, full(data[i]), full(data[i + 1]), full(data[i + 2]));
        output[i + 3] = data[i + 3] * (1 + (coverage - 1) * intensity);
        continue;
      }
      const darkness = clamp(cell.sum / cell.weight, 0, 1);
      const coverage = darkness <= 0 ? 0 : clamp(dotEdge(shape, across, down, spacing, darkness, dotSize / spacing) * scale + 0.5, 0, 1);
      const paperGrain = id === 'newsprint' ? (noise(Math.floor((x + 0.5) / scale), Math.floor((y + 0.5) / scale), seed) - 0.5) * grain / 500 : 0;
      palette(i, 1 - coverage - paperGrain);
    }
    return output;
  }

  if (id === 'dither') {
    const size = Math.max(1, number('pixelSize', 3, 1, 20) * scale), grid = settings.pattern !== 'grain';
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (!data[i + 3]) continue;
      const bx = Math.floor(x / size), by = Math.floor(y / size);
      const light = lum((bx + 0.5) * size - 0.5, (by + 0.5) * size - 0.5, luma(data[i], data[i + 1], data[i + 2]));
      const cut = grid ? (BAYER[(by & 7) * 8 + (bx & 7)] + 0.5) / 64 : 0.02 + noise(bx, by, seed) * 0.96;
      palette(i, ((light - 127.5) * contrastFactor + 127.5) / 255 > cut ? 1 : 0);
    }
    return output;
  }

  if(id==='remove-background'){
    const result=removeImageBackground(data,width,height,number('threshold',45,1,180),number('softness',18,1,80),settings.backgroundAuto===false?parseColor(settings.backgroundColor,'#ffffff'):undefined,{inner:settings.backgroundInner===true,shift:number('edgeShift',0,-20,20),feather:number('edgeFeather',0,0,20),specks:number('specks',0,0,100),defringe:number('defringe',100,0,100)});
    for(let i=0;i<output.length;i++)output[i]=data[i]+(result[i]-data[i])*intensity;
    return output;
  }

  const hex=(value:string)=>[1,3,5].map(start=>parseInt(value.slice(start,start+2),16));
  const soft=number('softness',25,1,100);
  const cutoff=number('threshold',id==='extract-dark'?110:id==='remove-colour'?50:155,0,255);
  const background=hex(/^#[a-f0-9]{6}$/i.test(settings.backgroundColor??'')?settings.backgroundColor!:'#344357');
  const inkChroma=number('inkChroma',255,0,255),reject=number('backgroundTolerance',0,0,255);
  const extractedInk=hex(/^#[a-f0-9]{6}$/i.test(settings.inkColor??'')?settings.inkColor!:id==='extract-light'?'#ece8db':'#171717');
  const blurDistance = scale * (id === 'dreamy' ? 7 : 3);
  const blurRadius = Math.max(1, Math.ceil(blurDistance));
  const blurred = id === 'soft' || id === 'dreamy' ? blur(data, width, height, blurRadius) : undefined;
  const profile = PROFILES[id];
  const saturation = number('saturation', profile?.saturation ?? 100, 0, 200) / 100;
  const profileContrast = settings.contrast === undefined || !Number.isFinite(settings.contrast) ? profile?.contrast ?? 0 : contrast;
  const toneFactor = 1 + profileContrast / 100;
  const tint = profile?.tint ?? [0, 0, 0];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    if (!data[i + 3]) continue;
    let r = data[i], g = data[i + 1], b = data[i + 2];
    const light = luma(r, g, b);
    const rx = (x + 0.5) / scale, ry = (y + 0.5) / scale;
    const random = noise(Math.floor(rx), Math.floor(ry), seed) - 0.5;
    if (profile) {
      r = light + (r - light) * saturation; g = light + (g - light) * saturation; b = light + (b - light) * saturation;
      const exposure = id === 'dark' ? 1 - amount * 0.85 : profile.exposure ?? 1;
      const tintStrength = id === 'cold' || id === 'warm' ? amount / 0.55 : 1;
      const tone = (v: number, c: number) => (((v - 127.5) * toneFactor + 127.5) * exposure + tint[c] * tintStrength) * (1 - fade * 0.6) + fade * 65 + random * grain * 0.65;
      r = tone(r, 0); g = tone(g, 1); b = tone(b, 2);
      if (blurred) {
        const mix = amount * 0.65;
        const glow = (v: number, c: number) => {
          const softened = data[i + c] + (blurred[i + c] - data[i + c]) * blurDistance / blurRadius;
          return id === 'dreamy' ? v + (255 - v) * softened / 255 * mix : v * (1 - mix) + softened * mix;
        };
        r = glow(r, 0); g = glow(g, 1); b = glow(b, 2);
      }
      if (id === 'disposable' || id === 'polaroid') {
        const nx = (x + 0.5 - width / 2) / Math.max(width, height), ny = (y + 0.5 - height / 2) / Math.max(width, height);
        const vignette = 1 - (nx * nx + ny * ny) * (id === 'disposable' ? 0.75 : 0.4);
        r *= vignette; g *= vignette; b *= vignette;
      }
    } else switch (id) {
      case 'extract-light':
      case 'extract-dark':
      case 'remove-colour': {
        const distance=id==='remove-colour'?Math.hypot(r-background[0],g-background[1],b-background[2]):light;
        const chroma=Math.max(r,g,b)-Math.min(r,g,b);
        const separation=id==='remove-colour'?1:clamp((inkChroma-chroma)/soft+.5,0,1)*(reject===0?1:clamp((Math.hypot(r-background[0],g-background[1],b-background[2])-reject)/soft+.5,0,1));
        const coverage=clamp((id==='extract-dark'?cutoff-distance:distance-cutoff)/soft+.5,0,1)*separation;
        if(id!=='remove-colour'){
          r=extractedInk[0];g=extractedInk[1];b=extractedInk[2];
        }
        write(i,r,g,b);
        output[i+3]=data[i+3]*coverage;
        continue;
      }
      case 'sepia':
        r = data[i] * 0.393 + data[i + 1] * 0.769 + data[i + 2] * 0.189;
        g = data[i] * 0.349 + data[i + 1] * 0.686 + data[i + 2] * 0.168;
        b = data[i] * 0.272 + data[i + 1] * 0.534 + data[i + 2] * 0.131;
        break;
      case 'invert': r = 255 - r; g = 255 - g; b = 255 - b; break;
      case 'threshold': palette(i, light >= threshold ? 1 : 0); continue;
      case 'posterize': r = quantize(r, levels); g = quantize(g, levels); b = quantize(b, levels); break;
      case 'duotone': palette(i, light / 255); continue;
      case 'tritone':
        if (light <= 127.5) palette(i, light / 127.5, shadow, midtone);
        else palette(i, (light - 127.5) / 127.5, midtone, highlight);
        continue;
      case 'thermal': {
        const t = light / 255 * (THERMAL.length - 1), index = Math.min(THERMAL.length - 2, Math.floor(t));
        palette(i, t - index, THERMAL[index], THERMAL[index + 1]); continue;
      }
      case 'comic': {
        const e = edge(x, y, light);
        const inkStrength = detail === 0 ? 0 : clamp((e - (85 - detail * 70)) / 30, 0, 1);
        r = quantize((r - 127.5) * contrastFactor + 127.5, levels) * (1 - inkStrength);
        g = quantize((g - 127.5) * contrastFactor + 127.5, levels) * (1 - inkStrength);
        b = quantize((b - 127.5) * contrastFactor + 127.5, levels) * (1 - inkStrength);
        break;
      }
      case 'photocopy':
        palette(i, (light - 127.5) * contrastFactor + 127.5 - edge(x, y, light) * detail + random * grain * 1.5 >= threshold ? 1 : 0);
        continue;
      case 'screen-print': {
        const neighbor = (lum(x - edgeStep, y, light) + lum(x + edgeStep, y, light) + lum(x, y - edgeStep, light) + lum(x, y + edgeStep, light)) / 4;
        const tone = (light - 127.5) * contrastFactor + 127.5 + (light - neighbor) * detail * 4;
        palette(i, quantize(tone, levels) / 255); continue;
      }
      case 'emboss': {
        const distance = scale * 2;
        const difference = lum(x + dx * distance, y + dy * distance, light) - lum(x - dx * distance, y - dy * distance, light);
        r = g = b = 128 + difference * amount * 4; break;
      }
      case 'chromatic':
      case 'glitch': {
        let shift = 0;
        if (id === 'glitch') {
          const strip = Math.floor(ry / 9);
          if (noise(strip, 71, seed) < 0.65) shift = (noise(strip, 29, seed) - 0.5) * amount * 100 * scale;
        }
        const sx = x + dx * shift, sy = y + dy * shift;
        r = sample(sx + dx * separation, sy + dy * separation, 0, r);
        g = sample(sx, sy, 1, g);
        b = sample(sx - dx * separation, sy - dy * separation, 2, b);
        break;
      }
    }
    write(i, r, g, b);
  }
  if(id==='extract-light'||id==='extract-dark'||id==='remove-colour'){
    const cleanup=number('inkCleanup',0,0,100);
    if(cleanup>0){
      const radius=Math.max(1,Math.min(4,Math.round(cleanup/100*3*scale)));
      let alpha=new Uint8ClampedArray(width*height);for(let i=0;i<alpha.length;i++)alpha[i]=output[i*4+3];
      const pass=(input:Uint8ClampedArray,r:number,max:boolean)=>{
        const row=new Uint8ClampedArray(input.length),out=new Uint8ClampedArray(input.length);
        for(let y=0;y<height;y++)for(let x=0;x<width;x++){let v=max?0:255;for(let k=-r;k<=r;k++){const px=x+k;const a=px>=0&&px<width?input[y*width+px]:0;v=max?Math.max(v,a):Math.min(v,a)}row[y*width+x]=v}
        for(let y=0;y<height;y++)for(let x=0;x<width;x++){let v=max?0:255;for(let k=-r;k<=r;k++){const py=y+k;const a=py>=0&&py<height?row[py*width+x]:0;v=max?Math.max(v,a):Math.min(v,a)}out[y*width+x]=v}
        return out;
      };
      // Dust and stray marks: islands of ink far smaller than the artwork.
      const least=width*height*cleanup/100*.0006,seen=new Uint8Array(alpha.length),island:number[]=[];
      for(let start=0;start<alpha.length;start++){
        if(seen[start]||alpha[start]<64)continue;
        island.length=0;island.push(start);seen[start]=1;
        for(let at=0;at<island.length;at++){const i=island[at],x=i%width;for(const next of [x?i-1:-1,x<width-1?i+1:-1,i-width,i+width])if(next>=0&&next<alpha.length&&!seen[next]&&alpha[next]>=64){seen[next]=1;island.push(next)}}
        if(island.length<least)for(const i of island)alpha[i]=0;
      }
      // Close pinholes, then remove isolated one-pixel fibres. The source stays intact.
      alpha=pass(pass(alpha,radius,true),radius,false);
      alpha=pass(pass(alpha,1,false),1,true);
      for(let i=0;i<alpha.length;i++)output[i*4+3]=Math.min(data[i*4+3],alpha[i]);
    }
    for(let i=3;i<output.length;i+=4)output[i]=data[i]+(output[i]-data[i])*intensity;
  }
  return output;
}

/** Prints a one-ink look straight onto cloth: the ink stays, the paper is left out. Dark cloth prints the light parts instead. */
function printOnCloth(data: Uint8ClampedArray, width: number, height: number, settings: ImageFilterSettings, dark: boolean, intensity: number) {
  const source = new Uint8ClampedArray(data), control = CONTROLS[settings.id]?.find(item => item.key === 'shadowColor');
  if (dark) for (let i = 0; i < source.length; i += 4) for (let c = 0; c < 3; c++) source[i + c] = 255 - source[i + c];
  const plate = applyImageFilter(source, width, height, { ...settings, intensity: 100, cloth: 'paper', shadowColor: '#000000', highlightColor: '#ffffff' });
  const ink = parseColor(settings.shadowColor, dark ? DARK_CLOTH_INK : control?.type === 'color' ? control.default : '#141414');
  for (let i = 0; i < plate.length; i += 4) {
    const alpha = data[i + 3] * (1 - plate[i] / 255);
    for (let c = 0; c < 3; c++) plate[i + c] = data[i + 3] ? data[i + c] + (ink[c] - data[i + c]) * intensity : data[i + c];
    plate[i + 3] = data[i + 3] + (alpha - data[i + 3]) * intensity;
  }
  return plate;
}

/**
 * Keeps one print colour of a picture. Every pixel is read as a blend of its two closest print colours. The lower one
 * prints solid underneath and the upper one fades over it, so the stacked layers rebuild the picture with no gaps.
 */
function paintInkLayer(data: Uint8ClampedArray, output: Uint8ClampedArray, colours: RGB[], index: number, ink: RGB | undefined, intensity: number) {
  const own = index === -1 ? ink : colours[index];
  if (!own) return;
  const paint = ink ?? own, count = colours.length, memo = new Map<number, number>();
  const cover = (r: number, g: number, b: number): number => {
    if (index === -1) return 1;
    let best = Infinity, low = 0, high = 0, mix = 0;
    for (let k = 0; k < count; k++) {
      const c = colours[k], d = (r - c[0]) ** 2 + (g - c[1]) ** 2 + (b - c[2]) ** 2;
      if (d < best) { best = d; low = high = k; mix = 0; }
    }
    // Close to one colour: solid. Otherwise look for the blend that explains the pixel clearly better.
    if (best > 144) {
      const solid = best;
      for (let j = 0; j < count; j++) for (let k = j + 1; k < count; k++) {
        const p = colours[j], q = colours[k], x = q[0] - p[0], y = q[1] - p[1], z = q[2] - p[2], length = x * x + y * y + z * z;
        if (!length) continue;
        const t = clamp(((r - p[0]) * x + (g - p[1]) * y + (b - p[2]) * z) / length, 0, 1);
        const d = (r - p[0] - x * t) ** 2 + (g - p[1] - y * t) ** 2 + (b - p[2] - z * t) ** 2;
        if (d < best && d < solid * 0.6) { best = d; low = j; high = k; mix = t; }
      }
    }
    return index === high && low !== high ? mix : index === low && mix < 1 ? 1 : index === high && low === high ? 1 : 0;
  };
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2], key = r << 16 | g << 8 | b;
    let amount = memo.get(key);
    if (amount === undefined) { amount = cover(r, g, b); if (memo.size < 200000) memo.set(key, amount); }
    for (let c = 0; c < 3; c++) output[i + c] = data[i + c] + (paint[c] - data[i + c]) * intensity;
    output[i + 3] = data[i + 3] * (1 + (amount - 1) * intensity);
  }
}

/** Shrinks the inked area by a few pixels on every side. */
function pullIn(pixels: Uint8ClampedArray, width: number, height: number, radius: number) {
  if (radius < 1) return;
  const row = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let low = 255;
    for (let k = -radius; k <= radius && low; k++) low = Math.min(low, x + k < 0 || x + k >= width ? 0 : pixels[(y * width + x + k) * 4 + 3]);
    row[y * width + x] = low;
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let low = 255;
    for (let k = -radius; k <= radius && low; k++) low = Math.min(low, y + k < 0 || y + k >= height ? 0 : row[(y + k) * width + x]);
    pixels[(y * width + x) * 4 + 3] = low;
  }
}

/* ── Stacked looks ───────────────────────────────────────── */
/** Looks that cut the picture out rather than style it; they have their own controls. */
export const CUT_LOOKS: ImageFilterId[] = ['remove-background', 'extract-light', 'extract-dark', 'remove-colour'];
/** Set by a tool, never picked from the gallery. */
export const SYSTEM_LOOKS: ImageFilterId[] = ['retouch', 'ink-layer', 'area-fill', 'area-clear'];
export const MAX_LOOKS = 10;

/** A picture is treated as this many units across, so stitches keep one size however large the file is. */
export const MATERIAL_REFERENCE = 260;
export const usesMaterial = (settings?: ImageFilterSettings) => activeLooks(settings).some(look => isMaterial(look.id));
/** Raised and stitched looks reach past the picture's edge. A look limited to a part keeps the picture's own frame. */
export const materialNeedsRoom = (settings?: ImageFilterSettings) => activeLooks(settings).some(look => materialReaches(look.id)) && !activeLooks(settings).some(look => look.area);

/** The looks on a picture in the order they are applied. The first keeps its place in saved projects. */
export function lookStack(settings?: ImageFilterSettings): ImageLook[] {
  if (!settings) return [];
  const { layers, ...first } = settings;
  return [...(first.id === 'none' ? [] : [first]), ...(Array.isArray(layers) ? layers.filter(look => look && look.id !== 'none') : [])];
}
export function lookSettings(looks: ImageLook[]): ImageFilterSettings | undefined {
  const [first, ...layers] = looks.filter(look => look.id !== 'none');
  return first ? { ...first, ...(layers.length ? { layers } : {}) } : undefined;
}
export const activeLooks = (settings?: ImageFilterSettings) => lookStack(settings).filter(look => !look.hidden && (look.intensity ?? 100) > 0);
const isStyle = (look: ImageLook) => !CUT_LOOKS.includes(look.id) && !SYSTEM_LOOKS.includes(look.id);
/** The look the quick controls work on: the last one that styles the picture. */
export const topLook = (settings?: ImageFilterSettings) => lookStack(settings).filter(isStyle).at(-1);
/** Swaps the last styling look, or adds the first one. None clears every styling look; cut-outs and ink layers stay. */
export function setTopLook(settings: ImageFilterSettings | undefined, id: ImageFilterId): ImageFilterSettings | undefined {
  const looks = lookStack(settings), top = looks.findLastIndex(isStyle);
  if (id === 'none') return lookSettings(looks.filter(look => !isStyle(look)));
  const next = { id, intensity: looks[top]?.intensity ?? 100 };
  return lookSettings(top < 0 ? [...looks, next] : looks.map((look, i) => i === top ? next : look));
}
/** The cut-out look (ink extraction, background removal) runs before any styling. */
export const cutLook = (settings?: ImageFilterSettings) => lookStack(settings).find(look => CUT_LOOKS.includes(look.id));
export const setCutLook = (settings: ImageFilterSettings | undefined, look?: ImageLook) =>
  lookSettings([...(look ? [look] : []), ...lookStack(settings).filter(item => !CUT_LOOKS.includes(item.id))]);
/** Retouching sits right after any cut-out, so every effect is drawn on the repaired picture. */
export function setRetouch(settings: ImageFilterSettings | undefined, strokes: RetouchStroke[]): ImageFilterSettings | undefined {
  const looks = lookStack(settings).filter(look => look.id !== 'retouch'), at = looks.findLastIndex(look => CUT_LOOKS.includes(look.id)) + 1;
  return lookSettings(strokes.length ? [...looks.slice(0, at), { id: 'retouch', strokes }, ...looks.slice(at)] : looks);
}
export const retouchStrokes = (settings?: ImageFilterSettings) => lookStack(settings).find(look => look.id === 'retouch')?.strokes ?? [];
/** The picture as the retouch brush sees it: cut out, but without the effects that come later. */
export const beforeRetouch = (settings?: ImageFilterSettings) => lookSettings(lookStack(settings).filter(look => CUT_LOOKS.includes(look.id)));
export function addLook(settings: ImageFilterSettings | undefined, look: ImageLook): ImageFilterSettings | undefined {
  const looks = lookStack(settings);
  return looks.length >= MAX_LOOKS ? settings : lookSettings([...looks, look]);
}

/** Applies every visible look in order, each at its own strength and in its own area. Areas read their colours from `original`. */
export function applyImageLooks(data: Uint8ClampedArray, width: number, height: number, settings?: ImageFilterSettings, original = data, materialScale?: number): Uint8ClampedArray {
  let pixels = data;
  for (const look of activeLooks(settings)) {
    const next = applyImageFilter(pixels, width, height, look, materialScale);
    pixels = look.area ? blendArea(pixels, next, areaCover(look.area, original, width, height)) : next;
  }
  return pixels === data ? new Uint8ClampedArray(data) : pixels;
}
