import {exportTestDraft} from './export-test-draft.mjs';
import {readFile,writeFile,mkdir} from 'node:fs/promises';import assert from 'node:assert/strict';
import {chromium} from '../../node_modules/.cache/artwork-e2e/node_modules/playwright/index.mjs';
const source='node_modules/.cache/ai-eval/colourblock-reference-20261211/trace.json';
// Saved model actions plus explicit reviewer corrections; no new model inference.
const rows=JSON.parse(await readFile(source,'utf8')).filter((r,i)=>r.result?.ok!==false&&(!['analyse_reference','add_spec_note','get_artwork_controls','view_design'].includes(r.name)||(r.name==='view_design'&&i<24)));
rows.push({name:'set_wash',arguments:JSON.stringify({type:'pigment',placement:'center',intensity:72,blend:95,spread:83,softness:83,contrast:38,noise_scale:53,colour:'#E9A9B2'})});
rows.push({name:'edit_material_settings',arguments:'{"texture":42}'});
rows.push({name:'select_object',arguments:'{"id":""}'});
const out='node_modules/.cache/ai-eval/colourblock-corrected';await mkdir(out,{recursive:true});
const ids=new Map(),results=[];let index=0,finished=false,lastProgress=Date.now();
function pair(a,b){if(typeof a==='string'&&typeof b==='string'){if(a!==b)ids.set(a,b);}else if(Array.isArray(a)&&Array.isArray(b))a.forEach((v,i)=>pair(v,b[i]));else if(a&&b&&typeof a==='object'&&typeof b==='object')for(const k of Object.keys(a))if(k in b)pair(a[k],b[k]);}
function replace(a){if(typeof a==='string')return ids.get(a)??a;if(Array.isArray(a))return a.map(replace);if(a&&typeof a==='object')return Object.fromEntries(Object.entries(a).map(([k,v])=>[k,replace(v)]));return a;}
const b=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{const p=await b.newPage({viewport:{width:1600,height:1000}});await p.addInitScript(()=>localStorage.setItem('user',JSON.stringify({name:'Free fading check',email:'offline@example.com'})));
await p.route('**/api/**',r=>r.fulfill({status:403,body:'Offline: paid routes blocked'}));await p.route('**/api/assistant/status',r=>r.fulfill({json:{ai:true}}));
await p.route('**/api/assistant/step',async route=>{
for(const r of route.request().postDataJSON().input??[]){if(r.type!=='function_call_output'||results.some(x=>x.id===r.call_id))continue;const text=typeof r.output==='string'?r.output:r.output.find(v=>v.type==='input_text')?.text;let result;try{result=JSON.parse(text)}catch{continue}results.push({id:r.call_id,result});lastProgress=Date.now();const i=Number(r.call_id.replace('row-',''));if(Number.isInteger(i)&&rows[i])pair(rows[i].result?.data,result.data);console.log(r.call_id,result.ok,result.error??'');}
const calls=[];while(index<rows.length&&calls.length<4){const row=rows[index],args=replace(JSON.parse(row.arguments));if(row.name==='place_object'&&args.part==='sleeveRight')Object.assign(args,{x_fraction:.76,y_fraction:.58,width_fraction:1.40,height_fraction:.060,rotation:86,clip_to_part:true,edge_crop_percent:3});calls.push({type:'function_call',call_id:'row-'+index,name:row.name,arguments:JSON.stringify(args)});index++;if(row.name==='view_design')break;}
if(!calls.length&&!finished){finished=true;calls.push({type:'function_call',call_id:'final',name:'get_design_state',arguments:'{"detail":"full"}'});}
const events=calls.length?[...calls.map(c=>({...c,type:'tool'})),{type:'done',output:calls}]:[{type:'text',delta:'Offline fading replay complete.'},{type:'done',output:[]}];await route.fulfill({contentType:'application/x-ndjson',body:events.map(e=>JSON.stringify(e)).join('\n')+'\n'});
});
await p.goto('http://127.0.0.1:5173/builder/ts-001?builder=redesign',{timeout:240000});await p.getByRole('button',{name:'Ceriga AI',exact:true}).click({timeout:240000});await p.getByRole('textbox',{name:'Message Ceriga AI'}).fill('Offline saved reference replay. No API calls.');await p.getByRole('button',{name:'Send',exact:true}).click();const started=Date.now();while(!results.some(r=>r.id==='final')){await p.waitForTimeout(1000);const allow=p.getByRole('button',{name:'Allow',exact:true});if(await allow.isVisible().catch(()=>false))await allow.click();if(Date.now()-lastProgress>180000&&!results.some(r=>r.id==='final')){await p.screenshot({path:out+'/stalled.png'});await writeFile(out+'/stalled.txt',(await p.locator('body').innerText()).slice(-4000));throw new Error('Offline replay stalled; saved diagnostic screenshot');}}await p.waitForTimeout(800);
await writeFile(out+'/results.json',JSON.stringify(results,null,2));for(const row of results)assert(row.result.ok,row.id+': '+row.result.error);

await p.getByText('Artwork & prints',{exact:true}).first().click();await p.waitForFunction(()=>document.querySelector('[data-ai-canvas-host]')?.getAttribute('data-garment-layout-ready')==='true',{},{timeout:60000});
await p.addStyleTag({content:'.cai,[data-inline-toolbar],[data-editor-chrome],[data-handles]{visibility:hidden!important}'});
const host=await p.locator('[data-ai-canvas-host]').first().boundingBox();assert(host,'visible garment host');
const clip={x:Math.max(0,host.x),y:Math.max(65,host.y),width:Math.min(1100,host.width),height:Math.min(820,1000-Math.max(65,host.y))};
await p.screenshot({path:'docs/ceriga-ai/references/colourblock-corrected-replay.png',clip});
const text=results.find(r=>r.id==='final')?.result?.data?.artwork?.objects?.find(o=>o.text==='LOS ANGELES.');
assert(text,'editable sleeve lettering retained');
assert(await p.locator('[data-hem-loose-knit]').count()>0,'heavy hem tears retain dyed knit remnants');
const masked=await p.locator('[data-print-id="'+text.id+'"]').getAttribute('data-pattern-part-mask');assert(masked,'sleeve lettering uses actual sleeve mask');
await writeFile(out+'/verification.json',JSON.stringify({passed:true,paidRequests:0,source,mode:'saved AI actions with explicit reviewer wash and sleeve-placement corrections',text,dyedRemnants:await p.locator('[data-hem-loose-knit]').count()},null,2));
console.log('PASS corrected wash controls, sleeve-mask clipping and dyed loose-knit hem remnants; paid requests: 0');
await exportTestDraft(p,'colourblock-corrected','Colour-block thermal — reviewed corrections');
}finally{await b.close();}
