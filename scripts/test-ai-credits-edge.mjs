import assert from'node:assert/strict';import{build}from'esbuild';
await build({entryPoints:['supabase/functions/ceriga-assistant/index.ts'],bundle:true,format:'cjs',platform:'node',write:false,plugins:[{name:'supabase-test-client',setup(b){b.onResolve({filter:/^npm:/},()=>({path:'client',namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:'export const createClient=()=>globalThis.__client;'}));}}]}).then(({outputFiles})=>{globalThis.Deno={env:{get:n=>n==='OPENAI_API_KEY'?'synthetic-no-paid-key':n==='CERIGA_AI_RATE_CARD'?undefined:'synthetic'},serve:f=>globalThis.__handler=f};new Function(outputFiles[0].text)();});
let requestKind='assistant';
let calls=[],blocked=false,duplicate=false,enforced=false,providerFails=false,providerCalls=0,rows=[],stepOutput=null;
globalThis.__client={auth:{getUser:async()=>({data:{user:{id:crypto.randomUUID()}},error:null})},rpc:async(name,args)=>{calls.push([name,args]);if(name==='reserve_ai_credits'||name==='reserve_ai_credits_v2')return blocked?{error:{message:'Daily limit reached',code:'P0001'}}:{data:{id:crypto.randomUUID(),duplicate,credits:name==='reserve_ai_credits_v2'?0:enforced?10:0,enforced:name==='reserve_ai_credits_v2'?false:enforced}};return{data:{status:name==='complete_ai_customer_request'?(args.p_stage==='assistant_final'?'succeeded':'active'):args.p_success?'settled':'released'},error:null};},from:name=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{kind:requestKind},error:null})})}),upsert:async row=>{rows.push(row);return{error:null}},insert:async()=>({error:null})})};
const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{providerCalls++;if(stepOutput)return new Response('data: '+JSON.stringify({type:'response.completed',response:{status:'completed',output:stepOutput,usage:{input_tokens:10,output_tokens:10,input_tokens_details:{cached_tokens:0}}}})+'\n\n',{headers:{'content-type':'text/event-stream'}});return providerFails?new Response(JSON.stringify({error:{message:'Synthetic provider failure'}}),{status:500,headers:{'content-type':'application/json'}}):new Response(JSON.stringify({data:[{b64_json:'U1lOVEhFVElD'}]}),{headers:{'content-type':'application/json'}})};
const invoke=body=>__handler(new Request('https://example.invalid',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}));
try{
 let status=await invoke({action:'status'});assert.equal((await status.json()).deferredCompletion,true);
 let r=await invoke({action:'image',prompt:'A small star',requestId:crypto.randomUUID()});assert.equal(r.status,200);assert.equal(calls.find(c=>c[0]==='finish_ai_credits')[1].p_success,true);assert.equal(rows.length,1);assert.equal(rows[0].invocation_id,calls.find(c=>c[0]==='finish_ai_credits')[1].p_reservation);
 calls=[];providerFails=true;r=await invoke({action:'image',prompt:'A small star'});assert.equal(r.status,502);assert.equal(calls.find(c=>c[0]==='finish_ai_credits')[1].p_success,false);
 calls=[];providerFails=false;const before=providerCalls;blocked=true;r=await invoke({action:'image',prompt:'A small star'});assert.equal(r.status,429);assert.equal(providerCalls,before);blocked=false;
 duplicate=true;r=await invoke({action:'image',prompt:'A small star'});assert.equal(r.status,409);assert.equal(providerCalls,before);duplicate=false;
 calls=[];enforced=true;r=await invoke({action:'image',prompt:'A small star'});assert.equal(r.status,402);assert.equal(providerCalls,before);assert.equal(calls.find(c=>c[0]==='finish_ai_credits')[1].p_success,false);
 calls=[];r=await invoke({action:'image',prompt:'A small star',maxCredits:10});assert.equal(r.status,402);assert.equal(providerCalls,before);
 calls=[];r=await invoke({action:'image',prompt:'A small star',customerRequestId:crypto.randomUUID()});assert.equal(r.status,200);assert.ok(calls.some(c=>c[0]==='reserve_ai_credits_v2'));assert.ok(calls.some(c=>c[0]==='complete_ai_customer_request'&&c[1].p_stage==='artwork_image'));assert.equal(calls.find(c=>c[0]==='finish_ai_credits')[1].p_success,true);

 calls=[];stepOutput=[{type:'function_call',name:'get_design_state',call_id:'step-1',arguments:'{}'}];let root=crypto.randomUUID();r=await invoke({action:'step',builder:'garment',input:[{role:'user',content:'Make it blue'}],context:{},customerRequestId:root});await r.text();assert.ok(calls.some(c=>c[0]==='complete_ai_customer_request'&&c[1].p_stage==='assistant_step'));assert.equal(calls.some(c=>c[0]==='complete_ai_customer_request'&&c[1].p_stage==='assistant_final'),false);
 calls=[];stepOutput=[{type:'message',role:'assistant',content:[{type:'output_text',text:'Done.'}]}];r=await invoke({action:'step',builder:'garment',input:[{role:'user',content:'Make it blue'}],context:{},customerRequestId:root});await r.text();assert.ok(calls.some(c=>c[0]==='complete_ai_customer_request'&&c[1].p_stage==='assistant_final'&&c[1].p_success));stepOutput=null;

 // A final-looking text reply is not terminal while the browser still has an artwork review to run.
 calls=[];stepOutput=[{type:'message',role:'assistant',content:[{type:'output_text',text:'Done.'}]}];
 const count=providerCalls;
 r=await invoke({action:'step',builder:'artwork',input:[{role:'user',content:'Create a running brand graphic'}],scope:['artwork'],context:{},customerRequestId:root,deferCompletion:true});await r.text();
 assert.ok(calls.some(c=>c[0]==='complete_ai_customer_request'&&c[1].p_stage==='assistant_step'));
 assert.equal(calls.some(c=>c[0]==='complete_ai_customer_request'&&c[1].p_stage==='assistant_final'),false);
 r=await invoke({action:'step',builder:'artwork',input:[{role:'user',content:'Review the finished design'}],context:{},customerRequestId:root,deferCompletion:true});await r.text();
 assert.equal(providerCalls,count+2,'review runs within the existing request');
 const beforeFinish=providerCalls;calls=[];
 r=await invoke({action:'finish',customerRequestId:root});assert.equal(r.status,200);assert.equal((await r.json()).status,'succeeded');
 assert.equal(providerCalls,beforeFinish,'completion never calls a provider');
 assert.equal(calls.filter(c=>c[0]==='complete_ai_customer_request'&&c[1].p_stage==='assistant_final').length,1);
 assert.equal(calls.some(c=>c[0].startsWith('reserve_ai_credits')),false,'completion does not start a second charge');
 assert.equal((await invoke({action:'finish'})).status,400);
 requestKind='artwork_image';assert.equal((await invoke({action:'finish',customerRequestId:root})).status,400);requestKind='assistant';
 stepOutput=null;
 console.log('PASS actual assistant endpoint: reserves before provider, settles successful images, releases failures, blocks capped/duplicate requests, requires explicit price acceptance and ties usage to the reservation. Synthetic provider only.');
}finally{globalThis.fetch=originalFetch;}
