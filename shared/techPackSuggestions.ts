import type {Finding,RequirementId,TechPackAnswer,TechPackStyle} from './techPackIntake.ts';

export type IntakeOption={id:string;label:string;value:string};
export type IntakeQuestion={id:string;question:string;options:IntakeOption[]};

/** Proposals for customer approval, never specifications extracted from a PDF. */
export function fallbackOptions(id:RequirementId,garment:TechPackStyle['garment'],question=''):IntakeOption[]{
 const name={tshirt:'T-shirt',hoodie:'hoodie',trousers:'trousers',tanktop:'tank top',other:'garment'}[garment];
 let values:Record<RequirementId,string[]>={
  identity:[`Regular ${name}`,`Relaxed ${name}`,`Slim ${name}`,`Oversized ${name}`],
  drawings:[`Use the Ceriga ${name} base`,`Use my attached view`,`Develop a matching back from my front`,`Ceriga to draw from my description`],
  measurements:['Use Ceriga regular-fit size M as a starting point','Use my attached measurements','Match a sample I will send','Develop sizing together before sampling'],
  materials:garment==='hoodie'||garment==='trousers'?['Brushed fleece, 80/20 cotton/polyester, 350 GSM','French terry, 100% cotton, 320 GSM','Heavy fleece, 100% cotton, 450 GSM','Loopback jersey, 80/20 cotton/polyester, 280 GSM']:['Single jersey, 100% cotton, 180 GSM','Combed cotton jersey, 100% cotton, 220 GSM','Stretch jersey, 95/5 cotton/elastane, 200 GSM','Performance jersey, 100% polyester, 160 GSM'],
  colours:['Black; match approved fabric swatch','White; match approved fabric swatch','Navy; match approved fabric swatch','Use the colours in my reference; approve swatches first'],
  construction:['Use Ceriga standard construction for this garment','Match the visible construction in my reference','Use my attached construction details','Ceriga to propose construction before sampling'],
  trims:['No additional pockets or hardware','Match the pockets in my reference','Use standard side seam pockets','Use my attached trim details'],
  artwork:['Plain garment, no artwork','Use my supplied print artwork','Use my supplied embroidery artwork','Confirm artwork method and placement with Ceriga'],
  labels:['No custom branding labels; confirm applicable care/content label','Standard care/content and size labels','Use my attached label artwork','Develop custom labels with Ceriga'],
  packaging:['Standard protective packing','No custom packaging','Individual clear bags','Recyclable paper sleeves; confirm suitability'],
  quantities:['Quote 50–100 units','Quote 100–300 units','Quote 300–500 units','Compare prices for 100, 300 and 500 units'],
 };
 if(id==='measurements'&&/size range|sizes offered/i.test(question))values.measurements=['Sizes S–XL','Sizes XS–XXL','One size to develop first','Ceriga to recommend a size range'];
 if(id==='measurements'&&/base size/i.test(question))values.measurements=['Base size M','Base size L','Base size S','Match my reference sample size'];
 if(id==='materials'&&/rib|contrast|lining/i.test(question))values.materials=['Matching cotton/elastane rib; approve sample','Self-fabric finish in the main fabric','Matching jersey lining; approve sample','Ceriga to recommend a compatible material'];
 if(id==='quantities'&&/size breakdown|size split|by size/i.test(question))values.quantities=['Ceriga to suggest a balanced size split','Equal quantities per size','Use my attached size breakdown','Confirm size split after the quote'];
 return values[id].map((value,index)=>({id:`suggestion-${index+1}`,label:value,value}));
}

export function questionsForFinding(finding:Finding,garment:TechPackStyle['garment']):IntakeQuestion[]{
 if(finding.status==='found'||finding.status==='not_applicable')return [];
 const provided=finding.questions?.filter(q=>typeof q.question==='string'&&q.question.trim()).slice(0,8);
 const labels=provided?.length?provided.map(q=>q.question):finding.missingDetails?.length?finding.missingDetails.slice(0,8):({
  identity:['Which garment and fit should we start with?'],drawings:['How should we establish the front view?','How should we establish the back view?'],
  measurements:['Which base size should we develop?','How should we establish the key measurements?','Which sizes would you like?'],
  materials:['Which main fabric would you like?'],colours:['Which colours should we quote?'],construction:['How should we finish this garment?'],
  trims:['Which pockets or trims would you like?'],artwork:['Would you like print or embroidery?'],labels:['Would you like custom labels?'],packaging:['How would you like it packed?'],quantities:['How many units should we quote?'],
 } satisfies Record<RequirementId,string[]>)[finding.id];
 return labels.map((question,index)=>({id:`detail-${index+1}`,question,options:(provided?.[index]?.options?.filter(o=>typeof o.label==='string'&&typeof o.value==='string'&&o.value.trim()).slice(0,4).map((o,i)=>({...o,id:`suggestion-${i+1}`})))?.length===4?provided![index].options.slice(0,4).map((o,i)=>({...o,id:`suggestion-${i+1}`})):fallbackOptions(finding.id,garment,question)}));
}

export function intakeFindings(style:TechPackStyle,answers:Record<string,TechPackAnswer>={}):Finding[]{
 return style.findings.flatMap(finding=>{
  // Old drafts retain their category-level answers and verdicts.
  if(answers[`${style.id}.${finding.id}`])return [{...finding,options:fallbackOptions(finding.id,style.garment,finding.question)}];
  const questions=questionsForFinding(finding,style.garment);
  return questions.length?questions.map(q=>({...finding,question:q.question,detailId:q.id,options:q.options,questions:undefined,
   importance:/grading|tolerances?|pantone|exact shade|stitch (?:recipe|density)/i.test(q.question)?'recommended' as const:finding.importance,
  })):[finding];
 });
}
export function findingAnswerKey(styleId:string,finding:Finding){return `${styleId}.${finding.id}${finding.detailId?'.'+finding.detailId:''}`;}
export function selectedSuggestion(finding:Finding,answer:TechPackAnswer|undefined){
 return Boolean(answer?.confirmed&&answer.choice==='provided'&&answer.optionId&&finding.options?.some(o=>o.id===answer.optionId&&o.value===answer.text));
}
