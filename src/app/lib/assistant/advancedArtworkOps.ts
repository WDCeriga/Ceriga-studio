import {ARTWORK_NATIVE_PROPERTIES} from '../artworkNativeControls';
import {nativeBrushControls} from './artworkNativeOps';
import {artworkFinishCapabilities} from './artworkFinishOps';
import {effectiveArtworkFinish} from '../artworkFinishes';
import {productionOptions} from '../artworkProduction';
import type {DesignElement} from '../../components/builder/PrintStudioEditor';
import type {ArtworkResult,ArtworkScene} from './artworkOps';
import {groupDesignLayers,ungroupDesignLayer} from '../designGroups';
import {createBoolean,type BooleanOperation} from '../booleanArtwork';
import {createWarpSettings,type WarpPreset} from '../warpGeometry';
import {validQuad} from '../designGeometry';
import {studioShapeDefaults} from '../studioShapePresets';
import {createRepeat,updateRepeat,releaseRepeat,type RepeatMode} from '../../components/builder/artwork-engine/geometry/repeat';
import {createBlend,updateBlend,releaseBlend} from '../../components/builder/artwork-engine/geometry/blend';
import {DEFAULT_FADE,BLEND_MODES} from '../../components/builder/artwork-engine/geometry/fade';
import type {ShapePathNode} from '../shapeGeometry';
import {duplicateStudioArtwork} from '../studioArtwork';

export type AdvancedArtworkArgs={
 operation:'duplicate'|'flip'|'group'|'ungroup'|'combine'|'repeat'|'release-repeat'|'blend'|'release-blend'|'warp'|'perspective'|'path'|'mask'|'fade';
 id?:string;ids?:string[];combine?:BooleanOperation;repeat_mode?:RepeatMode;count?:number;span?:number;gap?:number;steps?:number;
 warp_preset?:WarpPreset;bend?:number;horizontal?:number;vertical?:number;reset?:boolean;
 quad?:{x:number;y:number}[];nodes?:ShapePathNode[];closed?:boolean;fill?:string;stroke?:string;stroke_width?:number;
 x?:number;y?:number;width?:number;height?:number;fade_angle?:number;fade_start?:number;fade_end?:number;blend_mode?:string;
 flip_x?:boolean;flip_y?:boolean;
};
const lookup=(elements:DesignElement[],id?:string)=>{const item=elements.find(row=>row.id===id);if(!item)throw new Error('Read the artwork state and choose an existing object id.');if(item.locked)throw new Error('Unlock this object first.');return item;};
export function artworkControls(elements:DesignElement[],id:string){
 const item=elements.find(row=>row.id===id);if(!item)throw new Error('Choose an existing artwork object.');
 return {id:item.id,type:item.type,locked:item.locked,native_properties:ARTWORK_NATIVE_PROPERTIES.filter(row=>row.types.includes(item.type)).map(row=>({...row,value:(item as unknown as Record<string,unknown>)[row.key]})),brush_controls:['shape','drawing'].includes(item.type)?nativeBrushControls(item):undefined,print_method:item.printMethod,finish:effectiveArtworkFinish(item)??null,finish_controls:artworkFinishCapabilities,available_print_methods:productionOptions(item).filter(row=>row.available),warp:item.warp,perspective:item.perspective,path:item.shapePath,repeat:item.artworkRepeat,blend:item.artworkBlend,fade:item.artworkFade,blend_mode:item.artworkBlendMode,masks:item.clipToArtworkIds??(item.clipToArtworkId?[item.clipToArtworkId]:[]),children:item.children?.map(row=>({id:row.id,type:row.type,name:row.layerName})),trace:item.imageTrace?{settings:item.imageTrace.settings,palette:item.imageTrace.palette}:undefined};
}
/** These operations are the manual editor's own native group/geometry generators. */
export async function editAdvancedArtwork(elements:DesignElement[],scene:ArtworkScene,args:AdvancedArtworkArgs):Promise<ArtworkResult>{
 const ids=args.ids??(args.id?[args.id]:[]),selected=ids.map(id=>lookup(elements,id));
 if(selected.some(row=>(row.side??'front')!==(selected[0]?.side??'front')))throw new Error('Choose objects on the same garment side.');
 const id=crypto.randomUUID();
 let next=elements,selectedId=args.id;
 if(args.operation==='duplicate'){if(!selected.length)throw new Error('Choose at least one source object.');const copies=selected.map(row=>duplicateStudioArtwork(row));next=[...elements,...copies];selectedId=copies[0].id;}
 else if(args.operation==='group'){next=groupDesignLayers(elements,ids,id);selectedId=id;}
 else if(args.operation==='ungroup'){lookup(elements,args.id);next=ungroupDesignLayer(elements,args.id!,()=>crypto.randomUUID());selectedId=undefined;}
 else if(args.operation==='combine'){
  if(!args.combine)throw new Error('Choose a combine operation.');
  let base=elements;
  if(selected.some(row=>row.type==='text')){const [{outlineTextForCombine},{loadFontLibrary}]=await Promise.all([import('../../components/builder/artwork-engine/geometry/combine'),import('../../components/builder/printsStudio/designLibrary')]);base=await outlineTextForCombine(elements,ids,loadFontLibrary());}
  next=createBoolean(base,ids,args.combine,id);selectedId=id;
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
  else if(args.operation==='warp'){patch={warp:args.reset?undefined:{...(source.warp??createWarpSettings()),mode:'preset',...(args.warp_preset?{preset:args.warp_preset}:{}),...(args.bend!==undefined?{bend:args.bend}:{}),...(args.horizontal!==undefined?{horizontalDistortion:args.horizontal}:{}),...(args.vertical!==undefined?{verticalDistortion:args.vertical}:{})}};}
  else if(args.operation==='perspective'){if(!args.reset&&(!args.quad||!validQuad(args.quad)))throw new Error('Perspective needs four clockwise, non-crossing normalized corners.');patch={perspective:args.reset?undefined:args.quad as DesignElement['perspective']};}
  else if(args.operation==='mask'){if(!args.reset&&(!ids.length||ids.some(maskId=>maskId===source.id)||selected.some(row=>(row.side??'front')!==(source.side??'front'))))throw new Error('Choose separate mask objects on the same side.');patch={clipToArtworkId:undefined,clipToArtworkIds:args.reset?undefined:ids};}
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
