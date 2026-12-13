import type {DesignElement} from '../../components/builder/PrintStudioEditor';

/** Use the manual editor's real fabric alpha, not the sleeve bounding rectangle.
 * Move only the object: never stretch glyphs or replace an intentional edge crop. */
export async function fitPartEdgeCrop(element:DesignElement,cropPercent:number,signal:AbortSignal){
 if(!Number.isFinite(cropPercent)||cropPercent<0||cropPercent>25)throw Error('Edge crop must be 0–25%.');
 let root:HTMLElement|undefined;
 for(let i=0;i<60;i++){
  if(signal.aborted)throw new DOMException('Stopped','AbortError');
  root=[...document.querySelectorAll<HTMLElement>('[data-print-id]')].find(el=>el.dataset.printId===element.id&&el.dataset.patternPartMask);
  if(root)break;await new Promise(resolve=>setTimeout(resolve,50));
 }
 if(!root)throw Error('The real garment-part mask is not ready. View the artwork before fitting an edge crop.');
 const encoded=root.dataset.patternPartMask!;const dataUrl=encoded.replace(/^url\(["']?/,'').replace(/["']?\)$/,'');
 const doc=new DOMParser().parseFromString(decodeURIComponent(dataUrl.slice(dataUrl.indexOf(',')+1)),'image/svg+xml');
 const source=doc.querySelector('image');const url=source?.getAttribute('href');if(!source||!url?.startsWith('data:image/'))throw Error('The part mask is unavailable.');
 const image=new Image();image.src=url;await image.decode();
 const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;const ctx=canvas.getContext('2d',{willReadFrequently:true})!;ctx.drawImage(image,0,0);
 const alpha=ctx.getImageData(0,0,canvas.width,canvas.height).data;
 const ox=Number(source.getAttribute('x')??0),oy=Number(source.getAttribute('y')??0),mw=Number(source.getAttribute('width')),mh=Number(source.getAttribute('height'));
 const x=parseFloat(root.style.left),y=parseFloat(root.style.top),w=parseFloat(root.style.width),h=parseFloat(root.style.height)||element.height,angle=element.rotation*Math.PI/180;
 const cos=Math.cos(angle),sin=Math.sin(angle);
 const coverage=(dx:number)=>{let inside=0,total=0;for(let i=0;i<49;i++)for(let j=0;j<11;j++){
  const u=(i/48-.5)*w,v=(j/10-.5)*h,px=Math.floor((x+dx+u*cos-v*sin-ox)/mw*canvas.width),py=Math.floor((y+u*sin+v*cos-oy)/mh*canvas.height);
  if(px>=0&&py>=0&&px<canvas.width&&py<canvas.height&&alpha[(py*canvas.width+px)*4+3]>64)inside++;total++;
 }return inside/total;};
 const target=1-cropPercent/100,step=Math.max(.5,h/12),candidates=[];
 for(let dx=-w*.8;dx<=w*.8;dx+=step)candidates.push({dx,coverage:coverage(dx)});
 const valid=candidates.filter(c=>c.coverage>=target);
 if(!valid.length)throw Error('This lettering run cannot fit that sleeve with the requested edge crop. Shorten it or move it below the curved shoulder.');
 const near=valid.filter(c=>c.coverage<=target+.02),edge=element.garmentClipPart??'';
 const choices=near.length?near:valid;
 choices.sort((a,b)=>/Right$/.test(edge)?b.dx-a.dx:/Left$/.test(edge)?a.dx-b.dx:Math.abs(a.coverage-target)-Math.abs(b.coverage-target)||Math.abs(a.dx)-Math.abs(b.dx));
 const best=choices[0];return {element:{...element,x:element.x+best.dx},coverage:best.coverage};
}
