// Local, deterministic browser test: consecutive Ceriga AI edits in one reply must compose.
// Warp and perspective arrive as two tool calls in the same model step (no round trip between them),
// so the second edit must read the document the first one just wrote. All assistant calls are intercepted.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from '../../node_modules/.cache/artwork-e2e/node_modules/playwright/index.mjs';

const origin=process.env.CERIGA_TEST_ORIGIN??'http://127.0.0.1:5173';
const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{})});
await mkdir('node_modules/.cache/ai-eval',{recursive:true});
const QUAD=[{x:.08,y:0},{x:.92,y:.06},{x:1,y:1},{x:0,y:.94}];
try{
 const page=await browser.newPage({viewport:{width:1600,height:1000}});
 await page.addInitScript(()=>localStorage.setItem('user',JSON.stringify({email:'edit-sequence-test@example.com',name:'Edit sequence test'})));
 await page.route('**/api/assistant/status',route=>route.fulfill({json:{ai:true}}));
 const results=new Map();let step=0;
 const textId=()=>{const d=results.get('text')?.data??{};return d.id??d.ids?.[0]??d.created?.[0]?.id??d.object?.id;};
 const steps=[
  [['text','create_text',()=>({text:'SEQUENCE',height_cm:4,weight:'bold'})]],
  [
   ['warp','edit_artwork_structure',()=>({operation:'warp',id:textId(),warp_preset:'arc',bend:40})],
   ['perspective','edit_artwork_structure',()=>({operation:'perspective',id:textId(),quad:QUAD})],
   ['recolour','update_object',()=>({id:textId(),colour:'#c0392b'})],
  ],
  [['controls','get_artwork_controls',()=>({id:textId()})],['state','get_design_state',()=>({detail:'full'})]],
  [['panels','get_panelling',()=>({})]],
  [['view','view_design',()=>({side:'front'})]],
 ];
 await page.route('**/api/assistant/step',async route=>{
  for(const row of route.request().postDataJSON().input){
   if(row.type!=='function_call_output')continue;
   try{results.set(row.call_id,JSON.parse(typeof row.output==='string'?row.output:row.output.find(part=>part.type==='input_text').text))}catch{/* pruned views */}
  }
  const group=steps[step++];
  if(step===2){
   await page.locator('.cai-canvas-activity').waitFor({state:'visible',timeout:10000});
   assert(await page.locator('.cai-canvas-activity-done').innerText(),'applied edit is visible beside the canvas');
   await page.screenshot({path:'node_modules/.cache/ai-eval/live-activity.png'});
  }
  const calls=group?group.map(([id,name,args])=>({type:'function_call',call_id:id,name,arguments:JSON.stringify(args())})):[];
  const events=calls.length?[...calls.map(call=>({...call,type:'tool'})),{type:'done',output:calls}]:[{type:'text',delta:'Edit sequence fixture completed.'},{type:'done',output:[]}];
  await route.fulfill({contentType:'application/x-ndjson',body:events.map(event=>JSON.stringify(event)).join('\n')+'\n'});
 });
 try{
  await page.goto(`${origin}/builder/ts-001?builder=redesign`,{timeout:240000});
  const trigger=page.getByRole('button',{name:'Ceriga AI',exact:true});await trigger.waitFor({timeout:240000});await trigger.click();
  await page.getByRole('textbox',{name:'Message Ceriga AI'}).fill('Local test: add text, then warp, perspective and recolour it in one step.');
  await page.getByRole('button',{name:'Send',exact:true}).click();
  await page.getByText('Edit sequence fixture completed.',{exact:true}).waitFor({timeout:240000});
  await page.locator('.cai-canvas-activity').waitFor({state:'detached',timeout:10000});
  assert(await page.locator('[data-ai-canvas-host]').isVisible(),'view_design returns to the complete artwork preview after reading construction panels');
  await writeFile('node_modules/.cache/ai-eval/edit-sequence.json',JSON.stringify(Object.fromEntries(results),null,2));
  for(const id of ['text','warp','perspective','recolour','controls'])assert.equal(results.get(id)?.ok,true,`${id}: ${results.get(id)?.error}`);
  assert(textId(),'create_text returns the new object id');
  const controls=results.get('controls').data;
  assert(controls.warp,'warp kept after the perspective edit');
  assert.equal(controls.warp.bend,40,'warp bend kept');
  assert.deepEqual(controls.perspective?.map(p=>[p.x,p.y]),QUAD.map(p=>[p.x,p.y]),'perspective kept');
  const text=JSON.stringify(results.get('state').data);
  assert(/c0392b/i.test(text),'recolour kept alongside warp and perspective');
  await page.screenshot({path:'node_modules/.cache/ai-eval/edit-sequence.png'});
  console.log('PASS consecutive edits compose: warp, perspective and colour all kept on one object.');
 }finally{await page.close();}
}finally{await browser.close();}
