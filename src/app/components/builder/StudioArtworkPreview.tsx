import {useImportFlow} from './garmentImport/GarmentImportStudio';
import type { ReactNode } from 'react';
import { PrintsDesignPreview, type DesignElement } from './PrintStudioEditor';

/** Uses the same renderer as the editor, retaining effects, paths and groups. */
export function StudioArtworkPreview({elements,view='front',garment,interactive=false,onArtworkSelect,printFade=0}:{/** Prints washed with the garment let the faded cloth show through. */printFade?:number;elements:DesignElement[];view?:'front'|'back';garment:ReactNode;interactive?:boolean;onArtworkSelect?:(id:string)=>void}) {
  const importing=useImportFlow();const pending=importing?.enabled&&importing.mode==='design'&&importing.value&&!importing.value.accepted?importing.shapes.filter(shape=>(shape.side??'front')===view):[];const visible=[...(printFade>0?elements.map(element=>({...element,opacity:Math.round((element.opacity??100)*(1-printFade/100*.6))})):elements),...pending];
  if (!visible.length) return <>{garment}</>;
  return <PrintsDesignPreview onArtworkSelect={onArtworkSelect} garmentInteractive={interactive} elements={visible} garmentSide={view} garmentPreview={garment} canvasSize={{width:800,height:700}} editable={false} canvasToolbar={false} className="h-full w-full min-h-0"/>;
}
