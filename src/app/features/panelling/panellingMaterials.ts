import {fabricCategoryForPart,type FabricPart} from '../../data/garmentFabrics';
import type {PanelRegion,PanellingSeam} from './panellingTypes';
import polygonClipping,{type MultiPolygon,type Pair} from 'polygon-clipping';

/** Topology paths contain linear closed rings, including holes. Keep the actual faces,
 * not their outer point lists, when comparing a refreshed fabric boundary. */
export function faceGeometry(panel:PanelRegion):MultiPolygon{
 let result:MultiPolygon=[];
 for(const match of panel.path.matchAll(/M([^Z]+)Z/gi)){
  const numbers=match[1].match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi)?.map(Number)??[];
  const ring:Pair[]=[];for(let i=0;i+1<numbers.length;i+=2)ring.push([numbers[i],numbers[i+1]]);
  if(ring.length<3)continue;ring.push(ring[0]);
  result=result.length?polygonClipping.xor(result,[[ring]]):[[ring]];
 }
 return result;
}
const geometryArea=(geometry:MultiPolygon)=>geometry.reduce((sum,polygon)=>sum+polygon.reduce((total,ring,i)=>{
 const area=Math.abs(ring.reduce((a,p,j)=>{const q=ring[(j+1)%ring.length];return a+p[0]*q[1]-q[0]*p[1]},0)/2);
 return total+(i?-area:area);
},0),0);

/** Re-sampling after a hem/preview change can change a face's seam-side signature.
 * Transfer only unambiguous overlapping assignments within the same piece/fit/view.
 * Existing assignments always win. When a seam was added, moved or removed, a panel cut out of a
 * coloured one keeps its colour, fabric and opening, but not its name. */
export function retainRefreshedPanelAssignments<T extends {partColors?:Partial<Record<string,string>>;panellingPanelColours?:Record<string,string>;panellingOpenings?:Record<string,string>;panellingNames?:Record<string,string>;fabricAssignments?:import('../../data/garmentFabrics').FabricAssignments}>(state:T,before:PanelRegion[],after:PanelRegion[],seamsChanged=false):T{
 const colours={...state.partColors},panels={...state.panellingPanelColours},fabrics={...state.fabricAssignments?.assignments},openings={...state.panellingOpenings},names={...state.panellingNames};let changed=false;
 const old=before.filter(p=>p.seamIds.length>0).map(panel=>({panel,geometry:faceGeometry(panel)}));
 for(const panel of after.filter(p=>p.seamIds.length>0)){
  const geometry=faceGeometry(panel),area=geometryArea(geometry);if(area<4)continue;
  const matches=old.filter(p=>p.panel.parentId===panel.parentId&&p.panel.fit===panel.fit&&p.panel.view===panel.view).map(p=>({...p,coverage:geometryArea(polygonClipping.intersection(geometry,p.geometry))/area})).sort((a,b)=>b.coverage-a.coverage);
  const best=matches[0];if(!best||best.coverage<.85||(matches[1]&&best.coverage-matches[1].coverage<.1))continue;
  for(const [target,source] of [[colours,state.partColors],[panels,state.panellingPanelColours],[fabrics,state.fabricAssignments?.assignments],[openings,state.panellingOpenings],...(seamsChanged?[]:[[names,state.panellingNames] as const])] as const){
   if(target[panel.id]||!source?.[best.panel.id])continue;target[panel.id]=source[best.panel.id]!;changed=true;
  }
 }
 return changed?{...state,partColors:colours,panellingPanelColours:panels,...(Object.keys(openings).length?{panellingOpenings:openings}:{}),...(Object.keys(names).length?{panellingNames:names}:{}),...(state.fabricAssignments?{fabricAssignments:{...state.fabricAssignments,assignments:fabrics}}:{})}:state;
}

/** Seam panels keep stable topology IDs and inherit their source piece until assigned. */
export function withPanellingFabricParts(parts:FabricPart[],panels:PanelRegion[]):FabricPart[]{
 const result=[...parts];
 for(const panel of panels.filter(panel=>panel.seamIds.length>0&&!panel.opening)){
  if(result.some(part=>part.id===panel.id))continue;
  const parent=parts.find(part=>part.id===panel.parentId);
  result.push({id:panel.id,label:`${parent&&panel.label.startsWith(panel.parentId+' ')?(parent.label+panel.label.slice(panel.parentId.length)).replace(/\bpanel panel (\d+)$/i,'panel $1'):panel.label} · ${panel.view==='back'?'Back':'Front'}`,role:'panel',parentId:panel.parentId,materialCategory:parent?fabricCategoryForPart(parent):undefined,interior:parent?.interior});
 }
 return result;
}
/** Removing a panel removes its separating seams; it never cuts a hole in the garment. */
export function seamsWithoutPanel(seams:PanellingSeam[],panel:PanelRegion):PanellingSeam[]{
 const ids=new Set(panel.seamIds.flatMap(id=>[id,id.replace(/:mirror$/,'')]));
 const groups=new Set(seams.filter(seam=>ids.has(seam.id)).map(seam=>seam.mirrorGroupId).filter(Boolean));
 return seams.filter(seam=>!ids.has(seam.id)&&!(seam.mirrorGroupId&&groups.has(seam.mirrorGroupId)));
}

export function inPanellingScope(item:{fit?:string;view?:'front'|'back'},fit:string,view:'front'|'back',legacyFit:string){return (item.fit??legacyFit)===fit&&(item.view??'front')===view;}
export function scopedPanelId(fit:string,view:'front'|'back',id:string){return `${view}:${encodeURIComponent(fit)}:${id}`;}

/** Adopt geometry-keyed assignments once when opening projects made before stable seam-face IDs. */
export function adoptPanellingAssignments<T extends {partColors?:Partial<Record<string,string>>;panellingPanelColours?:Record<string,string>;panellingOpenings?:Record<string,string>;panellingNames?:Record<string,string>;fabricAssignments?:import('../../data/garmentFabrics').FabricAssignments}>(state:T,panels:PanelRegion[],legacyFit:string):T{
 let changed=false;const colours={...state.partColors},panelColours={...state.panellingPanelColours},fabrics={...state.fabricAssignments?.assignments};
 for(const panel of panels){if(!panel.legacyId)continue;const aliases=[panel.legacyId];if(panel.fit===legacyFit)aliases.push(panel.legacyId.replace((panel.view??'front')+':'+encodeURIComponent(panel.fit)+':',(panel.view??'front')+':'));
  for(const [target,source] of [[colours,state.partColors],[panelColours,state.panellingPanelColours],[fabrics,state.fabricAssignments?.assignments]] as const){if(target[panel.id])continue;const alias=aliases.find(id=>source?.[id]);if(alias){target[panel.id]=source![alias]!;changed=true;}}
 }
 return changed?{...state,partColors:colours,panellingPanelColours:panelColours,...(state.fabricAssignments?{fabricAssignments:{...state.fabricAssignments,assignments:fabrics}}:{})}:state;
}

/** Which panel on one side each copied panel on the other side came from, seen through the garment. */
export function matchOtherSide(from:PanelRegion[],to:PanelRegion[],axis:number):[string,string][]{
 const flipped=from.filter(panel=>panel.seamIds.length>0).map(panel=>({panel,geometry:faceGeometry(panel).map(polygon=>polygon.map(ring=>ring.map(([x,y]):Pair=>[2*axis-x,y])))}));
 return to.filter(panel=>panel.seamIds.length>0).flatMap(panel=>{
  const geometry=faceGeometry(panel),area=geometryArea(geometry);if(area<4)return [];
  const best=flipped.map(row=>({id:row.panel.id,share:geometryArea(polygonClipping.intersection(geometry,row.geometry))/Math.max(area,geometryArea(row.geometry))})).sort((a,b)=>b.share-a.share)[0];
  return best&&best.share>.6?[[panel.id,best.id] as [string,string]]:[];
 });
}
