import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { SurfaceArtwork } from '../../../lib/artworkSurface';
import { areaDividers, moveDivider, surfaceAreas, type AreaDivider } from '../../../lib/surfaceAreas';
import './surface-studio.css';

const trim = (value: number) => String(Number(value.toFixed(1)));
/** Edges between colours can be dragged on the item itself. */
export function SurfaceAreaOverlay({ value, selectedId, onChange }: { value: SurfaceArtwork; selectedId?: string | null; onChange: (value: SurfaceArtwork, done: boolean) => void }) {
  const host = useRef<SVGSVGElement>(null), [perMm, setPerMm] = useState(10), [active, setActive] = useState<number | null>(null), drag = useRef<{ pointer: number; divider: AreaDivider; value: SurfaceArtwork; next?: SurfaceArtwork } | null>(null);
  const { width, height } = value.surface, selected = surfaceAreas(value).some(area => area.id === selectedId);
  useEffect(() => {
    let frame = 0, last = 0;
    const measure = () => { const box = host.current?.getBoundingClientRect(); if (box?.width && Math.abs(box.width / width - last) > .01) { last = box.width / width; setPerMm(last); } frame = requestAnimationFrame(measure); };
    frame = requestAnimationFrame(measure); return () => cancelAnimationFrame(frame);
  }, [width]);
  const px = (size: number) => size / Math.max(.01, perMm), shown = selectedId === null || selectedId === undefined || selected ? areaDividers(value) : [];
  const point = (event: PointerEvent, divider: AreaDivider) => { const box = host.current!.getBoundingClientRect(); return divider.axis === 'x' ? (event.clientX - box.left) / box.width * width : (event.clientY - box.top) / box.height * height; };
  // Halves, thirds and quarters pull gently; Shift lets go of them.
  const snap = (at: number, limit: number, free: boolean) => free ? at : [1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4].map(part => part * limit).find(target => Math.abs(target - at) < px(6)) ?? Math.round(at * 2) / 2;
  const move = (event: PointerEvent) => { const current = drag.current; if (!current || current.pointer !== event.pointerId) return; const limit = current.divider.axis === 'x' ? width : height; current.next = moveDivider(current.value, current.divider, snap(point(event, current.divider), limit, event.shiftKey)); onChange(current.next, false); };
  const end = (event: PointerEvent) => { const current = drag.current; if (!current || current.pointer !== event.pointerId) return; drag.current = null; setActive(null); if (current.next) onChange(current.next, true); };
  const nudge = (event: KeyboardEvent, divider: AreaDivider) => { const back = divider.axis === 'x' ? 'ArrowLeft' : 'ArrowUp', on = divider.axis === 'x' ? 'ArrowRight' : 'ArrowDown'; if (event.key !== back && event.key !== on) return; event.preventDefault(); event.stopPropagation(); onChange(moveDivider(value, divider, divider.at + (event.key === on ? 1 : -1) * (event.shiftKey ? 5 : .5)), true); };
  return <svg ref={host} data-area-handles className="surface-area-handles" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
      {shown.map((divider, index) => {
        const across = divider.axis === 'x', middle = (divider.from + divider.to) / 2, size = px(26), thin = px(5), x = across ? divider.at : middle, y = across ? middle : divider.at, current = active === index;
        return <g key={index} data-area-divider={divider.axis} role="separator" tabIndex={0} aria-orientation={across ? 'vertical' : 'horizontal'} aria-label="Move this colour edge" aria-valuenow={Number(trim(divider.at))} aria-valuemin={0} aria-valuemax={across ? width : height} style={{ cursor: across ? 'ew-resize' : 'ns-resize' }} data-active={current || undefined}
          onPointerDown={event => { if (event.button) return; event.preventDefault(); event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId); drag.current = { pointer: event.pointerId, divider, value }; setActive(index); }} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onKeyDown={event => nudge(event, divider)}>
          <rect className="surface-area-hit" x={across ? divider.at - px(6) : divider.from} y={across ? divider.from : divider.at - px(6)} width={across ? px(12) : divider.to - divider.from} height={across ? divider.to - divider.from : px(12)} fill="transparent" />
          <path d={across ? `M${divider.at} ${divider.from}V${divider.to}` : `M${divider.from} ${divider.at}H${divider.to}`} className="surface-area-line" strokeWidth={px(1.2)} />
          <rect className="surface-area-grip" x={x - (across ? thin : size) / 2} y={y - (across ? size : thin) / 2} width={across ? thin : size} height={across ? size : thin} rx={thin / 2} strokeWidth={px(1)} />
          {current && <g className="surface-area-size" transform={`translate(${across ? x + px(14) : x} ${across ? y : y - px(20)})`}><rect x={across ? 0 : -px(44)} y={-px(11)} width={px(88)} height={px(22)} rx={px(6)} /><text x={across ? px(44) : 0} y={px(4)} fontSize={px(11)} textAnchor="middle">{trim(divider.at)} · {trim((across ? width : height) - divider.at)} mm</text></g>}
        </g>;
      })}
    </svg>;
}
