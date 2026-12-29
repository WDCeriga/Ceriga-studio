import type { DesignElement } from '../../PrintStudioEditor';

/** Where a touch falls on the picture, 0–1 across and down, whatever its turn, flip or the canvas zoom. */
export function picturePoint(node: HTMLElement, element: Pick<DesignElement, 'rotation' | 'flipHorizontal' | 'flipVertical'>, event: { clientX: number; clientY: number }) {
  const rect = node.getBoundingClientRect(), angle = element.rotation * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle), size = getComputedStyle(node), w = parseFloat(size.width) || node.offsetWidth, h = parseFloat(size.height) || node.offsetHeight;
  const scale = rect.width / (Math.abs(cos) * w + Math.abs(sin) * h) || 1, dx = (event.clientX - rect.left - rect.width / 2) / scale, dy = (event.clientY - rect.top - rect.height / 2) / scale;
  const x = (dx * cos + dy * sin) / w, y = (-dx * sin + dy * cos) / h;
  return { x: (element.flipHorizontal ? -x : x) + .5, y: (element.flipVertical ? -y : y) + .5 };
}
