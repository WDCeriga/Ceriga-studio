const origin=process.env.CERIGA_TEST_ORIGIN??'http://127.0.0.1:5173';
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
const {chromium}=await import(process.env.CERIGA_PLAYWRIGHT_MODULE??'../../node_modules/.cache/artwork-e2e/node_modules/playwright/index.mjs');
const b=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 const p=await b.newPage({viewport:{width:1500,height:1000}});
 await p.addInitScript(()=>localStorage.setItem('user',JSON.stringify({name:'Offline study verification',email:'offline@example.com',role:'brand'})));
 await p.route('**/api/**',r=>r.fulfill({status:403,body:'Offline study verification'}));
 await p.goto(origin+'/artwork-studies',{waitUntil:'domcontentloaded',timeout:120000});
 const clones=await p.evaluate(async()=>{
  const {openAiTestDraft}=await import('/src/app/lib/aiTestStudyDrafts.ts');
  const {getLocalProject,saveLocalProject}=await import('/src/app/lib/localProjects.ts');
  const firstUrl=await openAiTestDraft('navy-red-original');
  const first=await getLocalProject(new URL(firstUrl,location.origin).searchParams.get('projectId'));
  first.state.studioArtwork[0].shapeStrokeColor='#00ff00';await saveLocalProject(first);
  const secondUrl=await openAiTestDraft('navy-red-original');
  const second=await getLocalProject(new URL(secondUrl,location.origin).searchParams.get('projectId'));
  return {first:first.id,second:second.id,stroke:second.state.studioArtwork[0].shapeStrokeColor};
 });
 assert.notEqual(clones.first,clones.second);assert.notEqual(clones.stroke,'#00ff00','opening a copy must not mutate the source');
 const mapping=await p.evaluate(async()=>{const {AI_TEST_DRAFTS}=await import('/src/app/lib/aiTestStudyDrafts.ts');return [...new Set(Object.values(AI_TEST_DRAFTS))];});
 await mkdir('node_modules/.cache/ai-eval/editable-studies',{recursive:true});
 const selected=(process.env.CERIGA_STUDY_CHECK??'').split(',').filter(Boolean);
 for(const id of mapping.filter(id=>!selected.length||selected.includes(id))){
  const source=JSON.parse(await readFile(`public/ai-test-studies/drafts/${id}.json`,'utf8'));
  const url=await p.evaluate(async id=>{const {openAiTestDraft}=await import('/src/app/lib/aiTestStudyDrafts.ts');return openAiTestDraft(id);},id);
  await p.goto(origin+url,{waitUntil:'domcontentloaded',timeout:180000});
  await p.waitForFunction(()=>document.querySelector('[data-ai-canvas-host]')?.getAttribute('data-garment-layout-ready')==='true',{},{timeout:120000});
  const saved=await p.evaluate(async()=>{const {getLocalProject}=await import('/src/app/lib/localProjects.ts');return getLocalProject(new URL(location.href).searchParams.get('projectId'));});
  assert.equal(saved.product_id,source.productId);const editable=objects=>objects.map(({id,type,content,layerName,fontFamily,shapePath,garmentClipPart,textEffects,shapeEffects})=>({id,type,content,layerName,fontFamily,shapePath,garmentClipPart,textEffects,shapeEffects}));assert.deepEqual(editable(saved.state.studioArtwork),editable(source.state.studioArtwork),'editable objects, paths and effects survive opening');
  assert.deepEqual(saved.state.panellingSeams,source.state.panellingSeams);
  assert(await p.locator('[data-layer-id="base"]').count()>0,'native garment renders: '+id);
  await p.screenshot({path:`node_modules/.cache/ai-eval/editable-studies/${id}.png`});
  console.log('PASS opens editable native draft',id,'artwork:',saved.state.studioArtwork.length);
 }
 await p.goto(origin+'/artwork-studies',{waitUntil:'domcontentloaded'});await p.locator('#test-navy-red').getByRole('button',{name:'Open editable draft',exact:true}).click();await p.waitForURL(/builder\/ts-001.*projectId=local-/, {timeout:30000});console.log('PASS gallery button opens a new native draft');
 console.log('PASS independent copies, native artwork/panels preserved; API routes blocked.');
}finally{await b.close();}
