import type { DesignElement } from '../../PrintStudioEditor';
import { vectorPaths } from '../../../../lib/artworkClipping';
import { createOverlap, NoCrossing } from './overlap';

/**
 * What happens where artwork crosses. Everything here is live: the objects stay whole, words stay typeable,
 * and moving either one moves the effect. `front` is the top object; `behind` is everything it crosses.
 */
export const OVERLAP_MODES = [
  { id: 'none', label: 'Normal', hint: 'The top one covers the rest' },
  { id: 'colour', label: 'New colour', hint: 'Its own colour where they cross' },
  { id: 'through', label: 'Show through', hint: 'What is behind comes to the front where they cross' },
  { id: 'gap', label: 'Gap around', hint: 'A clear gap round the top one' },
  { id: 'hollow', label: 'Cut both', hint: 'Empty where they cross' },
  { id: 'inside', label: 'Only inside', hint: 'The top one shows only inside the rest' },
  { id: 'mix', label: 'Mix inks', hint: 'Colours darken like overprinted ink' },
  { id: 'invert', label: 'Invert', hint: 'Opposite colours where they cross' },
] as const;
export type OverlapMode = typeof OVERLAP_MODES[number]['id'];
type FontImports = { family: string; dataUrl: string }[];

const VECTOR = new Set(['text', 'shape', 'group', 'customArea']);
/** Pictures and brush drawings can be cut, but have no outline of their own to cut with. */
export const canShapeOverlap = (element?: DesignElement) => Boolean(element && VECTOR.has(element.type) && !element.shapeBrush && !element.tracingReference && !element.overlapOf && !element.customAreaPattern && !element.canvasBackdrop);
const canJoin = (element?: DesignElement) => Boolean(element && !element.hidden && !element.locked && !element.overlapOf && !element.canvasBackdrop && !element.canvasTexture && !element.patternTarget && !element.tracingReference);

/** Which modes suit these objects, and why not when none do. */
export function overlapParts(elements: DesignElement[], ids: string[]): { front: DesignElement; behind: DesignElement[]; modes: OverlapMode[] } | null {
  const picked = elements.filter(element => ids.includes(element.id) && canJoin(element));
  if (picked.length < 2 || picked.some(element => (element.side ?? 'front') !== (picked[0]!.side ?? 'front'))) return null;
  const front = picked[picked.length - 1]!, behind = picked.slice(0, -1), frontCuts = canShapeOverlap(front), backCuts = behind.every(canShapeOverlap);
  const modes = OVERLAP_MODES.map(mode => mode.id).filter(id => id === 'none' || id === 'mix' || id === 'invert' || (id === 'through' || id === 'inside' ? backCuts : id === 'gap' ? frontCuts : frontCuts && backCuts));
  return { front, behind, modes: modes.filter(id => id !== 'colour' || [front, ...behind].every(item => item.type !== 'customArea')) };
}

const without = (list: string[] | undefined, gone: Set<string>) => list?.filter(id => !gone.has(id));
function uncut(element: DesignElement, gone: Set<string>): DesignElement {
  if (!element.cutOut?.ids.some(id => gone.has(id))) return element;
  const ids = without(element.cutOut.ids, gone)!;
  return { ...element, cutOut: ids.length ? { ...element.cutOut, ids } : undefined };
}
const clips = (element: DesignElement) => element.clipToArtworkIds ?? (element.clipToArtworkId ? [element.clipToArtworkId] : []);
const linked = (element: DesignElement, front: string, behind: Set<string>) => Boolean(element.overlapOf && (element.overlapOf.a === front && behind.has(element.overlapOf.b) || element.overlapOf.b === front && behind.has(element.overlapOf.a)));

export function clearOverlap(elements: DesignElement[], frontId: string, behindIds: string[]): DesignElement[] {
  const behind = new Set(behindIds), only = new Set([frontId]);
  return elements.filter(element => !linked(element, frontId, behind)).map(element => {
    if (behind.has(element.id)) return uncut(element, only);
    if (element.id !== frontId) return element;
    const next = uncut(element, behind);
    return { ...next, ...(clips(next).some(id => behind.has(id)) ? { clipToArtworkId: undefined, clipToArtworkIds: undefined, clipToRegionKey: undefined } : {}), ...(next.artworkBlendMode === 'multiply' || next.artworkBlendMode === 'difference' ? { artworkBlendMode: undefined } : {}) };
  });
}

/** The mode these objects use now; null when they are set differently from each other. */
export function overlapModeOf(elements: DesignElement[], front: DesignElement, behind: DesignElement[]): OverlapMode | null {
  const ids = new Set(behind.map(element => element.id)), all = (test: (element: DesignElement) => boolean) => behind.length > 0 && behind.every(test);
  const over = all(element => Boolean(front.cutOut?.ids.includes(element.id))), under = all(element => Boolean(element.cutOut?.ids.includes(front.id)));
  if (over && under) return 'hollow';
  if (over) return 'through';
  if (under) return 'gap';
  if (clips(front).some(id => ids.has(id))) return 'inside';
  if (elements.some(element => linked(element, front.id, ids))) return 'colour';
  if (front.artworkBlendMode === 'multiply') return 'mix';
  if (front.artworkBlendMode === 'difference') return 'invert';
  return front.cutOut?.ids.some(id => ids.has(id)) || behind.some(element => element.cutOut?.ids.includes(front.id)) ? null : 'none';
}

/** Changes how the chosen objects cross. The new-colour mode returns the piece it made, ready to recolour. */
export async function applyOverlap(elements: DesignElement[], ids: string[], mode: OverlapMode, options: { gap?: number; colour?: string; fonts?: FontImports } = {}): Promise<{ elements: DesignElement[]; selectedId: string }> {
  const parts = overlapParts(elements, ids);
  if (!parts) throw new Error('Choose two or more objects on the same side that are not locked.');
  if (!parts.modes.includes(mode)) throw new Error('Pictures and brush drawings have no outline to cut with. Choose words or shapes for this.');
  const { front, behind } = parts, frontId = front.id, behindIds = behind.map(element => element.id);
  let next = clearOverlap(elements, frontId, behindIds), selectedId = frontId;
  const patch = (id: string, change: (element: DesignElement) => Partial<DesignElement>) => { next = next.map(element => element.id === id ? { ...element, ...change(element) } : element); };
  const cut = (id: string, by: string[], gap?: number) => patch(id, element => ({ cutOut: { ids: [...new Set([...(element.cutOut?.ids ?? []), ...by])], ...(gap ?? element.cutOut?.gap ? { gap: gap ?? element.cutOut?.gap } : {}) } }));
  if (mode === 'through' || mode === 'hollow') cut(frontId, behindIds, options.gap);
  if (mode === 'hollow') behindIds.forEach(id => cut(id, [frontId], options.gap));
  if (mode === 'gap') { const gap = options.gap ?? Math.max(1, Math.round(Math.min(front.width, front.height) * .025 * 10) / 10); behindIds.forEach(id => cut(id, [frontId], gap)); }
  if (mode === 'inside') {
    if (behind.some(element => clips(element).includes(frontId))) throw new Error('These two already sit inside each other. Set them back to Normal first.');
    patch(frontId, () => ({ clipToArtworkId: behindIds[0], clipToArtworkIds: behindIds.length > 1 ? behindIds : undefined, clipToRegionKey: undefined, artworkClipPaths: undefined }));
  }
  if (mode === 'mix' || mode === 'invert') patch(frontId, () => ({ artworkBlendMode: mode === 'mix' ? 'multiply' : 'difference' }));
  if (mode === 'colour') {
    const made: string[] = [];
    for (const element of behind) { const id = crypto.randomUUID(); try { next = await createOverlap(next, [element.id, frontId], id, options.fonts); made.push(id); } catch (reason) { if (!(reason instanceof NoCrossing)) throw reason; } }
    if (!made.length) throw new Error('Move them so they cross, then try again.');
    selectedId = made[0]!;
    // Several crossings start in one colour, so they read as one idea.
    const colour = options.colour ?? next.find(element => element.id === made[0])!.shapeFillColor!;
    made.forEach(id => patch(id, () => ({ color: colour, shapeFillColor: colour })));
  }
  return { elements: next, selectedId };
}

const box = (element: DesignElement) => { const angle = element.rotation * Math.PI / 180, w = (Math.abs(Math.cos(angle)) * element.width + Math.abs(Math.sin(angle)) * element.height) / 2, h = (Math.abs(Math.sin(angle)) * element.width + Math.abs(Math.cos(angle)) * element.height) / 2; return { left: element.x - w, right: element.x + w, top: element.y - h, bottom: element.y + h }; };
/** Everything under this object that it crosses, so one selected object is enough. */
export function crossedBy(elements: DesignElement[], front: DesignElement): DesignElement[] {
  const mine = box(front);
  return elements.slice(0, Math.max(0, elements.findIndex(element => element.id === front.id))).filter(element => canJoin(element) && VECTOR.has(element.type) && canShapeOverlap(element) && (element.side ?? 'front') === (front.side ?? 'front') && (other => mine.left < other.right && mine.right > other.left && mine.top < other.bottom && mine.bottom > other.top)(box(element)));
}
export const hasOutline = (element: DesignElement) => canShapeOverlap(element) && vectorPaths(element).length > 0;
