export const CANVAS_EDIT_EVENT='ceriga:canvas-edit';
export type EditTarget={parts:string[];objects:string[];mode:'paint'|'draw'|'move'|'reshape'};
export type CanvasEditEvent={id:string;stage:'start'|'done'|'cancel';target?:EditTarget;created?:string[]};
const strings=(value:unknown)=>Array.isArray(value)?value.filter((v):v is string=>typeof v==='string'):typeof value==='string'?[value]:[];
/** Feedback follows actual edits, without storing tool arguments or changing the document. */
export function canvasEditTarget(tool:string,a:Record<string,unknown>):EditTarget|null{
 const objects=[...strings(a.ids),...strings(a.id)];
 if(/^(draw_artwork|edit_drawn_shapes|finish_redraw|create_text|create_shape|create_pattern|generate_artwork|place_reference_image|add_distress|edit_artwork_image|edit_artwork_structure|trace_artwork|update_object|update_pattern|paint_artwork_wear|edit_artwork_finish|edit_artwork_properties|edit_artwork_brush|apply_effect|apply_image_filter|transform_objects|place_object|align_objects)$/.test(tool))return {parts:[],objects,mode:/^(transform_objects|place_object|align_objects)$/.test(tool)?'move':/path|trace|draw/.test(String(a.operation??tool))?'draw':'reshape'};
 if(tool==='edit_opening')return{parts:strings(a.surface??'base'),objects:[],mode:'draw'};
 if(tool==='edit_panel_seam')return{parts:strings(a.surface??'base'),objects:[],mode:'draw'};
 if(/^(edit_detail|edit_detail_style|edit_front_opening|draw_custom_part)$/.test(tool))return{parts:strings(a.part),objects,mode:'reshape'};
 if(!/^(set_fit|set_garment_option|set_garment_colour|set_part_colour|set_fabric|set_wash|edit_fabric_fade|set_stitching_colour|edit_stitching|edit_hem|edit_hem_edge_wear|edit_fit_dimensions|edit_material_settings)$/.test(tool))return null;
 let parts=strings(a.part??a.region);
 if(!parts.length&&tool==='set_garment_option'){const key=String(a.key??'');parts=/shoulder|sleeve/i.test(key)?['sleeveLeft','sleeveRight']:/neck|collar/i.test(key)?['neck']:/hood/i.test(key)?['hood']:/hem/i.test(key)?[key.split(':')[1]||'bodyHem']:[];}
 if(!parts.length||parts.includes('all'))parts=['base','sleeveLeft','sleeveRight','hood'];
 parts=parts.flatMap(id=>id==='sleeve'?['sleeveHemLeft','sleeveHemRight']:id==='bottom'?['bodyHem']:id==='armhole'?['sleeveLeft','sleeveRight']:id==='neckline'?['neck']:id==='side'?['base']:id==='shoulder'?['sleeveLeft','sleeveRight']:[id]);
 return{parts,objects:[],mode:/colour|fabric|wash|material/.test(tool)?'paint':/stitch|edge_wear/.test(tool)?'draw':'reshape'};
}
const emit=(event:CanvasEditEvent)=>{if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent(CANVAS_EDIT_EVENT,{detail:event}));};
export function beginCanvasEdit(id:string,tool:string,args:Record<string,unknown>){const target=canvasEditTarget(tool,args);if(target)emit({id,stage:'start',target});return Boolean(target);}
export function finishCanvasEdit(id:string,ok:boolean,data?:unknown){const result=data&&typeof data==='object'?data as Record<string,unknown>:{};emit({id,stage:ok?'done':'cancel',created:[...strings(result.id),...strings(result.ids)]});}
