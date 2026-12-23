import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { addZipPoint, moveZipPoint, removeZipPoint, ZIP_EDGE_SNAP } from '../../data/garmentOpenings';
import type { DetailBounds, GarmentDetail } from '../../data/garmentDetails';
import { MAX_ZIP_POINTS, zipPathPoints, zipRoute } from '../../lib/zipCurve';
import './shell/zip-panel.css';

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** Points on the garment for shaping a zip: drag any of them anywhere, and drag a small one to add another. */
export function ZipPathHandles({ detail, bounds, onChange, onDraftChange }: {
  detail: GarmentDetail; bounds: DetailBounds; onChange: (detail: GarmentDetail) => void; onDraftChange?: (detail: GarmentDetail | null) => void;
}) {
  const root = useRef<SVGSVGElement>(null);
  // Garment units per screen pixel, so the points stay the same size at every zoom.
  const [px, setPx] = useState(2.4);
  const [active, setActive] = useState<number | null>(null);
  const gesture = useRef<{ id: number; origin: GarmentDetail; index: number; from: DOMPoint; at: { x: number; y: number }; press: { x: number; y: number }; inverse: DOMMatrix; draft?: GarmentDetail } | null>(null);
  const frame = useRef(0);
  const pressed = useRef<{ index: number; time: number } | null>(null);
  useLayoutEffect(() => {
    const scale = root.current?.getScreenCTM()?.a;
    if (scale && Math.abs(1 / scale - px) > .02) setPx(1 / scale);
  });
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const opening = detail.opening!;
  const route = zipRoute(opening), points = zipPathPoints(opening), last = points.length - 1;

  const drag = (event: { clientX: number; clientY: number; altKey: boolean }) => {
    const current = gesture.current;
    if (!current) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(current.inverse);
    current.draft = moveZipPoint(current.origin, bounds, current.index, {
      x: current.at.x + point.x - current.from.x, y: current.at.y + point.y - current.from.y }, event.altKey ? 0 : ZIP_EDGE_SNAP);
    onDraftChange?.(current.draft);
  };
  const cancel = () => { cancelAnimationFrame(frame.current); if (gesture.current) { gesture.current = null; onDraftChange?.(null); } };
  const start = (event: PointerEvent, origin: GarmentDetail, index: number) => {
    if (event.button !== 0) return;
    event.preventDefault(); event.stopPropagation();
    const inverse = root.current?.getScreenCTM()?.inverse();
    if (!inverse) return;
    // The drag is captured by the canvas, so a double press is counted here instead of by a double-click event.
    const again = origin === detail && pressed.current?.index === index && event.timeStamp - pressed.current.time < 400;
    pressed.current = origin === detail ? { index, time: event.timeStamp } : null;
    if (again && index > 0 && index < last && points.length > 3) { pressed.current = null; remove(index); return; }
    const at = zipPathPoints(origin.opening!)[index];
    gesture.current = { id: event.pointerId, origin, index, at: { x: at.x, y: at.y }, press: { x: event.clientX, y: event.clientY }, inverse, from: new DOMPoint(event.clientX, event.clientY).matrixTransform(inverse), draft: origin === detail ? undefined : origin };
    setActive(index);
    // The canvas holds the drag, because a new point replaces the small one that was pressed.
    root.current!.setPointerCapture(event.pointerId);
    root.current!.querySelector<SVGElement>(`[data-zip-point="${index}"]`)?.focus({ preventScroll: true });
    if (origin !== detail) onDraftChange?.(origin);
  };
  const remove = (index: number) => { setActive(null); onChange(removeZipPoint(detail, bounds, index)); };
  const keys = (event: KeyboardEvent, index: number) => {
    if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); event.stopPropagation(); if (index > 0 && index < last) remove(index); return; }
    const arrow = ARROWS[event.key];
    if (!arrow) return;
    event.preventDefault(); event.stopPropagation();
    const step = event.shiftKey ? 20 : 4;
    onChange(moveZipPoint(detail, bounds, index, { x: points[index].x + arrow[0] * step, y: points[index].y + arrow[1] * step }, 0));
  };
  const line = route.points.map((point, i) => `${i ? 'L' : 'M'}${point.x},${point.y}`).join('');
  const chosen = active !== null && active > 0 && active < last && points.length > 3 ? points[active] : undefined;
  return <svg ref={root} viewBox="0 0 2048 2048" className="zip-path pointer-events-none absolute inset-0 h-full w-full overflow-visible" style={{ zIndex: 245 }} data-zip-path="" data-opening-id={detail.id}
    onClick={event => event.stopPropagation()}
    onPointerMove={event => {
      if (gesture.current?.id !== event.pointerId) return;
      const { clientX, clientY, altKey } = event;
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => drag({ clientX, clientY, altKey }));
    }}
    onPointerUp={event => {
      const current = gesture.current;
      if (current?.id !== event.pointerId) return;
      cancelAnimationFrame(frame.current);
      if (Math.hypot(event.clientX - current.press.x, event.clientY - current.press.y) > 2) drag(event);
      if (current.draft) onChange(current.draft);
      gesture.current = null;
      onDraftChange?.(null);
    }} onPointerCancel={cancel} onLostPointerCapture={cancel}>
    <path d={line} className="zip-path-halo" />
    <path d={line} className="zip-path-line" />
    {points.length < MAX_ZIP_POINTS && points.slice(0, -1).map((point, index) => {
      const stretch = zipRoute({ start: point, end: points[index + 1], curve: opening.curve?.length ? [point, points[index + 1]] : undefined });
      if (stretch.length < 34 * px) return null;
      const middle = stretch.at(stretch.length / 2);
      return <g key={`add-${index}`} className="zip-path-add" role="button" tabIndex={0} aria-label={`Add a point to ${detail.name}`}
        onPointerDown={event => start(event, addZipPoint(detail, bounds, index), index + 1)}
        onKeyDown={event => { if (event.key !== 'Enter' && event.key !== ' ') return; event.preventDefault(); event.stopPropagation(); setActive(index + 1); onChange(addZipPoint(detail, bounds, index)); }}>
        <circle cx={middle.x} cy={middle.y} r={11 * px} fill="transparent" />
        <circle cx={middle.x} cy={middle.y} r={3 * px} className="zip-path-small" />
      </g>;
    })}
    {points.map((point, index) => {
      const end = index === 0 || index === last;
      // The first point's grab area sits past the edge, clear of the zip pull.
      const grab = index === 0 ? route.at(-6 * px) : point;
      return <g key={index} data-zip-point={index} className="zip-path-point" data-active={active === index || undefined} role="button" tabIndex={0}
        aria-label={index === 0 ? `Drag ${detail.name} opening start` : index === last ? `Drag ${detail.name} opening end` : `Move ${detail.name} point ${index}`}
        onPointerDown={event => start(event, detail, index)} onFocus={() => setActive(index)} onKeyDown={event => keys(event, index)}>
        <circle cx={grab.x} cy={grab.y} r={13 * px} fill="transparent" />
        <circle cx={point.x} cy={point.y} r={(end ? 6 : 5) * px} className="zip-path-dot" />
      </g>;
    })}
    {chosen && <g className="zip-path-remove" role="button" tabIndex={0} aria-label={`Remove point ${active}`} transform={`translate(${chosen.x + 22 * px} ${chosen.y - 18 * px}) scale(${px})`}
      onPointerDown={event => { event.preventDefault(); event.stopPropagation(); }} onClick={event => { event.stopPropagation(); remove(active!); }}
      onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); remove(active!); } }}>
      <circle r="12" fill="transparent" /><circle r="8" className="zip-path-remove-dot" /><path d="M-2.7-2.7 2.7 2.7M2.7-2.7-2.7 2.7" />
    </g>}
  </svg>;
}
