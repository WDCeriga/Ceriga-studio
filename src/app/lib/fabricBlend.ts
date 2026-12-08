import {FABRIC_LIBRARY,assignFabric,setGarmentFabric,type FabricAssignments,type FabricPart} from '../data/garmentFabrics';
import {fabricPairReason,blendedComposition} from '../data/fabricCompatibility';

/** Shared by the manual Fabric blend inspector and the assistant. */
export function applyFabricBlend(assignments:FabricAssignments,specs:Record<string,string>,parts:FabricPart[],partIds:string[],firstId:string,secondId:string,percent:number){
 const first=FABRIC_LIBRARY.find(row=>row.id===firstId),second=FABRIC_LIBRARY.find(row=>row.id===secondId);
 if(!first||!second)throw new Error('Choose two existing library fabrics.');
 const reason=fabricPairReason(first,second);if(reason)throw new Error(reason);
 if(!Number.isFinite(percent)||percent<0||percent>100)throw new Error('A blend share must be between 0 and 100.');
 if(partIds.some(id=>!parts.some(part=>part.id===id)))throw new Error('Choose existing garment parts.');
 const winner=percent>=50?first:second;
 const recipe={blendFirst:first.id,blendSecond:second.id,blendPercent:String(percent),blendRecipe:`${percent}% ${first.name} / ${100-percent}% ${second.name}`,composition:blendedComposition(first,second,percent)};
 let next=assignments;const materialSpecs={...specs};
 if(partIds.length){for(const id of partIds){next=assignFabric(next,parts,id,winner.id);materialSpecs['blendPart:'+id]=JSON.stringify(recipe);materialSpecs['recipe:'+parts.find(part=>part.id===id)!.label]=recipe.blendRecipe;}return {materialSpecs,fabricAssignments:next};}
 next=setGarmentFabric(next,winner.id);Object.assign(materialSpecs,recipe);
 for(const part of parts.filter(row=>!row.interior)){next=assignFabric(next,parts,part.id,winner.id);delete materialSpecs['blendPart:'+part.id];delete materialSpecs['recipe:'+part.label];}
 return {materialSpecs,fabricAssignments:next,fabricType:winner.name};
}
