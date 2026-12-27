import {LookSource,useLookPicture} from './LookPreviews';
import {Check} from 'lucide-react';
import {paintCss} from '../../../lib/studioPaint';
import type {DesignElement} from '../PrintStudioEditor';
import {VECTOR_LOOKS,vectorEffectFilter,type VectorEffects} from '../../../lib/vectorEffects';
import {StudioFold,StudioRange} from './StudioControls';
import {artworkColours} from '../../../lib/artworkColourSlots';

const isNeutralInk=(ink:string)=>{
 const hex=ink.replace('#','');
 const channels=hex.length<=4?[...hex.slice(0,3)]:hex.slice(0,6).match(/../g)??[];
 return channels.length===3&&channels.every(channel=>channel===channels[0]);
};
const isBlackOrWhite=(ink:string)=>/^#(?:0+|f+)$/i.test(ink.slice(0,ink.length<=5?4:7));
export function VectorEffectsPanel({element,update}:{element:DesignElement;update:(patch:Partial<DesignElement>)=>void}){
 const settings=element.vectorEffects,preset=settings?.preset??'none';
 const inks=artworkColours(element);
 const flatInk=['text','shape'].includes(element.type)&&!element.shapeEffects?.length&&!element.textEffects?.length;
 const neutral=flatInk&&inks.length>0&&inks.every(isNeutralInk);
 const blackOrWhite=neutral&&inks.every(isBlackOrWhite);
 const looks=VECTOR_LOOKS.filter(look=>{
  if(look.id===preset||!neutral)return true;
  return !['grayscale','muted'].includes(look.id)&&!(blackOrWhite&&['bw','vibrant'].includes(look.id));
 });
 const change=(patch:Partial<VectorEffects>)=>update({vectorEffects:{preset,...settings,...patch}});
 return <StudioFold title="Colour treatment" value={VECTOR_LOOKS.find(look=>look.id===preset)?.label??'Original'}>
  <fieldset disabled={element.locked} className="vector-effect-controls">
   <LookTiles element={element} looks={looks} preset={preset} onPick={id=>id==='none'?update({vectorEffects:undefined}):change({preset:id,strength:settings?.strength||100})}/>
   {preset!=='none'&&<StudioRange label="Effect strength" value={settings?.strength??100} onChange={strength=>change({strength})}/>}
   <StudioFold title="Light & colour"><StudioRange label="Brightness" value={settings?.brightness??100} min={0} max={200} onChange={brightness=>change({brightness})}/><StudioRange label="Contrast" value={settings?.contrast??100} min={0} max={200} onChange={contrast=>change({contrast})}/><StudioRange label="Saturation" value={settings?.saturation??100} min={0} max={200} onChange={saturation=>change({saturation})}/><StudioRange label="Hue" value={settings?.hue??0} min={-180} max={180} unit="°" onChange={hue=>change({hue})}/></StudioFold>
   {settings&&<button className="studio-outline-action" onClick={()=>update({vectorEffects:undefined})}>Reset artwork effects</button>}
  </fieldset>
 </StudioFold>;
}
/** Mounted only while the section is open, so a closed section draws nothing. */
function LookTiles({element,looks,preset,onPick}:{element:DesignElement;looks:readonly (typeof VECTOR_LOOKS)[number][];preset:VectorEffects['preset'];onPick:(id:VectorEffects['preset'])=>void}){
 const picture=useLookPicture(element);
 return <div className="artwork-look-grid vector-look-grid" role="group" aria-label="Artwork effect presets">
  {looks.map(look=><button key={look.id} type="button" aria-label={`Apply ${look.label} artwork effect`} aria-pressed={preset===look.id} onClick={()=>onPick(look.id)}>
   <div className="vector-look-preview">
    {look.id==='none'&&picture.drawing&&<LookSource look={picture}/>}
    {picture.url?!(look.id==='none'&&picture.drawing)&&<img src={picture.url} alt="" draggable={false} style={{filter:vectorEffectFilter({preset:look.id,strength:100})}}/>
     :look.id!=='none'&&<span className="vector-look-inks" aria-hidden="true" style={{filter:vectorEffectFilter({preset:look.id,strength:100})}}>{artworkColours(element).slice(0,4).map((ink,index)=><i key={index} style={{background:paintCss(ink)}}/>)}</span>}
   </div>
   <span>{look.label}{preset===look.id&&<Check size={11}/>}</span>
  </button>)}
 </div>;
}
