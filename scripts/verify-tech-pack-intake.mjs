import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdir} from 'node:fs/promises';
await mkdir('node_modules/.cache/tech-pack-check',{recursive:true});
await build({entryPoints:['src/app/lib/testTechPackReview.ts','shared/techPackIntake.ts'],outdir:'node_modules/.cache/tech-pack-check',outbase:'.',bundle:true,platform:'node',format:'esm',external:['pdfjs-dist','pdfjs-dist/*'],logLevel:'silent'});
const {testReviewFromPages}=await import('../node_modules/.cache/tech-pack-check/src/app/lib/testTechPackReview.js');
const {parseTechPackAnalysis,outstandingFindings,answerKey,findingComplete}=await import('../node_modules/.cache/tech-pack-check/shared/techPackIntake.js');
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
assert.equal(findingComplete(review.styles[0].findings[0],{choice:'not_applicable',text:'No',confirmed:true}),false);
assert.equal(findingComplete(review.styles[0].findings[0],{choice:'please_advise',text:'',confirmed:true}),false);
console.log('Tech pack checks passed: text evidence, scanned PDFs, multiple styles, optional details, provider validation and review gating.');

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
 const pending=outstandingFindings({analysis:report,answers:{}});
 assert.deepEqual(pending.map(item=>item.finding.id),['drawings'],family+' complete written specs should pass without extra questions');
 const confirmedViews={['style-1.drawings']:{choice:'provided',text:'Front and back garment drawings are present and reviewed.',confirmed:true}};
 assert.equal(outstandingFindings({analysis:report,answers:confirmedViews}).length,0);
 const noLength=testReviewFromPages([{page:1,lines:[...spec,...common].filter(line=>!/body length|inseam/.test(line))}]);
 assert.ok(outstandingFindings({analysis:noLength,answers:{}}).some(item=>item.finding.id==='measurements'),family+' missing key dimensions must not pass');
}
const pocket=testReviewFromPages([{page:1,lines:[...examples.trousers,...common,'Side seam pocket']}]);
assert.ok(pocket.styles[0].findings.find(f=>f.id==='trims').missingDetails.includes('Pocket type, dimensions and placement'));
const art=testReviewFromPages([{page:1,lines:[...examples.tshirt,...common,'Screen print logo at left chest']}]);
assert.ok(art.styles[0].findings.find(f=>f.id==='artwork').missingDetails.includes('Artwork finished size'));
console.log('Builder coverage passed: all four complete garment specs pass; missing dimensions, pocket sizing and artwork sizing are caught.');

const hardware=testReviewFromPages([{page:1,lines:[...examples.trousers,...common,'D-ring at left waistband']}]);
assert.notEqual(hardware.styles[0].findings.find(f=>f.id==='trims').status,'not_applicable');
const contradiction=testReviewFromPages([{page:1,lines:[...examples.trousers,...common,'Trims: none','Side seam pocket 16 cm']}]);
assert.equal(contradiction.styles[0].findings.find(f=>f.id==='trims').status,'conflicting');

const minimum=testReviewFromPages([{page:1,lines:['Style: Sample trousers','DESCRIPTION: 1st Sample Order','Size range: L','Main fabric: 450 GSM Cotton Fleece','Measurements (cm)','Waistband width 42','length from the waistband 94','Pantone 5605 C','LABELS TAGS AND PACKAGING']}],{purpose:'sample'});
assert.deepEqual(outstandingFindings({analysis:minimum,answers:{}}).map(item=>item.finding.id),['drawings']);
assert.equal(findingComplete(minimum.styles[0].findings.find(item=>item.id==='packaging'),undefined),true);
console.log('PASS minimum sample: single size, fabric without exact blend %, blank label/packaging headings and no bulk quantities are accepted.');

// Answer-check loop: vague answers are sent back with a specific follow-up, edits are checked again, and sending waits for every check.
{
  const {reviewAnswerLocally,readyToSubmit,answersAwaitingReview,reviewIsCurrent}=await import('../node_modules/.cache/tech-pack-check/shared/techPackIntake.js');
  assert.equal(reviewAnswerLocally('measurements',{choice:'provided',text:'Standard sizing',confirmed:true}).status,'needs_more');
  assert.equal(reviewAnswerLocally('measurements',{choice:'provided',text:'Chest 54 cm, length 72 cm, base M',confirmed:true}).status,'ok');
  assert.equal(reviewAnswerLocally('materials',{choice:'provided',text:'nice fabric',confirmed:true}).status,'needs_more');
  assert.equal(reviewAnswerLocally('materials',{choice:'provided',text:'100% cotton, 220 GSM',confirmed:true}).status,'ok');
  assert.equal(reviewAnswerLocally('quantities',{choice:'please_advise',text:'?',confirmed:true}).status,'needs_more');
  assert.equal(reviewAnswerLocally('quantities',{choice:'please_advise',text:'What minimum do you need per colour?',confirmed:true}).status,'ok');
  const blankReview=testReviewFromPages([{page:1,lines:['Style: Plain tee']}]);
  const missing=outstandingFindings({analysis:blankReview,answers:{}});
  const answers=Object.fromEntries(missing.map(({style,finding})=>[answerKey(style.id,finding.id),{choice:'please_advise',text:'Please advise on this for a first sample.',confirmed:true}]));
  assert.equal(readyToSubmit({analysis:blankReview,answers}),false,'unchecked answers must not be sendable');
  assert.equal(answersAwaitingReview({analysis:blankReview,answers}).length,missing.length);
  const checked=Object.fromEntries(Object.entries(answers).map(([k,a])=>[k,{...a,review:{status:'ok',followUp:'',checkedText:a.text,checkedChoice:a.choice}}]));
  assert.equal(readyToSubmit({analysis:blankReview,answers:checked}),true);
  const firstKey=Object.keys(checked)[0];
  const edited={...checked,[firstKey]:{...checked[firstKey],text:'Changed after the check'}};
  assert.equal(reviewIsCurrent(edited[firstKey]),false);
  assert.equal(readyToSubmit({analysis:blankReview,answers:edited}),false,'an edited answer is checked again');
  const sentBack={...checked,[firstKey]:{...checked[firstKey],review:{...checked[firstKey].review,status:'needs_more',followUp:'Add units'}}};
  assert.equal(outstandingFindings({analysis:blankReview,answers:sentBack}).length,1,'a sent-back answer reopens its question');
  console.log('PASS answer loop: vague answers come back with a follow-up, edits are re-checked, sending waits for every check.');
}
