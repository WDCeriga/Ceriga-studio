import {GARMENT_SIZES,type GradedState,type MeasurementValues} from './measurementGrading';
import {formatCmForStorage} from './measurements';

/** Where the line sits, as fractions of the chest-to-hem frame, so it stays put when the garment is resized. */
export type MeasurementLine={x1:number;y1:number;x2:number;y2:number};
export type CustomMeasurement={id:string;name:string;howTo?:string;view:'front'|'back';line:MeasurementLine;
 /** Length when it was drawn; the sizes start from it until they are edited. */
 cm:string};
type WithCustom=GradedState&{customMeasurements?:CustomMeasurement[];measurementTolerances?:Record<string,Record<string,string>>};

export const isCustomMeasurement=(id:string)=>id.startsWith('custom-');
export const customMeasurementPresets=(list:CustomMeasurement[]|undefined):MeasurementValues=>
 Object.fromEntries((list??[]).map(item=>[item.id,Object.fromEntries(GARMENT_SIZES.map(size=>[size,item.cm]))]));

export function addCustomMeasurement<T extends WithCustom>(state:T,item:Omit<CustomMeasurement,'id'>&{id?:string}):{state:T;id:string}{
 const taken=new Set((state.customMeasurements??[]).map(row=>row.id));let id=item.id??'custom-'+(taken.size+1);
 for(let n=taken.size+1;taken.has(id);n++)id='custom-'+n;
 return{id,state:{...state,customMeasurements:[...(state.customMeasurements??[]),{...item,id}],measurementTolerances:{...state.measurementTolerances,[id]:{default:'1',...state.measurementTolerances?.[id]}}}};
}
export function updateCustomMeasurement<T extends WithCustom>(state:T,id:string,patch:Partial<Omit<CustomMeasurement,'id'>>):T{
 return{...state,customMeasurements:state.customMeasurements?.map(item=>item.id===id?{...item,...patch}:item)};
}
export function removeCustomMeasurement<T extends WithCustom>(state:T,id:string):T{
 const without=<V,>(row:Record<string,V>|undefined)=>{const next={...row};delete next[id];return next};
 return{...state,customMeasurements:state.customMeasurements?.filter(item=>item.id!==id),measurements:without(state.measurements),measurementTolerances:without(state.measurementTolerances),
  ...(state.measurementGrading?{measurementGrading:{...state.measurementGrading,rows:without(state.measurementGrading.rows)}}:{})};
}
/** Half-centimetre steps read better than the exact pixel length. */
export const roundedCm=(cm:number)=>formatCmForStorage(Math.max(0,Math.round(cm*2)/2));
