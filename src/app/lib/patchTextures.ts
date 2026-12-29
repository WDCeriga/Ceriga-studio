/**
 * Patch surfaces, drawn in code as height maps and lit from the top left.
 * A tile holds only light and shade (black or white with strength in alpha), so any colour can sit underneath.
 */
type Surface = { size: number; units: number; light: number; depth: number; draw: (height: Float32Array, size: number, random: () => number) => void };
export type PatchTexture = keyof typeof SURFACES;

const seeded = (seed: number) => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const wrap = (value: number, size: number) => ((value % size) + size) % size;
const dome = (value: number) => Math.sqrt(Math.max(0, 1 - value * value));

/** Smooth noise that repeats every `cells` steps. */
function noise(random: () => number, cells: number, down = cells) {
  const grid = Float32Array.from({ length: cells * down }, () => random() * 2 - 1);
  return (u: number, v: number) => {
    const x = u * cells, y = v * down, ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const at = (cx: number, cy: number) => grid[wrap(cy, down) * cells + wrap(cx, cells)];
    return (at(ix, iy) * (1 - sx) + at(ix + 1, iy) * sx) * (1 - sy) + (at(ix, iy + 1) * (1 - sx) + at(ix + 1, iy + 1) * sx) * sy;
  };
}

/** Yarns crossing over and under. `over` says whether the upright yarn is on top at a crossing. */
const weave = (columns: number, rows: number, over: (column: number, row: number) => boolean, uneven = .12) => (height: Float32Array, size: number, random: () => number) => {
  const warp = Array.from({ length: columns }, () => 1 + (random() - .5) * uneven * 2), weft = Array.from({ length: rows }, () => 1 + (random() - .5) * uneven * 2), slub = noise(random, 9);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size * columns, v = y / size * rows, column = Math.floor(u), row = Math.floor(v), a = u - column - .5, b = v - row - .5, up = over(column, row);
    const upright = dome(a * 2.04) * warp[column], across = dome(b * 2.04) * weft[row];
    height[y * size + x] = (up ? upright * (.72 + .28 * dome(b * 1.7)) : across * (.72 + .28 * dome(a * 1.7)) * .94) + slub(x / size, y / size) * uneven * .5;
  }
};

/** Long parallel threads; `stitch` cuts them into staggered stitches as a fill does, 0 leaves satin. */
const threads = (rows: number, stitch: number, twist = 0) => (height: Float32Array, size: number, random: () => number) => {
  const lift = Array.from({ length: rows }, () => .82 + random() * .3), start = Array.from({ length: rows }, (_, row) => row * .382 % 1 + random() * .08), waver = noise(random, 6, 12);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const v = y / size * rows + waver(x / size, y / size) * .16, row = wrap(Math.floor(v), rows), b = v - Math.floor(v) - .5;
    let h = dome(b * 2.05) * lift[row];
    if (stitch) { const along = wrap(x / size * stitch + start[row], 1), end = Math.min(along, 1 - along) * size / stitch; h *= .45 + .55 * Math.min(1, end / (size / rows * .62)); }
    if (twist) h *= 1 + .2 * Math.sin((x / size * twist + b * 1.1) * Math.PI * 2);
    height[y * size + x] = h;
  }
};

/** Rounded marks laid over one another: loops, fibres, sequins. */
function stamp(height: Float32Array, size: number, cx: number, cy: number, reach: number, profile: (dx: number, dy: number) => number) {
  for (let y = Math.floor(cy - reach); y <= cy + reach; y++) for (let x = Math.floor(cx - reach); x <= cx + reach; x++) {
    const h = profile(x - cx, y - cy); if (h <= 0) continue;
    const at = wrap(y, size) * size + wrap(x, size); if (h > height[at]) height[at] = h;
  }
}

/** Cells split by creases, for grain leather. */
const pebbles = (cells: number, crease: number, fine: number) => (height: Float32Array, size: number, random: () => number) => {
  const sites = Array.from({ length: cells * cells }, () => [random() * .86 + .07, random() * .86 + .07, .8 + random() * .4]), grit = noise(random, Math.min(size / 2, 90)), drift = noise(random, 5);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const bend = drift(x / size, y / size) * .3, u = x / size * cells + bend, v = y / size * cells + bend, cu = Math.floor(u), cv = Math.floor(v); let near = 9, next = 9, tall = 1;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const site = sites[wrap(cv + j, cells) * cells + wrap(cu + i, cells)], d = Math.hypot(cu + i + site[0] - u, cv + j + site[1] - v);
      if (d < near) { next = near; near = d; tall = site[2]; } else if (d < next) next = d;
    }
    height[y * size + x] = Math.min(1, (next - near) / crease) ** .7 * tall + grit(x / size, y / size) * fine;
  }
};

const SURFACES = {
  /** A stitched ground: short staggered stitches. */
  embroidered: { size: 192, units: 46, light: 1.5, depth: .5, draw: threads(34, 5) },
  /** Satin stitch for lettering and motifs. */
  satinStitch: { size: 128, units: 24, light: 1.7, depth: .5, draw: threads(20, 0) },
  bullion: { size: 192, units: 34, light: 2.6, depth: .9, draw: threads(16, 0, 30) },
  woven: { size: 160, units: 28, light: .8, depth: .34, draw: weave(20, 40, (column, row) => (column + row) % 2 === 0, .06) },
  printed: { size: 160, units: 34, light: .5, depth: .22, draw: weave(26, 26, (column, row) => (column + row) % 2 === 0, .12) },
  twill: { size: 192, units: 46, light: 1.2, depth: .5, draw: (height, size, random) => {
    // Diagonal cords, each nicked where a yarn dives under.
    const cords = 11, drift = noise(random, 12);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const u = x / size, v = y / size, t = wrap((u + v) * cords, 1) - .5, along = wrap((u - v) * cords * 1.5 + Math.floor((u + v) * cords) * .5, 1) - .5; height[y * size + x] = dome(t * 2.05) * (.7 + .3 * dome(along * 2)) + drift(u, v) * .12; }
  } },
  canvas: { size: 192, units: 46, light: 1.5, depth: .62, draw: weave(18, 18, (column, row) => (column + row) % 2 === 0, .24) },
  denim: { size: 192, units: 44, light: 1.1, depth: .55, draw: (height, size, random) => {
    weave(28, 28, (column, row) => (column - row + 28) % 3 > 0, .2)(height, size, random);
    // Pale weft showing between the dyed yarns, and the uneven yarn that streaks denim.
    const streak = noise(random, 64, 5);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const column = Math.floor(x / size * 28), row = Math.floor(y / size * 28); height[y * size + x] += ((column - row + 28) % 3 === 0 ? .5 : 0) + streak(x / size, y / size) * .24; }
  } },
  satin: { size: 128, units: 40, light: .35, depth: .16, draw: threads(44, 3) },
  felt: { size: 192, units: 60, light: .95, depth: .4, draw: (height, size, random) => {
    const cloud = noise(random, 11), grit = noise(random, 70);
    for (let i = 0; i < 1500; i++) { const angle = random() * Math.PI, bend = (random() - .5) * 1.6, x = random() * size, y = random() * size, length = 8 + random() * 14, lift = .4 + random() * .6;
      for (let t = 0; t < length; t += .8) { const turn = angle + bend * t / length, at = wrap(Math.round(y + Math.sin(turn) * t), size) * size + wrap(Math.round(x + Math.cos(turn) * t), size); height[at] = Math.max(height[at], lift); } }
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) height[y * size + x] = height[y * size + x] * .6 + cloud(x / size, y / size) * .2 + grit(x / size, y / size) * .3;
  } },
  velvet: { size: 160, units: 44, light: .55, depth: .3, draw: (height, size, random) => {
    const pile = noise(random, 80), nap = noise(random, 7, 5);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) height[y * size + x] = pile(x / size, y / size) * .6 + nap(x / size, y / size) * .28;
  } },
  chenille: { size: 224, units: 58, light: 1.5, depth: .9, draw: (height, size, random) => {
    // Moss stitch: small coiled loops packed in loose rows.
    const across = 15, step = size / across, yarn = step * .2;
    for (let pass = 0; pass < 2; pass++) for (let row = 0; row < across; row++) for (let column = 0; column < across; column++) {
      const cx = (column + .5 * (row % 2) + pass * .5 + (random() - .5) * .5) * step, cy = (row + pass * .5 + (random() - .5) * .5) * step, radius = step * (.36 + random() * .12), lift = .62 + pass * .16 + random() * .22, squash = .75 + random() * .3, turn = random() * Math.PI, gap = random() * 6.28;
      stamp(height, size, cx, cy, radius + yarn * 1.4, (dx, dy) => { const x = dx * Math.cos(turn) + dy * Math.sin(turn), y = (dy * Math.cos(turn) - dx * Math.sin(turn)) / squash, r = Math.hypot(x, y), angle = Math.atan2(y, x);
        return dome((r - radius) / yarn) * lift * (.8 + .2 * Math.cos(angle - gap)) + dome((r - radius) / yarn) * .05 * Math.sin(angle * 14); });
    }
  } },
  leather: { size: 224, units: 74, light: 1.05, depth: .45, draw: pebbles(34, .36, .08) },
  fauxLeather: { size: 192, units: 50, light: .7, depth: .3, draw: pebbles(30, .55, .03) },
  suede: { size: 192, units: 70, light: .5, depth: .36, draw: (height, size, random) => {
    const nap = noise(random, 90, 60), patch = noise(random, 6), mid = noise(random, 24, 14);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) height[y * size + x] = nap(x / size, y / size) * .5 + patch(x / size, y / size) * .3 + mid(x / size, y / size) * .3;
  } },
  rubber: { size: 128, units: 60, light: .3, depth: .1, draw: (height, size, random) => { const grit = noise(random, 60); for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) height[y * size + x] = grit(x / size, y / size) * .5; } },
  brushed: { size: 192, units: 90, light: .8, depth: .3, draw: (height, size, random) => { const fine = noise(random, 4, 96), mid = noise(random, 3, 40); for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) height[y * size + x] = fine(x / size, y / size) * .7 + mid(x / size, y / size) * .5; } },
  tarnish: { size: 192, units: 150, light: .3, depth: .9, draw: (height, size, random) => { const big = noise(random, 4), mid = noise(random, 11), fine = noise(random, 90); for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) height[y * size + x] = big(x / size, y / size) * .5 + mid(x / size, y / size) * .35 + fine(x / size, y / size) * .18; } },
  reflective: { size: 128, units: 26, light: .7, depth: .35, draw: (height, size) => {
    for (let row = 0; row < 12; row++) for (let column = 0; column < 12; column++) stamp(height, size, (column + (row % 2) / 2) * size / 12, row * size / 12, size / 23, (dx, dy) => dome(Math.hypot(dx, dy) / (size / 23)));
  } },
  glitter: { size: 192, units: 44, light: 0, depth: 1, draw: (height, size, random) => {
    for (let i = 0; i < 2100; i++) { const x = random() * size, y = random() * size, reach = 1 + random() * 1.6, shine = random() < .22 ? .75 + random() * .25 : -.1 - random() * .35;
      for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) if (Math.hypot(j, k) <= reach) height[wrap(Math.round(y + j), size) * size + wrap(Math.round(x + k), size)] = shine; }
  } },
  scuffs: { size: 256, units: 150, light: 0, depth: 1, draw: (height, size, random) => {
    const big = noise(random, 5), mid = noise(random, 19), fine = noise(random, 116);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const u = x / size, v = y / size; height[y * size + x] = Math.min(.85, Math.max(0, big(u, v) * .5 + mid(u, v) * .3 + fine(u, v) * .85 - .34) * 2.4); }
    for (let i = 0; i < 30; i++) { const x = random() * size, y = random() * size, angle = random() * Math.PI, length = 10 + random() * 40; for (let t = 0; t < length; t += .5) height[wrap(Math.round(y + Math.sin(angle) * t), size) * size + wrap(Math.round(x + Math.cos(angle) * t), size)] = .5; }
  } },
  /** Card and paper stock: soft mottling with a few stray fibres. */
  paper: { size: 224, units: 60, light: .32, depth: .16, draw: (height, size, random) => {
    const cloud = noise(random, 26), mid = noise(random, 60), grit = noise(random, 112);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) height[y * size + x] = cloud(x / size, y / size) * .35 + mid(x / size, y / size) * .4 + grit(x / size, y / size) * .4;
  } },
  kraft: { size: 256, units: 60, light: 0, depth: 1, draw: (height, size, random) => {
    const cloud = noise(random, 9), grit = noise(random, 120), ribs = noise(random, 3, 70);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) height[y * size + x] = cloud(x / size, y / size) * .03 + grit(x / size, y / size) * .13 + ribs(x / size, y / size) * .035;
    for (let i = 0; i < 260; i++) { const angle = random() * Math.PI, bend = (random() - .5) * 2, x = random() * size, y = random() * size, length = 3 + random() * 11, tone = random() < .6 ? -.12 - random() * .16 : .16;
      for (let t = 0; t < length; t += .8) { const turn = angle + bend * t / length; height[wrap(Math.round(y + Math.sin(turn) * t), size) * size + wrap(Math.round(x + Math.cos(turn) * t), size)] = tone; } }
  } },
} satisfies Record<string, Surface>;

/** Sequins and stones are lit piece by piece: each one faces its own way. */
function sequins(size: number, random: () => number) {
  const shade = new Float32Array(size * size), across = 7, rows = 14, step = size / across, down = size / rows, radius = step * .56;
  const faces = Array.from({ length: across * rows }, () => ({ tilt: random() * 6.28, bright: random() }));
  // Each row hangs over the one below it, so rows are laid from the bottom up.
  for (let row = rows; row >= -1; row--) for (let column = -1; column <= across; column++) {
    const cx = (column + (wrap(row, 2) ? .5 : 0)) * step, cy = row * down, face = faces[wrap(row, rows) * across + wrap(column, across)];
    for (let y = Math.floor(cy - radius); y <= cy + radius; y++) for (let x = Math.floor(cx - radius); x <= cx + radius; x++) {
      const dx = (x - cx) / radius, dy = (y - cy) / radius, r = Math.hypot(dx, dy); if (r > 1 || x < 0 || y < 0 || x >= size || y >= size) continue;
      const glint = Math.max(0, Math.cos((Math.atan2(dy, dx) - face.tilt))) ** 6 * Math.min(1, r * 1.6);
      shade[y * size + x] = Math.hypot(dx, dy + .5) < .12 ? -.7 : r > .9 ? (dy > 0 ? -.55 : .25) : face.bright * .55 - .3 + glint * .85 * (face.bright > .3 ? 1 : .35) + dy * .12;
    }
  }
  return shade;
}
function stones(size: number) {
  const shade = new Float32Array(size * size).fill(-.5), across = 7, step = size / across, rows = 8, down = size / rows, radius = step * .5;
  for (let row = -1; row <= rows; row++) for (let column = -1; column <= across; column++) {
    const cx = (column + (wrap(row, 2) ? .5 : 0)) * step, cy = row * down, seed = seeded(wrap(row, rows) * 61 + wrap(column, across) + 3), turn = seed() * 6.28;
    const facets = Array.from({ length: 24 }, () => seed());
    for (let y = Math.floor(cy - radius); y <= cy + radius; y++) for (let x = Math.floor(cx - radius); x <= cx + radius; x++) {
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      const dx = (x - cx) / radius, dy = (y - cy) / radius, r = Math.hypot(dx, dy); if (r > 1) continue;
      const angle = wrap(Math.atan2(dy, dx) + turn, Math.PI * 2) / (Math.PI * 2), sector = Math.floor(angle * 8), half = Math.floor(angle * 16);
      const facing = -(dx * .6 + dy * .8);
      shade[y * size + x] = r > .94 ? -.55 : r < .42 ? .35 + facing * .5 : r < .68 ? facets[sector] * 1.1 - .3 + facing * .35 : facets[8 + half] * .9 - .45 + facing * .4;
    }
  }
  return shade;
}

const units = { ...Object.fromEntries(Object.entries(SURFACES).map(([name, surface]) => [name, surface.units])), sequin: 56, rhinestone: 44 } as Record<string, number>;
const cache = new Map<string, string>();

/** The tile as a picture, with how many patch units it covers. Made on first use, then kept. */
export function patchTexture(name: PatchTexture | 'sequin' | 'rhinestone'): { href: string; units: number } {
  const kept = cache.get(name); if (kept) return { href: kept, units: units[name] };
  const random = seeded(Array.from(name).reduce((sum, letter) => sum * 31 + letter.charCodeAt(0) | 0, 7));
  let shade: Float32Array, size: number;
  if (name === 'sequin' || name === 'rhinestone') { size = 252; shade = name === 'sequin' ? sequins(size, random) : stones(size); }
  else {
    const surface: Surface = SURFACES[name]; size = surface.size;
    const height = new Float32Array(size * size); surface.draw(height, size, random);
    if (!surface.light) shade = height;
    else {
      const mean = height.reduce((sum, value) => sum + value, 0) / height.length; shade = new Float32Array(size * size);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const at = (dx: number, dy: number) => height[wrap(y + dy, size) * size + wrap(x + dx, size)];
        const slope = (at(1, 0) - at(-1, 0)) * .55 + (at(0, 1) - at(0, -1)) * .85;
        shade[y * size + x] = Math.tanh(slope * surface.light * .55 + (height[y * size + x] - mean) * surface.depth);
      }
    }
  }
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
  const context = canvas.getContext('2d')!, image = context.createImageData(size, size);
  for (let i = 0; i < shade.length; i++) {
    const value = Math.max(-1, Math.min(1, shade[i])), tone = value > 0 ? 255 : 0;
    image.data[i * 4] = image.data[i * 4 + 1] = image.data[i * 4 + 2] = tone;
    image.data[i * 4 + 3] = Math.round(Math.abs(value) * (value > 0 ? 24 : 26)) * 8; // Few steps keep the picture small.
  }
  context.putImageData(image, 0, 0);
  const href = canvas.toDataURL('image/png'); cache.set(name, href);
  return { href, units: units[name] };
}
