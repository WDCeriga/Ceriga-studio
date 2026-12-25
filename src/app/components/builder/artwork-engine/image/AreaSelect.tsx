import { useEffect, useMemo, useRef, useState } from 'react';
import { Blend, Bookmark, Brush, CopyPlus, Droplet, Eraser, FlipHorizontal, LassoSelect, Minus, Pencil, Pipette, Plus, Sparkles, SquareDashed, Trash2, Undo2, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import type { DesignElement } from '../../PrintStudioEditor';
import type { AreaEditing } from '../../printsStudio/PrintsStudioContext';
import { artworkFlipStyle } from '../../../../lib/artworkFlip';
import { sourcePixels } from '../../../../lib/imageFilterRendering';
import { friendlyError } from '../../../../lib/friendlyError';
import { areaCover, areaIsEmpty, MAX_AREA_PARTS, MAX_SAVED_AREAS, type SavedArea, thinPoints, type AreaPart, type AreaPoint, type ImageArea } from '../../../../lib/imageArea';
import { getAreaTool, setAreaTool, useAreaTool, type AreaTool } from '../state/areaTool';
import { revealImageTool } from '../state/imageTool';
import { areaLook, changeArea, copyArea, effectsFull } from './areaEdit';
import '../../printsStudio/crop-editor.css';
import { picturePoint } from './picturePoint';
import './area-select.css';

const chrome = { 'data-editor-chrome': true, 'data-area-editor': true };
type Pixels = Awaited<ReturnType<typeof sourcePixels>>;

/** Draws and shows the chosen area on top of the picture. Shapes are kept in the picture's own 0–1 space. */
export function AreaSelectOverlay({ element, area, scale, onChange }: { element: DesignElement; area: ImageArea; /** Canvas zoom. */ scale: number; onChange: (area: ImageArea) => void }) {
  const box = useRef<HTMLDivElement>(null), shade = useRef<HTMLCanvasElement>(null), ants = useRef<HTMLCanvasElement>(null), gesture = useRef<{ id: number; tool: AreaTool; points: AreaPoint[] } | null>(null);
  const [pixels, setPixels] = useState<Pixels>(), [draft, setDraft] = useState<{ tool: AreaTool; points: AreaPoint[] } | null>(null), settings = useAreaTool();
  // One drawn pixel for each screen pixel, so the outline is the same weight on small prints and large ones.
  const detail = Math.max(384, Math.min(1024, Math.ceil(Math.max(element.width, element.height) * scale * (window.devicePixelRatio || 1) / 128) * 128));
  useEffect(() => { let live = true; sourcePixels(element.content, detail).then(value => { if (live) setPixels(value); }).catch(() => toast.error('This picture could not be read.')); return () => { live = false; }; }, [element.content, detail]);
  const cover = useMemo(() => pixels && !areaIsEmpty(area) ? areaCover(area, pixels.data, pixels.width, pixels.height) : undefined, [pixels, area]);
  useEffect(() => {
    if (!pixels || !shade.current || !ants.current) return;
    const { width, height } = pixels, still = window.matchMedia('(prefers-reduced-motion:reduce)').matches;
    for (const canvas of [shade.current, ants.current]) { canvas.width = width; canvas.height = height; }
    if (!cover) return;
    const veil = new ImageData(width, height), edge: number[] = [], t = Math.max(1, Math.round(width / Math.max(1, element.width * scale)));
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = y * width + x, inside = cover[i] > 127;
      veil.data.set([255, 255, 255, (255 - cover[i]) * .62], i * 4);
      if (inside && (x < t || y < t || x >= width - t || y >= height - t || cover[i - t] < 128 || cover[i + t] < 128 || cover[i - width * t] < 128 || cover[i + width * t] < 128)) edge.push(i);
    }
    shade.current.getContext('2d')!.putImageData(veil, 0, 0);
    const line = new ImageData(width, height), context = ants.current.getContext('2d')!;
    let step = 0;
    const draw = () => { for (const i of edge) { const dark = (Math.floor((i % width + Math.floor(i / width)) / t) + step & 7) < 4 ? 20 : 255; line.data.set([dark, dark, dark, 255], i * 4); } context.putImageData(line, 0, 0); step = step + 7 & 7; };
    draw();
    const timer = still ? 0 : window.setInterval(draw, 120);
    return () => window.clearInterval(timer);
  }, [cover, pixels, scale, element.width]);

  const pointAt = (event: { clientX: number; clientY: number }): AreaPoint => picturePoint(box.current!, element, event);
  const commit = (tool: AreaTool, points: AreaPoint[]) => {
    const cut = tool.cut ? { cut: true as const } : {}, first = points[0], last = points[points.length - 1];
    const moved = pixels ? Math.max(...points.map(p => Math.hypot((p.x - first.x) * pixels.width, (p.y - first.y) * pixels.height))) : 0;
    let part: AreaPart | undefined;
    if (tool.tool === 'colour' && pixels) {
      const x = Math.floor(first.x * pixels.width), y = Math.floor(first.y * pixels.height), i = (y * pixels.width + x) * 4;
      if (x < 0 || y < 0 || x >= pixels.width || y >= pixels.height || pixels.data[i + 3] < 9) return;
      part = { kind: 'colour', x: first.x, y: first.y, colour: [pixels.data[i], pixels.data[i + 1], pixels.data[i + 2]], tolerance: tool.tolerance, ...(tool.everywhere ? { everywhere: true } : {}), ...cut };
    } else if (tool.tool === 'brush') part = { kind: 'brush', points: thinPoints(points), size: tool.size / 100, ...cut };
    else if (moved < 6) return;
    else if (tool.tool === 'lasso') part = { kind: 'shape', points: thinPoints(points), ...cut };
    else if (tool.tool === 'box') part = { kind: 'shape', points: [first, { x: last.x, y: first.y }, last, { x: first.x, y: last.y }], ...cut };
    else if (tool.tool === 'fade') part = { kind: 'fade', from: first, to: last };
    if (!part) return;
    // One fade at a time: a new one replaces the last.
    const kept = part.kind === 'fade' ? area.parts.filter(item => item.kind !== 'fade') : area.parts;
    if (kept.length >= MAX_AREA_PARTS) { toast('This area has a lot of pieces. Clear some first.'); return; }
    onChange({ ...area, parts: [...kept, part] });
  };
  const stop = (event: React.PointerEvent) => { gesture.current = null; setDraft(null); if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); };
  const w = pixels?.width ?? 1, h = pixels?.height ?? 1, path = draft && draft.points.map((p, i) => `${i ? 'L' : 'M'}${p.x * w} ${p.y * h}`).join(''), a = draft?.points[0], z = draft?.points.at(-1);
  return <div {...chrome} ref={box} className="cx-area" style={artworkFlipStyle(element)}>
    <canvas ref={shade} aria-hidden="true" /><canvas ref={ants} aria-hidden="true" />
    {draft && a && z && path && <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      {draft.tool.tool === 'brush' && <path d={path + (draft.points.length < 2 ? `L${a.x * w} ${a.y * h}` : '')} className="is-brush" strokeWidth={draft.tool.size / 100 * Math.max(w, h)} />}
      {draft.tool.tool === 'lasso' && <><path d={path + 'Z'} className="is-under" /><path d={path + 'Z'} className="is-line" /></>}
      {draft.tool.tool === 'box' && [0, 1].map(i => <rect key={i} className={i ? 'is-line' : 'is-under'} x={Math.min(a.x, z.x) * w} y={Math.min(a.y, z.y) * h} width={Math.abs(z.x - a.x) * w} height={Math.abs(z.y - a.y) * h} />)}
      {draft.tool.tool === 'fade' && <><path d={`M${a.x * w} ${a.y * h}L${z.x * w} ${z.y * h}`} className="is-under" /><path d={`M${a.x * w} ${a.y * h}L${z.x * w} ${z.y * h}`} className="is-line" /></>}
    </svg>}
    <div className="cx-area__touch" data-tool={settings.tool} role="application" aria-label="Choose an area of the picture"
      onDoubleClick={event => event.stopPropagation()}
      onPointerDown={event => {
        if (!event.isPrimary) { stop(event); return; }
        if (event.button !== 0) return;
        event.stopPropagation(); event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId);
        const tool = { ...getAreaTool(), cut: event.altKey || getAreaTool().cut }, points = [pointAt(event)]; gesture.current = { id: event.pointerId, tool, points }; setDraft({ tool, points });
      }}
      onPointerMove={event => {
        const live = gesture.current; if (!live || live.id !== event.pointerId) return;
        event.stopPropagation();
        // Every point the pencil reported since the last frame, not only the latest.
        const events = event.nativeEvent.getCoalescedEvents?.() ?? [], next = (events.length ? events : [event]).map(pointAt);
        live.points = live.tool.tool === 'lasso' || live.tool.tool === 'brush' ? [...live.points, ...next] : [live.points[0], next.at(-1)!];
        setDraft({ tool: live.tool, points: live.points });
      }}
      onPointerUp={event => { const live = gesture.current; if (!live || live.id !== event.pointerId) return; event.stopPropagation(); stop(event); commit(live.tool, live.points); }}
      onPointerCancel={stop} />
  </div>;
}

const TOOLS = [['lasso', 'Draw', LassoSelect], ['box', 'Box', SquareDashed], ['colour', 'Colour', Pipette], ['brush', 'Paint', Brush], ['fade', 'Fade', Blend]] as const;
const HINTS: Record<AreaTool['tool'], string> = { lasso: 'Draw round the part you want.', box: 'Drag a box over the part you want.', colour: 'Tap a colour to pick it up.', brush: 'Paint over the part you want.', fade: 'Drag from where it is strongest to where it ends.' };

export function Slide({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (value: number) => void }) {
  return <label className="cx-area-bar__slide"><span>{label}</span><input type="range" min={min} max={max} value={value} style={{ '--range-fill': `${(value - min) / (max - min) * 100}%` } as React.CSSProperties} onChange={event => onChange(+event.target.value)} /><small>{value}</small></label>;
}

/** Areas kept on this picture. Tap one to use it: on its own, added to what is chosen, or taken away from it. */
function SavedAreas({ area, saved, disabled, onSaved, onUse }: { area: ImageArea; saved: SavedArea[]; disabled: boolean; onSaved: (saved: SavedArea[] | undefined) => void; onUse: (area: ImageArea) => void }) {
  const [picked, setPicked] = useState<string | null>(null), [naming, setNaming] = useState(false), [name, setName] = useState(''), current = saved.find(item => item.id === picked);
  const save = () => { let n = saved.length + 1; while (saved.some(item => item.name === `Area ${n}`)) n++; const next = { id: crypto.randomUUID(), name: `Area ${n}`, area: structuredClone(area) }; onSaved([...saved, next]); setPicked(next.id); setName(next.name); setNaming(true); };
  const rename = () => { setNaming(false); const next = name.trim().slice(0, 32); if (current && next && next !== current.name) onSaved(saved.map(item => item.id === current.id ? { ...item, name: next } : item)); };
  return <fieldset disabled={disabled} className="cx-area-bar__row cx-area-saved" aria-label="Saved areas">
    <button type="button" className="is-save" disabled={areaIsEmpty(area) || saved.length >= MAX_SAVED_AREAS} onClick={save}><Plus size={15} /><span>Save this area</span></button>
    {saved.length ? <div className="cx-area-saved__list" role="group" aria-label="Use a saved area">{saved.map(item => naming && item.id === picked ? <input key={item.id} autoFocus aria-label="Name of this area" maxLength={32} value={name} onFocus={event => event.target.select()} onChange={event => setName(event.target.value)} onBlur={rename} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); rename(); } else if (event.key === 'Escape') { event.preventDefault(); setNaming(false); } }} />
      : <button key={item.id} type="button" aria-pressed={item.id === picked} onClick={() => { setPicked(item.id); onUse(item.area); }}>{item.name}</button>)}</div> : <span className="cx-area-bar__hint">{areaIsEmpty(area) ? 'Choose a part first, then keep it here.' : 'Keep it to use again on this picture.'}</span>}
    {current && !naming && <div className="cx-crop-bar__group"><button type="button" aria-label={`Rename ${current.name}`} onClick={() => { setName(current.name); setNaming(true); }}><Pencil size={14} /></button><button type="button" aria-label={`Delete ${current.name}`} onClick={() => { const rest = saved.filter(item => item.id !== current.id); onSaved(rest.length ? rest : undefined); setPicked(null); }}><Trash2 size={14} /></button></div>}
  </fieldset>;
}

/** Tools for choosing the area, then what to do with it. */
export function AreaSelectBar({ element, editing, colour, onEditing, onUpdate, onCopy, onPicture, onSaved }: {
  element: DesignElement; editing: AreaEditing; colour: string; onEditing: (value: AreaEditing | null) => void; onUpdate: (patch: Partial<DesignElement>, area?: ImageArea) => void; onCopy: (copy: DesignElement) => void;
  onSaved: (saved: SavedArea[] | undefined) => void;
  onPicture: (source: string, version: { content: string; label: string; pixels: { width: number; height: number } }) => boolean;
}) {
  const settings = useAreaTool(), { area } = editing, empty = areaIsEmpty(area), last = area.parts.at(-1), forLook = editing.look !== undefined;
  const saved = element.savedAreas ?? [], [shelf, setShelf] = useState(empty && saved.length > 0);
  const [asking, setAsking] = useState(false), [change, setChange] = useState(''), [busy, setBusy] = useState(false), job = useRef<AbortController>(undefined);
  const set = (next: ImageArea) => onEditing({ ...editing, area: next }), undo = () => set({ ...area, parts: area.parts.slice(0, -1) });
  const done = () => { if (forLook) onUpdate({}, empty ? undefined : area); onEditing(null); };
  const latest = useRef({ undo, done, empty, busy, forLook }); latest.current = { undo, done, empty, busy, forLook };
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if ((event.target as Element | null)?.closest?.('input:not([type=range]),textarea,[contenteditable=true]')) return;
      const now = latest.current, take = () => { event.preventDefault(); event.stopImmediatePropagation(); };
      if (event.key === 'Escape') { take(); if (!now.busy) onEditing(null); }
      else if (event.key === 'Enter' && now.forLook && !(event.target as Element | null)?.closest?.('button')) { take(); now.done(); }
      else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' || ['Backspace', 'Delete'].includes(event.key)) { take(); if (!now.empty && !now.busy) now.undo(); }
    };
    window.addEventListener('keydown', key, true); return () => { window.removeEventListener('keydown', key, true); };
  }, [editing.id, editing.look]);
  useEffect(() => () => job.current?.abort(), []);
  const use = (patch: Partial<DesignElement>) => { onUpdate(patch); onEditing(null); revealImageTool('look'); };
  const ready = (run: () => void) => () => { if (effectsFull(element)) toast('This picture has all the effects it can hold. Remove one first.'); else run(); };
  const ask = async () => {
    if (change.trim().length < 3 || busy) return;
    const control = job.current = new AbortController(); setBusy(true);
    try {
      const made = await changeArea(element.content, area, change.trim(), control.signal);
      if (control.signal.aborted) return;
      if (onPicture(element.content, { ...made, label: change.trim() })) onEditing(null); else toast('The picture changed while this was being made, so nothing was replaced.');
    } catch (error) { if (!control.signal.aborted && (error as Error)?.name !== 'AbortError') toast.error(friendlyError(error, 'The picture could not be changed. Try again.')); }
    if (job.current === control) setBusy(false);
  };
  const setTolerance = (tolerance: number) => { setAreaTool({ tolerance }); if (last?.kind === 'colour') set({ ...area, parts: [...area.parts.slice(0, -1), { ...last, tolerance }] }); };
  const setEverywhere = (everywhere: boolean) => { setAreaTool({ everywhere }); if (last?.kind === 'colour') { const { everywhere: _, ...rest } = last; set({ ...area, parts: [...area.parts.slice(0, -1), everywhere ? { ...rest, everywhere: true } : rest] }); } };
  return <div {...chrome} role="group" aria-label="Area tools" className="cx-crop-bar cx-area-bar" onPointerDown={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
    <fieldset disabled={busy} className="cx-area-bar__row">
      <div className="cx-crop-bar__group" role="group" aria-label="Choose with">{TOOLS.map(([id, label, Icon]) => <button {...chrome} key={id} type="button" aria-pressed={settings.tool === id} onClick={() => setAreaTool({ tool: id })}><Icon size={15} /><span>{label}</span></button>)}</div>
      <span className="cx-crop-bar__rule" />
      {settings.tool !== 'fade' && <div className="cx-crop-bar__group" role="group" aria-label="Add or take away"><button type="button" aria-label="Add to the area" aria-pressed={!settings.cut} onClick={() => setAreaTool({ cut: false })}><Plus size={15} /></button><button type="button" aria-label="Take away from the area" aria-pressed={settings.cut} onClick={() => setAreaTool({ cut: true })}><Minus size={15} /></button></div>}
      <div className="cx-crop-bar__group"><button type="button" aria-label="Undo last piece" disabled={empty} onClick={undo}><Undo2 size={15} /></button><button type="button" aria-pressed={Boolean(area.invert)} aria-label="Swap inside and outside" disabled={empty} onClick={() => set({ ...area, invert: area.invert ? undefined : true })}><FlipHorizontal size={15} /></button><button type="button" disabled={empty} onClick={() => set({ parts: [] })}>Clear</button></div>
      <button type="button" aria-pressed={shelf} onClick={() => setShelf(!shelf)}><Bookmark size={15} /><span>Saved</span></button>
    </fieldset>
    {shelf && <SavedAreas area={area} saved={saved} disabled={busy} onSaved={onSaved} onUse={next => {
      if (empty) set(structuredClone(next)); else if (area.parts.length >= MAX_AREA_PARTS) toast('This area has a lot of pieces. Clear some first.'); else set({ ...area, parts: [...area.parts, { kind: 'area', area: structuredClone(next), ...(settings.cut ? { cut: true as const } : {}) }] });
    }} />}
    <fieldset disabled={busy} className="cx-area-bar__row">
      {settings.tool === 'colour' && <><Slide label="Range" min={1} max={60} value={last?.kind === 'colour' ? last.tolerance : settings.tolerance} onChange={setTolerance} /><button type="button" aria-pressed={settings.everywhere} onClick={() => setEverywhere(!settings.everywhere)}>Whole picture</button></>}
      {settings.tool === 'brush' && <Slide label="Size" min={1} max={30} value={settings.size} onChange={size => setAreaTool({ size })} />}
      {settings.tool === 'fade' && last?.kind === 'fade' && <button type="button" aria-pressed={Boolean(last.round)} onClick={() => { const { round, ...rest } = last; set({ ...area, parts: [...area.parts.slice(0, -1), round ? rest : { ...rest, round: true }] }); }}>Round</button>}
      <Slide label="Soft edge" min={0} max={100} value={area.feather ?? 0} onChange={feather => set({ ...area, feather: feather || undefined })} />
    </fieldset>
    <div className="cx-area-bar__row">
      {forLook ? <span className="cx-area-bar__hint">{empty ? HINTS[settings.tool] : 'The effect shows only here.'}</span>
        : empty ? <span className="cx-area-bar__hint" role="status">{HINTS[settings.tool]}</span>
        : asking ? <form className="cx-area-bar__ask" onSubmit={event => { event.preventDefault(); void ask(); }}><input autoFocus aria-label="What should change here" placeholder="What should change here?" maxLength={400} value={change} disabled={busy} onChange={event => setChange(event.target.value)} onKeyDown={event => { if (event.key === 'Escape' && !busy) { event.preventDefault(); setAsking(false); } }} /><button type="submit" className="is-apply" disabled={busy || change.trim().length < 3}>{busy ? 'Changing…' : 'Change'}</button></form>
        : <div className="cx-crop-bar__group" role="group" aria-label="With this area">
          <button type="button" onClick={ready(() => use(areaLook(element, { id: 'area-fill', intensity: 100, inkColor: /^#[0-9a-f]{6}$/i.test(colour) ? colour : '#171717', area })))}><Droplet size={15} /><span>Fill</span></button>
          <button type="button" onClick={ready(() => use(areaLook(element, { id: 'area-clear', intensity: 100, area })))}><Eraser size={15} /><span>Erase</span></button>
          <button type="button" onClick={ready(() => revealImageTool('look'))}><Wand2 size={15} /><span>Add effect</span></button>
          <button type="button" onClick={ready(() => { onCopy(copyArea(element, area, crypto.randomUUID())); onEditing(null); })}><CopyPlus size={15} /><span>Copy to layer</span></button>
          <button type="button" onClick={() => setAsking(true)}><Sparkles size={15} /><span>Change with AI</span></button>
        </div>}
      <span className="cx-area-bar__gap" />
      <button type="button" onClick={() => { if (busy) { job.current?.abort(); setBusy(false); } else if (asking) setAsking(false); else onEditing(null); }}>{asking && !busy ? 'Back' : 'Cancel'}</button>
      {forLook && <button type="button" className="is-apply" onClick={done}>Done</button>}
    </div>
  </div>;
}
