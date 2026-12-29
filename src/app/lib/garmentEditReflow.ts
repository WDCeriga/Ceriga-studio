import type {DesignElement} from '../components/builder/PrintStudioEditor';
import type {ResolvedGarmentLayer} from '../data/garmentSvgCatalog';
import {shoulderFabricGeometry} from '../data/tshirtShoulderGeometry';
import {artworkBounds} from './artworkGeometry';
import type {PanellingSeam,BoundaryLoop} from '../features/panelling/panellingTypes';
import type {GarmentDetail} from '../data/garmentDetails';

export type PartFrame={x:number;y:number;width:number;height:number};
export type LayoutSnapshot={key:string;fit:string;frames:Record<string,PartFrame>};
type Point={x:number;y:number};
export function garmentLayoutKey(s:{garmentType?:unknown;fit?:unknown;visualWidthPercent?:unknown;torsoCrop?:unknown;tshirtAssetSelection?:unknown;shoulderConstruction?:unknown;measurements?:unknown;customAssetInstances?:unknown;tshirtHemStyles?:{editing?:{regions?:Record<string,{construction?:unknown;depthCm?:unknown;openingCm?:unknown;finish?:unknown}>}};neckFinish?:unknown}){
 return JSON.stringify([s.garmentType,s.fit,s.torsoCrop??0,s.visualWidthPercent??0,s.tshirtAssetSelection,s.shoulderConstruction,s.measurements,s.customAssetInstances,s.neckFinish,Object.entries(s.tshirtHemStyles?.editing?.regions??{}).map(([id,h])=>[id,h.construction,h.depthCm,h.openingCm,h.finish])]);
}
export function nativePartFrames(layers:ResolvedGarmentLayer[]){
 const frames:Record<string,PartFrame>={},rings:Record<string,Point[][]>={},roles:Record<string,('outer'|'hole')[]>={};
 for(const layer of layers){
  if(layer.kind!=='solid'||/lining|innerBack|ink/i.test(layer.id))continue;
  const shape=shoulderFabricGeometry(layer.svgRaw);const ps=shape.flat(2);if(ps.length<4)continue;
  const x=Math.min(...ps.map(p=>p[0])),y=Math.min(...ps.map(p=>p[1])),right=Math.max(...ps.map(p=>p[0])),bottom=Math.max(...ps.map(p=>p[1]));
  if(right-x<1||bottom-y<1)continue;
  frames[layer.id]={x,y,width:right-x,height:bottom-y};rings[layer.id]=shape.flatMap(p=>p.map(r=>r.map(([x,y])=>({x,y}))));
  roles[layer.id]=shape.flatMap(p=>p.map((_,i)=>i===0?'outer' as const:'hole' as const));
 }
 return {frames,rings,roles};
}
const inside=(p:Point,r:PartFrame)=>p.x>=r.x&&p.x<=r.x+r.width&&p.y>=r.y&&p.y<=r.y+r.height;
export function chooseAnchorPart(p:Point,frames:Record<string,PartFrame>,preferred?:string){
 if(preferred&&frames[preferred])return preferred;
 return Object.entries(frames).filter(([id,r])=>!id.startsWith('@')&&inside(p,r)).sort((a,b)=>a[1].width*a[1].height-b[1].width*b[1].height)[0]?.[0]??(frames.base?'base':frames.body?'body':Object.keys(frames)[0]);
}
export function mapPartPoint(p:Point,a:PartFrame,b:PartFrame):Point{return{x:b.x+(p.x-a.x)/a.width*b.width,y:b.y+(p.y-a.y)/a.height*b.height};}
function nearest(p:Point,rings:Point[][]){let best=p,distance=Infinity;for(const ring of rings)for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length],dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1))),q={x:a.x+dx*t,y:a.y+dy*t},d=Math.hypot(q.x-p.x,q.y-p.y);if(d<distance){distance=d;best=q;}}return best;}

/** Preserve every object/id; adapt its frame, leaving native paths, text and groups editable. */
export function reflowArtwork(elements:DesignElement[],side:'front'|'back',before:Record<string,PartFrame>,after:Record<string,PartFrame>,contains?:(id:string,x:number,y:number)=>boolean){
 return elements.map(element=>{
  if((element.side??'front')!==side||element.tracingReference||element.type==='pattern')return element;
  const id=chooseAnchorPart(element,before,element.garmentAnchorPart),targetId=after[id]?id:id?.includes(':panel-')?Object.keys(after).find(key=>key.endsWith(id.slice(id.indexOf(':panel-')))):undefined;
  const a=before[id],b=targetId?after[targetId]:undefined;if(!a||!b)return {...element,garmentAnchorPart:id};
  const point=mapPartPoint(element,a,b),scale=Math.min(b.width/a.width,b.height/a.height);
  let next={...element,garmentAnchorPart:targetId,x:point.x,y:point.y,width:Math.max(.1,element.width*scale),height:Math.max(.1,element.height*scale),...(element.type==='text'?{fontSize:(element.fontSize??30)*scale}:{})};
  if(element.garmentAllowEdgeWrap)return next;
  const fit=()=>{const box=artworkBounds(next);next={...next,x:next.x+Math.max(0,b.x-box.x)-Math.max(0,box.x+box.width-b.x-b.width),y:next.y+Math.max(0,b.y-box.y)-Math.max(0,box.y+box.height-b.y-b.height)};};
  const box=artworkBounds(next),limit=Math.min(1,b.width/Math.max(.1,box.width),b.height/Math.max(.1,box.height));next={...next,width:next.width*limit,height:next.height*limit,...(next.type==='text'?{fontSize:(next.fontSize??30)*limit}:{})};fit();
  if(contains){
   if(!contains(targetId!,next.x,next.y)){let best:Point|undefined,d=Infinity;for(let row=1;row<10;row++)for(let col=1;col<10;col++){const q={x:b.x+b.width*col/10,y:b.y+b.height*row/10};if(contains(targetId!,q.x,q.y)&&Math.hypot(q.x-next.x,q.y-next.y)<d){best=q;d=Math.hypot(q.x-next.x,q.y-next.y);}}if(best)next={...next,...best};}
   for(let i=0;i<30;i++){const r=artworkBounds(next),points=[[r.x,r.y],[r.x+r.width,r.y],[r.x,r.y+r.height],[r.x+r.width,r.y+r.height],[next.x,next.y]];if(points.every(([x,y])=>contains(targetId!,x,y)))break;next={...next,width:next.width*.92,height:next.height*.92,...(next.type==='text'?{fontSize:(next.fontSize??30)*.92}:{})};}
  }
  return next;
 });
}

export function reflowPanelSeams(seams:PanellingSeam[],side:'front'|'back',oldFit:string,newFit:string,before:Record<string,PartFrame>,after:Record<string,PartFrame>,rings:Record<string,Point[][]>){
 return seams.map(seam=>{
  if((seam.view??'front')!==side||(seam.fit??oldFit)!==oldFit)return seam;
  const id=seam.parentSurfaceId??'base',a=before[id],b=after[id];if(!a||!b)return {...seam,fit:newFit};
  return {...seam,fit:newFit,anchors:seam.anchors.map((p,i)=>{let q=mapPartPoint(p,a,b);if((i===0||i===seam.anchors.length-1)&&!(seam.anchors.length>2&&Math.hypot(seam.anchors[0].x-seam.anchors.at(-1)!.x,seam.anchors[0].y-seam.anchors.at(-1)!.y)<.01))q=nearest(q,rings[id]??[]);return {...p,...q,incoming:p.incoming?mapPartPoint(p.incoming,a,b):undefined,outgoing:p.outgoing?mapPartPoint(p.outgoing,a,b):undefined};})};
 });
}
export function reflowPanelBoundaries(rows:BoundaryLoop[],side:'front'|'back',oldFit:string,newFit:string,before:Record<string,PartFrame>,after:Record<string,PartFrame>,rings:Record<string,Point[][]>={},roles:Record<string,('outer'|'hole')[]>={}){
 const used=new Set<string>(),size=(r:Point[])=>r.length?Math.hypot(Math.max(...r.map(p=>p.x))-Math.min(...r.map(p=>p.x)),Math.max(...r.map(p=>p.y))-Math.min(...r.map(p=>p.y))):0;
 // Biggest outline first, and only onto one of about its own size: a drawing's stray specks must not take the outline of the piece.
 const sizes=new Map(rows.map(row=>[row,size(row.points)])),done=new Map([...rows].sort((a,b)=>sizes.get(b)!-sizes.get(a)!).map(row=>[row,moved(row)]));
 return rows.map(row=>done.get(row)!);
 function moved(row:BoundaryLoop):BoundaryLoop{
 if((row.view??'front')!==side||(row.fit??oldFit)!==oldFit)return row;
 const id=row.surfaceId??'base',a=before[id],b=after[id];
 const mapped=a&&b?row.points.map(p=>mapPartPoint(p,a,b)):row.points;
 const center=(r:Point[])=>({x:r.reduce((n,p)=>n+p.x,0)/Math.max(1,r.length),y:r.reduce((n,p)=>n+p.y,0)/Math.max(1,r.length)}),from=center(mapped),large=size(mapped);
 const candidate=(rings[id]??[]).map((points,i)=>({points,i,role:roles[id]?.[i]??(i===0?'outer':'hole')})).filter(r=>r.role===row.role&&!used.has(id+':'+r.i)&&size(r.points)<large*2.5+4&&large<size(r.points)*2.5+4).sort((a,b)=>{const x=center(a.points),y=center(b.points);return Math.hypot(x.x-from.x,x.y-from.y)-Math.hypot(y.x-from.x,y.y-from.y)})[0];
 if(candidate)used.add(id+':'+candidate.i);
 return {...row,fit:newFit,points:candidate?.points??mapped};
 }}
export function reflowDetails(details:GarmentDetail[],side:'front'|'back',before:Record<string,PartFrame>,after:Record<string,PartFrame>){
 const a=before.base,b=after.base;if(!a||!b)return details;
 const move=(p:Point)=>{const id=chooseAnchorPart(p,before),from=before[id],to=after[id];return from&&to?mapPartPoint(p,from,to):p;};
 return details.map(detail=>{
  if((detail.view??'front')!==side)return detail;
  if(detail.opening){const o=detail.opening;
   const curve=(points:NonNullable<typeof o.curve>)=>points.map(p=>({...p,...move(p),incoming:p.incoming?move(p.incoming):undefined,outgoing:p.outgoing?move(p.outgoing):undefined}));
   return {...detail,opening:{...o,start:move(o.start),end:move(o.end),...(o.curve?{curve:curve(o.curve)}:{}),...(o.garmentAnchor?{garmentAnchor:move(o.garmentAnchor)}:{}),defaults:o.defaults?{...o.defaults,start:move(o.defaults.start),end:move(o.defaults.end),...(o.defaults.curve?{curve:curve(o.defaults.curve)}:{})}:o.defaults}};}
  const point={x:a.x+detail.x*a.width,y:a.y+detail.y*a.height},id=chooseAnchorPart(point,before),from=before[id],to=after[id];if(!from||!to)return detail;
  const q=mapPartPoint(point,from,to),scale=Math.min(to.width/from.width,to.height/from.height)/(b.width/a.width);
  return {...detail,x:(q.x-b.x)/b.width,y:(q.y-b.y)/b.height,scale:(detail.scale??1)*scale};
 });
}
export function remapFitAssignments<T>(values:Record<string,T>|undefined,side:'front'|'back',oldFit:string,newFit:string){if(!values||oldFit===newFit)return values;const prefix=side+':'+encodeURIComponent(oldFit)+':';return {...values,...Object.fromEntries(Object.entries(values).filter(([id])=>id.startsWith(prefix)).map(([id,value])=>[side+':'+encodeURIComponent(newFit)+':'+id.slice(prefix.length),value]))};}
