import {useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import {CANVAS_EDIT_EVENT,type CanvasEditEvent,type EditTarget} from './canvasEditFeedback';
import type {ActionItem} from './useAssistant';
type Box={x:number;y:number;width:number;height:number};
type Surface={box:Box;focus:Box;mask?:string;clip?:string;path?:string};
type Cue={id:string;target:EditTarget;before?:Box;finished?:number};
type Paint=Cue&{surface:Surface};
const APPLIED_CUE_MS=3000;
const visible=(r:DOMRect)=>r.width>1&&r.height>1&&r.right>0&&r.bottom>40&&r.left<innerWidth&&r.top<innerHeight;
function surfaceFor(target:EditTarget):Surface|null{
 const selectors=[...target.objects.flatMap(id=>[`[data-print-id="${CSS.escape(id)}"]`,`[data-detail-id="${CSS.escape(id)}"]`,`[data-seam-id="${CSS.escape(id)}"]`]),...target.parts.flatMap(id=>[`[data-semantic-panel-fill="${CSS.escape(id)}"]`,`[data-layer-id="${CSS.escape(id)}"]`])];
 const element=selectors.flatMap(s=>[...document.querySelectorAll<HTMLElement>(s)]).find(el=>visible(el.getBoundingClientRect())&&!el.closest('.builder-inspector,.cai,[data-ai-edit-feedback]'));
 if(!element)return null;
 const svg=element instanceof SVGSVGElement?element:element.querySelector<SVGSVGElement>('svg:not([aria-hidden])');
 const bounds=element.getBoundingClientRect();let focus:Box={x:bounds.x,y:bounds.y,width:bounds.width,height:bounds.height},path:string|undefined;
 const paths=[...(element instanceof SVGPathElement?[element]:[]),...element.querySelectorAll<SVGPathElement>('path')].filter(p=>!p.closest('defs,mask,clipPath,pattern')&&visible(p.getBoundingClientRect()));
 const outline=paths.sort((a,b)=>{const x=a.getBoundingClientRect(),y=b.getBoundingClientRect();return y.width*y.height-x.width*x.height})[0];
 if(outline){const r=outline.getBoundingClientRect();focus={x:r.x,y:r.y,width:r.width,height:r.height};if(target.mode==='draw'){try{const length=outline.getTotalLength(),matrix=outline.getScreenCTM();if(matrix&&length>0)path=Array.from({length:49},(_,i)=>{const p=outline.getPointAtLength(length*i/48).matrixTransform(matrix);return `${i?'L':'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`}).join(' ');}catch{/* Imported contours may not be measurable. */}}}
 if(!svg||target.objects.length)return{box:focus,focus,path};
 const r=svg.getBoundingClientRect();if(!visible(r))return null;
 const clone=svg.cloneNode(true) as SVGSVGElement;clone.querySelectorAll('script,foreignObject,style,[data-fabric-texture]').forEach(n=>n.remove());clone.setAttribute('xmlns','http://www.w3.org/2000/svg');clone.setAttribute('width',String(r.width));clone.setAttribute('height',String(r.height));
 const mask=`url("data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}")`;
 const cut=element.querySelector('[data-opening-cut]'),clip=cut?getComputedStyle(cut).clipPath:undefined;
 return{box:{x:r.x,y:r.y,width:r.width,height:r.height},focus,mask,clip:clip&&clip!=='none'?clip:undefined,path};
}
/** A viewport-only gesture; it never becomes garment artwork or enters exported images. */
export function GarmentEditFeedback({busy,phase,actions,waiting}:{busy:boolean;phase:string;actions:ActionItem[];waiting:boolean}){
 const [paints,setPaints]=useState<Paint[]>([]),[reduced,setReduced]=useState(false);
 useEffect(()=>{const media=matchMedia('(prefers-reduced-motion: reduce)'),change=()=>setReduced(media.matches);change();media.addEventListener('change',change);return()=>media.removeEventListener('change',change)},[]);
 useEffect(()=>{
  if(waiting){setPaints([]);return;}
  const cues=new Map<string,Cue>();
  const update=()=>{const now=performance.now();for(const [id,cue]of cues)if(cue.finished&&now-cue.finished>APPLIED_CUE_MS)cues.delete(id);setPaints([...cues.values()].slice(-2).flatMap(cue=>{const surface=surfaceFor(cue.target);return surface?[{...cue,surface}]:[]}));};
  const receive=(event:Event)=>{const e=(event as CustomEvent<CanvasEditEvent>).detail;if(e.stage==='start'&&e.target){const surface=surfaceFor(e.target);cues.set(e.id,{id:e.id,target:e.target,before:surface?.focus});}else if(e.stage==='cancel')cues.delete(e.id);else{const cue=cues.get(e.id);if(cue){cue.finished=performance.now();if(e.created?.length)cue.target={...cue.target,objects:e.created};}}update();};
  window.addEventListener(CANVAS_EDIT_EVENT,receive);const timer=window.setInterval(update,120);return()=>{window.removeEventListener(CANVAS_EDIT_EVENT,receive);clearInterval(timer);};
 },[waiting]);
 if(waiting||!paints.length)return null;
 const label=[...actions].reverse().find(a=>a.status==='running')?.label||phase||'Updating the garment';
 return createPortal(<div className="cai-garment-feedback" data-ai-edit-feedback style={{pointerEvents:'none'}} aria-hidden="true">{paints.map(cue=>{
  const {box,focus,mask,clip,path}=cue.surface,before=cue.before;
  const from=cue.target.mode==='move'&&before?{x:before.x+before.width/2,y:before.y+before.height/2}:{x:focus.x+focus.width*.15,y:focus.y+focus.height*.25};
  const to={x:focus.x+focus.width*(cue.target.mode==='move'?.5:.65),y:focus.y+focus.height*(cue.target.mode==='move'?.5:.7)},motion=path||`M${from.x},${from.y} Q${(from.x+to.x)/2},${from.y} ${to.x},${to.y}`;
  return <div key={cue.id} data-edit-mode={cue.target.mode} data-edit-target={[...cue.target.parts,...cue.target.objects].join(',')} data-edit-phase={cue.finished?'applied':'editing'}>
   {mask?<div className="cai-garment-surface" style={{left:box.x,top:box.y,width:box.width,height:box.height,clipPath:clip}}><div className="cai-garment-sweep" style={{maskImage:mask,WebkitMaskImage:mask,maskMode:'alpha'}}/></div>:<div className="cai-artwork-focus" style={{left:focus.x-4,top:focus.y-4,width:focus.width+8,height:focus.height+8}}/>}
   {!reduced&&<svg className="cai-design-gesture" width="100%" height="100%"><path className="cai-design-trail" d={motion} pathLength="1"/><g className="cai-design-cursor"><animateMotion key={cue.id+Boolean(cue.finished)} dur="1.6s" fill="freeze" path={motion}/><circle r="10" fill="white" fillOpacity=".9"/><path d={cue.target.mode==='move'?'M-3 -5L5 1L1 2L0 6Z':'M-4 4L-2 0L3 -5L6 -2L1 3Z'} fill="#48776c" stroke="white" strokeWidth="1"/></g></svg>}
  </div>;
 })}<span className="cai-feedback-label">{label}</span></div>,document.body);
}
