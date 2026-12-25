import { useEffect, useRef, useState } from 'react';
import { Blend, Bandage, Brush, Droplet, Droplets, Eye, Fingerprint, Focus, Moon, RotateCcw, Stamp, Sun, Tornado, Undo2, Redo2, Shrink, Expand, Hand, Crosshair } from 'lucide-react';
import { toast } from 'sonner';
import type { DesignElement } from '../../PrintStudioEditor';
import { artworkFlipStyle } from '../../../../lib/artworkFlip';
import { filteredImagePixels } from '../../../../lib/imageFilterRendering';
import { beforeRetouch, CUT_LOOKS, lookStack } from '../../../../lib/imageFilters';
import { MAX_RETOUCH_STROKES, Retoucher, RETOUCH_WARPS, thinRetouch, type RetouchKind, type RetouchStroke } from '../../../../lib/imageRetouch';
import { getRetouchTool, setRetouchTool, useRetouchTool } from '../state/retouchTool';
import { picturePoint } from './picturePoint';
import { Slide } from './AreaSelect';
import '../../printsStudio/crop-editor.css';
import './area-select.css';
import './retouch.css';

const chrome = { 'data-editor-chrome': true, 'data-area-editor': true };
const HOLDS: RetouchKind[] = ['twirl', 'pinch', 'bloat'];
const GROUPS: { id: string; label: string; tools: [RetouchKind, string, typeof Brush, string][] }[] = [
  { id: 'fix', label: 'Fix', tools: [['heal', 'Heal', Bandage, 'Paint over a mark. It fills in from around it.'], ['clone', 'Copy', Stamp, 'Copies one part of the picture onto another.'], ['restore', 'Restore', RotateCcw, 'Paint to bring the original back.']] },
  { id: 'shape', label: 'Reshape', tools: [['push', 'Push', Hand, 'Drag to push the picture along.'], ['twirl', 'Twirl', Tornado, 'Hold to twist.'], ['pinch', 'Shrink', Shrink, 'Hold to pull inwards.'], ['bloat', 'Grow', Expand, 'Hold to swell outwards.']] },
  { id: 'light', label: 'Light & colour', tools: [['lighten', 'Lighten', Sun, 'Paint to make it lighter.'], ['darken', 'Darken', Moon, 'Paint to make it darker.'], ['saturate', 'Boost colour', Droplets, 'Paint to make colours stronger.'], ['desaturate', 'Fade colour', Droplet, 'Paint to take colour out.']] },
  { id: 'detail', label: 'Detail', tools: [['smudge', 'Smudge', Fingerprint, 'Drag to smear colours together.'], ['blur', 'Blur', Blend, 'Paint to soften.'], ['sharpen', 'Sharpen', Focus, 'Paint to bring out detail.']] },
];
const HINTS = Object.fromEntries(GROUPS.flatMap(group => group.tools.map(([kind, , , hint]) => [kind, hint]))) as Record<RetouchKind, string>;

/** Paints on a working copy of the picture. Only finished strokes are kept, so the original never changes. */
export function RetouchOverlay({ element, strokes, scale, onStrokes }: { element: DesignElement; strokes: RetouchStroke[]; /** Canvas zoom. */ scale: number; onStrokes: (strokes: RetouchStroke[]) => void }) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), ring = useRef<HTMLDivElement>(null), mark = useRef<HTMLDivElement>(null), trail = useRef<SVGPathElement>(null);
  const tool = useRetouchTool(), [ready, setReady] = useState(false);
  const base = useRef<{ data: Uint8ClampedArray; width: number; height: number }>(undefined), work = useRef<Retoucher>(undefined), applied = useRef<RetouchStroke[]>([]);
  const live = useRef<{ id: number; stroke: RetouchStroke; queue: number[]; frame: number; still: number; timer: number } | null>(null), latest = useRef({ strokes, onStrokes, element }); latest.current = { strokes, onStrokes, element };
  const detail = Math.max(512, Math.min(1280, Math.ceil(Math.max(element.width, element.height) * scale * (window.devicePixelRatio || 1) / 256) * 256)), size = useRef(detail);
  const cuts = JSON.stringify(beforeRetouch(element.imageFilter) ?? { id: 'none' }), grade = JSON.stringify(element.imageGrade ?? null);

  const show = (part?: { x: number; y: number; w: number; h: number }) => {
    const now = work.current, context = canvas.current?.getContext('2d'); if (!now || !context) return;
    const image = new ImageData(now.out as Uint8ClampedArray<ArrayBuffer>, now.width, now.height);
    if (part) context.putImageData(image, 0, 0, part.x, part.y, part.w, part.h); else context.putImageData(image, 0, 0);
  };
  /** Draws the strokes again from the start, in short turns so the page never stops. */
  const redraw = async (wanted: RetouchStroke[], active: () => boolean) => {
    const from = base.current; if (!from) return;
    const next = new Retoucher(from.data, from.width, from.height); let started = performance.now();
    for (const stroke of wanted) { next.begin(stroke); next.move(stroke.points); next.end(); if (performance.now() - started > 24) { await new Promise(resolve => setTimeout(resolve, 0)); if (!active()) return; started = performance.now(); } }
    if (!active()) return;
    work.current = next; applied.current = wanted; show(); setReady(true);
  };
  useEffect(() => {
    let active = true;
    filteredImagePixels(element.content, JSON.parse(cuts), size.current, JSON.parse(grade) ?? undefined).then(pixels => {
      if (!active || !canvas.current) return;
      base.current = { data: pixels.data, width: pixels.width, height: pixels.height }; canvas.current.width = pixels.width; canvas.current.height = pixels.height;
      return redraw(latest.current.strokes, () => active);
    }).catch(() => { if (active) toast.error('This picture could not be read.'); });
    return () => { active = false; };
  }, [element.content, cuts, grade]);
  useEffect(() => { if (!base.current || strokes === applied.current) return; let active = true; void redraw(strokes, () => active); return () => { active = false; }; }, [strokes]);
  useEffect(() => { const context = canvas.current?.getContext('2d'), from = base.current; if (!context || !from) return; if (tool.before) context.putImageData(new ImageData(from.data as Uint8ClampedArray<ArrayBuffer>, from.width, from.height), 0, 0); else show(); }, [tool.before]);

  const stop = () => { const now = live.current; if (!now) return; live.current = null; cancelAnimationFrame(now.frame); clearInterval(now.timer); trail.current?.setAttribute('d', ''); };
  useEffect(() => stop, []);
  const step = () => {
    const now = live.current, on = work.current; if (!now || !on) return; now.frame = 0;
    const part = on.move(now.queue.splice(0)); if (part && now.stroke.kind !== 'heal') show(part);
    if (now.stroke.kind === 'heal') { const p = now.stroke.points, w = on.width / 1e4, h = on.height / 1e4; let d = ''; for (let i = 0; i < p.length; i += 2) d += `${i ? 'L' : 'M'}${p[i] * w} ${p[i + 1] * h}`; trail.current?.setAttribute('d', p.length === 2 ? `${d}L${p[0] * w + .01} ${p[1] * h}` : d); }
  };
  const add = (x: number, y: number, held = false) => {
    const now = live.current; if (!now) return; const p = now.stroke.points, a = Math.round(x * 1e4), b = Math.round(y * 1e4);
    if (!held && p.at(-2) === a && p.at(-1) === b || p.length > 8000) return;
    p.push(a, b); now.queue.push(a, b); now.still = performance.now(); if (!now.frame) now.frame = requestAnimationFrame(step);
  };
  const follow = (event: React.PointerEvent, point: { x: number; y: number }) => {
    const w = element.width, h = element.height; if (ring.current) { ring.current.style.opacity = event.type === 'pointerleave' && !live.current ? '0' : '1'; ring.current.style.transform = `translate(${point.x * w}px,${point.y * h}px) translate(-50%,-50%)`; }
    const offset = getRetouchTool().offset; if (mark.current && offset) mark.current.style.transform = `translate(${(point.x + offset[0] / 1e4) * w}px,${(point.y + offset[1] / 1e4) * h}px) translate(-50%,-50%)`;
  };
  const finish = (cancel: boolean) => {
    const now = live.current, on = work.current; if (!now || !on) return;
    if (now.frame) { cancelAnimationFrame(now.frame); step(); }
    stop(); const { from, changed } = on.end(), { strokes: before, onStrokes: keep } = latest.current;
    if (cancel || !now.stroke.points.length) { void redraw(before, () => true); return; }
    if (changed) show(changed);
    const next = [...before, { ...now.stroke, points: thinRetouch(now.stroke.points), ...(from ? { from } : {}) }]; applied.current = next; keep(next);
  };
  const across = tool.size / 100 * Math.max(element.width, element.height), marker = tool.kind === 'clone' && (tool.source || tool.offset);
  return <div {...chrome} ref={box} className="cx-area cx-retouch" data-ready={ready || undefined} style={{ ...artworkFlipStyle(element), '--one': 1 / scale } as React.CSSProperties}>
    <canvas ref={canvas} aria-hidden="true" />
    <svg viewBox={`0 0 ${base.current?.width ?? 1} ${base.current?.height ?? 1}`} preserveAspectRatio="none" aria-hidden="true"><path ref={trail} className="is-brush" strokeWidth={tool.size / 100 * Math.max(base.current?.width ?? 1, base.current?.height ?? 1)} /></svg>
    <div ref={ring} aria-hidden="true" className="cx-retouch__ring" style={{ width: across, height: across, opacity: 0 }} />
    {marker && <div ref={mark} aria-hidden="true" className="cx-retouch__mark" style={tool.source ? { transform: `translate(${tool.source.x * element.width}px,${tool.source.y * element.height}px) translate(-50%,-50%)` } : undefined} />}
    <div className="cx-area__touch" data-tool="retouch" role="application" aria-label="Retouch the picture" onDoubleClick={event => event.stopPropagation()}
      onPointerDown={event => {
        if (!event.isPrimary) { finish(true); return; }
        if (event.button !== 0 || !work.current || !ready || live.current) return;
        event.stopPropagation(); event.preventDefault();
        const at = picturePoint(box.current!, element, event), now = getRetouchTool();
        if (now.kind === 'clone' && (now.picking || event.altKey || !now.source && !now.offset)) { setRetouchTool({ source: at, offset: undefined, picking: false }); return; }
        if (latest.current.strokes.length >= MAX_RETOUCH_STROKES) { toast('This picture has a lot of retouching. Press Done, or undo some first.'); return; }
        let offset = now.offset; if (now.kind === 'clone' && now.source) { offset = [Math.round((now.source.x - at.x) * 1e4), Math.round((now.source.y - at.y) * 1e4)]; setRetouchTool({ source: undefined, offset }); }
        event.currentTarget.setPointerCapture(event.pointerId);
        const stroke: RetouchStroke = { kind: now.kind, points: [], size: now.size / 100, strength: now.kind === 'heal' ? 100 : now.strength, ...(now.kind === 'clone' ? { from: offset } : {}) };
        work.current.begin(stroke);
        // Twirl, shrink and grow keep working while the brush is held still.
        const timer = HOLDS.includes(now.kind) ? window.setInterval(() => { const p = live.current?.stroke.points; if (p?.length && performance.now() - live.current!.still > 45) add(p.at(-2)! / 1e4, p.at(-1)! / 1e4, true); }, 50) : 0;
        live.current = { id: event.pointerId, stroke, queue: [], frame: 0, still: 0, timer }; add(at.x, at.y); follow(event, at);
      }}
      onPointerMove={event => {
        if (!box.current) return; const now = live.current; if (now && now.id !== event.pointerId) return;
        if (now) { event.stopPropagation(); const events = event.nativeEvent.getCoalescedEvents?.() ?? []; for (const item of events.length ? events : [event]) { const p = picturePoint(box.current, element, item); add(p.x, p.y); } }
        follow(event, picturePoint(box.current, element, event));
      }}
      onPointerLeave={event => { if (!live.current && ring.current) ring.current.style.opacity = '0'; else if (box.current) follow(event, picturePoint(box.current, element, event)); }}
      onPointerUp={event => { if (live.current?.id !== event.pointerId) return; event.stopPropagation(); finish(false); }}
      onPointerCancel={() => finish(true)} />
  </div>;
}

/** The retouch brushes, in four groups, with size and strength. */
export function RetouchBar({ element, saved, strokes, onStrokes, onSave, onClose }: { element: DesignElement; saved: RetouchStroke[]; strokes: RetouchStroke[]; onStrokes: (strokes: RetouchStroke[]) => void; onSave: (strokes: RetouchStroke[]) => void; onClose: () => void }) {
  const tool = useRetouchTool(), group = GROUPS.find(item => item.tools.some(([kind]) => kind === tool.kind)) ?? GROUPS[0], [undone, setUndone] = useState<RetouchStroke[]>([]), count = useRef(strokes.length), closed = useRef(false);
  const undo = () => { const last = strokes.at(-1); if (!last) return; count.current = strokes.length - 1; setUndone(list => [...list, last]); onStrokes(strokes.slice(0, -1)); };
  const redo = () => { const last = undone.at(-1); if (!last) return; count.current = strokes.length + 1; setUndone(list => list.slice(0, -1)); onStrokes([...strokes, last]); };
  // A new stroke starts a new history.
  useEffect(() => { if (strokes.length !== count.current) { count.current = strokes.length; setUndone([]); } }, [strokes]);
  const done = () => { closed.current = true; if (strokes !== saved) onSave(strokes); onClose(); }, cancel = () => { closed.current = true; onClose(); };
  const latest = useRef({ undo, redo, done, cancel, strokes, saved, onSave }); latest.current = { undo, redo, done, cancel, strokes, saved, onSave };
  // Going somewhere else keeps the work; only Cancel throws it away.
  useEffect(() => () => { const now = latest.current; if (!closed.current && now.strokes !== now.saved) now.onSave(now.strokes); }, []);
  useEffect(() => { setRetouchTool({ source: undefined, offset: undefined, picking: false, before: false }); }, [element.id]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if ((event.target as Element | null)?.closest?.('input:not([type=range]),textarea,[contenteditable=true]')) return;
      const now = latest.current, take = () => { event.preventDefault(); event.stopImmediatePropagation(); }, letter = event.key.toLowerCase();
      if (event.key === 'Escape') { take(); now.cancel(); }
      else if (event.key === 'Enter' && !(event.target as Element | null)?.closest?.('button')) { take(); now.done(); }
      else if ((event.ctrlKey || event.metaKey) && (letter === 'y' || letter === 'z' && event.shiftKey)) { take(); now.redo(); }
      else if ((event.ctrlKey || event.metaKey) && letter === 'z') { take(); now.undo(); }
      else if (event.key === 'Delete' || event.key === 'Backspace') take();
      else if (event.key === '[' || event.key === ']') { take(); const { size } = getRetouchTool(), by = Math.max(1, Math.round(size * .15)); setRetouchTool({ size: Math.max(1, Math.min(60, size + (event.key === ']' ? by : -by))) }); }
    };
    window.addEventListener('keydown', key, true); return () => window.removeEventListener('keydown', key, true);
  }, []);
  const effects = Boolean(element.warp || element.perspective) || lookStack(element.imageFilter).some(look => look.id !== 'retouch' && !CUT_LOOKS.includes(look.id) && !look.hidden);
  const hint = tool.kind === 'clone' ? tool.picking || !tool.source && !tool.offset ? 'Tap the part you want to copy from.' : tool.source ? 'Now paint where the copy should go.' : HINTS.clone : HINTS[tool.kind];
  return <div {...chrome} role="group" aria-label="Retouch tools" className="cx-crop-bar cx-area-bar cx-retouch-bar" onPointerDown={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
    <div className="cx-area-bar__row">
      <div className="cx-crop-bar__group" role="tablist" aria-label="Kind of retouching">{GROUPS.map(item => <button key={item.id} type="button" role="tab" aria-selected={item === group} onClick={() => setRetouchTool({ kind: item.tools[0][0] })}>{item.label}</button>)}</div>
      <span className="cx-area-bar__gap" />
      <div className="cx-crop-bar__group"><button type="button" aria-label="Undo stroke" disabled={!strokes.length} onClick={undo}><Undo2 size={15} /></button><button type="button" aria-label="Redo stroke" disabled={!undone.length} onClick={redo}><Redo2 size={15} /></button>
        <button type="button" aria-label="Hold to see the original" aria-pressed={Boolean(tool.before)} disabled={!strokes.length} onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); setRetouchTool({ before: true }); }} onPointerUp={() => setRetouchTool({ before: false })} onPointerCancel={() => setRetouchTool({ before: false })}><Eye size={15} /></button>
        <button type="button" disabled={!strokes.length} onClick={() => onStrokes([])}>Clear</button></div>
      <button type="button" onClick={cancel}>Cancel</button><button type="button" className="is-apply" onClick={done}>Done</button>
    </div>
    <div className="cx-area-bar__row">
      <div className="cx-crop-bar__group" role="group" aria-label={group.label}>{group.tools.map(([kind, label, Icon]) => <button key={kind} type="button" aria-pressed={tool.kind === kind} onClick={() => setRetouchTool({ kind })}><Icon size={15} /><span>{label}</span></button>)}</div>
      <span className="cx-crop-bar__rule" />
      <Slide label="Size" min={1} max={60} value={tool.size} onChange={size => setRetouchTool({ size })} />
      {tool.kind !== 'heal' && <Slide label="Strength" min={5} max={100} value={tool.strength} onChange={strength => setRetouchTool({ strength })} />}
      {tool.kind === 'clone' && <button type="button" aria-pressed={Boolean(tool.picking)} onClick={() => setRetouchTool({ picking: !tool.picking })}><Crosshair size={15} /><span>Copy from</span></button>}
      <span className="cx-area-bar__hint" role="status">{hint}{effects && !strokes.length ? ' Your effects come back when you’re done.' : ''}</span>
    </div>
  </div>;
}
export const RETOUCH_BRUSHES = GROUPS;
export { RETOUCH_WARPS };
