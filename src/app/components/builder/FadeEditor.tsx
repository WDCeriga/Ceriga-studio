import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { WashBounds } from '../../data/garmentWash';
import type { GarmentView } from '../../data/garmentView';
import { FADE_LOOKS, fadeTransform, type GarmentFade } from '../../data/garmentFades';

type Grip = 'move' | 'turn' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
const GRIPS: [Grip, number, number][] = [['nw', -1, -1], ['n', 0, -1], ['ne', 1, -1], ['e', 1, 0], ['se', 1, 1], ['s', 0, 1], ['sw', -1, 1], ['w', -1, 0]];

/** Drag, resize and turn placed fades on the garment. The fade itself moves live; it is saved on release. */
export function FadeEditor({ fades, bounds, view, selectedId, onSelect, onChange }: {
  fades: GarmentFade[]; bounds: WashBounds; view: GarmentView; selectedId: string | null;
  onSelect: (id: string | null) => void; onChange: (fades: GarmentFade[]) => void;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const [draft, setDraft] = useState<GarmentFade | null>(null), [pixel, setPixel] = useState(2.4);
  const gesture = useRef<{ grip: Grip; start: DOMPoint; fade: GarmentFade; next: GarmentFade; pointer: number } | null>(null);
  const width = bounds.maxX - bounds.minX, height = bounds.maxY - bounds.minY;
  const shown = fades.filter(fade => !fade.hidden && (fade.view === view || fade.view === 'both'));
  const selected = shown.find(fade => fade.id === selectedId), box = selected && (draft?.id === selected.id ? draft : selected);
  // Handles keep their size on screen at every zoom.
  useLayoutEffect(() => { const scale = svg.current?.getScreenCTM()?.a; if (scale && Math.abs(1 / scale - pixel) > .05) setPixel(1 / scale); });
  useEffect(() => setDraft(null), [fades]);
  useEffect(() => {
    if (!selected) return;
    const press = (event: KeyboardEvent) => {
      if ((event.target as Element | null)?.closest?.('input,textarea,select,[contenteditable=true],[role=listbox],[role=dialog]')) return;
      if (event.key === 'Escape') { onSelect(null); return; }
      if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); onChange(fades.filter(fade => fade.id !== selected.id)); onSelect(null); return; }
      const step = event.shiftKey ? .05 : .01, move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
      if (!move) return;
      event.preventDefault();
      onChange(fades.map(fade => fade.id === selected.id ? { ...fade, x: fade.x + move[0], y: fade.y + move[1] } : fade));
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  });

  const point = (event: ReactPointerEvent) => new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
  const begin = (event: ReactPointerEvent, fade: GarmentFade, grip: Grip) => {
    if (event.button !== 0 || gesture.current) return;
    event.preventDefault(); event.stopPropagation();
    onSelect(fade.id);
    gesture.current = { grip, start: point(event), fade, next: fade, pointer: event.pointerId };
    svg.current!.setPointerCapture(event.pointerId);
  };
  const live = (fade: GarmentFade, original: GarmentFade) => {
    svg.current?.parentElement?.querySelectorAll<SVGGElement>(`[data-fade-shape="${fade.id}"]`).forEach(shape => {
      const flip = shape.dataset.fadeMirror === 'true';
      shape.setAttribute('transform', fadeTransform(flip ? { ...fade, x: 1 - fade.x, rotation: -fade.rotation } : fade, bounds, original.width * width, original.height * height, flip));
    });
  };
  const move = (event: ReactPointerEvent) => {
    const active = gesture.current;
    if (!active || active.pointer !== event.pointerId) return;
    const at = point(event), { fade, grip, start } = active, next = { ...fade };
    if (grip === 'move') {
      next.x = Math.max(-.4, Math.min(1.4, fade.x + (at.x - start.x) / width)); next.y = Math.max(-.4, Math.min(1.4, fade.y + (at.y - start.y) / height));
      if (Math.abs(next.x - .5) < .012) next.x = .5;
    } else if (grip === 'turn') {
      const cx = bounds.minX + fade.x * width, cy = bounds.minY + fade.y * height;
      let turn = fade.rotation + (Math.atan2(at.y - cy, at.x - cx) - Math.atan2(start.y - cy, start.x - cx)) * 180 / Math.PI;
      turn = ((turn + 540) % 360) - 180;
      next.rotation = Math.abs(turn - Math.round(turn / 45) * 45) < 4 ? Math.round(turn / 45) * 45 : Math.round(turn);
    } else {
      // Work along the box's own axes; the opposite side stays where it is.
      const angle = fade.rotation * Math.PI / 180, dx = at.x - start.x, dy = at.y - start.y;
      const along = dx * Math.cos(angle) + dy * Math.sin(angle), across = -dx * Math.sin(angle) + dy * Math.cos(angle);
      const [, gx, gy] = GRIPS.find(([id]) => id === grip)!;
      const newWidth = Math.max(.04 * width, fade.width * width + along * gx), newHeight = Math.max(.04 * height, fade.height * height + across * gy);
      const sx = (newWidth - fade.width * width) / 2 * gx, sy = (newHeight - fade.height * height) / 2 * gy;
      next.width = newWidth / width; next.height = newHeight / height;
      next.x = fade.x + (sx * Math.cos(angle) - sy * Math.sin(angle)) / width; next.y = fade.y + (sx * Math.sin(angle) + sy * Math.cos(angle)) / height;
    }
    active.next = next;
    live(next, fade); setDraft(next);
  };
  const end = (event: ReactPointerEvent, cancel = false) => {
    const active = gesture.current;
    if (!active || active.pointer !== event.pointerId) return;
    gesture.current = null;
    if (svg.current?.hasPointerCapture(event.pointerId)) svg.current.releasePointerCapture(event.pointerId);
    if (cancel || active.next === active.fade) { live(active.fade, active.fade); setDraft(null); return; }
    onChange(fades.map(fade => fade.id === active.fade.id ? active.next : fade));
  };
  const at = (fade: GarmentFade) => `translate(${bounds.minX + fade.x * width} ${bounds.minY + fade.y * height}) rotate(${fade.rotation})`;
  // Big fades sit under small ones, so a small one is always reachable.
  const order = [...shown].sort((a, b) => b.width * b.height - a.width * a.height);
  const halfWidth = box ? box.width * width / 2 : 0, halfHeight = box ? box.height * height / 2 : 0;
  return <svg ref={svg} viewBox="0 0 2048 2048" overflow="visible" data-fade-editor="" className="pointer-events-none absolute inset-0 h-full w-full touch-none" style={{ zIndex: 300 }} aria-label={`Fades on the ${view}`}
    onPointerMove={move} onPointerUp={event => end(event)} onPointerCancel={event => end(event, true)}>
    {order.map(fade => <rect key={fade.id} data-fade-hit={fade.id} transform={at(fade)} x={-fade.width * width / 2} y={-fade.height * height / 2} width={fade.width * width} height={fade.height * height}
      fill="transparent" className="pointer-events-auto" style={{ cursor: 'move' }} role="button" aria-label={FADE_LOOKS[fade.look].name} onPointerDown={event => begin(event, fade, 'move')}/>)}
    {box && <g transform={at(box)}>
      <rect x={-halfWidth} y={-halfHeight} width={halfWidth * 2} height={halfHeight * 2} fill="none" stroke="#fff" strokeWidth={3} vectorEffect="non-scaling-stroke" strokeOpacity=".9"/>
      <rect x={-halfWidth} y={-halfHeight} width={halfWidth * 2} height={halfHeight * 2} fill="none" stroke="#1f1f1d" strokeWidth={1.25} vectorEffect="non-scaling-stroke"/>
      <line x1="0" x2="0" y1={-halfHeight} y2={-halfHeight - 24 * pixel} stroke="#1f1f1d" strokeWidth={1.25} vectorEffect="non-scaling-stroke"/>
      <g className="pointer-events-auto" style={{ cursor: 'grab' }} onPointerDown={event => begin(event, selected!, 'turn')}><circle cy={-halfHeight - 24 * pixel} r={16 * pixel} fill="transparent"/><circle data-fade-grip="turn" cy={-halfHeight - 24 * pixel} r={6 * pixel} fill="#fff" stroke="#1f1f1d" strokeWidth={1.25} vectorEffect="non-scaling-stroke"/></g>
      {GRIPS.map(([grip, x, y]) => <g key={grip} transform={`translate(${x * halfWidth} ${y * halfHeight})`} className="pointer-events-auto" style={{ cursor: grip.length === 2 ? grip === 'nw' || grip === 'se' ? 'nwse-resize' : 'nesw-resize' : grip === 'n' || grip === 's' ? 'ns-resize' : 'ew-resize' }} onPointerDown={event => begin(event, selected!, grip)}>
        <circle r={14 * pixel} fill="transparent"/><rect data-fade-grip={grip} x={-4.5 * pixel} y={-4.5 * pixel} width={9 * pixel} height={9 * pixel} rx={2 * pixel} fill="#fff" stroke="#1f1f1d" strokeWidth={1.25} vectorEffect="non-scaling-stroke"/></g>)}
    </g>}
  </svg>;
}
