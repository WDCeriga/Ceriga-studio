import type {DesignElement} from '../components/builder/PrintStudioEditor';
import {SURFACE_STYLES,surfaceShade,writePicture,type SurfaceStyle} from './surfaceTexture';
import {backdropLayer,canvasOrder,putBackdrop} from './canvasBackdrop';
export const CANVAS_TEXTURES=SURFACE_STYLES;
export type CanvasTextureSettings={style:SurfaceStyle;placement:'behind'|'above';amount:number;scale:number;seed:number};
export const defaultCanvasTexture=(placement:CanvasTextureSettings['placement']):CanvasTextureSettings=>({style:'grain',placement,amount:60,scale:1,seed:7});
/** Light and shade with real transparency: it darkens pale art and shows worn paper on dark art, whatever is underneath. */
export function canvasTexturePixels(width:number,height:number,settings:CanvasTextureSettings){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height>4_000_000)throw Error('Choose a supported texture size.');
 const shade=surfaceShade(width,height,settings.style,settings.scale,settings.seed|0),data=new Uint8ClampedArray(width*height*4);
 for(let i=0,at=0;i<shade.length;i++,at+=4){const value=shade[i];if(value>0){data[at]=239;data[at+1]=233;data[at+2]=220;data[at+3]=Math.min(255,value*255);}else{data[at]=18;data[at+1]=14;data[at+2]=12;data[at+3]=Math.min(255,-value*235);}}
 return data;
}
export function canvasTextureLayer(elements:DesignElement[],placement:CanvasTextureSettings['placement']){return elements.find(element=>element.canvasTexture?.placement===placement);}
export function putCanvasTexture(elements:DesignElement[],frame:{width:number;height:number;x?:number;y?:number},settings:CanvasTextureSettings|null,placement:CanvasTextureSettings['placement']):DesignElement[]{
 const previous=canvasTextureLayer(elements,placement),others=elements.filter(element=>element.id!==previous?.id);
 if(!settings)return others;
 if(!CANVAS_TEXTURES.some(row=>row.id===settings.style)||![settings.amount,settings.scale,settings.seed].every(Number.isFinite)||settings.amount<0||settings.amount>100||settings.scale<.5||settings.scale>8||!Number.isInteger(settings.seed)||settings.seed<0||settings.seed>999999||!Number.isFinite(frame.width)||!Number.isFinite(frame.height)||frame.width<1||frame.height<1)throw Error('Choose valid texture controls.');
 const unchanged=previous?.canvasTexture&&previous.canvasTexture.style===settings.style&&previous.canvasTexture.scale===settings.scale&&previous.canvasTexture.seed===settings.seed&&previous.width===frame.width&&previous.height===frame.height;
 let content=unchanged?previous.content:'';
 if(!content){const ratio=1200/Math.max(frame.width,frame.height),w=Math.max(1,Math.round(frame.width*ratio)),h=Math.max(1,Math.round(frame.height*ratio)),canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const context=canvas.getContext('2d')!;context.putImageData(new ImageData(canvasTexturePixels(w,h,settings),w,h),0,0);content=writePicture(canvas,false);}
 // Textures saved before transparency was used keep their own blend until they are redrawn.
 const {artworkBlendMode:blend,...kept}=previous??{};
 const next:DesignElement={...kept,id:previous?.id??crypto.randomUUID(),type:'image',content,x:(frame.x??0)+frame.width/2,y:(frame.y??0)+frame.height/2,width:frame.width,height:frame.height,rotation:0,opacity:settings.amount,...(unchanged&&blend?{artworkBlendMode:blend}:{}),locked:true,layerOrderExplicit:true,canvasTexture:{...settings,placement},layerName:`Canvas ${placement==='above'?'overlay':'texture'} · ${CANVAS_TEXTURES.find(row=>row.id===settings.style)!.label}`};
 return canvasOrder(placement==='behind'?[next,...others]:[...others,next]);
}
/** A resized canvas redraws its background to the new shape instead of stretching it. */
export function resizeCanvasTextures(elements:DesignElement[],width:number,height:number){
 let next=elements.map(element=>element.canvasTexture?{...element,x:width/2,y:height/2,width,height}:element);
 const background=backdropLayer(next);
 if(background?.canvasBackdrop)try{next=putBackdrop(next,{width,height},background.canvasBackdrop);}catch{next=next.map(element=>element===background?{...element,x:width/2,y:height/2,width,height}:element);}
 return next;
}
