import type {BuilderState} from '../pages/Builder';
import type {DesignElement} from '../components/builder/PrintStudioEditor';

export const DESIGN_SECTIONS = [
 ['Fit & Measurements','Measurements','Check the measurement lines and describe the intended fit. Numeric sizes can be supplied later.'],
 ['Materials & Colour','Materials','Confirm fabric structure, composition, weight and colours. A photo cannot establish these.'],
 ['Construction','Construction','Confirm the uploaded neck, sleeves, hems, seams, pockets and hardware.'],
 ['Artwork & Graphics','Prints & decoration','Review every graphic, its production method, material, size and placement.'],
] as const;
export type DesignSection=typeof DESIGN_SECTIONS[number][0];
export const designConfirmationKey=(section:string)=>'designConfirmed:'+section;
export function designArtwork(state:Pick<BuilderState,'studioArtwork'|'prints'>):DesignElement[]{
 const items:DesignElement[]=state.studioArtwork??(state.prints??[]).map(el=>({...el,side:el.view==='back'?'back' as const:'front' as const}));
 return items.filter(e=>!e.hidden&&!e.sketchOnly&&!e.tracingReference&&e.type!=='distress');
}
export function designTechPackChecks(state:BuilderState){
 const notes=state.extraDetails??{};
 return DESIGN_SECTIONS.map(([section,title,hint])=>{
  const artwork=designArtwork(state);
  const missing:string[]=[];
  if(section==='Materials & Colour'&&!notes['designFabric']?.trim()&&!(state.materialSpecs?.composition?.trim()&&Number(state.gsm)>0))missing.push('fabric requirements, or composition and weight');
  if(section==='Fit & Measurements'&&!notes['measurements']?.trim())missing.push('fit and measurement instructions');
  if(section==='Construction'&&!notes['designConstruction']?.trim())missing.push('construction instructions');
  if(section==='Artwork & Graphics'){
   if(!artwork.length&&!notes['designDecoration']?.trim())missing.push('a decoration plan, including Plain if none');
   if(artwork.some(e=>!e.printMethod||e.printMethod==='To confirm'))missing.push('a method for each graphic');
   if(artwork.some(e=>!notes['designPrint:'+e.id]?.trim()))missing.push('material, size and placement instructions for each graphic');
  }
  return {section,title,hint,missing,confirmed:notes[designConfirmationKey(section)]==='yes'&&!missing.length};
 });
}
/** An edit invalidates only its own production confirmation. Uses the existing project JSON fields. */
export function invalidateDesignConfirmation(before:BuilderState,after:BuilderState):BuilderState{
 if(!before.designMode||!after.designMode)return after;
 const keys:Record<DesignSection,(keyof BuilderState)[]>={
  'Fit & Measurements':['measurements','customMeasurements','measurementGrading','fit','torsoCrop','importedGarment'],
  'Materials & Colour':['fabricAssignments','fabricType','gsm','materialSpecs','colors','partColors'],
  'Construction':['importedGarment','garmentDetails','tshirtHemStyles','tshirtStitching','panellingSeams','panellingOpenings','panellingNames'],
  'Artwork & Graphics':['studioArtwork','prints','artworkSlotOverrides'],
 };
 let notes=after.extraDetails;
 for(const [section,fields] of Object.entries(keys))if(fields.some(key=>before[key]!==after[key])&&notes?.[designConfirmationKey(section)]==='yes')notes={...notes,[designConfirmationKey(section)]:''};
 return notes===after.extraDetails?after:{...after,extraDetails:notes};
}
