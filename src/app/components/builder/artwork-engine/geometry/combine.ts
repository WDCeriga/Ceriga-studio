import clipping, { type MultiPolygon } from 'polygon-clipping';
import type { DesignElement } from '../../PrintStudioEditor';
import { createBoolean, type BooleanOperation } from '../../../../lib/booleanArtwork';
import { fitPenPath, pathOperationIssue, pathPolygons, shapeWorldPath } from '../../../../lib/artworkPathOperations';
import { selectionChangesStacking } from '../../../../lib/designGroups';
import { builderPieces, rebuildFromPieces } from './shapeBuilder';
import { canOutlineLettering, outlineLettering } from '../../../../lib/editableLettering';
import { shapePathData, type ShapePath } from '../../../../lib/shapeGeometry';

/**
 * Combine (plan Phase 1, F.2). Friendly names over Pathfinder jargon; text joins in directly —
 * it is outlined behind the scenes and keeps its `letteringSource`, so nothing asks the user to convert first.
 */
/** These keep several shapes with their own colours; the rest make one live shape. */
export type SplitOperation = 'trim' | 'crop' | 'pieces';
export type CombineOperation = BooleanOperation | SplitOperation;
export const isSplit = (op: CombineOperation): op is SplitOperation => op === 'trim' || op === 'crop' || op === 'pieces';
export const COMBINE_OPS: { op: CombineOperation; label: string; hint: string }[] = [
  { op: 'join', label: 'Merge', hint: 'One shape from all of them' },
  { op: 'subtract', label: 'Cut out', hint: 'Top shapes cut the bottom one' },
  { op: 'subtract-back', label: 'Cut by back', hint: 'Bottom shapes cut the top one' },
  { op: 'intersect', label: 'Intersect', hint: 'Keep only where they overlap' },
  { op: 'exclude', label: 'Exclude', hint: 'Remove where they overlap' },
  { op: 'trim', label: 'Trim', hint: 'Remove hidden parts, keep every colour' },
  { op: 'crop', label: 'Crop', hint: 'Keep only what is inside the top shape' },
  { op: 'pieces', label: 'Split', hint: 'Separate shapes from every piece' },
];

/** Layers in between never block a combine: the chosen ones are brought together at the top-most one first. */
export function gatherForCombine(elements: DesignElement[], ids: string[]): DesignElement[] {
  if (!selectionChangesStacking(elements, ids)) return elements;
  const chosen = elements.filter(element => ids.includes(element.id)), last = elements.indexOf(chosen[chosen.length - 1]!);
  return elements.flatMap((element, index) => index === last ? chosen : ids.includes(element.id) ? [] : [element]);
}

/** Trim, crop and split: several ordinary shapes, each in its own colour, that can go back to the originals. */
export function splitCombine(elements: DesignElement[], ids: string[], op: SplitOperation, newId: () => string): { elements: DesignElement[]; created: string[] } {
  if (op === 'pieces') return rebuildFromPieces(elements, ids, builderPieces(elements, ids), newId);
  const sources = elements.filter(element => ids.includes(element.id)), shapes = sources.map(element => pathPolygons(shapeWorldPath(element)));
  const builtFrom = { id: newId(), sources: sources.map(element => element.builtFrom ? { ...element, builtFrom: undefined } : element) };
  const kept = sources.flatMap((source, index): DesignElement[] => {
    if (op === 'crop' && index === sources.length - 1) return [];
    const above = shapes.slice(index + 1).filter(shape => shape.length);
    const left: MultiPolygon = op === 'crop' ? clipping.intersection(shapes[index]!, shapes[shapes.length - 1]!) : above.length ? clipping.difference(shapes[index]!, ...above) : shapes[index]!;
    const rings: ShapePath[] = left.flatMap(polygon => polygon.map(ring => ({ closed: true, nodes: ring.slice(0, -1).map(([x, y]) => ({ x, y })) })));
    if (!rings.length) return [];
    return [{ ...source, ...fitPenPath({ ...rings[0]!, subpaths: rings.slice(1) }), id: newId(), type: 'shape', content: 'custom-path', shapeGeometry: 'bounds', shapeFillRule: 'evenodd', rotation: 0, flipHorizontal: false, flipVertical: false, children: undefined, booleanOperation: undefined, booleanSourceKey: undefined, booleanStyleKey: undefined, drawingVectorSource: undefined, letteringSource: undefined, letteringParts: undefined, letteringPaints: undefined, shapeOperationSources: undefined, shapeOperationFrame: undefined, shapeParameters: undefined, shapeCornerRadius: 0, builtFrom } as DesignElement];
  });
  if (!kept.length) throw new Error('Nothing is left. Move the shapes so they overlap.');
  const first = elements.findIndex(element => ids.includes(element.id));
  return { elements: [...elements.slice(0, first), ...kept, ...elements.slice(first).filter(element => !ids.includes(element.id))], created: kept.map(element => element.id) };
}

type FontImports = { family: string; dataUrl: string }[];
const isText = (element: DesignElement) => element.type === 'text';

/** Text that can become outlines for combining (warped / vertical text stays out). */
export const isCombinableText = (element: DesignElement, imports: FontImports = []) =>
  isText(element) && !element.warp && !element.perspective && !element.verticalText && canOutlineLettering(element.fontFamily ?? 'Inter', imports);

/** Swap every combinable text layer in the selection for its outlined shape (same id, same place). */
export async function outlineTextForCombine(elements: DesignElement[], ids: string[], imports: FontImports = []): Promise<DesignElement[]> {
  // A filled shape's outline in the same colour adds nothing visually but would paint over knockouts (cut-out letters).
  const sameInk = (element: DesignElement) => element.type === 'shape' && element.shapeFilled && (element.borderWidth ?? 0) > 0
    && (element.shapeStrokeColor ?? element.color)?.toLowerCase() === (element.shapeFillColor ?? element.color)?.toLowerCase();
  elements = elements.map(element => ids.includes(element.id) && sameInk(element) ? { ...element, borderWidth: 0 } : element);
  const targets = elements.filter(element => ids.includes(element.id) && isCombinableText(element, imports));
  if (!targets.length) return elements;
  const outlined = new Map(await Promise.all(targets.map(async element => [element.id, { ...element, ...await outlineLettering(element, imports), shapeFilled: true, shapeFillColor: element.color, borderWidth: 0, layerName: element.layerName ?? `Text: ${element.content}` } as DesignElement] as const)));
  return elements.map(element => outlined.get(element.id) ?? element);
}

/** Why the selection can't combine, treating combinable text as if it were already outlined. */
export function combineIssue(elements: DesignElement[], ids: string[], imports: FontImports = []): string | null {
  const stand = elements.map(element => ids.includes(element.id) && isCombinableText(element, imports)
    ? { ...element, type: 'shape' as const, content: 'rect', shapeFilled: true } : element);
  return pathOperationIssue(gatherForCombine(stand, ids), ids);
}

export type CombinePreview = { op: CombineOperation; d: string; viewBox: string; parts?: { d: string; fill: string }[] } | { op: CombineOperation; empty: true };
const flatInk = (element: DesignElement) => { const ink = element.shapeFillColor ?? element.color ?? '#1f1f1d'; return /^#[\da-f]{6}$/i.test(ink) ? ink : '#1f1f1d'; };

/** Real result thumbnails for each operation (computed on prepared — outlined — elements). */
export function combinePreviews(prepared: DesignElement[], ids: string[]): CombinePreview[] {
  prepared = gatherForCombine(prepared, ids);
  return COMBINE_OPS.map(({ op }) => {
    try {
      if (isSplit(op)) {
        let count = 0;
        const made = splitCombine(prepared, ids, op, () => `combine-preview-${count++}`), pieces = made.elements.filter(element => made.created.includes(element.id));
        if (!pieces.length) return { op, empty: true };
        const left = Math.min(...pieces.map(item => item.x - item.width / 2)), top = Math.min(...pieces.map(item => item.y - item.height / 2)), w = Math.max(...pieces.map(item => item.x + item.width / 2)) - left, h = Math.max(...pieces.map(item => item.y + item.height / 2)) - top, pad = Math.max(w, h) * .06;
        const parts = pieces.map(item => ({ d: shapePathData(shapeWorldPath(item)), fill: flatInk(item) }));
        return { op, d: parts.map(part => part.d).join(''), parts, viewBox: `${left - pad} ${top - pad} ${w + pad * 2} ${h + pad * 2}` };
      }
      const result = createBoolean(prepared, ids, op, 'combine-preview').find(element => element.id === 'combine-preview');
      const path = result?.shapePath as ShapePath | undefined;
      if (!result || !path?.nodes.length) return { op, empty: true };
      const w = result.width, h = result.height, pad = Math.max(w, h) * .06;
      // shapePath is in 0–100 % of the element box; scale it to the element's aspect for the thumbnail.
      const scaled = (p: ShapePath): ShapePath => ({ ...p, nodes: p.nodes.map(n => ({ x: n.x * w / 100, y: n.y * h / 100, in: n.in && { x: n.in.x * w / 100, y: n.in.y * h / 100 }, out: n.out && { x: n.out.x * w / 100, y: n.out.y * h / 100 } })), subpaths: p.subpaths?.map(scaled) });
      return { op, d: shapePathData(scaled(path)), viewBox: `${-pad} ${-pad} ${w + pad * 2} ${h + pad * 2}` };
    } catch { return { op, empty: true }; }
  });
}
