import {cloneElement,useLayoutEffect,useState,type ReactElement,type CSSProperties} from 'react';
import {createPortal} from 'react-dom';

type Registration={canvas:HTMLElement;side:number;left:number;top:number;width:number;height:number};
/** Paint inside the garment camera itself: CSS animates garment and artwork in the same frame. */
export function GarmentArtworkCameraLayer({zone,enabled,insets,interactive=false,children}:{interactive?:boolean;zone:HTMLDivElement|null;enabled:boolean;insets:{left:number;right:number;top:number;bottom:number};children:ReactElement<{style?:CSSProperties}>}){
 const [registration,setRegistration]=useState<Registration|null>(null);
 const root=zone?.closest<HTMLElement>('[data-design-canvas]')??null;
 useLayoutEffect(()=>{
  if(!enabled||!root){setRegistration(null);return;}
  const update=()=>{
   const canvas=root.querySelector<HTMLElement>('[data-print-garment-preview] [data-garment-camera]'),parent=canvas?.parentElement;
   if(!canvas||!parent){setRegistration(null);return;}
   const r=root.getBoundingClientRect(),p=parent.getBoundingClientRect(),unit=r.width/root.clientWidth,side=Math.min(parent.clientWidth,parent.clientHeight);
   if(!unit||!side)return;
   // The garment may be drawn scaled about its centre (thumbnails use 92%). The layer lives inside that
   // scaled box, so measure the box's untransformed position; otherwise the scale is counted twice and
   // artwork drifts up and left. With no transform this is exactly the measured position.
   const px=p.left+(p.width-parent.offsetWidth*unit)/2,py=p.top+(p.height-parent.offsetHeight*unit)/2;
   const left=(px-r.left)/unit+(parent.clientWidth-side)/2,top=(py-r.top)/unit+(parent.clientHeight-side)/2;
   const next={canvas,side,left:root.clientWidth*insets.left/100-left,top:root.clientHeight*insets.top/100-top,width:root.clientWidth*(1-(insets.left+insets.right)/100),height:root.clientHeight*(1-(insets.top+insets.bottom)/100)};
   setRegistration(previous=>previous&&Object.keys(next).every(key=>next[key as keyof Registration]===previous[key as keyof Registration])?previous:next);
  };
  const resize=new ResizeObserver(update);resize.observe(root);const preview=root.querySelector<HTMLElement>('[data-print-garment-preview]');if(preview)resize.observe(preview);
  // Only a change around the camera can move it. What is redrawn inside it (a sliding zip, stitching) never does,
  // and measuring for each of those forced a layout on every pointer move.
  const observer=new MutationObserver(records=>{if(records.some(record=>record.type==='childList'&&(record.target as Element).closest('[data-print-garment-preview]')&&!((record.target as Element).closest('[data-garment-camera]'))))update();});
  observer.observe(root,{subtree:true,childList:true});update();
  return()=>{resize.disconnect();observer.disconnect();};
 },[root,enabled,insets.left,insets.right,insets.top,insets.bottom]);
 if(!enabled||!registration||!registration.canvas.isConnected)return children;
 const {canvas,side,left,top,width,height}=registration;
 return createPortal(<div data-artwork-camera-layer style={{position:'absolute',inset:0,width:side,height:side,pointerEvents:'none'}}>{cloneElement(children,{style:{...children.props.style,zIndex:'auto',transform:undefined,left,top,right:'auto',bottom:'auto',width,height,pointerEvents:interactive?'auto':'none'}})}</div>,canvas);
}
