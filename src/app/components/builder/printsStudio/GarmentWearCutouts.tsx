import {useLayoutEffect} from 'react';
import type {DesignElement} from '../PrintStudioEditor';

/** Use the very same editable tear contours to remove front fabric and overprinted ink.
 * Registration is measured in the garment camera, so zoom/pan cannot detach a hole. */
/** Fallback when a garment has no inside-neck fabric: its inside colour. */
function insideColour(color:string|null){
 const hex=color?.match(/^#([a-f\d]{6}|[a-f\d]{3})$/i)?.[1];
 const full=hex?(hex.length===3?hex.split('').map(c=>c+c).join(''):hex):null;
 const rgb=full?[0,2,4].map(i=>parseInt(full.slice(i,i+2),16)):color?.match(/[\d.]+/g)?.slice(0,3).map(Number);
 if(!rgb||rgb.length!==3||!rgb.every(Number.isFinite))return '#2b2b2b';
 return `rgb(${rgb.map(c=>Math.round(c)).join(',')})`;
}
export function GarmentWearCutouts({host,side,enabled}:{host:HTMLElement|null;elements:DesignElement[];side:string;enabled:boolean}){
 useLayoutEffect(()=>{
  const root=host?.closest('[data-design-canvas]');
  if(!root||!enabled)return;
  let camera:HTMLElement|null=null,previous='',previousSize='',frame=0,stopped=false;
  let probe:SVGSVGElement|null=null;
  // The mask removes everything inside the camera, its own inside colour included, so the holes are backed by a copy
  // of the camera's frame placed just behind it, holding only the hole shapes in the garment's inside colour.
  let backing:HTMLDivElement|null=null;
  // The browser reformats styles and markup when read back, so compare against what was last written instead.
  let lastFrame='',lastMarkup='',lastImage='';
  const release=()=>{if(camera){camera.style.maskImage=previous;camera.style.maskSize=previousSize;delete camera.dataset.garmentWearCutouts;}probe?.remove();probe=null;backing?.remove();backing=null;camera=null;lastFrame='';lastMarkup='';lastImage='';};
  const showBacking=(shapes:string)=>{
   if(!camera?.parentElement)return;
   if(!shapes){backing?.remove();backing=null;lastFrame='';lastMarkup='';return;}
   if(!backing){lastFrame='';lastMarkup='';backing=document.createElement('div');backing.setAttribute('data-wear-backing','');backing.setAttribute('aria-hidden','true');}
   if(backing.parentElement!==camera.parentElement||backing.nextSibling!==camera)camera.parentElement.insertBefore(backing,camera);
   // Placed over the camera's on-screen box (zoom included), in the parent's own unscaled units.
   const parent=camera.parentElement,box=camera.getBoundingClientRect(),outer=parent.getBoundingClientRect();
   const sx=outer.width/Math.max(1,parent.offsetWidth)||1,sy=outer.height/Math.max(1,parent.offsetHeight)||1;
   const frame=`position:absolute;pointer-events:none;margin:0;left:${(box.left-outer.left)/sx}px;top:${(box.top-outer.top)/sy}px;width:${box.width/sx}px;height:${box.height/sy}px`;
   if(lastFrame!==frame){backing.style.cssText=frame;lastFrame=frame;}
   // Holes show the garment's inside exactly as the neck opening does: the inside-neck fabric, knit texture included.
   // Inline SVGs share one document, so its fabric pattern can be referenced directly.
   const neckFabric=camera.querySelector<SVGElement>('[data-layer-id="innerBackNeck"] [data-fabric-base]');
   const neckPaint=neckFabric?.getAttribute('fill')??'';
   const inside=/^url\(#[^)]+\)$/.test(neckPaint)||/^#[\da-f]{3,8}$/i.test(neckPaint)?neckPaint:insideColour(camera.getAttribute('data-garment-interior-color'));
   const markup=`<svg viewBox="0 0 2048 2048" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%"><g fill="${inside}">${shapes}</g></svg>`;
   if(lastMarkup!==markup){backing.innerHTML=markup;lastMarkup=markup;}
  };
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
   showBacking(paths.join('').replace(/ fill="black"/g,''));
   if(!paths.length){lastImage='';if(camera.style.maskImage!==previous)camera.style.maskImage=previous;delete camera.dataset.garmentWearCutouts;return;}
   const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048"><defs><mask id="wear" maskUnits="userSpaceOnUse" x="0" y="0" width="2048" height="2048"><rect width="2048" height="2048" fill="white"/>${paths.join('')}</mask></defs><rect width="2048" height="2048" fill="white" mask="url(#wear)"/></svg>`;
   const image=`url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
   if(lastImage!==image||!camera.style.maskImage||camera.style.maskImage==='none'){camera.style.maskImage=image;lastImage=image;}
   // Avoid re-notifying fabric colour observers for an unchanged mask each frame.
   if(camera.style.maskSize!=='100% 100%')camera.style.maskSize='100% 100%';
   if(camera.dataset.garmentWearCutouts!==String(paths.length))camera.dataset.garmentWearCutouts=String(paths.length);
  };
  const schedule=()=>{if(!frame&&!stopped)frame=requestAnimationFrame(update);};
  const observer=new MutationObserver(records=>{if(records.some(record=>record.target!==camera&&!(record.target instanceof Element&&record.target.closest('[data-wear-mask-probe],[data-wear-backing]'))&&!(record.type==='childList'&&[...record.addedNodes,...record.removedNodes].every(node=>node instanceof Element&&node.hasAttribute('data-wear-backing')))))schedule();});
  observer.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:['d','transform','style','opacity','width','height']});
  const resize=new ResizeObserver(schedule);resize.observe(root);schedule();
  // Camera moves are animated: re-place the hole backing once each one settles.
  root.addEventListener('transitionend',schedule);
  return()=>{stopped=true;root.removeEventListener('transitionend',schedule);observer.disconnect();resize.disconnect();if(frame)cancelAnimationFrame(frame);release();};
 // Edits reach it through the page watcher above; re-creating the mask on every design change made the browser
 // redraw the whole garment after each move or stroke.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[host,side,enabled]);
 return null;
}
