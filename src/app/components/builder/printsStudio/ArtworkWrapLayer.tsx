import { captureStyles } from '../../../lib/captureStyles';
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { toCanvas } from 'html-to-image';
import type { DesignElement } from '../PrintStudioEditor';
import type { GarmentDrawingMask } from './useGarmentDrawingMask';
import { DesignGroupArtwork } from './DesignGroupArtwork';
import { waitForDrawingReplay } from './DrawingArtwork';
import { maskOutline, pairWrapOutline, rememberWrapOutline, rotatedExtent, wrapLead, wrapPieces, type WrapPiece as ArtworkPiece } from '../../../lib/artworkWrap';
import './artwork-wrap.css';
import { resolveArtworkClips } from '../../../lib/artworkClipping';

const CAPTURE_RATIO = 3, LARGEST_CAPTURE = 2400;
const alphaByMask = new WeakMap<HTMLCanvasElement, Uint8ClampedArray>();
function maskAlpha(canvas: HTMLCanvasElement) {
  let alpha = alphaByMask.get(canvas);
  if (!alpha) { alpha = canvas.getContext('2d', { willReadFrequently: true })?.getImageData(0, 0, canvas.width, canvas.height).data; if (alpha) alphaByMask.set(canvas, alpha); }
  return alpha;
}

type Composed = { canvas: HTMLCanvasElement; matrix: ArtworkPiece['matrix']; box: { x: number; y: number; width: number; height: number } };
type Region = { left: number; top: number; width: number; height: number };
/** Draws the art where it continues, cropped to what shows on the garment. */
function composeWrap(art: HTMLCanvasElement, region: Region, pieces: ArtworkPiece[], mask: GarmentDrawingMask): Composed | null {
  const corners = pieces.flatMap(({ matrix: m }) => [[region.left, region.top], [region.left + region.width, region.top], [region.left, region.top + region.height], [region.left + region.width, region.top + region.height]].map(([x, y]) => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] })));
  const left = Math.max(0, Math.floor(Math.min(...corners.map(p => p.x)))), top = Math.max(0, Math.floor(Math.min(...corners.map(p => p.y)))), right = Math.min(mask.width, Math.ceil(Math.max(...corners.map(p => p.x)))), bottom = Math.min(mask.height, Math.ceil(Math.max(...corners.map(p => p.y))));
  if (right <= left || bottom <= top) return null;
  const output = document.createElement('canvas'), ratio = art.width / region.width; output.width = Math.ceil((right - left) * ratio); output.height = Math.ceil((bottom - top) * ratio);
  const ctx = output.getContext('2d', { willReadFrequently: true })!; ctx.imageSmoothingQuality = 'high';
  for (const piece of pieces) {
    ctx.setTransform(ratio, 0, 0, ratio, -left * ratio, -top * ratio); ctx.save();
    ctx.beginPath(); piece.clip.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y)); ctx.closePath(); ctx.clip();
    ctx.transform(...piece.matrix); ctx.drawImage(art, region.left, region.top, region.width, region.height); ctx.restore();
  }
  // Only what lands on the garment counts.
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'destination-in'; ctx.drawImage(mask.canvas, -left * ratio, -top * ratio, mask.width * ratio, mask.height * ratio);
  const data = ctx.getImageData(0, 0, output.width, output.height).data;
  let minX = output.width, minY = output.height, maxX = -1, maxY = -1;
  for (let y = 0; y < output.height; y++) for (let x = 0; x < output.width; x++) if (data[(y * output.width + x) * 4 + 3] > 8) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  if (maxX < 0) return null;
  const canvas = document.createElement('canvas'); canvas.width = maxX - minX + 1; canvas.height = maxY - minY + 1;
  canvas.getContext('2d', { willReadFrequently: true })!.drawImage(output, -minX, -minY);
  return { canvas, matrix: pieces.reduce((best, piece) => piece.length > best.length ? piece : best, pieces[Math.floor(pieces.length / 2)]).matrix, box: { x: left + minX / ratio, y: top + minY / ratio, width: canvas.width / ratio, height: canvas.height / ratio } };
}

function WrapPiece({ element, side, mask, pieces: latest, onOpen, onMove, onCutOff }: { element: DesignElement; side: 'front' | 'back'; mask: GarmentDrawingMask; pieces: ArtworkPiece[]; onOpen?: (id: string, side: 'front' | 'back') => void; onMove?: (id: string, dx: number, dy: number) => void; onCutOff?: (id: string, all?: boolean) => void }) {
  const source = useRef<HTMLDivElement>(null), visual = useRef<HTMLCanvasElement>(null), hitBox = useRef<HTMLDivElement>(null);
  const [composed, setComposed] = useState<Composed | null>(null), [capturing, setCapturing] = useState(true), [selected, setSelected] = useState(false), [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const artKey = useMemo(() => JSON.stringify(element), [element]), pieceKey = JSON.stringify(latest), pieces = useMemo(() => latest, [pieceKey]);
  // Only the art itself is captured, with room for outlines and lettering that reach past its box.
  const region = useMemo<Region>(() => { const extent = rotatedExtent(element), pad = 12 + Math.max(element.width, element.height) * (element.type === 'text' ? .3 : .12); return { left: extent.left - pad, top: extent.top - pad, width: extent.right - extent.left + pad * 2, height: extent.bottom - extent.top + pad * 2 }; }, [artKey]);
  const group = useMemo(() => ({ id: `artwork-wrap-${element.id}`, type: 'group', content: 'artwork-wrap', x: region.width / 2, y: region.height / 2, width: region.width, height: region.height, rotation: 0, opacity: 100, side, groupSourceWidth: region.width, groupSourceHeight: region.height, children: [{ ...element, x: element.x - region.left, y: element.y - region.top, side, locked: true }] }) as DesignElement, [region, side]);

  useEffect(() => { setCapturing(true); }, [group, pieces, mask]);
  useEffect(() => {
    if (!capturing || !source.current) return;
    let cancelled = false;
    const run = async () => {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      if (cancelled || !source.current) return;
      await waitForDrawingReplay(source.current).catch(() => undefined);
      const art = await toCanvas(source.current, { includeStyleProperties: captureStyles(), pixelRatio: Math.min(CAPTURE_RATIO, LARGEST_CAPTURE / Math.max(region.width, region.height)), width: region.width, height: region.height, skipFonts: element.type !== 'text' && element.type !== 'group', preferredFontFormat: 'woff2', style: { opacity: '1' } });
      if (cancelled) return;
      setComposed(composeWrap(art, region, pieces, mask)); setDrag(null); setCapturing(false);
    };
    void run().catch(error => { if (!cancelled) { console.warn('Could not draw the wrapped artwork.', error); setCapturing(false); } });
    return () => { cancelled = true; };
  }, [capturing, region, pieces, mask, element.type]);
  useEffect(() => {
    const target = visual.current;
    if (!target || !composed) return;
    target.width = composed.canvas.width; target.height = composed.canvas.height;
    target.getContext('2d')?.drawImage(composed.canvas, 0, 0);
  }, [composed]);
  useEffect(() => {
    if (!selected) return;
    const away = (event: PointerEvent) => { if (event.target !== hitBox.current && !(event.target instanceof Element && event.target.closest('[data-wrap-actions]'))) setSelected(false); };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') setSelected(false); };
    document.addEventListener('pointerdown', away, true); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', key); };
  }, [selected]);

  const onArt = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!composed) return false;
    const hit = event.currentTarget.getBoundingClientRect(), x = Math.min(composed.canvas.width - 1, Math.floor((event.clientX - hit.left) / hit.width * composed.canvas.width)), y = Math.min(composed.canvas.height - 1, Math.floor((event.clientY - hit.top) / hit.height * composed.canvas.height));
    return (composed.canvas.getContext('2d', { willReadFrequently: true })!.getImageData(x, y, 1, 1).data[3] ?? 0) > 8;
  };
  const begin = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (!selected && !onArt(event))) return;
    event.preventDefault(); event.stopPropagation();
    setSelected(true);
    if (!onMove) return;
    const layer = event.currentTarget.parentElement!.getBoundingClientRect(), scaleX = layer.width / mask.width, scaleY = layer.height / mask.height, startX = event.clientX, startY = event.clientY, button = event.currentTarget;
    button.setPointerCapture(event.pointerId);
    let last = { x: 0, y: 0 };
    const move = (next: PointerEvent) => { last = { x: (next.clientX - startX) / scaleX, y: (next.clientY - startY) / scaleY }; setDrag(last); };
    const end = () => {
      button.removeEventListener('pointermove', move); button.removeEventListener('pointerup', end); button.removeEventListener('pointercancel', end);
      if (Math.hypot(last.x, last.y) < 1) { setDrag(null); return; }
      // The art is turned on this side, so the same move points another way on its own side.
      const [a, b, c, d] = composed?.matrix ?? [1, 0, 0, 1];
      onMove(element.id, a * last.x + b * last.y, c * last.x + d * last.y);
    };
    button.addEventListener('pointermove', move); button.addEventListener('pointerup', end); button.addEventListener('pointercancel', end);
  };

  const shift = drag ? `translate(${drag.x}px, ${drag.y}px)` : undefined, box = composed?.box;
  return <>
    {capturing && <div ref={source} data-editor-chrome aria-hidden="true" className="pointer-events-none absolute left-0 top-0" style={{ width: region.width, height: region.height, opacity: 0 }}><DesignGroupArtwork element={group} /></div>}
    {composed && box && <div data-editor-chrome data-wrapped-artwork aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ zIndex: 240, mixBlendMode: element.artworkBlendMode }}><canvas ref={visual} className="absolute" style={{ left: box.x, top: box.y, width: box.width, height: box.height, transform: shift }} /></div>}
    {box && onOpen && <div data-editor-chrome data-wrapped-hits className="pointer-events-none absolute inset-0" style={{ zIndex: selected ? 9000 : 1 }}><div ref={hitBox} role="button" tabIndex={0} data-wrap-hit aria-label="Select wrapped artwork" className="absolute cursor-move" style={{ pointerEvents: 'auto', touchAction: 'none', left: box.x, top: box.y, width: box.width, height: box.height, transform: shift, boxShadow: selected ? '0 0 0 1px #2F6FED' : undefined }} onPointerDown={begin} onDoubleClick={() => { setSelected(false); onOpen(element.id, side === 'front' ? 'back' : 'front'); }} />
      {selected && !drag && onCutOff && <div data-wrap-actions className="wrap-actions" role="toolbar" aria-label="Wrapped artwork" style={{ left: Math.max(130, Math.min(mask.width - 130, box.x + box.width / 2)), top: box.y > 44 ? box.y - 6 : box.y + box.height + 40 }}>
        <button type="button" onClick={() => onCutOff(element.id)}>Cut off at edge</button><button type="button" onClick={() => onCutOff(element.id, true)}>Cut off all</button><button type="button" onClick={() => { setSelected(false); onOpen(element.id, side === 'front' ? 'back' : 'front'); }}>Edit on {side === 'front' ? 'back' : 'front'}</button>
      </div>}</div>}
  </>;
}

/** Shows the part of the art cut off at the other side's edge. It stays linked to the original. */
export function ArtworkWrapLayer({ elements, side, mask, onSelect, onMove, onCutOff }: { elements: DesignElement[]; side: 'front' | 'back'; mask: GarmentDrawingMask; onSelect?: (id: string, side: 'front' | 'back') => void; onMove?: (id: string, dx: number, dy: number) => void; onCutOff?: (id: string, all?: boolean) => void }) {
  const wrap = useMemo(() => { const alpha = maskAlpha(mask.canvas); return alpha && mask.width && mask.height ? pairWrapOutline(location.pathname, side, { outline: maskOutline(alpha, mask.canvas.width, mask.canvas.height), width: mask.width, height: mask.height }) : null; }, [mask, side]);
  const wrapped = useMemo(() => !wrap ? [] : elements.flatMap(element => {
    if ((element.side ?? 'front') === side || element.hidden || element.referenceHidden || element.customAreaOpen || element.sketchOnly || element.tracingReference || element.patternTarget || element.garmentClipPart || element.type === 'distress' || element.type === 'customArea') return [];
    const lead = wrapLead(element, elements), pieces = lead.wrapOff ? [] : wrapPieces(lead, wrap);
    // A pattern or picture held inside another shape keeps that shape on this side too.
    return pieces.length ? [{ element: resolveArtworkClips(element, elements), pieces }] : [];
  }), [elements, side, wrap]);
  useEffect(() => { if (wrap) rememberWrapOutline(location.pathname, side, wrap); }, [wrap, side]);
  return <>{wrapped.map(({ element, pieces }) => <WrapPiece key={element.id} element={element} side={side} mask={mask} pieces={pieces} onOpen={onSelect} onMove={onMove} onCutOff={onCutOff} />)}</>;
}
