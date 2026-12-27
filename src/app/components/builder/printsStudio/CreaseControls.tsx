import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { Trash2 } from 'lucide-react';
import { CREASE_LIMIT, clamp, newCrease, type Crease } from '../../../lib/surfaceTexture';

/** One slider row: `draft` while it moves, then the finished value once. */
export function Slide({ label, name, value, min, max, step = 1, unit = '', onChange }: { label: string; name: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (value: number, draft: boolean) => void }) {
  const moving = useRef(false);
  const finish = (input: HTMLInputElement) => { if (!moving.current) return; moving.current = false; onChange(Number(input.value), false); };
  return <label className="as-slide"><span>{label}</span><input type="range" aria-label={name} min={min} max={max} step={step} value={value} onChange={event => { moving.current = true; onChange(Number(event.target.value), true); }} onPointerUp={event => finish(event.currentTarget)} onKeyUp={event => finish(event.currentTarget)} onBlur={event => finish(event.currentTarget)} /><output>{value}{unit}</output></label>;
}

type End = 'start' | 'end';
const atEdge = (value: number) => value <= 0 || value >= 100;
const tidy = (value: number) => Math.round(value * 10) / 10;
/** An end pulled to the side of the canvas runs just off it, so the fold reaches the paper's edge. */
const place = (value: number) => tidy(value <= 1.2 ? -2 : value >= 98.8 ? 102 : value);
/** Moves the whole fold; an end that runs off the canvas keeps doing so. */
function shift(crease: Crease, dx: number, dy: number): Crease {
  const held = (a: number, b: number, by: number) => { const free = [a, b].filter(value => !atEdge(value)); if (!free.length) return 0; return clamp(by, 1 - Math.min(...free), 99 - Math.max(...free)); };
  const x = held(crease.x1, crease.x2, dx), y = held(crease.y1, crease.y2, dy), move = (value: number, by: number) => atEdge(value) ? value : tidy(value + by);
  return { ...crease, x1: move(crease.x1, x), x2: move(crease.x2, x), y1: move(crease.y1, y), y2: move(crease.y2, y) };
}
function pull(crease: Crease, end: End, x: number, y: number): Crease {
  const other = end === 'start' ? { x: crease.x2, y: crease.y2 } : { x: crease.x1, y: crease.y1 };
  let nx = place(x), ny = place(y);
  // Nearly level or upright lines settle straight.
  if (Math.abs(ny - other.y) < 1 && !atEdge(ny)) ny = other.y;
  if (Math.abs(nx - other.x) < 1 && !atEdge(nx)) nx = other.x;
  if (Math.hypot(nx - other.x, ny - other.y) < 4) return crease;
  return end === 'start' ? { ...crease, x1: nx, y1: ny } : { ...crease, x2: nx, y2: ny };
}

/** The fold lines over the artwork itself: drag a line to move it, or an end to turn it. */
function CreaseOverlay({ creases, chosen, choose, change, remove }: { creases: Crease[]; chosen: number; choose: (index: number) => void; change: (creases: Crease[], draft: boolean) => void; remove: (index: number) => void }) {
  const frame = useRef<HTMLDivElement>(null), drag = useRef<{ index: number; end: End | null; x: number; y: number; from: Crease; last: Crease[] } | null>(null), [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    let request = 0;
    // The canvas zooms and pans on its own, so the lines follow wherever it is.
    const follow = () => {
      const board = [...document.querySelectorAll<HTMLElement>('[data-asset-artboard]')].find(node => node.getBoundingClientRect().width > 20), box = board?.getBoundingClientRect(), node = frame.current;
      if (node) {
        node.style.display = box ? '' : 'none';
        if (box) { node.style.transform = `translate(${box.left}px,${box.top}px)`; node.style.width = `${box.width}px`; node.style.height = `${box.height}px`; setSize(old => Math.abs(old.width - box.width) < .5 && Math.abs(old.height - box.height) < .5 ? old : { width: box.width, height: box.height }); }
      }
      request = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(request);
  }, []);
  const point = (event: PointerEvent) => { const box = frame.current!.getBoundingClientRect(); return { x: (event.clientX - box.left) / box.width * 100, y: (event.clientY - box.top) / box.height * 100 }; };
  const begin = (event: PointerEvent, index: number, end: End | null) => { event.preventDefault(); event.stopPropagation(); (event.currentTarget as Element).setPointerCapture(event.pointerId); choose(index); drag.current = { index, end, ...point(event), from: creases[index]!, last: creases }; };
  const move = (event: PointerEvent) => {
    const held = drag.current; if (!held) return;
    const at = point(event), next = held.end ? pull(held.from, held.end, at.x, at.y) : shift(held.from, at.x - held.x, at.y - held.y);
    held.last = creases.map((crease, i) => i === held.index ? next : crease); change(held.last, true);
  };
  const stop = () => { const held = drag.current; drag.current = null; if (held && held.last[held.index] !== held.from) change(held.last, false); };
  const nudge = (event: KeyboardEvent, index: number, end: End | null) => {
    const step = event.shiftKey ? 5 : 1, by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); event.stopPropagation(); remove(index); return; }
    if (!by) return;
    event.preventDefault(); event.stopPropagation();
    const crease = creases[index]!, next = end ? pull(crease, end, (end === 'start' ? crease.x1 : crease.x2) + by[0]!, (end === 'start' ? crease.y1 : crease.y2) + by[1]!) : shift(crease, by[0]!, by[1]!);
    change(creases.map((row, i) => i === index ? next : row), false);
  };
  const x = (value: number) => value / 100 * size.width, y = (value: number) => value / 100 * size.height, on = (value: number, reach: number) => clamp(value, 7, reach - 7), hold = { onPointerMove: move, onPointerUp: stop, onPointerCancel: stop, onLostPointerCapture: stop };
  return createPortal(<div ref={frame} className="as-creases" data-guide-handle=""><svg width={size.width} height={size.height} aria-label="Crease positions">
    {creases.map((crease, index) => { const active = index === chosen, line = { x1: x(crease.x1), y1: y(crease.y1), x2: x(crease.x2), y2: y(crease.y2) }; return <g key={index} data-active={active || undefined}>
      <line className="as-crease-halo" {...line} /><line className="as-crease-line" {...line} />
      <line className="as-crease-hit" {...line} role="button" tabIndex={0} aria-label={`Move crease ${index + 1}`} onPointerDown={event => begin(event, index, null)} onFocus={() => choose(index)} onKeyDown={event => nudge(event, index, null)} {...hold} />
      {active && (['start', 'end'] as const).map(end => <circle key={end} r={6} cx={on(end === 'start' ? line.x1 : line.x2, size.width)} cy={on(end === 'start' ? line.y1 : line.y2, size.height)} role="button" tabIndex={0} aria-label={`Turn crease ${index + 1} from its ${end}`} onPointerDown={event => begin(event, index, end)} onKeyDown={event => nudge(event, index, end)} {...hold} />)}
    </g>; })}
  </svg></div>, document.body);
}

const STARTS = [{ label: 'Across', crease: {} }, { label: 'Down', crease: { x1: 50, y1: -2, x2: 50, y2: 102 } }, { label: 'Diagonal', crease: { x1: -2, y1: 25, x2: 102, y2: 75 } }] as const;
/** Every crease of one surface: add, place on the canvas, shape and remove. */
export function CreaseControls({ name, creases, onChange }: { name: string; creases: Crease[]; onChange: (creases: Crease[], draft: boolean) => void }) {
  const [picked, setPicked] = useState(0), chosen = Math.min(picked, creases.length - 1), crease = creases[chosen];
  const add = (patch: Partial<Crease>) => {
    const next = newCrease(patch), down = next.x1 === next.x2, key = down ? 'x1' : 'y1', busy = (value: number) => creases.some(row => (row.x1 === row.x2) === down && Math.abs(row[key] - value) < 5);
    // A second fold lands beside the first one, never on top of it.
    const by = [0, 16, -16, 32, -32, 8, -8, 24, -24, 40, -40].find(step => !busy(next[key] + step)) ?? 0;
    setPicked(creases.length); onChange([...creases, down ? { ...next, x1: next.x1 + by, x2: next.x2 + by } : { ...next, y1: next.y1 + by, y2: next.y2 + by }], false);
  };
  const remove = (index: number) => { setPicked(Math.max(0, index - 1)); onChange(creases.filter((_, i) => i !== index), false); };
  const slide = (key: 'depth' | 'width' | 'wear' | 'wobble', label: string) => <Slide key={key} label={label} name={`${name} crease ${label.toLowerCase()}`} min={0} max={100} unit="%" value={crease![key]} onChange={(value, draft) => onChange(creases.map((row, i) => i === chosen ? { ...row, [key]: value } : row), draft)} />;
  return <div className="as-crease-box" role="group" aria-label={`${name} creases`}>
    <h4>Creases</h4>
    <div className="as-chips">{creases.map((_, index) => <button key={index} type="button" aria-pressed={index === chosen} aria-label={`Crease ${index + 1}`} onClick={() => setPicked(index)}>{index + 1}</button>)}{creases.length < CREASE_LIMIT && STARTS.map(start => <button key={start.label} type="button" className="as-chip-add" aria-label={`Add a crease: ${start.label.toLowerCase()}`} onClick={() => add(start.crease)}>+ {start.label}</button>)}</div>
    {crease && <><div className="as-slides">{slide('depth', 'Depth')}{slide('width', 'Spread')}{slide('wear', 'Cracking')}{slide('wobble', 'Waviness')}</div>
      <div className="as-row"><button type="button" className="as-small" onClick={() => remove(chosen)}><Trash2 size={12} />Remove crease</button></div>
      <p className="as-hint">Drag a crease on the canvas to move it. Drag an end to turn it.</p>
      <CreaseOverlay creases={creases} chosen={chosen} choose={setPicked} change={onChange} remove={remove} /></>}
  </div>;
}
