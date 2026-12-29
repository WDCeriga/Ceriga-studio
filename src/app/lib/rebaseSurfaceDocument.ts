import type {DesignElement} from '../components/builder/PrintStudioEditor';
import {shapePathData} from './shapeGeometry';
import type {SurfaceArtwork} from './artworkSurface';
/** Stable semantic keys avoid global SVG-leaf indices when legacy blocks are inserted. */
export function sourceElementKeys(elements:DesignElement[]){const counts=new Map<string,number>(),keys=new Map<string,string>();for(const e of elements){if(!e.svgPrecision)continue;const prefix=[e.svgPrecision.owner??'construction',e.svgPrecision.node.tag].join(':'),index=counts.get(prefix)??0;counts.set(prefix,index+1);keys.set(e.id,prefix+':'+index)}return keys}
export function rebaseSurfaceArtwork(saved:SurfaceArtwork,fresh:SurfaceArtwork):SurfaceArtwork{
 const oldKeys=sourceElementKeys(saved.document.elements),newKeys=sourceElementKeys(fresh.document.elements),oldByKey=new Map(saved.document.elements.filter(e=>e.svgPrecision).map(e=>[oldKeys.get(e.id),e])),ids=new Map<string,string>();
 const reserved=new Set([...saved.document.elements.map(e=>e.id),...fresh.document.elements.map(e=>e.id)]);
 // Once every line of a block was taken off, a longer wording that wraps must not bring its extra lines back.
 const group=(key:string)=>key.slice(0,key.lastIndexOf(':')),live=new Set([...oldKeys.values()].map(group)),gone=new Set((saved.document.deletedSourceKeys??[]).map(group).filter(key=>!key.startsWith('construction:')&&!live.has(key)));
 const elements=fresh.document.elements.flatMap(e=>{const key=newKeys.get(e.id);if(key&&saved.document.deletedSourceKeys?.includes(key))return[];const previous=oldByKey.get(key);if(!previous?.svgPrecision){if(key&&gone.has(group(key)))return[];if(saved.document.elements.some(old=>old.id===e.id)){let id=e.id+'-source',suffix=0;while(reserved.has(id))id=e.id+'-source-'+(++suffix);reserved.add(id);ids.set(e.id,id);return[{...e,id}];}return[e];}ids.set(e.id,previous.id);const base=previous.svgPrecision.base,next={...e,id:previous.id};
 for(const field of Object.keys(previous) as (keyof DesignElement)[]){if(['id','svgPrecision','x','y','width','height','rotation','frameId'].includes(field))continue;if(JSON.stringify(previous[field])!==JSON.stringify(base[field])&&JSON.stringify(e[field])===JSON.stringify(base[field]))(next as any)[field]=structuredClone(previous[field]);}
 next.x+=previous.x-(base.x??previous.x);next.y+=previous.y-(base.y??previous.y);next.width*=previous.width/(base.width??previous.width);next.height*=previous.height/(base.height??previous.height);next.rotation+=previous.rotation-(base.rotation??previous.rotation);return[next];});
 const sx=fresh.surface.width/saved.surface.width,sy=fresh.surface.height/saved.surface.height;
 const resized=sx!==1||sy!==1;
 const labelSurface=['label','tagFace'].includes(fresh.surface.kind),shapeChanged=shapePathData(saved.surface.outline)!==shapePathData(fresh.surface.outline);
 const curved=fresh.document.elements.some(e=>e.svgPrecision?.node.tag==='ellipse'&&e.svgPrecision.parents.some(p=>'data-label-fabric' in p.attrs));
 const reflow=(e:DesignElement)=>{
  if(!labelSurface||e.surfaceRole==='frame')return resized?{...e,x:e.x*sx,y:e.y*sy,width:e.width*sx,height:e.height*sy,...(e.type==='text'&&e.fontSize?{fontSize:e.fontSize*Math.min(sx,sy),...(e.letterSpacing?{letterSpacing:e.letterSpacing*Math.min(sx,sy)}:{})}:{})}:e;
  if(!resized&&!shapeChanged)return e;
  const anchor=e.surfaceResizeAnchor??{surfaceWidth:saved.surface.width,surfaceHeight:saved.surface.height,x:e.x,y:e.y,width:e.width,height:e.height,fontSize:e.fontSize};
  const w=fresh.surface.width,h=fresh.surface.height;let factor=Math.min(w/anchor.surfaceWidth,h/anchor.surfaceHeight),width=anchor.width*factor,height=anchor.height*factor,x=anchor.x*w/anchor.surfaceWidth,y=anchor.y*h/anchor.surfaceHeight;
  const angle=(e.rotation??0)*Math.PI/180,extent=(width:number,height:number)=>({x:Math.abs(Math.cos(angle))*width+Math.abs(Math.sin(angle))*height,y:Math.abs(Math.sin(angle))*width+Math.abs(Math.cos(angle))*height});
  // Fit within an inscribed rectangle for oval/circular labels, preserving glyph and logo aspect ratio.
  const safe=curved?Math.SQRT1_2:.96,roomW=w*safe,roomH=h*safe,box=extent(width,height),fit=Math.min(1,roomW/Math.max(.001,box.x),roomH/Math.max(.001,box.y));factor*=fit;width*=fit;height*=fit;const fitted=extent(width,height);
  x=Math.max((w-roomW+fitted.x)/2,Math.min((w+roomW-fitted.x)/2,x));y=Math.max((h-roomH+fitted.y)/2,Math.min((h+roomH-fitted.y)/2,y));
  return {...e,x,y,width,height,surfaceResizeAnchor:anchor,...(e.type==='text'&&anchor.fontSize?{fontSize:anchor.fontSize*factor,...(e.letterSpacing&&e.fontSize?{letterSpacing:e.letterSpacing*anchor.fontSize*factor/e.fontSize}:{})}:{})};
 };
 elements.push(...saved.document.elements.filter(e=>!e.svgPrecision).map(reflow));const order=new Map(saved.document.elements.map((e,i)=>[e.id,i]));elements.sort((a,b)=>(order.get(a.id)??1e9)-(order.get(b.id)??1e9));
 const scene=structuredClone(fresh.document.scene);const remap=(nodes:typeof scene)=>nodes.forEach(n=>{if(n.artworkId)n.artworkId=ids.get(n.artworkId)??n.artworkId;if(n.children)remap(n.children)});remap(scene);
 return{surface:fresh.surface,document:{...fresh.document,elements,scene,frames:[...fresh.document.frames.map(f=>({...f,artworks:f.artworks.map(id=>ids.get(id)??id)})),...saved.document.frames.filter(frame=>!frame.sourceKey&&!fresh.document.frames.some(next=>next.id===frame.id)).map(frame=>resized?{...frame,x:frame.x*sx,y:frame.y*sy,width:frame.width*sx,height:frame.height*sy}:frame)],deletedSourceKeys:saved.document.deletedSourceKeys,revision:saved.document.revision+(labelSurface?1:0)}};
}
