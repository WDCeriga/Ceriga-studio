import {exportTestDraft} from './export-test-draft.mjs';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {chromium} from '../../node_modules/.cache/artwork-e2e/node_modules/playwright/index.mjs';
const source='node_modules/.cache/ai-eval/trousers-reference-20261211/trace.json';
const rows=JSON.parse(await readFile(source,'utf8')).filter(r=>!['analyse_reference','view_design','add_spec_note'].includes(r.name)&&r.result?.ok!==false);
const out='node_modules/.cache/ai-eval/trousers-corrected';await mkdir(out,{recursive:true});
const reference='C:/Users/richy/AppData/Local/Temp/codex-clipboard-b7163ddd-7f78-4522-b3eb-c1af347c58a0.png';
const broken=process.env.CERIGA_TEST_HIDE_PANELS==='1';
const ids=new Map(),results=[];let step=0,last;
function pair(a,b){if(typeof a==='string'&&typeof b==='string'){if(a!==b)ids.set(a,b);}else if(Array.isArray(a)&&Array.isArray(b))a.forEach((v,i)=>pair(v,b[i]));else if(a&&b&&typeof a==='object'&&typeof b==='object')for(const k of Object.keys(a))if(k in b)pair(a[k],b[k]);}
function replace(a){if(typeof a==='string')return ids.get(a)??a;if(Array.isArray(a))return a.map(replace);if(a&&typeof a==='object')return Object.fromEntries(Object.entries(a).map(([k,v])=>[k,replace(v)]));return a;}
const b=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{const p=await b.newPage({viewport:{width:1600,height:1000}});p.on('pageerror',e=>console.log('PAGE '+e.message));
await p.addInitScript(()=>localStorage.setItem('user',JSON.stringify({name:'Free trousers replay',email:'offline@example.com'})));
await p.route('**/api/**',r=>r.fulfill({status:403,body:'Offline: paid routes blocked'}));
await p.route('**/api/assistant/status',r=>r.fulfill({json:{ai:true}}));
await p.route('**/api/assistant/step',async route=>{
for(const r of route.request().postDataJSON().input??[]){if(r.type!=='function_call_output')continue;const text=typeof r.output==='string'?r.output:r.output.find(v=>v.type==='input_text')?.text;let result;try{result=JSON.parse(text)}catch{continue}if(results.some(x=>x.id===r.call_id))continue;results.push({id:r.call_id,result});const i=Number(r.call_id.replace('row-',''));if(Number.isInteger(i)&&rows[i])pair(rows[i].result?.data,result.data);console.log(r.call_id,result.ok,result.error??'');}
if(step===rows.length){await writeFile(out+'/before-panels.json',JSON.stringify(await p.locator('[data-semantic-panel-fill]').evaluateAll(nodes=>nodes.map(el=>({id:el.getAttribute('data-semantic-panel-fill'),path:el.querySelector('svg>path')?.getAttribute('d'),colour:el.querySelector('[data-fabric-base]')?.getAttribute('data-fabric-base')}))),null,2));if(broken)await p.addStyleTag({content:'[data-semantic-panel-fill]{visibility:hidden!important}'});}
const row=rows[step],calls=row?[{type:'function_call',call_id:'row-'+step,name:row.name,arguments:JSON.stringify(replace(JSON.parse(row.arguments)))}]:step===rows.length?[{type:'function_call',call_id:'read-state',name:'get_design_state',arguments:'{"detail":"full"}'},{type:'function_call',call_id:'read-panels',name:'get_panelling',arguments:'{}'},{type:'function_call',call_id:'final',name:'view_design',arguments:'{"side":"front"}'}]:[];last=row;step++;
const events=calls.length?[...calls.map(c=>({...c,type:'tool'})),{type:'done',output:calls}]:[{type:'text',delta:'Offline trousers replay complete.'},{type:'done',output:[]}];await route.fulfill({contentType:'application/x-ndjson',body:events.map(e=>JSON.stringify(e)).join('\n')+'\n'});
});
await p.goto('http://127.0.0.1:5173/builder/tr-001?builder=redesign',{timeout:240000});await p.getByRole('button',{name:'Ceriga AI',exact:true}).click({timeout:240000});await p.locator('input[type=file][multiple]').first().setInputFiles(reference);await p.getByRole('textbox',{name:'Message Ceriga AI'}).fill('Offline saved trousers replay. No model calls.');await p.getByRole('button',{name:'Send',exact:true}).click();while(!results.some(r=>r.id==='final'))await p.waitForTimeout(100);await p.waitForTimeout(1000);
await writeFile(out+'/results.json',JSON.stringify(results,null,2));
await writeFile(out+'/dom.json',JSON.stringify(await p.locator('[data-semantic-panel-fill]').evaluateAll(nodes=>nodes.map(el=>({id:el.getAttribute('data-semantic-panel-fill'),html:el.outerHTML.slice(0,2400),rect:el.getBoundingClientRect().toJSON()}))),null,2));
await writeFile(out+'/after-panels.json',JSON.stringify(await p.locator('[data-semantic-panel-fill]').evaluateAll(nodes=>nodes.map(el=>({id:el.getAttribute('data-semantic-panel-fill'),path:el.querySelector('svg>path')?.getAttribute('d'),colour:el.querySelector('[data-fabric-base]')?.getAttribute('data-fabric-base')}))),null,2));
await p.screenshot({path:out+'/builder.png'});const image=await p.evaluate(async()=>{const {snapshotDesign}=await import('/src/app/components/assistant/designSnapshot.ts');return snapshotDesign();});await writeFile(out+'/front.jpg',Buffer.from(image.split(',')[1],'base64'));
const final=results.find(r=>r.id==='final')?.result;assert(final?.ok,'final view succeeds');
const reply=await p.locator('.cai').innerText();
if(broken){assert(final.data.comparison.missing_reference_colours.length>0,'missing greens flagged from pixels');assert(reply.includes('I cannot call this a reference match yet'),'false success replaced by unresolved review');}
else{
 const colours=await p.evaluate(async image=>{const img=new Image();img.src=image;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);const {data}=ctx.getImageData(0,0,c.width,c.height);const counts={left:0,right:0};for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){const i=(y*c.width+x)*4;if(data[i+1]>data[i]*1.18&&data[i+1]>data[i+2]*1.06&&data[i+1]<170)counts[x<c.width/2?'left':'right']++;}return counts;},image);
 assert(colours.left>1000&&colours.right>1000,'both legs retain visible green panels after reopening');
 await mkdir('docs/ceriga-ai/references',{recursive:true});await writeFile('docs/ceriga-ai/references/trousers-corrected-replay.jpg',Buffer.from(image.split(',')[1],'base64'));
 console.log('Green pixel counts:',colours);
}
await writeFile(out+(broken?'/guard-verification.json':'/verification.json'),JSON.stringify({passed:true,paidRequests:0,brokenPreview:broken,comparison:final.data.comparison},null,2));console.log('PASS offline panel replay'+(broken?' and false-success guard':'')+'. Paid requests: 0');
await exportTestDraft(p,'trousers-corrected','Panel trousers — reviewed corrections');
}finally{await b.close();}
