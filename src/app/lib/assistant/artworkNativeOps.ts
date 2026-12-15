import {addInkWear,updateInkWear,type InkWearMode} from '../inkWearBrush';
import {isFabricArtwork} from '../artworkProduction';
import {ArtworkOpError} from './artworkOps';
import type {DesignElement} from '../../components/builder/PrintStudioEditor';
import type {ArtworkResult} from './artworkOps';
import {ARTWORK_NATIVE_PROPERTIES} from '../artworkNativeControls';
import {BRUSH_PRESETS,brushPresetControls,type BrushPreset} from '../drawingBrush';
import {restyleDrawing,clearRestyle,patchDrawingStrokes} from '../drawingRestyle';
import {isPathBrush,pathBrushPatch,clearPathBrush,patchPathBrush} from '../pathBrush';
import {isVolumeBrush} from '../brushVolume';
import {WIDTH_PRESETS} from '../../components/builder/artwork-engine/geometry/widthProfile';
const pick=(elements:DesignElement[],id:string)=>{const item=elements.find(row=>row.id===id);if(!item)throw new ArtworkOpError('Choose an existing artwork id.');if(item.locked)throw new ArtworkOpError('Unlock this artwork first.');return item};
const done=(elements:DesignElement[],next:DesignElement):ArtworkResult=>({elements:elements.map(row=>row.id===next.id?next:row),selectedId:next.id,summary:'Updated native '+next.type+' controls',data:{id:next.id,editable:true}});
export function editArtworkProperties(elements:DesignElement[],args:{id:string;properties?:Record<string,unknown>;width_profile?:string;kerning_pairs?:{index:number;offset:number}[]}):ArtworkResult{
 if(!Object.keys(args.properties??{}).length&&args.width_profile===undefined&&args.kerning_pairs===undefined)throw new ArtworkOpError('Choose a native property to edit.');
 const item=pick(elements,args.id),patch:Partial<DesignElement>={};
 for(const [key,value]of Object.entries(args.properties??{})){const spec=ARTWORK_NATIVE_PROPERTIES.find(row=>row.key===key);if(!spec||!spec.types.includes(item.type))throw new ArtworkOpError(key+' is not a native control for this object.');if(typeof value!==spec.type||spec.type==='number'&&(!Number.isFinite(value)||Number(value)<spec.min!||Number(value)>spec.max!)||spec.choices&&!spec.choices.includes(String(value)))throw new ArtworkOpError('Invalid native value for '+key);(patch as Record<string,unknown>)[key]=value;}
 if(args.width_profile!==undefined){if(item.type!=='shape')throw new ArtworkOpError('Width profiles require a shape/path.');const profile=WIDTH_PRESETS.find(row=>row.id===args.width_profile);if(args.width_profile!=='none'&&!profile)throw new ArtworkOpError('Choose a native width profile.');patch.shapeWidthProfile=profile?{stops:profile.stops.map(stop=>({...stop}))}:undefined;}
 if(args.kerning_pairs){if(item.type!=='text'||args.kerning_pairs.length>200||args.kerning_pairs.some(pair=>!Number.isInteger(pair.index)||pair.index<1||pair.index>=item.content.length||!Number.isFinite(pair.offset)||Math.abs(pair.offset)>100))throw new ArtworkOpError('Kerning needs valid letter indices and offsets.');patch.textKerningPairs=args.kerning_pairs.map(pair=>({...pair}));}
 const next={...item,...patch};if((next.cropLeft??0)+(next.cropRight??0)>=100||(next.cropTop??0)+(next.cropBottom??0)>=100)throw new ArtworkOpError('Crop must leave a visible image.');return done(elements,next);
}
const volumeNumbers={volumeDepth:[0,200],volumeLight:[0,360],volumeElevation:[5,90],volumeGloss:[0,100],volumeDetail:[0,200],volumeOutline:[0,100],volumeCreases:[0,100],volumeShadow:[0,100]} as const;
export function nativeBrushControls(item:DesignElement){const preset=item.drawingRestyle?.preset??item.drawing?.strokes[0]?.settings.brushPreset??item.shapeBrush?.strokes[0]?.settings.brushPreset,settings=preset?(isVolumeBrush(preset)?Object.entries(volumeNumbers).map(([key,[min,max]])=>({key,min,max})):brushPresetControls(preset as BrushPreset)):[],source=item.drawing?.strokes[0]?.settings??item.shapeBrush?.strokes[0]?.settings;return{preset,brushes:BRUSH_PRESETS.filter(row=>row.id!=='distress-brush').map(row=>({id:row.id,label:row.label})),settings,values:Object.fromEntries(settings.map(control=>[control.key,source?.[control.key as keyof typeof source]])),weight_percent:(item.drawingRestyle?.weight??1)*100};}

export function editArtworkBrush(elements:DesignElement[],args:{id:string;preset?:string;reset?:boolean;weight_percent?:number;settings?:{key:string;value:number}[]}):ArtworkResult{
 if(!args.reset&&!args.preset&&args.weight_percent===undefined&&!args.settings?.length)throw new ArtworkOpError('Choose a brush or brush setting.');
 const item=pick(elements,args.id);if(item.type!=='shape'&&item.type!=='drawing')throw new ArtworkOpError('Brushes require a native drawing or shape path.');if(item.type==='shape'&&item.shapeBrush&&!isPathBrush(item))throw new ArtworkOpError('This baked drawing must be edited as a drawing, not a live path brush.');
 if(args.reset){if(args.preset||args.settings?.length||args.weight_percent!==undefined)throw new ArtworkOpError('Reset the brush separately.');return done(elements,{...item,...(item.type==='shape'?clearPathBrush(item):clearRestyle(item))});}
 if(args.preset&&!BRUSH_PRESETS.some(row=>row.id===args.preset&&row.id!=='distress-brush'))throw new ArtworkOpError('Choose a native brush preset.');if(args.weight_percent!==undefined&&(!Number.isFinite(args.weight_percent)||args.weight_percent<20||args.weight_percent>300))throw new ArtworkOpError('Brush weight must be 20–300 percent.');
 let next={...item};if(item.type==='drawing'){if(!item.drawing?.strokes.length)throw new ArtworkOpError('This drawing has no recorded strokes to restyle.');const preset=args.preset??item.drawingRestyle?.preset;if(preset&&(args.preset||args.weight_percent!==undefined))next={...next,...restyleDrawing(item,preset as BrushPreset,(args.weight_percent??((item.drawingRestyle?.weight??1)*100))/100)};else if(args.weight_percent!==undefined)throw new ArtworkOpError('Choose a brush before changing restyle weight.');}else if(args.preset)next={...next,...pathBrushPatch(item,args.preset as BrushPreset)};
 if(item.type==='shape'&&args.weight_percent!==undefined)throw new ArtworkOpError('Use stroke_width with update_object for path brush width.');
 if(args.settings?.length){const controls=nativeBrushControls(next).settings,patch:Record<string,number>={};for(const setting of args.settings){const control=controls.find(row=>row.key===setting.key);if(!control||!Number.isFinite(setting.value)||setting.value<control.min||setting.value>control.max)throw new ArtworkOpError('Invalid setting for this brush: '+setting.key);patch[setting.key]=setting.value;}next={...next,...(item.type==='shape'?patchPathBrush(next,patch):patchDrawingStrokes(next,patch))};}
 return done(elements,next);
}

export function paintArtworkWear(elements:DesignElement[],args:{id:string;mode:InkWearMode|'reset'|'remove';stroke_id?:string;size_percent?:number;strength?:number;softness?:number;seed?:number;points?:{x:number;y:number}[]}):ArtworkResult{
 const item=pick(elements,args.id);if(item.type==='distress'||isFabricArtwork(item))throw new ArtworkOpError('Paint ink wear on placed artwork. Use fabric fading or hem wear for the garment itself.');
 if(args.mode==='reset'){if(args.stroke_id)throw new ArtworkOpError('Use remove with a stroke_id to remove one stroke.');return done(elements,{...item,inkWear:undefined})}
 if(args.size_percent!==undefined&&(!Number.isFinite(args.size_percent)||args.size_percent<1||args.size_percent>60))throw new ArtworkOpError('Brush size must be 1–60 percent.');
 try{
  if(args.stroke_id){const inkWear=updateInkWear(item.inkWear,args.stroke_id,args.mode==='remove'?'remove':{mode:args.mode,...(args.size_percent!==undefined?{radius:args.size_percent/200}:{}),...(args.strength!==undefined?{strength:args.strength}:{}),...(args.softness!==undefined?{softness:args.softness}:{}),...(args.seed!==undefined?{seed:args.seed}:{}),...(args.points?{points:args.points}:{})});const result=done(elements,{...item,inkWear});return{...result,data:{...result.data,stroke_id:args.stroke_id}}}
  if(args.mode==='remove')throw Error('Give the stroke_id to remove.');if(!args.points?.length)throw Error('Give normalized brush points on the artwork.');
  const stroke_id=crypto.randomUUID(),inkWear=addInkWear(item.inkWear,{id:stroke_id,mode:args.mode,radius:(args.size_percent??15)/200,strength:args.strength??65,softness:args.softness??65,seed:args.seed??31,points:args.points});const result=done(elements,{...item,inkWear});return{...result,data:{...result.data,stroke_id}};
 }catch(error){throw new ArtworkOpError(error instanceof Error?error.message:'Invalid ink wear stroke.')}
}
