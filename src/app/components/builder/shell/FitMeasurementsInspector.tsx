import {MEASUREMENT_HOW_TO} from '../../../lib/measurementHowTo';
import {labelLetter,labelName,measurementLabelsForPresets} from '../../../lib/measurementLabels';
import type {CustomMeasurement} from '../../../lib/customMeasurements';
import {baseSize} from '../../../lib/measurementGrading';
import type {ReactNode} from 'react';
import './fit-measurements.css';
import {MobileSectionTools} from './MobileToolTabs';
import {MeasurementGuidesToggle} from './MeasurementGuidesToggle';
import {AdvancedSizingEditor,type SizingActions} from './AdvancedSizingEditor';
import {MeasurementValueField,NewSegmentedControl} from './MeasurementEditors';
import {type MeasurementGrading} from '../../../lib/measurementGrading';
import {BuilderSheet,useResponsiveBuilder,useBuilderWidth,useMeasurementSwipe} from './responsiveBuilder';
import {ChevronUp,Minus,Plus,ChevronLeft,ChevronRight} from 'lucide-react';
import {getMeasurementTolerance} from '../../../lib/measurementTolerances';
import { ChevronDown, Plus as PlusIcon, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatMeasurementDisplay, measurementUnitLabel, type MeasurementUnit } from '../../../lib/measurements';
import { type MeasurementGuideId } from '../measurementGuides';
import regularThumbnail from '../../../../assets/studio-tshirt/fit-thumbnails/regular.svg';
import slimThumbnail from '../../../../assets/studio-tshirt/fit-thumbnails/slim.svg';
import boxyThumbnail from '../../../../assets/studio-tshirt/fit-thumbnails/boxy.svg';
import oversizedThumbnail from '../../../../assets/studio-tshirt/fit-thumbnails/oversized.svg';
import {VisualOptionGrid,FitSilhouette,PresetArt} from '../design-system';
import {FIT_SILHOUETTES,type FitSilhouetteId} from '../design-system/fitSilhouettes';
const sizes = ['xs', 's', 'm', 'l', 'xl', 'xxl'];
export type MeasurementPanelActions = {
  /** Measurements that redraw the garment. The rest are for the factory. */
  shaping?: readonly string[];
  custom?: CustomMeasurement[];
  onAddCustom?: () => void;
  onCustomChange?: (id: string, patch: Partial<Pick<CustomMeasurement, 'name' | 'howTo'>>) => void;
  onCustomRemove?: (id: string) => void;
  onOpenSizes?: () => void;
  onOpenImport?: () => void;
  /** Hats, bags and trousers have no slim or oversized cut to choose. */
  noFit?: boolean;
  /** An uploaded jacket has no T-shirt silhouettes to choose from, so its fits are named. */
  fitWords?: boolean;
  oneSize?: boolean;
  /** Where the first numbers came from. */
  note?: string;
};
export function FitMeasurementsInspector({
  onFitPreview,
  shoulderControls,
  guidesVisible=true,onGuidesVisibleChange,
  advanced = false,notes,onNotesChange,grading,sizingActions,
  fit,
  hoodie = false,
  fitChoices,
  presets,
  measurements,
  onFitChange,
  onMeasurementChange,
  measurementUnit,
  onMeasurementUnitChange,
  highlightedMeasurementId,
  onHighlight, measurementTolerances={}, onToleranceChange, panel: actions = {}
}: {
  panel?: MeasurementPanelActions;
  onFitPreview?:(fit:string|null)=>void;
  shoulderControls?:ReactNode;
  guidesVisible?:boolean;onGuidesVisibleChange?:(value:boolean)=>void;
  measurementTolerances?:Record<string,Record<string,string>>;
  onToleranceChange?:(id:string,size:string,value:string)=>void;
  grading?:MeasurementGrading;sizingActions?:SizingActions;notes?:string;onNotesChange?:(value:string)=>void;advanced?: boolean;
  fit: string;
  hoodie?: boolean;
  fitChoices: readonly {
    id: string;
    name: string;
    thumbnail?: string;
  }[];
  presets: Record<string, Record<string, string>>;
  measurements: Record<string, Record<string, string>>;
  onFitChange: (v: string) => void;
  onMeasurementChange: (id: string, size: string, v: string) => void;
  measurementUnit: MeasurementUnit;
  onMeasurementUnitChange: (u: MeasurementUnit) => void;
  highlightedMeasurementId?: string | null;
  onHighlight: (id: MeasurementGuideId | null) => void;
}) {
 const measurementLabels = measurementLabelsForPresets(presets, actions.custom);
  // Open the highlighted row; garments without chest width (Joggers) fall back to their first measurement.
  const [expanded, setExpanded] = useState<string | null>(() => { const want = highlightedMeasurementId ?? 'chestWidth'; return measurementLabels.some(m => m.id === want) ? want : measurementLabels[0]?.id ?? null; });
  const {size,setSize,panel:sheet,setPanel:setSheet,inspectorSnap,setInspectorSnap}=useResponsiveBuilder();const width=useBuilderWidth();const phone=width<768;const tablet=width>=768&&width<1200;
  const coreRef=useRef<HTMLDivElement>(null);
  const revealedMeasurement=useRef(highlightedMeasurementId);
  // Typing in a row's number must not open it: the list would move under the pointer.
  const typing=useRef(false);
  useEffect(() => {
    if(!highlightedMeasurementId)return;
    if(typing.current){typing.current=false;revealedMeasurement.current=highlightedMeasurementId;return}
    // A highlight this garment doesn't have (Joggers have no chest width) opens the first row instead.
    setExpanded(measurementLabels.some(m=>m.id===highlightedMeasurementId)?highlightedMeasurementId:measurementLabels[0]?.id??null);
    // Only reveal on an actual selection change, so the panel still opens at the top (fit choices).
    if(revealedMeasurement.current===highlightedMeasurementId)return;
    revealedMeasurement.current=highlightedMeasurementId;
    // Selecting a measurement on the canvas must reveal its row: the list sits far down the inspector.
    const frame=requestAnimationFrame(()=>{
      const row=coreRef.current?.querySelector<HTMLElement>(`[data-measure-id="${highlightedMeasurementId}"]`);
      const scroller=row?.closest<HTMLElement>('.builder-inspector');
      if(!row||!scroller)return;
      const r=row.getBoundingClientRect(),s=scroller.getBoundingClientRect();
      if(r.top>=s.top+8&&r.bottom<=s.bottom-8)return;
      const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      scroller.scrollTo({top:scroller.scrollTop+(r.top-s.top)-24,behavior:reduce?'auto':'smooth'});
    });
    return()=>cancelAnimationFrame(frame);
  }, [highlightedMeasurementId]);
  useEffect(()=>{const reveal=()=>{setInspectorSnap('peek');setSheet(null)};window.addEventListener('ceriga-measure-selected',reveal);return()=>window.removeEventListener('ceriga-measure-selected',reveal)},[]);
 const [flash,setFlash]=useState(false);
  const currentRevision=JSON.stringify([highlightedMeasurementId,measurements[highlightedMeasurementId||'chestWidth']?.[size]]);
  const previousRevision=useRef(currentRevision);
  useEffect(()=>{if(previousRevision.current===currentRevision)return;previousRevision.current=currentRevision;setFlash(true);const timer=setTimeout(()=>setFlash(false),220);return()=>clearTimeout(timer)},[currentRevision]);
  const unit = measurementUnitLabel(measurementUnit);
  const field=(id:MeasurementGuideId,s:string,value:string)=><MeasurementValueField key={id+'-'+s+'-'+measurementUnit} id={id} size={s} value={value} unit={measurementUnit} onFocus={()=>{if(highlightedMeasurementId!==id)typing.current=true;onHighlight(id)}} onCommit={v=>onMeasurementChange(id,s,v)}/>;
  // Phase 1: fit choices use the shared VisualOptionGrid. T-shirt fits (no preset thumbnail) show true-scale
  // silhouettes; other garments keep their own preset thumbnails. Same handler as before.
  const fitPreview=(f:typeof fitChoices[number])=>!f.thumbnail&&f.id in FIT_SILHOUETTES
    ?<FitSilhouette fit={f.id as FitSilhouetteId}/>
    // PresetArt normalises each preset's generated art to the shared line-art language.
    :<PresetArt src={f.thumbnail ?? (f.id==='slim'?slimThumbnail:f.id==='oversized'?oversizedThumbnail:f.id==='boxy'?boxyThumbnail:regularThumbnail)}/>;
  const fitOptions=actions.fitWords?<div className="fit-words" role="group" aria-label="Fit">{fitChoices.map(f=><button type="button" key={f.id} aria-pressed={f.id===fit} onClick={()=>{onFitPreview?.(null);onFitChange(f.id);setSheet(null)}}>{f.name}</button>)}</div>:<div className={hoodie ? "builder-fit-grid builder-fit-grid--hoodie cx" : "builder-fit-grid cx"}><VisualOptionGrid label="Fit preset" columns={4} value={fit}
    options={fitChoices.map(f=>({id:f.id,label:f.name,preview:fitPreview(f)}))} onChange={id=>{onFitPreview?.(null);onFitChange(id);setSheet(null)}}/></div>;
  const fitGrid=<>{fitOptions}{shoulderControls}</>;
  const advanceMeasurement=(direction:number)=>{const index=Math.max(0,measurementLabels.findIndex(m=>m.id===highlightedMeasurementId));const id=measurementLabels[(index+direction+measurementLabels.length)%measurementLabels.length].id;onHighlight(id as MeasurementGuideId);setExpanded(id)};
  const swipe=useMeasurementSwipe(advanceMeasurement);
  if(advanced&&sizingActions){const editor=<AdvancedSizingEditor custom={actions.custom} measurements={measurements} presets={presets} grading={grading} tolerances={measurementTolerances} actions={sizingActions} unit={measurementUnit} onUnit={onMeasurementUnitChange} onMeasurementChange={onMeasurementChange} onToleranceChange={onToleranceChange} onHighlight={onHighlight} highlightedId={highlightedMeasurementId}/>;return phone?(!sheet&&<BuilderSheet title="All sizes" persistent compactHeader snap={inspectorSnap} onSnap={setInspectorSnap} onClose={()=>setInspectorSnap('peek')}><div className="advanced-phone-heading"><button onClick={()=>setInspectorSnap(inspectorSnap==='peek'?'half':'peek')} aria-label={inspectorSnap==='peek'?'Expand advanced sizing':'Collapse advanced sizing'}>All sizes <span>Size {size.toUpperCase()}</span><ChevronUp size={16} style={{transform:inspectorSnap==='peek'?undefined:'rotate(180deg)'}}/></button>{onGuidesVisibleChange&&<MeasurementGuidesToggle phone checked={guidesVisible} onChange={onGuidesVisibleChange}/>}</div>{inspectorSnap!=='peek'&&<MobileSectionTools/>}{inspectorSnap!=='peek'&&<div {...swipe} className="touch-measurement-navigation">{editor}</div>}</BuilderSheet>):<div {...swipe} className="touch-measurement-navigation">{editor}</div>;}
  const selected=measurementLabels.find(m=>m.id===highlightedMeasurementId)??measurementLabels[0];
  const anchor=baseSize(grading);
  useEffect(()=>{if(actions.oneSize&&size!==anchor)setSize(anchor)},[actions.oneSize,size,anchor]);
  const row=(m:typeof measurementLabels[number])=>{
    const id=m.id as MeasurementGuideId,own=actions.custom?.find(item=>item.id===m.id),preset=presets[m.id]?.[size]??'',value=measurements[m.id]?.[size]??preset,open=expanded===m.id;
    const edited=!own&&preset.trim()!==''&&Number(value)!==Number(preset),tolerance=getMeasurementTolerance(measurementTolerances,m.id,size),name=labelName(m.label);
    const toggle=()=>{onHighlight(id);setExpanded(open?null:m.id)};
    return <section key={m.id} className="measure-row" data-measure-id={m.id} data-open={open} data-flash={flash&&selected.id===m.id}>
      <div className="measure-row-main"><button type="button" className="measure-row-name" aria-expanded={open} onClick={toggle}><span className="measure-row-letter">{labelLetter(m.label)}</span><span>{name}</span>{edited&&<i aria-label="Edited"/>}</button>{field(id,size,value)}</div>
      {open&&<div className="measure-row-detail">
        {own?<><label className="measure-own-field"><span>Name</span><input value={own.name} maxLength={48} onChange={event=>actions.onCustomChange?.(m.id,{name:event.target.value})}/></label>
          <label className="measure-own-field"><span>How to measure</span><input value={own.howTo??''} maxLength={160} placeholder="From where to where" onChange={event=>actions.onCustomChange?.(m.id,{howTo:event.target.value})}/></label>
          <p>Drag the ends of the line on the {own.view} of the garment.</p></>
        :<p>{MEASUREMENT_HOW_TO[m.id]??'Measure flat and relaxed, along the line on the drawing.'}{actions.shaping&&!actions.shaping.includes(m.id)?' This one is for the factory; the drawing stays the same.':''}</p>}
        <div className="measure-row-tolerance"><span>Allowed difference</span><MeasurementValueField tolerance id={id} size={size} value={tolerance.valueCm} unit={measurementUnit} ariaLabel={'Allowed difference for '+name+' '+size.toUpperCase()+' in '+unit} onFocus={()=>onHighlight(id)} onCommit={next=>onToleranceChange?.(m.id,tolerance.key,next)}/></div>
        {edited&&<button type="button" className="measure-row-reset" onClick={()=>onMeasurementChange(m.id,size,preset)}>Back to {formatMeasurementDisplay(preset,measurementUnit)} {unit}</button>}
        {own&&<button type="button" className="measure-row-reset" onClick={()=>actions.onCustomRemove?.(m.id)}><Trash2 size={13}/>Remove</button>}
      </div>}
    </section>};
  const desktopContent=<div className="builder-fit-measurements cx">
    {actions.noFit?null:tablet?<><h3 className="tablet-fit-label">Fit</h3><button className="tablet-fit-select" aria-haspopup="dialog" onClick={()=>setSheet('fit')}>{fitChoices.find(f=>f.id===fit)?.name??fit}<ChevronDown size={16}/></button></>:<details className="sweatpants-choice fit-choice cx" open><summary><span>Fit<small>{fitChoices.find(f=>f.id===fit)?.name??fit}</small></span><ChevronDown size={16}/></summary>{fitOptions}</details>}
    <div className="measure-bar">{actions.oneSize?<span className="measure-one-size">One size</span>:<div className="measure-sizes" role="group" aria-label="Size">{sizes.map(s=><button type="button" key={s} aria-label={'Size '+s.toUpperCase()+(s===anchor?', base size':'')} aria-pressed={size===s} data-base={s===anchor} onClick={()=>setSize(s)}>{s.toUpperCase()}</button>)}</div>}<NewSegmentedControl label="Units" values={['cm','in']} value={measurementUnit} onChange={v=>onMeasurementUnitChange(v as MeasurementUnit)}/></div>
    <p className="measure-hint">{actions.note&&actions.note+' '}{actions.oneSize?'Change any of them.':size===anchor?`${anchor.toUpperCase()} is the base size. Change it and the other sizes follow.`:`Only ${size.toUpperCase()} changes. The garment shows ${anchor.toUpperCase()}.`}</p>
    <div className="measure-list" ref={coreRef}>{measurementLabels.map(row)}</div>
    <div className="measure-actions">{actions.onAddCustom&&<button type="button" onClick={actions.onAddCustom}><PlusIcon size={15}/>Add a measurement</button>}{actions.onOpenSizes&&!actions.oneSize&&<button type="button" onClick={actions.onOpenSizes}>All sizes</button>}{actions.onOpenImport&&<button type="button" onClick={actions.onOpenImport}>Import a chart</button>}</div>
    {!phone&&!tablet&&shoulderControls}
  </div>;
  if(!phone)return <>{desktopContent}{tablet&&sheet==='fit'&&<BuilderSheet title="Choose fit" initialSnap="half" onClose={()=>setSheet(null)}>{fitGrid}<p className="fit-change-helper">Changing fit updates preset measurements. Custom overrides are preserved where applicable.</p></BuilderSheet>}</>;
  const value=measurements[selected.id]?.[size]??presets[selected.id]?.[size]??'';
  const select=(id:MeasurementGuideId)=>{onHighlight(id);setExpanded(id);setInspectorSnap('peek');setSheet(null)};
  const advance=(direction:number)=>{const index=measurementLabels.findIndex(m=>m.id===selected.id);const id=measurementLabels[(index+direction+measurementLabels.length)%measurementLabels.length].id;onHighlight(id as MeasurementGuideId);setExpanded(id)};
  const step=(direction:number)=>{onHighlight(selected.id as MeasurementGuideId);onMeasurementChange(selected.id,size,String(Math.max(0,Math.round((Number(value)+direction*.5)*100)/100)))};
  const quickEditor=<div className="phone-dock-editor" key={selected.id}><button aria-label="Decrease measurement" onClick={()=>step(-1)}><Minus size={19}/></button>{field(selected.id as MeasurementGuideId,size,value)}<button aria-label="Increase measurement" onClick={()=>step(1)}><Plus size={19}/></button>{inspectorSnap==='peek'?<button className="phone-more" onClick={()=>{setExpanded(selected.id);setInspectorSnap('half')}}>More</button>:<button className="phone-more" onClick={()=>setInspectorSnap(inspectorSnap==='full'?'half':'full')}>{inspectorSnap==='full'?'Less':'Full'}</button>}</div>;
  return <>{!actions.noFit&&<button className="phone-fit-trigger" onClick={()=>setSheet('fit')}>{fitChoices.find(f=>f.id===fit)?.name??fit}<ChevronDown size={14}/></button>}
  {!sheet&&<BuilderSheet title="Measurement inspector" persistent compactHeader snap={inspectorSnap} onSnap={snap=>{if(snap!=='peek')setExpanded(selected.id);setInspectorSnap(snap)}} onClose={()=>setInspectorSnap('peek')}><div className="touch-measurement-navigation" {...swipe}><div className="phone-dock-heading"><button onClick={()=>setSheet('picker')} aria-label="Choose measurement"><span className="builder-measure-letter">{selected.label.split('.')[0]}</span>{selected.label.split('. ')[1]}<ChevronDown size={14}/></button>{onGuidesVisibleChange&&<MeasurementGuidesToggle phone checked={guidesVisible} onChange={onGuidesVisibleChange}/>}<button aria-label={inspectorSnap==='peek'?'Expand measurement details':'Collapse measurement details'} onClick={()=>{setExpanded(selected.id);setInspectorSnap(inspectorSnap==='peek'?'half':'peek')}}><ChevronUp size={18} style={{transform:inspectorSnap==='peek'?undefined:'rotate(180deg)'}}/></button></div>{inspectorSnap!=='peek'&&<MobileSectionTools/>}{quickEditor}
   {inspectorSnap!=='peek'&&<div className="phone-expanded-details"><div className="phone-detail-content">{desktopContent}</div><div className="phone-detail-actions"><button className="builder-link" onClick={()=>setSheet('how')}>How to measure</button>{inspectorSnap==='half'&&<button className="builder-link" onClick={()=>setInspectorSnap('full')}>Notes & more</button>}</div><nav className="phone-measurement-previous-next" aria-label="Measurement navigation"><button onClick={()=>advance(-1)}><ChevronLeft size={16}/> Previous</button><button onClick={()=>advance(1)}>Next <ChevronRight size={16}/></button></nav>{inspectorSnap==='full'&&<label className="phone-measurement-notes">Measurement notes<textarea aria-label="Measurement notes" value={notes??''} onChange={e=>onNotesChange?.(e.target.value)}/></label>}</div>}
  </div></BuilderSheet>}
  {(sheet==='picker'||sheet==='fit'||sheet==='how')&&<BuilderSheet title={sheet==='picker'?'Measurements':sheet==='fit'?'Choose fit':'How to measure'} initialSnap={sheet==='fit'?'half':'full'} onClose={()=>setSheet(null)}>{sheet==='picker'?<div className="responsive-menu">{measurementLabels.map(m=><button key={m.id} aria-pressed={selected.id===m.id} onClick={()=>select(m.id as MeasurementGuideId)}><span>{m.label}</span><span>{formatMeasurementDisplay(measurements[m.id]?.[size]??presets[m.id]?.[size]??'',measurementUnit)} {unit}</span></button>)}</div>:sheet==='fit'?<>{fitGrid}<p className="fit-change-helper">Changing fit updates preset measurements. Custom overrides are preserved where applicable.</p></>:<><h3>{selected.label.split('. ')[1]}</h3><p>{MEASUREMENT_HOW_TO[selected.id]}</p><p className="builder-muted">Follow the highlighted {selected.label.split('.')[0]} guide on the garment.</p></>}</BuilderSheet>}</>;
}
