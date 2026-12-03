import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdir} from 'node:fs/promises';
await mkdir('node_modules/.cache/tech-pack-check',{recursive:true});
await build({entryPoints:['src/app/lib/testTechPackReview.ts','shared/techPackIntake.ts'],outdir:'node_modules/.cache/tech-pack-check',outbase:'.',bundle:true,platform:'node',format:'esm',external:['pdfjs-dist','pdfjs-dist/*'],logLevel:'silent'});
const {testReviewFromPages}=await import('../node_modules/.cache/tech-pack-check/src/app/lib/testTechPackReview.js');
const {parseTechPackAnalysis,outstandingFindings,answerKey,findingComplete,findingTier,findingUsable,defaultAnswers,DEFAULT_ANSWERS}=await import('../node_modules/.cache/tech-pack-check/shared/techPackIntake.js');
const pages=[{page:1,lines:['Style: Cotton T-shirt','Base size M; size range XS to XXL','Chest 54 cm; body length 72 cm','100% cotton, 220 GSM','Colour: Pantone 19-4006 TCX','Overlock seam; double needle hem; rib neck','Trims: none','Artwork: none','Labels: none','Packaging: none','Quantity: 100 units; breakdown small 20 medium 50 large 30']}];
const review=testReviewFromPages(pages);
assert.equal(review.mode,'test');
assert.equal(review.styles[0].findings.find(f=>f.id==='materials').status,'found');
assert.equal(review.styles[0].findings.find(f=>f.id==='drawings').status,'unclear');
assert.equal(review.styles[0].findings.find(f=>f.id==='trims').status,'not_applicable');
assert.ok(outstandingFindings({analysis:review,answers:{}}).length<11);
assert.ok(review.styles[0].findings.filter(f=>f.status==='found').every(f=>f.evidence.every(e=>pages[e.page-1].lines.includes(e.quote))));
const blank=testReviewFromPages([{page:1,lines:[]}]);
assert.ok(blank.styles[0].findings.filter(f=>!['trims','artwork','labels','packaging'].includes(f.id)).every(f=>['missing','unclear'].includes(f.status)));
const multi=testReviewFromPages([...pages,{page:2,lines:['Style: Running shorts','100% polyester, 180 GSM']}]);
assert.equal(multi.styles.length,2);
assert.equal(multi.styles[1].garment,'trousers');
assert.ok(multi.styles[1].findings.flatMap(f=>f.evidence).every(e=>e.page===2));
const raw=structuredClone(review);raw.styles[0].findings[0].evidence=[];
assert.equal(parseTechPackAnalysis(raw).styles[0].findings[0].status,'unclear');
assert.throws(()=>parseTechPackAnalysis({...review,styles:[]}));
const answers=Object.fromEntries(review.styles[0].findings.map(f=>[answerKey('style-1',f.id),{choice:'provided',text:'Confirmed specification from PDF',confirmed:true}]));
assert.equal(outstandingFindings({analysis:review,answers}).length,0);
assert.equal(findingComplete(review.styles[0].findings[0],{choice:'not_applicable',text:'No',confirmed:true}),false,'garment cannot be marked not needed');
assert.equal(findingComplete(review.styles[0].findings[0],{choice:'please_advise',text:'',confirmed:true}),true,'Ceriga recommendation always passes');
console.log('Tech pack checks passed: text evidence, scanned PDFs, multiple styles, optional details, provider validation and must-have gating.');

const common=['Base size M; size range S M L','100% cotton, 220 GSM','Colour: Pantone 19-4006 TCX','Quantity: 100 units; breakdown S 20 M 50 L 30'];
const examples={
 tshirt:['Style: Regular T-shirt','Chest 54 cm; body length 72 cm; shoulder width 46 cm; sleeve length 22 cm','Crew neckline; short sleeves; overlock seam; double-needle hem'],
 hoodie:['Style: Relaxed hoodie','Chest 60 cm; body length 74 cm; shoulder width 54 cm; sleeve length 62 cm; hood height 34 cm','Lined hood; lining 100% cotton; long sleeves; overlock seam; double-needle hem'],
 trousers:['Style: Straight trousers','Waist 40 cm; hip 54 cm; inseam 78 cm; front rise 30 cm; leg opening 22 cm','Elastic waistband; straight leg; overlock seam; open hem'],
 tanktop:['Style: Regular tank','Chest 52 cm; body length 70 cm; armhole depth 24 cm','Regular tank; scoop neckline; armhole raw edge; overlock seam; single-fold hem'],
};
for(const [family,spec] of Object.entries(examples)){
 const report=testReviewFromPages([{page:1,lines:[...spec,...common]}]);
 assert.equal(report.styles[0].garment,family);
 assert.equal(outstandingFindings({analysis:report,answers:{}}).length,0,family+' complete written specs send with nothing to answer');
 const noLength=testReviewFromPages([{page:1,lines:[...spec,...common].filter(line=>!/body length|inseam/.test(line))}]);
 assert.notEqual(noLength.styles[0].findings.find(f=>f.id==='measurements').status,'found',family+' missing key dimensions are still noticed');
 assert.equal(outstandingFindings({analysis:noLength,answers:{}}).length,0,family+' missing dimensions do not block');
 assert.ok(findingUsable(noLength.styles[0].findings.find(f=>f.id==='measurements'))&&!defaultAnswers(noLength)['style-1.measurements'],family+' partial sizing keeps the PDF values as a hint, not a default');
 const noSizing=testReviewFromPages([{page:1,lines:[spec[0],...common.slice(1)]}]);
 assert.equal(defaultAnswers(noSizing)['style-1.measurements'].text,DEFAULT_ANSWERS.measurements,family+' no sizing at all gets an editable default');
}
const pocket=testReviewFromPages([{page:1,lines:[...examples.trousers,...common,'Side seam pocket']}]);
assert.ok(pocket.styles[0].findings.find(f=>f.id==='trims').missingDetails.includes('Pocket type, dimensions and placement'));
const art=testReviewFromPages([{page:1,lines:[...examples.tshirt,...common,'Screen print logo at left chest']}]);
assert.ok(art.styles[0].findings.find(f=>f.id==='artwork').missingDetails.includes('Artwork finished size'));
console.log('Builder coverage passed: all four complete garment specs send as-is; missing sizing gets a default; pocket and artwork sizing show as hints.');

const hardware=testReviewFromPages([{page:1,lines:[...examples.trousers,...common,'D-ring at left waistband']}]);
assert.notEqual(hardware.styles[0].findings.find(f=>f.id==='trims').status,'not_applicable');
const contradiction=testReviewFromPages([{page:1,lines:[...examples.trousers,...common,'Trims: none','Side seam pocket 16 cm']}]);
assert.equal(contradiction.styles[0].findings.find(f=>f.id==='trims').status,'conflicting');

const minimum=testReviewFromPages([{page:1,lines:['Style: Sample trousers','DESCRIPTION: 1st Sample Order','Size range: L','Main fabric: 450 GSM Cotton Fleece','Measurements (cm)','Waistband width 42','length from the waistband 94','Pantone 5605 C','LABELS TAGS AND PACKAGING']}],{purpose:'sample'});
assert.equal(outstandingFindings({analysis:minimum,answers:{},purpose:'sample'}).length,0);
assert.equal(findingComplete(minimum.styles[0].findings.find(item=>item.id==='packaging'),undefined),true);
assert.equal(findingTier('quantities','sample'),'optional');
assert.equal(findingTier('quantities','quote'),'must');
console.log('PASS minimum sample: single size, fabric without exact blend %, blank label/packaging headings and no bulk quantities are accepted.');

// Loose answers: anything typed counts, the rule check only gives hints, and only must-haves can block.
{
  const {reviewAnswerLocally,readyToSubmit}=await import('../node_modules/.cache/tech-pack-check/shared/techPackIntake.js');
  assert.equal(reviewAnswerLocally('materials',{choice:'provided',text:'nice fabric',confirmed:true}).status,'needs_more','the hint still notices a vague answer');
  const blankReview=testReviewFromPages([{page:1,lines:['Plain top']}]);
  const missing=outstandingFindings({analysis:blankReview,answers:{}});
  assert.deepEqual(missing.map(item=>item.finding.id).sort(),['identity','materials','quantities'],'a blank quote asks only for garment, fabric and quantity');
  assert.deepEqual(outstandingFindings({analysis:blankReview,answers:{},purpose:'sample'}).map(item=>item.finding.id).sort(),['identity','materials'],'a sample does not need a quantity');
  const vague=Object.fromEntries(missing.map(({style,finding})=>[answerKey(style.id,finding.id),{choice:'provided',text:'nice fabric',confirmed:true}]));
  assert.equal(readyToSubmit({analysis:blankReview,answers:vague}),true,'a vague answer does not block sending');
  assert.equal(readyToSubmit({analysis:blankReview,answers:{...vague,'style-1.materials':{choice:'provided',text:'  ',confirmed:true}}}),false,'an empty must-have blocks');
  const legacy={'style-1.identity':vague['style-1.identity'],'style-1.quantities':vague['style-1.quantities'],'style-1.materials.detail-1':{choice:'provided',text:'Fleece',confirmed:true}};
  assert.equal(readyToSubmit({analysis:blankReview,answers:legacy}),true,'older per-detail answers still count');
  const filled=defaultAnswers(blankReview);
  assert.deepEqual(Object.keys(filled).sort(),['style-1.colours','style-1.construction','style-1.drawings','style-1.measurements']);
  assert.ok(Object.values(filled).every(a=>a.optionId==='default'&&a.confirmed),'defaults are ordinary editable answers');
  assert.equal(defaultAnswers(blankReview,{'style-1.colours':{choice:'provided',text:'Navy',confirmed:true}})['style-1.colours'].text,'Navy','defaults never overwrite an answer');
  console.log('PASS loose answers: only garment, fabric and quote quantity block; defaults fill the rest and stay editable.');
}
