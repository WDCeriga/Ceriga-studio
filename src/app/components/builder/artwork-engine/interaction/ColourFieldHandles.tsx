import { useRef } from 'react';
import type { DesignElement } from '../../PrintStudioEditor';
import { setFieldPoint, useFieldPoint } from '../state/fieldPointSelection';
import { activeMesh } from '../geometry/colourField';
import { moveMeshPoint } from '../geometry/colourMesh';
import { MeshLines } from '../inspector/MeshColours';
import { quadMap } from '../../../../lib/designGeometry';
import './colour-field-handles.css';

/** Drag a colour directly on the artwork. Lives in garment coordinates, sized to the object. */
export function ColourFieldHandles({ element, inverseScale, onChange }: { element: DesignElement; inverseScale: number; onChange: (patch: Partial<DesignElement>, transient: boolean) => void }) {
  const active = useFieldPoint(), host = useRef<HTMLDivElement>(null), field = element.colourField;
  if (!field) return null;
  const mesh = activeMesh(field), points = mesh ? mesh.points.map((item, i) => ({ ...item, id: `mesh-${i}` })) : field.points;
  // Dots sit where the colours are seen, also on turned, distorted and flipped artwork.
  const seen = quadMap(element.perspective), flip = (p: { x: number; y: number }) => ({ x: element.flipHorizontal ? 1 - p.x : p.x, y: element.flipVertical ? 1 - p.y : p.y });
  const place = (p: { x: number; y: number }) => { const q = seen.project(flip({ x: p.x / 100, y: p.y / 100 })); return { x: q.x * 100, y: q.y * 100 }; };
  // Border dots of a mesh sit a little inside, so the resize handles stay free.
  const tuck = (value: number) => mesh ? value <= 0 ? 13 * inverseScale : value >= 100 ? -13 * inverseScale : 0 : 0;
  const start = (event: React.PointerEvent, id: string) => {
    event.preventDefault(); event.stopPropagation(); setFieldPoint(id);
    const zone = host.current?.offsetParent as HTMLElement | null, ratio = zone ? zone.getBoundingClientRect().width / Math.max(1, zone.offsetWidth) : 1;
    const origin = points.find(item => item.id === id)!, startX = event.clientX, startY = event.clientY, from = place(origin), a = -element.rotation * Math.PI / 180;
    let latest = field, frame = 0, moved = false;
    const write = (transient: boolean) => onChange({ colourField: latest }, transient);
    const move = (e: PointerEvent) => {
      const gx = (e.clientX - startX) / ratio, gy = (e.clientY - startY) / ratio, lx = gx * Math.cos(a) - gy * Math.sin(a), ly = gx * Math.sin(a) + gy * Math.cos(a);
      const to = flip(seen.inverse({ x: from.x / 100 + lx / Math.max(1, element.width), y: from.y / 100 + ly / Math.max(1, element.height) }));
      const x = Math.max(-20, Math.min(120, to.x * 100)), y = Math.max(-20, Math.min(120, to.y * 100));
      latest = mesh ? { ...field, mesh: moveMeshPoint(mesh, points.indexOf(origin), x, y) } : { ...field, points: field.points.map(item => item.id === id ? { ...item, x, y } : item) }; moved = true;
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; write(true); });
    };
    const up = () => { if (frame) cancelAnimationFrame(frame); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); if (moved) write(false); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  };
  return <div ref={host} data-editor-chrome className="cx-field-handles" style={{ left: element.x, top: element.y, width: element.width, height: element.height, transform: `translate(-50%,-50%) rotate(${element.rotation}deg)` }}>
    {mesh && <MeshLines mesh={mesh} place={place} />}
    {points.map((item, index) => { const at = place(item), side = flip({ x: item.x / 100, y: item.y / 100 }); return <button key={item.id} type="button" aria-label={`Colour point ${index + 1}`} aria-pressed={active === item.id} style={{ left: `${at.x}%`, top: `${at.y}%`, background: item.colour, transform: `translate(calc(-50% + ${tuck(side.x * 100)}px),calc(-50% + ${tuck(side.y * 100)}px)) scale(${inverseScale})` }} onPointerDown={event => start(event, item.id)} />; })}
  </div>;
}
