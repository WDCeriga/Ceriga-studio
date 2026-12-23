/** Optional Bezier handles bend the zip between points. */
export type ZipPoint={x:number;y:number;incoming?:{x:number;y:number};outgoing?:{x:number;y:number}};
export type ZipAnchor=ZipPoint&{incoming?:ZipPoint;outgoing?:ZipPoint};
export type ZipRoute={start:ZipPoint;end:ZipPoint;curve?:ZipAnchor[]};
export function zipPolyline(route:ZipRoute):ZipPoint[]{
 const a=route.curve?.length&&route.curve.length>1?route.curve:[route.start,route.end],points:ZipPoint[]=[{...a[0]}];
 for(let i=1;i<a.length;i++){const p=a[i-1],q=a[i],c=p.outgoing??p,d=q.incoming??q;const steps=p.outgoing||q.incoming?48:1;
 for(let j=1;j<=steps;j++){const t=j/steps,u=1-t;points.push({x:u*u*u*p.x+3*u*u*t*c.x+3*u*t*t*d.x+t*t*t*q.x,y:u*u*u*p.y+3*u*u*t*c.y+3*u*t*t*d.y+t*t*t*q.y});}}
 return points;
}
export function zipRoute(route:ZipRoute){
 const points=zipPolyline(route),lengths=[0];for(let i=1;i<points.length;i++)lengths.push(lengths[i-1]+Math.hypot(points[i].x-points[i-1].x,points[i].y-points[i-1].y));
 const length=lengths.at(-1)??0;
 const at=(distance:number,offset=0)=>{let i=1,last=lengths.length-1;while(i<last){const middle=(i+last)>>1;if(lengths[middle]<distance)i=middle+1;else last=middle;}const a=points[i-1],b=points[i],n=Math.hypot(b.x-a.x,b.y-a.y)||1,t=(distance-lengths[i-1])/n;return{x:a.x+(b.x-a.x)*t-(b.y-a.y)/n*offset,y:a.y+(b.y-a.y)*t+(b.x-a.x)/n*offset}};
 return{points,length,at};
}
export function mapZipCurve(route:ZipRoute,transform:(p:ZipPoint)=>ZipPoint):ZipAnchor[]|undefined{return route.curve?.map(p=>({...transform(p),incoming:p.incoming?transform(p.incoming):undefined,outgoing:p.outgoing?transform(p.outgoing):undefined}))}
export function bendZip(route:ZipRoute,bend:number):ZipAnchor[]{const a=route.start,b=route.end,dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1;return[{...a,outgoing:{x:a.x+dx/3-dy/len*bend,y:a.y+dy/3+dx/len*bend}},{...b,incoming:{x:b.x-dx/3-dy/len*bend,y:b.y-dy/3+dx/len*bend}}]}

export type ZipShape='straight'|'arc-left'|'arc-right'|'s-curve'|'custom';
export const MAX_ZIP_POINTS=9;
const step=(a:ZipPoint,b:ZipPoint,t:number)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
/** The way into the fabric at each end that is sewn to an edge, and how far (radians) a zip may lean from it. */
export type ZipInward={x:number;y:number;lean?:number};
export type ZipFacing=[start?:ZipInward,end?:ZipInward];
const STEEPEST=Math.PI*.27;
/** Turn a handle that would run flat along the edge, so the zip crosses its seam cleanly. */
export const enterZip=(p:ZipPoint,handle:ZipPoint,inward?:ZipInward):ZipPoint=>{
 const x=handle.x-p.x,y=handle.y-p.y,size=Math.hypot(x,y);if(!inward||size<.01)return handle;const lean=inward.lean??STEEPEST;
 const angle=Math.atan2(inward.x*y-inward.y*x,inward.x*x+inward.y*y);if(Math.abs(angle)<=lean)return handle;
 const c=Math.cos(lean),s=Math.sin(lean)*Math.sign(angle);
 return{x:p.x+(inward.x*c-inward.y*s)*size,y:p.y+(inward.x*s+inward.y*c)*size};
};
/** Round the path through its points. `around` limits it to one point and its neighbours; `reach` makes the turns wider. */
export function smoothZip(points:ZipAnchor[],around?:number,reach=1,facing:ZipFacing=[]):ZipAnchor[]{
 const near=(i:number)=>around===undefined||Math.abs(i-around)<=1,last=points.length-1;
 const inner=points.map((p,i):ZipAnchor=>{
  if(!near(i)||i===0||i===last)return p;
  // The turn is shared evenly by both sides, so a tight point rounds off instead of folding back.
  const a=points[i-1],b=points[i+1],before=Math.hypot(p.x-a.x,p.y-a.y)||1,after=Math.hypot(b.x-p.x,b.y-p.y)||1;
  let dx=(p.x-a.x)/before+(b.x-p.x)/after,dy=(p.y-a.y)/before+(b.y-p.y)/after;
  if(Math.hypot(dx,dy)<.01){dx=-(p.y-a.y);dy=p.x-a.x;}
  const size=Math.hypot(dx,dy)||1,back=before/3*reach,on=after/3*reach;dx/=size;dy/=size;
  return{x:p.x,y:p.y,incoming:{x:p.x-dx*back,y:p.y-dy*back},outgoing:{x:p.x+dx*on,y:p.y+dy*on}};
 });
 return inner.map((p,i):ZipAnchor=>!near(i)?p:i===0?{x:p.x,y:p.y,outgoing:enterZip(p,step(p,inner[1].incoming??inner[1],.5),facing[0])}:i===last?{x:p.x,y:p.y,incoming:enterZip(p,step(p,inner[last-1].outgoing??inner[last-1],.5),facing[1])}:p);
}
/** The tightest turn on a path, or how near it comes to itself: a zip needs at least its own half width. */
export function zipClearance(route:ZipRoute,half:number):number{
 const line=zipRoute(route),count=Math.min(160,Math.max(8,Math.ceil(line.length/(half*.3)))),gap=line.length/count;
 const p=Array.from({length:count+1},(_,i)=>line.at(gap*i));let clear=Infinity;
 for(let i=1;i<count;i++){
  const ax=p[i].x-p[i-1].x,ay=p[i].y-p[i-1].y,bx=p[i+1].x-p[i].x,by=p[i+1].y-p[i].y,turn=Math.abs(Math.atan2(ax*by-ay*bx,ax*bx+ay*by));
  if(turn>.001)clear=Math.min(clear,gap/turn);
 }
 for(let i=0;i<=count;i++)for(let j=i+Math.ceil(half*3.4/gap);j<=count;j++)clear=Math.min(clear,Math.hypot(p[j].x-p[i].x,p[j].y-p[i].y)/2);
 return clear;
}
/** The gentlest route through the points that a zip this wide can follow. */
export function fitZipCurve(points:ZipAnchor[],half:number,around?:number,facing?:ZipFacing):{curve:ZipAnchor[];clear:number}{
 let best={curve:points,clear:-1};
 for(const reach of [1,1.3,1.7,2.1]){
  const curve=smoothZip(points,around,reach,facing),clear=zipClearance({start:curve[0],end:curve[curve.length-1],curve},half);
  if(clear>=half)return{curve,clear};
  if(clear>best.clear)best={curve,clear};
 }
 return best;
}
/** The points a customer can drag. Presets and straight zips are sampled, so any of them can become custom. */
export function zipPathPoints(route:ZipRoute):ZipAnchor[]{
 if(route.curve&&route.curve.length>2)return route.curve;
 const line=zipRoute(route),parts=route.curve?.length?4:3;
 return smoothZip(Array.from({length:parts+1},(_,i)=>i===0?{x:route.start.x,y:route.start.y}:i===parts?{x:route.end.x,y:route.end.y}:line.at(line.length*i/parts)));
}
export function zipShapeOf(route:ZipRoute):ZipShape{
 const curve=route.curve;
 if(!curve||curve.length<2)return'straight';
 if(curve.length>2)return'custom';
 const side=(p:ZipPoint)=>(route.end.x-route.start.x)*(p.y-route.start.y)-(route.end.y-route.start.y)*(p.x-route.start.x);
 const a=side(curve[0].outgoing??curve[0]),b=side(curve[1].incoming??curve[1]);
 return a*b<0?'s-curve':a+b<0?'arc-left':a+b>0?'arc-right':'straight';
}
export function zipShape(route:ZipRoute,shape:ZipShape):ZipAnchor[]|undefined{
 if(shape==='straight')return undefined;
 if(shape==='custom')return zipPathPoints(route);
 const chord={start:route.start,end:route.end},length=Math.hypot(route.end.x-route.start.x,route.end.y-route.start.y);
 const bend=(side:number)=>bendZip(chord,side*length*.25);
 if(shape==='s-curve')return[bend(1)[0],bend(-1)[1]];
 return bend(shape==='arc-left'?-1:1);
}
/** Carry a path onto new ends: same shape, turned and scaled to fit. */
export function refitZipCurve(from:ZipRoute,to:ZipRoute):ZipAnchor[]|undefined{
 const ax=from.end.x-from.start.x,ay=from.end.y-from.start.y,bx=to.end.x-to.start.x,by=to.end.y-to.start.y,size=ax*ax+ay*ay;
 if(!size)return undefined;
 const c=(ax*bx+ay*by)/size,s=(ax*by-ay*bx)/size;
 return mapZipCurve(from,p=>({x:to.start.x+(p.x-from.start.x)*c-(p.y-from.start.y)*s,y:to.start.y+(p.x-from.start.x)*s+(p.y-from.start.y)*c}));
}
export function mirrorZipCurve(route:ZipRoute,lengthwise:boolean):ZipAnchor[]|undefined{
 const dx=route.end.x-route.start.x,dy=route.end.y-route.start.y,length=Math.hypot(dx,dy)||1,ux=dx/length,uy=dy/length;
 const flipped=mapZipCurve(route,p=>{const rx=p.x-route.start.x,ry=p.y-route.start.y,along=rx*ux+ry*uy,across=-rx*uy+ry*ux,a=lengthwise?length-along:along,c=lengthwise?across:-across;return{x:route.start.x+ux*a-uy*c,y:route.start.y+uy*a+ux*c}});
 return lengthwise?flipped?.reverse().map(p=>({...p,incoming:p.outgoing,outgoing:p.incoming})):flipped;
}
