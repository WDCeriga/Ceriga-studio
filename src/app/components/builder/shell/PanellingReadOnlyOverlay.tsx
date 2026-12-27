import {SeamFinish} from '../../../features/panelling/SeamFinish';
import {useId} from 'react';
import {seamSurfaceClip} from '../../../features/panelling/seamSurfaceClip';
import {linkedMirrorSeams} from '../../../features/panelling/panellingMirroring';
import type {BoundaryLoop,PanellingSeam,PanelRegion} from '../../../features/panelling/panellingTypes';

/** Finished construction stays visible independently of any page's editing controls. */
export function PanellingReadOnlyOverlay({seams,mirror,colour='#141414',boundaries=[]}:{seams:PanellingSeam[];panels?:PanelRegion[];mirror:boolean;colour?:string;boundaries?:BoundaryLoop[]}){
 const clipId='saved-seams-'+useId().replace(/:/g,'');
 const visibleSeams=linkedMirrorSeams(seams,1024,mirror);
 return <svg data-panel-drawing="" viewBox="0 0 2048 2048" className="absolute inset-0 h-full w-full pointer-events-none" style={{zIndex:90}} aria-label="Saved garment seams">
  <defs>{visibleSeams.map((seam,index)=><clipPath key={seam.id} id={clipId+'-'+index}><path d={seamSurfaceClip(seam,boundaries)} fillRule="nonzero" clipRule="nonzero"/></clipPath>)}</defs>
  {visibleSeams.map((seam,index)=><g key={seam.id} clipPath={boundaries.length?`url(#${clipId}-${index})`:undefined}><SeamFinish seam={seam} colour={colour}/></g>)}
 </svg>;
}
