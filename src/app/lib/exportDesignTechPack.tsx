import {artworkFile,garmentPictureForTechPack} from './techPack/assets';
import {jsPDF} from 'jspdf';
import type {BuilderState} from '../pages/Builder';
import {designArtwork,designTechPackChecks} from './designTechPack';
import {resolveStudioArtwork} from './studioArtwork';
import {ribWidthMm} from '../data/ribWidth';
import {FABRIC_LIBRARY,fabricLookSummary,withLook} from '../data/garmentFabrics';
import {productMeasurementPresets,productProfile} from '../data/productMeasurements';
import {shapedGuides,shapedState} from '../data/importedReshape';
import {labelName,measurementLabelsForPresets} from './measurementLabels';
import {GARMENT_SIZES,baseSize} from './measurementGrading';
import {svgToPngDataUrl,dataUrlToPngDataUrl} from './techPackRasterize';
import type {ImportedGarmentView} from '../data/importedGarment';

async function picture(state:BuilderState,view:ImportedGarmentView){
 const result=await garmentPictureForTechPack(state,view);
 if(!result)throw new Error('The uploaded garment preview is not ready. Reopen it and try again.');
 return result.src;
}
/** Every measurement with its letter: what the customer set, or the size we started them with. */
function sizeRows(state:BuilderState){
 const garment=state.importedGarment!,presets=productMeasurementPresets(garment,state.fit||'regular'),oneSize=productProfile(garment)?.oneSize,base=baseSize(state.measurementGrading);
 return measurementLabelsForPresets(presets,state.customMeasurements).map(({id,label})=>{
  const own=state.measurements?.[id]??{},value=(size:typeof GARMENT_SIZES[number])=>own[size]?.trim()||presets[id]?.[size]||'',set=Object.values(own).some(item=>item?.trim());
  const text=oneSize?value(base):GARMENT_SIZES.filter(value).map(size=>size.toUpperCase()+': '+value(size)).join(' / ');
  return {id,letter:label.split('.')[0],name:labelName(label),text:text?text+' cm'+(set?'':' (starting size, to confirm)'):''};
 });
}
function guideSvg(state:BuilderState,view:ImportedGarmentView){
 const garment=shapedState(state).importedGarment!;
 const letters=new Map(sizeRows(state).map(item=>[item.id,item.letter]));
 // The same lines, letters and offsets as in the Builder, so a line and its number always belong together.
 const guides=(shapedGuides(state,view)??[]).filter(g=>letters.has(g.id)).map(g=>({...g,x1:g.atX??g.x1,x2:g.atX??g.x2,y1:g.atY??g.y1,y2:g.atY??g.y2}));
 const strip=(raw:string)=>raw.replace(/^[\s\S]*?<svg[^>]*>/i,'').replace(/<\/svg>\s*$/i,'');
 const parts=garment.parts.filter(p=>p.view===view&&p.structural).map(p=>strip(p.svg)).join('');
 const k=2.048,lines=guides.map(g=>'<line x1="'+g.x1*k+'" y1="'+g.y1*k+'" x2="'+g.x2*k+'" y2="'+g.y2*k+'" stroke="#bd3329" stroke-width="5"/><circle cx="'+(g.x1+g.x2)/2*k+'" cy="'+(g.y1+g.y2)/2*k+'" r="30" fill="#fff" stroke="#bd3329" stroke-width="4"/><text x="'+(g.x1+g.x2)/2*k+'" y="'+((g.y1+g.y2)/2*k+13)+'" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-weight="700" fill="#bd3329" font-size="36">'+letters.get(g.id)+'</text>').join('');
 return {guides,svg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048">'+parts+lines+'</svg>'};
}
export async function buildDesignTechPack(state:BuilderState,name:string){
 if(!state.designMode||!state.importedGarment?.accepted)throw new Error('Accept your uploaded design before exporting its tech pack.');
 const garment=state.importedGarment,checks=designTechPackChecks(state),pdf=new jsPDF({orientation:'portrait',unit:'mm',format:'a4',compress:true});
 let y=20,page=0;const margin=16,width=178;
 const heading=(title:string)=>{if(page++)pdf.addPage();pdf.setTextColor('#222222');pdf.setFont('helvetica','bold');pdf.setFontSize(18);pdf.text(title,margin,20);pdf.setFontSize(9);pdf.setFont('helvetica','normal');pdf.text('CERIGA / '+name.slice(0,70)+' / DRAFT',margin,28);pdf.setDrawColor('#dddddd');pdf.line(margin,32,194,32);y=41};
 const room=(height:number)=>{if(y+height>278){heading('Continued specifications')}};
 const row=(label:string,value:unknown)=>{const text=typeof value==='string'?value:String(value??'');const lines=pdf.splitTextToSize(text||'Not specified - confirm with Ceriga',width);room(11);pdf.setFont('helvetica','bold');pdf.setFontSize(10);pdf.text(label,margin,y);y+=6;pdf.setFont('helvetica','normal');pdf.setFontSize(9);for(const line of lines){room(5);pdf.text(line,margin,y);y+=4.5}y+=5};
 const image=async(src:string,label:string,height=110)=>{const data=await dataUrlToPngDataUrl(src);if(!data)throw new Error(label+' could not be included in the PDF.');room(height+12);pdf.setFontSize(10);pdf.text(label,margin,y);y+=5;const prop=pdf.getImageProperties(data),w=Math.min(width,height*prop.width/prop.height),h=w*prop.height/prop.width;pdf.addImage(data,'PNG',margin+(width-w)/2,y,w,h,undefined,'FAST');y+=h+9};
 heading('Design tech pack');row('Style',name);row('Garment',garment.manifest.garmentType);row('Production status',checks.every(c=>c.confirmed)?'Specifications reviewed by customer. Maker approval / sampling still required.':'Draft with open specifications; not approved for production.');for(const c of checks)row(c.title,c.confirmed?'Reviewed':'To review');row('Image interpretation', 'Fit, material and construction inferred from the image are suggestions until confirmed. Starting sizes follow typical proportions for this product and the drawing; confirm them on a sample.');
 for(const view of ['front','back'] as const){
  if(!garment.parts.some(p=>p.view===view)){row(view+' view','Not supplied. Add a reference or explicitly approve a proposed back before production.');continue}
  heading(view==='front'?'Front design':'Back design');
  if(view==='back'&&garment.manifest.backView?.inference)row('Estimated back','Generated from the front; not a supplied back reference. Requires customer approval.');
  await image(await picture(state,view),'Current editable design',155);
  const source=garment.sourceImages?.[view]??(garment.manifest.view===view?garment.sourceImage:undefined);
  if(source){heading(view+' source reference');await image(source,'Original uploaded reference',175)}
  const {guides,svg}=guideSvg(state,view);if(guides.length){heading(view+' measurement guides');const drawing=await svgToPngDataUrl(svg,1400,1400);if(!drawing)throw new Error('Measurement guide diagram could not be rendered');await image(drawing,'Guide positions on traced pattern',125);for(const item of sizeRows(state))if(guides.some(g=>g.id===item.id))row(item.letter+'. '+item.name,item.text)}
 }
 {heading(productProfile(garment)?.oneSize?'Measurements, one size':'Measurements');for(const item of sizeRows(state))row(item.letter+'. '+item.name,item.text);for(const [view,rows] of Object.entries(garment.sizeMeasurements??{}))for(const [id,sizes] of Object.entries(rows??{}))row(view+' / '+id+' (mm)',Object.entries(sizes??{}).map(([size,value])=>size.toUpperCase()+': '+value).join(' / '))}
 heading('Fabric & colour');const fabric=FABRIC_LIBRARY.find(f=>f.id===state.fabricAssignments?.garmentDefault);row('Selected fabric',fabric?.name??state.fabricType);row('Composition',state.materialSpecs?.composition||(fabric?fabric.composition+' (starting fabric, to confirm)':'Not confirmed'));row('Fabric weight',state.gsm?state.gsm+' GSM':fabric?fabric.gsm+' GSM (starting fabric, to confirm)':'Not specified');
 for(const [key,value] of Object.entries(state.materialSpecs??{}))if(value&&!['composition','swatchPhoto','ribPresetSnapshot'].includes(key))row(key,value);
 for(const [id,look] of Object.entries(state.fabricAssignments?.looks??{})){const edited=withLook(FABRIC_LIBRARY.find(f=>f.id===id),look);const text=edited?fabricLookSummary(edited):'';if(text)row(`${edited!.name} look`,text)}
 for(const [key,pitch] of Object.entries(state.fabricAssignments?.ribWidths??{}))row('Rib width for '+(garment.parts.find(part=>part.id===key)?.name??key),'About '+ribWidthMm(pitch)+' mm per rib');
 for(const [key,id] of Object.entries(state.fabricAssignments?.assignments??{}))row('Fabric for '+key,FABRIC_LIBRARY.find(f=>f.id===id)?.name??id);
 for(const [key,id] of Object.entries(state.fabricAssignments?.categoryDefaults??{}))row('Fabric group '+key,FABRIC_LIBRARY.find(f=>f.id===id)?.name??id);
 for(const [i,c] of state.colors.entries())row('Colour '+(i+1),c.hex+(c.pantone?' / '+c.pantone:''));for(const [part,colour] of Object.entries(state.partColors??{}))row('Part colour / '+part,colour);
 heading('Construction & finishing');row('Detected construction (reference)',garment.manifest.construction);row('Selected uploaded construction',Object.entries(garment.constructionTypes??{}).map(([k,v])=>k+': '+v).join('; '));
 for(const d of state.garmentDetails??[])row(d.name||d.type,[d.type,d.fill?'Colour '+d.fill:'',d.stitch?'Thread '+d.stitch:''].filter(Boolean).join(' / '));
 heading('Artwork & decoration');const allArtwork=resolveStudioArtwork(state),artwork=designArtwork({...state,studioArtwork:allArtwork});if(!artwork.length)row('Decoration',state.extraDetails['designDecoration']||'No separate artwork supplied. Confirm whether garment is plain.');
 for(const [i,el] of artwork.entries()){row('Artwork '+(i+1),el.layerName||el.type);row('Side',el.side??'front');row('Production method',el.printMethod||'To confirm');row('Material, size & placement',state.extraDetails['designPrint:'+el.id]||'Not specified. Preview coordinates are not production dimensions.');row('Ink / thread colour',el.color||'Refer to original artwork; confirm colour references');row('Finish',el.artworkFinish?.type||'Standard / confirm');if(el.type==='text')row('Text',el.content);{const current=await artworkFile(el,allArtwork);if(!current)throw new Error('Artwork could not be rendered. Reopen it and try again.');await image(current.src,'Current artwork',65)}}
 heading('Production instructions');for(const [key,value] of Object.entries(state.extraDetails??{}))if(value&&!key.startsWith('designConfirmed:')&&!key.startsWith('designPrint:'))row(({designFabric:'Fabric requirements',designTrims:'Trim and lining materials',designColours:'Colour matching',designConstruction:'Construction instructions',designFinish:'Wash and finishing',designDecoration:'Decoration plan'} as Record<string,string>)[key]??key,value);
 for(const entry of Object.values(state.pageReferences??{})){row(entry.title,entry.specification||entry.notes);for(const group of entry.groups??[])row(group.title,group.points.join(' / '));for(const file of entry.files){row('Reference file',file.name);if(file.src?.startsWith('data:image/'))await image(file.src,file.name,90)}}
 heading('Labels, packaging & quantities');row('Label plan',state.labelType||'Not requested');row('Packaging plan',state.packagingType||'Not requested');for(const l of state.garmentLabels??[])row('Label',[l.brand,l.category,l.method,l.position,l.widthMm+' x '+l.heightMm+' mm'].filter(Boolean).join(' / '));
 const runs=state.orderQuantities?[state.orderQuantities.sample,...state.orderQuantities.bulkRuns]:[];for(const run of runs)row(run.kind+' sizes',productProfile(garment)?.oneSize?'One size: '+Object.values(run.bySize).reduce((sum,n)=>sum+n,0):Object.entries(run.bySize).map(([size,n])=>size.toUpperCase()+': '+n).join(' / '));
 const total=pdf.getNumberOfPages();for(let i=1;i<=total;i++){pdf.setPage(i);pdf.setFontSize(8);pdf.setTextColor('#777777');pdf.text('Draft / '+i+' of '+total,194,289,{align:'right'})}
 return {blob:pdf.output('blob'),fileName:'Ceriga-Design-Tech-Pack-'+(name.replace(/[^a-z0-9]+/gi,'-')||'Design')+'.pdf',pageCount:total};
}
export async function downloadDesignTechPack(state:BuilderState,name:string){const result=await buildDesignTechPack(state,name),url=URL.createObjectURL(result.blob),a=document.createElement('a');a.href=url;a.download=result.fileName;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000)}
