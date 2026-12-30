import { editableSvgPath } from '../artworkMotifs';
import { fitPenPath, mapShapePath } from '../artworkPathOperations';
import { BRUSH_PRESETS, type BrushPreset } from '../drawingBrush';
import { pathBrushPatch } from '../pathBrush';
import { groupDesignLayers } from '../designGroups';
import type { ShapePath } from '../shapeGeometry';
import { WIDTH_PRESETS } from '../../components/builder/artwork-engine/geometry/widthProfile';
import { DEFAULT_PRINT_METHOD, type DesignElement } from '../../components/builder/PrintStudioEditor';
import { outlinePath } from './redrawPrints';
import { ArtworkOpError, applyEffect, createShape, type ArtworkResult, type ArtworkScene } from './artworkOps';

/**
 * Ceriga AI's hand: a whole drawing in one step, made of the pen paths, ready-made shapes, live brushes and effects people use themselves.
 * Each part (Mouth, Left eye…) is one layer; every shape in it keeps its points, colour, line and brush.
 */
export type DrawnEffect = { effect: string; amount?: number; settings?: Record<string, number | string> };
export type DrawnShape = { name?: string; d?: string; outline?: string; shape?: string; box?: { x: number; y: number; width: number; height: number }; turn?: number; effects?: DrawnEffect[]; fill?: string; line?: string; width?: number; brush?: string; taper?: string; opacity?: number; inside?: string };
export type DrawFrame = { over?: string; x?: number; y?: number; width?: number };
export type DrawArgs = DrawFrame & { parts: { name: string; replace?: string; shapes: DrawnShape[] }[]; grid_height?: number; side?: 'front' | 'back' };
export type ShapeEdit = Partial<DrawnShape> & { shape_id: string; hidden?: boolean; remove?: boolean };

export const DRAW_GRID = 1000, MAX_DRAWN_SHAPES = 80;
const MAX_POINTS = 400, HEX = /^#[0-9a-f]{6}$/i, PATH = /^[\sMmLlHhVvCcSsQqTtAaZz0-9.,+\-eE]+$/;
const newId = () => `ai-${crypto.randomUUID().slice(0, 8)}`;

/** Path data only: letters, numbers and separators, turned straight into pen points. Nothing is ever inserted as markup. */
export function readDrawnPath(d: string, where: string): ShapePath {
  if (typeof d !== 'string' || !/^\s*[Mm]/.test(d) || !PATH.test(d)) throw new ArtworkOpError(`${where}: d must be path data that starts with M, e.g. "M100 200 C150 120 300 120 350 200 Z".`);
  let path: ShapePath;
  try { path = editableSvgPath(d); } catch { throw new ArtworkOpError(`${where}: this path could not be read.`); }
  const parts = [path, ...(path.subpaths ?? [])].filter(part => part.nodes.length > 1), count = parts.reduce((sum, part) => sum + part.nodes.length, 0);
  if (!parts.length) throw new ArtworkOpError(`${where}: a path needs at least two points.`);
  if (count > MAX_POINTS) throw new ArtworkOpError(`${where}: use at most ${MAX_POINTS} points in one shape; split it into several.`);
  parts.forEach(part => part.nodes.forEach(node => [node, node.in, node.out].forEach(point => { if (point && !(Math.abs(point.x) <= 4000 && Math.abs(point.y) <= 4000)) throw new ArtworkOpError(`${where}: keep points near the 0–${DRAW_GRID} grid.`); })));
  const { subpaths: _, ...first } = parts[0];
  return { ...first, ...(parts.length > 1 ? { subpaths: parts.slice(1) } : {}) };
}

/** Drawing over a print: the grid covers exactly that object, so measured outlines land where they were. */
export function frameOver<T extends DrawFrame & { grid_height?: number }>(elements: DesignElement[], args: T): T {
  if (!args.over) return args;
  const under = elements.find(item => item.id === args.over);
  if (!under) throw new ArtworkOpError(`There is no object with id ${args.over} to draw over.`);
  return { ...args, x: under.x, y: under.y, width: under.width, grid_height: under.height / under.width * DRAW_GRID };
}
/** Grid units to artwork units. Without a frame the drawing fills the print area, so a second call lines up with the first. */
export function drawFrame(scene: ArtworkScene, args: DrawFrame & { grid_height?: number }) {
  const ratio = Math.min(args.over ? 40 : 4, Math.max(args.over ? .025 : .25, (args.grid_height ?? DRAW_GRID) / DRAW_GRID)), { area } = scene;
  const width = args.width ?? Math.min(area.width, area.height / ratio), x = args.x ?? area.x + area.width / 2, y = args.y ?? area.y + area.height / 2;
  if (!(width > 0)) throw new ArtworkOpError('The drawing needs a width.');
  return { x, y, width, height: width * ratio, scale: width / DRAW_GRID, left: x - width / 2, top: y - width * ratio / 2 };
}
type Frame = ReturnType<typeof drawFrame>;

function brushOf(id: string | undefined, where: string) {
  if (!id || id === 'none') return undefined;
  const brush = BRUSH_PRESETS.find(item => item.id === id && item.id !== 'distress-brush');
  if (!brush) throw new ArtworkOpError(`${where}: brush must be one of ${BRUSH_PRESETS.filter(item => item.id !== 'distress-brush').map(item => item.id).join(', ')}.`);
  return brush.id as BrushPreset;
}
function taperOf(id: string | undefined, where: string) {
  if (!id || id === 'none') return undefined;
  const profile = WIDTH_PRESETS.find(item => item.id === id);
  if (!profile) throw new ArtworkOpError(`${where}: taper must be one of ${WIDTH_PRESETS.map(item => item.id).join(', ')}.`);
  return { stops: profile.stops.map(stop => ({ ...stop })) };
}
const ink = (value: string | undefined, where: string) => { if (value !== undefined && !HEX.test(value)) throw new ArtworkOpError(`${where}: colours are #rrggbb.`); return value; };

const withEffects = (element: DesignElement, effects: DrawnEffect[] = []) => effects.reduce((item, effect) => applyEffect([item], { ...effect, id: item.id }).elements[0], element);

function shapeFrom(scene: ArtworkScene, shape: DrawnShape, frame: Frame, where: string, base: Partial<DesignElement>): DesignElement {
  const fill = ink(shape.fill, where), line = ink(shape.line, where), brush = brushOf(shape.brush, where), taper = taperOf(shape.taper, where);
  if (!fill && !line) throw new ArtworkOpError(`${where}: give a fill, a line colour or both.`);
  if ([shape.d, shape.shape, shape.outline].filter(Boolean).length !== 1) throw new ArtworkOpError(`${where}: give one of d (a drawn path), outline (a measured one) or shape with box (a ready-made shape).`);
  const traced = shape.outline ? outlinePath(shape.outline) : undefined;
  if (shape.outline && !traced) throw new ArtworkOpError(`${where}: there is no measured outline ${shape.outline}. Call measure_outlines again and use its ids.`);
  if (shape.shape && !shape.box) throw new ArtworkOpError(`${where}: a ready-made shape needs box: centre x, y, width and height on the grid.`);
  const drawn = traced ?? (shape.d ? readDrawnPath(shape.d, where) : undefined);
  const path = drawn && mapShapePath(drawn, point => ({ x: frame.left + point.x * frame.scale, y: frame.top + point.y * frame.scale }));
  // Line width is part of the drawing, so it grows and shrinks with the grid.
  const width = line ? Math.max(.2, Math.min(300, shape.width ?? 6)) * frame.scale : 0;
  const ready = shape.shape && createShape([], scene, { shape: shape.shape, x: frame.left + shape.box!.x * frame.scale, y: frame.top + shape.box!.y * frame.scale, width: Math.max(1, shape.box!.width * frame.scale), height: Math.max(1, shape.box!.height * frame.scale) }).elements[0];
  let next = { ...(ready || { ...fitPenPath(path as ShapePath), content: 'custom-path' }), id: newId(), type: 'shape', layerName: shape.name?.trim().slice(0, 60) || undefined, rotation: shape.turn ?? 0,
    color: fill ?? line, opacity: Math.max(0, Math.min(100, shape.opacity ?? 100)), locked: false, shapeGeometry: 'bounds', shapeFilled: Boolean(fill), shapeFillColor: fill ?? line, shapeFillRule: 'evenodd',
    shapeStrokeColor: line ?? fill, borderWidth: width, shapeStrokeCap: 'round', shapeStrokeJoin: 'round', ...(line && taper && !brush ? { shapeWidthProfile: taper } : {}), ...base } as DesignElement;
  if (line && brush) next = { ...next, ...pathBrushPatch(next, brush), borderWidth: width };
  return withEffects(next, shape.effects);
}
/** Shapes kept inside an earlier shape of the same part: shading that never spills over an edge. */
function keepInside(shapes: DrawnShape[], made: DesignElement[], known: DesignElement[], where: string) {
  return made.map((item, index) => {
    const name = shapes[index].inside?.trim().toLowerCase(); if (!name) return item;
    const owner = [...known, ...made.slice(0, index)].findLast(other => other.layerName?.toLowerCase() === name);
    if (!owner) throw new ArtworkOpError(`${where}: "inside" must name an earlier shape in the same part ("${shapes[index].inside}" was not found).`);
    if (owner.shapePath ? !owner.shapePath.closed : !owner.shapeFilled) throw new ArtworkOpError(`${where}: "${owner.layerName}" must be a closed shape to keep others inside it.`);
    return { ...item, clipToArtworkId: owner.id, clipToArtworkIds: [owner.id], layerOrderExplicit: true };
  });
}
const listed = (element: DesignElement) => ({ part_id: element.id, name: element.layerName, shapes: (element.children ?? [element]).map(child => ({ shape_id: child.id, name: child.layerName })) });

export function drawArtwork(elements: DesignElement[], scene: ArtworkScene, asked: DrawArgs): ArtworkResult {
  const args = frameOver(elements, asked), under = elements.find(item => item.id === args.over);
  const total = args.parts?.reduce((sum, part) => sum + (part.shapes?.length ?? 0), 0) ?? 0;
  if (!total) throw new ArtworkOpError('Give at least one part with shapes.');
  if (total > MAX_DRAWN_SHAPES) throw new ArtworkOpError(`Draw at most ${MAX_DRAWN_SHAPES} shapes in one step, then add more parts in the next.`);
  const frame = drawFrame(scene, args), side = scene.sided ? args.side ?? under?.side ?? scene.side : undefined, made: DesignElement[] = [];
  let next = elements;
  for (const part of args.parts) {
    const name = part.name?.trim().slice(0, 60) || 'Drawing', where = (index: number) => `${name}, shape ${index + 1}`;
    if (!part.shapes?.length) throw new ArtworkOpError(`${name} has no shapes.`);
    const old = part.replace ? next.find(item => item.id === part.replace) : undefined;
    if (part.replace && !old) throw new ArtworkOpError(`There is no part with id ${part.replace}.`);
    if (old?.locked) throw new ArtworkOpError(`${old.layerName ?? 'That part'} is locked.`);
    // Only a drawing may be drawn over: a photo or live text is never swapped out from under the user.
    if (old && !['shape', 'group', 'drawing'].includes(old.type)) throw new ArtworkOpError('Only drawn parts can be redrawn. Hide the original instead, so it is kept.');
    const base = { side: old?.side ?? side, printMethod: old?.printMethod ?? under?.printMethod ?? DEFAULT_PRINT_METHOD };
    const shapes = keepInside(part.shapes, part.shapes.map((shape, index) => shapeFrom(scene, shape, frame, where(index), base)), [], name);
    let element: DesignElement;
    if (shapes.length === 1) element = { ...shapes[0], layerName: name };
    else { const id = newId(); element = { ...groupDesignLayers(shapes, shapes.map(shape => shape.id), id)[0], layerName: name }; }
    if (old) element = { ...element, id: old.id, opacity: old.opacity };
    made.push(element);
    next = old ? next.map(item => item.id === old.id ? element : item) : [...next, element];
  }
  return { elements: next, selectedId: made.at(-1)!.id, summary: `Drew ${made.map(item => item.layerName).slice(0, 4).join(', ')}${made.length > 4 ? ` and ${made.length - 4} more` : ''} as editable shapes`,
    data: { ids: made.map(item => item.id), editable: true, parts: made.map(listed), frame: { x: frame.x, y: frame.y, width: frame.width, grid_height: args.grid_height ?? DRAW_GRID }, note: 'Pass the same frame to add parts that line up. Change single shapes with edit_drawn_shapes.' } };
}

/** Where a point on the canvas falls inside a part that may have been moved, turned, stretched or flipped since. */
function intoGroup(group: DesignElement, point: { x: number; y: number }) {
  const angle = -group.rotation * Math.PI / 180, dx = point.x - group.x, dy = point.y - group.y;
  const x = (dx * Math.cos(angle) - dy * Math.sin(angle)) / group.width * (group.flipHorizontal ? -1 : 1), y = (dx * Math.sin(angle) + dy * Math.cos(angle)) / group.height * (group.flipVertical ? -1 : 1);
  return { x: (x + .5) * (group.groupSourceWidth ?? group.width), y: (y + .5) * (group.groupSourceHeight ?? group.height) };
}

export function editDrawnShapes(elements: DesignElement[], scene: ArtworkScene, asked: DrawFrame & { id: string; grid_height?: number; shapes?: ShapeEdit[]; add?: DrawnShape[] }): ArtworkResult {
  const args = frameOver(elements, asked);
  const group = elements.find(item => item.id === args.id);
  if (!group) throw new ArtworkOpError(`There is no part with id ${args.id}.`);
  if (group.locked) throw new ArtworkOpError('Unlock this part first.');
  const single = group.type === 'shape';
  if (!single && (group.type !== 'group' || !group.children?.length)) throw new ArtworkOpError('Choose a drawn part or a group of shapes.');
  if (!args.shapes?.length && !args.add?.length) throw new ArtworkOpError('Give shapes to change or add.');
  if (single && args.add?.length) throw new ArtworkOpError('This part is one shape. Draw the extra shapes as a new part, or redraw it with draw_artwork replace.');
  const frame = drawFrame(scene, args), grow = single ? 1 : (group.groupSourceWidth ?? group.width) / group.width;
  let children = single ? [group] : group.children!;
  const settle = (element: DesignElement): DesignElement => {
    if (single) return element;
    if (!element.shapePath) { const at = intoGroup(group, element); return { ...element, ...at, width: element.width * grow, height: element.height * grow, rotation: element.rotation - group.rotation, borderWidth: (element.borderWidth ?? 0) * grow }; }
    const world = mapShapePath(element.shapePath, point => intoGroup(group, { x: element.x + (point.x / 100 - .5) * element.width, y: element.y + (point.y / 100 - .5) * element.height }));
    return { ...element, ...fitPenPath(world), borderWidth: (element.borderWidth ?? 0) * grow };
  };
  for (const edit of args.shapes ?? []) {
    const child = children.find(item => item.id === edit.shape_id), where = child?.layerName ?? edit.shape_id;
    if (!child) throw new ArtworkOpError(`There is no shape ${edit.shape_id} in this part. Shapes: ${children.map(item => `${item.id} (${item.layerName ?? item.type})`).slice(0, 40).join(', ')}.`);
    if (child.locked) throw new ArtworkOpError(`${where} is locked.`);
    if (edit.remove) {
      if (single || children.length === 1) throw new ArtworkOpError('That is the last shape in the part. Remove the part with delete_objects.');
      children = children.filter(item => item !== child).map(item => item.clipToArtworkIds?.includes(child.id) ? { ...item, clipToArtworkId: undefined, clipToArtworkIds: undefined } : item);
      continue;
    }
    if (child.type !== 'shape' && (edit.d || edit.brush || edit.taper || edit.width !== undefined || edit.line)) throw new ArtworkOpError(`${where} is not a drawn shape.`);
    const fill = ink(edit.fill, where), line = ink(edit.line, where), brush = brushOf(edit.brush, where), taper = taperOf(edit.taper, where);
    let next: DesignElement = { ...child, ...(edit.name ? { layerName: edit.name.slice(0, 60) } : {}), ...(edit.opacity !== undefined ? { opacity: Math.max(0, Math.min(100, edit.opacity)) } : {}), ...(edit.hidden !== undefined ? { hidden: edit.hidden } : {}),
      ...(fill ? child.type === 'shape' ? { shapeFilled: true, shapeFillColor: fill, color: fill } : { color: fill } : {}), ...(line ? { shapeStrokeColor: line, borderWidth: child.borderWidth || 6 * frame.scale * grow } : {}),
      ...(edit.width !== undefined ? { borderWidth: Math.max(0, Math.min(300, edit.width)) * frame.scale * grow } : {}) };
    if (edit.d) { const drawn = settle({ ...next, ...fitPenPath(mapShapePath(readDrawnPath(edit.d, where), point => ({ x: frame.left + point.x * frame.scale, y: frame.top + point.y * frame.scale }))), rotation: 0 }); next = { ...drawn, borderWidth: next.borderWidth }; }
    if (edit.brush === 'none') next = { ...next, shapeBrush: undefined };
    else if (brush) next = { ...next, ...pathBrushPatch(next, brush), borderWidth: next.borderWidth || 6 * frame.scale * grow, shapeWidthProfile: undefined };
    if (edit.taper) next = { ...next, shapeWidthProfile: taper };
    if (edit.turn !== undefined) next = { ...next, rotation: edit.turn };
    next = withEffects(next, edit.effects);
    children = children.map(item => item === child ? next : item);
  }
  if (args.add?.length) {
    if (children.length + args.add.length > 200) throw new ArtworkOpError('This part is full. Draw the rest as a new part.');
    const drawn = args.add.map((shape, index) => settle(shapeFrom(scene, shape, frame, `New shape ${index + 1}`, { side: group.side, printMethod: group.printMethod })));
    children = [...children, ...keepInside(args.add, drawn, children, group.layerName ?? 'This part')];
  }
  const next = single ? children[0] : { ...group, children };
  return { elements: elements.map(item => item.id === group.id ? next : item), selectedId: group.id, summary: `Refined ${group.layerName ?? 'the drawing'}`, data: { id: group.id, editable: true, ...listed(next) } };
}

/** What the AI can read back about a part before changing it. */
export const drawnShapeList = (element: DesignElement) => element.children?.slice(0, 120).map(child => ({ shape_id: child.id, name: child.layerName, type: child.type, fill: child.type === 'shape' ? child.shapeFilled ? child.shapeFillColor : undefined : child.color, line: child.borderWidth ? child.shapeStrokeColor : undefined, brush: child.shapeBrush?.pathBrush ? child.shapeBrush.strokes[0]?.settings.brushPreset : undefined, effects: child.shapeEffects?.map(effect => effect.type) ?? child.textEffects?.map(effect => effect.type), hidden: child.hidden || undefined }));
