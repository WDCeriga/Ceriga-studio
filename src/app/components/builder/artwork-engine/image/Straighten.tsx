import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { DesignElement } from '../../PrintStudioEditor';
import { friendlyError } from '../../../../lib/friendlyError';
import { picturePoint } from './picturePoint';
import './area-select.css';
import './turn-into.css';

type Corner = { x: number; y: number };
const chrome = { 'data-editor-chrome': true, 'data-area-editor': true };
const NAMES = ['Top left', 'Top right', 'Bottom right', 'Bottom left'];
const line = (corners: Corner[]) => corners.map((p, i) => `${i ? 'L' : 'M'}${p.x * 100} ${p.y * 100}`).join('') + 'Z';
/** Four corners that still make a page: every turn goes the same way. */
export const cornersFit = (p: Corner[]) => p.every((a, i) => { const b = p[(i + 1) % 4], c = p[(i + 2) % 4]; return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) > .004; });

/** Drag the corners onto the page in a photo taken at an angle. */
export function StraightenOverlay({ element, corners, scale, onChange }: { element: DesignElement; corners: Corner[]; scale: number; onChange: (corners: Corner[]) => void }) {
  const box = useRef<HTMLDivElement>(null), size = 44 / scale;
  const move = (index: number, to: Corner) => { const next = corners.map((p, i) => i === index ? { x: Math.max(0, Math.min(1, to.x)), y: Math.max(0, Math.min(1, to.y)) } : p); if (cornersFit(next)) onChange(next); };
  return <div {...chrome} ref={box} className="cx-corners" style={{ '--cx-px': `${1 / scale}px` } as React.CSSProperties} onPointerDown={event => event.stopPropagation()}>
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path className="veil" fillRule="evenodd" d={`M0 0H100V100H0Z${line(corners)}`} /><path className="line" d={line(corners)} /></svg>
    {corners.map((p, i) => <button key={i} type="button" aria-label={`${NAMES[i]} corner of the page`} style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, width: size, height: size }}
      onPointerDown={event => { event.preventDefault(); event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId); }}
      onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) move(i, picturePoint(box.current!, element, event)); }}
      onKeyDown={event => { const step = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[event.key]; if (!step) return; event.preventDefault(); event.stopPropagation(); const by = event.shiftKey ? .02 : .004; move(i, { x: p.x + step[0] * by, y: p.y + step[1] * by }); }} />)}
  </div>;
}

export function StraightenBar({ onApply, onClose }: { onApply: () => Promise<void>; onClose: () => void }) {
  const [busy, setBusy] = useState(false), live = useRef(true), closing = useRef(onClose); closing.current = onClose;
  useEffect(() => { live.current = true; const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closing.current(); } }; window.addEventListener('keydown', key, true); return () => { live.current = false; window.removeEventListener('keydown', key, true); }; }, []);
  const apply = async () => { setBusy(true); try { await onApply(); } catch (error) { toast.error(friendlyError(error, 'This picture could not be straightened. Try again.')); } finally { if (live.current) setBusy(false); } };
  return <div {...chrome} role="group" aria-label="Straighten" className="cx-crop-bar cx-area-bar" onPointerDown={event => event.stopPropagation()}><div className="cx-area-bar__row"><span className="cx-area-bar__hint">Drag each dot to a corner of the page</span><button type="button" disabled={busy} onClick={onClose}>Cancel</button><button type="button" className="is-apply" disabled={busy} onClick={() => void apply()}>{busy ? 'Straightening…' : 'Straighten'}</button></div></div>;
}
