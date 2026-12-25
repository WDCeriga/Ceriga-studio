import { useEffect, useMemo, useRef, useState } from 'react';
import { Combine, Sparkles, Type } from 'lucide-react';
import { toast } from 'sonner';
import type { DesignElement } from '../../PrintStudioEditor';
import type { SplitEditing } from '../../printsStudio/PrintsStudioContext';
import { artworkFlipStyle } from '../../../../lib/artworkFlip';
import { friendlyError } from '../../../../lib/friendlyError';
import { MAX_OBJECTS } from '../../../../lib/splitObjects';
import { picturePoint } from './picturePoint';
import { Slide } from './AreaSelect';
import type { PictureWord } from './wordActions';
import './area-select.css';
import './turn-into.css';

const chrome = { 'data-editor-chrome': true, 'data-area-editor': true };

/** Shows the objects over the picture. Tap to pick one or let it go; drag over several parts to make them one object. */
export function SplitOverlay({ element, split, onChange }: { element: DesignElement; split: SplitEditing; onChange: (split: SplitEditing) => void }) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), gesture = useRef<{ id: number; pieces: Set<number> } | null>(null), [touched, setTouched] = useState<number[]>([]);
  const { map, objects } = split;
  const owner = useMemo(() => { const list = new Uint16Array((map?.count ?? 0) + 1); objects.forEach((pieces, at) => pieces.forEach(piece => { list[piece] = at + 1; })); return list; }, [map, objects]);
  useEffect(() => {
    if (!map || !canvas.current) return; const { label, width, height } = map, veil = new ImageData(width, height), live = new Set(touched);
    canvas.current.width = width; canvas.current.height = height;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = y * width + x, piece = label[i], own = live.has(piece) ? -1 : owner[piece]; let edge = 0;
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { const nx = x + dx, ny = y + dy, other = nx < 0 || ny < 0 || nx >= width || ny >= height ? 0 : label[ny * width + nx], theirs = live.has(other) ? -1 : owner[other]; if (own !== theirs) edge = Math.max(edge, 2); else if (piece !== other && !own) edge = Math.max(edge, 1); }
      veil.data.set(edge === 2 ? [23, 23, 23, own ? 255 : 90] : edge ? [23, 23, 23, 70] : own ? [0, 0, 0, 0] : [255, 255, 255, 150], i * 4);
    }
    canvas.current.getContext('2d')!.putImageData(veil, 0, 0);
  }, [map, owner, touched]);
  const under = (event: { clientX: number; clientY: number }) => { if (!map) return 0; const p = picturePoint(box.current!, element, event), x = Math.floor(p.x * map.width), y = Math.floor(p.y * map.height); return x < 0 || y < 0 || x >= map.width || y >= map.height ? 0 : map.label[y * map.width + x]; };
  const finish = (pieces: number[]) => {
    if (!pieces.length) return; const all = objects.filter(list => list.some(piece => pieces.includes(piece)));
    // One tap picks a part, or lets go of the object it is in.
    const next = pieces.length === 1 ? all.length ? objects.filter(list => list !== all[0]) : [...objects, pieces] : [...objects.filter(list => !all.includes(list)), [...new Set([...pieces, ...all.flat()])]];
    if (next.length > MAX_OBJECTS) toast(`Up to ${MAX_OBJECTS} objects at a time.`); else onChange({ ...split, objects: next });
  };
  const stop = () => { gesture.current = null; setTouched([]); };
  return <div {...chrome} ref={box} className="cx-area" style={artworkFlipStyle(element)}>
    <canvas ref={canvas} aria-hidden="true" />
    <div className="cx-area__touch cx-split__touch" role="application" aria-label="Pick the objects in the picture" onDoubleClick={event => event.stopPropagation()}
      onPointerDown={event => { if (!event.isPrimary) { stop(); return; } if (event.button !== 0) return; event.stopPropagation(); event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); const piece = under(event); gesture.current = { id: event.pointerId, pieces: new Set(piece ? [piece] : []) }; setTouched(piece ? [piece] : []); }}
      onPointerMove={event => { const live = gesture.current; if (!live || live.id !== event.pointerId) return; event.stopPropagation(); const events = event.nativeEvent.getCoalescedEvents?.() ?? [], before = live.pieces.size; (events.length ? events : [event]).forEach(item => { const piece = under(item); if (piece) live.pieces.add(piece); }); if (live.pieces.size !== before) setTouched([...live.pieces]); }}
      onPointerUp={event => { const live = gesture.current; if (!live || live.id !== event.pointerId) return; event.stopPropagation(); stop(); finish([...live.pieces]); }}
      onPointerCancel={stop} />
    {split.words?.lines.map((word, i) => word.on && <i key={i} aria-hidden="true" className="cx-split-word" style={{ left: `${word.line.x / split.words!.width * 100}%`, top: `${word.line.y / split.words!.height * 100}%`, width: `${(word.line.width + word.line.height * .3) / split.words!.width * 100}%`, height: `${word.line.height * 1.3 / split.words!.height * 100}%`, transform: `translate(-50%,-50%) rotate(${word.line.angle}deg)` }} />)}
  </div>;
}

type SetSplit = (next: SplitEditing | ((value: SplitEditing) => SplitEditing)) => void;
export function SplitBar({ element, split, onSplit, onClose, elements, onChange }: { element: DesignElement; split: SplitEditing; onSplit: SetSplit; onClose: () => void; elements: () => DesignElement[]; onChange: (elements: DesignElement[], id?: string) => void }) {
  const [busy, setBusy] = useState(false), [redraw, setRedraw] = useState(false), [detail, setDetail] = useState(split.detail), job = useRef<AbortController>(undefined), latest = useRef({ busy, onClose, onSplit, element, words: split.words }); latest.current = { words: split.words, busy, onClose, onSplit, element };
  const { map, objects, mode, words } = split, texts = words?.lines.filter(word => word.on && word.text.trim()).length ?? 0, reading = useRef(0), showing = map?.mode, wanted = `${split.detail}/${mode ?? ''}`, looking = !map;
  useEffect(() => {
    let live = true;
    void import('./turnIntoActions').then(tools => tools.findObjects(latest.current.element, split.detail, mode)).then(found => { if (live) latest.current.onSplit(value => ({ ...value, map: found, objects: found.mode === 'objects' ? Array.from({ length: Math.min(MAX_OBJECTS, found.count) }, (_, i) => [i + 1]) : [] })); })
      .catch(error => { if (live) { toast.error(friendlyError(error, 'This picture could not be read. Try again.')); latest.current.onClose(); } });
    return () => { live = false; };
  }, [wanted]);
  useEffect(() => { if (detail === split.detail) return; const wait = window.setTimeout(() => latest.current.onSplit(value => ({ ...value, detail, map: undefined, objects: [] })), 220); return () => window.clearTimeout(wait); }, [detail, split.detail]);
  useEffect(() => { const key = (event: KeyboardEvent) => { if (event.key === 'Escape' && !latest.current.busy) { event.preventDefault(); event.stopPropagation(); latest.current.onClose(); } }; window.addEventListener('keydown', key, true); return () => { window.removeEventListener('keydown', key, true); job.current?.abort(); }; }, []);
  // The words are read once, quietly: the picture can be split without them.
  useEffect(() => { let live = true; if (latest.current.words) return; void import('./wordActions').then(tools => tools.readPictureWords(latest.current.element)).then(found => { if (live) latest.current.onSplit(value => ({ ...value, words: found })); }).catch(() => { if (live) latest.current.onSplit(value => ({ ...value, words: { lines: [], width: 1, height: 1 } })); }); return () => { live = false; }; }, []);
  const setWord = (at: number, patch: Partial<PictureWord>) => onSplit(value => value.words ? { ...value, words: { ...value.words, lines: value.words.lines.map((word, i) => i === at ? { ...word, ...patch } : word) } } : value);
  const rematch = async (at: number) => { const word = latest.current.words?.lines[at]; if (!word) return; const turn = ++reading.current, next = await import('./wordActions').then(tools => tools.matchWord(word)).catch(() => word); if (turn === reading.current && latest.current.words?.lines[at]?.text === word.text) setWord(at, { family: next.family, bold: next.bold }); };
  const choose = (next: 'objects' | 'areas') => { if (next !== showing) onSplit({ ...split, mode: next, map: undefined, objects: [] }); };
  const apply = async () => {
    if (!map || !objects.length && !texts || busy) return; const control = job.current = new AbortController(); setBusy(true);
    try {
      const [{ splitObjects }, { changeArea }] = await Promise.all([import('./turnIntoActions'), import('./areaEdit')]);
      const result = await splitObjects(element, map, objects, elements, redraw ? async (source, outline) => (await changeArea(source, { parts: outline.map(points => ({ kind: 'shape' as const, points })) }, 'Remove the blurred patch and continue the background behind it naturally, with nothing new added', control.signal)).content : undefined, split.words);
      if (control.signal.aborted) return;
      if (result.elements) { onClose(); onChange(result.elements, result.selectedId); } if (result.message) toast(result.message);
    } catch (error) { if (!control.signal.aborted && (error as Error)?.name !== 'AbortError') toast.error(friendlyError(error, 'This picture could not be split. Try again.')); }
    finally { if (!control.signal.aborted) setBusy(false); }
  };
  const count = objects.length, hint = looking ? 'Looking for objects…' : !map.count ? 'Nothing stood out. Try Colours.' : showing === 'objects' ? 'Tap to leave one out. Drag across to join.' : count ? 'Tap or drag over the next object.' : 'Drag over one object to pick it.';
  return <div {...chrome} role="group" aria-label="Split into objects" className="cx-crop-bar cx-area-bar" onPointerDown={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
    <fieldset disabled={busy} className="cx-area-bar__row">
      <div className="cx-crop-bar__group" role="group" aria-label="Find by"><button type="button" aria-pressed={showing === 'objects'} onClick={() => choose('objects')}>Objects</button><button type="button" aria-pressed={showing === 'areas'} onClick={() => choose('areas')}>Colours</button></div>
      <span className="cx-crop-bar__rule" /><Slide label="Detail" min={0} max={100} value={detail} onChange={setDetail} />
      <button type="button" disabled={count < 2} onClick={() => onSplit({ ...split, objects: [objects.flat()] })}><Combine size={15} /><span>Join all</span></button>
      <button type="button" aria-pressed={redraw} onClick={() => setRedraw(!redraw)}><Sparkles size={15} /><span>Redraw behind with AI</span></button>
    </fieldset>
    {(!words || words.lines.length > 0) && <fieldset disabled={busy} className="cx-area-bar__row cx-split-words"><span className="cx-area-bar__hint">{words ? 'Words' : 'Reading words…'}</span>
      {words?.lines.map((word, i) => <span key={i} className="cx-split-words__line" data-on={word.on || undefined}><button type="button" aria-pressed={word.on} aria-label={word.on ? `Keep “${word.text}” as a picture` : `Make “${word.text}” editable text`} onClick={() => setWord(i, { on: !word.on })}><Type size={14} /></button>
        <input aria-label="Words in the picture" value={word.text} size={Math.max(4, Math.min(24, word.text.length + 1))} maxLength={80} onChange={event => setWord(i, { text: event.target.value, on: Boolean(event.target.value.trim()) })} onBlur={() => void rematch(i)} style={{ fontFamily: `"${word.family}"`, fontWeight: word.bold ? 700 : 400 }} /></span>)}
      {words && <span className="cx-area-bar__hint">{texts ? 'These become text you can edit.' : 'Tap T to make them editable.'}</span>}</fieldset>}
    <div className="cx-area-bar__row"><span className="cx-area-bar__hint" role="status">{hint}</span><span className="cx-area-bar__gap" /><button type="button" onClick={onClose}>Cancel</button><button type="button" className="is-apply" disabled={busy || !map || !count && !texts} onClick={() => void apply()}>{busy ? 'Splitting…' : count > 1 && !texts ? `Split ${count} objects` : 'Split'}</button></div>
  </div>;
}
