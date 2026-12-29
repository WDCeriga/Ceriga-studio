import { PRO_PATTERN_DEFINITIONS, PRO_PATTERN_PALETTES, isProPattern } from './patternsPro';

export interface PatternDefinition {
  id: string;
  label: string;
  category: string;
  /** Palette labels; slot zero is the artwork's primary color. */
  colors?: string[];
  thickness?: boolean;
  randomise?: boolean;
  roughness?: boolean;
  variation?: boolean;
  /** Procedural fashion patterns own their geometry and a variable-length palette. */
  fashion?: boolean;
  minColors?: number;
  maxColors?: number;
  noSpacing?: boolean;
  options?: PatternOption[];
  choices?: PatternChoice[];
  /** Pattern Amount label, because amount means repeats, shapes or contour lines per pattern. */
  amountLabel?: string;
  defaultCount?: number;
  /** Built by the textile engine in patternsPro. */
  pro?: boolean;
  /** Replaced by a better pattern: hidden from galleries, but saved designs keep rendering. */
  retired?: boolean;
  /** Gallery tiles show this much of a close-up, so fine cloth still reads. */
  previewScale?: number;
}
export interface PatternOption { key: string; label: string; min: number; max: number; value: number; step?: number; suffix?: string }
export interface PatternChoice { key: string; label: string; value: string; options: { value: string; label: string }[] }

const opt = (key: string, label: string, min: number, max: number, value: number, suffix = '%'): PatternOption =>
  ({ key, label, min, max, value, suffix });
const fashion = (id: string, label: string, extra: Partial<PatternDefinition>): PatternDefinition =>
  ({ id, label, category: 'Fashion & Camo', fashion: true, ...extra });
const shapeSize = opt('shapeSize', 'Shape size', 20, 250, 100);
const irregularity = opt('irregularity', 'Shape irregularity', 0, 100, 55);
const overlap = opt('overlap', 'Shape overlap', 0, 100, 40);
const camoColors = (labels: string[]) => ({ colors: labels, minColors: 2, maxColors: labels.length, randomise: true, noSpacing: true,
  amountLabel: 'Shape count / density', defaultCount: 6 });

const classic = (id: string, label: string): PatternDefinition => ({ id, label, category: 'Classic', thickness: true });
const geometric = (id: string, label: string, thickness = true): PatternDefinition => ({ id, label, category: 'Geometric', thickness });
const texture = (id: string, label: string, category: string, colors?: string[]): PatternDefinition =>
  ({ id, label, category, colors, randomise: true, roughness: true, variation: true });

const BASE_PATTERNS: readonly PatternDefinition[] = [
  classic('stripes', 'Stripes'), classic('stripes-h', 'Horizontal Stripes'), classic('diagonal', 'Diagonal'),
  { ...classic('checks', 'Checks'), thickness: false }, { ...classic('dots', 'Dots'), randomise: true },
  geometric('pinstripes', 'Pinstripes'), geometric('grid', 'Grid'), geometric('diamonds', 'Diamonds'),
  geometric('triangles', 'Triangles'), geometric('honeycomb', 'Honeycomb'), geometric('crosses', 'Crosses'),
  geometric('stars', 'Stars'), geometric('waves', 'Waves'), geometric('chevron', 'Chevron'),
  geometric('spiral', 'Spiral'), geometric('concentric', 'Concentric'), geometric('sunburst', 'Sunburst'),
  geometric('halftone', 'Halftone'),
  fashion('plaid', 'Plaid', { thickness: false, colors: ['Base', 'Primary stripe', 'Secondary stripe', 'Accent stripe'], minColors: 2, maxColors: 8,
    amountLabel: 'Repeat frequency', defaultCount: 6,
    options: [opt('hWidth', 'Horizontal stripe width', 25, 250, 100), opt('vWidth', 'Vertical stripe width', 25, 250, 100),
      opt('hSpacing', 'Horizontal repeat spacing', 40, 250, 100), opt('vSpacing', 'Vertical repeat spacing', 40, 250, 100)] }),
  fashion('gingham', 'Gingham', { colors: ['Base', 'Check colour'], minColors: 2, maxColors: 2, amountLabel: 'Repeat frequency', defaultCount: 6,
    options: [opt('checkSize', 'Check size', 20, 80, 50), opt('hSpacing', 'Horizontal repeat spacing', 40, 250, 100), opt('vSpacing', 'Vertical repeat spacing', 40, 250, 100)] }),
  fashion('windowpane', 'Windowpane', { thickness: true, colors: ['Background', 'Line'], minColors: 2, maxColors: 2, amountLabel: 'Repeat frequency', defaultCount: 6,
    options: [opt('hSpacing', 'Pane height', 40, 300, 100), opt('vSpacing', 'Pane width', 40, 300, 100)] }),
  fashion('camo-woodland', 'Woodland Camo', { ...camoColors(['Colour 1', 'Colour 2', 'Colour 3', 'Colour 4', 'Colour 5']), options: [shapeSize, irregularity, overlap] }),
  fashion('camo-tiger', 'Tiger Stripe', { ...camoColors(['Background', 'Stripe 1', 'Stripe 2', 'Stripe 3', 'Stripe 4']), amountLabel: 'Stripe density',
    options: [opt('stripeLength', 'Stripe length', 30, 300, 120), opt('stripeWidth', 'Stripe width', 20, 300, 100),
      opt('curvature', 'Stripe curvature', 0, 100, 40), opt('direction', 'Stripe direction', -180, 180, 0, '°')] }),
  fashion('camo-desert', 'Desert Camo', { ...camoColors(['Colour 1', 'Colour 2', 'Colour 3', 'Colour 4', 'Colour 5', 'Colour 6']),
    options: [shapeSize, irregularity, overlap, opt('accents', 'Accent markings', 0, 100, 40)] }),
  fashion('camo-urban', 'Urban Camo', { ...camoColors(['Colour 1', 'Colour 2', 'Colour 3', 'Colour 4', 'Colour 5']),
    options: [shapeSize, opt('sharpness', 'Shape sharpness', 0, 100, 50), overlap],
    choices: [{ key: 'style', label: 'Urban style', value: 'organic', options: [{ value: 'organic', label: 'Organic Urban Camo' }, { value: 'angular', label: 'Angular Urban Camo' }] }] }),
  fashion('camo-abstract', 'Abstract Camo', { ...camoColors(['Colour 1', 'Colour 2', 'Colour 3', 'Colour 4', 'Colour 5', 'Colour 6']),
    options: [shapeSize, opt('complexity', 'Shape complexity', 0, 100, 50), opt('stretch', 'Shape stretch', 0, 100, 40),
      opt('curvature', 'Shape curvature', 0, 100, 50), opt('distortion', 'Distortion', 0, 100, 30), overlap] }),
  { id: 'tartan', label: 'Tartan', category: 'Textile & Animal', thickness: true, colors: ['Primary stripe', 'Ground', 'Secondary stripe', 'Fine stripe'] },
  { id: 'houndstooth', label: 'Houndstooth', category: 'Textile & Animal' },
  { id: 'argyle', label: 'Argyle', category: 'Textile & Animal', thickness: true, colors: ['Primary diamond', 'Ground', 'Alternate diamond', 'Stitch'] },
  texture('camo', 'Camouflage', 'Textile & Animal', ['Primary patch', 'Ground', 'Light patch', 'Dark patch']),
  texture('digital-camo', 'Digital Camo', 'Textile & Animal', ['Primary pixel', 'Ground', 'Light pixel', 'Dark pixel']),
  texture('cow', 'Cow', 'Textile & Animal', ['Primary patch', 'Ground']),
  texture('leopard', 'Leopard', 'Textile & Animal', ['Rosette', 'Ground', 'Rosette center']),
  texture('zebra', 'Zebra', 'Textile & Animal', ['Primary stripe', 'Ground']),
  texture('snake', 'Snake', 'Textile & Animal', ['Scale edge', 'Ground', 'Scale center']),
  texture('flames', 'Flames', 'Expressive', ['Outer flame', 'Inner flame']),
  texture('lightning', 'Lightning', 'Expressive'),
  { id: 'barbed-wire', label: 'Barbed Wire', category: 'Expressive', thickness: true },
  { id: 'chain', label: 'Chain', category: 'Expressive', thickness: true },
  texture('tribal', 'Tribal', 'Expressive'),
  texture('graffiti', 'Graffiti', 'Expressive', ['Primary mark', 'Accent', 'Highlight']),
  { id: 'topographic', label: 'Topographic', category: 'Fashion & Camo', fashion: true, thickness: true, randomise: true, noSpacing: true,
    colors: ['Background', 'Line'], minColors: 2, maxColors: 2, amountLabel: 'Contour density', defaultCount: 6,
    options: [opt('terrain', 'Terrain complexity', 0, 100, 45), opt('elevation', 'Elevation variation', 0, 100, 50),
      opt('smoothness', 'Curve smoothness', 0, 100, 70), opt('spacing', 'Contour spacing', 0, 100, 50)],
    choices: [{ key: 'style', label: 'Topographic style', value: 'classic', options: [{ value: 'classic', label: 'Classic Topographic' }, { value: 'abstract', label: 'Abstract Topographic' }] }] },
  texture('organic-blob', 'Organic Blobs', 'Texture'), texture('cracked', 'Cracked', 'Texture'),
  texture('distressed', 'Distressed', 'Texture'), texture('noise', 'Noise', 'Texture'),
  texture('grain', 'Grain', 'Texture'), texture('dither', 'Dither', 'Texture'),
  geometric('pixel-grid', 'Pixel Grid'),
  { id: 'custom', label: 'Custom Pattern', category: 'Custom', randomise: true },
];
/** Out of every picker. Their drawings stay, so designs saved with them open and print exactly as before. */
const RETIRED = new Set(['graffiti', 'tribal', 'camo',
  'stripes', 'stripes-h', 'diagonal', 'checks', 'dots', 'pinstripes', 'grid', 'diamonds', 'triangles', 'honeycomb', 'crosses', 'stars', 'waves', 'chevron', 'spiral', 'concentric', 'sunburst', 'halftone', 'pixel-grid',
  'plaid', 'gingham', 'windowpane', 'tartan', 'houndstooth', 'argyle', 'herringbone', 'paisley', 'bandana', 'ditsy-floral', 'seigaiha',
  'camo-tiger', 'camo-desert', 'camo-abstract', 'cow', 'leopard', 'cheetah', 'giraffe', 'zebra', 'snake', 'flames', 'lightning', 'barbed-wire', 'chain', 'topographic', 'warped-check', 'memphis', 'bauhaus', 'terrazzo',
  'print-damask', 'dye-cloud', 'texture-neps', 'camo-shard', 'graphic-moto', 'fur-leopard', 'fur-zebra', 'fur-tiger', 'camo-woodland', 'camo-urban', 'digital-camo', 'check-gingham', 'noise', 'grain', 'texture-spray', 'dye-mineral',
  'tie-dye-spiral', 'tie-dye-crumple', 'acid-wash', 'bleach-splatter', 'marble', 'organic-blob', 'cracked', 'distressed', 'dither']);
/** Shelf names for the patterns that stay from before. */
const SHELF: Record<string, string> = { 'tartan-builder': 'Checks & weaves', 'camo-woodland': 'Camo', 'camo-urban': 'Camo', 'digital-camo': 'Camo', 'word-repeat': 'Graphic', 'racing-check': 'Graphic', noise: 'Dye & texture', grain: 'Dye & texture' };
const shelved = (item: PatternDefinition): PatternDefinition => ({ ...item, label: SHELF[item.id] ? item.label[0] + item.label.slice(1).toLowerCase() : item.label, category: SHELF[item.id] ?? item.category, ...(RETIRED.has(item.id) ? { retired: true } : {}) });
const SHELF_ORDER = ['Streetwear', 'Stripes', 'Checks & weaves', 'Knit', 'Animal', 'Camo', 'Floral', 'Ornament', 'Graphic', 'Dye & texture'];
const shelfRank = (item: PatternDefinition) => item.retired ? 99 : (SHELF_ORDER.indexOf(item.category) + 1 || 50);
export const PATTERN_CATALOG: readonly PatternDefinition[] = [
  ...[...PRO_PATTERN_DEFINITIONS, ...BASE_PATTERNS.filter(item => item.id !== 'custom' && !isProPattern(item.id))].map(shelved).sort((a, b) => shelfRank(a) - shelfRank(b)),
  ...BASE_PATTERNS.filter(item => item.id === 'custom'),
];

const definitions = new Map(PATTERN_CATALOG.map(definition => [definition.id, definition]));
export const patternDefinition = (id: string): PatternDefinition | undefined => definitions.get(id);

const palettes: Record<string, string[]> = {
  plaid: ['#243A32', '#793B42', '#D8CFB7', '#B49B62', '#2B4C7E', '#6B3FA0', '#2E8B57', '#D66B2D'],
  gingham: ['#EEECE4', '#49647B'],
  windowpane: ['#F2EFE8', '#2B3A55'],
  'camo-woodland': ['#85815A', '#4B5835', '#70563D', '#24291F', '#B1A17C'],
  'camo-tiger': ['#8A8250', '#2D2A1B', '#4E5B2B', '#6E3F22', '#171510'],
  'camo-desert': ['#C8B58D', '#A58D68', '#DDD0AE', '#6E604C', '#817057', '#E7DCC4'],
  'camo-urban': ['#2B2D30', '#8A8D91', '#E4E5E7', '#505357', '#121314'],
  'camo-abstract': ['#101010', '#F2F2F2', '#FF4D2E', '#2E6BFF', '#C6F24E', '#B388FF'],
  topographic: ['#1B1B1D', '#D9D4C2'],
  tartan: ['#743B43', '#263C35', '#354453', '#C8B78B'],
  argyle: ['#D85C65', '#EFE4CE', '#31465B', '#FFFFFF'],
  camo: ['#617049', '#A9A17B', '#8A8D57', '#343D30'],
  cow: ['#252525', '#F8F4E9'], leopard: ['#302119', '#D9B16E', '#AB703C'],
  graffiti: ['#EE438B', '#38C5DA', '#F6D456'],
  ...PRO_PATTERN_PALETTES,
};

/** Returns a fresh array so UI palette edits never mutate catalog defaults. */
export function patternDefaultColors(id: string): string[] {
  return [...(palettes[id] ?? ['#FFFFFF'])];
}
