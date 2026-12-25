import {GarmentPlacementChips,ArtworkObjectIdentity,ArtworkOrientationControls} from './ArtworkObjectControls';
import {useContext} from 'react';
import {ArtworkSurfaceContext} from '../printsStudio/ArtworkSurfaceContext';
import {artworkImagePlacement} from '../../../lib/artworkImagePlacement';
import {useAssetWorkspaceContext} from '../printsStudio/AssetWorkspace';
import {toast} from 'sonner';
import {OutlineLogoControls} from './OutlineLogoControls';
import {ReferenceTracingControls} from './ReferenceTracingControls';
import {ImageTraceControls} from './ImageTraceControls';
import {InkExtractionControls} from './InkExtractionControls';
import {IMAGE_ADJUSTMENTS,DEFAULT_IMAGE_ADJUSTMENTS} from '../../../lib/imageAdjustments';
import {useEffect} from 'react';
import {retouchStrokes} from '../../../lib/imageFilters';
import {Bandage,LassoSelect,ArrowDown,ArrowLeft,ArrowRight,ArrowUp,Crop,Lock,Unlock,Palette,Droplet,Search,AlignCenter,AlignVerticalJustifyCenter,Check} from 'lucide-react';
import type {DesignElement} from '../PrintStudioEditor';
import {usePrintsStudio} from '../printsStudio/PrintsStudioContext';
import {FilteredImage} from '../printsStudio/FilteredImage';
import {ImageVersions} from '../artwork-engine/inspector/ImageVersions';
import {ImageLookControls} from '../artwork-engine/inspector/ImageLookControls';
import {SplitColourControls} from '../artwork-engine/inspector/InkLayerControls';
import {measureArtworkBoundsInZone} from '../../../lib/designSnapGuides';
import {ArtworkPrintMethod} from './ArtworkPrintMethod';
import {StudioFold,StudioNumber,StudioPaint,StudioRange} from './StudioControls';
import {MaterialSelect} from './MaterialSelect';
import {ShapeAdvancedEditor} from './ShapeAdvancedEditor';
import {ImageGradeControls} from '../artwork-engine/inspector/ImageGradeControls';
import {FadeBlendControls} from '../artwork-engine/inspector/FadeBlendControls';
import {ImageRecolourControls} from '../artwork-engine/inspector/ImageRecolourControls';
import {ImagePrintQuality} from '../artwork-engine/inspector/ImagePrintQuality';
import {revealImageTool,useImageTool} from '../artwork-engine/state/imageTool';
import {TurnIntoControls} from '../artwork-engine/image/TurnInto';
import {useNewObjectInk} from '../artwork-engine/state/useNewObjectInk';
import './artwork-library.css';


function ArtworkLevelChoices({label,value,choices,max=100,unit='%',onChange}:{label:string;value:number;choices:{label:string;value:number}[];max?:number;unit?:string;onChange:(value:number)=>void}) {
 return <div className="artwork-level-control"><StudioNumber label={label} value={value} min={0} max={max} unit={unit} onChange={onChange}/><div className="artwork-level-choices" role="group" aria-label={`${label} presets`}>{choices.map(choice=><button key={choice.value} aria-pressed={value===choice.value} onClick={()=>onChange(choice.value)}>{choice.label}</button>)}</div></div>;
}

export function ArtworkImageEditor({element:el,update,toolsOnly=false}:{element:DesignElement;update:(patch:Partial<DesignElement>)=>void;toolsOnly?:boolean}) {
 const studio=usePrintsStudio(),workspace=useAssetWorkspaceContext(),surface=useContext(ArtworkSurfaceContext),imageTool=useImageTool(),ink=useNewObjectInk(studio.color);
 useEffect(()=>{if(imageTool==='trace')revealImageTool(null)},[imageTool]);
 const dimensionUnit=surface?.surface.units??'cm',dimensionScale=surface?1:studio.unitsPerCm;
 const resize=(axis:'width'|'height',value:number)=>update({[axis]:value,...((el.aspectLocked??true)?{[axis==='width'?'height':'width']:el[axis==='width'?'height':'width']*value/el[axis]}:{})});
 const align=(axis:'x'|'y',anchor:0|.5|1)=>{
  const zone=document.querySelector<HTMLElement>('[data-print-design-zone]');if(!zone)return;
  const root=Array.from(zone.querySelectorAll<HTMLElement>('[data-print-id]')).find(node=>node.dataset.printId===el.id);
  const bounds=root?measureArtworkBoundsInZone(zone,root):null,size=axis==='x'?bounds?.width??el.width:bounds?.height??el.height,extent=axis==='x'?zone.offsetWidth:zone.offsetHeight;
  update({[axis]:(anchor===0?size/2:anchor===1?extent-size/2:extent/2)-(axis==='x'?bounds?.offsetX??0:bounds?.offsetY??0)});
 };
 return <div className="artwork-image-editor">
{!toolsOnly&&<ArtworkObjectIdentity element={el} update={update}/>}
{!toolsOnly&&!surface&&!workspace?.project&&<ImagePrintQuality element={el} unitsPerCm={studio.unitsPerCm} update={update}/>}
  <fieldset disabled={el.locked&&!el.tracingReference}>
   {!toolsOnly&&<StudioFold title="Artwork & size" hint="Dimensions, crop & proportions"><button className="studio-outline-action" onClick={async()=>{try{const project=workspace?.project,bounds=project?{width:project.width,height:project.height}:{width:Math.max(el.width,el.height),height:Math.max(el.width,el.height)};update(await artworkImagePlacement(el.content,bounds,Boolean(project)));}catch{toast.error('Could not read the original image.')}}}>{workspace?.project?'Fit image to canvas':'Restore original proportions'}</button><div className="artwork-position-grid"><StudioNumber label="Width" unit={dimensionUnit} value={el.width/dimensionScale} min={.01} step={.01} onChange={value=>resize('width',value*dimensionScale)}/><StudioNumber label="Height" unit={dimensionUnit} value={el.height/dimensionScale} min={.01} step={.01} onChange={value=>resize('height',value*dimensionScale)}/></div><label className="studio-switch"><span>Keep proportions</span><input type="checkbox" checked={el.aspectLocked??true} onChange={event=>update({aspectLocked:event.target.checked})}/></label><StudioNumber label="Corner rounding" value={el.cornerRadius??0} min={0} max={50} unit="px" onChange={cornerRadius=>update({cornerRadius})}/><button className="artwork-crop-action" aria-pressed={studio.cropEditingId===el.id} onClick={()=>{studio.setTool('select');studio.setWarpEditingId(null);studio.setDistortEditingId(null);studio.setCropEditingId(studio.cropEditingId===el.id?null:el.id)}}><Crop size={16}/><span>{studio.cropEditingId===el.id?'Crop tool active':'Crop on canvas'}</span></button></StudioFold>}
   <div className="cx-tool-pair"><button type="button" className="studio-outline-action cx-print-files-open" aria-pressed={studio.areaEditing?.id===el.id&&!studio.areaEditing.retouch&&!studio.areaEditing.corners} onClick={()=>{studio.setTool('select');studio.setAreaEditing(studio.areaEditing?.id===el.id&&!studio.areaEditing.retouch?null:{id:el.id,area:{parts:[]}})}}><LassoSelect size={15}/>Select an area</button><button type="button" className="studio-outline-action cx-print-files-open" aria-pressed={studio.areaEditing?.id===el.id&&Boolean(studio.areaEditing.retouch)} onClick={()=>{studio.setTool('select');studio.setAreaEditing(studio.areaEditing?.id===el.id&&studio.areaEditing.retouch?null:{id:el.id,area:{parts:[]},retouch:retouchStrokes(el.imageFilter)})}}><Bandage size={15}/>Retouch</button></div>
   <TurnIntoControls element={el} ink={ink}/>
   <ImageVersions element={el} update={update}/>
   <ShapeAdvancedEditor reshapeOnly element={el} update={update}/>
   <StudioFold title="Appearance" hint={el.color?'Single-colour ink':'Original artwork colours'} open><div className="artwork-colour-options" role="group" aria-label="Artwork colour mode"><button aria-pressed={!el.color} onClick={()=>update({color:undefined})}><Palette size={18}/><span>Original colours</span></button><button aria-pressed={!!el.color} onClick={()=>update({color:el.color??studio.color})}><Droplet size={18}/><span>Single colour</span></button></div>{el.color&&<StudioPaint label="Ink colour" value={el.color} onChange={color=>update({color})}/>}<ArtworkLevelChoices label="Opacity" value={el.opacity??100} choices={[25,50,75,100].map(value=>({label:`${value}%`,value}))} onChange={opacity=>update({opacity})}/><div className="artwork-finish-toggles"><label><svg viewBox="0 0 28 24" aria-hidden="true"><rect x="5" y="4" width="18" height="16" rx="2" fill="none" stroke="currentColor" strokeWidth="2"/></svg><span>Outline</span><input type="checkbox" checked={(el.borderWidth??0)>0} onChange={event=>update({borderWidth:event.target.checked?2:0})}/></label><label><svg viewBox="0 0 28 24" aria-hidden="true"><rect x="8" y="7" width="17" height="14" rx="2" fill="currentColor" opacity=".2"/><rect x="3" y="2" width="17" height="14" rx="2" fill="white" stroke="currentColor"/></svg><span>Shadow</span><input type="checkbox" checked={(el.shadowBlur??0)>0} onChange={event=>update({shadowBlur:event.target.checked?6:0,shadowOffsetY:el.shadowOffsetY??2})}/></label></div>{(el.borderWidth??0)>0&&<div className="artwork-outline-controls"><StudioPaint label="Outline colour" value={el.borderColor??'#171717'} onChange={borderColor=>update({borderColor})}/><StudioNumber label="Outline width" value={el.borderWidth??2} min={.1} max={20} onChange={borderWidth=>update({borderWidth})}/></div>}{(el.shadowBlur??0)>0&&<StudioFold title="Shadow settings"><StudioPaint label="Shadow colour" value={el.shadowColor??'#171717'} onChange={shadowColor=>update({shadowColor})}/><div className="artwork-position-grid"><StudioNumber label="Shadow X" value={el.shadowOffsetX??0} min={-100} max={100} onChange={shadowOffsetX=>update({shadowOffsetX})}/><StudioNumber label="Shadow Y" value={el.shadowOffsetY??2} min={-100} max={100} onChange={shadowOffsetY=>update({shadowOffsetY})}/></div><StudioRange label="Shadow softness" value={el.shadowBlur??6} min={0} max={40} unit="px" onChange={shadowBlur=>update({shadowBlur})}/></StudioFold>}</StudioFold>
   <StudioFold title="Light & colour" hint="Balance, saturation & softness"><StudioRange label="Brightness" value={el.filterBrightness??100} min={0} max={200} onChange={filterBrightness=>update({filterBrightness})}/><StudioRange label="Contrast" value={el.filterContrast??100} min={0} max={200} onChange={filterContrast=>update({filterContrast})}/><StudioRange label="Saturation" value={el.filterSaturate??100} min={0} max={200} unit="%" onChange={filterSaturate=>update({filterSaturate})}/><ArtworkLevelChoices label="Softness" value={el.filterBlur??0} max={20} unit="px" choices={[{label:"Sharp",value:0},{label:"Soft",value:3},{label:"Dreamy",value:8}]} onChange={filterBlur=>update({filterBlur})}/><StudioFold title="Colour balance" hint="Exposure, temperature & tonal detail">{IMAGE_ADJUSTMENTS.filter(setting=>['filterExposure','filterTemperature','filterTint','filterHighlights','filterHue'].includes(setting.key)).map(setting=><StudioRange key={setting.key} label={setting.label} value={el[setting.key]??setting.default} min={setting.min} max={setting.max} step={setting.step} unit={setting.suffix} onChange={value=>update({[setting.key]:value})}/>)}</StudioFold><StudioFold title="Texture & detail" hint="Noise, grain & sharpening">{IMAGE_ADJUSTMENTS.filter(setting=>['filterNoise','filterGrain','filterSharpen'].includes(setting.key)).map(setting=><StudioRange key={setting.key} label={setting.label} value={el[setting.key]??setting.default} min={setting.min} max={setting.max} step={setting.step} unit={setting.suffix} onChange={value=>update({[setting.key]:value})}/>)}</StudioFold><button className="artwork-reset" onClick={()=>update({...DEFAULT_IMAGE_ADJUSTMENTS})}>Reset adjustments</button></StudioFold>
   <ImageGradeControls element={el} update={update}/>
   <ImageRecolourControls element={el} update={update}/>
   <SplitColourControls element={el} update={update}/>
   <ImageLookControls element={el} update={update}/>
   <FadeBlendControls element={el} update={update}/>
   <StudioFold title="Trace & extract" hint="Vector trace, logo outline, ink extraction" reveal={imageTool==='trace'}><ReferenceTracingControls element={el} update={update}/><OutlineLogoControls element={el} update={update}/><ImageTraceControls element={el} update={update}/><InkExtractionControls element={el} update={update}/></StudioFold>
   {!toolsOnly&&<StudioFold title="Arrange"><GarmentPlacementChips element={el} update={update}/><div className="artwork-position-grid"><StudioNumber label="Position X" unit={dimensionUnit} value={el.x/dimensionScale} min={-2000} step={.01} onChange={x=>update({x:x*dimensionScale})}/><StudioNumber label="Position Y" unit={dimensionUnit} value={el.y/dimensionScale} min={-2000} step={.01} onChange={y=>update({y:y*dimensionScale})}/></div><ArtworkOrientationControls element={el} update={update}/></StudioFold>}

  <ArtworkPrintMethod element={el} update={update}/>
  </fieldset>
 </div>;
}
