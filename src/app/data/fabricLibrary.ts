// Fabric names and specifications. Kept apart from garmentFabrics.ts, which needs the garment artwork catalogue,
// so pages that only list fabrics (drops, orders) do not download that artwork.
export type FabricTextureType = 'jersey' | 'interlock' | 'terry' | 'loopback' | 'fleece' | 'brushed-fleece' | 'rib-1x1' | 'rib-2x2' | 'waffle' | 'pique' | 'twill' | 'denim' | 'taslan' | 'mesh';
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
}
export const FABRIC_FINISHES: { id: FabricFinish; label: string; note: string }[] = [
  { id: 'standard', label: 'Standard', note: 'As knitted or woven' },
  { id: 'brushed', label: 'Brushed', note: 'Raised soft fibres, texture softened' },
  { id: 'peached', label: 'Peached', note: 'Sanded, suede-like hand' },
  { id: 'mercerised', label: 'Mercerised', note: 'Smooth with a soft lustre' },
];
export const isDefaultLook = (look?: FabricLook) => !look || (look.scale ?? 1) === 1 && (look.depth ?? 1) === 1 && !look.angle && (look.finish ?? 'standard') === 'standard';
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
  { id: 'waffle', name: 'Waffle knit', category: 'Textured knit', composition: '100% cotton', gsm: 260, textureType: 'waffle', scale: 24, roughness: .7, drape: 'Soft, dimensional', thickness: 'Medium', stretch: 'Moderate crosswise', sheen: .03, structure: 'Recessed cellular knit' },
  { id: 'pique', name: 'Piqué', category: 'Textured knit', composition: '100% cotton', gsm: 220, textureType: 'pique', scale: 18, roughness: .55, drape: 'Stable', thickness: 'Medium', stretch: 'Low crosswise', sheen: .06, structure: 'Fine raised tuck-knit cells' },
  { id: 'cotton-twill', name: 'Cotton twill', category: 'Woven', composition: '100% cotton', gsm: 280, textureType: 'twill', scale: 14, roughness: .4, drape: 'Structured', thickness: 'Medium', stretch: 'Minimal', sheen: .12, structure: 'Fine diagonal woven ribs' },
  { id: 'denim-twill', name: 'Denim twill', category: 'Woven', composition: '100% cotton', gsm: 400, textureType: 'denim', scale: 18, roughness: .65, drape: 'Firm', thickness: 'Heavy', stretch: 'Minimal', sheen: .06, structure: 'Pronounced warp-faced diagonal twill', interiorTexture: 'reverse-twill' },
  { id: 'nylon-taslan', name: 'Nylon taslan', category: 'Technical', composition: '100% nylon', gsm: 140, textureType: 'taslan', scale: 20, roughness: .3, drape: 'Crisp, light', thickness: 'Light', stretch: 'Minimal', sheen: .3, structure: 'Air-textured plain weave' },
  { id: 'mesh', name: 'Mesh', category: 'Technical', composition: '100% polyester', gsm: 150, textureType: 'mesh', scale: 24, roughness: .45, drape: 'Fluid', thickness: 'Light', stretch: 'Moderate', sheen: .15, structure: 'Open-knit cells (visual shading only)' },
];
