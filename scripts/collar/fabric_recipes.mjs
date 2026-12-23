/**
 * How each Ceriga fabric is made. `count` is how many stitches, ends or cells cross the garment tile and `near` how many
 * cross the close-up swatch, so both are the same cloth at two distances. `mm` is the real width of one of them.
 */
import { Cloth, TAU, knit, light, noise, weave } from './fabric_yarn_engine.mjs';

const even = (v, step = 2) => Math.max(step, Math.round(v / step) * step);
const mod = (v, m) => ((v % m) + m) % m;
const dome = v => Math.sqrt(Math.max(0, 1 - v * v));
/** Soft yarn unevenness: a fine cloth shows no stitches from a distance, but it never looks like plastic either. */
const quiet = (amount, nx = 60, ny = 9) => cloth => cloth.shade((u, v) => (noise(u, v, nx, ny, 71) * .6 + noise(u, v, nx * 2, ny * 3, 73) * .4) * amount);
const heather = (amount, nx = 90, ny = 34) => cloth => cloth.shade((u, v) => { const a = noise(u, v, nx, ny, 83), b = noise(u, v, nx * 2, ny * 2, 89); return (a * .6 + b * .5) * amount; });

/** Knits: options may be a function of the stitch count, for charts that depend on it. */
const knitted = ({ ratio = 1.3, step = 2, rows = 2, fuzz = 0, look = {}, extra, ...stitch }) => (size, n0, seed) => {
  const cloth = new Cloth(size, seed), n = even(n0, step), courses = even(n * ratio, rows), wale = size / n;
  knit(cloth, { wales: n, courses, ...(typeof stitch.chart === 'function' ? stitch : stitch) });
  extra?.(cloth, n, courses);
  if (fuzz) cloth.fibres(size * size / (wale * wale) * 2.2 * fuzz, wale * 1.7, { tone: .16, lift: wale * .05, radius: Math.max(1, wale / 30) });
  return light(cloth, size / 2, { reach: Math.max(2, wale * .3), relief: 1.15, hollow: 1.15, ...look, ...(look.macro ? { macroReach: wale * (look.macroWales ?? 2) } : {}) });
};
const woven = ({ ratio = 1, step = 4, fuzz = 0, look = {}, extra, ...cloth0 }) => (size, n0, seed) => {
  const cloth = new Cloth(size, seed), n = even(n0, step), picks = even(n * ratio, step), end = size / n;
  weave(cloth, { ends: n, picks, ...cloth0 });
  extra?.(cloth, n, picks);
  if (fuzz) cloth.fibres(size * size / (end * end) * 1.6 * fuzz, end * 2.4, { tone: .2, lift: end * .07, radius: Math.max(1, end / 26) });
  return light(cloth, size / 2, { reach: Math.max(2, end * .32), relief: 1.1, hollow: 1.1, ...look, ...(look.macro ? { macroReach: end * (look.macroEnds ?? 4) } : {}) });
};
const twill = (up, down, turn = () => 1) => (end, pick) => mod(end * turn(end) - pick, up + down) < up;
const plain = (end, pick) => (end + pick) % 2 === 0;

/** Pile and brushed cloths are drawn from the fibre up. n is how many tufts cross the tile. */
const curls = ({ density = 1.5, turn = 5, thick = .17, radius = .42, look = {}, fuzz = .5, ground = true }) => (size, n0, seed) => {
  const n = Math.max(4, Math.round(n0)), cell = size / n, cloth = new Cloth(size, seed), random = cloth.random;
  if (ground) cloth.ground((u, v) => noise(u, v, n, n, 5) * cell * .12 - cell * .12);
  for (let i = 0; i < n * n * density; i++) {
    const x = ((i % n) + random() * 1.2) * cell, y = (Math.floor(i / n) % n + random() * 1.2) * cell, a0 = random() * TAU, spin = random() < .5 ? 1 : -1, points = [], size0 = cell * radius * (.6 + random() * .7), lift = random() * cell * .3;
    for (let k = 0; k <= 26; k++) { const t = k / 26, a = a0 + spin * t * turn, r = size0 * (1 - t * .55); points.push([x + Math.cos(a) * r, y + Math.sin(a) * r * .86, lift + Math.sin(t * Math.PI) * cell * .24, cell * thick * (.55 + .45 * Math.sin(t * Math.PI))]); }
    cloth.yarn(points, { ply: .14, pitch: 2, tone: (random() - .5) * .12 });
  }
  if (fuzz) cloth.fibres(size * size / (cell * cell) * 10 * fuzz, cell * .7, { tone: .18, lift: cell * .03, radius: Math.max(1, cell / 40) });
  return light(cloth, size / 2, { reach: cell * .22, relief: .8, hollow: 1.3, macro: .5, macroReach: cell, ...look });
};
const brushed = ({ clump = .5, direction = Math.PI / 2, spread = .8, length = 1.1, density = 6, stitch = .25, look = {} }) => (size, n0, seed) => {
  const n = even(n0), cell = size / n, cloth = new Cloth(size, seed);
  if (stitch) { knit(cloth, { wales: n, courses: even(n * 1.3) }); for (let i = 0; i < cloth.height.length; i++) cloth.height[i] = Math.max(-cell, cloth.height[i]) * stitch; }
  else cloth.ground(() => 0);
  cloth.raise((u, v) => (noise(u, v, Math.round(n * .7), Math.round(n * .6), 3) + .6 * noise(u, v, Math.round(n * 1.6), Math.round(n * 1.4), 7)) * cell * .2 * clump);
  cloth.fibres(size * size / (cell * cell) * density, cell * length, { angle: direction, spread, tone: .3, lift: cell * .07, radius: Math.max(1, cell / 22), curl: 1.2 });
  return light(cloth, size / 2, { reach: cell * .4, relief: .75, hollow: .9, ...look });
};
/** Knitted cloth with a shape pressed into it: waffle, piqué, honeycomb, quilting. */
const pressed = ({ cells, field, depth = 1, holes, look = {}, wales = 5, purl = false, extra, fuzz = .4, squareness = 1 }) => (size, n0, seed) => {
  const n = even(n0), cell = size / n, cloth = new Cloth(size, seed), stitches = even(n * wales), rows = even(n * squareness);
  knit(cloth, { wales: stitches, courses: even(stitches * 1.3), chart: () => purl ? -1 : 1 });
  cloth.raise((u, v) => field(u * n, v * rows) * cell * depth);
  if (holes) cloth.punch(holes(n, rows), .25);
  extra?.(cloth, n, rows);
  if (fuzz) cloth.fibres(size * size / (cell * cell) * 8 * fuzz, cell * .45, { tone: .12, lift: cell * .01 });
  return light(cloth, size / 2, { reach: cell * .2, relief: .9, macro: .7, macroReach: cell * .5, ...look });
};

const ribMove = (period, front, drop, bulge = .12) => col => { const p = mod(col, period), up = p < front; const mid = up ? (p - (front - 1) / 2) / (front / 2 + .3) : 0; return [up ? 0 : ((period - front) / 2 - .5 - (p - front)) * .22, 0, up ? bulge * dome(mid) + .1 : -drop]; };


export const RECIPES = {
  // Jersey
  'single-jersey': { count: 64, near: 18, mm: .7, view: 3.2, draw: knitted({ fuzz: .2, irregular: .015, extra: quiet(.035), look: { relief: .95, hollow: .9 } }), reverse: knitted({ chart: () => -1, fuzz: .5, depth: .26 }) },
  'interlock-jersey': { count: 72, near: 24, mm: .5, view: 2.8, draw: knitted({ ratio: 1.15, radius: .27, depth: .14, fuzz: .2, irregular: .015, look: { relief: .8, hollow: .75 }, extra: quiet(.025) }) },
  'heavy-jersey': { count: 48, near: 14, mm: .9, view: 4, draw: knitted({ fuzz: .4, radius: .25, irregular: .025, extra: quiet(.05, 48, 16) }), reverse: knitted({ chart: () => -1, fuzz: .8, depth: .26 }) },
  'slub-jersey': { count: 60, near: 20, mm: .8, view: 3.4, draw: knitted({ fuzz: .6, irregular: .1, thick: (c, r) => { const v = noise(c / 60, r * .137, 7, 89, 11); return v > .35 ? 1 + (v - .35) * 1.1 : 1 + Math.min(0, v + .3) * .3; }, extra: (cloth, n, rows) => cloth.shade((u, v) => { const k = Math.floor(v * rows) * .137, band = noise(u * n / 60, k, 7, 89, 11); return band > .35 ? (band - .35) * .5 : 0; }) }), reverse: knitted({ chart: () => -1, fuzz: .5, irregular: .1, depth: .26 }) },
  'marl-jersey': { count: 64, near: 18, mm: .7, view: 3.2, draw: knitted({ fuzz: .7, extra: heather(.62) , look: { relief: .9 } }), reverse: knitted({ chart: () => -1, fuzz: .5, depth: .26, extra: heather(.5) }) },
  // Sweatshirt
  'french-terry': { count: 52, near: 16, mm: .9, view: 3.6, draw: knitted({ fuzz: .4, radius: .25, irregular: .02, extra: quiet(.045, 52, 16) }), reverse: (size, n, seed) => loops(size, n * .5, seed, .5) },
  'loopback-jersey': { count: 56, near: 18, mm: .8, view: 3.4, draw: knitted({ fuzz: .5, irregular: .02, ratio: 1.22, extra: quiet(.035, 56, 16) }), reverse: (size, n, seed) => loops(size, n * .62, seed, .34) },
  'heavyweight-fleece': { count: 44, near: 13, mm: 1, view: 4.2, draw: knitted({ fuzz: .8, radius: .265, irregular: .025, extra: quiet(.055, 44, 16) }), reverse: brushed({ stitch: 0, clump: 1.3, spread: 3.1, density: 8 }) },
  'brushed-fleece': { count: 48, near: 14, mm: 1, view: 3.8, draw: brushed({ stitch: .75, clump: .3, density: 7, spread: .9 }), reverse: brushed({ stitch: 0, clump: 1.5, density: 9, length: 1.6, spread: 1.2 }) },
  'reverse-terry': { count: 30, near: 12, mm: 1.8, view: 5, draw: (size, n, seed) => loops(size, n, seed, .5) },
  'polar-fleece': { count: 44, near: 13, mm: 3, view: 5, draw: (size, n, seed) => pills(size, n, seed) },
  'sherpa-fleece': { count: 34, near: 11, mm: 5, view: 8, draw: curls({ density: 5, turn: 4.4, thick: .2, radius: .5, fuzz: 2.4, look: { relief: .62, hollow: .95, macro: .8 } }) },
  velour: { count: 60, near: 22, mm: .6, view: 4, draw: brushed({ stitch: 0, clump: .9, density: 16, length: .5, spread: .5, look: { relief: .6 } }) },
  // Rib
  'rib-1x1': { count: 72, near: 16, mm: 1.3, view: 2.5, draw: knitted({ chart: c => c % 2 ? -1 : 1, move: ribMove(2, 1, .42), fuzz: .4, radius: .25, look: { macro: .8, macroWales: 1 } }) },
  'rib-2x2': { count: 72, near: 16, step: 4, mm: 1.6, view: 2.5, draw: knitted({ step: 4, chart: c => c % 4 < 2 ? 1 : -1, move: ribMove(4, 2, .75), fuzz: .4, look: { macro: 1, macroWales: 2 } }) },
  'rib-variegated': { count: 84, near: 21, step: 7, mm: 1.4, view: 2.3, draw: knitted({ step: 7, chart: c => c % 7 < 5 ? 1 : -1, move: ribMove(7, 5, .85, .3), fuzz: .4, look: { macro: 1, macroWales: 2.5 } }) },
  'rib-wide': { count: 96, near: 18, step: 6, mm: 2.5, view: 3.8, draw: knitted({ step: 6, chart: c => c % 6 < 4 ? 1 : -1, move: ribMove(6, 4, 1.05, .9), fuzz: .5, look: { macro: 1.3, macroWales: 3, hollow: 1.1 } }) },
  'rib-fisherman': { count: 26, near: 10, mm: 4, view: 6.5, draw: knitted({ ratio: .84, radius: .33, lean: .19, chart: c => c % 2 ? -1 : 1, move: ribMove(2, 1, .7, .3), fuzz: 1, look: { macro: 1, macroWales: 1 } }) },
  'rib-ottoman': { count: 64, near: 24, mm: 1.2, view: 3, rows: 7, draw: knitted({ rows: 7, radius: .25, chart: (c, r) => r % 7 < 5 ? 1 : -1, move: (c, r) => { const p = r % 7; return [0, 0, p < 5 ? .8 * dome((p - 2) / 3) : -.15]; }, fuzz: .4, look: { macro: .9, macroWales: 2.4 } }) },
  // Textured knit
  'chunky-knit': { count: 26, near: 9, mm: 5, view: 8, draw: knitted({ fuzz: 1.4, ply: .13, irregular: .05 }) },
  'purl-knit': { count: 28, near: 11, mm: 4, view: 7, draw: knitted({ chart: () => -1, depth: .3, radius: .25, fuzz: 1.3, ply: .12, irregular: .06 }) },
  'moss-stitch': { count: 32, near: 12, mm: 3.5, view: 6, rows: 4, draw: knitted({ rows: 4, chart: (c, r) => (c + (r >> 1)) % 2 ? -1 : 1, move: (c, r) => [0, 0, (c + (r >> 1)) % 2 ? .12 : -.08], depth: .27, radius: .26, fuzz: .8, ply: .12, look: { macro: .5, macroWales: 1 } }) },
  'basket-knit': { count: 32, near: 16, step: 8, mm: 3, view: 6, rows: 10, draw: knitted({ step: 8, rows: 10, chart: (c, r) => (Math.floor(c / 4) + Math.floor(r / 5)) % 2 ? -1 : 1, move: (c, r) => { const up = (Math.floor(c / 4) + Math.floor(r / 5)) % 2, p = (c % 4 - 1.5) / 2.4; return [0, 0, up ? .7 * dome(p) : -.25]; }, depth: .25, radius: .25, fuzz: .8, look: { macro: 1, macroWales: 2.5 } }) },
  'cable-knit': { count: 36, near: 24, step: 12, mm: 5, view: 7.5, rows: 12, draw: (size, n, seed) => cable(size, n, seed) },
  waffle: { count: 24, near: 7, mm: 5.5, view: 9.5, draw: pressed({ wales: 6, depth: .5, fuzz: .9, field: (x, y) => { const a = Math.abs(mod(x + .04 * Math.sin(TAU * y), 1) - .5) * 2, b = Math.abs(mod(y + .05 * Math.sin(TAU * x), 1) - .5) * 2; return Math.max(a ** 3 * .8, b ** 3 * .7) + (a ** 2 + b ** 2) * .1; }, look: { macro: 1, relief: .95 } }) },
  pique: { count: 44, near: 14, mm: 2, view: 4.4, draw: pressed({ wales: 2, depth: .4, squareness: 1.1, field: (x, y) => { const row = Math.floor(mod(y, 2)), a = mod(x + row * .5, 1) - .5, b = mod(y, 1) - .5; return -Math.exp(-((a / .27) ** 2 + (b / .3) ** 2) * 1.2); }, look: { hollow: 1, relief: .75, macro: .9 } }) },
  'honeycomb-knit': { count: 14, near: 4, mm: 14, view: 18, draw: pressed({ wales: 9, depth: .42, fuzz: 1.2, squareness: .8, field: (x, y) => { const s = Math.sin(TAU * y / 2), w = .25 * Math.tanh(1.7 * s) / Math.tanh(1.7), e = c => { const d = Math.abs(mod(x - c + .5, 1) - .5); return Math.exp(-((d / .15) ** 2)); }; return Math.max(e(.25 + w), e(.75 - w)) * .62; }, look: { macro: 1, relief: .85 } }) },
  pointelle: { count: 60, near: 24, step: 12, mm: 1.2, view: 4, rows: 16, draw: (size, n0, seed) => pointelle(size, n0, seed) },
  boucle: { count: 30, near: 10, mm: 6, view: 9, draw: curls({ density: 5.5, turn: 6.6, thick: .135, radius: .58, fuzz: 1.4, look: { hollow: 1.05, relief: .75 } }) },
  'quilted-jersey': { count: 8, near: 3, mm: 35, view: 48, draw: pressed({ wales: 12, depth: .3, fuzz: .1, field: (x, y) => { const a = Math.abs(Math.sin(Math.PI * (x + y))), b = Math.abs(Math.sin(Math.PI * (x - y))); return Math.min(1, (a * b) ** .42) * .72; }, look: { macro: .9, relief: .85, hollow: 1.2 } }) },
  // Woven
  'cotton-twill': { count: 80, near: 28, step: 4, mm: .5, view: 2, draw: woven({ step: 4, ratio: .8, over: twill(3, 1), warp: .54, weft: .5, depth: .24, fuzz: .25, look: { relief: .85, hollow: .9 }, extra: quiet(.08, 80, 9) }) },
  'denim-twill': { count: 80, near: 28, step: 4, mm: .55, view: 2.2, draw: woven({ step: 4, over: twill(3, 1), warp: .54, weft: .5, slub: .16, fuzz: .3, weftTone: () => .5, warpTone: i => (((i * 7919) % 17) / 17 - .5) * .28, extra: cloth => cloth.shade((u, v) => noise(u, v, 80, 11, 41) * .1 + noise(u, v, 160, 60, 43) * .12) }), reverse: woven({ step: 4, over: twill(1, 3), slub: .12, fuzz: .3, weftTone: () => .22, warpTone: () => -.35 }) },
  'washed-denim': { count: 96, near: 26, step: 4, mm: .65, view: 2.5, draw: woven({ step: 4, over: twill(3, 1), warp: .53, weft: .5, slub: .36, fuzz: .7, weftTone: () => .55, warpTone: i => (((i * 7919) % 17) / 17 - .5) * .45, extra: cloth => cloth.shade((u, v) => noise(u, v, 90, 13, 41) * .2 + Math.max(0, noise(u, v, 150, 60, 43)) * .36) }), reverse: woven({ step: 4, over: twill(1, 3), slub: .2, fuzz: .6, weftTone: () => .2, warpTone: () => -.3 }) },
  canvas: { count: 52, near: 18, mm: .9, view: 3.2, draw: woven({ step: 2, over: plain, warp: .5, weft: .5, slub: .12, wander: .05, depth: .3, fuzz: .5, extra: quiet(.12, 52, 52) }) },
  poplin: { count: 84, near: 34, mm: .3, view: 1.7, draw: woven({ step: 2, ratio: .62, over: plain, warp: .54, weft: .46, depth: .2, look: { relief: .7, hollow: .6 }, extra: quiet(.05, 84, 60) }) },
  oxford: { count: 72, near: 26, mm: .5, view: 2.1, draw: woven({ step: 4, ratio: .5, over: (e, p) => (Math.floor(e / 2) + p) % 2 === 0, warp: .52, weft: .5, weftTone: () => .24, warpTone: () => -.12, depth: .28, fuzz: .25 }) },
  linen: { count: 88, near: 20, mm: .7, view: 3, draw: woven({ step: 2, over: plain, warp: .47, weft: .47, slub: .1, wander: .05, depth: .24, fuzz: .5, warpWidth: i => .86 + ((i * 7919) % 23) / 23 * .34, weftWidth: i => .82 + ((i * 6113) % 19) / 19 * .42, warpTone: i => (((i * 7919) % 23) / 23 - .5) * .24, weftTone: i => (((i * 6113) % 19) / 19 - .5) * .3 }) },
  'herringbone-wool': { count: 64, near: 32, step: 32, mm: 1.1, view: 3.2, draw: woven({ step: 32, over: (e, p) => { const q = mod(e, 32), k = q < 16 ? q : 33 - q; return mod(k - p, 4) < 2; }, warp: .53, weft: .52, depth: .26, fuzz: 1.3, warpTone: () => -.2, weftTone: () => .26 }) },
  'wool-tweed': { count: 64, near: 18, step: 4, mm: 1.5, view: 4.6, draw: woven({ step: 4, over: twill(2, 2), warp: .52, weft: .52, slub: .3, wander: .08, fuzz: 1.8, warpTone: i => (((i * 7919) % 13) / 13 - .5) * .55, weftTone: i => (((i * 6113) % 11) / 11 - .4) * .6, extra: (cloth, n) => { const r = cloth.random, s = cloth.size; for (let i = 0; i < n * n * .05; i++) { const x = r() * s, y = r() * s, w = s / n * (.16 + r() * .26), z = s / n * .62; cloth.yarn([[x, y, z, w], [x + w * 2 * r(), y + w * r(), z, w * .7]], { tone: r() < .5 ? .8 : -.7 }); } } }) },
  'wool-melton': { count: 40, near: 16, mm: 1.5, view: 5, draw: brushed({ stitch: 0, clump: 1.5, density: 26, length: .8, spread: 3.1, look: { relief: .7, tone: .8 } }) },
  flannel: { count: 60, near: 22, step: 4, mm: .7, view: 2.6, draw: woven({ step: 4, over: twill(2, 2), depth: .16, fuzz: 3.2, look: { relief: .7, hollow: .6 }, extra: heather(.22, 60, 40) }) },
  'corduroy-fine': { count: 40, near: 12, mm: 1.6, view: 4, draw: (size, n, seed) => cord(size, n, seed, .5) },
  'corduroy-wide': { count: 20, near: 6, mm: 5, view: 9, draw: (size, n, seed) => cord(size, n, seed, .62) },
  seersucker: { count: 12, near: 4, mm: 9, view: 15, draw: (size, n, seed) => pucker(size, n, seed, true) },
  'crinkle-gauze': { count: 14, near: 5, mm: 8, view: 14, draw: (size, n, seed) => pucker(size, n, seed, false) },
  satin: { count: 90, near: 40, step: 5, mm: .3, view: 1.9, draw: woven({ step: 5, over: (e, p) => mod(e * 2 - p, 5) !== 0, warp: .6, weft: .5, depth: .1, look: { relief: .6, hollow: .4 }, extra: cloth => cloth.shade((u, v) => noise(u, v, 90, 4, 51) * .1) }) },
  // Technical
  'nylon-taslan': { count: 72, near: 28, mm: .4, view: 2.4, draw: woven({ step: 2, over: plain, slub: .22, wander: .16, depth: .2, fuzz: .5, look: { relief: .9, hollow: .75 }, warpTone: i => (((i * 7919) % 11) / 11 - .5) * .2, weftTone: i => (((i * 6113) % 13) / 13 - .5) * .16 }) },
  mesh: { count: 40, near: 12, mm: 2.2, view: 4.6, draw: (size, n, seed) => holesKnit(size, n, seed, .2, .27, 2) },
  'football-mesh': { count: 18, near: 6, mm: 5, view: 10, draw: (size, n, seed) => holesKnit(size, n, seed, .25, .3, 4) },
  'ripstop-nylon': { count: 80, near: 32, step: 16, mm: .35, view: 2.2, draw: woven({ step: 16, over: plain, depth: .2, warpWidth: i => i % 16 < 2 ? 1.5 : .98, weftWidth: i => i % 16 < 2 ? 1.5 : .98, warpTone: i => i % 16 < 2 ? .3 : 0, weftTone: i => i % 16 < 2 ? .3 : 0, look: { relief: .8, hollow: .8 } }) },
  'crinkle-nylon': { count: 14, near: 5, mm: 14, view: 22, draw: (size, n, seed) => crumple(size, n, seed) },
  'faux-suede': { count: 56, near: 20, mm: .5, view: 4, draw: brushed({ stitch: 0, clump: 1.2, density: 22, length: .35, spread: 3.1, look: { relief: .55, hollow: .7 } }) },
  'faux-leather': { count: 40, near: 17, mm: 2, view: 4.6, draw: (size, n, seed) => pebble(size, n, seed) },
};

/** Loop side of terry: short loops standing in rows, each leaning its own way. */
function loops(size, n0, seed, tall) {
  const n = even(n0), cell = size / n, cloth = new Cloth(size, seed), rows = even(n * 1.25), h = size / rows, random = cloth.random;
  knit(cloth, { wales: n, courses: rows, chart: () => -1 });
  cloth.raise(() => -cell * .3);
  for (let row = 0; row < rows; row++) for (let col = 0; col < n; col++) {
    const x = (col + (row % 2) * .5 + .5 + (random() - .5) * .35) * cell, y = (row + .5 + (random() - .5) * .3) * h, lean = (random() - .5) * .5, a = cell * (.24 + random() * .08), b = h * tall * (1 + random() * .45), points = [];
    for (let k = 0; k <= 16; k++) { const t = k / 16 * Math.PI * 1.75 - Math.PI * .37; points.push([x + Math.cos(t) * a + Math.sin(t) * lean * a, y - Math.sin(t) * b, cell * (.12 + .3 * Math.max(0, Math.sin(t))), cell * .155]); }
    cloth.yarn(points, { ply: .12, tone: (random() - .5) * .14 });
  }
  cloth.fibres(n * rows * 2.4, cell, { tone: .15, lift: cell * .04 });
  return light(cloth, size / 2, { reach: cell * .24, relief: .9, hollow: 1 });
}
/** Cut-pile cords: rounded wales of upright fibre with the woven ground showing in the channel. */
function cord(size, n, seed, width) {
  n = Math.round(n); const cell = size / n, cloth = new Cloth(size, seed), rows = Math.round(n * 7);
  weave(cloth, { ends: n * 6, picks: even(rows), over: plain, depth: .2 }); cloth.raise(() => -cell * .16);
  cloth.ground((u, v) => { const wobble = noise(u, v, n, Math.max(4, Math.round(n * .8)), 5) * .03, x = (mod(u * n + wobble, 1) - .5) / (width * .62); return Math.abs(x) < 1 ? cell * (.42 * dome(x) - .02) + noise(u, v, n * 10, n * 14, 9) * cell * .028 + noise(u, v, n * 2, n * 5, 13) * cell * .03 : -1e3; });
  cloth.fibres(n * n * 34, cell * .3, { angle: Math.PI / 2, spread: .35, tone: .28, lift: cell * .018, radius: Math.max(1, cell / 60) });
  return light(cloth, size / 2, { reach: cell * .16, relief: .8, hollow: 1.1, macro: 1, macroReach: cell * .4 });
}
/** Plain weave that puckers: in stripes for seersucker, all over for double gauze. */
function pucker(size, n, seed, striped) {
  n = even(n); const cell = size / n, cloth = new Cloth(size, seed), ends = n * 8;
  weave(cloth, { ends, picks: ends, over: plain, warp: striped ? .5 : .49, weft: striped ? .5 : .49, depth: .26, slub: .08, wander: striped ? 0 : .12, warpTone: i => striped ? (Math.floor(i / 8) % 2 ? .16 : -.1) : 0 });
  cloth.ground(() => -size / ends * .25);
  cloth.raise((u, v) => { const x = u * n, on = striped ? (Math.floor(x) % 2 ? Math.min(1, dome((mod(x, 1) - .5) * 2) * 1.1) : 0) : .85; return on * cell * (striped ? .15 * noise(u, v, n, n * 4, 3) + .07 * noise(u, v, n * 2, n * 7, 7) : .15 * noise(u, v, n * 2, Math.max(2, Math.round(n / 2)), 11) + .08 * noise(u, v, n * 4, n, 3)); });
  cloth.fibres(ends * ends * .5, size / ends * 2, { tone: .1, lift: .4 });
  return light(cloth, size / 2, { reach: size / ends * .4, relief: .95, hollow: .55, macro: 1.3, macroReach: cell * .3 });
}
function pebble(size, n, seed) {
  n = Math.round(n); const cell = size / n, cloth = new Cloth(size, seed), sites = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) sites.push([(x + .5 + (cloth.random() - .5) * .85), (y + .5 + (cloth.random() - .5) * .85), .85 + cloth.random() * .3]);
  cloth.ground((u, v) => { const X = u * n, Y = v * n, cx = Math.floor(X), cy = Math.floor(Y); let a = 9, b = 9; for (let oy = -2; oy <= 2; oy++) for (let ox = -2; ox <= 2; ox++) { const s = sites[mod(cy + oy, n) * n + mod(cx + ox, n)], dx = s[0] + Math.floor((cx + ox) / n) * n - X, dy = s[1] + Math.floor((cy + oy) / n) * n - Y, d = Math.hypot(dx, dy) * s[2]; if (d < a) { b = a; a = d; } else if (d < b) b = d; } const g = Math.min(1, (b - a) / .55); return cell * (.2 * g * (2 - g) + .012 * noise(u, v, n * 6, n * 6, 5)); });
  return light(cloth, size / 2, { reach: cell * .2, relief: .95, hollow: .9 });
}
/** Permanent creases: flat facets meeting at sharp folds that run every way across the cloth. */
function crumple(size, n, seed) {
  n = Math.round(n); const cell = size / n, cloth = new Cloth(size, seed), random = cloth.random, waves = [];
  for (let i = 0; i < 9; i++) { const a = random() * Math.PI, f = n * (i < 4 ? .55 : 1.2); waves.push([Math.round(Math.cos(a) * f), Math.round(Math.sin(a) * f), random(), i < 4 ? .3 : .14]); }
  weave(cloth, { ends: n * 14, picks: n * 14, over: plain, depth: .14, ply: 0 });
  cloth.raise((u, v) => { let h = 0; const bend = noise(u, v, n, n, 3) * .22, twist = noise(u, v, n, n, 6) * .22; waves.forEach(([a, b, p, amount], i) => { const t = mod(a * u + b * v + p + (i % 2 ? bend : twist), 1); h += Math.abs(t - .5) * 2 * amount; }); return h * cell * .5; });
  return light(cloth, size / 2, { reach: 4, relief: 1.3, hollow: .4, macro: .5, macroReach: cell * .25 });
}
/** Polar fleece: soft pilled tufts packed edge to edge. */
function pills(size, n, seed) {
  n = Math.round(n); const cell = size / n, cloth = new Cloth(size, seed), random = cloth.random; cloth.ground((u, v) => noise(u, v, n, n, 5) * cell * .1);
  for (let i = 0; i < n * n * 2.2; i++) { const x = random() * size, y = random() * size, r = cell * (.34 + random() * .3), a = random() * TAU; cloth.yarn([[x, y, random() * cell * .2, r], [x + Math.cos(a) * r * .8, y + Math.sin(a) * r * .8, random() * cell * .2, r * .8]], { ply: 0, flat: .5, tone: (random() - .5) * .08 }); }
  cloth.fibres(n * n * 42, cell * .55, { spread: 3.1, tone: .34, lift: cell * .05, radius: Math.max(1, cell / 34), curl: 1.5 });
  return light(cloth, size / 2, { reach: cell * .3, relief: .55, hollow: .85, macro: .4, macroReach: cell });
}
/** A four-over-four rope cable on a purl ground, with a single knit wale between ropes. */
function cable(size, n0, seed) {
  const n = even(n0, 12), wale = size / n, rows = even(n * 1.17, 12), cloth = new Cloth(size, seed), common = { wales: n, courses: rows, ply: .13, radius: .255, irregular: .04 };
  knit(cloth, { ...common, chart: c => mod(c, 12) === 1 ? 1 : -1, move: c => [0, 0, mod(c, 12) === 1 ? .1 : -.25] }); cloth.raise(() => -wale * .75);
  for (const [first, side] of [[7, -1], [3, 1]]) for (let panel = 0; panel < n / 12; panel++) for (let row = 0; row < rows; row++) {
    const q = i => mod(i, 12) / 12, course = size / rows;
    for (let k = 0; k < 4; k++) for (const leg of [-1, 1]) {
      // Each stitch is two legs meeting at the bottom, carried along the slope of its strand.
      const points = []; for (let step = 0; step <= 8; step++) { const t = step / 8, r = row - .62 + t * 1.75, v = q(Math.max(row - .001, Math.min(row + .999, r))) + (r < row ? 0 : 0), turn = (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, mod(row, 12) / 12 + (r - row) / 12)))) / 2, slope = Math.max(-.02, Math.min(1.02, turn)), across = (k - 1.5) / 2.3, lift = Math.sin(Math.PI * Math.min(1, Math.max(0, (mod(row, 12) + r - row) / 12)));
        points.push([(panel * 12 + first + k + .5 + side * 4 * slope + leg * (.31 - .2 * t)) * wale, r * course + course * .3, wale * (.62 * dome(across) + side * lift * .85 + .16 * Math.sin(Math.PI * t)), wale * .25]); }
      cloth.yarn(points, { ply: .12, pitch: 2.4, slant: leg * .8 });
    }
  }
  cloth.fibres(n * rows * 2, wale * 1.6, { tone: .14, lift: wale * .05 });
  return light(cloth, size / 2, { reach: wale * .32, relief: 1, hollow: 1.05, macro: .9, macroReach: wale * 2.2 });
}
function holesKnit(size, n, seed, rx, ry, stitches) {
  n = even(n); const cloth = new Cloth(size, seed), wales = n * stitches, list = [];
  knit(cloth, { wales, courses: even(wales * 1.2), radius: .26, ply: .05 });
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) list.push([(x + (y % 2) * .5 + .25) / n, (y + .5) / n, rx / n, ry / n]);
  cloth.punch(list, .22);
  return light(cloth, size / 2, { reach: size / n * .1, relief: .75, hollow: .8, holes: .55, macro: .4, macroReach: size / n * .4 });
}
function pointelle(size, n0, seed) {
  const n = even(n0, 12), cloth = new Cloth(size, seed), courses = even(n * 1.3, 16), list = [];
  knit(cloth, { wales: n, courses, radius: .25, move: (c, r) => { const p = mod(c, 12), q = mod(r, 16), d = Math.abs(p - 5.5), hit = q < 7 && Math.abs(d - (q * .8 + .5)) < 1; return [hit ? (p < 5.5 ? -.12 : .12) : 0, 0, 0]; } });
  for (let row = 0; row < courses / 16; row++) for (let col = 0; col < n / 12; col++) for (let k = 0; k < 4; k++) for (const side of k ? [-1, 1] : [0]) list.push([(col * 12 + 6 + side * k * 1.45 + (row % 2) * 6) / n, (row * 16 + 3 + k * 2.6) / courses, .56 / n, .78 / courses]);
  cloth.punch(list, .35); cloth.fibres(n * courses, size / n * 1.4, { tone: .12, lift: .6 });
  return light(cloth, size / 2, { reach: size / n * .3, relief: 1, holes: .5 });
}
