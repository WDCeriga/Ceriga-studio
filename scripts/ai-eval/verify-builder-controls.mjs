// Local, deterministic browser integration test. All assistant calls are intercepted: no API spend.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from '../../node_modules/.cache/artwork-e2e/node_modules/playwright/index.mjs';

const origin=process.env.CERIGA_TEST_ORIGIN??'http://127.0.0.1:5173';
const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{})});
await mkdir('node_modules/.cache/ai-eval',{recursive:true});
try{
 for(const [product,family] of [['ts-001','tshirt'],['hd-001','hoodie'],['tk-001','tank'],['tr-001','trousers']]){
  const page=await browser.newPage({viewport:{width:1600,height:1000}});
  await page.addInitScript(()=>localStorage.setItem('user',JSON.stringify({email:'builder-controls-test@example.com',name:'Builder controls test'})));
  await page.route('**/api/assistant/status',route=>route.fulfill({json:{ai:true}}));
  const results=new Map();let step=0;
  const garment=()=>results.get('initial')?.data?.garment;
  const cases=[
   ['initial','get_design_state',()=>({detail:'full'})],
   ['construction','set_garment_option',()=>family==='tshirt'?{option:'neck_finish',value:'clean'}:family==='hoodie'?{option:'hem:bodyHem',value:'adjustable'}:family==='tank'?{option:'tankNeckFinish',value:'self'}:{option:'pantsFly',value:'none'}],
   ['hem','edit_hem',()=>({region:garment().controls.hems[0].id,construction:family==='hoodie'?'adjustable':'rib',depth_cm:4})],
   ['stitch','edit_stitching',()=>({region:'side',style:'double',density:10,spacing_mm:6,thread:'heavy',colour:'#112233'})],
   ['material','edit_material_settings',()=>({texture:35,interior_colour:'#445566'})],
   ['grading','edit_grading',()=>({base_size:'l',compare:false})],
   ['length','edit_fit_dimensions',()=>family==='tank'||family==='trousers'?{length_adjust_cm:2.5}:{body_crop_percent:10}],
   ['state','get_design_state',()=>({detail:'full'})],
   ['view','view_design',()=>({side:'front'})],
  ];
  await page.route('**/api/assistant/step',async route=>{
   const input=route.request().postDataJSON().input;
   for(const row of input){
    if(row.type!=='function_call_output')continue;
    try{
     const value=JSON.parse(typeof row.output==='string'?row.output:row.output.find(part=>part.type==='input_text').text);
     if(Array.isArray(row.output))value.hasImage=row.output.some(part=>part.type==='input_image');
     results.set(row.call_id,value);
    }catch{/* Old pruned views are not part of this fixture's assertions. */}
   }
   const item=cases[step++];
   const call=item?{type:'function_call',call_id:item[0],name:item[1],arguments:JSON.stringify(item[2]())}:null;
   const events=call?[{...call,type:'tool'},{type:'done',output:[call]}]:[{type:'text',delta:'Builder controls fixture completed.'},{type:'done',output:[]}];
   await route.fulfill({contentType:'application/x-ndjson',body:events.map(event=>JSON.stringify(event)).join('\n')+'\n'});
  });
  try{
   await page.goto(`${origin}/builder/${product}?builder=redesign`,{timeout:240000});
   const trigger=page.getByRole('button',{name:'Ceriga AI',exact:true});await trigger.waitFor({timeout:240000});await trigger.click();
   await page.getByRole('textbox',{name:'Message Ceriga AI'}).fill('Local test of native controls with supplied fixture values.');
   await page.getByRole('button',{name:'Send',exact:true}).click();
   await page.getByText('Builder controls fixture completed.',{exact:true}).waitFor({timeout:240000});
   await writeFile(`node_modules/.cache/ai-eval/${family}-controls.json`,JSON.stringify(Object.fromEntries(results),null,2));
   for(const [id]of cases)assert.equal(results.get(id)?.ok,true,`${family} ${id}: ${results.get(id)?.error}`);
   const controls=results.get('state').data.garment.controls;
   assert.equal(controls.texture.garment,35);assert.equal(controls.interior.colour,'#445566');
   assert.equal(controls.stitching.side.style,'double');assert.equal(controls.stitching.side.thread,'heavy');
   assert.equal(controls.grading.baseSize,'l');assert.equal(controls.grading.compare.enabled,false);
   assert(results.get('view').hasImage,`${family} sends a real canvas image`);
   await page.screenshot({path:`node_modules/.cache/ai-eval/${family}-controls.png`});
   console.log(`PASS ${family}: construction, hem, stitching, material, grading, length and canvas image.`);
  }finally{await page.close();}
 }
}finally{await browser.close();}
