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
      if (id === 'chenille-patch') return [id, { size: 3 * size, border: 0 }];
      // Satin already runs across each letter; the angle leans it. 35° is the untouched default.
      return [id, { ...thread, slant: Math.max(-60, Math.min(60, angle - 25)) }];
    }
    case 'Puff': return [style === 'Suede puff' ? 'suede-puff' : style === 'Marshmallow puff' ? 'marshmallow-puff' : style === 'Cracked puff' ? 'cracked-puff' : 'soft-puff', { depth: height * 6, ...(size !== 1 ? { texture: Math.min(100, 45 * size) } : {}) }];
    case 'High density': return ['high-density', { depth: height * 5 }];
    case 'Silicone': return ['gel-print', { depth: height * 6, clear: 0, gloss: style === 'Gloss' ? 95 : 30 }];
    case 'Rubber patch': return ['high-density', { depth: height * 6, round: 35, gloss: style === 'Gloss' ? 85 : 30, texture: 0 }];
    case 'Flock': return ['flock-print', { ...tint, pile: Math.min(100, height * 75), texture: Math.min(100, 60 * size) }];
    case 'Foil': return ['worn-foil', { ...tint, tone: style === 'Holographic' ? 'holo' : 'ink', wear: style === 'Worn' ? 45 : 0, creases: style === 'Brushed' ? 10 : 45 }];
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
