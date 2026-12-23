import { useRef } from 'react';
import { RotateCcw } from 'lucide-react';
import { ZIP_METALS, ZIP_TEETH, type GarmentDetail, type ZipTeeth } from '../../data/garmentDetails';
import { isZipAsDrawn, zipAsDrawnAgain } from '../../data/importedZips';
import './zip-look.css';

/** Two rows of teeth on their tape, drawn the way each type meshes. */
function TeethPicture({ type, tape, metal }: { type: ZipTeeth; tape: string; metal: string }) {
  const [pitch, bite, heavy] = type === 'metal' ? [6, 9, 3.4] : type === 'moulded' ? [9, 11, 5.4] : [3.6, 6, 1.6];
  const rows = Array.from({ length: Math.ceil(72 / pitch) }, (_, i) => i * pitch);
  return <svg viewBox="0 0 72 34" aria-hidden="true">
    <rect width="72" height="34" fill={type === 'concealed' ? '#E9E9E7' : tape}/>
    {type === 'concealed' ? <path d="M0 17H72" stroke="#3a3a3a" strokeWidth="1.6"/> : <g stroke={type === 'coil' ? '#4a4a4a' : metal} strokeWidth={heavy}>
      {rows.map(x => <path key={x} d={`M${x + heavy / 2} ${17 - bite + 1.5}v${bite}M${x + heavy / 2 + pitch / 2} ${17 - 1.5}v${bite}`}/>)}
    </g>}
  </svg>;
}

/** What people change on a zip first: how open it is, its type and its metal. */
export function ZipLookControls({ detail, draft, onChange, onDraft }: { detail: GarmentDetail; draft?: GarmentDetail | null; onChange: (patch: Partial<GarmentDetail>) => void; onDraft?: (draft: GarmentDetail | null) => void }) {
  const shown = draft?.id === detail.id ? draft : detail;
  const open = Math.round(Math.max(0, Math.min(1, shown.zipSliderPosition ?? 0)) * 100);
  // Sliding is a preview until the handle is let go, so it is one step to undo.
  const sliding = useRef<number | null>(null);
  const finish = () => { if (sliding.current === null) return; onChange({ zipSliderPosition: sliding.current }); sliding.current = null; onDraft?.(null); };
  const metal = ZIP_METALS.find(item => item.color === detail.hardware);
  const chooseType = (zipTeeth: ZipTeeth) => onChange({ zipTeeth, zipTeethColor: zipTeeth === 'coil' || zipTeeth === 'concealed' ? '#4A4A4A' : detail.hardware });
  const soft = detail.zipTeeth === 'coil' || detail.zipTeeth === 'concealed';
  return <section className="zip-look" aria-label="Zip">
    <div className="zip-look-row"><h4>Open</h4><output>{open}%</output></div>
    <input type="range" min="0" max="100" value={open} aria-label="How open the zip is" 
      onChange={event => { const zipSliderPosition = event.currentTarget.valueAsNumber / 100; if (!onDraft) { onChange({ zipSliderPosition }); return; } sliding.current = zipSliderPosition; onDraft({ ...detail, zipSliderPosition }); }}
      onPointerUp={finish} onKeyUp={finish} onBlur={finish}/>
    <div className="zip-look-buttons"><button type="button" aria-pressed={open === 0} onClick={() => onChange({ zipSliderPosition: 0 })}>Zip up</button><button type="button" aria-pressed={open === 100} onClick={() => onChange({ zipSliderPosition: 1 })}>Open fully</button></div>
    <p>You can also drag the zip on the garment.</p>
    <h4>Zip type</h4>
    <div className="zip-look-types" role="group" aria-label="Zip type">{ZIP_TEETH.map(type => <button key={type.id} type="button" aria-pressed={detail.zipTeeth === type.id} onClick={() => chooseType(type.id)}><TeethPicture type={type.id} tape={detail.fill} metal={detail.hardware}/><span>{type.label}</span></button>)}</div>
    <div className="zip-look-row"><h4>Metal</h4><output>{metal?.label ?? (detail.hardware.toUpperCase() === '#FFFFFF' ? 'White' : 'Custom')}</output></div>
    <div className="zip-look-metals" role="group" aria-label="Metal finish">{ZIP_METALS.map(item => <button key={item.id} type="button" aria-label={item.label} aria-pressed={metal?.id === item.id} onClick={() => onChange({ hardware: item.color, zipSliderColor: item.color, zipPullColor: item.color, ...(soft ? {} : { zipTeethColor: item.color }) })}><i style={{ background: item.color }}/></button>)}</div>
    {detail.zipAsDrawn && !isZipAsDrawn(detail) && <button type="button" className="zip-look-reset" onClick={() => onChange(zipAsDrawnAgain(detail))}><RotateCcw size={13}/>Back to the original drawing</button>}
  </section>;
}
