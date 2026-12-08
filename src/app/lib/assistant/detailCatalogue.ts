import {GARMENT_DETAIL_OPTIONS} from '../../data/garmentDetails';
/** Use native variants relevant to this preset; never advertise trouser trims on a tank. */
export function assistantDetailCatalogue(family:string,view:'front'|'back'){
 return Object.fromEntries(Object.entries(GARMENT_DETAIL_OPTIONS).filter(([type])=>{
  if(family==='hoodie')return type!=='utility';
  if(family==='trousers')return type!=='hoodDetail';
  return ['pocket','zip','button','patch',...(family==='tank'?['utility']:[])].includes(type);
 }).map(([type,options])=>[type,options.filter(option=>{
  if(type==='utility')return family==='tank'?option.id.startsWith('tank-')&&(view==='back'||option.id!=='tank-back-mesh'):option.id.startsWith('trouser-');
  if(type==='pocket'&&family!=='trousers')return !option.id.startsWith('trouser-');
  if(type==='pocket'&&family==='trousers')return option.id.startsWith('trouser-')||option.id.startsWith('pocket-');
  return true;
 }).map(option=>({id:option.id,label:option.label}))]));
}
