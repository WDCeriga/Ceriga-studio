import { contours } from 'd3-contour';
import { PATCH_OUTLINES, patchOutline, type PatchOutline, type ShapeNode } from './patchShapes';
import type { PatchMotif } from './patchMotifs';
export { patchSvg } from './patchRender';

/** Keys are saved in projects: add to them, never rename them. */
export const PATCH_TYPES = {
  embroidered: 'Embroidered patch', woven: 'Woven patch', chenille: 'Chenille patch', twill: 'Twill patch', bullion: 'Bullion wire patch',
  printed: 'Printed fabric patch', felt: 'Felt patch', canvas: 'Canvas patch', denim: 'Denim patch', satin: 'Satin patch', velvet: 'Velvet flock patch',
  leather: 'Leather patch', fauxLeather: 'Faux leather patch', suede: 'Suede patch',
  pvc: 'PVC / Rubber patch', silicone: 'Silicone patch', clearTpu: 'Clear TPU patch', acrylic: 'Acrylic charm',
  metal: 'Metal emblem', hardEnamel: 'Hard enamel pin', softEnamel: 'Soft enamel pin', buttonBadge: 'Button badge',
  reflective: 'Reflective patch', sequin: 'Sequin patch', rhinestone: 'Rhinestone patch',
} as const;
type Material = keyof typeof PATCH_TYPES;
export const PATCH_MATERIAL_GROUPS: { label: string; items: Material[] }[] = [
  { label: 'Stitched', items: ['embroidered', 'woven', 'chenille', 'twill', 'bullion'] },
  { label: 'Fabric', items: ['printed', 'felt', 'canvas', 'denim', 'satin', 'velvet'] },
  { label: 'Leather', items: ['leather', 'fauxLeather', 'suede'] },
  { label: 'Rubber & plastic', items: ['pvc', 'silicone', 'clearTpu', 'acrylic'] },
  { label: 'Pins & metal', items: ['hardEnamel', 'softEnamel', 'buttonBadge', 'metal'] },
  { label: 'Shine', items: ['sequin', 'rhinestone', 'reflective'] },
];
export const PATCH_SHAPES = { ...Object.fromEntries(Object.entries(PATCH_OUTLINES).map(([id, outline]) => [id, outline.label])) as Record<PatchOutline, string>, auto: 'Follow artwork', custom: 'Your own shape' };
export const PATCH_FINISHES = { stitched: 'Stitched', heatPress: 'Heat press', velcro: 'Velcro', sewOn: 'Sew-on', ironOn: 'Iron-on', prongs: 'Hidden prongs', rivets: 'Rivets', sewingHoles: 'Sewing holes', safetyPins: 'Safety pins showing', butterfly: 'Butterfly clutch', rubberClutch: 'Rubber clutch', magnet: 'Magnet back', screwBack: 'Screw back', safetyBack: 'Safety pin back', adhesive: 'Sticky back' } as const;
export const PATCH_EDGES = { merrow: 'Merrow edge', satin: 'Satin stitch edge', blanket: 'Blanket stitch', laser: 'Laser cut', folded: 'Folded edge', pinked: 'Pinked edge', raw: 'Frayed edge' } as const;
export const PATCH_DEPTHS = { flat: 'Flat', low: 'Low raise', medium: 'Medium raise', high: 'High raise' } as const;
export const PATCH_STITCHES = { running: 'Running stitch', double: 'Twin row', zigzag: 'Zigzag', whip: 'Whip stitch', cross: 'Cross stitch' } as const;
export const PATCH_APPLICATIONS = { embroidered: 'Embroidered', woven: 'Woven', printed: 'Printed', embossed: 'Embossed', debossed: 'Debossed', moulded: 'Moulded', chenille: 'Loop pile', engraved: 'Engraved', enamel: 'Enamel colour', cast: 'Cast relief' } as const;
export const PATCH_MATERIAL_APPLICATIONS = {
  embroidered: ['embroidered', 'printed'], woven: ['woven', 'printed'], chenille: ['chenille', 'embroidered'], bullion: ['embroidered'],
  metal: ['cast', 'engraved', 'enamel'], silicone: ['moulded', 'printed'], fauxLeather: ['embossed', 'debossed', 'printed'], pvc: ['moulded', 'printed'], leather: ['embossed', 'debossed', 'printed'], printed: ['printed'], twill: ['embroidered', 'printed'],
  felt: ['embroidered', 'chenille', 'printed'], canvas: ['printed', 'embroidered'], denim: ['embroidered', 'printed'], satin: ['embroidered', 'printed'], velvet: ['embroidered', 'printed'], suede: ['debossed', 'embossed', 'printed'],
  clearTpu: ['moulded', 'printed'], acrylic: ['printed'], hardEnamel: ['enamel'], softEnamel: ['enamel'], buttonBadge: ['printed'], reflective: ['printed'], sequin: ['embroidered', 'printed'], rhinestone: ['printed', 'embroidered'],
} as const satisfies Record<Material, readonly (keyof typeof PATCH_APPLICATIONS)[]>;
/** Colours a material is usually made in, used until the customer picks their own. `outline` is the plating on enamel. */
export const PATCH_MATERIAL_COLOURS: Partial<Record<Material, { fill: string; outline?: string }>> = {
  metal: { fill: '#B8BDC4' }, hardEnamel: { fill: '#1F3A5F', outline: '#C6A450' }, softEnamel: { fill: '#A8322D', outline: '#C6A450' },
  leather: { fill: '#9A6A43' }, fauxLeather: { fill: '#3A2B24' }, suede: { fill: '#A98560' }, denim: { fill: '#4A6488' }, bullion: { fill: '#C9A548' }, reflective: { fill: '#C3C8CC' },
};
export const PATCH_PLATINGS = [['Silver', '#B8BDC4'], ['Gold', '#C6A450'], ['Rose gold', '#C98F7C'], ['Copper', '#B67954'], ['Brass', '#A98B45'], ['Gunmetal', '#555B63'], ['Black', '#26292D']] as const;
export interface PatchSettings {
  material: Material;
  shape: PatchOutline | 'auto' | 'custom';
  /** The customer's own outline, point by point, once a shape has been edited. */
  nodes?: ShapeNode[];
  /** Moving one point moves its opposite on the other side too. */
  mirrorNodes?: boolean;
  designMode?: 'backed' | 'logo';
  preserveColours?: boolean;
  surfaceFinish?: 'polished' | 'brushed' | 'matte' | 'antique';
  enamelFinish?: 'gloss' | 'glitter' | 'pearl';
  text?: string;
  textColour?: string;
  textFont?: string;
  textX?: number;
  textY?: number;
  textRotation?: number;
  textTracking?: number;
  /** Bends the wording: above 0 arches up, below 0 smiles. */
  textCurve?: number;
  /** Thickness of a line round the lettering, as a share of the patch. */
  textOutline?: number;
  textOutlineColour?: string;
  textMethod?: 'embroidered' | 'woven' | 'printed' | 'embossed' | 'debossed' | 'engraved' | 'moulded' | 'chenille' | 'cast' | 'enamel' | 'foil';
  textDepth?: number;
  textSize?: number;
  textPosition?: 'centre' | 'bottom';
  /** A second line with its own place, size, bend and colour. */
  text2?: string;
  text2Colour?: string;
  text2X?: number;
  text2Y?: number;
  text2Size?: number;
  text2Rotation?: number;
  text2Tracking?: number;
  text2Curve?: number;
  motif?: PatchMotif;
  motifColour?: string;
  motifColour2?: string;
  motifColour3?: string;
  motifX?: number;
  motifY?: number;
  motifScale?: number;
  motifRotation?: number;
  artwork?: string;
  artworkName?: string;
  artworkRatio?: number;
  artworkX?: number;
  artworkY?: number;
  artworkRotation?: number;
  contour?: number[][];
  borderThickness: number;
  artworkScale: number;
  borderStyle: 'stitched' | 'merrow' | 'plain';
  relief: 'raised' | 'recessed';
  leatherFinish: 'embossed' | 'debossed' | 'printed';
  stitchedEdge: boolean;
  stitchStyle?: keyof typeof PATCH_STITCHES;
  stitchInset?: number;
  stitchLength?: number;
  stitchWeight?: number;
  /** Border kept round a cut-out design, as a share of the patch. */
  cutBorder?: number;
  textureScale?: number;
  textureStrength?: number;
  textureAngle?: number;
  shine?: number;
  wear?: number;
  finish?: keyof typeof PATCH_FINISHES;
  edgeStyle?: keyof typeof PATCH_EDGES;
  depth?: keyof typeof PATCH_DEPTHS;
  application?: keyof typeof PATCH_APPLICATIONS;
  padding?: number;
  cornerRadius?: number;
}
export const DEFAULT_PATCH: PatchSettings = { material: 'embroidered', shape: 'rounded', borderThickness: 3, artworkScale: 85, borderStyle: 'merrow', relief: 'raised', leatherFinish: 'embossed', stitchedEdge: true };

export const isPin = (material: Material) => ['metal', 'hardEnamel', 'softEnamel', 'buttonBadge', 'acrylic'].includes(material);
export const isEnamel = (material: Material) => material === 'hardEnamel' || material === 'softEnamel';
const isHide = (material: Material) => ['leather', 'fauxLeather', 'suede'].includes(material);

export function patchAttachments(material: Material): readonly (keyof typeof PATCH_FINISHES)[] {
  if (material === 'metal') return ['prongs', 'rivets', 'sewingHoles', 'butterfly', 'rubberClutch', 'magnet', 'screwBack', 'adhesive'];
  if (material === 'buttonBadge') return ['safetyBack', 'magnet', 'butterfly'];
  if (isPin(material)) return ['butterfly', 'rubberClutch', 'magnet', 'screwBack', 'safetyBack'];
  if (isHide(material)) return ['sewOn', 'rivets', 'velcro', 'safetyPins', 'adhesive'];
  return ['sewOn', 'stitched', 'heatPress', 'velcro', 'ironOn', 'safetyPins', 'adhesive'];
}

/** The edges a material can really be given. Rubber, metal and plastic are moulded or cut, never sewn over. */
export function patchEdges(material: Material): readonly (keyof typeof PATCH_EDGES)[] {
  if (isPin(material) || ['pvc', 'silicone', 'clearTpu'].includes(material)) return ['laser'];
  if (isHide(material)) return ['laser', 'folded', 'blanket', 'pinked', 'merrow'];
  return ['merrow', 'satin', 'blanket', 'laser', 'folded', 'pinked', 'raw'];
}

export function patchTextMethods(material: Material): readonly NonNullable<PatchSettings['textMethod']>[] {
  if (material === 'metal') return ['engraved', 'cast', 'enamel', 'printed'];
  if (isEnamel(material)) return ['cast', 'enamel'];
  if (isHide(material)) return ['debossed', 'embossed', 'engraved', 'foil', 'printed'];
  if (material === 'satin' || material === 'velvet') return ['embroidered', 'foil', 'printed'];
  return PATCH_MATERIAL_APPLICATIONS[material];
}
export const PATCH_TEXT_METHODS = { ...PATCH_APPLICATIONS, engraved: 'Laser engraved', foil: 'Foil stamped', cast: 'Raised metal', enamel: 'Enamel filled' } as const;
export type PatchLine = 'text' | 'text2';
/** Where a line of wording sits on the patch. The box covers bent wording too; `arc` is how far it turns, in radians. */
export function patchTextGeometry(settings: PatchSettings, width = 200, height = 160, line: PatchLine = 'text') {
  const second = line === 'text2', words = (second ? settings.text2 : settings.text) || '';
  const shorter = Math.min(width, height), size = shorter * (second ? settings.text2Size ?? 14 : settings.textSize ?? 20) / 100;
  const family = settings.textFont === 'serif' ? 'Georgia' : settings.textFont === 'mono' ? 'monospace' : settings.textFont === 'sans' ? 'Arial' : settings.textFont || 'Inter';
  const tracking = (second ? settings.text2Tracking : settings.textTracking) ?? 0, curve = Math.max(-100, Math.min(100, (second ? settings.text2Curve : settings.textCurve) ?? 0));
  const context = document.createElement('canvas').getContext('2d');
  if (context) context.font = `${size}px "${family}"`;
  const natural = (context?.measureText(words).width ?? (words.length || 1) * size * .6) + Math.max(0, (words.length || 1) - 1) * tracking;
  const arc = Math.abs(curve) / 100 * Math.PI * 1.35, length = Math.max(1, Math.min(arc ? Math.max(width, height) * 2.2 : width * .9, natural)), radius = arc ? length / arc : 0;
  const reach = radius + size * .55, inner = Math.max(0, radius - size * .55), half = Math.min(arc / 2, Math.PI);
  return { x: ((second ? settings.text2X : settings.textX) ?? .5) * width, y: ((second ? settings.text2Y ?? .8 : settings.textY) ?? (settings.textPosition === 'bottom' ? .8 : .5)) * height,
    width: arc ? 2 * reach * (half > Math.PI / 2 ? 1 : Math.sin(half)) + size * .3 : length, height: arc ? reach - inner * Math.cos(half) : size * 1.15, size, family, rotation: (second ? settings.text2Rotation : settings.textRotation) ?? 0,
    arc: arc * Math.sign(curve), radius, length, tracking };
}

export type PatchItem = 'artwork' | 'motif' | PatchLine;
/** The box round anything placed on the patch, in patch units. Drawing and the on-patch handles both read it. */
export function patchItemBox(settings: PatchSettings, item: PatchItem, width: number, height: number) {
  if (item === 'text' || item === 'text2') return patchTextGeometry(settings, width, height, item);
  const shorter = Math.min(width, height), pad = shorter * Math.max(0, Math.min(35, settings.padding ?? 5)) / 100 + shorter * Math.max(0, Math.min(12, settings.borderThickness)) / 100;
  const room = settings.designMode === 'logo' ? 3 + shorter * (settings.cutBorder ?? 0) / 100 : pad, w = Math.max(1, width - room * 2), h = Math.max(1, height - room * 2);
  const motif = item === 'motif', ratio = motif ? 1 : settings.artworkRatio || w / h, fit = Math.min(w, h * ratio);
  const scale = motif ? Math.max(5, Math.min(200, settings.motifScale ?? 70)) / 100 : settings.designMode === 'logo' && settings.artworkX === undefined && settings.artworkY === undefined && settings.artworkScale === 85 ? 1 : Math.max(5, Math.min(200, settings.artworkScale)) / 100;
  return { x: ((motif ? settings.motifX : settings.artworkX) ?? .5) * width, y: ((motif ? settings.motifY : settings.artworkY) ?? .5) * height, width: fit * scale, height: fit / ratio * scale, rotation: (motif ? settings.motifRotation : settings.artworkRotation) ?? 0 };
}
export const patchItems = (settings: PatchSettings): PatchItem[] => [settings.artwork && 'artwork', settings.motif && 'motif', settings.text?.trim() && 'text', settings.text2?.trim() && 'text2'].filter(Boolean) as PatchItem[];

export function patchSettings(patch?: PatchSettings) {
  const settings = { ...DEFAULT_PATCH, ...patch };
  const attachments = patchAttachments(settings.material);
  const applications: readonly string[] = PATCH_MATERIAL_APPLICATIONS[settings.material];
  const legacyApplication = settings.material === 'leather' ? settings.leatherFinish : PATCH_MATERIAL_APPLICATIONS[settings.material][0];
  const textMethods = patchTextMethods(settings.material);
  return { ...settings,
    textMethod: settings.textMethod && textMethods.includes(settings.textMethod) ? settings.textMethod : textMethods[0], textDepth: settings.textDepth ?? .7,
    finish: settings.finish && attachments.includes(settings.finish) ? settings.finish : attachments[0],
    designMode: settings.designMode ?? 'backed', preserveColours: settings.preserveColours ?? !['metal', 'leather', 'fauxLeather', 'suede'].includes(settings.material),
    surfaceFinish: settings.surfaceFinish ?? (isEnamel(settings.material) ? 'polished' : 'brushed'), enamelFinish: settings.enamelFinish ?? 'gloss', textSize: settings.textSize ?? 20,
    textFont: settings.textFont ?? 'sans', textColour: settings.textColour ?? '#FFFFFF', textPosition: settings.textPosition ?? 'centre',
    motifColour: settings.motifColour ?? '#FFFFFF', motifColour2: settings.motifColour2 ?? '#E0B13E', motifColour3: settings.motifColour3 ?? '#1F1F21',
    edgeStyle: settings.edgeStyle && patchEdges(settings.material).includes(settings.edgeStyle) ? settings.edgeStyle : patchEdges(settings.material).includes('raw') && settings.borderStyle !== 'plain' ? 'merrow' : 'laser',
    depth: settings.depth ?? (settings.material === 'chenille' ? 'high' : 'low'),
    application: (settings.application && applications.includes(settings.application) ? settings.application : legacyApplication) as keyof typeof PATCH_APPLICATIONS,
    padding: settings.padding ?? 5,
    cornerRadius: settings.cornerRadius ?? 12,
    stitchStyle: settings.stitchStyle ?? 'running', stitchInset: settings.stitchInset ?? 2, stitchLength: settings.stitchLength ?? 100, stitchWeight: settings.stitchWeight ?? 100,
    cutBorder: settings.cutBorder ?? 0, textureScale: settings.textureScale ?? 100, textureStrength: settings.textureStrength ?? 100, textureAngle: settings.textureAngle ?? 0, shine: settings.shine ?? 50, wear: settings.wear ?? 0,
  };
}

/** How far the outline sits inside the patch box, leaving room for the border thread or fraying. */
export function patchEdge(settings: ReturnType<typeof patchSettings>, width: number, height: number) {
  const border = Math.min(width, height) * Math.max(0, Math.min(12, settings.borderThickness)) / 100, style = settings.edgeStyle;
  const edge = border || style === 'raw' || style === 'pinked' || style === 'folded' ? style : 'laser', band = edge === 'merrow' ? Math.max(2.4, border * 1.55) : edge === 'satin' ? border * 1.15 : 0;
  return { border, edge, band, inset: band ? band / 2 + .4 : edge === 'raw' ? 3.4 : .8 };
}

const forcedSquare = (shape: PatchSettings['shape']) => shape === 'circle' || shape === 'square';
const DEFAULT_RATIO = 1.25;
type Sized = { scale: number; scaleX?: number; scaleY?: number; patch?: PatchSettings };
const patchSides = (detail: Sized) => { const w = detail.scaleX ?? detail.scale; return { w, h: forcedSquare(detail.patch?.shape ?? 'rounded') ? w : (detail.scaleY ?? detail.scale) / DEFAULT_RATIO }; };
const sideScales = (w: number, h: number, shape: PatchSettings['shape']) => ({ scaleX: Math.max(.2, Math.min(20, w)), scaleY: Math.max(.2, Math.min(20, forcedSquare(shape) ? w : h * DEFAULT_RATIO)) });
export const patchRatio = (detail: Sized) => { const { w, h } = patchSides(detail); return w / h; };

/** Gives a patch new settings at a new width to height, keeping the area it covers. */
export function reshapePatch(detail: Sized, patch: PatchSettings, ratio?: number) {
  const { w, h } = patchSides(detail), next = forcedSquare(patch.shape) ? 1 : ratio ?? w / h, width = Math.sqrt(w * h * next);
  return { patch, ...sideScales(width, width / next, patch.shape) };
}

/** A dragged point may leave the patch box. The box is refitted round the new outline and everything on the patch stays where it was. */
export function refitPatch<T extends Sized & { x: number; y: number; rotation?: number; flipX?: boolean; flipY?: boolean }>(detail: T, bounds: { minX: number; minY: number; maxX: number; maxY: number }): T {
  const settings = patchSettings(detail.patch), { w, h } = patchSides(detail), width = 200, height = width * h / w, { inset } = patchEdge(settings, width, height), innerW = width - inset * 2, innerH = height - inset * 2;
  if (settings.shape !== 'custom' || !settings.nodes) return detail;
  const points = patchOutline('custom', 0, 0, innerW, innerH, settings.cornerRadius, undefined, settings.nodes), xs = points.map(point => point[0]), ys = points.map(point => point[1]);
  const left = Math.min(...xs), top = Math.min(...ys), right = Math.max(...xs), bottom = Math.max(...ys);
  if (Math.abs(left) + Math.abs(top) + Math.abs(right - innerW) + Math.abs(bottom - innerH) < .4 || right - left < 8 || bottom - top < 8) return detail;
  const boxW = right - left + inset * 2, boxH = bottom - top + inset * 2, unit = width / boxW, shrink = Math.min(width, height) * unit / Math.min(width, boxH * unit), fit = (x: number, y: number): [number, number] => [(x * innerW - left) / (right - left), (y * innerH - top) / (bottom - top)];
  const nodes = settings.nodes.map((node): ShapeNode => { const [x, y] = fit(node.x, node.y); return { ...node, x, y, ...(node.in && { in: fit(...node.in) }), ...(node.out && { out: fit(...node.out) }), ...(node.r !== undefined && { r: Math.min(100, node.r * shrink) }) }; });
  const px = (x: number) => (x * width - left) / boxW, py = (y: number) => (y * height - top) / boxH, cap = (value: number, most: number) => Math.min(most, value * shrink);
  const patch: PatchSettings = { ...settings, nodes, borderThickness: cap(settings.borderThickness, 12), cornerRadius: cap(settings.cornerRadius, 50), padding: cap(settings.padding, 35), textSize: cap(settings.textSize, 100), text2Size: cap(settings.text2Size ?? 14, 100),
    textX: px(settings.textX ?? .5), textY: py(settings.textY ?? (settings.textPosition === 'bottom' ? .8 : .5)), text2X: px(settings.text2X ?? .5), text2Y: py(settings.text2Y ?? .8), motifX: px(settings.motifX ?? .5), motifY: py(settings.motifY ?? .5), artworkX: px(settings.artworkX ?? .5), artworkY: py(settings.artworkY ?? .5) };
  for (const [item, key, usual] of [['artwork', 'artworkScale', 85], ['motif', 'motifScale', 70]] as const) {
    const before = patchItemBox(settings, item, width, height).width * unit, now = patchItemBox(patch, item, width, boxH * unit).width; patch[key] = Math.max(5, Math.min(200, (settings[key] ?? usual) * before / now));
  }
  const turn = (detail.rotation ?? 0) * Math.PI / 180, dx = ((left + boxW / 2 - inset) - innerW / 2) * (detail.flipX ? -1 : 1), dy = ((top + boxH / 2 - inset) - innerH / 2) * (detail.flipY ? -1 : 1), units = w * .2 * (bounds.maxX - bounds.minX) / width;
  return { ...detail, patch, ...sideScales(w * boxW / width, w * boxH / width, 'custom'), x: detail.x + (dx * Math.cos(turn) - dy * Math.sin(turn)) * units / (bounds.maxX - bounds.minX), y: detail.y + (dx * Math.sin(turn) + dy * Math.cos(turn)) * units / (bounds.maxY - bounds.minY) };
}

export async function readPatchArtwork(file: File): Promise<Pick<PatchSettings, 'artwork' | 'artworkName' | 'artworkRatio' | 'contour'>> {
  if (!/\.(png|jpe?g|svg)$/i.test(file.name)) throw new Error('Choose a PNG, JPG or SVG image.');
  if (file.size > 5 * 1024 * 1024) throw new Error('Choose artwork smaller than 5 MB.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > 32_000_000) throw new Error('Artwork must contain an image smaller than 32 megapixels.');
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1024 / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let left = canvas.width, right = -1, top = canvas.height, bottom = -1;
    let transparent = false;
    for (let row = 0; row < canvas.height; row++) for (let column = 0; column < canvas.width; column++) {
      const alpha = pixels[(row * canvas.width + column) * 4 + 3];
      if (alpha < 128) transparent = true;
      if (alpha > 128) { left = Math.min(left, column); right = Math.max(right, column); top = Math.min(top, row); bottom = Math.max(bottom, row); }
    }
    if (right < left) throw new Error('The artwork is fully transparent.');
    const cropped = document.createElement('canvas');
    cropped.width = right - left + 1; cropped.height = bottom - top + 1;
    cropped.getContext('2d')!.drawImage(canvas, left, top, cropped.width, cropped.height, 0, 0, cropped.width, cropped.height);
    const mask = document.createElement('canvas'); mask.width = 128; mask.height = 128;
    const maskContext = mask.getContext('2d')!;
    maskContext.filter = 'blur(1px)';
    maskContext.drawImage(cropped, 3, 3, 122, 122);
    const alpha = maskContext.getImageData(0, 0, 128, 128).data;
    const values = Array.from({ length: 128 * 128 }, (_, index) => alpha[index * 4 + 3] / 255);
    const polygons = contours().size([128, 128]).thresholds([.4])(values)[0]?.coordinates ?? [];
    const area = (ring: number[][]) => Math.abs(ring.reduce((sum, point, index) => { const next = ring[(index + 1) % ring.length]; return sum + point[0] * next[1] - next[0] * point[1]; }, 0));
    const ring = polygons.map(polygon => polygon[0]).sort((first, second) => area(second) - area(first))[0];
    const step = ring ? Math.max(1, Math.ceil(ring.length / 180)) : 1;
    const contour = transparent && ring ? ring.filter((_, index) => index % step === 0).map(point => [Math.max(0, Math.min(1, (point[0] - 3) / 122)), Math.max(0, Math.min(1, (point[1] - 3) / 122))]) : undefined;
    const full=document.createElement('canvas');full.width=Math.max(1,Math.round(cropped.width/scale));full.height=Math.max(1,Math.round(cropped.height/scale));full.getContext('2d')!.drawImage(image,left/scale,top/scale,cropped.width/scale,cropped.height/scale,0,0,full.width,full.height);
    return { artwork: full.toDataURL('image/png'), artworkName: file.name, artworkRatio: full.width / full.height, contour };
  } finally { URL.revokeObjectURL(url); }
}
