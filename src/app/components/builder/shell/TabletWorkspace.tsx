import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {useViewport} from '../../../lib/viewportStore';
import {ChevronDown,ChevronUp} from 'lucide-react';
import {useBuilderDevice} from './builderDevice';

/** An inspector can be put away without leaving the canvas or losing its state. */
export function useTabletPanel(request?:string){
 const {device,landscape}=useBuilderDevice();
 const {height,top}=useViewport();
 const [expanded,setExpanded]=useState(false);
 const lastRequest=useRef(request);
 useEffect(()=>{if(lastRequest.current!==request){lastRequest.current=request;setExpanded(true)}},[request]);
 const portrait=device==='tablet'&&!landscape;
 return {viewportStyle:{'--ipad-viewport-height':height+'px','--ipad-viewport-top':top+'px'} as CSSProperties,portrait,open:!portrait||expanded,reveal:()=>setExpanded(true),toggle:()=>setExpanded(value=>!value)};
}
export function TabletPanelToggle({open,onToggle,controls,title}:{open:boolean;onToggle:()=>void;controls:string;title:string}){
 return <button type="button" className="ipad-panel-toggle" aria-expanded={open} aria-controls={controls} onClick={onToggle}><span className="ipad-panel-grip" aria-hidden="true"/><strong>{title}</strong><span>{open?'More canvas':'Show controls'}</span>{open?<ChevronDown size={18}/>:<ChevronUp size={18}/>}</button>;
}
/** Leave a useful preview above the inspector even with Safari chrome or a keyboard. */
export function tabletDrawerHeights(height:number){
 const full=Math.max(56,Math.min(Math.round(height*.55),height-58-66-160));
 return {peek:56,half:Math.max(56,Math.min(Math.round(height*.30),full)),full};
}
