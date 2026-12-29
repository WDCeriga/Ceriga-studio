import {IMAGE_FILTERS,imageFilterControls,lookStack,MAX_LOOKS,SYSTEM_LOOKS,type ImageFilterId} from '../imageFilters';
import {canUseInkWear,usesOuterInkFade} from '../artworkInkWear';
import {textEffectControls,shapeEffectControls,TEXT_EFFECTS,SHAPE_EFFECTS,type TextEffectId} from '../textEffects';
import {ARTWORK_NATIVE_PROPERTIES} from '../artworkNativeControls';
import {nativeBrushControls} from './artworkNativeOps';
import {artworkFinishCapabilities} from './artworkFinishOps';
import {effectiveArtworkFinish} from '../artworkFinishes';
import {productionOptions} from '../artworkProduction';
import type {DesignElement} from '../../components/builder/PrintStudioEditor';
import type {ArtworkResult,ArtworkScene} from './artworkOps';
import {groupDesignLayers,ungroupDesignLayer} from '../designGroups';
import {createBoolean} from '../booleanArtwork';
import {gatherForCombine,isSplit,splitCombine,type CombineOperation} from '../../components/builder/artwork-engine/geometry/combine';
import {applyOverlap,type OverlapMode} from '../../components/builder/artwork-engine/geometry/overlapModes';
import {readyTextOutlines} from '../textOutlines';
import {createWarpSettings,type WarpPreset} from '../warpGeometry';
import {validQuad} from '../designGeometry';
import {studioShapeDefaults} from '../studioShapePresets';
import {createRepeat,updateRepeat,releaseRepeat,type RepeatMode} from '../../components/builder/artwork-engine/geometry/repeat';
import {createBlend,updateBlend,releaseBlend} from '../../components/builder/artwork-engine/geometry/blend';
import {DEFAULT_FADE,BLEND_MODES} from '../../components/builder/artwork-engine/geometry/fade';
import type {ShapePathNode} from '../shapeGeometry';
import {artworkClipPaths} from '../artworkClipping';
import {drawnShapeList} from './drawArtwork';
import {duplicateTogether} from '../studioArtwork';

export type AdvancedArtworkArgs={
 operation:'duplicate'|'flip'|'group'|'ungroup'|'combine'|'repeat'|'release-repeat'|'blend'|'release-blend'|'warp'|'perspective'|'path'|'mask'|'fade'|'overlap';
 overlap?:OverlapMode;overlap_colour?:string;
 id?:string;ids?:string[];combine?:CombineOperation;repeat_mode?:RepeatMode;count?:number;span?:number;gap?:number;steps?:number;
 warp_preset?:WarpPreset;bend?:number;horizontal?:number;vertical?:number;reset?:boolean;
 quad?:{x:number;y:number}[];nodes?:ShapePathNode[];closed?:boolean;fill?:string;stroke?:string;stroke_width?:number;
 x?:number;y?:number;width?:number;height?:number;fade_angle?:number;fade_start?:number;fade_end?:number;blend_mode?:string;
 flip_x?:boolean;flip_y?:boolean;
};
const lookup=(elements:DesignElement[],id?:string)=>{const item=elements.find(row=>row.id===id);if(!item)throw new Error('Read the artwork state and choose an existing object id.');if(item.locked)throw new Error('Unlock this object first.');return item;};
export function artworkControls(elements:DesignElement[],id:string,effect?:string,strokeId?:string){
 const item=elements.find(row=>row.id===id);if(!item)throw new Error('Choose an existing artwork object.');
 if(item.type==='image'&&effect&&effect!=='faded'){if(!IMAGE_FILTERS.some(row=>row.id===effect))throw new Error('Choose an image look from the design state.');return {id:item.id,type:item.type,look:effect,settings:imageFilterControls(effect as ImageFilterId),current:item.imageFilter};}
 const catalogue=usesOuterInkFade(item)?SHAPE_EFFECTS.filter(row=>row.id==='faded'):item.type==='text'?TEXT_EFFECTS:SHAPE_EFFECTS;if(effect&&!catalogue.some(row=>row.id===effect))throw new Error('Choose an available native artwork effect.');const effectIds=effect?[effect]:usesOuterInkFade(item)?['faded']:[...new Set(['faded','distressed','rough-edges','vintage-print',...(item.textEffects??item.shapeEffects??[]).map(row=>row.type)])];
 const strokeDetail=strokeId?item.inkWear?.find(stroke=>stroke.id===strokeId):undefined;if(strokeId&&!strokeDetail)throw new Error('Choose an existing painted wear stroke.');
 return {...(item.type==='image'?{image_looks:{order:'first to last; edits preserve the supplied source image',maximum:MAX_LOOKS,stack:lookStack(item.imageFilter).map((look,index)=>({index,...look,controls:imageFilterControls(look.id)})),available:IMAGE_FILTERS.filter(row=>!SYSTEM_LOOKS.includes(row.id)),edit:'Use apply_image_filter with index to update a layer; add:true adds a new look. Inspect the requested look with get_artwork_controls effect:<id> for its controls.',areas:'Each layer can have its own selected area; use the manual image area controls or the matching apply_image_filter area argument. Outside stays unchanged.'}}:{}),stroke_detail:strokeDetail,mask_candidates:elements.filter(row=>row.id!==item.id&&!row.hidden&&!row.locked&&['shape','customArea','group','text'].includes(row.type)&&(row.side??'front')===(item.side??'front')).map(row=>({id:row.id,name:row.layerName,type:row.type})),mask_semantics:'id is the ink/content; ids are the UNION of editable vector silhouettes. Mask sources retain their own visible backing. Reset releases the clip.',id:item.id,type:item.type,locked:item.locked,...(item.type==='group'?{shapes:drawnShapeList(item),edit_shapes:'Use edit_drawn_shapes with these shape ids.'}:{}),painted_ink_wear:item.inkWear?.map(stroke=>({id:stroke.id,mode:stroke.mode,radius:stroke.radius,strength:stroke.strength,softness:stroke.softness,point_count:stroke.points.length,bounds:{left:Math.min(...stroke.points.map(p=>p.x)),top:Math.min(...stroke.points.map(p=>p.y)),right:Math.max(...stroke.points.map(p=>p.x)),bottom:Math.max(...stroke.points.map(p=>p.y))}})),ink_wear_brushes:{modes:['fade','abrasion','cracks','restore','reset','remove'],edit_existing:'Provide stroke_id to edit in place; remove deletes one stroke, reset clears all. Restore only affects local painted wear.',size_percent:[1,60],strength:[0,100],softness:[0,100],coordinates:'normalized object-local 0–1'},effects:(item.textEffects??item.shapeEffects??[]).map(({source,...row})=>row),effect_controls:canUseInkWear(item)?Object.fromEntries(effectIds.map(id=>[id,(item.type==='text'?textEffectControls:shapeEffectControls)(id as TextEffectId)])):undefined,native_properties:ARTWORK_NATIVE_PROPERTIES.filter(row=>row.types.includes(item.type)).map(row=>({...row,value:(item as unknown as Record<string,unknown>)[row.key]})),brush_controls:['shape','drawing'].includes(item.type)?nativeBrushControls(item):undefined,print_method:item.printMethod,finish:effectiveArtworkFinish(item)??null,finish_controls:artworkFinishCapabilities,available_print_methods:productionOptions(item).filter(row=>row.available),warp:item.warp,perspective:item.perspective,path:item.shapePath,repeat:item.artworkRepeat,blend:item.artworkBlend,fade:item.artworkFade,blend_mode:item.artworkBlendMode,masks:item.clipToArtworkIds??(item.clipToArtworkId?[item.clipToArtworkId]:[]),children:item.children?.map(row=>({id:row.id,type:row.type,name:row.layerName})),trace:item.imageTrace?{settings:item.imageTrace.settings,palette:item.imageTrace.palette}:undefined};
}
/** These operations are the manual editor's own native group/geometry generators. */
export async function editAdvancedArtwork(elements:DesignElement[],scene:ArtworkScene,args:AdvancedArtworkArgs):Promise<ArtworkResult>{
 const ids=args.ids??(args.id?[args.id]:[]),selected=ids.map(id=>lookup(elements,id));
 if(selected.some(row=>(row.side??'front')!==(selected[0]?.side??'front')))throw new Error('Choose objects on the same garment side.');
 const id=crypto.randomUUID();
 let next=elements,selectedId=args.id;
 if(args.operation==='duplicate'){if(!selected.length)throw new Error('Choose at least one source object.');const copies=duplicateTogether(selected);next=[...elements,...copies];selectedId=copies[0].id;}
 else if(args.operation==='group'){const chosen=new Set(ids);if(elements.some(row=>[...(row.clipToArtworkIds??(row.clipToArtworkId?[row.clipToArtworkId]:[])),...(row.cutOut?.ids??[])].some(mask=>chosen.has(row.id)!==chosen.has(mask))))throw new Error('Group the clipped or cut content together with everything that clips or cuts it, so it all stays editable.');next=groupDesignLayers(elements,ids,id);selectedId=id;}
 else if(args.operation==='ungroup'){lookup(elements,args.id);next=ungroupDesignLayer(elements,args.id!,()=>crypto.randomUUID());selectedId=undefined;}
 else if(args.operation==='combine'){
  if(!args.combine)throw new Error('Choose a combine operation.');
  let base=elements;
  if(selected.some(row=>row.type==='text')){const [{outlineTextForCombine},{loadFontLibrary}]=await Promise.all([import('../../components/builder/artwork-engine/geometry/combine'),import('../../components/builder/printsStudio/designLibrary')]);base=await outlineTextForCombine(elements,ids,loadFontLibrary());}
  base=gatherForCombine(base,ids);
  if(isSplit(args.combine)){const made=splitCombine(base,ids,args.combine,()=>crypto.randomUUID());return {elements:made.elements,selectedId:made.created[made.created.length-1],summary:'Split into editable shapes',data:{ids:made.created,editable:true}};}
  next=createBoolean(base,ids,args.combine,id);selectedId=id;
 }
 else if(args.operation==='overlap'){
  if(!args.overlap)throw new Error('Choose what happens where they cross.');
  const [{loadFontLibrary}]=await Promise.all([import('../../components/builder/printsStudio/designLibrary')]),result=await applyOverlap(elements,ids,args.overlap,{gap:args.gap,colour:args.overlap_colour,fonts:loadFontLibrary()});
  await readyTextOutlines(result.elements,loadFontLibrary());
  const pieces=result.elements.filter(row=>!elements.some(old=>old.id===row.id)).map(row=>row.id);
  return {elements:result.elements,selectedId:result.selectedId,summary:'Set how the artwork overlaps',data:{overlap:args.overlap,overlap_piece_ids:pieces,live:true,editable:true}};
 }
 else if(args.operation==='repeat'){
  const source=lookup(elements,args.id);
  if(!source.artworkRepeat){if(!args.repeat_mode)throw new Error('Choose a repeat mode.');next=createRepeat(elements,source.id,args.repeat_mode,id);selectedId=id;}
  const group=lookup(next,selectedId);
  const settings={...(args.repeat_mode?{mode:args.repeat_mode}:{}),...(args.count!==undefined?{count:args.count}:{}),...(args.span!==undefined?{span:args.span}:{}),...(args.gap!==undefined?{gap:args.gap}:{})};
  next=next.map(row=>row.id===group.id?updateRepeat(group,{settings}):row);
 }
 else if(args.operation==='blend'){
  let group=args.id?lookup(elements,args.id):undefined;
  if(!group?.artworkBlend){next=createBlend(elements,ids,id,scene.unitsPerCm);selectedId=id;group=lookup(next,id);}
  next=next.map(row=>row.id===group!.id?updateBlend(group!,args.steps===undefined?{}:{mode:'steps',steps:args.steps}):row);
 }
 else if(args.operation==='path'){
  if(!args.nodes||args.nodes.length<(args.closed?3:2)||args.nodes.length>128)throw new Error('Provide 2–128 native pen nodes (at least three for a closed path).');
  const source=args.id?lookup(elements,args.id):undefined;if(source&&source.type!=='shape')throw new Error('Pen nodes can edit a vector shape, not replace text or a photograph.');
  const item:DesignElement={...(source??{...studioShapeDefaults('custom-polygon'),id,type:'shape',content:'custom-path',x:args.x??scene.area.x+scene.area.width/2,y:args.y??scene.area.y+scene.area.height/2,width:args.width??Math.min(20*scene.unitsPerCm,scene.area.width*.65),height:args.height??Math.min(20*scene.unitsPerCm,scene.area.height*.65),rotation:0,side:scene.side}),content:'custom-path',shapeGeometry:'bounds',shapePath:{closed:args.closed??false,nodes:args.nodes},shapeFilled:args.closed===true,...(args.fill?{shapeFillColor:args.fill}:{}),...(args.stroke?{shapeStrokeColor:args.stroke}:{}),borderWidth:args.stroke_width??source?.borderWidth??1.5};
  selectedId=item.id;next=source?elements.map(row=>row.id===item.id?item:row):[...elements,item];
 }
 else{
  const source=lookup(elements,args.id);let patch:Partial<DesignElement>={};
  if(args.operation==='flip'){if(args.flip_x===undefined&&args.flip_y===undefined)throw new Error('Choose a flip direction.');patch={...(args.flip_x!==undefined?{flipHorizontal:args.flip_x}:{}),...(args.flip_y!==undefined?{flipVertical:args.flip_y}:{})};}
  else if(args.operation==='release-repeat'){if(!source.artworkRepeat)throw new Error('Choose a live repeat group.');patch=releaseRepeat(source);}
  else if(args.operation==='release-blend'){if(!source.artworkBlend)throw new Error('Choose a live blend group.');patch=releaseBlend(source);}
  else if(args.operation==='warp'){patch={warp:args.reset?undefined:{...(source.warp??createWarpSettings()),mode:'preset',...(args.warp_preset?{preset:args.warp_preset==='rise'?'climb' as const:args.warp_preset}:{}),...(args.bend!==undefined?{bend:args.bend}:{}),...(args.horizontal!==undefined?{horizontalDistortion:args.horizontal}:{}),...(args.vertical!==undefined?{verticalDistortion:args.vertical}:{})}};}
  else if(args.operation==='perspective'){if(!args.reset&&(!args.quad||!validQuad(args.quad)))throw new Error('Perspective needs four clockwise, non-crossing normalized corners.');patch={perspective:args.reset?undefined:args.quad as DesignElement['perspective'],turn3d:undefined};}
  else if(args.operation==='mask'){if(!args.reset&&(!ids.length||ids.some(maskId=>maskId===source.id)||selected.some(row=>(row.side??'front')!==(source.side??'front'))))throw new Error('Choose separate mask objects on the same side.');if(!args.reset){if(selected.some(row=>!['shape','customArea','group','text'].includes(row.type)))throw new Error('Masks need words or vector shapes. Expand its trace first.');const maskIds=ids;await readyTextOutlines([{...source,clipToArtworkId:undefined,clipToArtworkIds:maskIds},...selected]);const reaches=(id:string,target:string,seen=new Set<string>()):boolean=>{if(id===target)return true;if(seen.has(id))return false;seen.add(id);const row=elements.find(e=>e.id===id);return (row?.clipToArtworkIds??(row?.clipToArtworkId?[row.clipToArtworkId]:[])).some(next=>reaches(next,target,seen));};if(ids.some(id=>reaches(id,source.id)))throw new Error('Clipping masks cannot form a cycle.');if(!artworkClipPaths({...source,clipToArtworkIds:ids},elements).length)throw new Error('The mask has no editable vector contours.');}patch={clipToArtworkId:args.reset?undefined:ids[0],clipToArtworkIds:args.reset?undefined:[...new Set(ids)],clipToRegionKey:undefined,artworkClipPaths:undefined,layerOrderExplicit:true};}
  else if(args.operation==='fade'){if(args.blend_mode&&!BLEND_MODES.includes(args.blend_mode as typeof BLEND_MODES[number]))throw new Error('Choose a native blend mode.');patch={artworkFade:args.reset?undefined:{...DEFAULT_FADE,...source.artworkFade,...(args.fade_angle!==undefined?{angle:args.fade_angle}:{}),...(args.fade_start!==undefined?{start:args.fade_start}:{}),...(args.fade_end!==undefined?{end:args.fade_end}:{})},...(args.blend_mode?{artworkBlendMode:args.blend_mode as DesignElement['artworkBlendMode']}:{})};}
  else throw new Error('Choose an available native artwork operation.');
  next=elements.map(row=>row.id===source.id?{...row,...patch}:row);
 }
 return {elements:next,selectedId,summary:`Updated native artwork ${args.operation}`,data:{id:selectedId,editable:true}};
}

export async function traceArtwork(elements:DesignElement[],args:{id:string;colours?:number;detail?:number;smooth?:number;ignore_white?:boolean;expand?:boolean},signal:AbortSignal):Promise<ArtworkResult>{
 const item=lookup(elements,args.id);if(item.type!=='image')throw new Error('Choose an uploaded image to trace.');
 const tracing=await import('../imageTracing');
 let trace=item.imageTrace;
 if(!args.expand||!trace){const pixels=await tracing.tracePixels(item.content),width=pixels.width,height=pixels.height,settings={...tracing.TRACE_DEFAULTS,...trace?.settings,...(args.colours!==undefined?{colours:args.colours}:{}),...(args.detail!==undefined?{detail:args.detail}:{}),...(args.smooth!==undefined?{smooth:args.smooth}:{}),...(args.ignore_white!==undefined?{ignoreWhite:args.ignore_white}:{})};const result=await tracing.runTraceWorker(pixels,settings,'trace',undefined,signal);trace={sourceImage:item.content,settings,svg:result.svg,palette:tracing.tracePalette(result.svg),width,height};}
 const traced={...item,imageTrace:trace};const next=args.expand?tracing.expandTrace(traced):traced;
 return {elements:elements.map(row=>row.id===item.id?next:row),selectedId:item.id,summary:args.expand?'Expanded the native vector trace':'Created an editable native image trace',data:{id:item.id,vector_trace:true,requires_visual_review:true}};
}
