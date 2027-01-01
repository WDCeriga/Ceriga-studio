import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { ResolvedGarmentLayer } from '../../data/garmentSvgCatalog';
import type { WashBounds } from '../../data/garmentWash';
import { clipConstructionStitches } from '../../data/constructionStitchRows';
import { resolveStitchSettings, type StitchGeometry, type StitchRegion, type TshirtStitching } from '../../data/tshirtStitching';
import { sewnInk, smoothRow, type SewnPoint } from '../../data/sewnStitch';
import { lineRow, linePoints, simplifyLine, stitchLineMarkup, visibleStitchLines, type StitchLine } from '../../data/stitchLines';
import { washedThread } from '../../data/garmentFades';
import { constructionColor } from '../../lib/tshirtSvgUtils';

type Extras = Partial<StitchGeometry['rows']>;
/** Seams the customer asked to have stitched, and the lines they drew, sewn on top of the panels. */
export function SewnStitchLayer({ layers, settings, extras, bounds, view, colour, fabric, partColors, threadFade = 0, zIndex }: {
  layers: ResolvedGarmentLayer[]; settings: TshirtStitching; extras: Extras; bounds: WashBounds | null | undefined; view: 'front' | 'back';
  colour: string; fabric: string; partColors?: Partial<Record<string, string>>; threadFade?: number; zIndex: number;
}) {
  const id = useId().replace(/:/g, '');
  const markup = useMemo(() => {
    if (settings.hidden) return '';
    const cloth = (region: StitchRegion) => region === 'hood' || region === 'hoodSeam' ? partColors?.hood ?? partColors?.hoodie ?? fabric : region === 'pocket' ? partColors?.pocket ?? fabric : partColors?.base ?? fabric;
    let sewn = '', loose = '';
    for (const region of settings.added ?? []) {
      const rows = extras[region], setup = resolveStitchSettings(settings, region);
      if (!rows || setup.style === 'none') continue;
      const tone = (value: string) => constructionColor(cloth(region), washedThread(value, threadFade)!);
      if (setup.style === 'piping') { const d = rows.map(row => 'M' + row.map(p => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')).join(''), w = Math.max(.5, Math.min(8, setup.pipingWidthMm ?? 2)) * 2;
        sewn += `<g data-stitch-region="${region}"><g data-garment-piping="true" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${d}" stroke="#111" stroke-opacity=".35" stroke-width="${w + 1.4}"/><path d="${d}" stroke="${tone(setup.color ?? colour)}" stroke-width="${w}"/><path d="${d}" stroke="#fff" stroke-opacity=".32" stroke-width="${Math.max(.5, w * .22)}"/></g></g>`; continue; }
      const ink = rows.map(row => sewnInk(smoothRow(row), setup, tone(setup.color ?? colour), { colour2: setup.color2 && tone(setup.color2), closed: Math.hypot(row[0].x - row[row.length - 1].x, row[0].y - row[row.length - 1].y) < 3 }));
      sewn += `<g data-stitch-region="${region}">${ink.map(row => row.sewn).join('')}</g>`; loose += ink.map(row => row.loose).join('');
    }
    if (bounds) for (const line of visibleStitchLines(settings.lines, view)) {
      const ink = stitchLineMarkup(line, bounds, settings.global?.color ?? colour, fabric, threadFade);
      sewn += `<g data-stitch-region="line" data-stitch-line="${line.id}">${ink.sewn}</g>`; loose += ink.loose;
    }
    if (!sewn) return '';
    return clipConstructionStitches(`<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048" viewBox="0 0 2048 2048">${sewn}${loose}</svg>`, layers, id + '-sewn');
  }, [layers, settings, extras, bounds, view, colour, fabric, partColors, threadFade, id]);
  if (!markup) return null;
  return <div data-sewn-layer="" className="pointer-events-none absolute inset-0 [&_*]:pointer-events-none [&>svg]:h-full [&>svg]:w-full" style={{ zIndex }} aria-hidden="true" dangerouslySetInnerHTML={{ __html: markup }}/>;
}

export type StitchLineTools = { selectedId: string | null; onSelect: (id: string | null) => void; drawing: 'free' | 'points' | null; onDrawn: (points: SewnPoint[], closed: boolean) => void; onChange: (lines: StitchLine[]) => void };
type Gesture = { pointer: number; start: DOMPoint; line?: StitchLine; next?: StitchLine; point?: number; trail?: SewnPoint[] };

/** Draw stitch lines on the garment, then move them, reshape them and add or remove points. */
export function StitchLineEditor({ lines, bounds, view, tools }: { lines: StitchLine[]; bounds: WashBounds; view: 'front' | 'back'; tools: StitchLineTools }) {
  const svg = useRef<SVGSVGElement>(null), gesture = useRef<Gesture | null>(null);
  const [draft, setDraft] = useState<StitchLine | null>(null), [trail, setTrail] = useState<SewnPoint[]>([]), [cursor, setCursor] = useState<SewnPoint | null>(null), [pixel, setPixel] = useState(2.4), [pointAt, setPointAt] = useState<number | null>(null);
  const width = bounds.maxX - bounds.minX, height = bounds.maxY - bounds.minY, { drawing, selectedId } = tools;
  const shown = visibleStitchLines(lines, view), selected = drawing ? undefined : shown.find(line => line.id === selectedId), active = selected && (draft?.id === selected.id ? draft : selected);
  useLayoutEffect(() => { const scale = svg.current?.getScreenCTM()?.a; if (scale && Math.abs(1 / scale - pixel) > .05) setPixel(1 / scale); });
  useEffect(() => setDraft(null), [lines]);
  useEffect(() => { setTrail([]); setCursor(null); }, [drawing]);
  useEffect(() => setPointAt(null), [selectedId]);
  const at = (event: ReactPointerEvent) => new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
  const share = (p: SewnPoint) => ({ x: (p.x - bounds.minX) / width, y: (p.y - bounds.minY) / height });
  const replace = (next: StitchLine) => tools.onChange(lines.map(line => line.id === next.id ? next : line));
  const finish = (points: SewnPoint[], closed = false) => { setTrail([]); setCursor(null); if (points.length > 1) tools.onDrawn(points.map(share), closed); };
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if ((event.target as Element | null)?.closest?.('input,textarea,select,[contenteditable=true],[role=listbox],[role=dialog]')) return;
      if (drawing) {
        if (event.key === 'Enter') { event.preventDefault(); finish(trail); }
        if (event.key === 'Escape') { if (trail.length) setTrail([]); else tools.onDrawn([], false); }
        if (event.key === 'Backspace' && trail.length) { event.preventDefault(); setTrail(trail.slice(0, -1)); }
        return;
      }
      if (!selected) return;
      if (event.key === 'Escape') { tools.onSelect(null); return; }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        if (pointAt !== null && selected.points.length > 2) { replace({ ...selected, points: selected.points.filter((_, i) => i !== pointAt) }); setPointAt(null); }
        else { tools.onChange(lines.filter(line => line.id !== selected.id)); tools.onSelect(null); }
        return;
      }
      const step = event.shiftKey ? .03 : .005, move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
      if (!move) return;
      event.preventDefault();
      replace({ ...selected, points: selected.points.map((p, i) => pointAt === null || pointAt === i ? { x: p.x + move[0], y: p.y + move[1] } : p) });
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  });
  const hold = (event: ReactPointerEvent, next: Omit<Gesture, 'pointer' | 'start'>) => {
    if (event.button !== 0 || gesture.current) return;
    event.preventDefault(); event.stopPropagation();
    gesture.current = { pointer: event.pointerId, start: at(event), ...next };
    svg.current!.setPointerCapture(event.pointerId);
  };
  const down = (event: ReactPointerEvent) => {
    if (!drawing) return;
    const p = at(event);
    if (drawing === 'free') { hold(event, { trail: [{ x: p.x, y: p.y }] }); return; }
    event.preventDefault(); event.stopPropagation();
    const near = (q?: SewnPoint) => q && Math.hypot(q.x - p.x, q.y - p.y) < 12 * pixel;
    if (trail.length > 2 && near(trail[0])) finish(trail, true);
    else if (trail.length > 1 && near(trail[trail.length - 1])) finish(trail);
    else setTrail([...trail, { x: p.x, y: p.y }]);
  };
  const move = (event: ReactPointerEvent) => {
    const g = gesture.current, p = at(event);
    if (!g) { if (drawing === 'points' && trail.length) setCursor({ x: p.x, y: p.y }); return; }
    if (g.pointer !== event.pointerId) return;
    if (g.trail) { const last = g.trail[g.trail.length - 1]; if (Math.hypot(last.x - p.x, last.y - p.y) > 4) { g.trail.push({ x: p.x, y: p.y }); setTrail([...g.trail]); } return; }
    const dx = (p.x - g.start.x) / width, dy = (p.y - g.start.y) / height;
    g.next = { ...g.line!, points: g.line!.points.map((q, i) => g.point === undefined || g.point === i ? { x: q.x + dx, y: q.y + dy } : q) };
    setDraft(g.next);
  };
  const up = (event: ReactPointerEvent) => {
    const g = gesture.current;
    if (!g || g.pointer !== event.pointerId) return;
    gesture.current = null;
    if (svg.current?.hasPointerCapture(event.pointerId)) svg.current.releasePointerCapture(event.pointerId);
    if (g.trail) { const first = g.trail[0], last = g.trail[g.trail.length - 1], closed = g.trail.length > 12 && Math.hypot(first.x - last.x, first.y - last.y) < 16 * pixel;
      const points = simplifyLine(g.trail, 3.5); finish(Math.hypot(last.x - first.x, last.y - first.y) < 8 && !closed ? [] : closed ? simplifyLine(g.trail.slice(0, Math.ceil(g.trail.length / 2)), 3.5).concat(simplifyLine(g.trail.slice(Math.ceil(g.trail.length / 2)), 3.5).slice(0, -1)) : points, closed); return; }
    if (g.next) replace(g.next); else setDraft(null);
  };
  const path = (points: SewnPoint[], closed = false) => points.length ? 'M' + points.map(p => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L') + (closed ? 'Z' : '') : '';
  const guide = (d: string, dashed = false) => <><path d={d} fill="none" stroke="#fff" strokeOpacity=".85" strokeWidth="3.5" vectorEffect="non-scaling-stroke"/><path d={d} fill="none" stroke="#1f1f1d" strokeWidth="1.25" strokeDasharray={dashed ? '4 3' : undefined} vectorEffect="non-scaling-stroke"/></>;
  const handles = active ? linePoints(active, bounds) : [];
  return <svg ref={svg} viewBox="0 0 2048 2048" overflow="visible" data-stitch-line-editor={drawing ?? 'edit'} className={`${drawing ? 'pointer-events-auto' : 'pointer-events-none'} absolute inset-0 h-full w-full touch-none`} style={{ zIndex: 300, cursor: drawing ? 'crosshair' : undefined }}
    aria-label="Stitch lines" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
    {drawing && <rect x="-2048" y="-2048" width="6144" height="6144" fill="transparent"/>}
    {!drawing && shown.map(line => <path key={line.id} d={path(lineRow(draft?.id === line.id ? draft : line, bounds))} fill="none" stroke="transparent" strokeWidth="16" vectorEffect="non-scaling-stroke" className="pointer-events-auto" style={{ cursor: 'move' }} role="button" aria-label="Stitch line"
      onPointerDown={event => { tools.onSelect(line.id); setPointAt(null); hold(event, { line }); }}/>)}
    {draft && active && guide(path(lineRow(active, bounds)))}
    {active && handles.map((p, i) => { const next = handles[i + 1] ?? (active.closed ? handles[0] : undefined); return next && handles.length < 40 && Math.hypot(next.x - p.x, next.y - p.y) > 44 * pixel &&
      <g key={'add' + i} className="pointer-events-auto" style={{ cursor: 'copy' }} transform={`translate(${(p.x + next.x) / 2} ${(p.y + next.y) / 2})`} onPointerDown={event => { const q = { x: (active.points[i].x + (active.points[i + 1] ?? active.points[0]).x) / 2, y: (active.points[i].y + (active.points[i + 1] ?? active.points[0]).y) / 2 }, line = { ...active, points: [...active.points.slice(0, i + 1), q, ...active.points.slice(i + 1)] }; setPointAt(i + 1); setDraft(line); hold(event, { line, next: line, point: i + 1 }); }}>
        <circle r={10 * pixel} fill="transparent"/><circle r={3 * pixel} fill="#fff" stroke="#1f1f1d" strokeWidth="1" vectorEffect="non-scaling-stroke"/></g>; })}
    {active && handles.map((p, i) => <g key={i} className="pointer-events-auto" style={{ cursor: 'grab' }} transform={`translate(${p.x} ${p.y})`} onPointerDown={event => { setPointAt(i); hold(event, { line: active, point: i }); }}>
      <circle r={13 * pixel} fill="transparent"/><circle data-stitch-point={i} r={5 * pixel} fill={pointAt === i ? '#1f1f1d' : '#fff'} stroke="#1f1f1d" strokeWidth="1.25" vectorEffect="non-scaling-stroke"/></g>)}
    {drawing && trail.length > 0 && guide(path(drawing === 'free' ? trail : smoothRow([...trail, ...(cursor ? [cursor] : [])])), true)}
    {drawing === 'points' && trail.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={4.5 * pixel} fill="#fff" stroke="#1f1f1d" strokeWidth="1.25" vectorEffect="non-scaling-stroke"/>)}
  </svg>;
}
