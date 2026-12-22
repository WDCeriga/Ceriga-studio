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
import {useEffect,useRef,useState} from 'react';
import {ArrowDown,ArrowLeft,ArrowRight,ArrowUp,Crop,Lock,Unlock,Palette,Droplet,Search,AlignCenter,AlignVerticalJustifyCenter,Check} from 'lucide-react';
import type {DesignElement} from '../PrintStudioEditor';
import {usePrintsStudio} from '../printsStudio/PrintsStudioContext';
import {FilteredImage} from '../printsStudio/FilteredImage';
import {IMAGE_FILTERS,imageFilterControls,type ImageFilterSettings} from '../../../lib/imageFilters';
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
import './artwork-library.css';

/** Ready ink and paper pairs for looks printed in inks. */
const INK_TINTS=[
 {label:'Vintage blue',ink:'#2f5d86',paper:'#f1ead8'},{label:'Brick red',ink:'#a63c2b',paper:'#f3e8d6'},{label:'Forest',ink:'#2f5a44',paper:'#efe9d8'},
 {label:'Tobacco',ink:'#6b4527',paper:'#f0e4cc'},{label:'Plum',ink:'#5a3357',paper:'#f1e6e4'},{label:'Black',ink:'#171717',paper:'#ffffff'},
];
const lookGroupOf=(id:string)=>Object.keys(LOOK_GROUPS).find(group=>LOOK_GROUPS[group].includes(id))??'Essentials';
const LOOK_GROUPS:Record<string,string[]>={
 Essentials:['none','bw','grayscale','vintage','washed','film','soft','vibrant','muted'],
 Colour:['sepia','cold','warm','faded','dark','dreamy','retro','y2k','disposable','polaroid','invert'],
 Print:['high-contrast-bw','posterize','duotone','tritone','threshold','halftone','comic','photocopy','newsprint','pixelate','glitch','chromatic','thermal','emboss','screen-print'],
};

function ArtworkLevelChoices({label,value,choices,max=100,unit='%',onChange}:{label:string;value:number;choices:{label:string;value:number}[];max?:number;unit?:string;onChange:(value:number)=>void}) {
 return <div className="artwork-level-control"><StudioNumber label={label} value={value} min={0} max={max} unit={unit} onChange={onChange}/><div className="artwork-level-choices" role="group" aria-label={`${label} presets`}>{choices.map(choice=><button key={choice.value} aria-pressed={value===choice.value} onClick={()=>onChange(choice.value)}>{choice.label}</button>)}</div></div>;
}

export function ArtworkImageEditor({element:el,update,toolsOnly=false}:{element:DesignElement;update:(patch:Partial<DesignElement>)=>void;toolsOnly?:boolean}) {
 const studio=usePrintsStudio(),workspace=useAssetWorkspaceContext(),surface=useContext(ArtworkSurfaceContext),imageTool=useImageTool();
 useEffect(()=>{if(imageTool==='trace')revealImageTool(null)},[imageTool]);
 const [lookGroup,setLookGroup]=useState(()=>lookGroupOf(el.imageFilter?.id??'none'));
 const [search,setSearch]=useState(false),[query,setQuery]=useState('');
 const current=el.imageFilter?.id??'none',dimensionUnit=surface?.surface.units??'cm',dimensionScale=surface?1:studio.unitsPerCm;
 const effects=useRef<HTMLDivElement>(null);
 // Show the group holding the effect in use, also when the toolbar or Ceriga AI chose it.
 useEffect(()=>{if(current!=='none')setLookGroup(group=>group==='All'||LOOK_GROUPS[group]?.includes(current)?group:lookGroupOf(current))},[el.id,current]);
 useEffect(()=>{if(imageTool==='look'){setTimeout(()=>effects.current?.scrollIntoView({block:'nearest',behavior:'smooth'}),60);revealImageTool(null)}},[imageTool]);
 const setFilter=(key:string,value:number|string)=>update({imageFilter:{...el.imageFilter,id:current,intensity:el.imageFilter?.intensity??100,[key]:value}});
 const resize=(axis:'width'|'height',value:number)=>update({[axis]:value,...((el.aspectLocked??true)?{[axis==='width'?'height':'width']:el[axis==='width'?'height':'width']*value/el[axis]}:{})});
 const align=(axis:'x'|'y',anchor:0|.5|1)=>{
  const zone=document.querySelector<HTMLElement>('[data-print-design-zone]');if(!zone)return;
  const root=Array.from(zone.querySelectorAll<HTMLElement>('[data-print-id]')).find(node=>node.dataset.printId===el.id);
  const bounds=root?measureArtworkBoundsInZone(zone,root):null,size=axis==='x'?bounds?.width??el.width:bounds?.height??el.height,extent=axis==='x'?zone.offsetWidth:zone.offsetHeight;
  update({[axis]:(anchor===0?size/2:anchor===1?extent-size/2:extent/2)-(axis==='x'?bounds?.offsetX??0:bounds?.offsetY??0)});
 };
 const extracting=['remove-background','extract-light','extract-dark','remove-colour'].includes(current);const filters=IMAGE_FILTERS.filter(filter=>!['remove-background','extract-light','extract-dark','remove-colour'].includes(filter.id)&&(query||lookGroup==='All'||(LOOK_GROUPS[lookGroup]??[]).includes(filter.id))&&filter.label.toLowerCase().includes(query.toLowerCase()));
 return <div className="artwork-image-editor">
{!toolsOnly&&<ArtworkObjectIdentity element={el} update={update}/>}
{!toolsOnly&&!surface&&!workspace?.project&&<ImagePrintQuality element={el} unitsPerCm={studio.unitsPerCm} update={update}/>}
  <fieldset disabled={el.locked&&!el.tracingReference}>
   {!toolsOnly&&<StudioFold title="Artwork & size" hint="Dimensions, crop & proportions"><button className="studio-outline-action" onClick={async()=>{try{const project=workspace?.project,bounds=project?{width:project.width,height:project.height}:{width:Math.max(el.width,el.height),height:Math.max(el.width,el.height)};update(await artworkImagePlacement(el.content,bounds,Boolean(project)));}catch{toast.error('Could not read the original image.')}}}>{workspace?.project?'Fit image to canvas':'Restore original proportions'}</button><div className="artwork-position-grid"><StudioNumber label="Width" unit={dimensionUnit} value={el.width/dimensionScale} min={.01} step={.01} onChange={value=>resize('width',value*dimensionScale)}/><StudioNumber label="Height" unit={dimensionUnit} value={el.height/dimensionScale} min={.01} step={.01} onChange={value=>resize('height',value*dimensionScale)}/></div><label className="studio-switch"><span>Keep proportions</span><input type="checkbox" checked={el.aspectLocked??true} onChange={event=>update({aspectLocked:event.target.checked})}/></label><StudioNumber label="Corner rounding" value={el.cornerRadius??0} min={0} max={50} unit="px" onChange={cornerRadius=>update({cornerRadius})}/><button className="artwork-crop-action" aria-pressed={studio.cropEditingId===el.id} onClick={()=>{studio.setTool('select');studio.setWarpEditingId(null);studio.setDistortEditingId(null);studio.setCropEditingId(studio.cropEditingId===el.id?null:el.id)}}><Crop size={16}/><span>{studio.cropEditingId===el.id?'Crop tool active':'Crop on canvas'}</span></button></StudioFold>}
   <StudioFold title="Appearance" hint={el.color?'Single-colour ink':'Original artwork colours'} open><div className="artwork-colour-options" role="group" aria-label="Artwork colour mode"><button aria-pressed={!el.color} onClick={()=>update({color:undefined})}><Palette size={18}/><span>Original colours</span></button><button aria-pressed={!!el.color} onClick={()=>update({color:el.color??studio.color})}><Droplet size={18}/><span>Single colour</span></button></div>{el.color&&<StudioPaint label="Ink colour" value={el.color} onChange={color=>update({color})}/>}<ArtworkLevelChoices label="Opacity" value={el.opacity??100} choices={[25,50,75,100].map(value=>({label:`${value}%`,value}))} onChange={opacity=>update({opacity})}/><div className="artwork-finish-toggles"><label><svg viewBox="0 0 28 24" aria-hidden="true"><rect x="5" y="4" width="18" height="16" rx="2" fill="none" stroke="currentColor" strokeWidth="2"/></svg><span>Outline</span><input type="checkbox" checked={(el.borderWidth??0)>0} onChange={event=>update({borderWidth:event.target.checked?2:0})}/></label><label><svg viewBox="0 0 28 24" aria-hidden="true"><rect x="8" y="7" width="17" height="14" rx="2" fill="currentColor" opacity=".2"/><rect x="3" y="2" width="17" height="14" rx="2" fill="white" stroke="currentColor"/></svg><span>Shadow</span><input type="checkbox" checked={(el.shadowBlur??0)>0} onChange={event=>update({shadowBlur:event.target.checked?6:0,shadowOffsetY:el.shadowOffsetY??2})}/></label></div>{(el.borderWidth??0)>0&&<div className="artwork-outline-controls"><StudioPaint label="Outline colour" value={el.borderColor??'#171717'} onChange={borderColor=>update({borderColor})}/><StudioNumber label="Outline width" value={el.borderWidth??2} min={.1} max={20} onChange={borderWidth=>update({borderWidth})}/></div>}{(el.shadowBlur??0)>0&&<StudioFold title="Shadow settings"><StudioPaint label="Shadow colour" value={el.shadowColor??'#171717'} onChange={shadowColor=>update({shadowColor})}/><div className="artwork-position-grid"><StudioNumber label="Shadow X" value={el.shadowOffsetX??0} min={-100} max={100} onChange={shadowOffsetX=>update({shadowOffsetX})}/><StudioNumber label="Shadow Y" value={el.shadowOffsetY??2} min={-100} max={100} onChange={shadowOffsetY=>update({shadowOffsetY})}/></div><StudioRange label="Shadow softness" value={el.shadowBlur??6} min={0} max={40} unit="px" onChange={shadowBlur=>update({shadowBlur})}/></StudioFold>}</StudioFold>
   <FadeBlendControls element={el} update={update}/>
   <div ref={effects}><StudioFold title="Image effects" reveal={imageTool==='look'} hint={IMAGE_FILTERS.find(filter=>filter.id===current)?.label??'Original'}><div className="artwork-library-controls"><MaterialSelect aria-label="Image effect category" value={lookGroup} onChange={event=>setLookGroup(event.target.value)}>{[...Object.keys(LOOK_GROUPS),'All'].map(group=><option key={group}>{group}</option>)}</MaterialSelect><button aria-label="Search image effects" aria-expanded={search} onClick={()=>{setSearch(!search);setQuery('')}}><Search size={16}/></button></div>{search&&<label className="artwork-search"><Search size={14}/><input autoFocus aria-label="Find an image effect" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Find an effect…"/></label>}<div className="artwork-look-grid" role="region" aria-label="Image effects" tabIndex={0}>{filters.map(filter=><button key={filter.id} aria-label={`Apply ${filter.label}`} aria-pressed={current===filter.id} onClick={()=>update({imageFilter:filter.id==='none'?undefined:{id:filter.id,intensity:el.imageFilter?.intensity??100}})}><FilteredImage source={el.content} settings={{id:filter.id,intensity:100}} alt="" thumbnail/><span>{filter.id==='none'?'Original':filter.label}{current===filter.id&&<Check size={11}/>}</span></button>)}</div>{!filters.length&&<p className="artwork-library-hint">No effects match your search.</p>}{current!=='none'&&!extracting&&<div className="artwork-effect-controls"><StudioRange label="Effect strength" value={el.imageFilter?.intensity??100} onChange={value=>setFilter('intensity',value)}/>{imageFilterControls(current).some(control=>control.key==='shadowColor')&&<div className="artwork-ink-tints" role="group" aria-label="Ink colours">{INK_TINTS.map(tint=>{const on=el.imageFilter?.shadowColor===tint.ink&&el.imageFilter?.highlightColor===tint.paper;return <button key={tint.label} type="button" aria-pressed={on} onClick={()=>update({imageFilter:{...el.imageFilter,id:current,intensity:el.imageFilter?.intensity??100,shadowColor:tint.ink,highlightColor:tint.paper}})}><i style={{background:`linear-gradient(135deg,${tint.ink} 50%,${tint.paper} 50%)`}}/><span>{tint.label}</span></button>})}</div>}{imageFilterControls(current).map(control=>control.type==='color'?<StudioPaint key={control.key} label={control.label} value={String(el.imageFilter?.[control.key as keyof ImageFilterSettings]??control.default)} onChange={value=>setFilter(control.key,value)}/>:['amount','grain','fade','intensity'].includes(control.key)?<StudioRange key={control.key} label={control.label} value={Number(el.imageFilter?.[control.key as keyof ImageFilterSettings]??control.default)} min={control.min} max={control.max} step={control.step??1} unit={control.suffix??''} onChange={value=>setFilter(control.key,value)}/>:<StudioNumber key={control.key} label={control.label} value={Number(el.imageFilter?.[control.key as keyof ImageFilterSettings]??control.default)} min={control.min} max={control.max} step={control.step??1} unit={control.suffix??''} onChange={value=>setFilter(control.key,value)}/>)}</div>}</StudioFold></div>
   <StudioFold title="Light & colour" hint="Balance, saturation & softness"><StudioRange label="Brightness" value={el.filterBrightness??100} min={0} max={200} onChange={filterBrightness=>update({filterBrightness})}/><StudioRange label="Contrast" value={el.filterContrast??100} min={0} max={200} onChange={filterContrast=>update({filterContrast})}/><StudioRange label="Saturation" value={el.filterSaturate??100} min={0} max={200} unit="%" onChange={filterSaturate=>update({filterSaturate})}/><ArtworkLevelChoices label="Softness" value={el.filterBlur??0} max={20} unit="px" choices={[{label:"Sharp",value:0},{label:"Soft",value:3},{label:"Dreamy",value:8}]} onChange={filterBlur=>update({filterBlur})}/><StudioFold title="Colour balance" hint="Exposure, temperature & tonal detail">{IMAGE_ADJUSTMENTS.filter(setting=>['filterExposure','filterTemperature','filterTint','filterHighlights','filterHue'].includes(setting.key)).map(setting=><StudioRange key={setting.key} label={setting.label} value={el[setting.key]??setting.default} min={setting.min} max={setting.max} step={setting.step} unit={setting.suffix} onChange={value=>update({[setting.key]:value})}/>)}</StudioFold><StudioFold title="Texture & detail" hint="Noise, grain & sharpening">{IMAGE_ADJUSTMENTS.filter(setting=>['filterNoise','filterGrain','filterSharpen'].includes(setting.key)).map(setting=><StudioRange key={setting.key} label={setting.label} value={el[setting.key]??setting.default} min={setting.min} max={setting.max} step={setting.step} unit={setting.suffix} onChange={value=>update({[setting.key]:value})}/>)}</StudioFold><button className="artwork-reset" onClick={()=>update({...DEFAULT_IMAGE_ADJUSTMENTS})}>Reset adjustments</button></StudioFold>
   <ImageRecolourControls element={el} update={update}/>
   <ImageGradeControls element={el} update={update}/>
   <StudioFold title="Trace & extract" hint="Vector trace, logo outline, ink extraction" reveal={imageTool==='trace'}><ReferenceTracingControls element={el} update={update}/><OutlineLogoControls element={el} update={update}/><ImageTraceControls element={el} update={update}/><InkExtractionControls element={el} update={update}/></StudioFold>
   {!toolsOnly&&<StudioFold title="Arrange"><GarmentPlacementChips element={el} update={update}/><div className="artwork-position-grid"><StudioNumber label="Position X" unit={dimensionUnit} value={el.x/dimensionScale} min={-2000} step={.01} onChange={x=>update({x:x*dimensionScale})}/><StudioNumber label="Position Y" unit={dimensionUnit} value={el.y/dimensionScale} min={-2000} step={.01} onChange={y=>update({y:y*dimensionScale})}/></div><ArtworkOrientationControls element={el} update={update}/></StudioFold>}
   <ShapeAdvancedEditor reshapeOnly element={el} update={update}/>

  <ArtworkPrintMethod element={el} update={update}/>
  </fieldset>
 </div>;
}
