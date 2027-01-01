import type {ImportedGarment} from '../data/importedGarment';
import {isolateGarment} from './photoGarment';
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
/** `plain`: the cut-out photo with its artwork painted over, when there is one. */
export async function sourcePartColours(garment:ImportedGarment,original:File,view:'front'|'back',plain?:File):Promise<ImportedGarment>{const {file,photo}=plain?{file:plain,photo:true}:await garmentPicture(original),image=await sourceImage(photo?file:original),w=600,c=document.createElement('canvas');c.width=c.height=w;const ctx=c.getContext('2d',{willReadFrequently:true})!;const parts=garment.manifest.regions.filter(r=>r.structural&&(r.view??garment.manifest.view??'front')===view&&r.bounds?.length===4);if(!parts.length)return garment;const bounds=parts.flatMap(p=>p.bounds),unit=Math.max(...bounds)>2?2048:1;const x0=Math.min(...parts.map(p=>p.bounds[0]))/unit,y0=Math.min(...parts.map(p=>p.bounds[1]))/unit,x1=Math.max(...parts.map(p=>p.bounds[2]))/unit,y1=Math.max(...parts.map(p=>p.bounds[3]))/unit;
 const scan=document.createElement('canvas');scan.width=Math.round(image.width*Math.min(1,600/image.width));scan.height=Math.round(image.height*scan.width/image.width);const sc=scan.getContext('2d',{willReadFrequently:true})!;sc.drawImage(image,0,0,scan.width,scan.height);const pixels=sc.getImageData(0,0,scan.width,scan.height).data;const corners=[[2,2],[scan.width-3,2],[2,scan.height-3],[scan.width-3,scan.height-3]].map(([x,y])=>Array.from(pixels.slice((y*scan.width+x)*4,(y*scan.width+x)*4+3)));const bg=[0,1,2].map(k=>corners.reduce((sum,c)=>sum+c[k],0)/4);if(corners.some(c=>Math.hypot(...c.map((v,k)=>v-bg[k]))>45))return garment;
 // The garment is the largest thing in the picture: a logo or caption beside it must not stretch the area colours are read from.
 const far=(r:number,g:number,b:number)=>Math.hypot(r-bg[0],g-bg[1],b-bg[2])>30;const box=largestShape(scan.width,scan.height,p=>pixels[p*4+3]>128&&far(pixels[p*4],pixels[p*4+1],pixels[p*4+2]));if(!box||box[2]<=box[0])return garment;const [sx0,sy0,sx1,sy1]=box;
 ctx.drawImage(image,sx0/scan.width*image.width,sy0/scan.height*image.height,(sx1-sx0+1)/scan.width*image.width,(sy1-sy0+1)/scan.height*image.height,x0*w,y0*w,(x1-x0)*w,(y1-y0)*w);const source=ctx.getImageData(0,0,w,w).data;
 const {outside,line,fabric}=readableFabric(source,w,far);
 const output=await Promise.all(garment.parts.map(async part=>{if(part.view!==view||!part.colorable||!part.svg||/construction.?ink|stitch/i.test(part.id))return part;const thin=thinTrims.has(part.semanticType),url=URL.createObjectURL(new Blob([part.svg],{type:'image/svg+xml'}));try{const maskImage=await load(url),mask=document.createElement('canvas');mask.width=mask.height=w;const mc=mask.getContext('2d',{willReadFrequently:true})!;mc.drawImage(maskImage,0,0,w,w);const alpha=mc.getImageData(0,0,w,w).data,inked={n:0,r:0,g:0,b:0};let bins=new Map<string,{n:number;r:number;g:number;b:number}>();
 // A photo never hangs quite like the drawing: a part that lands on the background looks a little further in.
 const shifts=photo?[[0,0],[0,-.04],[0,-.08],[0,-.12],[.03,0],[-.03,0],[0,.04]]:[[0,0]];for(const [dx,dy] of shifts){bins=new Map();const move=Math.round(dy*w)*w+Math.round(dx*w);for(let y=2;y<w-2;y+=2)for(let x=2;x<w-2;x+=2){const p=y*w+x,i=p*4;if(alpha[i+3]<230||!thin&&(alpha[(p-2)*4+3]<230||alpha[(p+2)*4+3]<230||alpha[(p-2*w)*4+3]<230||alpha[(p+2*w)*4+3]<230))continue;const q=p+move,j=q*4;if(q<0||q>=w*w||outside[q])continue;const r=source[j],g=source[j+1],b=source[j+2];if(line[q]){if(thin){inked.n++;inked.r+=r;inked.g+=g;inked.b+=b}continue}const key=[r>>4,g>>4,b>>4].join(',');const bin=bins.get(key)||{n:0,r:0,g:0,b:0};bin.n++;bin.r+=r;bin.g+=g;bin.b+=b;bins.set(key,bin)}if([...bins.values()].reduce((n,bin)=>n+bin.n,0)>=24)break}const hex=(bin:{n:number;r:number;g:number;b:number})=>'#'+[bin.r,bin.g,bin.b].map(v=>Math.round(v/bin.n).toString(16).padStart(2,'0')).join('');let best=[...bins.values()].sort((a,b)=>b.n-a.n)[0];
 // A cord or zip sketched as one pen line: its own colour is that line, not the fabric showing round it.
 if(thin&&inked.n>=3&&(!best||(fabric&&sameFabricColour(hex(best),fabric))))best=inked;if(!best||best.n<(thin?3:8))return part;const color='#'+[best.r,best.g,best.b].map(v=>Math.round(v/best.n).toString(16).padStart(2,'0')).join('');return{...part,color,sourceColor:color}}finally{URL.revokeObjectURL(url)}}));
 // A part whose own area showed only background (a turned photo) takes the garment's main colour instead of white.
 const matched=matchCuffs(output,view);return fillPartColours({...garment,parts:photo?groupFabrics(matched,view):readAsPhoto(garment,view)?shadedPanels(matched,view):matched},view);}
/** True when the upload is a photograph of real cloth, whatever its background. */
export function readAsPhoto(garment:ImportedGarment,view:'front'|'back'){
  const side=garment.manifest[view==='front'?'frontView':'backView'] as unknown as {inputDetection?:{mode?:string;indicators?:{texturedSurface?:boolean}}}|undefined,found=side?.inputDetection??(view==='front'?(garment as unknown as {inputDetection?:{mode?:string;indicators?:{texturedSurface?:boolean}}}).inputDetection:undefined);
  return found?.mode==='photo'&&found.indicators?.texturedSurface===true;
}
/** A small panel tucked under a flap or hood is photographed in shadow: it is the main cloth, not a darker one. */
export function shadedPanels(parts:ImportedGarment['parts'],view:'front'|'back'){
  const mine=parts.filter(part=>part.view===view&&part.sourceColor&&!thinTrims.has(part.semanticType)),size=(part:typeof mine[number])=>{const b=part.bounds;return b?.length===4?Math.abs((b[2]-b[0])*(b[3]-b[1])):Infinity};
  const light=(hex:string)=>{const c=rgb(hex);return .3*c[0]+.59*c[1]+.11*c[2]},large=mine.filter(part=>['body','panel'].includes(part.semanticType)).sort((a,b)=>size(b)-size(a))[0];
  if(!large)return parts;const main=large.sourceColor!;
  return parts.map(part=>mine.includes(part)&&['yoke','panel','body'].includes(part.semanticType)&&size(part)<size(large)*.12&&light(part.sourceColor!)<light(main)&&fabricGap(part.sourceColor!,main)<.27?{...part,color:main,sourceColor:main}:part);
}


/** How different two fabrics are once light and shadow are discounted: the mix of the colour counts, brightness only when far apart. */
function fabricGap(a:string,b:string){
  const x=rgb(a),y=rgb(b),mix=(c:number[])=>c.map(v=>v/Math.max(1,...c)),light=(c:number[])=>.3*c[0]+.59*c[1]+.11*c[2],m=mix(x),n=mix(y);
  return Math.hypot(...m.map((v,i)=>v-n[i]))+Math.max(0,Math.abs(light(x)-light(y))-70)/150;
}
/** In a photo each part is lit differently. Parts of the same cloth get one colour, read from its best-lit part. */
export function groupFabrics(parts:ImportedGarment['parts'],view:'front'|'back'){
  const mine=parts.filter(part=>part.view===view&&part.sourceColor&&!thinTrims.has(part.semanticType)),groups=mine.map(part=>[part]);
  const gap=(a:typeof mine,b:typeof mine)=>a.reduce((sum,x)=>sum+b.reduce((s,y)=>s+fabricGap(x.sourceColor!,y.sourceColor!),0),0)/(a.length*b.length);
  for(;;){let best=.27,pair:[number,number]|null=null;for(let i=0;i<groups.length;i++)for(let j=i+1;j<groups.length;j++){const d=gap(groups[i],groups[j]);if(d<best){best=d;pair=[i,j]}}if(!pair)break;groups[pair[0]].push(...groups[pair[1]]);groups.splice(pair[1],1)}
  const light=(hex:string)=>{const c=rgb(hex);return .3*c[0]+.59*c[1]+.11*c[2]},colour=new Map(groups.flatMap(group=>{const lit=[...group].sort((a,b)=>light(a.sourceColor!)-light(b.sourceColor!)),pick=lit[Math.floor((lit.length-1)*.75)].sourceColor!;return group.map(part=>[part.id,pick] as const)}));
  return parts.map(part=>colour.has(part.id)&&part.view===view?{...part,color:colour.get(part.id)!,sourceColor:colour.get(part.id)!}:part);
}
/** Trims thin enough that a dark one looks just like a drawn line. */
const thinTrims=new Set(['drawstring','zip','button','rivet','label','decoration','belt-loop']);
/**
 * What a part's colour may be read from. Background is only the white reachable from the picture's edge, so white
 * cuffs on a coloured jacket stay white. Thin dark strokes are the drawing's own lines, never fabric.
 */
function readableFabric(source:Uint8ClampedArray,w:number,far:(r:number,g:number,b:number)=>boolean){
  const outside=new Uint8Array(w*w),line=new Uint8Array(w*w),dark=new Uint8Array(w*w),queue=new Int32Array(w*w);let tail=0;
  const open=(p:number)=>source[p*4+3]<230||!far(source[p*4],source[p*4+1],source[p*4+2]);
  const visit=(p:number)=>{if(!outside[p]&&open(p)){outside[p]=1;queue[tail++]=p}};
  for(let i=0;i<w;i++){visit(i);visit((w-1)*w+i);visit(i*w);visit(i*w+w-1)}
  for(let head=0;head<tail;head++){const p=queue[head],x=p%w;if(x>0)visit(p-1);if(x<w-1)visit(p+1);if(p>=w)visit(p-w);if(p<w*(w-1))visit(p+w)}
  for(let p=0;p<dark.length;p++){const r=source[p*4],g=source[p*4+1],b=source[p*4+2];dark[p]=source[p*4+3]>=230&&r*.3+g*.59+b*.11<100&&Math.max(r,g,b)-Math.min(r,g,b)<40?1:0}
  for(const step of [1,w])for(let row=0;row<w;row++){const first=step===1?row*w:row;let run=0;
    for(let i=0;i<=w;i++){if(i<w&&dark[first+i*step]){run++;continue}if(run&&run<=5)for(let k=i-run;k<i;k++)line[first+k*step]=1;run=0}}
  const count=new Map<string,number>();for(let p=0;p<dark.length;p+=3)if(!outside[p]&&!line[p]&&source[p*4+3]>=230){const k=[source[p*4]>>4,source[p*4+1]>>4,source[p*4+2]>>4].join();count.set(k,(count.get(k)??0)+1)}
  const top=[...count].sort((a,b)=>b[1]-a[1])[0]?.[0].split(',').map(v=>Number(v)*16+8);
  return{outside,line,fabric:top?'#'+top.map(v=>v.toString(16).padStart(2,'0')).join(''):undefined};
}
/** Cuffs come in pairs: when only one of the two was readable, or one caught the sleeve above it, both take the cuff's own colour. */
function matchCuffs(parts:ImportedGarment['parts'],view:'front'|'back'){
  const seen=(kind:string)=>parts.filter(part=>part.view===view&&part.semanticType===kind),cuffs=seen('cuff'),sleeves=seen('sleeve');
  if(cuffs.length!==2||sleeves.length!==2||!sleeves[0].sourceColor||!sleeves[1].sourceColor||!sameFabricColour(sleeves[0].sourceColor,sleeves[1].sourceColor))return parts;
  const own=cuffs.map(cuff=>cuff.sourceColor).filter((colour):colour is string=>Boolean(colour)&&!sameFabricColour(colour!,sleeves[0].sourceColor!));
  if(own.length!==1)return parts;
  return parts.map(part=>cuffs.includes(part)?{...part,color:own[0],sourceColor:own[0]}:part);
}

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
/** The same, and whether it was a real photo whose wall, floor or hanger had to be cut away. */
export async function garmentPicture(file:File):Promise<{file:File;photo:boolean}>{
  const flat=await flatGarment(file);if(flat)return{file:flat,photo:false};
  try{
    const cut=isolateGarment(await sourceImage(file)),blob=cut&&await new Promise<Blob|null>(resolve=>cut.toBlob(resolve,'image/png'));
    return blob?{file:new File([blob],file.name,{type:'image/png'}),photo:true}:{file,photo:false};
  }catch{return{file,photo:false}}
}
/** Null when the background is not one plain colour. */
async function flatGarment(file:File):Promise<File|null>{
  try{
    const image=await sourceImage(file),scale=Math.min(1,600/Math.max(image.width,image.height)),w=Math.max(8,Math.round(image.width*scale)),h=Math.max(8,Math.round(image.height*scale));
    const small=document.createElement('canvas');small.width=w;small.height=h;const ctx=small.getContext('2d',{willReadFrequently:true})!;ctx.drawImage(image,0,0,w,h);const px=ctx.getImageData(0,0,w,h).data;
    const at=(x:number,y:number)=>Array.from(px.slice((y*w+x)*4,(y*w+x)*4+4)),corners=[at(2,2),at(w-3,2),at(2,h-3),at(w-3,h-3)];
    const bg=[0,1,2,3].map(k=>corners.reduce((sum,c)=>sum+c[k],0)/4);if(corners.some(c=>Math.hypot(...c.map((v,k)=>v-bg[k]))>45))return null;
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
const colourful=(hex:string)=>{const c=/^#[0-9a-f]{6}$/i.test(hex)?rgb(hex):[0];return Math.max(...c)-Math.min(...c)>60};
/** Parts that really are another colour than the main fabric (contrast sleeves, a white peak), not the same fabric in shadow. */
export function contrastPartColours(garment:ImportedGarment,main:string):Record<string,string>{
  return Object.fromEntries(garment.parts.flatMap(part=>part.colorable&&part.sourceColor&&(!sameFabricColour(part.sourceColor,main)||colourful(part.sourceColor)&&colourful(main)&&fabricGap(part.sourceColor,main)>.27)?[[part.id,part.sourceColor]]:[]));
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
