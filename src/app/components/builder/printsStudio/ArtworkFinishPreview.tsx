import {artworkEffectPadding} from '../../../lib/textEffectRendering';
import {createContext,useContext,useId,type ReactNode} from 'react';
import {finishMaterial,wearsMaterial} from '../../../lib/finishMaterial';
import {FinishMaterialContext} from './FinishMaterialContext';
import type {DesignElement} from '../PrintStudioEditor';
import type {ArtworkFinish} from '../../../lib/artworkGeometry';
import {effectiveArtworkFinish} from '../../../lib/artworkFinishes';

/** A deterministic, alpha-clipped material overlay; never textures the image's transparent canvas. */
export function finishTextureSvg(element:DesignElement,finish:ArtworkFinish,bleed=0){
 const w=Math.max(.1,element.width)+bleed*2,h=Math.max(.1,element.height)+bleed*2,units=element.artworkUnitsPerCm??element.textUnitsPerCm??10;
 const p=Math.max(.8,units*.09)*(finish.textureScale??1),a=Math.max(0,Math.min(1,(finish.strength??75)/100)),type=finish.type,style=finish.style??'Satin',angle=finish.stitchAngle??35;
 let tile='',size=p*2,rotation=0,body='';
 const line=(d:string,stroke:string,width:number,extra='')=>`<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" ${extra}/>`;
 if(type==='Embroidery'||type==='Woven patch'||type==='Appliqué'){rotation=angle;
  if(style==='Running stitch'){size=p*5;tile=line(`M0 ${p}H${p*3}`,'#ffffffdd',p*.65)+line(`M0 ${p*1.6}H${p*3}`,'#00000077',p*.2);rotation=angle;}
  else if(style==='Chenille'){size=p*4;tile=`<circle cx="${p}" cy="${p}" r="${p*.8}" fill="none" stroke="white" stroke-opacity=".5" stroke-width="${p*.55}"/><circle cx="${p*3}" cy="${p*3}" r="${p*.8}" fill="none" stroke="black" stroke-opacity=".32" stroke-width="${p*.4}"/>`;}
  else if(style==='Chain stitch'){size=p*3;tile=`<ellipse cx="${size/2}" cy="${size/2}" rx="${p*.7}" ry="${p*1.3}" fill="none" stroke="white" stroke-opacity=".65" stroke-width="${p*.32}"/>`+line(`M${p*.65} 0V${size}`,'#00000055',p*.22);rotation=angle;}
  else if(style==='Cross stitch'){tile=line(`M0 0L${size} ${size}M0 ${size}L${size} 0`,'#ffffffaa',p*.45)+line(`M0 .3L${size} ${size+.3}`,'#00000077',p*.2);}
  else if(style==='Tatami fill'||type==='Woven patch'||type==='Appliqué'){size=p*4;tile=line(`M0 ${p}H${size}M0 ${p*3}H${size}`,'#ffffff99',p*.35)+line(`M0 ${p*1.4}H${size}M0 ${p*3.4}H${size}`,'#00000077',p*.25)+line(`M${p} 0V${p*2}M${p*3} ${p*2}V${size}`,'#00000066',p*.3);rotation=angle;}
  else{tile=line(`M0 0V${size}`,'#ffffffb0',p*.6)+line(`M${p*.7} 0V${size}`,'#00000080',p*.3);rotation=angle;}
 }else if(type==='Puff'&&style==='Suede puff'){size=p*2;tile=`<circle cx="${p*.5}" cy="${p*.7}" r="${p*.3}" fill="#ffffff88"/><circle cx="${p*1.5}" cy="${p*1.7}" r="${p*.25}" fill="#00000066"/>`;
 }else if(type==='Screen ink'&&style==='Halftone'){size=p*3;tile=`<circle cx="${size/2}" cy="${size/2}" r="${p*.9}" fill="#00000077"/>`;
 }else if(type==='Foil'){
  body=`<defs><linearGradient id="metal" x2=".8" y2="1"><stop stop-color="#050505"/><stop offset=".22" stop-color="#ffffff"/><stop offset=".35" stop-color="#343434"/><stop offset=".48" stop-color="#fafafa"/><stop offset=".57" stop-color="#686868"/><stop offset=".8" stop-color="#eeeeee"/><stop offset="1" stop-color="#181818"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#metal)" opacity="${a*.8}"/>`;
  if(style==='Holographic')body+=`<defs><linearGradient id="holo"><stop stop-color="#5fd9ed"/><stop offset=".25" stop-color="#c89ae9"/><stop offset=".5" stop-color="#f0d384"/><stop offset=".75" stop-color="#8ce9c0"/><stop offset="1" stop-color="#dd8ace"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#holo)" opacity="${a*.55}"/>`;
  if(style==='Brushed'){tile=line(`M0 0H${size}`,'#ffffff88',p*.15);}
 }else if(type==='Reflective'||type==='Vinyl'||type==='DTF'||type==='Silicone'||type==='Rubber patch'){
  body=`<defs><linearGradient id="sheen" x1="0" y1="0" x2="1" y2="1"><stop stop-color="white" stop-opacity=".05"/><stop offset=".38" stop-color="white" stop-opacity="${style==='Matte'?.06:type==='Reflective'?.9:style==='Gloss'?.55:type==='DTF'?.2:type==='Vinyl'?.3:.24}"/><stop offset=".52" stop-color="white" stop-opacity=".04"/><stop offset="1" stop-color="black" stop-opacity=".15"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#sheen)" opacity="${a}"/>`;
  if(type==='Reflective'&&style==='Prismatic'){size=p*5;tile=line(`M0 0L${size} ${size}M0 ${size}L${size} 0`,'#ffffffaa',p*.45);}
 }else if(type==='Glitter'){
  size=Math.max(.5,(finish.particleMm??.1)*units/10*16)*(finish.textureScale??1);tile=`<rect width="100%" height="100%" fill="#00000022"/><circle cx="${size*.2}" cy="${size*.3}" r="${size*.12}" fill="white"/><path d="M${size*.7} ${size*.5}v${size*.4}m${-size*.2} ${-size*.2}h${size*.4}" stroke="#ffffffaa" stroke-width="${size*.06}"/>`;
 }else if(type==='Flock'){
  size=p*3;tile=line(`M${p*.3} 0L${p} ${p*1.2}M${p*2} ${p}L${p*1.6} ${p*2.7}`,'#ffffff88',p*.45)+line(`M${p} ${p*2}L${p*1.3} ${size}M${p*2.8} 0L${p*2} ${p}`,'#00000088',p*.3);
 }else{
  const soft=['DTG','Water-based','Discharge','Sublimation'].includes(type),opacity=type==='Sublimation'?.2:type==='DTG'?.3:type==='Discharge'?.6:style==='Soft-hand'?.45:soft?.45:.2;
  if(type==='Discharge')body=`<defs><radialGradient id="dye"><stop stop-color="white" stop-opacity=".28"/><stop offset="1" stop-color="black" stop-opacity=".08"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#dye)" opacity="${a}"/>`;
  tile=line(`M0 ${p}H${size}M${p} 0V${size}`,`rgba(0,0,0,${opacity})`,p*.25)+`<circle cx="${p*.4}" cy="${p*.4}" r="${p*.18}" fill="white" opacity="${opacity}"/>`;
 }
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}${tile?`<defs><pattern id="thread" width="${size}" height="${size}" patternUnits="userSpaceOnUse" patternTransform="rotate(${rotation})">${tile}</pattern></defs><rect width="100%" height="100%" fill="url(#thread)" opacity="${a}"/>`:''}</svg>`;
 return 'data:image/svg+xml,'+encodeURIComponent(svg);
}
/** bleed: room (px) around the artwork's box that the finish also covers, e.g. a warp bent past its edges. */
export function ArtworkFinishFilter({element,id,bleed=0}:{element:DesignElement;id:string;bleed?:number}){
 const finish=effectiveArtworkFinish(element);if(!finish)return null;
 const units=element.artworkUnitsPerCm??element.textUnitsPerCm??10,type=finish.type,style=finish.style,thread=type==='Embroidery',running=thread&&finish.style==='Running stitch',raised=thread||['Puff','Flock','High density','Silicone','Rubber patch','Woven patch','Appliqué'].includes(type);
 const height=Math.min(6,Math.max(.15,finish.heightMm??(thread&&finish.style==='3D puff'?2:thread?.6:.8)))*units/10;
 const region=bleed>0?{filterUnits:'userSpaceOnUse' as const,x:-bleed,y:-bleed,width:Math.max(.1,element.width)+bleed*2,height:Math.max(.1,element.height)+bleed*2}:{x:'-20%',y:'-20%',width:'140%',height:'140%'};
 return <filter id={id} {...region} colorInterpolationFilters="sRGB">
  {finish.colour?<><feFlood floodColor={finish.colour} result="colour"/><feComposite in="colour" in2="SourceAlpha" operator="in" result="ink"/></>:<feColorMatrix in="SourceGraphic" type="matrix" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 1 0" result="ink"/>}
  {running&&<><feMorphology in="SourceAlpha" operator="erode" radius={Math.max(.7,units*.12)} result="inner"/><feComposite in="SourceAlpha" in2="inner" operator="out" result="stitch-edge"/><feComposite in="ink" in2="stitch-edge" operator="in" result="ink"/></>}
  <feImage href={finishTextureSvg(element,finish,bleed)} {...(bleed>0?{x:-bleed,y:-bleed,width:region.width,height:region.height}:{x:'0',y:'0',width:'100%',height:'100%'})} preserveAspectRatio="none" result="texture"/>
  <feComposite in="texture" in2={running?'stitch-edge':'SourceAlpha'} operator="in" result="cut-texture"/>
  {running?<feComposite in="ink" in2="cut-texture" operator="in" result="textured"/>:<feBlend in="ink" in2="cut-texture" mode="soft-light" result="textured"/>}
  {['Woven patch','Appliqué'].includes(type)&&<><feMorphology in="SourceAlpha" operator="erode" radius={units*(finish.edge==='Laser cut'?.04:finish.edge==='Turned edge'?.1:.2)} result="patch-inner"/><feComposite in="SourceAlpha" in2="patch-inner" operator="out" result="patch-edge"/><feFlood floodColor="#ffffff" floodOpacity=".45" result="edge-colour"/><feComposite in="edge-colour" in2="patch-edge" operator="in" result="edge-thread"/><feBlend in="textured" in2="edge-thread" mode="soft-light" result="textured"/></>}
  {raised&&<><feGaussianBlur in={running?'stitch-edge':'SourceAlpha'} stdDeviation={Math.max(.08,height*(['High density','Silicone','Rubber patch'].includes(type)?.12:.45))} result="height"/><feSpecularLighting in="height" surfaceScale={height*3} specularConstant={style==='Matte'||style==='Suede puff'?.12:type==='Flock'?(finish.material==='Rayon'?.24:finish.material==='Polyester'?.35:.12):thread?finish.thread==='Metallic'?.8:finish.thread==='Rayon'?.6:finish.thread==='Cotton'?.2:.4:.45} specularExponent={type==='Puff'?8:18} lightingColor="#ffffff" result="shine"><feDistantLight azimuth="225" elevation="48"/></feSpecularLighting><feComposite in="shine" in2={running?'stitch-edge':'SourceAlpha'} operator="in" result="cut-shine"/><feOffset in={running?'stitch-edge':'SourceAlpha'} dx={height*.3} dy={height*.65} result="offset"/><feFlood floodColor="#111111" floodOpacity=".38" result="shadow-colour"/><feComposite in="shadow-colour" in2="offset" operator="in" result="shadow"/><feBlend in="textured" in2="cut-shine" mode="screen" result="relief"/><feMerge><feMergeNode in="shadow"/><feMergeNode in="relief"/></feMerge></>}
 </filter>;
}
/** Artwork on its own canvas has no fabric under it, so the print method every new object starts with draws nothing there. */
export const StandaloneCanvasContext=createContext(false);
export function previewFinish(element:DesignElement,standalone:boolean){
 if(element.canvasBackdrop||element.canvasTexture||standalone&&!element.artworkFinish&&element.printMethod==='DTG')return undefined;
 return effectiveArtworkFinish(element);
}
export function ArtworkFinishPreview({element,children}:{element:DesignElement;children:ReactNode}){
 const id='finish-'+useId().replace(/[^a-z0-9]/gi,''),finish=previewFinish(element,useContext(StandaloneCanvasContext));
 if(!finish)return <>{children}</>;
 // Stitches, puff and foil are drawn as a real material by the artwork itself; one it already wears is kept as it is.
 const material=finishMaterial(element)??null;
 if(material||wearsMaterial(element))return <FinishMaterialContext.Provider value={material}><div className="h-full w-full" data-finish-preview={finish.type}>{children}</div></FinishMaterialContext.Provider>;
 // A warp may bend past the box (up to half its size), so the finish covers that room too.
 const warpBleed=element.warp?Math.max(element.width,element.height)*.5+artworkEffectPadding(element):0;
 return <><svg width="0" height="0" aria-hidden="true" style={{position:'absolute'}}><defs><ArtworkFinishFilter element={element} id={id} bleed={warpBleed}/></defs></svg><div className="h-full w-full" data-finish-preview={finish.type} style={{filter:`url(#${id})`}}>{children}</div></>;
}
