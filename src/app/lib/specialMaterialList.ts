import type { TextEffectControl } from './textEffects';

/** Gems, metals, fabrics and fabric treatments. The list and its settings only, so menus stay light; drawing is in specialMaterials.ts. */
export const SPECIAL_MATERIALS = [
  { id: 'crystal-gems', label: 'Rhinestones', group: 'Gems' },
  { id: 'pearl-beads', label: 'Pearls', group: 'Gems' },
  { id: 'metal-studs', label: 'Studs', group: 'Gems' },
  { id: 'sequins', label: 'Sequins', group: 'Gems' },
  { id: 'seed-beads', label: 'Beading', group: 'Gems' },
  { id: 'mirror-tiles', label: 'Mirror Tiles', group: 'Gems' },
  { id: 'glitter-flake', label: 'Glitter Flake', group: 'Gems' },
  { id: 'liquid-chrome', label: 'Liquid Chrome', group: 'Metal' },
  { id: 'holo-film', label: 'Holographic', group: 'Metal' },
  { id: 'crinkle-foil', label: 'Crinkle Foil', group: 'Metal' },
  { id: 'enamel-pin', label: 'Enamel & Metal', group: 'Metal' },
  { id: 'resin-dome', label: 'Resin Dome', group: 'Metal' },
  { id: 'colour-shift', label: 'Colour Shift', group: 'Metal' },
  { id: 'leather-patch', label: 'Leather', group: 'Fabric' },
  { id: 'croc-leather', label: 'Croc Leather', group: 'Fabric' },
  { id: 'denim-patch', label: 'Denim', group: 'Fabric' },
  { id: 'faux-fur', label: 'Faux Fur', group: 'Fabric' },
  { id: 'tufted-rug', label: 'Tufted', group: 'Fabric' },
  { id: 'knitted-in', label: 'Knitted In', group: 'Fabric' },
  { id: 'tapestry-weave', label: 'Tapestry', group: 'Fabric' },
  { id: 'mesh-print', label: 'Mesh', group: 'Fabric' },
  { id: 'fabric-emboss', label: 'Fabric Emboss', group: 'Treatment' },
  { id: 'burnout', label: 'Burnout', group: 'Treatment' },
  { id: 'bleach', label: 'Bleach', group: 'Treatment' },
  { id: 'laser-etch', label: 'Laser Etch', group: 'Treatment' },
  { id: 'glow-ink', label: 'Glow Ink', group: 'Treatment' },
  { id: 'colour-field', label: 'Colour Field', group: 'Colour' },
  { id: 'tie-dye', label: 'Tie-dye', group: 'Colour' },
  { id: 'marble-ink', label: 'Marbled Ink', group: 'Colour' },
  { id: 'camo', label: 'Camo', group: 'Colour' },
  { id: 'watercolour', label: 'Watercolour', group: 'Colour' },
  { id: 'thick-paint', label: 'Thick Paint', group: 'Colour' },
] as const;
export type SpecialMaterialId = typeof SPECIAL_MATERIALS[number]['id'];
const IDS = new Set<string>(SPECIAL_MATERIALS.map(item => item.id));
export const isSpecialMaterial = (id: string): id is SpecialMaterialId => IDS.has(id);
export const SPECIAL_RANDOM: SpecialMaterialId[] = ['tie-dye', 'marble-ink', 'camo', 'watercolour', 'thick-paint', 'crystal-gems', 'pearl-beads', 'metal-studs', 'sequins', 'seed-beads', 'mirror-tiles', 'glitter-flake', 'liquid-chrome', 'holo-film', 'crinkle-foil', 'leather-patch', 'croc-leather', 'denim-patch', 'faux-fur', 'tufted-rug', 'knitted-in', 'burnout', 'bleach'];
/** These draw outside the artwork: stones on a thin line, shadows, fur, stains and glow. */
export const SPECIAL_REACH = new Set<string>(['crystal-gems', 'pearl-beads', 'metal-studs', 'sequins', 'seed-beads', 'mirror-tiles', 'liquid-chrome', 'enamel-pin', 'resin-dome', 'leather-patch', 'croc-leather', 'denim-patch', 'faux-fur', 'tufted-rug', 'knitted-in', 'tapestry-weave', 'fabric-emboss', 'bleach', 'glow-ink']);

export const SPECIAL_NOTES: Record<SpecialMaterialId, string> = {
  'colour-field': 'soft colours melting into each other', 'tie-dye': 'tie-dye colours inside the artwork', 'marble-ink': 'swirled marbled inks', camo: 'a camouflage pattern inside the artwork', watercolour: 'a watercolour wash with darker edges and soft blooms', 'thick-paint': 'thick oil paint with visible brush ridges',
  'crystal-gems': 'heat-set cut-glass rhinestones placed stone by stone, each faceted and catching the light', 'pearl-beads': 'half-round pearls with a soft lustre, set one by one', 'metal-studs': 'metal studs pressed through the fabric', sequins: 'overlapping sewn-on sequins', 'seed-beads': 'rows of tiny sewn glass beads',
  'mirror-tiles': 'small square mirror tiles like a disco ball', 'glitter-flake': 'chunky glitter with flakes of different sizes', 'liquid-chrome': 'smooth raised liquid chrome', 'holo-film': 'holographic film with shifting rainbow colour', 'crinkle-foil': 'crumpled metallic foil', 'enamel-pin': 'glossy enamel colours held between raised metal lines', 'resin-dome': 'a thick clear resin dome over the print', 'colour-shift': 'colour-shifting ink that changes with the angle',
  'leather-patch': 'a grained leather patch with a stitched edge', 'croc-leather': 'crocodile-embossed leather', 'denim-patch': 'a washed denim patch with a stitched, slightly frayed edge', 'faux-fur': 'long soft faux fur', 'tufted-rug': 'thick tufted yarn pile with carved edges between colours', 'knitted-in': 'the artwork knitted into the garment, stitch by stitch', 'tapestry-weave': 'a woven jacquard tapestry panel', 'mesh-print': 'the artwork cut as open mesh with the garment showing through',
  'fabric-emboss': 'the garment fabric itself embossed, with no ink and no colour of its own', burnout: 'a burnout: the fabric turned sheer where the artwork is', bleach: 'bleached into the fabric, pale with a warm rusty edge', 'laser-etch': 'laser-etched into the fabric so the dye is lighter there', 'glow-ink': 'glow-in-the-dark ink',
};

const range = (key: string, label: string, value: number, min = 0, max = 100, step = 1): TextEffectControl => ({ key, label, type: 'range', min, max, step, default: value });
const color = (key: string, label: string, value: string): TextEffectControl => ({ key, label, type: 'color', default: value });
const select = (key: string, label: string, value: string, options: [string, string][]): TextEffectControl => ({ key, label, type: 'select', default: value, options: options.map(([v, l]) => ({ value: v, label: l })) });
const light = () => range('light', 'Light from', 225, 0, 360);
const layout = (value: string) => select('layout', 'Placing', value, [['rows', 'Follow shape'], ['grid', 'Even fill'], ['outline', 'Outline'], ['scatter', 'Scatter']]);
const metal = (key: string, label: string, value: string, own = true) => select(key, label, value, [['silver', 'Silver'], ['gold', 'Gold'], ['rose', 'Rose'], ['brass', 'Brass'], ['copper', 'Copper'], ['gunmetal', 'Gunmetal'], ['black', 'Black'], ...(own ? [['ink', 'Own colour']] as [string, string][] : [])]);
export const SPECIAL_CONTROLS: Record<SpecialMaterialId, TextEffectControl[]> = {
  'colour-field': [range('keep', 'Keep shading', 0), range('grain', 'Grain', 0)],
  'tie-dye': [select('pattern', 'Fold', 'spiral', [['spiral', 'Spiral'], ['burst', 'Burst'], ['crumple', 'Crumple'], ['stripe', 'Stripes']]), color('color1', 'Colour 1', '#e8386d'), color('color2', 'Colour 2', '#f6b52e'), color('color3', 'Colour 3', '#22a6c9'), color('color4', 'Colour 4', '#6a3fa0'), range('size', 'Size', 40, 5, 100), range('white', 'White folds', 45), range('bleed', 'Bleed', 50)],
  'marble-ink': [color('color1', 'Colour 1', '#16202b'), color('color2', 'Colour 2', '#e9e4da'), color('color3', 'Vein', '#c39a4a'), range('size', 'Size', 45, 5, 100), range('swirl', 'Swirl', 65), range('veins', 'Veins', 45)],
  camo: [color('color1', 'Base', '#8a8a63'), color('color2', 'Colour 2', '#4d5a3a'), color('color3', 'Colour 3', '#6b4d33'), color('color4', 'Colour 4', '#1f221c'), range('size', 'Size', 30, 5, 100), select('pattern', 'Shape', 'blob', [['blob', 'Classic'], ['pixel', 'Pixel'], ['tiger', 'Tiger']])],
  watercolour: [range('edge', 'Dark edges', 60), range('bloom', 'Blooms', 55), range('fade', 'See-through', 25), range('wobble', 'Uneven edge', 30), range('size', 'Size', 40, 5, 100)],
  'thick-paint': [range('size', 'Bristle size', 2.4, .8, 10, .1), range('raise', 'Thickness', 65), range('direction', 'Direction', 20, 0, 180), range('swirl', 'Curved strokes', 45), range('vary', 'Colour variation', 40), range('gloss', 'Shine', 40), light()],
  'crystal-gems': [select('cut', 'Cut', 'round', [['round', 'Round'], ['square', 'Princess'], ['emerald', 'Emerald'], ['hex', 'Hexagon'], ['pear', 'Pear'], ['marquise', 'Marquise'], ['heart', 'Heart'], ['mixed', 'Mixed']]), layout('rows'), select('stone', 'Stone', 'ink', [['ink', 'Own colour'], ['clear', 'Clear'], ['aurora', 'Aurora'], ['jet', 'Jet'], ['pick', 'Pick colour']]), color('color', 'Stone colour', '#e0115f'), select('setting', 'Setting', 'none', [['none', 'None'], ['silver', 'Silver'], ['gold', 'Gold'], ['black', 'Black']]), range('size', 'Stone size', 4.5, 2, 24, .25), range('gap', 'Gap', 4, 0, 100), range('sparkle', 'Sparkle', 55), range('shadow', 'Shadow', 55), light()],
  'pearl-beads': [layout('rows'), select('stone', 'Pearl', 'white', [['white', 'White'], ['cream', 'Cream'], ['pink', 'Blush'], ['black', 'Black'], ['ink', 'Own colour']]), range('size', 'Pearl size', 5, 2, 24, .25), range('vary', 'Mixed sizes', 0), range('gap', 'Gap', 5, 0, 100), range('gloss', 'Lustre', 70), range('shadow', 'Shadow', 60), light()],
  'metal-studs': [select('cut', 'Stud', 'dome', [['dome', 'Dome'], ['pyramid', 'Pyramid'], ['spike', 'Spike'], ['star', 'Star'], ['ring', 'Eyelet']]), layout('rows'), metal('tone', 'Metal', 'silver'), range('size', 'Stud size', 6, 2, 30, .25), range('gap', 'Gap', 10, 0, 100), range('shine', 'Shine', 75), range('shadow', 'Shadow', 65), light()],
  sequins: [select('finish', 'Finish', 'shiny', [['shiny', 'Shiny'], ['matte', 'Matte'], ['aurora', 'Aurora']]), range('size', 'Sequin size', 6, 2, 20, .25), range('flip', 'Flipped', 0), color('color', 'Other side', '#d9b45b'), range('sparkle', 'Sparkle', 60), range('shadow', 'Shadow', 50), light()],
  'seed-beads': [select('layout', 'Rows', 'rows', [['rows', 'Follow shape'], ['outline', 'Outline'], ['grid', 'Straight']]), range('size', 'Bead size', 3.4, 1.5, 12, .1), range('length', 'Bead length', 100, 60, 400), range('gloss', 'Shine', 70), range('vary', 'Colour variation', 25), range('shadow', 'Shadow', 50), light()],
  'mirror-tiles': [select('tone', 'Glass', 'silver', [['silver', 'Silver'], ['gold', 'Gold'], ['black', 'Black'], ['holo', 'Rainbow'], ['ink', 'Own colour']]), range('size', 'Tile size', 5, 2, 20, .25), range('angle', 'Angle', 0, 0, 90), range('vary', 'Tilt', 60), range('sparkle', 'Sparkle', 45), light()],
  'glitter-flake': [select('tone', 'Glitter', 'ink', [['ink', 'Own colour'], ['gold', 'Gold'], ['silver', 'Silver'], ['rose', 'Rose'], ['holo', 'Rainbow']]), range('size', 'Flake size', 1.5, .6, 8, .1), range('vary', 'Mixed sizes', 50), range('sparkle', 'Sparkle', 65), range('depth', 'Contrast', 60), range('edge', 'Loose edge', 25), light()],
  'liquid-chrome': [metal('tone', 'Metal', 'silver'), range('depth', 'Height', 9, 1, 20, .5), range('round', 'Roundness', 85), range('ripple', 'Ripple', 25), range('contrast', 'Contrast', 70), range('shadow', 'Shadow', 45), light()],
  'holo-film': [select('pattern', 'Pattern', 'smooth', [['smooth', 'Smooth'], ['shards', 'Shards'], ['dots', 'Dots'], ['waves', 'Waves']]), range('size', 'Pattern size', 10, 3, 40), range('mix', 'Rainbow', 75), range('shine', 'Shine', 60), range('direction', 'Light sweep', 35, 0, 360)],
  'crinkle-foil': [metal('tone', 'Foil', 'gold'), range('size', 'Fold size', 11, 3, 40), range('creases', 'Folds', 70), range('shine', 'Shine', 65), light()],
  'enamel-pin': [metal('tone', 'Metal', 'gold', false), range('border', 'Metal line', 2.6, .5, 10, .1), range('gloss', 'Enamel shine', 70), range('glitter', 'Glitter in enamel', 0), range('raise', 'Raised', 60), range('shadow', 'Shadow', 60), light()],
  'resin-dome': [range('depth', 'Dome height', 9, 2, 20, .5), range('gloss', 'Shine', 85), range('tint', 'Deeper colour', 25), range('shadow', 'Shadow', 55), light()],
  'colour-shift': [select('tone', 'Shift', 'beetle', [['beetle', 'Green to violet'], ['sunset', 'Orange to pink'], ['ocean', 'Blue to teal'], ['oil', 'Oil slick'], ['pick', 'Pick colours']]), color('color', 'First colour', '#1fa37a'), color('color2', 'Second colour', '#6a3fc4'), range('mix', 'Bands', 45), range('flake', 'Metallic flake', 35), range('direction', 'Direction', 30, 0, 360)],
  'leather-patch': [select('grain', 'Grain', 'pebble', [['pebble', 'Pebble'], ['smooth', 'Smooth'], ['ostrich', 'Ostrich'], ['suede', 'Suede']]), select('tone', 'Colour', 'ink', [['ink', 'Own colour'], ['tan', 'Tan'], ['brown', 'Brown'], ['black', 'Black']]), range('size', 'Grain size', 4, 1.5, 20, .25), range('relief', 'Grain depth', 55), range('gloss', 'Shine', 30), range('raise', 'Thickness', 50), range('burnish', 'Dark edge', 45), select('stitch', 'Edge stitch', 'yes', [['yes', 'Yes'], ['no', 'No']]), color('color', 'Thread colour', '#f3e6cf'), light()],
  'croc-leather': [select('grain', 'Skin', 'croc', [['croc', 'Croc'], ['snake', 'Snake']]), select('tone', 'Colour', 'ink', [['ink', 'Own colour'], ['tan', 'Tan'], ['brown', 'Brown'], ['black', 'Black']]), range('size', 'Scale size', 12, 4, 40, .5), range('relief', 'Relief', 70), range('gloss', 'Shine', 65), range('raise', 'Thickness', 50), range('burnish', 'Dark edge', 35), select('stitch', 'Edge stitch', 'no', [['yes', 'Yes'], ['no', 'No']]), color('color', 'Thread colour', '#f3e6cf'), light()],
  'denim-patch': [select('tone', 'Colour', 'indigo', [['indigo', 'Indigo'], ['light', 'Light wash'], ['black', 'Black'], ['ink', 'Own colour']]), range('size', 'Weave size', 1.6, .8, 6, .1), range('fade', 'Fading', 45), range('fray', 'Frayed edge', 35), select('stitch', 'Edge stitch', 'yes', [['yes', 'Yes'], ['no', 'No']]), color('color', 'Thread colour', '#d79a45'), range('raise', 'Raised', 45), light()],
  'faux-fur': [range('length', 'Fur length', 9, 3, 24, .5), range('direction', 'Hair direction', 80, 0, 360), range('curl', 'Curl', 35), range('tips', 'Light tips', 35), range('shadow', 'Shadow', 55), light()],
  'tufted-rug': [select('pile', 'Pile', 'cut', [['cut', 'Cut'], ['loop', 'Loop']]), range('size', 'Yarn size', 2.6, 1.2, 8, .1), range('carve', 'Carved lines', 60), range('raise', 'Thickness', 70), range('vary', 'Colour variation', 30), light()],
  'knitted-in': [range('size', 'Stitch size', 4, 2, 14, .25), range('raise', 'Depth', 55), range('fluff', 'Yarn fuzz', 30), range('vary', 'Colour variation', 20), light()],
  'tapestry-weave': [range('size', 'Yarn size', 2.4, 1.2, 8, .1), range('raise', 'Depth', 55), range('vary', 'Colour variation', 35), range('fringe', 'Fringe', 0), light()],
  'mesh-print': [select('pattern', 'Holes', 'round', [['round', 'Round'], ['diamond', 'Fishnet'], ['hex', 'Honeycomb']]), range('size', 'Hole spacing', 5, 2, 20, .25), range('open', 'Hole size', 60, 10, 90), range('border', 'Solid edge', 1.5, 0, 10, .25)],
  'fabric-emboss': [select('mode', 'Pressed', 'raised', [['raised', 'Out'], ['pressed', 'In']]), range('depth', 'Depth', 5, 1, 14, .5), range('round', 'Softness', 45), range('strength', 'Strength', 60), light()],
  burnout: [range('sheer', 'See-through', 65), range('size', 'Net size', 2, 1, 8, .1), range('edge', 'Soft edge', 20), range('patch', 'Uneven', 35)],
  bleach: [color('color', 'Bleached colour', '#f4e6d4'), color('color2', 'Edge colour', '#d4824f'), range('spread', 'Spread', 40), range('rough', 'Rough edge', 55), range('splash', 'Splashes', 30), range('strength', 'Strength', 80)],
  'laser-etch': [color('color', 'Etched colour', '#dfe7ee'), range('strength', 'Strength', 75), range('size', 'Line size', 1.4, .6, 6, .1), range('detail', 'Picture detail', 70), range('burnish', 'Singed edge', 20)],
  'glow-ink': [select('show', 'Show', 'dark', [['day', 'In daylight'], ['dark', 'Glowing']]), select('tone', 'Glow', 'green', [['green', 'Green'], ['blue', 'Blue'], ['pink', 'Pink'], ['ink', 'Own colour']]), range('glow', 'Glow size', 9, 0, 30), range('strength', 'Brightness', 75)],
};
