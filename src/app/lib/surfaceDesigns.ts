import type { DesignElement } from '../components/builder/PrintStudioEditor';
import type { GarmentLabel, LabelBlockKey } from '../data/garmentLabels';
import { packagingTemplate, panelSize, printRegion, shippingLabelRect, type PackagingDesign, type PackagingPanel, type PrintRect } from '../data/packaging';
import type { SurfaceArtwork } from './artworkSurface';
import { editSurfaceDocument } from './surfaceDocumentEditing';
import { editableSvgPath } from './artworkMotifs';
import { addAreas, areaCovers, contrast, createArea, hex6, isFabric, readableOn, surfaceAreas, SURFACE_PALETTES, type AreaKind, type AreaParams, type SurfacePalette } from './surfaceAreas';
import { editPackPanels, packGround } from './surfaceColours';
import { labelWord, measureWords, savedWeight, shownWeight, refitWords } from './surfaceWords';
import { labelFoldInsets, labelFoldZones, labelOutlinePath } from './labelSurfaceRules';
import { readLabelSurface, saveLabelSurface, reconcileLabelSurface, reconcilePackagingSurfaces } from './surfaceMigration';

/**
 * Ready-made designs for labels and packs. A design is only a starting point: it places ordinary words, shapes and
 * colour areas, so every part can be moved, retyped, recoloured or deleted afterwards.
 */
type TextStyle = { font?: string; weight?: number; size?: number; track?: number; align?: 'left' | 'center' | 'right'; colour?: string; rotate?: number; italic?: boolean; field?: LabelBlockKey; opacity?: number; name?: string };
interface Board { width: number; height: number; left: number; top: number; right: number; bottom: number; cx: number; cy: number; innerWidth: number; innerHeight: number; brand: string; size: string; line: string; /** Lowest point of a fold across the top. */ foldTop?: number;
  colours: SurfacePalette; area: (kind: AreaKind, x: number, y: number, w: number, h: number, tone?: number, params?: AreaParams) => string;
  text: (words: string, x: number, y: number, w: number, h: number, style?: TextStyle) => void;
  rule: (x: number, y: number, w: number, h: number, colour?: string) => void; box: (x: number, y: number, w: number, h: number, line: number, colour?: string) => void; mark: (kind: 'star' | 'ring' | 'spark' | 'globe', x: number, y: number, size: number, colour?: string) => void }

const MARKS = {
  star: 'M50 2 61.8 36.2H98L68.7 57.6 79.4 92 50 71 20.6 92 31.3 57.6 2 36.2H38.2Z',
  spark: 'M50 0C53 34 66 47 100 50 66 53 53 66 50 100 47 66 34 53 0 50 34 47 47 34 50 0Z',
  ring: 'M50 0A50 50 0 1 1 50 100A50 50 0 1 1 50 0ZM50 10A40 40 0 1 0 50 90A40 40 0 1 0 50 10Z',
  globe: 'M50 0A50 50 0 1 1 50 100A50 50 0 1 1 50 0ZM50 6A44 44 0 1 0 50 94A44 44 0 1 0 50 6ZM47 6H53V94H47ZM6 47H94V53H6ZM50 4C76 24 76 76 50 96L50 90C68 70 68 30 50 10ZM50 4C24 24 24 76 50 96L50 90C32 70 32 30 50 10Z',
} as const;
function board(width: number, height: number, safe: PrintRect, words: { brand: string; size: string; line: string; foldTop?: number }, colours: SurfacePalette, source?: GarmentLabel) {
  const elements: DesignElement[] = [], areas: DesignElement[] = [];
  const shape = (content: string, x: number, y: number, w: number, h: number, more: Partial<DesignElement>): DesignElement => ({ id: crypto.randomUUID(), type: 'shape', content, x: x + w / 2, y: y + h / 2, width: w, height: h, rotation: 0, side: 'front', shapeGeometry: 'bounds', borderWidth: 0, ...more });
  const under = (x: number, y: number) => [...areas].reverse().find(area => areaCovers(area, x, y))?.shapeFillColor ?? colours.ground;
  const ink = (x: number, y: number, wanted?: string) => { const ground = under(x, y); return wanted && contrast(wanted, ground) >= 1.6 ? wanted : readableOn(ground, [colours.ink, colours.ground, ...colours.tones]); };
  const b: Board = {
    width, height, left: safe.x, top: safe.y, right: safe.x + safe.width, bottom: safe.y + safe.height, cx: safe.x + safe.width / 2, cy: safe.y + safe.height / 2, innerWidth: safe.width, innerHeight: safe.height, ...words, colours,
    area(kind, x, y, w, h, tone = 0, params) { const colour = colours.tones[tone % 3]; areas.push(createArea({ kind, params, x, y, width: w, height: h, colour })); return colour; },
    text(content, x, y, w, h, style = {}) {
      if (!content.trim()) return;
      const { font = 'Montserrat', weight = 600, track = 0, align = 'center', rotate = 0 } = style, turned = Math.abs(rotate) % 180 === 90, room = turned ? h : w, tall = turned ? w : h, heft = savedWeight(weight), em = measureWords(content, font, shownWeight(heft.fontWeight), style.italic) + track * Math.max(0, content.length - 1);
      const size = Math.min(style.size ?? Infinity, room / em * .97, tall / .98), boxW = Math.min(room, size * (em + .3) + room * .02), boxH = size * 1.3, shift = align === 'left' ? -(room - boxW) / 2 : align === 'right' ? (room - boxW) / 2 : 0, a = rotate * Math.PI / 180, cx = x + w / 2 + shift * Math.cos(a), cy = y + h / 2 + shift * Math.sin(a);
      elements.push({ id: crypto.randomUUID(), type: 'text', content, layerName: style.name ?? content.slice(0, 32), x: cx, y: cy, width: boxW, height: boxH, rotation: rotate, side: 'front', fontFamily: font, fontSize: size, ...heft, ...(style.italic ? { fontStyle: 'italic' as const } : {}), letterSpacing: size * track, lineSpacing: 100, textAlign: align,
        autoHeight: false, autoWidth: false, textFrameMode: 'area', textUnitsPerCm: 10, color: style.colour ?? ink(cx, cy), borderWidth: 0, ...(style.opacity ? { opacity: style.opacity } : {}), ...(style.field ? { surfaceField: { key: style.field, value: source ? labelWord(source, style.field) : content, words: content } } : {}) });
    },
    rule(x, y, w, h, colour) { const c = colour ?? ink(x + w / 2, y + h / 2); elements.push(shape('rect', x, y, w, h, { layerName: 'Line', shapeFilled: true, shapeFillColor: c, color: c })); },
    box(x, y, w, h, line, colour) { const c = colour ?? ink(x + line, y + line); elements.push(shape('rect', x, y, w, h, { layerName: 'Box', shapeFilled: false, shapeStrokeColor: c, borderColor: c, borderWidth: line })); },
    mark(kind, x, y, size, colour) { const c = colour ?? ink(x, y); elements.push(shape('custom-path', x - size / 2, y - size / 2, size, size, { layerName: 'Mark', shapeFilled: true, shapeFillColor: c, color: c, shapePath: { ...editableSvgPath(MARKS[kind]), fillRule: 'evenodd' }, shapeFillRule: 'evenodd' })); },
  };
  return { b, elements, areas };
}
const swatch = (id: string) => SURFACE_PALETTES.find(item => item.id === id)!;

/* ── Labels ──────────────────────────────────────────────── */
export interface SurfaceDesign { id: string; label: string; palette: string; draw: (board: Board) => void }
const initial = (b: Board) => (b.brand.trim()[0] ?? 'C').toUpperCase();
const NECK: SurfaceDesign[] = [
  { id: 'classic', label: 'Classic', palette: 'chalk', draw: b => { b.text(b.brand, b.left, b.top + b.innerHeight * .08, b.innerWidth, b.innerHeight * .5, { weight: 700, track: .04, size: b.innerHeight * .3, field: 'brand' }); b.text(b.size, b.left, b.top + b.innerHeight * .66, b.innerWidth, b.innerHeight * .26, { weight: 500, field: 'size' }); } },
  { id: 'heavy', label: 'Heavy', palette: 'ink', draw: b => { b.text(b.brand, b.left, b.top, b.innerWidth, b.innerHeight * .74, { font: 'Anton', weight: 400, track: .01, field: 'brand' }); b.text(b.size, b.left, b.top + b.innerHeight * .8, b.innerWidth, b.innerHeight * .2, { weight: 600, track: .1, field: 'size' }); } },
  { id: 'side-size', label: 'Size block', palette: 'cobalt', draw: b => { const w = b.innerWidth * .28; b.area('solid', b.right - w, 0, b.width - b.right + w, b.height); b.text(b.brand, b.left, b.top, b.innerWidth - w - b.width * .03, b.innerHeight, { font: 'Archivo Black', weight: 400, field: 'brand', size: b.innerHeight * .4 }); b.text(b.size, b.right - w, b.cy - b.innerHeight * .25, w, b.innerHeight * .5, { font: 'Archivo Black', weight: 400, field: 'size' }); } },
  { id: 'editorial', label: 'Editorial', palette: 'bone', draw: b => { b.text(b.brand, b.left, b.top + b.innerHeight * .1, b.innerWidth, b.innerHeight * .48, { font: 'Abril Fatface', weight: 400, field: 'brand', size: b.innerHeight * .4 }); b.rule(b.cx - b.innerWidth * .12, b.top + b.innerHeight * .68, b.innerWidth * .24, b.height * .012); b.text(b.size, b.left, b.top + b.innerHeight * .76, b.innerWidth, b.innerHeight * .2, { weight: 500, track: .12, field: 'size' }); } },
  { id: 'tipped', label: 'Tipped', palette: 'navy', draw: b => { b.area('solid', 0, b.height * .06, b.width, b.height * .09); b.area('solid', 0, b.height * .85, b.width, b.height * .09); b.text(b.brand, b.left, b.height * .22, b.innerWidth, b.height * .36, { font: 'Bebas Neue', weight: 400, track: .08, field: 'brand' }); b.text(b.size, b.left, b.height * .62, b.innerWidth, b.height * .17, { weight: 600, field: 'size' }); } },
  { id: 'framed', label: 'Framed', palette: 'sage', draw: b => { const m = b.height * .1, x = b.left; b.box(x, m, b.innerWidth, b.height - m * 2, b.height * .014); b.text(b.brand, x + b.innerWidth * .06, b.height * .24, b.innerWidth * .88, b.height * .3, { weight: 500, track: .22, size: b.height * .17, field: 'brand' }); b.text(b.size, x, b.height * .62, b.innerWidth, b.height * .16, { weight: 500, field: 'size' }); } },
  { id: 'corner', label: 'Quiet corner', palette: 'chalk', draw: b => { b.text(b.brand, b.left, b.bottom - b.innerHeight * .24, b.innerWidth * .74, b.innerHeight * .24, { weight: 600, align: 'left', size: b.height * .13, field: 'brand' }); b.text(b.size, b.right - b.innerWidth * .24, b.top, b.innerWidth * .24, b.innerHeight * .24, { weight: 600, align: 'right', size: b.height * .13, field: 'size' }); b.mark('spark', b.left + b.height * .09, b.top + b.height * .1, b.height * .18, b.colours.tones[0]); } },
  { id: 'echo', label: 'Echo', palette: 'brick', draw: b => { const h = b.innerHeight / 3; [0, 1, 2].forEach(i => b.text(b.brand, b.left, b.top + h * i, b.innerWidth, h, { font: 'Archivo Black', weight: 400, field: i ? undefined : 'brand', size: h * .92, colour: i === 1 ? undefined : b.colours.tones[1] })); } },
  { id: 'monogram', label: 'Monogram', palette: 'forest', draw: b => { const s = b.innerHeight * .62; b.area('circle', b.cx - s / 2, b.top, s, s); b.text(initial(b), b.cx - s / 2, b.top + s * .14, s, s * .72, { font: 'Abril Fatface', weight: 400 }); b.text(b.brand, b.left, b.bottom - b.innerHeight * .24, b.innerWidth, b.innerHeight * .22, { weight: 600, track: .18, size: b.height * .1, field: 'brand' }); } },
  { id: 'varsity', label: 'Varsity', palette: 'signal', draw: b => { const s = b.height * .12; b.text(b.brand, b.left, b.top + b.innerHeight * .12, b.innerWidth, b.innerHeight * .5, { font: 'Graduate', weight: 400, field: 'brand', colour: b.colours.tones[0] }); const y = b.top + b.innerHeight * .82; b.mark('star', b.cx - b.innerWidth * .2, y, s); b.mark('star', b.cx + b.innerWidth * .2, y, s); b.text(b.size, b.cx - b.innerWidth * .12, y - s * .8, b.innerWidth * .24, s * 1.6, { font: 'Graduate', weight: 400, field: 'size' }); } },
  { id: 'check', label: 'Check edge', palette: 'acid', draw: b => { b.area('checks', 0, b.height * .8, b.width, b.height * .2, 0, { count: 20 }); b.text(b.brand, b.left, b.top, b.innerWidth, b.height * .5, { font: 'Bungee', weight: 400, field: 'brand' }); b.text(b.size, b.left, b.height * .59, b.innerWidth, b.height * .16, { weight: 700, field: 'size' }); } },
  { id: 'script', label: 'Script', palette: 'oxblood', draw: b => { const name = b.brand.toLowerCase().replace(/(^|\s)\S/g, letter => letter.toUpperCase()); b.text(name, b.left, b.top, b.innerWidth, b.innerHeight * .66, { font: 'Yellowtail', weight: 400, field: 'brand', colour: b.colours.tones[0] }); b.text(b.size, b.left, b.top + b.innerHeight * .74, b.innerWidth, b.innerHeight * .2, { weight: 500, track: .1, field: 'size' }); } },
];
const SIZE: SurfaceDesign[] = [
  { id: 'size-plain', label: 'Plain', palette: 'chalk', draw: b => b.text(b.size, b.left, b.top + b.innerHeight * .14, b.innerWidth, b.innerHeight * .72, { weight: 600, size: b.innerHeight * .5, field: 'size' }) },
  { id: 'size-dark', label: 'Reversed', palette: 'ink', draw: b => b.text(b.size, b.left, b.top, b.innerWidth, b.innerHeight, { font: 'Anton', weight: 400, field: 'size' }) },
  { id: 'size-foot', label: 'Tipped', palette: 'navy', draw: b => { b.area('solid', 0, b.height * .8, b.width, b.height * .2); b.text(b.size, b.left, b.top, b.innerWidth, b.height * .62, { font: 'Bebas Neue', weight: 400, field: 'size' }); } },
  { id: 'size-dot', label: 'Dot', palette: 'brick', draw: b => { const s = Math.min(b.innerWidth, b.innerHeight); b.area('circle', b.cx - s / 2, b.cy - s / 2, s, s); b.text(b.size, b.cx - s * .3, b.cy - s * .3, s * .6, s * .6, { weight: 700, field: 'size' }); } },
];
const TAG: SurfaceDesign[] = [
  { id: 'tag-plain', label: 'Plain', palette: 'chalk', draw: b => b.text(b.brand, b.left, b.top, b.innerWidth, b.innerHeight, { weight: 700, size: b.height * .3, field: 'brand' }) },
  { id: 'tag-heavy', label: 'Heavy', palette: 'ink', draw: b => b.text(b.brand, b.left, b.top, b.innerWidth, b.innerHeight, { font: 'Anton', weight: 400, field: 'brand' }) },
  { id: 'tag-letter', label: 'Letter', palette: 'cobalt', draw: b => b.text(initial(b), b.left, b.top, b.innerWidth, b.innerHeight, { font: 'Abril Fatface', weight: 400 }) },
  { id: 'tag-stripe', label: 'Stripe', palette: 'signal', draw: b => { b.area('stripes', 0, 0, b.width, b.height, 0, { count: 3, weight: 34, angle: 0 }); } },
  { id: 'tag-star', label: 'Star', palette: 'forest', draw: b => b.mark('star', b.cx, b.cy, Math.min(b.innerWidth, b.innerHeight) * .78, b.colours.tones[0]) },
  { id: 'tag-split', label: 'Split', palette: 'sun', draw: b => { b.area('solid', 0, b.height * .55, b.width, b.height * .45); b.text(b.brand, b.left, b.height * .1, b.innerWidth, b.height * .38, { font: 'Archivo Black', weight: 400, field: 'brand' }); } },
];
const HANG: SurfaceDesign[] = [
  { id: 'hang-classic', label: 'Classic', palette: 'chalk', draw: b => { b.text(b.brand, b.left, b.height * .36, b.innerWidth, b.height * .16, { weight: 700, track: .06, field: 'brand' }); b.rule(b.cx - b.innerWidth * .1, b.height * .56, b.innerWidth * .2, .35); b.text(b.line, b.left, b.height * .6, b.innerWidth, b.height * .05, { weight: 500, track: .12, field: 'composition' }); b.text(b.size, b.left, b.bottom - b.height * .1, b.innerWidth, b.height * .08, { weight: 600, field: 'size' }); } },
  { id: 'hang-tall', label: 'Tall type', palette: 'signal', draw: b => { b.text(b.brand, b.left, b.height * .14, b.innerWidth * .74, b.bottom - b.height * .14, { font: 'Anton', weight: 400, rotate: -90, field: 'brand', colour: b.colours.tones[0] }); b.text(b.line, b.right - b.innerWidth * .16, b.height * .14, b.innerWidth * .16, b.height * .5, { weight: 600, rotate: -90, track: .08, size: b.height * .028, field: 'composition' }); b.text(b.size, b.right - b.innerWidth * .2, b.bottom - b.height * .08, b.innerWidth * .2, b.height * .08, { weight: 700, field: 'size' }); } },
  { id: 'hang-foot', label: 'Colour foot', palette: 'cobalt', draw: b => { b.area('solid', 0, b.height * .62, b.width, b.height * .38); b.text(b.brand, b.left, b.height * .28, b.innerWidth, b.height * .2, { font: 'Archivo Black', weight: 400, field: 'brand' }); b.text(b.line, b.left, b.height * .7, b.innerWidth, b.height * .05, { weight: 600, track: .1, field: 'composition' }); b.text(b.size, b.left, b.height * .8, b.innerWidth, b.height * .1, { font: 'Archivo Black', weight: 400, field: 'size' }); } },
  { id: 'hang-arch', label: 'Arch', palette: 'forest', draw: b => { b.area('curve', b.width * .14, b.height * .2, b.width * .72, b.height * .56, 0, { bend: 32 }); b.mark('globe', b.cx, b.height * .45, b.width * .28); b.text(b.brand, b.left, b.height * .8, b.innerWidth, b.height * .08, { font: 'Abril Fatface', weight: 400, field: 'brand' }); b.text(b.line, b.left, b.height * .89, b.innerWidth, b.height * .035, { weight: 500, track: .12, field: 'composition' }); } },
  { id: 'hang-ticket', label: 'Ticket', palette: 'sun', draw: b => { b.box(b.width * .08, b.height * .13, b.width * .84, b.height * .81, .5); b.text(b.brand, b.width * .13, b.height * .17, b.width * .74, b.height * .15, { font: 'Bebas Neue', weight: 400, track: .04, field: 'brand' }); b.rule(b.width * .08, b.height * .35, b.width * .84, .5); b.text(b.line, b.width * .13, b.height * .37, b.width * .74, b.height * .05, { weight: 600, align: 'left', size: b.height * .032, field: 'composition' }); b.rule(b.width * .08, b.height * .44, b.width * .84, .5); b.text(b.size, b.width * .13, b.height * .48, b.width * .74, b.height * .4, { font: 'Anton', weight: 400, field: 'size' }); } },
  { id: 'hang-diagonal', label: 'Diagonal', palette: 'lilac', draw: b => { b.area('diagonal', 0, b.height * .44, b.width, b.height * .56, 0, { slope: 42 }); b.text(b.brand, b.left, b.height * .2, b.innerWidth, b.height * .16, { font: 'Archivo Black', weight: 400, field: 'brand' }); b.text(b.size, b.left, b.height * .78, b.innerWidth, b.height * .12, { font: 'Archivo Black', weight: 400, field: 'size' }); } },
  { id: 'hang-repeat', label: 'Repeat', palette: 'ink', draw: b => { const rows = 6, h = (b.bottom - b.height * .14) / rows; for (let i = 0; i < rows; i++) b.text(b.brand, b.left, b.height * .14 + h * i, b.innerWidth, h * .92, { font: 'Bebas Neue', weight: 400, field: i ? undefined : 'brand', colour: i % 2 ? b.colours.tones[1] : undefined }); } },
  { id: 'hang-dots', label: 'Dot card', palette: 'mint', draw: b => { b.area('dots', 0, b.height * .55, b.width, b.height * .45, 1, { count: 8, size: 50 }); b.text(b.brand, b.left, b.height * .24, b.innerWidth, b.height * .16, { font: 'Bungee', weight: 400, field: 'brand' }); b.text(b.line, b.left, b.height * .42, b.innerWidth, b.height * .045, { weight: 600, track: .06, field: 'composition' }); } },
];
/** Care labels keep their symbols and wording; a design places the brand and dresses the top and bottom. */
const careTop = (b: Board, top: number) => Math.max(b.height * top, b.foldTop ?? 0);
const careName = (b: Board, top = .09, height = .08) => b.text(b.brand, b.left, careTop(b, top), b.innerWidth, b.height * height, { weight: 700, field: 'brand' });
const CARE: (SurfaceDesign & { top: number })[] = [
  { id: 'care-plain', label: 'Plain', palette: 'chalk', top: 0, draw: b => { careName(b); } },
  { id: 'care-header', label: 'Header', palette: 'ink', top: .2, draw: b => { b.area('solid', 0, 0, b.width, careTop(b, .07) + b.height * .13); careName(b, .07); } },
  { id: 'care-tipped', label: 'Tipped', palette: 'navy', top: .2, draw: b => { careName(b); b.area('solid', 0, 0, b.width, b.height * .03); b.area('solid', 0, b.height * .97, b.width, b.height * .03); } },
  { id: 'care-stripe', label: 'Slanted', palette: 'signal', top: .2, draw: b => { careName(b, .1); b.area('stripes', 0, 0, b.width, b.height * .06, 0, { count: 16, weight: 50, angle: -45 }); b.area('stripes', 0, b.height * .94, b.width, b.height * .06, 0, { count: 16, weight: 50, angle: -45 }); } },
];
export const isSizeLabel = (label: GarmentLabel) => label.category === 'neck' && (label.name === 'Size label' || Boolean(label.blocks?.some(block => block.key === 'size' && block.enabled) && !label.blocks?.some(block => block.key === 'brand' && block.enabled)));
export const labelDesigns = (label: GarmentLabel): SurfaceDesign[] => label.category === 'care' ? CARE : label.category === 'hand' ? HANG : label.category === 'tag' ? TAG : isSizeLabel(label) ? SIZE : NECK;
export const DESIGN_FONTS = ['Montserrat', 'Anton', 'Archivo Black', 'Abril Fatface', 'Bebas Neue', 'Graduate', 'Bungee', 'Yellowtail'];

/** The colours a label uses now, as a palette. An untouched black-on-white label takes the design's own. */
export function labelPalette(label: GarmentLabel, suggested?: string): SurfacePalette {
  const value = readLabelSurface(label), used = surfaceAreas(value).map(area => hex6(area.shapeFillColor)).filter((hex): hex is string => Boolean(hex)), untouched = !used.length && hex6(label.background) === '#ffffff' && hex6(label.foreground) === '#171717';
  if (untouched && suggested) return swatch(suggested);
  const known = SURFACE_PALETTES.find(item => item.ground === hex6(label.background) && item.ink === hex6(label.foreground));
  const tones = [...new Set([...used, ...(known?.tones ?? [label.foreground, '#c9c2b3', '#8a857a'])])].slice(0, 3) as SurfacePalette['tones'];
  return { id: 'current', label: 'Current', ground: label.background, ink: label.foreground, tones };
}
const place = (value: SurfaceArtwork, drawn: ReturnType<typeof board>, keep: (element: DesignElement) => boolean): SurfaceArtwork => {
  const base = { ...value, document: editSurfaceDocument(value, value.document.elements.filter(keep)) }, border = (element: DesignElement) => element.surfaceRole === 'border';
  return addAreas({ ...base, document: { ...base.document, elements: [...base.document.elements.filter(element => !border(element)), ...drawn.elements, ...base.document.elements.filter(border)] } }, drawn.areas);
};
const blank = (id: string, kind: SurfaceArtwork['surface']['kind'], width: number, height: number, background: string, outline = editableSvgPath(`M0 0H${width}V${height}H0Z`)): SurfaceArtwork => ({ surface: { id, kind, units: 'mm', width, height, outline, clip: true, background, bleed: 0 }, document: { schemaVersion: 2, id, surfaceId: id, elements: [], frames: [], scene: [], definitions: '', sourceFingerprint: '', revision: 1 } });
const labelColoursFor = (label: GarmentLabel, design: SurfaceDesign, keepColours: boolean) => keepColours ? labelPalette(label, design.palette) : swatch(design.palette);
function drawLabel(label: GarmentLabel, design: SurfaceDesign, colours: SurfacePalette, width: number, height: number) {
  const side = labelFoldZones(label).find(zone => zone.height >= height - .01)?.width ?? 0, curved = label.shape === 'circle' || label.shape === 'oval';
  const mx = curved ? width * .16 : Math.max(side + Math.max(.6, width * .02), label.marginMm), my = curved ? height * .2 : label.category === 'hand' ? Math.max(3, label.marginMm) : Math.max(label.marginMm, height * .08);
  const drawn = board(width, height, { x: mx, y: my, width: width - mx * 2, height: height - my * 2 }, { brand: label.brand.trim() || 'YOUR BRAND', size: label.size.trim() || (label.category === 'tag' ? '' : 'M'), line: label.composition.trim(), foldTop: labelFoldInsets(label).top }, colours, label);
  design.draw(drawn.b);
  return drawn;
}
/** A quick picture of a design in the label's own words, shape and colours. */
export function labelDesignPicture(label: GarmentLabel, id: string): { value: SurfaceArtwork; ground: string } {
  const design = labelDesigns(label).find(item => item.id === id)!, colours = labelColoursFor(label, design, true), empty = blank(`design-${id}`, 'label', label.widthMm, label.heightMm, colours.ground, labelOutlinePath(label));
  return { ground: colours.ground, value: place(empty, drawLabel(label, design, colours, label.widthMm, label.heightMm), () => true) };
}
/** Lay a ready-made design on a label. Logos the user placed are kept; words come from the label's own details. */
export function applyLabelDesign(label: GarmentLabel, id: string, keepColours = true): GarmentLabel {
  const design = labelDesigns(label).find(item => item.id === id); if (!design) return label;
  const colours = labelColoursFor(label, design, keepColours), painted: GarmentLabel = { ...label, ...(label.construction === 'physical' ? { background: colours.ground } : {}), foreground: colours.ink, blocks: label.blocks?.map(block => ({ ...block, color: colours.ink })) };
  const base = reconcileLabelSurface(label.category === 'care' ? { ...painted, clearOfFolds: true } : painted), value = readLabelSurface(base), drawn = drawLabel(base, design, colours, value.surface.width, value.surface.height), areas = new Set(surfaceAreas(value).map(area => area.id));
  if (label.category === 'care') {
    const isName = (element: DesignElement) => element.type === 'text' && (element.surfaceField?.key === 'brand' || element.svgPrecision?.owner === 'brand' || Boolean(element.svgPrecision?.parents.some(parent => parent.attrs['data-label-region'] === 'brand')));
    if (!value.document.elements.some(element => isName(element) && !element.hidden)) drawn.elements = drawn.elements.filter(element => !isName(element));
    const next = place(value, drawn, element => !areas.has(element.id) && !isName(element)), header = id === 'care-header' ? drawn.areas[0] : undefined;
    const elements = next.document.elements.map(element => element.type !== 'text' ? element : { ...element, color: header && element.y < header.height ? readableOn(header.shapeFillColor!, [colours.ground, colours.ink]) : colours.ink, surfaceColourLinks: undefined });
    return saveLabelSurface(base, { ...next, document: { ...next.document, elements } });
  }
  return saveLabelSurface(base, place(value, drawn, element => element.surfaceRole === 'border' || isFabric(element) || element.type === 'image' && !element.svgPrecision || Boolean(element.scanCode)));
}
/** Which of the label's details are on it now. */
export function labelWordsShown(label: GarmentLabel): Set<LabelBlockKey> {
  const keys = new Set<LabelBlockKey>();
  for (const element of readLabelSurface(label).document.elements) {
    if (element.hidden) continue;
    if (element.surfaceField) keys.add(element.surfaceField.key);
    for (const key of [element.svgPrecision?.owner, ...(element.svgPrecision?.parents.map(parent => parent.attrs['data-label-region']) ?? [])]) if (key) keys.add(key as LabelBlockKey);
  }
  return keys;
}
/** Typing in the panel changes the same words on the label. */
export const writeLabelWords = (label: GarmentLabel, key: LabelBlockKey, words: string): GarmentLabel => reconcileLabelSurface({ ...label, [key]: words });
/** Put one of the label's details on it as ordinary text. */
export function addLabelWords(label: GarmentLabel, key: LabelBlockKey, fallback: string): { label: GarmentLabel; id: string } {
  const value = readLabelSurface(label), { width, height } = value.surface, words = labelWord(label, key).trim() || fallback, id = crypto.randomUUID(), size = Math.min(height * .14, 4);
  const text = refitWords({ id, type: 'text', content: words, layerName: words.slice(0, 32), x: width / 2, y: height * .82, width: width * .5, height: size * 1.3, rotation: 0, side: 'front', fontFamily: 'Montserrat', fontSize: size, letterSpacing: 0, lineSpacing: 100, textAlign: 'center', autoHeight: false, autoWidth: false, textFrameMode: 'area', textUnitsPerCm: 10, color: readableOn(label.background, [label.foreground]), borderWidth: 0, surfaceField: { key, value: labelWord(label, key), words } } as DesignElement, words, value.surface);
  const border = (element: DesignElement) => element.surfaceRole === 'border', elements = value.document.elements;
  return { id, label: saveLabelSurface(label, { ...value, document: { ...value.document, revision: value.document.revision + 1, elements: [...elements.filter(element => !border(element)), text, ...elements.filter(border)] } }) };
}

/* ── Packs ───────────────────────────────────────────────── */
type PackRole = 'main' | 'back' | 'side' | 'inside';
export interface PackDesign { id: string; label: string; palette: string; /** Stands beside a shipping label instead of under it. */ beside?: boolean; draw: (board: Board, role: PackRole) => void }
const wordmark = (b: Board, style: TextStyle = {}, share = .3) => b.text(b.brand, b.left, b.cy - b.innerHeight * share / 2, b.innerWidth, b.innerHeight * share, style);
export const PACK_DESIGNS: PackDesign[] = [
  { id: 'pack-centre', label: 'Centred', palette: 'chalk', draw: (b, role) => { if (role === 'inside') b.text('Thank you', b.left, b.cy - b.innerHeight * .08, b.innerWidth, b.innerHeight * .16, { weight: 500 }); else if (role !== 'back') wordmark(b, { weight: 700, track: .06, size: b.innerWidth * .11 }); else b.text(b.brand, b.left, b.bottom - b.innerHeight * .08, b.innerWidth, b.innerHeight * .06, { weight: 600, track: .1, size: b.innerWidth * .04 }); } },
  { id: 'pack-tall', label: 'Tall type', palette: 'signal', beside: true, draw: (b, role) => { if (role === 'main') b.text(b.brand, b.left, b.top, b.innerWidth, b.innerHeight, { font: 'Anton', weight: 400, rotate: b.innerHeight > b.innerWidth ? -90 : 0, colour: b.colours.tones[0] }); else if (role === 'inside') b.text(b.brand, b.left, b.cy - b.innerHeight * .2, b.innerWidth, b.innerHeight * .4, { font: 'Anton', weight: 400 }); else wordmark(b, { font: 'Anton', weight: 400, size: Math.min(b.innerWidth * .12, b.innerHeight * .5) }, .6); } },
  { id: 'pack-repeat', label: 'Repeat', palette: 'ink', beside: true, draw: (b, role) => { const size = role === 'side' ? b.innerHeight / 3 : b.height / 12, rows = Math.max(1, Math.floor(b.innerHeight / size)); if (role === 'inside') { wordmark(b, { font: 'Bebas Neue', weight: 400 }); return; } const words = `${b.brand}   `.repeat(Math.max(1, Math.round(b.innerWidth / (measureWords(`${b.brand}   `, 'Bebas Neue') * size * .8)))).trim(); for (let i = 0; i < rows; i++) b.text(words, b.left, b.top + b.innerHeight / rows * i, b.innerWidth, size * .82, { font: 'Bebas Neue', weight: 400, colour: i % 2 ? b.colours.tones[1] : undefined, name: 'Repeat line' }); } },
  { id: 'pack-band', label: 'Band', palette: 'navy', draw: (b, role) => { if (role === 'inside') { b.area('stripes', 0, 0, b.width, b.height, 1, { count: 12, weight: 14, angle: 90 }); wordmark(b, { font: 'Bebas Neue', weight: 400, track: .08, size: b.innerWidth * .14 }); return; } const h = role === 'side' ? b.height * .46 : b.height * .2; b.area('solid', 0, b.cy - h / 2, b.width, h); b.text(b.brand, b.left, b.cy - h * .34, b.innerWidth, h * .68, { font: 'Bebas Neue', weight: 400, track: .1 }); } },
  { id: 'pack-split', label: 'Colour split', palette: 'cobalt', draw: (b, role) => { if (role === 'inside') { b.area('solid', 0, b.height / 2, b.width, b.height / 2); wordmark({ ...b, cy: b.top + b.innerHeight * .25 }, { font: 'Archivo Black', weight: 400, size: b.innerWidth * .1 }); return; } b.area('solid', 0, b.height * .5, b.width, b.height * .5); b.text(b.brand, b.left, b.height * .5 + (b.bottom - b.height * .5) * .3, b.innerWidth, (b.bottom - b.height * .5) * .4, { font: 'Archivo Black', weight: 400, align: 'left', size: b.innerWidth * .13 }); } },
  { id: 'pack-frame', label: 'Framed', palette: 'forest', draw: (b, role) => { const m = Math.min(b.width, b.height) * .06, line = Math.min(b.width, b.height) * .006; b.box(Math.max(m, b.left), Math.max(m, b.top), b.innerWidth - Math.max(0, m - b.left) * 2, b.bottom - Math.max(m, b.top) - m * .3, line, b.colours.tones[0]); wordmark(b, { font: 'Abril Fatface', weight: 400, size: b.innerWidth * (role === 'side' ? .07 : .13) }, .4); } },
  { id: 'pack-corner', label: 'Quiet corner', palette: 'bone', draw: (b, role) => { const s = Math.min(b.innerWidth, b.innerHeight) * .1; if (role === 'inside') { b.text('Made to be worn', b.left, b.cy - s, b.innerWidth, s * 2, { font: 'Abril Fatface', weight: 400 }); return; } b.text(b.brand, b.left, b.bottom - s * 1.3, b.innerWidth * .8, s * 1.2, { weight: 600, align: 'left', size: b.innerWidth * .055 }); if (role === 'main') b.mark('spark', b.right - s * .6, b.top + s * .6, s * 1.2, b.colours.tones[0]); } },
  { id: 'pack-diagonal', label: 'Diagonal', palette: 'brick', draw: (b, role) => { b.area('diagonal', 0, b.height * .35, b.width, b.height * .65, 0, { slope: role === 'side' ? 80 : 55 }); if (role !== 'side') b.text(b.brand, b.left, b.bottom - b.innerHeight * .2, b.innerWidth, b.innerHeight * .16, { font: 'Archivo Black', weight: 400, align: 'left', size: b.innerWidth * .11 }); } },
  { id: 'pack-check', label: 'Check edge', palette: 'acid', draw: (b, role) => { const h = role === 'side' ? b.height * .4 : b.height * .12; b.area('checks', 0, b.height - h, b.width, h, 0, { count: role === 'side' ? 24 : 16 }); if (role !== 'side') wordmark(b, { font: 'Bungee', weight: 400 }, .25); } },
  { id: 'pack-dots', label: 'Dots', palette: 'mint', draw: (b, role) => { b.area('dots', 0, 0, b.width, b.height, 1, { count: 14, size: 40 }); if (role === 'main' || role === 'inside') { const w = b.innerWidth * .74, h = Math.min(b.innerHeight * .24, w * .4); b.area('solid', b.cx - w / 2, b.cy - h / 2, w, h, 0, { corner: 100 }); b.text(b.brand, b.cx - w * .42, b.cy - h * .3, w * .84, h * .6, { font: 'Bungee', weight: 400 }); } } },
  { id: 'pack-emblem', label: 'Emblem', palette: 'oxblood', draw: (b, role) => { const s = Math.min(b.innerWidth, b.innerHeight) * (role === 'side' ? .6 : b.innerWidth > b.innerHeight * 2 ? .96 : .46); if (role === 'back') { b.text(b.brand, b.left, b.bottom - b.innerHeight * .1, b.innerWidth, b.innerHeight * .06, { weight: 500, track: .2 }); return; } b.area('circle', b.cx - s / 2, b.cy - s / 2, s, s); b.text(initial(b), b.cx - s * .36, b.cy - s * .34, s * .72, s * .68, { font: 'Abril Fatface', weight: 400 }); } },
  { id: 'pack-wave', label: 'Wave', palette: 'sky', draw: (b, role) => { b.area('wave', 0, b.height * .58, b.width, b.height * .42, 0, { count: role === 'side' ? 4 : 2, depth: 24 }); if (role !== 'side') b.text(b.brand, b.left, b.top + b.innerHeight * .18, b.innerWidth, b.innerHeight * .2, { font: 'Yellowtail', weight: 400 }); } },
];
export const panelRole = (design: PackagingDesign, panel: PackagingPanel): PackRole => panel.startsWith('interior') ? 'inside' : panel === 'back' ? 'back' : design.category === 'box' ? panel === 'top' || panel === 'front' && !packagingTemplate(design.templateId).panels.includes('top') ? 'main' : 'side' : 'main';
export function packPalette(design: PackagingDesign, suggested?: string): SurfacePalette {
  const template = packagingTemplate(design.templateId), used = Object.values(design.artworkSurfaces ?? {}).flatMap(value => value ? surfaceAreas(value).map(area => hex6(area.shapeFillColor)) : []).filter((hex): hex is string => Boolean(hex)), untouched = !used.length && design.exterior === template.color;
  // Clear film, kraft and black stock are choices of material, so only plain white packs take a design's own colour.
  if (untouched && suggested && !template.transparency && ['#ffffff', '#f4f3ee', '#cbd4d0'].includes(template.color)) return swatch(suggested);
  const known = SURFACE_PALETTES.find(item => item.ground === hex6(design.exterior)), ink = known?.ink ?? readableOn(design.exterior, ['#171717', '#ffffff']), base = suggested ? swatch(suggested).tones : known?.tones ?? [];
  const tones = [...new Set([...used, ...base.filter(tone => contrast(tone, design.exterior) > 1.35), ink, '#8a857a', '#dcd8ce'])].slice(0, 3) as SurfacePalette['tones'];
  return { id: 'current', label: 'Current', ground: design.exterior, ink, tones };
}
const packInk = (colours: SurfacePalette, ground: string, role: PackRole): SurfacePalette => role !== 'inside' ? colours : { ...colours, ground, ink: readableOn(ground, [colours.ink, colours.ground]), tones: [...colours.tones].sort((a, b) => Number(contrast(b, ground) > 1.35) - Number(contrast(a, ground) > 1.35)) as SurfacePalette['tones'] };
/** The clear part of a side. A shipping label leaves a tall strip beside it and a wide band under it; most words want the band. */
function openRegion(design: PackagingDesign, panel: PackagingPanel, beside?: boolean): PrintRect {
  const region = printRegion(design, panel); if (beside || panel !== 'front' || design.category !== 'mailer' || !design.shippingLabel) return region;
  const { width, height } = panelSize(design, panel), label = shippingLabelRect(width, height), y = label.y + label.height + region.x, tall = height - region.x - y;
  return tall < height * .12 ? region : { x: region.x, y, width: width - region.x * 2, height: tall };
}
function drawPack(design: PackagingDesign, panel: PackagingPanel, recipe: PackDesign, brand: string, colours: SurfacePalette, ground: string) {
  const { width, height } = panelSize(design, panel), role = panelRole(design, panel), drawn = board(width, height, openRegion(design, panel, recipe.beside), { brand: brand.trim() || 'YOUR BRAND', size: '', line: '' }, packInk(colours, ground, role));
  recipe.draw(drawn.b, role);
  return drawn;
}
export const mainPanel = (design: PackagingDesign): PackagingPanel => { const panels = packagingTemplate(design.templateId).panels; return panels.find(panel => panelRole(design, panel) === 'main') ?? panels[0]; };
/** A quick picture of a design on the pack's main side. */
export function packDesignPicture(design: PackagingDesign, id: string, brand: string): { value: SurfaceArtwork; ground: string } {
  const recipe = PACK_DESIGNS.find(item => item.id === id)!, colours = packPalette(design, recipe.palette), panel = mainPanel(design), { width, height } = panelSize(design, panel);
  return { ground: colours.ground, value: place(blank(`pack-${id}`, 'packagingPanel', width, height, colours.ground), drawPack(design, panel, recipe, brand, colours, colours.ground), () => true) };
}
/** Lay a ready-made design on the whole pack, or only on the sides given. */
export function applyPackDesign(design: PackagingDesign, id: string, brand: string, panels?: PackagingPanel[]): PackagingDesign {
  const recipe = PACK_DESIGNS.find(item => item.id === id); if (!recipe) return design;
  const colours = packPalette(design, recipe.palette), lining = design.category === 'box' && colours.ground !== design.exterior ? colours.tones.find(tone => contrast(tone, colours.ground) > 1.3) ?? design.interior : design.interior;
  const base = panels ? design : reconcilePackagingSurfaces({ ...design, exterior: colours.ground, interior: lining });
  return editPackPanels({ ...base, brandText: brand }, (value, panel) => place(value, drawPack(base, panel, recipe, brand, colours, packGround(base, panel)), element => element.type === 'image' || Boolean(element.scanCode)), panels);
}
/** The name on the pack: what was typed, or the biggest words already on it. */
export function packBrand(design: PackagingDesign): string {
  const words = Object.values(design.artworkSurfaces ?? {}).flatMap(value => value?.document.elements ?? []).filter(element => element.type === 'text' && !element.hidden).sort((a, b) => (b.fontSize ?? 0) - (a.fontSize ?? 0));
  const typed = design.brandText, name = typed?.trim().toLowerCase();
  // The typed name counts as long as the pack still shows it, whole or as its first letter.
  if (typed !== undefined && (!name || !words.length || words.some(element => { const text = element.content.toLowerCase(); return text.includes(name) || text === name[0]; }))) return typed;
  return words[0]?.content ?? design.elements.find(element => element.kind === 'text')?.content ?? 'YOUR BRAND';
}
/** Change the name wherever it stands on the pack. */
export function writePackBrand(design: PackagingDesign, words: string): PackagingDesign {
  const before = packBrand(design), next = editPackPanels(design, value => {
    let changed = false;
    const elements = value.document.elements.map(element => {
      const old = before.trim(), text = element.content; if (element.type !== 'text') return element;
      const letter = old.length > 1 && text.toLowerCase() === old[0].toLowerCase(), whole = old ? text.toLowerCase() === before.toLowerCase() : !text.trim();
      if (!letter && !whole && (!old || !text.toLowerCase().includes(before.toLowerCase()))) return element;
      changed = true; return refitWords(element, letter ? words.trim()[0]?.toUpperCase() ?? text : whole ? words || ' ' : text.replaceAll(before, words), value.surface);
    });
    return changed ? { ...value, document: { ...value.document, revision: value.document.revision + 1, elements } } : value;
  });
  return reconcilePackagingSurfaces({ ...next, brandText: words });
}
