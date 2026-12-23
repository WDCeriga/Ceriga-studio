/** How zip teeth, sliders and pulls look: shapes and shading only, as SVG path text. */

/** What a zip is made of: the shape of its teeth. */
export const ZIP_TEETH = [
  { id: 'metal', label: 'Metal', hint: 'Classic jeans and jacket teeth' },
  { id: 'polished', label: 'Polished metal', hint: 'Smooth, heavier luxury teeth' },
  { id: 'moulded', label: 'Chunky plastic', hint: 'Bold teeth for outerwear' },
  { id: 'coil', label: 'Nylon coil', hint: 'Light and flexible' },
  { id: 'reverse', label: 'Reversed coil', hint: 'Flat front, teeth behind' },
  { id: 'waterproof', label: 'Waterproof', hint: 'Coated tape over the teeth' },
  { id: 'crystal', label: 'Crystal', hint: 'Stones in place of teeth' },
  { id: 'concealed', label: 'Concealed', hint: 'Only a seam shows' },
] as const;
export type ZipTeeth = typeof ZIP_TEETH[number]['id'];
/** The teeth are behind the tape, so the tape meets in the middle. */
export const coversTeeth = (type?: ZipTeeth) => type === 'reverse' || type === 'waterproof';
/** Teeth made of nylon, which are coloured like the tape rather than like metal. */
export const softTeeth = (type?: ZipTeeth) => type === 'coil' || type === 'concealed' || type === 'reverse' || type === 'waterproof';

/** What the pull is made of. A colour here is used when that material is first chosen. */
export const ZIP_PULL_MATERIALS = [
  { id: 'metal', label: 'Polished metal' },
  { id: 'brushed', label: 'Brushed metal' },
  { id: 'antique', label: 'Antique metal' },
  { id: 'matte', label: 'Matte coated' },
  { id: 'enamel', label: 'Enamel', color: '#B3261E' },
  { id: 'leather', label: 'Leather', color: '#6B432B' },
  { id: 'suede', label: 'Suede', color: '#8A6A4F' },
  { id: 'rubber', label: 'Rubber', color: '#232323' },
  { id: 'woven', label: 'Woven tape', color: '#2B2B2B' },
  { id: 'clear', label: 'Clear resin', color: '#BFD3DB' },
] as const;
export type ZipPullMaterial = typeof ZIP_PULL_MATERIALS[number]['id'];
export const isMetalPull = (material?: ZipPullMaterial) => !material || material === 'metal' || material === 'brushed' || material === 'antique' || material === 'matte';

/** A pull made from the customer's own picture. */
export interface ZipPullArt {
  name: string;
  image: string;
  /** Its outline with any holes, 100 units tall and `ratio * 100` wide. */
  path: string;
  ratio: number;
  /** Keep the picture's own colours, or make the shape in the chosen material and colour. */
  finish: 'picture' | 'material';
}

const n = (value: number) => String(+value.toFixed(2));
type Tooth = { body: string; light: string; dark: string };
/**
 * One tooth on the edge of the tape. `x, y` is where it is set, `ax, ay` runs along the tooth from its tip
 * into the tape and `dx, dy` runs down the zip; both are unit directions.
 */
export function zipTooth(type: ZipTeeth, x: number, y: number, ax: number, ay: number, dx: number, dy: number, long: number, thick: number): Tooth {
  const p = (along: number, down: number) => `${n(x + ax * along * long + dx * down * thick)} ${n(y + ay * along * long + dy * down * thick)}`;
  const shape = (...points: [number, number][]) => `M${points.map(([along, down]) => p(along, down)).join('L')}Z`;
  if (type === 'crystal') return {
    body: `M${p(0, 0)}L${p(.24, -.5)}L${p(.76, -.5)}L${p(1, 0)}L${p(.76, .5)}L${p(.24, .5)}Z`,
    light: shape([.3, -.36], [.62, -.36], [.42, .04]) + shape([.7, .1], [.86, 0], [.7, .34]),
    dark: shape([.24, .5], [.76, .5], [.5, .12]),
  };
  if (type === 'coil' || type === 'reverse') return {
    body: `M${p(0, -.1)}Q${p(-.08, .4)} ${p(.12, .62)}L${p(1, .2)}L${p(1, -.62)}Z`,
    light: shape([.12, -.12], [.9, -.5], [.9, -.28], [.12, .1]),
    dark: '',
  };
  if (type === 'moulded') return {
    body: `M${p(.16, -.5)}L${p(1, -.42)}L${p(1, .42)}L${p(.16, .5)}Q${p(-.04, .5)} ${p(-.04, .26)}L${p(-.04, -.26)}Q${p(-.04, -.5)} ${p(.16, -.5)}Z`,
    light: shape([.1, -.36], [.9, -.3], [.9, -.12], [.1, -.16]),
    dark: shape([.1, .26], [1, .2], [1, .42], [.14, .48]),
  };
  if (type === 'polished') return {
    body: `M${p(.14, -.5)}L${p(1, -.5)}L${p(1, .5)}L${p(.14, .5)}Q${p(-.06, 0)} ${p(.14, -.5)}Z`,
    light: shape([.1, -.3], [1, -.3], [1, -.04], [.06, -.04]),
    dark: shape([.1, .24], [1, .24], [1, .5], [.14, .5]),
  };
  // A stamped metal tooth: a head that grips, a narrow neck and a foot clamped on the tape.
  return {
    body: shape([0, -.4], [.1, -.5], [.36, -.5], [.46, -.34], [.6, -.34], [.7, -.5], [1, -.5], [1, .5], [.7, .5], [.6, .34], [.46, .34], [.36, .5], [.1, .5], [0, .4]),
    light: shape([.08, -.34], [.94, -.34], [.94, -.1], [.08, -.1]),
    dark: shape([.72, .2], [1, .2], [1, .5], [.72, .5]) + shape([.06, .24], [.34, .24], [.34, .5], [.06, .5]),
  };
}

type Append = (tag: string, attributes: Record<string, string | number>, parent: Element) => Element;
type Box = { x: number; y: number; width: number; height: number };

/** The outer size of a path written with absolute points (M, L, H, V, Q, C, A). */
export function pathBox(d: string): Box {
  let x = 0, y = 0;
  const xs: number[] = [], ys: number[] = [];
  for (const [, command, text] of d.matchAll(/([MLHVQCAZ])([^MLHVQCAZ]*)/gi)) {
    const v = (text.match(/-?\d*\.?\d+(?:e-?\d+)?/gi) ?? []).map(Number), step = { M: 2, L: 2, H: 1, V: 1, Q: 4, C: 6, A: 7 }[command.toUpperCase()] ?? 0;
    for (let i = 0; step && i + step <= v.length; i += step) {
      const px = x, py = y;
      if (command === 'H') x = v[i]; else if (command === 'V') y = v[i];
      else { x = v[i + step - 2]; y = v[i + step - 1]; }
      xs.push(x); ys.push(y);
      if (command === 'A' && px !== x) { const r = v[i + 1] * Math.min(1, Math.abs(px - x) / 2 / v[i]); ys.push((py + y) / 2 - r, (py + y) / 2 + r); }
      if (command === 'C') { xs.push((px + 3 * v[i] + 3 * v[i + 2] + x) / 8); ys.push((py + 3 * v[i + 1] + 3 * v[i + 3] + y) / 8); }
      if (command === 'Q') { xs.push((px + 2 * v[i] + x) / 4); ys.push((py + 2 * v[i + 1] + y) / 4); }
    }
  }
  if (!xs.length) return { x: 0, y: 0, width: 1, height: 1 };
  const left = Math.min(...xs), top = Math.min(...ys);
  return { x: left, y: top, width: Math.max(1, Math.max(...xs) - left), height: Math.max(1, Math.max(...ys) - top) };
}

/** The surface of a pull drawn over its flat colour: light, grain, stitching. Everything is cut to its shape. */
export function drawPullSurface(append: Append, parent: Element, d: string, material: ZipPullMaterial, id: string) {
  const box = pathBox(d), { x, y, width: w, height: h } = box, unit = h / 46;
  const face = append('g', { 'data-zip-shade': '', 'data-pull-material': material }, parent);
  const defs = append('defs', {}, face);
  const clip = append('clipPath', { id: `${id}-cut` }, defs);
  append('path', { d, 'clip-rule': 'evenodd' }, clip);
  const inside = append('g', { 'clip-path': `url(#${id}-cut)` }, face);
  const area = `M${n(x)} ${n(y)}H${n(x + w)}V${n(y + h)}H${n(x)}Z`;
  const sheen = (stops: [number, string, number][], slant = 1) => {
    const gradient = append('linearGradient', { id: `${id}-light`, x1: 0, y1: 0, x2: 1, y2: slant ? .55 : 0 }, defs);
    for (const [offset, colour, opacity] of stops) append('stop', { offset, 'stop-color': colour, 'stop-opacity': opacity }, gradient);
    append('path', { d: area, fill: `url(#${id}-light)` }, inside);
  };
  const rim = (colour: string, opacity: number, size: number) => append('path', { d, fill: 'none', stroke: colour, 'stroke-opacity': opacity, 'stroke-width': n(size * unit) }, inside);
  /** Marks spread evenly but not in rows, the same every time. */
  const specks = (count: number, size: number, colour: string, opacity: number, seed: number) => append('path', { d: Array.from({ length: count }, (_, i) => {
    const scatter = (value: number) => { const s = Math.sin(value) * 43758.5453; return s - Math.floor(s); };
    const px = x + scatter((i + 1) * 12.9898 + seed * 91) * w, py = y + scatter((i + 1) * 78.233 + seed * 37) * h, r = size * unit * (.6 + ((i * .37) % 1) * .8);
    return `M${n(px - r)} ${n(py)}L${n(px)} ${n(py - r * .7)}L${n(px + r)} ${n(py)}L${n(px)} ${n(py + r * .7)}Z`;
  }).join(''), fill: colour, 'fill-opacity': opacity }, inside);
  const stitched = (colour: string, opacity: number) => {
    const outer = `${d.split(/z/i)[0]}Z`, inset = 2.4 * unit, sx = Math.max(.3, 1 - inset * 2 / w), sy = Math.max(.3, 1 - inset * 2 / h), cx = x + w / 2, cy = y + h / 2;
    append('path', { d: outer, transform: `translate(${n(cx * (1 - sx))} ${n(cy * (1 - sy))}) scale(${n(sx)} ${n(sy)})`, fill: 'none', stroke: colour, 'stroke-opacity': opacity, 'stroke-width': n(.9 * unit), 'stroke-dasharray': `${n(2.2 * unit)} ${n(1.5 * unit)}` }, inside);
  };
  if (material === 'metal') { sheen([[0, '#fff', .75], [.22, '#fff', .1], [.42, '#fff', .6], [.52, '#000', .02], [1, '#000', .34]]); rim('#fff', .4, 1.4); }
  else if (material === 'brushed') {
    sheen([[0, '#fff', .35], [.5, '#fff', .05], [1, '#000', .22]], 0);
    const lines = (offset: number) => Array.from({ length: Math.ceil(h / (1.5 * unit)) }, (_, i) => { const top = y + (i * 1.5 + offset) * unit, from = ((i * .618) % 1) * .3 * w; return `M${n(x + from)} ${n(top)}H${n(x + w - ((i * .37) % 1) * .3 * w)}V${n(top + .35 * unit)}H${n(x + from)}Z`; }).join('');
    append('path', { d: lines(0), fill: '#fff', 'fill-opacity': .4 }, inside);
    append('path', { d: lines(.75), fill: '#000', 'fill-opacity': .16 }, inside);
  }
  else if (material === 'antique') { sheen([[0, '#fff', .35], [.4, '#fff', .04], [1, '#000', .3]]); rim('#1b140a', .42, 4.2); rim('#1b140a', .3, 7.5); specks(46, .7, '#1b140a', .34, .21); specks(20, .5, '#fff', .35, .63); }
  else if (material === 'matte') sheen([[0, '#fff', .2], [.6, '#fff', 0], [1, '#000', .16]]);
  else if (material === 'enamel') { append('path', { d: area, fill: '#fff', 'fill-opacity': .06 }, inside); rim('#D9DBDD', 1, 4.4); rim('#000', .28, 1); const at = (fx: number, fy: number) => `${n(x + w * fx)} ${n(y + h * fy)}`; append('path', { d: `M${at(.24, .1)}L${at(.42, .1)}L${at(.3, .55)}L${at(.2, .55)}Z`, fill: '#fff', 'fill-opacity': .5 }, inside); }
  else if (material === 'leather') { sheen([[0, '#fff', .2], [.5, '#fff', 0], [1, '#000', .24]]); specks(90, .75, '#000', .15, .11); specks(46, .5, '#fff', .16, .47); rim('#000', .24, 1.8); stitched('#F3E6CF', .95); }
  else if (material === 'suede') { sheen([[0, '#fff', .14], [1, '#000', .14]]); specks(190, .6, '#000', .15, .31); specks(170, .55, '#fff', .2, .77); }
  else if (material === 'rubber') { rim('#fff', .26, 3); rim('#000', .3, 1); sheen([[0, '#fff', .3], [.3, '#fff', .05], [1, '#000', .2]]); }
  else if (material === 'woven') {
    const size = 1.6 * unit, rows = Math.ceil(h / size), columns = Math.ceil(w / size), cells = [0, 1].map(odd => { let out = ''; for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) if ((r + c) % 2 === odd) out += `M${n(x + c * size)} ${n(y + r * size)}h${n(size * .86)}v${n(size * .86)}h${n(-size * .86)}Z`; return out; });
    append('path', { d: cells[0], fill: '#fff', 'fill-opacity': .17 }, inside); append('path', { d: cells[1], fill: '#000', 'fill-opacity': .2 }, inside); stitched('#fff', .55);
  }
  else { sheen([[0, '#fff', .85], [.2, '#fff', .15], [.36, '#fff', .55], [.46, '#fff', .05], [1, '#1c3a46', .28]]); rim('#fff', .7, 2.2); }
}

/** The box a customer's own pull fills: as long as the Builder's pulls unless it is a wide shape. */
export function pullArtBox(ratio: number): Box {
  const width = Math.min(46, 46 * ratio), height = width / ratio;
  return { x: -width / 2, y: 0, width, height };
}
/** The same outline, placed in that box. */
export function pullArtPath(art: Pick<ZipPullArt, 'path' | 'ratio'>): string {
  const box = pullArtBox(art.ratio), scale = box.height / 100;
  let i = 0;
  return art.path.replace(/-?\d*\.?\d+/g, value => n((i++ % 2 ? box.y : box.x) + Number(value) * scale));
}
