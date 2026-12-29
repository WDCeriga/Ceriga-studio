/** Seeded noise, colours and light shared by every print material. */
export type RGB = [number, number, number];
export const clamp = (v: number, lo = 0, hi = 1) => v < lo ? lo : v > hi ? hi : v;
export const fract = (v: number) => v - Math.floor(v);
export const smooth = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); };
export const hex = (value: string): RGB => /^#[\da-f]{6}$/i.test(value) ? [parseInt(value.slice(1, 3), 16), parseInt(value.slice(3, 5), 16), parseInt(value.slice(5, 7), 16)] : [0, 0, 0];
export function hash(x: number, y: number, seed: number) {
  let n = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
export function noise(x: number, y: number, seed: number) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (hash(ix, iy, seed) * (1 - u) + hash(ix + 1, iy, seed) * u) * (1 - v) + (hash(ix, iy + 1, seed) * (1 - u) + hash(ix + 1, iy + 1, seed) * u) * v;
}
export const fbm = (x: number, y: number, seed: number) => noise(x, y, seed) * .55 + noise(x * 2.1, y * 2.1, seed + 1) * .3 + noise(x * 4.3, y * 4.3, seed + 2) * .15;
/** Distance to the nearest cell wall: connected cracks rather than separate scratches. */
export function cellWall(x: number, y: number, seed: number) {
  const ix = Math.floor(x), iy = Math.floor(y); let first = 9, second = 9;
  for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
    const d = Math.hypot(x - ix - ox - hash(ix + ox, iy + oy, seed), y - iy - oy - hash(ix + ox, iy + oy, seed + 19));
    if (d < first) { second = first; first = d; } else if (d < second) second = d;
  }
  return second - first;
}
export function ramp(stops: RGB[], t: number): RGB {
  const at = clamp(t) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(at)), f = smooth(at - i), a = stops[i], b = stops[i + 1];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}
export const FOIL: Record<string, RGB[]> = {
  gold: ['#5e3c10', '#b5822c', '#f4d477', '#fff7d6', '#d6a548'].map(hex), silver: ['#4a4f58', '#9aa1ac', '#dfe3e8', '#ffffff', '#aeb4bd'].map(hex),
  gunmetal: ['#15171a', '#3a3e45', '#7d838c', '#c9ced6', '#4b5058'].map(hex), brass: ['#4a3414', '#8d6a2f', '#d3b06c', '#f6e7bd', '#a67f3d'].map(hex), black: ['#050506', '#1b1c1f', '#4a4c52', '#b9bcc4', '#26272b'].map(hex), copper: ['#4b1f10', '#a4532f', '#e79a6d', '#ffe3cf', '#b9633a'].map(hex),
  rose: ['#6b3238', '#c07f7c', '#f3c8bd', '#fff0ea', '#d39a92'].map(hex), holo: ['#7fd8ef', '#c9a4ee', '#f7b9d3', '#f6e2a0', '#a4ecc6', '#7fd8ef'].map(hex),
};
