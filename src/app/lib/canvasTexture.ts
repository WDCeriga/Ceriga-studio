import type {DesignElement} from '../components/builder/PrintStudioEditor';
export const CANVAS_TEXTURES=[{id:'grain',label:'Fine grain'},{id:'paper',label:'Paper'},{id:'folds',label:'Folded paper'}] as const;
export type CanvasTextureSettings={style:typeof CANVAS_TEXTURES[number]['id'];placement:'behind'|'above';amount:number;scale:number;seed:number};
export const defaultCanvasTexture=(placement:CanvasTextureSettings['placement']):CanvasTextureSettings=>({style:'grain',placement,amount:35,scale:1,seed:7});
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
function random(x:number,y:number,seed:number){let n=Math.imul(x,374761393)^Math.imul(y,668265263)^Math.imul(seed,1442695041);n=Math.imul(n^(n>>>13),1274126177);return((n^(n>>>16))>>>0)/4294967295;}
/** Neutral, seeded texture: multiply layers keep the underlying hue and show on light paper. No source artwork is changed. */
export function canvasTexturePixels(width:number,height:number,settings:CanvasTextureSettings){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height>2_000_000)throw Error('Choose a supported texture size.');
 const data=new Uint8ClampedArray(width*height*4),size=clamp(settings.scale,.5,8),seed=settings.seed|0;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const fine=(random(Math.floor(x/size),Math.floor(y/size),seed)-.5)*1.6;
  const fx=x/(32*size),fy=y/(32*size),ix=Math.floor(fx),iy=Math.floor(fy),tx=fx-ix,ty=fy-iy;
  const cloud=(random(ix,iy,seed+3)*(1-tx)*(1-ty)+random(ix+1,iy,seed+3)*tx*(1-ty)+random(ix,iy+1,seed+3)*(1-tx)*ty+random(ix+1,iy+1,seed+3)*tx*ty-.5);
  let value=238+fine*24+(settings.style==='grain'?0:cloud*35);
  if(settings.style==='folds'){
   const vertical=x/width-(.35+random(1,2,seed)*.3),horizontal=y/height-(.35+random(3,4,seed)*.3);
   value+=Math.exp(-Math.abs(vertical)*180)*(vertical<0?-90:90)+Math.exp(-Math.abs(horizontal)*180)*(horizontal<0?-70:70);
  }
  const at=(y*width+x)*4,v=clamp(Math.round(value),0,255);data[at]=data[at+1]=data[at+2]=v;data[at+3]=255;
 }
 return data;
}
export function canvasTextureLayer(elements:DesignElement[],placement:CanvasTextureSettings['placement']){return elements.find(element=>element.canvasTexture?.placement===placement);}
export function putCanvasTexture(elements:DesignElement[],frame:{width:number;height:number;x?:number;y?:number},settings:CanvasTextureSettings|null,placement:CanvasTextureSettings['placement']):DesignElement[]{
 const previous=canvasTextureLayer(elements,placement),others=elements.filter(element=>element.id!==previous?.id);
 if(!settings)return others;
 if(!CANVAS_TEXTURES.some(row=>row.id===settings.style)||![settings.amount,settings.scale,settings.seed].every(Number.isFinite)||settings.amount<0||settings.amount>100||settings.scale<.5||settings.scale>8||!Number.isInteger(settings.seed)||settings.seed<0||settings.seed>999999||!Number.isFinite(frame.width)||!Number.isFinite(frame.height)||frame.width<1||frame.height<1)throw Error('Choose valid texture controls.');
 const unchanged=previous?.canvasTexture&&previous.canvasTexture.style===settings.style&&previous.canvasTexture.scale===settings.scale&&previous.canvasTexture.seed===settings.seed&&previous.width===frame.width&&previous.height===frame.height;
 let content=unchanged?previous.content:'';
 if(!content){const ratio=Math.min(1,768/Math.max(frame.width,frame.height)),w=Math.max(1,Math.round(frame.width*ratio)),h=Math.max(1,Math.round(frame.height*ratio)),canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const context=canvas.getContext('2d')!;context.putImageData(new ImageData(canvasTexturePixels(w,h,settings),w,h),0,0);content=canvas.toDataURL('image/png');}
 const next:DesignElement={...previous,id:previous?.id??crypto.randomUUID(),type:'image',content,x:(frame.x??0)+frame.width/2,y:(frame.y??0)+frame.height/2,width:frame.width,height:frame.height,rotation:0,opacity:settings.amount,artworkBlendMode:'multiply',locked:true,layerOrderExplicit:true,canvasTexture:{...settings,placement},layerName:`Canvas ${placement==='above'?'overlay':'texture'} · ${CANVAS_TEXTURES.find(row=>row.id===settings.style)!.label}`};
 return placement==='behind'?[next,...others]:[...others,next];
}
export function resizeCanvasTextures(elements:DesignElement[],width:number,height:number){return elements.map(element=>element.canvasTexture?{...element,x:width/2,y:height/2,width,height}:element);}
