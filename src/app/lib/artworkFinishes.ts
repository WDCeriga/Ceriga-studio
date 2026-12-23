import type {DesignElement} from '../components/builder/PrintStudioEditor';
import type {ArtworkFinish} from './artworkGeometry';
import {lookStack} from './imageFilters';
import {isMaterial} from './printMaterials';
export const FINISH_GROUPS:{label:string;types:ArtworkFinish['type'][]}[]=[
 {label:'Printed ink',types:['DTG','DTF','Screen ink','Water-based','Discharge','Sublimation','Vinyl']},
 {label:'Raised & specialty ink',types:['Puff','High density','Silicone','Foil','Reflective','Glitter','Flock']},
 {label:'Thread & applied decoration',types:['Embroidery','Appliqué','Rubber patch','Woven patch']},
];
export const EMBROIDERY_STYLES=['Satin','Tatami fill','Running stitch','Chain stitch','Cross stitch','Chenille','3D puff','Distressed stitch'] as const;
export const FINISH_STYLES:Partial<Record<ArtworkFinish['type'],string[]>>={
 'Screen ink':['Plastisol','Soft-hand','Halftone'],Puff:['Soft puff','Marshmallow puff','Suede puff','Cracked puff'],DTF:['Matte','Satin'],Vinyl:['Matte','Gloss'],Silicone:['Matte','Gloss'],Foil:['Polished','Brushed','Holographic','Worn'],Reflective:['Glass bead','Prismatic'],'Rubber patch':['Matte','Gloss'],
};
export const FINISH_NOTES:Record<ArtworkFinish['type'],string>={
 DTG:'Soft, fine ink grain that lets the fabric show through.',DTF:'An opaque, smooth film with a slight surface sheen.',
 'Screen ink':'Solid deposited ink with a fine screen texture.','Water-based':'A soft matte print with more fabric texture visible.',Discharge:'A soft, slightly uneven dyed-in look. Results depend on the garment dye.',Sublimation:'Dye-in-fabric colour without a raised edge; needs compatible polyester.',Vinyl:'A clean cut-film surface with a smooth highlight.',
 Puff:'Rounded, expanded ink with a soft raised edge.','High density':'A sharper, stacked ink edge with a firm raised face.',Silicone:'Smooth, flexible raised ink with a rubber-like sheen.',
 Foil:'Metallic highlights clipped to the artwork.',Reflective:'A silver-grey reflective-material preview under simulated light.',Glitter:'Fine reflective particles within the artwork.',Flock:'Short fibres with a soft velvet pile.',
 Embroidery:'Directional thread texture and stitch relief. A production stitch file still needs digitising.',
 'Appliqué':'Woven fabric fill with a stitched edge.','Rubber patch':'A moulded face with a raised cut edge.','Woven patch':'A fine woven face and a stitched border.',
};
const methodFinish:Record<string,ArtworkFinish['type']>={'DTG':'DTG','DTF':'DTF','Screen Print':'Screen ink','Embroidery':'Embroidery','Puff Print':'Puff','Heat Transfer':'Vinyl','Sublimation':'Sublimation','Water-based Print':'Water-based','Discharge Print':'Discharge','High Density Print':'High density','Silicone Print':'Silicone','Appliqué':'Appliqué'};
export function effectiveArtworkFinish(element:DesignElement):ArtworkFinish|undefined{return element.artworkFinish??(methodFinish[element.printMethod??'']?{type:methodFinish[element.printMethod!]}:undefined)}
/** The factory style that matches a material picked under Effects. */
const effectStyle:Record<string,string>={'fill-embroidery':'Tatami fill','puff-embroidery':'3D puff','worn-stitch':'Distressed stitch','chenille-patch':'Chenille','chain-embroidery-fill':'Chain stitch','cross-embroidery':'Cross stitch','outline-stitch':'Running stitch','marshmallow-puff':'Marshmallow puff','cracked-puff':'Cracked puff','suede-puff':'Suede puff','worn-foil':'Worn'};
const effectFinish:Record<string,ArtworkFinish['type']>={embroidery:'Embroidery','puff-print':'Puff','satin-embroidery':'Embroidery','fill-embroidery':'Embroidery','puff-embroidery':'Embroidery','worn-stitch':'Embroidery','chenille-patch':'Embroidery','chain-embroidery-fill':'Embroidery','cross-embroidery':'Embroidery','outline-stitch':'Embroidery',applique:'Appliqué','raw-applique':'Appliqué','soft-puff':'Puff','marshmallow-puff':'Puff','cracked-puff':'Puff','suede-puff':'Puff','high-density':'High density','gel-print':'Silicone','flock-print':'Flock','reflective-print':'Reflective','worn-foil':'Foil','cracked-ink':'Screen ink','washed-ink':'Water-based',foil:'Foil',glitter:'Glitter','screen-print':'Screen ink'};
/**
 * How an artwork is really made. Embroidery, puff and foil can be picked as a look on the artwork while its method is
 * still the DTG it started with: the look the customer chose is what gets made.
 */
export function decorationOf(element:DesignElement):{method:string;finish?:ArtworkFinish}{
 const saved=element.printMethod??'DTG',own=element.artworkFinish;
 if(saved!=='DTG'||own&&own.type!=='DTG')return{method:own&&saved==='DTG'?finishMethod(own.type):saved,finish:effectiveArtworkFinish(element)};
 const look=[...(element.textEffects??[]),...(element.shapeEffects??[]),...(element.type==='image'?lookStack(element.imageFilter).filter(item=>isMaterial(item.id)).map(item=>({type:item.id,enabled:!item.hidden})):[])].find(effect=>effect.enabled&&effectFinish[effect.type]);
 if(look){const type=effectFinish[look.type],style=effectStyle[look.type];return{method:finishMethod(type),finish:{...finishDefaults(type),type,...(style?{style}:{})}}}
 const child=element.children?.map(decorationOf).find(item=>item.method!=='DTG');
 return child??{method:saved,finish:effectiveArtworkFinish(element)};
}
export function finishDefaults(type:ArtworkFinish['type']):ArtworkFinish{return {type,...(FINISH_STYLES[type]?{style:FINISH_STYLES[type]![0]}:{}),...(['Puff','High density','Silicone','Flock','Rubber patch'].includes(type)?{heightMm:type==='Puff'?1:.6}:{}),...(type==='Embroidery'?{thread:'Polyester',style:'Satin',stitchAngle:35}:{}),...(['Foil','Reflective'].includes(type)?{colour:'#b8b8b8'}:{})}}
export function finishMethod(type:ArtworkFinish['type']){return Object.entries(methodFinish).find(([,finish])=>finish===type)?.[0]??(['Foil','Flock','Reflective','Glitter','Rubber patch','Woven patch'].includes(type)?'Heat Transfer':'Screen Print')}
export function productionMethodPatch(printMethod:string):Partial<DesignElement>{return {printMethod,artworkFinish:methodFinish[printMethod]?finishDefaults(methodFinish[printMethod]):undefined}}

export function finishFabricRelief(element:DesignElement){const finish=effectiveArtworkFinish(element);return !finish?1:['DTG','Water-based','Discharge','Sublimation'].includes(finish.type)?1:finish.type==='Screen ink'?.45:.15}

export function hasFinishTextureScale(finish:ArtworkFinish){return !['DTF','Vinyl','Silicone','Rubber patch'].includes(finish.type)&&(finish.type!=='Foil'||finish.style==='Brushed')&&(finish.type!=='Reflective'||finish.style==='Prismatic')}
