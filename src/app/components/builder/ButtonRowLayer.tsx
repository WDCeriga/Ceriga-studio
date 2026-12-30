import { useMemo, useRef, useState, type PointerEvent } from 'react';
import type { DetailBounds, GarmentDetail } from '../../data/garmentDetails';
import { drawButtonRow, buttonStops, isBare, isFullRow, moveButtons, setFirstButton, rowLength, setRowLength, toggleButton } from '../../data/buttonRow';
import { normalizeTechnicalSvg, useTechnicalDrawing, useTshirtPreviewInk } from '../../lib/technicalDrawing';
import './button-row.css';

/** The placket, its buttons and the places to press them. The cut in the fabric is made by the opening itself. */
export function ButtonRowLayer({ detail, bounds, fabric, neckband, selected, editable, onSelect, onChange, onDraft }: {
  detail: GarmentDetail; bounds: DetailBounds; fabric: string; neckband?: string; selected: boolean;
  /** Off while another part of the garment is being worked on: the buttons still open, but the row cannot be picked or resized. */
  editable: boolean;
  onSelect?: (id: string) => void; onChange?: (detail: GarmentDetail) => void; onDraft?: (detail: GarmentDetail | null) => void;
}) {
  const technical = useTechnicalDrawing(), previewInk = useTshirtPreviewInk();
  const root = useRef<SVGSVGElement>(null), pull = useRef<{ id: number; y: number; origin: GarmentDetail; next?: GarmentDetail } | null>(null);
  const lift = useRef<{ id: number; y: number; origin: GarmentDetail; next?: GarmentDetail } | null>(null), lifted = useRef(false);
  const [near, setNear] = useState<number | null>(null);
  const drawn = useMemo(() => drawButtonRow(detail, bounds, fabric, neckband), [detail, bounds.openingGeometry, bounds.minX, bounds.maxY, fabric, neckband]);
  const art = useMemo(() => { const raw = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048">${drawn.art}</svg>`;
    return technical ? normalizeTechnicalSvg(raw, 1, 'outline', false, previewInk) : raw; }, [drawn.art, technical, previewInk]);
  const toggle = (index: number) => { if (onChange) moveButtons(detail, toggleButton(detail.buttonRow!.undone, index), onDraft, onChange); };
  const local = (event: PointerEvent) => new DOMPoint(event.clientX, event.clientY).matrixTransform(root.current!.getScreenCTM()!.inverse());
  const bare = isBare(detail), { start, end, width } = detail.opening!, grip = !isFullRow(detail) && selected && editable && onChange;
  const drag = (event: PointerEvent) => {
    const active = pull.current;
    if (active?.id !== event.pointerId) return;
    active.next = setRowLength(active.origin, bounds, rowLength(active.origin) + local(event).y - active.y);
    onDraft?.(active.next);
  };
  const release = () => { pull.current = null; onDraft?.(null); };
  return <div className="button-row" data-detail-id={detail.id} data-detail-variant={detail.variant} data-button-row={detail.buttonRow!.placket}>
    <div className="button-row-art" dangerouslySetInnerHTML={{ __html: art }} />
    {onChange && <svg ref={root} viewBox="0 0 2048 2048">
      {editable && <path className="button-row-body" d={drawn.outline} data-selected={selected || undefined} onPointerDown={event => event.stopPropagation()}
        onClick={event => { event.stopPropagation(); onSelect?.(detail.id); }} />}
      {drawn.spots.map(spot => <g key={spot.index} className="button-row-spot" role="button" tabIndex={0} aria-pressed={spot.done}
        aria-label={bare ? spot.done ? 'Open the neck' : 'Close the neck' : `${spot.done ? 'Undo' : 'Do up'} button ${spot.index + 1}`} data-near={near === spot.index || undefined}
        onPointerEnter={() => setNear(spot.index)} onPointerLeave={() => setNear(null)}
        data-moves={spot.index === 0 && !bare && editable || undefined}
        onPointerDown={event => { if (event.button !== 0) return; event.stopPropagation(); lifted.current = false;
          if (spot.index || bare || !editable || !onChange) return;
          lift.current = { id: event.pointerId, y: local(event).y, origin: detail }; event.currentTarget.setPointerCapture(event.pointerId); }}
        onPointerMove={event => { const held = lift.current; if (held?.id !== event.pointerId) return;
          const moved = local(event).y - held.y; if (!held.next && Math.abs(moved) < 10) return;
          held.next = setFirstButton(held.origin, buttonStops(held.origin)[0] + moved); onDraft?.(held.next); }}
        onPointerUp={event => { const held = lift.current; if (held?.id !== event.pointerId) return; lift.current = null;
          if (held.next) { lifted.current = true; onChange?.(held.next); onDraft?.(null); } }}
        onPointerCancel={() => { if (lift.current?.next) onDraft?.(null); lift.current = null; }}
        onClick={event => { event.stopPropagation(); if (lifted.current) { lifted.current = false; return; } if (editable) onSelect?.(detail.id); toggle(spot.index); }}
        onKeyDown={event => { if (event.key !== 'Enter' && event.key !== ' ') return; event.preventDefault(); event.stopPropagation(); toggle(spot.index); }}>
        {!spot.done && <circle className="button-row-press" cx={spot.hole.x} cy={spot.hole.y} r={Math.max(24, drawn.radius * 1.3)} />}
        <circle className="button-row-press" cx={spot.x} cy={spot.y} r={Math.max(24, drawn.radius * 1.3)} />
        <circle className="button-row-ring" cx={spot.x} cy={spot.y} r={drawn.radius + 6} />
      </g>)}
      {grip && <g className="button-row-grip" role="slider" tabIndex={0} aria-label="Placket length" aria-orientation="vertical" aria-valuenow={Math.round(rowLength(detail))}
        onPointerDown={event => { if (event.button !== 0) return; event.preventDefault(); event.stopPropagation(); pull.current = { id: event.pointerId, y: local(event).y, origin: detail }; event.currentTarget.setPointerCapture(event.pointerId); }}
        onPointerMove={drag} onPointerUp={event => { if (pull.current?.id !== event.pointerId) return; const next = pull.current.next; if (next) onChange(next); release(); }}
        onPointerCancel={release} onClick={event => event.stopPropagation()}
        onKeyDown={event => { const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0; if (!step) return; event.preventDefault(); event.stopPropagation(); onChange(setRowLength(detail, bounds, rowLength(detail) + step * (event.shiftKey ? 24 : 6))); }}>
        <rect x={(start.x + end.x) / 2 - width} y={end.y} width={width * 2} height="70" fill="transparent" />
        <rect className="button-row-handle" x={(start.x + end.x) / 2 - 26} y={end.y + 34} width="52" height="13" rx="6.5" />
      </g>}
    </svg>}
  </div>;
}
