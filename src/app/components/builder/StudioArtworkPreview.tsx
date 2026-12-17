import {useImportFlow} from './garmentImport/GarmentImportStudio';
import {designPrintArtwork} from './garmentImport/designUpload';
import type { ReactNode } from 'react';
import { PrintsDesignPreview, type DesignElement } from './PrintStudioEditor';

/** Uses the same renderer as the editor, retaining effects, paths and groups. */
export function StudioArtworkPreview({elements,view='front',garment,interactive=false,onArtworkSelect}:{elements:DesignElement[];view?:'front'|'back';garment:ReactNode;interactive?:boolean;onArtworkSelect?:(id:string)=>void}) {
  const importing=useImportFlow();const pending=importing?.enabled&&importing.mode==='design'&&importing.value&&!importing.value.accepted?importing.prints.filter(p=>p.keep&&p.view===view).map(p=>designPrintArtwork(importing.value!,p,'To confirm')).filter((p):p is DesignElement=>Boolean(p)):[];const visible=[...elements,...pending];
  if (!visible.length) return <>{garment}</>;
  return <PrintsDesignPreview onArtworkSelect={onArtworkSelect} garmentInteractive={interactive} elements={visible} garmentSide={view} garmentPreview={garment} canvasSize={{width:800,height:700}} editable={false} canvasToolbar={false} className="h-full w-full min-h-0"/>;
}
