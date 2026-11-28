import {applicableBuilderRequirements,builderRequirementMet} from '../../../shared/techPackBuilderRequirements';
import {TECH_PACK_CHECKLIST_VERSION,TECH_PACK_CHECKLIST,type Finding,type RequirementId,type TechPackAnalysis} from '../../../shared/techPackIntake';

type PageText={page:number;lines:string[]};
// These patterns check explicitly written facts only. Visual specifications require review.
const checks:Record<RequirementId,RegExp[]>={
  identity:[/\b(style|product|garment)\b/i,/\b(t[ -]?shirt|hoodie|sweatshirt|trousers|shorts|joggers|tank|singlet)\b/i],
  drawings:[],
  measurements:[/\b(chest|waist|inseam|body length)\b/i,/\b(cm|mm|inches)\b/i,/\b(base size|sample size)\b/i,/\b(size range|sizes|grading)\b/i],
  materials:[/\b(cotton|polyester|nylon|linen|viscose|wool|elastane|spandex)\b/i,/\d\s*%/,/\d\s*(GSM|g\/m2|g\/m²)\b/i],
  colours:[/\b(colou?r|colou?rway|pantone)\b/i,/(pantone\s+[\w -]+|#[0-9a-f]{6}\b)/i],
  construction:[/\b(seam|stitch)\b/i,/\b(hem|cuff)\b/i,/\b(neck(?:line)?|collar|waistband|armhole|hood)\b/i],
  trims:[/\b(pocket|zipper|drawstring|eyelet|cord|hardware)\b/i,/\d\s*(cm|mm)\b/i],
  artwork:[/\b(print|embroidery|artwork|logo)\b/i,/\b(screen print|embroidery|DTF|DTG|heat transfer|sublimation)\b/i,/\b(placement|position)\b/i,/\d\s*(cm|mm)\b/i],
  labels:[/\b(care label|main label|size label)\b/i,/\b(content|composition|wash|brand)\b/i,/\b(placement|inside|seam|back neck)\b/i],
  packaging:[/\b(packaging|polybag|packing|mailer|hangtag)\b/i,/\b(standard|individual|fold|size|dimensions)\b/i],
  quantities:[/\b(quantity|quantities|units)\b/i,/\b(breakdown|XS|XXL|small|medium|large)\b/i],
};
export function testReviewFromPages(pages:PageText[],options:{purpose?:'sample'|'quote'}={}):TechPackAnalysis{
  if(!pages.length)throw new Error('This PDF has no readable pages.');
  const markers=pages.flatMap(page=>page.lines.flatMap(line=>{
    const match=line.match(/^(?:style(?: name| code| no\.?)?|product name)\s*[:#]\s*(.{2,100})$/i);
    return match?[{name:match[1].trim(),page:page.page}]:[];
  }));
  if(!markers.length){const title=pages.flatMap(page=>page.lines).join(' ').match(/STYLE NAME\s*:\s*(.{2,100}?)(?=\s+(?:DATE|SIZE RANGE|PAGE|DESIGNER)\b|$)/i);if(title)markers.push({name:title[1].trim(),page:1});}
  const names=[...new Set(markers.map(item=>item.name))];
  if(names.length>20)throw new Error('The test reader supports up to 20 styles per PDF. Split this document into smaller tech packs.');
  const styles=(names.length?names:['Uploaded garment']).map((name,index)=>{
    const assigned=names.length>1?pages.filter(page=>{
      const prior=markers.filter(marker=>marker.page<=page.page).at(-1);
      return (prior?.name??names[0])===name;
    }):pages;
    const lines=assigned.flatMap(page=>page.lines);
    const allText=lines.join('\n');
    const garment=/trousers|shorts|joggers|tracksuit under|pant(?:s| wid)/i.test(name+' '+allText)?'trousers':/racerback|tank|singlet/i.test(name+' '+allText)?'tanktop':/hoodie|sweatshirt/i.test(name+' '+allText)?'hoodie':/t[ -]?shirt/i.test(allText)?'tshirt':'other';
    const featureText=lines.filter(line=>!/(?:\bno\b|:\s*(?:none|n\/a|not applicable))[^\n]*$/i.test(line)).join('\n');
    const purpose=options.purpose??(/(?:1st|first|proto|sample)\s+(?:sample|order)|sample (?:order|request)/i.test(allText)?'sample':'quote');
    const requirements=applicableBuilderRequirements(garment,featureText);
    const findings=TECH_PACK_CHECKLIST.map(rule=>{
      const rules=checks[rule.id];
      const details=requirements.filter(item=>item.group===rule.id);
      const missingDetails=details.filter(item=>!builderRequirementMet(item,lines)).map(item=>item.label);
      const hits=assigned.flatMap(page=>page.lines.filter(line=>rules.some(pattern=>pattern.test(line))).map(line=>({page:page.page,quote:line.slice(0,300)})));
      const matched=rules.filter(pattern=>pattern.test(allText)).length;
      const explicitNone=!rule.required&&new RegExp('(?:'+rule.id+'|'+(rule.id==='artwork'?'print|embroidery':rule.id==='trims'?'pockets|hardware':rule.id==='labels'?'label':'packing')+')\\s*[:—-]\\s*(?:none|not applicable|n/a)\\b','i');
      const none=explicitNone&&assigned.flatMap(page=>page.lines.map(line=>({page:page.page,quote:line}))).find(item=>explicitNone.test(item.quote));
      const mentioned=details.length>0|| (rule.id==='trims'?/\b(pocket|zipper|drawstring|drawcord|hardware|patch|webbing|tab|reflective|side tape)\b/i.test(featureText):rule.id==='artwork'?/\b(print|embroidery|artwork|logo|DTF|DTG)\b/i.test(featureText):rule.id==='labels'?/\b(label|labels|branding|hangtag)\b/i.test(featureText):rule.id==='packaging'?/\b(packaging|polybag|packing|mailer|hangtag)\b/i.test(featureText):true);
      const absentOptional=!rule.required&&!mentioned;
      if(rule.id==='quantities'){
        if(!/\b(?:quantity|quantities|total|units)\b[^\n]*\d|\d+\s*(?:units|pcs|pieces)\b/i.test(allText))missingDetails.push('Numeric order quantity');
        if(!/\b(?:XXS|XS|S|M|L|XL|XXL|XXXL|small|medium|large)\s*[:= -]?\s*\d+\b|\d+\s*(?:units|pcs)\s*(?:in )?size\s+\w+/i.test(allText))missingDetails.push('Quantities by size');
      }
      const groupMet=rule.id==='trims'?details.length>0&&!missingDetails.length:matched===rules.length&&!missingDetails.length;
      let status=none&&mentioned?'conflicting':none&&!mentioned||absentOptional?'not_applicable':!rules.length?'unclear':groupMet?'found':hits.length?'unclear':'missing';
      let importance:Finding['importance']=['identity','drawings','measurements','materials','colours',...(purpose==='quote'?['quantities']:[])].includes(rule.id)?'required':['labels','packaging'].includes(rule.id)?'optional':'recommended';
      if(rule.id==='identity'&&/\b(style|garment|product)\b/i.test(allText)&&garment!=='other')status='found';
      if(rule.id==='materials'&&/\b(cotton|fleece|polyester|nylon|linen|viscose|wool|jersey|elastane|spandex)\b/i.test(allText))status='found';
      if(rule.id==='colours'&&/pantone\s+[\w-]+|#[0-9a-f]{6}\b|\b(?:colou?r|body)\s*[:=-]\s*(?:black|white|green|blue|red|navy|grey|gray|cream|beige)/i.test(allText))status='found';
      if(rule.id==='measurements'){
        const length=/\b(?:body length|garment length|back length|HPS|inseam|outseam|length from the waistband)\b[^\n]*\d|\b(?:inseam|outseam)\s*[:=]?\s*\d/i.test(allText);
        const width=garment==='trousers'?/\bwaist(?:band)?(?: width)?\b[^\n]*\d/i.test(allText):/\b(?:chest|bust|pit.to.pit)\b[^\n]*\d/i.test(allText);
        const size=/\b(?:base size|sample size|size range|size)\s*[:=]?\s*(?:XXS|XS|S|M|L|XL|XXL|2XL|3XL|\d+)/i.test(allText);
        if(length&&width&&size&&/\b(?:cm|mm|inches|inch)\b/i.test(allText))status='found';
      }
      if(status==='found')missingDetails.length=0;
      return {id:rule.id,status,importance,value:absentOptional?'No optional '+rule.label.toLowerCase()+' specified. This does not block the intake review.':none?none.quote:hits.map(item=>item.quote).slice(0,5).join('\n'),
        missingDetails,question:status==='conflicting'?'This optional feature is marked absent but is also specified elsewhere. Clarify which instruction applies.':missingDetails.length?'Add or clarify: '+missingDetails.join('; ')+'.':status==='found'?'Matching written specifications are present. Add corrections only if needed.':rule.id==='drawings'?'Check that the PDF contains the required garment views. This test reader cannot inspect drawings.':rule.prompt,
        evidence:none?[none]:assigned.flatMap(page=>page.lines.filter(line=>rules.some(pattern=>pattern.test(line))||details.some(detail=>detail.test.test(line))).map(line=>({page:page.page,quote:line.slice(0,300)}))).slice(0,12)} as Finding;
    });
    return {id:'style-'+(index+1),name,garment,findings} as TechPackAnalysis['styles'][number];
  });
  return {version:1,mode:'test',checklistVersion:TECH_PACK_CHECKLIST_VERSION,pageCount:pages.length,styles,summary:'Local test review based on readable PDF text. Drawings, scanned pages and manufacturing correctness need your review.'};
}
export async function testReviewPdf(file:Blob,options:{purpose?:'sample'|'quote'}={}){
  const {getDocument,GlobalWorkerOptions}=await import('pdfjs-dist');
  const worker=(await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  GlobalWorkerOptions.workerSrc=worker;
  const task=getDocument({data:new Uint8Array(await file.arrayBuffer())});
  try{
    const pdf=await task.promise;
    if(pdf.numPages>150)throw new Error('The test reader supports up to 150 pages. Split this PDF into smaller tech packs.');
    const pages:PageText[]=[];
    for(let n=1;n<=pdf.numPages;n++){
      const page=await pdf.getPage(n),text=await page.getTextContent();
      const lines:string[]=[];let line='',lastY:number|undefined;
      for(const item of text.items){
        if(!('str' in item))continue;
        const y=item.transform[5];
        if(lastY!==undefined&&Math.abs(y-lastY)>3&&line.trim()){lines.push(line.trim());line='';}
        line+=item.str+' ';lastY=y;
        if(item.hasEOL){if(line.trim())lines.push(line.trim());line='';lastY=undefined;}
      }
      if(line.trim())lines.push(line.trim());
      pages.push({page:n,lines});page.cleanup();
    }
    return testReviewFromPages(pages,options);
  }catch(error){
    if(error instanceof Error&&/password/i.test(error.message))throw new Error('This PDF is password protected. Upload an unlocked copy.');
    throw error;
  }finally{await task.destroy();}
}

