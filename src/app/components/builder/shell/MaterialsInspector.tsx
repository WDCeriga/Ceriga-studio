import {preserveHemEdgeWear} from '../../../data/hemEdgeWear';
import {BuilderEmptyState} from './BuilderEmptyState';
import {ArtworkColourwayMatrix} from './ArtworkColourwayMatrix';
import {InteriorMaterialEditor} from './InteriorMaterialEditor';
import {suggestedColourReference} from '../../../data/colourReferences';
import {MaterialSelect} from './MaterialSelect';
import {FabricBlendEditor} from './FabricBlendEditor';
import {FabricLookEditor} from './FabricLookEditor';
import {RibWidthControl} from './RibWidthControl';
import {MaterialColourBrowser} from './MaterialColourBrowser';

import {useEffect,useState} from 'react';

import {Search,Check,Plus,Trash2,ArrowRight,RotateCcw,Link2,Unlink,Shuffle,Palette,Layers,Pipette} from 'lucide-react';

import {FABRIC_LIBRARY,FABRIC_PRESETS,applyFabricPreset,setCategoryFabric,fabricCategoryForPart,assignFabric,resolvePartFabric,setGarmentFabric,initializeFabricDefaults,resetPartFabric,setRibWidth,setFabricGroupLinked,fabricTargets,type FabricAssignments,type FabricPart} from '../../../data/garmentFabrics';

import {preloadFabricScanSurfaces,fabricScanSurface} from '../../../lib/fabricTextureScans';

import {type FabricTextureIntensity} from '../../../data/fabricTextureIntensity';

import {resolveGarmentColours,type GarmentColourDefaults} from '../../../data/garmentMaterialColours';

import {type TshirtHemStyles} from '../../../data/tshirtHemStyles';

import {beginMaterialDrag,MATERIAL_DRAG_TYPE,type MaterialDrop} from '../materialDrop';

import './materials.css';

export type MaterialTool='Fabric & colour'|'Part materials'|'Colourways'|'Fabric library'|'Fabric blend';

export const MATERIAL_TOOLS:MaterialTool[]=['Fabric & colour','Part materials','Colourways','Fabric library','Fabric blend'];

type ColourState={artworkSlotOverrides?:import('../../../lib/artworkColourSlots').ArtworkSlotOverrides;colors:{hex:string;pantone:string}[];partColors?:Partial<Record<string,string>>;colourDefaults?:GarmentColourDefaults;tshirtHemStyles?:TshirtHemStyles;neckTrimColor?:string;sleeveTrimColor?:string;cuffTrimColor?:string;pocketTrimColor?:string;stitchingColor?:string};

export type SavedColourway={id:string;name:string;design:ColourState};

export type MaterialsState=ColourState&{studioArtwork?:import('../PrintStudioEditor').DesignElement[];neckFinish?:'ribbed'|'clean'|'raw';fabricAssignments?:FabricAssignments;fabricTextureIntensity?:FabricTextureIntensity;fabricType?:string;gsm?:string;materialSpecs?:Record<string,string>;savedColourways?:SavedColourway[];activeColourwayId?:string};

export const restoreColourway=(row:SavedColourway,currentHems?:MaterialsState['tshirtHemStyles']):Partial<MaterialsState>=>({artworkSlotOverrides:undefined,colourDefaults:undefined,neckTrimColor:undefined,sleeveTrimColor:undefined,cuffTrimColor:undefined,pocketTrimColor:undefined,stitchingColor:undefined,...row.design,tshirtHemStyles:preserveHemEdgeWear(row.design.tshirtHemStyles,currentHems),activeColourwayId:row.id});
export const captureColourway=(s:ColourState):ColourState=>JSON.parse(JSON.stringify({artworkSlotOverrides:s.artworkSlotOverrides,colors:s.colors,partColors:s.partColors??{},colourDefaults:s.colourDefaults,tshirtHemStyles:s.tshirtHemStyles,neckTrimColor:s.neckTrimColor,sleeveTrimColor:s.sleeveTrimColor,cuffTrimColor:s.cuffTrimColor,pocketTrimColor:s.pocketTrimColor,stitchingColor:s.stitchingColor}));

const trendCollections = {
  'fashion-2026-27': {
    label: '2026–2027',
  },
} as const;

type TrendCollectionId = keyof typeof trendCollections;
type MaterialPalette = {
  name: string;
  family: string;
  colours: string[];
  collection?: TrendCollectionId;
};

const palettes: MaterialPalette[] = [

 {name:'Ink & oat',family:'Neutrals',colours:['#242B32','#E9E2D5','#9B9B91','#F7F4ED']},

 {name:'Graphite study',family:'Greys',colours:['#34363B','#787C82','#C5C7CA','#EFEFEC']},

 {name:'Coastal blue',family:'Tonal',colours:['#304C65','#6F92AA','#B7CED7','#E5EDF0']},

 {name:'Forest floor',family:'Tonal',colours:['#344B3D','#6F8264','#A9B59A','#E7E5D7']},

 {name:'Clay & cream',family:'Earth',colours:['#A55742','#E8D7BE','#6E715B','#353A33']},

 {name:'Indigo & rust',family:'Contrast',colours:['#303F63','#C56A42','#E8DFCF','#738594']},

 {name:'Burgundy club',family:'Contrast',colours:['#622F40','#E9DCC5','#8E9E86','#313C39']},

 {name:'Lilac haze',family:'Tonal',colours:['#736482','#A99AB6','#D1C7DC','#F0EBEF']},

 {name:'Sport archive',family:'Contrast',colours:['#173F40','#E8C86C','#EDE8DA','#B65B47']},

 {name:'Sandstone',family:'Earth',colours:['#B6A085','#E7DDCC','#70624F','#EEECE4']},

 {name:'Soft pistachio',family:'Tonal',colours:['#727A52','#BAC39A','#E3E5C9','#F2F0E3']},

 {name:'Black & white',family:'Greys',colours:['#202124','#F4F2ED','#8D9095','#D5D6D6']},

 ...[
   {name:'Espresso & linen',family:'Neutrals',colours:['#40302B','#E9DFCF','#9D8070','#F6F0E6']},
   {name:'Canvas & putty',family:'Neutrals',colours:['#E5DCCD','#978D7E','#C7B9A4','#514840']},
   {name:'Midnight & bone',family:'Neutrals',colours:['#252C3A','#EAE5D9','#78818E','#B8A893']},
   {name:'Mushroom & chalk',family:'Neutrals',colours:['#8C7E74','#F1ECE3','#C4B7A9','#4C4440']},
   {name:'Cocoa & shell',family:'Neutrals',colours:['#654C45','#EBDAD4','#A78376','#F7EFE7']},

   {name:'Coal & ash',family:'Greys',colours:['#252626','#929491','#BDBFBA','#F2F1ED']},
   {name:'Pewter & frost',family:'Greys',colours:['#676E76','#D9E0E3','#A4ADB6','#373E46']},
   {name:'Cement & charcoal',family:'Greys',colours:['#A8A49D','#3F3D3B','#D5D1C9','#7F7B75']},
   {name:'Silver & smoke',family:'Greys',colours:['#D0D2D3','#55595E','#93989D','#F2F3F2']},

   {name:'Washed denim',family:'Tonal',colours:['#456384','#9BB6CC','#6F8EAD','#DDE9F0']},
   {name:'Juniper mist',family:'Tonal',colours:['#3D5C57','#8EABA0','#63877B','#D8E5DB']},
   {name:'Dusty rose',family:'Tonal',colours:['#995F6E','#D5A7B0','#B98291','#F2DDE0']},
   {name:'Deep plum',family:'Tonal',colours:['#453047','#9E7996','#704F70','#E1CFDF']},
   {name:'Butter & honey',family:'Tonal',colours:['#EFE0A2','#A98236','#D5B763','#F8EFCE']},

   {name:'Olive & flax',family:'Earth',colours:['#555B37','#DED2AC','#96986D','#3A3D2D']},
   {name:'Brick & tobacco',family:'Earth',colours:['#8B493D','#B58B61','#DDC4A3','#50382E']},
   {name:'Dune & moss',family:'Earth',colours:['#C5AB87','#646A49','#EADCC4','#807052']},
   {name:'Ochre & umber',family:'Earth',colours:['#B48A44','#594437','#DFC9A1','#F2E6D3']},
   {name:'Terracotta & shale',family:'Earth',colours:['#A96855','#52615B','#DDB49B','#E5DFCF']},

   {name:'Track red & navy',family:'Contrast',colours:['#263450','#B33E3D','#EDE8DA','#7B8DA3']},
   {name:'Cobalt & citron',family:'Contrast',colours:['#304DAC','#D7DB78','#E9EEF7','#202B52']},
   {name:'Aubergine & mint',family:'Contrast',colours:['#4F354F','#AFD1BB','#EAE0E9','#796A8C']},
   {name:'Petrol & tangerine',family:'Contrast',colours:['#254F59','#DD8950','#EDE4D1','#6F9A9B']},
   {name:'Berry & butter',family:'Contrast',colours:['#963F60','#F0D887','#DDB0BA','#553448']},
 ].map((palette): MaterialPalette => ({ ...palette, collection: 'fashion-2026-27' })),
];

const swatches=['#F4F1EA','#D8C8AE','#B8B5AE','#777C82','#252A30','#1F3B50','#5E80B2','#8DA8B0','#3D5747','#9CA57E','#C79357','#AD5947','#743C4E','#AA91AE','#D9B3B3','#E8C65F'];

const cleanColour=(v:string)=>/^#[a-f0-9]{6}$/i.test(v);

function FabricSwatch({fabricId}:{fabricId:string}){const fabric=FABRIC_LIBRARY.find(f=>f.id===fabricId);const [ready,setReady]=useState(0);useEffect(()=>{if(!fabric)return;let live=true;preloadFabricScanSurfaces([{fabric}]).then(()=>{if(live)setReady(n=>n+1)}).catch(()=>{});return()=>{live=false}},[fabricId]);const source=fabric?fabricScanSurface(fabric):undefined;return <span className="material-fabric-swatch" data-ready={ready} style={{backgroundImage:source?`url(${source.image})`:undefined}}/>}


export function palettePlacementPatch(state:MaterialsState,parts:FabricPart[],colours:string[],count:number,placement:string):Partial<MaterialsState>{
 const specs=state.materialSpecs??{};
 if(!colours.length)return {};
const chosen=colours.slice(0,Math.max(1,count)),pc:Partial<Record<string,string>>={};for(const p of parts){let index=0;if(placement==='Waistband & cuffs'){if(p.role==='waistband')index=1;if(p.role==='cuff'||p.role==='hem')index=2;if(p.role==='pocket')index=3}else if(placement==='Pockets & trims'){if(p.role==='pocket')index=1;if(p.role==='waistband')index=2;if(p.role==='cuff'||p.role==='hem')index=3}else if(placement==='Sleeves & neck'){if(p.role==='sleeve')index=1;if(p.role==='neck'||p.role==='hood')index=2;if(p.role==='cuff'||p.role==='hem')index=3}else if(placement==='Hems & neck'){if(p.role==='cuff'||p.role==='hem'||p.role==='waistband')index=1;if(p.role==='neck'||p.role==='hood')index=2;if(p.role==='pocket')index=3}else if(placement==='Asymmetric'){if(/left/i.test(p.id+' '+p.label))index=1;if(/right/i.test(p.id+' '+p.label))index=2;if(p.role==='neck'||p.role==='hood')index=3}if(index)pc[p.id]=chosen[index%chosen.length]}

 if (parts.some(part => part.role === 'hood') && pc.hood) pc.neck = pc.hood;
 const hems:TshirtHemStyles|undefined=state.tshirtHemStyles?JSON.parse(JSON.stringify(state.tshirtHemStyles)):undefined;

 // Explicit trim colours must follow the new colourway as well as the main fabric parts.

 if(hems?.editing?.global)delete hems.editing.global.color;
 for(const region of Object.values(hems?.editing?.regions??{}))delete region.color;

 const references={...specs};for(const key of Object.keys(references))if(key.startsWith('colour:'))delete references[key];for(const part of parts)references['colour:'+part.id]=suggestedColourReference(pc[part.id]??chosen[0]);return {materialSpecs:references,activeColourwayId:undefined,colors:[{hex:chosen[0],pantone:suggestedColourReference(chosen[0])}],partColors:pc,colourDefaults:undefined,tshirtHemStyles:hems,neckTrimColor:undefined,sleeveTrimColor:undefined,cuffTrimColor:undefined,pocketTrimColor:undefined};
}
export function MaterialsInspector({ribbedPartIds=[],tankTop=false,constructionColours,activeView='front',deletablePartIds=[],onDeletePart,removedParts=[],onRestorePart,state,parts,partMap,tool,onTool,onChange,selectedId,onSelect,onApply,onBrush,garmentType,notes,onNotes,technical,onTechnical}:{ribbedPartIds?:string[];tankTop?:boolean;constructionColours?:React.ReactNode;activeView?:'front'|'back';deletablePartIds?:string[];onDeletePart?:(id:string)=>void;removedParts?:{key:string;label:string}[];onRestorePart?:(key:string)=>void;state:MaterialsState;parts:FabricPart[];partMap:React.ReactNode;tool:MaterialTool;onTool:(tool:MaterialTool)=>void;onChange:(patch:Partial<MaterialsState>)=>void;selectedId:string|null;onSelect:(id:string|null)=>void;onApply:(partId:string,material:MaterialDrop,both:boolean)=>void;onBrush:(material:MaterialDrop|null)=>void;garmentType:string;notes:string;onNotes:(v:string)=>void;technical:boolean;onTechnical:(v:boolean)=>void}){

 const trousers=parts.some(part=>part.group==='legs');
 const palettePlacements=trousers?['Waistband & cuffs','Pockets & trims','Asymmetric']:tankTop?['Hems & neck','Asymmetric']:['Sleeves & neck','Hems & neck','Asymmetric'];
 const [pickerRequest,setPickerRequest]=useState(0);
 const [mapExpanded,setMapExpanded]=useState(false);
 const [expandedParts,setExpandedParts]=useState<string[]>([]);

 const [query,setQuery]=useState(''),[category,setCategory]=useState('All'),[family,setFamily]=useState('All'),[placement,setPlacement]=useState(palettePlacements[0]),[count,setCount]=useState(3),[hex,setHex]=useState(state.colors[0]?.hex??'#5E80B2'),[weightUnit,setWeightUnit]=useState('GSM'),[notice,setNotice]=useState(''),[target,setTarget]=useState('garment');

 const assignments=initializeFabricDefaults(garmentType,state.fabricAssignments),main=FABRIC_LIBRARY.find(f=>f.id===assignments.garmentDefault)??FABRIC_LIBRARY[0],selected=parts.find(p=>p.id===selectedId),body=state.colors[0]?.hex??'#FFFFFF',saved=state.savedColourways??[],specs=state.materialSpecs??{};

 const targets=fabricTargets(parts,assignments).filter(target=> {
   const part = parts.find(candidate => candidate.id === target.id);
   return !part?.interior || part.hoodieColour === 'hood-inside';
 });
 const selectedColour = selected?.hoodieColour
   ? resolveGarmentColours(parts, body, state.partColors, state.colourDefaults)[selected.id]
   : selectedId ? state.partColors?.[selectedId] ?? body : body;
 const pairParts=(part:FabricPart,linked:boolean)=>{if(!part.group)return;const group=part.group,unlinked=new Set(state.colourDefaults?.unlinkedGroups??[]);if(linked)unlinked.delete(group);else unlinked.add(group);let fabrics=setFabricGroupLinked(assignments,parts,group,linked);const colours={...state.partColors};if(linked){const fabric=resolvePartFabric(assignments,part,parts);if(fabric)fabrics=assignFabric(fabrics,parts,part.id,fabric.id);for(const p of parts.filter(p=>p.group===group))colours[p.id]=state.partColors?.[part.id]??body}const nextSpecs={...specs};if(linked){const recipe=specs['blendPart:'+part.id];for(const member of parts.filter(p=>p.group===group)){if(recipe){nextSpecs['blendPart:'+member.id]=recipe;try{nextSpecs['recipe:'+member.label]=JSON.parse(recipe).blendRecipe}catch{}}else{delete nextSpecs['blendPart:'+member.id];delete nextSpecs['recipe:'+member.label]}}}onChange({materialSpecs:nextSpecs,fabricAssignments:fabrics,partColors:colours,colourDefaults:{...state.colourDefaults,unlinkedGroups:[...unlinked]}});setTarget(linked?'group:'+group:part.id)};


 useEffect(()=>{const part=parts.find(p=>p.id===selectedId),group=part?.group&&!assignments.unlinkedGroups.includes(part.group)?targets.find(t=>t.id==='group:'+part.group):undefined;const id=group?.id??selectedId??'garment';setTarget(id);if(selectedId)setExpandedParts(previous=>previous.includes(id)?previous:[...previous,id])},[selectedId]);

 useEffect(()=>{setHex(selectedColour)},[selectedId,selectedColour]);

 const ribTargets=parts.filter(p=>['neck','cuff','waistband'].includes(p.role));
 const ribPresetActive=Boolean(specs.ribPresetSnapshot)||(garmentType==='tshirt'&&state.neckFinish==='ribbed'&&state.tshirtHemStyles?.sleeve==='ribbed'&&ribTargets.length>0&&ribTargets.every(p=>resolvePartFabric(assignments,p,parts)?.id==='rib-1x1'));
 const toggleRibPreset=()=>{const rib=parts.filter(p=>['neck','cuff','waistband'].includes(p.role));const nextSpecs={...specs};if(ribPresetActive){let previous:any;if(specs.ribPresetSnapshot){try{previous=JSON.parse(specs.ribPresetSnapshot)}catch{previous=null}}if(!previous)previous={fabricAssignments:{assignments:Object.fromEntries(rib.map(p=>[p.id,main.id]))},neckFinish:'clean',tshirtHemStyles:{sleeve:'normal',editing:{regions:Object.fromEntries(rib.filter(p=>p.role==='cuff').map(p=>[p.id,{finish:'normal'}]))}}};const next={...assignments,assignments:{...assignments.assignments}},regions={...state.tshirtHemStyles?.editing?.regions};for(const p of rib){const prior=previous.fabricAssignments?.assignments?.[p.id],priorFabric=FABRIC_LIBRARY.find(f=>f.id===prior),plainFabric=main.category==='Rib'?'single-jersey':main.id;next.assignments[p.id]=priorFabric&&priorFabric.category!=='Rib'?priorFabric.id:plainFabric;if(p.role==='cuff'){const old=previous.tshirtHemStyles?.editing?.regions?.[p.id];regions[p.id]={...regions[p.id],...old,finish:old?.finish==='none'?'none':'normal'}}}delete nextSpecs.ribPresetSnapshot;onChange({materialSpecs:nextSpecs,fabricAssignments:next,...(garmentType==='tshirt'?{neckFinish:previous.neckFinish==='raw'?'raw':'clean',tshirtHemStyles:{...state.tshirtHemStyles,sleeve:'normal',editing:{...state.tshirtHemStyles?.editing,regions}}}:{})});setNotice('Ribbing removed from neck and cuffs');return}nextSpecs.ribPresetSnapshot=JSON.stringify({fabricAssignments:assignments,neckFinish:state.neckFinish,tshirtHemStyles:state.tshirtHemStyles});let next=assignments;for(const p of rib)next=assignFabric(next,parts,p.id,'rib-1x1');const regions={...state.tshirtHemStyles?.editing?.regions};for(const p of rib.filter(p=>p.role==='cuff'))regions[p.id]={...regions[p.id],finish:'ribbed'};onChange({materialSpecs:nextSpecs,fabricAssignments:next,...(garmentType==='tshirt'?{neckFinish:'ribbed' as const,tshirtHemStyles:{...state.tshirtHemStyles,sleeve:'ribbed' as const,editing:{...state.tshirtHemStyles?.editing,regions}}}:{})});setNotice('Ribbed neck and cuffs applied to the garment')};
 const colourKey=JSON.stringify(captureColourway(state));



 useEffect(()=>{if(!notice)return;const t=setTimeout(()=>setNotice(''),2500);return()=>clearTimeout(t)},[notice]);

 const changeSpec=(key:string,value:string)=>onChange({materialSpecs:{...specs,[key]:value}});

 const setColourReference=(reference:string,colour?:string)=>{if(target==='garment'){onChange({colors:[{hex:colour??(cleanColour(hex)?hex:body),pantone:reference}]});return}const next={...specs,['colour:'+target]:reference};for(const id of targets.find(t=>t.id===target)?.partIds??(selectedId?[selectedId]:[]))next['colour:'+id]=reference;onChange({materialSpecs:next})};
 const applyColour=(colour:string)=>{setHex(colour);if(!cleanColour(colour))return;if(target==='garment')onChange({colors:[{hex:colour,pantone:state.colors[0]?.pantone||suggestedColourReference(colour)}]});else{const t=targets.find(t=>t.id===target);if(t)onApply(t.partIds[0],{kind:'colour',colour},t.partIds.length>1);else if(selectedId)onApply(selectedId,{kind:'colour',colour},false)};setNotice('Colour applied')};

 const applyFabric=(id:string)=>{const f=FABRIC_LIBRARY.find(f=>f.id===id);if(!f)return;const ids=target==='garment'?parts.filter(p=>!p.interior).map(p=>p.id):targets.find(t=>t.id===target)?.partIds??(selectedId?[selectedId]:[]);let next=target==='garment'?setGarmentFabric(assignments,id):assignments;for(const partId of ids)next=assignFabric(next,parts,partId,id);const nextSpecs={...specs};for(const partId of ids){delete nextSpecs['blendPart:'+partId];const label=parts.find(p=>p.id===partId)?.label;if(label)delete nextSpecs['recipe:'+label]}if(target==='garment'){for(const key of ['blendFirst','blendSecond','blendPercent','blendRecipe'])delete nextSpecs[key];nextSpecs.composition=f.composition}onChange({fabricAssignments:next,materialSpecs:nextSpecs,...(target==='garment'?{fabricType:f.name,gsm:String(f.gsm)}:{})});setNotice(`${f.name} applied to ${target==='garment'?'whole garment':targets.find(t=>t.id===target)?.label??'selected part'}`)};

 const drag=(e:React.DragEvent,material:MaterialDrop)=>{e.dataTransfer.setData(MATERIAL_DRAG_TYPE,JSON.stringify(material));e.dataTransfer.effectAllowed='copy'};

 const applyPalette=(colours:string[])=>{onChange(palettePlacementPatch(state,parts,colours,count,placement));setNotice('Palette applied to garment')};

 const save=()=>{if(saved.length>=3)return;const id=crypto.randomUUID();onChange({savedColourways:[...saved,{id,name:`Colourway ${saved.length+1}`,design:captureColourway(state)}],activeColourwayId:id});setNotice('Colourway saved')};

 const pickPart=(id:string)=>{setTarget(id);const t=targets.find(t=>t.id===id);onSelect(id==='garment'?null:t?.partIds[0]??id)};

 const activeFabric=target==='garment'?main:selected?resolvePartFabric(assignments,selected,parts)??main:main;
 const ribTarget=(target==='garment'?ribbedPartIds:targets.find(t=>t.id===target)?.partIds??(selectedId?[selectedId]:[])).filter(id=>ribbedPartIds.includes(id));
 const fabricGrid=<><div className="material-search"><Search size={15}/><input aria-label="Search fabrics" placeholder="Search fabrics" value={query} onChange={e=>setQuery(e.target.value)}/></div><div className="material-filter" aria-label="Fabric categories">{['All','Jersey','Sweatshirt','Rib','Woven','Technical','Textured knit'].map(c=><button key={c} aria-pressed={category===c} onClick={()=>setCategory(c)}>{c}</button>)}</div><div className="material-fabric-grid">{FABRIC_LIBRARY.filter(f=>(category==='All'||f.category===category)&&`${f.name} ${f.composition}`.toLowerCase().includes(query.toLowerCase())).map(f=><button key={f.id} className="material-fabric-card" draggable={false} onPointerDown={e=>beginMaterialDrag(e,{kind:'fabric',fabricId:f.id})} aria-pressed={activeFabric.id===f.id} onClick={()=>applyFabric(f.id)}><FabricSwatch fabricId={f.id}/><span><strong>{f.name}</strong><small>{f.gsm} GSM</small></span>{activeFabric.id===f.id&&<Check className="material-card-check" size={14}/>}</button>)}</div>{!FABRIC_LIBRARY.some(f=>(category==='All'||f.category===category)&&`${f.name} ${f.composition}`.toLowerCase().includes(query.toLowerCase()))&&<BuilderEmptyState title="No fabrics found" description="Try another fabric name or choose a different category."/>}</>;

 return <div className="materials-editor"><header className="materials-heading"><span className="builder-eyebrow">MATERIAL STUDIO</span><h2>{tool}</h2><p>{({'Fabric & colour':'Set the main fabric and colour. Drag any swatch onto a piece.','Part materials':'Give each piece its own fabric and colour.','Colourways':'Save colour combinations, or start from a palette.','Fabric library':'Choose a fabric, or drag one onto a piece.','Fabric blend':'Mix two fabrics into one recipe.'} as Record<string,string>)[tool]??'Choose fabrics and colours.'}</p></header><div role="status" className="material-notice" aria-live="polite">{notice}</div>

 {tool!=='Fabric blend'&&tool!=='Fabric & colour'&&tool!=='Part materials'&&<button className="material-target-summary" aria-expanded={mapExpanded} onClick={()=>setMapExpanded(v=>!v)}><span>Apply to <strong>{target==='garment'?'Main fabric / body':targets.find(t=>t.id===target)?.label??selected?.label}</strong></span><span>{mapExpanded?'Done':'Change'}</span></button>}

 {(tool==='Fabric blend'||tool==='Fabric & colour'||tool==='Part materials'||mapExpanded)&&<> <details open className="material-section-disclosure"><summary>Apply to<small>{target==='garment'?'Whole garment':targets.find(t=>t.id===target)?.label??selected?.label}</small></summary><section className="material-part-map" aria-label="Choose garment section"><div className="material-map-header"><span>{activeView==='front'?'Front':'Back'} view</span><button aria-pressed={target==='garment'} onClick={()=>pickPart('garment')}>Whole garment</button></div><div className="material-map-drawing">{partMap}</div><div className="material-map-selection"><span className="material-map-dot"/><span><small>Selected</small><strong>{target==='garment'?'Whole garment':targets.find(t=>t.id===target)?.label??selected?.label??'Choose a piece'}</strong></span></div><p className="material-map-hint">{target==='garment'?'Applies to every piece. Custom panel colours stay.':'Applies to this piece only.'}</p><div className="material-map-targets"><span className="material-map-group-label">Garment pieces</span><div className="material-map-parts">{targets.filter(t=>(!t.partIds.some(id=>/^(front|back)[:-]/.test(id))||t.partIds.some(id=>new RegExp('^'+activeView+'[:-]').test(id)))&&!parts.find(p=>p.id===t.id)?.parentId&&!(t.partIds.length===1&&t.group&&!assignments.unlinkedGroups.includes(t.group)&&targets.some(g=>g.id==='group:'+t.group))&&(t.partIds.length>1||parts.find(p=>p.id===t.id)?.hoodieColour==='hood-inside'||['body','neck','hem','waistband','hood','pocket'].includes(parts.find(p=>p.id===t.id)?.role??''))).map(t=><button key={t.id} data-material-map-hit={t.partIds[0]} aria-pressed={target===t.id} onClick={()=>pickPart(t.id)}>{t.label}</button>)}</div>{parts.some(part=>part.role==='panel'&&part.parentId)&&<><span className="material-map-group-label">Seam panels / {activeView==='front'?'Front':'Back'}</span><div className="material-map-parts material-seam-parts">{targets.filter(t=>{const part=parts.find(p=>p.id===t.id);return part?.role==='panel'&&part.parentId&&(!part.id.startsWith('front:')&&!part.id.startsWith('back:')||part.id.startsWith(activeView+':'))}).map(t=><button key={t.id} data-material-map-hit={t.partIds[0]} aria-pressed={target===t.id} onClick={()=>pickPart(t.id)}>{t.label.replace(/ · (Front|Back)$/,'')}</button>)}</div></>}</div>{selected?.group&&<button className="material-map-link" aria-pressed={!assignments.unlinkedGroups.includes(selected.group)} onClick={()=>pairParts(selected,assignments.unlinkedGroups.includes(selected.group!))}>{assignments.unlinkedGroups.includes(selected.group)?<Unlink size={14}/>:<Link2 size={14}/>} {assignments.unlinkedGroups.includes(selected.group)?'Link paired parts':'Paired parts linked'}</button>}</section></details>

</>}



 {tool==='Fabric blend'&&<details open className="material-section-disclosure"><summary>Blend recipe</summary><FabricBlendEditor specs={specs} assignments={assignments} onChange={onChange} parts={parts} targetId={target} targetLabel={target==='garment'?'whole garment':targets.find(t=>t.id===target)?.label??selected?.label??'selected part'} partIds={target==='garment'?[]:targets.find(t=>t.id===target)?.partIds??(selectedId?[selectedId]:[])}/></details>}
 {tool==='Fabric & colour'&&<><details open className="material-section-disclosure"><summary>{target==='garment'?'Main fabric':'Selected fabric'}</summary><section className="material-main-card"><FabricSwatch fabricId={activeFabric.id}/><div><span className="builder-eyebrow">{target==='garment'?'MAIN FABRIC':'SELECTED PIECE'}</span><h3>{activeFabric.name}</h3><p>{target==='garment'?specs.composition||main.composition:activeFabric.composition}</p><small>{target==='garment'?state.gsm||main.gsm:activeFabric.gsm} GSM · {activeFabric.drape}</small></div><button aria-label="Browse fabric library" onClick={()=>onTool('Fabric library')}><ArrowRight size={18}/></button></section>{target==='garment'&&<div className="material-spec-row"><label>Composition<input aria-label="Fabric composition" value={specs.composition??main.composition} onChange={e=>changeSpec('composition',e.target.value)}/></label><label title="Fabric weight in grams per square metre (GSM). Higher numbers usually mean heavier fabric; the feel also depends on the knit or weave.">Fabric weight<div className="material-weight"><input aria-label="Fabric weight" inputMode="decimal" value={weightUnit==='GSM'?state.gsm??String(main.gsm):String(Math.round(Number(state.gsm||main.gsm)/33.906*100)/100)} onChange={e=>{const n=Number(e.target.value);if(Number.isFinite(n)&&n>=0)onChange({gsm:weightUnit==='GSM'?e.target.value:String(Math.round(n*33.906))})}}/><MaterialSelect aria-label="Weight unit" value={weightUnit} onChange={e=>setWeightUnit(e.target.value)}><option>GSM</option><option>oz/yd²</option></MaterialSelect></div></label></div>}</details><RibWidthControl label={target==='garment'?'All ribbed parts':targets.find(t=>t.id===target)?.label??selected?.label??'Selected part'} partIds={ribTarget} widths={assignments.ribWidths} onChange={pitch=>onChange({fabricAssignments:setRibWidth(assignments,ribTarget,pitch)})}/><details open className="material-colour-section material-section-disclosure"><summary>Colour</summary><div className="material-section-title material-palette-link"><button onClick={()=>onTool('Colourways')}>Explore palettes <ArrowRight size={13}/></button></div><div className="material-colour-entry"><button type="button" className="material-colour-open" aria-label="Pick material colour" title="Click to open the colour picker, or drag onto the garment" style={{background:cleanColour(hex)?hex:body}} draggable={false} onPointerDown={e=>beginMaterialDrag(e,{kind:'colour',colour:cleanColour(hex)?hex:body})} onClick={()=>setPickerRequest(n=>n+1)}><Pipette size={13}/></button><input aria-label="Colour hex" value={hex} onChange={e=>setHex(e.target.value)} onBlur={()=>{if(hex.toLowerCase()!==selectedColour.toLowerCase())applyColour(hex)}} onKeyDown={e=>{if(e.key==='Enter')applyColour(hex)}}/>{!cleanColour(hex)&&<small>Use #RRGGBB</small>}</div><MaterialColourBrowser pickRequest={pickerRequest} value={cleanColour(hex)?hex:body} onChange={applyColour} onReference={setColourReference}/><label>Colour reference<input aria-label="Pantone or lab-dip reference" placeholder="e.g. PANTONE 19-4052 TCX" value={(target==='garment'?state.colors[0]?.pantone:specs['colour:'+target]??(selectedId?specs['colour:'+selectedId]:''))||''} onChange={e=>setColourReference(e.target.value)}/></label><p className="material-caption">Optional. Add the Pantone or lab-dip code from your own swatch book; the factory matches to it.</p><button className="material-wide-button" onClick={()=>onChange({partColors:{},colourDefaults:undefined,neckTrimColor:undefined,sleeveTrimColor:undefined,cuffTrimColor:undefined,pocketTrimColor:undefined})}><Link2 size={14}/>Match all parts to body</button></details><details className="material-disclosure"><summary>Preview settings</summary><label>Texture strength <output>{state.fabricTextureIntensity?.garment??40}%</output><input aria-label="Texture strength" type="range" min="0" max="100" value={state.fabricTextureIntensity?.garment??40} onChange={e=>onChange({fabricTextureIntensity:{...state.fabricTextureIntensity,garment:Number(e.target.value)}})}/></label>{selectedId&&<><label className="material-checkbox"><input type="checkbox" checked={state.fabricTextureIntensity?.parts?.[selectedId]===undefined} onChange={e=>{const next={...state.fabricTextureIntensity?.parts};if(e.target.checked)delete next[selectedId];else next[selectedId]=state.fabricTextureIntensity?.garment??40;onChange({fabricTextureIntensity:{...state.fabricTextureIntensity,parts:next}})}}/>Selected part follows garment texture</label>{state.fabricTextureIntensity?.parts?.[selectedId]!==undefined&&<label>Selected part texture<input aria-label="Selected part texture strength" type="range" min="0" max="100" value={state.fabricTextureIntensity.parts[selectedId]} onChange={e=>onChange({fabricTextureIntensity:{...state.fabricTextureIntensity,parts:{...state.fabricTextureIntensity?.parts,[selectedId]:Number(e.target.value)}}})}/></label>}</>}<label className="material-checkbox"><input type="checkbox" checked={technical} onChange={e=>onTechnical(e.target.checked)}/>Clean technical view</label></details><FabricLookEditor fabric={FABRIC_LIBRARY.find(f=>f.id===activeFabric.id)??activeFabric} assignments={assignments} onChange={next=>onChange({fabricAssignments:next})}/></>}

 {tool==='Fabric library'&&<><section className="material-recommendations"><strong>Recommended for {garmentType==='tshirt'?'T-shirts':garmentType}</strong><div>{FABRIC_LIBRARY.filter(f=>(garmentType==='tshirt'?['single-jersey','interlock-jersey','pique']:garmentType==='hoodie'||trousers?['french-terry','heavyweight-fleece','brushed-fleece']:['cotton-twill','denim-twill','nylon-taslan']).includes(f.id)).map(f=><button key={f.id} onClick={()=>applyFabric(f.id)}>{f.name}</button>)}</div></section><details open className="material-section-disclosure"><summary>Fabric library</summary>{fabricGrid}</details><details className="material-disclosure"><summary>Selected fabric details</summary><p>{activeFabric.structure}</p><p>{activeFabric.composition} · {activeFabric.stretch} stretch · {activeFabric.thickness} weight</p></details></>}

 {tool==='Part materials'&&<><p className="material-caption">Linked pairs change together.</p><div className="material-part-list">{targets.filter(t=>t.partIds.length>1||!parts.find(p=>p.id===t.id)?.group).map(t=>{const p=parts.find(p=>p.id===t.partIds[0])!,f=resolvePartFabric(assignments,p,parts)??main,linked=Boolean(p.group&&!assignments.unlinkedGroups.includes(p.group));return <details className="material-part-card" key={t.id} open={expandedParts.includes(t.id)}><summary data-material-map-hit={p.id} onClick={event=>{event.preventDefault();setExpandedParts(previous=>previous.includes(t.id)?previous.filter(id=>id!==t.id):[...previous,t.id]);onSelect(p.id);setTarget(t.id)}}><FabricSwatch fabricId={f.id}/><span>{t.label}<small>{f.name}{linked?' · Linked':''}</small></span><i style={{background:state.partColors?.[p.id]??body}}/>{deletablePartIds.includes(p.id)&&onDeletePart&&<button className="material-delete-panel" aria-label={'Delete '+p.label} title="Remove panel seams and merge adjoining fabric" onClick={event=>{event.preventDefault();event.stopPropagation();onDeletePart(p.id)}}><Trash2 size={14}/></button>}</summary><div className="material-group-editor">{(linked?[p]:parts.filter(p=>t.partIds.includes(p.id))).map(member=><div key={member.id}><label>{linked?'Paired fabric':member.label}<MaterialSelect aria-label={`Fabric for ${member.label}`} value={resolvePartFabric(assignments,member,parts)?.id??main.id} onChange={e=>onApply(member.id,{kind:'fabric',fabricId:e.target.value},linked)}>{FABRIC_LIBRARY.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</MaterialSelect></label><input type="color" aria-label={`Colour for ${member.label}`} value={state.partColors?.[member.id]??body} onChange={e=>onApply(member.id,{kind:'colour',colour:e.target.value},linked)}/><button aria-label={`Reset ${member.label} fabric`} onClick={()=>onChange({fabricAssignments:resetPartFabric(assignments,parts,member.id)})}><RotateCcw size={13}/></button></div>)}{p.group&&<button className="material-wide-button" onClick={()=>pairParts(p,!linked)}>{linked?<Link2 size={13}/>:<Unlink size={13}/>} {linked?'Unlink left & right':'Pair left & right'}</button>}</div></details>})}</div>{removedParts.length>0&&onRestorePart&&<div className="material-removed-parts"><p className="material-caption">Removed</p>{removedParts.map(part=><button key={part.key} className="material-wide-button" onClick={()=>onRestorePart(part.key)}><RotateCcw size={13}/> Restore {part.label.toLowerCase()}</button>)}</div>}<button className="material-wide-button material-rib-toggle" aria-pressed={ribPresetActive} onClick={toggleRibPreset}>{ribPresetActive&&<Check size={13}/>}{trousers?'Use rib on waistband & cuffs':'Use rib on neck & cuffs'}{ribPresetActive&&<span>On · click to undo</span>}</button></>}

 {tool==='Colourways'&&<><ArtworkColourwayMatrix state={state} onChange={onChange}/><details open className="material-saved material-section-disclosure"><summary>Your colourways</summary><div className="material-section-title"><span>{saved.length} / 3</span></div><div className="material-saved-grid">{saved.map(c=><div key={c.id} data-active={state.activeColourwayId===c.id}><button aria-label={`Load ${c.name}`} onClick={()=>onChange(restoreColourway(c,state.tshirtHemStyles))}><span className="material-palette-strip">{[...new Set([c.design.colors[0]?.hex,...Object.values(c.design.partColors??{})])].filter(Boolean).slice(0,4).map((colour,i)=><i key={i} style={{background:colour}}/>)}</span></button><input aria-label={`Name ${c.name}`} value={c.name} onChange={e=>onChange({savedColourways:saved.map(s=>s.id===c.id?{...s,name:e.target.value}:s)})}/><button aria-label={`Delete ${c.name}`} onClick={()=>onChange({savedColourways:saved.filter(s=>s.id!==c.id),activeColourwayId:state.activeColourwayId===c.id?undefined:state.activeColourwayId})}><Trash2 size={13}/></button></div>)}{saved.length<3&&<button className="material-save-new" onClick={save}><Plus size={19}/><span>Save current</span></button>}</div>{state.activeColourwayId&&saved.some(c=>c.id===state.activeColourwayId&&JSON.stringify(c.design)!==colourKey)&&<button className="material-wide-button" onClick={()=>{onChange({savedColourways:saved.map(c=>c.id===state.activeColourwayId?{...c,design:captureColourway(state)}:c)});setNotice('Saved colourway updated')}}>Update selected colourway</button>}<p className="material-caption">Save up to three. Select one to load it.</p></details><details open className="material-section-disclosure"><summary>Palette library</summary><div className="material-filter">{['All','Neutrals','Tonal','Greys','Earth','Contrast'].map(f=><button key={f} aria-pressed={family===f} onClick={()=>setFamily(f)}>{f}</button>)}</div><div className="material-palette-settings"><label>Colours<MaterialSelect aria-label="Number of palette colours" value={count} onChange={e=>setCount(Number(e.target.value))}>{[1,2,3,4].map(n=><option key={n}>{n}</option>)}</MaterialSelect></label><label>Placement<MaterialSelect aria-label="Palette placement" value={placement} onChange={e=>setPlacement(e.target.value)}>{palettePlacements.map(p=><option key={p}>{p}</option>)}</MaterialSelect></label></div><div className="material-palette-list">{palettes.filter(p=>family==='All'||p.family===family).map(p=><article key={p.name}><button aria-label={`Apply ${p.name} palette`} onClick={()=>applyPalette(p.colours)}><span className="material-palette-strip">{p.colours.slice(0,count).map(c=><i key={c} style={{background:c}}/>)}</span><span><strong>{p.name}</strong><small>{p.family}</small><ArrowRight size={14}/></span></button><div className="material-palette-drag">{p.colours.slice(0,count).map(c=><button key={c} aria-label={`Drag or apply ${c}`} title={c} style={{background:c}} draggable={false} onPointerDown={e=>beginMaterialDrag(e,{kind:'colour',colour:c})} onClick={()=>applyColour(c)}/>)}</div>{p.collection && <span className="material-trend-tag"><span>Trend edit</span> {trendCollections[p.collection].label}</span>}</article>)}</div></details></>}

 {tool==='Part materials'&&constructionColours}
 {tool==='Part materials'&&<InteriorMaterialEditor assignments={assignments} mainId={main.id} body={body} onChange={next=>onChange({fabricAssignments:next})}/>}
 {tool==='Part materials'&&<FabricLookEditor fabric={FABRIC_LIBRARY.find(f=>f.id===activeFabric.id)??activeFabric} assignments={assignments} onChange={next=>onChange({fabricAssignments:next})}/>}



 </div>

}



export function ColourwayCanvasBar({state,onChange,onOpen}:{state:MaterialsState;onChange:(patch:Partial<MaterialsState>)=>void;onOpen:()=>void}){const saved=state.savedColourways??[];return <div className="material-canvas-colourways" aria-label="Saved colourways">{saved.map(c=><button key={c.id} aria-label={`Preview ${c.name}`} aria-pressed={state.activeColourwayId===c.id} onClick={()=>onChange(restoreColourway(c,state.tshirtHemStyles))}><span>{[...new Set([c.design.colors[0]?.hex,...Object.values(c.design.partColors??{})])].filter(Boolean).slice(0,4).map((v,i)=><i key={i} style={{background:v}}/>)}</span><small>{c.name}</small></button>)}{saved.length<3&&<button className="material-canvas-save" aria-label="Save current colourway" onClick={()=>{const id=crypto.randomUUID();onChange({savedColourways:[...saved,{id,name:`Colourway ${saved.length+1}`,design:captureColourway(state)}],activeColourwayId:id});onOpen()}}><Plus size={17}/><small>Save colourway</small></button>}</div>}
