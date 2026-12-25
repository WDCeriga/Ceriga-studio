import type {ArtworkFinish} from './artworkGeometry';
/** Plain data on its own, because the Ceriga AI server function reads it and cannot load the Builder's drawing code. */
export const FINISH_GROUPS:{label:string;types:ArtworkFinish['type'][]}[]=[
 {label:'Printed ink',types:['DTG','DTF','Screen ink','Water-based','Discharge','Sublimation','Vinyl']},
 {label:'Raised & specialty ink',types:['Puff','High density','Silicone','Foil','Reflective','Glitter','Flock','Glow ink']},
 {label:'Thread & applied decoration',types:['Embroidery','Appliqué','Rubber patch','Woven patch','Leather patch','Denim patch','Faux fur','Tufted','Knitted in','Tapestry']},
 {label:'Gems, studs & badges',types:['Rhinestones','Pearls','Studs','Sequins','Beading','Enamel badge','Resin badge']},
 {label:'Fabric treatments',types:['Fabric emboss','Bleach','Laser etch','Burnout']},
];
