import type { TextEffectControl } from './textEffects';
import { boxBlur, insideDistance, localRadius } from './distanceField';
import { FOIL, cellWall, clamp, fbm, fract, hash, hex, noise, ramp, smooth, type RGB } from './materialMath';
import { SPECIAL_CONTROLS, SPECIAL_MATERIALS, SPECIAL_NOTES, SPECIAL_RANDOM, SPECIAL_REACH, isSpecialMaterial } from './specialMaterialList';
import { drawSpecialMaterial } from './specialMaterials';

/**
 * Real print and stitch materials. Artwork becomes a surface with height, thread direction and a light, so the same
 * code draws text, shapes, brush strokes and uploaded logos. Everything is seeded and every value is a control.
 */
export const MATERIALS = [
  { id: 'satin-embroidery', label: 'Satin Embroidery', group: 'Embroidery' },
  { id: 'fill-embroidery', label: 'Fill Embroidery', group: 'Embroidery' },
  { id: 'puff-embroidery', label: '3D Embroidery', group: 'Embroidery' },
  { id: 'worn-stitch', label: 'Distressed Stitch', group: 'Embroidery' },
  { id: 'chenille-patch', label: 'Chenille', group: 'Embroidery' },
  { id: 'chain-embroidery-fill', label: 'Chain Stitch', group: 'Embroidery' },
  { id: 'cross-embroidery', label: 'Cross Stitch', group: 'Embroidery' },
  { id: 'outline-stitch', label: 'Outline Stitch', group: 'Embroidery' },
  { id: 'applique', label: 'Appliqué', group: 'Embroidery' },
  { id: 'raw-applique', label: 'Raw-edge Patch', group: 'Embroidery' },
  { id: 'soft-puff', label: 'Soft Puff', group: 'Puff' },
  { id: 'marshmallow-puff', label: 'Marshmallow Puff', group: 'Puff' },
  { id: 'cracked-puff', label: 'Cracked Puff', group: 'Puff' },
  { id: 'suede-puff', label: 'Suede Puff', group: 'Puff' },
  { id: 'high-density', label: 'High Density', group: 'Puff' },
  { id: 'gel-print', label: 'Clear Gel', group: 'Puff' },
  { id: 'flock-print', label: 'Flock', group: 'Specialty' },
  { id: 'reflective-print', label: 'Reflective', group: 'Specialty' },
  { id: 'worn-foil', label: 'Worn Foil', group: 'Specialty' },
  { id: 'cracked-ink', label: 'Cracked Ink', group: 'Specialty' },
  { id: 'washed-ink', label: 'Washed-in Ink', group: 'Specialty' },
  ...SPECIAL_MATERIALS,
] as const;
export type MaterialId = typeof MATERIALS[number]['id'];
const IDS = new Set<string>(MATERIALS.map(item => item.id));
export const isMaterial = (id: string): id is MaterialId => IDS.has(id);
/** Materials whose look depends on chance, so Randomise is offered. */
export const RANDOM_MATERIALS: MaterialId[] = ['satin-embroidery', 'fill-embroidery', 'puff-embroidery', 'worn-stitch', 'chenille-patch', 'chain-embroidery-fill', 'cross-embroidery', 'applique', 'raw-applique', 'marshmallow-puff', 'cracked-puff', 'worn-foil', 'cracked-ink', 'washed-ink', ...SPECIAL_RANDOM];
/** These reach outside the artwork: shadows, loose threads, felt and frayed edges. */
export const materialReaches = (id: string) => isMaterial(id) && (isSpecialMaterial(id) ? SPECIAL_REACH.has(id) : !['cracked-ink', 'washed-ink', 'worn-foil', 'reflective-print'].includes(id));

/** What each material is in real life, for the realistic photo. */
const NOTES: Record<MaterialId, string> = {
  'satin-embroidery': 'dense satin-stitch embroidery with glossy thread', 'fill-embroidery': 'flat fill-stitch embroidery with a satin border', 'puff-embroidery': 'raised 3D foam embroidery', 'worn-stitch': 'distressed embroidery with missing stitches and loose thread ends',
  'chenille-patch': 'looped chenille patch on a felt backing', 'chain-embroidery-fill': 'chain-stitch embroidery', 'cross-embroidery': 'cross-stitch embroidery', 'outline-stitch': 'a running stitch line along the edge', applique: 'sewn-on fabric appliqué with a stitched edge', 'raw-applique': 'raw-edge fabric appliqué with frayed threads and a straight stitch',
  'soft-puff': 'soft raised puff print', 'marshmallow-puff': 'thick, lumpy marshmallow puff print with wrinkled edges', 'cracked-puff': 'raised puff print split by deep cracks', 'suede-puff': 'matte suede-finish puff print', 'high-density': 'sharp-edged high-density raised print', 'gel-print': 'glossy raised clear gel print',
  'flock-print': 'velvety flock print', 'reflective-print': 'reflective film print', 'worn-foil': 'metallic foil print worn away in patches', 'cracked-ink': 'old plastisol ink with fine cracks showing the garment', 'washed-ink': 'soft washed-out ink with the knit showing through',
  ...SPECIAL_NOTES,
};
export const materialNote = (id: string) => isMaterial(id) ? NOTES[id] : undefined;

const range = (key: string, label: string, value: number, min = 0, max = 100, step = 1): TextEffectControl => ({ key, label, type: 'range', min, max, step, default: value });
const color = (key: string, label: string, value: string): TextEffectControl => ({ key, label, type: 'color', default: value });
const select = (key: string, label: string, value: string, options: [string, string][]): TextEffectControl => ({ key, label, type: 'select', default: value, options: options.map(([v, l]) => ({ value: v, label: l })) });
const light = () => range('light', 'Light from', 225, 0, 360);
const thread = (width: number, raise: number, sheen: number, wear = 0, loose = 0): TextEffectControl[] => [
  range('thread', 'Thread width', width, .5, 4, .1), range('raise', 'Raised', raise), range('sheen', 'Sheen', sheen),
  range('wear', 'Missing threads', wear), range('loose', 'Loose threads', loose), light(),
];
const puff = (depth: number, round: number, gloss: number, extra: TextEffectControl[] = []): TextEffectControl[] => [
  range('depth', 'Puff height', depth, 1, 16, .5), range('round', 'Roundness', round), range('gloss', 'Shine', gloss), ...extra, range('shadow', 'Shadow', 45), light(),
];
const CONTROLS: Record<MaterialId, TextEffectControl[]> = {
  'satin-embroidery': [range('slant', 'Thread slant', 10, -60, 60), range('length', 'Longest stitch', 22, 3, 60), ...thread(1.3, 45, 60)],
  'fill-embroidery': [range('angle', 'Thread direction', 20, 0, 180), range('length', 'Stitch length', 9, 3, 30), range('border', 'Satin border', 3.5, 0, 12, .5), ...thread(1.1, 25, 50)],
  'puff-embroidery': [range('slant', 'Thread slant', 6, -60, 60), range('length', 'Longest stitch', 40, 3, 60), ...thread(1.3, 100, 70)],
  'worn-stitch': [range('slant', 'Thread slant', 12, -60, 60), range('length', 'Longest stitch', 18, 3, 60), ...thread(1.4, 40, 40, 45, 55)],
  'chenille-patch': [{ ...select('pile', 'Pile', 'yarn', [['yarn', 'Yarn rows'], ['loops', 'Round loops']]), legacy: 'loops' } as TextEffectControl, range('size', 'Loop size', 3, 1.5, 8, .25), range('raise', 'Raised', 70), range('fluff', 'Fluff', 45), range('border', 'Felt border', 5, 0, 20, .5), color('color', 'Felt colour', '#f3efe4'), light()],
  'chain-embroidery-fill': [range('size', 'Chain width', 3.2, 1.5, 9, .1), range('length', 'Chain length', 5, 2, 14, .25), range('raise', 'Raised', 40), range('sheen', 'Sheen', 35), range('wear', 'Missing threads', 0), range('loose', 'Loose threads', 0), light()],
  'cross-embroidery': [range('size', 'Stitch size', 4, 2, 12, .25), range('thread', 'Thread width', 1.3, .5, 4, .1), range('sheen', 'Sheen', 35), range('wear', 'Missing threads', 0), light()],
  'outline-stitch': [select('fill', 'Inside', 'keep', [['keep', 'Keep'], ['empty', 'Empty']]), select('tone', 'Thread', 'auto', [['auto', 'Contrast'], ['ink', 'Own colour'], ['pick', 'Pick colour']]), color('color', 'Thread colour', '#ffffff'), range('inset', 'From edge', 3, .5, 16, .25), range('rows', 'Rows', 1, 1, 4), range('gap', 'Row gap', 3, 1.5, 10, .25), range('length', 'Stitch length', 5, 2, 20, .25), range('thread', 'Thread width', 1.2, .5, 4, .1), range('wear', 'Missing threads', 0), light()],
  applique: [select('edge', 'Edge stitch', 'satin', [['satin', 'Satin'], ['zigzag', 'Zigzag'], ['running', 'Straight'], ['none', 'None']]), select('tone', 'Thread', 'pick', [['auto', 'Contrast'], ['ink', 'Own colour'], ['pick', 'Pick colour']]), color('color', 'Thread colour', '#f3efe4'), range('border', 'Stitch width', 4, 1.5, 12, .25), range('thread', 'Thread width', 1.1, .5, 4, .1), range('weave', 'Fabric weave', 50), range('raise', 'Raised', 45), light()],
  'raw-applique': [select('tone', 'Thread', 'pick', [['auto', 'Contrast'], ['ink', 'Own colour'], ['pick', 'Pick colour']]), color('color', 'Thread colour', '#f3efe4'), range('fray', 'Frayed edge', 60), range('length', 'Fray length', 5, 1, 16, .5), range('inset', 'Stitch from edge', 4, 1, 16, .5), range('rows', 'Stitch rows', 1, 0, 3), range('thread', 'Thread width', 1.1, .5, 4, .1), range('weave', 'Fabric weave', 60), range('raise', 'Raised', 40), light()],
  'soft-puff': puff(6, 70, 22, [range('texture', 'Foam texture', 35)]),
  'marshmallow-puff': puff(10, 100, 30, [range('texture', 'Lumps', 55), range('wrinkle', 'Edge wrinkles', 45)]),
  'cracked-puff': puff(6, 65, 12, [range('texture', 'Foam texture', 45), range('cracks', 'Cracks', 55), range('size', 'Crack size', 13, 4, 40)]),
  'suede-puff': puff(5, 70, 0, [range('texture', 'Suede nap', 70)]),
  'high-density': puff(3, 12, 45, [range('texture', 'Surface grain', 12)]),
  'gel-print': puff(5, 60, 95, [range('clear', 'Clearness', 25)]),
  'flock-print': [range('pile', 'Pile height', 45), range('texture', 'Fibre', 60), range('edge', 'Fuzzy edge', 45), range('direction', 'Nap direction', 70, 0, 360), light()],
  'reflective-print': [select('tone', 'Film', 'silver', [['silver', 'Silver'], ['black', 'Black'], ['rainbow', 'Rainbow'], ['ink', 'Own colour']]), select('pattern', 'Surface', 'bead', [['bead', 'Beads'], ['prism', 'Prism'], ['plain', 'Plain']]), range('size', 'Pattern size', 2, 1, 10, .25), range('flash', 'Flash', 60), range('direction', 'Light sweep', 30, 0, 360)],
  'worn-foil': [select('tone', 'Foil', 'gold', [['gold', 'Gold'], ['silver', 'Silver'], ['rose', 'Rose'], ['holo', 'Holographic'], ['ink', 'Own colour']]), range('wear', 'Wear', 45), range('size', 'Flake size', 10, 2, 40), range('creases', 'Creases', 50), range('shine', 'Shine', 70), select('under', 'Under the foil', 'ink', [['ink', 'Ink'], ['fabric', 'Garment']]), range('direction', 'Light sweep', 60, 0, 360)],
  'cracked-ink': [range('cracks', 'Cracks', 45), range('size', 'Crack size', 10, 3, 40), range('stretch', 'Stretch', 45), range('angle', 'Stretch direction', 0, 0, 180), range('flakes', 'Missing flakes', 22), range('lift', 'Lifted edges', 45)],
  'washed-ink': [range('fade', 'Fade', 35), range('weave', 'Knit showing', 60), range('size', 'Knit size', 2.2, 1, 8, .1), range('edge', 'Soft edge', 25), range('patch', 'Uneven wash', 40)],
  ...SPECIAL_CONTROLS,
};
/** Some settings only count once another one is chosen, such as a picked colour. Gives that other setting and a value that switches it on. */
export function controlNeeds(id: string, key: string): { key: string; value: string | number; off?: string } | undefined {
  const controls = materialControls(id), control = controls?.find(item => item.key === key); if (!controls || !control) return;
  if (id === 'worn-foil' && key === 'under') return { key: 'wear', value: 80 };
  if (id === 'sequins' && key === 'color') return { key: 'flip', value: 40 };
  if (id === 'outline-stitch' && key === 'gap') return { key: 'rows', value: 3 };
  if (id === 'holo-film' && key === 'size') return { key: 'pattern', value: 'shards', off: 'smooth' };
  if (control.type !== 'color') return;
  if (controls.some(item => item.key === 'stitch')) return { key: 'stitch', value: 'yes' };
  const pick = controls.find(item => item.type === 'select' && item.options.some(option => option.value === 'pick'));
  return pick && { key: pick.key, value: 'pick' };
}
export function controlInUse(id: string, key: string, settings: Record<string, unknown>): boolean {
  const needs = controlNeeds(id, key); if (!needs) return true;
  const now = settings[needs.key] ?? materialControls(id)?.find(item => item.key === needs.key)?.default;
  if (needs.off) return now !== needs.off;
  return typeof needs.value === 'number' ? Number(now) > (needs.key === 'rows' ? 1 : 0) : now === needs.value;
}
export const materialControls = (id: string): TextEffectControl[] | undefined => isMaterial(id) ? CONTROLS[id] : undefined;

/** Lay a colour behind what is already drawn. */
function behind(out: Uint8ClampedArray, i: number, r: number, g: number, b: number, alpha: number) {
  const front = out[i + 3] / 255, back = clamp(alpha) * (1 - front), total = front + back;
  if (back <= 0) return;
  out[i] = (out[i] * front + r * back) / total; out[i + 1] = (out[i + 1] * front + g * back) / total; out[i + 2] = (out[i + 2] * front + b * back) / total; out[i + 3] = total * 255;
}
function over(out: Uint8ClampedArray, i: number, r: number, g: number, b: number, alpha: number) {
  const back = out[i + 3] / 255 * (1 - alpha), total = alpha + back;
  if (total <= 0) return;
  out[i] = (r * alpha + out[i] * back) / total; out[i + 1] = (g * alpha + out[i + 1] * back) / total; out[i + 2] = (b * alpha + out[i + 2] * back) / total; out[i + 3] = total * 255;
}

/** The artwork's flat colours. An outline and its fill are separate pieces, stitched or raised on their own. */
function colourRegions(data: Uint8ClampedArray, w: number, h: number): { labels: Uint8Array; palette: RGB[] } | undefined {
  const step = Math.max(1, Math.floor(Math.sqrt(w * h / 9000))), found: { c: RGB; n: number }[] = []; let total = 0;
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
    const i = (y * w + x) * 4; if (data[i + 3] < 230) continue;
    total++;
    const hit = found.find(item => Math.abs(item.c[0] - data[i]) + Math.abs(item.c[1] - data[i + 1]) + Math.abs(item.c[2] - data[i + 2]) < 72);
    if (hit) hit.n++; else if (found.length < 60) found.push({ c: [data[i], data[i + 1], data[i + 2]], n: 1 });
  }
  const palette = found.filter(item => item.n > total * .02).sort((a, b) => b.n - a.n).slice(0, 12);
  // A photo or gradient has no flat pieces: it is treated as one.
  if (palette.length < 2 || palette.length > 8 || palette.reduce((sum, item) => sum + item.n, 0) < total * .8) return undefined;
  let labels = new Uint8Array(w * h);
  for (let j = 0; j < labels.length; j++) {
    const i = j * 4; if (!data[i + 3]) continue;
    let best = 1e9;
    for (let k = 0; k < palette.length; k++) { const c = palette[k].c, d = (c[0] - data[i]) ** 2 + (c[1] - data[i + 1]) ** 2 + (c[2] - data[i + 2]) ** 2; if (d < best) { best = d; labels[j] = k + 1; } }
  }
  // Soft edge pixels can match a third colour; the neighbours decide.
  for (let pass = 0; pass < 2; pass++) {
    const next = labels.slice(), votes = new Uint8Array(palette.length + 1);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const j = y * w + x, own = labels[j]; if (!own) continue;
      if (labels[j - 1] === own && labels[j + 1] === own && labels[j - w] === own && labels[j + w] === own) continue;
      votes.fill(0); let best = own;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) { const v = labels[j + oy * w + ox]; if (v && ++votes[v] > votes[best]) best = v; }
      next[j] = best;
    }
    labels = next;
  }
  return { labels, palette: palette.map(item => item.c) };
}

/** Threads, foam and cracks follow the artwork: finer on small lettering, bolder on a big logo. */
function artworkFit(data: Uint8ClampedArray, w: number, h: number, scale: number) {
  const mask = new Float32Array(w * h); for (let j = 0; j < mask.length; j++) mask[j] = data[j * 4 + 3] / 255;
  const d = insideDistance(mask, w, h); let sum = 0, count = 0;
  for (let j = 0; j < d.length; j++) if (d[j] > 0) { sum += d[j]; count++; }
  return count ? clamp((2 * sum / count / scale / 7) ** .75, .28, 1.5) : 1;
}

export type Form = { d: Float32Array; r: Float32Array; labels?: Uint8Array; palette?: RGB[] };
/** Distance to the edge of each piece, and how wide that piece is there. Both in pixels. */
function measure(data: Uint8ClampedArray, w: number, h: number, scale: number, reach: number, split = true): Form {
  const mask = new Float32Array(w * h), regions = split ? colourRegions(data, w, h) : undefined, labels = regions?.labels;
  for (let j = 0; j < mask.length; j++) mask[j] = data[j * 4 + 3] / 255;
  if (labels) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const j = y * w + x, own = labels[j]; if (!own) continue;
    if ((x + 1 < w && labels[j + 1] && labels[j + 1] !== own) || (y + 1 < h && labels[j + w] && labels[j + w] !== own)) mask[j] = 0;
  }
  const d = insideDistance(mask, w, h);
  return { d, r: localRadius(d, w, h, Math.max(2, Math.round(reach * scale))), labels, palette: regions?.palette };
}
/** Unit direction across the stroke (towards the nearest edge), agreed between neighbours so stems and bowls stay even. */
function acrossField(form: Form, w: number, h: number, scale: number) {
  const size = w * h, xx = new Float32Array(size), xy = new Float32Array(size), yy = new Float32Array(size), soft = boxBlur(form.d, w, h, Math.max(1, Math.round(scale)));
  let sum = 0, count = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const j = y * w + x; if (form.d[j] <= 0) continue;
    const gx = soft[j + 1] - soft[j - 1], gy = soft[j + w] - soft[j - w]; xx[j] = gx * gx; xy[j] = gx * gy; yy[j] = gy * gy; sum += form.r[j]; count++;
  }
  const blur = Math.max(1, Math.round(Math.min(sum / Math.max(1, count) * .9, 14 * scale))), pass = (f: Float32Array) => boxBlur(boxBlur(f, w, h, blur), w, h, Math.max(1, blur >> 1)), a = pass(xx), b = pass(xy), c = pass(yy), angle = new Float32Array(size);
  for (let j = 0; j < size; j++) angle[j] = .5 * Math.atan2(2 * b[j], a[j] - c[j]);
  return angle;
}

/** A material with plain settings; anything left out uses its default. */
export function renderMaterial(type: MaterialId, data: Uint8ClampedArray, w: number, h: number, scale: number, seed: number, settings: Record<string, number | string>) {
  const value = (key: string) => { const control = CONTROLS[type].find(item => item.key === key), given = settings[key]; return control?.type === 'range' ? typeof given === 'number' ? clamp(given, control.min, control.max) : control.default : given ?? control?.default ?? 0; };
  return applyMaterial(type, data, w, h, scale, seed, { n: key => Number(value(key)), p: key => Number(value(key)) / 100, col: key => hex(String(value(key))), text: key => String(value(key)) });
}

type Values = { n: (key: string) => number; p: (key: string) => number; col: (key: string) => RGB; text: (key: string) => string };
/** Works on the inked area plus the room shadows, felt and threads need, not on the empty space around it. */
export function applyMaterial(type: MaterialId, data: Uint8ClampedArray, w: number, h: number, scale: number, seed: number, values: Values): Uint8ClampedArray {
  let left = w, top = h, right = -1, bottom = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3]) { if (x < left) left = x; if (x > right) right = x; if (y < top) top = y; bottom = y; }
  if (right < 0) return data.slice();
  const room = Math.ceil((materialReaches(type) ? 34 : 2) * scale) + 2;
  left = Math.max(0, left - room); top = Math.max(0, top - room); right = Math.min(w - 1, right + room); bottom = Math.min(h - 1, bottom + room);
  const cw = right - left + 1, ch = bottom - top + 1;
  if (cw * ch > w * h * .92) return drawMaterial(type, data, w, h, scale, seed, values);
  const piece = new Uint8ClampedArray(cw * ch * 4), out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < ch; y++) { const at = ((y + top) * w + left) * 4; piece.set(data.subarray(at, at + cw * 4), y * cw * 4); }
  const drawn = drawMaterial(type, piece, cw, ch, scale, seed, values);
  for (let y = 0; y < ch; y++) out.set(drawn.subarray(y * cw * 4, (y + 1) * cw * 4), ((y + top) * w + left) * 4);
  return out;
}
function drawMaterial(type: MaterialId, data: Uint8ClampedArray, w: number, h: number, scale: number, seed: number, { n, p, col, text }: Values): Uint8ClampedArray {
  const out = new Uint8ClampedArray(data.length), size = w * h;
  scale *= artworkFit(data, w, h, scale);
  const azimuth = (CONTROLS[type].some(c => c.key === 'light') ? n('light') : 225) * Math.PI / 180, lx = Math.cos(azimuth) * .66, ly = Math.sin(azimuth) * .66, lz = .75, hl = Math.hypot(lx, ly, lz + 1), hx = lx / hl, hy = ly / hl, hz = (lz + 1) / hl;

  /** Soft shadow the raised print throws on the garment. */
  const castShadow = (height: number, strength: number, grow?: Float32Array) => {
    if (strength <= 0) return;
    const mask = new Float32Array(size); for (let j = 0; j < size; j++) mask[j] = grow ? grow[j] : data[j * 4 + 3] / 255;
    const near = Math.max(1, Math.round(height * .35)), soft = boxBlur(boxBlur(mask, w, h, near), w, h, near), sx = Math.round(-lx * height * .8), sy = Math.round(-ly * height * .8);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const j = y * w + x; if (out[j * 4 + 3] === 255) continue;
      const u = x - sx, v = y - sy, far = u < 0 || v < 0 || u >= w || v >= h ? 0 : soft[v * w + u];
      behind(out, j * 4, 10, 10, 14, Math.max(far * .6, soft[j] * .45) * strength);
    }
  };
  /** Thread ends that came loose, drawn from the edge in the artwork's own colour. */
  const strands = (form: Form, amount: number, width: number, longest: number, colour?: RGB, outward = false) => {
    if (amount <= 0) return;
    const edge: number[] = [];
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { const j = y * w + x; if (form.d[j] > 0 && form.d[j] <= 1.5 && data[j * 4 + 3] > 120) edge.push(j); }
    if (!edge.length) return;
    const count = Math.min(5000, Math.round(edge.length / scale * (outward ? .55 * amount : .05 * amount))), radius = Math.max(.35, width * scale * .5);
    for (let k = 0; k < count; k++) {
      const start = edge[Math.floor(hash(k, 1, seed + 71) * edge.length)], sx = start % w, sy = (start - sx) / w, gx = form.d[start + 1] - form.d[start - 1], gy = form.d[start + w] - form.d[start - w], away = Math.atan2(-gy, -gx);
      let angle = away + (hash(k, 2, seed) - .5) * (outward ? 1.1 : 2.6), x = sx, y = sy, bend = (hash(k, 3, seed) - .5) * (outward ? .16 : .5) / scale;
      const length = longest * scale * (outward ? .35 + hash(k, 4, seed) * .65 : .25 + hash(k, 4, seed) ** 2 * .75), ink = colour ?? [data[start * 4], data[start * 4 + 1], data[start * 4 + 2]], tone = .78 + hash(k, 5, seed) * .4, step = Math.max(.6, radius * .6);
      for (let t = 0; t < length; t += step) {
        angle += bend * step; bend += (hash(k, Math.floor(t / scale / 3), seed + 9) - .5) * .05 / scale; x += Math.cos(angle) * step; y += Math.sin(angle) * step;
        const reach = radius * (1 - t / length * .45), x0 = Math.floor(x - reach - 1), x1 = Math.ceil(x + reach + 1), y0 = Math.floor(y - reach - 1), y1 = Math.ceil(y + reach + 1);
        if (x0 < 0 || y0 < 0 || x1 >= w || y1 >= h) break;
        for (let v = y0; v <= y1; v++) for (let u = x0; u <= x1; u++) {
          const q = Math.hypot(u - x, v - y), cover = clamp(reach + .5 - q); if (cover <= 0) continue;
          const lit = tone * (1.08 - q / (reach + .5) * .35); over(out, (v * w + u) * 4, ink[0] * lit, ink[1] * lit, ink[2] * lit, cover);
        }
      }
    }
  };
  /** Ink under a light. Dark inks still get a visible shine, as real black foam and thread do. */
  const paint = (i: number, r: number, g: number, b: number, level: number, shine: number, alpha: number) => {
    const lum = (r * .3 + g * .59 + b * .11) / 255, lift = clamp((.2 - lum) * 5) * 24 * level, s = clamp(shine);
    r = r * level + lift; g = g * level + lift; b = b * level + lift;
    out[i] = r + (255 - r) * s; out[i + 1] = g + (255 - g) * s; out[i + 2] = b + (255 - b) * s; out[i + 3] = 255 * clamp(alpha);
  };
  /**
   * One thread. `f` is the place across the thread (-.5 to .5), (tx,ty) its direction and (gx,gy) the slope below it.
   * Thread shines in a band where it lies square to the light, which is what makes satin read as satin.
   */
  const stitch = (i: number, ink: ArrayLike<number>, at: number, f: number, tx: number, ty: number, gx: number, gy: number, sheen: number, tone: number, alpha: number) => {
    const round = Math.sqrt(Math.max(0, 1 - 4 * f * f)), across = f * 1.5; let nx = -gx - ty * across, ny = -gy + tx * across; const nn = Math.hypot(nx, ny, 1); nx /= nn; ny /= nn;
    const slope = gx * tx + gy * ty, tl = Math.hypot(1, slope), along = (tx * hx + ty * hy + slope * hz) / tl, band = Math.max(0, 1 - along * along) ** 22, diffuse = Math.max(0, nx * lx + ny * ly + lz / nn);
    paint(i, ink[at], ink[at + 1], ink[at + 2], (.42 + diffuse * .68) * (.7 + .34 * round) * tone, band * round * sheen * .5, alpha);
  };
  const surface = (form: Form, height: (j: number) => number, blur: number) => {
    const z = new Float32Array(size); for (let j = 0; j < size; j++) if (form.d[j] > 0) z[j] = height(j);
    return boxBlur(boxBlur(z, w, h, blur), w, h, Math.max(1, blur >> 1));
  };
  const slopes = (z: Float32Array, x: number, y: number): [number, number] => { const j = y * w + x; return [(z[x < w - 1 ? j + 1 : j] - z[x > 0 ? j - 1 : j]) * .5, (z[y < h - 1 ? j + w : j] - z[y > 0 ? j - w : j]) * .5]; };
  const inkOf = (form: Form, j: number): [ArrayLike<number>, number] => form.palette && form.labels![j] ? [form.palette[form.labels![j] - 1], 0] : [data, j * 4];

  if (isSpecialMaterial(type)) { drawSpecialMaterial(type, { out, data, w, h, scale, seed, size, lx, ly, lz, hx, hy, hz, n, p, col, text, castShadow, strands, paint, surface, slopes, inkOf, measure, acrossField }); return out; }
  switch (type) {
    case 'satin-embroidery': case 'puff-embroidery': case 'worn-stitch': case 'fill-embroidery': {
      const form = measure(data, w, h, scale, 26), fill = type === 'fill-embroidery', bold = type === 'puff-embroidery', across = acrossField(form, w, h, scale), width = n('thread') * scale, longest = n('length') * scale, wear = p('wear'), sheen = p('sheen'), raise = p('raise') * (bold ? 1.15 : .75), border = fill ? n('border') * scale : 0;
      // The satin border narrows on thin strokes, so there is always some fill left inside.
      const rim = (j: number) => border && Math.min(border, form.r[j] * .5);
      const z = surface(form, j => { const border = rim(j), r = border ? (form.d[j] < border ? border / 2 : 9 * scale) : Math.min(form.r[j], 16 * scale), t = border && form.d[j] < border ? 1 - Math.abs(form.d[j] - r) / r : clamp(form.d[j] / Math.max(1, r)); return Math.sqrt(Math.max(0, 1 - (1 - t) ** 2)) * Math.max(1, r) * raise * (fill && !(form.d[j] < border) ? .35 : 1); }, Math.max(1, Math.round(scale * .7)));
      const straight = fill ? n('angle') * Math.PI / 180 : 0, slant = fill ? .2 : n('slant') * Math.PI / 180, steps = Math.PI / 36;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, i = j * 4, a = data[i + 3] / 255; if (!a) continue;
        const border = rim(j), edge = !fill || form.d[j] < border, direction = edge ? Math.round(across[j] / steps) * steps + slant : straight, sector = edge ? Math.round(across[j] / steps) : 99, tx = Math.cos(direction), ty = Math.sin(direction), u = (-x * ty + y * tx) / width, row = Math.floor(u), f = u - row - .5, along = x * tx + y * ty, id = hash(row, sector, seed);
        // Long stitches are split, each row in its own place.
        const split = edge ? form.r[j] * 2 > longest && !(border > 0) : true, part = along / longest + (edge ? id : fract(row * .382) + (id - .5) * .12), piece = split ? Math.floor(part) : 0, end = split ? Math.min(fract(part), 1 - fract(part)) * longest : 99;
        const [gx, gy] = slopes(z, x, y), [ink, at] = inkOf(form, j), dip = split ? .55 + .45 * smooth(end / (width * .9)) : 1, tone = (.93 + hash(row, sector + piece * 7, seed + 5) * .14) * dip;
        let alpha = a * (edge ? clamp(form.d[j] - id * scale * .55 + a) : 1);
        if (wear > 0) {
          const patch = fbm(x / (16 * scale), y / (16 * scale), seed + 31), gone = hash(row, piece + sector * 13, seed + 3) * .55 + patch * .75 < wear * .92 - .06, frayed = 1 - clamp(form.d[j] / (4 * scale));
          if (gone && hash(row, Math.floor(along / (5 * scale)), seed + 8) > .1) { alpha *= 0; }
          else if (frayed > 0 && hash(row, 4, seed + 6) < wear * .7) alpha *= clamp(form.d[j] - hash(row, 9, seed) * 4 * scale * wear + .5);
        }
        stitch(i, ink, at, f, tx, ty, gx, gy, sheen, tone, alpha);
        if (border && Math.abs(form.d[j] - border) < scale * .5) { out[i] *= .74; out[i + 1] *= .74; out[i + 2] *= .74; }
      }
      strands(form, p('loose') + wear * .25, n('thread') * .7, 15);
      castShadow((bold ? 5 : 2.2) * scale * (.4 + p('raise')), wear > .1 ? .35 : .6, wear > .1 ? Float32Array.from({ length: size }, (_, j) => out[j * 4 + 3] / 255) : undefined);
      return out;
    }
    case 'chain-embroidery-fill': {
      const form = measure(data, w, h, scale, 26), across = acrossField(form, w, h, scale), rowW = n('size') * scale, len = n('length') * scale, raise = p('raise'), sheen = p('sheen'), wear = p('wear'), z = surface(form, j => { const t = clamp(form.d[j] / Math.max(1, Math.min(form.r[j], 12 * scale))); return Math.sqrt(1 - (1 - t) ** 2) * 5 * scale * raise; }, Math.max(1, Math.round(scale))), steps = Math.PI / 24;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, i = j * 4, a = data[i + 3] / 255; if (!a) continue;
        // Rows follow the outline inwards; whole rows are fitted to each width so none is cut in half.
        const rows = Math.max(1, Math.round(form.r[j] / rowW)), wide = form.r[j] / rows, v = Math.min(form.d[j] / wide, rows - .001), row = Math.floor(v), b = (v - row - .5) * 2, q = Math.round(across[j] / steps) * steps, tx = -Math.sin(q), ty = Math.cos(q), s = (x * tx + y * ty) / len + row * .5, link = Math.floor(s), c = s - link;
        const [gx, gy] = slopes(z, x, y), [ink, at] = inkOf(form, j), open = .62 * Math.sin(Math.PI * clamp(c * .92 + .04)) ** .7, dist = Math.abs(Math.abs(b) - open), body = 1 - clamp(dist / .42), tip = c > .86 || c < .1 ? 1 - Math.min(1, Math.abs(b) / .5) : 0, height = Math.max(body, tip), missing = wear > 0 && hash(link, row + 5, seed) * .5 + fbm(x / (15 * scale), y / (15 * scale), seed + 3) * .7 < wear * .9;
        if (missing) continue;
        const side = Math.sign(b) || 1, lean = side * (Math.abs(b) - open) * 1.6, nx = -gx + Math.cos(q) * lean, ny = -gy + Math.sin(q) * lean, nn = Math.hypot(nx, ny, 1), diffuse = Math.max(0, (nx * lx + ny * ly + lz) / nn), twist = Math.sin((c * 5 + b * 2.2 * side) * Math.PI) * .06;
        paint(i, ink[at], ink[at + 1], ink[at + 2], (.3 + diffuse * .72) * (.52 + .55 * smooth(height * 1.4)) + twist, height ** 3 * sheen * .22 * diffuse, a);
      }
      strands(form, p('loose') + wear * .2, .9, 13); castShadow(3 * scale, .5);
      return out;
    }
    case 'cross-embroidery': {
      const cell = n('size') * scale, width = n('thread') * scale, sheen = p('sheen'), wear = p('wear');
      for (let gy = 0; gy * cell < h; gy++) for (let gx = 0; gx * cell < w; gx++) {
        const cx = (gx + .5) * cell, cy = (gy + .5) * cell; let r = 0, g = 0, b = 0, a = 0, c = 0;
        for (let k = 0; k < 9; k++) { const x = Math.floor(cx + ((k % 3) - 1) * cell * .3), y = Math.floor(cy + (Math.floor(k / 3) - 1) * cell * .3); c++; if (x < 0 || y < 0 || x >= w || y >= h) continue; const i = (y * w + x) * 4, v = data[i + 3] / 255; r += data[i] * v; g += data[i + 1] * v; b += data[i + 2] * v; a += v; }
        if (a / c < .5 || wear > 0 && hash(gx, gy, seed) * .5 + fbm(gx / 4, gy / 4, seed + 2) * .7 < wear * .9) continue;
        const ink = [r / a, g / a, b / a], tone = .92 + hash(gx, gy, seed + 1) * .16, half = cell * .5;
        for (let y = Math.max(0, Math.floor(cy - half - 1)); y < Math.min(h, cy + half + 1); y++) for (let x = Math.max(0, Math.floor(cx - half - 1)); x < Math.min(w, cx + half + 1); x++) {
          const dx = x - cx, dy = y - cy;
          for (const up of [false, true]) {
            const tx = Math.SQRT1_2, ty = up ? -Math.SQRT1_2 : Math.SQRT1_2, along = dx * tx + dy * ty, side = -dx * ty + dy * tx, reach = half * 1.3 - width * .4, cover = clamp(width * .5 + .5 - Math.abs(side)) * clamp(reach + .5 - Math.abs(along)); if (cover <= 0) continue;
            const was = [out[(y * w + x) * 4], out[(y * w + x) * 4 + 1], out[(y * w + x) * 4 + 2], out[(y * w + x) * 4 + 3]], i = (y * w + x) * 4, bow = -along / half * .5; stitch(i, ink, 0, clamp(side / width, -.5, .5), tx, ty, bow * tx, bow * ty, sheen, tone * (up ? 1.04 : .84), cover);
            const top = [out[i], out[i + 1], out[i + 2]]; out[i] = was[0]; out[i + 1] = was[1]; out[i + 2] = was[2]; out[i + 3] = was[3]; over(out, i, top[0], top[1], top[2], cover);
          }
        }
      }
      castShadow(1.6 * scale, .55, Float32Array.from({ length: size }, (_, j) => out[j * 4 + 3] / 255));
      return out;
    }
    case 'outline-stitch': case 'applique': case 'raw-applique': {
      const form = measure(data, w, h, scale, 20, type !== 'outline-stitch'), raw = type === 'raw-applique', sewn = type === 'outline-stitch', angle = acrossField(form, w, h, scale), width = n('thread') * scale, picked = col('color'), tone = text('tone'), wear = sewn ? p('wear') : 0, steps = Math.PI / 36, weave = sewn ? 0 : p('weave'), edgeStitch = sewn || raw ? 'running' : text('edge'), band = type === 'applique' ? n('border') * scale : 0, raise = sewn ? 0 : p('raise');
      const z = surface(form, j => (1 - Math.exp(-form.d[j] / (1.6 * scale))) * 2.4 * scale * raise, 1), twill = 1.5 * scale, stitchLen = (sewn ? n('length') : 5) * scale;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, i = j * 4, a = data[i + 3] / 255; if (!a) continue;
        // On thin strokes the stitching moves in with the edge, so it never runs off the artwork.
        const d = form.d[j], border = Math.min(band, form.r[j] * .6), q = Math.round(angle[j] / steps) * steps, nx0 = Math.cos(q), ny0 = Math.sin(q);
        if (sewn) { if (text('fill') === 'keep') { out[i] = data[i]; out[i + 1] = data[i + 1]; out[i + 2] = data[i + 2]; out[i + 3] = data[i + 3]; } }
        else {
          const [gx, gy] = slopes(z, x, y), cord = fract((x + y) / (twill * 2)) - .5, over1 = fract((x - y) / (twill * 2) + Math.floor((x + y) / (twill * 2)) * .5) - .5, nn = Math.hypot(gx, gy, 1), diffuse = Math.max(0, (-gx * lx - gy * ly + lz) / nn), cloth = 1 + weave * ((.25 - cord * cord * 1.4) * .5 - Math.max(0, Math.abs(over1) - .38) * 1.4 + (hash(Math.floor(x / scale), Math.floor(y / scale), seed) - .5) * .12), ragged = raw ? clamp(d - (hash(Math.floor((x * -ny0 + y * nx0) / (.9 * scale)), 3, seed) * p('fray') * 2.2) * scale + a) : 1;
          paint(i, data[i], data[i + 1], data[i + 2], (.36 + diffuse * .84) * cloth, 0, a * ragged);
        }
        const ink: RGB = tone === 'pick' ? picked : tone === 'ink' ? [data[i], data[i + 1], data[i + 2]] : data[i] * .3 + data[i + 1] * .59 + data[i + 2] * .11 > 140 ? [38, 39, 44] : [246, 243, 235];
        const tangentX = -ny0, tangentY = nx0, run = (x * tangentX + y * tangentY);
        if (edgeStitch === 'running') {
          const rows = Math.round(n0('rows')), inset = Math.min((sewn || raw ? n('inset') : 0) * scale || border, form.r[j] * .6), gap = (sewn ? n('gap') : 2.6) * scale;
          for (let k = 0; k < rows; k++) {
            const off = d - inset - k * gap; if (Math.abs(off) > width * 1.6) continue;
            const s = run / stitchLen + k * .5, link = Math.floor(s), c = (s - link - .5) * stitchLen, reach = stitchLen * .36; if (wear > 0 && hash(link, k + Math.round(q * 9), seed) < wear * .8) continue;
            const end = Math.max(0, Math.abs(c) - reach + width * .4), dist = Math.hypot(end, off), cover = clamp(width * .5 + .5 - dist), press = clamp(width * 1.3 - dist) / (width * 1.3);
            if (out[i + 3] && cover < 1 && press > 0) { const dark = 1 - press * .4; out[i] *= dark; out[i + 1] *= dark; out[i + 2] *= dark; }
            if (cover > 0) { const lit = .72 + .36 * Math.sqrt(Math.max(0, 1 - (dist / (width * .5 + .5)) ** 2)) - off / width * (nx0 * lx + ny0 * ly) * .2; over(out, i, ink[0] * lit, ink[1] * lit, ink[2] * lit, cover); }
          }
        } else if (edgeStitch === 'satin' && d < border) {
          const t = (d - border / 2) / (border / 2), slope = -t / Math.sqrt(Math.max(.2, 1 - t * t)) * .9, u = run / width, row = Math.floor(u), slant = .1, tx = Math.cos(q + slant), ty = Math.sin(q + slant), g = [form.d[Math.min(size - 1, j + 1)] - form.d[Math.max(0, j - 1)], form.d[Math.min(size - 1, j + w)] - form.d[Math.max(0, j - w)]], gl = Math.hypot(g[0], g[1]) || 1;
          stitch(i, ink, 0, u - row - .5, tx, ty, g[0] / gl * slope, g[1] / gl * slope, .5, .94 + hash(row, 2, seed) * .12, a);
          if (border - d < scale * .8) { out[i] *= .72; out[i + 1] *= .72; out[i + 2] *= .72; }
        } else if (edgeStitch === 'zigzag' && d < border + width) {
          const s = run / (3.2 * scale), c = fract(s), path = (c < .5 ? c * 2 : 2 - c * 2) * border, dist = Math.abs(d - path) * .72, cover = clamp(width * .5 + .5 - dist);
          if (cover > 0) { const lit = 1.06 - dist / width * .55; over(out, i, ink[0] * lit, ink[1] * lit, ink[2] * lit, cover); } else if (dist < width) { out[i] *= .82; out[i + 1] *= .82; out[i + 2] *= .82; }
        }
      }
      if (raw) strands(form, p('fray'), .55, n('length'), undefined, true);
      if (sewn && text('fill') === 'empty') castShadow(1.4 * scale, .5, Float32Array.from({ length: size }, (_, j) => out[j * 4 + 3] / 255)); else if (!sewn) castShadow(2.6 * scale * (.4 + raise), .7);
      return out;
    }
    case 'chenille-patch': {
      const form = measure(data, w, h, scale, 26), loop = n('size') * scale, raise = p('raise'), fluff = p('fluff'), border = n('border') * scale, felt = col('color');
      const tuft = (x: number, y: number) => { const u = x / loop, v = y / loop, ix = Math.floor(u), iy = Math.floor(v); let best = 9, id = 0, bx = 0, by = 0; for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) { const px = ix + ox + .15 + hash(ix + ox, iy + oy, seed) * .7, py = iy + oy + .15 + hash(ix + ox, iy + oy, seed + 7) * .7, d = Math.hypot(u - px, v - py); if (d < best) { best = d; id = hash(ix + ox, iy + oy, seed + 17); bx = u - px; by = v - py; } } return [best, id, bx, by]; };
      const dome = surface(form, j => { const t = clamp(form.d[j] / Math.max(1, Math.min(form.r[j], 11 * scale))); return Math.sqrt(1 - (1 - t) ** 2) * 6 * scale * raise; }, Math.max(1, Math.round(scale)));
      const rows = text('pile') === 'yarn', flow = rows ? boxBlur(form.d, w, h, Math.max(1, Math.round(scale * .8))) : undefined;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, i = j * 4, a = data[i + 3] / 255; if (!a) continue;
        if (rows) {
          // Rows of thick yarn that follow the outline, each a chain of soft loops, as a chenille machine lays them.
          const [ink, at] = inkOf(form, j), [sx, sy] = slopes(flow!, x, y), [gx, gy] = slopes(dome, x, y), sl = Math.hypot(sx, sy) || 1, ox = sx / sl, oy = sy / sl, tx = -oy, ty = ox;
          const wobble = (noise(x / (loop * 2.2), y / (loop * 2.2), seed + 5) - .5) * .5, depth = flow![j] / loop + wobble, row = Math.floor(depth), f = depth - row - .5;
          const along = (x * tx + y * ty) / (loop * .82) + hash(row, 3, seed) * 7 + Math.abs(f) * .9, link = Math.floor(along), g = along - link - .5;
          const round = Math.sqrt(Math.max(0, 1 - Math.min(1, (f * f * 3.4 + g * g * 2.1)))), tone = .93 + hash(link, row, seed + 9) * .14;
          const fuzz = (hash(Math.floor(x / scale * 2), Math.floor(y / scale * 2), seed + 2) - .5) * fluff * .26 + (noise(x / (scale * .8), y / (scale * .8), seed + 3) - .5) * fluff * .3;
          const strand = Math.sin((along * 2 + f * 3) * Math.PI * 2) * .1, nx = -gx * .8 + ox * f * 1.7 + tx * g * 1.1, ny = -gy * .8 + oy * f * 1.7 + ty * g * 1.1, nn = Math.hypot(nx, ny, 1), diffuse = Math.max(0, (nx * lx + ny * ly + lz) / nn);
          const nap = noise(x / (scale * .9), y / (scale * .9), seed + 11) * fluff * scale * 1.1;
          paint(i, ink[at], ink[at + 1], ink[at + 2], ((.42 + diffuse * .62) * (.62 + .42 * round) + strand * round) * tone + fuzz, 0, a * clamp(form.d[j] - nap + .8));
          continue;
        }
        const [dist, id, bx, by] = tuft(x, y), [gx, gy] = slopes(dome, x, y), [ink, at] = inkOf(form, j), turn = Math.atan2(by, bx), yarn = Math.sin(dist * 13 + turn + id * 9), nx = -gx + bx * 1.5 + Math.cos(turn) * yarn * .22, ny = -gy + by * 1.5 + Math.sin(turn) * yarn * .22, nn = Math.hypot(nx, ny, 1), diffuse = Math.max(0, (nx * lx + ny * ly + lz) / nn), hair = (hash(Math.floor(x / scale * 1.6), Math.floor(y / scale * 1.6), seed + 2) - .5) * fluff * .3, deep = 1 - smooth((dist - .38) * 2.1) * .5;
        paint(i, ink[at], ink[at + 1], ink[at + 2], (.36 + diffuse * .78) * deep * (.92 + id * .16) + hair, 0, a * clamp(form.d[j] - (1 - smooth(1 - dist)) * loop * .3 + .6));
      }
      const outside = new Float32Array(size); let grown: Float32Array | undefined;
      if (border > 0) {
        for (let j = 0; j < size; j++) outside[j] = data[j * 4 + 3] > 127 ? 0 : 1;
        const far = insideDistance(outside, w, h); grown = new Float32Array(size);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const j = y * w + x, cover = clamp(border + .5 - far[j]); if (cover <= 0) continue;
          grown[j] = cover; const nap = .93 + (noise((x + y * .6) / (2.4 * scale), (y - x * .6) / (.42 * scale), seed + 4) - .5) * .13 + (noise((x - y * .8) / (.42 * scale), (y + x * .8) / (2.4 * scale), seed + 5) - .5) * .13 + (noise(x / (3 * scale), y / (3 * scale), seed + 6) - .5) * .1, near = 1 - .42 * Math.exp(-far[j] / (1.7 * scale)), rim = border - far[j] < scale ? .9 : 1; behind(out, j * 4, felt[0] * nap * near * rim, felt[1] * nap * near * rim, felt[2] * nap * near * rim, cover);
        }
      }
      castShadow(3.4 * scale, .7, grown);
      return out;
    }
    case 'soft-puff': case 'marshmallow-puff': case 'cracked-puff': case 'suede-puff': case 'high-density': case 'gel-print': {
      const form = measure(data, w, h, scale, 30), depth = n('depth') * scale, round = p('round'), gloss = p('gloss'), gel = type === 'gel-print', lumps = type === 'marshmallow-puff', cracked = type === 'cracked-puff', suede = type === 'suede-puff', texture = gel ? 0 : p('texture'), wrinkle = lumps ? p('wrinkle') : 0, cracks = cracked ? p('cracks') : 0, reach = scale * (1.2 + round * round * 22);
      const wall = cracks > 0 ? new Float32Array(size) : undefined;
      const z = surface(form, j => {
        const x = j % w, y = (j - x) / w, r = Math.max(1, Math.min(form.r[j], reach)), t = clamp(form.d[j] / r); let v = Math.sqrt(Math.max(0, 1 - (1 - t) ** 2)) * Math.min(depth, r * (lumps ? 1.25 : 1));
        if (lumps) { v += (fbm(x / (9 * scale), y / (9 * scale), seed) - .5) * depth * texture * .75 * t; const near = Math.exp(-(((form.d[j] / scale - 3.2) / 2.6) ** 2)), along = noise(x / (2.1 * scale), y / (2.1 * scale), seed + 12); v -= near * smooth((along - .42) * 3.2) * depth * wrinkle * .3; }
        if (wall) { const s = n('size') * scale, wx = x / s + (noise(x / (s * .3), y / (s * .3), seed + 1) - .5) * .3, wy = y / s + (noise(x / (s * .3), y / (s * .3), seed + 2) - .5) * .3, gate = smooth((fbm(x / (34 * scale), y / (34 * scale), seed + 8) - .62 + cracks * .55) * 5), c = gate * (1 - smooth(cellWall(wx, wy, seed) * s / (scale * (.7 + cracks * 1.9)))); wall[j] = c; v *= 1 - c * .8; }
        return v;
      }, Math.max(1, Math.round(scale * (type === 'high-density' ? .45 : lumps ? 1 : .7))));
      const smoothTop = gel || lumps ? boxBlur(z, w, h, Math.max(1, Math.round(scale))) : z, bump = suede ? 1 : type === 'high-density' ? .25 : .55;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, i = j * 4, a = data[i + 3] / 255; if (!a) continue;
        let [gx, gy] = slopes(smoothTop, x, y); const cell = scale * (suede ? .55 : .8), g1 = hash(Math.floor(x / cell), Math.floor(y / cell), seed + 3) - .5, g2 = hash(Math.floor(x / cell), Math.floor(y / cell), seed + 4) - .5, soft = lumps ? 0 : texture * bump;
        gx += g1 * soft * .5 + (noise(x / (2.6 * scale), y / (2.6 * scale), seed + 5) - .5) * soft * .5; gy += g2 * soft * .5 + (noise(x / (2.6 * scale), y / (2.6 * scale), seed + 6) - .5) * soft * .5;
        const nn = Math.hypot(gx, gy, 1), nx = -gx / nn, ny = -gy / nn, nz = 1 / nn, diffuse = Math.max(0, nx * lx + ny * ly + nz * lz), half = Math.max(0, nx * hx + ny * hy + nz * hz), rim = (1 - nz) ** 2, foot = 1 - .3 * Math.exp(-form.d[j] / (1.1 * scale)), crack = wall ? wall[j] : 0;
        const [ink, at] = inkOf(form, j), shine = gel ? half ** 70 * gloss * 1.1 + half ** 14 * gloss * .16 + rim * .14 : half ** (lumps ? 26 : 12) * gloss * (lumps ? .6 : .42), level = (gel ? .66 + diffuse * .5 : suede ? .5 + diffuse * .6 + g1 * texture * .2 : .36 + diffuse * .8) * foot * (1 - crack * .5);
        paint(i, ink[at], ink[at + 1], ink[at + 2], level, shine * (1 - crack), a * (gel ? 1 - p('clear') * .7 * nz * (1 - clamp(shine)) : 1) * (1 - smooth((crack - .72) * 5) * clamp(cracks * 1.3 - .35)));
      }
      castShadow(Math.min(9 * scale, depth * .75 + scale), p('shadow'));
      return out;
    }
    case 'flock-print': {
      const form = measure(data, w, h, scale, 20), pile = p('pile'), fibre = p('texture'), nap = n('direction') * Math.PI / 180, nx0 = Math.cos(nap), ny0 = Math.sin(nap), z = surface(form, j => (1 - Math.exp(-form.d[j] / (2 * scale))) * 3 * scale * pile, 1);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, i = j * 4, a = data[i + 3] / 255; if (!a) continue;
        const u = x * nx0 + y * ny0, v = -x * ny0 + y * nx0, hair = noise(u / (2.4 * scale), v / (.55 * scale), seed) - .5, stroke = fbm(u / (26 * scale), v / (15 * scale), seed + 3) - .5, [gx, gy] = slopes(z, x, y), nn = Math.hypot(gx, gy, 1), diffuse = Math.max(0, (-gx * lx - gy * ly + lz) / nn), rim = Math.exp(-form.d[j] / (1.6 * scale)), [ink, at] = inkOf(form, j), rough = hash(Math.floor(v / (.7 * scale)), Math.floor(u / (1.4 * scale)), seed + 9) * p('edge') * 2 * scale;
        paint(i, ink[at], ink[at + 1], ink[at + 2], .36 + diffuse * .74 + hair * fibre * .5 + stroke * fibre * .42, rim * .09 + Math.max(0, stroke) * .12, a * clamp(form.d[j] - rough + .6));
      }
      strands(form, p('edge') * .8, .3, 2.2, undefined, true); castShadow(2.4 * scale * (.4 + pile), .5);
      return out;
    }
    case 'reflective-print': {
      const tone = text('tone'), pattern = text('pattern'), cell = n('size') * scale, flash = p('flash'), sweep = n('direction') * Math.PI / 180, cs = Math.cos(sweep), sn = Math.sin(sweep), span = Math.max(1, Math.abs(cs) * w + Math.abs(sn) * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4, a = data[i + 3] / 255; if (!a) continue;
        const pos = .5 + ((x - w / 2) * cs + (y - h / 2) * sn) / span, beam = Math.exp(-(((pos - .46) / .13) ** 2)) + Math.exp(-(((pos - .72) / .035) ** 2)) * .5; let r = 168, g = 172, b = 178;
        if (tone === 'black') { r = 46; g = 47; b = 51; } else if (tone === 'ink') { r = data[i]; g = data[i + 1]; b = data[i + 2]; } else if (tone === 'rainbow') [r, g, b] = ramp(FOIL.holo, fract(pos * 1.7 + noise(x / (40 * scale), y / (40 * scale), seed) * .5)).map(v => v * .82) as RGB;
        let surfaceLight = 1;
        if (pattern === 'bead') { const row = Math.floor(y / (cell * .87)), u = x / cell + (row & 1) * .5, du = fract(u) - .5, dv = fract(y / (cell * .87)) - .5; surfaceLight = .84 + .34 * Math.exp(-(du * du + dv * dv) * 16) + (hash(Math.floor(u), row, seed) - .5) * .16; }
        else if (pattern === 'prism') { const u = (x + y * .58) / (cell * 2), v = (x - y * .58) / (cell * 2), k = (Math.floor(u) + Math.floor(v) + Math.floor(y * 1.16 / (cell * 2))) % 3; surfaceLight = [.82, 1, 1.18][(k + 3) % 3]; }
        paint(i, r, g, b, surfaceLight * (.86 + beam * .3), beam * flash * .85 * (.7 + (surfaceLight - .8) * .8), a);
      }
      return out;
    }
    case 'worn-foil': {
      const form = measure(data, w, h, scale, 20), stops = FOIL[text('tone')] ?? FOIL.gold, wear = p('wear'), flake = n('size') * scale, sweep = n('direction') * Math.PI / 180, cs = Math.cos(sweep), sn = Math.sin(sweep), span = Math.max(40 * scale, Math.abs(cs) * w + Math.abs(sn) * h), creases = p('creases'), shine = p('shine'), bare = text('under') === 'fabric', own = text('tone') === 'ink';
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, i = j * 4, a = data[i + 3] / 255; if (!a) continue;
        const big = fbm(x / (flake * 2.6), y / (flake * 2.6), seed), grit = fbm(x / (flake * .42), y / (flake * .42), seed + 5), edge = Math.exp(-form.d[j] / (2.5 * scale)) * .16, value = big * .5 + grit * .5 - edge, left = smooth((value - (.18 + wear * .5)) * 16 * Math.min(2, scale)), fold = cellWall(x / (17 * scale) + (noise(x / (7 * scale), y / (7 * scale), seed) - .5) * .8, y / (17 * scale), seed + 9), crease = (1 - smooth(fold * 9)) * creases;
        const pos = ((x - w / 2) * cs + (y - h / 2) * sn) / span * 2.4 + (noise(x / (26 * scale), y / (26 * scale), seed + 2) - .5) * creases * 1.5 + fold * creases * .5, wave = text('tone') === 'holo' ? fract(pos) : Math.abs(fract(pos) * 2 - 1), rgb = ramp(own ? [[data[i] * .35, data[i + 1] * .35, data[i + 2] * .35], [data[i], data[i + 1], data[i + 2]], [data[i] * .45 + 140, data[i + 1] * .45 + 140, data[i + 2] * .45 + 140], [data[i] * .75, data[i + 1] * .75, data[i + 2] * .75]] : stops, wave), bright = clamp((wave - .62) * 2) * shine * .5 + crease * .3 * shine;
        const under = bare ? 0 : a * (1 - left), foil = a * left, total = under + foil; if (total <= 0) continue;
        const lit = 1 - crease * .28; for (let c = 0; c < 3; c++) out[i + c] = (data[i + c] * under + (rgb[c] * lit + (255 - rgb[c] * lit) * bright) * foil) / total; out[i + 3] = total * 255;
      }
      return out;
    }
    case 'cracked-ink': {
      const cracks = p('cracks'), s = n('size') * scale, angle = n('angle') * Math.PI / 180, cs = Math.cos(angle), sn = Math.sin(angle), stretch = 1 + p('stretch') * 2.2, flakes = p('flakes'), lift = p('lift');
      const wallAt = (x: number, y: number) => { const u = (x * cs + y * sn) / s * Math.sqrt(stretch), v = (-x * sn + y * cs) / s / Math.sqrt(stretch), warp = (noise(u * 2.3, v * 2.3, seed + 1) - .5) * .5; return Math.min(cellWall(u + warp, v + warp, seed), cellWall(u * 2.7 + warp, v * 2.7, seed + 40) * .37 + .015 + .16 * noise(u * .8, v * .8, seed + 44)) * s; };
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4, a = data[i + 3] / 255; if (!a) continue;
        const area = .45 + fbm(x / (30 * scale), y / (30 * scale), seed + 6), open = scale * cracks * 2.1 * smooth(area * 1.6 - .5), d = wallAt(x, y), gap = clamp((d - open) / Math.max(.6, scale * .35) + .5), u = (x * cs + y * sn) / s * Math.sqrt(stretch), v = (-x * sn + y * cs) / s / Math.sqrt(stretch), chip = flakes > 0 && noise(u * 2.7, v * 2.7, seed + 12) * .5 + fbm(x / (18 * scale), y / (18 * scale), seed + 21) * .6 < flakes * .62 ? smooth((flakes * .62 - noise(u * 2.7, v * 2.7, seed + 12) * .5 - fbm(x / (18 * scale), y / (18 * scale), seed + 21) * .6) * 22) : 0;
        const rim = Math.exp(-Math.max(0, d - open) / (1.1 * scale)) * lift * cracks, facing = wallAt(x + lx * scale * 1.4, y + ly * scale * 1.4) < d ? 1 : -1;
        paint(i, data[i], data[i + 1], data[i + 2], 1 + (facing > 0 ? .1 : -.42) * rim, facing > 0 ? rim * .3 : 0, a * gap * (1 - chip));
      }
      return out;
    }
    case 'washed-ink': {
      const form = measure(data, w, h, scale, 10, false), fade = p('fade'), knit = p('weave'), cell = n('size') * scale, edge = p('edge') * 5 * scale, uneven = p('patch');
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, i = j * 4, a = data[i + 3] / 255; if (!a) continue;
        // Knit columns: ink sits on the raised yarn and leaves the valleys between.
        const column = fract(x / cell) - .5, slope = Math.abs(column) * .9, row = fract(y / (cell * .72) + slope) - .5, yarn = 1 - clamp(Math.max(Math.abs(row) * 1.5 - .15, .5 - Math.abs(column) > .42 ? .7 : 0)), cloud = fbm(x / (44 * scale), y / (44 * scale), seed), fine = hash(Math.floor(x / scale), Math.floor(y / scale), seed + 2), soft = edge ? smooth((form.d[j] + edge * .15) / edge) : 1, wash = 1 - fade * (.55 + (cloud - .5) * uneven * 2.4);
        for (let c = 0; c < 3; c++) out[i + c] = data[i + c] + (255 - data[i + c]) * fade * .08;
        out[i + 3] = 255 * clamp(a * soft * clamp(wash) * (1 - knit * (1 - yarn) * .72) * (1 - fine * knit * .16));
      }
      return out;
    }
  }
  return data.slice();
  function n0(key: string) { return CONTROLS[type].some(c => c.key === key) ? n(key) : 1; }
}
