import type {DesignElement} from '../components/builder/PrintStudioEditor';
import type {ArtworkFinish} from './artworkGeometry';
import {lookStack} from './imageFilters';
import {isMaterial} from './printMaterials';
export {FINISH_GROUPS} from './artworkFinishGroups';
export const EMBROIDERY_STYLES=['Satin','Tatami fill','Running stitch','Chain stitch','Cross stitch','Chenille','3D puff','Distressed stitch'] as const;
export const FINISH_STYLES:Partial<Record<ArtworkFinish['type'],string[]>>={
 'Screen ink':['Plastisol','Soft-hand','Halftone'],Puff:['Soft puff','Marshmallow puff','Suede puff','Cracked puff'],DTF:['Matte','Satin'],Vinyl:['Matte','Gloss'],Silicone:['Matte','Gloss'],Foil:['Polished','Brushed','Holographic','Crinkled','Worn'],Reflective:['Glass bead','Prismatic'],'Rubber patch':['Matte','Gloss'],
 Rhinestones:['Own colour','Clear','Aurora','Mixed cuts','Outline'],Pearls:['White','Cream','Blush','Black'],Studs:['Silver dome','Gold dome','Silver pyramid','Gold pyramid','Spike','Star','Eyelet'],Sequins:['Shiny','Matte','Aurora','Two-way'],Beading:['Seed beads','Bugle beads'],
 'Enamel badge':['Gold','Silver','Black'],'Leather patch':['Pebble','Smooth','Suede','Ostrich','Croc','Snake'],'Denim patch':['Indigo','Light wash','Black','Own colour'],Tufted:['Cut pile','Loop pile'],'Fabric emboss':['Raised','Pressed in'],'Glow ink':['Green','Blue','Pink'],
};
export const FINISH_NOTES:Record<ArtworkFinish['type'],string>={
 DTG:'Soft, fine ink grain that lets the fabric show through.',DTF:'An opaque, smooth film with a slight surface sheen.',
 'Screen ink':'Solid deposited ink with a fine screen texture.','Water-based':'A soft matte print with more fabric texture visible.',Discharge:'A soft, slightly uneven dyed-in look. Results depend on the garment dye.',Sublimation:'Dye-in-fabric colour without a raised edge; needs compatible polyester.',Vinyl:'A clean cut-film surface with a smooth highlight.',
 Puff:'Rounded, expanded ink with a soft raised edge.','High density':'A sharper, stacked ink edge with a firm raised face.',Silicone:'Smooth, flexible raised ink with a rubber-like sheen.',
 Foil:'Metallic highlights clipped to the artwork.',Reflective:'A silver-grey reflective-material preview under simulated light.',Glitter:'Fine reflective particles within the artwork.',Flock:'Short fibres with a soft velvet pile.',
 Embroidery:'Directional thread texture and stitch relief. A production stitch file still needs digitising.',
 Rhinestones:'Heat-set stones placed one by one along the shape.',Pearls:'Half-round pearls with a soft lustre.',Studs:'Metal studs fixed through the fabric.',Sequins:'Overlapping sequins sewn in rows.',Beading:'Rows of small glass beads sewn along the shape.','Enamel badge':'Glossy colour held between raised metal lines.','Resin badge':'A clear, thick resin dome over the print.',
 'Leather patch':'Grained leather with a finished edge.','Denim patch':'Washed denim with a stitched, frayed edge.','Faux fur':'Long soft pile cut to the shape.',Tufted:'Thick yarn pile with carved lines between colours.','Knitted in':'Your artwork knitted into the fabric, stitch by stitch. Small details turn into steps.',Tapestry:'Your artwork woven as a jacquard panel.',
 'Fabric emboss':'The garment fabric pressed into shape, with no ink. It takes the garment colour.',Bleach:'Bleached into the fabric. Every piece comes out slightly different.','Laser etch':'A laser lightens the dye. Best on denim and dark cotton.',Burnout:'The fabric turns sheer in the shape. Needs a cotton and polyester blend.','Glow ink':'Shown glowing. In daylight it looks pale and slightly tinted.',
 'Appliqué':'Woven fabric fill with a stitched edge.','Rubber patch':'A moulded face with a raised cut edge.','Woven patch':'A fine woven face and a stitched border.',
};
const methodFinish:Record<string,ArtworkFinish['type']>={'DTG':'DTG','DTF':'DTF','Screen Print':'Screen ink','Embroidery':'Embroidery','Puff Print':'Puff','Heat Transfer':'Vinyl','Sublimation':'Sublimation','Water-based Print':'Water-based','Discharge Print':'Discharge','High Density Print':'High density','Silicone Print':'Silicone','Appliqué':'Appliqué',Embellishment:'Rhinestones','Fabric Treatment':'Bleach'};
export function effectiveArtworkFinish(element:DesignElement):ArtworkFinish|undefined{return element.artworkFinish??(methodFinish[element.printMethod??'']?{type:methodFinish[element.printMethod!]}:undefined)}
/** The factory style that matches a material picked under Effects. */
const effectStyle:Record<string,string>={'fill-embroidery':'Tatami fill','puff-embroidery':'3D puff','worn-stitch':'Distressed stitch','chenille-patch':'Chenille','chain-embroidery-fill':'Chain stitch','cross-embroidery':'Cross stitch','outline-stitch':'Running stitch','marshmallow-puff':'Marshmallow puff','cracked-puff':'Cracked puff','suede-puff':'Suede puff','worn-foil':'Worn','holo-film':'Holographic','crinkle-foil':'Crinkled','croc-leather':'Croc'};
const effectFinish:Record<string,ArtworkFinish['type']>={embroidery:'Embroidery','puff-print':'Puff','satin-embroidery':'Embroidery','fill-embroidery':'Embroidery','puff-embroidery':'Embroidery','worn-stitch':'Embroidery','chenille-patch':'Embroidery','chain-embroidery-fill':'Embroidery','cross-embroidery':'Embroidery','outline-stitch':'Embroidery',applique:'Appliqué','raw-applique':'Appliqué','soft-puff':'Puff','marshmallow-puff':'Puff','cracked-puff':'Puff','suede-puff':'Puff','high-density':'High density','gel-print':'Silicone','flock-print':'Flock','reflective-print':'Reflective','worn-foil':'Foil','cracked-ink':'Screen ink','washed-ink':'Water-based',foil:'Foil',glitter:'Glitter','screen-print':'Screen ink','crystal-gems':'Rhinestones',rhinestone:'Rhinestones','pearl-beads':'Pearls','metal-studs':'Studs',sequins:'Sequins','seed-beads':'Beading','mirror-tiles':'Sequins','glitter-flake':'Glitter','liquid-chrome':'Foil','holo-film':'Foil','crinkle-foil':'Foil','colour-shift':'Foil','enamel-pin':'Enamel badge','resin-dome':'Resin badge','leather-patch':'Leather patch','croc-leather':'Leather patch','denim-patch':'Denim patch','faux-fur':'Faux fur','tufted-rug':'Tufted','knitted-in':'Knitted in','tapestry-weave':'Tapestry','fabric-emboss':'Fabric emboss',burnout:'Burnout',bleach:'Bleach','laser-etch':'Laser etch','glow-ink':'Glow ink'};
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
const SPECIAL_METHOD:Partial<Record<ArtworkFinish['type'],string>>={Pearls:'Embellishment',Studs:'Embellishment',Sequins:'Embellishment',Beading:'Embellishment','Enamel badge':'Embellishment','Resin badge':'Embellishment','Leather patch':'Appliqué','Denim patch':'Appliqué','Faux fur':'Appliqué',Tufted:'Embroidery','Knitted in':'Embroidery',Tapestry:'Embroidery','Fabric emboss':'Fabric Treatment',Burnout:'Fabric Treatment','Laser etch':'Fabric Treatment'};
export function finishMethod(type:ArtworkFinish['type']){return Object.entries(methodFinish).find(([,finish])=>finish===type)?.[0]??SPECIAL_METHOD[type]??(['Foil','Flock','Reflective','Glitter','Rubber patch','Woven patch'].includes(type)?'Heat Transfer':'Screen Print')}
export function productionMethodPatch(printMethod:string):Partial<DesignElement>{return {printMethod,artworkFinish:methodFinish[printMethod]?finishDefaults(methodFinish[printMethod]):undefined}}

export function finishFabricRelief(element:DesignElement){const finish=effectiveArtworkFinish(element);return !finish?1:['Fabric emboss','Bleach','Laser etch','Burnout'].includes(finish.type)?1:['DTG','Water-based','Discharge','Sublimation'].includes(finish.type)?1:finish.type==='Screen ink'?.45:.15}

export function hasFinishTextureScale(finish:ArtworkFinish){return !['DTF','Vinyl','Silicone','Rubber patch','Resin badge'].includes(finish.type)&&(finish.type!=='Foil'||finish.style==='Brushed')&&(finish.type!=='Reflective'||finish.style==='Prismatic')}
