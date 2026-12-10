import type { DesignElement } from '../components/builder/PrintStudioEditor';
import { outlineLettering } from './editableLettering';
import { richTextSpans } from './richArtworkText';

type Imports = { family: string; dataUrl: string }[];
type Point = { x: number; y: number };

/** A letter has been dragged away from its word: its box no longer contains it. */
export function lettersMovedApart(element: DesignElement) {
  return element.type === 'text' && Object.values(element.textGlyphTransforms ?? {}).some(t => Math.abs(t.x) > .5 || Math.abs(t.y) > .5);
}

export function canSplitLetters(element: DesignElement) {
  return element.type === 'text' && !element.locked && !element.textPath && !(element.textCurveAmount ?? 0) && !element.verticalText && !element.textBadge
    && (element.textList ?? 'none') === 'none' && !element.textListLineStyles?.some(kind => kind && kind !== 'none');
}

/** Each letter's turning point (the point its stretch and rotation use), relative to the element centre, in the element's own axes. */
async function letterPivots(element: DesignElement, imports: Imports) {
  const patch = await outlineLettering({ ...element, textGlyphTransforms: undefined, textShadowEnabled: false, shadowBlur: 0, vectorTextEffects: undefined }, imports);
  const width = patch.width ?? element.width, height = patch.height ?? element.height;
  const angle = -element.rotation * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
  const ox = (patch.x ?? element.x) - element.x, oy = (patch.y ?? element.y) - element.y;
  const centre = { x: ox * cos - oy * sin, y: ox * sin + oy * cos }; // outline centre in the element's axes
  const fx = element.flipHorizontal ? -1 : 1, fy = element.flipVertical ? -1 : 1;
  return { patch, pivots: (patch.letteringParts ?? []).map(part => ({ key: part.key, label: part.label,
    at: part.pivot ? { x: centre.x + (part.pivot.x / 100 - .5) * width * fx, y: centre.y + (part.pivot.y / 100 - .5) * height * fy } : centre })) };
}

/**
 * Turn one text box into one live text box per letter, each placed exactly where its letter shows now (moves baked
 * into the position, stretch and turn kept on the letter). Every letter stays editable text with the same style.
 */
export async function splitTextIntoLetters(element: DesignElement, imports: Imports = [], makeId = () => crypto.randomUUID()): Promise<DesignElement[]> {
  if (!canSplitLetters(element)) throw new Error('Straighten this text before splitting its letters.');
  const { pivots } = await letterPivots(element, imports);
  // Source characters in reading order, matching letter keys (visible characters only).
  const sources = [...element.content].map((char, index) => ({ char, index: [...element.content].slice(0, index).join('').length })).filter(item => !/\s/.test(item.char));
  const angle = element.rotation * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
  const fx = element.flipHorizontal ? -1 : 1, fy = element.flipVertical ? -1 : 1;
  const toWorld = (p: Point) => ({ x: element.x + p.x * cos - p.y * sin, y: element.y + p.x * sin + p.y * cos });
  const result: DesignElement[] = [];
  for (let n = 0; n < pivots.length; n++) {
    const pivot = pivots[n], source = sources[n]; if (!source) continue;
    const style = richTextSpans(element.content.slice(source.index, source.index + source.char.length), element.textCharacterStyles, source.index)[0]?.style ?? {};
    const transform = element.textGlyphTransforms?.[pivot.key];
    const letter: DesignElement = {
      ...element, ...style, id: makeId(), content: source.char, layerName: `Letter ${pivot.label}`,
      textCharacterStyles: undefined, textKerningPairs: undefined, textGlyphTransforms: undefined, textStackFit: false,
      autoWidth: true, autoHeight: true, textFrameMode: 'point',
    };
    // Measure the single letter, then move its box so the letter lands where it was.
    const { patch, pivots: [own] } = await letterPivots(letter, imports);
    letter.width = patch.textLayoutWidth ?? patch.width ?? letter.width;
    letter.height = patch.textLayoutHeight ?? patch.height ?? letter.height;
    const shift = transform ? { x: transform.x * fx, y: transform.y * fy } : { x: 0, y: 0 };
    const target = { x: pivot.at.x + shift.x - (own?.at.x ?? 0), y: pivot.at.y + shift.y - (own?.at.y ?? 0) };
    Object.assign(letter, toWorld(target));
    if (transform && (transform.rotation || transform.scaleX !== 1 || transform.scaleY !== 1)) letter.textGlyphTransforms = { 'letter-0': { ...transform, x: 0, y: 0 } };
    result.push(letter);
  }
  if (!result.length) throw new Error('Type some letters first.');
  return result;
}
