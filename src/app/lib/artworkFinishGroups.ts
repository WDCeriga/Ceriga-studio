import type {ArtworkFinish} from './artworkGeometry';
/** Plain data on its own, because the Ceriga AI server function reads it and cannot load the Builder's drawing code. */
export const FINISH_GROUPS:{label:string;types:ArtworkFinish['type'][]}[]=[
 {label:'Printed ink',types:['DTG','DTF','Screen ink','Water-based','Discharge','Sublimation','Vinyl']},
 {label:'Raised & specialty ink',types:['Puff','High density','Silicone','Foil','Reflective','Glitter','Flock']},
 {label:'Thread & applied decoration',types:['Embroidery','Appliqué','Rubber patch','Woven patch']},
];
