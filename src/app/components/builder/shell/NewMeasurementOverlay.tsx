import {useResponsiveBuilder} from './responsiveBuilder';
import {createContext,useContext,useEffect,useId,useRef,useState,type PointerEvent} from 'react';
import {formatMeasurementDisplay,parseMeasurementInput,type MeasurementUnit} from '../../../lib/measurements';
import {labelLetter,labelName,measurementLabelsForPresets} from '../../../lib/measurementLabels';
import {roundedCm,type CustomMeasurement,type MeasurementLine} from '../../../lib/customMeasurements';
import {type MeasurementGuideDef} from '../measurementGuides';
import './measurement-overlay.css';
export {measurementLabelsForPresets};
export const MeasurementMotionContext=createContext('');
export type MeasurementValues={measurements:Record<string,Record<string,string>>;unit:MeasurementUnit;
 /** Size the garment is drawn in. Lines can only be dragged while it is the one being edited. */
 baseSize?:string;view?:'front'|'back';custom?:CustomMeasurement[];
 /** Measurements that move the drawing, so dragging their ends makes sense. */
 dragIds?:readonly string[];
 onCommit?:(id:string,size:string,valueCm:string)=>void;
 onCustomLine?:(id:string,line:MeasurementLine,valueCm:string)=>void};
export const MeasurementValueContext=createContext<MeasurementValues>({measurements:{},unit:'cm'});
type Point={x:number;y:number};
/** Readonly layout offsets: garment anchors remain the actual sampled measurement points. */
export function layoutMeasurementDimension(g:MeasurementGuideDef,guides:MeasurementGuideDef[]){
 const chest=guides.find(item=>item.id==='chestWidth');const neck=guides.find(item=>item.id==='neckOpening');
 let start:Point={x:g.dimensionX??g.x1,y:g.dimensionY??g.y1},end:Point={x:g.dimensionX??g.x2,y:g.dimensionY??g.y2};
 let normal:Point={x:0,y:0};let curved=false;
 if(g.id==='halfLength'&&chest){const x=chest.x1+(chest.x2-chest.x1)*.17;start={x,y:g.y1};end={x,y:g.y2};}
 if(g.id==='shoulderWidth'){const y=Math.min(neck?.y1??g.y1,neck?.y2??g.y2,g.y1,g.y2)-20;start={x:g.x1,y};end={x:g.x2,y};}
 if(g.id==='neckOpening'){start={x:g.x1,y:g.y1};end={x:g.x2,y:g.y2};}
 if(g.id==='sleeveLength'||g.id==='sleeveOpening'){
  const dx=g.x2-g.x1,dy=g.y2-g.y1,length=Math.hypot(dx,dy)||1;normal={x:-dy/length,y:dx/length};
  if(g.id==='sleeveOpening'&&normal.y<0)normal={x:-normal.x,y:-normal.y};
  if(g.id==='sleeveLength'&&normal.x>0)normal={x:-normal.x,y:-normal.y};
  start={x:g.x1+normal.x*30,y:g.y1+normal.y*30};end={x:g.x2+normal.x*30,y:g.y2+normal.y*30};curved=g.id==='sleeveLength';
 }
 const mid={x:(start.x+end.x)/2,y:(start.y+end.y)/2};
 const label={x:mid.x+(curved?normal.x*10:g.id==='sleeveOpening'?normal.x*20:0),y:mid.y+(g.id==='shoulderWidth'?-15:curved?normal.y*10:g.id==='sleeveOpening'?normal.y*20:0)};
 const length=Math.hypot(end.x-start.x,end.y-start.y)||1,tick={x:-(end.y-start.y)/length*6,y:(end.x-start.x)/length*6};
 const dimensionPath=curved?`M${start.x},${start.y}Q${mid.x+normal.x*20},${mid.y+normal.y*20} ${end.x},${end.y}`:`M${start.x},${start.y}L${end.x},${end.y}`;
 const ticks=`M${start.x-tick.x},${start.y-tick.y}L${start.x+tick.x},${start.y+tick.y}M${end.x-tick.x},${end.y-tick.y}L${end.x+tick.x},${end.y+tick.y}`;
 return{start,end,label,dimensionPath,ticks};
}

/** Values that would sit on top of each other slide along their own line, in list order. */
function clearLabels(layouts:{id:string;label:Point;start:Point;end:Point;wide:number}[]){
 const placed:{x:number;y:number;wide:number}[]=[],spots=new Map<string,Point>();
 for(const item of layouts){
  const dx=item.end.x-item.start.x,dy=item.end.y-item.start.y,free=(p:Point)=>placed.every(other=>Math.abs(other.x-p.x)>=(other.wide+item.wide)/2+4||Math.abs(other.y-p.y)>=30);
  const spot=[0,.12,-.12,.24,-.24,.34,-.34].map(step=>({x:item.label.x+dx*step,y:item.label.y+dy*step})).find(free)
   ??[34,-34,64,-64].map(step=>({x:item.label.x+step,y:item.label.y})).find(free)??item.label;
  placed.push({...spot,wide:item.wide});spots.set(item.id,spot);
 }
 return spots;
}

type Frame={left:number;top:number;width:number;height:number};
/** The width that says how big the drawing is: chest, hip, or on a hat, bag or scarf its widest level line. */
const acrossGuide=(guides:MeasurementGuideDef[])=>guides.find(g=>g.id==='chestWidth')??guides.find(g=>(g.id as string)==='hip')
 ??guides.filter(g=>Math.abs(g.x2-g.x1)>Math.abs(g.y2-g.y1)*4).sort((a,b)=>Math.abs(b.x2-b.x1)-Math.abs(a.x2-a.x1))[0];
/** Chest across, shoulder to hem down: the box own measurements are placed in. */
function garmentFrame(guides:MeasurementGuideDef[]):Frame|undefined{
 const across=acrossGuide(guides),down=guides.find(g=>['halfLength','bodyLength','outseam'].includes(g.id))??guides.filter(g=>g.id!==across?.id).sort((a,b)=>Math.abs(b.y2-b.y1)-Math.abs(a.y2-a.y1))[0];
 if(!across||!down)return;const left=Math.min(across.x1,across.x2),top=Math.min(down.y1,down.y2);
 return{left,top,width:Math.abs(across.x2-across.x1)||1,height:Math.abs(down.y2-down.y1)||1};
}
const SYMMETRIC=/^(chestWidth|bottomWidth|hemWidth|shoulderWidth|neckOpening|waist|hip)$/;
type Drag={id:string;end:1|2;point:Point;value:string};

export function NewMeasurementOverlay({guides:garmentGuides=[],highlightedId,onSelect,drawingTransform}:{drawingTransform?:string;guides?:MeasurementGuideDef[];highlightedId?:string|null;onSelect?:(id:string)=>void}){
 const {size}=useResponsiveBuilder(),values=useContext(MeasurementValueContext),revision=useContext(MeasurementMotionContext),prefix=useId().replace(/:/g,'');
 const svg=useRef<SVGGElement>(null),[editing,setEditing]=useState<string|null>(null),[draft,setDraft]=useState(''),[drag,setDrag]=useState<Drag|null>(null);
 const labels=measurementLabelsForPresets(values.measurements,values.custom),frame=garmentFrame(garmentGuides),atBase=!values.baseSize||values.baseSize===size;
 const across=acrossGuide(garmentGuides),cmPerUnit=across?Number(values.measurements[across.id]?.[values.baseSize??size])/Math.abs(across.x2-across.x1):NaN;
 const place=(line:MeasurementLine)=>frame&&{x1:frame.left+line.x1*frame.width,y1:frame.top+line.y1*frame.height,x2:frame.left+line.x2*frame.width,y2:frame.top+line.y2*frame.height};
 const own=(values.custom??[]).filter(item=>item.view===(values.view??'front')).flatMap(item=>{const at=place(item.line);if(!at)return[];
  if(drag?.id===item.id)Object.assign(at,drag.end===1?{x1:drag.point.x,y1:drag.point.y}:{x2:drag.point.x,y2:drag.point.y});
  return[{id:item.id as MeasurementGuideDef['id'],label:item.name,...at,labelX:(at.x1+at.x2)/2,labelY:(at.y1+at.y2)/2,labelAlign:'center' as const}]});
 const guides=[...garmentGuides,...own],isOwn=(id:string)=>own.some(item=>item.id===id);
 useEffect(()=>{if(editing&&editing!==highlightedId)setEditing(null)},[editing,highlightedId]);
 const select=(id:string)=>{onSelect?.(id);window.dispatchEvent(new Event('ceriga-measure-selected'))};
 const startEditing=(id:string)=>{select(id);if(!values.onCommit)return;setDraft(formatMeasurementDisplay(values.measurements[id]?.[size]??'',values.unit));setEditing(id)};
 const commit=(id:string)=>{const raw=draft.trim().replace(',','.');setEditing(null);if(/^\d*\.?\d+$|^\d+\.$/.test(raw)&&Number(raw)>0&&raw!==formatMeasurementDisplay(values.measurements[id]?.[size]??'',values.unit))values.onCommit?.(id,size,parseMeasurementInput(raw,values.unit))};
 const at=(event:PointerEvent):Point=>{const matrix=svg.current?.getScreenCTM()?.inverse();if(!matrix)return{x:0,y:0};const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix);return{x:p.x,y:p.y}};
 const measured=(g:MeasurementGuideDef,end:1|2,p:Point):string=>{
  const current=Number(values.measurements[g.id]?.[size]);
  if(isOwn(g.id)){const other=end===1?{x:g.x2,y:g.y2}:{x:g.x1,y:g.y1};return roundedCm(Math.hypot(p.x-other.x,p.y-other.y)*cmPerUnit)}
  if(SYMMETRIC.test(g.id)){const middle=(g.x1+g.x2)/2;return roundedCm(current*Math.abs(p.x-middle)/(Math.abs(g.x2-g.x1)/2||1))}
  const fixed=end===2?{x:g.x1,y:g.y1}:{x:g.x2,y:g.y2},moving=end===2?{x:g.x2,y:g.y2}:{x:g.x1,y:g.y1},dx=moving.x-fixed.x,dy=moving.y-fixed.y;
  return roundedCm(current*Math.max(.1,((p.x-fixed.x)*dx+(p.y-fixed.y)*dy)/(dx*dx+dy*dy||1)));
 };
 const handle=(g:MeasurementGuideDef,end:1|2,x:number,y:number)=><circle key={end} className="measurement-handle" cx={drag?.id===g.id&&drag.end===end&&!isOwn(g.id)&&!SYMMETRIC.test(g.id)?drag.point.x:x} cy={drag?.id===g.id&&drag.end===end&&!isOwn(g.id)&&!SYMMETRIC.test(g.id)?drag.point.y:y} r="7" role="slider" aria-label={'Drag to change '+labelName(labels.find(m=>m.id===g.id)?.label??'. '+g.label)} aria-valuenow={Number(values.measurements[g.id]?.[size])||0}
  onPointerDown={event=>{if(event.button)return;event.stopPropagation();event.preventDefault();event.currentTarget.setPointerCapture(event.pointerId);const p=at(event);setDrag({id:g.id,end,point:isOwn(g.id)?p:{x,y},value:values.measurements[g.id]?.[size]??''})}}
  onPointerMove={event=>{if(drag?.id!==g.id||drag.end!==end||!event.currentTarget.hasPointerCapture(event.pointerId))return;const p=at(event);setDrag({id:g.id,end,point:p,value:measured(g,end,p)})}}
  onPointerCancel={()=>setDrag(null)}
  onPointerUp={event=>{if(drag?.id!==g.id)return;const moved=drag;setDrag(null);if(!Number(moved.value)||moved.value===values.measurements[g.id]?.[size]&&!isOwn(g.id))return;
   if(isOwn(g.id)){if(!frame)return;const line={x1:(g.x1-frame.left)/frame.width,y1:(g.y1-frame.top)/frame.height,x2:(g.x2-frame.left)/frame.width,y2:(g.y2-frame.top)/frame.height};values.onCustomLine?.(g.id,line,moved.value)}
   else values.onCommit?.(g.id,size,moved.value);event.stopPropagation()}}/>;
 const spots=clearLabels(guides.map(g=>{const {start,end,label}=layoutMeasurementDimension(g,guides);return{id:g.id,label,start,end,wide:Math.max(30,formatMeasurementDisplay(values.measurements[g.id]?.[size]??'',values.unit).length*8.6+16)}}));
 return <svg className="new-measurement-overlay" viewBox="0 0 1000 1000" aria-label="Garment measurement guides"><defs>{['normal','selected'].map(state=><marker key={state} id={`${prefix}-${state}`} markerWidth="8" markerHeight="8" refX="8" refY="4" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M0 0L8 4L0 8Z" fill={state==='selected'?'#171717':'#8b9099'}/></marker>)}</defs><g ref={svg} transform={drawingTransform}>{[...guides].sort((a,b)=>Number(a.id===highlightedId)-Number(b.id===highlightedId)).map(g=>{
  const selected=highlightedId===g.id,color=selected?'#171717':'#8b9099',layout=layoutMeasurementDimension(g,guides),{start,end}=layout,label=spots.get(g.id)??layout.label;
  const live=drag?.id===g.id?drag.value:values.measurements[g.id]?.[size]??'',shown=formatMeasurementDisplay(live,values.unit),row=labels.find(m=>m.id===g.id),letter=row?labelLetter(row.label):'',name=row?labelName(row.label):g.label;
  const words=shown&&shown!=='0'?shown+(selected?' '+values.unit:''):letter,wide=Math.max(30,words.length*8.6+16),typing=editing===g.id;
  const draggable=selected&&atBase&&!drawingTransform&&(isOwn(g.id)?Boolean(values.onCustomLine)&&cmPerUnit>0:Boolean(values.onCommit&&values.dragIds?.includes(g.id)));
  const ghost=drag?.id===g.id&&!isOwn(g.id)?(SYMMETRIC.test(g.id)?`M${start.x+end.x-drag.point.x},${start.y}L${drag.point.x},${end.y}`:`M${start.x},${start.y}L${drag.point.x},${drag.point.y}`):'';
  return <g className="measurement-focus-group" data-active={selected} data-dimmed={Boolean(highlightedId)&&!selected} key={g.id} data-measurement-guide={g.id} aria-pressed={selected} role="button" tabIndex={0} aria-label={`${name}${shown?', '+shown+' '+(values.unit==='cm'?'centimetres':'inches'):''}`} onClick={()=>select(g.id)} onKeyDown={e=>{if(e.target===e.currentTarget&&(e.key==='Enter'||e.key===' ')){e.preventDefault();startEditing(g.id)}}} style={{color,pointerEvents:'auto',cursor:'pointer'}}>
   <path d={`M${g.x1} ${g.y1}L${start.x} ${start.y}M${g.x2} ${g.y2}L${end.x} ${end.y}`} fill="none" stroke="currentColor" strokeWidth=".7" opacity=".5"/>
   <path d={layout.ticks} fill="none" stroke="currentColor" strokeWidth=".9" opacity=".75"/>
   <path d={layout.dimensionPath} fill="none" stroke="transparent" strokeWidth="16"/>
   <path className="measurement-dimension-line" key={selected?revision:'normal'} d={layout.dimensionPath} fill="none" stroke="currentColor" strokeWidth={selected?1.8:1.15} markerStart={`url(#${prefix}-${selected?'selected':'normal'})`} markerEnd={`url(#${prefix}-${selected?'selected':'normal'})`}/>
   {ghost&&<path d={ghost} fill="none" stroke="#171717" strokeWidth="1.6" strokeDasharray="5 4"/>}
   {draggable&&<>{(isOwn(g.id)||SYMMETRIC.test(g.id))&&handle(g,1,start.x,start.y)}{handle(g,2,end.x,end.y)}</>}
   <circle className="measurement-touch-target" cx={label.x} cy={label.y} r="14" fill="transparent" stroke="transparent" strokeWidth="32" vectorEffect="non-scaling-stroke" pointerEvents="all" onClick={event=>{event.stopPropagation();startEditing(g.id)}}/>
   {/* Letters are for the printed guide; on screen the number is on the line. */}
   <g className="measurement-badge" pointerEvents="none"><circle cx={label.x} cy={label.y} r="14" fill={color} stroke="white" strokeWidth="2"/><text x={label.x} y={label.y} dy=".35em" textAnchor="middle" fill="white" fontSize="15" fontFamily="Arial" fontWeight="600">{letter}</text></g>
   {typing?<foreignObject x={label.x-42} y={label.y-17} width="84" height="34" className="measurement-typing"><input autoFocus inputMode="decimal" aria-label={`${name} ${size.toUpperCase()} in ${values.unit}`} value={draft} onFocus={event=>event.currentTarget.select()} onClick={event=>event.stopPropagation()} onChange={event=>setDraft(event.target.value)} onBlur={()=>commit(g.id)} onKeyDown={event=>{event.stopPropagation();if(event.key==='Enter')commit(g.id);if(event.key==='Escape')setEditing(null)}}/></foreignObject>
   :<g className="measurement-value-pill" data-selected={selected} onClick={event=>{event.stopPropagation();startEditing(g.id)}}><rect x={label.x-wide/2} y={label.y-13} width={wide} height="26" rx="13"/><text x={label.x} y={label.y} dy=".35em" textAnchor="middle">{words}</text></g>}
  </g>
 })}</g></svg>;
}
