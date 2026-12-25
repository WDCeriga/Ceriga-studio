import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { PaintInput } from '../../PrintStudioColorPopover';
import { StudioRange } from '../../shell/StudioControls';
import { activeMesh, COLOUR_FIELD_PRESETS, colourFieldCss, newFieldPoint, type ColourField, type ColourFieldPoint } from '../geometry/colourField';
import { parseField } from '../../../../lib/colourFieldSetting';
import { MeshColours, MeshSwitch } from './MeshColours';
import './colour-field.css';

/** Freeform gradient for anything that takes an effect: drag the colours on a small map of the artwork. */
export function ColourFieldPad({ value, onChange }: { value: unknown; onChange: (value: string) => void }) {
  const field = parseField(value), [draft, setDraft] = useState<ColourField | null>(null), shown = draft ?? field, [picked, setPicked] = useState<string | null>(null);
  const active = shown.points.find(item => item.id === picked) ?? shown.points[0], save = (next: ColourField) => onChange(JSON.stringify(next));
  const set = (patch: Partial<ColourFieldPoint>) => save({ ...field, points: field.points.map(item => item.id === active.id ? { ...item, ...patch } : item) });
  const preset = COLOUR_FIELD_PRESETS.find(item => JSON.stringify(item.field) === JSON.stringify(field))?.id;
  const drag = (event: React.PointerEvent<HTMLButtonElement>, id: string) => {
    event.preventDefault(); event.stopPropagation(); setPicked(id);
    const node = event.currentTarget, pad = node.parentElement!.getBoundingClientRect(); let next = field; node.setPointerCapture(event.pointerId);
    const move = (e: PointerEvent) => { next = { ...field, points: field.points.map(item => item.id === id ? { ...item, x: Math.round(Math.max(0, Math.min(100, (e.clientX - pad.left) / pad.width * 100))), y: Math.round(Math.max(0, Math.min(100, (e.clientY - pad.top) / pad.height * 100))) } : item) }; setDraft(next); };
    // The artwork itself updates once the colour is let go, so dragging stays smooth.
    const end = () => { node.removeEventListener('pointermove', move); node.removeEventListener('pointerup', end); node.removeEventListener('pointercancel', end); setDraft(null); if (next !== field) save(next); };
    node.addEventListener('pointermove', move); node.addEventListener('pointerup', end); node.addEventListener('pointercancel', end);
  };
  const kind = <MeshSwitch field={field} onChange={next => { save(next); setPicked(null); }} />, meshPoint = Number(/^mesh-(\d+)$/.exec(picked ?? '')?.[1] ?? 4);
  if (activeMesh(field)) return <div className="cx-field-pad">{kind}<MeshColours map field={field} active={meshPoint} onActive={index => setPicked(`mesh-${index}`)} onChange={save} /></div>;
  return <div className="cx-field-pad">
    {kind}
    <div className="cx-field-presets" role="group" aria-label="Colour looks">{COLOUR_FIELD_PRESETS.map(item => <button key={item.id} type="button" aria-pressed={preset === item.id} onClick={() => { save(item.field); setPicked(null); }}><span style={{ background: colourFieldCss(item.field) }} /><small>{item.label}</small></button>)}</div>
    <div className="cx-field-map" style={{ background: colourFieldCss(shown) }} role="group" aria-label="Colour positions">{shown.points.map((item, i) => <button key={item.id} type="button" aria-label={`Colour ${i + 1}. Drag to move`} aria-pressed={item.id === active.id} style={{ left: `${item.x}%`, top: `${item.y}%`, background: item.colour }} onPointerDown={event => drag(event, item.id)} onClick={() => setPicked(item.id)}
      onKeyDown={event => { const step = ({ ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] } as Record<string, number[]>)[event.key]; if (!step) return; event.preventDefault(); event.stopPropagation(); save({ ...field, points: field.points.map(p => p.id === item.id ? { ...p, x: Math.max(0, Math.min(100, p.x + step[0])), y: Math.max(0, Math.min(100, p.y + step[1])) } : p) }); }} />)}</div>
    <div className="cx-field-well"><span>Background</span><PaintInput className="cx-ink-swatch" ariaLabel="Background colour" value={field.base} onChange={event => save({ ...field, base: event.target.value })} /></div>
    <div className="cx-field-well"><span>This colour</span><PaintInput className="cx-ink-swatch" ariaLabel="Colour of this point" value={active.colour} onChange={event => set({ colour: event.target.value })} /></div>
    <StudioRange label="Size" min={2} max={160} value={Math.round(active.size)} onChange={size => set({ size })} />
    <StudioRange label="Softness" min={0} max={100} value={active.softness} onChange={softness => set({ softness })} />
    <div className="cx-field-actions"><button type="button" className="studio-outline-action" disabled={field.points.length >= 12} onClick={() => { const next = newFieldPoint(field, crypto.randomUUID()); save({ ...field, points: [...field.points, next] }); setPicked(next.id); }}><Plus size={14} />Add colour</button><button type="button" className="studio-outline-action" disabled={field.points.length < 2} onClick={() => { save({ ...field, points: field.points.filter(item => item.id !== active.id) }); setPicked(null); }}><Trash2 size={14} />Remove</button></div>
  </div>;
}
