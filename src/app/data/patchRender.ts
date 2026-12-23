import type { GarmentDetail } from './garmentDetails';
import { patchEdge, patchItemBox, patchSettings, patchTextGeometry, isEnamel, type PatchItem, type PatchLine } from './garmentPatches';
import { PATCH_MOTIFS } from './patchMotifs';
import { insetLine, patchOutline, pathOf, pinkedLine, walkOutline, type Point } from './patchShapes';
import { patchTexture } from '../lib/patchTextures';

type Attributes = Record<string, string | number | undefined>;
type Texture = Parameters<typeof patchTexture>[0];

const channels = (hex: string) => { const value = /^#([0-9a-f]{6}|[0-9a-f]{3})/i.exec(hex)?.[1] ?? 'cccccc', full = value.length === 3 ? value.replace(/./g, '$&$&') : value; return [0, 2, 4].map(at => parseInt(full.slice(at, at + 2), 16)); };
/** Above 0 mixes towards white, below 0 towards black. */
export const shade = (hex: string, amount: number) => '#' + channels(hex).map(value => Math.round(amount > 0 ? value + (255 - value) * amount : value * (1 + amount)).toString(16).padStart(2, '0')).join('');

/** Each material's surface, how strongly it shows, and how thick it stands (in patch units). */
const LOOKS: Record<string, { texture?: Texture; strength?: number; thick?: number; sheen?: number }> = {
  embroidered: { texture: 'embroidered', strength: .8, sheen: .25 }, woven: { texture: 'woven', strength: .8, sheen: .15 }, chenille: { texture: 'chenille', strength: 1, thick: 1.6, sheen: .1 },
  twill: { texture: 'twill', strength: .75, sheen: .15 }, bullion: { texture: 'bullion', strength: 1, thick: .8, sheen: .8 }, printed: { texture: 'printed', strength: .7, sheen: .12 },
  felt: { texture: 'felt', strength: .5, thick: 1, sheen: .06 }, canvas: { texture: 'canvas', strength: .7, sheen: .08 }, denim: { texture: 'denim', strength: .85, sheen: .06 }, satin: { texture: 'satin', strength: .6, sheen: 1.3 }, velvet: { texture: 'velvet', strength: .8, sheen: .5 },
  leather: { texture: 'leather', strength: .8, thick: 1.4, sheen: .5 }, fauxLeather: { texture: 'fauxLeather', strength: .8, thick: 1.1, sheen: .7 }, suede: { texture: 'suede', strength: .65, thick: 1.2, sheen: .08 },
  pvc: { texture: 'rubber', strength: .5, thick: 2, sheen: .55 }, silicone: { texture: 'rubber', strength: .3, thick: 1.5, sheen: .3 }, clearTpu: { thick: 1.4, sheen: 1 }, acrylic: { thick: 2.4, sheen: .9 },
  metal: { thick: 1.6 }, hardEnamel: { thick: 1.8, sheen: .8 }, softEnamel: { texture: 'rubber', strength: .4, thick: 1.8, sheen: .4 }, buttonBadge: { thick: 1.4, sheen: 0 },
  reflective: { texture: 'reflective', strength: .7, sheen: 1.4 }, sequin: { texture: 'sequin', strength: 1, thick: .6, sheen: .2 }, rhinestone: { texture: 'rhinestone', strength: 1, thick: 1.2, sheen: .3 },
};

export function patchSvg(detail: GarmentDetail, ratio = 1.25) {
  const settings = patchSettings(detail.patch), look = LOOKS[settings.material] ?? {};
  const width = 200, height = width / Math.max(.05, ratio), shorter = Math.min(width, height);
  const fill = /^#[0-9a-f]{3,8}$/i.test(detail.fill) ? detail.fill : '#D4D4D4', outline = /^#[0-9a-f]{3,8}$/i.test(detail.outline) ? detail.outline : '#141414';
  const enamel = isEnamel(settings.material), plating = enamel ? outline : fill, metallic = settings.material === 'metal';
  // Threads and grain keep their real size, so a large back patch shows finer texture than a small chest one.
  const worn = detail.scaleX ?? detail.scale ?? 1, fine = Math.max(.42, Math.min(1.9, 1 / Math.max(.2, worn) ** .8));
  const raise = { flat: 0, low: .6, medium: 1.1, high: 1.8 }[settings.depth], thick = (look.thick ?? 0) * (raise ? .5 + raise * .6 : 0);

  const document = new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg"/>', 'image/svg+xml'), svg = document.documentElement;
  const append = (tag: string, attributes: Attributes, parent: Element = svg) => {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attributes)) if (value !== undefined) element.setAttribute(key, typeof value === 'number' ? String(Math.round(value * 1000) / 1000) : value);
    parent.appendChild(element); return element;
  };
  for (const [key, value] of Object.entries({ viewBox: `0 0 ${width} ${Math.round(height * 1000) / 1000}`, preserveAspectRatio: 'none', 'data-patch-material': settings.material, 'data-patch-application': settings.application, 'data-patch-finish': settings.finish, overflow: 'visible' })) svg.setAttribute(key, value);
  const prefix = `patch-${detail.id.replace(/[^a-zA-Z0-9-]/g, '')}`, url = (name: string) => `url(#${prefix}-${name})`, defs = append('defs', {});

  /* ---- Paints ---- */
  const made = new Set<string>();
  const once = (name: string, make: (id: string) => void) => { if (!made.has(name)) { made.add(name); make(`${prefix}-${name}`); } return url(name); };
  const texture = (name: Texture, angle = 0, zoom = 1) => once(`${name}-${Math.round(angle)}-${Math.round(zoom * 100)}`, id => {
    const tile = patchTexture(name), scale = fine * zoom * Math.max(20, Math.min(400, settings.textureScale)) / 100;
    const pattern = append('pattern', { id, width: tile.units, height: tile.units, patternUnits: 'userSpaceOnUse', patternTransform: `rotate(${angle}) scale(${Math.round(scale * 1000) / 1000})` }, defs);
    append('image', { href: tile.href, width: tile.units, height: tile.units, preserveAspectRatio: 'none' }, pattern);
  });
  const gradient = (name: string, stops: [number, string, number?][], place: Attributes = { x1: 0, y1: 0, x2: .75, y2: 1 }, kind = 'linearGradient') => once(name, id => {
    const element = append(kind, { id, ...place }, defs); for (const [offset, colour, opacity] of stops) append('stop', { offset, 'stop-color': colour, 'stop-opacity': opacity }, element);
  });
  const metalPaint = (colour: string, name = 'metal') => gradient(name, settings.surfaceFinish === 'polished' ? [[0, shade(colour, .7)], [.16, shade(colour, .15)], [.36, shade(colour, -.38)], [.46, shade(colour, .82)], [.55, shade(colour, .3)], [.78, shade(colour, -.12)], [1, shade(colour, -.5)]]
    : settings.surfaceFinish === 'matte' ? [[0, shade(colour, .16)], [1, shade(colour, -.14)]] : settings.surfaceFinish === 'antique' ? [[0, shade(colour, .28)], [.45, shade(colour, -.12)], [.6, shade(colour, .1)], [1, shade(colour, -.45)]]
      : [[0, shade(colour, .45)], [.3, shade(colour, .02)], [.5, shade(colour, .38)], [.75, shade(colour, -.06)], [1, shade(colour, -.32)]]);

  /* ---- Light. Built from offsets, not lighting filters, so relief looks the same at every zoom. ---- */
  const filter = (name: string, build: (id: Element) => void) => once(name, id => build(append('filter', { id, x: '-20%', y: '-20%', width: '140%', height: '145%', 'color-interpolation-filters': 'sRGB' }, defs)));
  const cast = (parent: Element, from: string, dx: number, dy: number, blur: number, colour: string, opacity: number, mode: 'outer' | 'inner', result: string) => {
    append('feGaussianBlur', { in: from, stdDeviation: blur, result: `${result}b` }, parent);
    append('feOffset', { in: `${result}b`, dx, dy, result: `${result}o` }, parent);
    append('feComposite', { in: mode === 'inner' ? from : `${result}o`, in2: mode === 'inner' ? `${result}o` : from, operator: 'out', result: `${result}c` }, parent);
    append('feFlood', { 'flood-color': colour, 'flood-opacity': opacity }, parent);
    append('feComposite', { in2: `${result}c`, operator: 'in', result }, parent);
  };
  const merge = (parent: Element, names: string[]) => { const element = append('feMerge', {}, parent); for (const name of names) append('feMergeNode', { in: name }, element); };
  /** Raised: lit on the upper left, shaded on the lower right, standing off what is below. */
  const raised = (name: string, amount: number, soft = .35, light = .55, dark = .45) => filter(name, element => {
    const d = Math.max(.12, amount);
    cast(element, 'SourceAlpha', d * .35, d * .95, d * .55 + .15, '#000', dark, 'outer', 'under');
    cast(element, 'SourceAlpha', d * .4, d * .6, d * soft + .08, '#fff', light, 'inner', 'lit');
    cast(element, 'SourceAlpha', -d * .4, -d * .6, d * soft + .08, '#000', dark * .8, 'inner', 'shaded');
    merge(element, ['under', 'SourceGraphic', 'lit', 'shaded']);
  });
  /** Pressed in, or standing up in the same material: only light, shade and a tint are painted, so the grain shows through. */
  const pressed = (name: string, amount: number, up: boolean, tint = '#000', tintOpacity = .16) => filter(name, element => {
    const d = Math.max(.15, amount), sign = up ? -1 : 1;
    append('feColorMatrix', { in: 'SourceGraphic', type: 'matrix', values: '0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -.2126 -.7152 -.0722 1 0', result: 'mark' }, element);
    append('feFlood', { 'flood-color': tint, 'flood-opacity': tintOpacity }, element); append('feComposite', { in2: 'mark', operator: 'in', result: 'tint' }, element);
    cast(element, 'mark', d * .45, d * .8, d * .45 + .1, up ? '#fff' : '#000', up ? .6 : .75, 'inner', 'near');
    cast(element, 'mark', -d * .4, -d * .7, d * .4 + .1, up ? '#000' : '#fff', up ? .5 : .28, 'inner', 'far');
    cast(element, 'mark', d * .3, d * (up ? .9 : .6), d * .3 + .08, up ? '#000' : '#fff', up ? .55 : .45, 'outer', 'rim');
    if (sign < 0) merge(element, ['rim', 'tint', 'near', 'far']); else merge(element, ['tint', 'near', 'far', 'rim']);
  });

  /* ---- What is on the patch: artwork, emblem, wording ---- */
  const turned = (box: { x: number; y: number; rotation: number }) => box.rotation ? `rotate(${box.rotation} ${box.x} ${box.y})` : undefined;
  type Ink = 'colour' | 'relief' | 'mask' | { texture: Texture };
  const addImage = (parent: Element, ink: Ink) => {
    const box = patchItemBox(settings, 'artwork', width, height), attributes: Attributes = { href: settings.artwork, x: box.x - box.width / 2, y: box.y - box.height / 2, width: box.width, height: box.height, preserveAspectRatio: 'xMidYMid meet', transform: turned(box) };
    if (typeof ink === 'object') {
      const mask = once('art-mask', id => append('image', attributes, append('mask', { id, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width, height, style: 'mask-type:alpha' }, defs)));
      return append('rect', { width, height, fill: texture(ink.texture, -12), mask, opacity: .75, 'data-patch-artwork-texture': settings.application }, parent);
    }
    // A see-through logo keeps its whole outline when pressed, even where it is white; a solid picture presses by its dark parts.
    if (ink === 'relief') attributes.filter = filter('press-art', element => append('feColorMatrix', { type: 'matrix', values: `0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${settings.contour ? '-.1 -.32 -.03' : '-.2126 -.7152 -.0722'} 1 0` }, element));
    else if (ink === 'colour' && settings.application === 'moulded') attributes.filter = filter('mould-art', element => { const steps = append('feComponentTransfer', {}, element); for (const channel of ['R', 'G', 'B']) append(`feFunc${channel}`, { type: 'discrete', tableValues: '0 .18 .36 .54 .72 .9 1' }, steps); });
    return append('image', { ...attributes, ...(ink === 'colour' || ink === 'relief' ? { 'data-patch-artwork': '' } : {}) }, parent);
  };
  const addMotif = (parent: Element, ink: Ink, grow = 0) => {
    const box = patchItemBox(settings, 'motif', width, height), scale = box.width / 100;
    const group = append('g', { transform: `${turned(box) ?? ''} translate(${(box.x - box.width / 2).toFixed(2)} ${(box.y - box.height / 2).toFixed(2)}) scale(${scale.toFixed(4)})`.trim(), 'data-patch-motif': settings.motif }, parent);
    for (const part of PATCH_MOTIFS[settings.motif!]?.parts ?? []) {
      const paint = ink === 'colour' ? [settings.motifColour, settings.motifColour2, settings.motifColour3][part.ink - 1] : ink === 'relief' ? ['#000', '#8a8a8a', '#fff'][part.ink - 1] : ink === 'mask' ? '#fff' : texture(ink.texture, [-14, 62, 20][part.ink - 1], 1 / scale);
      const line = (part as { line?: number }).line, stroke = (line ?? 0) + grow * 2 / scale;
      append('path', { d: part.d, opacity: typeof ink === 'object' && ink.texture !== 'chenille' ? .75 : undefined, fill: line ? 'none' : paint, ...(stroke ? { stroke: paint, 'stroke-width': stroke, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } : {}) }, group);
    }
    return group;
  };
  const addText = (parent: Element, line: PatchLine, paint: string, grow = 0) => {
    const box = patchTextGeometry(settings, width, height, line), words = (line === 'text' ? settings.text : settings.text2) || '';
    const outlined = grow || (line === 'text' && settings.textOutline ? shorter * settings.textOutline / 200 : 0), base: Attributes = { 'font-family': box.family, 'font-weight': 400, 'font-size': box.size, fill: paint, 'data-patch-wording': line === 'text' ? '' : '2',
      ...(outlined ? { stroke: grow ? paint : settings.textOutlineColour ?? '#1F1F21', 'stroke-width': outlined * 2, 'stroke-linejoin': 'round', 'paint-order': 'stroke' } : {}) };
    if (box.arc) {
      // The arc is centred on the box, so bent wording turns and moves like straight wording.
      const up = box.arc > 0, half = Math.abs(box.arc) / 2, reach = box.radius + (up ? -1 : 1) * box.size * .34, top = box.y + (up ? -1 : 1) * (box.height / 2 - box.size * .55), centre = top + (up ? 1 : -1) * box.radius;
      const spread = Math.min(Math.PI * .98, half * 1.25 + .1), point = (angle: number) => `${(box.x + Math.sin(angle) * reach).toFixed(2)} ${(centre + (up ? -1 : 1) * Math.cos(angle) * reach).toFixed(2)}`;
      once(`${line}-arc`, id => append('path', { id, d: `M${point(-spread)}A${reach.toFixed(2)} ${reach.toFixed(2)} 0 ${spread > Math.PI / 2 ? 1 : 0} ${up ? 1 : 0} ${point(spread)}`, fill: 'none' }, defs));
      const text = append('text', { ...base, 'letter-spacing': box.tracking || undefined, transform: turned(box) }, parent);
      append('textPath', { href: `#${prefix}-${line}-arc`, startOffset: '50%', 'text-anchor': 'middle' }, text).textContent = words;
      return text;
    }
    const text = append('text', { ...base, x: box.x, y: box.y, transform: `rotate(${box.rotation} ${box.x} ${box.y})`, 'text-anchor': 'middle', 'dominant-baseline': 'central', textLength: box.length, lengthAdjust: 'spacingAndGlyphs' }, parent);
    text.textContent = words; return text;
  };
  const has: Record<PatchItem, boolean> = { artwork: /^(data:image\/png;base64,|https?:|blob:|\/)/.test(settings.artwork ?? ''), motif: Boolean(settings.motif && PATCH_MOTIFS[settings.motif]), text: Boolean(settings.text?.trim()), text2: Boolean(settings.text2?.trim()) };
  const lines = (['text', 'text2'] as const).filter(line => has[line]);
  const silhouette = (parent: Element, grow = 0) => {
    if (has.artwork) addImage(grow ? append('g', { filter: filter('grow', element => { append('feGaussianBlur', { stdDeviation: grow * .8 }, element); append('feComponentTransfer', {}, element).appendChild(append('feFuncA', { type: 'linear', slope: 24, intercept: -2.1 }, element)); }) }, parent) : parent, 'mask');
    if (has.motif) addMotif(parent, 'mask', grow);
    for (const line of lines) addText(parent, line, '#fff', grow);
  };

  /** Lays the design on the way this material takes it. */
  const decorate = (parent: Element) => {
    if (has.artwork || has.motif) {
      const way = settings.application, draw = (target: Element, ink: Ink) => { if (has.artwork) addImage(target, ink); if (has.motif) addMotif(target, ink); };
      const recessed = way === 'debossed' || way === 'engraved' || way === 'moulded' && settings.relief === 'recessed';
      if (['embossed', 'debossed', 'engraved', 'cast'].includes(way)) draw(append('g', { filter: pressed('art', .5 + raise * .8, !recessed, metallic && recessed ? '#000' : recessed ? '#1c0d04' : '#fff', recessed ? .2 : .08) }, parent), 'relief');
      else {
        if (way === 'enamel' && (enamel || metallic)) metalKeyline(parent, target => { if (has.artwork) addImage(append('g', { filter: filter('art-line', element => { append('feGaussianBlur', { stdDeviation: 1 }, element); append('feComponentTransfer', {}, element).appendChild(append('feFuncA', { type: 'linear', slope: 14, intercept: -2.2 }, element)); }) }, target), 'mask'); if (has.motif) addMotif(target, 'mask', 1.1); }, 'art');
        const thread = way === 'embroidered' || way === 'chenille' || way === 'woven';
        const lift = way === 'printed' || way === 'woven' ? 0 : way === 'chenille' ? 1 + raise * .5 : way === 'moulded' ? .5 + raise * .7 : way === 'enamel' ? 0 : .55;
        const group = append('g', { filter: lift ? recessed ? pressed('art', lift, false) : raised('art', lift) : undefined }, parent);
        if (recessed) draw(parent.insertBefore(append('g', {}), group) as Element, 'colour');
        draw(group, recessed ? 'relief' : 'colour');
        if (thread) draw(group, { texture: way === 'woven' ? 'woven' : way === 'chenille' ? 'chenille' : settings.material === 'bullion' ? 'bullion' : 'satinStitch' });
      }
    }
    for (const line of lines) {
      const way = settings.textMethod, colour = line === 'text' ? settings.textColour : settings.text2Colour ?? settings.textColour, depth = Math.max(.15, Math.min(2, settings.textDepth));
      let text: Element;
      if (['engraved', 'debossed', 'embossed'].includes(way)) {
        const burnt = way === 'engraved' && ['leather', 'fauxLeather', 'suede'].includes(settings.material);
        const group = append('g', { filter: pressed(burnt ? 'burn' : 'words', depth * .9, way === 'embossed', burnt ? '#2a1206' : way === 'embossed' ? '#fff' : '#000', burnt ? .62 : way === 'embossed' ? .08 : metallic ? .34 : .2) }, parent);
        text = addText(group, line, fill); text.setAttribute('fill', fill);
        // The filter reads darkness, so the wording itself is painted black through a neutral wrapper filter.
        text.setAttribute('filter', filter('ink-black', element => append('feColorMatrix', { type: 'matrix', values: '0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0' }, element)));
      } else if (way === 'cast') { text = addText(append('g', { filter: raised('words', depth * .9) }, parent), line, metalPaint(plating, 'metal-words')); }
      else if (way === 'foil') text = addText(append('g', { filter: raised('words', .28, .2, .3, .3) }, parent), line, gradient(`foil-${line}`, [[0, shade(colour, .55)], [.3, colour], [.48, shade(colour, .75)], [.6, shade(colour, -.1)], [1, shade(colour, -.35)]], { x1: 0, y1: 0, x2: 1, y2: .8 }));
      else {
        if (way === 'enamel') metalKeyline(parent, target => { addText(target, line, '#fff', .8); }, line);
        const lift = { embroidered: .5, woven: 0, printed: 0, chenille: 1.1, moulded: depth, enamel: 0 }[way as string] ?? 0, group = append('g', { filter: lift ? raised('words', lift) : undefined }, parent);
        text = addText(group, line, colour);
        const thread: Texture | undefined = way === 'embroidered' ? settings.material === 'bullion' ? 'bullion' : 'satinStitch' : way === 'woven' ? 'woven' : way === 'chenille' ? 'chenille' : undefined;
        if (thread) { const copy = addText(group, line, texture(thread, way === 'embroidered' ? 8 : 0, .85)); copy.removeAttribute('data-patch-wording'); copy.removeAttribute('stroke'); copy.setAttribute('opacity', way === 'chenille' ? '1' : '.72'); }
      }
      text.setAttribute('data-patch-wording-method', way);
    }
  };
  /** The metal wall that holds each enamel colour. */
  function metalKeyline(parent: Element, draw: (target: Element) => void, name: string) {
    const mask = once(`line-${name}`, id => draw(append('mask', { id, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width, height, style: 'mask-type:alpha' }, defs)));
    append('rect', { width, height, fill: metalPaint(plating), mask }, append('g', { filter: raised('wall', settings.material === 'softEnamel' ? .7 : .2) }, parent));
  }

  /* ---- The surface under the design ---- */
  const strength = Math.max(0, Math.min(200, settings.textureStrength)) / 100, shine = Math.max(0, Math.min(100, settings.shine)) / 50;
  const surface = (paint: (attributes: Attributes) => Element, extra = true) => {
    if (metallic || enamel && !extra) {
      paint({ fill: metalPaint(plating) });
      if (settings.surfaceFinish === 'brushed') paint({ fill: texture('brushed', settings.textureAngle), opacity: .5 * strength });
      if (settings.surfaceFinish === 'antique') paint({ fill: texture('tarnish'), opacity: Math.min(1, .75 * strength) });
      return;
    }
    if (settings.material === 'clearTpu') paint({ fill, 'fill-opacity': .32 }); else paint({ fill });
    if (look.texture) for (let left = look.strength! * strength; left > .02; left -= 1) paint({ fill: texture(look.texture, settings.textureAngle + (settings.material === 'embroidered' ? -24 : settings.material === 'bullion' ? -30 : 0)), opacity: Math.min(1, left) });
    if (enamel && settings.enamelFinish === 'glitter') paint({ fill: texture('glitter'), opacity: .95 });
    if (enamel && settings.enamelFinish === 'pearl') paint({ fill: gradient('pearl', [[0, '#fff', .55], [.3, '#fff', .05], [.5, '#fff', .42], [.72, '#fff', .02], [1, '#fff', .3]], { x1: 0, y1: 0, x2: 1, y2: .7 }) });
    if (look.sheen && shine) paint({ fill: gradient('sheen', [[0, '#fff', .3], [.4, '#fff', 0], [.6, '#000', 0], [1, '#000', .26]]), opacity: Math.min(1, look.sheen * shine) });
    if ((settings.material === 'satin' || settings.material === 'reflective') && shine) paint({ fill: gradient('fold', [[0, '#fff', 0], [.26, '#fff', .35], [.4, '#000', .08], [.62, '#fff', .28], [.8, '#000', .12], [1, '#fff', .1]], { x1: 0, y1: 0, x2: 1, y2: .5 }), opacity: Math.min(1, .6 * shine) });
  };
  const gloss = (paint: (attributes: Attributes) => Element) => {
    if (!shine) return;
    if (['hardEnamel', 'acrylic', 'clearTpu', 'pvc'].includes(settings.material)) paint({ fill: gradient('gloss', [[0, '#fff', .5], [.24, '#fff', .16], [.33, '#fff', .05], [.34, '#fff', 0], [1, '#fff', 0]], { x1: .1, y1: 0, x2: .7, y2: 1 }), opacity: Math.min(1, (settings.material === 'pvc' ? .3 : .75) * shine) });
  };
  const wear = Math.max(0, Math.min(100, settings.wear)) / 100, scuff = (paint: (attributes: Attributes) => Element) => { if (wear) paint({ fill: texture('scuffs', 20), opacity: wear, 'data-patch-wear': '' }); };
  const lift = { velcro: 1.5, safetyPins: 1, sewOn: .6, stitched: .6, heatPress: .25, ironOn: .25, adhesive: .3 }[settings.finish as string] ?? .8;
  const contact = filter('attachment', element => {
    if (thick) { append('feOffset', { in: 'SourceAlpha', dy: thick, result: 'wall' }, element); append('feFlood', { 'flood-color': shade(metallic || enamel ? plating : fill, -.5), 'flood-opacity': settings.material === 'clearTpu' || settings.material === 'acrylic' ? .35 : 1 }, element); append('feComposite', { in2: 'wall', operator: 'in', result: 'side' }, element); }
    append('feDropShadow', { in: 'SourceAlpha', dx: 0, dy: lift * .5 + thick, stdDeviation: .5, 'flood-color': '#000', 'flood-opacity': .38, result: 'near' }, element);
    append('feDropShadow', { in: 'SourceAlpha', dx: .4, dy: lift * 1.8 + thick * 1.3, stdDeviation: 1.6 + lift + thick * .5, 'flood-color': '#000', 'flood-opacity': .26, result: 'far' }, element);
    merge(element, ['far', 'near', ...(thick ? ['side'] : []), 'SourceGraphic']);
  });
  const flip = detail.flipX || detail.flipY ? `translate(${detail.flipX ? width : 0} ${detail.flipY ? height : 0}) scale(${detail.flipX ? -1 : 1} ${detail.flipY ? -1 : 1})` : undefined;

  /* ---- Cut out: the design is the patch, with every hole and island kept ---- */
  if (settings.designMode === 'logo' && (has.artwork || has.motif || lines.length)) {
    const emblem = append('g', { 'data-patch-design': 'logo', transform: flip, filter: contact }), border = shorter * Math.max(0, Math.min(20, settings.cutBorder)) / 100;
    if (border) {
      const mask = once('backing', id => silhouette(append('mask', { id, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width, height, style: 'mask-type:alpha' }, defs), border));
      const back = append('g', { mask }, append('g', { filter: raised('backing-edge', metallic || enamel ? .7 : .5) }, emblem)), under = metallic || enamel ? undefined : settings.material === 'chenille' || settings.material === 'felt' ? 'felt' as const : ['pvc', 'silicone', 'clearTpu', 'acrylic'].includes(settings.material) ? 'rubber' as const : 'satinStitch' as const;
      append('rect', { width, height, fill: metallic || enamel ? metalPaint(plating) : outline, 'data-patch-cut-border': '' }, back);
      if (under) append('rect', { width, height, fill: texture(under, 35), opacity: under === 'felt' ? .5 : .8 }, back);
    }
    const mask = once('logo', id => silhouette(append('mask', { id, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width, height, style: 'mask-type:alpha' }, defs)));
    const face = append('g', { mask }, append('g', { filter: raised('face', thick * .35 + (settings.material === 'chenille' ? 1.1 : .35)) }, emblem)), whole = (attributes: Attributes) => append('rect', { width, height, ...attributes }, face);
    const coloured = settings.preserveColours || settings.application === 'enamel';
    if (coloured && (has.artwork || has.motif) && !metallic) {
      append('rect', { width, height, fill }, face);
      if (has.artwork) addImage(face, 'colour'); if (has.motif) addMotif(face, 'colour');
      for (const line of lines) addText(face, line, line === 'text' ? settings.textColour : settings.text2Colour ?? settings.textColour);
      if (look.texture) whole({ fill: texture(look.texture, settings.textureAngle), opacity: Math.min(1, look.strength! * strength) });
      if (look.sheen) whole({ fill: gradient('sheen', [[0, '#fff', .3], [.4, '#fff', 0], [.6, '#000', 0], [1, '#000', .26]]), opacity: Math.min(1, look.sheen * shine) });
    } else {
      surface(whole);
      if (coloured && has.artwork) addImage(face, 'colour').setAttribute('opacity', '.82');
      if (coloured && has.motif) addMotif(face, 'colour').setAttribute('opacity', '.82');
      if (!coloured && has.artwork) { const relief = addImage(face, 'mask'); relief.setAttribute('filter', filter('logo-relief', element => { append('feColorMatrix', { type: 'saturate', values: 0 }, element); const transfer = append('feComponentTransfer', {}, element); for (const channel of ['R', 'G', 'B']) append(`feFunc${channel}`, { type: 'linear', slope: .55, intercept: .45 }, transfer); })); relief.setAttribute('opacity', settings.application === 'engraved' || settings.application === 'debossed' ? '.65' : '.35'); relief.setAttribute('style', 'mix-blend-mode:multiply'); }
      if (!coloured && has.motif) addMotif(append('g', { filter: pressed('motif-relief', .6, true) }, face), 'relief');
      if ((has.artwork || has.motif) && lines.length) for (const line of lines) addText(face, line, line === 'text' ? settings.textColour : settings.text2Colour ?? settings.textColour);
    }
    gloss(whole); scuff(whole);
    return new XMLSerializer().serializeToString(svg);
  }

  /* ---- Backed: a cut shape with an edge ---- */
  const { border, edge, band, inset } = patchEdge(settings, width, height);
  const smooth = patchOutline(settings.shape, inset, inset, width - inset * 2, height - inset * 2, settings.cornerRadius, settings.contour, settings.nodes);
  const line: Point[] = edge === 'pinked' ? pinkedLine(smooth, Math.max(3, 5.5 * fine)) : smooth;
  append('path', { id: `${prefix}-shape`, d: pathOf(line), 'stroke-linejoin': 'round' }, defs);
  append('use', { href: `#${prefix}-shape` }, append('clipPath', { id: `${prefix}-clip` }, defs));
  const body = append('g', { transform: flip }), use = (attributes: Attributes, parent: Element = body) => append('use', { href: `#${prefix}-shape`, ...attributes }, parent);
  use({ fill: metallic || enamel ? plating : fill, 'fill-opacity': settings.material === 'clearTpu' ? .1 : undefined, stroke: band ? outline : undefined, 'stroke-width': band || undefined, filter: contact });
  if (edge === 'raw') fray(body);
  const inside = append('g', { 'clip-path': url('clip') }, body), paintInside = (attributes: Attributes) => use(attributes, inside);
  const rim = enamel || metallic ? Math.max(.8, border) : 0;
  if (enamel) {
    // Colour sits in a metal tray: level with the rim when hard, sunk below it when soft.
    surface(paintInside, false);
    append('path', { id: `${prefix}-tray`, d: pathOf(insetLine(smooth, rim)) }, defs); append('use', { href: `#${prefix}-tray` }, append('clipPath', { id: `${prefix}-tray-clip` }, defs));
    const tray = append('g', { 'clip-path': url('tray-clip') }, inside), paint = (attributes: Attributes) => append('use', { href: `#${prefix}-tray`, ...attributes }, tray);
    surface(paint); decorate(tray); gloss(paint);
    append('use', { href: `#${prefix}-tray`, fill: 'none', stroke: '#000', 'stroke-width': settings.material === 'softEnamel' ? 3 : 1, opacity: settings.material === 'softEnamel' ? .42 : .3, transform: `translate(.3 ${settings.material === 'softEnamel' ? .9 : .3})`, filter: filter('soft-rim', element => append('feGaussianBlur', { stdDeviation: settings.material === 'softEnamel' ? .8 : .3 }, element)) }, tray);
    scuff(paintInside);
  } else {
    surface(paintInside);
    if (settings.material === 'buttonBadge') {
      decorate(inside);
      paintInside({ fill: gradient('dome', [[0, '#fff', .38], [.42, '#fff', .06], [.74, '#000', .05], [.92, '#000', .3], [1, '#000', .55]], { cx: .42, cy: .34, r: .72 }, 'radialGradient') });
      if (shine) append('path', { d: `M${width * .17} ${height * .44}C${width * .2} ${height * .18} ${width * .42} ${height * .07} ${width * .66} ${height * .12}C${width * .46} ${height * .17} ${width * .28} ${height * .26} ${width * .17} ${height * .44}Z`, fill: '#fff', opacity: Math.min(.8, .42 * shine), filter: filter('glint', element => append('feGaussianBlur', { stdDeviation: 1.6 }, element)) }, inside);
    } else { decorate(inside); gloss(paintInside); scuff(paintInside); }
  }

  /* ---- Edges ---- */
  const rims = append('g', { 'data-patch-edge': settings.edgeStyle }, body), ridge = (attributes: Attributes) => use({ fill: 'none', 'stroke-linejoin': 'round', ...attributes }, rims);
  const sewnEdge = (pitch: number, slant: number, out: number, into: number, weight: number) => {
    const places = walkOutline(smooth, pitch * fine), d = places.map((place, index) => {
      const ahead = places[(index + slant) % places.length], wobble = Math.sin(index * 12.9898) * .5, o = out + wobble * .22 * fine, i = into + Math.sin(index * 78.233) * .3 * fine;
      return `M${(place.x - place.nx * o).toFixed(2)} ${(place.y - place.ny * o).toFixed(2)}L${(ahead.x + ahead.nx * i).toFixed(2)} ${(ahead.y + ahead.ny * i).toFixed(2)}`;
    }).join('');
    append('path', { id: `${prefix}-threads`, d, fill: 'none', 'stroke-linecap': 'round' }, defs);
    const thread = (attributes: Attributes) => append('use', { href: `#${prefix}-threads`, ...attributes }, rims);
    thread({ stroke: shade(outline, -.55), 'stroke-width': pitch * fine * 1.05 }); thread({ stroke: outline, 'stroke-width': pitch * fine * weight }); thread({ stroke: shade(outline, .55), 'stroke-width': pitch * fine * .24, opacity: .75, transform: 'translate(-.12 -.16)' });
  };
  if (edge === 'merrow') {
    ridge({ stroke: shade(outline, -.4), 'stroke-width': band }); sewnEdge(1.9, 1, band * .5, band * .5, .8);
    // Overlock thread rolls over the edge: bright along the top of the roll, dark where it tucks under.
    append('path', { d: pathOf(insetLine(smooth, band * .5)), fill: 'none', stroke: '#000', 'stroke-width': band * .34, opacity: .28 }, rims);
    ridge({ stroke: '#fff', 'stroke-width': band * .3, opacity: .2 });
  } else if (edge === 'satin') {
    ridge({ stroke: shade(outline, -.3), 'stroke-width': band }); sewnEdge(1.05, 0, band * .5, band * .5, .86); ridge({ stroke: '#fff', 'stroke-width': band * .36, opacity: .26 });
    append('path', { d: pathOf(insetLine(smooth, band * .55)), fill: 'none', stroke: '#000', 'stroke-width': .7, opacity: .4 }, rims);
  } else if (edge === 'blanket') {
    const places = walkOutline(smooth, 6.5 * fine), legs = places.map(place => `M${(place.x + place.nx * .4).toFixed(2)} ${(place.y + place.ny * .4).toFixed(2)}l${(place.nx * (border * 1.7 + 2)).toFixed(2)} ${(place.ny * (border * 1.7 + 2)).toFixed(2)}`).join('');
    const weight = Math.max(.8, 1.3 * fine) * settings.stitchWeight / 100;
    for (const [paint, size, shift, opacity] of [['#000', weight * 1.5, .45, .35], [outline, weight, 0, 1], [shade(outline, .5), weight * .3, -weight * .22, .7]] as const) { append('path', { d: legs, fill: 'none', stroke: paint, 'stroke-width': size, 'stroke-linecap': 'round', opacity, transform: shift ? `translate(0 ${shift})` : undefined }, rims); ridge({ stroke: paint, 'stroke-width': size, opacity, transform: shift ? `translate(0 ${shift})` : undefined }); }
  } else if (edge === 'folded') {
    // The hem turns under: a soft roll at the edge and the ridge of the layer beneath.
    ridge({ stroke: '#fff', 'stroke-width': 1.6, opacity: .22 });
    const turn = pathOf(insetLine(smooth, Math.max(3, border * 1.6)));
    append('path', { d: turn, fill: 'none', stroke: '#000', 'stroke-width': 1, opacity: .2 }, rims); append('path', { d: turn, fill: 'none', stroke: '#fff', 'stroke-width': .6, opacity: .22, transform: 'translate(0 .7)' }, rims);
  } else if (['pvc', 'silicone', 'clearTpu'].includes(settings.material) && border) {
    append('path', { d: pathOf(insetLine(smooth, border / 2)), fill: 'none', stroke: outline, 'stroke-width': border, 'stroke-linejoin': 'round', filter: raised('rubber-rim', .4 + raise * .6), opacity: settings.material === 'clearTpu' ? .75 : undefined }, rims);
  } else if (metallic || enamel) {
    append('path', { d: pathOf(insetLine(smooth, rim / 2)), fill: 'none', stroke: metalPaint(plating, 'metal-rim'), 'stroke-width': rim, 'stroke-linejoin': 'round', filter: raised('metal-edge', .5 + raise * .4) }, rims);
  } else if (settings.material === 'acrylic') {
    ridge({ stroke: '#fff', 'stroke-width': 2.4, opacity: .55 }); append('path', { d: pathOf(insetLine(smooth, Math.max(1.5, border))), fill: 'none', stroke: '#fff', 'stroke-width': .5, opacity: .7 }, rims);
  } else if (['leather', 'fauxLeather', 'suede'].includes(settings.material)) {
    // Hide is cut and its edge painted, which leaves a darker burnished line.
    ridge({ stroke: outline === '#141414' ? shade(fill, -.55) : outline, 'stroke-width': Math.max(.8, border * .9), opacity: .85, 'clip-path': url('clip') }); append('path', { d: pathOf(insetLine(smooth, Math.max(1, border * .6))), fill: 'none', stroke: '#fff', 'stroke-width': .5, opacity: .25 }, rims);
  } else if (edge === 'laser' && settings.material !== 'buttonBadge') {
    if (border) append('path', { d: pathOf(insetLine(smooth, border / 2)), fill: 'none', stroke: outline, 'stroke-width': border, 'stroke-linejoin': 'round' }, rims);
    ridge({ stroke: '#000', 'stroke-width': .5, opacity: .3 }); ridge({ stroke: '#fff', 'stroke-width': .5, opacity: .3, transform: 'translate(0 .5)', 'clip-path': url('clip') });
  } else if (edge === 'pinked') ridge({ stroke: '#000', 'stroke-width': .45, opacity: .3 });

  function fray(parent: Element) {
    const strands = walkOutline(smooth, .95 * fine), light: string[] = [], dark: string[] = [];
    strands.forEach((place, index) => { const a = Math.abs(Math.sin(index * 43.13) * 9341.7) % 1, b = Math.abs(Math.sin(index * 17.77) * 5123.3) % 1, reach = 1.2 + a * a * 3.4; (b > .5 ? light : dark).push(`M${(place.x + place.nx * 1.4).toFixed(2)} ${(place.y + place.ny * 1.4).toFixed(2)}q${(-place.nx * reach * .5 + (b - .5) * 1.6).toFixed(2)} ${(-place.ny * reach * .5 + (a - .5) * 1.6).toFixed(2)} ${(-place.nx * (reach + 1.4)).toFixed(2)} ${(-place.ny * (reach + 1.4)).toFixed(2)}`); });
    append('path', { d: dark.join(''), fill: 'none', stroke: shade(fill, -.35), 'stroke-width': .6 * fine, 'stroke-linecap': 'round' }, parent); append('path', { d: light.join(''), fill: 'none', stroke: shade(fill, .3), 'stroke-width': .5 * fine, 'stroke-linecap': 'round' }, parent);
  }

  /* ---- Fixing ---- */
  if ((settings.finish === 'stitched' || settings.finish === 'sewOn') && settings.stitchedEdge) {
    const away = band / 2 + (edge === 'laser' || edge === 'blanket' ? border : 0) + settings.stitchInset * shorter / 160 + .8, length = 3.1 * fine * settings.stitchLength / 100, weight = 1.05 * Math.max(.7, fine) * settings.stitchWeight / 100;
    const sewing = append('g', { 'data-patch-stitch': settings.stitchStyle }, body);
    const sew = (d: string, dash?: string) => { for (const [paint, size, shift, opacity] of [['#000', weight * 1.55, .35, .42], [detail.stitch, weight, 0, 1], ['#fff', weight * .3, -weight * .2, .55]] as const) append('path', { d, fill: 'none', stroke: paint, 'stroke-width': size, 'stroke-linecap': 'round', 'stroke-dasharray': dash, opacity, transform: shift ? `translate(0 ${shift.toFixed(2)})` : undefined }, sewing); };
    if (settings.stitchStyle === 'running' || settings.stitchStyle === 'double') for (const row of settings.stitchStyle === 'double' ? [0, 1] : [0]) sew(pathOf(insetLine(smooth, away + row * 3.4 * fine)), `${length.toFixed(2)} ${(length * .55 + weight * .8).toFixed(2)}`);
    else {
      const places = walkOutline(smooth, length * (settings.stitchStyle === 'zigzag' ? .8 : 1.5)), reach = Math.max(2.4, length * 1.15), at = (index: number, depth: number) => { const place = places[(index + places.length) % places.length]; return `${(place.x + place.nx * depth).toFixed(2)} ${(place.y + place.ny * depth).toFixed(2)}`; };
      if (settings.stitchStyle === 'zigzag') sew(places.slice(0, places.length - places.length % 2).map((_, index) => `${index ? 'L' : 'M'}${at(index, away + (index % 2 ? reach : 0))}`).join('') + 'Z');
      else sew(places.map((_, index) => settings.stitchStyle === 'cross' ? `M${at(index, away)}L${at(index + 1, away + reach)}M${at(index + 1, away)}L${at(index, away + reach)}` : `M${at(index, -1.2)}L${at(index + 1, away + reach)}`).filter((_, index) => settings.stitchStyle === 'whip' || index % 2 === 0).join(''));
    }
  }
  if (settings.finish === 'rivets' || settings.finish === 'sewingHoles') {
    const size = Math.max(1.6, shorter * .028), away = band + border + size * 2.1, line = insetLine(smooth, away), corner = (sx: number, sy: number) => line.reduce((best, point) => point[0] * sx + point[1] * sy > best[0] * sx + best[1] * sy ? point : best);
    for (const [cx, cy] of ratio > 2.2 ? [corner(-1, .01), corner(1, .01)] : [corner(-1, -1), corner(1, -1), corner(-1, 1), corner(1, 1)]) {
      const head = append('g', { filter: settings.finish === 'rivets' ? raised('rivet', .7) : undefined }, body);
      append('circle', { cx, cy, r: size, fill: settings.finish === 'rivets' ? metalPaint(metallic ? fill : detail.hardware || '#C9CCD0', 'metal-rivet') : '#1d1b1a', stroke: settings.finish === 'rivets' ? undefined : shade(fill, .4), 'stroke-width': settings.finish === 'rivets' ? undefined : .7 }, head);
      if (settings.finish === 'rivets') append('circle', { cx: cx - size * .28, cy: cy - size * .32, r: size * .26, fill: '#fff', opacity: .75 }, head);
    }
  }
  if (settings.finish === 'safetyPins') {
    const line = insetLine(smooth, band + shorter * .1), corner = (sx: number, sy: number) => line.reduce((best, point) => point[0] * sx + point[1] * sy > best[0] * sx + best[1] * sy ? point : best), size = Math.max(.55, shorter / 150) * 1.05;
    for (const [sx, sy, turn] of [[-1, -1, -45], [1, -1, 45], [-1, 1, 45], [1, 1, -45]]) {
      const [cx, cy] = corner(sx, sy), pin = append('g', { transform: `translate(${cx.toFixed(2)} ${cy.toFixed(2)}) rotate(${turn}) scale(${size.toFixed(3)})`, filter: raised('pin', .5) }, body), steel = '#C9CCD0';
      append('path', { d: 'M-10 -2.4H9M-10 2.4H8.6M-10 -2.4A2.4 2.4 0 1 0 -10 2.4', fill: 'none', stroke: steel, 'stroke-width': 1.3, 'stroke-linecap': 'round' }, pin); append('path', { d: 'M8 -4H11.5A4 4 0 0 1 11.5 4H8Z', fill: steel }, pin);
    }
  }
  return new XMLSerializer().serializeToString(svg);
}
