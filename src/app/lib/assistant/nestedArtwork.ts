import type { DesignElement } from '../../components/builder/PrintStudioEditor';
import { ArtworkOpError, type ArtworkResult } from './artworkOps';

/** Tools that change one object. They work the same on a shape inside a part as on a layer of its own. */
export const NESTED_TOOLS = new Set(['update_object', 'apply_effect', 'apply_image_filter', 'edit_artwork_finish', 'edit_artwork_brush', 'edit_artwork_properties', 'paint_artwork_wear']);
/** Structure edits that keep one object as one object. Anything that adds or removes layers stays at the top level. */
export const NESTED_STRUCTURE = new Set(['warp', 'perspective', 'fade', 'flip', 'path', 'repeat', 'release-repeat']);

const holds = (element: DesignElement, id: string): boolean => Boolean(element.children?.some(child => child.id === id || holds(child, id)));
/** The list an object lives in: the canvas, or the inside of its part. */
export function artworkSiblings(elements: DesignElement[], id: string | undefined): DesignElement[] {
  if (!id || elements.some(item => item.id === id)) return elements;
  const owner = elements.find(item => holds(item, id));
  return owner ? artworkSiblings(owner.children!, id) : elements;
}
/** Runs an edit where the object lives and puts the result back, leaving everything around it alone. */
export async function editNested(elements: DesignElement[], id: string | undefined, run: (list: DesignElement[]) => ArtworkResult | Promise<ArtworkResult>): Promise<ArtworkResult> {
  const owner = !id || elements.some(item => item.id === id) ? undefined : elements.find(item => holds(item, id));
  if (!owner) return run(elements);
  if (owner.locked) throw new ArtworkOpError(`${owner.layerName ?? 'That part'} is locked. Unlock it first.`);
  const inner = await editNested(owner.children!, id, run);
  return { ...inner, elements: elements.map(item => item === owner ? { ...owner, children: inner.elements } : item), selectedId: owner.id };
}
/** An effect asked for on a whole part goes on every shape and word in it, each still adjustable by itself. */
export function effectOnPart(elements: DesignElement[], id: string, run: (list: DesignElement[], id: string) => ArtworkResult): ArtworkResult | null {
  const part = artworkSiblings(elements, id).find(item => item.id === id);
  if (part?.type !== 'group' || part.locked) return null;
  const takes = (child: DesignElement) => !child.locked && ['shape', 'text', 'drawing'].includes(child.type);
  let count = 0, last: ArtworkResult | undefined;
  const visit = (group: DesignElement): DesignElement => ({ ...group, children: group.children?.map(child => {
    if (child.type === 'group' && !child.locked) return visit(child);
    if (!takes(child)) return child;
    last = run([child], child.id); count++; return last.elements[0];
  }) });
  const next = visit(part);
  if (!count) return null;
  const put = (list: DesignElement[]): DesignElement[] => list.map(item => item === part ? next : item.children && holds(item, id) ? { ...item, children: put(item.children) } : item);
  return { elements: put(elements), selectedId: id, summary: `${last!.summary.split(' to ')[0].split(' from ')[0]} on ${count} shape${count === 1 ? '' : 's'} of ${part.layerName ?? 'the part'}`, data: { id, shapes: count } };
}
