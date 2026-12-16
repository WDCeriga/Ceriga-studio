import type {PanelRegion} from '../../../features/panelling/panellingTypes';
import {withTshirtSurfaceQuality} from '../../../data/tshirtSurfaceQuality';
import type {NeckFinish} from '../../../data/tshirtNeckFinish';
import type {TshirtHemStyles} from '../../../data/tshirtHemStyles';
import {useMemo} from 'react';
import simplify from 'simplify-js';
import {fabricRings} from '../../../data/regularConstruction';
import type {ResolvedGarmentLayer} from '../../../data/garmentSvgCatalog';
import type {FabricPart} from '../../../data/garmentFabrics';
// Fabric/selection edits reuse the outline instead of flattening a large imported SVG again.
const outlineCache=new Map<string,{rings:ReturnType<typeof fabricRings>;d:string}>();
let outlineBytes=0;
function outline(raw:string){
 const cached=outlineCache.get(raw);if(cached)return cached;
 const rings=fabricRings(raw).filter(r=>r.length>3).map(r=>simplify(r,1,true));
 const result={rings,d:rings.map(r=>'M'+r.map(p=>p.x.toFixed(1)+','+p.y.toFixed(1)).join('L')+'Z').join('')};
 while(outlineCache.size&&(outlineCache.size>=24||outlineBytes+raw.length>8_000_000)){const first=outlineCache.keys().next().value!;outlineBytes-=first.length;outlineCache.delete(first);}
 outlineBytes+=raw.length;
 outlineCache.set(raw,result);return result;
}
export function MaterialPartDiagram({semanticPanels=[],layers,parts,selectedIds,onSelect,fit,neckFinish,hemStyles,tshirt,view}:{semanticPanels?:PanelRegion[];view?:'front'|'back';fit?:string;neckFinish?:NeckFinish;hemStyles?:TshirtHemStyles;tshirt?:boolean;layers:ResolvedGarmentLayer[];parts:FabricPart[];selectedIds:string[];onSelect:(id:string)=>void}){
 const visibleLayers=useMemo(()=>tshirt?withTshirtSurfaceQuality(layers,fit,neckFinish,view??'front',hemStyles):layers,[layers,fit,neckFinish,hemStyles,tshirt,view]);
 const regions=useMemo(()=>visibleLayers.filter(l=>parts.some(p=>p.id===l.id)).map(l=>{return {id:l.id,label:parts.find(p=>p.id===l.id)?.label??l.displayName,...outline(l.svgRaw)}}).filter(r=>r.d),[visibleLayers,parts]);
 const points=regions.flatMap(r=>r.rings.flat()),xs=points.map(p=>p.x),ys=points.map(p=>p.y),left=Math.min(...xs)-35,top=Math.min(...ys)-35,width=Math.max(...xs)-left+35,height=Math.max(...ys)-top+35;
 if(!regions.length)return null;
 return <svg className="material-part-diagram" viewBox={`${left} ${top} ${width} ${height}`} aria-label="Interactive garment section map">{[...regions,...semanticPanels.filter(panel=>panel.seamIds.length>0).map(panel=>({id:panel.id,label:panel.label,d:panel.path}))].map(r=><path key={r.id} data-material-map-hit={r.id} d={r.d} fillRule="evenodd" tabIndex={0} role="button" aria-label={`Select ${r.label} on map`} aria-pressed={selectedIds.includes(r.id)} onClick={()=>onSelect(r.id)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onSelect(r.id)}}}><title>{r.label}</title></path>)}</svg>
}
