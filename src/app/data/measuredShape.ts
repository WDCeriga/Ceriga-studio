import svgpath from 'svgpath';
import type {MeasurementValues} from '../lib/measurementGrading';
import {shoulderFabricGeometry} from './tshirtShoulderGeometry';
import type {ResolvedGarmentLayer} from './garmentSvgCatalog';

/** How far the drawing moves from the fit's own shape, as ratios of the fit's measurements. */
export type MeasuredShape={width:number;length:number;hem:number;sleeve:number};
export type MeasuredShapeState={measurements?:MeasurementValues;measurementGrading?:{baseSize?:string};
 /** Set by the first measurement edit, so designs saved before the drawing followed the numbers keep their look. */
 measurementsShapeGarment?:boolean;torsoCrop?:number;visualWidthPercent?:number};

export const ORIGINAL_SHAPE:MeasuredShape={width:1,length:1,hem:1,sleeve:1};
/** Beyond these the drawing stops moving; the number itself is still kept. */
export const SHAPE_LIMITS:{[K in keyof MeasuredShape]:[number,number]}={width:[.8,1.25],length:[.65,1.3],hem:[.75,1.35],sleeve:[.6,1.4]};
/** The T-shirt and hoodie measurements that move the drawing. */
export const SHAPING_MEASUREMENTS=['chestWidth','halfLength','bottomWidth','sleeveLength'] as const;

export function measuredShape(state:MeasuredShapeState|undefined,presets:MeasurementValues):MeasuredShape{
 if(!state?.measurementsShapeGarment)return ORIGINAL_SHAPE;
 const size=state.measurementGrading?.baseSize??'m';
 const ratio=(id:string)=>{const value=Number(state.measurements?.[id]?.[size]??presets[id]?.[size]),from=Number(presets[id]?.[size]);return value>0&&from>0?value/from:1};
 const limit=(key:keyof MeasuredShape,value:number)=>Math.max(SHAPE_LIMITS[key][0],Math.min(SHAPE_LIMITS[key][1],value));
 const width=limit('width',ratio('chestWidth'));
 // The whole garment widens with the chest, so the hem only carries what is left.
 return{width,length:limit('length',ratio('halfLength')),hem:limit('hem',ratio('bottomWidth')/width),sleeve:limit('sleeve',ratio('sleeveLength'))};
}

/** The hoodie draws its own length; this is the percentage it should be shortened by (negative is longer). */
export function measuredCrop(state:MeasuredShapeState|undefined,presets:MeasurementValues){
 const crop=state?.torsoCrop??0,{length}=measuredShape(state,presets);
 return length===1?crop:Math.round((1-(1-crop/100)*length)*1000)/10;
}
/** Width as the percentage the drawing already understands, with any older silhouette setting kept. */
export function measuredWidthPercent(state:MeasuredShapeState|undefined,shape:MeasuredShape){
 return shape.width===1?state?.visualWidthPercent??0:((1+(state?.visualWidthPercent??0)/100)*shape.width-1)*100;
}

type Point=[number,number];
type Matrix=[number,number,number,number,number,number];
type Warp=(point:Point,part:'body'|'sleeve'|'mixed')=>Point;
const clamp=(value:number)=>Math.max(0,Math.min(1,value));

function sideEdges(points:Point[],step=6){
 const rows=new Map<number,[number,number]>();
 const add=(x:number,y:number)=>{const key=Math.round(y/step),row=rows.get(key);if(!row)rows.set(key,[x,x]);else{row[0]=Math.min(row[0],x);row[1]=Math.max(row[1],x)}};
 points.forEach((a,index)=>{const b=points[(index+1)%points.length],count=Math.max(1,Math.ceil(Math.abs(b[1]-a[1])/step*2));for(let i=0;i<=count;i++)add(a[0]+(b[0]-a[0])*i/count,a[1]+(b[1]-a[1])*i/count)});
 return(y:number)=>rows.get(Math.round(y/step));
}

/** One continuous map for the whole drawing, so seams, stitching and fabric stay joined. */
function buildWarp(layers:ResolvedGarmentLayer[],shape:MeasuredShape):Warp|undefined{
 const outline=(id:string)=>{const layer=layers.find(item=>item.id===id);return layer?shoulderFabricGeometry(layer.svgRaw).flatMap(polygon=>polygon[0]as Point[]):[]};
 const body=outline('base');if(body.length<4)return;
 const hem=outline('bodyHem'),all=[...body,...hem],ys=all.map(p=>p[1]),xs=all.map(p=>p[0]);
 const top=Math.min(...ys),bottom=Math.max(...ys),center=(Math.min(...xs)+Math.max(...xs))/2;
 const sleeves=(['sleeveLeft','sleeveRight'] as const).flatMap(id=>{
  const own=outline(id);if(own.length<4)return[];
  const left=id==='sleeveLeft',inner=left?Math.max(...own.map(p=>p[0])):Math.min(...own.map(p=>p[0]));
  const shoulder=own.reduce((best,p)=>p[1]<best[1]?p:best),underarm=own.filter(p=>Math.abs(p[0]-inner)<=6).reduce((best,p)=>p[1]>best[1]?p:best,[inner,-Infinity] as Point);
  const parts=[...own,...outline(left?'sleeveHemLeft':'sleeveHemRight')],nx=underarm[1]-shoulder[1],ny=shoulder[0]-underarm[0],size=Math.hypot(nx,ny)||1,side=left?-1:1;
  const away=(p:Point)=>side*((p[0]-shoulder[0])*nx+(p[1]-shoulder[1])*ny)/size;
  const cuff=parts.reduce((best,p)=>away(p)>away(best)?p:best),reach=away(cuff),length=Math.hypot(cuff[0]-shoulder[0],cuff[1]-shoulder[1]);
  if(reach<4||length<4)return[];
  return[{left,underarm,shift:(p:Point):Point=>{const amount=(shape.sleeve-1)*clamp(away(p)/reach);return[p[0]+(cuff[0]-shoulder[0])*amount,p[1]+(cuff[1]-shoulder[1])*amount]}}];
 });
 const from=sleeves.length?Math.max(...sleeves.map(item=>item.underarm[1])):top+(bottom-top)*.38;
 const hemTop=hem.length?Math.min(...hem.map(p=>p[1])):bottom-(bottom-top)*.05,to=Math.max(from+20,hemTop>from+20?hemTop:bottom);
 // Where the sleeves hang over the sides, only the band below them is free: it changes width as one piece.
 const hemEnd=to-from<(bottom-top)*.2?to:bottom;
 const longer=(shape.length-1)*(bottom-top),edges=sideEdges(all);
 const torso=([x,y]:Point):Point=>y<=from?[x,y]:[center+(x-center)*(1+(shape.hem-1)*clamp((y-from)/(hemEnd-from))),y+longer*clamp((y-from)/(to-from))];
 const arm=(p:Point):Point=>{const sleeve=sleeves.find(item=>item.left===(p[0]<center));return sleeve?sleeve.shift(p):p};
 return(point,part)=>{
  if(part==='body')return torso(point);if(part==='sleeve')return arm(point);
  if(!sleeves.length)return torso(point);
  if(point[1]<=from)return arm(point);
  const edge=edges(Math.min(point[1],bottom));
  return!edge||point[0]>edge[0]-9&&point[0]<edge[1]+9?torso(point):arm(point);
 };
}

const IDENTITY:Matrix=[1,0,0,1,0,0];
function toMatrix(transform:string|null):Matrix{
 if(!transform?.trim())return IDENTITY;
 const at:Point[]=[];svgpath('M0 0L1 0L0 1').transform(transform).abs().iterate(segment=>{at.push([Number(segment[1]),Number(segment[2])])});
 const[[e,f],[ax,ay],[bx,by]]=at;return[ax-e,ay-f,bx-e,by-f,e,f];
}
const multiply=(m:Matrix,n:Matrix):Matrix=>[m[0]*n[0]+m[2]*n[1],m[1]*n[0]+m[3]*n[1],m[0]*n[2]+m[2]*n[3],m[1]*n[2]+m[3]*n[3],m[0]*n[4]+m[2]*n[5]+m[4],m[1]*n[4]+m[3]*n[5]+m[5]];
function invert(m:Matrix):Matrix|undefined{const d=m[0]*m[3]-m[1]*m[2];return Math.abs(d)<1e-9?undefined:[m[3]/d,-m[1]/d,-m[2]/d,m[0]/d,(m[2]*m[5]-m[3]*m[4])/d,(m[1]*m[4]-m[0]*m[5])/d]}
const apply=(m:Matrix,[x,y]:Point):Point=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
const between=(a:Point,b:Point,t:number):Point=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];

/** Long segments are split first: a straight side seam bends at the underarm and at the hem. */
function warpPath(d:string,matrix:Matrix,map:(point:Point)=>Point){
 const back=invert(matrix);if(!back)return d;
 const out:string[]=[],digits=Math.hypot(matrix[0],matrix[1])<.5?1:2;
 const put=(p:Point)=>{const q=apply(back,map(p));return q[0].toFixed(digits)+' '+q[1].toFixed(digits)};
 let current:Point=[0,0],start:Point=[0,0];
 const line=(to:Point)=>{const count=Math.max(1,Math.ceil(Math.hypot(to[0]-current[0],to[1]-current[1])/40));for(let i=1;i<=count;i++)out.push('L'+put(between(current,to,i/count)));current=to};
 const curve=(a:Point,b:Point,to:Point)=>{
  let p0=current,p1=a,p2=b;const count=Math.max(1,Math.ceil((Math.hypot(a[0]-current[0],a[1]-current[1])+Math.hypot(b[0]-a[0],b[1]-a[1])+Math.hypot(to[0]-b[0],to[1]-b[1]))/60));
  for(let i=count;i>1;i--){const t=1/i,q0=between(p0,p1,t),q1=between(p1,p2,t),q2=between(p2,to,t),r0=between(q0,q1,t),r1=between(q1,q2,t),s=between(r0,r1,t);out.push('C'+put(q0)+' '+put(r0)+' '+put(s));p0=s;p1=r1;p2=q2}
  out.push('C'+put(p1)+' '+put(p2)+' '+put(to));current=to;
 };
 svgpath(d).abs().unshort().unarc().iterate((segment,_index,localX,localY)=>{
  const n=segment.slice(1).map(Number),at=(i:number)=>apply(matrix,[n[i],n[i+1]]);
  switch(segment[0]){
   case'M':current=start=at(0);out.push('M'+put(current));break;
   case'L':line(at(0));break;
   case'H':line(apply(matrix,[n[0],localY]));break;
   case'V':line(apply(matrix,[localX,n[0]]));break;
   case'C':curve(at(0),at(2),at(4));break;
   case'Q':{const control=at(0),to=at(2);curve(between(current,control,2/3),between(to,control,2/3),to);break}
   case'Z':case'z':if(Math.hypot(start[0]-current[0],start[1]-current[1])>40)line(start);out.push('Z');current=start;break;
  }
 });
 return out.join('');
}

function warpSvg(raw:string,map:(point:Point)=>Point){
 const doc=new DOMParser().parseFromString(raw,'image/svg+xml'),root=doc.documentElement;
 const visit=(element:Element,outer:Matrix)=>{
  const matrix=multiply(outer,toMatrix(element.getAttribute('transform')));
  if(element.localName==='path'&&element.getAttribute('d'))element.setAttribute('d',warpPath(element.getAttribute('d')!,matrix,map));
  for(const node of Array.from(element.childNodes))if(node.nodeType===1)visit(node as Element,matrix);
 };
 visit(root,IDENTITY);return{doc,root};
}

/** Reshape a finished drawing for its body length, hem width and sleeve length. Width stays with `withVisualGarmentWidth`. */
export function withMeasuredShape(layers:ResolvedGarmentLayer[],shape:MeasuredShape):ResolvedGarmentLayer[]{
 if(shape.length===1&&shape.hem===1&&shape.sleeve===1||typeof DOMParser==='undefined')return layers;
 const warp=buildWarp(layers,shape);if(!warp)return layers;
 return layers.map(layer=>{
  const part=/^(sleeve|underSleeve|underlayerHem)/i.test(layer.id)?'sleeve':['base','bodyHem','neck','innerBackNeck'].includes(layer.id)||/^bodyHem|pocket/i.test(layer.id)?'body':'mixed';
  const map=(point:Point)=>warp(point,part);
  const svg=(raw:string)=>raw.includes('<path')?new XMLSerializer().serializeToString(warpSvg(raw,map).root):raw;
  const optional=(raw?:string)=>raw?svg(raw):raw;
  const markup=(raw?:string)=>raw?.includes('<path')?Array.from(warpSvg('<svg xmlns="http://www.w3.org/2000/svg">'+raw+'</svg>',map).root.childNodes).filter(node=>node.nodeType===1).map(node=>new XMLSerializer().serializeToString(node)).join(''):raw;
  return{...layer,svgRaw:svg(layer.svgRaw),panellingClipSvgRaw:optional(layer.panellingClipSvgRaw),constructionSvg:optional(layer.constructionSvg),stitchSvg:optional(layer.stitchSvg),
   necklinePaintMask:markup(layer.necklinePaintMask),constructionMask:markup(layer.constructionMask),stitchMask:markup(layer.stitchMask)};
 });
}
