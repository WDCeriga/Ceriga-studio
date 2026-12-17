import {createContext,useContext,useEffect,useState} from 'react';
import {distressPalette,DEFAULT_DISTRESS_PALETTE,type DistressPalette} from '../../../lib/distressRendering';

export const GarmentWearHostContext=createContext<HTMLElement|null>(null);
function fabricPaint(piece:Element|null):string|undefined {
 if(!piece)return;
 let color=getComputedStyle(piece).fill;
 const pattern=color.match(/url\(["']?(?:[^#)]*#)([^"')]+)["']?\)/);
 if(pattern){const paint=piece.closest('svg')?.querySelector(`#${CSS.escape(pattern[1])} rect`);if(paint)color=getComputedStyle(paint).fill}
 return color&&color!=='none'&&!color.startsWith('url')?color:undefined;
}
/**
 * The garment's pieces with their screen transforms and colours. Marks look colours up in bursts (a whole wear layer at
 * once), so this is measured once per burst instead of re-reading layout and styles for every piece of every mark.
 */
type PieceInfo={piece:SVGGeometryElement;inverse:DOMMatrix|null;color:string|undefined};
const pieceBursts=new WeakMap<Element,PieceInfo[]>();
function garmentPieces(garment:Element):PieceInfo[] {
  let pieces=pieceBursts.get(garment);
  if(pieces)return pieces;
  pieces=Array.from(garment.querySelectorAll<SVGGeometryElement>('[data-fabric-base]')).reverse().map(piece=>{
    let inverse:DOMMatrix|null=null;
    try{inverse=piece.getScreenCTM()?.inverse()??null}catch{inverse=null}
    return{piece,inverse,color:undefined};
  });
  pieceBursts.set(garment,pieces);
  setTimeout(()=>pieceBursts.delete(garment),0);
  return pieces;
}
/** Sample the actual SVG piece beneath the mark, including independently coloured panels. */
export function garmentWearPalette(host:HTMLElement|null,x=.5,y=.5):DistressPalette {
  const root=host?.closest('[data-design-canvas]');
  const garment=root?.querySelector('[data-print-garment-preview]');
  if(!host||!garment)return DEFAULT_DISTRESS_PALETTE;
  // A collar facing is not the backing of every tear on the garment.
  const inner=garment.querySelector('[data-garment-interior-color]')?.getAttribute('data-garment-interior-color')??undefined;
  const rect=host.getBoundingClientRect(),screen=new DOMPoint(rect.left+x*rect.width,rect.top+y*rect.height);
  for(const info of garmentPieces(garment)) {
    try {
      if(!info.inverse||!info.piece.isPointInFill(screen.matrixTransform(info.inverse)))continue;
      if(info.color===undefined)info.color=fabricPaint(info.piece)??'';
      if(info.color){const palette=distressPalette(info.color);return {...palette,opening:inner??palette.shadow};}
    } catch { /* Detached or non-invertible source during an SVG rebuild. */ }
  }
  return distressPalette('#414141',inner);
}
/**
 * One watcher per garment, shared by every wear mark. It ignores artwork, editor chrome and eraser masks (they never change
 * fabric colours) and tells marks at most once per frame, so painting or erasing wear no longer re-reads the garment
 * for every mark on every move.
 */
const garmentWatchers=new WeakMap<Element,{observer:MutationObserver;listeners:Set<()=>void>;frame:number}>();
/** Colours already looked up, per garment preview and rough spot. Cleared whenever the garment itself changes. */
const paletteCache=new WeakMap<Element,Map<string,DistressPalette>>();
const ignoredMutation=(record:MutationRecord)=>{const target=record.target instanceof Element?record.target:record.target.parentElement;return Boolean(target?.closest('[data-print-id],[data-editor-chrome],mask,[data-asset-content]'))||isWearCutoutMutation(record)};
function watchGarment(garment:Element,listener:()=>void){
  let watcher=garmentWatchers.get(garment);
  if(!watcher){
    const created={observer:new MutationObserver(records=>{if(records.every(ignoredMutation)||created.frame)return;paletteCache.delete(garment);created.frame=requestAnimationFrame(()=>{created.frame=0;created.listeners.forEach(notify=>notify())})}),listeners:new Set<()=>void>(),frame:0};
    created.observer.observe(garment,{subtree:true,childList:true,attributes:true,attributeOldValue:true,attributeFilter:['fill','style','class','transform','data-garment-interior-color','data-garment-wear-cutouts']});
    garmentWatchers.set(garment,created);watcher=created;
  }
  watcher.listeners.add(listener);
  return()=>{const current=garmentWatchers.get(garment);if(!current)return;current.listeners.delete(listener);if(!current.listeners.size){current.observer.disconnect();if(current.frame)cancelAnimationFrame(current.frame);garmentWatchers.delete(garment)}};
}
export function useGarmentWearPalette(x:number,y:number) {
  const host=useContext(GarmentWearHostContext),[palette,setPalette]=useState(DEFAULT_DISTRESS_PALETTE);
  useEffect(()=>{
    const garment=host?.closest('[data-design-canvas]')?.querySelector('[data-print-garment-preview]');
    const update=()=>{
      const fx=x/Math.max(1,host?.clientWidth??800),fy=y/Math.max(1,host?.clientHeight??700),key=Math.round(fx*40)+','+Math.round(fy*40);
      let cache=garment?paletteCache.get(garment):undefined;if(garment&&!cache){cache=new Map();paletteCache.set(garment,cache)}
      const next=cache?.get(key)??garmentWearPalette(host,fx,fy);cache?.set(key,next);
      setPalette(old=>old===next?old:next);
    };
    update();
    if(!garment)return;
    return watchGarment(garment,update);
  },[host,x,y]);
  return palette;
}

/**
 * Colours for every mark of one wear layer at once (one garment watcher per layer, not one per mark).
 * Marks close together share a looked-up colour, and the list only changes when a colour actually does.
 */
export function useGarmentWearPalettes(points:Array<{x:number;y:number}>) {
  const host=useContext(GarmentWearHostContext);
  const key=points.map(p=>Math.round(p.x)+','+Math.round(p.y)).join(';');
  const [palettes,setPalettes]=useState<DistressPalette[]>(()=>points.map(()=>DEFAULT_DISTRESS_PALETTE));
  useEffect(()=>{
    const garment=host?.closest('[data-design-canvas]')?.querySelector('[data-print-garment-preview]');
    const update=()=>{
      const width=Math.max(1,host?.clientWidth??800),height=Math.max(1,host?.clientHeight??700);
      let cache=garment?paletteCache.get(garment):undefined;if(garment&&!cache){cache=new Map();paletteCache.set(garment,cache)}
      const next=points.map(p=>{const fx=p.x/width,fy=p.y/height,spot=Math.round(fx*40)+','+Math.round(fy*40);const known=cache?.get(spot);if(known)return known;const found=garmentWearPalette(host,fx,fy);cache?.set(spot,found);return found});
      setPalettes(old=>old.length===next.length&&old.every((p,i)=>p===next[i])?old:next);
    };
    update();
    if(!garment)return;
    return watchGarment(garment,update);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[host,key]);
  return palettes.length===points.length?palettes:points.map(()=>DEFAULT_DISTRESS_PALETTE);
}

/**
 * Wear holes are cut with a CSS mask on the garment camera (plus a hidden measuring probe). That never changes the
 * garment's shape or fabric, so watchers that redraw from the garment skip these changes (observe with attributeOldValue).
 */
export function isWearCutoutMutation(record:MutationRecord) {
  const target=record.target instanceof Element?record.target:record.target.parentElement;
  if(target?.closest('[data-wear-mask-probe],[data-wear-backing]'))return true;
  if(record.type==='attributes'&&target?.hasAttribute('data-garment-camera')){
    if(record.attributeName==='data-garment-wear-cutouts')return true;
    const withoutMask=(style:string|null)=>(style??'').split(';').map(part=>part.trim()).filter(part=>part&&!/^(-webkit-)?mask/i.test(part)).join(';');
    if(record.attributeName==='style'&&record.oldValue!==null&&withoutMask(record.oldValue)===withoutMask(target.getAttribute('style')))return true;
  }
  return record.type==='childList'&&record.addedNodes.length+record.removedNodes.length>0&&[...record.addedNodes,...record.removedNodes].every(node=>node instanceof Element&&(node.hasAttribute('data-wear-mask-probe')||node.hasAttribute('data-wear-backing')));
}
