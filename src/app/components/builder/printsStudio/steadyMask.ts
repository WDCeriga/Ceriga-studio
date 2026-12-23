import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {drawingMaskCss,type GarmentDrawingMask} from './useGarmentDrawingMask';

/** How a print is cut to the garment. Upright prints share the garment's one picture and only move its position,
 *  so nothing has to load while they are dragged; turned prints carry their own turned copy. */
export type MaskStyle=Pick<CSSProperties,'maskImage'|'maskSize'|'maskPosition'|'maskRepeat'>;
export function garmentMaskStyle(mask:GarmentDrawingMask,width:number,height:number,x:number,y:number,rotation:number,bleed=0,sx=1,sy=1):MaskStyle{
  if(rotation%360)return{maskImage:drawingMaskCss(mask,width,height,x,y,rotation,false,bleed),maskSize:'100% 100%',maskPosition:'0px 0px',maskRepeat:'no-repeat'};
  return{maskImage:`url("${mask.url}")`,maskSize:`${mask.width/sx}px ${mask.height/sy}px`,maskPosition:`${((mask.offsetX??0)-x+width/2)/sx+bleed}px ${((mask.offsetY??0)-y+height/2)/sy+bleed}px`,maskRepeat:'no-repeat'};
}

// Pictures already loaded once: the browser shows these straight away, so they can be swapped without a gap.
const loaded=new Map<string,HTMLImageElement>();
function load(image:string){
  const url=/^url\("?([\s\S]*?)"?\)$/.exec(image)?.[1];
  if(!url||loaded.has(image))return null;
  const picture=new Image();picture.src=url;
  const keep=()=>{loaded.set(image,picture);if(loaded.size>32)loaded.delete(loaded.keys().next().value as string);};
  return picture.decode().then(keep,keep);
}

/** Keeps the current picture on screen until the next one has loaded, so prints never blink out in between. */
export function useSteady<T extends object>(next:T|undefined,image:(value:T)=>string|undefined):T|undefined{
  const url=next&&image(next),shown=useRef(next),wanted=useRef(url),busy=useRef(false),alive=useRef(true),[,redraw]=useState(0);
  wanted.current=url;
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const held=shown.current&&image(shown.current),ready=!url||!held||held===url||loaded.has(url);
  if(ready)shown.current=next;
  useEffect(()=>{
    if(!url||busy.current)return;
    // One at a time, always moving on to the newest: a fast gesture must not keep cancelling the picture it waits for.
    const run=()=>{const target=wanted.current,waiting=target?load(target):null;
      if(!waiting)return;
      busy.current=true;void waiting.then(()=>{busy.current=false;if(!alive.current)return;redraw(n=>n+1);if(wanted.current!==target)run();});};
    run();
  },[url]);
  return shown.current;
}

/** The same for a gesture that styles the page directly. */
const waiting=new WeakMap<HTMLElement,{next:MaskStyle|null}>();
export function applySteadyMask(node:HTMLElement,style:MaskStyle){
  const image=style.maskImage as string;
  if(node.style.maskImage===image||loaded.has(image)){Object.assign(node.style,style);return;}
  const queued=waiting.get(node);
  if(queued){queued.next=style;return;}
  const slot:{next:MaskStyle|null}={next:null};waiting.set(node,slot);
  void load(image)?.then(()=>{waiting.delete(node);if(node.closest('[data-transforming]')){Object.assign(node.style,style);if(slot.next)applySteadyMask(node,slot.next);}});
}
