import type { DesignElement } from '../components/builder/PrintStudioEditor';
import type { SurfaceArtwork } from './artworkSurface';

/** Place section colour below the weave and folded ends of the label. */
export function arrangeLabelSections(value: SurfaceArtwork): SurfaceArtwork {
  if (value.surface.kind !== 'label' && value.surface.kind !== 'tagFace') return value;
  const sectionIds = new Set(value.document.frames.filter(frame => frame.leaderId).map(frame => frame.id));
  if(!sectionIds.size&&!value.document.revision&&value.document.elements.every(element=>element.svgPrecision))return value;
  // A new outline may replace a rectangle with an ellipse after text was saved.
  // Its fabric must remain below content even when there are no colour sections.
  const elements = value.document.elements.map(element =>
    element.frameId && sectionIds.has(element.frameId) && element.surfaceRole !== 'frame' && !element.followSection
      ? { ...element, frameId: undefined } : element);
  const rank = (element: DesignElement) => {
    if (element.surfaceRole === 'frame') return 1;
    if (element.svgPrecision?.parents.some(parent => 'data-label-fabric' in parent.attrs)) {
      const overlay = element.svgPrecision.parents.some(parent => 'opacity' in parent.attrs) ||
        element.svgPrecision.node.attrs.fill?.startsWith('url(');
      return overlay ? 2 : 0;
    }
    return element.surfaceRole === 'border' ? 4 : 3;
  };
  return {
    ...value,
    document: { ...value.document, elements: [...elements].sort((a, b) => rank(a) - rank(b)),
      frames: value.document.frames.map(frame => ({
        ...frame, artworks: frame.artworks.filter(id => {
          const element = elements.find(item => item.id === id);
          return element && (!sectionIds.has(frame.id) || element.frameId === frame.id);
        }),
      })),
    },
  };
}
