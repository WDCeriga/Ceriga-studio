export type WarpPreset = 'arc' | 'arc-lower' | 'arc-upper' | 'arch' | 'bulge' | 'squeeze' | 'wave' | 'flag' | 'fish' | 'rise' | 'climb';

export interface WarpControlPoint {
  x: number;
  y: number;
}

export interface WarpSettings {
  mode: 'preset' | 'freeform';
  preset: WarpPreset;
  bend: number;
  horizontalDistortion: number;
  verticalDistortion: number;
  gridSize: 2 | 3 | 4;
  points: WarpControlPoint[];
}

export function createWarpSettings(): WarpSettings {
  return {
    mode: 'preset',
    preset: 'arc',
    bend: 50,
    horizontalDistortion: 0,
    verticalDistortion: 0,
    gridSize: 3,
    points: Array.from({ length: 9 }, (_, index) => ({ x: (index % 3) / 2, y: Math.floor(index / 3) / 2 })),
  };
}

// Presets may bend past the artwork's box; the canvas and garment mask leave room for up to half its size.
const clampUnit = (value: number) => Math.max(-.5, Math.min(1.5, value));

/** Width ÷ height of the artwork, for presets that bend up and down. */
export const warpAspect = (width: number, height: number) => width > 0 && height > 0 ? width / height : 1;

/**
 * aspect is the artwork's width ÷ height. Up-and-down bends are measured against the height, so on wide, short
 * artwork (a line of text) they grow with the width; otherwise an Arc on a long word barely curves.
 */
export function warpGrid(settings: WarpSettings, aspect = 1): WarpControlPoint[] {
  if (settings.mode === 'freeform') return settings.points;
  const points: WarpControlPoint[] = [];
  const wide = Math.min(10, Math.max(1, aspect * .5)), reachY = .5 * Math.max(1, wide);
  const bend = settings.bend / 100;
  const horizontal = settings.horizontalDistortion / 100;
  const vertical = settings.verticalDistortion / 100;
  const size = 3;
  for (let row = 0; row < size; row += 1) {
    const y = row / (size - 1);
    for (let column = 0; column < size; column += 1) {
      const x = column / (size - 1);
      const arch = Math.sin(Math.PI * x);
      let bendY = 0;
      let bendX = 0;
      switch (settings.preset) {
        case 'arc': bendY = -bend * 0.24 * arch; break;
        case 'arc-lower': bendY = bend * 0.24 * arch; break;
        case 'arc-upper': bendY = -bend * 0.14 * arch; break;
        case 'arch': bendY = -bend * 0.2 * Math.sin(Math.PI * x) * (0.55 + 0.45 * Math.cos(Math.PI * y)); break;
        case 'bulge': bendY = -bend * 0.2 * arch * Math.sin(Math.PI * y); break;
        case 'squeeze': bendX = -bend * 0.22 * (x - 0.5) * Math.sin(Math.PI * y); break;
        case 'wave': bendY = bend * 0.12 * Math.sin(2 * Math.PI * x + Math.PI * y); break;
        case 'flag': bendY = bend * 0.2 * x * (0.35 + 0.65 * y); break;
        case 'fish': bendY = bend * 0.16 * arch * Math.cos(Math.PI * y); break;
        // Artwork saved with the first Rise keeps it; new artwork gets climb, which lifts the whole word from left to right.
        case 'climb': bendY = -bend * 0.5 * (x - 0.5); break;
        case 'rise': bendY = -bend * 0.2 * (1 - x) * Math.sin(Math.PI * y); break;
      }
      points.push({
        x: clampUnit(x + bendX + horizontal * 0.1 * (x - 0.5) * (2 * y - 1)),
        y: Math.max(-reachY, Math.min(1 + reachY, y + bendY * wide + vertical * 0.1 * (y - 0.5) * (2 * x - 1))),
      });
    }
  }
  return points;
}

/** How much each of `size` evenly spaced points counts at `t`: one smooth curve through all of them, never a fold at a point. */
function curveWeights(size: number, t: number) {
  return Array.from({ length: size }, (_, i) => {
    let weight = 1;
    for (let j = 0; j < size; j++) if (j !== i) weight *= (t * (size - 1) - j) / (i - j);
    return weight;
  });
}

/** Where a spot of the artwork (0–1) lands. The mesh points are joined by smooth curves, so an Arc is an arc, not a tent. */
export function interpolateWarpGrid(points: WarpControlPoint[], size: number, x: number, y: number): WarpControlPoint {
  const across = curveWeights(size, clampUnit(x)), down = curveWeights(size, clampUnit(y)), at = { x: 0, y: 0 };
  for (let row = 0; row < size; row += 1) for (let column = 0; column < size; column += 1) {
    const point = points[row * size + column] ?? { x: column / (size - 1), y: row / (size - 1) }, weight = across[column]! * down[row]!;
    at.x += point.x * weight; at.y += point.y * weight;
  }
  return at;
}

/**
 * Room a warp needs around the artwork, in the artwork's own units, in steps so the canvas isn't resized on every move.
 * It follows how far the bend really goes: a fixed share of the width made canvases for a line of text enormous.
 */
export function warpRoom(points: WarpControlPoint[], width: number, height: number): number {
  const size = Math.round(Math.sqrt(points.length)), steps = 12;
  let most = 0;
  for (let row = 0; row <= steps; row += 1) for (let column = 0; column <= steps; column += 1) {
    const at = interpolateWarpGrid(points, size, column / steps, row / steps);
    most = Math.max(most, -at.x * width, -at.y * height, (at.x - 1) * width, (at.y - 1) * height);
  }
  const step = Math.max(width, height) / 16;
  return most > 1e-6 * step ? Math.min(8, Math.ceil(most / step)) * step : 0;
}

export function resizeWarpGrid(settings: WarpSettings, gridSize: 2 | 3 | 4, aspect = 1): WarpControlPoint[] {
  if (gridSize === settings.gridSize && settings.points.length === gridSize * gridSize) return settings.points;
  const previous = settings.mode === 'freeform' ? settings.points : warpGrid({ ...settings, mode: 'preset' }, aspect);
  return Array.from({ length: gridSize * gridSize }, (_, index) =>
    interpolateWarpGrid(previous, settings.gridSize, (index % gridSize) / (gridSize - 1), Math.floor(index / gridSize) / (gridSize - 1)),
  );
}
/** An untouched mesh should preserve the source pixels, without triangle resampling. */
export function isIdentityWarp(settings: WarpSettings): boolean {
  const points = warpGrid(settings);
  const size = settings.mode === 'freeform' ? settings.gridSize : 3;
  return points.length === size * size && points.every((point, index) =>
    Math.abs(point.x - (index % size) / (size - 1)) < 1e-8 &&
    Math.abs(point.y - Math.floor(index / size) / (size - 1)) < 1e-8,
  );
}

/** Extra source detail needed when a warp stretches one part over several times its own size. */
export function warpSamplingScale(settings: WarpSettings, aspect = 1): number {
  const points = warpGrid(settings, aspect), size = Math.round(Math.sqrt(points.length)), steps = 12;
  if (size < 2) return 1;
  let scale = 1;
  for (let row = 0; row <= steps; row += 1) for (let column = 0; column <= steps; column += 1) {
    const at = interpolateWarpGrid(points, size, column / steps, row / steps);
    for (const next of [column < steps ? [column + 1, row] : undefined, row < steps ? [column, row + 1] : undefined]) if (next) {
      const to = interpolateWarpGrid(points, size, next[0]! / steps, next[1]! / steps), stretch = Math.hypot(to.x - at.x, to.y - at.y) * steps;
      if (stretch > scale + 1e-6 && Number.isFinite(stretch)) scale = stretch;
    }
  }
  return scale;
}
