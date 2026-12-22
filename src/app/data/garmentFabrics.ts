import { FABRIC_CONSTRUCTIONS } from './fabricConstructions';
import {lighterInteriorColour} from './interiorColour';
import { getGarmentSvgConfig, garmentLayerLabel, type GarmentSvgGarmentType, type ResolvedGarmentLayer } from './garmentSvgCatalog';

export type FabricTextureType = 'jersey' | 'interlock' | 'terry' | 'loopback' | 'fleece' | 'brushed-fleece' | 'rib-1x1' | 'rib-2x2' | 'rib-wide' | 'waffle' | 'pique' | 'twill' | 'denim' | 'taslan' | 'mesh'
  | 'heavy-jersey' | 'slub-jersey' | 'marl-jersey' | 'reverse-terry' | 'polar-fleece' | 'sherpa-fleece' | 'velour' | 'rib-variegated' | 'rib-fisherman' | 'rib-ottoman' | 'chunky-knit' | 'purl-knit' | 'moss-stitch' | 'basket-knit' | 'cable-knit' | 'honeycomb-knit' | 'pointelle' | 'boucle' | 'quilted-jersey' | 'washed-denim' | 'canvas' | 'poplin' | 'oxford' | 'linen' | 'herringbone-wool' | 'wool-tweed' | 'wool-melton' | 'flannel' | 'corduroy-fine' | 'corduroy-wide' | 'seersucker' | 'crinkle-gauze' | 'satin' | 'football-mesh' | 'ripstop-nylon' | 'crinkle-nylon' | 'faux-suede' | 'faux-leather';
/** A brand's edits to how a fabric looks; applies wherever that fabric is used on the garment. */
export type FabricFinish = 'standard' | 'brushed' | 'peached' | 'mercerised';
export interface FabricLook {
  /** Texture size multiplier: 1 = the fabric's standard size. */
  scale?: number;
  /** Texture depth multiplier: 1 = standard, 0 = flat. */
  depth?: number;
  /** Direction of the knit or weave, degrees. */
  angle?: number;
  finish?: FabricFinish;
  /** Rib fabrics only: distance between ribs on the garment canvas, set per part (see ribWidth.ts). */
  ribPitch?: number;
}
export const FABRIC_FINISHES: { id: FabricFinish; label: string; note: string }[] = [
  { id: 'standard', label: 'Standard', note: 'As knitted or woven' },
  { id: 'brushed', label: 'Brushed', note: 'Raised soft fibres, texture softened' },
  { id: 'peached', label: 'Peached', note: 'Sanded, suede-like hand' },
  { id: 'mercerised', label: 'Mercerised', note: 'Smooth with a soft lustre' },
];
const isDefaultLook = (look?: FabricLook) => !look || (look.scale ?? 1) === 1 && (look.depth ?? 1) === 1 && !look.angle && !look.ribPitch && (look.finish ?? 'standard') === 'standard';
export const fabricLookEdited = (look?: FabricLook) => !isDefaultLook(look);

export interface GarmentFabric {
  /** Set when the brand edited this fabric's look (never on library entries). */
  look?: FabricLook;
  id: string;
  name: string;
  category: string;
  composition: string;
  gsm: number;
  textureType: FabricTextureType;
  /** Legacy specification scale; actual map repeats live in fabricMaterial(). */
  scale: number;
  roughness: number;
  drape: string;
  thickness: string;
  stretch: string;
  sheen: number;
  structure: string;
  interiorTexture?: 'loops' | 'brushed' | 'purl' | 'reverse-twill';
}

/** Representative specifications, not claims about a supplier's actual fabric. */
export const FABRIC_LIBRARY: GarmentFabric[] = [
  { id: 'single-jersey', name: 'Single jersey', category: 'Jersey', composition: '100% cotton', gsm: 180, textureType: 'jersey', scale: 14, roughness: .35, drape: 'Fluid', thickness: 'Light', stretch: 'Moderate crosswise', sheen: .08, structure: 'Single-knit V stitches', interiorTexture: 'purl' },
  { id: 'interlock-jersey', name: 'Interlock jersey', category: 'Jersey', composition: '100% cotton', gsm: 220, textureType: 'interlock', scale: 12, roughness: .2, drape: 'Soft, stable', thickness: 'Medium', stretch: 'Moderate crosswise', sheen: .12, structure: 'Dense double knit' },
  { id: 'french-terry', name: 'French terry', category: 'Sweatshirt', composition: '100% cotton', gsm: 320, textureType: 'terry', scale: 16, roughness: .42, drape: 'Relaxed', thickness: 'Medium', stretch: 'Low to moderate', sheen: .05, structure: 'Smooth knit face; looped reverse', interiorTexture: 'loops' },
  { id: 'loopback-jersey', name: 'Loopback jersey', category: 'Sweatshirt', composition: '95% cotton / 5% elastane', gsm: 260, textureType: 'loopback', scale: 14, roughness: .3, drape: 'Fluid', thickness: 'Medium', stretch: 'Four-way', sheen: .07, structure: 'Fine jersey face; small reverse loops', interiorTexture: 'loops' },
  { id: 'heavyweight-fleece', name: 'Heavyweight fleece', category: 'Sweatshirt', composition: '80% cotton / 20% polyester', gsm: 450, textureType: 'fleece', scale: 16, roughness: .65, drape: 'Structured', thickness: 'Heavy', stretch: 'Low crosswise', sheen: .03, structure: 'Dense sweatshirt face; lofted reverse', interiorTexture: 'brushed' },
  { id: 'brushed-fleece', name: 'Brushed fleece', category: 'Sweatshirt', composition: '80% cotton / 20% polyester', gsm: 340, textureType: 'brushed-fleece', scale: 14, roughness: .8, drape: 'Soft', thickness: 'Heavy', stretch: 'Moderate crosswise', sheen: .02, structure: 'Soft knit face; brushed reverse', interiorTexture: 'brushed' },
  { id: 'rib-1x1', name: 'Rib 1×1', category: 'Rib', composition: '95% cotton / 5% elastane', gsm: 240, textureType: 'rib-1x1', scale: 18, roughness: .4, drape: 'Elastic', thickness: 'Medium', stretch: 'High crosswise', sheen: .08, structure: 'Alternating single knit and purl columns' },
  { id: 'rib-2x2', name: 'Rib 2×2', category: 'Rib', composition: '95% cotton / 5% elastane', gsm: 320, textureType: 'rib-2x2', scale: 26, roughness: .45, drape: 'Elastic, substantial', thickness: 'Heavy', stretch: 'High crosswise', sheen: .07, structure: 'Paired knit and purl columns' },
  { id: 'rib-wide', name: 'Wide rib', category: 'Rib', composition: '100% cotton', gsm: 400, textureType: 'rib-wide', scale: 34, roughness: .6, drape: 'Substantial, sweater-like', thickness: 'Heavy', stretch: 'High crosswise', sheen: .04, structure: 'Broad raised ribs with narrow recessed channels' },
  { id: 'waffle', name: 'Waffle knit', category: 'Textured knit', composition: '100% cotton', gsm: 260, textureType: 'waffle', scale: 24, roughness: .7, drape: 'Soft, dimensional', thickness: 'Medium', stretch: 'Moderate crosswise', sheen: .03, structure: 'Recessed cellular knit' },
  { id: 'pique', name: 'Piqué', category: 'Textured knit', composition: '100% cotton', gsm: 220, textureType: 'pique', scale: 18, roughness: .55, drape: 'Stable', thickness: 'Medium', stretch: 'Low crosswise', sheen: .06, structure: 'Fine raised tuck-knit cells' },
  { id: 'cotton-twill', name: 'Cotton twill', category: 'Woven', composition: '100% cotton', gsm: 280, textureType: 'twill', scale: 14, roughness: .4, drape: 'Structured', thickness: 'Medium', stretch: 'Minimal', sheen: .12, structure: 'Fine diagonal woven ribs' },
  { id: 'denim-twill', name: 'Denim twill', category: 'Woven', composition: '100% cotton', gsm: 400, textureType: 'denim', scale: 18, roughness: .65, drape: 'Firm', thickness: 'Heavy', stretch: 'Minimal', sheen: .06, structure: 'Pronounced warp-faced diagonal twill', interiorTexture: 'reverse-twill' },
  { id: 'nylon-taslan', name: 'Nylon taslan', category: 'Technical', composition: '100% nylon', gsm: 140, textureType: 'taslan', scale: 20, roughness: .3, drape: 'Crisp, light', thickness: 'Light', stretch: 'Minimal', sheen: .3, structure: 'Air-textured plain weave' },
  { id: 'mesh', name: 'Mesh', category: 'Technical', composition: '100% polyester', gsm: 150, textureType: 'mesh', scale: 24, roughness: .45, drape: 'Fluid', thickness: 'Light', stretch: 'Moderate', sheen: .15, structure: 'Open-knit cells (visual shading only)' },
  { id: 'heavy-jersey', name: 'Heavyweight jersey', category: 'Jersey', composition: '100% cotton', gsm: 280, textureType: 'heavy-jersey', scale: 16, roughness: .45, drape: 'Boxy, structured', thickness: 'Heavy', stretch: 'Low crosswise', sheen: .05, structure: 'Thick single-knit V stitches', interiorTexture: 'purl' },
  { id: 'slub-jersey', name: 'Slub jersey', category: 'Jersey', composition: '100% cotton', gsm: 170, textureType: 'slub-jersey', scale: 16, roughness: .5, drape: 'Fluid', thickness: 'Light', stretch: 'Moderate crosswise', sheen: .06, structure: 'Single knit with thick and thin yarn', interiorTexture: 'purl' },
  { id: 'marl-jersey', name: 'Marl jersey', category: 'Jersey', composition: '60% cotton / 40% polyester', gsm: 200, textureType: 'marl-jersey', scale: 16, roughness: .4, drape: 'Soft', thickness: 'Light', stretch: 'Moderate crosswise', sheen: .06, structure: 'Single knit from mixed light and dark fibres', interiorTexture: 'purl' },
  { id: 'reverse-terry', name: 'Reverse loop terry', category: 'Sweatshirt', composition: '100% cotton', gsm: 360, textureType: 'reverse-terry', scale: 16, roughness: .75, drape: 'Relaxed', thickness: 'Heavy', stretch: 'Low to moderate', sheen: .03, structure: 'Loop side of terry worn outside' },
  { id: 'polar-fleece', name: 'Polar fleece', category: 'Sweatshirt', composition: '100% polyester', gsm: 280, textureType: 'polar-fleece', scale: 16, roughness: .9, drape: 'Soft, warm', thickness: 'Heavy', stretch: 'Moderate crosswise', sheen: .02, structure: 'Pilled pile on both sides' },
  { id: 'sherpa-fleece', name: 'Sherpa', category: 'Sweatshirt', composition: '100% polyester', gsm: 340, textureType: 'sherpa-fleece', scale: 16, roughness: .95, drape: 'Bulky, soft', thickness: 'Heavy', stretch: 'Moderate crosswise', sheen: .02, structure: 'Curled lambswool-style pile' },
  { id: 'velour', name: 'Cotton velour', category: 'Sweatshirt', composition: '80% cotton / 20% polyester', gsm: 280, textureType: 'velour', scale: 16, roughness: .5, drape: 'Fluid, soft', thickness: 'Medium', stretch: 'Moderate crosswise', sheen: .28, structure: 'Short sheared pile on a knit base' },
  { id: 'rib-variegated', name: 'Broken rib 5×2', category: 'Rib', composition: '95% cotton / 5% elastane', gsm: 300, textureType: 'rib-variegated', scale: 16, roughness: .45, drape: 'Elastic, substantial', thickness: 'Heavy', stretch: 'High crosswise', sheen: .07, structure: 'Five knit columns, then two recessed' },
  { id: 'rib-fisherman', name: 'Fisherman rib', category: 'Rib', composition: '100% cotton', gsm: 420, textureType: 'rib-fisherman', scale: 16, roughness: .7, drape: 'Heavy, sweater-like', thickness: 'Heavy', stretch: 'High crosswise', sheen: .04, structure: 'Tucked rib with tall, rounded stitches' },
  { id: 'rib-ottoman', name: 'Ottoman rib', category: 'Rib', composition: '100% cotton', gsm: 360, textureType: 'rib-ottoman', scale: 16, roughness: .5, drape: 'Structured', thickness: 'Heavy', stretch: 'Low crosswise', sheen: .08, structure: 'Raised horizontal ribs' },
  { id: 'chunky-knit', name: 'Chunky knit', category: 'Textured knit', composition: '100% wool', gsm: 480, textureType: 'chunky-knit', scale: 16, roughness: .8, drape: 'Bulky, soft', thickness: 'Heavy', stretch: 'Moderate crosswise', sheen: .04, structure: 'Large V stitches in thick yarn' },
  { id: 'purl-knit', name: 'Purl knit', category: 'Textured knit', composition: '100% wool', gsm: 440, textureType: 'purl-knit', scale: 16, roughness: .85, drape: 'Bulky, soft', thickness: 'Heavy', stretch: 'Moderate crosswise', sheen: .03, structure: 'Reverse side of a heavy knit, worn outside' },
  { id: 'moss-stitch', name: 'Moss stitch', category: 'Textured knit', composition: '100% cotton', gsm: 380, textureType: 'moss-stitch', scale: 16, roughness: .8, drape: 'Substantial', thickness: 'Heavy', stretch: 'Moderate crosswise', sheen: .03, structure: 'Alternating knit and purl bumps' },
  { id: 'basket-knit', name: 'Basket knit', category: 'Textured knit', composition: '100% cotton', gsm: 400, textureType: 'basket-knit', scale: 16, roughness: .8, drape: 'Substantial', thickness: 'Heavy', stretch: 'Moderate crosswise', sheen: .03, structure: 'Blocks of knit and purl' },
  { id: 'cable-knit', name: 'Cable knit', category: 'Textured knit', composition: '100% wool', gsm: 520, textureType: 'cable-knit', scale: 16, roughness: .8, drape: 'Heavy, sculpted', thickness: 'Heavy', stretch: 'Moderate crosswise', sheen: .04, structure: 'Crossed rope cables on a purl ground' },
  { id: 'honeycomb-knit', name: 'Honeycomb knit', category: 'Textured knit', composition: '100% cotton', gsm: 420, textureType: 'honeycomb-knit', scale: 16, roughness: .8, drape: 'Substantial', thickness: 'Heavy', stretch: 'Moderate crosswise', sheen: .03, structure: 'Raised ridges around deep cells' },
  { id: 'pointelle', name: 'Pointelle', category: 'Textured knit', composition: '95% cotton / 5% elastane', gsm: 190, textureType: 'pointelle', scale: 16, roughness: .4, drape: 'Fluid', thickness: 'Light', stretch: 'Four-way', sheen: .08, structure: 'Fine jersey with eyelets set in zigzags' },
  { id: 'boucle', name: 'Bouclé', category: 'Textured knit', composition: '70% wool / 30% polyester', gsm: 400, textureType: 'boucle', scale: 16, roughness: .95, drape: 'Bulky, soft', thickness: 'Heavy', stretch: 'Low crosswise', sheen: .02, structure: 'Looped, curled yarn' },
  { id: 'quilted-jersey', name: 'Quilted jersey', category: 'Textured knit', composition: '100% cotton / polyester fill', gsm: 360, textureType: 'quilted-jersey', scale: 16, roughness: .5, drape: 'Padded', thickness: 'Heavy', stretch: 'Low crosswise', sheen: .07, structure: 'Two jersey layers stitched in diamonds' },
  { id: 'washed-denim', name: 'Washed denim', category: 'Woven', composition: '100% cotton', gsm: 380, textureType: 'washed-denim', scale: 16, roughness: .75, drape: 'Broken-in', thickness: 'Heavy', stretch: 'Minimal', sheen: .05, structure: 'Slubby 3/1 twill, faded yarn', interiorTexture: 'reverse-twill' },
  { id: 'canvas', name: 'Cotton canvas', category: 'Woven', composition: '100% cotton', gsm: 400, textureType: 'canvas', scale: 16, roughness: .7, drape: 'Firm', thickness: 'Heavy', stretch: 'Minimal', sheen: .04, structure: 'Heavy plain weave' },
  { id: 'poplin', name: 'Cotton poplin', category: 'Woven', composition: '100% cotton', gsm: 120, textureType: 'poplin', scale: 16, roughness: .25, drape: 'Crisp', thickness: 'Light', stretch: 'Minimal', sheen: .1, structure: 'Dense plain weave with a fine cross rib' },
  { id: 'oxford', name: 'Oxford cloth', category: 'Woven', composition: '100% cotton', gsm: 150, textureType: 'oxford', scale: 16, roughness: .45, drape: 'Soft, stable', thickness: 'Light', stretch: 'Minimal', sheen: .06, structure: 'Two fine yarns woven over one thick' },
  { id: 'linen', name: 'Linen', category: 'Woven', composition: '100% linen', gsm: 190, textureType: 'linen', scale: 16, roughness: .7, drape: 'Relaxed, crisp', thickness: 'Light', stretch: 'Minimal', sheen: .06, structure: 'Plain weave with uneven yarn' },
  { id: 'herringbone-wool', name: 'Herringbone wool', category: 'Woven', composition: '80% wool / 20% polyamide', gsm: 420, textureType: 'herringbone-wool', scale: 16, roughness: .8, drape: 'Structured, warm', thickness: 'Heavy', stretch: 'Minimal', sheen: .04, structure: 'Twill that reverses into a zigzag' },
  { id: 'wool-tweed', name: 'Wool tweed', category: 'Woven', composition: '100% wool', gsm: 460, textureType: 'wool-tweed', scale: 16, roughness: .9, drape: 'Structured, warm', thickness: 'Heavy', stretch: 'Minimal', sheen: .03, structure: 'Thick 2/2 twill with coloured flecks' },
  { id: 'wool-melton', name: 'Wool melton', category: 'Woven', composition: '80% wool / 20% polyamide', gsm: 560, textureType: 'wool-melton', scale: 16, roughness: .9, drape: 'Dense, structured', thickness: 'Heavy', stretch: 'Minimal', sheen: .02, structure: 'Felted surface hiding the weave' },
  { id: 'flannel', name: 'Brushed flannel', category: 'Woven', composition: '100% cotton', gsm: 200, textureType: 'flannel', scale: 16, roughness: .75, drape: 'Soft', thickness: 'Medium', stretch: 'Minimal', sheen: .03, structure: 'Twill brushed on the face' },
  { id: 'corduroy-fine', name: 'Fine corduroy', category: 'Woven', composition: '98% cotton / 2% elastane', gsm: 260, textureType: 'corduroy-fine', scale: 16, roughness: .7, drape: 'Soft, stable', thickness: 'Medium', stretch: 'Minimal', sheen: .1, structure: 'Narrow velvet ribs' },
  { id: 'corduroy-wide', name: 'Wide corduroy', category: 'Woven', composition: '100% cotton', gsm: 380, textureType: 'corduroy-wide', scale: 16, roughness: .8, drape: 'Substantial', thickness: 'Heavy', stretch: 'Minimal', sheen: .12, structure: 'Broad velvet ribs' },
  { id: 'seersucker', name: 'Seersucker', category: 'Woven', composition: '100% cotton', gsm: 130, textureType: 'seersucker', scale: 16, roughness: .6, drape: 'Crisp, airy', thickness: 'Light', stretch: 'Minimal', sheen: .06, structure: 'Flat and puckered stripes side by side' },
  { id: 'crinkle-gauze', name: 'Crinkle gauze', category: 'Woven', composition: '100% cotton', gsm: 140, textureType: 'crinkle-gauze', scale: 16, roughness: .7, drape: 'Floaty', thickness: 'Light', stretch: 'Moderate', sheen: .04, structure: 'Loose plain weave, crinkled lengthwise' },
  { id: 'satin', name: 'Satin', category: 'Woven', composition: '100% polyester', gsm: 130, textureType: 'satin', scale: 16, roughness: .1, drape: 'Fluid', thickness: 'Light', stretch: 'Minimal', sheen: .75, structure: 'Long warp floats, five-end weave' },
  { id: 'football-mesh', name: 'Football mesh', category: 'Technical', composition: '100% polyester', gsm: 170, textureType: 'football-mesh', scale: 16, roughness: .45, drape: 'Fluid', thickness: 'Light', stretch: 'Moderate', sheen: .2, structure: 'Round open holes in a firm knit' },
  { id: 'ripstop-nylon', name: 'Ripstop nylon', category: 'Technical', composition: '100% nylon', gsm: 95, textureType: 'ripstop-nylon', scale: 16, roughness: .25, drape: 'Crisp, light', thickness: 'Light', stretch: 'Minimal', sheen: .35, structure: 'Plain weave with a stronger yarn grid' },
  { id: 'crinkle-nylon', name: 'Crinkle nylon', category: 'Technical', composition: '100% nylon', gsm: 90, textureType: 'crinkle-nylon', scale: 16, roughness: .3, drape: 'Papery, light', thickness: 'Light', stretch: 'Minimal', sheen: .45, structure: 'Fine weave with permanent creases' },
  { id: 'faux-suede', name: 'Faux suede', category: 'Technical', composition: '90% polyester / 10% elastane', gsm: 260, textureType: 'faux-suede', scale: 16, roughness: .85, drape: 'Soft', thickness: 'Medium', stretch: 'Low crosswise', sheen: .06, structure: 'Micro-sanded nap' },
  { id: 'faux-leather', name: 'Faux leather', category: 'Technical', composition: '55% polyester / 45% polyurethane', gsm: 320, textureType: 'faux-leather', scale: 16, roughness: .3, drape: 'Firm, smooth', thickness: 'Medium', stretch: 'Low crosswise', sheen: .5, structure: 'Pebbled grain on a coated face' },
];

/** Picker order: each family together, everyday cloths first. */
export const FABRIC_CATEGORIES = ['Jersey', 'Sweatshirt', 'Rib', 'Textured knit', 'Woven', 'Technical'];
export const FABRIC_GALLERY: GarmentFabric[] = [...FABRIC_LIBRARY].sort((a, b) => FABRIC_CATEGORIES.indexOf(a.category) - FABRIC_CATEGORIES.indexOf(b.category));

export type FabricSurface = 'face' | 'reverse' | 'lining';
export type FabricCategory = 'body' | 'sleeves' | 'neck' | 'hood' | 'cuffs' | 'waistband' | 'hem' | 'pockets' | 'panels' | 'lining';
export interface InteriorMaterialState {
  matchExteriorFabric: boolean;
  matchExteriorColour: boolean;
  /** Set only by an explicit inside-colour edit, never by enabling a separate fabric. */
  colourWasEdited?: boolean;
  fabricId?: string;
  colour?: string;
}
export interface FabricAssignments {
  assignments: Record<string, string>;
  unlinkedGroups: string[];
  garmentDefault?: string;
  categoryDefaults?: Partial<Record<FabricCategory, string>>;
  interior?: InteriorMaterialState;
  /** Fabric look edits by fabric id. */
  looks?: Record<string, FabricLook>;
  /** Rib width by part id: distance between ribs on the garment canvas. */
  ribWidths?: Record<string, number>;
}
export interface FabricPart {
  id: string; label: string; role: string; group?: string; interior?: boolean;
  parentId?: string; defaultFromId?: string;
  /** Inherit only after this part's own assignment and category default. */
  fallbackFromId?: string;
  materialCategory?: FabricCategory;
  surface?: FabricSurface;
  exteriorPartId?: string;
  hoodieColour?: 'hood-shell' | 'hood-inside';
}
export interface FabricTarget { id: string; label: string; partIds: string[]; group?: string }

const fabricById = new Map(FABRIC_LIBRARY.map(fabric => [fabric.id, fabric]));
const words = (value: string) => value.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[^a-z0-9]+/gi, ' ').toLowerCase();

function partRole(layer: ResolvedGarmentLayer, id: string): string {
  const name = words(`${id} ${layer.category} ${layer.displayName}`);
  if (/\b(lining|interior|inner|backing)\b/.test(name)) return 'interior';
  if (/\b(cuff|cuffs)\b|sleeve hem|underlayer hem/.test(name)) return 'cuff';
  if (/waistband|waist band/.test(name)) return 'waistband';
  if (/\bhood\b/.test(name)) return 'hood';
  if (/\b(sleeve|sleeves)\b/.test(name)) return 'sleeve';
  if (/\b(neck|neckband|neckline|collar|binding)\b/.test(name)) return 'neck';
  if (/\bpocket/.test(name)) return 'pocket';
  if (/\bhem\b/.test(name)) return 'hem';
  if (/\b(body|base|bodice)\b/.test(name)) return 'body';
  return layer.category || 'panel';
}

/** Uses resolved source identities, never asset filenames, fit names or a fixed tee part list. */
export function fabricPartsFromLayers(layers: ResolvedGarmentLayer[], garmentType: string): FabricPart[] {
  const config = getGarmentSvgConfig(garmentType as GarmentSvgGarmentType);
  const result: FabricPart[] = [];
  for (const layer of layers) {
    if (layer.fabricRegion) {
      if (!result.some(part => part.id === layer.id)) result.push({
        id: layer.id, label: layer.displayName,
        ...(garmentType === 'tshirt' && layer.id === 'neck' ? { fallbackFromId: 'base' } : {}),
        ...layer.fabricRegion,
      });
      // Panels inside an uploaded part are pieces of their own.
      const owner = result.find(part => part.id === layer.id)!;
      for (const [index, panel] of (layer.colourPanels ?? []).entries()) {
        if (!result.some(part => part.id === panel.id)) result.push({ id: panel.id, label: panel.name ?? `${owner.label} panel ${index + 2}`,
          role: owner.role, parentId: layer.id, interior: owner.interior, materialCategory: owner.materialCategory });
      }
      continue;
    }
    const name = words(`${layer.id} ${layer.category}`);
    if (layer.kind !== 'solid' || layer.washable === false && partRole(layer, layer.id) !== 'interior' || /\b(outline|stitching|stitch|fading|zip|zips|zipper|button|rivet|hardware|label|decoration|print|drawstring|drawstrings)\b/.test(name) || layer.id === 'fabric') continue;
    const ids = config?.splitSleeves && layer.id === 'sleeves' ? ['sleeveLeft', 'sleeveRight']
      : config?.splitSleeveHems && layer.id === 'sleeveHem' ? ['sleeveHemLeft', 'sleeveHemRight'] : [layer.id];
    for (const id of ids) {
      const role = partRole(layer, id);
      const knownLabel = config ? garmentLayerLabel(id, garmentType as GarmentSvgGarmentType) : id;
      const underlayer = /underlayer/i.test(id);
      const group = role === 'sleeve' ? underlayer ? 'underlayer-sleeves' : 'sleeves'
        : role === 'cuff' ? underlayer ? 'underlayer-cuffs' : 'cuffs' : undefined;
      const label = knownLabel === id ? layer.displayName : knownLabel;
      const materialCategory = role === 'cuff' && /sleeve hem|underlayer hem/.test(words(id)) && !/\brib/.test(words(layer.displayName)) ? 'sleeves' as const : undefined;
      if (!result.some(part => part.id === id)) result.push({ id, label, role, group, interior: role === 'interior', materialCategory,
        ...(garmentType === 'tshirt' && id === 'neck' ? { fallbackFromId: 'base' } : {}),
        ...(id === 'innerBackNeck' ? { exteriorPartId: 'base', materialCategory: 'body' as const } : {}),
      });
      for (const [index, panel] of (layer.colourPanels ?? []).entries()) {
        if (panel.parentPartId && panel.parentPartId !== id) continue;
        if (!result.some(part => part.id === panel.id)) result.push({ id: panel.id, label: panel.name ?? `${label} panel ${index + 1}`,
          role: panel.materialCategory ? 'panel' : role, parentId: panel.parentPartId ?? id, interior: role === 'interior',
          materialCategory: panel.materialCategory ?? materialCategory });
      }
    }
  }
  // Only infer other pairs when both explicit sides share the same source identity stem.
  const pairs = new Map<string, { part: FabricPart; side: string }[]>();
  const semanticIds = new Set(layers.filter(layer => layer.fabricRegion).map(layer => layer.id));
  for (const part of result) {
    if (part.group || part.parentId || semanticIds.has(part.id)) continue;
    const identity = words(part.id), side = identity.match(/\b(left|right)\b/)?.[1];
    if (!side) continue;
    const stem = identity.replace(/\b(left|right)\b/g, '').trim().replace(/\s+/g, '-');
    const key = `${part.role}:${stem}`;
    pairs.set(key, [...(pairs.get(key) ?? []), { part, side }]);
  }
  for (const [key, pair] of pairs) {
    if (pair.length === 2 && pair[0].side !== pair[1].side) for (const { part } of pair) part.group = `pair:${key}`;
  }
  for (const part of result) {
    part.surface = partSurface(part);
    if (part.surface !== 'face') part.interior = true;
    if (part.surface !== 'reverse' || part.exteriorPartId) continue;
    const name = words(`${part.id} ${part.label}`);
    const category = /\bhood\b/.test(name) ? 'hood' : /\b(neck|collar)\b/.test(name) ? 'neck' : 'body';
    const candidates = result.filter(candidate => candidate.id !== part.id && partSurface(candidate) === 'face' && !candidate.parentId && fabricCategoryForPart(candidate) === category);
    if (candidates.length === 1) part.exteriorPartId = candidates[0].id;
  }
  return result;
}

/** A short name for a linked group: "fabric:front-fabric-hood-fabric" reads as "Hood". */
const groupLabel = (group: string) => {
  const raw = (group.startsWith('pair:') ? group.split(':').slice(2).join(' ') || group.split(':')[1] : group.replace(/^(fabric|colour|color):/, ''))
    .replace(/[-_:]+/g, ' ').trim();
  const words = raw.split(/\s+/).filter((word, index, all) => !(index === 0 && /^(front|back)$/i.test(word) && all.length > 1));
  const short = words.filter(word => !/^fabrics?$/i.test(word)).join(' ') || words.join(' ');
  return short.replace(/^./, letter => letter.toUpperCase());
};
const copyState = (current?: FabricAssignments): FabricAssignments => ({
  ...current, assignments: { ...current?.assignments }, unlinkedGroups: [...(current?.unlinkedGroups ?? [])],
  ...(current?.categoryDefaults ? { categoryDefaults: { ...current.categoryDefaults } } : {}),
  ...(current?.interior ? { interior: { ...current.interior } } : {}),
  ...(current?.looks ? { looks: { ...current.looks } } : {}),
  ...(current?.ribWidths ? { ribWidths: { ...current.ribWidths } } : {}),
});
const members = (parts: FabricPart[], group: string) => parts.filter(part => part.group === group).sort((a, b) => a.id.localeCompare(b.id));

/** Group rows and individual rows remain available in both linked and unlinked modes. */
export function fabricTargets(parts: FabricPart[], _state?: FabricAssignments): FabricTarget[] {
  const groups = [...new Set(parts.map(part => part.group).filter((group): group is string => !!group))];
  return [
    ...groups.filter(group => members(parts, group).length > 1).map(group => ({ id: `group:${group}`, label: groupLabel(group), partIds: members(parts, group).map(part => part.id), group })),
    ...parts.map(part => ({ id: part.id, label: part.label, partIds: [part.id], group: part.group })),
  ];
}

export function assignFabric(current: FabricAssignments | undefined, parts: FabricPart[], targetId: string, fabricId: string, scope: 'linked' | 'part' = 'linked'): FabricAssignments {
  const next = copyState(current);
  if (!fabricById.has(fabricId)) return next;
  const target = fabricTargets(parts).find(candidate => candidate.id === targetId);
  if (!target) return next;
  if (scope === 'part' && target.group && !next.unlinkedGroups.includes(target.group)) next.unlinkedGroups.push(target.group);
  const linked = target.group && !next.unlinkedGroups.includes(target.group);
  const ids = linked ? members(parts, target.group!).map(part => part.id) : target.partIds;
  for (const part of parts) if (ids.includes(part.id) || scope === 'linked' && part.parentId && ids.includes(part.parentId)) next.assignments[part.id] = fabricId;
  return next;
}

/** Clear the selected construction and its child panels without changing defaults or group links. */
export function resetPartFabric(current: FabricAssignments | undefined, parts: FabricPart[], targetId: string): FabricAssignments {
  const next = copyState(current);
  const target = fabricTargets(parts).find(candidate => candidate.id === targetId);
  if (!target) return next;
  const linked = target.group && !next.unlinkedGroups.includes(target.group);
  const ids = new Set(linked ? members(parts, target.group!).map(part => part.id) : target.partIds);
  let previousSize: number;
  do {
    previousSize = ids.size;
    for (const part of parts) if (part.parentId && ids.has(part.parentId)) ids.add(part.id);
  } while (ids.size !== previousSize);
  for (const id of ids) delete next.assignments[id];
  return next;
}

/** Relinking chooses the lexicographically first assigned member, independent of layer paint order. */
export function setFabricGroupLinked(current: FabricAssignments | undefined, parts: FabricPart[], group: string, linked: boolean): FabricAssignments {
  const next = copyState(current), grouped = members(parts, group);
  if (!grouped.length) return next;
  next.unlinkedGroups = next.unlinkedGroups.filter(candidate => candidate !== group);
  if (!linked) next.unlinkedGroups.push(group);
  else {
    const fabricId = grouped.map(part => next.assignments[part.id]).find(id => fabricById.has(id));
    if (fabricId) {
      const ids = grouped.map(part => part.id);
      for (const part of parts) if (ids.includes(part.id) || part.parentId && ids.includes(part.parentId)) next.assignments[part.id] = fabricId;
    }
  }
  return next;
}

export const FABRIC_PRESETS = [
  { id: 'hoodie-default', name: 'Hoodie default' },
  { id: 'tshirt-default', name: 'T-shirt default' },
  { id: 'heavy-sweatshirt', name: 'Heavy sweatshirt' },
  { id: 'jersey-mesh', name: 'Jersey body · mesh sleeves · rib neck' },
  { id: 'terry-fleece', name: 'Terry body & hood · fleece sleeves · rib trims' },
  { id: 'all-single-jersey', name: 'All single jersey' },
];

export function applyFabricPreset(current: FabricAssignments | undefined, parts: FabricPart[], presetId: string): FabricAssignments {
  const next = copyState(current);
  if (!FABRIC_PRESETS.some(preset => preset.id === presetId)) return next;
  for (const part of parts) {
    const trim = ['cuff', 'waistband'].includes(part.role);
    const ribTrim = trim || part.role === 'neck' || part.role === 'hem';
    const fabricId = presetId === 'hoodie-default' ? trim || part.role === 'hem' ? 'rib-1x1' : 'french-terry'
      : presetId === 'tshirt-default' ? part.role === 'neck' ? 'rib-1x1' : 'single-jersey'
      : presetId === 'heavy-sweatshirt' ? ribTrim ? 'rib-2x2' : 'heavyweight-fleece'
      : presetId === 'all-single-jersey' ? 'single-jersey'
      : presetId === 'jersey-mesh' ? part.role === 'sleeve' ? 'mesh' : part.role === 'neck' || trim ? 'rib-1x1' : 'single-jersey'
      : part.role === 'sleeve' ? 'heavyweight-fleece' : trim ? 'rib-1x1' : 'french-terry';
    next.assignments[part.id] = fabricId;
  }
  return next;
}

export function fabricCategoryForPart(part: FabricPart): FabricCategory {
  if (part.materialCategory) return part.materialCategory;
  if (partSurface(part) === 'lining') return 'lining';
  const role = words(part.role);
  if (/^(sleeve|sleeves)$/.test(role)) return 'sleeves';
  if (/^(neck|neckband|collar|binding)$/.test(role)) return 'neck';
  if (/^(cuff|cuffs)$/.test(role)) return 'cuffs';
  if (/^(waistband|waist band)$/.test(role)) return 'waistband';
  if (/^(pocket|pockets|flap)$/.test(role)) return 'pockets';
  if (role === 'hood' || role === 'hem') return role;
  if (/^(body|base|bodice)$/.test(role)) return 'body';
  return 'panels';
}

function partSurface(part: FabricPart): FabricSurface {
  if (part.surface) return part.surface;
  if (/\blining\b/.test(words(`${part.role} ${part.label}`))) return 'lining';
  return part.interior || /\b(interior|inner|backing|reverse)\b/.test(words(`${part.role} ${part.label}`)) ? 'reverse' : 'face';
}

/** Explicit initialization keeps historical unassigned previews unchanged until installation. */
export function initializeFabricDefaults(garmentType: string, current?: FabricAssignments): FabricAssignments {
  const next = copyState(current);
  const sweatshirt = ['hoodie', 'sweatshirt'].includes(garmentType);
  const woven = ['jacket', 'trousers', 'shorts', 'skirt'].includes(garmentType);
  const categories: Partial<Record<FabricCategory, string>> = {
    ...(!woven ? { ...(garmentType !== 'tshirt' ? { neck: 'rib-1x1' } : {}), cuffs: 'rib-1x1', waistband: 'rib-1x1' } : {}),
    ...(sweatshirt ? { hem: 'rib-1x1' } : {}),
    ...(garmentType === 'hoodie' ? { lining: 'single-jersey' } : {}),
    ...next.categoryDefaults,
  };
  return { ...next, garmentDefault: next.garmentDefault ?? (sweatshirt ? 'french-terry' : woven ? 'cotton-twill' : 'single-jersey'),
    categoryDefaults: categories,
    interior: { matchExteriorFabric: true, matchExteriorColour: true, ...next.interior } };
}

/** Returns only material state; geometry, placements and garment identity are never reset here. */
export function resetFabricDefaults(garmentType: string): FabricAssignments {
  return initializeFabricDefaults(garmentType);
}

export function setGarmentFabric(current: FabricAssignments | undefined, fabricId: string): FabricAssignments {
  const next = copyState(current);
  if (fabricById.has(fabricId)) next.garmentDefault = fabricId;
  return next;
}

export function setCategoryFabric(current: FabricAssignments | undefined, category: FabricCategory, fabricId: string | undefined): FabricAssignments {
  const next = copyState(current);
  if (fabricId !== undefined && !fabricById.has(fabricId)) return next;
  next.categoryDefaults = { ...next.categoryDefaults };
  if (fabricId === undefined) delete next.categoryDefaults[category];
  else next.categoryDefaults[category] = fabricId;
  return next;
}

function resolvedFabricId(current: FabricAssignments | undefined, part: FabricPart, parts: readonly FabricPart[], visited: Set<string>): string | undefined {
  if (!current || visited.has(part.id)) return undefined;
  const seen = new Set(visited).add(part.id);
  const own = current.assignments?.[part.id];
  if (own !== undefined) return own;
  const surface = partSurface(part);
  // A lining is a separate material. Matching the shell never replaces it or selects its reverse.
  const sources = surface === 'lining' ? [part.parentId, part.defaultFromId]
    : [part.parentId, part.defaultFromId, ...(surface === 'reverse' ? [part.exteriorPartId] : [])];
  if (surface === 'reverse' && current.interior?.matchExteriorFabric === false && current.interior.fabricId !== undefined) {
    return current.interior.fabricId;
  }
  const inheritedSources = sources.filter((source): source is string => !!source && !seen.has(source)).filter(source => {
    const sourcePart = parts.find(candidate => candidate.id === source);
    return surface !== 'lining' || !!sourcePart && partSurface(sourcePart) === 'lining';
  });
  const explicit = (id: string, path: Set<string>): string | undefined => {
    if (path.has(id)) return undefined;
    const sourcePart = parts.find(candidate => candidate.id === id);
    if (surface === 'lining' && (!sourcePart || partSurface(sourcePart) !== 'lining')) return undefined;
    const own = current.assignments?.[id];
    if (own !== undefined) return own;
    const next = new Set(path).add(id);
    for (const source of [sourcePart?.parentId, sourcePart?.defaultFromId]) {
      if (!source) continue;
      const inherited = explicit(source, next);
      if (inherited !== undefined) return inherited;
    }
    return undefined;
  };
  for (const source of inheritedSources) {
    const inherited = explicit(source, seen);
    if (inherited !== undefined) return inherited;
  }
  const category = current.categoryDefaults?.[fabricCategoryForPart(part)];
  if (surface !== 'reverse' && category !== undefined) return category;
  for (const source of inheritedSources) {
    const sourcePart = parts.find(candidate => candidate.id === source);
    const inherited = sourcePart ? resolvedFabricId(current, sourcePart, parts, seen) : undefined;
    if (inherited !== undefined) return inherited;
  }
  const fallback = part.fallbackFromId ? parts.find(candidate => candidate.id === part.fallbackFromId) : undefined;
  const inheritedFallback = fallback && surface !== 'lining' ? resolvedFabricId(current, fallback, parts, seen) : undefined;
  return category ?? inheritedFallback ?? (surface === 'lining' ? undefined : current.garmentDefault);
}

export interface ResolvedPartMaterial {
  fabric: GarmentFabric | undefined;
  fabricId: string | undefined;
  surface: FabricSurface;
  /** Pass to texture helpers: true only for the reverse of an unlined surface. */
  interior: boolean;
}

const lookCache = new Map<string, GarmentFabric>();
/** The library fabric with the brand's look edits. Stable objects, so previews only redraw when the edit changes. */
export function withLook(fabric: GarmentFabric | undefined, look?: FabricLook): GarmentFabric | undefined {
  if (!fabric || isDefaultLook(look)) return fabric;
  const key = fabric.id + '|' + JSON.stringify(look);
  let edited = lookCache.get(key);
  if (!edited) { edited = { ...fabric, look: { ...look } }; lookCache.set(key, edited); }
  return edited;
}

/** Set (or with undefined, reset) a fabric's look edits. */
export function setFabricLook(current: FabricAssignments | undefined, fabricId: string, look: FabricLook | undefined): FabricAssignments {
  const next = copyState(current);
  const looks = { ...next.looks };
  if (isDefaultLook(look)) delete looks[fabricId]; else looks[fabricId] = { ...look };
  if (Object.keys(looks).length) next.looks = looks; else delete next.looks;
  return next;
}

/** Set (or with undefined, reset) the rib width of some parts. */
export function setRibWidth(current: FabricAssignments | undefined, partIds: readonly string[], pitch: number | undefined): FabricAssignments {
  const next = copyState(current), ribWidths = { ...next.ribWidths };
  // Both trouser cuffs are drawn as one set of ribs, kept under the left cuff.
  const ids = partIds.includes('trouserCuffRight') && !partIds.includes('bodyHem') ? [...partIds, 'bodyHem'] : partIds;
  for (const id of ids) if (pitch) ribWidths[id] = pitch; else delete ribWidths[id];
  if (Object.keys(ribWidths).length) next.ribWidths = ribWidths; else delete next.ribWidths;
  return next;
}

/** "waffle cells about 8.3 mm across (enlarged 150%)" — the edited real size, so photos and factories match the edit. */
export function fabricLookSummary(fabric: GarmentFabric): string {
  const look = fabric.look, size = FABRIC_CONSTRUCTIONS[fabric.textureType], parts: string[] = [];
  const scale = look?.scale ?? 1, depth = look?.depth ?? 1;
  if (size) parts.push(`${size.what} about ${(size.mm * scale).toFixed(size.mm * scale < 2 ? 1 : 1)} mm${scale !== 1 ? ` (${scale > 1 ? 'enlarged' : 'reduced'} to ${Math.round(scale * 100)}% of standard)` : ''}`);
  if (depth !== 1) parts.push(depth === 0 ? 'texture pressed flat' : `texture ${depth > 1 ? 'deeper and more pronounced' : 'flatter and subtler'} (${Math.round(depth * 100)}% depth)`);
  if (look?.angle) parts.push(`structure turned ${Math.round(look.angle)}°`);
  const finish = FABRIC_FINISHES.find(f => f.id === look?.finish && f.id !== 'standard');
  if (finish) parts.push(`${finish.label.toLowerCase()} finish (${finish.note.toLowerCase()})`);
  return parts.join(', ');
}

export function resolvePartMaterial(current: FabricAssignments | undefined, part: FabricPart, parts: readonly FabricPart[] = []): ResolvedPartMaterial {
  const surface = partSurface(part);
  const fabricId = resolvedFabricId(current, part, parts, new Set());
  const fabric = fabricById.get(fabricId ?? ''), look = current?.looks?.[fabricId ?? ''];
  const ribPitch = fabric?.category === 'Rib' ? current?.ribWidths?.[part.id] ?? current?.ribWidths?.[part.parentId ?? ''] : undefined;
  return { fabric: withLook(fabric, ribPitch ? { ...look, ribPitch } : look), fabricId, surface, interior: surface === 'reverse' };
}

export function resolvePartFabric(current: FabricAssignments | undefined, part: FabricPart, parts: readonly FabricPart[] = []): GarmentFabric | undefined {
  return resolvePartMaterial(current, part, parts).fabric;
}

/** Surface overrides win; a separately lined surface can opt out of shell matching. */
export function resolveInteriorColour(interior: InteriorMaterialState | undefined, exteriorColour: string, override?: string, surface: FabricSurface = 'reverse'): string {
  const inherited=lighterInteriorColour(exteriorColour);
  return interior?.matchExteriorColour === false && interior.colourWasEdited === true ? interior.colour ?? override ?? inherited : inherited;
}
