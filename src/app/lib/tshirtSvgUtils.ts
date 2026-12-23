import svgpath from 'svgpath';
export function fabricLuminance(color: string): number {
  const expanded = color.replace(/^#([\da-f])([\da-f])([\da-f])$/i, '#$1$1$2$2$3$3');
  if (!/^#[\da-f]{6}$/i.test(expanded)) return 1;
  const channels = [1, 3, 5].map(offset => {
    const channel = parseInt(expanded.slice(offset, offset + 2), 16) / 255;
    return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
  });
  return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
}

function isDarkNeutralFabric(color: string): boolean {
  const expanded = color.replace(/^#([\da-f])([\da-f])([\da-f])$/i, '#$1$1$2$2$3$3');
  return /^#([\da-f]{2})\1\1$/i.test(expanded) && fabricLuminance(expanded) < .18;
}

export function constructionColor(fabric: string, preferred = '#141414'): string {
  if (!isDarkNeutralFabric(fabric)) return preferred;
  const background = fabricLuminance(fabric);
  const contrast = (color: string) => {
    const ink = fabricLuminance(color);
    return (Math.max(background, ink) + .05) / (Math.min(background, ink) + .05);
  };
  if (contrast(preferred) >= 3) return preferred;
  return contrast('#929292') > contrast('#242424') ? '#929292' : '#242424';
}

export function renderFabricSvg(raw: string, fill: string): string {
  const tinted = tintPotraceSvg(raw, fill);
  if (typeof DOMParser === 'undefined') return tinted;
  const parsed = new DOMParser().parseFromString(tinted, 'image/svg+xml');
  const fabric = parsed.querySelector('g[transform]');
  for (const element of parsed.querySelectorAll('[stroke]')) {
    if (element.closest('defs') || element.hasAttribute('data-fill-seal')) continue;
    const stroke = element.getAttribute('stroke')!;
    if (/^#[\da-f]{3}(?:[\da-f]{3})?$/i.test(stroke)) element.setAttribute('stroke', constructionColor(fill, stroke));
  }
  if (fabric && !parsed.documentElement.hasAttribute('data-no-fabric-edge-seal') && isDarkNeutralFabric(fill) && fabricLuminance(fill) < .06 && parsed.documentElement.getAttribute('data-neck-finish') !== 'raw') {
    fabric.setAttribute('stroke', '#505050');
    fabric.setAttribute('stroke-width', '12');
    fabric.setAttribute('stroke-linejoin', 'round');
    fabric.setAttribute('paint-order', 'stroke fill');
    fabric.setAttribute('data-fabric-edge-highlight', 'true');
  }
  return new XMLSerializer().serializeToString(parsed.documentElement);
}

/** Paint trusted garment keep masks as SVG vectors at the current zoom. */
export function inlineTshirtKeepMasks(markup: string): string {
  if (!markup.includes('data:image/svg+xml;base64,') || typeof DOMParser === 'undefined') return markup;
  const parser = new DOMParser();
  const doc = parser.parseFromString(markup, 'image/svg+xml');
  let changed = false;
  for (const source of doc.querySelectorAll('mask > image')) {
    const id = source.parentElement?.id ?? '';
    if (!/^(?:oversized-armhole-colour-|(?:long|longer-short|cap)-sleeve-torso-|rear-|hem-|regular-shoulder-clean$)/.test(id)) continue;
    const href = source.getAttribute('href') ?? '';
    const prefix = 'data:image/svg+xml;base64,';
    if (!href.startsWith(prefix)) continue;
    try {
      const vector = parser.parseFromString(atob(href.slice(prefix.length)), 'image/svg+xml').documentElement;
      const elements = [vector, ...vector.querySelectorAll('*')];
      if (vector.localName !== 'svg' || elements.some(el =>
        !/^(?:svg|g|path|rect|title|desc)$/.test(el.localName)
        || [...el.attributes].some(attr => !/^(?:xmlns|viewBox|width|height|x|y|d|transform|fill|stroke|stroke-width|fill-rule|clip-rule|opacity)$/.test(attr.name) || /url\(/i.test(attr.value)))) continue;
      for (const name of ['x', 'y', 'width', 'height', 'transform']) {
        const value = source.getAttribute(name);
        if (value !== null) vector.setAttribute(name, value);
      }
      source.replaceWith(doc.importNode(vector, true));
      changed = true;
    } catch {
      // The embedded image remains the fallback for an unreadable mask.
    }
  }
  return changed ? new XMLSerializer().serializeToString(doc.documentElement) : markup;
}

export function renderConstructionSvg(
  raw: string, fabric: string, preferred: string, id: string,
  regions: { raw: string; color: string }[] = [],
): string {
  const ink = constructionColor(fabric, preferred);
  // Trouser pockets already specify authored ink. Their mirrored groups are not fabric fills.
  const tinted = raw.includes('data-tank-top=') || raw.includes('data-trouser-pocket=') || raw.includes('data-trouser-hem-hardware=') ? raw : tintPotraceSvg(raw, ink);
  if (typeof DOMParser === 'undefined') return tinted;
  const parsed = new DOMParser().parseFromString(tinted, 'image/svg+xml');
  const root = parsed.documentElement;
  const namespace = 'http://www.w3.org/2000/svg';
  for (const element of parsed.querySelectorAll('[fill], [stroke]')) {
    if (element.closest('defs, [data-fixed-ink]')) continue;
    for (const attribute of ['fill', 'stroke']) {
      const value = element.getAttribute(attribute);
      if (value && /^(?:#[\da-f]{3}(?:[\da-f]{3})?|black|white)$/i.test(value)) element.setAttribute(attribute, 'currentColor');
    }
  }
  const drawing = parsed.createElementNS(namespace, 'g');
  drawing.setAttribute('id', `${id}-ink`);
  for (const child of Array.from(root.childNodes)) drawing.append(child);
  root.append(drawing);
  root.setAttribute('color', ink);
  regions.forEach((region, index) => {
    const color = constructionColor(region.color, preferred);
    if (color === ink) return;
    const mask = parsed.createElementNS(namespace, 'mask');
    mask.setAttribute('id', `${id}-region-${index}`);
    mask.setAttribute('maskUnits', 'userSpaceOnUse');
    mask.setAttribute('x', '0'); mask.setAttribute('y', '0');
    mask.setAttribute('width', '2048'); mask.setAttribute('height', '2048');
    mask.setAttribute('style', 'mask-type:alpha');
    const image = parsed.createElementNS(namespace, 'image');
    image.setAttribute('href', `data:image/svg+xml,${encodeURIComponent(region.raw)}`);
    image.setAttribute('width', '2048'); image.setAttribute('height', '2048');
    mask.append(image);
    const defs = parsed.createElementNS(namespace, 'defs');
    defs.append(mask);
    root.append(defs);
    const overlay = parsed.createElementNS(namespace, 'use');
    overlay.setAttribute('href', `#${id}-ink`);
    overlay.setAttribute('mask', `url(#${id}-region-${index})`);
    overlay.setAttribute('color', color);
    root.append(overlay);
  });
  return new XMLSerializer().serializeToString(root);
}

/** Prepare potrace SVG exports for inline rendering. */
export function tintPotraceSvg(
  raw: string,
  fill: string,
  mode: 'solid' | 'outline' | 'detail' = 'solid',
  interactive = false,
  edgeSealWidth = 0,
): string {
  let svg = raw
    .replace(/width="2048[^"]*"/i, 'width="100%"')
    .replace(/height="2048[^"]*"/i, 'height="100%"');

  if (mode === 'outline') {
    return svg
      .replace(/fill="#000000"/gi, 'fill="none"')
      .replace(/fill="#000"/gi, 'fill="none"')
      .replace(/fill="black"/gi, 'fill="none"')
      .replace(
        /(<g transform="[^"]+")[^>]*>/,
        `$1 fill="none" stroke="${fill}" stroke-width="12" stroke-linejoin="round" stroke-linecap="round">`,
      );
  }

  // Parse solid paint by ownership, not attribute order. Transformed construction
  // can contain several fabric allowance groups; every one must follow the fabric.
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    if (!doc.querySelector('parsererror')) {
      const groups = Array.from(doc.querySelectorAll('g[transform]')).filter(g => !g.closest('defs,mask,clipPath'));
      const primary = groups.find(g => /^(#000000|#000|black)$/i.test(g.getAttribute('fill') ?? '')) ?? groups[0];
      const owned = new Set<Element>([...(primary ? [primary] : []), ...Array.from(doc.querySelectorAll('[data-shared-fabric="true"]'))]);
      for (const group of owned) {
        group.setAttribute('fill', fill);
        group.setAttribute('stroke', edgeSealWidth > 0 ? fill : 'none');
        if (edgeSealWidth > 0) { group.setAttribute('stroke-width', String(edgeSealWidth)); group.setAttribute('stroke-linejoin', 'round'); }
        for (const path of group.querySelectorAll('path')) {
          if (path.closest('defs,mask,clipPath')) continue;
          if (/^(#000000|#000|black)$/i.test(path.getAttribute('fill') ?? '')) path.setAttribute('fill', fill);
        }
      }
      if (interactive) doc.querySelectorAll('path').forEach(p => p.setAttribute('pointer-events', 'all'));
      if (owned.size) return new XMLSerializer().serializeToString(doc.documentElement);
    }
  }

  // Only the first (fabric) group is tinted. Construction ink stays #141414.
  const edgeSeal = edgeSealWidth > 0
    ? ` stroke="${fill}" stroke-width="${edgeSealWidth}" stroke-linejoin="round" stroke-linecap="round"`
    : ' stroke="none"';
  let result = svg.replace(
    /(<g transform="[^"]+")[^>]*fill="#000000"[^>]*>/i,
    `$1 fill="${fill}"${edgeSeal} fill-rule="evenodd">`,
  );
  if (result === svg) {
    result = svg
      // An uploaded garment part is one black shape with a thin black edge that tucks its colour under the drawn line.
      // That edge is the part's own colour: left black it draws a second, blocky outline over the drawing.
      .replace(/(<path\b[^>]*?fill="#000000"[^>]*?)stroke="#000000"(\s+stroke-width="4")/i, `$1data-fill-seal="true" stroke="${fill}"$2`)
      .replace(/fill="#000000"/i, `fill="${fill}"`)
      .replace(
        /(<g transform="[^"]+")[^>]*>/,
        `$1 fill="${fill}"${edgeSeal} fill-rule="evenodd">`,
      );
  }

  result = result.replace(
    /(<g transform="[^"]+")[^>]*\bdata-shared-fabric="true"[^>]*>/gi,
    `$1 data-shared-fabric="true" fill="${fill}"${edgeSeal} fill-rule="evenodd">`,
  );

  if (interactive) {
    result = result.replace(/<path /gi, '<path pointer-events="all" ');
  }

  return result;
}

/** Construction lines drawn on top of solid fills. */
export const TSHIRT_OUTLINE_COLOR = 'rgba(255,255,255,0.55)';

/** Zip / hardware when no trim colour is set. */
export const TSHIRT_DETAIL_COLOR = '#B0B0B0';

export interface PotraceSvgBBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  centerX: number;
  centerY: number;
}

const bboxCache = new Map<string, PotraceSvgBBox | null>();
const splitBBoxCache = new Map<string, { left: PotraceSvgBBox | null; right: PotraceSvgBBox | null }>();

interface PotraceSvgMetrics {
  tx: number;
  ty: number;
  sx: number;
  sy: number;
  vbW: number;
  vbH: number;
}

function parsePotraceGroupTransform(tfm: string) {
  const affine=tfm.match(/matrix\s*\(([^)]+)\)/);
  if(affine){const v=affine[1].trim().split(/[\s,]+/).map(Number);if(v.length===6)return {tx:v[4],ty:v[5],sx:v[0],sy:v[3]};}
  const number='[-+]?\\d*\\.?\\d+(?:[eE][-+]?\\d+)?';
  const tMatch=tfm.match(new RegExp('translate\\s*\\(\\s*('+number+')(?:[\\s,]+('+number+'))?\\s*\\)'));
  const sMatch=tfm.match(new RegExp('scale\\s*\\(\\s*('+number+')(?:[\\s,]+('+number+'))?\\s*\\)'));
  return {tx:tMatch?Number(tMatch[1]):0,ty:tMatch?Number(tMatch[2]??0):0,
    sx:sMatch?Number(sMatch[1]):1,sy:sMatch?Number(sMatch[2]??sMatch[1]):1};
}

function bboxFromExtents(
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): PotraceSvgBBox | null {
  if (!Number.isFinite(minX) || maxX <= minX || maxY <= minY) return null;
  return {
    minX,
    minY,
    maxX,
    maxY,
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
  };
}

function potraceLocalBBoxToViewBox(
  b: DOMRect,
  metrics: PotraceSvgMetrics,
): PotraceSvgBBox | null {
  const x0=metrics.tx+metrics.sx*b.x,x1=metrics.tx+metrics.sx*(b.x+b.width);
  const y0=metrics.ty+metrics.sy*b.y,y1=metrics.ty+metrics.sy*(b.y+b.height);
  const minX=Math.max(0,Math.min(metrics.vbW,Math.min(x0,x1))),maxX=Math.max(0,Math.min(metrics.vbW,Math.max(x0,x1)));
  const minY=Math.max(0,Math.min(metrics.vbH,Math.min(y0,y1))),maxY=Math.max(0,Math.min(metrics.vbH,Math.max(y0,y1)));
  return bboxFromExtents(minX, minY, maxX, maxY);
}

function splitPathSubpaths(d: string): string[] {
  const trimmed = d.trim();
  if (!trimmed) return [];
  const parts = trimmed.split(/(?=[Mm])/).map((part) => part.trim()).filter(Boolean);
  return parts.length > 0 ? parts : [trimmed];
}

export function filledFabricSilhouette(raw: string, includeInk = false): string {
  const document = new DOMParser().parseFromString(raw, 'image/svg+xml');
  const root = document.documentElement;
  const fabric = root.querySelector('g');
  if (!fabric) return raw;
  for (const child of Array.from(root.children)) {
    if (child !== fabric && (!includeInk || child.localName !== 'g')) child.remove();
    else if (includeInk) {
      child.setAttribute('fill', '#000000');
      child.setAttribute('data-shared-fabric', 'true');
    }
  }
  for (const path of Array.from(root.querySelectorAll('path'))) {
    if (includeInk) path.removeAttribute('fill');
    let startX = 0;
    let startY = 0;
    const contours = splitPathSubpaths(path.getAttribute('d') ?? '').map(subpath => {
      const move = subpath.match(/^([Mm])\s*([-+]?\d*\.?\d+(?:e[-+]?\d+)?)[\s,]+([-+]?\d*\.?\d+(?:e[-+]?\d+)?)/i);
      if (!move || !/[zZ]\s*$/.test(subpath)) return null;
      startX = Number(move[2]) + (move[1] === 'm' ? startX : 0);
      startY = Number(move[3]) + (move[1] === 'm' ? startY : 0);
      const contour = path.cloneNode(false) as SVGPathElement;
      contour.setAttribute('d', `M${startX} ${startY}${subpath.slice(move[0].length)}`);
      return contour;
    });
    if (contours.every(contour => contour !== null)) path.replaceWith(...contours as SVGPathElement[]);
  }
  return new XMLSerializer().serializeToString(root);
}

function potracePointToViewBox(
  px: number,
  py: number,
  metrics: PotraceSvgMetrics,
) {
  return {
    x: Math.max(0, Math.min(metrics.vbW, metrics.tx + metrics.sx * px)),
    y: Math.max(0, Math.min(metrics.vbH, metrics.ty + metrics.sy * py)),
  };
}

export type SleeveSide = 'left' | 'right';

function parseSubpathMoveto(d: string): { px: number; py: number } | null {
  const match = d.trim().match(/^M\s*([-\d.eE+]+)\s*,?\s*([-\d.eE+]+)/i);
  if (!match) return null;
  return { px: parseFloat(match[1]), py: parseFloat(match[2]) };
}

function bboxArea(box: PotraceSvgBBox): number {
  return (box.maxX - box.minX) * (box.maxY - box.minY);
}

interface SubpathEntry {
  viewBox: PotraceSvgBBox;
  start: { x: number; y: number };
  area: number;
}

const MIN_SIDE_SUBPATH_AREA = 2000;

function pickPrimarySubpath(
  entries: SubpathEntry[],
  side: SleeveSide,
  mid: number,
  canvas: number,
): SubpathEntry | null {
  const bottomStartY = canvas * 0.92;
  const candidates = entries.filter(({ start, area }) => {
    const onSide = side === 'left' ? start.x < mid : start.x >= mid;
    return onSide && start.y < bottomStartY && area >= MIN_SIDE_SUBPATH_AREA;
  });

  if (candidates.length === 0) return null;
  return candidates.sort((a, b) => b.area - a.area)[0] ?? null;
}

function sideSliceFromViewBox(
  viewBox: PotraceSvgBBox,
  side: SleeveSide,
  mid: number,
): PotraceSvgBBox | null {
  if (side === 'left') {
    if (viewBox.minX >= mid) return null;
    return bboxFromExtents(
      viewBox.minX,
      viewBox.minY,
      Math.min(viewBox.maxX, mid),
      viewBox.maxY,
    );
  }

  if (viewBox.maxX <= mid) return null;
  return bboxFromExtents(
    Math.max(viewBox.minX, mid),
    viewBox.minY,
    viewBox.maxX,
    viewBox.maxY,
  );
}

function measurePrimarySideBBox(
  entries: SubpathEntry[],
  side: SleeveSide,
  mid: number,
  canvas: number,
): PotraceSvgBBox | null {
  const primary = pickPrimarySubpath(entries, side, mid, canvas);
  if (!primary) return null;

  const sliced = sideSliceFromViewBox(primary.viewBox, side, mid);
  if (!sliced) return null;

  // The exact subpath bounds avoid thousands of synchronous path-length samples during preview layout.
  return sliced;
}

function unionIntoExtents(
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  box: PotraceSvgBBox,
) {
  return {
    minX: Math.min(minX, box.minX),
    maxX: Math.max(maxX, box.maxX),
    minY: Math.min(minY, box.minY),
    maxY: Math.max(maxY, box.maxY),
  };
}

/*
 * Geometry bounds of a path's `d`, worked out from the path data: the same box the browser's getBBox() gives
 * (tight around curves, in the path's own coordinates), without putting anything on the page. Measuring with
 * getBBox meant adding and removing a temporary path per contour, each forcing a page layout: opening a
 * garment spent seconds on it.
 */
type LocalBox = { x: number; y: number; width: number; height: number };
function cubicExtrema(p0: number, p1: number, p2: number, p3: number, out: number[]) {
  const a = -p0 + 3 * p1 - 3 * p2 + p3, b = 2 * (p0 - 2 * p1 + p2), c = p1 - p0;
  const at = (t: number) => { const u = 1 - t; return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3; };
  if (Math.abs(a) < 1e-12) { if (Math.abs(b) > 1e-12) { const t = -c / b; if (t > 0 && t < 1) out.push(at(t)); } return; }
  const disc = b * b - 4 * a * c;
  if (disc < 0) return;
  const root = Math.sqrt(disc);
  for (const t of [(-b + root) / (2 * a), (-b - root) / (2 * a)]) if (t > 0 && t < 1) out.push(at(t));
}
export function pathGeometryBox(d: string): LocalBox | null {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const add = (x: number, y: number) => { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; };
  let drew = false;
  try {
    svgpath(d).abs().unshort().unarc().iterate((seg, _i, x, y) => {
      const cmd = seg[0] as string;
      if (cmd === 'M' || cmd === 'Z') return;
      drew = true;
      add(x, y);
      if (cmd === 'L') add(seg[1] as number, seg[2] as number);
      else if (cmd === 'H') add(seg[1] as number, y);
      else if (cmd === 'V') add(x, seg[1] as number);
      else if (cmd === 'C' || cmd === 'Q') {
        const pts = (cmd === 'Q'
          ? [x + 2 / 3 * ((seg[1] as number) - x), y + 2 / 3 * ((seg[2] as number) - y), (seg[3] as number) + 2 / 3 * ((seg[1] as number) - (seg[3] as number)), (seg[4] as number) + 2 / 3 * ((seg[2] as number) - (seg[4] as number)), seg[3] as number, seg[4] as number]
          : seg.slice(1, 7)) as number[];
        add(pts[4], pts[5]);
        const xs: number[] = [], ys: number[] = [];
        cubicExtrema(x, pts[0], pts[2], pts[4], xs);
        cubicExtrema(y, pts[1], pts[3], pts[5], ys);
        for (const v of xs) add(v, y);
        for (const v of ys) add(x, v);
      }
    });
  } catch { return null; }
  if (!drew || !Number.isFinite(minX)) return null;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

type Matrix = [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
/** An SVG transform attribute as one matrix; null when it can't be read. */
function parseTransform(value: string | null): Matrix | null {
  if (!value?.trim()) return IDENTITY;
  let out = IDENTITY;
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;
  let rest = value, match: RegExpExecArray | null;
  while ((match = re.exec(value))) {
    rest = rest.replace(match[0], '');
    const v = match[2].split(/[\s,]+/).filter(Boolean).map(Number);
    if (v.some(n => !Number.isFinite(n))) return null;
    const [a = 0, b, c] = v;
    let m: Matrix;
    switch (match[1]) {
      case 'matrix': if (v.length !== 6) return null; m = v as Matrix; break;
      case 'translate': m = [1, 0, 0, 1, a, b ?? 0]; break;
      case 'scale': m = [a, 0, 0, b ?? a, 0, 0]; break;
      case 'rotate': {
        const r = a * Math.PI / 180, cos = Math.cos(r), sin = Math.sin(r);
        m = [cos, sin, -sin, cos, 0, 0];
        if (b !== undefined) m = multiply(multiply([1, 0, 0, 1, b, c ?? 0], m), [1, 0, 0, 1, -b, -(c ?? 0)]);
        break;
      }
      case 'skewX': m = [1, 0, Math.tan(a * Math.PI / 180), 1, 0, 0]; break;
      default: m = [1, Math.tan(a * Math.PI / 180), 0, 1, 0, 0];
    }
    out = multiply(out, m);
  }
  return rest.replace(/[\s,]/g, '') ? null : out;
}
const num = (el: Element, name: string) => { const v = el.getAttribute(name); if (v === null || v.trim() === '') return 0; const n = Number(v); return Number.isFinite(n) ? n : NaN; };
const SKIP = new Set(['defs', 'clippath', 'mask', 'pattern', 'marker', 'symbol', 'lineargradient', 'radialgradient', 'filter', 'style', 'title', 'desc', 'metadata', 'script']);
/**
 * A group's getBBox() worked out from the markup: each shape's own box, carried through the transforms
 * below the group as the browser does (the box of the transformed corners). Undefined for anything the
 * maths doesn't model (text, use, images, percentages, hidden content), which keeps the DOM route.
 */
function groupGeometryBox(group: Element): LocalBox | null | undefined {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let unsupported = false;
  const visit = (el: Element, m: Matrix) => {
    if (unsupported) return;
    for (const child of Array.from(el.children)) {
      const tag = child.localName.toLowerCase();
      if (SKIP.has(tag)) continue;
      if (child.getAttribute('display') === 'none' || /display\s*:\s*none/.test(child.getAttribute('style') ?? '')) { unsupported = true; return; }
      const own = parseTransform(child.getAttribute('transform'));
      if (!own) { unsupported = true; return; }
      const at = multiply(m, own);
      let box: LocalBox | null = null;
      if (tag === 'g' || tag === 'a' || tag === 'switch') { visit(child, at); continue; }
      if (/%/.test(['x', 'y', 'width', 'height', 'cx', 'cy', 'r', 'rx', 'ry', 'x1', 'x2', 'y1', 'y2'].map(n => child.getAttribute(n) ?? '').join(''))) { unsupported = true; return; }
      if (tag === 'path') box = pathGeometryBox(child.getAttribute('d') ?? '');
      else if (tag === 'rect') { const w = num(child, 'width'), h = num(child, 'height'); box = w > 0 && h > 0 ? { x: num(child, 'x'), y: num(child, 'y'), width: w, height: h } : null; }
      else if (tag === 'circle') { const r = num(child, 'r'); box = r > 0 ? { x: num(child, 'cx') - r, y: num(child, 'cy') - r, width: 2 * r, height: 2 * r } : null; }
      else if (tag === 'ellipse') {
        let rx = child.getAttribute('rx') === null || child.getAttribute('rx') === 'auto' ? NaN : num(child, 'rx');
        let ry = child.getAttribute('ry') === null || child.getAttribute('ry') === 'auto' ? NaN : num(child, 'ry');
        if (Number.isNaN(rx)) rx = ry; if (Number.isNaN(ry)) ry = rx;
        box = rx > 0 && ry > 0 ? { x: num(child, 'cx') - rx, y: num(child, 'cy') - ry, width: 2 * rx, height: 2 * ry } : null;
      } else if (tag === 'line') {
        const x1 = num(child, 'x1'), y1 = num(child, 'y1'), x2 = num(child, 'x2'), y2 = num(child, 'y2');
        box = { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) };
      } else if (tag === 'polyline' || tag === 'polygon') {
        const v = (child.getAttribute('points') ?? '').trim().split(/[\s,]+/).filter(Boolean).map(Number);
        if (v.length < 2) continue;
        let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
        for (let i = 0; i + 1 < v.length; i += 2) { a = Math.min(a, v[i]); c = Math.max(c, v[i]); b = Math.min(b, v[i + 1]); d = Math.max(d, v[i + 1]); }
        box = { x: a, y: b, width: c - a, height: d - b };
      } else { unsupported = true; return; }
      if (!box) continue;
      if (![box.x, box.y, box.width, box.height].every(Number.isFinite)) { unsupported = true; return; }
      for (const [px, py] of [[box.x, box.y], [box.x + box.width, box.y], [box.x, box.y + box.height], [box.x + box.width, box.y + box.height]]) {
        const x = at[0] * px + at[2] * py + at[4], y = at[1] * px + at[3] * py + at[5];
        if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
  };
  visit(group, IDENTITY);
  if (unsupported) return undefined;
  return Number.isFinite(minX) ? { x: minX, y: minY, width: maxX - minX, height: maxY - minY } : null;
}

/** Path bounds and per-contour bounds from the markup alone, when the SVG is a plain potrace drawing. */
function computePotraceBBoxes(svgRaw: string, canvas: number, sampleSides: boolean):
  { full: PotraceSvgBBox | null; left: PotraceSvgBBox | null; right: PotraceSvgBBox | null } | undefined {
  if (typeof DOMParser === 'undefined') return undefined;
  const doc = new DOMParser().parseFromString(svgRaw, 'image/svg+xml');
  const svg = doc.querySelector('svg');
  if (!svg || doc.querySelector('parsererror')) return undefined;
  const group = svg.querySelector('g[transform]');
  const paths = Array.from(svg.querySelectorAll('path')).filter(path => !path.closest('defs, [data-hem-decoration]'));
  if (!group || paths.length === 0) return { full: null, left: null, right: null };
  // The DOM route's per-path pass only measures <path> elements, each in its own user space (getBBox ignores
  // transforms), which is exactly what the maths does. Only its whole-group shortcut (sampleSides off) also
  // counts other shapes and nested transforms, so that case alone keeps the DOM route.
  const { tx, ty, sx, sy } = parsePotraceGroupTransform(group.getAttribute('transform') ?? '');
  const vbParts = svg.getAttribute('viewBox')?.trim().split(/\s+|,/).map(Number);
  const metrics: PotraceSvgMetrics = { tx, ty, sx, sy, vbW: vbParts?.[2] ?? 2048, vbH: vbParts?.[3] ?? 2048 };
  const toViewBox = (b: LocalBox) => potraceLocalBBoxToViewBox(b as DOMRect, metrics);
  const mid = canvas / 2;
  if (!sampleSides) {
    // Mirrors the DOM route's whole-group getBBox(); its per-path fallback only runs if that box is empty.
    const box = groupGeometryBox(group);
    if (box === undefined) return undefined;
    const full = box ? toViewBox(box) : null;
    if (full) { const split = splitBBoxAtCenter(full, canvas); return { full, left: split.left, right: split.right }; }
  }
  let fullMinX = Infinity, fullMaxX = -Infinity, fullMinY = Infinity, fullMaxY = -Infinity;
  const subpathEntries: SubpathEntry[] = [];
  for (const path of paths) {
    const d = path.getAttribute('d') ?? '';
    const b = pathGeometryBox(d);
    if (b && (b.width > 0 || b.height > 0 || b.x !== 0 || b.y !== 0)) {
      const viewBox = toViewBox(b);
      if (viewBox) ({ minX: fullMinX, maxX: fullMaxX, minY: fullMinY, maxY: fullMaxY } = unionIntoExtents(fullMinX, fullMaxX, fullMinY, fullMaxY, viewBox));
    }
    if (!sampleSides) continue;
    for (const subpath of splitPathSubpaths(d)) {
      const local = pathGeometryBox(subpath);
      if (!local || !(local.width > 0 || local.height > 0 || local.x !== 0 || local.y !== 0)) continue;
      const viewBox = toViewBox(local);
      const moveto = parseSubpathMoveto(subpath);
      if (!viewBox || !moveto) continue;
      subpathEntries.push({ viewBox, start: potracePointToViewBox(moveto.px, moveto.py, metrics), area: bboxArea(viewBox) });
    }
  }
  const full = bboxFromExtents(fullMinX, fullMinY, fullMaxX, fullMaxY);
  if (!sampleSides) {
    if (!full) return { full: null, left: null, right: null };
    const split = splitBBoxAtCenter(full, canvas);
    return { full, left: split.left, right: split.right };
  }
  let left = measurePrimarySideBBox(subpathEntries, 'left', mid, canvas);
  let right = measurePrimarySideBBox(subpathEntries, 'right', mid, canvas);
  if (full) {
    const split = splitBBoxAtCenter(full, canvas);
    left = left ?? split.left;
    right = right ?? split.right;
  }
  return { full, left, right };
}

function measureAllPotraceBBoxes(
  svgRaw: string,
  canvas = 2048,
  sampleSides = true,
): {
  full: PotraceSvgBBox | null;
  left: PotraceSvgBBox | null;
  right: PotraceSvgBBox | null;
} {
  if (typeof document === 'undefined') {
    return { full: null, left: null, right: null };
  }
  try {
    const computed = computePotraceBBoxes(svgRaw, canvas, sampleSides);
    if (computed) return computed;
  } catch { /* measure on the page instead */ }

  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText =
    'position:fixed;left:-32000px;top:0;width:200px;height:200px;visibility:hidden;pointer-events:none;overflow:hidden;';

  const markup = svgRaw
    .replace(/width="[^"]*"/i, 'width="200"')
    .replace(/height="[^"]*"/i, 'height="200"');
  host.innerHTML = markup;
  document.body.appendChild(host);

  try {
    const svg = host.querySelector('svg');
    const group = svg?.querySelector('g[transform]') as SVGGElement | null;
    const paths = Array.from(host.querySelectorAll<SVGPathElement>('svg path'))
      .filter(path => !path.closest('defs, [data-hem-decoration]'));
    if (!group || paths.length === 0) return { full: null, left: null, right: null };

    const { tx, ty, sx, sy } = parsePotraceGroupTransform(group.getAttribute('transform') ?? '');
    const vbParts = svg?.getAttribute('viewBox')?.trim().split(/\s+|,/).map(Number);
    const metrics: PotraceSvgMetrics = {
      tx,
      ty,
      sx,
      sy,
      vbW: vbParts?.[2] ?? 2048,
      vbH: vbParts?.[3] ?? 2048,
    };
    const mid = canvas / 2;
    if (!sampleSides) {
      try {
        const full = potraceLocalBBoxToViewBox(group.getBBox(), metrics);
        if (full) {
          const split = splitBBoxAtCenter(full, canvas);
          return { full, left: split.left, right: split.right };
        }
      } catch {
        // Fall through to the per-path bounds pass.
      }
    }

    let fullMinX = Infinity;
    let fullMaxX = -Infinity;
    let fullMinY = Infinity;
    let fullMaxY = -Infinity;
    const subpathEntries: SubpathEntry[] = [];

    const measureTempPath = (d: string): PotraceSvgBBox | null => {
      const temp = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      temp.setAttribute('d', d);
      group.appendChild(temp);
      try {
        const b = temp.getBBox();
        if (!(b.width > 0 || b.height > 0 || b.x !== 0 || b.y !== 0)) return null;
        return potraceLocalBBoxToViewBox(b, metrics);
      } catch {
        return null;
      } finally {
        temp.remove();
      }
    };

    paths.forEach((path) => {
      try {
        const b = path.getBBox();
        if (b.width > 0 || b.height > 0 || b.x !== 0 || b.y !== 0) {
          const viewBox = potraceLocalBBoxToViewBox(b, metrics);
          if (viewBox) {
            ({ minX: fullMinX, maxX: fullMaxX, minY: fullMinY, maxY: fullMaxY } = unionIntoExtents(
              fullMinX,
              fullMaxX,
              fullMinY,
              fullMaxY,
              viewBox,
            ));
          }
        }
      } catch { /* ignore */ }

      if (sampleSides) {
        splitPathSubpaths(path.getAttribute('d') ?? '').forEach((subpath) => {
          const viewBox = measureTempPath(subpath);
          if (!viewBox) return;

          const moveto = parseSubpathMoveto(subpath);
          if (!moveto) return;

          subpathEntries.push({
            viewBox,
            start: potracePointToViewBox(moveto.px, moveto.py, metrics),
            area: bboxArea(viewBox),
          });
        });
      }
    });

    const full = bboxFromExtents(fullMinX, fullMinY, fullMaxX, fullMaxY);
    let left = measurePrimarySideBBox(subpathEntries, 'left', mid, canvas);
    let right = measurePrimarySideBBox(subpathEntries, 'right', mid, canvas);

    if (full) {
      const split = splitBBoxAtCenter(full, canvas);
      left = left ?? split.left;
      right = right ?? split.right;
    }

    return { full, left, right };
  } catch {
    return { full: null, left: null, right: null };
  } finally {
    if (host.parentNode) document.body.removeChild(host);
  }
}

function getPotraceGeometry(svgRaw: string, canvas = 2048) {
  if (bboxCache.has(svgRaw) && splitBBoxCache.has(svgRaw)) {
    return {
      full: bboxCache.get(svgRaw)!,
      left: splitBBoxCache.get(svgRaw)!.left,
      right: splitBBoxCache.get(svgRaw)!.right,
    };
  }

  const measured = measureAllPotraceBBoxes(svgRaw, canvas);
  bboxCache.set(svgRaw, measured.full);
  splitBBoxCache.set(svgRaw, { left: measured.left, right: measured.right });
  return measured;
}

/**
 * Get the exact bounding box of a potrace SVG in its 0–2048 viewBox coordinate space.
 *
 * Strategy:
 * 1. Insert the SVG into an offscreen 200×200 div so the browser can compute geometry.
 * 2. Call getBBox() on each <path> — paths have no transform, so getBBox() returns
 *    coordinates in the <g>'s local space (potrace space, scale 10×, Y-flipped).
 * 3. Read the <g> transform attributes and apply them to convert to viewBox space.
 *
 * Results are cached per raw SVG string.
 */
export function getPotraceSvgBBox(svgRaw: string): PotraceSvgBBox | null {
  return getPotraceGeometry(svgRaw).full;
}

export function getPotraceSvgBBoxFast(svgRaw: string, canvas = 2048): PotraceSvgBBox | null {
  if (bboxCache.has(svgRaw)) return bboxCache.get(svgRaw)!;
  const measured = measureAllPotraceBBoxes(svgRaw, canvas, false);
  bboxCache.set(svgRaw, measured.full);
  splitBBoxCache.set(svgRaw, { left: measured.left, right: measured.right });
  return measured.full;
}

export function splitBBoxAtCenter(bbox: PotraceSvgBBox, canvas = 2048): {
  left: PotraceSvgBBox;
  right: PotraceSvgBBox;
} {
  const mid = canvas / 2;
  const leftMaxX = Math.min(mid, bbox.maxX);
  const rightMinX = Math.max(mid, bbox.minX);

  const left: PotraceSvgBBox = {
    minX: bbox.minX,
    maxX: leftMaxX,
    minY: bbox.minY,
    maxY: bbox.maxY,
    centerX: (bbox.minX + leftMaxX) / 2,
    centerY: bbox.centerY,
  };

  const right: PotraceSvgBBox = {
    minX: rightMinX,
    maxX: bbox.maxX,
    minY: bbox.minY,
    maxY: bbox.maxY,
    centerX: (rightMinX + bbox.maxX) / 2,
    centerY: bbox.centerY,
  };

  return { left, right };
}

/** Tight left/right bboxes from actual path geometry on each canvas half. */
export function splitPotraceSvgBBoxAtCenter(
  svgRaw: string,
  canvas = 2048,
): { left: PotraceSvgBBox | null; right: PotraceSvgBBox | null } {
  const { left, right } = getPotraceGeometry(svgRaw, canvas);
  return { left, right };
}

export function isValidBBox(bbox: PotraceSvgBBox): boolean {
  return bbox.maxX > bbox.minX && bbox.maxY > bbox.minY;
}

/** Shift sleeve hem so its top edge sits on the active sleeve asset's bottom edge. */
export function computeSleeveHemAlignOffset(
  sleeveSvgRaw: string,
  hemSvgRaw: string,
): { x: number; y: number } {
  const sleeve = getPotraceSvgBBox(sleeveSvgRaw);
  const hem = getPotraceSvgBBox(hemSvgRaw);
  if (!sleeve || !hem) return { x: 0, y: 0 };

  return {
    x: sleeve.centerX - hem.centerX,
    y: sleeve.maxY - hem.minY,
  };
}

/** Per-side cuff alignment after splitting sleeve + hem down the canvas center. */
export function computeSleeveHemAlignOffsetForSide(
  sleeveSvgRaw: string,
  hemSvgRaw: string,
  side: SleeveSide,
): { x: number; y: number } {
  const sleeveBBox = getPotraceSvgBBox(sleeveSvgRaw);
  const hemBBox = getPotraceSvgBBox(hemSvgRaw);
  if (!sleeveBBox || !hemBBox) return { x: 0, y: 0 };

  const { left: sleeveLeft, right: sleeveRight } = splitPotraceSvgBBoxAtCenter(sleeveSvgRaw);
  const { left: hemLeft, right: hemRight } = splitPotraceSvgBBoxAtCenter(hemSvgRaw);
  const sleeve = side === 'left' ? sleeveLeft : sleeveRight;
  const hem = side === 'left' ? hemLeft : hemRight;

  if (!sleeve || !hem || !isValidBBox(sleeve) || !isValidBBox(hem)) return { x: 0, y: 0 };

  return {
    x: sleeve.centerX - hem.centerX,
    y: sleeve.maxY - hem.minY,
  };
}

function hexToRgba(hex: string): [number, number, number, number] {
  const n = hex.replace('#', '').trim();
  const full =
    n.length === 3
      ? n
          .split('')
          .map((c) => c + c)
          .join('')
      : n.padStart(6, '0').slice(0, 6);
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
    255,
  ];
}

function shadeTowardBlack(hex: string, amount: number): string {
  const [r, g, b] = hexToRgba(hex);
  const t = Math.min(1, Math.max(0, amount));
  const mix = (c: number) => Math.round(c * (1 - t));
  const to = (c: number) => mix(c).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

function dilateAlphaMask(data: Uint8ClampedArray, width: number, height: number, radius: number) {
  if (radius <= 0) return;
  for (let pass = 0; pass < radius; pass += 1) {
    const copy = new Uint8ClampedArray(data);
    for (let y = 1; y < height - 1; y += 1) {
      for (let x = 1; x < width - 1; x += 1) {
        const i = (y * width + x) * 4;
        if (copy[i + 3] > 32) continue;
        let hit = false;
        for (let dy = -1; dy <= 1 && !hit; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const j = ((y + dy) * width + (x + dx)) * 4;
            if (copy[j + 3] > 32) {
              hit = true;
              break;
            }
          }
        }
        if (hit) {
          data[i] = 0;
          data[i + 1] = 0;
          data[i + 2] = 0;
          data[i + 3] = 255;
        }
      }
    }
  }
}

function inkMaskFromImageData(data: Uint8ClampedArray, size: number): Uint8Array {
  const mask = new Uint8Array(size * size);
  for (let idx = 0; idx < size * size; idx += 1) {
    if (data[idx * 4 + 3] > 32) mask[idx] = 1;
  }
  return mask;
}

function stampInk(mask: Uint8Array, size: number, x: number, y: number, radius: number) {
  const r2 = radius * radius;
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      if (dx * dx + dy * dy > r2) continue;
      const xx = x + dx;
      const yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
      mask[yy * size + xx] = 1;
    }
  }
}

/** Bresenham line stamped with thickness onto a binary mask. */
function drawBridge(
  mask: Uint8Array,
  size: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thickness: number,
) {
  let x = x0 | 0;
  let y = y0 | 0;
  const xEnd = x1 | 0;
  const yEnd = y1 | 0;
  const dx = Math.abs(xEnd - x);
  const dy = Math.abs(yEnd - y);
  const sx = x < xEnd ? 1 : -1;
  const sy = y < yEnd ? 1 : -1;
  let err = dx - dy;
  const radius = Math.max(1, Math.round(thickness / 2));

  for (;;) {
    stampInk(mask, size, x, y, radius);
    if (x === xEnd && y === yEnd) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
    }
  }
}

type InkComponent = {
  id: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  pixels: number[];
};

function labelInkComponents(mask: Uint8Array, size: number): {
  labels: Int32Array;
  components: InkComponent[];
} {
  const labels = new Int32Array(size * size);
  const components: InkComponent[] = [];
  let nextId = 1;
  const queue: number[] = [];

  for (let start = 0; start < size * size; start += 1) {
    if (!mask[start] || labels[start]) continue;
    const id = nextId++;
    let minX = size;
    let minY = size;
    let maxX = 0;
    let maxY = 0;
    const pixels: number[] = [];
    labels[start] = id;
    queue.length = 0;
    queue.push(start);

    while (queue.length) {
      const idx = queue.pop()!;
      pixels.push(idx);
      const x = idx % size;
      const y = (idx / size) | 0;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (!dx && !dy) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
          const nidx = ny * size + nx;
          if (!mask[nidx] || labels[nidx]) continue;
          labels[nidx] = id;
          queue.push(nidx);
        }
      }
    }

    if (pixels.length < 24) continue;
    components.push({ id, minX, minY, maxX, maxY, pixels });
  }

  return { labels, components };
}

/** Simple iterative thinning toward a 1px skeleton (enough for endpoint finding). */
function thinInkSkeleton(mask: Uint8Array, size: number, maxPasses = 12): Uint8Array {
  const skel = new Uint8Array(mask);
  const neighbors = (idx: number) => {
    const x = idx % size;
    const y = (idx / size) | 0;
    let count = 0;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (!dx && !dy) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        if (skel[ny * size + nx]) count += 1;
      }
    }
    return count;
  };

  for (let pass = 0; pass < maxPasses; pass += 1) {
    const toClear: number[] = [];
    for (let idx = 0; idx < size * size; idx += 1) {
      if (!skel[idx]) continue;
      const n = neighbors(idx);
      // Keep endpoints and junctions; peel thick boundaries.
      if (n >= 3 && n <= 7) {
        const x = idx % size;
        const y = (idx / size) | 0;
        // Only remove if it's a boundary-ish pixel (has empty neighbor)
        let empty = false;
        for (let dy = -1; dy <= 1 && !empty; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= size || ny >= size || !skel[ny * size + nx]) {
              empty = true;
              break;
            }
          }
        }
        if (empty) toClear.push(idx);
      }
    }
    if (!toClear.length) break;
    for (const idx of toClear) skel[idx] = 0;
  }
  return skel;
}

function findSkeletonEndpoints(skel: Uint8Array, size: number, labels: Int32Array): {
  x: number;
  y: number;
  componentId: number;
}[] {
  const ends: { x: number; y: number; componentId: number }[] = [];
  for (let idx = 0; idx < size * size; idx += 1) {
    if (!skel[idx]) continue;
    const x = idx % size;
    const y = (idx / size) | 0;
    let n = 0;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (!dx && !dy) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        if (skel[ny * size + nx]) n += 1;
      }
    }
    if (n === 1) {
      ends.push({ x, y, componentId: labels[idx] });
    }
  }
  return ends;
}

type BridgeSegment = { x0: number; y0: number; x1: number; y1: number };

/**
 * Close loose outline openings:
 * For each ink blob (sleeve), treat it as a V and bridge the two open ends,
 * then flood-fill can colour the enclosed interior.
 */
function closeLooseOutlineEdges(
  mask: Uint8Array,
  size: number,
  thickness: number,
): BridgeSegment[] {
  const { components } = labelInkComponents(mask, size);
  const bridges: BridgeSegment[] = [];

  for (const comp of components) {
    const pixels = comp.pixels;
    if (pixels.length < 30) continue;

    const nearest = (tx: number, ty: number) => {
      let bestX = tx;
      let bestY = ty;
      let bestD = Infinity;
      const step = Math.max(1, (pixels.length / 400) | 0);
      for (let i = 0; i < pixels.length; i += step) {
        const x = pixels[i] % size;
        const y = (pixels[i] / size) | 0;
        const d = Math.hypot(x - tx, y - ty);
        if (d < bestD) {
          bestD = d;
          bestX = x;
          bestY = y;
        }
      }
      return { x: bestX, y: bestY };
    };

    const left = nearest(comp.minX, (comp.minY + comp.maxY) / 2);
    const right = nearest(comp.maxX, (comp.minY + comp.maxY) / 2);
    const top = nearest((comp.minX + comp.maxX) / 2, comp.minY);
    const bottom = nearest((comp.minX + comp.maxX) / 2, comp.maxY);
    const cx = (comp.minX + comp.maxX) / 2;
    const cy = (comp.minY + comp.maxY) / 2;
    const candidates = [left, right, top, bottom];

    let tip = candidates[0];
    let tipScore = -1;
    for (const t of candidates) {
      const score = Math.hypot(t.x - cx, t.y - cy);
      if (score > tipScore) {
        tipScore = score;
        tip = t;
      }
    }

    const ends = candidates
      .filter((p) => Math.hypot(p.x - tip.x, p.y - tip.y) > 4)
      .sort(
        (p, q) =>
          Math.hypot(q.x - tip.x, q.y - tip.y) - Math.hypot(p.x - tip.x, p.y - tip.y),
      );

    if (ends.length < 2) continue;
    const a = ends[0];
    const b = ends[1];
    bridges.push({ x0: a.x, y0: a.y, x1: b.x, y1: b.y });
    drawBridge(mask, size, a.x, a.y, b.x, b.y, thickness);
  }

  return bridges;
}

function floodFillEnclosedFromMask(
  mask: Uint8Array,
  size: number,
  paint: (idx: number, kind: 'fill' | 'outline' | 'clear' | 'bridge') => void,
  originalInk: Uint8Array,
  bridgeMask: Uint8Array,
) {
  const exterior = new Uint8Array(size * size);
  const queue: number[] = [];
  const pushIfEmpty = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const idx = y * size + x;
    if (exterior[idx]) return;
    if (mask[idx]) return;
    exterior[idx] = 1;
    queue.push(idx);
  };

  for (let x = 0; x < size; x += 1) {
    pushIfEmpty(x, 0);
    pushIfEmpty(x, size - 1);
  }
  for (let y = 0; y < size; y += 1) {
    pushIfEmpty(0, y);
    pushIfEmpty(size - 1, y);
  }

  while (queue.length) {
    const idx = queue.pop()!;
    const x = idx % size;
    const y = (idx / size) | 0;
    pushIfEmpty(x - 1, y);
    pushIfEmpty(x + 1, y);
    pushIfEmpty(x, y - 1);
    pushIfEmpty(x, y + 1);
  }

  for (let idx = 0; idx < size * size; idx += 1) {
    if (bridgeMask[idx] && !originalInk[idx]) {
      paint(idx, 'bridge');
      continue;
    }
    if (originalInk[idx] || mask[idx]) {
      paint(idx, 'outline');
      continue;
    }
    if (exterior[idx]) {
      paint(idx, 'clear');
      continue;
    }
    paint(idx, 'fill');
  }
}

/**
 * Sleeve (and similar) assets are often potrace *line drawings* — thin filled ribbons.
 * Tint alone only recolors those ribbons.
 *
 * `mode: 'close-and-flood'` — connect loose outline edges with bridges, then flood-fill.
 * `mode: 'flood'` — seal gaps, mark exterior from canvas edges, paint enclosed interiors.
 * `mode: 'span'` — per scanline, fill between the first and last ink pixel.
 */
export async function rasterFillOutlineSvgInteriors(
  raw: string,
  fillHex: string,
  options?: {
    size?: number;
    dilate?: number;
    keepOutline?: boolean;
    outlineHex?: string;
    bridgeHex?: string;
    showClosingLines?: boolean;
    bridgeThickness?: number;
    mode?: 'flood' | 'span' | 'close-and-flood';
  },
): Promise<string> {
  const size = options?.size ?? 640;
  const dilate = options?.dilate ?? 2;
  const keepOutline = options?.keepOutline ?? true;
  const mode = options?.mode ?? 'close-and-flood';
  const showClosingLines = options?.showClosingLines ?? true;
  const bridgeThickness = options?.bridgeThickness ?? 3;
  const outlineHex = options?.outlineHex ?? shadeTowardBlack(fillHex, 0.35);
  const bridgeHex = options?.bridgeHex ?? '#5B8CF5';
  const [fr, fg, fb] = hexToRgba(fillHex);
  const [or_, og, ob] = hexToRgba(outlineHex);
  const [br, bg, bb] = hexToRgba(bridgeHex);

  // Fixed pixel size — percentage SVG width/height often rasterizes blank on canvas.
  let svg = raw
    .replace(/fill="#000000"/gi, 'fill="#000000"')
    .replace(/fill="#000"/gi, 'fill="#000000"')
    .replace(/fill="black"/gi, 'fill="#000000"')
    .replace(/width="[^"]*"/i, `width="${size}"`)
    .replace(/height="[^"]*"/i, `height="${size}"`);
  if (!/viewBox=/i.test(svg)) {
    svg = svg.replace(/<svg\b/i, `<svg viewBox="0 0 2048 2048"`);
  }
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas unavailable');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, 0, 0, size, size);

    const image = ctx.getImageData(0, 0, size, size);
    const { data } = image;
    // Convert dark ink on white → opaque black alpha mask for the rest of the pipeline.
    for (let i = 0; i < data.length; i += 4) {
      const luminance = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      if (luminance < 200) {
        data[i] = 0;
        data[i + 1] = 0;
        data[i + 2] = 0;
        data[i + 3] = 255;
      } else {
        data[i] = 0;
        data[i + 1] = 0;
        data[i + 2] = 0;
        data[i + 3] = 0;
      }
    }

    dilateAlphaMask(data, size, size, dilate);

    const paintFill = (idx: number) => {
      const i = idx * 4;
      data[i] = fr;
      data[i + 1] = fg;
      data[i + 2] = fb;
      data[i + 3] = 255;
    };
    const paintOutline = (idx: number) => {
      const i = idx * 4;
      if (keepOutline) {
        data[i] = or_;
        data[i + 1] = og;
        data[i + 2] = ob;
        data[i + 3] = 255;
      } else {
        paintFill(idx);
      }
    };
    const paintBridge = (idx: number) => {
      const i = idx * 4;
      if (showClosingLines) {
        data[i] = br;
        data[i + 1] = bg;
        data[i + 2] = bb;
        data[i + 3] = 255;
      } else {
        paintOutline(idx);
      }
    };
    const clear = (idx: number) => {
      const i = idx * 4;
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
      data[i + 3] = 0;
    };

    if (mode === 'span') {
      const inkMask = inkMaskFromImageData(data, size);
      const mid = (size / 2) | 0;
      for (const [x0, x1] of [
        [0, mid - 1],
        [mid, size - 1],
      ] as const) {
        for (let y = 0; y < size; y += 1) {
          let minX = -1;
          let maxX = -1;
          for (let x = x0; x <= x1; x += 1) {
            if (!inkMask[y * size + x]) continue;
            if (minX < 0) minX = x;
            maxX = x;
          }
          if (minX < 0 || maxX <= minX) continue;
          for (let x = minX; x <= maxX; x += 1) paintFill(y * size + x);
        }
      }
      for (let idx = 0; idx < size * size; idx += 1) {
        if (inkMask[idx]) paintOutline(idx);
      }
    } else if (mode === 'close-and-flood') {
      const originalInk = inkMaskFromImageData(data, size);
      const closed = new Uint8Array(originalInk);
      closeLooseOutlineEdges(closed, size, bridgeThickness);
      const bridgeMask = new Uint8Array(size * size);
      for (let idx = 0; idx < size * size; idx += 1) {
        if (closed[idx] && !originalInk[idx]) bridgeMask[idx] = 1;
      }
      floodFillEnclosedFromMask(
        closed,
        size,
        (idx, kind) => {
          if (kind === 'fill') paintFill(idx);
          else if (kind === 'outline') paintOutline(idx);
          else if (kind === 'bridge') paintBridge(idx);
          else clear(idx);
        },
        originalInk,
        bridgeMask,
      );
    } else {
      const mask = inkMaskFromImageData(data, size);
      const exterior = new Uint8Array(size * size);
      const queue: number[] = [];
      const pushIfEmpty = (x: number, y: number) => {
        if (x < 0 || y < 0 || x >= size || y >= size) return;
        const idx = y * size + x;
        if (exterior[idx]) return;
        if (mask[idx]) return;
        exterior[idx] = 1;
        queue.push(idx);
      };

      for (let x = 0; x < size; x += 1) {
        pushIfEmpty(x, 0);
        pushIfEmpty(x, size - 1);
      }
      for (let y = 0; y < size; y += 1) {
        pushIfEmpty(0, y);
        pushIfEmpty(size - 1, y);
      }

      while (queue.length) {
        const idx = queue.pop()!;
        const x = idx % size;
        const y = (idx / size) | 0;
        pushIfEmpty(x - 1, y);
        pushIfEmpty(x + 1, y);
        pushIfEmpty(x, y - 1);
        pushIfEmpty(x, y + 1);
      }

      for (let idx = 0; idx < size * size; idx += 1) {
        if (mask[idx]) {
          paintOutline(idx);
          continue;
        }
        if (exterior[idx]) {
          clear(idx);
          continue;
        }
        paintFill(idx);
      }
    }

    ctx.putImageData(image, 0, 0);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Each rendered SVG owns its paint servers, even when previews share the same source assets. */
export function namespaceGarmentSvg(markup:string,prefix:string):string{
 const ids=new Map(Array.from(markup.matchAll(/\sid=(["'])(.*?)\1/g),match=>[match[2],prefix+'-'+match[2]]));
 if(!ids.size)return markup;
 return markup.replace(/(\s)id=(["'])(.*?)\2/g,(all,space:string,quote:string,id:string)=>`${space}id=${quote}${ids.get(id)}${quote}`)
  .replace(/url\(\s*(&quot;|&apos;)#([^&)]*)\1\s*\)/g,(all,quote:string,id:string)=>ids.has(id)?`url(#${ids.get(id)})`:all)
  .replace(/url\(\s*(["']?)#([^)'"\s]+)\1\s*\)/g,(all,quote:string,id:string)=>ids.has(id)?`url(#${ids.get(id)})`:all)
  .replace(/(\s(?:xlink:)?href\s*=\s*)(["'])#([^"']+)\2/g,(all,attribute:string,quote:string,id:string)=>ids.has(id)?`${attribute}${quote}#${ids.get(id)}${quote}`:all);
}
