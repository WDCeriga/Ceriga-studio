import type { DesignElement } from '../components/builder/PrintStudioEditor';
import type { SurfaceArtwork, SurfaceFrame } from './artworkSurface';
import { editableSvgPath } from './artworkMotifs';
import { editSurfaceDocument } from './surfaceDocumentEditing';
import { arrangeLabelSections } from './labelColourSections';
import type { ShapePath } from './shapeGeometry';

/**
 * Colour areas: the coloured parts of a label or a pack.
 * Each one is an ordinary artwork layer with a shape recipe, so it can be dragged, reshaped and recoloured at any time.
 */
export type AreaKind = 'solid' | 'diagonal' | 'curve' | 'wave' | 'zigzag' | 'corner' | 'circle' | 'frame' | 'stripes' | 'checks' | 'dots';
export interface AreaControl { key: string; label: string; min: number; max: number; step: number; unit: string; start: number }
const control = (key: string, label: string, min: number, max: number, start: number, unit = '%', step = 1): AreaControl => ({ key, label, min, max, step, unit, start });
export const AREA_KINDS: { id: AreaKind; label: string; controls: AreaControl[] }[] = [
  { id: 'solid', label: 'Block', controls: [control('corner', 'Corners', 0, 100, 0)] },
  { id: 'diagonal', label: 'Diagonal', controls: [control('slope', 'Slope', -100, 100, 60)] },
  { id: 'curve', label: 'Curve', controls: [control('bend', 'Bend', -100, 100, 60)] },
  { id: 'wave', label: 'Wave', controls: [control('count', 'Waves', 1, 12, 3, ''), control('depth', 'Depth', 2, 60, 18)] },
  { id: 'zigzag', label: 'Zigzag', controls: [control('count', 'Points', 1, 24, 8, ''), control('depth', 'Depth', 2, 60, 18)] },
  { id: 'corner', label: 'Corner', controls: [control('turn', 'Corner', 1, 4, 1, '')] },
  { id: 'circle', label: 'Circle', controls: [control('size', 'Size', 20, 100, 100)] },
  { id: 'frame', label: 'Frame', controls: [control('weight', 'Thickness', 2, 48, 12), control('corner', 'Corners', 0, 100, 0)] },
  { id: 'stripes', label: 'Stripes', controls: [control('count', 'Stripes', 1, 24, 5, ''), control('weight', 'Thickness', 5, 95, 50), control('angle', 'Angle', -90, 90, 0, '°')] },
  { id: 'checks', label: 'Checks', controls: [control('count', 'Checks', 2, 24, 8, '')] },
  { id: 'dots', label: 'Dots', controls: [control('count', 'Dots', 2, 20, 8, ''), control('size', 'Dot size', 10, 95, 50)] },
];
export type AreaParams = Record<string, number>;
export const areaKindInfo = (kind: AreaKind) => AREA_KINDS.find(item => item.id === kind) ?? AREA_KINDS[0];
export function areaParams(element: DesignElement): { kind: AreaKind; params: AreaParams } {
  const saved = element.shapeParameters ?? {}, kind = AREA_KINDS.some(item => item.id === saved.area) ? saved.area as AreaKind : 'solid';
  return { kind, params: Object.fromEntries(areaKindInfo(kind).controls.map(item => [item.key, Number(saved[item.key] ?? item.start)])) };
}

type Point = [number, number];
const n = (value: number) => Number(value.toFixed(3));
const polygon = (points: Point[]) => points.length > 2 ? `M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}Z` : '';
/** Keep the part of a polygon inside the box. */
function clip(points: Point[], width: number, height: number): Point[] {
  const edges: [(p: Point) => boolean, (a: Point, b: Point) => Point][] = [
    [p => p[0] >= 0, (a, b) => [0, a[1] + (b[1] - a[1]) * (0 - a[0]) / (b[0] - a[0])]], [p => p[0] <= width, (a, b) => [width, a[1] + (b[1] - a[1]) * (width - a[0]) / (b[0] - a[0])]],
    [p => p[1] >= 0, (a, b) => [a[0] + (b[0] - a[0]) * (0 - a[1]) / (b[1] - a[1]), 0]], [p => p[1] <= height, (a, b) => [a[0] + (b[0] - a[0]) * (height - a[1]) / (b[1] - a[1]), height]],
  ];
  return edges.reduce((shape, [inside, cross]) => shape.flatMap((point, index) => {
    const before = shape[(index + shape.length - 1) % shape.length], here = inside(point), there = inside(before);
    return here ? there ? [point] : [cross(before, point), point] : there ? [cross(before, point)] : [];
  }), points);
}
function roundedBox(x: number, y: number, w: number, h: number, corner: number) {
  const r = Math.min(w, h) / 2 * Math.max(0, Math.min(100, corner)) / 100;
  return r < .01 ? `M${n(x)} ${n(y)}H${n(x + w)}V${n(y + h)}H${n(x)}Z`
    : `M${n(x + r)} ${n(y)}H${n(x + w - r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + w)} ${n(y + r)}V${n(y + h - r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + w - r)} ${n(y + h)}H${n(x + r)}A${n(r)} ${n(r)} 0 0 1 ${n(x)} ${n(y + h - r)}V${n(y + r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + r)} ${n(y)}Z`;
}
/** The area drawn at its real size, or nothing when a plain rectangle will do. */
export function areaOutline(kind: AreaKind, params: AreaParams, w: number, h: number): string {
  const get = (key: string) => params[key] ?? areaKindInfo(kind).controls.find(item => item.key === key)?.start ?? 0;
  if (kind === 'solid') return get('corner') > 0 ? roundedBox(0, 0, w, h, get('corner')) : '';
  if (kind === 'diagonal') { const drop = Math.abs(get('slope')) / 100 * h; return get('slope') >= 0 ? polygon([[0, drop], [w, 0], [w, h], [0, h]]) : polygon([[0, 0], [w, drop], [w, h], [0, h]]); }
  if (kind === 'curve') { const bend = get('bend') / 100 * h; return bend >= 0 ? `M0 ${n(bend)}Q${n(w / 2)} ${n(-bend)} ${n(w)} ${n(bend)}V${n(h)}H0Z` : `M0 0Q${n(w / 2)} ${n(-bend * 2)} ${n(w)} 0V${n(h)}H0Z`; }
  if (kind === 'wave') {
    const count = Math.round(get('count')), depth = get('depth') / 100 * h, step = w / count / 2, middle = depth / 2;
    let d = `M0 ${n(middle)}`;
    for (let i = 0; i < count * 2; i++) d += `Q${n(step * (i + .5))} ${n(i % 2 ? depth * 1.5 : -middle)} ${n(step * (i + 1))} ${n(middle)}`;
    return `${d}V${n(h)}H0Z`;
  }
  if (kind === 'zigzag') { const count = Math.round(get('count')), depth = get('depth') / 100 * h, points: Point[] = []; for (let i = 0; i <= count * 2; i++) points.push([w * i / count / 2, i % 2 ? 0 : depth]); return polygon([...points, [w, h], [0, h]]); }
  if (kind === 'corner') return polygon(([[[0, 0], [w, 0], [0, h]], [[0, 0], [w, 0], [w, h]], [[w, 0], [w, h], [0, h]], [[0, 0], [w, h], [0, h]]] as Point[][])[Math.round(get('turn')) - 1] ?? [[0, 0], [w, 0], [0, h]]);
  if (kind === 'circle') { const r = Math.min(w, h) / 2 * get('size') / 100; return `M${n(w / 2 - r)} ${n(h / 2)}A${n(r)} ${n(r)} 0 1 1 ${n(w / 2 + r)} ${n(h / 2)}A${n(r)} ${n(r)} 0 1 1 ${n(w / 2 - r)} ${n(h / 2)}Z`; }
  if (kind === 'frame') { const t = Math.min(w, h) * get('weight') / 100, corner = get('corner'); return roundedBox(0, 0, w, h, corner) + roundedBox(t, t, w - t * 2, h - t * 2, corner); }
  if (kind === 'stripes') {
    const count = Math.round(get('count')), angle = get('angle') * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle), span = Math.abs(w * s) + Math.abs(h * c), pitch = span / count, thick = pitch * get('weight') / 100, reach = Math.hypot(w, h);
    return Array.from({ length: count }, (_, i) => { const at = -span / 2 + pitch * i + (pitch - thick) / 2, place = (along: number, across: number): Point => [w / 2 + along * c - across * s, h / 2 + along * s + across * c]; return polygon(clip([place(-reach, at), place(reach, at), place(reach, at + thick), place(-reach, at + thick)], w, h)); }).join('');
  }
  const longest = Math.max(w, h), cell = longest / Math.round(get('count')), columns = Math.max(1, Math.round(w / cell)), rows = Math.max(1, Math.round(h / cell)), cw = w / columns, ch = h / rows; let d = '';
  if (kind === 'checks') { for (let row = 0; row < rows; row++) for (let column = row % 2; column < columns; column += 2) d += `M${n(column * cw)} ${n(row * ch)}h${n(cw)}v${n(ch)}h${n(-cw)}Z`; return d || roundedBox(0, 0, w, h, 0); }
  const r = Math.min(cw, ch) / 2 * get('size') / 100;
  for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) { const x = (column + .5) * cw, y = (row + .5) * ch; d += `M${n(x - r)} ${n(y)}A${n(r)} ${n(r)} 0 1 1 ${n(x + r)} ${n(y)}A${n(r)} ${n(r)} 0 1 1 ${n(x - r)} ${n(y)}Z`; }
  return d;
}
const inPercent = (path: ShapePath, w: number, h: number): ShapePath => { const p = (point: { x: number; y: number }) => ({ x: point.x / w * 100, y: point.y / h * 100 }); return { ...path, fillRule: 'evenodd', nodes: path.nodes.map(node => ({ ...p(node), ...(node.in ? { in: p(node.in) } : {}), ...(node.out ? { out: p(node.out) } : {}) })), ...(path.subpaths ? { subpaths: path.subpaths.map(sub => inPercent(sub, w, h)) } : {}) }; };
/** Redraw an area after its kind, settings or proportions change. */
export function shapeArea(element: DesignElement, kind: AreaKind, params: AreaParams = {}): DesignElement {
  const settings = Object.fromEntries(areaKindInfo(kind).controls.map(item => [item.key, params[item.key] ?? item.start])), d = areaOutline(kind, settings, element.width, element.height), { shapePath, shapeFillRule, shapeParameters, ...rest } = element;
  return { ...rest, content: d ? 'custom-path' : 'rect', shapeParameters: { area: kind, ...settings, ratio: Number((element.width / element.height).toFixed(4)) }, ...(d ? { shapePath: inPercent(editableSvgPath(d), element.width, element.height), shapeFillRule: 'evenodd' as const } : {}) };
}

/** Stretching an area redraws it, so circles stay round and stripes stay even. Outlines reshaped by hand are left as drawn. */
export function settleArea(element: DesignElement): DesignElement {
  const saved = element.shapeParameters, ratio = Number(saved?.ratio), now = element.width / element.height;
  if (!saved?.area || !element.shapePath || !ratio || Math.abs(now / ratio - 1) < .004) return element;
  const { kind, params } = areaParams(element), drawn = shapeArea({ ...element, width: ratio * 100, height: 100 }, kind, params).shapePath, a = element.shapePath.nodes, b = drawn?.nodes ?? [];
  return a.length === b.length && (element.shapePath.subpaths?.length ?? 0) === (drawn?.subpaths?.length ?? 0) && a.every((node, i) => Math.hypot(node.x - b[i].x, node.y - b[i].y) < .6) ? shapeArea(element, kind, params) : element;
}
export function settleAreas(value: SurfaceArtwork): SurfaceArtwork {
  const elements = value.document.elements.map(settleArea);
  return elements.some((element, i) => element !== value.document.elements[i]) ? { ...value, document: { ...value.document, elements } } : value;
}

export interface AreaSpec { kind?: AreaKind; params?: AreaParams; x: number; y: number; width: number; height: number; colour: string; name?: string }
export function createArea(spec: AreaSpec): DesignElement {
  const id = crypto.randomUUID();
  return shapeArea({ id, type: 'shape', content: 'rect', layerName: spec.name ?? areaKindInfo(spec.kind ?? 'solid').label, x: spec.x + spec.width / 2, y: spec.y + spec.height / 2, width: spec.width, height: spec.height, rotation: 0, side: 'front',
    shapeGeometry: 'bounds', shapeFilled: true, shapeFillColor: spec.colour, color: spec.colour, borderWidth: 0, surfaceRole: 'frame', frameId: id }, spec.kind ?? 'solid', spec.params);
}
const areaFrame = (area: DesignElement): SurfaceFrame => ({ id: area.id, name: area.layerName ?? 'Colour area', x: area.x - area.width / 2, y: area.y - area.height / 2, width: area.width, height: area.height, padding: 0, fill: area.shapeFillColor ?? '#e5e5e5', clip: false, layout: 'free', leaderId: area.id, artworks: [area.id] });

/** Areas in the order they are painted, including colour sections made before areas existed. */
export function surfaceAreas(value: SurfaceArtwork): DesignElement[] {
  const older = new Set(value.document.frames.filter(frame => frame.sourceKey && !frame.leaderId && frame.fill && frame.fill !== 'transparent').map(frame => frame.sourceKey));
  return value.document.elements.filter(element => element.type === 'shape' && !element.hidden && (element.surfaceRole === 'frame' || Boolean(element.svgPrecision?.owner && older.has(element.svgPrecision.owner))));
}
export const isArea = (value: SurfaceArtwork, id?: string | null) => Boolean(id) && surfaceAreas(value).some(area => area.id === id);

function arrange(value: SurfaceArtwork): SurfaceArtwork {
  if (value.surface.kind === 'label' || value.surface.kind === 'tagFace') return arrangeLabelSections(value);
  const rank = (element: DesignElement) => element.surfaceRole === 'frame' ? 0 : element.surfaceRole === 'border' ? 2 : 1;
  return { ...value, document: { ...value.document, elements: [...value.document.elements].sort((a, b) => rank(a) - rank(b)) } };
}
/** Swap every area for another set. Words, logos and other artwork stay exactly where they are. */
export function replaceAreas(value: SurfaceArtwork, areas: DesignElement[]): SurfaceArtwork {
  const old = new Set(surfaceAreas(value).map(area => area.id)), kept = value.document.elements.filter(element => !old.has(element.id)), document = old.size ? editSurfaceDocument(value, kept) : { ...value.document, revision: value.document.revision + 1 };
  return arrange({ ...value, document: { ...document, elements: [...document.elements, ...areas], frames: [...document.frames, ...areas.map(areaFrame)] } });
}
export function addAreas(value: SurfaceArtwork, areas: DesignElement[]): SurfaceArtwork {
  return arrange({ ...value, document: { ...value.document, revision: value.document.revision + 1, elements: [...value.document.elements, ...areas], frames: [...value.document.frames, ...areas.map(areaFrame)] } });
}
export function updateAreas(value: SurfaceArtwork, changes: Map<string, DesignElement>): SurfaceArtwork {
  const document = editSurfaceDocument(value, value.document.elements.map(element => changes.get(element.id) ?? element));
  return { ...value, document: { ...document, frames: document.frames.map(frame => { const area = frame.leaderId ? changes.get(frame.leaderId) : undefined; return area ? { ...frame, fill: area.shapeFillColor ?? frame.fill } : frame; }) } };
}
export function removeArea(value: SurfaceArtwork, id: string): SurfaceArtwork { return { ...value, document: editSurfaceDocument(value, value.document.elements.filter(element => element.id !== id)) }; }
/** Cut one area into two that share an edge. */
export function splitArea(value: SurfaceArtwork, id: string, across: 'side' | 'stack', colour: string): { value: SurfaceArtwork; id: string } {
  const area = surfaceAreas(value).find(item => item.id === id); if (!area) return { value, id };
  const { kind, params } = areaParams(area), side = across === 'side', width = side ? area.width / 2 : area.width, height = side ? area.height : area.height / 2, a = area.rotation * Math.PI / 180;
  const place = (sign: number) => ({ x: area.x + (side ? Math.cos(a) * width / 2 : -Math.sin(a) * height / 2) * sign, y: area.y + (side ? Math.sin(a) * width / 2 : Math.cos(a) * height / 2) * sign, width, height });
  const second = { ...createArea({ x: 0, y: 0, width, height, colour }), ...place(1), rotation: area.rotation };
  const next = updateAreas(value, new Map([[id, shapeArea({ ...area, ...place(-1) }, kind, params)]]));
  return { value: addAreas(next, [second]), id: second.id };
}
export function moveAreaOrder(value: SurfaceArtwork, id: string, step: 1 | -1): SurfaceArtwork {
  const order = surfaceAreas(value).map(area => area.id), at = order.indexOf(id), to = at + step; if (at < 0 || to < 0 || to >= order.length) return value;
  [order[at], order[to]] = [order[to], order[at]];
  const byId = new Map(value.document.elements.map(element => [element.id, element])), set = new Set(order); let index = 0;
  return { ...value, document: { ...value.document, revision: value.document.revision + 1, elements: value.document.elements.map(element => set.has(element.id) ? byId.get(order[index++])! : element) } };
}

/* ── Shared edges ─────────────────────────────────────────── */
export interface AreaDivider { axis: 'x' | 'y'; at: number; from: number; to: number; edges: { id: string; side: 'start' | 'end' }[] }
/** Straight edges inside the item. Areas that meet share one divider, so moving it never leaves a gap. */
export function areaDividers(value: SurfaceArtwork): AreaDivider[] {
  const { width, height } = value.surface, near = Math.max(width, height) * .004, result: AreaDivider[] = [];
  for (const area of surfaceAreas(value)) {
    if (Math.abs(area.rotation % 360) > .01 || area.locked) continue;
    const left = area.x - area.width / 2, top = area.y - area.height / 2, right = left + area.width, bottom = top + area.height;
    for (const [axis, side, at, from, to, limit] of [['x', 'start', left, top, bottom, width], ['x', 'end', right, top, bottom, width], ['y', 'start', top, left, right, height], ['y', 'end', bottom, left, right, height]] as const) {
      if (at <= near || at >= limit - near) continue;
      const shared = result.find(item => item.axis === axis && Math.abs(item.at - at) <= near && from <= item.to + near && to >= item.from - near);
      if (shared) { shared.edges.push({ id: area.id, side }); shared.from = Math.min(shared.from, from); shared.to = Math.max(shared.to, to); }
      else result.push({ axis, at, from, to, edges: [{ id: area.id, side }] });
    }
  }
  return result;
}
export function moveDivider(value: SurfaceArtwork, divider: AreaDivider, to: number): SurfaceArtwork {
  const limit = divider.axis === 'x' ? value.surface.width : value.surface.height, smallest = limit * .02, areas = surfaceAreas(value), horizontal = divider.axis === 'x'; let low = 0, high = limit;
  const bounds = (area: DesignElement) => horizontal ? [area.x - area.width / 2, area.x + area.width / 2] : [area.y - area.height / 2, area.y + area.height / 2];
  for (const edge of divider.edges) { const area = areas.find(item => item.id === edge.id); if (!area) continue; const [start, end] = bounds(area); if (edge.side === 'start') high = Math.min(high, end - smallest); else low = Math.max(low, start + smallest); }
  const at = Math.max(low, Math.min(high, to)), changes = new Map<string, DesignElement>();
  for (const edge of divider.edges) {
    const area = changes.get(edge.id) ?? areas.find(item => item.id === edge.id); if (!area) continue;
    const [start, end] = bounds(area), a = edge.side === 'start' ? at : start, b = edge.side === 'start' ? end : at, { kind, params } = areaParams(area);
    changes.set(edge.id, area.svgPrecision ? { ...area, ...(horizontal ? { x: (a + b) / 2, width: b - a } : { y: (a + b) / 2, height: b - a }) } : shapeArea({ ...area, ...(horizontal ? { x: (a + b) / 2, width: b - a } : { y: (a + b) / 2, height: b - a }) }, kind, params));
  }
  return updateAreas(value, changes);
}

/* ── Layouts ─────────────────────────────────────────────── */
type LayoutArea = { kind?: AreaKind; params?: AreaParams; box: [number, number, number, number]; tone: number };
export const AREA_LAYOUTS: { id: string; label: string; areas: LayoutArea[] }[] = [
  { id: 'plain', label: 'Plain', areas: [] },
  { id: 'half', label: 'Half', areas: [{ box: [.5, 0, .5, 1], tone: 0 }] },
  { id: 'lower', label: 'Lower half', areas: [{ box: [0, .5, 1, .5], tone: 0 }] },
  { id: 'band', label: 'Band', areas: [{ box: [0, .32, 1, .36], tone: 0 }] },
  { id: 'header', label: 'Header', areas: [{ box: [0, 0, 1, .26], tone: 0 }] },
  { id: 'footer', label: 'Footer', areas: [{ box: [0, .76, 1, .24], tone: 0 }] },
  { id: 'edges', label: 'Two edges', areas: [{ box: [0, 0, 1, .16], tone: 0 }, { box: [0, .84, 1, .16], tone: 0 }] },
  { id: 'side', label: 'Side', areas: [{ box: [0, 0, .26, 1], tone: 0 }] },
  { id: 'thirds', label: 'Thirds', areas: [{ box: [0, 0, 1, 1 / 3], tone: 0 }, { box: [0, 1 / 3, 1, 1 / 3], tone: 1 }, { box: [0, 2 / 3, 1, 1 / 3], tone: 2 }] },
  { id: 'columns', label: 'Columns', areas: [{ box: [0, 0, 1 / 3, 1], tone: 0 }, { box: [1 / 3, 0, 1 / 3, 1], tone: 1 }, { box: [2 / 3, 0, 1 / 3, 1], tone: 2 }] },
  { id: 'blocks', label: 'Blocks', areas: [{ box: [0, 0, .5, .5], tone: 0 }, { box: [.5, 0, .5, .5], tone: 1 }, { box: [0, .5, .5, .5], tone: 2 }] },
  { id: 'diagonal', label: 'Diagonal', areas: [{ kind: 'diagonal', params: { slope: 60 }, box: [0, .3, 1, .7], tone: 0 }] },
  { id: 'corner', label: 'Corner', areas: [{ kind: 'corner', params: { turn: 3 }, box: [.45, .25, .55, .75], tone: 0 }] },
  { id: 'curve', label: 'Curve', areas: [{ kind: 'curve', params: { bend: 45 }, box: [0, .5, 1, .5], tone: 0 }] },
  { id: 'wave', label: 'Wave', areas: [{ kind: 'wave', params: { count: 2, depth: 26 }, box: [0, .52, 1, .48], tone: 0 }] },
  { id: 'circle', label: 'Circle', areas: [{ kind: 'circle', params: { size: 92 }, box: [0, 0, 1, 1], tone: 0 }] },
  { id: 'frame', label: 'Frame', areas: [{ kind: 'frame', params: { weight: 9 }, box: [0, 0, 1, 1], tone: 0 }] },
  { id: 'stripes', label: 'Stripes', areas: [{ kind: 'stripes', params: { count: 5, weight: 50, angle: 0 }, box: [0, 0, 1, 1], tone: 0 }] },
  { id: 'pinstripe', label: 'Pinstripe', areas: [{ kind: 'stripes', params: { count: 14, weight: 12, angle: 90 }, box: [0, 0, 1, 1], tone: 0 }] },
  { id: 'hazard', label: 'Slanted', areas: [{ kind: 'stripes', params: { count: 9, weight: 50, angle: -45 }, box: [0, .8, 1, .2], tone: 0 }] },
  { id: 'checks', label: 'Checks', areas: [{ kind: 'checks', params: { count: 12 }, box: [0, .76, 1, .24], tone: 0 }] },
  { id: 'dots', label: 'Dots', areas: [{ kind: 'dots', params: { count: 12, size: 45 }, box: [0, 0, 1, 1], tone: 0 }] },
];
export const layoutAreas = (id: string, width: number, height: number, tones: string[]): DesignElement[] => (AREA_LAYOUTS.find(item => item.id === id)?.areas ?? []).map(area => createArea({ kind: area.kind, params: area.params, x: area.box[0] * width, y: area.box[1] * height, width: area.box[2] * width, height: area.box[3] * height, colour: tones[area.tone % tones.length] }));

/* ── Colour ──────────────────────────────────────────────── */
export const hex6 = (value?: string) => { const raw = value?.trim().toLowerCase() ?? ''; return /^#[0-9a-f]{6}/.test(raw) ? raw.slice(0, 7) : /^#[0-9a-f]{3}$/.test(raw) ? `#${[...raw.slice(1)].map(c => c + c).join('')}` : raw === 'white' ? '#ffffff' : raw === 'black' ? '#000000' : undefined; };
const luminance = (value: string) => (hex6(value) ?? '#ffffff').slice(1).match(/../g)!.map(part => parseInt(part, 16) / 255).reduce((sum, v, i) => sum + [.2126, .7152, .0722][i] * (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4), 0);
export const contrast = (a: string, b: string) => { const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y); return (high + .05) / (low + .05); };
export const readableOn = (ground: string, choices: string[]) => [...choices, '#171717', '#ffffff'].find(choice => contrast(choice, ground) >= 4.5) ?? (luminance(ground) > .3 ? '#171717' : '#ffffff');

const points = (path: ShapePath): Point[] => path.nodes.flatMap((node, i) => { const next = path.nodes[(i + 1) % path.nodes.length]; if (!node.out && !next.in) return [[node.x, node.y] as Point]; const a = node.out ?? node, b = next.in ?? next; return [0, .25, .5, .75].map(t => { const s = 1 - t; return [s ** 3 * node.x + 3 * s * s * t * a.x + 3 * s * t * t * b.x + t ** 3 * next.x, s ** 3 * node.y + 3 * s * s * t * a.y + 3 * s * t * t * b.y + t ** 3 * next.y] as Point; }); });
export function areaCovers(area: DesignElement, x: number, y: number): boolean {
  const angle = -area.rotation * Math.PI / 180, dx = x - area.x, dy = y - area.y, u = (dx * Math.cos(angle) - dy * Math.sin(angle)) / area.width * 100 + 50, v = (dx * Math.sin(angle) + dy * Math.cos(angle)) / area.height * 100 + 50;
  if (u < 0 || u > 100 || v < 0 || v > 100) return false;
  if (!area.shapePath) return true;
  let inside = false;
  for (const path of [area.shapePath, ...(area.shapePath.subpaths ?? [])]) { const line = points(path); for (let i = 0, j = line.length - 1; i < line.length; j = i++) if ((line[i][1] > v) !== (line[j][1] > v) && u < (line[j][0] - line[i][0]) * (v - line[i][1]) / (line[j][1] - line[i][1]) + line[i][0]) inside = !inside; }
  return inside;
}
export const colourAt = (value: SurfaceArtwork, x: number, y: number, ground: string) => [...surfaceAreas(value)].reverse().find(area => areaCovers(area, x, y))?.shapeFillColor ?? ground;
export const paintElement = (element: DesignElement, colour: string): DesignElement => ({ ...element, color: colour, surfaceColourLinks: undefined, ...(element.type === 'text' ? { textAppearance: element.textAppearance?.map(item => item.type === 'fill' ? { ...item, colour } : item) } : { shapeFillColor: colour }) });
export const isFabric = (element: DesignElement) => Boolean(element.locked && element.svgPrecision && !element.svgPrecision.owner);
/** Words that have ended up on a colour they disappear into take a readable one. */
export function keepWordsReadable(value: SurfaceArtwork, ground: string, inks: string[]): SurfaceArtwork {
  const elements = value.document.elements.map(element => {
    if (element.type !== 'text' || element.hidden) return element;
    const link = element.surfaceColourLinks?.fill, colour = hex6((link && value.surface.colours?.[link]?.hex) || element.color) ?? '#171717', behind = colourAt(value, element.x, element.y, ground);
    return contrast(colour, behind) >= 2.6 ? element : paintElement(element, readableOn(behind, inks));
  });
  return { ...value, document: { ...value.document, elements } };
}
/** Every plain colour the artwork uses, most used first. */
export function artworkColours(value: SurfaceArtwork): { hex: string; use: string }[] {
  const areas = new Set(surfaceAreas(value).map(area => area.id)), found: { hex: string; use: string }[] = [];
  const read = (element: DesignElement, use?: string) => {
    if (element.hidden || isFabric(element) || element.surfaceRole === 'border' || element.type === 'image') return;
    const kind = use ?? (areas.has(element.id) ? 'Colour area' : element.type === 'text' ? 'Text' : 'Shape'), link = element.surfaceColourLinks?.fill, linked = link ? value.surface.colours?.[link]?.hex : undefined;
    const fill = hex6(linked ?? (element.type === 'text' ? element.color : element.shapeFillColor));
    if (fill && (element.type === 'text' || element.type === 'shape' && element.shapeFilled !== false)) found.push({ hex: fill, use: kind });
    const line = hex6(element.type === 'shape' ? element.shapeStrokeColor : element.borderColor); if (line && (element.borderWidth ?? 0) > 0) found.push({ hex: line, use: 'Line' });
    element.children?.forEach(child => read(child, use ?? 'Artwork'));
  };
  value.document.elements.forEach(element => read(element));
  return found;
}
/** Change one colour everywhere in the artwork at once. */
export function recolourArtwork(value: SurfaceArtwork, from: string, to: string): SurfaceArtwork {
  const target = hex6(from); let changed = false;
  const swap = (element: DesignElement): DesignElement => {
    if (isFabric(element) || element.surfaceRole === 'border' || element.type === 'image') return element;
    let next = element;
    if (!element.surfaceColourLinks?.fill && (hex6(element.type === 'text' ? element.color : element.shapeFillColor) === target)) next = paintElement(next, to);
    if (hex6(element.shapeStrokeColor) === target && (element.borderWidth ?? 0) > 0) next = { ...next, shapeStrokeColor: to };
    if (hex6(element.borderColor) === target && (element.borderWidth ?? 0) > 0) next = { ...next, borderColor: to };
    if (element.children) { const children = element.children.map(swap); if (children.some((child, i) => child !== element.children![i])) next = { ...next, children }; }
    if (next !== element) changed = true;
    return next;
  };
  const elements = value.document.elements.map(swap);
  return changed ? { ...value, document: { ...value.document, revision: value.document.revision + 1, elements, frames: value.document.frames.map(frame => frame.leaderId && hex6(frame.fill) === target ? { ...frame, fill: to } : frame) } } : value;
}

export interface SurfacePalette { id: string; label: string; ground: string; ink: string; tones: [string, string, string] }
const palette = (id: string, label: string, ground: string, ink: string, ...tones: [string, string, string]): SurfacePalette => ({ id, label, ground, ink, tones });
export const SURFACE_PALETTES: SurfacePalette[] = [
  palette('chalk', 'Chalk', '#ffffff', '#171717', '#171717', '#d9d5cb', '#8d8a82'),
  palette('ink', 'Ink', '#161616', '#f4f1ea', '#f4f1ea', '#4a4845', '#a39d92'),
  palette('bone', 'Bone', '#efe9dc', '#2a2622', '#2a2622', '#c8b99a', '#8a7a62'),
  palette('sage', 'Sage', '#e6eadf', '#26352b', '#51664f', '#b8c4a8', '#26352b'),
  palette('forest', 'Forest', '#1f3a2d', '#efe7d2', '#d9c48d', '#3f6350', '#efe7d2'),
  palette('navy', 'Navy', '#17233f', '#f3efe4', '#c7a15a', '#3d4f78', '#f3efe4'),
  palette('sky', 'Sky', '#dfe9f1', '#1c2b3b', '#6f97b8', '#1c2b3b', '#ffffff'),
  palette('cobalt', 'Cobalt', '#f5f3ec', '#1f3fae', '#1f3fae', '#b9c6ee', '#101b46'),
  palette('brick', 'Brick', '#f2e6d8', '#7a2a1c', '#a4402b', '#dfa987', '#3b1a14'),
  palette('oxblood', 'Oxblood', '#4b1520', '#f0dfcf', '#c58a6d', '#72303a', '#f0dfcf'),
  palette('signal', 'Signal', '#f7f5ef', '#171717', '#cc2d24', '#171717', '#d8d3c6'),
  palette('sun', 'Sun', '#f6c945', '#1c1a14', '#1c1a14', '#fff4cf', '#d2782c'),
  palette('clay', 'Clay', '#c98a63', '#2b1a12', '#f0dcc6', '#8c5236', '#2b1a12'),
  palette('lilac', 'Lilac', '#e4dcec', '#33244a', '#8d74b3', '#33244a', '#ffffff'),
  palette('mint', 'Mint', '#d5ede2', '#103d33', '#103d33', '#f58b6c', '#ffffff'),
  palette('acid', 'Acid', '#15170f', '#d8f24a', '#d8f24a', '#6d7a25', '#f2f2ea'),
  palette('blush', 'Blush', '#f6dfdc', '#4a1f2b', '#d9677a', '#4a1f2b', '#fff6f2'),
  palette('kraft', 'Kraft', '#c9a474', '#2d2116', '#2d2116', '#f3e8d4', '#8b6236'),
];
/** Areas that matched before still match afterwards. Colours that belong to a logo or picture are left alone. */
export function paintArtwork(value: SurfaceArtwork, colours: SurfacePalette, before: { ground: string; ink: string }): SurfaceArtwork {
  const tones = new Map<string, string>(), next = new Map<string, DesignElement>();
  for (const area of surfaceAreas(value)) { const key = hex6(area.shapeFillColor) ?? area.id; if (!tones.has(key)) tones.set(key, colours.tones[tones.size % 3]); next.set(area.id, paintElement(area, tones.get(key)!)); }
  const frames = value.document.frames.map(frame => frame.leaderId && next.has(frame.leaderId) ? { ...frame, fill: next.get(frame.leaderId)!.shapeFillColor! } : frame);
  const painted = { ...value, document: { ...value.document, revision: value.document.revision + 1, frames, elements: value.document.elements.map(element => next.get(element.id) ?? element) } };
  const ink = hex6(before.ink), ground = hex6(before.ground), swap = (hex?: string) => { const key = hex6(hex); return key === ink || key === '#171717' ? colours.ink : key === ground ? colours.ground : key ? tones.get(key) : undefined; };
  const elements = painted.document.elements.map(element => {
    if (next.has(element.id) || isFabric(element) || element.surfaceRole === 'border' || element.type === 'image' || element.type === 'group') return element;
    const behind = colourAt(painted, element.x, element.y, colours.ground), link = element.surfaceColourLinks?.fill, now = (link && value.surface.colours?.[link]?.hex) || element.color;
    if (element.type === 'text') { const wanted = swap(now) ?? colours.ink; return paintElement(element, contrast(wanted, behind) >= 2.6 ? wanted : readableOn(behind, [colours.ink, colours.ground, ...colours.tones])); }
    if (element.type !== 'shape') return element;
    const fill = element.shapeFilled !== false ? swap(element.shapeFillColor) : undefined, line = (element.borderWidth ?? 0) > 0 ? swap(element.shapeStrokeColor) : undefined, seen = (colour: string) => contrast(colour, behind) >= 1.5 ? colour : readableOn(behind, [colours.ink, colours.ground]);
    return { ...(fill ? paintElement(element, seen(fill)) : element), ...(line ? { shapeStrokeColor: seen(line), borderColor: seen(line) } : {}) };
  });
  return { ...painted, document: { ...painted.document, elements } };
}
