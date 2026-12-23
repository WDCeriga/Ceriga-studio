import {hasFinishTextureScale,FINISH_GROUPS,FINISH_STYLES,EMBROIDERY_STYLES,FINISH_NOTES,effectiveArtworkFinish,finishDefaults,finishMethod} from '../../../lib/artworkFinishes';
import {ArtworkQuickActions} from './ArtworkQuickActions';
import {useContext,useState} from 'react';
import {ArtworkSurfaceContext} from '../printsStudio/ArtworkSurfaceContext';
import {isFabricArtwork} from '../../../lib/artworkProduction';
import {Eye,EyeOff,Lock,Unlock,FlipHorizontal2,RotateCcw,RotateCw,RotateCwSquare,Undo2} from 'lucide-react';
import type {DesignElement} from '../PrintStudioEditor';
import {ArtworkThumbnail} from '../printsStudio/ArtworkThumbnail';
import {useArtwork} from '../printsStudio/ArtworkContext';
import {useAssetWorkspaceContext} from '../printsStudio/AssetWorkspace';
import {usePrintsStudio} from '../printsStudio/PrintsStudioContext';
import {FlipControls} from '../printsStudio/FlipControls';
import type {ArtworkFinish} from '../../../lib/artworkGeometry';
import {artworkSlotKey} from '../../../lib/artworkColourSlots';
import {StudioFold,StudioNumber,StudioPaint,StudioRange} from './StudioControls';
import {MaterialSelect} from './MaterialSelect';
import {PrintWearControls} from './PrintWearControls';
import {TextileInkControls} from './TextileInkControls';
import {garmentPlacements,placeOnGarment,rotateAboutPivot,PIVOT_GRID} from '../artwork-engine';

type Props={element:DesignElement;update:(patch:Partial<DesignElement>)=>void};
function wrapRotation(angle: number) {
  const wrapped = ((angle % 360) + 360) % 360;
  return wrapped > 180 ? wrapped - 360 : wrapped;
}

export function ArtworkOrientationControls({element, update}: Props) {
  // Pivot (plan R7): every rotation keeps the chosen reference point fixed. Centre = previous behaviour.
  const [pivotId,setPivotId] = useState('0:0');
  const pivot = PIVOT_GRID.find(item=>item.id===pivotId)?.pivot ?? PIVOT_GRID[4].pivot;
  const rotateTo = (rotation: number) => update(rotateAboutPivot(element, rotation, pivot));
  const rotate = (degrees: number) => rotateTo(wrapRotation(element.rotation + degrees));
  // A canvas-diagonal reflection reverses the current angle before the local flip.
  const flipDiagonal = (angle: number) => update({
    rotation: wrapRotation(angle - element.rotation),
    flipVertical: !element.flipVertical,
  });

  return <fieldset disabled={element.locked}>
    <div className="cx-rotation-row"><StudioNumber label="Rotation" unit="°" min={-360} max={360} value={element.rotation} onChange={rotation=>rotateTo(rotation)}/><div className="cx-pivot-grid" role="radiogroup" aria-label="Rotate around" title="Rotate around this point">{PIVOT_GRID.map(item=><button key={item.id} type="button" role="radio" aria-checked={pivotId===item.id} aria-label={item.label} title={item.label} onClick={()=>setPivotId(item.id)}/>)}</div></div>
    <div className="path-workflow-actions" role="group" aria-label="Rotate artwork">
      <button type="button" onClick={() => rotate(-90)}><RotateCcw size={14}/>90° left</button>
      <button type="button" onClick={() => rotate(90)}><RotateCw size={14}/>90° right</button>
      <button type="button" onClick={() => rotate(180)}><RotateCwSquare size={14}/>Turn 180°</button>
      <button type="button" disabled={!element.rotation && !element.flipHorizontal && !element.flipVertical}
        onClick={() => update({rotation: 0, flipHorizontal: false, flipVertical: false})}><Undo2 size={14}/>Reset orientation</button>
    </div>
    <div className="path-workflow-actions" role="group" aria-label="Flip artwork">
      <FlipControls element={element} onChange={update}/>
      <button type="button" onClick={() => flipDiagonal(90)} title="Mirror across the top-left to bottom-right diagonal">
        <FlipHorizontal2 size={14} style={{transform: 'rotate(-45deg)'}}/>Flip diagonal ↘
      </button>
      <button type="button" onClick={() => flipDiagonal(-90)} title="Mirror across the bottom-left to top-right diagonal">
        <FlipHorizontal2 size={14} style={{transform: 'rotate(45deg)'}}/>Flip diagonal ↗
      </button>
    </div>
  </fieldset>;
}

export function ArtworkObjectIdentity({element,update}:Props){return <><div className="studio-object-identity"><span className="studio-layer-thumb"><ArtworkThumbnail element={element}/></span><div style={{flex:1,minWidth:0}}><input aria-label="Artwork layer name" placeholder={element.type==='text'?element.content:'Name this artwork'} value={element.layerName??''} onChange={event=>update({layerName:event.target.value||undefined})}/><small>{element.artworkBlend?'Blend':element.artworkRepeat?'Repeat':element.type==='drawing'?(element.sketchOnly?'Sketch':'Drawing'):element.logoTrace?'Trace':element.type==='customArea'?'Path':element.type.charAt(0).toUpperCase()+element.type.slice(1)}</small></div><button aria-label={element.hidden?'Show artwork':'Hide artwork'} onClick={()=>update({hidden:!element.hidden})}>{element.hidden?<EyeOff size={15}/>:<Eye size={15}/>}</button><button aria-label={element.locked?'Unlock artwork':'Lock artwork'} onClick={()=>update({locked:!element.locked})}>{element.locked?<Lock size={16}/>:<Unlock size={16}/>}</button></div><ArtworkQuickActions element={element} update={update}/></>;}
export function ArtworkTransformFields({element,update}:Props){
 const surface=useContext(ArtworkSurfaceContext),studio=usePrintsStudio(),unit=surface?.surface.units??'cm',units=unit==='mm'?studio.unitsPerCm/10:studio.unitsPerCm,origin=surface?{x:0,y:0}:{x:studio.printArea.x+studio.printArea.width/2,y:studio.printArea.y};
 // Arrange (plan §6.3): garment placements first, then exact numbers. Placements only make sense on a garment.
 return <StudioFold title="Arrange" rowHeight={40}><fieldset disabled={element.locked}>
 <GarmentPlacementChips element={element} update={update}/>
 <div className="studio-two-columns">{(['x','y','width','height'] as const).map(key=><StudioNumber key={key} label={{x:'X',y:'Y',width:'Width',height:'Height'}[key]} unit={unit} min={key==='width'||key==='height'?.01:-200} max={200} step={.01} value={(element[key]-(key==='x'?origin.x:key==='y'?origin.y:0))/units} onChange={value=>update({[key]:value*units+(key==='x'?origin.x:key==='y'?origin.y:0),...(element.aspectLocked&&key==='width'?{height:element.height*value*units/element.width}:element.aspectLocked&&key==='height'?{width:element.width*value*units/element.height}:{})})}/>)}</div>
 <label className="studio-switch">Lock ratio<input type="checkbox" checked={element.aspectLocked??false} onChange={event=>update({aspectLocked:event.target.checked})}/></label>
 <ArtworkOrientationControls element={element} update={update}/>
 </fieldset></StudioFold>;
}
/** One-tap garment placements (plan §16). Shown only for artwork on a garment, not labels / packaging / Asset Workspace. */
export function GarmentPlacementChips({element,update}:Props){
 const surface=useContext(ArtworkSurfaceContext),studio=usePrintsStudio(),workspace=useAssetWorkspaceContext(),onGarment=!surface&&!workspace?.project&&studio.printArea.width>0;
 return <>{onGarment&&<div className="cx-placement-chips" role="group" aria-label="Place on garment">{garmentPlacements(((element as {side?:string}).side==='back'?'back':'front')).map(place=><button key={place.id} type="button" onClick={()=>{const box=element.type==='text'?{width:element.textLayoutWidth??element.width,height:element.textLayoutHeight??element.height}:element,placed=placeOnGarment(box,place.id,studio.printArea,studio.unitsPerCm);/* Text sizes from its font: scale the font by the same ratio instead of forcing a box. */update(element.type==='text'?{x:placed.x,y:placed.y,fontSize:Math.max(1,(element.fontSize??30)*placed.width/Math.max(1,box.width))}:placed)}}>{place.label}</button>)}</div>}{onGarment&&element.type!=='pattern'&&element.type!=='distress'&&<label className="studio-switch">Wrap round to the other side<input type="checkbox" checked={!element.wrapOff} onChange={event=>update({wrapOff:event.target.checked?undefined:true})}/></label>}{onGarment&&element.garmentFace&&element.type!=='pattern'&&element.type!=='distress'&&<label className="studio-switch">Inside the garment<input type="checkbox" checked={element.garmentFace==='inside'} onChange={event=>update({garmentFace:event.target.checked?'inside':'outside'})}/></label>}</>;
}
export function ArtworkColourSlots({element,update}:Props){
 const context=useArtwork(),workspace=useAssetWorkspaceContext(),slots=element.colourSlots??[];
 return <>{slots.map(slot=>{const key=artworkSlotKey(element.id,slot.id),swatch=!workspace?.project?context?.overrides[key]??slot.swatch:slot.swatch;const change=(hex:string,reference?:string)=>{if(!workspace?.project&&context?.colourwayId)context.onOverrides({...context.overrides,[key]:{hex,reference}});else update({colourSlots:slots.map(item=>item.id===slot.id?{...item,swatch:{hex,reference}}:item)})};return <StudioPaint key={slot.id} label={slot.name} value={swatch.hex} allowGradients={false} onChange={hex=>change(hex)} onReference={(reference,hex)=>change(hex??swatch.hex,reference)}/>})}</>;
}
export const ARTWORK_FINISHES=FINISH_GROUPS.flatMap(group=>group.types);
export function ArtworkFinishControls({element,update}:Props){
 const surface=useContext(ArtworkSurfaceContext),finish=effectiveArtworkFinish(element),workspace=useAssetWorkspaceContext(),studio=usePrintsStudio(),units=studio.unitsPerCm;
 if(surface)return null;
 if(isFabricArtwork(element))return <p className="typography-help">Fabric fill uses printed garment material. Apply raised or applied finishes to placed artwork.</p>;
 return <><label className="studio-field">Finish<MaterialSelect aria-label="Artwork finish" value={finish?.type??''} onChange={event=>{const type=event.target.value as ArtworkFinish['type'];update({artworkUnitsPerCm:units,printMethod:type?finishMethod(type):undefined,artworkFinish:type?finishDefaults(type):undefined});}}><option value="">Standard ink</option>{FINISH_GROUPS.map(group=><optgroup key={group.label} label={group.label}>{group.types.map(type=><option key={type}>{type}</option>)}</optgroup>)}</MaterialSelect></label>
 {finish&&<p className="typography-help" role="status">{FINISH_NOTES[finish.type]}</p>}
 {finish?.type==='Embroidery'&&<><label className="studio-field">Stitch style<MaterialSelect aria-label="Embroidery stitch style" value={finish.style??'Satin'} onChange={event=>update({artworkFinish:{...finish,style:event.target.value}})}>{EMBROIDERY_STYLES.map(style=><option key={style}>{style}</option>)}</MaterialSelect></label>{finish.style!=='Chenille'&&<StudioNumber label="Stitch angle" unit="°" min={0} max={180} value={finish.stitchAngle??35} onChange={stitchAngle=>update({artworkFinish:{...finish,stitchAngle}})}/>}</>}
 {finish&&FINISH_STYLES[finish.type]&&<label className="studio-field">Material style<MaterialSelect aria-label="Finish material style" value={finish.style??FINISH_STYLES[finish.type]![0]} onChange={event=>update({artworkFinish:{...finish,style:event.target.value}})}>{FINISH_STYLES[finish.type]!.map(style=><option key={style}>{style}</option>)}</MaterialSelect></label>}
 {finish&&hasFinishTextureScale(finish)&&<StudioNumber label="Texture scale" unit="%" min={25} max={300} step={5} value={(finish.textureScale??1)*100} onChange={value=>update({artworkFinish:{...finish,textureScale:value/100}})}/>}
 {finish&&<StudioRange label="Texture visibility" value={finish.strength??75} onChange={strength=>update({artworkFinish:{...finish,strength}})}/>}
 {finish&&['Puff','High density','Silicone','Flock','Rubber patch'].includes(finish.type)&&<StudioNumber label={finish.type==='Puff'?'Puff height':finish.type==='Flock'?'Pile height':finish.type==='Rubber patch'?'Patch thickness':'Raised height'} unit="mm" min={.1} max={5} value={finish.heightMm??.5} onChange={heightMm=>update({artworkFinish:{...finish,heightMm}})}/>}
 {finish?.type==='Embroidery'&&<label className="studio-field">Thread<MaterialSelect aria-label="Embroidery thread" value={finish.thread??'Polyester'} onChange={event=>update({artworkFinish:{...finish,thread:event.target.value}})}>{['Polyester','Rayon','Cotton','Metallic'].map(thread=><option key={thread}>{thread}</option>)}</MaterialSelect></label>}
 {finish?.type.includes('patch')&&<div className="studio-two-columns"><StudioNumber label="Patch width" unit="cm" min={.1} max={100} value={element.width/units} onChange={widthCm=>{const ratio=widthCm*units/element.width;update({width:widthCm*units,...(element.aspectLocked?{height:element.height*ratio}:{}),...(element.type==='text'?{fontSize:(element.fontSize??30)*ratio}:{}),artworkFinish:{...finish,widthCm}})}}/><StudioNumber label="Patch height" unit="cm" min={.1} max={100} value={element.height/units} onChange={heightCm=>{const ratio=heightCm*units/element.height;update({height:heightCm*units,...(element.aspectLocked?{width:element.width*ratio}:{}),...(element.type==='text'?{fontSize:(element.fontSize??30)*ratio}:{}),artworkFinish:{...finish,heightCm}})}}/></div>}
 {finish?.type==='Glitter'&&<StudioNumber label="Glitter particle size" unit="mm" min={.01} max={1} step={.01} value={finish.particleMm??.1} onChange={particleMm=>update({artworkFinish:{...finish,particleMm}})}/>}
 {finish?.type==='Flock'&&<label className="studio-field">Fibre<MaterialSelect value={finish.material??'Nylon'} onChange={event=>update({artworkFinish:{...finish,material:event.target.value}})}>{['Nylon','Rayon','Polyester'].map(value=><option key={value}>{value}</option>)}</MaterialSelect></label>}
 {finish?.type==='Reflective'&&<label className="studio-field">Material reference<input value={finish.material??''} onChange={event=>update({artworkFinish:{...finish,material:event.target.value}})} placeholder="Factory material reference"/></label>}
 {finish?.type.includes('patch')&&<label className="studio-field">Attachment<MaterialSelect value={finish.attachment??'Sew on'} onChange={event=>update({artworkFinish:{...finish,attachment:event.target.value}})}>{['Sew on','Heat seal','Adhesive'].map(value=><option key={value}>{value}</option>)}</MaterialSelect></label>}
 {finish?.type==='Woven patch'&&<label className="studio-field">Edge<MaterialSelect value={finish.edge??'Merrowed'} onChange={event=>update({artworkFinish:{...finish,edge:event.target.value}})}>{['Merrowed','Laser cut','Turned edge'].map(value=><option key={value}>{value}</option>)}</MaterialSelect></label>}
 {finish&&['Embroidery','Rubber patch','Woven patch'].includes(finish.type)&&!workspace?.project&&<p className="typography-help">Included in garment components.</p>}
 {finish&&['Foil','Flock','Reflective','Glitter'].includes(finish.type)&&<StudioPaint label="Finish colour" value={finish.colour??element.color??'#737373'} allowGradients={false} onChange={colour=>update({artworkFinish:{...finish,colour}})}/>}
 <TextileInkControls element={element} update={update}/>
 </>;
}
