import type { Spec } from './patternsPro';
import type { PatternPrimitive } from './generatedPatterns';
import { dyed } from './patternsTextile';
import { DRAWN_SHAPES } from '../components/builder/artwork-engine/geometry/shapes/drawn';
import { TAU, blobPath, circlePath, clamp, f, fbm, isoPath, latticeHash, mod, periodic, sampleField, shape, smoothLoop, stretched, voronoi } from './patternTools';

/**
 * Streetwear prints, florals, and redrawn animal, camo and wash patterns.
 * Tossed prints use the same drawings as the shape library. `cm` is the true width of one repeat on a tee.
 */
type Opt = Spec['options'][number];
type Tile = { kind: string; size: number; out: PatternPrimitive[]; put(d: string, fill: number, x: number, y: number, reach: number, rotate?: number, scale?: number, extra?: Partial<Extract<PatternPrimitive, { tag: 'path' }>>): void; random: () => number; seed: number; n(key: string): number; p(key: string): number; colors: string[]; style: string };
const opt = (key: string, label: string, value: number, min = 0, max = 100, suffix = '%'): Opt => ({ key, label, min, max, value, suffix });
const spec = (id: string, label: string, category: string, cm: number, inks: Record<string, string>, options: Opt[], extra: Partial<Spec> = {}): Spec =>
  ({ id, label, category, colors: Object.keys(inks), palette: Object.values(inks), background: 0, span: 1, count: Math.max(1, Math.round(58 / cm)), options, ...extra });
const STREET = 'Streetwear', FLORAL = 'Floral', ANIMAL = 'Animal', CAMO = 'Camo', CHECKS = 'Checks & weaves', DYE = 'Dye & texture';

const LAYOUT: Spec['choices'] = [{ key: 'style', label: 'Layout', value: 'toss', options: [{ value: 'toss', label: 'Tossed' }, { value: 'drop', label: 'Half drop' }, { value: 'grid', label: 'Straight rows' }] }];
const tossOptions = (size: number, across: number, turn: number, mix: number) => [opt('size', 'Motif size', size, 25, 95), opt('across', 'Motifs across', across, 2, 8, ''), opt('turn', 'Turn', turn), opt('mix', 'Mix of sizes', mix)];
/** What each tossed print is made of: a shape-library drawing and the ink it lands in. */
const TOSS: Record<string, { motifs: [id: string, ink: number][]; filler?: [id: string, ink: number] }> = {
  'street-stars': { motifs: [['star-nautical', 1], ['star-rounded', 1], ['star-rounded', 2]], filler: ['sparkles', 1] },
  'street-hearts': { motifs: [['heart-classic', 1], ['heart-classic', 2], ['heart-classic', 1], ['heart-broken', 1]] },
  'street-lucky': { motifs: [['eight-ball', 1], ['cherries', 2], ['dice', 1], ['flame', 3], ['clover', 1], ['bolt', 3]], filler: ['star-rounded', 1] },
  'street-cherry': { motifs: [['cherries', 1]], filler: ['heart-classic', 2] },
  'street-butterfly': { motifs: [['butterfly', 1], ['butterfly', 2]] },
  'street-skull': { motifs: [['skull', 1], ['gothic-cross', 2]] },
  'street-bolt': { motifs: [['bolt', 1], ['bolt', 2]] },
  'street-smiley': { motifs: [['smiley', 1], ['flower', 2]] },
  'street-tribal': { motifs: [['tribal', 1]] },
  'street-cross': { motifs: [['gothic-cross', 1]] },
  'studio-kit': { motifs: [['scissors', 1], ['thread-spool', 2], ['button-round', 1], ['needle-thread', 1], ['hanger', 1], ['zip-pull', 2]] },
};

export const STREET_SPECS: Spec[] = [
  spec('street-stars', 'Star toss', STREET, 24, { Ground: '#17181B', Star: '#EFE8D8', 'Second star': '#B8322C' }, tossOptions(60, 4, 35, 45), { choices: LAYOUT }),
  spec('street-hearts', 'Heart toss', STREET, 24, { Ground: '#F1EADC', Heart: '#B3262B', 'Second heart': '#1D1D20' }, tossOptions(56, 4, 30, 40), { choices: LAYOUT }),
  spec('street-lucky', 'Lucky mix', STREET, 30, { Ground: '#1A1B1E', 'Colour 1': '#F0E9DA', 'Colour 2': '#C8332E', 'Colour 3': '#E3A02C' }, tossOptions(66, 4, 30, 15), { choices: LAYOUT }),
  spec('street-flames', 'Flame layers', STREET, 26, { Ground: '#17171A', 'Outer flame': '#C5341F', 'Inner flame': '#EFA62B' }, [opt('tongues', 'Flames across', 4, 2, 8, ''), opt('rows', 'Layers', 3, 1, 5, ''), opt('height', 'Flame height', 60, 20, 100), opt('curl', 'Curl', 55)]),
  spec('street-barbed', 'Barbed wire rows', STREET, 24, { Ground: '#E9E4D8', Wire: '#1E1F22' }, [opt('rows', 'Rows', 3, 1, 8, ''), opt('barbs', 'Barbs', 4, 2, 8, ''), opt('size', 'Barb size', 55, 20, 100), opt('weight', 'Wire weight', 45, 15, 100)], { fixed: true, choices: [{ key: 'style', label: 'Layout', value: 'rows', options: [{ value: 'rows', label: 'Rows' }, { value: 'cross', label: 'Crossed' }] }] }),
  spec('street-chain', 'Chain rows', STREET, 18, { Ground: '#1B1C20', Chain: '#C9CBCB' }, [opt('rows', 'Rows', 4, 1, 10, ''), opt('links', 'Links', 4, 2, 10, ''), opt('weight', 'Link weight', 50, 20, 100)], { fixed: true }),
  spec('street-skull', 'Skulls & crosses', STREET, 24, { Ground: '#1B1B1E', Skull: '#EAE3D3', Cross: '#8D8A83' }, tossOptions(64, 4, 12, 20), { choices: LAYOUT }),
  spec('street-cross', 'Gothic cross', STREET, 20, { Ground: '#EDE7DA', Cross: '#1C1C1F' }, tossOptions(72, 4, 0, 0), { fixed: true, choices: [{ ...LAYOUT[0], value: 'drop', options: LAYOUT[0].options.slice(1) }] }),
  spec('street-tribal', 'Tribal repeat', STREET, 28, { Ground: '#D9D3C6', Tribal: '#1B1B1D' }, tossOptions(84, 2, 0, 0), { fixed: true, choices: [{ ...LAYOUT[0], value: 'drop', options: LAYOUT[0].options.slice(1) }] }),
  spec('street-bolt', 'Lightning toss', STREET, 24, { Ground: '#23314F', Bolt: '#F2E9D3', 'Second bolt': '#E2A32B' }, tossOptions(62, 4, 25, 35), { choices: LAYOUT }),
  spec('street-cherry', 'Cherry toss', STREET, 22, { Ground: '#F3ECDD', Cherry: '#A8212B', Heart: '#2F4A3A' }, tossOptions(62, 4, 25, 15), { choices: LAYOUT }),
  spec('street-butterfly', 'Butterfly toss', STREET, 26, { Ground: '#E4E1E6', Butterfly: '#26242B', 'Second butterfly': '#7E6C9C' }, tossOptions(66, 4, 60, 45), { choices: LAYOUT }),
  spec('street-smiley', 'Smiley & flower', STREET, 24, { Ground: '#EFE7D4', Smiley: '#1E1E20', Flower: '#D98A2B' }, tossOptions(62, 4, 20, 10), { choices: LAYOUT }),
  spec('studio-kit', 'Tailor’s kit', STREET, 28, { Ground: '#2E3A35', 'Colour 1': '#EDE5D2', 'Colour 2': '#C5694A' }, tossOptions(68, 4, 45, 10), { choices: LAYOUT }),

  spec('floral-hibiscus', 'Hibiscus', FLORAL, 36, { Ground: '#1D3340', Flower: '#EDE4D0', 'Second flower': '#C75B43', Leaf: '#4F7A68', Detail: '#D9A441' }, [opt('flowers', 'Flowers', 7, 3, 14, ''), opt('size', 'Flower size', 62, 35, 90), opt('leaves', 'Leaves', 70)]),
  spec('floral-rose', 'Rose', FLORAL, 28, { Ground: '#19191C', Rose: '#A92A30', 'Inner petals': '#CF4A45', Leaf: '#4A6350' }, [opt('flowers', 'Roses', 7, 3, 16, ''), opt('size', 'Rose size', 62, 35, 90), opt('leaves', 'Leaves', 80)]),
  spec('floral-daisy', 'Daisy toss', FLORAL, 20, { Ground: '#6F8093', Petal: '#F4EFE2', Centre: '#E0A530' }, [opt('flowers', 'Flowers', 16, 5, 36, ''), opt('size', 'Flower size', 58, 30, 90), opt('petals', 'Petals', 11, 6, 16, '')]),

  spec('floral-damask', 'Damask', 'Ornament', 22, { Ground: '#26312C', Ornament: '#4A5D51', Highlight: '#93A28C' }, [opt('size', 'Motif size', 62, 35, 90), opt('wide', 'Motif width', 50), opt('frame', 'Vine weight', 50)], { fixed: true }),

  spec('coat-leopard', 'Leopard', ANIMAL, 26, { Ground: '#CDA26B', Rosette: '#1F1712', Centre: '#9C6532' }, [opt('spots', 'Rosettes', 52, 20, 110, ''), opt('size', 'Size', 55), opt('fill', 'Small spots', 55)]),
  spec('coat-zebra', 'Zebra', ANIMAL, 58, { Ground: '#F3EDE0', Stripe: '#1A1819' }, [opt('stripes', 'Stripes', 15, 7, 24, ''), opt('flow', 'Flow', 55), opt('weight', 'Stripe weight', 52, 25, 80)]),
  spec('coat-tiger', 'Tiger', ANIMAL, 58, { Ground: '#C5792F', Stripe: '#19120F', Light: '#E7C48C' }, [opt('stripes', 'Stripes', 13, 7, 22, ''), opt('flow', 'Flow', 45), opt('weight', 'Stripe weight', 45, 20, 80)]),

  spec('camo-pixel', 'Pixel camo', CAMO, 58, { Ground: '#A79E7E', 'Pixel 1': '#66704F', 'Pixel 2': '#7A644A', 'Pixel 3': '#2C3128' }, [opt('pixels', 'Pixels across', 128, 64, 160, ''), opt('size', 'Shape size', 50), opt('breakup', 'Loose pixels', 45)]),
  spec('camo-city', 'City camo', CAMO, 58, { Ground: '#A9ACAD', 'Shape 1': '#6B6F73', 'Shape 2': '#DADBD8', 'Shape 3': '#26282B' }, [opt('size', 'Shape size', 50), opt('ragged', 'Ragged edges', 40), opt('dark', 'Dark shapes', 50)]),
  spec('camo-snow', 'Snow camo', CAMO, 58, { Ground: '#EDEDE8', 'Shape 1': '#C9CCCB', 'Shape 2': '#9FA5A6', 'Shape 3': '#5E6568' }, [opt('size', 'Shape size', 50), opt('ragged', 'Ragged edges', 60), opt('dark', 'Dark shapes', 40)]),

  spec('camo-splinter', 'Splinter camo', CAMO, 58, { Ground: '#8C9088', 'Shard 1': '#5E645D', 'Shard 2': '#B9BBB2', 'Shard 3': '#2A2D2C' }, [opt('shards', 'Shards', 90, 24, 160, ''), opt('lean', 'Lean', 45), opt('rain', 'Rain marks', 50)]),

  spec('check-vichy', 'Gingham', CHECKS, 9, { Ground: '#F6F3EA', Check: '#3E5C7E' }, [opt('checks', 'Checks', 4, 1, 12, ''), opt('balance', 'Check width', 50, 25, 75), opt('half', 'Half tone', 45, 20, 70)], { fixed: true }),
  spec('dye-acid', 'Acid wash', DYE, 52, { Dark: '#25282D', 'Mid 1': '#4C525A', 'Mid 2': '#868D94', Light: '#CFD3D3' }, [opt('size', 'Crease size', 50), opt('bleach', 'Bleach', 45), opt('crease', 'Creases', 50)]),
  spec('dye-mist', 'Cloud dye', DYE, 58, { Deep: '#2F4763', 'Mid 1': '#5F7F99', 'Mid 2': '#A9BFC4', Light: '#EAE4D6' }, [opt('size', 'Cloud size', 50), opt('contrast', 'Contrast', 55), opt('wisps', 'Wisps', 50)]),
  spec('texture-fleck', 'Neps', DYE, 58, { 'Fleck 1': '#ECE5D6', 'Fleck 2': '#B4553F', 'Fleck 3': '#3E5C7E' }, [opt('flecks', 'Flecks', 900, 100, 1800, ''), opt('size', 'Fleck size', 45), opt('long', 'Length', 45)], { background: undefined }),
  spec('texture-splat', 'Ink splatter', DYE, 46, { Ink: '#1D1D20' }, [opt('amount', 'Amount', 45), opt('size', 'Splat size', 50), opt('burst', 'Burst', 55)], { background: undefined, minColors: 1, maxColors: 1 }),
];

const drawings = new Map(DRAWN_SHAPES.map(([id, , , [w, h], d]) => [id, { w, h, d }] as const));
const NONE = 'none' as unknown as number;

/** Points kept as far apart as they will go on a tile that wraps: no clumps, no rows. */
function even(count: number, size: number, random: () => number) {
  const out: [number, number][] = [];
  for (let i = 0; i < count; i++) {
    let best: [number, number] = [0, 0], score = -1;
    for (let c = 0; c < 36; c++) {
      const p: [number, number] = [random() * size, random() * size]; let near = Infinity;
      for (const q of out) { const dx = Math.abs(p[0] - q[0]), dy = Math.abs(p[1] - q[1]); near = Math.min(near, Math.min(dx, size - dx) ** 2 + Math.min(dy, size - dy) ** 2); }
      if (near > score) { score = near; best = p; }
    }
    out.push(best);
  }
  return out;
}

function toss(t: Tile) {
  const { size, random, out, seed } = t, { motifs, filler } = TOSS[t.kind], layout = t.style || 'toss', cols = Math.max(2, Math.round(t.n('across') / 2) * 2), cell = size / cols, rows = Math.max(2, Math.round(cols / 2) * 2), tall = size / rows, loose = layout === 'toss';
  const draw = (id: string, ink: number, x: number, y: number, reach: number, turn: number) => {
    const art = drawings.get(id)!, k = reach * 2 / Math.hypot(art.w, art.h) * 1.12, tail = `rotate(${f(turn)}) scale(${Math.round(k * 10000) / 10000}) translate(${f(-art.w / 2)} ${f(-art.h / 2)})`;
    for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
      const px = x + ox * size, py = y + oy * size, edge = reach * 1.15;
      if (px + edge < 0 || px - edge > size || py + edge < 0 || py - edge > size) continue;
      out.push(shape(art.d, ink, { transform: `translate(${f(px)} ${f(py)}) ${tail}` }));
    }
  };
  // Deal the motifs out so each is used equally and twins land as far apart as they can.
  const spots = Array.from({ length: cols * rows }, (_, i) => { const c = Math.floor(i / rows), r = i % rows; return { c, r, y: r + (layout !== 'grid' && c % 2 ? .5 : 0) }; }), dealt: number[] = [], used = motifs.map(() => 0);
  spots.forEach((spot, i) => {
    let best = 0, score = -Infinity;
    motifs.forEach((_, m) => {
      let near = 3; dealt.forEach((other, j) => { if (other !== m) return; const dx = Math.abs(spots[j].c - spot.c), dy = Math.abs(spots[j].y - spot.y); near = Math.min(near, Math.hypot(Math.min(dx, cols - dx), Math.min(dy, rows - dy))); });
      const value = near * 1.2 - used[m] * .9 + latticeHash(i, m, seed) * .8; if (value > score) { score = value; best = m; }
    });
    dealt.push(best); used[best]++;
  });
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
    const [id, ink] = motifs[dealt[c * rows + r]], big = 1 - t.p('mix') * .5 * random(), reach = Math.min(cell, tall) * .5 * (.35 + t.p('size') * .82) * big, stray = loose ? cell * .5 * (1.05 - t.p('size')) : 0;
    const x = (c + .5) * cell + (random() - .5) * stray, y = (r + .5 + (layout !== 'grid' && c % 2 ? .5 : 0)) * tall + (random() - .5) * stray;
    draw(id, ink, x, mod(y, size), reach, (random() - .5) * 2 * t.p('turn') * 90);
    if (filler && loose) draw(filler[0], filler[1], mod(x + cell * .5, size), mod(y + tall * (c % 2 ? .02 : .5) + tall * .25, size), Math.min(cell, tall) * .11, (random() - .5) * 60);
  }
  return {};
}

/** Stripes that split and join by themselves, the way they grow on an animal: noise sharpened again and again against its own surroundings. */
function grown(res: number, wave: number, along: number, seed: number, rounds = 9) {
  let field = new Float32Array(res * res);
  for (let i = 0; i < field.length; i++) { field[i] = latticeHash(i % res, i / res | 0, seed) - .5; }
  const blur = (input: Float32Array, rx: number, ry: number) => {
    let from = input;
    for (const [r, sx, sy] of [[rx, 1, 0], [ry, 0, 1], [rx, 1, 0], [ry, 0, 1]] as const) {
      const radius = Math.max(0, Math.round(r)); if (!radius) continue;
      const to = new Float32Array(from.length), span = radius * 2 + 1;
      for (let line = 0; line < res; line++) {
        const at = (k: number) => { const m = mod(k, res); return sx ? line * res + m : m * res + line; }; let sum = 0;
        for (let k = -radius; k <= radius; k++) sum += from[at(k)];
        for (let k = 0; k < res; k++) { to[at(k)] = sum / span; sum += from[at(k + radius + 1)] - from[at(k - radius)]; }
      }
      from = to;
    }
    return from;
  };
  for (let i = 0; i < rounds; i++) {
    const near = blur(field, wave * along, wave * .13), far = blur(field, wave * along, wave * .42), next = new Float32Array(field.length); let peak = 1e-6;
    for (let j = 0; j < next.length; j++) { next[j] = near[j] - far[j]; peak = Math.max(peak, Math.abs(next[j])); }
    for (let j = 0; j < next.length; j++) next[j] = Math.tanh(next[j] / peak * 4);
    field = next;
  }
  return blur(field, 1, 1);
}
/** The level that leaves this share of the cloth covered, so no ink takes over whatever the seed. */
const share = (field: Float32Array, cover: number) => Float32Array.from(field).sort()[Math.min(field.length - 1, Math.floor(field.length * (1 - cover)))];
const read = (field: Float32Array, res: number) => (u: number, v: number) => {
  const x = mod(u, 1) * res, y = mod(v, 1) * res, ix = Math.floor(x), iy = Math.floor(y), a = x - ix, b = y - iy, at = (p: number, q: number) => field[(q % res) * res + p % res];
  return (at(ix, iy) * (1 - a) + at(ix + 1, iy) * a) * (1 - b) + (at(ix, iy + 1) * (1 - a) + at(ix + 1, iy + 1) * a) * b;
};

const leaf = 'M0 0C.3 -.2 .36 -.62 0 -1C-.36 -.62 -.3 -.2 0 0Z';
const rad = Math.PI / 180;

/** Draws one of the patterns above, or returns nothing when the id is not one of them. */
export function streetTile(kind: string, t: Tile): { width?: number; height?: number; blend?: number } | undefined {
  if (TOSS[kind]) return toss(t);
  const { size, out, put, random, seed, n, p } = t, whole = (key: string) => Math.max(1, Math.round(n(key)));
  switch (kind) {
    case 'street-flames': {
      const k = whole('tongues'), rows = whole('rows') * 3, gap = size / rows, tall = gap * (.9 + p('height') * 2.2), curl = p('curl');
      // Three inks take turns, each layer licking up over the one above.
      const layer = (row: number, ink: number) => {
        const list: { x: number; w: number; h: number; lean: number }[] = [], widths = Array.from({ length: k }, (_, i) => .75 + latticeHash(i, row, seed) * .5), total = widths.reduce((a, b) => a + b, 0), shift = latticeHash(row, 9, seed) * size; let x = 0;
        widths.forEach((w, i) => { const wide = w / total * size; list.push({ x, w: wide, h: tall * (.62 + latticeHash(i, row + 40, seed) * .5), lean: (.25 + latticeHash(i, row + 80, seed) * .3) * curl }); x += wide; });
        const y = (row + 1) * gap; let d = `M${f(-size + shift)} 0`;
        for (const o of [-1, 0, 1]) for (const g of list) { const x0 = g.x + o * size + shift, tip = x0 + g.w * (.5 + g.lean); d += `C${f(x0 + g.w * .4)} 0 ${f(x0 - g.w * .06)} ${f(-g.h * .52)} ${f(tip)} ${f(-g.h)}C${f(tip - g.w * .3)} ${f(-g.h * .55)} ${f(x0 + g.w * .62)} 0 ${f(x0 + g.w)} 0`; }
        d += `V${f(gap * 1.2)}H${f(-size + shift)}Z`;
        for (const o of [-1, 0, 1]) { const top = y + o * size; if (top + gap * 1.2 < 0 || top - tall * 1.3 > size) continue; layers.push({ y: top, d, ink }); }
      };
      const layers: { y: number; d: string; ink: number }[] = [];
      for (let row = 0; row < rows; row++) layer(row, [1, 2, 0][row % 3]);
      for (const item of layers.sort((a, b) => a.y - b.y)) out.push(shape(item.d, item.ink, { transform: `translate(0 ${f(item.y)})` }));
      return {};
    }
    case 'street-barbed': {
      const rows = whole('rows'), barbs = whole('barbs'), gap = size / rows, step = size / barbs, thick = size * (.0025 + p('weight') * .008), swing = thick * 1.15, long = Math.min(step * .34, gap * .4) * (.4 + p('size') * .8);
      const wire = (flip: number) => 'M' + Array.from({ length: 97 }, (_, i) => `${f(-size * .02 + i / 96 * size * 1.04)} ${f(Math.sin((i / 96 * 1.04 - .02) * TAU * barbs * 3) * swing * flip)}`).join('L');
      const spike = (a: number, l: number) => { const c = Math.cos(a), s = Math.sin(a), w = thick * .95; return `M${f(-s * w)} ${f(c * w)}L${f(c * l)} ${f(s * l)}L${f(s * w)} ${f(-c * w)}L${f(-c * l * .92)} ${f(-s * l * .92)}Z`; };
      const coil = Array.from({ length: 4 }, (_, i) => { const x = (i - 1.5) * thick * 1.7; return `M${f(x - thick * .6)} ${f(-thick * 2.6)}L${f(x + thick * .9)} ${f(-thick * 2.6)}L${f(x + thick * .3)} ${f(thick * 2.6)}L${f(x - thick * 1.2)} ${f(thick * 2.6)}Z`; }).join('');
      const strand = (turn: boolean) => { for (let r = 0; r < rows; r++) { const y = (r + .5) * gap, place = (x: number, lift = 0) => turn ? `translate(${f(y - lift)} ${f(x)}) rotate(90)` : `translate(${f(x)} ${f(y + lift)})`; for (const flip of [1, -1]) out.push(shape(wire(flip), NONE, { stroke: 1, strokeWidth: thick, transform: place(0) })); for (let b = 0; b <= barbs; b++) { const x = (b + (r % 2 ? .5 : 0) - .25) * step; if (x < -long || x > size + long) continue; out.push(shape(spike(-1.02, long) + spike(-2.05, long * .95) + coil, 1, { transform: place(x) })); } } };
      strand(false); if (t.style === 'cross') strand(true); return {};
    }
    case 'street-chain': {
      const rows = whole('rows'), links = whole('links'), gap = size / rows, step = size / links, line = Math.min(step, gap) * (.05 + p('weight') * .12), wide = Math.min(gap * .42, step * .42), long = step * .5 + line * 1.6;
      for (let r = 0; r < rows; r++) { const y = (r + .5) * gap, shift = r % 2 ? .5 : 0;
        for (let i = -1; i <= links; i++) { const x = (i + .5 + shift) * step, w = long, h = wide / 2, q = Math.min(h, w / 2); if (x + w < 0 || x - w > size) continue;
          out.push(shape(`M${f(x - w / 2 + q)} ${f(y - h)}H${f(x + w / 2 - q)}A${f(q)} ${f(h)} 0 0 1 ${f(x + w / 2 - q)} ${f(y + h)}H${f(x - w / 2 + q)}A${f(q)} ${f(h)} 0 0 1 ${f(x - w / 2 + q)} ${f(y - h)}Z`, NONE, { stroke: 1, strokeWidth: line }));
          const a = x + step / 2, l = step - long + line * 3.4; out.push(shape(`M${f(a - l / 2)} ${f(y)}H${f(a + l / 2)}`, NONE, { stroke: 0, strokeWidth: line * 2 }), shape(`M${f(a - l / 2)} ${f(y)}H${f(a + l / 2)}`, NONE, { stroke: 1, strokeWidth: line * 1.15 })); } }
      return {};
    }
    case 'floral-hibiscus': {
      const count = whole('flowers'), r = size / Math.sqrt(count) * (.24 + p('size') * .34), spots = even(count, size, random), petal = (rough: number[]) => { const edge = 11, pts: [number, number][] = [[-.05, 0], [-.3, -.3]]; for (let i = 0; i <= edge; i++) { const a = -Math.PI / 2 + (i / edge - .5) * 1.55, q = .98 + (i % 2 ? -.055 : .035) + rough[i % rough.length] * .05; pts.push([Math.cos(a) * q * .82, Math.sin(a) * q]); } pts.push([.3, -.3], [.05, 0]); return round3(pts); };
      for (const [x, y] of spots) { const lean = random() * 360, how = Math.round(2 + random() * 2); if (random() < p('leaves') * 1.1) for (let i = 0; i < how; i++) { const a = lean + i / how * 360 + random() * 40, l = r * (1.35 + random() * .35), rib = `M0 -.12L.012 -.12L.004 -.94L-.004 -.94L-.012 -.12Z` + [-.3, -.46, -.62, -.76].map(v => `M0 ${v + .02}L.17 ${v - .11}L.17 ${v - .125}L0 ${v}ZM0 ${v + .02}L-.17 ${v - .11}L-.17 ${v - .125}L0 ${v}Z`).join(''); put(leaf, 3, x, y, l, a, l); put(rib, 0, x, y, l, a, l); } }
      spots.forEach(([x, y], i) => {
        const ink = i % 2 ? 2 : 1, turn = random() * 72, rough = Array.from({ length: 5 }, () => random() - .5);
        for (let k = 0; k < 5; k++) put(petal(rough), ink, x, y, r * 1.1, turn + k * 72, r, { stroke: 0, strokeWidth: .035 });
        for (let k = 0; k < 5; k++) put([-.22, 0, .22].map(a => { const c = Math.sin(a), s = -Math.cos(a), l = a ? .62 : .74; return `M${r3(-s * .018 + c * .14)} ${r3(c * .018 + s * .14)}L${r3(c * l)} ${r3(s * l)}L${r3(s * .018 + c * .14)} ${r3(-c * .018 + s * .14)}Z`; }).join(''), 0, x, y, r, turn + k * 72, r);
        put(star5(.2, .1), ink === 1 ? 2 : 1, x, y, r * .3, turn, r);
        const a = turn + 30 + random() * 25; put('M-.03 0C-.05 -.25 -.02 -.5 .06 -.72L.11 -.7C.04 -.48 .02 -.25 .035 0Z', 4, x, y, r * .8, a, r);
        put([[.09, -.76], [.02, -.7], [.15, -.68], [.05, -.6], [.12, -.58]].map(([u, v]) => c3(u, v, .038)).join(''), 4, x, y, r * .9, a, r);
      });
      return {};
    }
    case 'floral-rose': {
      const count = whole('flowers'), r = size / Math.sqrt(count) * (.2 + p('size') * .32), spots = even(count, size, random);
      for (const [x, y] of spots) { const a = random() * 360; for (let i = 0; i < 3; i++) if (random() < p('leaves') * 1.2) { const turn = a + i * 120 + random() * 30, l = r * (.85 + random() * .2), bx = x + Math.sin(turn * rad) * r * .72, by = y - Math.cos(turn * rad) * r * .72; put(leaf, 3, bx, by, l, turn, l); put('M-.012 -.05L0 -.92L.012 -.05Z' + [-.28, -.46, -.64].map(v => `M0 ${v}L.16 ${v - .1}L0 ${v - .035}ZM0 ${v}L-.16 ${v - .1}L0 ${v - .035}Z`).join(''), 0, bx, by, l, turn, l); } }
      for (const [x, y] of spots) {
        const turn = random() * 360, rings: [number, number, number, number][] = [[.58, .5, 6, 1], [.42, .43, 5, 1], [.27, .35, 5, 2], [.14, .26, 3, 1]];
        for (const [away, wide, many, ink] of rings) for (let i = 0; i < many; i++) { const a = turn + i / many * 360 + away * 210 + (random() - .5) * 12, w = wide * (.92 + random() * .16); put(round3([[-.95, .2], [-.86, -.42], [-.34, -.66], [.1, -.6], [.5, -.7], [.92, -.34], [.92, .28], [.4, .72], [-.45, .7]].map(([u, v]) => [u * w, v * w - away] as [number, number])), ink, x, y, r * 1.1, a, r, { stroke: 0, strokeWidth: .038 }); }
        put(c3(0, 0, .13), 2, x, y, r * .2, 0, r, { stroke: 0, strokeWidth: .03 });
        put('M.075 -.01C.07 -.075 -.02 -.095 -.065 -.04C-.1 .02 -.05 .08 .01 .075C.05 .07 .05 .02 .015 .015', NONE, x, y, r * .2, turn, r, { stroke: 0, strokeWidth: .028 });
      }
      return {};
    }
    case 'floral-daisy': {
      const count = whole('flowers'), base = size / Math.sqrt(count) * (.2 + p('size') * .34), petals = whole('petals');
      for (const [x, y] of even(count, size, random)) { const r = base * (.72 + random() * .42), turn = random() * 360, wide = 2.1 / petals; put(Array.from({ length: petals }, (_, i) => { const a = i / petals * TAU, long = .94 + latticeHash(i, count, seed + Math.round(x)) * .1, at = (u: number, v: number) => `${r3(Math.cos(a) * u - Math.sin(a) * v)} ${r3(Math.sin(a) * u + Math.cos(a) * v)}`; return `M${at(.18, -wide * .3)}C${at(.5, -wide * 1.05)} ${at(long * .96, -wide)} ${at(long, 0)}C${at(long * .96, wide)} ${at(.5, wide * 1.05)} ${at(.18, wide * .3)}Z`; }).join(''), 1, x, y, r * 1.05, turn, r); put(c3(0, 0, .27), 2, x, y, r * .3, 0, r, { stroke: 0, strokeWidth: .05 }); }
      return {};
    }
    case 'coat-leopard': {
      const count = whole('spots'), base = size / Math.sqrt(count) * (.26 + p('size') * .2), points = even(Math.round(count * (1 + p('fill') * 1.1)), size, random);
      points.forEach(([x, y], i) => {
        if (i >= count) { const r = base * (.2 + random() * .2); put(blobPath(random, r, .5, 1.15 + random() * .4, 8), 1, x, y, r * 2, random() * 70 - 35); return; }
        // A dark ring broken into two to four thick, uneven pieces round a deeper centre.
        const r = base * (.78 + random() * .4), long = 1.06 + random() * .3, turn = random() * 70 - 35, wobble = Array.from({ length: 9 }, () => .84 + random() * .32), at = (a: number, k: number): [number, number] => { const q = mod(a / TAU, 1) * 9, j = Math.floor(q), m = q - j, w = wobble[j % 9] * (1 - m) + wobble[(j + 1) % 9] * m; return [Math.cos(a) * r * k * w * long, Math.sin(a) * r * k * w]; };
        put(smoothLoop(Array.from({ length: 12 }, (_, j) => at(j / 12 * TAU, .7))), 2, x, y, r * 1.5, turn);
        const pieces = 2 + Math.floor(random() * 2.6), cuts = Array.from({ length: pieces }, (_, j) => (j + (random() - .5) * .45) / pieces * TAU), first = random() * TAU, parts: string[] = [];
        cuts.forEach((start, j) => { const end = j + 1 < pieces ? cuts[j + 1] : cuts[0] + TAU, open = .26 + random() * .3, span = end - start - open; if (span < .35) return; const outer: [number, number][] = [], inner: [number, number][] = [], fat = .3 + random() * .16; for (let s = 0; s <= 8; s++) { const k = s / 8, full = Math.sin(clamp(.12 + k * .76) * Math.PI) ** .55, a = first + start + k * span; outer.push(at(a, .86 + fat * .5 * full)); inner.push(at(a, .86 - fat * .62 * full * (.8 + latticeHash(s, i * 5 + j, seed) * .4))); } parts.push(smoothLoop([...outer, ...inner.reverse()])); });
        if (parts.length) put(parts.join(''), 1, x, y, r * 1.7, turn);
      });
      return {};
    }
    case 'coat-zebra': case 'coat-tiger': {
      const tiger = kind === 'coat-tiger', res = 220, k = whole('stripes'), flow = p('flow'), field = read(grown(res, res / k, tiger ? .3 : .34, seed + (tiger ? 7 : 0)), res), weight = p('weight');
      // Stripes sweep at different angles in different places instead of rippling together.
      const bend = (u: number, v: number) => (periodic(u, v, 3, seed + 21) - .5) * flow * .34 + (periodic(u, v, 5, seed + 5) - .5) * flow * .13, side = (u: number, v: number) => (periodic(u, v, 4, seed + 33) - .5) * flow * .12;
      if (tiger) for (const level of [.5, .56, .62]) out.push(shape(isoPath((u, v) => fbm(u, v, 3, 4, seed + 40), 130, size, level), 2, { opacity: .2 }));
      out.push(shape(isoPath((u, v) => field(u + side(u, v), v + bend(u, v)) + (weight - .5) * 1.5 + (tiger ? (stretched(u, v, 8, 5, seed + 60) - .64) * 1.7 : (periodic(u, v, 7, seed + 60) - .5) * .5) + (periodic(u, v, 90, seed + 3) - .5) * .12, 260, size, 0), 1));
      return {};
    }
    case 'camo-pixel': {
      const cells = Math.round(n('pixels') / 4) * 4, px = size / cells, c = Math.max(3, Math.round(15 - p('size') * 10)), loose = p('breakup'), lists: string[][] = [[], [], [], []];
      const value = (k: number, x: number, y: number) => { const q = (v: number, by: number) => (Math.floor(v / by) + .5) * by / cells, u = q(x, 2), v = q(y, 2), s = seed + k * 77; return stretched(u, v, c, Math.round(c * 1.7), s) * .5 + stretched(u, v, c * 2, c * 3, s + 1) * .3 + stretched(q(x, 1), q(y, 1), c * 5, c * 6, s + 2) * .2 + (latticeHash(x, y, s + 3) > 1 - loose * .1 ? .12 : 0) - (latticeHash(x >> 1, y >> 1, s + 4) > 1 - loose * .14 ? .12 : 0); };
      const layers = [1, 2, 3].map(k => { const field = new Float32Array(cells * cells); for (let y = 0; y < cells; y++) for (let x = 0; x < cells; x++) field[y * cells + x] = value(k, x, y); return { field, level: share(field, [.42, .3, .14][k - 1]) }; });
      const pick = (x: number, y: number) => { for (let k = 2; k >= 0; k--) if (layers[k].field[y * cells + x] > layers[k].level) return k + 1; return 0; };
      for (let y = 0; y < cells; y++) for (let x = 0; x < cells;) { const ink = pick(x, y); let end = x + 1; while (end < cells && pick(end, y) === ink) end++; if (ink) lists[ink].push(`M${f(x * px)} ${f(y * px)}H${f(end * px)}V${f((y + 1) * px + .1)}H${f(x * px)}Z`); x = end; }
      lists.forEach((list, ink) => { if (list.length) out.push(shape(list.join(''), ink)); }); return {};
    }
    case 'camo-city': case 'camo-snow': {
      const cells = Math.max(3, Math.round(14 - p('size') * 9)), rough = p('ragged'), res = 210;
      const layer = (k: number, cover: number) => {
        const s = seed + k * 131, field = sampleField((u, v) => { const wu = u + (periodic(u, v, 6, s + 1) - .5) * .11, wv = v + (periodic(u, v, 6, s + 2) - .5) * .07; return stretched(wu, wv, cells, Math.round(cells * 1.5), s) * .5 + stretched(wu, wv, cells * 2, cells * 3, s + 3) * .34 + stretched(wu, wv, cells * 6, cells * 7, s + 4) * (.05 + rough * .2); }, res);
        out.push(shape(isoPath(field, res, size, share(field, cover)), k));
      };
      const snow = kind === 'camo-snow'; layer(1, snow ? .36 : .42); layer(2, snow ? .22 : .26); layer(3, .01 + p('dark') * (snow ? .18 : .32)); return {};
    }
    case 'check-vichy': {
      const k = whole('checks'), step = size / k, w = step * p('balance'), at = (i: number) => (i + .5) * step - w / 2, half = p('half'), rows: string[] = [], columns: string[] = [], solid: string[] = [];
      for (let i = 0; i < k; i++) { rows.push(`M0 ${f(at(i))}H${f(size)}V${f(at(i) + w)}H0Z`); columns.push(`M${f(at(i))} 0H${f(at(i) + w)}V${f(size)}H${f(at(i))}Z`); for (let j = 0; j < k; j++) solid.push(`M${f(at(i))} ${f(at(j))}H${f(at(i) + w)}V${f(at(j) + w)}H${f(at(i))}Z`); }
      out.push(shape(rows.join(''), 1, { opacity: half }), shape(columns.join(''), 1, { opacity: half }), shape(solid.join(''), 1)); return {};
    }
    case 'dye-acid': {
      // Tight creases bleach white, the cloth between them mottles, and every tone melts into the next.
      const cells = Math.round(9 - p('size') * 5), lift = (p('bleach') - .5) * .5, crease = (u: number, v: number, c: number, s: number) => { const wu = u + (fbm(u, v, 5, 3, s + 3) - .5) * .13, wv = v + (fbm(u, v, 5, 3, s + 9) - .5) * .13; return 1 - Math.abs(fbm(wu, wv, c, 3, s) * 2 - 1) * 2.4; };
      return dyed(t, (u, v) => clamp(.34 + lift + clamp(crease(u, v, cells, seed)) ** 5 * .52 * p('crease') + clamp(crease(u, v, cells * 2 + 1, seed + 50)) ** 5 * .4 * p('crease') + (fbm(u, v, 7, 5, seed + 70) - .5) * 1.7 + (periodic(u, v, 60, seed + 90) - .5) * .16), 10, 170);
    }
    case 'dye-mist': {
      const cells = Math.max(2, Math.round(6 - p('size') * 3)), c = 1.2 + p('contrast') * 2.4;
      return dyed(t, (u, v) => { const wu = u + (fbm(u, v, 3, 3, seed + 3) - .5) * .4, wv = v + (fbm(u, v, 3, 3, seed + 9) - .5) * .4, wisps = 1 - Math.abs(fbm(wu, wv, cells * 2, 4, seed + 30) * 2 - 1) * 2; return clamp(.42 + (fbm(wu, wv, cells, 3, seed) - .5) * c + clamp(wisps) ** 2 * .28 * p('wisps') - .02); }, 30, 150);
    }
    case 'floral-damask': {
      // Half of the ornament is drawn and mirrored: a palmette inside two leaf scrolls, set in a half drop.
      const wide = size * .5, k = size * (.33 + p('size') * .27), half: [string, number][] = [
        ['M0 .98C.1 .8 .13 .66 .05 .5C.3 .62 .52 .5 .6 .24C.74 .36 .9 .22 .8 .04C.92 -.2 .7 -.44 .5 -.34C.66 -.12 .52 .16 .3 .2C.2 .22 .1 .14 .1 .02C.2 -.1 .3 -.3 .16 -.5L0 -.42Z', 1],
        ['M0 -1.02C.16 -.86 .2 -.7 .1 -.52C.2 -.72 .36 -.76 .44 -.62C.38 -.42 .24 -.3 .06 -.26C.22 -.24 .36 -.14 .34 .02C.22 .06 .08 0 0 -.12Z', 2],
        ['M.1 .5C.22 .5 .42 .42 .5 .28C.44 .3 .3 .36 .1 .5ZM.62 .12C.72 .12 .76 0 .7 -.14C.68 -.04 .66 .04 .62 .12ZM0 .92C.05 .8 .06 .68 0 .58ZM.16 .2C.22 .3 .16 .4 .06 .42C.1 .34 .12 .28 .16 .2Z', 2],
        ['M0 -.9C.07 -.78 .07 -.66 0 -.54ZM.14 -.56C.22 -.64 .3 -.66 .36 -.6C.3 -.52 .22 -.46 .12 -.42ZM.1 -.18C.18 -.18 .24 -.12 .25 -.04C.18 -.04 .12 -.08 .06 -.14Z', 0]];
      const frame = (x: number) => { const steps = 60, edge = (side: number) => Array.from({ length: steps + 1 }, (_, i) => { const v = i / steps, w = size * .026 * p('frame') * (1.25 - Math.cos(v * TAU * 2) * .75); return `${f(x + Math.cos(v * TAU) * wide * .5 + side * w)} ${f(v * size)}`; }); return 'M' + edge(-1).join('L') + 'L' + edge(1).reverse().join('L') + 'Z'; };
      for (const base of [0, wide, size]) out.push(shape(frame(base), 1));
      for (const [d, ink] of half) for (const [x, y] of [[0, 0], [size, 0], [0, size], [size, size], [wide, wide]]) for (const flip of [1, -1]) out.push(shape(d, ink, { transform: `translate(${f(x)} ${f(y)}) scale(${r3(k * (.4 + p('wide') * .24) * flip)} ${r3(k * .82)})` }));
      return {};
    }
    case 'camo-splinter': {
      // Straight-edged panels: the cloth is cut again and again, then coloured so neighbours differ.
      const cells = whole('shards'), chosen: number[] = [], sites = even(cells, size, random), lean = .5 + p('lean') * 1.6;
      const polys = voronoi(sites, size, -size * .004), inks = polys.map((_, i) => { const near = sites.slice(0, i).map((q, j) => { const dx = Math.abs(q[0] - sites[i][0]), dy = Math.abs(q[1] - sites[i][1]); return { j, d: Math.hypot(Math.min(dx, size - dx), Math.min(dy, size - dy)) }; }).sort((a, b) => a.d - b.d).slice(0, 4); const free = [0, 1, 2, 3].filter(ink => !near.some(q => chosen[q.j] === ink)); const ink = (free.length ? free : [0, 1, 2])[Math.floor(random() * (free.length || 3))]; chosen[i] = ink; return ink; });
      polys.forEach((poly, i) => { if (inks[i]) put('M' + poly.map(([x, y]) => `${f(x - sites[i][0])} ${f(y - sites[i][1])}`).join('L') + 'Z', inks[i], sites[i][0], sites[i][1], Math.max(...poly.map(q => Math.hypot(q[0] - sites[i][0], q[1] - sites[i][1])))); });
      for (const [x, y] of even(Math.round(cells * .7), size, random)) { const long = size / Math.sqrt(cells) * (.5 + random() * .5), w = long * (.16 + random() * .16), turn = (random() < .5 ? -1 : 1) * 38 * lean + random() * 14; put(`M${f(-long)} ${f(-w)}L${f(long * .7)} ${f(-w * .5)}L${f(long)} ${f(w * .8)}L${f(-long * .6)} ${f(w)}Z`, 1 + Math.floor(random() * 3), x, y, long * 1.2, turn); }
      const rain = Math.round(p('rain') * 420), parts: string[] = []; for (let i = 0; i < rain; i++) { const x = random() * size, y = random() * size * .96, l = size * (.008 + random() * .016), w = size * .0022; parts.push(`M${f(x)} ${f(y)}h${f(w)}l${f(-l * .3)} ${f(l)}h${f(-w)}Z`); } if (rain) out.push(shape(parts.join(''), 3)); return {};
    }
    case 'texture-fleck': {
      const count = whole('flecks'), base = size * (.0012 + p('size') * .0042), lists: string[][] = [[], [], []];
      for (let i = 0; i < count; i++) { const r = base * (.35 + random() ** 2.4 * 1.9), x = random() * size, y = random() * size, a = random() * Math.PI, long = 1 + random() ** 2 * p('long') * 6, c = Math.cos(a), q = Math.sin(a), ink = i % 9 < 6 ? 0 : i % 9 < 8 ? 1 : 2, reach = r * long * 1.4, loop = Array.from({ length: 6 }, (_, k) => { const b = k / 6 * TAU, m = r * (.65 + random() * .7); return [Math.cos(b) * m * long, Math.sin(b) * m] as [number, number]; }); for (const ox of x < reach ? [0, size] : x > size - reach ? [0, -size] : [0]) for (const oy of y < reach ? [0, size] : y > size - reach ? [0, -size] : [0]) lists[ink].push(smoothLoop(loop.map(([u, v]) => [x + ox + u * c - v * q, y + oy + u * q + v * c] as [number, number]))); }
      lists.forEach((list, ink) => { if (list.length) out.push(shape(list.join(''), ink)); }); return {};
    }
    case 'texture-splat': {
      const big = Math.round(3 + p('amount') * 20), base = size * (.016 + p('size') * .05), burst = p('burst'), dots: string[] = [];
      const dot = (x: number, y: number, r: number) => { const px = mod(x, size), py = mod(y, size); for (const ox of px < r ? [0, size] : px > size - r ? [0, -size] : [0]) for (const oy of py < r ? [0, size] : py > size - r ? [0, -size] : [0]) dots.push(circlePath(px + ox, py + oy, r)); };
      for (const [x, y] of even(big, size, random)) {
        const r = base * (.45 + random() ** 2 * 1.2), arms = 9 + Math.floor(random() * 8), pts: [number, number][] = [];
        for (let i = 0; i < arms; i++) { const a = i / arms * TAU + (random() - .5) * .25, out2 = random() < .35 ? 1.25 + random() * burst * 1.5 : .92 + random() * .22, da = TAU / arms * .16, at = (q: number, k: number): [number, number] => [Math.cos(q) * r * k, Math.sin(q) * r * k]; pts.push(at(a - da * 2, .84), at(a - da * .5, out2 * .9), at(a, out2), at(a + da * .5, out2 * .9), at(a + da * 2, .84)); }
        put(smoothLoop(pts), 0, x, y, r * 2.8);
        for (let i = 0; i < 14 + burst * 50; i++) { const a = random() * TAU, far = r * (1.4 + random() ** 1.6 * 4.5); dot(x + Math.cos(a) * far, y + Math.sin(a) * far, r * (.03 + random() ** 3 * .3)); }
      }
      for (let i = 0; i < 80 + p('amount') * 700; i++) dot(random() * size, random() * size, size * (.0007 + random() ** 5 * .005));
      out.push(shape(dots.join(''), 0)); return {};
    }
  }
  return undefined;
}

// Drawn at a size of one and scaled up when placed, so they keep three decimals.
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const c3 = (x: number, y: number, r: number) => `M${r3(x - r)} ${r3(y)}a${r3(r)} ${r3(r)} 0 1 0 ${r3(r * 2)} 0a${r3(r)} ${r3(r)} 0 1 0 ${r3(-r * 2)} 0Z`;
const star5 = (outer: number, inner: number) => 'M' + Array.from({ length: 10 }, (_, i) => { const a = i / 10 * TAU - Math.PI / 2, r = i % 2 ? inner : outer; return `${r3(Math.cos(a) * r)} ${r3(Math.sin(a) * r)}`; }).join('L') + 'Z';
function round3(points: [number, number][]) {
  const mid = (a: [number, number], b: [number, number]) => `${r3((a[0] + b[0]) / 2)} ${r3((a[1] + b[1]) / 2)}`;
  return `M${mid(points[points.length - 1], points[0])}` + points.map((q, i) => `Q${r3(q[0])} ${r3(q[1])} ${mid(q, points[(i + 1) % points.length])}`).join('') + 'Z';
}
