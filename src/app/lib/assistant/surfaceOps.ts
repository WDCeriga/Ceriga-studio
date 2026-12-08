import type {SurfaceArtwork} from '../artworkSurface';
import {editSurfaceDocument} from '../surfaceDocumentEditing';
import * as art from './artworkOps';
import {editAdvancedArtwork,traceArtwork,type AdvancedArtworkArgs} from './advancedArtworkOps';
export type SurfaceEdit={operation:'text'|'shape'|'update'|'transform'|'filter'|'image';image_src?:string;image_pixels?:{width:number;height:number};id?:string;text?:string;font?:string;font_size_mm?:number;colour?:string;shape?:string;fill?:string;stroke?:string;x_mm?:number;y_mm?:number;width_mm?:number;height_mm?:number;rotation?:number;filter?:string};
/** The exact native surface document editor used by Labels and Packaging; never a raster replacement. */
export function editNativeSurface(value:SurfaceArtwork,args:SurfaceEdit){
 if(value.document.readOnly)throw new Error('Released artwork is read-only.');
 const scene:art.ArtworkScene={side:'front',sided:false,area:{x:0,y:0,width:value.surface.width,height:value.surface.height},canvas:{width:value.surface.width,height:value.surface.height},unitsPerCm:10,ink:value.surface.colours?.text?.hex??'#171717'};
 const rows=value.document.elements;
 let result:art.ArtworkResult;
 if(args.operation==='image'){if(!args.image_src||!args.image_pixels)throw new Error('Use an attached image.');result=art.placeImage(rows,scene,{src:args.image_src,name:'Uploaded artwork',pixels:args.image_pixels,x:args.x_mm,y:args.y_mm,width:args.width_mm??value.surface.width*.65});}
 else if(args.operation==='text'){if(!args.text?.trim())throw new Error('Text is required.');result=art.createText(rows,scene,{text:args.text,font:args.font,font_size:args.font_size_mm,colour:args.colour,x:args.x_mm,y:args.y_mm});}
 else if(args.operation==='shape'){if(!args.shape)throw new Error('Choose a native shape.');result=art.createShape(rows,scene,{shape:args.shape,fill:args.fill??args.colour,x:args.x_mm,y:args.y_mm,width:args.width_mm??Math.min(20,value.surface.width*.5),height:args.height_mm??Math.min(20,value.surface.height*.5)});}
 else {
  if(!args.id)throw new Error('Choose an object id from this surface.');
  if(args.operation==='update')result=art.updateObject(rows,scene,{id:args.id,text:args.text,font:args.font,font_size:args.font_size_mm,colour:args.colour,fill:args.fill,stroke:args.stroke});
  else if(args.operation==='transform')result=art.transformObjects(rows,{ids:[args.id],x:args.x_mm,y:args.y_mm,width:args.width_mm,height:args.height_mm,rotation:args.rotation});
  else {if(!args.filter)throw new Error('Choose an available image filter.');result=art.applyImageFilter(rows,{id:args.id,filter:args.filter} as never);}
 }
 return {value:{...value,document:editSurfaceDocument(value,result.elements)},selectedId:result.selectedId,summary:result.summary};
}

/** Advanced actions use the same engine, with the surface's native mm scale. */
export async function editNativeSurfaceStructure(value:SurfaceArtwork,args:AdvancedArtworkArgs|Parameters<typeof traceArtwork>[1],signal:AbortSignal,trace=false){
 if(value.document.readOnly)throw new Error('Released artwork is read-only.');
 const scene:art.ArtworkScene={side:'front',sided:false,area:{x:0,y:0,width:value.surface.width,height:value.surface.height},unitsPerCm:10,ink:value.surface.colours?.text?.hex??'#171717'};
 const result=trace?await traceArtwork(value.document.elements,args as Parameters<typeof traceArtwork>[1],signal):await editAdvancedArtwork(value.document.elements,scene,args as AdvancedArtworkArgs);
 return {value:{...value,document:editSurfaceDocument(value,result.elements)},selectedId:result.selectedId,summary:result.summary};
}
