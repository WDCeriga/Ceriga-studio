import type {ImportedGarment} from '../data/importedGarment';
export type DesignSourceView={id:string;box:{x:number;y:number;width:number;height:number};preview:string};
const load=(src:string)=>new Promise<HTMLImageElement>((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(Error('The design image could not be opened.'));i.src=src});
async function sourceImage(file:Blob){const url=URL.createObjectURL(file);try{return await load(url)}finally{URL.revokeObjectURL(url)}}
export function findDesignViewBoxes(px:Uint8ClampedArray,w:number,h:number){let blank=0;const ink=new Uint8Array(w*h),seen=new Uint8Array(w*h);for(let p=0;p<ink.length;p++){const i=p*4;ink[p]=px[i+3]>32&&Math.min(px[i],px[i+1],px[i+2])<235?1:0;if(!ink[p])blank++}if(blank<ink.length*.3)return[];const boxes:{x:number;y:number;width:number;height:number;area:number}[]=[];
 for(let s=0;s<ink.length;s++){if(!ink[s]||seen[s])continue;const stack=[s];seen[s]=1;let x0=w,y0=h,x1=0,y1=0,area=0;while(stack.length){const p=stack.pop()!,x=p%w,y=Math.floor(p/w);area++;x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);for(const q of[x>0?p-1:-1,x<w-1?p+1:-1,y>0?p-w:-1,y<h-1?p+w:-1])if(q>=0&&ink[q]&&!seen[q]){seen[q]=1;stack.push(q)}}if(area>w*h*.025&&(y1-y0)>h*.22&&(x1-x0)>w*.08)boxes.push({x:x0/w,y:y0/h,width:(x1-x0+1)/w,height:(y1-y0+1)/h,area})}
 const outer=boxes.filter((b,i)=>!boxes.some((a,j)=>i!==j&&a.area>b.area&&b.x>=a.x&&b.y>=a.y&&b.x+b.width<=a.x+a.width&&b.y+b.height<=a.y+a.height)).sort((a,b)=>a.x-b.x);if(outer.length<2||outer.length>6)return[];
return outer.map(b=>{const pad=.012;return{x:Math.max(0,b.x-pad),y:Math.max(0,b.y-pad),width:Math.min(1,b.x+b.width+pad)-Math.max(0,b.x-pad),height:Math.min(1,b.y+b.height+pad)-Math.max(0,b.y-pad)}})}
/** Find separated drawings on a plain artboard. No AI, recolouring or redrawing. */
export async function designSourceViews(file:Blob):Promise<DesignSourceView[]>{const image=await sourceImage(file),scale=Math.min(1,600/Math.max(image.width,image.height)),w=Math.round(image.width*scale),h=Math.round(image.height*scale),c=document.createElement('canvas');c.width=w;c.height=h;const ctx=c.getContext('2d',{willReadFrequently:true})!;ctx.drawImage(image,0,0,w,h);const px=ctx.getImageData(0,0,w,h).data;return findDesignViewBoxes(px,w,h).map((box,index)=>{const thumb=document.createElement('canvas');thumb.width=220;thumb.height=Math.round(220*box.height*image.height/(box.width*image.width));thumb.getContext('2d')!.drawImage(image,box.x*image.width,box.y*image.height,box.width*image.width,box.height*image.height,0,0,thumb.width,thumb.height);return{id:'view-'+(index+1),box,preview:thumb.toDataURL('image/png')}});
}
export async function cropDesignSource(file:File,view:DesignSourceView):Promise<File>{const image=await sourceImage(file),b=view.box,c=document.createElement('canvas');c.width=Math.round(b.width*image.width);c.height=Math.round(b.height*image.height);c.getContext('2d')!.drawImage(image,b.x*image.width,b.y*image.height,b.width*image.width,b.height*image.height,0,0,c.width,c.height);const blob=await new Promise<Blob>((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('The selected view could not be prepared.')),'image/png'));return new File([blob],file.name.replace(/\.[^.]+$/,'')+'-'+view.id+'.png',{type:'image/png'})}
/** Register a selected source to the traced drawing and sample each editable part independently. */
export async function sourcePartColours(garment:ImportedGarment,file:Blob,view:'front'|'back'):Promise<ImportedGarment>{const image=await sourceImage(file),w=600,c=document.createElement('canvas');c.width=c.height=w;const ctx=c.getContext('2d',{willReadFrequently:true})!;const parts=garment.manifest.regions.filter(r=>r.structural&&(r.view??garment.manifest.view??'front')===view&&r.bounds?.length===4);if(!parts.length)return garment;const bounds=parts.flatMap(p=>p.bounds),unit=Math.max(...bounds)>2?2048:1;const x0=Math.min(...parts.map(p=>p.bounds[0]))/unit,y0=Math.min(...parts.map(p=>p.bounds[1]))/unit,x1=Math.max(...parts.map(p=>p.bounds[2]))/unit,y1=Math.max(...parts.map(p=>p.bounds[3]))/unit;
 const scan=document.createElement('canvas');scan.width=Math.round(image.width*Math.min(1,600/image.width));scan.height=Math.round(image.height*scan.width/image.width);const sc=scan.getContext('2d',{willReadFrequently:true})!;sc.drawImage(image,0,0,scan.width,scan.height);const pixels=sc.getImageData(0,0,scan.width,scan.height).data;const corners=[[2,2],[scan.width-3,2],[2,scan.height-3],[scan.width-3,scan.height-3]].map(([x,y])=>Array.from(pixels.slice((y*scan.width+x)*4,(y*scan.width+x)*4+3)));const bg=[0,1,2].map(k=>corners.reduce((sum,c)=>sum+c[k],0)/4);if(corners.some(c=>Math.hypot(...c.map((v,k)=>v-bg[k]))>45))return garment;
 // The garment is the largest thing in the picture: a logo or caption beside it must not stretch the area colours are read from.
 const far=(r:number,g:number,b:number)=>Math.hypot(r-bg[0],g-bg[1],b-bg[2])>30;const box=largestShape(scan.width,scan.height,p=>pixels[p*4+3]>128&&far(pixels[p*4],pixels[p*4+1],pixels[p*4+2]));if(!box||box[2]<=box[0])return garment;const [sx0,sy0,sx1,sy1]=box;
 ctx.drawImage(image,sx0/scan.width*image.width,sy0/scan.height*image.height,(sx1-sx0+1)/scan.width*image.width,(sy1-sy0+1)/scan.height*image.height,x0*w,y0*w,(x1-x0)*w,(y1-y0)*w);const source=ctx.getImageData(0,0,w,w).data;
 const output=await Promise.all(garment.parts.map(async part=>{if(part.view!==view||!part.colorable||!part.svg||/construction.?ink|stitch/i.test(part.id))return part;const url=URL.createObjectURL(new Blob([part.svg],{type:'image/svg+xml'}));try{const maskImage=await load(url),mask=document.createElement('canvas');mask.width=mask.height=w;const mc=mask.getContext('2d',{willReadFrequently:true})!;mc.drawImage(maskImage,0,0,w,w);const alpha=mc.getImageData(0,0,w,w).data,bins=new Map<string,{n:number;r:number;g:number;b:number}>();for(let y=2;y<w-2;y+=2)for(let x=2;x<w-2;x+=2){const p=y*w+x,i=p*4;if(alpha[i+3]<230||source[i+3]<230||alpha[(p-2)*4+3]<230||alpha[(p+2)*4+3]<230||alpha[(p-2*w)*4+3]<230||alpha[(p+2*w)*4+3]<230)continue;const r=source[i],g=source[i+1],b=source[i+2];if(!far(r,g,b))continue;const key=[r>>4,g>>4,b>>4].join(',');const bin=bins.get(key)||{n:0,r:0,g:0,b:0};bin.n++;bin.r+=r;bin.g+=g;bin.b+=b;bins.set(key,bin)}const best=[...bins.values()].sort((a,b)=>b.n-a.n)[0];if(!best||best.n<8)return part;const color='#'+[best.r,best.g,best.b].map(v=>Math.round(v/best.n).toString(16).padStart(2,'0')).join('');return{...part,color,sourceColor:color}}finally{URL.revokeObjectURL(url)}}));
 // A part whose own area showed only background (a turned photo) takes the garment's main colour instead of white.
 return fillPartColours({...garment,parts:output},view);}

/** Gives parts of one view with no colour of their own the colour most of the garment's front has. */
export function fillPartColours(garment:ImportedGarment,view:'front'|'back'):ImportedGarment{
  const count=new Map<string,number>();for(const part of garment.parts)if(part.sourceColor&&part.view!=='back')count.set(part.sourceColor,(count.get(part.sourceColor)??0)+1);
  const main=[...count].sort((a,b)=>b[1]-a[1])[0]?.[0];if(!main)return garment;
  return{...garment,parts:garment.parts.map(part=>part.view===view&&part.colorable&&!part.sourceColor&&/^#f{3,6}$/i.test(part.color)&&!/construction.?ink|stitch/i.test(part.id)&&!['zip','button','rivet','label','decoration'].includes(part.semanticType)?{...part,color:main}:part)};
}
/**
 * The picture with swatches, brush tests and notes beside the garment painted out, so they are not read as prints.
 * Unchanged when the background is not plain, nothing sits apart, or no one shape is clearly the garment.
 */
export async function garmentOnly(file:File):Promise<File>{
  try{
    const image=await sourceImage(file),scale=Math.min(1,600/Math.max(image.width,image.height)),w=Math.max(8,Math.round(image.width*scale)),h=Math.max(8,Math.round(image.height*scale));
    const small=document.createElement('canvas');small.width=w;small.height=h;const ctx=small.getContext('2d',{willReadFrequently:true})!;ctx.drawImage(image,0,0,w,h);const px=ctx.getImageData(0,0,w,h).data;
    const at=(x:number,y:number)=>Array.from(px.slice((y*w+x)*4,(y*w+x)*4+4)),corners=[at(2,2),at(w-3,2),at(2,h-3),at(w-3,h-3)];
    const bg=[0,1,2,3].map(k=>corners.reduce((sum,c)=>sum+c[k],0)/4);if(corners.some(c=>Math.hypot(...c.map((v,k)=>v-bg[k]))>45))return file;
    const filled=(p:number)=>bg[3]<128?px[p*4+3]>40:px[p*4+3]>128&&Math.hypot(px[p*4]-bg[0],px[p*4+1]-bg[1],px[p*4+2]-bg[2])>12;
    const box=largestShape(w,h,filled);if(!box)return file;
    const pad=Math.round(Math.max(w,h)*.015),x0=Math.max(0,box[0]-pad),y0=Math.max(0,box[1]-pad),x1=Math.min(w-1,box[2]+pad),y1=Math.min(h-1,box[3]+pad);
    if((x1-x0)<w*.15||(y1-y0)<h*.3)return file;
    let inside=0,outside=0;for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(filled(y*w+x)){if(x>=x0&&x<=x1&&y>=y0&&y<=y1)inside++;else outside++}
    if(!outside||outside>inside*.35)return file;
    const page=document.createElement('canvas');page.width=image.width;page.height=image.height;const paint=page.getContext('2d')!;
    if(bg[3]>=128){paint.fillStyle=`rgb(${bg.slice(0,3).map(Math.round).join(',')})`;paint.fillRect(0,0,page.width,page.height)}
    const sx=x0/w*image.width,sy=y0/h*image.height,sw=(x1-x0+1)/w*image.width,sh=(y1-y0+1)/h*image.height;paint.drawImage(image,sx,sy,sw,sh,sx,sy,sw,sh);
    const blob=await new Promise<Blob|null>(resolve=>page.toBlob(resolve,'image/png'));return blob?new File([blob],file.name,{type:'image/png'}):file;
  }catch{return file}
}
const rgb=(hex:string)=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
/** True when two colours read from a photo are one fabric in more or less light. */
export function sameFabricColour(a:string,b:string):boolean{
  if(!/^#[0-9a-f]{6}$/i.test(a)||!/^#[0-9a-f]{6}$/i.test(b))return false;
  const x=rgb(a),y=rgb(b),light=(c:number[])=>.3*c[0]+.59*c[1]+.11*c[2],sum=(c:number[])=>Math.max(1,c[0]+c[1]+c[2]);
  const hue=Math.hypot(...x.map((v,i)=>v/sum(x)-y[i]/sum(y))),grey=(c:number[])=>Math.max(...c)-Math.min(...c)<18;
  return hue<.18&&Math.abs(light(x)-light(y))<(grey(x)||grey(y)?40:70);
}
/** Parts that really are another colour than the main fabric (contrast sleeves, a white peak), not the same fabric in shadow. */
export function contrastPartColours(garment:ImportedGarment,main:string):Record<string,string>{
  return Object.fromEntries(garment.parts.flatMap(part=>part.colorable&&part.sourceColor&&!sameFabricColour(part.sourceColor,main)?[[part.id,part.sourceColor]]:[]));
}
/** The bounding box [x0,y0,x1,y1] of the largest connected shape. */
function largestShape(width:number,height:number,filled:(pixel:number)=>boolean):[number,number,number,number]|null{
  const seen=new Uint8Array(width*height),queue=new Int32Array(width*height);let best:[number,number,number,number]|null=null,most=0;
  for(let start=0;start<seen.length;start++){if(seen[start]||!filled(start)){continue}let head=0,tail=0,x0=width,y0=height,x1=0,y1=0;queue[tail++]=start;seen[start]=1;
    while(head<tail){const p=queue[head++],x=p%width,y=(p-x)/width;x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);
      for(const n of [x>0?p-1:-1,x<width-1?p+1:-1,p-width,p+width])if(n>=0&&n<seen.length&&!seen[n]&&filled(n)){seen[n]=1;queue[tail++]=n}}
    if(tail>most){most=tail;best=[x0,y0,x1,y1]}}
  return best;
}
