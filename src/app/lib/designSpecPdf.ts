import {designSpecColourPreview} from './designSpecColourPreview';
import {drawSpecAnnotations} from './designSpecAnnotations';
import {designSpecSectionText,specDetails,measurementCode} from './designSpecStructured';
import {designSpecEvidence,designSpecSource,specPathLabel,SPEC_SOURCE_LABEL,type SpecEvidence} from './designSpecAutofill';
import {jsPDF} from 'jspdf';
import {SPEC_SECTIONS,designSpecIssues,type DesignSpec} from './designSpec';

type Source=SpecEvidence['source'];
/** How a value got into the tech pack, marked the same way everywhere in the PDF: a light fill and a letter, so it still reads in black and white. */
const MARK:Record<Source,{fill:string;ink:string;letter:string}>={written:{fill:'#E7EEF6',ink:'#3E5A78',letter:'D'},visual:{fill:'#FBEBD2',ink:'#8A5A12',letter:'A'},standard:{fill:'#ECECE8',ink:'#5C5C57',letter:'S'}};
const ORDER:Source[]=['written','visual','standard'];

export async function buildDesignSpecPdf(doc:DesignSpec){
 const pdf=new jsPDF(),issues=designSpecIssues(doc);let y=35;
 const next=()=>{pdf.addPage();y=35};
 const heading=(title:string)=>{if(y>235)next();pdf.setFont('helvetica','bold');pdf.setFontSize(15);pdf.setTextColor('#222222');pdf.text(title,16,y);y+=10};
 const label=(value:string)=>{pdf.setFont('helvetica','normal');pdf.setFontSize(9);pdf.setTextColor('#777777');pdf.text(value,16,y);y+=6};
 const text=(name:string,value:string)=>{if(y>258)next();label(name);pdf.setFontSize(10);pdf.setTextColor('#222222');const lines=pdf.splitTextToSize(value||'Not supplied - confirm before production',176) as string[];for(const line of lines){if(y>275)next();pdf.text(line,16,y);y+=5}y+=7};
 /** A small lettered square; (x, top) is its top-left corner. */
 const badge=(x:number,top:number,source:Source,size=4)=>{const m=MARK[source];pdf.setFillColor(m.fill);pdf.setDrawColor(m.ink);pdf.setLineWidth(.15);pdf.roundedRect(x,top,size,size,.8,.8,'FD');pdf.setFont('helvetica','bold');pdf.setFontSize(size*1.6);pdf.setTextColor(m.ink);pdf.text(m.letter,x+size/2,top+size*.74,{align:'center'});pdf.setFont('helvetica','normal')};
 const image=async(src:string,name:string,imageId?:string)=>{if(y>90)next();const im=new Image();im.src=src;await im.decode();const scale=Math.min(176/im.naturalWidth,150/im.naturalHeight);text('Reference',name);pdf.addImage(src,src.startsWith('data:image/jpeg')?'JPEG':src.startsWith('data:image/webp')?'WEBP':'PNG',16,y,im.naturalWidth*scale,im.naturalHeight*scale);if(imageId)drawSpecAnnotations(pdf,doc,imageId,{x:16,y,width:im.naturalWidth*scale,height:im.naturalHeight*scale});y+=im.naturalHeight*scale+12};

 /** The key, with how many values of each kind are still as they were filled in. */
 const key=()=>{const counts:Record<Source,number>={written:0,visual:0,standard:0};for(const path of Object.keys(doc.specEvidence||{})){const e=designSpecSource(doc,path);if(e)counts[e.source]++}
  if(y>240)next();label('How to read the sources');
  const notes:Record<Source,string>={written:'read from the customer\'s own files',visual:'read by AI from images. Confirm before production',standard:'Ceriga default where nothing was supplied'};
  for(const source of ORDER){badge(16,y-3.2,source);pdf.setFontSize(9.5);pdf.setTextColor('#222222');pdf.setFont('helvetica','bold');pdf.text(SPEC_SOURCE_LABEL[source],23,y);const w=pdf.getTextWidth(SPEC_SOURCE_LABEL[source]);pdf.setFont('helvetica','normal');pdf.setTextColor('#555555');pdf.text(` - ${notes[source]}${counts[source]?` (${counts[source]})`:''}`,23+w,y);y+=6}
  pdf.setFontSize(9.5);pdf.setTextColor('#555555');pdf.text('Unmarked values were entered or confirmed by the customer.',16,y);y+=11};

 /** Each marked value in a section, with its badge. */
 const sources=(id:string)=>{const all=designSpecEvidence(doc,id),list=id==='measurements'?all.filter(e=>!/^measurements\.[^.]+\.(value\.|tolerance$|sampleValue$)/.test(e.path)):all;if(!list.length)return;if(y>262)next();label('Sources');
  for(const e of list){const lines=pdf.splitTextToSize(specPathLabel(e.path)+': '+e.value+(e.page?` (page ${e.page})`:''),168) as string[];for(const [i,part] of lines.entries()){if(y>275)next();if(!i)badge(16,y-3.2,e.source);pdf.setFontSize(9.5);pdf.setTextColor('#222222');pdf.text(part,23,y);y+=5}}y+=6};

 /** Points of measure as a table: every graded, read or standard cell is shaded and lettered. */
 const measurementTable=()=>{const sizes=doc.sizes.filter(Boolean),sample=doc.measurements.some(r=>r.sampleValue);
  const cols=[{key:'pom',title:'Point of measure',w:0},...(sample?[{key:'sample',title:'Sample',w:16}]:[]),...sizes.map(size=>({key:'size:'+size,title:size+(size===doc.baseSize?' (base)':''),w:0})),{key:'tol',title:'Tol +/-',w:15}];
  const sizeW=Math.max(11,Math.min(18,(176-62-(sample?16:0)-15)/Math.max(1,sizes.length)));for(const c of cols)if(c.key.startsWith('size:'))c.w=sizeW;cols[0].w=176-cols.slice(1).reduce((t,c)=>t+c.w,0);
  const rowH=7;
  const header=()=>{let x=16;pdf.setFillColor('#F4F4F1');pdf.rect(16,y,176,rowH,'F');pdf.setFont('helvetica','bold');pdf.setFontSize(7.5);pdf.setTextColor('#555555');for(const c of cols){pdf.text(c.title,c.key==='pom'?x+2:x+c.w/2,y+4.7,{align:c.key==='pom'?'left':'center',maxWidth:c.w-2});x+=c.w}pdf.setFont('helvetica','normal');y+=rowH};
  if(y>240)next();label(`Measurements in ${doc.unit}`);header();
  for(const [index,row] of doc.measurements.entries()){if(y>272){next();header()}let x=16;
   for(const c of cols){
    const path=c.key==='pom'?'':c.key==='sample'?`measurements.${row.id}.sampleValue`:c.key==='tol'?`measurements.${row.id}.tolerance`:`measurements.${row.id}.value.${c.key.slice(5)}`;
    const value=c.key==='pom'?measurementCode(index)+'  '+(row.label||'Measurement'):c.key==='sample'?row.sampleValue||'':c.key==='tol'?row.tolerance:row.values[c.key.slice(5)]||'';
    const source=path&&value?designSpecSource(doc,path)?.source:undefined;
    if(source){pdf.setFillColor(MARK[source].fill);pdf.rect(x+.3,y+.3,c.w-.6,rowH-.6,'F')}
    pdf.setFontSize(8.5);pdf.setTextColor(value?'#222222':'#AAAAAA');pdf.text(value||'-',c.key==='pom'?x+2:x+c.w/2,y+4.7,{align:c.key==='pom'?'left':'center',maxWidth:c.w-3});
    if(source){pdf.setFont('helvetica','bold');pdf.setFontSize(5.5);pdf.setTextColor(MARK[source].ink);pdf.text(MARK[source].letter,x+c.w-1.2,y+2.4,{align:'right'});pdf.setFont('helvetica','normal')}
    x+=c.w}
   pdf.setDrawColor('#E4E4E0');pdf.setLineWidth(.2);pdf.line(16,y+rowH,192,y+rowH);y+=rowH}
  if(doc.measurements.some(r=>[...Object.keys(r.values).map(s=>'value.'+s),'tolerance','sampleValue'].some(k=>designSpecSource(doc,`measurements.${r.id}.${k}`)?.source==='standard'))){y+=4;pdf.setFontSize(8.5);pdf.setTextColor('#666666');pdf.text('S cells are graded from the nearest size given, using Ceriga\'s standard size steps, or use Ceriga\'s standard tolerance.',16,y,{maxWidth:176});y+=6}
  y+=8};

 heading(doc.name||'Design tech pack');text('Garment',doc.garmentName||doc.garment);text('Review status',issues.length?'DRAFT — '+issues.join('; '):'Specifications reviewed by the customer. Factory sample approval is still required.');key();
 for(const img of doc.images)await image(img.src,img.view.toUpperCase()+' / '+img.name,img.id);
 for(const[id,title]of SPEC_SECTIONS){heading(title);text(doc.fields[id].reviewed?'Reviewed':'To confirm',designSpecSectionText(doc,id)||(['labels','packaging'].includes(id)?'Optional - no custom requirements supplied.':''));
  if(id==='colours'){text('Colour previews','Illustrative screen colours only. Confirm a physical reference before production.');for(const c of specDetails(doc).colours){if(y>262)next();const preview=designSpecColourPreview(c);if(!preview.hex)continue;pdf.setFillColor(preview.hex);pdf.rect(16,y,12,8,'F');pdf.setTextColor('#444444');pdf.setFontSize(9);const name=[c.name,c.reference,c.parts].filter(Boolean).join(' / ')||c.hex;pdf.text(name,32,y+5);const source=ORDER.find(s=>Object.keys(c).some(k=>designSpecSource(doc,`colours.${c.id}.${k}`)?.source===s));if(source)badge(34+pdf.getTextWidth(name),y+2.2,source,3.6);y+=13}}
  if(id==='materials')for(const f of specDetails(doc).fabrics)if(f.swatch)await image(f.swatch,(f.part||'Fabric')+' / '+f.type);
  if(id==='construction')text('Pockets, trims & hardware',doc.fields.trims.value||'No additional trims supplied.');
  if(id==='measurements'){text('Sizing',[doc.sizes.join(', '),doc.baseSize?'Base '+doc.baseSize:'Base size not supplied','Unit: '+doc.unit].join(' · '));if(doc.measurements.length)measurementTable()}
  sources(id);
  if(id==='artwork')for(const artwork of doc.artwork.filter(a=>a.included)){await image(artwork.src,artwork.name+' / '+artwork.view);text('Method',artwork.method);text('Finished size & placement',[artwork.size,artwork.placement].filter(Boolean).join(' / '));text('Production notes',artwork.notes)}}
 // Every page: the title on the left, the three marks on the right, the page number at the foot.
 const count=pdf.getNumberOfPages();for(let i=1;i<=count;i++){pdf.setPage(i);pdf.setDrawColor('#dfdfdb');pdf.setLineWidth(.2);pdf.line(16,16,194,16);pdf.setFont('helvetica','normal');pdf.setFontSize(8);pdf.setTextColor('#777777');pdf.text('CERIGA / DESIGN TECH PACK',16,12);
  let x=194;for(const source of [...ORDER].reverse()){pdf.setFont('helvetica','normal');pdf.setFontSize(7);pdf.setTextColor('#777777');const w=pdf.getTextWidth(SPEC_SOURCE_LABEL[source]);x-=w;pdf.text(SPEC_SOURCE_LABEL[source],x,12);x-=4.4;badge(x,9.3,source,3.2);x-=5}
  pdf.setFont('helvetica','normal');pdf.setFontSize(8);pdf.setTextColor('#777777');pdf.text((issues.length?'DRAFT · ':'')+i+' / '+count,194,288,{align:'right'})}
 return{blob:pdf.output('blob'),filename:(doc.name||'Design').replace(/[^a-z0-9 -]/gi,'')+' - Draft tech pack.pdf'}}
export async function downloadDesignSpecPdf(doc:DesignSpec){const result=await buildDesignSpecPdf(doc),url=URL.createObjectURL(result.blob),a=document.createElement('a');a.href=url;a.download=result.filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),4000)}
