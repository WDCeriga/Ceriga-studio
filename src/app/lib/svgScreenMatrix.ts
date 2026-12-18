/**
 * Safari / iPad: SVG getScreenCTM() can disagree with pointer clientX/clientY when the SVG sits inside
 * CSS-transformed, scrolled or page-zoomed HTML (WebKit long-standing bug). Every drawing tool maps the pen
 * through getScreenCTM, so on iPad strokes landed away from the Pencil. This rebuilds the outer <svg>'s
 * screen matrix from its on-screen box and viewBox (measured the same way as the pointer), and keeps
 * WebKit's own inner part (outer svg -> element), which is correct. Other browsers are left alone.
 */
type Patchable = SVGGraphicsElement & { getScreenCTM(): DOMMatrix | null };

function outerSvg(element: SVGElement): SVGSVGElement | null {
  let svg: SVGSVGElement | null = element instanceof SVGSVGElement ? element : element.ownerSVGElement;
  while (svg?.ownerSVGElement) svg = svg.ownerSVGElement;
  return svg;
}

/** Screen matrix of an outer <svg> from its box, viewBox and preserveAspectRatio; null when it is rotated or skewed. */
export function rootScreenMatrix(svg: SVGSVGElement, native: DOMMatrix | null): DOMMatrix | null {
  // Rotated, skewed or mirrored outer svgs keep the native matrix; the box alone cannot describe them.
  if (native && (Math.abs(native.b) > 1e-6 || Math.abs(native.c) > 1e-6 || native.a < 0 || native.d < 0)) return null;
  const rect = svg.getBoundingClientRect();
  const left = rect.left, top = rect.top, width = rect.width, height = rect.height;
  if (width < 1 || height < 1) return null;
  const view = svg.viewBox?.baseVal;
  if (!view || view.width <= 0 || view.height <= 0) { const w = svg.clientWidth || width, h = svg.clientHeight || height; return new DOMMatrix([width / w, 0, 0, height / h, left, top]); }
  const ratio = svg.preserveAspectRatio?.baseVal;
  let scaleX = width / view.width, scaleY = height / view.height, offsetX = 0, offsetY = 0;
  if (ratio && ratio.align !== SVGPreserveAspectRatio.SVG_PRESERVEASPECTRATIO_NONE) {
    const scale = ratio.meetOrSlice === SVGPreserveAspectRatio.SVG_MEETORSLICE_SLICE ? Math.max(scaleX, scaleY) : Math.min(scaleX, scaleY);
    scaleX = scaleY = scale;
    const align = ratio.align;
    const xMid = [3, 6, 9].includes(align), xMax = [4, 7, 10].includes(align);
    const yMid = [5, 6, 7].includes(align), yMax = [8, 9, 10].includes(align);
    offsetX = xMid ? (width - view.width * scale) / 2 : xMax ? width - view.width * scale : 0;
    offsetY = yMid ? (height - view.height * scale) / 2 : yMax ? height - view.height * scale : 0;
  }
  return new DOMMatrix([scaleX, 0, 0, scaleY, left + offsetX - view.x * scaleX, top + offsetY - view.y * scaleY]);
}

let installed = false;
export function installSvgScreenMatrixFix(force = false) {
  if (installed || typeof window === 'undefined' || typeof SVGGraphicsElement === 'undefined') return;
  const webkit = navigator.vendor === 'Apple Computer, Inc.';
  if (!webkit && !force) return;
  const proto = SVGGraphicsElement.prototype as unknown as Patchable;
  const native = proto.getScreenCTM;
  if (typeof native !== 'function') return;
  installed = true;
  if (force) (window as unknown as { __nativeScreenCTM?: unknown }).__nativeScreenCTM = native;
  proto.getScreenCTM = function patched(this: Patchable) {
    const own = native.call(this);
    try {
      const root = outerSvg(this);
      if (!root || !own) return own;
      const rootNative = root === this ? own : native.call(root as unknown as Patchable);
      const fixed = rootScreenMatrix(root, rootNative);
      if (!fixed || !rootNative) return own;
      if (root === this) return fixed;
      // Inner part (outer svg -> this element) from WebKit's own matrices; the faulty HTML offset cancels out.
      return fixed.multiply(rootNative.inverse().multiply(own));
    } catch {
      return own;
    }
  };
}
