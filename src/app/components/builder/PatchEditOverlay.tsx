import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { RotateCw } from 'lucide-react';
import { patchEdge, patchItemBox, patchItems, patchSettings, reshapePatch, patchRatio, type PatchItem, type PatchSettings } from '../../data/garmentPatches';
import { bendNode, editableNodes, patchOutline, pathOf, splitNode, type ShapeNode } from '../../data/patchShapes';
import type { GarmentDetail } from '../../data/garmentDetails';

export type PatchTarget = PatchItem | 'shape';
/** The panel and the patch itself keep the same thing selected through these two events. */
export const selectPatchPart = (id: string, target: PatchTarget | null, node: number | null = null) => window.dispatchEvent(new CustomEvent('ceriga-patch-select', { detail: { id, target, node } }));
export function usePatchSelection(id: string) {
  const [selection, setSelection] = useState<{ target: PatchTarget | null; node: number | null }>({ target: null, node: null });
  useEffect(() => {
    setSelection({ target: null, node: null });
    const listen = (event: Event) => { const next = (event as CustomEvent<{ id: string; target: PatchTarget | null; node: number | null }>).detail; if (next.id === id) setSelection({ target: next.target, node: next.node }); };
    window.addEventListener('ceriga-patch-select', listen); return () => window.removeEventListener('ceriga-patch-select', listen);
  }, [id]);
  return selection;
}

const NAMES: Record<PatchItem, string> = { artwork: 'artwork', motif: 'emblem', text: 'wording', text2: 'second line' };
const KEYS = {
  artwork: { x: 'artworkX', y: 'artworkY', turn: 'artworkRotation', size: 'artworkScale', usual: 85, least: 5, most: 200 }, motif: { x: 'motifX', y: 'motifY', turn: 'motifRotation', size: 'motifScale', usual: 70, least: 5, most: 200 },
  text: { x: 'textX', y: 'textY', turn: 'textRotation', size: 'textSize', usual: 20, least: 4, most: 100 }, text2: { x: 'text2X', y: 'text2Y', turn: 'text2Rotation', size: 'text2Size', usual: 14, least: 4, most: 100 },
} as const;
const CLEAR: Record<PatchItem, Partial<PatchSettings>> = { artwork: { artwork: undefined, artworkName: undefined, artworkRatio: undefined, contour: undefined }, motif: { motif: undefined }, text: { text: '' }, text2: { text2: '' } };
let copiedWording: Partial<PatchSettings> | null = null;

/** The patch's own settings with its outline turned into points, ready to edit. */
export function shapeAsPoints(detail: GarmentDetail): Pick<GarmentDetail, 'patch' | 'scaleX' | 'scaleY'> {
  const settings = patchSettings(detail.patch); if (settings.shape === 'custom' && settings.nodes) return { patch: settings, scaleX: detail.scaleX, scaleY: detail.scaleY };
  return reshapePatch(detail, { ...settings, shape: 'custom', ...editableNodes(settings.shape, settings.cornerRadius, settings.contour, settings.nodes) }, patchRatio(detail));
}

type Spot = { x: number; y: number };
type Gesture = { origin: GarmentDetail; start: Spot; box?: ReturnType<typeof patchItemBox>; item?: PatchItem; action: 'move' | 'resize' | 'rotate' | 'node' | 'in' | 'out'; corner?: Spot; node?: number; mirror?: number; moved?: boolean };

/** Handles drawn over a patch. Pointer places use the SVG's inverse screen matrix, so garment zoom and patch rotation are already counted. */
export function PatchEditOverlay({ detail, ratio, target, onTarget, onPreview, onCommit }: { detail: GarmentDetail; ratio: number; target: PatchTarget | null; onTarget: (target: PatchTarget | null) => void; onPreview: (detail: GarmentDetail | null) => void; onCommit: (detail: GarmentDetail) => void }) {
  const svg = useRef<SVGSVGElement>(null), gesture = useRef<Gesture | null>(null), latest = useRef<GarmentDetail | null>(null);
  const [inverse, setInverse] = useState(1), [, redraw] = useState(0), [node, setNode] = useState<number | null>(null), [guide, setGuide] = useState<{ x?: number; y?: number }>({});
  useEffect(() => {
    const element = svg.current; if (!element) return;
    const refresh = () => { const matrix = element.getScreenCTM(); if (matrix) setInverse(1 / Math.max(.01, Math.hypot(matrix.a, matrix.b))); redraw(value => value + 1); };
    const observer = new ResizeObserver(refresh); observer.observe(element); refresh(); document.fonts.addEventListener('loadingdone', refresh);
    return () => { observer.disconnect(); document.fonts.removeEventListener('loadingdone', refresh); };
  }, []);
  useEffect(() => { const matrix = svg.current?.getScreenCTM(); if (matrix) { const next = 1 / Math.max(.01, Math.hypot(matrix.a, matrix.b)); if (Math.abs(next - inverse) > .01) setInverse(next); } });
  const pickNode = (index: number | null) => { setNode(index); selectPatchPart(detail.id, 'shape', index); };
  useEffect(() => { const listen = (event: Event) => { const next = (event as CustomEvent<{ id: string; target: PatchTarget | null; node: number | null }>).detail; if (next.id === detail.id) setNode(next.node); }; window.addEventListener('ceriga-patch-select', listen); return () => window.removeEventListener('ceriga-patch-select', listen); }, [detail.id]);
  useEffect(() => () => onPreview(null), []);

  const settings = patchSettings(detail.patch), width = 200, height = width / ratio, { inset } = patchEdge(settings, width, height), innerW = width - inset * 2, innerH = height - inset * 2;
  const points = editableNodes(settings.shape, settings.cornerRadius, settings.contour, settings.nodes), nodes = points.nodes, picked = target === 'shape' && node !== null && node < nodes.length ? nodes[node] : undefined;
  const square = settings.shape === 'circle' || settings.shape === 'square', side = Math.min(innerW, innerH), frame = square ? { x: inset + (innerW - side) / 2, y: inset + (innerH - side) / 2, w: side, h: side } : { x: inset, y: inset, w: innerW, h: innerH };
  const place = ([x, y]: readonly [number, number]) => [frame.x + x * frame.w, frame.y + y * frame.h] as const;
  const point = (event: { clientX: number; clientY: number }): Spot => { const matrix = svg.current?.getScreenCTM(); if (!matrix) return { x: 0, y: 0 }; const spot = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse()); return { x: detail.flipX ? width - spot.x : spot.x, y: detail.flipY ? height - spot.y : spot.y }; };
  const show = (next: GarmentDetail) => { latest.current = next; onPreview(next); };

  const begin = (event: PointerEvent<SVGElement>, start: Omit<Gesture, 'origin' | 'start'>) => {
    if (event.button !== 0) return; event.preventDefault(); event.stopPropagation(); svg.current?.focus();
    if (start.item) onTarget(start.item);
    gesture.current = { ...start, origin: detail, start: point(event), box: start.item && patchItemBox(settings, start.item, width, height) }; latest.current = null;
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const beginNode = (event: PointerEvent<SVGElement>, index: number, action: 'node' | 'in' | 'out' = 'node') => {
    const mirror = settings.mirrorNodes ? nodes.findIndex((other, at) => at !== index && Math.hypot(1 - other.x - nodes[index].x, other.y - nodes[index].y) < .03) : -1;
    begin(event, { action, node: index, mirror: mirror < 0 ? undefined : mirror }); pickNode(index);
  };
  const update = (event: { clientX: number; clientY: number; shiftKey: boolean; altKey: boolean }) => {
    const active = gesture.current; if (!active) return;
    const spot = point(event), origin = patchSettings(active.origin.patch); let dx = spot.x - active.start.x, dy = spot.y - active.start.y;
    if (!active.moved && Math.hypot(dx, dy) < 2.5 * inverse) return; active.moved = true;
    if (active.node !== undefined) {
      const shaped = shapeAsPoints(active.origin), list = shaped.patch!.nodes!, first = list[active.node], reach = 5 * inverse;
      let mx = dx / frame.w, my = dy / frame.h; const lines: { x?: number; y?: number } = {};
      if (active.action === 'node') {
        if (event.shiftKey) Math.abs(dx) > Math.abs(dy) ? my = 0 : mx = 0;
        if (!event.altKey) { // Lines up with the other points and the middle. Alt moves freely.
          for (const x of [.5, ...list.filter((_, at) => at !== active.node).map(other => other.x)]) if (Math.abs(first.x + mx - x) * frame.w < reach) { mx = x - first.x; lines.x = x; break; }
          for (const y of [.5, ...list.filter((_, at) => at !== active.node).map(other => other.y)]) if (Math.abs(first.y + my - y) * frame.h < reach) { my = y - first.y; lines.y = y; break; }
        }
      }
      setGuide(lines);
      const shift = (value: [number, number] | undefined, x: number, y: number): [number, number] | undefined => value && [value[0] + x, value[1] + y];
      const change = (item: ShapeNode, x: number, action: 'node' | 'in' | 'out'): ShapeNode => {
        if (action === 'node') return { ...item, x: Math.max(-2, Math.min(3, item.x + x)), y: Math.max(-2, Math.min(3, item.y + my)), ...(item.in && { in: shift(item.in, x, my) }), ...(item.out && { out: shift(item.out, x, my) }) };
        const held = shift(item[action], x, my)!, other = action === 'in' ? 'out' : 'in';
        // A smooth point keeps both arms in line; Alt breaks them apart into a crisp bend.
        if (event.altKey || !item[other]) return { ...item, [action]: held };
        const angle = Math.atan2((item.y - held[1]) * frame.h, (item.x - held[0]) * frame.w), length = Math.hypot((item[other]![0] - item.x) * frame.w, (item[other]![1] - item.y) * frame.h);
        return { ...item, [action]: held, [other]: [item.x + Math.cos(angle) * length / frame.w, item.y + Math.sin(angle) * length / frame.h] };
      };
      const action = active.action as 'node' | 'in' | 'out';
      show({ ...active.origin, ...shaped, patch: { ...shaped.patch!, nodes: list.map((item, at) => at === active.node ? change(item, mx, action) : at === active.mirror ? change(item, -mx, action === 'in' ? 'out' : action === 'out' ? 'in' : 'node') : item) } });
      return;
    }
    const box = active.box!, keys = KEYS[active.item!]; let patch: Partial<PatchSettings>;
    if (active.action === 'move') {
      if (event.shiftKey) Math.abs(dx) > Math.abs(dy) ? dy = 0 : dx = 0;
      let x = box.x + dx, y = box.y + dy; const lines: { x?: number; y?: number } = {}, reach = 4 * inverse;
      if (!event.altKey) { if (Math.abs(x - width / 2) < reach) { x = width / 2; lines.x = .5; } if (Math.abs(y - height / 2) < reach) { y = height / 2; lines.y = .5; } }
      setGuide(lines); patch = { [keys.x]: Math.max(-.2, Math.min(1.2, x / width)), [keys.y]: Math.max(-.2, Math.min(1.2, y / height)) };
    } else if (active.action === 'rotate') {
      let angle = box.rotation + (Math.atan2(spot.y - box.y, spot.x - box.x) - Math.atan2(active.start.y - box.y, active.start.x - box.x)) * 180 / Math.PI;
      angle = event.shiftKey ? Math.round(angle / 15) * 15 : Math.abs(((angle % 90) + 90) % 90 - 45) > 42.5 ? Math.round(angle / 90) * 90 : angle; patch = { [keys.turn]: ((angle + 180) % 360 + 360) % 360 - 180 };
    } else {
      const corner = active.corner!, turn = box.rotation * Math.PI / 180, vx = corner.x * box.width, vy = corner.y * box.height, wx = vx * Math.cos(turn) - vy * Math.sin(turn), wy = vx * Math.sin(turn) + vy * Math.cos(turn), ax = box.x - wx / 2, ay = box.y - wy / 2;
      const size = Number(origin[keys.size] ?? keys.usual), scale = Math.max(keys.least / size, Math.min(keys.most / size, ((spot.x - ax) * wx + (spot.y - ay) * wy) / (wx * wx + wy * wy)));
      patch = { [keys.size]: size * scale, [keys.x]: (ax + wx * scale / 2) / width, [keys.y]: (ay + wy * scale / 2) / height };
    }
    show({ ...active.origin, patch: { ...origin, ...patch } });
  };
  const cancel = () => { gesture.current = null; latest.current = null; setGuide({}); onPreview(null); };
  const end = (event: PointerEvent<SVGElement>) => { if (!gesture.current) return; event.stopPropagation(); update(event); const next = latest.current; cancel(); if (next) onCommit(next); };

  const setNodes = (change: (list: ShapeNode[]) => ShapeNode[]) => { const shaped = shapeAsPoints(detail); onCommit({ ...detail, ...shaped, patch: { ...shaped.patch!, nodes: change(shaped.patch!.nodes!) } }); };
  const add = (event: PointerEvent<SVGElement>, index: number) => { event.preventDefault(); event.stopPropagation(); setNodes(list => splitNode(list, index)); pickNode(index + 1); svg.current?.focus(); };
  const key = (event: KeyboardEvent<SVGSVGElement>) => {
    if (!target) return; const command = event.ctrlKey || event.metaKey, letter = event.key.toLowerCase(), arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key], step = event.shiftKey ? .025 : .005;
    if (event.key === 'Escape') onTarget(null);
    else if (target === 'shape') {
      if (node === null) return;
      if ((event.key === 'Delete' || event.key === 'Backspace') && nodes.length > 3) { setNodes(list => list.filter((_, at) => at !== node)); pickNode(null); }
      else if (arrow) setNodes(list => list.map((item, at) => at === node ? { ...item, x: item.x + arrow[0] * step, y: item.y + arrow[1] * step, ...(item.in && { in: [item.in[0] + arrow[0] * step, item.in[1] + arrow[1] * step] }), ...(item.out && { out: [item.out[0] + arrow[0] * step, item.out[1] + arrow[1] * step] }) } : item));
      else return;
    } else {
      const keys = KEYS[target], box = patchItemBox(settings, target, width, height); let patch: Partial<PatchSettings> | null = null;
      if (event.key === 'Delete' || event.key === 'Backspace') { patch = CLEAR[target]; onTarget(null); }
      else if (arrow) patch = { [keys.x]: box.x / width + arrow[0] * step, [keys.y]: box.y / height + arrow[1] * step };
      else if (command && target === 'text' && (letter === 'c' || letter === 'x')) { const { text, textFont, textMethod, textSize, textTracking, textRotation, textColour, textCurve } = settings; copiedWording = { text, textFont, textMethod, textSize, textTracking, textRotation, textColour, textCurve }; if (letter === 'x') patch = { text: '' }; }
      else if (command && letter === 'v' && copiedWording) patch = { ...copiedWording, textX: Math.min(1, (settings.textX ?? .5) + .03), textY: Math.min(1, (settings.textY ?? .5) + .03) };
      else return;
      if (patch) onCommit({ ...detail, patch: { ...settings, ...patch } });
    }
    event.preventDefault(); event.stopPropagation();
  };

  const ink = 'var(--patch-handle, #262626)', dot = 3.6 * inverse, touch = 12 * inverse, line = { stroke: ink, strokeWidth: 1, vectorEffect: 'non-scaling-stroke' as const };
  const items = patchItems(settings), middle = (index: number) => { const a = nodes[index], b = nodes[(index + 1) % nodes.length], p = place([a.x, a.y]), q = place([b.x, b.y]), c = place(a.out ?? [a.x, a.y]), d = place(b.in ?? [b.x, b.y]); return [(p[0] + 3 * c[0] + 3 * d[0] + q[0]) / 8, (p[1] + 3 * c[1] + 3 * d[1] + q[1]) / 8]; };
  return <svg ref={svg} tabIndex={target ? 0 : -1} aria-label="Patch editing handles" viewBox={`0 0 ${width} ${height}`} className="patch-edit-overlay" onKeyDown={key}
    onPointerMove={event => { if (!gesture.current) return; event.stopPropagation(); update(event); }} onPointerUp={end} onPointerCancel={cancel}>
    <g transform={`translate(${detail.flipX ? width : 0} ${detail.flipY ? height : 0}) scale(${detail.flipX ? -1 : 1} ${detail.flipY ? -1 : 1})`}>
      {guide.x !== undefined && <path d={`M${target === 'shape' ? place([guide.x, 0])[0] : width / 2} ${-12}V${height + 12}`} fill="none" {...line} strokeDasharray="3 3" />}
      {guide.y !== undefined && <path d={`M${-12} ${target === 'shape' ? place([0, guide.y])[1] : height / 2}H${width + 12}`} fill="none" {...line} strokeDasharray="3 3" />}
      {target === 'shape' ? <>
        <path d={pathOf(patchOutline(settings.shape, inset, inset, innerW, innerH, settings.cornerRadius, settings.contour, settings.nodes))} fill="transparent" className="patch-hold" {...line} onPointerDown={event => { event.stopPropagation(); event.preventDefault(); pickNode(null); svg.current?.focus(); }} />
        {picked && (['in', 'out'] as const).map(arm => { const at = picked[arm]; if (!at) return null; const [x, y] = place(at), [px, py] = place([picked.x, picked.y]); return <g key={arm} role="button" aria-label={`Bend the line ${arm === 'in' ? 'before' : 'after'} this point`} className="patch-grab" onPointerDown={event => beginNode(event, node!, arm)}><path d={`M${px} ${py}L${x} ${y}`} {...line} opacity={.6} /><circle cx={x} cy={y} r={touch} fill="transparent" /><circle cx={x} cy={y} r={dot * .9} fill={ink} /></g>; })}
        {nodes.length < 60 && nodes.map((_, index) => { const [x, y] = middle(index); return <g key={`add-${index}`} role="button" aria-label="Add a point here" className="patch-add" onPointerDown={event => add(event, index)}><circle cx={x} cy={y} r={touch * .8} fill="transparent" /><circle cx={x} cy={y} r={dot * .75} fill="#fff" {...line} opacity={.65} /></g>; })}
        {nodes.map((item, index) => { const [x, y] = place([item.x, item.y]), chosen = index === node, smooth = item.in || item.out; return <g key={index} role="button" aria-label={`Shape point ${index + 1}`} aria-pressed={chosen} className="patch-grab" onPointerDown={event => beginNode(event, index)} onDoubleClick={event => { event.stopPropagation(); setNodes(list => bendNode(list, index, !smooth)); }}>
          <circle cx={x} cy={y} r={touch} fill="transparent" />{smooth ? <circle cx={x} cy={y} r={dot * 1.1} fill={chosen ? ink : '#fff'} {...line} /> : <rect x={x - dot} y={y - dot} width={dot * 2} height={dot * 2} fill={chosen ? ink : '#fff'} {...line} />}</g>; })}
      </> : items.map(item => {
        const box = patchItemBox(settings, item, width, height), chosen = target === item, name = NAMES[item];
        return <g key={item} transform={`rotate(${box.rotation} ${box.x} ${box.y})`}>
          <rect aria-label={`Move patch ${name}`} role="button" x={box.x - box.width / 2} y={box.y - box.height / 2} width={box.width} height={box.height} fill="transparent" className="patch-word-hit" {...line} stroke={chosen ? ink : 'none'} onPointerDown={event => begin(event, { item, action: 'move' })} />
          {chosen && <>
            <g className="patch-word-handle patch-turn" onPointerDown={event => begin(event, { item, action: 'rotate' })} role="button" aria-label={`Rotate patch ${name}`} transform={`translate(${box.x} ${box.y - box.height / 2 - 24 * inverse})`}><circle r={12 * inverse} fill="#fff" {...line} /><svg x={-6 * inverse} y={-6 * inverse} width={12 * inverse} height={12 * inverse} viewBox="0 0 24 24"><RotateCw color="#262626" /></svg></g>
            {([[-1, -1], [1, -1], [-1, 1], [1, 1]] as const).map(([x, y]) => <g key={`${x}:${y}`} role="button" aria-label={`Resize patch ${name}`} className="patch-word-handle" style={{ cursor: x === y ? 'nwse-resize' : 'nesw-resize' }} transform={`translate(${box.x + x * box.width / 2} ${box.y + y * box.height / 2})`} onPointerDown={event => begin(event, { item, action: 'resize', corner: { x, y } })}><rect x={-touch} y={-touch} width={touch * 2} height={touch * 2} fill="transparent" /><rect x={-dot} y={-dot} width={dot * 2} height={dot * 2} fill="#fff" {...line} /></g>)}
          </>}
        </g>;
      })}
    </g>
  </svg>;
}
