import { useState } from 'react';
import { PaintInput } from '../../PrintStudioColorPopover';
import { activeMesh, asMesh, asPoints, colourFieldCss, type ColourField } from '../geometry/colourField';
import { MESH_PRESETS, MESH_SIZES, meshHref, meshLines, moveMeshPoint, resizeMesh, type ColourMesh } from '../geometry/colourMesh';

/** Loose points, or a mesh. Each keeps its own colours, so you can go back and forth. */
export function MeshSwitch({ field, width, height, onChange }: { field: ColourField; width?: number; height?: number; onChange: (field: ColourField) => void }) {
  const mesh = Boolean(activeMesh(field));
  return <div className="cx-field-seg" role="group" aria-label="Kind of blend"><button type="button" aria-pressed={!mesh} onClick={() => { if (mesh) onChange(asPoints(field)); }}>Points</button><button type="button" aria-pressed={mesh} onClick={() => { if (!mesh) onChange(asMesh(field, width, height)); }}>Mesh</button></div>;
}
export function MeshLines({ mesh, place = p => p }: { mesh: ColourMesh; place?: (point: { x: number; y: number }) => { x: number; y: number } }) {
  const lines = meshLines(mesh).map(line => line.map(place).map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join('')).join('');
  return <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path className="cx-mesh-line is-under" d={lines} /><path className="cx-mesh-line" d={lines} /></svg>;
}

/** A grid of colours. Shapes are edited on the canvas; effects also get a small map to drag on. */
export function MeshColours({ field, active, onActive, onChange, map }: { field: ColourField; active: number; onActive: (index: number) => void; onChange: (field: ColourField) => void; map?: boolean }) {
  const mesh = activeMesh(field)!, [draft, setDraft] = useState<ColourMesh | null>(null), shown = draft ?? mesh, at = Math.min(active, mesh.points.length - 1);
  const save = (next: ColourMesh) => onChange({ ...field, as: 'mesh', mesh: next }), preset = MESH_PRESETS.find(item => JSON.stringify(item.mesh) === JSON.stringify(mesh))?.id;
  const drag = (event: React.PointerEvent<HTMLButtonElement>, index: number) => {
    event.preventDefault(); event.stopPropagation(); onActive(index);
    const node = event.currentTarget, pad = node.parentElement!.getBoundingClientRect(); let next = mesh; node.setPointerCapture(event.pointerId);
    const move = (e: PointerEvent) => { next = moveMeshPoint(mesh, index, Math.round((e.clientX - pad.left) / pad.width * 100), Math.round((e.clientY - pad.top) / pad.height * 100)); setDraft(next); };
    // The artwork itself updates once the colour is let go, so dragging stays smooth.
    const end = () => { node.removeEventListener('pointermove', move); node.removeEventListener('pointerup', end); node.removeEventListener('pointercancel', end); setDraft(null); if (next !== mesh) save(next); };
    node.addEventListener('pointermove', move); node.addEventListener('pointerup', end); node.addEventListener('pointercancel', end);
  };
  return <>
    <div className="cx-field-presets" role="group" aria-label="Mesh looks">{MESH_PRESETS.map(item => <button key={item.id} type="button" aria-pressed={preset === item.id} onClick={() => save(structuredClone(item.mesh))}><span style={{ background: `center/100% 100% url(${meshHref(item.mesh)})` }} /><small>{item.label}</small></button>)}</div>
    {map && <div className="cx-field-map" style={{ background: colourFieldCss({ ...field, as: 'mesh', mesh: shown }) }} role="group" aria-label="Colour positions"><MeshLines mesh={shown} />{shown.points.map((item, i) => <button key={i} type="button" aria-label={`Colour ${i + 1}. Drag to move`} aria-pressed={i === at} style={{ left: `${item.x}%`, top: `${item.y}%`, background: item.colour }} onPointerDown={event => drag(event, i)} onClick={() => onActive(i)}
      onKeyDown={event => { const step = ({ ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] } as Record<string, number[]>)[event.key]; if (!step) return; event.preventDefault(); event.stopPropagation(); save(moveMeshPoint(mesh, i, item.x + step[0], item.y + step[1])); }} />)}</div>}
    {!map && <div className="cx-mesh-grid" role="group" aria-label="Mesh colours" style={{ gridTemplateColumns: `repeat(${mesh.size}, auto)` }}>{mesh.points.map((item, i) => <button key={i} type="button" aria-label={`Colour ${i + 1}`} aria-pressed={i === at} style={{ background: item.colour }} onClick={() => onActive(i)} />)}</div>}
    <div className="cx-field-well"><span>This colour</span><PaintInput className="cx-ink-swatch" ariaLabel="Colour of this point" value={mesh.points[at].colour} onChange={event => { const colour = event.target.value; if (/^#[0-9a-f]{6}$/i.test(colour)) save({ ...mesh, points: mesh.points.map((item, i) => i === at ? { ...item, colour } : item) }); }} /></div>
    <div className="cx-field-seg" role="group" aria-label="Mesh detail">{MESH_SIZES.map(size => <button key={size} type="button" aria-pressed={mesh.size === size} onClick={() => { save(resizeMesh(mesh, size)); onActive(Math.floor(size * size / 2)); }}>{size} × {size}</button>)}</div>
  </>;
}
