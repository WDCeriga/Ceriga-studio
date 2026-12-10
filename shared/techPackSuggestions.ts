import type {Finding,RequirementId,TechPackAnswer,TechPackStyle} from './techPackIntake.ts';

export type IntakeOption={id:string;label:string;value:string};
export type IntakeQuestion={id:string;question:string;options:IntakeOption[]};

/** Proposals for customer approval, never specifications extracted from a PDF. */
/** Proposals for customer approval, never specifications extracted from a PDF.
 *  Each choice is [what the customer reads, the exact detail sent to the factory]. */
type Choice=[label:string,value:string];
export function fallbackOptions(id:RequirementId,garment:TechPackStyle['garment'],question=''):IntakeOption[]{
 const name={tshirt:'T-shirt',hoodie:'hoodie',trousers:'trousers',tanktop:'tank top',other:'garment'}[garment];
 const fleece=garment==='hoodie'||garment==='trousers';
 let values:Record<RequirementId,Choice[]>={
  identity:[['Regular fit',`Regular ${name}`],['Relaxed fit',`Relaxed ${name}`],['Slim fit',`Slim ${name}`],['Oversized fit',`Oversized ${name}`]],
  drawings:[[`Use Ceriga's ${name}`,`Use the Ceriga ${name} base`],['Use my picture','Use my attached view'],['Match the back to the front','Develop a matching back from my front'],['Ceriga draws it for me','Ceriga to draw from my description']],
  measurements:[['Ceriga standard sizes','Use Ceriga regular-fit size M as a starting point'],['Use my measurements','Use my attached measurements'],['Copy a sample I send','Match a sample I will send'],['Work it out together','Develop sizing together before sampling']],
  materials:fleece?[['Soft fleece, medium weight','Brushed fleece, 80/20 cotton/polyester, 350 GSM'],['Lighter 100% cotton','French terry, 100% cotton, 320 GSM'],['Thick heavy fleece','Heavy fleece, 100% cotton, 450 GSM'],['Light everyday fleece','Loopback jersey, 80/20 cotton/polyester, 280 GSM']]
   :[['Classic cotton','Single jersey, 100% cotton, 180 GSM'],['Thick premium cotton','Combed cotton jersey, 100% cotton, 220 GSM'],['Cotton with stretch','Stretch jersey, 95/5 cotton/elastane, 200 GSM'],['Sporty polyester','Performance jersey, 100% polyester, 160 GSM']],
  colours:[['Black','Black; match approved fabric swatch'],['White','White; match approved fabric swatch'],['Navy','Navy; match approved fabric swatch'],['Colours in my picture','Use the colours in my reference; approve swatches first']],
  construction:[["Ceriga's standard sewing",'Use Ceriga standard construction for this garment'],['Copy my picture','Match the visible construction in my reference'],['Use my notes','Use my attached construction details'],['Ceriga suggests it','Ceriga to propose construction before sampling']],
  trims:[['No pockets or zips','No additional pockets or hardware'],['Copy my picture','Match the pockets in my reference'],['Side pockets','Use standard side seam pockets'],['Use my notes','Use my attached trim details']],
  artwork:[['No print','Plain garment, no artwork'],['Print my design','Use my supplied print artwork'],['Embroider my design','Use my supplied embroidery artwork'],['Help me choose','Confirm artwork method and placement with Ceriga']],
  labels:[['Basic care label only','No custom branding labels; confirm applicable care/content label'],['Care and size labels','Standard care/content and size labels'],['Use my label design','Use my attached label artwork'],['Design labels with Ceriga','Develop custom labels with Ceriga']],
  packaging:[['Standard packing','Standard protective packing'],['No special packaging','No custom packaging'],['One clear bag each','Individual clear bags'],['Recyclable paper sleeves','Recyclable paper sleeves; confirm suitability']],
  quantities:[['50 to 100','Quote 50–100 units'],['100 to 300','Quote 100–300 units'],['300 to 500','Quote 300–500 units'],['Compare 100, 300 and 500','Compare prices for 100, 300 and 500 units']],
 };
 if(id==='measurements'&&/size range|sizes offered|which sizes/i.test(question))values.measurements=[['S to XL','Sizes S–XL'],['XS to XXL','Sizes XS–XXL'],['One size first','One size to develop first'],['Ceriga suggests sizes','Ceriga to recommend a size range']];
 if(id==='measurements'&&/base size|sample be/i.test(question))values.measurements=[['Size M','Base size M'],['Size L','Base size L'],['Size S','Base size S'],['Same as my sample','Match my reference sample size']];
 if(id==='materials'&&/rib|contrast|lining/i.test(question))values.materials=[['Matching stretchy rib','Matching cotton/elastane rib; approve sample'],['Same as the main fabric','Self-fabric finish in the main fabric'],['Matching lining','Matching jersey lining; approve sample'],['Ceriga suggests it','Ceriga to recommend a compatible material']];
 if(id==='quantities'&&/size breakdown|size split|by size|each size/i.test(question))values.quantities=[['Ceriga suggests a split','Ceriga to suggest a balanced size split'],['Same number per size','Equal quantities per size'],['Use my size list','Use my attached size breakdown'],['Decide after the quote','Confirm size split after the quote']];
 return values[id].map(([label,value],index)=>({id:`suggestion-${index+1}`,label,value}));
}

/** Factory checklist terms, asked as plain questions a first-time customer understands. */
const PLAIN_QUESTIONS:Record<string,string>={
 'Intended fit or silhouette':'What fit should it be?',
 'Chest width / circumference':'How wide is the chest?',
 'Body length':'How long is the body?',
 'Shoulder width':'How wide are the shoulders?',
 'Sleeve length':'How long are the sleeves?',
 'Armhole depth':'How deep are the armholes?',
 'Waist measurement':'How wide is the waist?',
 'Hip / seat measurement':'How wide are the hips?',
 'Inseam or outseam length':'How long are the legs?',
 'Rise measurement':'How high is the waist? (crotch to waistband)',
 'Leg / cuff opening':'How wide are the leg openings?',
 'Neck shape and finish':'What shape is the neck?',
 'Sleeve / shoulder construction':'How are the sleeves joined on?',
 'Hooded or hoodless construction':'Does it have a hood?',
 'Normal, muscle or racerback tank construction':'Which tank style is it?',
 'Armhole edge finish':'How are the armhole edges finished?',
 'Trouser / shorts leg silhouette':'What shape are the legs?',
 'Waistband construction':'What kind of waistband?',
 'Fly construction':'Zip fly, button fly or none?',
 'Hem / cuff finish':'How are the hems and cuffs finished?',
 'Seam / stitch method':'How should it be sewn?',
 'Rib / binding material specification':'What should the ribbed edges be made of?',
 'Contrast panel / mesh material':'What fabric for the contrast parts?',
 'Wash / finish specification':'Any wash or finish? (e.g. washed, faded)',
 'Pocket type, dimensions and placement':'What pockets, how big, and where?',
 'Drawstring / cord dimensions and finish':'What kind of drawstring?',
 'Zip type / size and placement':'What zip, and where?',
 'Eyelets, tips, toggles and cord lock specification':'Any eyelets, cord tips or toggles?',
 'Utility hardware / patches / tabs specification':'Any patches, tabs or hardware?',
 'Artwork finished size':'How big is the print?',
 'Artwork placement':'Where does the print go?',
 'Trim / pocket placement':'Where do the pockets and trims go?',
 'Band / cuff height':'How tall are the cuffs and waistband?',
 'Hood height / depth':'How big is the hood?',
 'Label dimensions':'How big are the labels?',
 'Care label instructions / composition':'What goes on the care label?',
 'Custom panel / seam placement':'Where do the panels and seams go?',
 'Contrast part colour reference':'What colour are the contrast parts?',
 'Custom packaging dimensions or identified standard':'What size is the packaging?',
 'Label content / care instructions':'What text goes on the labels?',
 'Label placement and attachment':'Where are the labels sewn on?',
 'Numeric order quantity':'How many pieces do you want?',
 'Quantities by size':'How many of each size?',
};
export const plainQuestion=(detail:string)=>PLAIN_QUESTIONS[detail.trim()]??detail;

export function questionsForFinding(finding:Finding,garment:TechPackStyle['garment']):IntakeQuestion[]{
 if(finding.status==='found'||finding.status==='not_applicable')return [];
 const provided=finding.questions?.filter(q=>typeof q.question==='string'&&q.question.trim()).slice(0,8);
 const labels=provided?.length?provided.map(q=>q.question):finding.missingDetails?.length?finding.missingDetails.slice(0,8).map(plainQuestion):({
  identity:['What fit should it be?'],drawings:['How do we get the front design?','How do we get the back design?'],
  measurements:['Which size should the sample be?','Where do the measurements come from?','Which sizes do you want?'],
  materials:['Which fabric do you want?'],colours:['Which colours do you want?'],construction:['How should it be sewn?'],
  trims:['Any pockets or zips?'],artwork:['Print or embroidery?'],labels:['Do you want your own labels?'],packaging:['How should each piece be packed?'],quantities:['How many pieces do you want?'],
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
