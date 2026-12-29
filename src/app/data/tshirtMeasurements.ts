import {fitMeasurements} from '../lib/builderMeasurementDefaults';
import {GARMENT_SIZES,type MeasurementGrading,type MeasurementValues} from '../lib/measurementGrading';
import {getGarmentAsset,isTshirtSleeveless,type GarmentAssetSelection} from './garmentSvgCatalog';
import {tshirtNeckPackKind} from './tshirtNeckPack';
import {tshirtSleeveVariant} from './tshirtLongSleeves';

const NECK_DROP:Record<string,number>={thincrew:8,crew:8.5,polo:8.5,scoop:12,vneck:12.5,'deep-vneck':17};
const row=(medium:number,step:number)=>Object.fromEntries(GARMENT_SIZES.map((size,index)=>[size,String(medium+(index-2)*step)]));

type Choice={tshirtAssetSelection?:GarmentAssetSelection;measurements:MeasurementValues;measurementGrading?:MeasurementGrading};
const sleeveKind=(selection?:GarmentAssetSelection)=>{const id=selection?.['Sleeve length']??'';return[isTshirtSleeveless(id)?'none':tshirtSleeveVariant(getGarmentAsset(id)?.displayName??'')??'short',selection?.hoodieSleeve??''].join()};
const neckKind=(selection?:GarmentAssetSelection)=>[tshirtNeckPackKind(getGarmentAsset(selection?.Neck??'')?.displayName??'')??'',selection?.hoodieNeckline??''].join();
/** A short sleeve's length means nothing on a long sleeve: a new sleeve or neck starts from its own numbers. */
export function withoutStaleMeasurements<T extends Choice>(previous:T,next:T):T{
 const a=previous.tshirtAssetSelection,b=next.tshirtAssetSelection;if(a===b||!Object.keys(next.measurements??{}).length)return next;
 const stale=[...(sleeveKind(a)!==sleeveKind(b)?['sleeveLength','sleeveOpening']:[]),...(neckKind(a)!==neckKind(b)?['neckDrop']:[])].filter(id=>next.measurements[id]&&next.measurements[id]===previous.measurements?.[id]);
 if(!stale.length)return next;
 const without=<V,>(row:Record<string,V>)=>Object.fromEntries(Object.entries(row).filter(([id])=>!stale.includes(id)));
 return{...next,measurements:without(next.measurements),...(next.measurementGrading?{measurementGrading:{...next.measurementGrading,rows:without(next.measurementGrading.rows)}}:{})};
}

/** The fit's sizes, corrected for the chosen neck and sleeve: the tables only describe a short sleeve and a flat neck. */
export function tshirtMeasurementPresets(selection:GarmentAssetSelection|undefined,fit='regular'):MeasurementValues{
 const base=fitMeasurements[fit]??fitMeasurements.regular;if(fit==='custom')return base;
 const sleeve=selection?.['Sleeve length']??'',neck=tshirtNeckPackKind(getGarmentAsset(selection?.Neck??'')?.displayName??''),variant=tshirtSleeveVariant(getGarmentAsset(sleeve)?.displayName??'');
 const presets:MeasurementValues={...base,...(neck?{neckDrop:row(NECK_DROP[neck],.5)}:{})};
 if(isTshirtSleeveless(sleeve)){delete presets.sleeveLength;delete presets.sleeveOpening;return presets}
 if(variant==='long'||variant==='layered-long'){presets.sleeveLength=row(fit==='boxy'||fit==='oversized'?60:62,1.5);presets.sleeveOpening=row(10,.5)}
 if(variant==='cap')presets.sleeveLength=row(12,.5);
 if(variant==='longer-short')presets.sleeveLength=row(Number(base.sleeveLength.m)+7,1);
 return presets;
}
