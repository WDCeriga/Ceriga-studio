import polygonClipping, { type MultiPolygon, type Pair } from 'polygon-clipping';
import { shoulderFabricGeometry, shoulderGeometryPath } from './tshirtShoulderGeometry';
import { inheritedSvgFill } from '../lib/garmentPatternMask';
import type { ResolvedGarmentLayer } from './garmentSvgCatalog';
import type { HemSettings, TshirtHemStyles } from './tshirtHemStyles';

export type HemEdgeMark={at:number;radius:number;depth:number;fray:number;seed:number};
export type HemEdgeBrushSettings={region:string;mode:'paint'|'restore';size:number;depth:number;fray:number};
export type HemEdgeFrame={ux:number;uy:number;nx:number;ny:number;left:number;right:number;top:number;bottom:number};
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
export function hemWearColour(layerId:string,colours:Partial<Record<string,string>>|undefined,body:string){
 const region=layerId.replace(/^edgeWear(?:Fray|Knit)-/,'');
 const parent=region==='trouserCuffRight'?'trouserLegRight':region.startsWith('sleeveHem')?region.replace('sleeveHem','sleeve'):region.startsWith('underlayerHem')?region.replace('underlayerHem','underSleeve'):'base';
 return colours?.[region]??colours?.[parent]??body;
}
export function hemEdgeFrame(shape:MultiPolygon):HemEdgeFrame|null {
 const ps=shape.flat(2);if(ps.length<4)return null;
 const xs=ps.map(p=>p[0]),ys=ps.map(p=>p[1]);
 const cx=(Math.min(...xs)+Math.max(...xs))/2,cy=(Math.min(...ys)+Math.max(...ys))/2;
 const xx=ps.reduce((s,p)=>s+(p[0]-cx)**2,0),yy=ps.reduce((s,p)=>s+(p[1]-cy)**2,0),xy=ps.reduce((s,p)=>s+(p[0]-cx)*(p[1]-cy),0);
 const a=.5*Math.atan2(2*xy,xx-yy),ux=Math.cos(a),uy=Math.sin(a),sign=ux>=0?1:-1,nx=-uy*sign,ny=ux*sign;
 const t=ps.map(p=>p[0]*ux+p[1]*uy),n=ps.map(p=>p[0]*nx+p[1]*ny);
 return {ux,uy,nx,ny,left:Math.min(...t),right:Math.max(...t),top:Math.min(...n),bottom:Math.max(...n)};
}
/** Local painted wear is independent of construction: a rib band remains a rib band. */
export function applyHemEdgeWear(styles:TshirtHemStyles|undefined,region:string,marks:HemEdgeMark[],mode:'paint'|'restore'|'reset'='paint',frame?:HemEdgeFrame):TshirtHemStyles {
 if(!region||!Array.isArray(marks)||marks.length>256)throw new Error('Choose a hem and at most 256 edge marks.');
 const previous=styles?.editing?.regions?.[region]??{};
 let next=previous.edgeWear??[];
 if(mode==='reset')next=[];
 else {
  for(const mark of marks){
   if(![mark.at,mark.radius,mark.depth,mark.fray,mark.seed].every(Number.isFinite)||mark.at<0||mark.at>1||mark.radius<.005||mark.radius>.3||mark.depth<.01||mark.depth>.75||mark.fray<0||mark.fray>100)throw new Error('Edge wear must stay within the native brush limits.');
   if(mode==='restore')next=next.filter(old=>Math.abs(old.at-mark.at)>mark.radius+old.radius*.5);
   else {
    next=next.filter(old=>Math.abs(old.at-mark.at)>Math.min(old.radius,mark.radius)*.3);
    next=[...next,{...mark}];
   }
  }
 }
 return {...styles,editing:{...styles?.editing,regions:{...styles?.editing?.regions,[region]:{...previous,...(frame?{edgeWearAxis:{x:frame.ux,y:frame.uy},edgeWearBandDepth:frame.bottom-frame.top}:{}),edgeWear:next.slice(-256)}}}};
}

/** Palette changes affect colour, never load or erase a different tear layout. */
export function preserveHemEdgeWear(incoming:TshirtHemStyles|undefined,current:TshirtHemStyles|undefined):TshirtHemStyles|undefined {
 const regions={...incoming?.editing?.regions};
 for(const id of new Set([...Object.keys(regions),...Object.keys(current?.editing?.regions??{})])){
  const {edgeWear,edgeWearAxis,edgeWearBandDepth,...rest}=regions[id]??{};
  const saved=current?.editing?.regions?.[id];
  regions[id]={...rest,...(saved?.edgeWear!==undefined?{edgeWear:saved.edgeWear,edgeWearAxis:saved.edgeWearAxis,edgeWearBandDepth:saved.edgeWearBandDepth}:{})};
 }
 return Object.keys(regions).length?{...incoming,editing:{...incoming?.editing,regions}}:incoming;
}

export function hemEdgeTarget(layers:ResolvedGarmentLayer[],region:string,settings?:HemSettings){
 const hem=layers.find(l=>l.id===region),shape=hem?shoulderFabricGeometry(hem.svgRaw):[];
 const frame=hemEdgeFrame(shape);if(hem&&frame&&frame.bottom-frame.top>1)return {layer:hem,shape,frame};
 const parentId=region==='trouserCuffRight'?'trouserLegRight':region.startsWith('sleeveHem')?region.replace('sleeveHem','sleeve'):region.startsWith('underlayerHem')?region.replace('underlayerHem','underSleeve'):'base';
 const layer=layers.find(l=>l.id===parentId);if(!layer)return null;
 const parentShape=shoulderFabricGeometry(layer.svgRaw),points=parentShape.flat(2);if(points.length<4)return null;
 let ux=settings?.edgeWearAxis?.x??1,uy=settings?.edgeWearAxis?.y??0;
 const length=Math.hypot(ux,uy)||1;ux/=length;uy/=length;let nx=-uy,ny=ux;if(ny<0){nx=-nx;ny=-ny;}
 const ts=points.map(p=>p[0]*ux+p[1]*uy),ns=points.map(p=>p[0]*nx+p[1]*ny),bottom=Math.max(...ns),top=bottom-Math.min(settings?.edgeWearBandDepth??32,(bottom-Math.min(...ns))*.2);
 const world=(t:number,n:number):Pair=>[t*ux+n*nx,t*uy+n*ny];
 const strip:MultiPolygon=[[[world(Math.min(...ts)-1,top),world(Math.max(...ts)+1,top),world(Math.max(...ts)+1,bottom+1),world(Math.min(...ts)-1,bottom+1),world(Math.min(...ts)-1,top)]]];
 const edge=polygonClipping.intersection(parentShape,strip).flat(2);if(!edge.length)return null;
 const t=edge.map(p=>p[0]*ux+p[1]*uy);
 return {layer,shape:parentShape,frame:{ux,uy,nx,ny,left:Math.min(...t),right:Math.max(...t),top,bottom}};
}

export function hemEdgeCuts(frame:HemEdgeFrame,marks:HemEdgeMark[],shape?:MultiPolygon){
 const width=frame.right-frame.left,height=frame.bottom-frame.top;
 const world=(t:number,n:number):Pair=>[t*frame.ux+n*frame.nx,t*frame.uy+n*frame.ny];
 const contours=shape?.flatMap(p=>p.map(r=>r.map(([x,y])=>({t:x*frame.ux+y*frame.uy,n:x*frame.nx+y*frame.ny}))));
 const edgeAt=(t:number)=>{
  const hits:number[]=[];
  for(const ring of contours??[])for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length];if((a.t>t)===(b.t>t))continue;hits.push(a.n+(t-a.t)*(b.n-a.n)/(b.t-a.t));}
  return hits.length?{bottom:Math.max(...hits),top:Math.max(frame.top,Math.min(...hits))}:{bottom:frame.bottom,top:frame.top};
 };
 const cuts:MultiPolygon=[],fibres:string[]=[],remnants:string[]=[];
 for(const mark of marks){
  let seed=mark.seed>>>0;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  const c=frame.left+clamp(mark.at,0,1)*width,r=clamp(mark.radius,.005,.3)*width,d=clamp(mark.depth,.01,.75)*height;
  const edge:Pair[]=Array.from({length:13},(_,i)=>{const t=c-r+2*r*i/12,falloff=Math.sin(Math.PI*i/12),local=edgeAt(t),depth=Math.min(d,(local.bottom-local.top)*clamp(mark.depth,.01,.75));return world(t,local.bottom-depth*falloff*(.62+rand()*.38))});
  const ring=[world(c-r,frame.bottom+height+20),...edge,world(c+r,frame.bottom+height+20),world(c-r,frame.bottom+height+20)];cuts.push([ring]);
  for(let i=1;i<12;i+=2){if(rand()*100>mark.fray)continue;const p=edge[i],len=height*(.06+rand()*.16)*(1+Math.max(0,mark.fray-65)/12),bend=(rand()-.5)*len*.6;fibres.push(`M${p[0]},${p[1]}q${frame.nx*len*.5+frame.ux*bend},${frame.ny*len*.5+frame.uy*bend} ${frame.nx*len},${frame.ny*len}`)}
  // Heavy fraying leaves dyed knit strips, not just a neat scalloped cut-out.
  // Keep the strips attached to the torn edge and inside the owning material layer,
  // so recolouring the garment recolours the loose remnants as well.
  if(mark.fray>75)for(const i of [2,10]){
   const p=edge[i],length=height*(.55+rand()*.75)+r*.35,bend=(i===2?1:-1)*length*(.2+rand()*.25),thickness=Math.max(2,Math.min(10,r*.20));
   const tip=[p[0]+frame.nx*length+frame.ux*bend,p[1]+frame.ny*length+frame.uy*bend];
   const control=[p[0]+frame.nx*length*.55-frame.ux*bend*.6,p[1]+frame.ny*length*.55-frame.uy*bend*.6];
   remnants.push(`M${p[0]-frame.ux*thickness},${p[1]-frame.uy*thickness} Q${control[0]},${control[1]} ${tip[0]},${tip[1]} L${tip[0]+frame.ux*thickness*.5},${tip[1]+frame.uy*thickness*.5} Q${control[0]+frame.ux*thickness},${control[1]+frame.uy*thickness} ${p[0]+frame.ux*thickness},${p[1]+frame.uy*thickness}Z`);
  }
 }
 return {cuts,fibres,remnants};
}
const cache=new Map<string,ResolvedGarmentLayer[]>();
/** Cut real fabric geometry and its ink; never paint a white fake tear over the band. */
export function withHemEdgeWear(layers:ResolvedGarmentLayer[],styles?:TshirtHemStyles):ResolvedGarmentLayer[]{
 const regions=Object.entries(styles?.editing?.regions??{}).filter(([,s])=>s.edgeWear?.length);
 if(!regions.length||typeof DOMParser==='undefined')return layers;
 const key=JSON.stringify([layers.map(l=>[l.id,l.svgRaw,l.tint]),regions]);const saved=cache.get(key);if(saved)return saved;
 let next=layers;
 for(const [region,settings] of regions){
  const target=hemEdgeTarget(next,region,settings);if(!target)continue;
  const {layer:hem,shape,frame}=target;
  const {cuts,fibres,remnants}=hemEdgeCuts(frame,settings.edgeWear!,shape);if(!cuts.length)continue;
  const parentId=region==='trouserCuffRight'?'trouserLegRight':region.startsWith('sleeveHem')?region.replace('sleeveHem','sleeve'):region.startsWith('underlayerHem')?region.replace('underlayerHem','underSleeve'):'base';
  const parentIds=region==='waistband'?['base','trouserLegRight']:[parentId];
  const d=shoulderGeometryPath(cuts),maskId='edge-wear-'+region;
  const mask=`<defs><mask id="${maskId}" maskUnits="userSpaceOnUse" x="-2048" y="-2048" width="6144" height="6144"><rect x="-2048" y="-2048" width="6144" height="6144" fill="white"/><path d="${d}" fill="black"/></mask></defs>`;
  next=next.map(layer=>{
   if(layer.id!==hem.id&&!parentIds.includes(layer.id)&&!/outline|stitch|ribbing|hemFray|waistGathering/i.test(layer.id))return layer;
   const doc=new DOMParser().parseFromString(layer.svgRaw,'image/svg+xml'),root=doc.documentElement;
   if(root.localName!=='svg')return layer;
   if(layer.id===hem.id||parentIds.includes(layer.id)){
    const materialShape=layer.id===hem.id?shape:shoulderFabricGeometry(layer.svgRaw);
    if(layer.id!==hem.id&&!polygonClipping.intersection(materialShape,cuts).length)return layer;
    for(const node of [...root.querySelectorAll('path,polygon,rect,ellipse,circle')]){
     if(node.closest('defs,[data-ink-preserve],[data-fixed-ink],[data-hem-fray]')||inheritedSvgFill(node)==='none')continue;
     node.remove();
    }
    const ownsRemnants=layer.id===hem.id&&hem.kind==='solid'||parentIds.includes(layer.id)&&hem.kind!=='solid';
    const material=`<path data-hem-edge-material="true" fill="#000000" fill-rule="evenodd" d="${shoulderGeometryPath(polygonClipping.difference(materialShape,cuts))}"/>`+(ownsRemnants&&remnants.length?`<path data-hem-loose-knit="true" fill="#000000" d="${remnants.join(' ')}"/>`:'');
    if(layer.id===hem.id){root.setAttribute('data-hem-edge-frame',JSON.stringify(frame));root.setAttribute('data-hem-edge-region',region);}
    // Keep material in the canonical transformed group used by native SVG geometry readers.
    // Definitions stay outside it so mask cut paths never inflate the band bounds.
    root.innerHTML=mask+`<g transform="matrix(1 0 0 1 0 0)" fill="#000000">${material}<g mask="url(#${maskId})">${root.innerHTML}</g></g>`;
   }else root.innerHTML=mask+`<g mask="url(#${maskId})">${root.innerHTML}</g>`;
   return {...layer,svgRaw:new XMLSerializer().serializeToString(root),panellingClipSvgRaw:undefined};
  });
  if(remnants.length)next=[...next,{...hem,id:'edgeWearKnit-'+region,category:'Hem finish',kind:'detail',assetId:'generated:edge-knit-'+region,zIndex:96,svgRaw:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"><g data-ink-preserve="true" data-fixed-ink="true"><path data-hem-loose-knit="true" fill="#000000" d="${remnants.join(' ')}"/></g></svg>`}];
  if(fibres.length)next=[...next,{...hem,id:'edgeWearFray-'+region,category:'Hem finish',kind:'detail',assetId:'generated:edge-wear-'+region,zIndex:95,svgRaw:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"><g data-hem-edge-fibres="true" data-ink-preserve="true" data-fixed-ink="true" fill="none" stroke-linecap="round"><path d="${fibres.join(' ')}" stroke="#302b23" stroke-width="1.7" opacity=".55"/><path d="${fibres.join(' ')}" stroke="#eee6d4" stroke-width=".7" opacity=".8"/></g></svg>`}];
 }
 cache.set(key,next);if(cache.size>12)cache.delete(cache.keys().next().value!);return next;
}
