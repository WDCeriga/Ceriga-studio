import type { DesignElement } from '../../PrintStudioEditor';
import { sourcePixels } from '../../../../lib/imageFilterRendering';
import { areaCover, MAX_AREA_PARTS, type AreaPart, type AreaPoint } from '../../../../lib/imageArea';
import { lookSettings, lookStack, MAX_LOOKS, type ImageLook } from '../../../../lib/imageFilters';

const covers = (part: AreaPart, at: AreaPoint, pixels: { data: Uint8ClampedArray; width: number; height: number }) => {
  const x = Math.floor(at.x * pixels.width), y = Math.floor(at.y * pixels.height);
  return areaCover({ parts: [part] }, pixels.data, pixels.width, pixels.height)[y * pixels.width + x] > 127;
};

/**
 * Colours the patch of a picture under a tap. Fills of one colour share one effect, and tapping a filled
 * patch again changes its colour, so pouring many times never uses up the effects a picture can hold.
 */
export async function pourOnPicture(element: DesignElement, at: AreaPoint, colour: string, tolerance: number, everywhere: boolean): Promise<Partial<DesignElement> | 'empty' | 'full'> {
  const pixels = await sourcePixels(element.content, 700), x = Math.floor(at.x * pixels.width), y = Math.floor(at.y * pixels.height), i = (y * pixels.width + x) * 4;
  if (x < 0 || y < 0 || x >= pixels.width || y >= pixels.height || pixels.data[i + 3] < 9) return 'empty';
  let looks: ImageLook[] = lookStack(element.imageFilter);
  let part: AreaPart = { kind: 'colour', x: Math.round(at.x * 1e4) / 1e4, y: Math.round(at.y * 1e4) / 1e4, colour: [pixels.data[i], pixels.data[i + 1], pixels.data[i + 2]], tolerance, ...(everywhere ? { everywhere: true as const } : {}) };
  const plain = (look: ImageLook) => look.id === 'area-fill' && Boolean(look.area) && !look.hidden && !look.area!.invert && !look.area!.feather && look.area!.parts.every(item => item.kind === 'colour' && !item.cut);
  for (let k = looks.length - 1; k >= 0; k--) {
    if (!plain(looks[k])) continue;
    const parts = looks[k].area!.parts, hit = parts.findLastIndex(item => covers(item, at, pixels)); if (hit < 0) continue;
    part = parts[hit]; const rest = parts.filter((_, n) => n !== hit);
    looks = rest.length ? looks.map((look, n) => n === k ? { ...look, area: { parts: rest } } : look) : looks.filter((_, n) => n !== k);
    break;
  }
  // Join the last fill of this colour, unless another effect has been put on top of it.
  const last = looks.findLastIndex(look => plain(look) && look.inkColor?.toLowerCase() === colour.toLowerCase() && look.area!.parts.length < MAX_AREA_PARTS && (look.intensity ?? 100) === 100 && !look.detail);
  if (last >= 0 && looks.slice(last + 1).every(plain)) looks = looks.map((look, n) => n === last ? { ...look, area: { parts: [...look.area!.parts, part] } } : look);
  else if (looks.length >= MAX_LOOKS) return 'full';
  else looks = [...looks, { id: 'area-fill', intensity: 100, inkColor: colour, area: { parts: [part] } }];
  return { imageFilter: lookSettings(looks) };
}
