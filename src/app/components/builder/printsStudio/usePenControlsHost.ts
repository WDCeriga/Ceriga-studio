import {useLayoutEffect,useState} from 'react';
/** Editing controls belong to the inspector, never over the artwork. */
export function usePenControlsHost(selector='[data-pen-controls-host]'){
  const [host,setHost]=useState<HTMLElement|null>(null);
  useLayoutEffect(()=>{
    let frame=0;
    const find=()=>{frame=0;const nodes=Array.from(document.querySelectorAll<HTMLElement>(selector));const next=nodes.find(node=>Boolean(node.parentElement?.getClientRects().length))??null;setHost(previous=>previous===next?previous:next);};
    find();
    // Check at most once a frame: this watches the whole page, and each check forces layout.
    // What the garment redraws inside itself (a sliding zip) never adds a panel, so it is not worth that layout.
    const observer=new MutationObserver(records=>{if(!frame&&records.some(record=>!(record.target instanceof Element&&record.target.closest('[data-garment-camera]'))))frame=requestAnimationFrame(find)});observer.observe(document.body,{childList:true,subtree:true});return()=>{observer.disconnect();if(frame)cancelAnimationFrame(frame)};
  },[selector]);
  return host;
}
