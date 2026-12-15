import type {TextEffect} from './textEffects';
import {inkRandom,inkCracks} from './inkWearGeometry';
import {inkAlphaPng} from './inkAlphaPng';
const masks=new Map<string,string>(),fields=new Map<string,Float32Array>();
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
function hash(x:number,y:number,seed:number){let n=Math.imul(x,374761393)+Math.imul(y,668265263)+Math.imul(seed,144269);n=Math.imul(n^(n>>>13),1274126177);return((n^(n>>>16))>>>0)/4294967296}
function noise(x:number,y:number,size:number,seed:number){const gx=x/size,gy=y/size,ix=Math.floor(gx),iy=Math.floor(gy),fx=gx-ix,fy=gy-iy,sx=fx*fx*(3-2*fx),sy=fy*fy*(3-2*fy),a=hash(ix,iy,seed)*(1-sx)+hash(ix+1,iy,seed)*sx,b=hash(ix,iy+1,seed)*(1-sx)+hash(ix+1,iy+1,seed)*sx;return a*(1-sy)+b*sy}
const smooth=(a:number,b:number,x:number)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)};
/** One coherent ink-loss field for preview and export: scuffed islands, not independent speckles. */
export function fadedInkField(effect:TextEffect){const key=JSON.stringify([effect.seed,effect.intensity,effect.settings]),cached=fields.get(key);if(cached)return cached;const intensity=clamp(effect.intensity/100),amount=clamp(Number(effect.settings.amount??55)/100)*intensity,variation=clamp(Number(effect.settings.variation??65)/100),opacity=1-intensity+intensity*clamp(Number(effect.settings.opacity??100)/100),seed=effect.seed||1,field=new Float32Array(400*240);
 for(let y=0;y<240;y++)for(let x=0;x<400;x++){
  const macro=noise(x,y,57,seed)*.65+noise(x,y,23,seed+7)*.35;
  const scuff=smooth(.27,.72,macro),grain=noise(x,y,2.4,seed+11)*.45+noise(x,y,6.7,seed+23)*.35+noise(x,y,17,seed+37)*.2;
  const threshold=amount*(.18+scuff*.73*variation),broken=smooth(threshold-.035,threshold+.035,grain);
  field[y*400+x]=opacity*(1-amount*(.18+scuff*.63*variation))*broken;
 }
 const random=inkRandom(seed+412),cracks=[];for(let i=0;i<Math.ceil(amount*(3+variation*8));i++)cracks.push(...inkCracks(random()*400,random()*240,15+random()*42,random()*Math.PI*2,random,.25+random()*.9));
 for(const crack of cracks)for(let i=1;i<crack.points.length;i++){const a=crack.points[i-1],b=crack.points[i],dx=b.x-a.x,dy=b.y-a.y,len=dx*dx+dy*dy,r=crack.width/2;for(let y=Math.max(0,Math.floor(Math.min(a.y,b.y)-r-1));y<Math.min(240,Math.ceil(Math.max(a.y,b.y)+r+1));y++)for(let x=Math.max(0,Math.floor(Math.min(a.x,b.x)-r-1));x<Math.min(400,Math.ceil(Math.max(a.x,b.x)+r+1));x++){const t=clamp(((x+.5-a.x)*dx+(y+.5-a.y)*dy)/(len||1)),d=Math.hypot(x+.5-a.x-t*dx,y+.5-a.y-t*dy);field[y*400+x]*=1-clamp(r+.5-d)}}
 if(fields.size>=16)fields.delete(fields.keys().next().value!);fields.set(key,field);return field}
export function fadedInkMask(effect:TextEffect){const key=JSON.stringify([effect.seed,effect.intensity,effect.settings]),cached=masks.get(key);if(cached)return cached;const url=inkAlphaPng(fadedInkField(effect),400,240);if(masks.size>=16)masks.delete(masks.keys().next().value!);masks.set(key,url);return url}
