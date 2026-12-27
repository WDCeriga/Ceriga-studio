import type { DesignElement } from '../../PrintStudioEditor';
import { artworkClipStyle, hiddenUnderCrossing } from '../../../../lib/artworkClipping';

const clips = (element: DesignElement) => element.clipToArtworkIds ?? (element.clipToArtworkId ? [element.clipToArtworkId] : []);

/**
 * A drag moves layers on the page without redrawing them. Artwork that is cut or masked by something in the drag
 * has to follow it, and nothing else should be touched.
 */
export function dragLinks(elements: DesignElement[], moving: Set<string>, roots: Map<string | undefined, HTMLElement>) {
  const linked = elements.filter(element => [...clips(element), ...(element.cutOut?.ids ?? [])].some(id => moving.has(id) !== moving.has(element.id)) || hiddenUnderCrossing(element, elements).some(id => moving.has(id) !== moving.has(element.id)));
  const pieces = elements.filter(element => element.overlapOf && !moving.has(element.id) && (moving.has(element.overlapOf.a) || moving.has(element.overlapOf.b)));
  const masks = linked.flatMap(element => { const node = roots.get(element.id)?.querySelector<HTMLElement>('[data-artwork-clipped]'); return node ? [{ element, node, was: node.style.maskImage, turn: 0 }] : []; });
  // A crossing being pulled apart is hidden until its new shape is known, so nothing should be cut away for it either.
  const split = new Set(pieces.filter(piece => moving.has(piece.overlapOf!.a) !== moving.has(piece.overlapOf!.b)).map(piece => piece.id));
  let over = false;
  return {
    move(dx: number, dy: number) {
      const rows = masks.length ? elements.map(element => moving.has(element.id) ? { ...element, x: element.x + dx, y: element.y + dy } : split.has(element.id) ? { ...element, hidden: true } : element) : [];
      for (const mask of masks) {
        const now = rows.find(row => row.id === mask.element.id)!, image = String(artworkClipStyle(now, rows)?.maskImage ?? ''), url = /^url\("(.*)"\)$/s.exec(image)?.[1], turn = ++mask.turn;
        if (!url) { mask.node.style.maskImage = 'none'; continue; }
        // Swapped only once it is ready, so the artwork never blinks.
        const picture = new Image(); picture.src = url;
        void picture.decode().then(() => { if (!over && turn === mask.turn) mask.node.style.maskImage = image; }, () => undefined);
      }
      for (const piece of pieces) {
        const root = roots.get(piece.id); if (!root) continue;
        if (moving.has(piece.overlapOf!.a) && moving.has(piece.overlapOf!.b)) root.style.translate = `${dx}px ${dy}px`;
        // Its new shape is worked out when the drag ends.
        else root.style.visibility = 'hidden';
      }
    },
    end(keep: boolean) {
      over = true;
      if (!keep) for (const mask of masks) mask.node.style.maskImage = mask.was;
      for (const piece of pieces) { const root = roots.get(piece.id); if (root) { root.style.translate = ''; root.style.visibility = ''; } }
    },
  };
}
