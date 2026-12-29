import {createContext,useContext,useEffect,useId,useMemo,useRef,useSyncExternalStore} from 'react';
import type {DesignElement} from '../PrintStudioEditor';

/** Drawn by the zip or button opening itself. It changes on every step of a slide, never the garment's own outline. */
/** Seams, panel colours and panel openings lie on the fabric. They never change the garment's outline, so prints ignore them. */
export const PANEL_DRAWING='[data-panel-drawing]';
export const OPENING_PARTS='[data-opening-live-part],[data-opening-construction],[data-pattern-trim-kind="zip"],[data-layer-id="zip-seam"]';
export const isOpeningSliding=(preview:Element)=>Boolean(preview.querySelector('[data-opening-sliding]'));

/** Heavy redraws that started just before a slide carry on once the zip is let go. */
export async function openingAtRest(preview:Element){while(preview.isConnected&&isOpeningSliding(preview))await new Promise(resolve=>setTimeout(resolve,60));}

export type GarmentFace='inside'|'outside';
type Opening={
  /** What can be seen through the opening right now, and the zip's own tape around it (garment coordinates). */
  through:string;taken:string;
  /** The opening when it is all the way down, for an uploaded garment. */
  widest:string;
  exists:boolean;
  /** Garment coordinates to artwork coordinates. */
  matrix:[number,number,number,number,number,number];
};
const NONE:Opening={through:'',taken:'',widest:'',exists:false,matrix:[1,0,0,1,0,0]};

export class OpeningStore{
  value=NONE;private listeners=new Set<()=>void>();private paths=new Map<string,Path2D>();
  subscribe=(listener:()=>void)=>{this.listeners.add(listener);return()=>{this.listeners.delete(listener);};};
  set(next:Opening){
    const old=this.value;
    if(old.through===next.through&&old.taken===next.taken&&old.widest===next.widest&&old.exists===next.exists&&old.matrix.every((v,i)=>Math.abs(v-next.matrix[i])<1e-3))return;
    this.value=next;for(const listener of this.listeners)listener();
  }
  /** Artwork coordinates. */
  private within(d:string,x:number,y:number){
    if(!d)return false;
    let path=this.paths.get(d);if(!path){path=new Path2D(d);if(this.paths.size>5)this.paths.clear();this.paths.set(d,path);}
    const [a,b,c,e,f,g]=this.value.matrix,k=a*e-b*c||1,px=x-f,py=y-g;
    return Boolean(probe()?.isPointInPath(path,(px*e-py*c)/k,(py*a-px*b)/k,'evenodd'));
  }
  shows(face:GarmentFace,x:number,y:number){return !this.value.exists||(face==='inside'?this.within(this.value.through,x,y):!this.within(this.value.taken,x,y));}
  /** Art mostly seen through the opening belongs to the inside of the garment. */
  faceOf(element:Pick<DesignElement,'x'|'y'|'width'|'height'|'rotation'>,wide=false):GarmentFace{
    const opening=wide&&this.value.widest||this.value.through;
    if(!opening)return'outside';
    const turn=element.rotation*Math.PI/180,cos=Math.cos(turn),sin=Math.sin(turn);let hits=0;
    for(let i=0;i<5;i++)for(let j=0;j<5;j++){const u=(i-2)*.2*element.width,v=(j-2)*.2*element.height;if(this.within(opening,element.x+u*cos-v*sin,element.y+u*sin+v*cos))hits++;}
    return hits>=15?'inside':'outside';
  }
}
let context:CanvasRenderingContext2D|null|undefined;
const probe=()=>context??=document.createElement('canvas').getContext('2d');
export const OpeningContext=createContext<OpeningStore|null>(null);

/** Follows the garment's opening without redrawing the page: only the clips listening to it change. */
export function useOpeningStore(zone:HTMLDivElement|null,enabled:boolean){
  const store=useMemo(()=>new OpeningStore(),[]);
  useEffect(()=>{
    const preview=enabled?zone?.closest('[data-design-canvas]')?.querySelector<HTMLElement>('[data-print-garment-preview]'):null;
    if(!zone||!preview){store.set(NONE);return;}
    let measuredFor:Element|null=null;
    const read=()=>{
      const svg=preview.querySelector<SVGSVGElement>('[data-opening-window]');
      if(!svg){store.set(NONE);return;}
      // Art inside the garment sits right on the inside fabric, so the drawing's lines, the zip and its pull all stay over it.
      const lining=[...preview.querySelectorAll<HTMLElement>('[data-opening-inside]')].map(layer=>Number(layer.style.zIndex)||0);
      if(measuredFor!==svg)zone.style.setProperty('--inside-art-depth',String(lining.length?Math.max(...lining):239));
      const parts={through:svg.dataset.through??'',taken:svg.dataset.taken??'',widest:svg.dataset.widest??'',exists:true};
      // The garment stays put while its zip slides, so only the cut is read then: measuring would force a layout each step.
      if(store.value.exists&&isOpeningSliding(preview)&&measuredFor===svg){store.set({...parts,matrix:store.value.matrix});return;}
      const m=svg.getScreenCTM(),box=zone.getBoundingClientRect(),k=zone.clientWidth/box.width;
      if(!m||!Number.isFinite(k)||!k)return;
      measuredFor=svg;store.set({...parts,matrix:[m.a*k,m.b*k,m.c*k,m.d*k,(m.e-box.left)*k,(m.f-box.top)*k]});
    };
    read();
    const observer=new MutationObserver(records=>{if(records.some(r=>r.type==='attributes'?(r.target as Element).hasAttribute('data-opening-window'):[...r.addedNodes,...r.removedNodes].some(n=>n instanceof Element&&(n.matches('[data-opening-window],[data-garment-camera],[data-tshirt-preview],[data-artwork-camera-layer]')))))read();});
    observer.observe(preview,{subtree:true,childList:true,attributes:true,attributeFilter:['data-through','data-taken','data-opening-window']});
    const resize=new ResizeObserver(read);resize.observe(zone);resize.observe(preview);
    return()=>{observer.disconnect();resize.disconnect();};
  },[zone,enabled,store]);
  return store;
}

const nothing=()=>()=>{};
export function useOpeningLive(face?:GarmentFace){const store=useContext(OpeningContext);const live=()=>Boolean(face&&store?.value.exists);return useSyncExternalStore(store&&face?store.subscribe:nothing,live,live);}

/** The live cut for one print, in that print's own coordinates. */
export function OpeningClip({id,face,width,height,x,y,rotation,bleed}:{id:string;face:GarmentFace;width:number;height:number;x:number;y:number;rotation:number;bleed:number}){
  const store=useContext(OpeningContext)!,now=()=>store.value,opening=useSyncExternalStore(store.subscribe,now,now),m=opening.matrix;
  const outer='M-6000,-6000H8000V8000H-6000Z';
  return <svg aria-hidden="true" width="0" height="0" className="absolute left-0 top-0" data-opening-clip={face}><defs><clipPath id={id} clipPathUnits="userSpaceOnUse">
    <path transform={`translate(${width/2+bleed} ${height/2+bleed}) rotate(${-rotation}) translate(${-x} ${-y}) matrix(${m.join(' ')})`} clipRule="evenodd" d={face==='inside'?opening.through||'M0,0':outer+opening.taken}/>
  </clipPath></defs></svg>;
}
export const useClipId=()=>'opening-clip-'+useId().replace(/:/g,'');

/** Decides once which side of the garment a print is on, and again whenever the print itself is moved. */
export function useArtworkFaces(store:OpeningStore,elements:DesignElement[],side:'front'|'back',onFaces?:(faces:Record<string,GarmentFace>)=>void){
  const seen=useRef(new Map<string,string>()),handler=useRef(onFaces);handler.current=onFaces;
  const state=()=>store.value.exists?store.value.through?2:1:0,opening=useSyncExternalStore(store.subscribe,state,state);
  // Art saved before this was recorded was placed with the zip open, so it is judged against the open zip.
  const opened=useRef(false);
  useEffect(()=>{
    if(!opening)return;
    const first=!opened.current;opened.current=true;
    const faces:Record<string,GarmentFace>={};
    for(const element of elements){
      if((element.side??'front')!==side||element.patternTarget||element.garmentClipPart||element.patternCoverage==='garment'||element.type==='distress')continue;
      const shape=[element.x,element.y,element.width,element.height,element.rotation].map(Math.round).join(),before=seen.current.get(element.id);
      seen.current.set(element.id,shape);
      if(element.garmentFace&&(before===undefined||before===shape||opening===1))continue;
      const face=store.faceOf(element,element.garmentFace==='inside'||!element.garmentFace&&first);if(face!==element.garmentFace)faces[element.id]=face;
    }
    if(Object.keys(faces).length)handler.current?.(faces);
  },[elements,side,opening,store]);
}
