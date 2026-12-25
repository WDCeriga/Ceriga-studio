import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import type { DesignElement } from '../../PrintStudioEditor';
import { PaintInput } from '../../PrintStudioColorPopover';
import { artworkAtPoint } from '../../../../lib/artworkHitTesting';
import { fillSpaceAt } from '../../../../lib/fillBucket';
import { friendlyError } from '../../../../lib/friendlyError';
import { inkPatch } from '../state/sharedProperties';
import { setAreaTool, useAreaTool } from '../state/areaTool';
import { pourOnPicture } from './bucketPicture';
import { picturePoint } from './picturePoint';
import { Slide } from './AreaSelect';
import './area-select.css';
import './fill-bucket.css';

/** Tap anything to colour it: a patch of a picture, a shape, text, or the closed space inside a drawing. */
export function FillBucket({ zone, host, elements, side, colour, onColour, toPoint, onChange, onDone }: { zone: HTMLElement; host: HTMLElement | null; elements: DesignElement[]; side: 'front' | 'back'; colour: string; onColour: (colour: string) => void; toPoint: (x: number, y: number) => { x: number; y: number }; onChange: (elements: DesignElement[]) => void; onDone: () => void }) {
  const settings = useAreaTool(), busy = useRef(false), latest = useRef(elements), [picture, setPicture] = useState(false); latest.current = elements;
  const last = useRef<{ id: string; before: DesignElement; at: { x: number; y: number } } | null>(null), wanted = useRef(settings);
  /** Moving Range or Whole picture changes the last pour, so there is no need to undo and tap again. */
  const adjust = async (next: Partial<typeof settings>) => {
    setAreaTool(next); wanted.current = { ...wanted.current, ...next };
    const from = last.current; if (!from || busy.current || !latest.current.some(item => item.id === from.id)) return;
    busy.current = true;
    try { let used; do { used = wanted.current; const result = await pourOnPicture(from.before, from.at, colour, used.tolerance, used.everywhere); if (typeof result === 'object') onChange(latest.current.map(item => item.id === from.id ? { ...item, ...result } : item)); } while (used !== wanted.current); } catch { /* The last pour stays as it was. */ } finally { busy.current = false; }
  };
  const pour = async (event: React.PointerEvent) => {
    if (event.button !== 0 || busy.current) return;
    event.preventDefault(); event.stopPropagation(); busy.current = true;
    const point = { clientX: event.clientX, clientY: event.clientY }, node = artworkAtPoint(zone, point.clientX, point.clientY), hit = elements.find(item => item.id === node?.dataset.printId);
    const patch = (id: string, change: Partial<DesignElement>) => onChange(latest.current.map(item => item.id === id ? { ...item, ...change } : item));
    try {
      if (hit?.locked) { toast('This layer is locked. Unlock it to colour it.'); return; }
      if (hit?.type === 'image' && node) {
        setPicture(true);
        const at = picturePoint(node, hit, point), result = await pourOnPicture(hit, at, colour, settings.tolerance, settings.everywhere);
        last.current = typeof result === 'object' ? { id: hit.id, before: hit, at } : null; wanted.current = settings;
        if (result === 'empty') toast('There is nothing to colour here.'); else if (result === 'full') toast('This picture has all the effects it can hold. Remove one first.'); else patch(hit.id, result);
        return;
      }
      setPicture(false); last.current = null;
      if (hit && (hit.type === 'text' || hit.type === 'shape' && hit.shapeFilled)) { patch(hit.id, { ...inkPatch(hit, colour), ...(hit.type === 'shape' ? { colourField: undefined } : {}) }); return; }
      if (hit?.type === 'group') { toast('Open this group first, then tap the part to colour.'); return; }
      const result = await fillSpaceAt(latest.current, toPoint(point.clientX, point.clientY), colour, side);
      if (result === 'open' || result === 'none') {
        // On the line itself there is no space to fill, so the line takes the colour.
        if (hit && (hit.type === 'shape' || hit.type === 'drawing')) patch(hit.id, inkPatch(hit, colour));
        else toast(result === 'open' ? 'This space is open. Close the gap in the lines, then tap again.' : 'Tap artwork, or the space inside a drawing.');
        return;
      }
      const now = latest.current, index = Math.min(result.index, now.length); onChange([...now.slice(0, index), result.shape, ...now.slice(index)]);
    } catch (error) { toast.error(friendlyError(error, 'This could not be coloured. Try again.')); } finally { busy.current = false; }
  };
  return <>
    <div data-editor-chrome className="cx-bucket" onPointerDown={event => void pour(event)} />
    {host && createPortal(<div className="cx-crop-bar cx-area-bar cx-bucket-bar" role="toolbar" aria-label="Fill">
      <PaintInput className="cx-ink-swatch" ariaLabel="Fill colour" value={/^#[0-9a-f]{6}$/i.test(colour) ? colour : '#171717'} onChange={event => onColour(event.target.value)} />
      {picture ? <><Slide label="Range" min={1} max={60} value={settings.tolerance} onChange={tolerance => void adjust({ tolerance })} /><button type="button" aria-pressed={settings.everywhere} onClick={() => void adjust({ everywhere: !settings.everywhere })}>Whole picture</button></> : <span className="cx-bucket-hint">Tap a shape, picture or closed space</span>}
      <button type="button" onClick={onDone}>Done</button>
    </div>, host)}
  </>;
}
