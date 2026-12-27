import {SeamFinish} from './SeamFinish';
import {seamSurfaceClip, surfaceForSeam} from './seamSurfaceClip';
import * as ContextMenu from '@radix-ui/react-context-menu';
import {useTechnicalDrawing,TECH_OUTLINE_WIDTH,TECH_TRACE_INK_BOLDNESS} from '../../lib/technicalDrawing';
import { PartOutline } from '../../components/builder/PartOutline';
import { forwardRef, useEffect, useImperativeHandle, useMemo, useId, useRef, useState, type ForwardedRef, type PointerEvent as ReactPointerEvent } from 'react';
import { closestBoundaryPoint, distance, flattenSeam, mirrorSeam, pointInSurface, sampleSvgBoundaries, sampleGarmentSurfaces, seamPath } from './panellingGeometry';
import { constructionInk, measureGarmentOutline } from './panellingPresentation';
import { linkedMirrorSeams } from './panellingMirroring';
import { bendSeamSegment,closestSeamLocation,straightenSeamSegment,convertSeamToCurve, insertSeamAnchor, snapAnchor } from './panellingSeams';
import { addPointsBetween, alignPoint, boxOf, canRemovePoint, copySeam, curveThrough, freeJoint, insetAnchors, isClosedSeam, looseEnds, movePoint, moveSeam, onStretch, parallelSeam, pointKind, reachEdges, removePoint, roundPoint, scaleSeam, seamBox, seamCentre, seamLength, seamPoints, setPointKind, setStretchBow, simplifySeam, smoothSeam, splitSeamAt, straightenSeam, surfaceAt, surfaceLoops, trimToSurface, turnSeam, type AlignGuide, type InsetShape, type PointKind } from './panellingTools';
import type { BoundaryLoop, PanellingPoint, PanellingSeam, PanelRegion, SeamAnchor } from './panellingTypes';
import { pencilInUse, pointerHitScale, pointerSlop } from '../../components/builder/shell/tabletInput';

type Tool = 'pen' | 'select';
export type PanellingEditAction='reshape'|'add-point'|'remove-point';
export type PanellingDrawMode = 'slice' | 'points' | 'freehand' | 'shape';
/** One step on whatever is selected. `live` shows the result without saving it, for sliders. */
export type PanellingAction =
  | { do: 'kind'; kind: PointKind }
  | { do: 'round'; amount: number; live?: boolean }
  | { do: 'bow'; percent: number; live?: boolean }
  | { do: 'place'; x?: number; y?: number }
  | { do: 'points'; count: number }
  | { do: 'step'; by: 1 | -1 }
  | { do: 'parallel'; gap: number; count: number; live?: boolean }
  | { do: 'turn'; degrees: number }
  | { do: 'flip'; way: 'across' | 'down' }
  | { do: 'scope'; whole: boolean }
  | { do: 'select'; seamId: string }
  | { do: 'remove-point' | 'split' | 'level' | 'upright' | 'centre' | 'curve' | 'straighten' | 'smooth' | 'straight' | 'simplify' | 'reach' | 'mirror' | 'copy' | 'delete' | 'settle' | 'clear' | 'several' };
type SelectedAnchor = { seamId: string; anchorId: string; segmentIndex?:number; whole?: boolean; also?: string[]; /** Every point tapped joins the selection, for screens without a Shift key. */ picking?: boolean };
type Drag = SelectedAnchor & {
  pointerId: number;
  mode: 'anchor' | 'handle' | 'segment' | 'move' | 'scale' | 'turn';
  mirrored?:boolean;
  independent?:boolean;
  segmentT?:number;grabPoint?:PanellingPoint;curvePoint?:PanellingPoint;
  handle?: 'incoming' | 'outgoing';
  /** A press on a section's midpoint adds a point there unless it turns into a drag. */
  addOnTap?: boolean;
  initialSeams: PanellingSeam[];
  frameId?: number;
  latestPoint?: PanellingPoint;
};
const VIEW_SIZE = 2048;

export interface PanellingCanvasSelection extends SelectedAnchor {
  mode: NonNullable<SeamAnchor['handleMode']>;
  hasCurve: boolean;
  kind?:'point'|'segment';
  segmentIndex?:number;
  anchorCount?:number;
  canRemovePoint?:boolean;
  whole?: boolean;
  also?: string[];
}
export interface PanellingCanvasHandle {
  finish: () => void;
  cancel: () => void;
  undo: () => void;
  loadSeam: (seam: PanellingSeam) => void;
  run: (action: PanellingAction) => void;
}
interface PanellingCanvasProps {
  className?: string;
  surfaceAware?: boolean;
  overlayOnly?: boolean;
  seamColour?: string;
  garmentMarkup: string;
  parentSurfaceId: string;
  parentLabel: string;
  parentFill: string;
  boundaries: BoundaryLoop[];
  symmetryAxis: number;
  seams: PanellingSeam[];
  panels: PanelRegion[];
  mirror: boolean;
  legacyMirror?: boolean;
  tool: Tool;
  editAction?:PanellingEditAction;
  drawMode?: PanellingDrawMode;
  insetShape?: InsetShape;
  /** Turns drawing units into the person's own unit, such as "24.5 cm". */
  measure?: (units: number) => string;
  onToolChange?:(tool:Tool)=>void;
  selectedPanelId: string | null;
  /** Outlined while its row in the side panel is pointed at. */
  hintedPanelId?: string | null;
  onSeamsChange: (seams: PanellingSeam[]) => void;
  onPanelSelect: (id: string | null) => void;
  onBoundariesChange: (boundaries: BoundaryLoop[]) => void;
  onDrawingStateChange: (active: boolean) => void;
  onSelectionChange: (selection: PanellingCanvasSelection | null) => void;
}

function boundariesPath(boundaries: BoundaryLoop[]) {
  return boundaries.map(boundary => `M ${boundary.points.map(point => `${point.x} ${point.y}`).join(' L ')} Z`).join(' ');
}

function nearestAnchor(seams: PanellingSeam[], point: PanellingPoint, radius: number) {
  let match: { seamId: string; anchor: SeamAnchor; distance: number } | undefined;
  for (const seam of seams) for (const anchor of seam.anchors) {
    const current = distance(anchor, point);
    if (current <= radius && (!match || current < match.distance)) match = { seamId: seam.id, anchor, distance: current };
  }
  return match;
}

function nearestHandle(seams: PanellingSeam[], point: PanellingPoint, radius: number) {
  for (const seam of seams) for (const anchor of seam.anchors) {
    for (const handle of ['incoming', 'outgoing'] as const) {
      if (anchor[handle] && distance(anchor[handle]!, point) <= radius) return { seamId: seam.id, anchor, handle };
    }
  }
  return undefined;
}

function nearestSeam(seams:PanellingSeam[],point:PanellingPoint,radius:number){
 let best:({seam:PanellingSeam}&NonNullable<ReturnType<typeof closestSeamLocation>>)|undefined;
 for(const seam of seams){const hit=closestSeamLocation(seam,point);if(hit&&hit.distance<=radius&&(!best||hit.distance<best.distance))best={seam,...hit};}
 return best;
}

const boundaryCache = new Map<string, ReturnType<typeof sampleSvgBoundaries>>();

function PanellingCanvasInner({ className, surfaceAware = false, overlayOnly = false, seamColour = '#1d2424', garmentMarkup, parentSurfaceId, parentLabel, parentFill, boundaries, symmetryAxis, seams, panels, mirror, legacyMirror = false, tool, editAction='reshape', drawMode='points', insetShape='circle', measure, hintedPanelId, onToolChange, selectedPanelId, onSeamsChange, onPanelSelect, onBoundariesChange, onDrawingStateChange, onSelectionChange }: PanellingCanvasProps, ref: ForwardedRef<PanellingCanvasHandle>) {
  const technical=useTechnicalDrawing();
  const clipId = `panelling-${useId().replaceAll(':', '')}`;
  const frameRef = useRef<HTMLDivElement>(null);
  const garmentRef = useRef<HTMLDivElement>(null);
  const drawingRef = useRef<{ start: PanellingPoint; pointerId: number; dragged: boolean; slop: number } | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const strokeRef = useRef<PanellingPoint[]>([]);
  const lastTapRef = useRef<{ at: number; point: PanellingPoint } | null>(null);
  const [ghost, setGhost] = useState<PanellingSeam[] | null>(null);
  const [guides, setGuides] = useState<AlignGuide[]>([]);
  const [readout, setReadout] = useState<{ at: PanellingPoint; text: string } | null>(null);
  const continuationRef = useRef<{ seamId: string; at: 'start' | 'end' } | null>(null);
  const [drawingPreview, setDrawingPreview] = useState<{ start: PanellingPoint; current: PanellingPoint; dragged: boolean } | null>(null);
  const [active, setActive] = useState<SeamAnchor[]>([]);
  const [cursor, setCursor] = useState<SeamAnchor | null>(null);
  const [selected, setSelected] = useState<SelectedAnchor | null>(null);
  const [snapFeedback, setSnapFeedback] = useState<PanellingPoint | null>(null);
  const [canvasWidth, setCanvasWidth] = useState(760);
  const [pointedPanel, setPointedPanel] = useState<string | null>(null);
  const [boundaryError, setBoundaryError] = useState(false);
  const [dragPreviewSeams, setDragPreviewSeams] = useState<PanellingSeam[] | null>(null);
  const dragPreviewRef = useRef<PanellingSeam[] | null>(null);
  const [constructionWidth, setConstructionWidth] = useState(TECH_OUTLINE_WIDTH);
  const ink = useMemo(() => constructionInk(garmentMarkup), [garmentMarkup]);
  const hitRadius = 14 * VIEW_SIZE / canvasWidth;
  const unit = VIEW_SIZE / canvasWidth;
  const visibleSeams = linkedMirrorSeams(dragPreviewSeams ?? seams, symmetryAxis, legacyMirror);

  useEffect(() => {
    const element = frameRef.current;
    if (!element) return;
    const observer = new ResizeObserver(entries => setCanvasWidth(Math.max(1, entries[0].contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => { onDrawingStateChange(active.length > 0); }, [active.length, onDrawingStateChange]);

  useEffect(() => {
    const svg = garmentRef.current?.querySelector('svg');
    if (!svg) return;
    try {
      const cacheKey = `${surfaceAware}|live-masked-v4|${parentSurfaceId}|${garmentMarkup.length}|${garmentMarkup.replace(/#[0-9a-fA-F]{6}/g, '')}`;
      let sampled = boundaryCache.get(cacheKey);
      if (!sampled) {
        sampled = surfaceAware
          ? sampleGarmentSurfaces(svg)
          : sampleSvgBoundaries(svg, parentSurfaceId);
        boundaryCache.set(cacheKey, sampled);
      }
      onBoundariesChange(sampled);
      const width = measureGarmentOutline(svg, sampled);
      setConstructionWidth(width===undefined?TECH_OUTLINE_WIDTH:technical?TECH_OUTLINE_WIDTH:width);
      setBoundaryError(false);
    } catch (error) {
      console.error(`Could not sample panelling boundaries for ${parentSurfaceId}.`, error);
      setBoundaryError(true);
    }
  }, [garmentMarkup, parentSurfaceId, surfaceAware, onBoundariesChange, technical]);

  const updateSelection = (selection: SelectedAnchor | null, sourceSeams = seams) => {
    setSelected(selection);
    const seam=selection&&sourceSeams.find(item=>item.id===selection.seamId);
    const anchor=seam&&(seam.anchors.find(point=>point.id===selection.anchorId)??(selection.whole?seam.anchors[0]:undefined));
    if (!selection||!seam||!anchor) { onSelectionChange(null); return; }
    onSelectionChange({...selection,kind:selection.whole||selection.segmentIndex===undefined?'point':'segment',anchorCount:seamPoints(seam).length,
      canRemovePoint:!selection.whole&&selection.segmentIndex===undefined&&canRemovePoint(seam,anchor.id),mode:anchor.handleMode??'corner',
      hasCurve:selection.segmentIndex===undefined?Boolean(anchor.incoming||anchor.outgoing):Boolean(seam.anchors[selection.segmentIndex]?.outgoing||seam.anchors[selection.segmentIndex+1]?.incoming)});
  };
  // Undo, a new layout or another page can take the selected seam away.
  useEffect(() => {
    if (!selected || dragRef.current) return;
    const seam = seams.find(row => row.id === selected.seamId);
    if (!seam) updateSelection(null);
    else if (!selected.whole && !seam.anchors.some(anchor => anchor.id === selected.anchorId)) updateSelection({ seamId: seam.id, anchorId: seam.anchors[0].id, segmentIndex: 0 });
  }, [seams]);

  const others = (id: string, rows = seams) => linkedMirrorSeams(rows, symmetryAxis, legacyMirror).filter(row => row.id !== id && row.id !== id + ':mirror');
  /** Save changed seams. A layout someone has adjusted becomes their own. */
  const commit = (changed: PanellingSeam[], rows = seams, replaced = changed[0]?.id) => {
    const own = changed.map(seam => ({ ...seam, layout: undefined, parentSurfaceId: surfaceForSeam(seam.anchors, boundaries) ?? seam.parentSurfaceId }));
    const at = rows.findIndex(row => row.id === replaced);
    onSeamsChange(at < 0 ? [...rows, ...own] : rows.flatMap((row, index) => index === at ? own : [row]));
    return own;
  };
  /** Ends that met an edge still meet one after the whole seam has moved. */
  const settle = (before: PanellingSeam, after: PanellingSeam): PanellingSeam => {
    if (isClosedSeam(after) || looseEnds(before, boundaries, others(before.id)).length) return after;
    const surface = surfaceForSeam(after.anchors, boundaries);
    if (!surface) return after;
    const loops = surfaceLoops(boundaries, surface);
    const pieces = trimToSurface(reachEdges({ ...after, parentSurfaceId: surface }, boundaries, others(before.id)), loops);
    return pieces.sort((a, b) => seamLength(b) - seamLength(a))[0] ?? after;
  };
  /** Something already even across the middle has no use for a mirrored twin on top of it. */
  const wantsTwin = (anchors: SeamAnchor[]) => {
    const line = flattenSeam({ anchors } as PanellingSeam), box = boxOf(line);
    if (Math.abs(box.x + box.width / 2 - symmetryAxis) > 14) return true;
    if (distance(anchors[0], anchors[anchors.length - 1]) < .01) return false;
    const flip = (point: PanellingPoint) => ({ x: 2 * symmetryAxis - point.x, y: point.y }), first = anchors[0], last = anchors[anchors.length - 1];
    return !(distance(flip(first), last) < 14 || distance(flip(first), first) < 14 && distance(flip(last), last) < 14);
  };
  const newSeam = (anchors: SeamAnchor[], label = `Seam ${seams.length + 1}`): PanellingSeam => {
    const id = crypto.randomUUID(), twin = mirror && wantsTwin(anchors);
    return { id, label, parentSurfaceId: surfaceForSeam(anchors, boundaries) ?? parentSurfaceId, anchors, construction: 'standard', mirrorLinked: twin, ...(twin ? { mirrorGroupId: id } : {}) };
  };
  const place = (rows: PanellingSeam[]) => {
    if (!rows.length) return;
    onSeamsChange([...seams, ...rows]);
    const last = rows[rows.length - 1];
    updateSelection({ seamId: last.id, anchorId: last.anchors[0].id, ...(isClosedSeam(last) ? { whole: true } : { segmentIndex: 0 }) }, rows);
  };
  const attached = (point: PanellingPoint) => {
    const edge = closestBoundaryPoint(point, boundaries);
    return Boolean(edge && edge.distance < 1.5) || Boolean(nearestSeam(linkedMirrorSeams(seams, symmetryAxis, legacyMirror), point, 1.5));
  };
  /** Prefer the exact end of another seam, then any edge or seam line. */
  const snap = (point: PanellingPoint, radius: number, rows = linkedMirrorSeams(seams, symmetryAxis, legacyMirror)): SeamAnchor => {
    let end: SeamAnchor | undefined;
    for (const seam of rows) for (const anchor of [seam.anchors[0], seam.anchors[seam.anchors.length - 1]]) if (distance(anchor, point) <= radius && (!end || distance(anchor, point) < distance(end, point))) end = anchor;
    return end ? { id: crypto.randomUUID(), x: end.x, y: end.y } : snapAnchor(point, boundaries, rows, radius);
  };

  const finish = (points = active) => {
    if (points.length < 2) { setActive([]); setCursor(null); return; }
    const continuation = continuationRef.current && seams.find(seam => seam.id === continuationRef.current?.seamId);
    if (continuation && continuationRef.current) {
      const extension = continuationRef.current.at === 'end'
        ? points.slice(1)
        : points.slice(1).reverse().map(anchor => ({ ...anchor, incoming: anchor.outgoing, outgoing: anchor.incoming }));
      const anchors = continuationRef.current.at === 'end' ? [...continuation.anchors, ...extension] : [...extension, ...continuation.anchors];
      const [saved] = commit([{ ...continuation, anchors }]);
      updateSelection({ seamId: saved.id, anchorId: saved.anchors[0].id, segmentIndex: 0 }, [saved]);
    } else place([newSeam(points)]);
    continuationRef.current = null;
    setActive([]);
    setCursor(null);
  };

  const clearDraft = () => { strokeRef.current = []; setGhost(null); setGuides([]); setReadout(null); };
  const cancelPress = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (drawingRef.current?.pointerId === event.pointerId) { drawingRef.current = null; setDrawingPreview(null); clearDraft(); }
    if (dragRef.current?.pointerId === event.pointerId) {
      if (dragRef.current.frameId !== undefined) cancelAnimationFrame(dragRef.current.frameId);
      dragRef.current = null; dragPreviewRef.current = null; setDragPreviewSeams(null);
    }
  };
  const cancel = () => {
    if(dragRef.current?.frameId!==undefined)cancelAnimationFrame(dragRef.current.frameId);
    dragRef.current=null;dragPreviewRef.current=null;setDragPreviewSeams(null);
    setActive([]);
    setCursor(null);
    setDrawingPreview(null);
    clearDraft();
    drawingRef.current = null;
    continuationRef.current = null;
  };

  const run = (action: PanellingAction) => {
    if (action.do === 'select') { const seam = seams.find(row => row.id === action.seamId); if (seam) { onToolChange?.('select'); updateSelection({ seamId: seam.id, anchorId: seam.anchors[0].id, segmentIndex: 0 }); } return; }
    if (action.do === 'several') { if (selected) updateSelection({ ...selected, picking: !selected.picking }); return; }
    if (action.do === 'clear') { onPanelSelect(null); updateSelection(null); return; }
    if (action.do === 'settle') { dragPreviewRef.current = null; setDragPreviewSeams(null); return; }
    const seam = seams.find(row => row.id === selected?.seamId); if (!seam || !selected) return;
    onToolChange?.('select');
    const show = (rows: PanellingSeam[]) => setDragPreviewSeams(rows);
    const save = (next: PanellingSeam, selection: SelectedAnchor = selected) => { setDragPreviewSeams(null); if (next === seam) { updateSelection(selection); return; } const [own] = commit([next]); updateSelection(selection, [own]); };
    const swap = (next: PanellingSeam) => seams.map(row => row.id === seam.id ? next : row);
    const points = seamPoints(seam), index = seam.anchors.findIndex(anchor => anchor.id === selected.anchorId), section = selected.segmentIndex ?? Math.max(0, Math.min(seam.anchors.length - 2, index));
    const picked = [selected.anchorId, ...(selected.also ?? [])];
    const isPoint = !selected.whole && selected.segmentIndex === undefined;
    switch (action.do) {
      case 'scope': return updateSelection(action.whole ? { seamId: seam.id, anchorId: selected.anchorId, whole: true } : { seamId: seam.id, anchorId: selected.anchorId });
      case 'step': { const at = points.findIndex(point => point.id === selected.anchorId), next = points[(at + action.by + points.length) % points.length]; return updateSelection({ seamId: seam.id, anchorId: next.id }); }
      case 'kind': return save(picked.reduce((next, id) => setPointKind(next, id, action.kind), seam));
      case 'round': {
        const next = roundPoint(seam, selected.anchorId, action.amount);
        if (action.live) return show(swap(next));
        const fresh = next.anchors.find(anchor => !seam.anchors.some(old => old.id === anchor.id));
        return save(next, fresh && next !== seam ? { seamId: seam.id, anchorId: fresh.id } : selected);
      }
      case 'bow': { const next = setStretchBow(seam, section, action.percent); return action.live ? show(swap(next)) : save(next); }
      case 'curve': return save(isPoint ? setPointKind(seam, selected.anchorId, 'smooth') : convertSeamToCurve(seam, section));
      case 'straighten': return save(isPoint ? setPointKind(seam, selected.anchorId, 'corner') : straightenSeamSegment(seam, section));
      case 'points': { const next = addPointsBetween(seam, section, action.count), added = next.anchors.find(anchor => !seam.anchors.some(old => old.id === anchor.id)); return save(next, added ? { seamId: seam.id, anchorId: added.id } : selected); }
      case 'place': { const anchor = seam.anchors[index]; return anchor && save(movePoint(seam, anchor.id, { x: action.x ?? anchor.x, y: action.y ?? anchor.y })); }
      case 'centre': return save(isPoint ? picked.reduce((next, id) => { const anchor = next.anchors.find(row => row.id === id); return anchor ? movePoint(next, id, { x: symmetryAxis, y: anchor.y }) : next; }, seam) : settle(seam, moveSeam(seam, symmetryAxis - seamCentre(seam).x, 0)));
      case 'level': case 'upright': {
        const key = action.do === 'level' ? 'y' as const : 'x' as const;
        const line = (ids: string[], value: number, next = seam) => ids.reduce((row, id) => { const anchor = row.anchors.find(item => item.id === id); return anchor ? movePoint(row, id, { x: anchor.x, y: anchor.y, [key]: value }) : row; }, next);
        if (selected.segmentIndex !== undefined) { const a = seam.anchors[section], b = seam.anchors[section + 1]; return save(settle(seam, straightenSeamSegment(line([a.id, b.id], (a[key] + b[key]) / 2), section))); }
        if (picked.length > 1) return save(line(picked, seam.anchors[index]?.[key] ?? 0));
        const at = points.findIndex(point => point.id === selected.anchorId), beside = points[at - 1] ?? points[at + 1];
        return beside && save(line([selected.anchorId], beside[key]));
      }
      case 'remove-point': {
        const next = picked.reduce((row, id) => removePoint(row, id), seam);
        return next === seam ? undefined : save(next, { seamId: seam.id, anchorId: next.anchors[0].id, segmentIndex: 0 });
      }
      case 'split': { const pieces = splitSeamAt(seam, selected.anchorId); if (pieces.length < 2) return; const own = commit(pieces, seams, seam.id); return updateSelection({ seamId: own[1].id, anchorId: own[1].anchors[0].id, segmentIndex: 0 }, own); }
      case 'parallel': {
        const rows = Array.from({ length: action.count }, (_, i) => parallelSeam(seam, action.gap * (i + 1))).flatMap((copy, i) => { const placed = isClosedSeam(copy) ? copy : settle(seam, copy); return placed.anchors.length > 1 ? [{ ...placed, layout: undefined, label: `${seam.label} ${i + 2}` }] : []; });
        if (action.live) return show([...seams, ...rows]);
        setDragPreviewSeams(null); onSeamsChange([...seams, ...rows]); return;
      }
      case 'turn': return save(settle(seam, turnSeam(seam, action.degrees)));
      case 'flip': return save(settle(seam, scaleSeam(seam, action.way === 'across' ? -1 : 1, action.way === 'down' ? -1 : 1)));
      case 'smooth': return save(smoothSeam(seam));
      case 'straight': return save(straightenSeam(seam));
      case 'simplify': { const next = simplifySeam(seam); return save(next, next === seam ? selected : { seamId: seam.id, anchorId: next.anchors[0].id, whole: true }); }
      case 'reach': return save(reachEdges(seam, boundaries, others(seam.id)));
      case 'mirror': { const linked = seam.mirrorLinked ?? legacyMirror; return save({ ...seam, mirrorLinked: !linked, mirrorGroupId: linked ? undefined : seam.id }); }
      case 'copy': { const copy = { ...moveSeam(copySeam(seam), isClosedSeam(seam) ? 60 : 0, 60), layout: undefined }, placed = settle(seam, copy); onSeamsChange([...seams, placed]); return updateSelection({ seamId: placed.id, anchorId: placed.anchors[0].id, whole: true }, [placed]); }
      case 'delete': onSeamsChange(seams.filter(row => row.id !== seam.id)); return updateSelection(null);
    }
  };

  useImperativeHandle(ref, () => ({
    finish: () => finish(),
    cancel,
    undo: () => active.length ? setActive(current => current.slice(0, -1)) : onSeamsChange(seams.slice(0, -1)),
    loadSeam: seam => onSeamsChange([...seams, seam]),
    run,
  }), [active, seams, selected, boundaries, legacyMirror, symmetryAxis]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if(event.defaultPrevented||(event.target as Element)?.closest('input,textarea,select,[contenteditable="true"]'))return;
      if (event.key === 'Escape') { if (active.length || drawingRef.current || dragRef.current) cancel(); else if (tool === 'pen') onToolChange?.('select'); else updateSelection(null); }
      const arrow = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[event.key];
      const chosen = arrow && selected && !active.length ? seams.find(seam => seam.id === selected.seamId) : undefined;
      if (chosen && selected) {
        event.preventDefault(); event.stopImmediatePropagation();
        const step = event.shiftKey ? 20 : 2, dx = arrow[0] * step, dy = arrow[1] * step;
        const ids = selected.segmentIndex === undefined ? [selected.anchorId, ...(selected.also ?? [])] : [chosen.anchors[selected.segmentIndex].id, chosen.anchors[selected.segmentIndex + 1].id];
        const next = selected.whole ? settle(chosen, moveSeam(chosen, dx, dy)) : ids.reduce((row, id) => { const anchor = row.anchors.find(item => item.id === id); return anchor ? movePoint(row, id, { x: anchor.x + dx, y: anchor.y + dy }) : row; }, chosen);
        updateSelection(selected, commit([next]));
      }
      if(event.key==='Enter'&&active.length>1&&!event.isComposing&&!event.repeat){event.preventDefault();event.stopImmediatePropagation();finish();}
      if((event.key==='Delete'||event.key==='Backspace')&&tool==='select'&&selected){event.preventDefault();event.stopImmediatePropagation();run({do:!selected.whole&&selected.segmentIndex===undefined?'remove-point':'delete'});}
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && active.length) {
        event.preventDefault();
        setActive(current => current.slice(0, -1));
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [active, seams, onSeamsChange,selected,tool,boundaries]);

  const pointFromEvent = (event: Pick<ReactPointerEvent<SVGSVGElement>, 'currentTarget' | 'clientX' | 'clientY'>): PanellingPoint => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - bounds.left) * VIEW_SIZE / bounds.width, y: (event.clientY - bounds.top) * VIEW_SIZE / bounds.height };
  };

  const moveDraggedSeam = (drag: Drag, point: PanellingPoint) => drag.initialSeams.map(seam => {
    if (seam.id !== drag.seamId) return seam;
    if(drag.mode==='segment')return bendSeamSegment(seam,drag.segmentIndex!,drag.segmentT!,{x:drag.curvePoint!.x+point.x-drag.grabPoint!.x,y:drag.curvePoint!.y+point.y-drag.grabPoint!.y});
    if (drag.mode === 'move') return settle(seam, moveSeam(seam, point.x - drag.grabPoint!.x, point.y - drag.grabPoint!.y));
    if (drag.mode === 'turn') {
      const centre = seamCentre(seam), angle = (at: PanellingPoint) => Math.atan2(at.y - centre.y, at.x - centre.x) * 180 / Math.PI;
      const turn = angle(point) - angle(drag.grabPoint!), square = Math.round(turn / 15) * 15;
      return settle(seam, turnSeam(seam, Math.abs(turn - square) < 2.5 ? square : turn));
    }
    if (drag.mode === 'scale') {
      const centre = seamCentre(seam), size = (at: number, from: number) => Math.abs(from) < 1 ? 1 : Math.max(.05, at / from);
      const sx = size(point.x - centre.x, drag.grabPoint!.x - centre.x), sy = size(point.y - centre.y, drag.grabPoint!.y - centre.y), even = Math.max(sx, sy);
      return settle(seam, drag.independent ? scaleSeam(seam, sx, sy, centre) : scaleSeam(seam, even, even, centre));
    }
    if (drag.mode === 'anchor') {
      const start = seam.anchors.find(anchor => anchor.id === drag.anchorId); if (!start) return seam;
      const moved = [drag.anchorId, ...(drag.also ?? [])].reduce((row, id) => { const anchor = row.anchors.find(item => item.id === id); return anchor ? movePoint(row, id, { x: anchor.x + point.x - start.x, y: anchor.y + point.y - start.y }) : row; }, seam);
      return moved;
    }
    return { ...seam, anchors: seam.anchors.map(anchor => {
      if (anchor.id !== drag.anchorId || !drag.handle) return anchor;
      if (anchor.handleMode === 'independent'||drag.independent) return { ...anchor, handleMode:'independent' as const, [drag.handle]: point };
      const opposite = drag.handle === 'incoming' ? 'outgoing' : 'incoming';
      const oldOpposite = anchor[opposite], length = oldOpposite ? distance(anchor, oldOpposite) : distance(anchor, point);
      const dx = point.x - anchor.x, dy = point.y - anchor.y, magnitude = Math.hypot(dx, dy) || 1;
      return { ...anchor, [drag.handle]: point, [opposite]: { x: anchor.x - dx / magnitude * length, y: anchor.y - dy / magnitude * length } };
    }) };
  });

  const startDrag = (drag: Drag) => {
    // The first point of a closed shape needs both of its curve handles while it moves.
    const loose = drag.mode === 'anchor' || drag.mode === 'handle' ? drag.initialSeams.map(seam => seam.id === drag.seamId ? freeJoint(seam, drag.anchorId) : seam) : drag.initialSeams;
    dragRef.current = { ...drag, initialSeams: loose };
    dragPreviewRef.current = null;
    setDragPreviewSeams(null);
  };

  const handlePointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.button !== 0 || !boundaries.length) return;
    if (tool === 'pen' && event.pointerType === 'touch' && pencilInUse()) return;
    const reach = hitRadius * pointerHitScale(event.pointerType);
    event.preventDefault();
    event.stopPropagation();
    const point = pointFromEvent(event), edge = closestBoundaryPoint(point,boundaries);
    (event.currentTarget as SVGSVGElement).focus({ preventScroll: true });
    if(tool==='select'){
      const editableSeams=linkedMirrorSeams(seams,symmetryAxis,legacyMirror);
      const sourceFor=(id:string)=>{const seam=seams.find(seam=>seam.id===id)??seams.find(seam=>seam.id===id.replace(/:mirror$/,''));return {seam,mirrored:!seams.some(seam=>seam.id===id)};};
      const whole=selected?.whole?seams.find(seam=>seam.id===selected.seamId):undefined;
      if(whole){
        const box=seamBox(whole),pad=10*VIEW_SIZE/canvasWidth,corners=[[box.x-pad,box.y-pad],[box.x+box.width+pad,box.y-pad],[box.x+box.width+pad,box.y+box.height+pad],[box.x-pad,box.y+box.height+pad]].map(([x,y])=>({x,y}));
        const turner={x:box.x+box.width/2,y:box.y-pad-20*VIEW_SIZE/canvasWidth},grab=distance(turner,point)<=reach?'turn' as const:corners.some(corner=>distance(corner,point)<=reach)?'scale' as const:undefined;
        const inside=isClosedSeam(whole)&&pointInSurface(point,[{id:'shape',role:'outer',points:flattenSeam(whole)}]);
        if(grab||inside||nearestSeam([whole],point,reach)){startDrag({pointerId:event.pointerId,seamId:whole.id,anchorId:selected!.anchorId,whole:true,mode:grab??'move',grabPoint:point,initialSeams:seams});event.currentTarget.setPointerCapture(event.pointerId);return;}
      }
      const handle=editAction==='reshape'?nearestHandle(editableSeams.filter(seam=>seam.id===selected?.seamId||seam.id===selected?.seamId+':mirror'),point,reach*.65):undefined;
      if(handle){const {seam,mirrored}=sourceFor(handle.seamId);if(!seam)return;const id=mirrored?handle.anchor.id.replace(/:mirror$/,''):handle.anchor.id;
        startDrag({pointerId:event.pointerId,seamId:seam.id,anchorId:id,mode:'handle',handle:handle.handle,mirrored,initialSeams:seams});updateSelection({seamId:seam.id,anchorId:id});event.currentTarget.setPointerCapture(event.pointerId);return;}
      const anchor=editAction!=='add-point'?nearestAnchor(editableSeams,point,reach*.7):undefined;
      if(anchor){const {seam,mirrored}=sourceFor(anchor.seamId);if(!seam)return;const id=mirrored?anchor.anchor.id.replace(/:mirror$/,''):anchor.anchor.id;
        const point0=isClosedSeam(seam)&&id===seam.anchors[seam.anchors.length-1].id?seam.anchors[0].id:id;
        if(editAction==='remove-point'){const next=removePoint(seam,point0);if(next!==seam)updateSelection({seamId:seam.id,anchorId:next.anchors[0].id,segmentIndex:0},commit([next]));else updateSelection({seamId:seam.id,anchorId:point0});return;}
        const chosen=selected&&selected.seamId===seam.id&&selected.segmentIndex===undefined&&!selected.whole?[selected.anchorId,...(selected.also??[])]:[];
        if((event.shiftKey||selected?.picking)&&chosen.length){const next=chosen.includes(point0)?chosen.filter(row=>row!==point0):[...chosen,point0];updateSelection(next.length?{seamId:seam.id,anchorId:next[0],also:next.slice(1),picking:selected?.picking}:null);return;}
        const also=chosen.includes(point0)?chosen.filter(row=>row!==point0):undefined;
        startDrag({pointerId:event.pointerId,seamId:seam.id,anchorId:point0,also,mode:'anchor',mirrored,initialSeams:seams});updateSelection({seamId:seam.id,anchorId:point0,also});event.currentTarget.setPointerCapture(event.pointerId);return;}
      const hit=nearestSeam(editableSeams,point,reach);
      if(hit){const {seam,mirrored}=sourceFor(hit.seam.id);if(!seam)return;const sourcePoint=mirrored?{x:2*symmetryAxis-point.x,y:point.y}:point;
        if(editAction==='add-point'||event.altKey){const next=insertSeamAnchor(seam,sourcePoint),inserted=next.anchors.find(anchor=>!seam.anchors.some(old=>old.id===anchor.id));const nextSeams=seams.map(item=>item.id===seam.id?{...next,layout:undefined}:item);onSeamsChange(nextSeams);
          if(inserted){startDrag({pointerId:event.pointerId,seamId:seam.id,anchorId:inserted.id,mode:'anchor',mirrored,initialSeams:nextSeams});updateSelection({seamId:seam.id,anchorId:inserted.id},nextSeams);event.currentTarget.setPointerCapture(event.pointerId);}return;}
        if(editAction==='remove-point')return;
        const index=hit.segmentIndex,t=Math.max(.05,Math.min(.95,hit.t)),base=convertSeamToCurve(seam,index),curvePoint=onStretch(base.anchors[index],base.anchors[index+1],t);
        const addOnTap=selected?.seamId===seam.id&&distance(onStretch(seam.anchors[index],seam.anchors[index+1],.5),sourcePoint)<=reach*.6;
        startDrag({pointerId:event.pointerId,seamId:seam.id,anchorId:seam.anchors[index].id,mode:'segment',mirrored,addOnTap,segmentIndex:index,segmentT:t,grabPoint:sourcePoint,curvePoint,initialSeams:seams});updateSelection({seamId:seam.id,anchorId:seam.anchors[index].id,segmentIndex:index});event.currentTarget.setPointerCapture(event.pointerId);return;
      }
      onPanelSelect(null);updateSelection(null);return;
    }
    if(drawMode==='points'){
      if(!pointInSurface(point,boundaries)&&(!edge||edge.distance>reach))return;
      // Start on a seam's loose end to carry it on. Ends that already meet an edge start a new seam.
      const endpoint = active.length ? undefined : nearestAnchor(seams.filter(seam => seam.anchors.length > 1 && !isClosedSeam(seam)), point, reach);
      const seam = endpoint && seams.find(item => item.id === endpoint.seamId);
      const at = seam && endpoint ? seam.anchors[0].id === endpoint.anchor.id ? 'start' : seam.anchors[seam.anchors.length - 1].id === endpoint.anchor.id ? 'end' : null : null;
      if (seam && at && endpoint && looseEnds(seam, boundaries, others(seam.id)).includes(at)) {
        setActive([endpoint.anchor]);
        continuationRef.current = { seamId: seam.id, at };
        updateSelection({ seamId: seam.id, anchorId: endpoint.anchor.id });
        return;
      }
    }
    strokeRef.current = [point];
    drawingRef.current = { start: point, pointerId: event.pointerId, dragged: false, slop: pointerSlop(event.pointerType) + 5 };
    setDrawingPreview({ start: point, current: point, dragged: false });
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const dragPoint=(drag:Drag,point:PanellingPoint,detach=false)=>{
    const source=drag.mirrored?{x:2*symmetryAxis-point.x,y:point.y}:point;
    setGuides([]);
    if(drag.mode==='move'){
      const seam=drag.initialSeams.find(row=>row.id===drag.seamId);if(!seam||detach)return source;
      const box=seamBox(seam),middle=box.x+box.width/2+source.x-drag.grabPoint!.x,near=Math.abs(middle-symmetryAxis)<8*VIEW_SIZE/canvasWidth;
      if(near)setGuides([{axis:'x',at:symmetryAxis,from:{x:symmetryAxis,y:0},centre:true}]);
      return near?{x:source.x+symmetryAxis-middle,y:source.y}:source;
    }
    if(drag.mode!=='anchor')return source;
    const original=drag.initialSeams.find(seam=>seam.id===drag.seamId)?.anchors.find(anchor=>anchor.id===drag.anchorId);
    const edge=original?.boundaryId&&!detach?boundaries.find(boundary=>boundary.id===original.boundaryId):undefined;
    if(edge)return closestBoundaryPoint(source,[edge])?.point??source;
    if(detach||drag.also?.length)return source;
    const own=drag.initialSeams.find(seam=>seam.id===drag.seamId),end=own&&!isClosedSeam(own)&&(own.anchors[0].id===drag.anchorId||own.anchors[own.anchors.length-1].id===drag.anchorId);
    const reach=8*VIEW_SIZE/canvasWidth;
    if(end){const met=snap(source,hitRadius,drag.initialSeams.filter(seam=>seam.id!==drag.seamId));if(distance(met,source)>.01)return {x:met.x,y:met.y};}
    const lined=alignPoint(source,drag.initialSeams.flatMap(seam=>seam.anchors.filter(anchor=>anchor.id!==drag.anchorId&&anchor.id!==drag.anchorId+'~')),symmetryAxis,reach);
    setGuides(lined.guides);
    return lined.point;
  };

  /** A straight cut through the piece under the drag, carried on to its edges. */
  const sliceSeams = (from: PanellingPoint, to: PanellingPoint, steps: boolean): PanellingSeam[] => {
    const length = distance(from, to); if (length < 16 * VIEW_SIZE / canvasWidth) return [];
    let angle = Math.atan2(to.y - from.y, to.x - from.x);
    const square = Math.round(angle / (Math.PI / 2)) * Math.PI / 2;
    if (steps) angle = Math.round(angle / (Math.PI / 12)) * Math.PI / 12; else if (Math.abs(angle - square) < .05) angle = square;
    // Drawn close to level or upright, it turns about its middle rather than drifting off one end.
    const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, half = { x: Math.cos(angle) * length / 2, y: Math.sin(angle) * length / 2 };
    if (Math.abs(Math.cos(angle)) < 1e-6 && Math.abs(middle.x - symmetryAxis) < 10 * VIEW_SIZE / canvasWidth) middle.x = symmetryAxis;
    const anchors = [{ x: middle.x - half.x, y: middle.y - half.y }, { x: middle.x + half.x, y: middle.y + half.y }].map(point => ({ id: crypto.randomUUID(), handleMode: 'corner' as const, ...point }));
    const surface = surfaceAt(middle, boundaries) ?? surfaceForSeam(anchors, boundaries); if (!surface) return [];
    const base = { ...newSeam(anchors), parentSurfaceId: surface }, loops = surfaceLoops(boundaries, surface);
    return trimToSurface(base, loops).map(piece => { const whole = reachEdges(piece, boundaries, linkedMirrorSeams(seams, symmetryAxis, legacyMirror)), twin = mirror && wantsTwin(whole.anchors); return { ...whole, mirrorLinked: twin, mirrorGroupId: twin ? whole.id : undefined }; });
  };
  const insetSeam = (from: PanellingPoint, to: PanellingPoint, even: boolean, dragged: boolean): PanellingSeam[] => {
    let box = boxOf([from, to]);
    if (!dragged) box = { x: from.x - 120, y: from.y - 120, width: 240, height: 240 };
    else if (even) { const size = Math.max(box.width, box.height); box = { x: to.x < from.x ? from.x - size : from.x, y: to.y < from.y ? from.y - size : from.y, width: size, height: size }; }
    if (box.width < 12 || box.height < 12) return [];
    if (Math.abs(box.x + box.width / 2 - symmetryAxis) < 10 * VIEW_SIZE / canvasWidth) box = { ...box, x: symmetryAxis - box.width / 2 };
    return [newSeam(insetAnchors(insetShape, box), `${insetShape[0].toUpperCase()}${insetShape.slice(1)} ${seams.length + 1}`)];
  };
  const say = (at: PanellingPoint, text: string | undefined) => setReadout(text ? { at, text } : null);

  const pointerFrame=useRef<number|undefined>(undefined);
  const pendingPointer=useRef<{point:PanellingPoint;pointerId:number;altKey:boolean;shiftKey:boolean}|null>(null);
  useEffect(()=>()=>{if(pointerFrame.current!==undefined)cancelAnimationFrame(pointerFrame.current)},[]);
  const processPointerMove = ({point,pointerId,altKey,shiftKey}:{point:PanellingPoint;pointerId:number;altKey:boolean;shiftKey:boolean}) => {
    if(tool==='pen'&&drawMode!=='shape'){const first=active.length>2&&distance(active[0],point)<=hitRadius?active[0]:undefined,snapped=first??snap(point,hitRadius);setCursor(snapped);setSnapFeedback(distance(point,snapped)>.5?snapped:null);}else setSnapFeedback(null);
    const drawing = drawingRef.current;
    if (drawing?.pointerId === pointerId) {
      if (distance(drawing.start, point) > drawing.slop * VIEW_SIZE / canvasWidth) drawing.dragged = true;
      if (drawMode === 'points') setDrawingPreview({ start: drawing.start, current: point, dragged: drawing.dragged });
      else if (drawMode === 'freehand') { const last = strokeRef.current[strokeRef.current.length - 1]; if (!last || distance(last, point) > 3) strokeRef.current.push(point); setGhost([{ id: 'ghost', label: '', construction: 'standard', anchors: strokeRef.current.map((at, index) => ({ id: String(index), ...at })) }]); }
      else {
        const rows = drawMode === 'slice' ? sliceSeams(drawing.start, point, shiftKey) : drawing.dragged ? insetSeam(drawing.start, point, shiftKey, true) : [];
        setGhost(rows.length ? rows : null);
        const box = rows[0] && seamBox(rows[0]);
        say(point, box && measure ? drawMode === 'slice' ? measure(rows.reduce((sum, row) => sum + seamLength(row), 0)) : `${measure(box.width)} × ${measure(box.height)}` : undefined);
      }
    }
    else if (tool === 'pen' && drawMode === 'points' && active.length && measure) say(point, measure(distance(active[active.length - 1], point)));
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== pointerId) return;
    drag.independent=altKey||drag.mode==='scale'&&shiftKey;
    const nextPoint=dragPoint(drag,point,altKey);
    if(drag.mode==='segment'&&!drag.latestPoint&&distance(nextPoint,drag.grabPoint!)<2*VIEW_SIZE/canvasWidth)return;
    drag.latestPoint = nextPoint;
    // Pointer work is already animation-frame scheduled; do not add a second frame of latency.
    dragPreviewRef.current = moveDraggedSeam(drag, nextPoint);
    setDragPreviewSeams(dragPreviewRef.current);
    const now=dragPreviewRef.current.find(seam=>seam.id===drag.seamId);
    if(now&&measure){const box=seamBox(now);say(point,drag.mode==='scale'?`${measure(box.width)} × ${measure(box.height)}`:drag.mode==='turn'?undefined:measure(seamLength(now)));}
  };

  const handlePointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    event.preventDefault();event.stopPropagation();
    pendingPointer.current={point:pointFromEvent(event),pointerId:event.pointerId,altKey:event.altKey,shiftKey:event.shiftKey};
    if(pointerFrame.current!==undefined)return;
    pointerFrame.current=requestAnimationFrame(()=>{pointerFrame.current=undefined;const pending=pendingPointer.current;pendingPointer.current=null;if(pending)processPointerMove(pending)});
  };

  const handlePointerUp = (event: ReactPointerEvent<SVGSVGElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if(pointerFrame.current!==undefined){cancelAnimationFrame(pointerFrame.current);pointerFrame.current=undefined;pendingPointer.current=null;}
    const drawing = drawingRef.current;
    if (drawing?.pointerId === event.pointerId) {
      let end = pointFromEvent(event);
      if (distance(drawing.start, end) > drawing.slop * VIEW_SIZE / canvasWidth) drawing.dragged = true;
      if (drawMode === 'slice') place(sliceSeams(drawing.start, end, event.shiftKey));
      else if (drawMode === 'shape') { const rows = insetSeam(drawing.start, end, event.shiftKey, drawing.dragged); if (rows.length) { place(rows); onToolChange?.('select'); } }
      else if (drawMode === 'freehand') {
        const stroke = [...strokeRef.current, end], long = stroke.slice(1).reduce((sum, at, index) => sum + distance(at, stroke[index]), 0), closed = long > 160 && distance(stroke[0], end) < hitRadius * 1.6;
        if (long > 40) {
          if (!closed) { stroke[0] = snap(stroke[0], hitRadius * 1.5); stroke[stroke.length - 1] = snap(end, hitRadius * 1.5); }
          const anchors = curveThrough(closed ? stroke.slice(0, -1) : stroke, closed);
          if (anchors.length > 1) place([newSeam(anchors)]);
        }
      } else {
        const closing = active.length > 2 && !drawing.dragged && distance(active[0], drawing.start) <= hitRadius * pointerHitScale(event.pointerType);
        const tapped = lastTapRef.current, again = !drawing.dragged && active.length > 1 && tapped && event.timeStamp - tapped.at < 350 && distance(tapped.point, drawing.start) < hitRadius;
        lastTapRef.current = { at: event.timeStamp, point: drawing.start };
        if (closing) { finish([...active, { id: active[0].id + '~', x: active[0].x, y: active[0].y, handleMode: 'corner' as const, incoming: active[0].incoming }].map((anchor, index) => index ? anchor : { ...anchor, incoming: undefined })); }
        else if (again) finish();
        else {
          const anchor = snap(drawing.start, hitRadius);
          if(event.shiftKey){const from=drawing.dragged?anchor:active[active.length-1];if(from){const a=Math.round(Math.atan2(end.y-from.y,end.x-from.x)/(Math.PI/12))*Math.PI/12,r=distance(from,end);end={x:from.x+Math.cos(a)*r,y:from.y+Math.sin(a)*r};if(!drawing.dragged)Object.assign(anchor,end);}}
          const next: SeamAnchor = drawing.dragged ? { ...anchor, outgoing: end, incoming: event.altKey ? undefined : { x: 2 * anchor.x - end.x, y: 2 * anchor.y - end.y }, handleMode: event.altKey ? 'independent' : 'smooth' } : { ...anchor, handleMode: 'corner' };
          // From one edge to another is a finished seam. Nothing else to press.
          if (active.length && !event.altKey && attached(next) && attached(active[0]) && distance(next, active[active.length - 1]) > 24) finish([...active, { ...next, outgoing: undefined }]);
          else setActive(points => [...points, next]);
        }
      }
      clearDraft();
      drawingRef.current = null;
      setDrawingPreview(null);
    }
    const drag = dragRef.current;
    if (drag?.pointerId === event.pointerId) {
      if (drag.frameId !== undefined) cancelAnimationFrame(drag.frameId);
      drag.independent=event.altKey;
      const finalPoint = dragPoint(drag,pointFromEvent(event),event.altKey);
      const finalSeams = moveDraggedSeam(drag, finalPoint);
      if (dragPreviewRef.current || drag.latestPoint){const own=finalSeams.find(seam=>seam.id===drag.seamId);if(own)updateSelection(selected,commit([own]));}
      else if(drag.addOnTap&&drag.segmentIndex!==undefined){const seam=seams.find(row=>row.id===drag.seamId);if(seam){const next=addPointsBetween(seam,drag.segmentIndex,1),added=next.anchors.find(anchor=>!seam.anchors.some(old=>old.id===anchor.id));if(added)updateSelection({seamId:seam.id,anchorId:added.id},commit([next]));}}
      setGuides([]);setReadout(null);
      dragRef.current = null;
      dragPreviewRef.current = null;
      setDragPreviewSeams(null);
    }
  };

  const pending = drawingPreview ? (() => {
    const anchor = snap(drawingPreview.start, hitRadius);
    if (!drawingPreview.dragged) return { ...anchor, handleMode: 'corner' as const };
    const handle = drawingPreview.current;
    return { ...anchor, handleMode: 'smooth' as const, outgoing: handle,
      incoming: { x: 2 * anchor.x - handle.x, y: 2 * anchor.y - handle.y } };
  })() : null;
  const activePreview = !drawingPreview && active.length && cursor ? [...active.slice(-1), { ...cursor, id: 'cursor' }] : [];
  const pendingPath = pending ? [...active.slice(-1), pending] : [];
  const continuedSeam = seams.find(seam => seam.id === continuationRef.current?.seamId);
  const mirrorDraft = continuedSeam ? (continuedSeam.mirrorLinked ?? legacyMirror) : mirror;
  const draftPreview = [...active, ...(pendingPath.length ? pendingPath.slice(-1) : activePreview.slice(-1))];
  const mirroredPreview = mirrorDraft && draftPreview.length > 1
    ? mirrorSeam({ id: 'active', label: 'Preview', anchors: draftPreview, construction: 'standard' }, symmetryAxis).anchors
    : [];
  const selectedSeam = seams.find(seam => seam.id === selected?.seamId);
  const selectedSeamMirrored = selectedSeam?.mirrorLinked ?? legacyMirror;
  const contextActions = tool === 'pen' ? [
    { label: 'Finish seam', action: () => finish(), disabled: active.length < 2 },
    { label: 'Undo last point', action: () => setActive(points => points.slice(0, -1)), disabled: !active.length },
    { label: 'Cancel seam', action: cancel, disabled: !active.length },
  ] : [
    { label: selectedSeam && selectedSeamMirrored ? 'Remove mirror' : 'Mirror seam', action: () => run({ do: 'mirror' }), disabled: !selectedSeam },
    { label: 'Duplicate seam', action: () => run({ do: 'copy' }), disabled: !selectedSeam },
    { label: selected?.whole ? 'Edit points' : 'Move or resize seam', action: () => run({ do: 'scope', whole: !selected?.whole }), disabled: !selectedSeam },
    { label: 'Curve', action: () => run({ do: 'curve' }), disabled: !selectedSeam },
    { label: 'Straighten', action: () => run({ do: 'straighten' }), disabled: !selectedSeam },
    { label: 'Add a point', action: () => run({ do: 'points', count: 1 }), disabled: !selectedSeam },
    { label: 'Split seam here', action: () => run({ do: 'split' }), disabled: !selectedSeam || selected?.segmentIndex !== undefined || !canRemovePoint(selectedSeam, selected?.anchorId ?? '') },
    { label: 'Remove point', action: () => run({ do: 'remove-point' }), disabled: !selectedSeam || selected?.segmentIndex !== undefined || !canRemovePoint(selectedSeam, selected?.anchorId ?? '') },
    { label: 'Delete seam', action: () => run({ do: 'delete' }), disabled: !selectedSeam },
  ];

  return <div className={`panelling-canvas-frame ${className ?? ''}`} ref={frameRef}>
    {boundaryError && <p role="alert" className="absolute left-2 top-2 z-10 rounded bg-red-950/90 px-2 py-1 text-xs text-red-100">
      Could not calculate garment boundaries. Existing panelling data was preserved.
    </p>}
    <div className="panelling-body" style={overlayOnly ? { visibility: 'hidden' } : undefined} aria-hidden={overlayOnly || undefined} ref={garmentRef} dangerouslySetInnerHTML={{ __html: garmentMarkup }} />
    <ContextMenu.Root modal={false}>
    <ContextMenu.Trigger asChild>
    <svg data-panel-drawing="edit" viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`} className={`panelling-overlay ${tool === 'pen' ? 'pen-mode' : 'select-mode'} edit-${editAction}`} role="application" aria-label={`T-shirt ${parentLabel} seam drawing canvas`} tabIndex={0}
      onContextMenu={event => {
        if (tool !== 'select' || event.clientX === 0 && event.clientY === 0) return;
        const point = pointFromEvent(event);
        const anchor = nearestAnchor(visibleSeams, point, hitRadius);
        const segment = anchor ? undefined : nearestSeam(visibleSeams, point, hitRadius);
        const hitId = anchor?.seamId ?? segment?.seam.id;
        const source = seams.find(seam => seam.id === hitId || seam.id + ':mirror' === hitId);
        if (source && anchor) updateSelection({ seamId: source.id, anchorId: hitId === source.id ? anchor.anchor.id : anchor.anchor.id.replace(/:mirror$/, '') });
        else if (source && segment) updateSelection({ seamId: source.id, anchorId: source.anchors[segment.segmentIndex].id, segmentIndex: segment.segmentIndex });
        else updateSelection(null);
      }}
      onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onPointerCancel={cancelPress} onPointerLeave={()=>{if(!drawingRef.current&&!dragRef.current){setCursor(null);setSnapFeedback(null);setReadout(null)}}}>
      <defs><clipPath id={clipId}><path d={boundariesPath(boundaries)} fillRule="nonzero" clipRule="nonzero" /></clipPath>{visibleSeams.map((seam,index)=><clipPath key={seam.id} id={clipId+'-surface-'+index}><path d={seamSurfaceClip(seam,boundaries)} fillRule="nonzero" clipRule="nonzero"/></clipPath>)}</defs>
      {!active.length && panels.filter(panel => panel.id === selectedPanelId || panel.id === hintedPanelId || tool === 'select' && panel.id === pointedPanel).map(panel => <PartOutline key={`outline-${panel.id}`} d={panel.path} selected={panel.id === selectedPanelId} />)}
      <g clipPath={`url(#${clipId})`}>
        {panels.map(panel => <path key={panel.id} data-panel-id={panel.id} data-surface-id={panel.parentId} d={panel.path} fill={overlayOnly ? 'transparent' : panel.fillOverride ?? 'transparent'} fillRule="evenodd" fillOpacity={1} stroke="none" onPointerEnter={event => { if (event.pointerType !== 'touch') setPointedPanel(panel.id); }} onPointerLeave={() => setPointedPanel(null)} onClick={event => { event.stopPropagation(); onPanelSelect(panel.id); }} />)}
        {visibleSeams.map((seam,index) => <g key={seam.id} clipPath={`url(#${clipId}-surface-${index})`}>
          <path d={seamPath(seam.anchors)} fill="none" stroke="transparent" strokeWidth={hitRadius * 2} pointerEvents={tool === 'select' ? 'stroke' : 'none'} data-seam-id={seam.id} />
          <SeamFinish seam={seam} colour={seamColour}/>
        </g>)}
        {active.length > 1 && <path className="panelling-drawn-segment" d={seamPath(active)} fill="none" stroke="#141414" strokeWidth="1.25" vectorEffect="non-scaling-stroke" strokeLinecap="round" />}
        {pendingPath.length > 0 && <g className="panelling-preview-guide" pointerEvents="none"><path className="panelling-guide-halo" d={seamPath(pendingPath)} fill="none" stroke="#fff" strokeWidth="3.5" strokeOpacity="0.8" vectorEffect="non-scaling-stroke"/><path d={seamPath(pendingPath)} fill="none" stroke="#657d90" strokeWidth="1.25" strokeDasharray="4 5" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></g>}
        {activePreview.length > 0 && <g className="panelling-preview-guide" pointerEvents="none"><path className="panelling-guide-halo" d={seamPath(activePreview)} fill="none" stroke="#fff" strokeWidth="3.5" strokeOpacity="0.8" vectorEffect="non-scaling-stroke"/><path d={seamPath(activePreview)} fill="none" stroke="#657d90" strokeWidth="1.25" strokeDasharray="4 5" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></g>}
        {mirroredPreview.length > 0 && <g className="panelling-preview-guide is-mirrored" pointerEvents="none"><path className="panelling-guide-halo" d={seamPath(mirroredPreview)} fill="none" stroke="#fff" strokeWidth="3.5" strokeOpacity="0.8" vectorEffect="non-scaling-stroke"/><path d={seamPath(mirroredPreview)} fill="none" stroke="#657d90" strokeWidth="1.25" strokeDasharray="4 5" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></g>}
        {!overlayOnly && <g data-original-construction="" pointerEvents="none" dangerouslySetInnerHTML={{ __html: ink }} />}
      </g><g className="panelling-edit-controls">
        {visibleSeams.map(seam => {
          const source = seam.id.replace(/:mirror$/, ''), chosen = selected?.seamId === seam.id || selected?.seamId === source, twin = seam.id !== source;
          if (!chosen) return tool === 'select' ? <g key={seam.id} className="panelling-quiet-points">{seamPoints(seam).map(anchor => <circle key={anchor.id} cx={anchor.x} cy={anchor.y} r={2.5 * unit} fill="#fff" stroke="#8a8a8a" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}</g> : null;
          const bare = (id: string) => twin ? id.replace(/:mirror(~?)$/, '$1') : id, picked = [selected.anchorId, ...(selected.also ?? [])], closed = isClosedSeam(seam), points = seamPoints(seam);
          // While drawing, the last seam is only marked. Its handles come up in Edit.
          if (tool === 'pen') return <path key={seam.id} className="panelling-section" d={seamPath(seam.anchors)} fill="none" stroke="#5b5bd6" strokeWidth="2" vectorEffect="non-scaling-stroke" pointerEvents="none" />;
          if (selected.whole) {
            if (twin) return null;
            const box = seamBox(seam), pad = 10 * unit, x = box.x - pad, y = box.y - pad, w = box.width + pad * 2, h = box.height + pad * 2;
            return <g key={seam.id} className="panelling-whole">
              <rect x={x} y={y} width={w} height={h} fill="none" stroke="#5b5bd6" strokeWidth="1" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
              <line x1={x + w / 2} y1={y} x2={x + w / 2} y2={y - 20 * unit} stroke="#5b5bd6" strokeWidth="1" vectorEffect="non-scaling-stroke" />
              <circle data-seam-turn="" cx={x + w / 2} cy={y - 20 * unit} r={5 * unit} fill="#fff" stroke="#5b5bd6" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
              {[[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([cx, cy], index) => <rect key={index} data-seam-corner={index} x={cx - 4 * unit} y={cy - 4 * unit} width={8 * unit} height={8 * unit} rx={1.5 * unit} fill="#fff" stroke="#5b5bd6" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />)}
            </g>;
          }
          return <g key={seam.id}>
            {selected.segmentIndex !== undefined && seam.anchors[selected.segmentIndex + 1] && <path className="panelling-section" d={seamPath([seam.anchors[selected.segmentIndex], seam.anchors[selected.segmentIndex + 1]])} fill="none" stroke="#5b5bd6" strokeWidth="2" vectorEffect="non-scaling-stroke" pointerEvents="none" />}
            {tool === 'select' && seam.anchors.slice(0, -1).map((anchor, index) => {
              const next = seam.anchors[index + 1], middle = onStretch(anchor, next, .5);
              return distance(anchor, next) < 64 * unit ? null : <g key={anchor.id + 'add'} className="panelling-add-point" data-add-point=""><circle cx={middle.x} cy={middle.y} r={5 * unit} fill="#fff" stroke="#8a8a8a" strokeWidth="1" vectorEffect="non-scaling-stroke" /><path d={`M${middle.x - 2.5 * unit} ${middle.y}h${5 * unit}M${middle.x} ${middle.y - 2.5 * unit}v${5 * unit}`} stroke="#5f5f5f" strokeWidth="1.25" vectorEffect="non-scaling-stroke" /></g>;
            })}
            {points.map((anchor, index) => {
              const last = seam.anchors[seam.anchors.length - 1], incoming = closed && !index ? last.incoming : anchor.incoming, full = { ...anchor, incoming }, on = selected.segmentIndex === undefined && picked.includes(bare(anchor.id));
              const near = on || selected.segmentIndex !== undefined && (index === selected.segmentIndex || index === (selected.segmentIndex + 1) % points.length);
              return <g key={anchor.id} className={`panelling-control-point ${on ? 'is-selected' : ''}`} data-point-kind={pointKind(full)}>
                {near && [incoming, anchor.outgoing].map((handle, side) => handle && <g key={side}><line x1={anchor.x} y1={anchor.y} x2={handle.x} y2={handle.y} className="panelling-handle-line" stroke="#5b5bd6" strokeWidth="1" vectorEffect="non-scaling-stroke" /><circle cx={handle.x} cy={handle.y} r={4 * unit} fill="#fff" className="panelling-curve-handle" stroke="#5b5bd6" strokeWidth="1.25" vectorEffect="non-scaling-stroke" /></g>)}
                <PointMark at={anchor} kind={pointKind(full)} size={(on ? 5.5 : 4.5) * unit} />
              </g>;
            })}
          </g>;
        })}
        {active.map((anchor,index) => <g key={anchor.id} className={`panelling-control-point ${index===active.length-1?'is-current':''}`}>
          {anchor.incoming && <><line x1={anchor.x} y1={anchor.y} x2={anchor.incoming.x} y2={anchor.incoming.y} className="panelling-handle-line" stroke="#9caebe" strokeWidth="1" vectorEffect="non-scaling-stroke" /><circle cx={anchor.incoming.x} cy={anchor.incoming.y} r={3 * VIEW_SIZE / canvasWidth} fill="#fff" className="panelling-curve-handle" stroke="#8192a8" strokeWidth="1" vectorEffect="non-scaling-stroke" /></>}
          {anchor.outgoing && <><line x1={anchor.x} y1={anchor.y} x2={anchor.outgoing.x} y2={anchor.outgoing.y} className="panelling-handle-line" stroke="#9caebe" strokeWidth="1" vectorEffect="non-scaling-stroke" /><circle cx={anchor.outgoing.x} cy={anchor.outgoing.y} r={3 * VIEW_SIZE / canvasWidth} fill="#fff" className="panelling-curve-handle" stroke="#8192a8" strokeWidth="1" vectorEffect="non-scaling-stroke" /></>}
          <circle cx={anchor.x} cy={anchor.y} r={3.25 * VIEW_SIZE / canvasWidth} className="panelling-anchor" fill="#fff" stroke="#657d90" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        </g>)}
        {pending && <g className="panelling-control-point is-current">
          {pending.incoming && <><line x1={pending.x} y1={pending.y} x2={pending.incoming.x} y2={pending.incoming.y} className="panelling-handle-line" stroke="#9caebe" strokeWidth="1" vectorEffect="non-scaling-stroke" /><circle cx={pending.incoming.x} cy={pending.incoming.y} r={3 * VIEW_SIZE / canvasWidth} fill="#fff" className="panelling-curve-handle" stroke="#8192a8" strokeWidth="1" vectorEffect="non-scaling-stroke" /></>}
          {pending.outgoing && <><line x1={pending.x} y1={pending.y} x2={pending.outgoing.x} y2={pending.outgoing.y} className="panelling-handle-line" stroke="#9caebe" strokeWidth="1" vectorEffect="non-scaling-stroke" /><circle cx={pending.outgoing.x} cy={pending.outgoing.y} r={3 * VIEW_SIZE / canvasWidth} fill="#fff" className="panelling-curve-handle" stroke="#8192a8" strokeWidth="1" vectorEffect="non-scaling-stroke" /></>}
          <circle cx={pending.x} cy={pending.y} r={3.25 * VIEW_SIZE / canvasWidth} className="panelling-anchor" fill="#fff" stroke="#657d90" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        </g>}
        {ghost && (mirror ? [...ghost, ...ghost.filter(seam => seam.id === 'ghost' ? seam.anchors.length > 1 && wantsTwin(seam.anchors) : seam.mirrorLinked).map(seam => mirrorSeam(seam, symmetryAxis))] : ghost).map(seam => <g key={seam.id} className={`panelling-preview-guide ${seam.id.endsWith(':mirror') ? 'is-mirrored' : ''}`} pointerEvents="none"><path className="panelling-guide-halo" d={seamPath(seam.anchors)} fill="none" stroke="#fff" strokeWidth="4" strokeOpacity="0.85" vectorEffect="non-scaling-stroke"/><path d={seamPath(seam.anchors)} fill="none" stroke="#5b5bd6" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" /></g>)}
        {guides.map((guide, index) => <line key={index} className="panelling-align-guide" data-centre={guide.centre || undefined} {...(guide.axis === 'x' ? { x1: guide.at, x2: guide.at, y1: 0, y2: VIEW_SIZE } : { y1: guide.at, y2: guide.at, x1: 0, x2: VIEW_SIZE })} stroke="#5b5bd6" strokeWidth="1" strokeDasharray={guide.centre ? undefined : '3 3'} vectorEffect="non-scaling-stroke" pointerEvents="none" />)}
        {active.length > 2 && <circle className="panelling-close-ring" cx={active[0].x} cy={active[0].y} r={9 * unit} fill="none" stroke="#5b5bd6" strokeWidth="1.5" vectorEffect="non-scaling-stroke" pointerEvents="none" />}
        {activePreview.length>0&&cursor&&<circle className="panelling-cursor-point" cx={cursor.x} cy={cursor.y} r={2.5*VIEW_SIZE/canvasWidth} fill="#fff" stroke="#657d90" strokeWidth="1.25" vectorEffect="non-scaling-stroke" pointerEvents="none"/>}
        {snapFeedback && <circle className="panelling-snap-ring" cx={snapFeedback.x} cy={snapFeedback.y} r={6.5 * VIEW_SIZE / canvasWidth} fill="none" stroke="#8192a8" strokeWidth="1.25" vectorEffect="non-scaling-stroke" />}
      </g>
    </svg>
    </ContextMenu.Trigger>
    <ContextMenu.Portal>
      <ContextMenu.Content aria-label="Panelling actions"
        onPointerDown={event => event.stopPropagation()}
        className="z-[10000] min-w-40 rounded-md border border-neutral-200 bg-white p-1 text-sm text-neutral-800 shadow-lg">
        {contextActions.map(({ label, action, disabled }) => <ContextMenu.Item key={label} disabled={disabled}
          onSelect={action} className="cursor-default rounded px-3 py-2 outline-none data-[disabled]:opacity-40 data-[highlighted]:bg-neutral-100">{label}</ContextMenu.Item>)}
      </ContextMenu.Content>
    </ContextMenu.Portal>
    </ContextMenu.Root>
    {readout && <output className="panelling-readout" style={{ left: `${readout.at.x / VIEW_SIZE * 100}%`, top: `${readout.at.y / VIEW_SIZE * 100}%` }}>{readout.text}</output>}

  </div>;
}

/** Each kind of point has its own shape: square corner, round smooth, ringed balanced, diamond free. */
function PointMark({ at, kind, size }: { at: PanellingPoint; kind: PointKind; size: number }) {
  const style = { className: 'panelling-anchor', fill: '#fff', stroke: '#404040', strokeWidth: 1.5, vectorEffect: 'non-scaling-stroke' as const };
  if (kind === 'corner') return <rect {...style} x={at.x - size * .88} y={at.y - size * .88} width={size * 1.76} height={size * 1.76} rx={size * .2} />;
  if (kind === 'independent') return <path {...style} d={`M${at.x} ${at.y - size * 1.25}L${at.x + size * 1.25} ${at.y}L${at.x} ${at.y + size * 1.25}L${at.x - size * 1.25} ${at.y}Z`} />;
  return <><circle {...style} cx={at.x} cy={at.y} r={size} />{kind === 'balanced' && <circle className="panelling-anchor-dot" cx={at.x} cy={at.y} r={size * .35} fill="#404040" pointerEvents="none" />}</>;
}

export const PanellingCanvas = forwardRef(PanellingCanvasInner);
