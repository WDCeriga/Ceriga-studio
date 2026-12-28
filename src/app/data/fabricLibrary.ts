// Fabric names and specifications. Kept apart from garmentFabrics.ts, which needs the garment artwork catalogue,
// so pages that only list fabrics (drops, orders) do not download that artwork.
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
export const isDefaultLook = (look?: FabricLook) => !look || (look.scale ?? 1) === 1 && (look.depth ?? 1) === 1 && !look.angle && !look.ribPitch && (look.finish ?? 'standard') === 'standard';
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
  /** Wears another library fabric's drawn texture: the same knit from a different yarn. */
  textureOf?: string;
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
  { id: 'stretch-jersey', name: 'Swim & sport stretch', category: 'Jersey', composition: '80% polyamide, 20% elastane', gsm: 200, textureType: 'interlock', textureOf: 'interlock-jersey', scale: 12, roughness: .2, drape: 'Close, springs back', thickness: 'Light', stretch: 'High, all ways', sheen: .2, structure: 'Fine stretch knit' },
  { id: 'french-terry', name: 'French terry', category: 'Sweatshirt', composition: '100% cotton', gsm: 320, textureType: 'terry', scale: 16, roughness: .42, drape: 'Relaxed', thickness: 'Medium', stretch: 'Low to moderate', sheen: .05, structure: 'Smooth knit face; looped reverse', interiorTexture: 'loops' },
  { id: 'loopback-jersey', name: 'Loopback jersey', category: 'Sweatshirt', composition: '95% cotton / 5% elastane', gsm: 260, textureType: 'loopback', scale: 14, roughness: .3, drape: 'Fluid', thickness: 'Medium', stretch: 'Four-way', sheen: .07, structure: 'Fine jersey face; small reverse loops', interiorTexture: 'loops' },
  { id: 'heavyweight-fleece', name: 'Heavyweight fleece', category: 'Sweatshirt', composition: '80% cotton / 20% polyester', gsm: 450, textureType: 'fleece', scale: 16, roughness: .65, drape: 'Structured', thickness: 'Heavy', stretch: 'Low crosswise', sheen: .03, structure: 'Dense sweatshirt face; lofted reverse', interiorTexture: 'brushed' },
  { id: 'brushed-fleece', name: 'Brushed fleece', category: 'Sweatshirt', composition: '80% cotton / 20% polyester', gsm: 340, textureType: 'brushed-fleece', scale: 14, roughness: .8, drape: 'Soft', thickness: 'Heavy', stretch: 'Moderate crosswise', sheen: .02, structure: 'Soft knit face; brushed reverse', interiorTexture: 'brushed' },
  { id: 'rib-1x1', name: 'Rib 1×1', category: 'Rib', composition: '95% cotton / 5% elastane', gsm: 240, textureType: 'rib-1x1', scale: 18, roughness: .4, drape: 'Elastic', thickness: 'Medium', stretch: 'High crosswise', sheen: .08, structure: 'Alternating single knit and purl columns' },
  { id: 'rib-2x2', name: 'Rib 2×2', category: 'Rib', composition: '95% cotton / 5% elastane', gsm: 320, textureType: 'rib-2x2', scale: 26, roughness: .45, drape: 'Elastic, substantial', thickness: 'Heavy', stretch: 'High crosswise', sheen: .07, structure: 'Paired knit and purl columns' },
  { id: 'rib-wide', name: 'Wide rib', category: 'Rib', composition: '100% cotton', gsm: 400, textureType: 'rib-wide', scale: 34, roughness: .6, drape: 'Substantial, sweater-like', thickness: 'Heavy', stretch: 'High crosswise', sheen: .04, structure: 'Broad raised ribs with narrow recessed channels' },
  { id: 'yarn-rib-1x1', name: 'Yarn rib 1×1', category: 'Rib', composition: '100% acrylic', gsm: 300, textureType: 'rib-1x1', textureOf: 'rib-1x1', scale: 18, roughness: .55, drape: 'Elastic, soft', thickness: 'Medium', stretch: 'High crosswise', sheen: .04, structure: 'Knitted from yarn in alternating knit and purl columns; for hats, scarves and sweaters' },
  { id: 'yarn-rib-2x2', name: 'Yarn rib 2×2', category: 'Rib', composition: '100% acrylic', gsm: 360, textureType: 'rib-2x2', textureOf: 'rib-2x2', scale: 26, roughness: .55, drape: 'Elastic, substantial', thickness: 'Heavy', stretch: 'High crosswise', sheen: .04, structure: 'Knitted from yarn in paired knit and purl columns; for hats, scarves and sweaters' },
  { id: 'yarn-rib-wide', name: 'Chunky yarn rib', category: 'Rib', composition: '100% acrylic', gsm: 440, textureType: 'rib-wide', textureOf: 'rib-wide', scale: 34, roughness: .6, drape: 'Substantial, sweater-like', thickness: 'Heavy', stretch: 'High crosswise', sheen: .04, structure: 'Knitted from thick yarn in broad raised ribs' },
  { id: 'yarn-plain', name: 'Plain yarn knit', category: 'Textured knit', composition: '100% acrylic', gsm: 280, textureType: 'jersey', textureOf: 'single-jersey', scale: 14, roughness: .5, drape: 'Soft', thickness: 'Medium', stretch: 'Moderate crosswise', sheen: .04, structure: 'Fine-gauge plain knit from yarn', interiorTexture: 'purl' },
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
