import { useRef } from 'react';
import type { DesignElement } from '../PrintStudioEditor';
import { FLAT_TURN, isFlatTurn, MAX_TILT, turnPatch, TURN_PRESETS, turnQuad, type Turn3d } from '../../../lib/turn3d';
import { quadMap } from '../../../lib/designGeometry';
import { StudioRange } from './StudioControls';

/** A sheet with grid lines, turned the same way as the artwork. */
function Sheet({ turn, width = 48, height = 34, room = 80, tall = 64 }: { turn: Turn3d; width?: number; height?: number; room?: number; tall?: number }) {
  const { project } = quadMap(turnQuad(turn, width, height)), at = (x: number, y: number) => { const p = project({ x, y }); return `${((p.x - .5) * width + room / 2).toFixed(1)},${((p.y - .5) * height + tall / 2).toFixed(1)}`; };
  const edge = [at(0, 0), at(1, 0), at(1, 1), at(0, 1)].join(' ');
  return <svg viewBox={`0 0 ${room} ${tall}`} aria-hidden="true"><polygon points={edge} className="reshape-mesh__fill" />{[.25, .5, .75].map(t => <g key={t}><polyline points={`${at(t, 0)} ${at(t, 1)}`} className="reshape-mesh__line" /><polyline points={`${at(0, t)} ${at(1, t)}`} className="reshape-mesh__line" /></g>)}<polygon points={edge} className="reshape-mesh__edge" /></svg>;
}
const near = (a: Turn3d, b: Turn3d) => (['x', 'y', 'z', 'depth'] as const).every(key => Math.abs(a[key] - b[key]) < .5);
const held = (value: number) => Math.round(Math.max(-MAX_TILT, Math.min(MAX_TILT, value)));

/** Turns flat artwork in space: onto a wall, the floor or the side of a box. The angles stay on the artwork and can be changed at any time. */
export function Turn3dControls({ element, update }: { element: DesignElement; update: (patch: Partial<DesignElement>) => void }) {
  const turn = element.perspective && element.turn3d || FLAT_TURN, drag = useRef<{ x: number; y: number; from: Turn3d } | null>(null), latest = useRef({ element, update }); latest.current = { element, update };
  const set = (next: Turn3d) => { const { element: now, update: write } = latest.current; write(turnPatch(next, now.width, now.height)); };
  const frame = useRef(0), waiting = useRef<Turn3d | null>(null), later = (next: Turn3d) => { waiting.current = next; if (!frame.current) frame.current = requestAnimationFrame(() => { frame.current = 0; if (waiting.current) set(waiting.current); }); };
  const change = (patch: Partial<Turn3d>) => set({ ...turn, ...patch });
  return <>
    <div className="reshape-turn" role="group" tabIndex={0} aria-label="Drag to turn the artwork. Arrow keys also turn it."
      onPointerDown={event => { if (!event.isPrimary || event.button) return; event.preventDefault(); event.currentTarget.focus({ preventScroll: true }); event.currentTarget.setPointerCapture(event.pointerId); drag.current = { x: event.clientX, y: event.clientY, from: turn }; }}
      onPointerMove={event => { const start = drag.current; if (!start || !event.currentTarget.hasPointerCapture(event.pointerId)) return; later({ ...start.from, y: held(start.from.y + (event.clientX - start.x) * .6), x: held(start.from.x - (event.clientY - start.y) * .6) }); }}
      onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
      onKeyDown={event => { const step = ({ ArrowLeft: [-3, 0], ArrowRight: [3, 0], ArrowUp: [0, 3], ArrowDown: [0, -3] } as Record<string, number[]>)[event.key]; if (!step) return; event.preventDefault(); event.stopPropagation(); change({ y: held(turn.y + step[0]), x: held(turn.x + step[1]) }); }}>
      <Sheet turn={turn} width={76} height={Math.max(14, Math.min(70, 76 * element.height / Math.max(1, element.width)))} room={200} tall={100} /><small>Drag to turn</small>
    </div>
    <div className="reshape-tiles">
      <button type="button" aria-pressed={isFlatTurn(turn)} onClick={() => update({ perspective: undefined, turn3d: undefined })}><Sheet turn={FLAT_TURN} /><span>Flat</span></button>
      {TURN_PRESETS.map(preset => <button key={preset.id} type="button" aria-pressed={near(turn, preset.turn)} onClick={() => set(preset.turn)}><Sheet turn={preset.turn} /><span>{preset.label}</span></button>)}
    </div>
    <div className="reshape-sliders">
      <StudioRange label="Left or right" unit="°" min={-MAX_TILT} max={MAX_TILT} value={Math.round(turn.y)} onChange={y => change({ y })} />
      <StudioRange label="Up or down" unit="°" min={-MAX_TILT} max={MAX_TILT} value={Math.round(turn.x)} onChange={x => change({ x })} />
      <StudioRange label="Spin" unit="°" min={-180} max={180} value={Math.round(turn.z)} onChange={z => change({ z })} />
      {!isFlatTurn(turn) && <StudioRange label="Depth" min={0} max={100} value={turn.depth} onChange={depth => change({ depth })} />}
    </div>
    {!isFlatTurn(turn) && <button type="button" className="reshape-reset" onClick={() => update({ perspective: undefined, turn3d: undefined })}>Reset 3D turn</button>}
  </>;
}
