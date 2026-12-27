import type { Point } from './designGeometry';

const hitTests = new WeakMap<HTMLElement, (point: Point) => boolean>();

export function registerArtworkHitTest(root: HTMLElement, test: (point: Point) => boolean) {
  hitTests.set(root, test);
  return () => { if (hitTests.get(root) === test) hitTests.delete(root); };
}

/** Test each layer's visible selection bounds in stacking order. */
export function artworkAtPoint(zone: HTMLElement, clientX: number, clientY: number): HTMLElement | null {
  const physicalSurface = Boolean(zone.closest('[data-shared-surface-editor]'));
  const layers = Array.from(zone.querySelectorAll<HTMLElement>('[data-print-id]'));
  let gap: HTMLElement | null = null;
  layers.sort((a, b) => physicalSurface && a.dataset.artworkType !== b.dataset.artworkType && (a.dataset.artworkType === 'text' || b.dataset.artworkType === 'text')
    ? (a.dataset.artworkType === 'text' ? 1 : -1)
    : (Number(getComputedStyle(a).zIndex) || 0) - (Number(getComputedStyle(b).zIndex) || 0));
  for (const layer of layers.reverse()) {
    const style = getComputedStyle(layer);
    if (layer.hasAttribute('data-tracing-reference') || layer.hasAttribute('data-artwork-hit-disabled') || style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) continue;
    if (!hitTests.get(layer)?.({ x: clientX, y: clientY })) continue;
    // The empty space inside a group must not cover the artwork behind it.
    if (layer.dataset.artworkType === 'group' && layer.querySelector('[data-group-child]') && !groupShapeAtPoint(layer, clientX, clientY)) { gap ??= layer; continue; }
    return layer;
  }
  return gap;
}

export function alphaContains(image: ImageData, x: number, y: number): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= 1 || y >= 1) return false;
  return image.data[(Math.floor(y * image.height) * image.width + Math.floor(x * image.width)) * 4 + 3] >= 8;
}

const PICK_SLACK = 4;
const near = (box: DOMRect, x: number, y: number, slack: number) => x >= box.left - slack && x <= box.right + slack && y >= box.top - slack && y <= box.bottom + slack;

/** Whether this child of a group is really painted at the point. Words and pictures count as their whole frame. */
function paintedAt(host: HTMLElement, x: number, y: number, slack: number): boolean {
  if (!near(host.getBoundingClientRect(), x, y, slack + 24)) return false;
  for (const solid of host.querySelectorAll('img, image, text, foreignObject')) if (!solid.closest('defs, clipPath, mask, pattern') && near(solid.getBoundingClientRect(), x, y, slack)) return true;
  const points = slack ? [[-slack, 0], [slack, 0], [0, -slack], [0, slack]] : [[0, 0]];
  for (const shape of host.querySelectorAll<SVGGeometryElement>('path, rect, circle, ellipse, polygon, polyline, line')) {
    if (shape.closest('defs, clipPath, mask, pattern') || !near(shape.getBoundingClientRect(), x, y, slack + 24)) continue;
    const matrix = shape.getScreenCTM()?.inverse(), style = getComputedStyle(shape); if (!matrix) continue;
    if (points.some(([dx, dy]) => { const point = new DOMPoint(x + dx, y + dy).matrixTransform(matrix); return (style.fill !== 'none' && shape.isPointInFill(point)) || (style.stroke !== 'none' && shape.isPointInStroke(point)); })) return true;
  }
  for (const canvas of host.querySelectorAll('canvas')) {
    const box = canvas.getBoundingClientRect(), context = canvas.getContext('2d'); if (!context || !box.width || !box.height) continue;
    for (const [dx, dy] of points) {
      const px = Math.floor((x + dx - box.left) / box.width * canvas.width), py = Math.floor((y + dy - box.top) / box.height * canvas.height);
      if (px < 0 || py < 0 || px >= canvas.width || py >= canvas.height) continue;
      try { if (context.getImageData(px, py, 1, 1).data[3]) return true; } catch { return true; /* A canvas that cannot be read counts as solid. */ }
    }
  }
  return false;
}

/** The part of a group under the pointer, topmost first: exactly there, or else a thin line right beside it. */
export function groupShapeAtPoint(root: HTMLElement, clientX: number, clientY: number): string | null {
  const hosts = Array.from(root.querySelectorAll<HTMLElement>('[data-group-child]')).filter(host => host.parentElement?.closest('[data-group-child], [data-print-id]') === root).reverse();
  const byId = new Map(hosts.map(host => [host.dataset.groupChild!, host]));
  for (const slack of [0, PICK_SLACK]) for (const host of hosts) {
    // Shading held inside another shape can only be picked where that shape is.
    if (paintedAt(host, clientX, clientY, slack) && (host.dataset.clippedBy ?? '').split(' ').filter(Boolean).every(id => !byId.has(id) || paintedAt(byId.get(id)!, clientX, clientY, 0))) return host.dataset.groupChild!;
  }
  return null;
}
