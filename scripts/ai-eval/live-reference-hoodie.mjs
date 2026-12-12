import {exportTestDraft} from './export-test-draft.mjs';
// Live Ceriga AI run (real model, costs API credit): recreate a reference hoodie across the whole Builder.
// Usage: CERIGA_TEST_ORIGIN=http://127.0.0.1:5180 node scripts/ai-eval/live-reference-hoodie.mjs [photo.jpg]
// Records every tool call the model makes, then reads back the finished design (state, panels) through a
// local fixture turn and screenshots front and back. Output: node_modules/.cache/ai-eval/live-hoodie/.
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from '../../node_modules/.cache/artwork-e2e/node_modules/playwright/index.mjs';

const origin=process.env.CERIGA_TEST_ORIGIN??'http://127.0.0.1:5173';
const photo=process.argv[2];
// Paid tests are opt-in. A step cap bounds requests, not dollars: token/image costs vary.
if(process.env.CERIGA_ALLOW_PAID_EVAL!=='1')throw new Error('Paid evaluation disabled. Run the free contract/replay checks first. Set CERIGA_ALLOW_PAID_EVAL=1 explicitly for a live run.');
const maxSteps=Number(process.env.CERIGA_EVAL_MAX_STEPS??12);
if(!Number.isInteger(maxSteps)||maxSteps<1||maxSteps>28)throw new Error('CERIGA_EVAL_MAX_STEPS must be an integer from 1 to 28.');
let paidSteps=0,budgetStopped=false;
const out=process.env.CERIGA_EVAL_OUT??'node_modules/.cache/ai-eval/live-hoodie';
await mkdir(out,{recursive:true});
await writeFile(`${out}/run-status.json`,JSON.stringify({complete:false,paidSteps:0,maxSteps,budgetStopped:false}));

const PHOTO_BRIEF=`Recreate the hoodie in this photo (#1) as a complete product in Ceriga: the garment with all its colour-blocked panels, construction, trims, artwork, labels and packaging. Use every tool that fits this product. Don't ask me questions; make sensible production decisions and keep going until every section is done.`;
const TEXT_BRIEF=`Recreate this hoodie as a complete product in Ceriga: garment, construction, artwork, labels and packaging. Don't ask me questions; make sensible production decisions and keep going until every section is done.
${photo?'The photo is attached (#1).':'I can\'t attach the photo, so here it is described exactly:'}
- Pullover hoodie in anti-pill polar fleece, about 300 gsm. Relaxed, boxy fit, slightly cropped body with dropped shoulders.
- Colour blocking (these are real sewn panels, not prints): body and hood are olive green (#6b7350). The sleeves are slate blue (#5f6f8f) and the blue runs up over the shoulder to the neck like a raglan panel. Each side of the body has a separate curved slate-blue side panel that runs from the underarm down to the hem, curving in toward the pockets. On the sleeves there is a green panel near the body / underarm side, so each sleeve is two-tone.
- Hood: lined in tan/sand fleece (#b49a76), edge finished with black binding.
- Asymmetric zip: a short black coil zip runs diagonally from the centre neck up toward the wearer's left shoulder, plus a vertical zip pocket on the upper left sleeve/shoulder.
- Two vertical welt hand pockets on the front body, one each side.
- Hem: drawcord channel with a black shock cord and toggle at centre front. Cuffs finished with black binding.
- Small black embroidered logo mark on the left chest, and small tonal text embroidery near the sleeve zip.
- Woven main label at the back neck and a care/size label in the side seam.
- Packaging: recycled poly mailer with the brand name printed on it, and a hang tag.`;

const BRIEF=process.env.CERIGA_EVAL_PROMPT||(photo?PHOTO_BRIEF:TEXT_BRIEF);
const product=process.env.CERIGA_EVAL_PRODUCT||'hd-001';
const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{})});
const trace=[];const outputs=new Map();let live=true,finished=false,lastStep=Date.now(),readStep=0,readResults=new Map();
const usage=[];
const READS=[[['state','get_design_state',{detail:'full'}],['panels','get_panelling',{}]],[['front','view_design',{side:'front'}]],[['back','view_design',{side:'back'}]]];
try{
 const page=await browser.newPage({viewport:{width:1600,height:1000}});
 page.setDefaultTimeout(0);
 await page.addInitScript(()=>localStorage.setItem('user',JSON.stringify({email:'live-hoodie-test@example.com',name:'Live hoodie test'})));
 if(process.env.CERIGA_EVAL_NO_GENERATION==='1')await page.route('**/api/**',route=>{
  const path=new URL(route.request().url()).pathname;
  return /^\/api\/assistant\/(step|status)$/.test(path)?route.fallback():route.fulfill({status:403,json:{error:'Extra generation is disabled for this low-credit reference test. Use existing native controls.'}});
 });
 await page.route('**/api/assistant/step',async route=>{
  const body=route.request().postDataJSON();
  for(const row of body.input??[]){
   if(row.type!=='function_call_output')continue;
   const text=typeof row.output==='string'?row.output:row.output.find(p=>p.type==='input_text')?.text;
   let parsed;try{parsed=JSON.parse(text)}catch{parsed=text}
   (live?outputs:readResults).set(row.call_id,parsed);
   if(!live&&['front','back'].includes(row.call_id)&&Array.isArray(row.output)){
    const url=row.output.find(p=>p.type==='input_image')?.image_url;
    if(typeof url==='string'&&url.startsWith('data:image/'))await writeFile(`${out}/${row.call_id}.png`,Buffer.from(url.split(',')[1],'base64'));
   }
  }
  if(live){
   if(paidSteps>=maxSteps){
    budgetStopped=true;finished=true;process.exitCode=4;
    await route.fulfill({contentType:'application/x-ndjson',body:JSON.stringify({type:'text',delta:'Evaluation stopped at its paid request limit; this is an incomplete run.'})+'\n'+JSON.stringify({type:'done',output:[]})+'\n'});
    return;
   }
   paidSteps++;
   let response;
   // Never retry an ambiguous paid request: the provider may already have processed it.
   response=await route.fetch({timeout:0});
   const raw=await response.text();
   const events=raw.split('\n').filter(Boolean).map(l=>{try{return JSON.parse(l)}catch{return null}}).filter(Boolean);
   const done=events.findLast?.(e=>e.type==='done')??events.reverse().find(e=>e.type==='done');
   usage.push({step:paidSteps,usage:done?.usage??null});
   await writeFile(`${out}/usage.json`,JSON.stringify(usage,null,2));
   const calls=(done?.output??[]).filter(o=>o.type==='function_call');
   lastStep=Date.now();
   for(const c of calls){trace.push({call_id:c.call_id,name:c.name,arguments:c.arguments});console.log(`#${trace.length} ${c.name} ${String(c.arguments).slice(0,160)}`)}
   if(!calls.length){finished=true;const said=events.filter(e=>e.type==='text').map(e=>e.delta).join('');console.log('\nAI said:\n'+said);await writeFile(`${out}/reply.txt`,said)}
   await route.fulfill({response,body:raw});
   return;
  }
  const group=READS[readStep++];
  const calls=group?group.map(([id,name,args])=>({type:'function_call',call_id:id,name,arguments:JSON.stringify(args)})):[];
  const events=calls.length?[...calls.map(c=>({...c,type:'tool'})),{type:'done',output:calls}]:[{type:'text',delta:'Read-back completed.'},{type:'done',output:[]}];
  await route.fulfill({contentType:'application/x-ndjson',body:events.map(e=>JSON.stringify(e)).join('\n')+'\n'});
 });
 await page.goto(`${origin}/builder/${product}?builder=redesign`,{timeout:240000});
 const trigger=page.getByRole('button',{name:'Ceriga AI',exact:true});await trigger.waitFor({timeout:240000});await trigger.click();
 if(photo)await page.locator('input[type=file][multiple]').first().setInputFiles(photo);
 await page.getByRole('textbox',{name:'Message Ceriga AI'}).fill(BRIEF);
 await page.getByRole('button',{name:'Send',exact:true}).click();
 const started=Date.now();
 let shot=0;
 while(!finished&&Date.now()-started<40*60000){
  await page.waitForTimeout(5000);
  // The test plays the user: approve any change Ceriga AI asks permission for.
  const allow=page.getByRole('button',{name:'Allow',exact:true});
  if(await allow.isVisible().catch(()=>false)){await allow.click().catch(()=>{});console.log('  (approved a confirmation)');lastStep=Date.now();}
  await writeFile(`${out}/trace.json`,JSON.stringify(trace.map(t=>({...t,result:outputs.get(t.call_id)})),null,2));
  await page.screenshot({path:`${out}/progress-${shot++%4}.png`}).catch(()=>{});
  if(Date.now()-lastStep>8*60000){
   const panel=await page.locator('body').innerText().catch(()=>'');
   await writeFile(`${out}/stalled.txt`,panel.slice(-6000));
   console.log('STALLED: no model step for 8 min; page text saved to stalled.txt');break;
  }
 }
 await page.waitForTimeout(3000);
 await writeFile(`${out}/trace.json`,JSON.stringify(trace.map(t=>({...t,result:outputs.get(t.call_id)})),null,2));
 await page.screenshot({path:`${out}/after-ai.png`});
 // Read the finished design back without the model.
 live=false;
 await page.getByRole('textbox',{name:'Message Ceriga AI'}).fill('Read back the design.');
 await page.getByRole('button',{name:'Send',exact:true}).click();
 await page.getByText('Read-back completed.',{exact:true}).waitFor({timeout:240000});
 if(process.env.CERIGA_EVAL_STUDY_ID)await exportTestDraft(page,process.env.CERIGA_EVAL_STUDY_ID,process.env.CERIGA_EVAL_STUDY_NAME??'Development reference test');
 await writeFile(`${out}/state.json`,JSON.stringify(readResults.get('state'),null,2));
 await writeFile(`${out}/panels.json`,JSON.stringify(readResults.get('panels'),null,2));
 const counts={};for(const t of trace)counts[t.name]=(counts[t.name]??0)+1;
 const failed=trace.filter(t=>outputs.get(t.call_id)?.ok===false).map(t=>`${t.name}: ${outputs.get(t.call_id)?.error}`);
 console.log('\nTool use:',JSON.stringify(counts));console.log('Failed calls:',failed.length?'\n '+failed.join('\n '):'none');
 const serviceError=await page.locator('.cai-error').last().textContent({timeout:1000}).catch(()=>null);
 if(!trace.length||serviceError){console.log('SERVICE ERROR: '+(serviceError??'no tool calls'));process.exitCode=3}
 if(!finished)process.exitCode=4;
 await writeFile(`${out}/run-status.json`,JSON.stringify({complete:finished&&!budgetStopped&&trace.length>0&&!serviceError,paidSteps,maxSteps,budgetStopped,serviceError:serviceError??undefined},null,2));
 console.log(`Finished in ${Math.round((Date.now()-started)/60000)} min${finished?'':' (TIMED OUT)'}`);
}finally{await browser.close();}
