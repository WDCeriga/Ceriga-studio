import { RotateCcw, Ruler } from 'lucide-react';
import { FABRIC_FINISHES, fabricLookEdited, fabricLookSummary, setFabricLook, withLook, type FabricAssignments, type FabricLook, type GarmentFabric } from '../../../data/garmentFabrics';
import './fabric-look.css';

/** Directions that read on a knit or weave: straight, bias and crosswise. */
const ANGLES = [0, 45, 90, 135];

/**
 * Fabric look: change how the chosen fabric looks (size, depth, direction, finish). The edit applies wherever this
 * fabric is used, shows on the canvas straight away, and goes into Real view and the tech pack as real sizes.
 */
export function FabricLookEditor({ fabric, assignments, onChange }: { fabric: GarmentFabric; assignments: FabricAssignments; onChange: (next: FabricAssignments) => void }) {
  const look: FabricLook = assignments.looks?.[fabric.id] ?? {};
  const set = (patch: Partial<FabricLook>) => onChange(setFabricLook(assignments, fabric.id, { ...look, ...patch }));
  const scale = look.scale ?? 1, depth = look.depth ?? 1, angle = look.angle ?? 0, finish = look.finish ?? 'standard';
  const summary = fabricLookSummary(withLook(fabric, look) ?? fabric), edited = fabricLookEdited(look);
  return (
    <details className="material-section-disclosure fl">
      <summary><span className="fl-title">Fabric look<small>Advanced · {fabric.name}</small>{edited && <em>Edited</em>}</span></summary>
      <p className="fl-group">Texture</p>
      <div className="fl-row">
        <label htmlFor="fl-scale">Size</label>
        <input id="fl-scale" className="fl-slider" type="range" min={25} max={300} step={5} value={Math.round(scale * 100)} style={{ '--fl-fill': `${(scale * 100 - 25) / 2.75}%` } as React.CSSProperties} onChange={(e) => set({ scale: Number(e.target.value) / 100 })} />
        <output>{Math.round(scale * 100)}%</output>
      </div>
      <div className="fl-row">
        <label htmlFor="fl-depth">Depth</label>
        <input id="fl-depth" className="fl-slider" type="range" min={0} max={250} step={5} value={Math.round(depth * 100)} style={{ '--fl-fill': `${depth * 40}%` } as React.CSSProperties} onChange={(e) => set({ depth: Number(e.target.value) / 100 })} />
        <output>{Math.round(depth * 100)}%</output>
      </div>
      <div className="fl-row">
        <span>Direction</span>
        <div className="fl-seg" role="radiogroup" aria-label="Fabric direction">
          {ANGLES.map((a) => <button key={a} type="button" role="radio" aria-checked={angle === a} onClick={() => set({ angle: a })}><i style={{ transform: `rotate(${a}deg)` }} aria-hidden="true" /><span>{a}°</span></button>)}
        </div>
      </div>
      <p className="fl-group">Finish</p>
      <div className="fl-finish" role="radiogroup" aria-label="Fabric finish">
        {FABRIC_FINISHES.map((f) => <button key={f.id} type="button" role="radio" aria-checked={finish === f.id} onClick={() => set({ finish: f.id })}><b>{f.label}</b><small>{f.note}</small></button>)}
      </div>
      {(summary || edited) && <div className="fl-foot">
        {summary && <p className="fl-size"><Ruler size={13} aria-hidden="true" /><span>{summary.charAt(0).toUpperCase() + summary.slice(1)}</span></p>}
        {edited && <button type="button" className="fl-reset" onClick={() => onChange(setFabricLook(assignments, fabric.id, undefined))}><RotateCcw size={12} aria-hidden="true" />Reset</button>}
      </div>}
    </details>
  );
}
