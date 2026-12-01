import type {BuilderState} from '../pages/Builder';
import {fitMeasurements} from './builderMeasurementDefaults';
import type {UserOrder} from '../data/userOrders';
import {resolveMeasurementGuides} from '../components/builder/measurementGuides';
import {resolveGarmentSvgType} from '../data/tshirtLayerAssets';

/** The submitted snapshot is independent of the mutable project and includes displayed defaults. */
export function builderOrderSnapshot(state:BuilderState,defaultPrintMethod='DTG'):NonNullable<UserOrder['specifications']>{
 const defaults=fitMeasurements[state.fit||'regular']??fitMeasurements.regular;
 const guides=resolveMeasurementGuides(resolveGarmentSvgType(state.garmentType)??'tshirt',state.tshirtAssetSelection);
 const measurements=Object.fromEntries([...new Set([...guides.map(guide=>guide.id),...Object.keys(state.measurements??{})])].map(key=>[key,Object.fromEntries(['xs','s','m','l','xl','xxl'].map(size=>[size,state.measurements?.[key]?.[size]||defaults[key]?.[size]||'0']))]));
 const layers=(items:BuilderState['prints'],fallbackMethod?:string)=>items.map(({content,locked,id,...layer},index)=>({...layer,id:id||String(index+1),method:layer.printMethod??fallbackMethod,...(layer.type==='text'?{text:content}:{filePosition:index+1})}));
 return {
  schemaVersion:2,fit:state.fit||'regular',fabricType:state.fabricType,gsm:Number(state.gsm)||undefined,
  color:state.colors[0]?.hex,colorName:state.colors[0]?.pantone,colours:state.colors,
  measurements,measurementLabels:Object.fromEntries(guides.map(guide=>[guide.id,guide.label])),measurementUnit:'cm',displayMeasurementUnit:state.measurementUnit,
  neckType:state.neckType,sleeveType:state.sleeveType,sleeveLength:state.sleeveLength,
  hemType:state.hemType,cuffType:state.cuffType,pocketType:state.pocketType,zipType:state.zipType,
  fadingType:state.fadingType,stitchingType:state.stitchingType,stitchingColor:state.stitchingColor,
  neckTrimColor:state.neckTrimColor,sleeveTrimColor:state.sleeveTrimColor,cuffTrimColor:state.cuffTrimColor,pocketTrimColor:state.pocketTrimColor,
  extraDetails:{...state.extraDetails},detailPositions:state.detailPositions,
  labelType:state.labelType,labelColor:state.labelColor,packagingType:state.packagingType,packagingColor:state.packagingColor,
  labels:layers(state.labels),packaging:layers(state.packaging),decoration:layers(state.prints,defaultPrintMethod),
  printZone:{width:state.printZoneWidth,height:state.printZoneHeight,unit:'design-px'},
  garmentAssets:state.tshirtAssetSelection,garmentTransforms:state.tshirtLayerTransforms,
  constructionDetails:[state.hemType&&state.hemType+' hem',state.cuffType&&state.cuffType+' cuffs',state.pocketType&&state.pocketType!=='none'?state.pocketType+' pocket':undefined,state.zipType&&state.zipType!=='none'?state.zipType+' zip':undefined,state.fadingType,state.stitchingType].filter((value):value is string=>!!value&&value!=='none'),
  requiredCapabilities:[...new Set(state.prints.map(layer=>layer.printMethod||defaultPrintMethod))],
 };
}

/** Keep original artwork as files, not inline base64 inside the order JSON. */
export async function builderArtworkFiles(state:BuilderState):Promise<File[]>{
 const files:File[]=[];
 for(const [role,layers]of [['artwork',state.prints],['label',state.labels],['packaging',state.packaging]] as const){
  for(const [index,layer]of layers.entries()){
   if(layer.type!=='image')continue;
   if(!/^(data:|blob:)/.test(layer.content))throw Error('Artwork could not be prepared. Reattach the image before submitting.');
   const response=await fetch(layer.content);if(!response.ok)throw Error('Artwork could not be prepared. Reattach the image before submitting.');
   const blob=await response.blob();const extensions:Record<string,string>={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/svg+xml':'svg','image/gif':'gif'};
   const extension=extensions[blob.type];if(!extension)throw Error('This artwork file type is not supported.');
   files.push(new File([blob],`${role}-${index+1}.${extension}`,{type:blob.type}));
  }
 }
 return files;
}
