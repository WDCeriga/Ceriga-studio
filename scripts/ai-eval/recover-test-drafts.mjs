import {readFile,writeFile,access} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {chromium} from '../../node_modules/.cache/artwork-e2e/node_modules/playwright/index.mjs';
import {exportTestDraft} from './export-test-draft.mjs';
// Rehydrate saved native actions only. No model or image-generation requests.
const cases=[
 ['navy-red-original','Navy / red raglan — original AI test','ts-001','navy-red-raglan-20261212'],
 ['colourblock-original','Colour-block thermal — original AI test','ts-001','colourblock-reference-20261211'],
 ['trousers-original','Panel trousers — original AI test','tr-001','trousers-reference-20261211'],
 ['1974-original','1974 thermal — original AI test','ts-001','1974-reference-20261210'],
 ['plum-original','Plum panel hoodie — original AI test','hd-001','testgpt-20261210'],
 ['earlier-hoodie-original','Earlier hoodie reference test','hd-001','live-hoodie-photo'],
];
for(const [id,name,product,folder] of cases.filter(c=>!process.argv[2]||(process.argv[2]==='remaining'?c[0]!=='navy-red-original':c[0]===process.argv[2]))){
 if(!process.argv[2]||process.argv[2]==='remaining'){try{await access('public/ai-test-studies/drafts/'+id+'.json');console.log('Already recovered',id);continue}catch{}}
 const rows=JSON.parse(await readFile(`node_modules/.cache/ai-eval/${folder}/trace.json`,'utf8')).filter(r=>r.result?.ok!==false&&!['analyse_reference','view_design','get_artwork_controls','select_object'].includes(r.name));
 for(const row of rows){const a=JSON.parse(row.arguments);if(['create_text','update_object'].includes(row.name)&&['Graduate','Black Ops One','Jersey 10'].includes(a.font)){a.weight='normal';row.arguments=JSON.stringify(a);}}
 const ids=new Map(),outputs=[];let index=0,done=false,lastProgress=Date.now();
 const pair=(a,b)=>{if(typeof a==='string'&&typeof b==='string'&&a!==b&&(/^[\da-f]{8}-/.test(a)||/panel-|seam-|ai-/.test(a)))ids.set(a,b);else if(a&&b&&typeof a==='object'&&typeof b==='object')for(const k of Object.keys(a))if(k in b)pair(a[k],b[k]);};
 const replace=a=>typeof a==='string'?(ids.get(a)??a):Array.isArray(a)?a.map(replace):a&&typeof a==='object'?Object.fromEntries(Object.entries(a).map(([k,v])=>[k,replace(v)])):a;
 const b=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
  const p=await b.newPage({viewport:{width:1600,height:1000}});p.on('pageerror',e=>console.log('PAGE ERROR',e.message));p.on('framenavigated',frame=>{if(frame===p.mainFrame())console.log('NAV',frame.url())});
  await p.addInitScript(()=>localStorage.setItem('user',JSON.stringify({name:'Offline study recovery',email:'offline@example.com'})));
  await p.route('**/api/**',r=>r.fulfill({status:403,body:'Offline recovery: no paid requests'}));
  await p.route('**/api/assistant/status',r=>r.fulfill({json:{ai:true}}));
  await p.route('**/api/assistant/step',async route=>{
   for(const r of route.request().postDataJSON().input??[]){if(r.type!=='function_call_output'||outputs.some(o=>o.id===r.call_id))continue;const text=typeof r.output==='string'?r.output:r.output.find(v=>v.type==='input_text')?.text;const result=JSON.parse(text);outputs.push({id:r.call_id,result});const n=Number(r.call_id.replace('recover-',''));if(rows[n])pair(rows[n].result?.data,result.data);lastProgress=Date.now();console.log(id,r.call_id,result.ok,result.error??'');}
   const calls=[];
   const pending=new Set();
   const collect=value=>{if(typeof value==='string'&&(/^[\da-f]{8}-/.test(value)||/panel-|seam-|ai-/.test(value)))pending.add(value);else if(value&&typeof value==='object')Object.values(value).forEach(collect);};
   while(index<rows.length&&calls.length<4){const row=rows[index];if(calls.length&&[...pending].some(value=>row.arguments.includes(value)))break;calls.push({type:'function_call',call_id:'recover-'+index,name:row.name,arguments:JSON.stringify(replace(JSON.parse(row.arguments)))});collect(row.result?.data);index++;console.log('ISSUING',id,index-1,row.name);if(/^(get_panelling|set_fit|set_garment_option|edit_fit_dimensions)/.test(row.name))break;}
   if(calls.some(c=>/^(create_|edit_artwork_structure|add_distress|place_object|transform_objects|update_object|apply_effect)/.test(c.name))){
    await p.getByText('Artwork & prints',{exact:true}).first().click();
    await p.waitForFunction(()=>document.querySelector('[data-ai-canvas-host]')?.getAttribute('data-garment-layout-ready')==='true',{},{timeout:60000});
   }
   if(!calls.length&&!done){done=true;calls.push({type:'function_call',call_id:'clear',name:'select_object',arguments:'{"id":""}'});}
   const events=calls.length?[...calls.map(c=>({...c,type:'tool'})),{type:'done',output:calls}]:[{type:'text',delta:'Native study recovery complete.'},{type:'done',output:[]}];
   await route.fulfill({contentType:'application/x-ndjson',body:events.map(e=>JSON.stringify(e)).join('\n')+'\n'});
  });
  await p.goto(`http://127.0.0.1:5173/builder/${product}?builder=redesign`,{timeout:240000});
  await p.getByRole('button',{name:'Ceriga AI',exact:true}).click({timeout:240000});
  await p.getByRole('textbox',{name:'Message Ceriga AI'}).fill('Recover saved development test as a native editable draft. Offline replay only.');
  await p.getByRole('button',{name:'Send',exact:true}).click();
  while(!outputs.some(o=>o.id==='clear')){await p.waitForTimeout(1000);const allow=p.getByRole('button',{name:'Allow',exact:true});if(await allow.isVisible().catch(()=>false))await allow.click();if(Date.now()-lastProgress>90000){await p.screenshot({path:'node_modules/.cache/ai-eval/recovery-stalled.png'});await writeFile('node_modules/.cache/ai-eval/recovery-stalled.txt',await p.locator('body').innerText());throw new Error('Recovery stalled: '+id);}}
  await p.getByText('Native study recovery complete.',{exact:true}).waitFor({timeout:60000});
  for(const o of outputs)assert(o.result.ok,o.id+': '+o.result.error);
  await exportTestDraft(p,id,name);
 }finally{await b.close();}
}
