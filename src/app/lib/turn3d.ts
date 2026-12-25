import { UNIT_QUAD, validQuad, type Quad } from './designGeometry';

/** Flat artwork turned in space. Angles in degrees; depth 0 has no perspective, 100 is very close to the eye. */
export type Turn3d = { x: number; y: number; z: number; depth: number };
export const FLAT_TURN: Turn3d = { x: 0, y: 0, z: 0, depth: 45 };
/** Past this the artwork is seen edge-on and nothing readable is left. */
export const MAX_TILT = 75;
const held = (value: number, most: number) => Math.max(-most, Math.min(most, Number.isFinite(value) ? value : 0));
export const isFlatTurn = (turn?: Turn3d) => !turn || Math.abs(turn.x) < .05 && Math.abs(turn.y) < .05 && Math.abs(turn.z) < .05;

export const TURN_PRESETS: { id: string; label: string; turn: Turn3d }[] = [
  { id: 'left', label: 'Left wall', turn: { x: 0, y: 48, z: 0, depth: 60 } },
  { id: 'right', label: 'Right wall', turn: { x: 0, y: -48, z: 0, depth: 60 } },
  { id: 'floor', label: 'Floor', turn: { x: 55, y: 0, z: 0, depth: 65 } },
  { id: 'ceiling', label: 'Overhead', turn: { x: -50, y: 0, z: 0, depth: 65 } },
  { id: 'iso-left', label: 'Cube left', turn: { x: -35.3, y: 45, z: 0, depth: 0 } },
  { id: 'iso-right', label: 'Cube right', turn: { x: -35.3, y: -45, z: 0, depth: 0 } },
  { id: 'iso-top', label: 'Cube top', turn: { x: 54.7, y: 0, z: 45, depth: 0 } },
];

/**
 * Where the four corners land. The result is the same four-corner shape that Distort uses, so the canvas, the print
 * files and Real view already know how to draw it. z turns the artwork in its own plane first, then y, then x.
 */
export function turnQuad(turn: Turn3d, width: number, height: number): Quad {
  const rad = Math.PI / 180, x = held(turn.x, MAX_TILT) * rad, y = held(turn.y, MAX_TILT) * rad, z = held(turn.z, 180) * rad, w = Math.max(1e-6, width), h = Math.max(1e-6, height);
  const depth = Math.max(0, Math.min(100, turn.depth)) / 100, half = Math.hypot(w, h) / 2, eye = depth < .005 ? Infinity : half * (1.9 + (1 - depth) ** 2 * 14);
  const quad = UNIT_QUAD.map(corner => {
    const px = (corner.x - .5) * w, py = (corner.y - .5) * h, ax = px * Math.cos(z) - py * Math.sin(z), ay = px * Math.sin(z) + py * Math.cos(z);
    const bx = ax * Math.cos(y), bz = -ax * Math.sin(y), cy = ay * Math.cos(x) - bz * Math.sin(x), cz = ay * Math.sin(x) + bz * Math.cos(x), k = eye === Infinity ? 1 : eye / (eye - cz);
    return { x: bx * k / w + .5, y: cy * k / h + .5 };
  });
  return validQuad(quad) ? quad : UNIT_QUAD;
}
/** What to save on the artwork for a turn: flat artwork keeps neither value. */
export const turnPatch = (turn: Turn3d, width: number, height: number): { turn3d?: Turn3d; perspective?: Quad } =>
  isFlatTurn(turn) ? { turn3d: undefined, perspective: undefined } : { turn3d: turn, perspective: turnQuad(turn, width, height) };
