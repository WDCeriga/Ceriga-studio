import { useSyncExternalStore } from 'react';
import type { DesignElement } from '../../PrintStudioEditor';
import { CUT_LOOKS, SYSTEM_LOOKS, lookSettings, lookStack } from '../../../../lib/imageFilters';
import { inkOf, inkPatch, isInkable } from './sharedProperties';

/** Copy how one object looks onto others, and find the objects that share a colour, font or kind. */
type Key = keyof DesignElement;
const COMMON: Key[] = ['opacity', 'artworkBlendMode', 'artworkFade', 'shadowBlur', 'shadowColor', 'shadowOffsetX', 'shadowOffsetY', 'shadowOpacity', 'shadowEdge', 'artworkFinish', 'printMethod'];
const OWN: Partial<Record<DesignElement['type'], Key[]>> = {
  text: ['color', 'fontFamily', 'fontId', 'fontPostscriptName', 'fontDisplayName', 'fontAxes', 'fontFeatures', 'fontStyle', 'fontWeight', 'textTransform', 'letterSpacing', 'lineSpacing', 'textFillMode', 'textUnderline', 'textStrikethrough', 'textAppearance', 'textEffects', 'textShadowEnabled', 'borderWidth', 'borderColor'],
  shape: ['color', 'shapeFilled', 'shapeFillColor', 'shapeStrokeColor', 'borderWidth', 'shapeStrokeStyle', 'shapeStrokeCap', 'shapeStrokeJoin', 'shapeStrokeAlign', 'shapeDashLength', 'shapeDashGap', 'shapeOutlineAccent', 'artworkAppearance', 'shapeEffects', 'colourField', 'shapeDistort'],
  drawing: ['color', 'shapeEffects'],
  image: ['color', 'filterBrightness', 'filterContrast', 'filterSaturate', 'filterBlur', 'filterExposure', 'filterTemperature', 'filterTint', 'filterHighlights', 'filterHue'] as Key[],
  pattern: ['color', 'patternColors', 'patternScale', 'patternRotation', 'patternCount', 'patternThickness'],
};
const pick = (element: DesignElement, keys: Key[]) => Object.fromEntries(keys.map(key => [key, structuredClone(element[key])])) as Partial<DesignElement>;

/** The patch that makes `target` look like `source`. Words, shape, size and position never change. */
export function stylePatch(source: DesignElement, target: DesignElement): Partial<DesignElement> {
  const common = pick(source, COMMON);
  // A print method belongs to the kind of artwork: fabric prints must not land on a placed graphic.
  if (source.patternTarget || target.patternTarget || source.patternCoverage || target.patternCoverage) delete common.printMethod;
  if (source.type === target.type) {
    const own = pick(source, OWN[source.type] ?? []);
    if (source.type === 'pattern' && source.content !== target.content) for (const key of ['patternScale', 'patternRotation', 'patternCount', 'patternThickness'] as Key[]) delete own[key];
    if (source.type === 'image') {
      // Looks and grading carry over. Cut-outs, picture-specific recolours and ink layers belong to the picture itself.
      const personal = (id: string) => (CUT_LOOKS as string[]).includes(id) || (SYSTEM_LOOKS as string[]).includes(id);
      own.imageFilter = lookSettings([...lookStack(target.imageFilter).filter(look => personal(look.id)), ...lookStack(source.imageFilter).filter(look => !personal(look.id))]);
      const { cutout: _cutout, recolour: _recolour, ...grade } = source.imageGrade ?? {}, kept = { ...grade, ...(target.imageGrade?.cutout ? { cutout: target.imageGrade.cutout } : {}), ...(target.imageGrade?.recolour ? { recolour: target.imageGrade.recolour } : {}) };
      own.imageGrade = Object.keys(kept).length ? structuredClone(kept) : undefined;
    }
    if (source.type === 'text') own.textCharacterStyles = undefined;
    return { ...common, ...own };
  }
  return { ...common, ...(isInkable(source) && isInkable(target) ? inkPatch(target, inkOf(source)) : {}) };
}
export const canPasteStyle = (element: DesignElement) => !element.locked && !element.tracingReference && element.type !== 'distress';
export function pasteStyle(elements: DesignElement[], ids: string[], source: DesignElement): DesignElement[] {
  return elements.map(element => ids.includes(element.id) && canPasteStyle(element) ? { ...element, ...stylePatch(source, element) } : element);
}

let copied: DesignElement | null = null;
const listeners = new Set<() => void>();
export function copyStyle(element: DesignElement) { copied = structuredClone(element); listeners.forEach(listener => listener()); }
export const copiedStyle = () => copied;
export const useCopiedStyle = () => useSyncExternalStore(listener => { listeners.add(listener); return () => listeners.delete(listener); }, copiedStyle, copiedStyle);

export type Similar = 'colour' | 'font' | 'kind';
export const SIMILAR_LABELS: Record<Similar, string> = { colour: 'Same colour', font: 'Same font', kind: 'Same kind' };
const same = (by: Similar, a: DesignElement, b: DesignElement) => by === 'kind' ? a.type === b.type
  : by === 'font' ? a.type === 'text' && b.type === 'text' && (a.fontFamily ?? 'Inter') === (b.fontFamily ?? 'Inter')
  : isInkable(a) && isInkable(b) && inkOf(a).toLowerCase() === inkOf(b).toLowerCase();
/** Visible, unlocked objects on the same side that match, the chosen one included. */
export const similarTo = (elements: DesignElement[], element: DesignElement, by: Similar) => elements.filter(item =>
  !item.hidden && !item.locked && !item.tracingReference && !item.patternTarget && (item.side ?? 'front') === (element.side ?? 'front') && same(by, element, item)).map(item => item.id);
export const similarChoices = (element: DesignElement): Similar[] => [...(isInkable(element) ? ['colour' as const] : []), ...(element.type === 'text' ? ['font' as const] : []), 'kind'];
