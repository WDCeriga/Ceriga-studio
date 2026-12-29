import type { DesignElement } from '../components/builder/PrintStudioEditor';
import type { ArtworkFinish } from './artworkGeometry';
import { effectiveArtworkFinish } from './artworkFinishes';
import { lookStack } from './imageFilters';
import { isMaterial, materialReaches, type MaterialId } from './printMaterials';
import type { TextEffect } from './textEffects';

type Settings = Record<string, number | string>;
const SHEEN: Record<string, number> = { Cotton: 15, Polyester: 55, Rayon: 80, Metallic: 100 };
const STITCHES: Record<string, MaterialId> = {
  Satin: 'satin-embroidery', 'Tatami fill': 'fill-embroidery', 'Running stitch': 'outline-stitch', 'Chain stitch': 'chain-embroidery-fill', 'Cross stitch': 'cross-embroidery',
  Chenille: 'chenille-patch', '3D puff': 'puff-embroidery', 'Distressed stitch': 'worn-stitch',
};

function finishSettings(finish: ArtworkFinish, units: number): [MaterialId, Settings] | undefined {
  const size = finish.textureScale ?? 1, style = finish.style, height = (finish.heightMm ?? 1) * units / 10, tint: Settings = finish.colour ? { tint: finish.colour } : {};
  switch (finish.type) {
    case 'Embroidery': {
      const id = STITCHES[style ?? 'Satin'] ?? 'satin-embroidery', angle = finish.stitchAngle ?? 35, thread = { thread: 1.2 * size, sheen: SHEEN[finish.thread ?? 'Polyester'] ?? 55 };
      if (id === 'fill-embroidery') return [id, { ...thread, angle, length: 9 * size }];
      if (id === 'outline-stitch') return [id, { fill: 'empty', tone: 'ink', inset: 1, thread: 1.3 * size, length: 5 * size }];
      if (id === 'chain-embroidery-fill') return [id, { size: 3.2 * size, length: 5 * size, sheen: thread.sheen * .7 }];
      if (id === 'cross-embroidery') return [id, { size: 4 * size, thread: 1.3 * size, sheen: thread.sheen * .7 }];
      if (id === 'chenille-patch') return [id, { size: 3 * size, border: 0, pile: 'yarn' }];
      // Satin already runs across each letter; the angle leans it. 35° is the untouched default.
      return [id, { ...thread, slant: Math.max(-60, Math.min(60, angle - 25)) }];
    }
    case 'Puff': return [style === 'Suede puff' ? 'suede-puff' : style === 'Marshmallow puff' ? 'marshmallow-puff' : style === 'Cracked puff' ? 'cracked-puff' : 'soft-puff', { depth: height * 6, ...(size !== 1 ? { texture: Math.min(100, 45 * size) } : {}) }];
    case 'High density': return ['high-density', { depth: height * 5 }];
    case 'Silicone': return ['gel-print', { depth: height * 6, clear: 0, gloss: style === 'Gloss' ? 95 : 30 }];
    case 'Rubber patch': return ['high-density', { depth: height * 6, round: 35, gloss: style === 'Gloss' ? 85 : 30, texture: 0 }];
    case 'Flock': return ['flock-print', { ...tint, pile: Math.min(100, height * 75), texture: Math.min(100, 60 * size) }];
    case 'Glitter': return ['glitter-flake', { ...(finish.colour ? { tint: finish.colour } : {}), size: Math.max(.6, Math.min(8, (finish.particleMm ?? .1) * units / 10 * 14 * size)) }];
    case 'Glow ink': return ['glow-ink', { tone: { Blue: 'blue', Pink: 'pink' }[style ?? ''] ?? 'green' }];
    case 'Rhinestones': return ['crystal-gems', { size: 4.5 * size, stone: style === 'Clear' ? 'clear' : style === 'Aurora' ? 'aurora' : 'ink', cut: style === 'Mixed cuts' ? 'mixed' : 'round', layout: style === 'Outline' ? 'outline' : 'rows' }];
    case 'Pearls': return ['pearl-beads', { size: 5 * size, stone: { Cream: 'cream', Blush: 'pink', Black: 'black' }[style ?? ''] ?? 'white' }];
    case 'Studs': return ['metal-studs', { size: 6 * size, tone: style?.startsWith('Gold') ? 'gold' : 'silver', cut: style?.endsWith('pyramid') ? 'pyramid' : style === 'Spike' ? 'spike' : style === 'Star' ? 'star' : style === 'Eyelet' ? 'ring' : 'dome' }];
    case 'Sequins': return ['sequins', { size: 6 * size, finish: style === 'Matte' ? 'matte' : style === 'Aurora' ? 'aurora' : 'shiny', flip: style === 'Two-way' ? 45 : 0 }];
    case 'Beading': return ['seed-beads', { size: 3.4 * size, length: style === 'Bugle beads' ? 280 : 100 }];
    case 'Enamel badge': return ['enamel-pin', { tone: { Silver: 'silver', Black: 'black' }[style ?? ''] ?? 'gold', border: 2.6 * size }];
    case 'Resin badge': return ['resin-dome', {}];
    case 'Leather patch': return style === 'Croc' || style === 'Snake' ? ['croc-leather', { grain: style.toLowerCase(), size: 12 * size }] : ['leather-patch', { grain: (style ?? 'Pebble').toLowerCase(), size: 4 * size }];
    case 'Denim patch': return ['denim-patch', { tone: { 'Light wash': 'light', Black: 'black', 'Own colour': 'ink' }[style ?? ''] ?? 'indigo', size: 1.6 * size }];
    case 'Faux fur': return ['faux-fur', { length: 9 * size }];
    case 'Tufted': return ['tufted-rug', { pile: style === 'Loop pile' ? 'loop' : 'cut', size: (style === 'Loop pile' ? 3.6 : 2.6) * size }];
    case 'Knitted in': return ['knitted-in', { size: 4 * size }];
    case 'Tapestry': return ['tapestry-weave', { size: 2.4 * size }];
    case 'Fabric emboss': return ['fabric-emboss', { mode: style === 'Pressed in' ? 'pressed' : 'raised' }];
    case 'Burnout': return ['burnout', { size: 2 * size }];
    case 'Bleach': return ['bleach', { spread: Math.min(100, 40 * size) }];
    case 'Laser etch': return ['laser-etch', { size: 1.4 * size }];
    case 'Foil': if (style === 'Holographic') return ['holo-film', { ...tint, size: 10 * size }]; if (style === 'Crinkled') return ['crinkle-foil', { ...tint, tone: 'ink', size: 11 * size }]; return ['worn-foil', { ...tint, tone: style === 'Holographic' ? 'holo' : 'ink', wear: style === 'Worn' ? 45 : 0, creases: style === 'Brushed' ? 10 : 45 }];
    case 'Reflective': return ['reflective-print', { ...tint, tone: 'ink', pattern: style === 'Prismatic' ? 'prism' : 'bead', size: (style === 'Prismatic' ? 4 : 2) * size }];
    case 'Appliqué': return ['applique', { tone: 'auto', thread: 1.1 * size }];
    case 'Woven patch': return ['applique', { tone: 'ink', border: 3, thread: .8 * size, weave: 85, raise: 35, edge: finish.edge === 'Laser cut' ? 'none' : finish.edge === 'Turned edge' ? 'running' : 'satin' }];
  }
  return undefined;
}

const ownLooks = (element: DesignElement): { type: string; enabled: boolean }[] => element.type === 'image'
  ? lookStack(element.imageFilter).map(look => ({ type: look.id, enabled: !look.hidden && (look.intensity ?? 100) > 0 }))
  : [...(element.textEffects ?? []), ...(element.shapeEffects ?? [])].map(effect => ({ type: effect.type, enabled: effect.enabled && effect.intensity > 0 }));
/** The artwork already wears a material, picked under Effects: its print method must not add a second one. */
export const wearsMaterial = (element: DesignElement) => ownLooks(element).some(look => look.enabled && isMaterial(look.type));

const cache = new WeakMap<DesignElement, TextEffect | null>();
/** How the chosen print method looks on this artwork, as an effect. Computed, never saved: the finish settings stay the source. */
export function finishMaterial(element: DesignElement): TextEffect | undefined {
  const cached = cache.get(element);
  if (cached !== undefined) return cached ?? undefined;
  let result: TextEffect | null = null;
  const finish = ['text', 'shape', 'drawing', 'image'].includes(element.type) && !element.svgPrecision ? effectiveArtworkFinish(element) : undefined;
  const made = finish && !wearsMaterial(element) ? finishSettings(finish, element.artworkUnitsPerCm ?? element.textUnitsPerCm ?? 10) : undefined;
  if (made) result = { id: 'print-method', type: made[0], enabled: true, intensity: Math.min(100, Math.max(0, finish!.strength ?? 75) * 1.34), seed: 11, settings: made[1] };
  cache.set(element, result);
  return result ?? undefined;
}
/** Room a raised or stitched picture needs around its box, as a share of its longest side. */
export const IMAGE_MATERIAL_ROOM = .1;
export const imageMaterialPadding = (element: DesignElement) => element.type === 'image' && (materialReaches(finishMaterial(element)?.type ?? '') || ownLooks(element).some(look => look.enabled && materialReaches(look.type)))
  ? Math.ceil(Math.max(element.width, element.height) * IMAGE_MATERIAL_ROOM) : 0;
/** A plain ink colour laid over a picture, unless looks or a material already work on its pixels. */
export const firstInk = (paint?: string) => paint?.match(/#[\da-f]{6}\b/i)?.[0];
