/** Seeded, repeatable surfaces shared by canvas backgrounds and texture layers: grain, paper, folds, creases and wear. */
export const SURFACE_STYLES = [
  { id: 'grain', label: 'Fine grain' }, { id: 'paper', label: 'Paper' }, { id: 'folds', label: 'Folded paper' },
  { id: 'crumpled', label: 'Crumpled' }, { id: 'worn', label: 'Worn print' }, { id: 'dust', label: 'Dust' }, { id: 'photocopy', label: 'Photocopy' },
] as const;
export type SurfaceStyle = typeof SURFACE_STYLES[number]['id'];

export const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
export const smooth = (low: number, high: number, value: number) => { const t = clamp((value - low) / (high - low || 1e-6), 0, 1); return t * t * (3 - 2 * t); };

/** One seed, one set of numbers: the same background comes back every time it is drawn, at any size. */
export function noiseField(seed: number) {
  const table = new Float32Array(65536);
  let state = (Math.imul(seed + 1, 2654435761) ^ 0x9e3779b9) >>> 0;
  for (let i = 0; i < table.length; i++) { state ^= state << 13; state >>>= 0; state ^= state >>> 17; state ^= state << 5; state >>>= 0; table[i] = state / 4294967296; }
  const at = (x: number, y: number) => table[((y & 255) << 8) | (x & 255)];
  const value = (x: number, y: number) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const top = at(ix, iy) * (1 - sx) + at(ix + 1, iy) * sx, low = at(ix, iy + 1) * (1 - sx) + at(ix + 1, iy + 1) * sx;
    return top * (1 - sy) + low * sy;
  };
  /** Layered noise, about 0–1 with most of it near .5. */
  const cloud = (x: number, y: number, octaves = 4) => { let sum = 0, size = .5, total = 0; for (let i = 0; i < octaves; i++) { sum += value(x + i * 37.7, y + i * 91.3) * size; total += size; x = x * 2.03 + 11.1; y = y * 2.03 + 5.7; size *= .5; } return sum / total; };
  return { at, value, cloud, pick: (index: number) => table[(index * 7919 + 13) & 65535] };
}

/** Slow-changing noise is worked out on a coarse grid and read between its points: several times quicker, and it looks the same. */
export function coarse(width: number, height: number, step: number, make: (column: number, row: number) => number) {
  const cell = Math.max(1, step), columns = Math.ceil(width / cell) + 2, rows = Math.ceil(height / cell) + 2, grid = new Float32Array(columns * rows);
  for (let y = 0, at = 0; y < rows; y++) for (let x = 0; x < columns; x++, at++) grid[at] = make(x * cell, y * cell);
  return (column: number, row: number) => { const x = column / cell, y = row / cell, ix = x | 0, iy = y | 0, fx = x - ix, fy = y - iy, at = iy * columns + ix; return (grid[at] * (1 - fx) + grid[at + 1] * fx) * (1 - fy) + (grid[at + columns] * (1 - fx) + grid[at + columns + 1] * fx) * fy; };
}

/** Flat facets meeting at straight, sharp edges, as paper does after being screwed up and flattened. `edge` is the true distance to the nearest fold. */
export function facets(noise: ReturnType<typeof noiseField>, x: number, y: number) {
  const ix = Math.floor(x), iy = Math.floor(y); let near = 9, nx = 0, ny = 0, cell = 0, edge = 9, other = 0;
  for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
    const cx = ix + ox, cy = iy + oy, dx = cx + noise.at(cx, cy) - x, dy = cy + noise.at(cx + 71, cy + 29) - y, distance = dx * dx + dy * dy;
    if (distance < near) { near = distance; nx = dx; ny = dy; cell = cy * 4096 + cx; }
  }
  const mx = ((cell % 4096) + 4096) % 4096, my = Math.floor(cell / 4096);
  for (let oy = -2; oy <= 2; oy++) for (let ox = -2; ox <= 2; ox++) {
    const cx = ix + ox, cy = iy + oy; if (cy * 4096 + cx === cell) continue;
    const dx = cx + noise.at(cx, cy) - x, dy = cy + noise.at(cx + 71, cy + 29) - y, gx = dx - nx, gy = dy - ny, distance = ((nx + dx) * gx + (ny + dy) * gy) / 2 / Math.sqrt(gx * gx + gy * gy);
    if (distance < edge) { edge = distance; other = noise.at(cx + 40, cy + 11); }
  }
  const angle = noise.at(mx + 13, my + 5) * 6.283;
  return { edge, mine: noise.at(mx + 40, my + 11), other, tilt: Math.sin(angle) * .34 + (Math.cos(angle) * nx + Math.sin(angle) * ny) * .42 };
}

/**
 * Light and dark of a surface for every pixel: below 0 darkens, above 0 lightens (paper showing through).
 * Distances follow the artboard, not the pixels, so a preview and the full drawing match.
 */
export function surfaceShade(width: number, height: number, style: SurfaceStyle, scale: number, seed: number, amount = .6): Float32Array {
  const shade = new Float32Array(width * height), noise = noiseField(seed), unit = 1000 / Math.max(width, height), size = clamp(scale, .5, 8), slow = (distance: number, make: (px: number, py: number) => number) => coarse(width, height, distance / unit, (column, row) => make(column * unit, row * unit));
  if (style === 'grain' || style === 'photocopy') {
    const density = slow(14, (px, py) => .55 + noise.cloud(px / 190, py / 190, 3) * .9), drag = slow(4, (px, py) => noise.cloud(px / 30, py / 240, 2) - .2), dirt = slow(8, (px, py) => noise.value(px / 60, py / 60 + 20));
    for (let y = 0, at = 0; y < height; y++) for (let x = 0; x < width; x++, at++) {
      const px = x * unit, py = y * unit;
      // Clumps of two sizes, stronger in some places than others: film and ink never grain evenly.
      const fine = noise.value(px / size * .95 + 3, py / size * .95) - .5, clump = noise.value(px / size * .37, py / size * .37 + 9) - .5, uneven = density(x, y);
      let value = (fine * 1.15 + clump * .75) * uneven * .62;
      if (style === 'photocopy') {
        const streak = smooth(.7, .95, noise.value(px / 5 + 40, py / 900)) * drag(x, y), speck = noise.value(px / 2.3 + 90, py / 2.3) * dirt(x, y);
        value = value * .9 - streak * .5 - smooth(.6, .68, speck) * .85 + (noise.value(7, py / 26) - .5) * .12;
      }
      shade[at] = value;
    }
    return shade;
  }
  // Creases sit where a folded poster has them, a little off the exact thirds and halves.
  const across = [.5 + (noise.pick(1) - .5) * .07], down = [.33 + (noise.pick(2) - .5) * .06, .67 + (noise.pick(3) - .5) * .06];
  /** Everything along one crease changes only along its length, so it is worked out once per line. */
  const creaseLine = (length: number, id: number) => {
    const wander = new Float32Array(length), ragged = new Float32Array(length), torn = new Float32Array(length), side = noise.pick(id + 20) > .5 ? 1 : -1;
    for (let i = 0; i < length; i++) { const along = i * unit; wander[i] = (noise.cloud(along / 55, id * 9.3, 3) - .5) * 5; ragged[i] = (noise.value(along / 3, id) - .5) * 2.6; torn[i] = smooth(.34, .62, noise.cloud(along / 24, id * 5 + 2, 3)); }
    return (distance: number, at: number) => {
      if (Math.abs(distance) > 120) return 0;
      const d = distance + wander[at], far = Math.abs(d);
      return Math.exp(-far / 26) * side * (d < 0 ? -.2 : .13) - Math.exp(-far / 3) * .12 + smooth(2.4, .3, Math.abs(d + ragged[at])) * torn[at] * .85;
    };
  };
  const folds = style === 'folds' ? { across: across.map((line, i) => ({ line: line * width, draw: creaseLine(height, i + 1) })), down: down.map((line, i) => ({ line: line * height, draw: creaseLine(width, i + 5) })) } : null;
  const group = slow(10, (px, py) => noise.cloud(px / 120, py / 120, 3)), broad = slow(5, (px, py) => noise.cloud(px / (150 * size) + 4, py / (150 * size), 5)), rubbed = slow(6, (px, py) => smooth(.5, .66, noise.cloud(px / 60, py / 60 + 8, 2)));
  const mottled = slow(4, (px, py) => noise.cloud(px / (85 * size), py / (85 * size), 4) - .5), gap = .72 - clamp(amount, 0, 1) * .2;
  // Creases on creased paper: big folds, smaller ones inside them, and a few that only show as a line.
  const screwed = style === 'crumpled' ? slow(1.7, (px, py) => {
    const bend = (noise.cloud(px / 70, py / 70, 2) - .5) * 16, large = facets(noise, (px * .9 + py * .25 + bend) / (210 * size), (py * .8 - px * .3) / (150 * size)), small = facets(noise, (px + bend) / (74 * size) + 40, (py - px * .35) / (58 * size));
    const ridge = noise.value(px / 26, py / 26 + 3);
    return large.tilt * .42 + small.tilt * .24 + smooth(.03, 0, large.edge) * (ridge - .3) * .42 - smooth(.1, .03, large.edge) * .07 + smooth(.045, 0, small.edge) * (ridge - .55) * .22;
  }) : null;
  for (let y = 0, at = 0; y < height; y++) for (let x = 0; x < width; x++, at++) {
    const px = x * unit, py = y * unit; let value = 0;
    if (style === 'dust') {
      const speck = noise.value(px / (1.7 * size) + 60, py / (1.7 * size)), many = group(x, y);
      value = smooth(.935 - many * .07, .985, speck) * .9 - smooth(.95 - many * .06, .99, noise.value(px / (2.1 * size), py / (2.1 * size) + 80)) * .6;
    } else if (style === 'worn') {
      const chip = noise.cloud(px / (7 * size), py / (7 * size) + 30, 3), fibre = noise.value(px / 1.3, py / 1.3);
      const gone = smooth(gap, gap + .035, broad(x, y) * .62 + chip * .4 + (fibre - .5) * .1), scratch = smooth(.988, 1, 1 - Math.abs(noise.value(px / 210 + py / 900, py / 34 + 60) - .5) * 7) * rubbed(x, y);
      value = Math.max(gone * .95, scratch * .75) - (1 - gone) * (.1 - (fibre - .5) * .14);
    } else {
      // Paper: soft mottling, short fibres and a little tooth.
      const mottle = mottled(x, y), tooth = noise.value(px / 1.6 / Math.sqrt(size), py / 1.6 / Math.sqrt(size)) - .5, fibre = noise.value(px / 9 + py / 3.2, py / 1.5 - px / 5) - .5;
      value = mottle * .42 + tooth * .2 + fibre * .1 - .03;
      if (folds) { for (const fold of folds.across) value += fold.draw((x - fold.line) * unit, y); for (const fold of folds.down) value += fold.draw((y - fold.line) * unit, x); }
      if (screwed) value = value * .6 + screwed(x, y);
    }
    shade[at] = value;
  }
  return shade;
}

/** Smallest picture the browser can write. Safari cannot write WebP, so opaque pictures fall back to JPEG there. */
export function writePicture(canvas: HTMLCanvasElement, opaque: boolean) {
  const webp = canvas.toDataURL('image/webp', opaque ? .86 : .82);
  return webp.startsWith('data:image/webp') ? webp : opaque ? canvas.toDataURL('image/jpeg', .88) : canvas.toDataURL('image/png');
}
