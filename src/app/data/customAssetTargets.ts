import {renderFabricSvg} from '../lib/tshirtSvgUtils';
import {shoulderFabricGeometry,shoulderGeometryPath} from './tshirtShoulderGeometry';
export type CustomRegistrationSources={body:string;neck?:string;hood?:string;inner?:string;left?:string;right?:string;leftCuff?:string;rightCuff?:string;key:string};
export const customAssetFamilies=['tshirt','tshirtTest','hoodie','trousers','tanktop'] as const;
export function supportsCustomCategory(family:string,category:string){
 return customAssetFamilies.includes(family as typeof customAssetFamilies[number])&&(category==='pocket'||category==='collar'&&family!=='trousers'||category==='sleeve'&&['tshirt','tshirtTest','hoodie'].includes(family)||category==='hood'&&family==='hoodie');
}
/** The boundary the live outline is drawn from. A rendered layer can include fabric hidden under the neck or shoulder cut. */
function outlinedBody(svg:string){
 const geometry=shoulderFabricGeometry(svg);
 return geometry.length?`<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048" viewBox="0 0 2048 2048"><g fill="#000000"><path fill-rule="evenodd" d="${shoulderGeometryPath(geometry)}"/></g></svg>`:svg;
}
async function alphaMask(svg:string,extra?:string,side?:'left'|'right'){
 const canvas=document.createElement('canvas');canvas.width=2048;canvas.height=2048;const context=canvas.getContext('2d')!;
 // A sleeve's cuff is part of what an uploaded sleeve replaces.
 for(const part of [svg,extra].filter(Boolean) as string[]){const image=new Image();image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(renderFabricSvg(part,'#000000'));await image.decode();context.drawImage(image,0,0,2048,2048);}
 const pixels=context.getImageData(0,0,2048,2048);let count=0;
 for(let i=0;i<pixels.data.length;i+=4){const alpha=pixels.data[i+3]>127&&(pixels.data[i]+pixels.data[i+1]+pixels.data[i+2])<750?255:0;pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=0;pixels.data[i+3]=alpha;if(alpha)count++;}
 if(count<32)throw new Error('The selected garment part has no usable attachment boundary. Choose a visible part first.');
 // A garment may store its right sleeve as a mirrored copy of the left (the hoodie): put it back on its own side.
 if(side){let sum=0;for(let i=3;i<pixels.data.length;i+=4)if(pixels.data[i])sum+=((i-3)/4)%2048;const centre=sum/Math.max(count,1);
  if(side==='left'?centre>1024:centre<1024){const flipped=context.createImageData(2048,2048);for(let y=0;y<2048;y++)for(let x=0;x<2048;x++){const from=(y*2048+x)*4,to=(y*2048+2047-x)*4;for(let k=0;k<4;k++)flipped.data[to+k]=pixels.data[from+k];}context.putImageData(flipped,0,0);return canvas.toDataURL('image/png').split(',')[1];}}
 context.putImageData(pixels,0,0);return canvas.toDataURL('image/png').split(',')[1];
}
export async function customTargetMasks(source:CustomRegistrationSources){
 const result:Record<string,string>={};for(const key of ['body','neck','inner','left','right','hood'] as const){if(source[key])result[key]=await alphaMask(key==='body'?outlinedBody(source[key]!):source[key]!,key==='left'?source.leftCuff:key==='right'?source.rightCuff:undefined,key==='left'||key==='right'?key:undefined);}return result;
}
