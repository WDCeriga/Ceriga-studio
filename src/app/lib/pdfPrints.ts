/**
 * Pulls the prints (artwork) out of a tech pack PDF on this device, at the best quality the file holds.
 * Nothing is uploaded and no AI is used.
 *
 * Embedded images: the image's own pixels at native resolution (pdf.js decodes them in the worker without resizing),
 *   with the soft mask (SMask) applied as real alpha. Never a page render, never scaled down.
 * Vector artwork (filled paths): rebuilt as SVG from the PDF's own drawing operations, so it stays sharp at any size,
 *   and drawn to a transparent PNG at 600 DPI (or 300 DPI at the print size the file states, whichever is larger).
 *   Only the artwork's own paths are kept, not the garment drawing underneath.
 * Artwork that can't be rebuilt exactly (text, clipping, gradients inside it): that area of the page is rendered at
 *   600 DPI on a transparent background, and a solid background is keyed out with edge cleanup (no halo).
 *
 * Skipped: tiny images, images repeated on many pages (logos in headers), images covering most of a page (scans,
 * photo pages), colour bars and swatch boxes (clusters made only of rectangles).
 */
export type ExtractedPrint={
  blob:Blob;width:number;height:number;page:number;
  /** pdf = embedded image, vector = rebuilt from paths (svg set), area = page area render, page = whole page fallback */
  source:'pdf'|'vector'|'area'|'page';
  svg?:string;
  /** Print width on the garment, when the file states it near this print. */
  widthCm?:number;
  /** Dots per inch at that width. */
  dpi?:number;
};

type ImageObject={width:number;height:number;kind?:number;data?:Uint8ClampedArray|Uint8Array;bitmap?:ImageBitmap};
type Matrix=[number,number,number,number,number,number];
type Box=[number,number,number,number];
const multiply=(m:Matrix|number[],n:number[]):Matrix=>[m[0]*n[0]+m[2]*n[1],m[1]*n[0]+m[3]*n[1],m[0]*n[2]+m[2]*n[3],m[1]*n[2]+m[3]*n[3],m[0]*n[4]+m[2]*n[5]+m[4],m[1]*n[4]+m[3]*n[5]+m[5]];
const apply=(m:Matrix,x:number,y:number)=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
const boxOf=(m:Matrix,x0:number,y0:number,x1:number,y1:number):Box=>{
  const p=[apply(m,x0,y0),apply(m,x1,y0),apply(m,x0,y1),apply(m,x1,y1)];
  return [Math.min(...p.map(q=>q[0])),Math.min(...p.map(q=>q[1])),Math.max(...p.map(q=>q[0])),Math.max(...p.map(q=>q[1]))];
};
const overlaps=(a:Box,b:Box,pad=0)=>a[0]-pad<b[2]&&b[0]-pad<a[2]&&a[1]-pad<b[3]&&b[1]-pad<a[3];
const inside=(a:Box,b:Box)=>a[0]>=b[0]-.5&&a[1]>=b[1]-.5&&a[2]<=b[2]+.5&&a[3]<=b[3]+.5;

const MIN_PIXELS=160;            // embedded image, shorter side in pixels
const MIN_SHARE=.1;              // embedded image, drawn width or height as a share of the page
const PAGE_COVER=.82;            // drawn area above this share of the page = a scan or photo page
const REPEAT_PAGES=3;            // same image on this many pages = a logo or header
const VECTOR_DPI=600,PRINT_DPI=300;
const MAX_CANVAS_AREA=120_000_000; // below every browser's canvas limit
const MAX_SIDE=16000;

/** "28 cm wide", "10 x 12 in", "280mm" → width in cm. */
export function printWidthCm(text:string):number|undefined{
  const unit=(n:number,u:string)=>/mm/i.test(u)?n/10:/in|"|”/i.test(u)?n*2.54:n;
  const pair=text.match(/(\d+(?:[.,]\d+)?)\s*(?:cm|mm|in|"|”)?\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*(cm|mm|in(?:ch(?:es)?)?|"|”)/i);
  if(pair)return unit(parseFloat(pair[1].replace(',','.')),pair[3]);
  const single=text.match(/(\d+(?:[.,]\d+)?)\s*(cm|mm|in(?:ch(?:es)?)?|"|”)\s*(?:wide|width|w\b)/i)??text.match(/(?:width|wide|w)\s*:?\s*(\d+(?:[.,]\d+)?)\s*(cm|mm|in(?:ch(?:es)?)?|"|”)/i);
  if(single)return unit(parseFloat(single[1].replace(',','.')),single[2]);
  return undefined;
}

type PathItem={d:string;box:Box;fill?:string;stroke?:string;width:number;evenOdd:boolean;fillAlpha:number;strokeAlpha:number;cap:number;join:number;unsafe:boolean;rect:boolean;seed:boolean};
type GState={ctm:Matrix;fill:string;stroke:string;lineWidth:number;fillAlpha:number;strokeAlpha:number;cap:number;join:number;clipped:boolean;pattern:boolean};

export async function extractPdfPrints(file:Blob,{signal,maxPages=60,maxPrints=24,artworkPages=[],sizeHints=[]}:{signal?:AbortSignal;maxPages?:number;maxPrints?:number;artworkPages?:number[];sizeHints?:{page:number;text:string}[]}={}):Promise<ExtractedPrint[]>{
  const {getDocument,GlobalWorkerOptions,OPS}=await import('pdfjs-dist');
  const worker=(await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  GlobalWorkerOptions.workerSrc=worker;
  // Without OffscreenCanvas / ImageDecoder, pdf.js hands over each image's decoded pixels at native size,
  // with its SMask merged in as alpha, instead of a resized bitmap.
  const task=getDocument({data:new Uint8Array(await file.arrayBuffer()),isOffscreenCanvasSupported:false,isImageDecoderSupported:false});
  const images:{print:ExtractedPrint;key:string}[]=[];
  const seen=new Map<string,Set<number>>();
  const vectors:ExtractedPrint[]=[];
  const artPages=new Set(artworkPages);
  const widthOnPage=(page:number)=>{const sizes=sizeHints.filter(h=>h.page===page||h.page===0).map(h=>printWidthCm(h.text)).filter((n):n is number=>Boolean(n&&n>1&&n<80));const unique=[...new Set(sizes.map(s=>Math.round(s*10)/10))];return unique.length===1?unique[0]:undefined;};
  try{
    const pdf=await task.promise;
    const pages=Math.min(pdf.numPages,maxPages);
    const pagesWithPrints=new Set<number>();
    for(let n=1;n<=pages;n++){
      if(signal?.aborted)return [];
      const page=await pdf.getPage(n);
      const view=page.getViewport({scale:1});
      const pageArea=view.width*view.height;
      const vt=view.transform as Matrix;
      const ops=await page.getOperatorList();
      let state:GState={ctm:[1,0,0,1,0,0],fill:'#000000',stroke:'#000000',lineWidth:1,fillAlpha:1,strokeAlpha:1,cap:0,join:0,clipped:false,pattern:false};
      const stack:GState[]=[];
      let pendingClip=false,shading=false;
      const paths:PathItem[]=[],imageBoxes:Box[]=[];
      for(let i=0;i<ops.fnArray.length;i++){
        const fn=ops.fnArray[i],args=ops.argsArray[i] as unknown[];
        if(fn===OPS.save||fn===OPS.paintFormXObjectBegin){stack.push(state);state={...state};if(fn===OPS.paintFormXObjectBegin&&Array.isArray(args[0]))state.ctm=multiply(state.ctm,args[0] as number[]);}
        else if(fn===OPS.restore||fn===OPS.paintFormXObjectEnd)state=stack.pop()??state;
        else if(fn===OPS.transform)state.ctm=multiply(state.ctm,args as number[]);
        else if(fn===OPS.setFillRGBColor){state.fill=String(args[0]);state.pattern=false;}
        else if(fn===OPS.setStrokeRGBColor)state.stroke=String(args[0]);
        else if(fn===OPS.setFillColorN)state.pattern=true;
        else if(fn===OPS.setLineWidth)state.lineWidth=Number(args[0])||0;
        else if(fn===OPS.setLineCap)state.cap=Number(args[0])||0;
        else if(fn===OPS.setLineJoin)state.join=Number(args[0])||0;
        else if(fn===OPS.setGState){for(const [k,v] of (args[0] as [string,unknown][])??[]){if(k==='ca')state.fillAlpha=Number(v);if(k==='CA')state.strokeAlpha=Number(v);}}
        else if(fn===OPS.clip||fn===OPS.eoClip)pendingClip=true;
        else if(fn===OPS.shadingFill)shading=true;
        else if(fn===OPS.constructPath){
          const [paint,[buffer],minMax]=args as [number,[Float32Array|null],Float32Array|null];
          if(!buffer||!minMax)continue;
          const m=multiply(vt,state.ctm),box=boxOf(m,minMax[0],minMax[1],minMax[2],minMax[3]);
          if(pendingClip){pendingClip=false;if((box[2]-box[0])*(box[3]-box[1])<pageArea*.9)state.clipped=true;}
          const fills=[OPS.fill,OPS.eoFill,OPS.fillStroke,OPS.eoFillStroke,OPS.closeFillStroke,OPS.closeEOFillStroke].includes(paint);
          const strokes=[OPS.stroke,OPS.closeStroke,OPS.fillStroke,OPS.eoFillStroke,OPS.closeFillStroke,OPS.closeEOFillStroke].includes(paint);
          if(!fills&&!strokes)continue;
          const {d,rect}=pathData(buffer,m);
          const scale=Math.sqrt(Math.abs(m[0]*m[3]-m[1]*m[2]));
          // Seeds: filled shapes in a colour, or any non-white fill on a page the file names as artwork.
          const [r,g,b]=hexRgb(state.fill),light=r*.299+g*.587+b*.114,chroma=Math.max(r,g,b)-Math.min(r,g,b);
          const seed=fills&&!state.pattern&&(chroma>=40||(artPages.has(n)&&light<235));
          paths.push({d,box,fill:fills?state.fill:undefined,stroke:strokes?state.stroke:undefined,width:Math.max(.1,state.lineWidth*scale),evenOdd:[OPS.eoFill,OPS.eoFillStroke,OPS.closeEOFillStroke].includes(paint),
            fillAlpha:state.fillAlpha,strokeAlpha:state.strokeAlpha,cap:state.cap,join:state.join,unsafe:state.clipped||(fills&&state.pattern),rect,seed});
        }
        else if(fn===OPS.paintImageXObject||fn===OPS.paintInlineImageXObject){
          const ctm=state.ctm,box=boxOf(multiply(vt,ctm),0,0,1,1);imageBoxes.push(box);
          const drawnW=box[2]-box[0],drawnH=box[3]-box[1];
          if(drawnW<view.width*MIN_SHARE&&drawnH<view.height*MIN_SHARE)continue;
          if(drawnW*drawnH>pageArea*PAGE_COVER)continue;
          const image=fn===OPS.paintImageXObject?await imageObject(page,String(args[0])):args[0] as ImageObject;
          if(!image||Math.min(image.width,image.height)<MIN_PIXELS)continue;
          const key=fingerprint(image);
          const onPages=seen.get(key)??new Set<number>();onPages.add(n);seen.set(key,onPages);
          if(images.some(f=>f.key===key))continue;
          const png=await nativePng(image);
          if(png){images.push({key,print:{...png,page:n,source:'pdf',...dpiAt(png.width,widthOnPage(n))}});pagesWithPrints.add(n);}
        }
      }
      // Vector artwork: group coloured fills into clusters, then rebuild each from its own paths.
      if(!signal?.aborted&&paths.some(p=>p.seed)){
        const text=await page.getTextContent().catch(()=>({items:[]}));
        const textBoxes:Box[]=(text.items as {transform?:number[];width?:number;height?:number}[]).filter(t=>t.transform).map(t=>{
          const [x,y]=view.convertToViewportPoint(t.transform![4],t.transform![5]);const h=(t.height||Math.abs(t.transform![3])||8)*1,w=t.width||0;return [x,y-h,x+w,y] as Box;}).filter(b=>b[2]>b[0]);
        for(const cluster of clusterSeeds(paths,view.width,view.height)){
          if(signal?.aborted)break;
          const members=paths.filter(p=>inside(p.box,cluster));
          if(!members.some(p=>p.seed)||members.filter(p=>p.seed).every(p=>p.rect))continue; // colour bars, swatches
          const widthCm=widthOnPage(n);
          const exact=!shading&&!members.some(p=>p.unsafe)&&!textBoxes.some(t=>overlaps(t,cluster))&&!imageBoxes.some(b=>overlaps(b,cluster));
          const print=exact?await vectorPrint(members,cluster,widthCm):await areaPrint(page,cluster,widthCm);
          if(print){vectors.push({...print,page:n});pagesWithPrints.add(n);}
          if(vectors.length>=maxPrints)break;
        }
      }
      page.cleanup();
    }
    const prints=[...images.filter(f=>(seen.get(f.key)?.size??1)<REPEAT_PAGES).map(f=>f.print),...vectors];
    // Last resort: an artwork page that gave nothing at all is rendered whole at print resolution.
    for(const n of [...artPages].filter(n=>n>=1&&n<=pdf.numPages&&!pagesWithPrints.has(n)).slice(0,3)){
      if(signal?.aborted||prints.length>=maxPrints)break;
      const page=await pdf.getPage(n),base=page.getViewport({scale:1});
      const out=await renderArea(page,[0,0,base.width,base.height],PRINT_DPI/72,'#ffffff');
      if(out)prints.push({...out,page:n,source:'page'});
      page.cleanup();
    }
    return prints.slice(0,maxPrints).sort((a,b)=>a.page-b.page);
  }finally{await task.destroy();}
}

/* ---------- Helpers ---------- */

type PdfPage=Awaited<ReturnType<Awaited<ReturnType<typeof import('pdfjs-dist')['getDocument']>['promise']>['getPage']>>;
function imageObject(page:PdfPage,name:string):Promise<ImageObject|null>{
  const store=(name.startsWith('g_')?page.commonObjs:page.objs) as unknown as {get:(id:string,callback:(value:unknown)=>void)=>void};
  return new Promise(resolve=>{
    const timer=setTimeout(()=>resolve(null),8000);
    try{store.get(name,value=>{clearTimeout(timer);resolve(value as ImageObject);});}catch{clearTimeout(timer);resolve(null);}
  });
}
function fingerprint(image:ImageObject){
  const data=image.data;let sample='';
  if(data){const step=Math.max(1,Math.floor(data.length/48));for(let i=0;i<data.length;i+=step)sample+=data[i].toString(36);}
  return `${image.width}x${image.height}:${image.kind??'b'}:${sample}`;
}
const hexRgb=(hex:string)=>{const v=parseInt(hex.replace('#','').slice(0,6),16)||0;return [v>>16&255,v>>8&255,v&255];};
const canvasBlob=(canvas:HTMLCanvasElement)=>new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/png'));
function canvasOf(width:number,height:number){
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const context=canvas.getContext('2d',{willReadFrequently:true});
  if(!context)throw new Error('Canvas is not available.');
  return {canvas,context};
}
/** Largest size that stays within the browser's canvas limits, never above the requested one. */
function fit(width:number,height:number){
  const s=Math.min(1,MAX_SIDE/Math.max(width,height),Math.sqrt(MAX_CANVAS_AREA/(width*height)));
  return {width:Math.max(1,Math.floor(width*s)),height:Math.max(1,Math.floor(height*s)),scale:s};
}
function dpiAt(widthPx:number,widthCm?:number){return widthCm?{widthCm,dpi:Math.round(widthPx/(widthCm/2.54))}:{};}

/** The image's own pixels, at native size, as PNG. Alpha from the SMask is kept. */
async function nativePng(image:ImageObject):Promise<{blob:Blob;width:number;height:number}|null>{
  const size=fit(image.width,image.height);
  const {canvas,context}=canvasOf(size.width,size.height);
  if(image.bitmap){context.drawImage(image.bitmap,0,0,size.width,size.height);}
  else{
    if(!image.data)return null;
    const {width,height,data}=image,rgba=new Uint8ClampedArray(width*height*4);
    if(image.kind===3)rgba.set(data.subarray(0,rgba.length));
    else if(image.kind===2)for(let p=0,q=0;q<rgba.length;p+=3,q+=4){rgba[q]=data[p];rgba[q+1]=data[p+1];rgba[q+2]=data[p+2];rgba[q+3]=255;}
    else if(image.kind===1){const row=(width+7)>>3;for(let y=0;y<height;y++)for(let x=0;x<width;x++){const on=(data[y*row+(x>>3)]>>(7-(x&7)))&1,q=(y*width+x)*4,v=on?255:0;rgba[q]=rgba[q+1]=rgba[q+2]=v;rgba[q+3]=255;}}
    else return null;
    if(size.scale===1)context.putImageData(new ImageData(rgba,width,height),0,0);
    else{const full=canvasOf(width,height);full.context.putImageData(new ImageData(rgba,width,height),0,0);context.imageSmoothingQuality='high';context.drawImage(full.canvas,0,0,size.width,size.height);}
  }
  const blob=await canvasBlob(canvas);
  return blob?{blob,width:size.width,height:size.height}:null;
}

/** SVG path data in page points (y down), from pdf.js path buffers (0 moveTo, 1 lineTo, 2 curveTo, 3 quadratic, 4 close). */
function pathData(buffer:Float32Array,m:Matrix){
  const out:string[]=[],f=(v:number)=>Math.round(v*100)/100;let points=0,axis=true,curves=false,last:number[]|null=null;
  for(let k=0;k<buffer.length;){
    const op=buffer[k++];
    if(op===0||op===1){const [x,y]=apply(m,buffer[k],buffer[k+1]);k+=2;out.push((op===0?'M':'L')+f(x)+' '+f(y));if(last&&op===1&&Math.abs(last[0]-x)>.01&&Math.abs(last[1]-y)>.01)axis=false;last=[x,y];points++;}
    else if(op===2){const a=apply(m,buffer[k],buffer[k+1]),b=apply(m,buffer[k+2],buffer[k+3]),c=apply(m,buffer[k+4],buffer[k+5]);k+=6;out.push(`C${f(a[0])} ${f(a[1])} ${f(b[0])} ${f(b[1])} ${f(c[0])} ${f(c[1])}`);last=c;curves=true;}
    else if(op===3){const a=apply(m,buffer[k],buffer[k+1]),c=apply(m,buffer[k+2],buffer[k+3]);k+=4;out.push(`Q${f(a[0])} ${f(a[1])} ${f(c[0])} ${f(c[1])}`);last=c;curves=true;}
    else if(op===4)out.push('Z');
    else break;
  }
  return {d:out.join(''),rect:!curves&&axis&&points<=5};
}

/** Groups seed fills that touch or sit close together; each group is one print. */
function clusterSeeds(paths:PathItem[],pageW:number,pageH:number):Box[]{
  const gap=Math.max(pageW,pageH)*.012;
  let boxes:Box[]=paths.filter(p=>p.seed).map(p=>[...p.box] as Box);
  for(let changed=true;changed;){
    changed=false;
    for(let i=0;i<boxes.length&&!changed;i++)for(let j=i+1;j<boxes.length;j++)if(overlaps(boxes[i],boxes[j],gap)){
      const a=boxes[i],b=boxes[j];boxes[i]=[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[2],b[2]),Math.max(a[3],b[3])];boxes.splice(j,1);changed=true;break;
    }
  }
  return boxes.filter(b=>{const w=b[2]-b[0],h=b[3]-b[1];return w>=pageW*.03&&h>=pageH*.02&&w*h<pageW*pageH*.6;}).map(b=>[b[0]-1,b[1]-1,b[2]+1,b[3]+1] as Box);
}

/** Rebuilds the cluster from its own paths: SVG, plus a transparent PNG at 600 DPI (or 300 DPI at the stated print size). */
async function vectorPrint(members:PathItem[],box:Box,widthCm?:number):Promise<ExtractedPrint|null>{
  const w=box[2]-box[0],h=box[3]-box[1];
  const caps=['butt','round','square'],joins=['miter','round','bevel'];
  const body=members.map(p=>{
    const fill=p.fill?`fill="${p.fill}"${p.fillAlpha<1?` fill-opacity="${p.fillAlpha}"`:''}${p.evenOdd?' fill-rule="evenodd"':''}`:'fill="none"';
    const stroke=p.stroke?` stroke="${p.stroke}" stroke-width="${Math.round(p.width*100)/100}"${p.strokeAlpha<1?` stroke-opacity="${p.strokeAlpha}"`:''}${p.cap?` stroke-linecap="${caps[p.cap]}"`:''}${p.join?` stroke-linejoin="${joins[p.join]}"`:''}`:'';
    return `<path d="${p.d}" ${fill}${stroke}/>`;
  }).join('');
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box[0].toFixed(2)} ${box[1].toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}" width="${(w/72*2.54).toFixed(2)}cm" height="${(h/72*2.54).toFixed(2)}cm">${body}</svg>`;
  const wantPx=Math.max(w/72*VECTOR_DPI,widthCm?widthCm/2.54*PRINT_DPI:0);
  const size=fit(wantPx,wantPx*h/w);
  const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
  try{
    const image=new Image();image.src=url;await image.decode();
    const {canvas,context}=canvasOf(size.width,size.height);
    context.drawImage(image,0,0,size.width,size.height);
    const blob=await canvasBlob(canvas);
    return blob?{blob,width:size.width,height:size.height,page:0,source:'vector',svg,...dpiAt(size.width,widthCm)}:null;
  }catch{return null;}finally{URL.revokeObjectURL(url);}
}

/** Renders one area of the page at 600 DPI on a transparent background; a solid background left behind is keyed out. */
async function areaPrint(page:PdfPage,box:Box,widthCm?:number):Promise<ExtractedPrint|null>{
  const out=await renderArea(page,box,VECTOR_DPI/72);
  if(!out)return null;
  return {...out,page:0,source:'area',...dpiAt(out.width,widthCm)};
}
async function renderArea(page:PdfPage,box:Box,scale:number,background='rgba(0,0,0,0)'):Promise<{blob:Blob;width:number;height:number}|null>{
  const w=box[2]-box[0],h=box[3]-box[1];
  const size=fit(w*scale,h*scale),s=scale*size.scale;
  const viewport=page.getViewport({scale:s,offsetX:-box[0]*s,offsetY:-box[1]*s});
  const {canvas,context}=canvasOf(size.width,size.height);
  await page.render({canvasContext:context,viewport,canvas,background} as Parameters<typeof page.render>[0]).promise;
  if(background==='rgba(0,0,0,0)'){const pixels=context.getImageData(0,0,size.width,size.height);if(keyOutBackground(pixels))context.putImageData(pixels,0,0);}
  const blob=await canvasBlob(canvas);
  return blob?{blob,width:size.width,height:size.height}:null;
}

/**
 * When the edges of an image are one solid colour (paper, a garment fill), make that colour transparent and take it
 * back out of the soft edge pixels: colour = (pixel − (1 − a)·bg) / a. No white or fabric-coloured halo is left.
 * Returns false when the edges aren't a solid background.
 */
export function keyOutBackground(pixels:ImageData,tolerance=18):boolean{
  const {data,width,height}=pixels;
  const edge:number[]=[];
  const at=(x:number,y:number)=>(y*width+x)*4;
  for(let x=0;x<width;x+=Math.max(1,width>>7)){edge.push(at(x,0),at(x,height-1));}
  for(let y=0;y<height;y+=Math.max(1,height>>7)){edge.push(at(0,y),at(width-1,y));}
  const opaque=edge.filter(i=>data[i+3]>250);
  if(opaque.length<edge.length*.9)return false;
  const median=(c:number)=>opaque.map(i=>data[i+c]).sort((a,b)=>a-b)[opaque.length>>1];
  const bg=[median(0),median(1),median(2)];
  const dist=(i:number)=>Math.hypot(data[i]-bg[0],data[i+1]-bg[1],data[i+2]-bg[2]);
  if(opaque.filter(i=>dist(i)<=tolerance).length<opaque.length*.92)return false;
  // 1. Background: close to the edge colour. 2. Edge: other pixels within 2 px of the background (anti-aliasing).
  const n=width*height,isBg=new Uint8Array(n),isEdge=new Uint8Array(n);
  for(let p=0;p<n;p++)if(dist(p*4)<=tolerance)isBg[p]=1;
  for(let p=0;p<n;p++){
    if(isBg[p])continue;
    const x=p%width,y=(p/width)|0;
    search:for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){const xx=x+dx,yy=y+dy;if(xx>=0&&yy>=0&&xx<width&&yy<height&&isBg[yy*width+xx]){isEdge[p]=1;break search;}}
  }
  // 3. Each edge pixel takes the colour of the nearest solid pixel as its true colour; its alpha is how far it sits
  //    from the background toward that colour, and the background is taken back out of it.
  const src=new Uint8ClampedArray(data);
  for(let p=0;p<n;p++){
    const i=p*4;
    if(isBg[p]){data[i+3]=0;continue;}
    if(!isEdge[p])continue;
    const x=p%width,y=(p/width)|0;let fg=-1,fgDist=Infinity,far=-1,farD=-1;
    for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){
      const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=width||yy>=height)continue;
      const q=yy*width+xx;if(isBg[q])continue;
      const r=dx*dx+dy*dy;
      if(!isEdge[q]&&r<fgDist){fgDist=r;fg=q;}
      const dq=Math.hypot(src[q*4]-bg[0],src[q*4+1]-bg[1],src[q*4+2]-bg[2]);if(dq>farD){farD=dq;far=q;}
    }
    const f=(fg>=0?fg:far)*4;
    const v=[src[f]-bg[0],src[f+1]-bg[1],src[f+2]-bg[2]],w=[src[i]-bg[0],src[i+1]-bg[1],src[i+2]-bg[2]];
    const len=v[0]*v[0]+v[1]*v[1]+v[2]*v[2];
    const a=len>0?Math.max(0,Math.min(1,(v[0]*w[0]+v[1]*w[1]+v[2]*w[2])/len)):1;
    if(a<=.02){data[i+3]=0;continue;}
    for(let k=0;k<3;k++)data[i+k]=Math.max(0,Math.min(255,Math.round((src[i+k]-(1-a)*bg[k])/a)));
    data[i+3]=Math.round(a*(src[i+3]/255)*255);
  }
  return true;
}
