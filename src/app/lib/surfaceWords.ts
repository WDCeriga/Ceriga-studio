import type { DesignElement } from '../components/builder/PrintStudioEditor';
import type { GarmentLabel, LabelBlockKey } from '../data/garmentLabels';
import type { SurfaceArtwork } from './artworkSurface';

/** Words on a label that come from its details: brand, size, fabric and so on. */
export interface SurfaceField { key: LabelBlockKey; /** The label's detail when these words were placed. */ value: string; /** The words as placed. Once retyped on the label they stay as typed. */ words: string }
export const labelWord = (label: GarmentLabel, key: LabelBlockKey) => String((label as unknown as Record<string, unknown>)[key] ?? '');

let context: CanvasRenderingContext2D | null | undefined;
/** Width of words at size 1. */
export function measureWords(words: string, font: string, weight = 400, italic = false) {
  context ??= typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  if (!context) return words.length * .62;
  context.font = `${italic ? 'italic ' : ''}${weight} 100px "${font}"`;
  return Math.max(.1, context.measureText(words).width / 100);
}
/** The three weights the canvas and the print files share: regular, the usual semi-bold, and bold. */
export const savedWeight = (weight: number): Pick<DesignElement, 'fontWeight'> => weight < 500 ? { fontWeight: 'normal' } : weight > 650 ? { fontWeight: 'bold' } : {};
export const shownWeight = (weight: DesignElement['fontWeight']) => weight === 'normal' ? 400 : weight === 'bold' ? 700 : 600;
/** New words in the same place and style, made smaller only when they would no longer fit. */
export function refitWords(element: DesignElement, words: string, surface: { width: number; height: number }): DesignElement {
  const size = element.fontSize ?? 3, track = element.letterSpacing ?? 0, wide = size * (measureWords(words || ' ', element.fontFamily ?? 'Inter', shownWeight(element.fontWeight)) + .3) + track * Math.max(0, words.length - 1);
  const turned = Math.abs(element.rotation) % 180 === 90, room = Math.max(element.width, (turned ? surface.height : surface.width) * .86), scale = Math.min(1, room / wide), width = Math.min(room, wide), shift = turned ? 0 : element.textAlign === 'left' ? (width - element.width) / 2 : element.textAlign === 'right' ? -(width - element.width) / 2 : 0;
  return { ...element, content: words, layerName: words.slice(0, 32) || element.layerName, x: element.x + shift, width, ...(scale < 1 ? { fontSize: size * scale, letterSpacing: track * scale } : {}) };
}
/** Words placed by a design follow the label's details, wherever those are changed. */
export function followLabelWords(value: SurfaceArtwork, label: GarmentLabel): SurfaceArtwork {
  let changed = false;
  const elements = value.document.elements.map(element => {
    const field = element.surfaceField; if (!field || element.type !== 'text') return element;
    const now = labelWord(label, field.key); if (now === field.value || element.content !== field.words) return element;
    changed = true; return { ...refitWords(element, now, value.surface), surfaceField: { key: field.key, value: now, words: now } };
  });
  return changed ? { ...value, document: { ...value.document, elements } } : value;
}
