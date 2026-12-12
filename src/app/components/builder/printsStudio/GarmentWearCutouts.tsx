import {useLayoutEffect} from 'react';
import type {DesignElement} from '../PrintStudioEditor';

/** Use the very same editable tear contours to remove front fabric and overprinted ink.
 * Registration is measured in the garment camera, so zoom/pan cannot detach a hole. */
export function GarmentWearCutouts({host,elements,side,enabled}:{host:HTMLElement|null;elements:DesignElement[];side:string;enabled:boolean}){
 useLayoutEffect(()=>{
  const root=host?.closest('[data-design-canvas]');
  if(!root||!enabled)return;
  let camera:HTMLElement|null=null,previous='',previousSize='',frame=0,stopped=false;
  let probe:SVGSVGElement|null=null;
  const release=()=>{if(camera){camera.style.maskImage=previous;camera.style.maskSize=previousSize;delete camera.dataset.garmentWearCutouts;}probe?.remove();probe=null;camera=null;};
  const update=()=>{
   frame=0;if(stopped)return;
   const next=root.querySelector<HTMLElement>('[data-print-garment-preview] [data-garment-camera]');
   if(next!==camera){release();camera=next;if(camera){previous=camera.style.maskImage;previousSize=camera.style.maskSize;}}
   if(!camera)return;
   if(!probe){probe=document.createElementNS('http://www.w3.org/2000/svg','svg');probe.setAttribute('viewBox','0 0 2048 2048');probe.setAttribute('preserveAspectRatio','none');probe.setAttribute('data-wear-mask-probe','');probe.setAttribute('aria-hidden','true');probe.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;visibility:hidden';camera.appendChild(probe);}
   const inverse=probe.getScreenCTM()?.inverse();if(!inverse)return;
   const paths=[...camera.querySelectorAll<SVGPathElement>('[data-wear-graphic="holes"] [data-wear-detail="opening"],[data-wear-graphic="rips"] [data-wear-detail="opening"]')].flatMap(path=>{
    const matrix=path.getScreenCTM();if(!matrix)return [];
    const m=inverse.multiply(matrix);let opacity=1;
    for(let node:Element|null=path;node&&node!==camera;node=node.parentElement){const style=getComputedStyle(node);if(style.display==='none'||style.visibility==='hidden')return [];opacity*=Number(style.opacity)||0;}
    const d=(path.getAttribute('d')??'').replace(/[^MLCQSAHVZTmlcqsahvzt\d.,+\-eE\s]/g,'');
    return [`<path d="${d}" transform="matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})" fill="black" opacity="${opacity}"/>`];
   });
   if(!paths.length){if(camera.style.maskImage!==previous)camera.style.maskImage=previous;delete camera.dataset.garmentWearCutouts;return;}
   const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"><defs><mask id="wear" maskUnits="userSpaceOnUse" x="0" y="0" width="2048" height="2048"><rect width="2048" height="2048" fill="white"/>${paths.join('')}</mask></defs><rect width="2048" height="2048" fill="white" mask="url(#wear)"/></svg>`;
   const image=`url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
   if(camera.style.maskImage!==image)camera.style.maskImage=image;
   // Avoid re-notifying fabric colour observers for an unchanged mask each frame.
   if(camera.style.maskSize!=='100% 100%')camera.style.maskSize='100% 100%';
   if(camera.dataset.garmentWearCutouts!==String(paths.length))camera.dataset.garmentWearCutouts=String(paths.length);
  };
  const schedule=()=>{if(!frame&&!stopped)frame=requestAnimationFrame(update);};
  const observer=new MutationObserver(records=>{if(records.some(record=>record.target!==camera&&!(record.target instanceof Element&&record.target.closest('[data-wear-mask-probe]'))))schedule();});
  observer.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:['d','transform','style','opacity','width','height']});
  const resize=new ResizeObserver(schedule);resize.observe(root);schedule();
  return()=>{stopped=true;observer.disconnect();resize.disconnect();if(frame)cancelAnimationFrame(frame);release();};
 },[host,elements,side,enabled]);
 return null;
}
