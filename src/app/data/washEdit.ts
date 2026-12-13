import {defaultGarmentWash,type GarmentWash} from './garmentWash';
import {normaliseWashProcess} from './washCapabilities';
export type WashEdit={type:string;placement?:string;intensity?:number;colour?:string;blend?:number;spread?:number;softness?:number;contrast?:number;noise_scale?:number;tone?:number;seed?:number};
/** AI and manual sliders share the same saved wash and rendering limits. */
export function applyWashEdit(value:GarmentWash|undefined,patch:WashEdit):GarmentWash{
 const base=value??defaultGarmentWash();const next={...base,type:patch.type as GarmentWash['type']};
 for(const key of ['intensity','blend','spread','softness','contrast','tone','seed'] as const){const v=patch[key];if(v===undefined)continue;const min=key==='tone'?-100:0,max=key==='seed'?4294967295:100;if(!Number.isFinite(v)||v<min||v>max)throw new Error('Wash '+key+' is outside the native slider range.');next[key]=v;}
 if(patch.noise_scale!==undefined){if(!Number.isFinite(patch.noise_scale)||patch.noise_scale<0||patch.noise_scale>100)throw new Error('Wash noise scale must be 0–100.');next.noiseScale=patch.noise_scale;}
 if(patch.colour)next.colour=patch.colour;
 if(patch.placement){const placement=patch.placement as GarmentWash['placement'];next.placement=placement;next.views={front:{...base.views.front,placement},back:{...base.views.back,placement}};}
 return normaliseWashProcess(next);
}
