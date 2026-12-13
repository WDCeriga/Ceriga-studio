import {useId} from 'react';
import type {GarmentLabel} from '../../data/garmentLabels';
import {labelEdgeGeometry} from '../../data/labelGeometry';
/** Finished fold cues. Kept outside editable artwork so they never reorder or stretch text. */
export function LabelFoldFinish({label}:{label:GarmentLabel}){
 const id='fold-'+useId().replace(/[^a-z0-9_-]/gi,'');
 if(label.construction!=='physical'||label.customOutline||['circle','oval'].includes(label.shape)||['straight','die'].includes(label.fold))return null;
 const w=label.widthMm,h=label.heightMm,f=Math.min(Math.max(1,label.foldMm),w/4,h/3),lip=Math.min(1.5,h*.08),edge=labelEdgeGeometry(label);
 const cut=edge.kind==='path'?<path d={edge.d}/>:edge.kind==='ellipse'?<ellipse cx={edge.cx} cy={edge.cy} rx={edge.rx} ry={edge.ry}/>:<rect width={w} height={h} rx={edge.rx}/>;
 return <g pointerEvents="none" data-label-fold-finish={label.fold}><defs><clipPath id={id}>{cut}</clipPath></defs><g clipPath={`url(#${id})`} fill="none" stroke="#000000" strokeWidth=".12" strokeOpacity=".23">
 {label.fold==='end'&&<><path d={`M${f} 0V${h}M${w-f} 0V${h}`}/><path d={`M${f+.2} 0V${h}M${w-f-.2} 0V${h}`} stroke="#ffffff" strokeOpacity=".65"/></>}
 {label.fold==='centre'&&<><rect y={h-lip} width={w} height={lip} fill="#000000" fillOpacity=".08" stroke="none"/><path d={`M0 ${h-lip}H${w}M0 ${h-.15}H${w}`}/></>}
 {label.fold==='loop'&&<><path d={`M0 ${h-lip*2}Q${w/2} ${h+lip*.5} ${w} ${h-lip*2}V${h}H0Z`} fill="#000000" fillOpacity=".12" stroke="none"/><path d={`M0 ${h-lip*2}Q${w/2} ${h+lip*.5} ${w} ${h-lip*2}`}/><path d={`M0 ${h-.2}Q${w/2} ${h+lip*.4} ${w} ${h-.2}`} stroke="#ffffff" strokeOpacity=".6"/></>}
 {label.fold==='mitre'&&<><path d={`M0 0H${f}V${f}Z M${w} 0H${w-f}V${f}Z`} fill="#000000" fillOpacity=".15"/><path d={`M0 .2L${f} ${f+.2}M${w} .2L${w-f} ${f+.2}`} stroke="#ffffff" strokeOpacity=".6"/></>}
 {label.fold==='manhattan'&&<><rect width={w} height={f} fill="#000000" fillOpacity=".12" stroke="none"/><path d={`M0 ${f}H${w}M0 ${h-lip}H${w}`}/><rect y={h-lip} width={w} height={lip} fill="#000000" fillOpacity=".08" stroke="none"/><path d={`M0 ${f+.2}H${w}`} stroke="#ffffff" strokeOpacity=".7"/></>}
 </g></g>;
}
