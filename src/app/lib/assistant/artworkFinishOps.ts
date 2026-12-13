import {ArtworkOpError} from './artworkOps';
import type {DesignElement} from '../../components/builder/PrintStudioEditor';
import type {ArtworkFinish} from '../artworkGeometry';
import {FINISH_GROUPS,FINISH_STYLES,EMBROIDERY_STYLES,FINISH_NOTES,effectiveArtworkFinish,finishDefaults,finishMethod,productionMethodPatch,hasFinishTextureScale} from '../artworkFinishes';
import {PRODUCTION_METHODS,productionOptions,isFabricArtwork} from '../artworkProduction';
import type {ArtworkScene,ArtworkResult} from './artworkOps';
export const artworkFinishCapabilities={methods:PRODUCTION_METHODS.map(([id])=>id),finishes:FINISH_GROUPS,material_styles:FINISH_STYLES,embroidery_styles:EMBROIDERY_STYLES,threads:['Polyester','Rayon','Cotton','Metallic'],ranges:{height_mm:[.1,5],texture_visibility:[0,100],texture_scale_percent:[25,300],stitch_angle:[0,180],particle_mm:[.01,1]},note:'Use edit_artwork_finish for physical decoration. These are editable material previews, not digitised stitch files or factory guarantees.'};
export type ArtworkFinishEdit={id:string;remove?:boolean;method?:string;finish?:ArtworkFinish['type'];style?:string;thread?:string;stitch_angle?:number;height_mm?:number;texture_visibility?:number;texture_scale_percent?:number;colour?:string;inherit_colours?:boolean;particle_mm?:number;fibre?:string;attachment?:string;edge?:string};
export function editArtworkFinish(elements:DesignElement[],scene:ArtworkScene,args:ArtworkFinishEdit):ArtworkResult{
 if(!args.remove&&!Object.entries(args).some(([key,value])=>key!=='id'&&key!=='remove'&&value!==undefined))throw new ArtworkOpError('Choose a finish or setting to edit.');
 const element=elements.find(row=>row.id===args.id);if(!element)throw new ArtworkOpError('Choose an existing artwork id.');if(element.locked)throw new ArtworkOpError('Unlock this artwork first.');
 if(element.type==='distress'||isFabricArtwork(element))throw new ArtworkOpError('Use fabric print for a fabric fill; holes and wear are not placed decoration.');
 if(args.remove){if(Object.keys(args).some(key=>key!=='id'&&key!=='remove'&&args[key as keyof ArtworkFinishEdit]!==undefined))throw new ArtworkOpError('Remove a finish separately from editing it.');const next={...element,artworkFinish:undefined,printMethod:undefined};return{elements:elements.map(row=>row.id===next.id?next:row),selectedId:next.id,summary:'Removed the artwork material finish',data:{id:next.id,finish:null}};}
 if(args.method&&!productionOptions(element).some(row=>row.id===args.method&&row.available))throw new ArtworkOpError('Choose a production method available for this artwork.');
 if(args.finish&&!FINISH_GROUPS.some(group=>group.types.includes(args.finish!)))throw new ArtworkOpError('Choose a finish from the native finish catalogue.');
 if(args.method&&args.finish&&finishMethod(args.finish)!==args.method)throw new ArtworkOpError('The finish and production method disagree. Choose a matching pair.');
 const previous=effectiveArtworkFinish(element),methodChanged=Boolean(args.method&&(!previous||finishMethod(previous.type)!==args.method));
 let next={...element,...(args.method?methodChanged?productionMethodPatch(args.method):{printMethod:args.method}: {})};let finish=args.finish?(previous?.type===args.finish&&!methodChanged?{...previous}:finishDefaults(args.finish)):{...effectiveArtworkFinish(next)} as ArtworkFinish;
 if(!finish.type)throw new ArtworkOpError('Choose a method or finish before adjusting its settings.');
 const check=(key:keyof ArtworkFinishEdit,min:number,max:number)=>{const value=args[key];if(value!==undefined&&(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max))throw new ArtworkOpError(`${key} must be ${min}–${max}.`)};
 check('height_mm',.1,5);check('texture_visibility',0,100);check('texture_scale_percent',25,300);check('stitch_angle',0,180);check('particle_mm',.01,1);
 const requireType=(value:unknown,types:string[],name:string)=>{if(value!==undefined&&!types.includes(finish.type))throw new ArtworkOpError(`${name} is not available for ${finish.type}.`)};
 requireType(args.height_mm,['Puff','High density','Silicone','Flock','Rubber patch'],'Height');requireType(args.thread,['Embroidery'],'Thread');requireType(args.stitch_angle,['Embroidery'],'Stitch angle');requireType(args.particle_mm,['Glitter'],'Particle size');requireType(args.fibre,['Flock'],'Fibre');requireType(args.edge,['Woven patch'],'Edge');requireType(args.attachment,['Woven patch','Rubber patch'],'Attachment');requireType(args.colour,['Foil','Reflective','Flock','Glitter'],'Finish colour');
 if(args.style!==undefined){const styles=finish.type==='Embroidery'?EMBROIDERY_STYLES:FINISH_STYLES[finish.type]??[];if(!(styles as readonly string[]).includes(args.style))throw new ArtworkOpError('Choose a native style for this finish.');finish.style=args.style;}
 if(args.thread&&!artworkFinishCapabilities.threads.includes(args.thread))throw new ArtworkOpError('Choose a native thread.');
 if(args.stitch_angle!==undefined&&finish.style==='Chenille')throw new ArtworkOpError('Chenille has no directional stitch angle control.');
 if(args.texture_scale_percent!==undefined&&!hasFinishTextureScale(finish))throw new ArtworkOpError('This material has no texture scale control.');
 if(args.colour&&!/^#[0-9a-f]{6}$/i.test(args.colour))throw new ArtworkOpError('Use a six-digit hex finish colour.');
 if(args.colour&&args.inherit_colours)throw new ArtworkOpError('Choose either a finish colour or the original artwork colours.');
 for(const [key,allowed]of [['fibre',['Nylon','Rayon','Polyester']],['attachment',['Sew on','Heat seal','Adhesive']],['edge',['Merrowed','Laser cut','Turned edge']]] as const)if(args[key]&&!allowed.includes(args[key] as never))throw new ArtworkOpError(`Choose a native ${key}.`);
 const mappings={thread:'thread',stitch_angle:'stitchAngle',height_mm:'heightMm',texture_visibility:'strength',colour:'colour',particle_mm:'particleMm',fibre:'material',attachment:'attachment',edge:'edge'} as const;
 for(const [key,field]of Object.entries(mappings))if(args[key as keyof ArtworkFinishEdit]!==undefined)(finish as unknown as Record<string,unknown>)[field]=args[key as keyof ArtworkFinishEdit];
 if(args.texture_scale_percent!==undefined)finish.textureScale=args.texture_scale_percent/100;
 if(args.inherit_colours)delete finish.colour;
 next={...next,artworkFinish:finish,printMethod:finishMethod(finish.type),artworkUnitsPerCm:element.artworkUnitsPerCm??scene.unitsPerCm};
 return{elements:elements.map(row=>row.id===next.id?next:row),selectedId:next.id,summary:`Applied ${finish.type}${finish.style?' / '+finish.style:''} to ${element.layerName??element.type}`,data:{id:next.id,print_method:next.printMethod,finish:{...finish},note:FINISH_NOTES[finish.type]}};
}
