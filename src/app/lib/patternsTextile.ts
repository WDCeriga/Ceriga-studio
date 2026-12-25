import type { PatternPrimitive } from './generatedPatterns';
import type { Spec } from './patternsPro';
import { TAU, blobPath, circlePath, clamp, contourPath, f, fbm, isoPath, latticeHash, mod, periodic, sampleField, shape, smoothLoop, spread, stretched } from './patternTools';

/**
 * Ceriga's cloth patterns. Stripes, checks and tweeds are laid out as real yarn-dyed cloth: weft bands first, then the
 * warp crossing them on a twill line, so colours mix where they cross. `cm` is the true width of one repeat on a tee.
 */
type Opt = Spec['options'][number];
type Extra = Partial<Pick<Spec, 'choices' | 'background' | 'minColors' | 'maxColors' | 'previewScale' | 'fixed'>>;
const opt = (key: string, label: string, value: number, min = 0, max = 100, suffix = '%'): Opt => ({ key, label, min, max, value, suffix });
/** Off until asked for: worn patches and stray fibres in the ground colour, for a washed or vintage look. */
const AGEING = [opt('wear', 'Worn look', 0), opt('flecks', 'Yarn flecks', 0)];
/** A tee is about 58 cm wide, which is the reference every repeat is counted against. */
const spec = (id: string, label: string, category: string, cm: number, inks: Record<string, string>, options: Opt[], extra: Extra = {}): Spec =>
  ({ id, label, category, colors: Object.keys(inks), palette: Object.values(inks), background: 0, span: 1, count: Math.max(1, Math.round(58 / cm)), options: [...options, ...AGEING.slice(0, Math.max(0, 3 - options.length))], ...extra });
const STRIPES = 'Stripes', CHECKS = 'Checks & weaves', KNIT = 'Knit', ANIMAL = 'Animal', CAMO = 'Camo', ORNAMENT = 'Ornament', GRAPHIC = 'Graphic', DYE = 'Dye & texture';
const line = (value = 50) => opt('width', 'Stripe width', value, 10, 90), weave = (value = 35) => opt('weave', 'Weave size', value);
const F: Extra = { fixed: true };
export const TEXTILE_SPECS: Spec[] = [
  spec('stripe-breton', 'Breton stripe', STRIPES, 9, { Ground: '#F3EEE2', Stripe: '#22304A' }, [line(32), opt('repeats', 'Stripes', 4, 1, 10, '')], F),
  spec('stripe-even', 'Even stripe', STRIPES, 12, { Ground: '#EDE8DC', Stripe: '#4B5B4A' }, [line(50), opt('repeats', 'Stripes', 4, 1, 10, ''), opt('turn', 'Direction', 0, 0, 90, '°')], F),
  spec('stripe-rugby', 'Rugby stripe', STRIPES, 20, { Ground: '#1F3A34', Stripe: '#E7DDC4', 'Edge line': '#A6532F' }, [line(46), opt('edge', 'Edge line', 14, 0, 40)], F),
  spec('stripe-multi', 'Uneven stripe', STRIPES, 18, { Ground: '#E9DFCB', 'Stripe 1': '#7A3B2E', 'Stripe 2': '#C98A3C', 'Stripe 3': '#3D5A5C', 'Stripe 4': '#26262A' }, [line(50)], F),
  spec('stripe-shirt', 'Shirt stripe', STRIPES, 5, { Ground: '#F6F4EE', Stripe: '#5B7FA6', 'Fine stripe': '#2E3E5C' }, [line(40), opt('repeats', 'Stripes', 4, 1, 10, '')], { ...F, previewScale: 1.8 }),
  spec('stripe-pin', 'Pinstripe', STRIPES, 8, { Ground: '#23262E', Stripe: '#C9CBD0' }, [opt('width', 'Line width', 30, 10, 90), opt('repeats', 'Stripes', 5, 1, 12, ''), opt('stitch', 'Broken line', 55)], { ...F, previewScale: 1.6 }),
  spec('stripe-chalk', 'Chalk stripe', STRIPES, 14, { Ground: '#3A3D44', Stripe: '#D9D6CD' }, [opt('width', 'Line width', 40, 10, 90), opt('repeats', 'Stripes', 5, 1, 12, ''), opt('soft', 'Softness', 60)], { previewScale: 1.5 }),
  spec('stripe-club', 'Club stripe', STRIPES, 14, { Ground: '#23304D', Stripe: '#7C2E36', 'Fine stripe': '#D8BE7F' }, [line(40), opt('fine', 'Fine stripe', 25, 0, 60), weave(30)], F),

  spec('check-gingham', 'Gingham', CHECKS, 9, { Ground: '#F4F1E8', Check: '#3E5C7E' }, [opt('checks', 'Checks', 5, 1, 12, ''), opt('balance', 'Check width', 50, 25, 75), weave(30)], { ...F, previewScale: 1.6 }),
  spec('check-buffalo', 'Buffalo check', CHECKS, 14, { Ground: '#8E2B2B', Check: '#1C1B1D' }, [opt('balance', 'Check width', 50, 25, 75), weave(30)], F),
  spec('check-tattersall', 'Tattersall', CHECKS, 5, { Ground: '#F1EBDC', 'Line 1': '#6C3B32', 'Line 2': '#35523F' }, [opt('width', 'Line width', 30, 10, 80), weave(30)], { ...F, previewScale: 1.6 }),
  spec('check-window', 'Windowpane check', CHECKS, 9, { Ground: '#5B5750', Line: '#D4C9B2' }, [opt('width', 'Line width', 25, 5, 80), opt('tall', 'Pane height', 120, 60, 200), weave(35)], { ...F, previewScale: 1.2 }),
  spec('check-houndstooth', 'Houndstooth check', CHECKS, 9, { Ground: '#EFE9DB', Check: '#232225' }, [opt('checks', 'Checks', 4, 1, 12, ''), opt('balance', 'Tooth weight', 50, 30, 70)], { ...F, previewScale: 1.4 }),
  spec('check-glen', 'Glen check', CHECKS, 14, { Ground: '#D9D3C5', Check: '#3B3B40', 'Over-check': '#8C4B38' }, [opt('over', 'Over-check', 35, 0, 100)], { ...F, previewScale: 1.3 }),
  spec('weave-herringbone', 'Herringbone weave', CHECKS, 14, { Ground: '#C9C1B0', Weave: '#4A4741' }, [opt('columns', 'Columns', 4, 2, 12, ''), weave(45), opt('balance', 'Line weight', 50, 25, 75)], { ...F, previewScale: 1.5 }),
  spec('check-flannel', 'Flannel plaid', CHECKS, 16, { Ground: '#2F4638', 'Wide band': '#1E2226', 'Second band': '#8A5A35', 'Fine line': '#E3D6B8' }, [opt('width', 'Fine line', 35, 5, 90), weave(35)], F),
  spec('check-shadow', 'Shadow plaid', CHECKS, 18, { Ground: '#C7BBA3', Check: '#3C3F45', 'Fine line': '#F0E9DA' }, [opt('fade', 'Fade', 70, 10, 100), weave(30)], F),
  spec('check-madras', 'Madras', CHECKS, 18, { Ground: '#E9DCC0', 'Colour 1': '#B5523B', 'Colour 2': '#2F6073', 'Colour 3': '#D49B3F', 'Colour 4': '#4C6B47' }, [weave(20)], F),
  spec('check-board', 'Checkerboard', CHECKS, 10, { Ground: '#F1ECE0', Check: '#1C1C1E' }, [opt('checks', 'Checks', 2, 1, 8, '')], F),

  spec('knit-argyle', 'Argyle knit', KNIT, 11, { Ground: '#3A4A44', Diamond: '#C8B48A', 'Second diamond': '#7B3F36', Line: '#EFE6D2' }, [opt('tall', 'Height', 135, 80, 200), opt('line', 'Line weight', 35)], F),
  spec('knit-fairisle', 'Fair Isle', KNIT, 13, { Ground: '#EDE4D0', 'Yarn 1': '#2F4156', 'Yarn 2': '#9A4636', 'Yarn 3': '#6B7F5E' }, [opt('stitch', 'Stitch gap', 25)], { ...F, previewScale: 1.25 }),
  spec('knit-birdseye', 'Birdseye knit', KNIT, 10, { Ground: '#2B2F38', Yarn: '#D9D1C0' }, [opt('stitch', 'Stitch gap', 25), opt('every', 'Spacing', 4, 2, 6, '')], { ...F, previewScale: 1.7 }),
  spec('knit-zigzag', 'Zigzag knit', KNIT, 14, { 'Yarn 1': '#EFE5D0', 'Yarn 2': '#B9683F', 'Yarn 3': '#37505A', 'Yarn 4': '#D9A95B' }, [opt('stitch', 'Stitch gap', 25), opt('rise', 'Zigzag height', 50)], { ...F, previewScale: 1.2 }),

  spec('fur-leopard', 'Leopard fur', ANIMAL, 24, { Ground: '#CFA672', Rosette: '#241A14', Centre: '#A26F3D' }, [opt('spots', 'Rosettes', 46, 16, 110, ''), opt('size', 'Size', 55), opt('broken', 'Broken edges', 55)]),
  spec('fur-cheetah', 'Cheetah fur', ANIMAL, 20, { Ground: '#D9B787', Spot: '#2A1E16' }, [opt('spots', 'Spots', 110, 40, 220, ''), opt('size', 'Size', 50), opt('variation', 'Size variation', 65)]),
  spec('fur-zebra', 'Zebra hide', ANIMAL, 34, { Ground: '#F2ECDF', Stripe: '#1D1B1B' }, [opt('stripes', 'Stripes', 8, 3, 16, ''), opt('flow', 'Flow', 55), opt('weight', 'Stripe weight', 50)]),
  spec('fur-tiger', 'Tiger fur', ANIMAL, 36, { Ground: '#C47A33', Stripe: '#1C1512', Light: '#E3BE86' }, [opt('stripes', 'Stripes', 9, 4, 16, ''), opt('flow', 'Flow', 50), opt('weight', 'Stripe weight', 42)]),
  spec('skin-python', 'Python skin', ANIMAL, 26, { Gap: '#2C2822', Scale: '#C9BA97', Marking: '#4A3D2E', 'Light scale': '#E9DFC8' }, [opt('rows', 'Scale rows', 34, 18, 54, ''), opt('marks', 'Marking size', 50)]),
  spec('hide-cow', 'Cow hide', ANIMAL, 48, { Ground: '#F3EDE1', Patch: '#2A211D' }, [opt('cover', 'Patch cover', 45), opt('size', 'Patch size', 55), opt('edge', 'Hair edge', 45)]),

  spec('camo-field', 'Field camo', CAMO, 44, { Ground: '#A39B72', 'Shape 1': '#5C6844', 'Shape 2': '#6B4E37', 'Shape 3': '#26281F' }, [opt('size', 'Shape size', 50), opt('ragged', 'Ragged edges', 45)]),
  spec('camo-dune', 'Dune camo', CAMO, 44, { Ground: '#D3C09A', 'Shape 1': '#B39A71', 'Shape 2': '#8A7255', 'Shape 3': '#E8DCC0' }, [opt('size', 'Shape size', 50), opt('ragged', 'Ragged edges', 35)]),
  spec('camo-jungle', 'Tiger camo', CAMO, 40, { Ground: '#8F9166', 'Stripe 1': '#4C5A38', 'Stripe 2': '#6A4F35', 'Stripe 3': '#1D1F19' }, [opt('size', 'Stripe size', 50), opt('ragged', 'Ragged edges', 50)]),
  spec('camo-marsh', 'Marsh camo', CAMO, 34, { Ground: '#BDAE86', 'Spot 1': '#6F7750', 'Spot 2': '#7A5638', 'Spot 3': '#3B3D2C' }, [opt('spots', 'Spots', 60, 24, 120, ''), opt('size', 'Spot size', 50)]),
  spec('camo-shard', 'Shard camo', CAMO, 40, { Ground: '#8D9189', 'Shard 1': '#5B6159', 'Shard 2': '#B9BAB0', 'Shard 3': '#2B2E2D' }, [opt('shards', 'Shards', 22, 10, 50, ''), opt('rain', 'Rain marks', 35)]),

  spec('dot-polka', 'Polka dot', ORNAMENT, 6, { Ground: '#28344A', Dot: '#EFE8D8' }, [opt('size', 'Dot size', 42, 10, 90), opt('dots', 'Dots', 2, 1, 6, '')], { ...F, previewScale: 1.3 }),
  spec('dot-pin', 'Pin dot', ORNAMENT, 5, { Ground: '#6A2F37', Dot: '#F0E4D0' }, [opt('size', 'Dot size', 22, 8, 70), opt('dots', 'Dots', 4, 1, 8, '')], { ...F, previewScale: 1.6 }),
  spec('print-foulard', 'Foulard', ORNAMENT, 7, { Ground: '#24344C', Medallion: '#D8C08D', Centre: '#8E3B3A', Leaf: '#E9E1CE' }, [opt('size', 'Motif size', 55, 25, 90), opt('petals', 'Petals', 8, 5, 12, '')], { ...F, previewScale: 1.2 }),
  spec('print-paisley', 'Paisley print', ORNAMENT, 22, { Ground: '#3A1F26', Outline: '#D9B97E', Fill: '#7F3035', Detail: '#EFE3CB' }, [opt('size', 'Motif size', 60, 30, 90), opt('fill', 'Small flowers', 60)], F),
  spec('print-bandana', 'Bandana print', ORNAMENT, 27, { Ground: '#1D2B4A', Print: '#F4EFE4' }, [opt('size', 'Motif size', 60, 35, 90), opt('dots', 'Dot lines', 60)], F),
  spec('print-damask', 'Damask', ORNAMENT, 18, { Ground: '#2F3B35', Ornament: '#56685C', Highlight: '#8C9C86' }, [opt('size', 'Motif size', 62, 35, 90)], F),
  spec('print-ogee', 'Ogee trellis', ORNAMENT, 9, { Ground: '#EFE7D6', Trellis: '#3F5A55', Motif: '#B0694A' }, [opt('line', 'Line weight', 35), opt('size', 'Motif size', 50)], { ...F, previewScale: 1.1 }),
  spec('print-leaf', 'Trailing leaf', ORNAMENT, 24, { Ground: '#1F2F29', Leaf: '#7C9270', 'Second leaf': '#B9B48A', Stem: '#4E6650' }, [opt('size', 'Leaf size', 55, 25, 90), opt('stems', 'Stems', 4, 2, 6, '')]),
  spec('print-palm', 'Palm leaf', ORNAMENT, 44, { Ground: '#EDE5D2', Leaf: '#3F5D4C', 'Second leaf': '#8FA07E', Shadow: '#D5CBB2' }, [opt('leaves', 'Leaves', 9, 4, 18, ''), opt('size', 'Leaf size', 60, 30, 95)]),
  spec('print-scales', 'Overlapping waves', ORNAMENT, 18, { Ground: '#EFE8D8', Wave: '#27446B' }, [opt('rings', 'Rings', 4, 2, 6, ''), opt('weight', 'Ring weight', 45, 15, 75)], { ...F, previewScale: 1.3 }),
  spec('print-ikat', 'Ikat', ORNAMENT, 18, { Ground: '#ECE3D0', 'Colour 1': '#2C4B63', 'Colour 2': '#B65A3C', 'Colour 3': '#D9AE61' }, [opt('blur', 'Yarn blur', 55), opt('yarns', 'Yarns', 64, 32, 96, '')]),

  spec('graphic-links', 'Link lattice', GRAPHIC, 9, { Ground: '#2A3036', Link: '#B7BDB8', 'Second link': '#6E7B80' }, [opt('size', 'Link size', 60, 30, 90), opt('line', 'Line weight', 40)], F),
  spec('graphic-wavy-check', 'Wavy check', GRAPHIC, 32, { Ground: '#F0EADC', Check: '#222B3A' }, [opt('checks', 'Checks', 5, 2, 12, ''), opt('warp', 'Wave', 50)], F),
  spec('graphic-contour', 'Contour map', GRAPHIC, 46, { Ground: '#22282A', Line: '#CFCBB0' }, [opt('lines', 'Lines', 12, 5, 24, ''), opt('weight', 'Line weight', 30), opt('detail', 'Terrain', 40)]),
  spec('graphic-liquid', 'Liquid lines', GRAPHIC, 40, { Ground: '#EFEADF', Line: '#1E1E20' }, [opt('lines', 'Lines', 14, 5, 30, ''), opt('weight', 'Line weight', 50, 15, 85), opt('flow', 'Flow', 55)]),
  spec('graphic-halftone', 'Halftone fade', GRAPHIC, 30, { Ground: '#D8D3C7', Dot: '#27282B' }, [opt('dots', 'Dots', 24, 10, 40, ''), opt('strength', 'Strength', 60)], F),
  spec('graphic-moto', 'Moto chevron', GRAPHIC, 24, { Ground: '#1D1E21', 'Colour 1': '#B8452F', 'Colour 2': '#E8E0CF' }, [opt('width', 'Band width', 50, 15, 85), opt('slant', 'Slant', 55, 15, 100)], F),

  spec('dye-mineral', 'Mineral wash', DYE, 52, { Dark: '#3E444B', Light: '#A9AEB0' }, [opt('size', 'Cloud size', 50), opt('contrast', 'Contrast', 50)]),
  spec('dye-cloud', 'Cloud dye', DYE, 58, { 'Colour 1': '#E9E2D2', 'Colour 2': '#9DB0B4', 'Colour 3': '#4C6680' }, [opt('size', 'Cloud size', 60), opt('contrast', 'Contrast', 50)]),
  spec('dye-spiral', 'Spiral dye', DYE, 58, { 'Colour 1': '#F0E7D4', 'Colour 2': '#D08B4C', 'Colour 3': '#8D4038', 'Colour 4': '#2F4858' }, [opt('arms', 'Arms', 3, 1, 6, ''), opt('twist', 'Twist', 50), opt('bleed', 'Bleed', 55)]),
  spec('dye-shibori', 'Shibori lines', DYE, 26, { Dye: '#233B5E', Cloth: '#E8E6DC' }, [opt('lines', 'Lines', 7, 3, 14, ''), opt('bleed', 'Bleed', 50)]),
  spec('dye-marble', 'Marble ink', DYE, 44, { Base: '#E9E3D7', Vein: '#3E4144', 'Soft vein': '#B4AC9E' }, [opt('veins', 'Veins', 5, 2, 10, ''), opt('flow', 'Flow', 55), opt('weight', 'Vein weight', 40)]),
  spec('texture-neps', 'Neps', DYE, 18, { 'Fleck 1': '#E9DFC9', 'Fleck 2': '#8F4B3A', 'Fleck 3': '#3F5668' }, [opt('flecks', 'Flecks', 160, 40, 360, ''), opt('size', 'Fleck size', 55), opt('long', 'Fleck length', 35)], { background: undefined }),
  spec('texture-spray', 'Spray mist', DYE, 40, { Mist: '#E9E2D3' }, [opt('amount', 'Amount', 45), opt('size', 'Drop size', 35), opt('patchy', 'Patchiness', 60)], { background: undefined, minColors: 1, maxColors: 1 }),
];

interface Tile { kind: string; size: number; out: PatternPrimitive[]; put(d: string, fill: number, x: number, y: number, reach: number, rotate?: number, scale?: number, extra?: Partial<Extract<PatternPrimitive, { tag: 'path' }>>): void; random(): number; seed: number; n(key: string): number; p(key: string): number; colors: string[]; style: string }
type Band = [ink: number, width: number];
const NONE = 'none' as const, rad = Math.PI / 180;

/** Yarn-dyed cloth. Warp shows on a twill diagonal over the weft; matching crossings stay solid. */
function cloth(out: PatternPrimitive[], warp: Band[], weft: Band[], wide: number, tall: number, period: number, cover = .5) {
  const place = (bands: Band[], length: number) => { const total = bands.reduce((sum, band) => sum + band[1], 0), byInk = new Map<number, [number, number][]>(); let at = 0; for (const [ink, width] of bands) { const start = at / total * length; at += width; if (width > 0) (byInk.get(ink) ?? byInk.set(ink, []).get(ink)!).push([start, at / total * length]); } return byInk; };
  const rows = place(weft, tall), step = tall / Math.max(1, Math.round(tall / period));
  for (const [ink, list] of rows) if (ink) out.push(shape(list.map(([a, b]) => `M0 ${f(a)}H${f(wide)}V${f(b)}H0Z`).join(''), ink));
  const run = (Math.max(1, Math.round(wide / step)) * step) / wide;
  for (const [ink, list] of place(warp, wide)) {
    const parts: string[] = [], thick = step * cover;
    for (const [a, b] of list) { const ya = a * run, yb = b * run; for (let k = Math.floor((-yb - thick) / step); k <= Math.ceil((tall - ya) / step); k++) { const y = k * step; if (y + yb + thick < 0 || y + ya > tall) continue; parts.push(`M${f(a)} ${f(y + ya)}L${f(b)} ${f(y + yb)}V${f(y + yb + thick)}L${f(a)} ${f(y + ya + thick)}Z`); } }
    out.push(shape(parts.join(''), ink));
  }
}
const mirrored = (bands: Band[]): Band[] => [...bands, ...bands.slice(1, -1).reverse()];
const times = (count: number, bands: Band[]): Band[] => Array.from({ length: count }, () => bands).flat();
/** Fine twill for checks: 1.6 mm to 5 mm across, whatever the repeat. */
const twillStep = (size: number, cm: number, weaveSize: number) => size / cm * (.16 + weaveSize * .34);

/** A curled drop, built around its spine so every inner line keeps an even distance from the edge. */
function drop(inset = 0, curl = 1) {
  const left: [number, number][] = [], right: [number, number][] = []; let x = 0, y = .95, heading = -Math.PI / 2 - .35;
  for (let i = 0; i <= 26; i++) {
    const s = i / 26, w = (s < .34 ? Math.sin(s / .34 * Math.PI / 2) ** .72 : Math.max(0, 1 - ((s - .34) / .66)) ** .82) * .56 - inset;
    if (w > .012) { left.push([x + Math.sin(heading) * w, y - Math.cos(heading) * w]); right.push([x - Math.sin(heading) * w, y + Math.cos(heading) * w]); }
    heading += (.012 + s ** 2 * .3) * curl; x += Math.cos(heading) * .083; y += Math.sin(heading) * .083;
  }
  return left.length < 3 ? '' : smoothRound([...left, ...right.reverse()]);
}
const smoothRound = (points: [number, number][]) => { const r = (v: number) => Math.round(v * 1000) / 1000, mid = (a: [number, number], b: [number, number]) => `${r((a[0] + b[0]) / 2)} ${r((a[1] + b[1]) / 2)}`; return `M${mid(points[points.length - 1], points[0])}` + points.map((p, i) => `Q${r(p[0])} ${r(p[1])} ${mid(p, points[(i + 1) % points.length])}`).join('') + 'Z'; };
const PETAL = 'M0 0C.3 -.22 .34 -.72 0 -1C-.34 -.72 -.3 -.22 0 0Z', LEAF = 'M0 0C.24 -.2 .3 -.62 0 -1C-.3 -.62 -.24 -.2 0 0Z', SPLIT = 'M.018 -.04C.24 -.22 .3 -.62 .018 -.97ZM-.018 -.04C-.24 -.22 -.3 -.62 -.018 -.97Z';
function flower(t: Tile, x: number, y: number, r: number, petals: number, ink: number, centre: number, ground: number, rotate = 0) {
  for (let i = 0; i < petals; i++) t.put(PETAL, ink, x, y, r, rotate + i / petals * 360, r);
  if (ground >= 0) for (let i = 0; i < petals; i++) { const a = (rotate + i / petals * 360 - 90) * rad; t.put(PETAL, ground, x + Math.cos(a) * r * .34, y + Math.sin(a) * r * .34, r, rotate + i / petals * 360, r * .42); }
  t.put(circlePath(0, 0, .2), centre, x, y, r * .2, 0, r);
}
/** Knitted colourwork: one V per stitch, in the yarn its chart cell calls for. */
function stitches(t: Tile, columns: number, rows: number, ink: (x: number, y: number) => number) {
  const w = t.size / columns, h = w * .82, gap = .02 + t.p('stitch') * .16, byInk = new Map<number, string[]>();
  for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
    const colour = ink(x, y); if (!colour) continue;
    const list = byInk.get(colour) ?? byInk.set(colour, []).get(colour)!, l = x * w, m = l + w / 2, r = l + w, top = y * h, g = w * gap / 2, slant = h * .55, tall = h * (1 - gap * .7);
    for (const lift of y ? [0] : [0, rows * h]) list.push(`M${f(l + g)} ${f(top + lift - slant / 2)}L${f(m - g / 2)} ${f(top + lift + slant / 2)}V${f(top + lift + slant / 2 + tall)}L${f(l + g)} ${f(top + lift - slant / 2 + tall)}ZM${f(r - g)} ${f(top + lift - slant / 2)}L${f(m + g / 2)} ${f(top + lift + slant / 2)}V${f(top + lift + slant / 2 + tall)}L${f(r - g)} ${f(top + lift - slant / 2 + tall)}Z`);
  }
  for (const [colour, list] of byInk) t.out.push(shape(list.join(''), colour));
  return { height: rows * h };
}
export function dyed(t: Tile, field: (u: number, v: number) => number, steps: number, res = 110) {
  const values = sampleField(field, res);
  for (let k = 1; k <= steps; k++) t.out.push(shape(isoPath(values, res, t.size, (k - .5) / steps), k));
  return { blend: steps };
}
const bars = (t: Tile, spans: [number, number][], ink: number, across = true, extra = {}) => t.out.push(shape(spans.map(([a, b]) => across ? `M0 ${f(a)}H${f(t.size)}V${f(b)}H0Z` : `M${f(a)} 0H${f(b)}V${f(t.size)}H${f(a)}Z`).join(''), ink, extra));

/** Draws one of the patterns above, or returns nothing when the id is not one of them. */
export function textileTile(kind: string, t: Tile) {
  const drawn = TEXTILE_IDS.has(kind) ? draw(kind, t) : undefined;
  return drawn && age(t, drawn);
}
const TEXTILE_IDS = new Set(TEXTILE_SPECS.map(item => item.id));
type Drawn = { width?: number; height?: number; blend?: number };
function age(t: Tile, drawn: Drawn): Drawn {
  const { size, out, seed } = t, tall = drawn.height ?? size, stretch = `scale(1 ${Math.round(tall / size * 1000) / 1000})`, wear = t.p('wear') || 0, flecks = kindHas(t, 'flecks') ? t.p('flecks') : 0;
  if (wear) out.push(shape(isoPath((u, v) => fbm(u, v, 5, 2, seed + 71) * .45 + periodic(u, v, 46, seed + 73) * .55, 140, size, .82 - wear * .3), 0, { transform: stretch }));
  if (flecks) { const parts: string[] = []; for (let i = 0; i < flecks * 500; i++) { const l = size * (.008 + latticeHash(i, 3, seed) * .012), x = latticeHash(i, 1, seed) * (size - l), y = l + latticeHash(i, 2, seed) * (size - l * 2), lean = (latticeHash(i, 4, seed) - .5) * l; parts.push(`M${f(x)} ${f(y)}L${f(x + l)} ${f(y + lean)}L${f(x + l * .9)} ${f(y + lean + l * .16)}L${f(x)} ${f(y + l * .14)}Z`); } out.push(shape(parts.join(''), 0, { transform: stretch })); }
  return drawn;
}
/** `flecks` counts flecks on Neps, and is a share everywhere else. */
const kindHas = (t: Tile, key: string) => t.kind !== 'texture-neps' && Number.isFinite(t.n(key));
function draw(kind: string, t: Tile): Drawn | undefined {
  const { size, out, put, random, seed, n, p, colors } = t, res = Math.min(160, Math.max(90, Math.round(size / 2)));
  const whole = (key: string) => Math.max(1, Math.round(n(key)));
  switch (kind) {
    case 'stripe-breton': { const k = whole('repeats'), step = size / k, w = step * p('width'); bars(t, Array.from({ length: k }, (_, i) => [i * step + (step - w) / 2, i * step + (step + w) / 2]), 1); return {}; }
    case 'stripe-even': {
      const k = whole('repeats'), turn = Math.round(n('turn') / 45) * 45, step = size / k, w = step * p('width');
      if (turn === 45) { const parts: string[] = []; for (let i = -k; i < k * 2; i++) { const y = i * step; parts.push(`M0 ${f(y + size)}L${f(size)} ${f(y)}V${f(y + w)}L0 ${f(y + size + w)}Z`); } out.push(shape(parts.join(''), 1)); }
      else bars(t, Array.from({ length: k }, (_, i) => [i * step, i * step + w]), 1, turn === 0);
      return {};
    }
    case 'stripe-rugby': { const w = size * p('width'), a = (size - w) / 2, e = size * p('edge') * .16; if (e) bars(t, [[a - e * 2, a - e], [a + w + e, a + w + e * 2]], 2); bars(t, [[a, a + w]], 1); return {}; }
    case 'stripe-multi': {
      const bands: Band[] = [[0, 9], [1, 11], [0, 3], [2, 2], [0, 3], [3, 7], [4, 2], [3, 3], [0, 8], [4, 1], [0, 2], [2, 8], [1, 2], [0, 6]], grow = .4 + p('width') * 1.2, scaled = bands.map(([ink, w]): Band => [ink, ink ? w * grow : w]), total = scaled.reduce((s, b) => s + b[1], 0); let at = 0;
      for (const [ink, w] of scaled) { if (ink) bars(t, [[at / total * size, (at + w) / total * size]], ink); at += w; }
      return {};
    }
    case 'stripe-shirt': { const k = whole('repeats'), step = size / k, w = step * p('width') * .8, fine = step * .035; bars(t, Array.from({ length: k }, (_, i) => [i * step + step * .1, i * step + step * .1 + w]), 1, false); bars(t, Array.from({ length: k }, (_, i) => { const x = i * step + step * .1 + w + (step - w) / 2 - fine / 2; return [x, x + fine] as [number, number]; }), 2, false); return {}; }
    case 'stripe-pin': {
      const k = whole('repeats'), step = size / k, w = step * (.02 + p('width') * .16), pitch = size / Math.max(8, Math.round(size / (w * 2.2))), gap = pitch * p('stitch') * .55, parts: string[] = [];
      for (let i = 0; i < k; i++) for (let y = 0; y < size - .01; y += pitch) { const x = (i + .5) * step; parts.push(`M${f(x - w / 2)} ${f(y + w * .35)}L${f(x + w / 2)} ${f(y)}V${f(y + pitch - gap)}L${f(x - w / 2)} ${f(y + pitch - gap + w * .35)}Z`); }
      out.push(shape(parts.join(''), 1)); return {};
    }
    case 'stripe-chalk': {
      const k = whole('repeats'), step = size / k, w = step * (.03 + p('width') * .16), soft = p('soft');
      for (const [grow, opacity] of [[1.7, .22 * soft], [1.25, .4], [.8, 1 - soft * .3]] as const) { const parts: string[] = []; for (let i = 0; i < k; i++) { const x = (i + .5) * step, rows = 70, edge = (j: number, side: number) => x + side * w / 2 * grow * (1 + (latticeHash(j % rows, i * 2 + side, seed) - .5) * soft * 1.5); parts.push('M' + Array.from({ length: rows + 1 }, (_, j) => `${f(edge(j, -1))} ${f(j / rows * size)}`).join('L') + 'L' + Array.from({ length: rows + 1 }, (_, j) => `${f(edge(rows - j, 1))} ${f((rows - j) / rows * size)}`).join('L') + 'Z'); } if (opacity > 0) out.push(shape(parts.join(''), 1, { opacity })); }
      return {};
    }
    case 'stripe-club': {
      const slant = (from: number, to: number, ink: number, extra = {}) => { const parts: string[] = []; for (let i = -1; i <= 1; i++) parts.push(`M0 ${f((i + 1 + from) * size)}L${f(size)} ${f((i + from) * size)}V${f((i + to) * size)}L0 ${f((i + 1 + to) * size)}Z`); out.push(shape(parts.join(''), ink, extra)); };
      const w = p('width') * .8, a = .5 - w / 2, fine = p('fine') * .16; slant(a, a + w, 1); if (fine) { slant(a - fine * 1.8, a - fine * .8, 2); slant(a + w + fine * .8, a + w + fine * 1.8, 2); }
      const rib = twillStep(size, 14, p('weave')), count = Math.round(size / rib), parts: string[] = []; for (let i = 0; i < count; i++) parts.push(`M0 ${f(i * size / count)}H${f(size)}V${f((i + .28) * size / count)}H0Z`); out.push(shape(parts.join(''), 0, { opacity: .35 })); return {};
    }
    case 'check-gingham': { const k = whole('checks'), b = p('balance'), bands = times(k, [[0, 1 - b], [1, b]]); cloth(out, bands, bands, size, size, twillStep(size, 9, p('weave')) * .8); return {}; }
    case 'check-buffalo': { const b = p('balance'), bands: Band[] = [[0, 1 - b], [1, b]]; cloth(out, bands, bands, size, size, twillStep(size, 14, p('weave'))); return {}; }
    case 'check-tattersall': { const w = .03 + p('width') * .16, bands: Band[] = [[0, .25 - w / 2], [1, w], [0, .5 - w], [2, w], [0, .25 - w / 2]]; cloth(out, bands, bands, size, size, twillStep(size, 5, p('weave')) * .7, .6); return {}; }
    case 'check-window': { const w = .012 + p('width') * .09, tall = size * n('tall') / 100, bands = (share: number): Band[] => [[0, .5 - share / 2], [1, share], [0, .5 - share / 2]]; cloth(out, bands(w), bands(w * size / tall), size, tall, twillStep(size, 9, p('weave')), .62); return { height: tall }; }
    case 'check-houndstooth': { const k = whole('checks'), bands = times(k, [[1, 1], [0, 1]]); cloth(out, bands, bands, size, size, size / k / 2, p('balance')); return {}; }
    case 'check-glen': {
      const bands = [...times(6, [[1, 4], [0, 4]]), ...times(12, [[1, 2], [0, 2]])]; cloth(out, bands, bands, size, size, size / 24);
      const w = size * (p('over') * .036); if (w) for (const c of [.25, .75]) { bars(t, [[size * c - w / 2, size * c + w / 2]], 2, true, { opacity: .7 }); bars(t, [[size * c - w / 2, size * c + w / 2]], 2, false, { opacity: .7 }); }
      return {};
    }
    case 'weave-herringbone': {
      const columns = whole('columns') * 2, w = size / columns, step = size / Math.max(6, Math.round(size / twillStep(size, 14, p('weave')) / 1.35)), thick = step * p('balance'), rise = Math.round(w / step) * step || step, parts: string[] = [];
      for (let c = 0; c < columns; c++) { const down = c % 2 === 0, shift = down ? 0 : step / 2; for (let y = -rise - step; y < size + step; y += step) { const a = y + shift + (down ? 0 : rise), b = y + shift + (down ? rise : 0); parts.push(`M${f(c * w)} ${f(a)}L${f((c + 1) * w)} ${f(b)}V${f(b + thick)}L${f(c * w)} ${f(a + thick)}Z`); } }
      out.push(shape(parts.join(''), 1)); return {};
    }
    case 'check-flannel': { const fine = .5 + p('width') * 3, bands = mirrored([[0, 9], [1, 16], [0, 4], [3, fine], [0, 4], [2, 9], [1, 3], [2, 9]]); cloth(out, bands, bands, size, size, twillStep(size, 16, p('weave'))); return {}; }
    case 'check-shadow': {
      const steps = 7, reach = p('fade'), bands: Band[] = [[0, 14]]; for (let i = 0; i < steps; i++) { const share = (i + 1) / (steps + 1); bands.push([1, 2.4 * share * (reach + (1 - reach) * share)], [0, 2.4 * (1 - share)]); }
      bands.push([1, 13]); for (let i = steps - 1; i >= 0; i--) { const share = (i + 1) / (steps + 1); bands.push([0, 2.4 * (1 - share)], [1, 2.4 * share * (reach + (1 - reach) * share)]); }
      bands.push([0, 6], [2, 1.2], [0, 6]); cloth(out, bands, bands, size, size, twillStep(size, 18, p('weave'))); return {};
    }
    case 'check-madras': {
      const warp: Band[] = [[0, 7], [1, 8], [0, 2], [3, 3], [0, 5], [2, 11], [4, 2], [2, 3], [0, 6], [4, 7], [3, 1], [0, 3], [1, 2]], weft: Band[] = [[0, 5], [2, 7], [0, 3], [1, 4], [3, 1], [1, 6], [0, 7], [4, 8], [0, 2], [3, 5], [0, 4], [2, 2]];
      cloth(out, warp, weft, size, size, twillStep(size, 18, p('weave'))); return {};
    }
    case 'check-board': { const k = whole('checks') * 2, w = size / k, parts: string[] = []; for (let y = 0; y < k; y++) for (let x = y % 2; x < k; x += 2) parts.push(`M${f(x * w)} ${f(y * w)}H${f((x + 1) * w)}V${f((y + 1) * w)}H${f(x * w)}Z`); out.push(shape(parts.join(''), 1)); return {}; }

    case 'knit-argyle': {
      const columns = 40, rows = Math.round(40 * n('tall') / 100 / .82 / 2) * 2, w = size / columns, h = w * .82, tall = rows * h, gap = w * .14, line = .6 + p('line') * 2.4, lists: string[][] = [[], [], [], []];
      for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
        const u = (x + .5) / columns, v = (y + .5) / rows, near = (cu: number, cv: number) => { const a = Math.abs(mod(u - cu + .5, 1) - .5), b = Math.abs(mod(v - cv + .5, 1) - .5); return a * 2 + b * 2; };
        const lean = (q: number) => Math.abs(mod(q + .5, 1) - .5) * columns, cross = Math.min(lean(u - v), lean(u + v)) < line / 2, ink = cross ? 3 : near(.5, .5) < .86 ? 1 : near(0, 0) < .86 ? 2 : 0; if (!ink) continue;
        const l = x * w, m = l + w / 2, top = y * h, s = h * .5; for (const lift of y ? [0] : [0, tall]) lists[ink].push(`M${f(l + gap / 2)} ${f(top + lift - s / 2)}L${f(m)} ${f(top + lift + s / 2)}L${f(l + w - gap / 2)} ${f(top + lift - s / 2)}V${f(top + lift - s / 2 + h * .92)}L${f(m)} ${f(top + lift + s / 2 + h * .92)}L${f(l + gap / 2)} ${f(top + lift - s / 2 + h * .92)}Z`);
      }
      lists.forEach((list, ink) => { if (list.length) out.push(shape(list.join(''), ink)); }); return { height: tall };
    }
    case 'knit-fairisle': {
      const fold = (x: number, by: number) => { const m = mod(x, by); return Math.min(m, by - m); };
      return stitches(t, 32, 44, (x, y) => {
        if (y === 1 || y === 19) return x % 2 ? 1 : 0;
        if (y >= 3 && y <= 17) { const a = fold(x, 16), b = Math.abs(y - 10), d = a + b; if (d === 8 || d === 7 && b < 3) return 1; if (a <= 5 && b <= 5 && (Math.abs(a - b) === 1 && a + b > 2 || a === b && a > 2 && a < 5)) return 2; if (d === 0) return 3; const c = fold(x + 8, 16), e = c + (7 - b); return e <= 2 && b > 4 ? 3 : 0; }
        if (y >= 21 && y <= 25) { const z = fold(x, 8), k = y - 21; return k === z || k === z + 1 ? 2 : 0; }
        if (y === 27 || y === 41) return x % 4 < 2 ? 3 : 0;
        if (y >= 29 && y <= 39) { const a = fold(x, 8), b = Math.abs(y - 34); return a + b === 4 || a + b === 0 ? 1 : a + b === 2 ? 3 : b === 5 && a % 2 === 0 ? 2 : 0; }
        return y === 43 ? (x % 2 ? 0 : 1) : 0;
      });
    }
    case 'knit-birdseye': { const e = whole('every'), columns = e * 6, rows = Math.max(2, Math.round(columns / .82 / e / 2) * 2 * Math.max(1, Math.round(e / 2))); return stitches(t, columns, rows, (x, y) => { const k = Math.max(1, Math.round(e / 2)); return y % k ? 0 : mod(x + (Math.floor(y / k) % 2 ? Math.floor(e / 2) : 0), e) === 0 ? 1 : 0; }); }
    case 'knit-zigzag': { const rise = Math.max(1, Math.round(p('rise') * 8)); return stitches(t, 32, 36, (x, y) => { const m = x % 16, z = mod(y + Math.round((m < 8 ? m : 16 - m) * rise / 8), 36); return z < 7 ? 0 : z < 13 ? 1 : z < 15 ? 0 : z < 18 ? 3 : z < 27 ? 2 : z < 29 ? 0 : z < 32 ? 3 : 1; }); }

    case 'fur-leopard': {
      const count = whole('spots'), base = size / Math.sqrt(count) * (.2 + p('size') * .26), broken = p('broken');
      for (const [x, y] of spread(count, size, random)) {
        const r = base * (.72 + random() * .5), long = 1.05 + random() * .35, turn = random() * 60 - 30, wobble = Array.from({ length: 12 }, () => .86 + random() * .28), at = (a: number, k: number): [number, number] => { const q = mod(a / TAU, 1) * 12, i = Math.floor(q), m = q - i, w = wobble[i % 12] * (1 - m) + wobble[(i + 1) % 12] * m; return [Math.cos(a) * r * k * w * long, Math.sin(a) * r * k * w]; };
        put(smoothLoop(Array.from({ length: 12 }, (_, i) => at(i / 12 * TAU, .74))), 2, x, y, r * 1.6, turn);
        const arcs = 2 + Math.floor(random() * 2.4); let a = random() * TAU; const parts: string[] = [];
        for (let i = 0; i < arcs; i++) { const length = TAU / arcs * (1 - (.12 + broken * .34) * (.6 + random() * .8)), steps = 7, outer: [number, number][] = [], inner: [number, number][] = []; for (let s = 0; s <= steps; s++) { const k = s / steps, heavy = .17 + Math.sin(k * Math.PI) * (.2 + random() * .12); outer.push(at(a + k * length, 1 + heavy * .45)); inner.push(at(a + k * length, 1 - heavy)); } parts.push(smoothLoop([...outer, ...inner.reverse()])); a += TAU / arcs; }
        put(parts.join(''), 1, x, y, r * 1.8, turn);
      }
      for (let i = 0; i < count * .8; i++) { const r = base * (.12 + random() * .14); put(blobPath(random, r, .5, 1.3, 7), 1, random() * size, random() * size, r * 2, random() * 180, 1, { opacity: 1 }); }
      return {};
    }
    case 'fur-cheetah': { const count = whole('spots'), base = size / Math.sqrt(count) * (.14 + p('size') * .26), vary = p('variation'); for (const [x, y] of spread(count, size, random)) { const r = base * (1 - vary * .55 + random() * vary * .95); put(blobPath(random, r, .42, 1.05 + random() * .35, 8), 1, x, y, r * 1.9, random() * 70 - 35); } return {}; }
    case 'fur-zebra': {
      const k = whole('stripes'), flow = p('flow'), weight = p('weight');
      out.push(shape(isoPath((u, v) => { const bend = (periodic(u, v, 3, seed) - .5) * (.6 + flow * 2.6) + (periodic(u, v, 6, seed + 4) - .5) * flow * .9, taper = (stretched(u, v, 5, 4, seed + 9) - .5) * 1.5 + (stretched(u, v, 11, k * 2, seed + 12) - .5) * .5; return Math.sin(TAU * (k * v + bend + Math.sin(TAU * u) * .55)) + taper - (.55 - weight * 1.1); }, 180, size, 0), 1)); return {};
    }
    case 'fur-tiger': {
      const k = whole('stripes'), flow = p('flow'), weight = p('weight'), bend = (u: number, v: number) => (fbm(u, v, 3, 2, seed) - .5) * flow * 2 + Math.sin(TAU * u) * flow * .5;
      out.push(shape(isoPath((u, v) => fbm(u, v, 2, 2, seed + 40), 90, size, .58), 2, { opacity: .55 }));
      out.push(shape(isoPath((u, v) => Math.sin(TAU * (k * v + bend(u, v))) * .8 + (stretched(u, v, 4, k * 2, seed + 5) - .5) * 2.7 + (stretched(u, v, 9, k * 3, seed + 8) - .5) * .7 - (1.25 - weight * 1.5), 170, size, 0), 1)); return {};
    }
    case 'skin-python': {
      const rows = Math.round(n('rows') / 2) * 2, columns = Math.round(rows * .72 / 2) * 2, w = size / columns, h = size / rows, lists: string[][] = [[], [], [], []], reach = .16 + p('marks') * .2;
      for (let row = 0; row < rows; row++) for (let c = 0; c < columns; c++) {
        const x = (c + (row % 2 ? .5 : 0)) * w, y = (row + .5) * h, u = x / size, v = y / size, a = Math.abs(fract(u * 2) - .5) * 2, b = Math.abs(fract(v * 2) - .5) * 2, a2 = 1 - a, b2 = 1 - b, wob = (fbm(u, v, 7, 2, seed) - .5) * .5, d = Math.min(a * .9 + b * .8, a2 * .9 + b2 * .8) + wob, ink = d < reach * .85 ? 1 : d < reach * 1.75 ? 2 : d < reach * 2.1 ? 3 : (latticeHash(row, c, seed) > .86 ? 3 : 1);
        for (const ox of c ? [0] : [0, size]) for (const oy of row ? row === rows - 1 ? [0, -size] : [0] : [0, size]) lists[ink].push(`M${f(x + ox)} ${f(y + oy - h * .93)}Q${f(x + ox + w * .46)} ${f(y + oy - h * .35)} ${f(x + ox + w * .42)} ${f(y + oy + h * .1)}Q${f(x + ox + w * .2)} ${f(y + oy + h * .8)} ${f(x + ox)} ${f(y + oy + h * .86)}Q${f(x + ox - w * .2)} ${f(y + oy + h * .8)} ${f(x + ox - w * .42)} ${f(y + oy + h * .1)}Q${f(x + ox - w * .46)} ${f(y + oy - h * .35)} ${f(x + ox)} ${f(y + oy - h * .93)}Z`);
      }
      lists.forEach((list, ink) => { if (list.length) out.push(shape(list.join(''), ink)); }); return {};
    }
    case 'hide-cow': { const cells = Math.round(6 - p('size') * 3.4), edge = p('edge'); out.push(shape(isoPath((u, v) => fbm(u, v, cells, 3, seed) + (periodic(u, v, 34, seed + 3) - .5) * edge * .07, 170, size, .73 - p('cover') * .3), 1)); return {}; }

    case 'camo-field': case 'camo-dune': case 'camo-jungle': {
      const jungle = kind === 'camo-jungle', cells = Math.max(2, Math.round((jungle ? 5 : 6) - p('size') * 3)), rough = p('ragged'), wide = jungle ? 1 : kind === 'camo-dune' ? .5 : .8;
      const layer = (k: number, level: number) => out.push(shape(isoPath((u, v) => { const s = seed + k * 101, wu = u + (periodic(u, v, 6, s + 1) - .5) * .09, wv = v + (periodic(u, v, 6, s + 2) - .5) * .06, x = Math.max(2, Math.round(cells * wide)), y = jungle ? cells * 5 : Math.round(cells * 1.5); return stretched(wu, wv, x, y, s) * .56 + stretched(wu, wv, x * 2, y * 2, s + 3) * .28 + stretched(wu, wv, x * 5, y * 4, s + 4) * (.06 + rough * .2) + .08 * (1 - rough); }, 160, size, level), k));
      layer(1, .52); layer(2, kind === 'camo-dune' ? .62 : .59); layer(3, .63); return {};
    }
    case 'camo-marsh': {
      const count = whole('spots'), base = size / Math.sqrt(count) * (.2 + p('size') * .4), points = spread(count, size, random);
      points.forEach(([x, y], i) => { const ink = 1 + i % 3, r = base * (ink === 1 ? 1.15 : ink === 2 ? .85 : .6) * (.7 + random() * .6); put(blobPath(random, r, .55, 1.25 + random() * .5, 9), ink, x, y, r * 2.2, random() * 80 - 40); for (let k = 0; k < 2; k++) { const q = r * (.16 + random() * .2), a = random() * TAU; put(blobPath(random, q, .4, 1.3, 7), ink, x + Math.cos(a) * r * 1.8, y + Math.sin(a) * r * 1.4, q * 2, random() * 90); } });
      return {};
    }
    case 'camo-shard': {
      const count = whole('shards'), base = size / Math.sqrt(count);
      spread(count, size, random).forEach(([x, y], i) => { const ink = 1 + i % 3, long = base * (ink === 3 ? .5 : .85) * (.8 + random() * .5), w = base * (ink === 3 ? .24 : .46) * (.7 + random() * .6), k = () => .55 + random() * .5; put(`M${f(-long)} ${f(-w * k())}L${f(-long * .2)} ${f(-w * k())}L${f(long * k())} ${f(-w * .4)}L${f(long)} ${f(w * k())}L${f(long * .1)} ${f(w * k())}L${f(-long * k())} ${f(w * .5)}Z`, ink, x, y, long * 1.3, Math.round(random() * 5) * 30 + 15); });
      const rain = Math.round(p('rain') * 260), parts: string[] = []; for (let i = 0; i < rain; i++) { const x = random() * size, y = random() * size * .94, l = size * (.012 + random() * .02); parts.push(`M${f(x)} ${f(y)}h${f(size * .003)}l${f(-size * .003)} ${f(l)}h${f(-size * .003)}Z`); } if (rain) out.push(shape(parts.join(''), 3)); return {};
    }

    case 'dot-polka': case 'dot-pin': { const k = whole('dots'), step = size / k, r = step * p('size') * .42, parts: string[] = []; for (let y = 0; y <= k * 2; y++) for (let x = 0; x <= k; x++) parts.push(circlePath((x + (y % 2 ? .5 : 0)) * step, y * step / 2, r * .82)); out.push(shape(parts.join(''), 1)); return {}; }
    case 'print-foulard': {
      const r = size * .3 * p('size') * 1.15, petals = whole('petals');
      for (const [u, v] of [[.25, .25], [.75, .75]]) { const x = u * size, y = v * size; flower(t, x, y, r, petals, 1, 2, 0); for (let i = 0; i < petals; i++) { const a = (i + .5) / petals * TAU - Math.PI / 2; put(circlePath(0, 0, r * .07), 3, x + Math.cos(a) * r * .92, y + Math.sin(a) * r * .92, r * .1); } put(circlePath(0, 0, r * .08), 3, x, y, r * .1); }
      for (const [u, v] of [[.75, .25], [.25, .75]]) for (let i = 0; i < 4; i++) put(LEAF, 3, u * size, v * size, r * .5, i * 90, r * .46);
      return {};
    }
    case 'print-paisley': {
      const r = size * .33 * (.45 + p('size') * .9), fill = p('fill');
      for (const [u, v, turn] of [[.27, .27, 28], [.77, .77, 208]]) {
        const x = u * size, y = v * size, c = Math.cos(turn * rad), s = Math.sin(turn * rad), local = (a: number, b: number): [number, number] => [x + (a * c - b * s) * r, y + (a * s + b * c) * r];
        put(drop(-.13), 1, x, y, r * 1.5, turn, r); put(drop(-.1), 0, x, y, r * 1.5, turn, r); put(drop(-.02), 1, x, y, r * 1.4, turn, r); put(drop(.02), 2, x, y, r * 1.4, turn, r); put(drop(.13), 3, x, y, r * 1.3, turn, r); put(drop(.155), 0, x, y, r * 1.3, turn, r);
        const edge = beads(-.065, 34); for (const [a, b] of edge) { const [px, py] = local(a, b); put(circlePath(0, 0, r * .022), 3, px, py, r * .03); }
        for (const [a, b] of beads(.075, 24)) { const [px, py] = local(a, b); put(circlePath(0, 0, r * .026), 1, px, py, r * .03); }
        const [fx, fy] = local(-.1, .42); flower(t, fx, fy, r * .3, 8, 1, 3, 2, turn); const [gx, gy] = local(-.2, -.02); flower(t, gx, gy, r * .15, 6, 3, 1, -1, turn);
        for (const [a, b, q] of [[-.17, -.24, .1], [-.09, -.4, .07]]) { const [px, py] = local(a, b); put(LEAF, 1, px, py, r * q * 2, turn + 15, r * q * 2); }
      }
      if (fill > 0) for (const [u, v] of [[.77, .25], [.27, .77]]) {
        const x = u * size, y = v * size, q = size * .085 * (.5 + fill * .8);
        for (let i = 0; i < 4; i++) { const a = i * 90 + 45; put(SPLIT, 1, x + Math.sin(a * rad) * q * .75, y - Math.cos(a * rad) * q * .75, q, a, q * .8); }
        flower(t, x, y, q, 8, 3, 1, 2); for (let i = 0; i < 4; i++) { const a = i * 90 * rad; put(circlePath(0, 0, q * .08), 1, x + Math.cos(a) * q * 1.35, y + Math.sin(a) * q * 1.35, q * .1); }
      }
      return {};
    }
    case 'print-bandana': {
      const r = size * .15 * (.55 + p('size') * .8), mid = size / 2;
      for (let i = 0; i < 4; i++) { const a = i * 90 + 45, x = mid + Math.cos(a * rad) * size * .3, y = mid + Math.sin(a * rad) * size * .3, turn = i * 90 + 135; put(drop(-.12), 1, x, y, r * 1.5, turn, r); put(drop(-.08), 0, x, y, r * 1.5, turn, r); put(drop(0), 1, x, y, r * 1.4, turn, r); put(drop(.07), 0, x, y, r * 1.4, turn, r); put(drop(.14), 1, x, y, r * 1.3, turn, r); put(drop(.19), 0, x, y, r * 1.3, turn, r); const c = Math.cos(turn * rad), s = Math.sin(turn * rad); flower(t, x + (-.1 * c - .42 * s) * r, y + (-.1 * s + .42 * c) * r, r * .24, 6, 1, 1, 0, turn); }
      const burst = (x: number, y: number, q: number) => { for (let i = 0; i < 12; i++) put(PETAL, 1, x, y, q * 1.1, i * 30, q); for (let i = 0; i < 12; i++) { const a = i * 30 * rad; put(PETAL, 0, x + Math.sin(a) * q * .36, y - Math.cos(a) * q * .36, q, i * 30, q * .5); } put(circlePath(0, 0, q * .3), 0, x, y, q * .3); put(circlePath(0, 0, q * .24), 1, x, y, q * .3); put(circlePath(0, 0, q * .1), 0, x, y, q * .2); for (let i = 0; i < 12; i++) { const a = (i + .5) * 30 * rad; put(circlePath(0, 0, q * .055), 1, x + Math.cos(a) * q * 1.08, y + Math.sin(a) * q * 1.08, q * .08); } };
      burst(mid, mid, size * .125); burst(0, 0, size * .12);
      for (const [x, y] of [[mid, 0], [0, mid]]) { for (let i = 0; i < 4; i++) put(SPLIT, 1, x, y, size * .11, i * 90 + 45, size * .1); put(circlePath(0, 0, size * .016), 1, x, y, size * .02); for (let i = 0; i < 4; i++) { const a = i * 90 * rad; put(circlePath(0, 0, size * .009), 1, x + Math.cos(a) * size * .06, y + Math.sin(a) * size * .06, size * .01); } }
      const dots = Math.round(p('dots') * 22); for (let i = 0; i < 4; i++) { const a = i * 90 * rad; for (let k = 0; k < dots; k++) { const d = .17 + .2 * k / Math.max(1, dots - 1), side = (k % 2 ? 1 : -1) * .012; put(circlePath(0, 0, size * .0055), 1, mid + (Math.cos(a) * d - Math.sin(a) * side) * size, mid + (Math.sin(a) * d + Math.cos(a) * side) * size, size * .01); } }
      return {};
    }
    case 'print-damask': {
      const k = size * (.4 + p('size') * .32), tall = size * 1.5;
      for (const [u, v] of [[.5, .25], [0, .75], [1, .75]]) {
        const x = u * size, y = v * tall, leaf = (a: number, b: number, turn: number, q: number, ink = 1) => { for (const side of [-1, 1]) for (const oy of [-1, 0, 1]) out.push(shape(ink === 2 ? SPLIT : LEAF, ink, { transform: `translate(${f(x + side * a * k)} ${f(y + b * k + oy * tall)}) rotate(${side * turn}) scale(${f(q * k * 10) / 10})` })); };
        for (const [a, b, turn, q] of [[.03, .02, 0, .62], [.05, .1, 32, .56], [.06, .2, 64, .52], [.06, .34, 98, .46], [.05, .48, 132, .42], [.0, .5, 172, .4], [.36, .02, -28, .3], [.44, .2, 20, .26], [.36, .42, 78, .24]]) { leaf(a, b, turn, q); leaf(a, b, turn, q * .72, 2); }
        for (const oy of [-1, 0, 1]) { for (const [cy, q, ink] of [[.26, .13, 0], [.26, .1, 2], [.26, .055, 0], [-.68, .035, 1], [-.77, .022, 1], [.95, .03, 1]]) out.push(shape(circlePath(0, 0, q * k), ink, { transform: `translate(${f(x)} ${f(y + cy * k + oy * tall)})` })); }
      }
      return { height: tall };
    }
    case 'print-ogee': {
      const tall = size * 1.5, w = size * (.012 + p('line') * .05), half = size / 2, curve = (x0: number, side: number) => `M${f(x0)} 0C${f(x0)} ${f(tall * .14)} ${f(x0 + side * half)} ${f(tall * .36)} ${f(x0 + side * half)} ${f(tall / 2)}S${f(x0)} ${f(tall * .86)} ${f(x0)} ${f(tall)}`;
      for (const [d, ink, wide] of [[curve(0, 1) + curve(size, -1), 1, w * 3.2], [curve(0, 1) + curve(size, -1), 0, w * 1.5]] as const) out.push(shape(d, NONE as unknown as number, { stroke: ink, strokeWidth: wide }));
      const q = size * .12 * (.6 + p('size')); for (const [x, y] of [[half, 0], [half, tall], [0, tall / 2], [size, tall / 2]]) { for (let i = 0; i < 8; i++) out.push(shape(i % 2 ? LEAF : PETAL, i % 2 ? 1 : 2, { transform: `translate(${f(x)} ${f(y)}) rotate(${i * 45}) scale(${f(q * (i % 4 === 0 ? 1.5 : i % 2 ? .75 : 1.1))})` })); out.push(shape(circlePath(0, 0, q * .16), 0, { transform: `translate(${f(x)} ${f(y)})` })); }
      return { height: tall };
    }
    case 'print-leaf': {
      const stems = whole('stems'), step = size / stems, q = step * (.3 + p('size') * .5);
      for (let i = 0; i < stems; i++) {
        const x0 = (i + .5) * step, phase = random() * TAU, sway = step * .16, at = (v: number) => x0 + Math.sin(v * TAU + phase) * sway, up = i % 2 ? 1 : -1, ink = 1 + i % 2, points = Array.from({ length: 25 }, (_, k) => `${f(at(k / 24))} ${f(k / 24 * size)}`);
        out.push(shape('M' + points.join('L'), NONE as unknown as number, { stroke: 3, strokeWidth: step * .022 }));
        const pairs = Math.max(4, Math.round(size / q / .55)); for (let k = 0; k < pairs; k++) { const v = k / pairs, side = k % 2 ? 1 : -1, lean = Math.cos(v * TAU + phase) * 18; put(SPLIT, ink, at(v), v * size, q, (up < 0 ? 0 : 180) + side * (46 + random() * 14) * (up < 0 ? 1 : -1) + lean * -up, q * (.82 + random() * .3)); }
      }
      return {};
    }
    case 'print-palm': {
      const count = whole('leaves'), base = size / Math.sqrt(count) * (.45 + p('size') * .55);
      const frond = (r: number, blades: number) => { let d = ''; for (let i = 0; i < blades; i++) { const v = i / (blades - 1), y = .95 - v * 1.75, long = Math.sin((v * .82 + .14) * Math.PI) ** .7 * .72, rise = .22 + v * .34; for (const side of [-1, 1]) { const bx = side * .012, tx = side * long, ty = y - rise, w = .052; d += `M${q(bx)} ${q(y)}Q${q(side * long * .5)} ${q(y - rise * .85 - w)} ${q(tx)} ${q(ty + .03)}Q${q(side * long * .5)} ${q(y - rise * .3 + w * .3)} ${q(bx)} ${q(y + w)}Z`; } } return `${d}M-.014 1.15L-.006 -.98L.006 -.98L.014 1.15Z`; function q(v: number) { return f(v * r); } };
      spread(count, size, random).forEach(([x, y], i) => { const r = base * (.8 + random() * .35), turn = random() * 360, d = frond(r, 15); put(d, 3, x + r * .07, y + r * .09, r * 1.25, turn); put(d, 1 + i % 2, x, y, r * 1.2, turn); });
      return {};
    }
    case 'print-scales': {
      const across = 3, w = size / across, r = w / 2, rows = 6, tall = r * .52 * rows * 2, rings = whole('rings'), weight = p('weight'), lift = r * .52;
      for (let row = -1; row <= rows * 2 + 2; row++) for (let c = -1; c <= across; c++) { const x = (c + (mod(row, 2) ? .5 : 0) + .5) * w, y = row * lift + r * .5; for (let k = 0; k < rings; k++) { const outer = r * (1 - k / rings); out.push({ tag: 'circle', cx: f(x), cy: f(y), r: f(outer), fill: 1 }, { tag: 'circle', cx: f(x), cy: f(y), r: f(Math.max(.1, outer - r / rings * weight)), fill: 0 }); } }
      return { height: tall };
    }
    case 'print-ikat': {
      const yarns = whole('yarns'), w = size / yarns, blur = p('blur') * .09, tall = size * 1.3, lists: string[][] = [[], [], [], []];
      for (let i = 0; i < yarns; i++) {
        const u = (i + .5) / yarns, a = Math.abs(u * 2 - 1), shift = (latticeHash(i, 1, seed) - .5) * blur, ragged = (k: number) => (latticeHash(i, k, seed + 5) - .5) * blur * .8;
        const span = (ink: number, centre: number, half: number, k: number) => { if (half <= .004) return; const from = (centre - half + shift + ragged(k)) * tall, to = (centre + half + shift + ragged(k + 1)) * tall; for (const oy of [-tall, 0, tall]) if (to + oy > 0 && from + oy < tall) lists[ink].push(`M${f(i * w)} ${f(from + oy)}H${f((i + .94) * w)}V${f(to + oy)}H${f(i * w)}Z`); };
        for (const [centre, across] of [[.5, a], [0, 1 - a]] as const) { span(1, centre, .47 * (1 - across) - .02, 2); span(0, centre, .4 * (1 - across) - .05, 4); span(2, centre, .33 * (1 - across) - .055, 6); span(3, centre, .22 * (1 - across) - .06, 8); span(1, centre, .12 * (1 - across) - .05, 10); }
      }
      for (const ink of [1, 0, 2, 3]) if (lists[ink].length) out.push(shape(lists[ink].join(''), ink)); return { height: tall };
    }

    case 'graphic-links': {
      // Long rings lie along one diagonal and thread through short ones on the other, over then under.
      const w = size * (.012 + p('line') * .045), long = size * (.3 + p('size') * .12), short = size * (.07 + p('size') * .08), ring = (x: number, y: number, turn: number, ink: number) => { const d = `M${f(-long + short)} ${f(-short)}H${f(long - short)}A${f(short)} ${f(short)} 0 0 1 ${f(long - short)} ${f(short)}H${f(-long + short)}A${f(short)} ${f(short)} 0 0 1 ${f(-long + short)} ${f(-short)}Z`, hollow = NONE as unknown as number; put(d, hollow, x, y, long * 1.1, turn, 1, { stroke: 0, strokeWidth: w * 2.4 }); put(d, hollow, x, y, long * 1.1, turn, 1, { stroke: ink, strokeWidth: w }); };
      ring(size / 2, 0, 45, 1); ring(0, size / 2, 45, 1); ring(0, 0, -45, 2); ring(size / 2, size / 2, -45, 2);
      return {};
    }
    case 'graphic-wavy-check': { const k = whole('checks'), a = p('warp') * .5 / k; out.push(shape(isoPath((u, v) => Math.sin(TAU * k * (u + Math.sin(TAU * v * Math.max(1, Math.round(k / 2.5))) * a)) * Math.sin(TAU * k * (v + Math.sin(TAU * u * Math.max(1, Math.round(k / 2.5))) * a)), 180, size, 0), 1)); return {}; }
    case 'graphic-contour': { const k = whole('lines'), cells = 2 + Math.round(p('detail') * 3); out.push(shape(contourPath((u, v) => clamp((periodic(u, v, cells, seed) * .72 + periodic(u, v, cells * 2, seed + 7) * .28 - .12) / .76) * (k + .999), 130, size, Array.from({ length: k }, (_, i) => i + .5)), NONE as unknown as number, { stroke: 1, strokeWidth: size * (.0012 + p('weight') * .008) })); return {}; }
    case 'graphic-liquid': { const k = whole('lines'), flow = p('flow') * 3.4; out.push(shape(isoPath((u, v) => Math.sin(TAU * (k * v + (periodic(u, v, 2, seed) - .5) * flow * 1.6 + (periodic(u, v, 3, seed + 4) - .5) * flow)) - (1 - p('weight') * 2) * .95, 180, size, 0), 1)); return {}; }
    case 'graphic-halftone': { const k = whole('dots'), step = size / k, parts: string[] = [], strong = p('strength'); for (let y = 0; y < k * 2; y++) for (let x = 0; x <= k; x++) { const v = y / (k * 2), r = step * (.05 + (.5 - .5 * Math.cos(v * TAU)) * strong * .72); for (const oy of y ? [0] : [0, size]) parts.push(circlePath((x + (y % 2 ? .5 : 0)) * step, y * step / 2 + oy, r * .72)); } out.push(shape(parts.join(''), 1)); return {}; }
    case 'graphic-moto': { const rise = size * p('slant') * .6, w = size * p('width') * .5, half = size / 2, band = (y: number, h: number, ink: number) => { const parts: string[] = []; for (let i = -2; i <= 1; i++) { const a = y + i * size; parts.push(`M0 ${f(a)}L${f(half)} ${f(a + rise)}L${f(size)} ${f(a)}V${f(a + h)}L${f(half)} ${f(a + rise + h)}L0 ${f(a + h)}Z`); } out.push(shape(parts.join(''), ink)); }; band(0, w, 1); band(w + size * .035, size * .055, 2); band(w + size * .125, size * .02, 2); return {}; }

    case 'dye-mineral': { const cells = Math.round(7 - p('size') * 4), c = .7 + p('contrast') * 2.4; return dyed(t, (u, v) => { const ridge = 1 - Math.abs(fbm(u, v, cells, 4, seed) * 2 - 1); return clamp(.42 + (ridge - .72) * c + (fbm(u, v, cells + 3, 4, seed + 5) - .5) * c * .8); }, 9, 140); }
    case 'dye-cloud': { const cells = Math.max(2, Math.round(5 - p('size') * 3)), c = 1 + p('contrast') * 2.2; return dyed(t, (u, v) => { const wu = u + (fbm(u, v, 3, 3, seed + 3) - .5) * .35, wv = v + (fbm(u, v, 3, 3, seed + 9) - .5) * .35; return clamp(.5 + (fbm(wu, wv, cells, 4, seed) - .5) * c); }, 14, 120); }
    case 'dye-spiral': {
      const arms = whole('arms'), twist = 1 + p('twist') * 3, bleed = p('bleed');
      return dyed(t, (u, v) => { const x = u - .5, y = v - .5, r = Math.hypot(x, y) * 2, streak = stretched(Math.atan2(y, x) / TAU, r / 1.5, arms * 26, 4, seed) - .5, tri = Math.abs(fract(arms * Math.atan2(y, x) / TAU + r ** .8 * twist + (fbm(u, v, 5, 3, seed) - .5) * bleed * .9 + streak * .22 * Math.min(1, r * 2)) * 2 - 1), fade = clamp((r - .7) / .28), edge = fade * fade * (3 - 2 * fade), outer = clamp(.5 + (fbm(u, v, 3, 4, seed + 11) - .5) * 2.6); return tri * (1 - edge) + outer * edge; }, 14, 150);
    }
    case 'dye-shibori': {
      const k = whole('lines'), bleed = p('bleed');
      return dyed(t, (u, v) => { const wave = Math.abs(fract(k * u + (periodic(u, v, 3, seed) - .5) * .5) * 2 - 1), fold = stretched(u, v, k * 2, 26, seed + 4), pleat = stretched(u, v, k * 6, 60, seed + 6); return clamp((wave - .52 + (fold - .5) * (.3 + bleed * .7) + (pleat - .5) * .35) * (4.4 - bleed * 2.2) + .3); }, 8, 160);
    }
    case 'dye-marble': {
      const k = whole('veins'), flow = p('flow') * 3.2, weight = p('weight'), warp = (u: number, v: number, s: number) => (fbm(u, v, 2, 4, s) - .5) * flow, vein = (u: number, v: number, s: number, m: number) => { const press = .4 + periodic(u, v, 4, s + 60) * 1.3; return 1 - Math.abs(Math.sin(Math.PI * (m * (u + v) + warp(u, v, s) * 1.4))) / press; };
      out.push(shape(isoPath((u, v) => vein(u, v, seed + 9, Math.max(1, Math.round(k / 2))), 170, size, 1 - .1 - weight * .7), 2, { opacity: .55 }), shape(isoPath((u, v) => vein(u, v, seed + 9, Math.max(1, Math.round(k / 2))), 170, size, 1 - .05 - weight * .36), 2), shape(isoPath((u, v) => vein(u, v, seed, k), 170, size, 1 - .02 - weight * .2), 1)); return {};
    }
    case 'texture-neps': { const count = whole('flecks'), base = size * (.0025 + p('size') * .009), parts: string[][] = [[], [], []]; for (let i = 0; i < count; i++) { const r = base * (.5 + random() ** 2 * 1.3), x = r * 3 + random() * (size - r * 6), y = r * 3 + random() * (size - r * 6), a = random() * Math.PI, long = 1 + random() * p('long') * 5, c = Math.cos(a), s = Math.sin(a), points = Array.from({ length: 7 }, (_, k) => { const b = k / 7 * TAU, q = r * (.7 + random() * .6), px = Math.cos(b) * q * long, py = Math.sin(b) * q; return [x + px * c - py * s, y + px * s + py * c] as [number, number]; }); parts[i % 5 < 3 ? 0 : i % 5 - 2].push(smoothLoop(points)); } parts.forEach((list, ink) => { if (list.length) out.push(shape(list.join(''), ink)); }); return {}; }
    case 'texture-spray': { const count = Math.round(200 + p('amount') * 1500), parts: string[][] = [[], []]; for (let i = 0; i < count; i++) { const r = size * (.0006 + random() ** 6 * (.004 + p('size') * .016)), x = random() * size, y = random() * size; if (random() < clamp(1 - p('patchy') * 1.6 + periodic(x / size, y / size, 3, seed) * p('patchy') * 2.4 - .1)) parts[r > size * .002 ? 1 : 0].push(circlePath(x, y, r)); } out.push(shape(parts[0].join('') || 'M0 0Z', 0, { opacity: .7 }), shape(parts[1].join('') || 'M0 0Z', 0)); return {}; }
  }
}
/** Evenly spaced points along a drop outline, for bead lines. */
function beads(inset: number, count: number) { const all = [...drop(inset).matchAll(/Q(-?[\d.]+) (-?[\d.]+)/g)].map(m => [Number(m[1]), Number(m[2])]), lengths = [0]; all.forEach((point, i) => { const next = all[(i + 1) % all.length]; lengths.push(lengths[i] + Math.hypot(next[0] - point[0], next[1] - point[1])); }); const total = lengths[all.length]; return Array.from({ length: count }, (_, k) => { const at = k / count * total; let i = 0; while (lengths[i + 1] < at) i++; const mix = (at - lengths[i]) / ((lengths[i + 1] - lengths[i]) || 1), a = all[i], b = all[(i + 1) % all.length]; return [a[0] + (b[0] - a[0]) * mix, a[1] + (b[1] - a[1]) * mix]; }); }
const fract = (v: number) => v - Math.floor(v);
