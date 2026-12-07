import {canDetectArtworkRegions,insertArtworkRegionLayers} from '../../../lib/artworkFillRegions';
import {useState} from 'react';
import {simplifyArtwork,outlineArtworkStroke,offsetArtwork} from '../../../lib/artworkPathCommands';
import {flattenBoolean} from '../../../lib/booleanArtwork';
import {StudioNumber} from './StudioControls';
import {shapePaintPatch} from '../../../lib/penArtwork';
import {Copy,Shapes} from 'lucide-react';
import {useArtworkDocument} from '../printsStudio/ArtworkDocumentContext';
import {duplicateStudioArtwork} from '../../../lib/studioArtwork';
import {MaterialSelect} from './MaterialSelect';
import {restorePathSources} from '../../../lib/artworkPathOperations';
import type { DesignElement } from '../PrintStudioEditor';
import { shapeToEditablePath } from '../../../lib/shapeGeometry';
import { usePrintsStudio } from '../printsStudio/PrintsStudioContext';
import { StudioFold, StudioRange } from './StudioControls';
import { slantPatch } from '../../../lib/pointEditing';
import './artwork-path-tools.css';
import { friendlyError } from '../../../lib/friendlyError';
export function PathWorkflowControls({element,update}:{element:DesignElement;update:(patch:Partial<DesignElement>)=>void}) {
  const studio=usePrintsStudio(),document=useArtworkDocument(),[simplifyDetail,setSimplifyDetail]=useState(75),[offset,setOffset]=useState(1),[error,setError]=useState('');
  const apply=(operation:()=>DesignElement)=>{try{studio.setPathEditingId(null);update(operation());setError('');}catch(e){setError(friendlyError(e, 'Cannot edit this path.'));}};
  const sources=document?.elements.filter(e=>e.id!==element.id&&e.type==='shape'&&!e.hidden&&(e.side??'front')===(element.side??'front'))??[];
  const prepare=()=>{if(element.booleanOperation)update(flattenBoolean(element));else if(!element.shapePath)update({shapePath:shapeToEditablePath(element)});studio.setSelectionIds([]);studio.setCropEditingId(null);studio.setWarpEditingId(null);studio.setDistortEditingId(null);};
  const draw=(operation:'subtract'|'join'|'continue'|'split')=>{prepare();studio.setPenTargetId(element.id);studio.setPenOperation(operation);studio.setPathEditingId(null);studio.setTool('shapePolygon');};
  const fillRegions=()=>{
    if(!document)return;
    try {
      const result=insertArtworkRegionLayers(document.elements,[element]);
      document.onChange(result.elements,result.firstId);
      studio.setPathEditingId(null);
      studio.setSelectionIds([result.firstId]);
      document.onSelect(result.firstId);
      setError('');
    } catch(e) {setError(friendlyError(e, 'No closed areas were found to fill. Close any gaps in the drawing and try again.'));}
  };
  if(element.booleanOperation)return null;
  return <StudioFold title="Edit with pen" hint="Points, curves & cutouts" open={element.content==='custom-path'||Boolean(element.letteringSource)}>
    <div className="path-paint-choices" role="group" aria-label="Path paint"><button disabled={element.locked} aria-pressed={Boolean(element.shapeFilled)} onClick={()=>update(shapePaintPatch(element,'fill',!element.shapeFilled))}><span className="path-paint-swatch" data-paint={Boolean(element.shapeFilled)}/>{element.shapeFilled?'Remove fill':'Add fill'}</button><button disabled={element.locked} aria-pressed={(element.borderWidth??0)>0} onClick={()=>update(shapePaintPatch(element,'outline',!(element.borderWidth??0)))}><span className="path-paint-swatch" data-outline data-paint={(element.borderWidth??0)>0}/>{(element.borderWidth??0)>0?'Remove outline':'Add outline'}</button></div>
    {document&&canDetectArtworkRegions(element)&&<button type="button" className="studio-outline-action" onClick={fillRegions}>Make fillable regions</button>}
    {!element.shapeFilled&&!(element.borderWidth??0)&&<p className="path-workflow-help">Unpainted vector path. Choose fill or outline when you are ready. Editing guides are not part of the artwork.</p>}
    <StudioRange label="Slant" unit="°" min={-45} max={45} value={Math.round(element.shapeSlant ?? 0)} onChange={angle=>update(slantPatch(element,angle))}/>
    <p className="path-workflow-help">Move points and handles to reshape this design. Draw a closed region to cut a hole or add to its silhouette.</p>
    <div className="path-workflow-actions"><button disabled={element.locked} aria-pressed={studio.pathEditingId===element.id} onClick={()=>{prepare();studio.setTool('select');studio.setPathEditingId(studio.pathEditingId===element.id?null:element.id);}}>Edit points</button><button disabled={element.locked||!element.shapeFilled||!!element.shapeBrush||!!element.warp||!!element.perspective||!!element.eraseContours?.length||!!element.paintStain} onClick={()=>draw('subtract')}>Draw cutout</button><button disabled={element.locked||!element.shapeFilled||!!element.shapeBrush||!!element.warp||!!element.perspective||!!element.eraseContours?.length||!!element.paintStain} onClick={()=>draw('join')}>Add a region</button><button disabled={element.locked||!element.shapeFilled||!!element.warp||!!element.perspective} onClick={()=>draw('split')}>Split into regions</button>{element.shapePath&&!element.shapePath.closed&&!element.shapePath.subpaths?.length&&<button disabled={element.locked||!!element.shapeBrush||!!element.warp||!!element.perspective||!!element.eraseContours?.length} onClick={()=>draw('continue')}>Continue path</button>}{element.shapeOperationSources?.length?<button disabled={element.locked||!!element.warp||!!element.perspective||!!element.flipHorizontal||!!element.flipVertical} onClick={()=>{studio.setPathEditingId(null);update(restorePathSources(element));}}>Restore source shapes</button>:null}</div>
    <details className="path-secondary-options"><summary>More path operations</summary><div className="path-secondary-content"><StudioNumber label="Simplify detail" min={0} max={100} unit="%" value={simplifyDetail} onChange={setSimplifyDetail}/><p className="path-workflow-help">{shapeToEditablePath(element).nodes.length+(shapeToEditablePath(element).subpaths??[]).reduce((n,p)=>n+p.nodes.length,0)} anchors before simplification</p><div className="path-workflow-actions"><button disabled={element.locked} onClick={()=>{studio.setPathEditingId(null);update({...flattenBoolean(element),shapePath:{...shapeToEditablePath(element),closed:!shapeToEditablePath(element).closed}})}}>{shapeToEditablePath(element).closed?'Open path':'Close path'}</button><button disabled={element.locked} onClick={()=>apply(()=>simplifyArtwork(element,simplifyDetail))} title="Simplify path">Smooth out extra points</button><button disabled={element.locked||!(element.borderWidth??0)} onClick={()=>apply(()=>outlineArtworkStroke(element))}>Turn line into a shape</button></div><label className="studio-field">Fill rule<MaterialSelect value={element.shapeFillRule??'evenodd'} onChange={event=>update({shapeFillRule:event.target.value as 'evenodd'|'nonzero'})}><option value="evenodd">Leave overlaps as holes (even-odd)</option><option value="nonzero">Fill everything inside (non-zero)</option></MaterialSelect></label><StudioNumber label="Outline distance (offset)" unit="mm" min={-100} max={100} step={.1} value={offset} onChange={setOffset}/><button className="studio-outline-action" onClick={()=>apply(()=>offsetArtwork(element,offset*studio.unitsPerCm/10))}>Apply offset</button></div></details>{error&&<p role="alert">{error}</p>}
    {document&&<div className="path-reuse-section"><div className="path-workflow-actions"><button disabled={element.locked} onClick={()=>{studio.setPathEditingId(null);studio.setTool('select');studio.setSelectionIds([element.id]);studio.setSelectionAdditive(true);}}><Shapes size={15}/>Combine with a shape</button><button onClick={()=>{const copy=duplicateStudioArtwork(element);document.onChange([...document.elements,copy],copy.id);document.onSelect(copy.id);studio.setPathEditingId(null);}}><Copy size={15}/>Duplicate shape</button></div>{sources.length>0&&<label className="path-copy-field">Copy outline from<MaterialSelect aria-label="Copy outline from another shape" value="" onChange={event=>{const source=sources.find(e=>e.id===event.target.value);if(source){update({shapePath:shapeToEditablePath(source),shapeGeometry:'bounds',shapeBrush:undefined,drawingVectorSource:undefined,letteringSource:undefined,letteringParts:undefined,shapeOperationSources:undefined,shapeOperationFrame:undefined});studio.setPathEditingId(null);}}}><option value="">Choose a shape…</option>{sources.map((source,index)=><option key={source.id} value={source.id}>{source.layerName??(source.letteringSource?source.letteringSource.content:`Shape ${index+1}`)}</option>)}</MaterialSelect><small>Copies its outline into this shape. Your colour and placement stay.</small></label>}</div>}
    <p className="path-workflow-help">Shift-click artwork to select several shapes, then choose Join or Cut front. Use Group to keep separate colours and layers.</p>
  </StudioFold>;
}
