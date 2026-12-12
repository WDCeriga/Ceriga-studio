import {readFile,writeFile,mkdir} from 'node:fs/promises';import assert from 'node:assert/strict';
import {chromium} from '../../node_modules/.cache/artwork-e2e/node_modules/playwright/index.mjs';
const source='node_modules/.cache/ai-eval/colourblock-reference-20261211/trace.json';
// Saved model actions plus explicit reviewer corrections; no new model inference.
const rows=[
 {name:'set_fit',arguments:'{"fit":"boxy"}'},
 {name:'set_garment_option',arguments:'{"option":"Sleeve length","value":"tshirt/Sleeve length/Long sleeve (boxy)"}'},
 {name:'set_garment_option',arguments:'{"option":"shoulder_construction","value":"raglan"}'},
 {name:'view_design',arguments:'{"side":"front"}'},
 {name:'create_text',arguments:'{"text":"LOS ANGELES.","font":"Inter","font_size":33,"weight":"bold","colour":"#CD9D47"}'},
];
const out='node_modules/.cache/ai-eval/sleeve-clip-check';await mkdir(out,{recursive:true});
const ids=new Map(),results=[];let index=0,finished=false,lastProgress=Date.now();
function pair(a,b){if(typeof a==='string'&&typeof b==='string'){if(a!==b)ids.set(a,b);}else if(Array.isArray(a)&&Array.isArray(b))a.forEach((v,i)=>pair(v,b[i]));else if(a&&b&&typeof a==='object'&&typeof b==='object')for(const k of Object.keys(a))if(k in b)pair(a[k],b[k]);}
function replace(a){if(typeof a==='string')return ids.get(a)??a;if(Array.isArray(a))return a.map(replace);if(a&&typeof a==='object')return Object.fromEntries(Object.entries(a).map(([k,v])=>[k,replace(v)]));return a;}
const b=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{const p=await b.newPage({viewport:{width:1600,height:1000}});await p.addInitScript(()=>localStorage.setItem('user',JSON.stringify({name:'Free fading check',email:'offline@example.com'})));
await p.route('**/api/**',r=>r.fulfill({status:403,body:'Offline: paid routes blocked'}));await p.route('**/api/assistant/status',r=>r.fulfill({json:{ai:true}}));
await p.route('**/api/assistant/step',async route=>{
for(const r of route.request().postDataJSON().input??[]){if(r.type!=='function_call_output'||results.some(x=>x.id===r.call_id))continue;const text=typeof r.output==='string'?r.output:r.output.find(v=>v.type==='input_text')?.text;let result;try{result=JSON.parse(text)}catch{continue}results.push({id:r.call_id,result});lastProgress=Date.now();const i=Number(r.call_id.replace('row-',''));if(Number.isInteger(i)&&rows[i])pair(rows[i].result?.data,result.data);console.log(r.call_id,result.ok,result.error??'');}
if(index===rows.length&&rows.length===5){const textResult=results.find(r=>r.id==='row-4')?.result;rows.push({name:'place_object',arguments:JSON.stringify({id:textResult.data.id,part:'sleeveRight',x_fraction:.76,y_fraction:.58,width_fraction:1.40,height_fraction:.06,rotation:86,clip_to_part:true,edge_crop_percent:3})});rows.push({name:'select_object',arguments:'{"id":""}'});}
const calls=[];while(index<rows.length&&calls.length<4){const row=rows[index],args=replace(JSON.parse(row.arguments));calls.push({type:'function_call',call_id:'row-'+index,name:row.name,arguments:JSON.stringify(args)});index++;if(row.name==='view_design')break;}
if(!calls.length&&!finished){finished=true;calls.push({type:'function_call',call_id:'final',name:'get_design_state',arguments:'{"detail":"full"}'});}
const events=calls.length?[...calls.map(c=>({...c,type:'tool'})),{type:'done',output:calls}]:[{type:'text',delta:'Offline fading replay complete.'},{type:'done',output:[]}];await route.fulfill({contentType:'application/x-ndjson',body:events.map(e=>JSON.stringify(e)).join('\n')+'\n'});
});
await p.goto('http://127.0.0.1:5173/builder/ts-001?builder=redesign',{timeout:240000});await p.getByRole('button',{name:'Ceriga AI',exact:true}).click({timeout:240000});await p.getByRole('textbox',{name:'Message Ceriga AI'}).fill('Offline saved reference replay. No API calls.');await p.getByRole('button',{name:'Send',exact:true}).click();const started=Date.now();while(!results.some(r=>r.id==='final')){await p.waitForTimeout(1000);const allow=p.getByRole('button',{name:'Allow',exact:true});if(await allow.isVisible().catch(()=>false))await allow.click();if(Date.now()-lastProgress>180000&&!results.some(r=>r.id==='final')){await p.screenshot({path:out+'/stalled.png'});await writeFile(out+'/stalled.txt',(await p.locator('body').innerText()).slice(-4000));throw new Error('Offline replay stalled; saved diagnostic screenshot');}}await p.waitForTimeout(800);
await writeFile(out+'/results.json',JSON.stringify(results,null,2));for(const row of results)assert(row.result.ok,row.id+': '+row.result.error);

await p.addStyleTag({content:'.cai,[data-inline-toolbar],[data-editor-chrome],[data-handles]{visibility:hidden!important}'});
const host=await p.locator('[data-ai-canvas-host]').first().boundingBox();assert(host,'visible garment host');
const clip={x:Math.max(0,host.x),y:Math.max(65,host.y),width:Math.min(1100,host.width),height:Math.min(820,1000-Math.max(65,host.y))};
await p.screenshot({path:out+'/preview.png',clip});
const text=results.find(r=>r.id==='final')?.result?.data?.artwork?.objects?.find(o=>o.text==='LOS ANGELES.');
assert(text,'editable sleeve lettering retained');

const masked=await p.locator('[data-print-id="'+text.id+'"]').getAttribute('data-pattern-part-mask');assert(masked,'sleeve lettering uses actual sleeve mask');const frame=await p.locator('[data-print-id="'+text.id+'"]').evaluate(el=>({width:parseFloat(el.style.width),rotation:el.style.transform}));assert(Math.abs(frame.width-text.width)<1,'clipping must not stretch text to the whole sleeve bounds');assert(frame.rotation.includes('86deg'),'clipping preserves text angle');const ink=await p.locator('[data-print-id="'+text.id+'"] [data-vector-text]>div').first().evaluate(el=>({left:parseFloat(el.style.left),top:parseFloat(el.style.top),width:parseFloat(el.style.width),height:parseFloat(el.style.height)}));assert(ink.top>=-.1&&ink.left>=-.1&&ink.top+ink.height<=text.height+.2&&ink.left+ink.width<=text.width+.2,'glyph ink must remain inside its own masked frame');assert(results.find(row=>row.id==='row-5').result.data.visible_frame_fraction>=.97,'at least 97% of the lettering frame stays on real sleeve fabric');
await p.addStyleTag({content:'[data-print-id] *{mask-image:none!important;clip-path:none!important;overflow:visible!important}'});await p.screenshot({path:out+'/unmasked.png',clip});
await writeFile(out+'/verification.json',JSON.stringify({passed:true,paidRequests:0,source,mode:'saved AI actions with explicit reviewer wash and sleeve-placement corrections',text,dyedRemnants:await p.locator('[data-hem-loose-knit]').count()},null,2));
console.log('PASS real sleeve-mask clipping preserves editable text size and rotation; paid requests: 0');
}finally{await b.close();}
