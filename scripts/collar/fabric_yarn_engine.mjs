/**
 * Draws cloth from its construction: yarns follow real knit and weave paths, are stacked by height, then lit from
 * the upper left. Everything wraps at the tile edge, so every map repeats without a seam.
 */
export const TAU = Math.PI * 2;
const mod = (v, m) => ((v % m) + m) % m;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = t => t * t * (3 - 2 * t);
export function seeded(seed) {
  let state = seed >>> 0;
  return () => { state += 0x6D2B79F5; let w = Math.imul(state ^ state >>> 15, state | 1); w ^= w + Math.imul(w ^ w >>> 7, w | 61); return ((w ^ w >>> 14) >>> 0) / 4294967296; };
}
const lattice = (x, y, s) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695041); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
/** Smooth noise from -1 to 1 that repeats every nx by ny cells over the tile; u and v run 0 to 1. */
export function noise(u, v, nx, ny, seed) {
  const x = mod(u, 1) * nx, y = mod(v, 1) * ny, ix = Math.floor(x), iy = Math.floor(y), sx = smooth(x - ix), sy = smooth(y - iy);
  const g = (a, b) => lattice(mod(a, nx), mod(b, ny), seed);
  return ((g(ix, iy) * (1 - sx) + g(ix + 1, iy) * sx) * (1 - sy) + (g(ix, iy + 1) * (1 - sx) + g(ix + 1, iy + 1) * sx) * sy) * 2 - 1;
}

export class Cloth {
  constructor(size, seed, floor = -1e3) {
    this.size = size; this.seed = seed; this.random = seeded(seed);
    this.height = new Float32Array(size * size).fill(floor); this.tone = new Float32Array(size * size); this.floor = floor;
  }
  /** One yarn. Points are [x, y, z, radius]; ply adds the twist you can see on a real yarn. */
  yarn(points, { ply = .1, pitch = 2.6, tone = 0, flat = 1, slant = .8 } = {}) {
    const { size, height, tone: tones } = this;
    let travelled = 0;
    for (let i = 1; i < points.length; i++) {
      const [ax, ay, az, ar] = points[i - 1], [bx, by, bz, br] = points[i], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-6, length = Math.sqrt(l2), reach = Math.max(ar, br);
      const x0 = Math.floor(Math.min(ax, bx) - reach), x1 = Math.ceil(Math.max(ax, bx) + reach), y0 = Math.floor(Math.min(ay, by) - reach), y1 = Math.ceil(Math.max(ay, by) + reach);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const px = x - ax, py = y - ay, t = clamp((px * dx + py * dy) / l2), ex = px - t * dx, ey = py - t * dy, r = ar + (br - ar) * t, d2 = ex * ex + ey * ey;
        if (d2 >= r * r) continue;
        const across = (px * dy - py * dx) / length / r;
        const h = az + (bz - az) * t + Math.sqrt(r * r - d2) * flat + ply * r * Math.sin(TAU * ((travelled + t * length) / (pitch * r) + across * slant)), at = mod(y, size) * size + mod(x, size);
        if (h > height[at]) { height[at] = h; tones[at] = tone; }
      }
      travelled += length;
    }
  }
  /** Loose surface fibres: short curved hairs that catch light. */
  fibres(count, length, { lift = 1.2, angle = 0, spread = Math.PI, tone = .25, radius = .8, curl = .6 } = {}) {
    const { size, random, height, tone: tones } = this;
    for (let i = 0; i < count; i++) {
      let x = random() * size, y = random() * size, a = angle + (random() - .5) * 2 * spread; const steps = Math.ceil(length * (.4 + random() * .9)), bend = (random() - .5) * curl / Math.max(4, length) * 6, shade = tone * (random() * 1.5 - .5), up = lift * (.4 + random());
      for (let s = 0; s < steps; s++) {
        const fade = Math.sin(Math.PI * (s + .5) / steps), ix = Math.round(x), iy = Math.round(y);
        for (let oy = 0; oy < Math.ceil(radius); oy++) for (let ox = 0; ox < Math.ceil(radius); ox++) { const at = mod(iy + oy, size) * size + mod(ix + ox, size); height[at] += up * fade * .45; tones[at] += shade * fade * .7; }
        x += Math.cos(a); y += Math.sin(a); a += bend;
      }
    }
  }
  /** Adds a height field on top of what is there. */
  raise(field) { const { size, height } = this; for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) height[y * size + x] += field(x / size, y / size); }
  shade(field) { const { size, tone } = this; for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) tone[y * size + x] += field(x / size, y / size); }
  /** Opens round or oval holes: [x, y, half width, half height] in tile fractions, with the cloth gathered into a rim. */
  punch(list, rim = .5) {
    const { size, height, floor } = this;
    for (const [cx, cy, rx, ry] of list) { const X = cx * size, Y = cy * size, a = rx * size, b = ry * size; for (let y = Math.floor(Y - b * 1.7); y <= Y + b * 1.7; y++) for (let x = Math.floor(X - a * 1.7); x <= X + a * 1.7; x++) {
      const d = Math.hypot((x - X) / a, (y - Y) / b), at = mod(y, size) * size + mod(x, size); if (d < 1) height[at] = floor; else if (d < 1.7 && height[at] > floor) height[at] += rim * Math.min(a, b) * (1 - (d - 1) / .7) ** 2; } }
  }
  ground(field) { const { size, height } = this; for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const h = field(x / size, y / size); if (h > height[y * size + x]) height[y * size + x] = h; } }
}

/**
 * Knitting. Each course is one yarn looping through every wale. `chart(col,row)` returns 1 for a knit stitch (legs in
 * front) or -1 for a purl (loop heads in front); `move(col,row)` shifts stitches for cables, ribs and eyelets.
 */
export function knit(cloth, { wales, courses, chart = () => 1, move = () => [0, 0, 0], radius = .235, depth = .2, tall = 1.95, lean = .22, ply = .09, pitch = 2.4, tone = () => 0, irregular = .03, steps = 22, thick = () => 1, flat = 1 }) {
  const { size, random } = cloth, w = size / wales, c = size / courses, r = radius * w;
  for (let row = 0; row < courses; row++) {
    const points = [], jitter = Array.from({ length: wales + 1 }, () => [(random() - .5) * irregular * w, (random() - .5) * irregular * c, 1 + (random() - .5) * irregular * 2]); jitter[wales] = jitter[0];
    const face = Array.from({ length: wales }, (_, col) => chart(col, row));
    for (let step = 0; step <= wales * steps; step++) {
      const col = Math.min(wales - 1, Math.floor(step / steps)), part = step / steps - col, t = part * TAU, near = part < .5 ? mod(col - 1, wales) : mod(col + 1, wales), edge = part < .5 ? part : 1 - part;
      // The yarn passes from front to back between a knit and a purl.
      const side = face[col] === face[near] ? face[col] : face[col] * smooth(clamp(edge / .22));
      const a = move(col, row), b = move(near, row), blend = .5 * smooth(clamp(1 - edge / .5)), shift = k => a[k] * (1 - blend) + b[k] * blend;
      const j = jitter[col], k = jitter[col + 1];
      // Where a cable crosses, the yarn drops behind the cloth instead of running across its face.
      const behind = Math.abs(a[0] - b[0]) > .9 ? 1.6 * smooth(clamp(1 - edge / .3)) : 0;
      points.push([
        (col + part + shift(0)) * w + Math.sin(2 * t) * lean * w + j[0] * (1 - part) + k[0] * part,
        (row + .5 + shift(1)) * c + Math.cos(t) * tall * c * .5 * (1 + (a[3] ?? 0)) + j[1] * (1 - part) + k[1] * part,
        -side * Math.cos(2 * t) * depth * w + (shift(2) - behind) * w,
        r * thick(col, row) * (j[2] * (1 - part) + k[2] * part),
      ]);
    }
    cloth.yarn(points, { ply, pitch, tone: tone(row), flat });
  }
}

/** Weaving. `over(end,pick)` is true where the warp passes on top. Yarn thickness and colour can vary. */
export function weave(cloth, { ends, picks, over, warp = .5, weft = .5, depth = .22, ply = .07, pitch = 3, slub = 0, wander = 0, warpTone = () => 0, weftTone = () => 0, warpWidth = () => 1, weftWidth = () => 1, flat = .8 }) {
  const { size, seed } = cloth, w = size / ends, h = size / picks, unit = Math.min(w, h), steps = 4;
  const thread = (i, count, cross, vertical) => {
    const points = [], gap = vertical ? h : w, own = vertical ? w : h, base = (vertical ? warp : weft) * own * (vertical ? warpWidth(i) : weftWidth(i));
    for (let k = 0; k <= cross * steps; k++) {
      const at = k / steps - .5, before = Math.floor(at), mix = smooth(at - before), up = q => (vertical ? over(i, mod(q, cross)) : !over(mod(q, cross), i)) ? 1 : -1;
      const z = (up(before) * (1 - mix) + up(before + 1) * mix) * depth * unit, along = k / steps / cross;
      const bump = slub ? noise(along, i / count, Math.max(2, Math.round(cross / 9)), count, seed + (vertical ? 3 : 9)) : 0;
      const side = wander ? noise(along, i / count, Math.max(2, Math.round(cross / 5)), count, seed + (vertical ? 21 : 27)) * wander * own : 0;
      const radius = base * (1 + slub * bump * (bump > 0 ? 1.4 : .5));
      points.push(vertical ? [(i + .5) * own + side, (at + .5) * gap, z, radius] : [(at + .5) * gap, (i + .5) * own + side, z, radius]);
    }
    cloth.yarn(points, { ply, pitch, tone: (vertical ? warpTone : weftTone)(i), flat });
  };
  for (let i = 0; i < ends; i++) thread(i, ends, picks, true);
  for (let i = 0; i < picks; i++) thread(i, picks, ends, false);
}

function blur(source, size, radius) {
  const r = Math.max(1, Math.round(radius)), span = r * 2 + 1; let from = source;
  for (let pass = 0; pass < 2; pass++) for (const across of [true, false]) {
    const to = new Float32Array(size * size);
    for (let line = 0; line < size; line++) {
      const index = across ? k => line * size + mod(k, size) : k => mod(k, size) * size + line; let sum = 0;
      for (let k = -r; k <= r; k++) sum += from[index(k)];
      for (let k = 0; k < size; k++) { to[index(k)] = sum / span; sum += from[index(k + r + 1)] - from[index(k - r)]; }
    }
    from = to;
  }
  return from;
}

/**
 * Light the cloth. Returns signed shading per output pixel: below zero is shadow, above zero is light.
 * relief is how steep the surface reads, hollow is how dark the gaps between yarns get.
 */
export function light(cloth, outSize, { relief = 1, hollow = 1, reach = 6, tone = 1, holes = 0, macro = 0, macroReach = 40, gain = 1 } = {}) {
  const { size, height, tone: tones, floor } = cloth;
  // Openings sit a fixed depth below the yarns, so a hole reads as a hole whatever the yarn size.
  let low = Infinity, sum = 0, seen = 0; for (const h of height) if (h > floor + 1) { low = Math.min(low, h); sum += h; seen++; }
  const mean = seen ? sum / seen : 0, open = new Float32Array(size * size), surface = new Float32Array(size * size), base = low - (mean - low) * .35;
  for (let i = 0; i < surface.length; i++) { const hole = height[i] <= floor + 1; surface[i] = hole ? base : height[i]; open[i] = hole ? 1 : 0; }
  const soft = blur(surface, size, reach), wide = macro ? blur(surface, size, macroReach) : undefined, scale = size / outSize, out = new Float32Array(outSize * outSize);
  const lx = -.42, ly = -.62, lz = Math.sqrt(1 - lx * lx - ly * ly);
  const raw = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, gx = (surface[y * size + mod(x + 1, size)] - surface[y * size + mod(x - 1, size)]) * .5 * relief, gy = (surface[mod(y + 1, size) * size + x] - surface[mod(y - 1, size) * size + x]) * .5 * relief;
    const lit = (-gx * lx - gy * ly + lz) / Math.sqrt(1 + gx * gx + gy * gy) - lz, cavity = clamp((surface[i] - soft[i]) / reach, -1.4, .7);
    raw[i] = lit * .8 + cavity * .75 * hollow + (wide ? clamp((soft[i] - wide[i]) / macroReach, -1, .8) * macro : 0) + tones[i] * tone - open[i] * holes;
  }
  let average = 0;
  for (let y = 0; y < outSize; y++) for (let x = 0; x < outSize; x++) { let v = 0; for (let b = 0; b < scale; b++) for (let a = 0; a < scale; a++) v += raw[(y * scale + b) * size + x * scale + a]; out[y * outSize + x] = v / (scale * scale); average += out[y * outSize + x]; }
  average /= out.length;
  // Deep shadow and bright yarn both ease off, so channels keep their detail instead of turning black.
  for (let i = 0; i < out.length; i++) { const v = (out[i] - average) * gain; out[i] = v < 0 ? -(1 - Math.exp(v * 1.35)) * .86 : 1 - Math.exp(-v * 1.25); }
  return out;
}
