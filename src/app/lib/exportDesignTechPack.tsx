import {jsPDF} from 'jspdf';
import {createRoot} from 'react-dom/client';
import {ProjectGarmentPreview} from '../components/studio/ProjectGarmentPreview';
import type {BuilderState} from '../pages/Builder';
import { captureCanvas } from './captureCanvas';
import {trimCanvas} from './garmentPicture';
import {designArtwork,designTechPackChecks} from './designTechPack';
import {resolveStudioArtwork} from './studioArtwork';
import {ribWidthMm} from '../data/ribWidth';
import {FABRIC_LIBRARY,fabricLookSummary,withLook} from '../data/garmentFabrics';
import {importedMeasurementGuides} from '../data/importedGarmentMeasurements';
import {svgToPngDataUrl,dataUrlToPngDataUrl} from './techPackRasterize';
import type {ImportedGarmentView} from '../data/importedGarment';

const frames=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
async function picture(state:BuilderState,view:ImportedGarmentView){
 const id='design-export-'+crypto.randomUUID(),host=document.createElement('div');host.dataset.lsThumb=id;
 Object.assign(host.style,{position:'fixed',left:'0',top:'0',zIndex:'-2147483647',width:'700px',height:'700px',pointerEvents:'none',background:'transparent'});document.body.appendChild(host);
 const root=createRoot(host);
 try{
  root.render(<ProjectGarmentPreview state={state} garmentType={state.garmentType} view={view} fill={false} className="h-full w-full"/>);
  for(let i=0;i<100&&!host.querySelector('svg path');i++)await new Promise(r=>setTimeout(r,50));
  if(!host.querySelector('svg path'))throw new Error('The uploaded garment preview is not ready. Reopen the garment and try again.');
  await document.fonts.ready;let prior='',stable=0;for(let i=0;i<60&&stable<3;i++){await frames();const markup=host.innerHTML;stable=markup===prior?stable+1:0;prior=markup;}await Promise.all([...host.querySelectorAll('img')].map(img=>img.decode()));await frames();
  const canvas=await captureCanvas(host,{pixelRatio:2,cacheBust:false,skipFonts:false,style:{position:'relative',left:'0',top:'0',transform:'none',zIndex:'0'}});
  const pixels=canvas.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height).data;
  if(!pixels.some((v,i)=>i%4===3&&v>8))throw new Error('The garment preview was blank. Reopen the design before exporting.');
  return trimCanvas(canvas).toDataURL('image/png');
 }finally{root.unmount();host.remove()}
}
function guideSvg(state:BuilderState,view:ImportedGarmentView){
 const garment=state.importedGarment!;
 const guides=importedMeasurementGuides(garment,view).filter(g=>g.points.length>1&&g.length>0);
 const strip=(raw:string)=>raw.replace(/^[\s\S]*?<svg[^>]*>/i,'').replace(/<\/svg>\s*$/i,'');
 const parts=garment.parts.filter(p=>p.view===view&&p.structural).map(p=>strip(p.svg)).join('');
 const lines=guides.map((g,i)=>{const a=g.points[0];return '<polyline points="'+g.points.map(p=>p.map(v=>v*2048).join(',')).join(' ')+'" fill="none" stroke="#bd3329" stroke-width="5"/><text x="'+(a[0]*2048+10)+'" y="'+(a[1]*2048-10)+'" fill="#bd3329" font-size="35">'+(i+1)+'</text>'}).join('');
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
 heading('Design tech pack');row('Style',name);row('Garment',garment.manifest.garmentType);row('Production status',checks.every(c=>c.confirmed)?'Specifications reviewed by customer. Maker approval / sampling still required.':'Draft with open specifications; not approved for production.');for(const c of checks)row(c.title,c.confirmed?'Reviewed':'To review');row('Image interpretation', 'Fit, material and construction inferred from the image are suggestions until confirmed. Numeric measurements are never inferred from pixels.');
 for(const view of ['front','back'] as const){
  if(!garment.parts.some(p=>p.view===view)){row(view+' view','Not supplied. Add a reference or explicitly approve a proposed back before production.');continue}
  heading(view==='front'?'Front design':'Back design');
  if(view==='back'&&garment.manifest.backView?.inference)row('Estimated back','Generated from the front; not a supplied back reference. Requires customer approval.');
  await image(await picture(state,view),'Current editable design',155);
  const source=garment.sourceImages?.[view]??(garment.manifest.view===view?garment.sourceImage:undefined);
  if(source){heading(view+' source reference');await image(source,'Original uploaded reference',175)}
  const {guides,svg}=guideSvg(state,view);if(guides.length){heading(view+' measurement guides');const drawing=await svgToPngDataUrl(svg,1400,1400);if(!drawing)throw new Error('Measurement guide diagram could not be rendered');await image(drawing,'Guide positions on traced pattern',125);guides.forEach((g,i)=>row((i+1)+'. '+g.name,g.status==='supplied'&&g.millimetres!==null?g.millimetres+' mm (supplied)': 'Guide placement only. Finished size to be supplied / approved.'))}
 }
 if(Object.keys(state.measurements??{}).length||garment.sizeMeasurements){heading('Supplied measurement values');for(const [id,sizes] of Object.entries(state.measurements??{}))row(id+' (cm)',Object.entries(sizes).filter(([,v])=>v.trim()).map(([size,value])=>size.toUpperCase()+': '+value).join(' / '));for(const [view,rows] of Object.entries(garment.sizeMeasurements??{}))for(const [id,sizes] of Object.entries(rows??{}))row(view+' / '+id+' (mm)',Object.entries(sizes??{}).map(([size,value])=>size.toUpperCase()+': '+value).join(' / '))}
 heading('Fabric & colour');const fabric=FABRIC_LIBRARY.find(f=>f.id===state.fabricAssignments?.garmentDefault);row('Selected fabric',fabric?.name??state.fabricType);row('Composition',state.materialSpecs?.composition||'Not confirmed - library composition is a suggestion');row('Fabric weight',state.gsm?state.gsm+' GSM':'Not specified');
 for(const [key,value] of Object.entries(state.materialSpecs??{}))if(value&&!['composition','swatchPhoto','ribPresetSnapshot'].includes(key))row(key,value);
 for(const [id,look] of Object.entries(state.fabricAssignments?.looks??{})){const edited=withLook(FABRIC_LIBRARY.find(f=>f.id===id),look);const text=edited?fabricLookSummary(edited):'';if(text)row(`${edited!.name} look`,text)}
 for(const [key,pitch] of Object.entries(state.fabricAssignments?.ribWidths??{}))row('Rib width for '+(garment.parts.find(part=>part.id===key)?.name??key),'About '+ribWidthMm(pitch)+' mm per rib');
 for(const [key,id] of Object.entries(state.fabricAssignments?.assignments??{}))row('Fabric for '+key,FABRIC_LIBRARY.find(f=>f.id===id)?.name??id);
 for(const [key,id] of Object.entries(state.fabricAssignments?.categoryDefaults??{}))row('Fabric group '+key,FABRIC_LIBRARY.find(f=>f.id===id)?.name??id);
 for(const [i,c] of state.colors.entries())row('Colour '+(i+1),c.hex+(c.pantone?' / '+c.pantone:''));for(const [part,colour] of Object.entries(state.partColors??{}))row('Part colour / '+part,colour);
 heading('Construction & finishing');row('Detected construction (reference)',garment.manifest.construction);row('Selected uploaded construction',Object.entries(garment.constructionTypes??{}).map(([k,v])=>k+': '+v).join('; '));
 for(const d of state.garmentDetails??[])row(d.name||d.type,[d.type,d.fill?'Colour '+d.fill:'',d.stitch?'Thread '+d.stitch:''].filter(Boolean).join(' / '));
 heading('Artwork & decoration');const artwork=designArtwork({...state,studioArtwork:resolveStudioArtwork(state)});if(!artwork.length)row('Decoration',state.extraDetails['designDecoration']||'No separate artwork supplied. Confirm whether garment is plain.');
 for(const [i,el] of artwork.entries()){row('Artwork '+(i+1),el.layerName||el.type);row('Side',el.side??'front');row('Production method',el.printMethod||'To confirm');row('Material, size & placement',state.extraDetails['designPrint:'+el.id]||'Not specified. Preview coordinates are not production dimensions.');row('Ink / thread colour',el.color||'Refer to original artwork; confirm colour references');row('Finish',el.artworkFinish?.type||'Standard / confirm');if(el.type==='text')row('Text',el.content);else if(el.type==='image'&&el.content.startsWith('data:image/'))await image(el.content,'Artwork reference',65)}
 heading('Production instructions');for(const [key,value] of Object.entries(state.extraDetails??{}))if(value&&!key.startsWith('designConfirmed:')&&!key.startsWith('designPrint:'))row(({designFabric:'Fabric requirements',designTrims:'Trim and lining materials',designColours:'Colour matching',designConstruction:'Construction instructions',designFinish:'Wash and finishing',designDecoration:'Decoration plan'} as Record<string,string>)[key]??key,value);
 for(const entry of Object.values(state.pageReferences??{})){row(entry.title,entry.specification||entry.notes);for(const group of entry.groups??[])row(group.title,group.points.join(' / '));for(const file of entry.files){row('Reference file',file.name);if(file.src?.startsWith('data:image/'))await image(file.src,file.name,90)}}
 heading('Labels, packaging & quantities');row('Label plan',state.labelType||'Not requested');row('Packaging plan',state.packagingType||'Not requested');for(const l of state.garmentLabels??[])row('Label',[l.brand,l.category,l.method,l.position,l.widthMm+' x '+l.heightMm+' mm'].filter(Boolean).join(' / '));
 const runs=state.orderQuantities?[state.orderQuantities.sample,...state.orderQuantities.bulkRuns]:[];for(const run of runs)row(run.kind+' sizes',Object.entries(run.bySize).map(([size,n])=>size.toUpperCase()+': '+n).join(' / '));
 const total=pdf.getNumberOfPages();for(let i=1;i<=total;i++){pdf.setPage(i);pdf.setFontSize(8);pdf.setTextColor('#777777');pdf.text('Draft / '+i+' of '+total,194,289,{align:'right'})}
 return {blob:pdf.output('blob'),fileName:'Ceriga-Design-Tech-Pack-'+(name.replace(/[^a-z0-9]+/gi,'-')||'Design')+'.pdf',pageCount:total};
}
export async function downloadDesignTechPack(state:BuilderState,name:string){const result=await buildDesignTechPack(state,name),url=URL.createObjectURL(result.blob),a=document.createElement('a');a.href=url;a.download=result.fileName;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000)}
