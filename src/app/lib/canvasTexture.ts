import type {DesignElement} from '../components/builder/PrintStudioEditor';
import {SURFACE_STYLES,checkCreases,clamp,noiseField,surfaceShade,writePicture,type Crease,type SurfaceStyle} from './surfaceTexture';
import {backdropLayer,canvasOrder,putBackdrop} from './canvasBackdrop';
export const CANVAS_TEXTURES=SURFACE_STYLES;
export type CanvasTextureSettings={style:SurfaceStyle;placement:'behind'|'above';amount:number;scale:number;seed:number;
 /** Fine tuning. Left out means the look each style has always had. */
 patchy?:number;balance?:number;chroma?:number;light?:string;dark?:string;creases?:Crease[]};
export const TEXTURE_EXTRAS={patchy:[0,100,50],balance:[-100,100,0],chroma:[0,100,0]} as const;
export const TEXTURE_INKS={light:'#efe9dc',dark:'#120e0c'} as const;
export const defaultCanvasTexture=(placement:CanvasTextureSettings['placement']):CanvasTextureSettings=>({style:'grain',placement,amount:60,scale:1,seed:7});
/** Light and shade with real transparency: it darkens pale art and shows worn paper on dark art, whatever is underneath. */
export function canvasTexturePixels(width:number,height:number,settings:CanvasTextureSettings){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height>4_000_000)throw Error('Choose a supported texture size.');
 const shade=surfaceShade(width,height,settings.style,settings.scale,settings.seed|0,.6,{patchy:settings.patchy,creases:settings.creases}),light=rgb(settings.light??TEXTURE_INKS.light),dark=rgb(settings.dark??TEXTURE_INKS.dark),balance=(settings.balance??0)/100,up=1+Math.min(0,balance),down=1-Math.max(0,balance),chroma=(settings.chroma??0)/100*150,tint=chroma?noiseField((settings.seed|0)+31):null,step=1000/Math.max(width,height)/clamp(settings.scale,.5,8)*.8,data=new Uint8ClampedArray(width*height*4);
 for(let i=0,at=0;i<shade.length;i++,at+=4){const value=shade[i],ink=value>0?light:dark;data[at]=ink[0];data[at+1]=ink[1];data[at+2]=ink[2];data[at+3]=Math.min(255,value>0?value*up*255:-value*down*235);
  if(tint){const x=i%width*step,y=Math.floor(i/width)*step;data[at]+=(tint.value(x,y)-.5)*chroma*2;data[at+1]+=(tint.value(x+90,y+40)-.5)*chroma*2;data[at+2]+=(tint.value(x+20,y+170)-.5)*chroma*2;}}
 return data;
}
const rgb=(hex:string)=>[1,3,5].map(at=>parseInt(hex.slice(at,at+2),16));
/** Everything that changes the picture itself; strength is only the layer's opacity. */
const drawnFrom=(settings:CanvasTextureSettings)=>JSON.stringify([settings.style,settings.scale,settings.seed,settings.patchy??50,settings.balance??0,settings.chroma??0,settings.light??TEXTURE_INKS.light,settings.dark??TEXTURE_INKS.dark,settings.creases??null]);
export function canvasTextureLayer(elements:DesignElement[],placement:CanvasTextureSettings['placement']){return elements.find(element=>element.canvasTexture?.placement===placement);}
export function putCanvasTexture(elements:DesignElement[],frame:{width:number;height:number;x?:number;y?:number},settings:CanvasTextureSettings|null,placement:CanvasTextureSettings['placement'],draft=false):DesignElement[]{
 const previous=canvasTextureLayer(elements,placement),others=elements.filter(element=>element.id!==previous?.id);
 if(!settings)return others;
 if(!CANVAS_TEXTURES.some(row=>row.id===settings.style)||![settings.amount,settings.scale,settings.seed].every(Number.isFinite)||settings.amount<0||settings.amount>100||settings.scale<.5||settings.scale>8||!Number.isInteger(settings.seed)||settings.seed<0||settings.seed>999999||!Number.isFinite(frame.width)||!Number.isFinite(frame.height)||frame.width<1||frame.height<1)throw Error('Choose valid texture controls.');
 for(const [key,[low,high]] of Object.entries(TEXTURE_EXTRAS)){const value=settings[key as keyof typeof TEXTURE_EXTRAS];if(value!==undefined&&(!Number.isFinite(value)||value<low||value>high))throw Error(`Texture ${key} must be from ${low} to ${high}.`);}
 for(const colour of [settings.light,settings.dark])if(colour!==undefined&&!/^#[\da-f]{6}$/i.test(colour))throw Error('Texture colours are written like #1A2B3C.');
 if(settings.creases)settings={...settings,creases:checkCreases(settings.creases)};
 const unchanged=previous?.canvasTexture&&drawnFrom(previous.canvasTexture)===drawnFrom(settings)&&previous.width===frame.width&&previous.height===frame.height;
 let content=unchanged?previous.content:'';
 if(!content){const ratio=(draft?480:1200)/Math.max(frame.width,frame.height),w=Math.max(1,Math.round(frame.width*ratio)),h=Math.max(1,Math.round(frame.height*ratio)),canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const context=canvas.getContext('2d')!;context.putImageData(new ImageData(canvasTexturePixels(w,h,settings),w,h),0,0);content=writePicture(canvas,false);}
 // Textures saved before transparency was used keep their own blend until they are redrawn.
 const {artworkBlendMode:blend,...kept}=previous??{};
 const next:DesignElement={...kept,id:previous?.id??crypto.randomUUID(),type:'image',content,x:(frame.x??0)+frame.width/2,y:(frame.y??0)+frame.height/2,width:frame.width,height:frame.height,rotation:0,opacity:settings.amount,...(unchanged&&blend?{artworkBlendMode:blend}:{}),locked:true,layerOrderExplicit:true,canvasTexture:{...settings,placement},layerName:`Canvas ${placement==='above'?'overlay':'texture'} · ${CANVAS_TEXTURES.find(row=>row.id===settings.style)!.label}`};
 return canvasOrder(placement==='behind'?[next,...others]:[...others,next]);
}
/** A resized canvas redraws its background to the new shape instead of stretching it. */
export function resizeCanvasTextures(elements:DesignElement[],width:number,height:number){
 if(elements.every(element=>!(element.canvasTexture||element.canvasBackdrop)||element.width===width&&element.height===height&&element.x===width/2&&element.y===height/2))return elements;
 let next=elements.map(element=>element.canvasTexture?{...element,x:width/2,y:height/2,width,height}:element);
 const background=backdropLayer(next);
 if(background?.canvasBackdrop)try{next=putBackdrop(next,{width,height},background.canvasBackdrop);}catch{next=next.map(element=>element===background?{...element,x:width/2,y:height/2,width,height}:element);}
 return next;
}
