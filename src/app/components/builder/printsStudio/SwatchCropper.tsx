import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { cropSwatch, makeSeamless } from '../../../lib/patternSwatch';
import type { CustomPatternSource } from '../../../lib/patternEditing';
import { StudioRange } from '../shell/StudioControls';
import { friendlyError } from '../../../lib/friendlyError';

type Box = { x: number; y: number; size: number };

/**
 * Zoom into part of a motif (a patch of cheetah spots, a corner of a floral) and use only that square
 * as the repeat tile. Drag the square to move it, its corner to resize it, or use Zoom.
 */
export function SwatchCropper({ motif, onDone, onCancel }: { motif: CustomPatternSource; onDone: (swatch: CustomPatternSource) => void; onCancel: () => void }) {
  const short = Math.min(motif.width, motif.height);
  const [box, setBox] = useState<Box>(() => { const size = Math.round(short * 0.5); return { x: Math.round((motif.width - size) / 2), y: Math.round((motif.height - size) / 2), size }; });
  const [seamless, setSeamless] = useState(true);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const stage = useRef<HTMLDivElement>(null), drag = useRef<null | { mode: 'move' | 'size'; x: number; y: number; start: Box }>(null);
  const live = useRef(true); useEffect(() => () => { live.current = false; }, []);
  const clamp = (next: Box): Box => { const size = Math.max(Math.round(short * 0.06), Math.min(short, next.size)); return { size, x: Math.max(0, Math.min(motif.width - size, next.x)), y: Math.max(0, Math.min(motif.height - size, next.y)) }; };
  const scale = () => (stage.current?.getBoundingClientRect().width ?? motif.width) / motif.width;
  const down = (mode: 'move' | 'size') => (event: PointerEvent) => { event.preventDefault(); event.stopPropagation(); (event.currentTarget as Element).setPointerCapture(event.pointerId); drag.current = { mode, x: event.clientX, y: event.clientY, start: box }; };
  const move = (event: PointerEvent) => {
    const d = drag.current; if (!d) return;
    const k = scale(), dx = (event.clientX - d.x) / k, dy = (event.clientY - d.y) / k;
    setBox(d.mode === 'move' ? clamp({ ...d.start, x: d.start.x + dx, y: d.start.y + dy }) : clamp({ ...d.start, size: d.start.size + Math.max(dx, dy) }));
  };
  const up = () => { drag.current = null; };
  // Zoom keeps the square's centre where it is.
  const zoom = (percent: number) => setBox(current => { const size = short * (100 - percent) / 100, cx = current.x + current.size / 2, cy = current.y + current.size / 2; return clamp({ x: cx - size / 2, y: cy - size / 2, size }); });
  const zoomValue = Math.round(100 - box.size / short * 100);
  const use = async () => {
    setBusy(true); setError('');
    try {
      const cropped = await cropSwatch(motif.src, box), src = seamless ? await makeSeamless(cropped) : cropped;
      const size = await new Promise<number>(resolve => { const image = new Image(); image.onload = () => resolve(image.naturalWidth); image.onerror = () => resolve(768); image.src = src; });
      if (live.current) onDone({ src, name: `${motif.name.replace(/\.[^.]+$/, '')} swatch`, width: size, height: size });
    } catch (cause) { if (live.current) setError(friendlyError(cause, 'That swatch could not be made.')); }
    finally { if (live.current) setBusy(false); }
  };
  const pct = (value: number, of: number) => `${value / of * 100}%`;
  return <div className="cx-swatch" role="group" aria-label="Crop a swatch">
    <div className="cx-swatch__head"><b>Crop a swatch</b><span>Only this square repeats</span></div>
    <div className="cx-swatch__stage" ref={stage} style={{ aspectRatio: `${motif.width} / ${motif.height}`, width: `min(100%, ${Math.round(260 * motif.width / motif.height)}px)` }} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <img src={motif.src} alt="" draggable={false} />
      <div className="cx-swatch__box" style={{ left: pct(box.x, motif.width), top: pct(box.y, motif.height), width: pct(box.size, motif.width), height: pct(box.size, motif.height) }} onPointerDown={down('move')} aria-label="Swatch area">
        <span className="cx-swatch__corner" onPointerDown={down('size')} aria-hidden="true" />
      </div>
    </div>
    <StudioRange label="Zoom" min={0} max={94} unit="%" value={zoomValue} onChange={zoom} />
    <button type="button" role="switch" aria-checked={seamless} className="cx-swatch__switch" onClick={() => setSeamless(value => !value)}>
      <span aria-hidden="true" /> Seamless edges
    </button>
    {error && <p role="alert">{error}</p>}
    <div className="cx-swatch__actions">
      <button type="button" className="cx-swatch__cancel" onClick={onCancel}>Cancel</button>
      <button type="button" className="cx-swatch__use" disabled={busy} onClick={() => void use()}>{busy ? 'Making swatch…' : 'Use as swatch'}</button>
    </div>
  </div>;
}
