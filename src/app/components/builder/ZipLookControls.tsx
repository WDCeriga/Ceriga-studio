import { useRef } from 'react';
import { RotateCcw } from 'lucide-react';
import { isMetalPull, softTeeth, ZIP_METALS, ZIP_TEETH, zipTypeThumbnail, type GarmentDetail, type ZipTeeth } from '../../data/garmentDetails';
import { isZipAsDrawn, zipAsDrawnAgain } from '../../data/importedZips';
import './zip-look.css';

/** What people change on a zip first: how open it is, its type and its metal. */
export function ZipLookControls({ detail, draft, onChange, onDraft }: { detail: GarmentDetail; draft?: GarmentDetail | null; onChange: (patch: Partial<GarmentDetail>) => void; onDraft?: (draft: GarmentDetail | null) => void }) {
  const shown = draft?.id === detail.id ? draft : detail;
  const open = Math.round(Math.max(0, Math.min(1, shown.zipSliderPosition ?? 0)) * 100);
  // Sliding is a preview until the handle is let go, so it is one step to undo.
  const sliding = useRef<number | null>(null);
  const finish = () => { if (sliding.current === null) return; onChange({ zipSliderPosition: sliding.current }); sliding.current = null; onDraft?.(null); };
  const metal = ZIP_METALS.find(item => item.color === detail.hardware);
  const teethFor = (type: ZipTeeth) => type === 'crystal' ? '#DDE8EE' : softTeeth(type) ? '#4A4A4A' : detail.hardware;
  const type = detail.zipTeeth ?? 'metal';
  const ownTeeth = softTeeth(type) || type === 'crystal';
  return <section className="zip-look" aria-label="Zip">
    <div className="zip-look-row"><h4>Open</h4><output>{open}%</output></div>
    <input type="range" min="0" max="100" value={open} aria-label="How open the zip is" 
      onChange={event => { const zipSliderPosition = event.currentTarget.valueAsNumber / 100; if (!onDraft) { onChange({ zipSliderPosition }); return; } sliding.current = zipSliderPosition; onDraft({ ...detail, zipSliderPosition }); }}
      onPointerUp={finish} onKeyUp={finish} onBlur={finish}/>
    <div className="zip-look-buttons"><button type="button" aria-pressed={open === 0} onClick={() => onChange({ zipSliderPosition: 0 })}>Zip up</button><button type="button" aria-pressed={open === 100} onClick={() => onChange({ zipSliderPosition: 1 })}>Open fully</button></div>
    <p>You can also drag the zip on the garment.</p>
    <h4>Zip type</h4>
    <div className="zip-look-types" role="group" aria-label="Zip type">{ZIP_TEETH.map(item => <button key={item.id} type="button" aria-pressed={type === item.id} onClick={() => onChange({ zipTeeth: item.id, zipTeethColor: teethFor(item.id) })}><img alt="" src={`data:image/svg+xml,${encodeURIComponent(zipTypeThumbnail(detail, item.id, type === item.id ? detail.zipTeethColor ?? teethFor(item.id) : teethFor(item.id)))}`}/><span>{item.label}</span><small>{item.hint}</small></button>)}</div>
    <div className="zip-look-row"><h4>Metal</h4><output>{metal?.label ?? (detail.hardware.toUpperCase() === '#FFFFFF' ? 'White' : 'Custom')}</output></div>
    <div className="zip-look-metals" role="group" aria-label="Metal finish">{ZIP_METALS.map(item => <button key={item.id} type="button" aria-label={item.label} aria-pressed={metal?.id === item.id} onClick={() => onChange({ hardware: item.color, zipSliderColor: item.color, ...(isMetalPull(detail.zipPullMaterial) ? { zipPullColor: item.color } : {}), ...(ownTeeth ? {} : { zipTeethColor: item.color }) })}><i style={{ background: item.color }}/></button>)}</div>
    {detail.zipAsDrawn && !isZipAsDrawn(detail) && <button type="button" className="zip-look-reset" onClick={() => onChange(zipAsDrawnAgain(detail))}><RotateCcw size={13}/>Back to the original drawing</button>}
  </section>;
}
