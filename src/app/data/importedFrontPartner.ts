import type { ImportedGarment } from './importedGarment';
import { backPartsByPlace } from './importedBackMatch';

/** The front part a back part of an uploaded garment mirrors: its estimate source, the same id or name, else the same kind of part. Same side first. */
export function importedFrontPartner(garment:ImportedGarment,backId:string){
  const back=garment.parts.find(part=>part.id===backId);if(!back||back.view!=='back')return undefined;
  const label=(part:{userFacingName?:string;name?:string})=>part.userFacingName||part.name||'';
  const core=(value:string)=>value.toLowerCase().replace(/\((front|back)\)/g,'').replace(/\b(image[- ])?(left|right|front|back|centre|center)\b/g,'').replace(/\s+/g,' ').trim();
  const side=(part:{id:string;userFacingName?:string;name?:string})=>{const text=(part.id+' '+label(part)).toLowerCase();return /\bleft\b|-l\b|-left\b/.test(text)?'l':/\bright\b|-r\b|-right\b/.test(text)?'r':''};
  // A peak is only at the front: nothing on the back takes its colour, unless the back has one too.
  const peak=(part:{semanticType?:string;userFacingName?:string;name?:string})=>/\b(peak|visor|bill)\b/i.test(`${part.semanticType??''} ${label(part)}`);
  const fronts=garment.parts.filter(part=>part.view!=='back'&&part.colorable!==false&&(peak(back)||!peak(part)));
  const placed=()=>{const id=backPartsByPlace(garment).get(back.id);return id&&fronts.some(front=>front.id===id)?id:undefined;};
  const sameSide=(list:typeof fronts)=>list.find(front=>side(front)===side(back))??list[0];
  // A back drawn from the turned front: where a part sits says which front part it is, whatever left or right it was named.
  const turned=garment.manifest.backView?.inference?.mirrored?placed():undefined;if(turned)return turned;
  const exact=fronts.find(front=>front.id===back.estimatedFromPartId)??fronts.find(front=>front.id.replace(/^front[:-]/,'')===back.id.replace(/^back[:-]/,''));
  if(exact)return exact.id;
  const byPlace=placed();if(byPlace)return byPlace;
  const byName=fronts.filter(front=>Boolean(core(label(front)))&&core(label(front))===core(label(back)));
  if(byName.length)return sameSide(byName)?.id;
  const byKind=fronts.filter(front=>front.semanticType===back.semanticType&&front.builderCategory===back.builderCategory&&!['zip','button','rivet','label','decoration','pocket'].includes(front.semanticType));
  return byKind.length?sameSide(byKind)?.id:undefined;
}
