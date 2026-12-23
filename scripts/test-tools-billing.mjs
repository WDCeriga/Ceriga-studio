import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {randomUUID} from 'node:crypto';
await build({entryPoints:['scripts/collar/tools-billing.ts'],outfile:'node_modules/.cache/tools-billing-test.mjs',bundle:true,platform:'node',format:'esm'});
const {toolsBilling,toolsOwner}=await import('../node_modules/.cache/tools-billing-test.mjs?'+Date.now());
const owner=randomUUID(),key=randomUUID();
const env={SUPABASE_URL:'https://test.invalid',SUPABASE_ANON_KEY:'anon',SUPABASE_SERVICE_ROLE_KEY:'server-secret',OPENAI_API_KEY:'provider-secret'};
const req={headers:{authorization:'Bearer session','x-ceriga-request-id':key}};
let events=[],deny=false,duplicate=false,providerFailure=false,quote=false,stall=false,stream=false;
const upstream=async(url,init)=>{
 if(url.endsWith('/auth/v1/user'))return Response.json({id:owner});
 const value=typeof init?.body==='string'?JSON.parse(init.body):null;
 if(url.includes('/reserve_ai_credits')){events.push(['reserve',value]);return Response.json(deny?{message:'Monthly AI spending ceiling reached'}:{id:randomUUID(),budgeted:true,duplicate,enforced:quote,credits:quote?5:0},{status:deny?429:200});}
 if(url.includes('/finish_ai_credits')){events.push(['finish',value]);return Response.json({});}
 if(url.includes('/ai_usage_events')){events.push(['usage',value]);return new Response(null,{status:201});}
 if(url==='https://api.openai.com/v1/images/edits'){
  assert.ok(init.body instanceof FormData);assert.equal(init.body.get('n'),'1');assert.equal(init.body.get('quality'),'high');assert.equal(init.body.get('model'),'gpt-image-2.6-sunburst');events.push(['provider']);
  return Response.json({data:[{b64_json:'synthetic'}],usage:{input_tokens:100,output_tokens:20}});
 }
 if(url==='https://api.openai.com/v1/responses'){
  assert.equal(init.headers.Authorization,'Bearer provider-secret');assert.equal(value.service_tier,'default');
  events.push(['provider']);
  if(stall)return new Promise((resolve,reject)=>init.signal.addEventListener('abort',()=>reject(new Error('Cancelled')),{once:true}));
  if(stream)return new Response('data: '+JSON.stringify({type:'response.completed',response:{model:'gpt-6.2-astra',status:'completed',usage:{input_tokens:100,output_tokens:20,input_tokens_details:{cached_tokens:0}}}})+'\n\n',{headers:{'Content-Type':'text/event-stream'}});
  if(providerFailure)return Response.json({error:{message:'Synthetic failure'}},{status:500});
  return Response.json({model:'gpt-6.2-astra',status:'completed',usage:{input_tokens:100,output_tokens:20,input_tokens_details:{cached_tokens:0}},output:[]});
 }
 throw Error('Unexpected request '+url);
};
async function session(){return toolsBilling(req,env,'photo_to_mockup',undefined,upstream);}
async function call(s,model='gpt-6.2-astra'){return fetch(s.env.CERIGA_OPENAI_PROXY+'/v1/responses',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model,input:'synthetic'})});}
let s=await session();assert.equal(s.env.OPENAI_API_KEY,'ceriga-protected-tool');assert.equal(s.env.SUPABASE_SERVICE_ROLE_KEY,undefined);await s.finish(true);assert.equal(events.length,0,'cache/local work is free');
s=await session();await (await call(s)).text();await s.finish(true);await s.finish(false);assert.deepEqual(events.map(x=>x[0]),['reserve','provider','usage','finish']);assert.equal(events.at(-1)[1].p_success,true);assert.equal(events[0][1].p_user,owner);assert.equal(events[0][1].p_request,key);
events=[];deny=true;s=await session();assert.equal((await call(s)).status,429);await s.finish(false);assert.equal(events.some(x=>x[0]==='provider'),false);deny=false;
events=[];duplicate=true;s=await session();await call(s);await s.finish(false);assert.deepEqual(events.map(x=>x[0]),['reserve']);duplicate=false;
events=[];quote=true;s=await session();await call(s);await s.finish(false);assert.equal(events.some(x=>x[0]==='provider'),false);assert.equal(events.at(-1)[1].p_success,false);quote=false;
events=[];providerFailure=true;s=await session();assert.equal((await call(s)).status,500);await s.finish(false);assert.equal(events.at(-1)[1].p_attempted,true);assert.equal(events.at(-1)[1].p_success,false);providerFailure=false;
events=[];s=await session();for(let i=0;i<8;i++)await(await call(s)).text();assert.equal((await call(s)).status,429);await s.finish(false);assert.equal(events.filter(x=>x[0]==='reserve').length,1);assert.equal(events.filter(x=>x[0]==='provider').length,8);
events=[];s=await session();await call(s,'unpriced-model');await s.finish(false);assert.equal(events.some(x=>x[0]==='provider'),false);assert.equal(events.at(-1)[1].p_attempted,false);
events=[];stream=true;s=await session();await(await call(s)).text();await s.finish(true);assert.equal(events.find(x=>x[0]==='usage')[1].status,'succeeded');assert.ok(events.find(x=>x[0]==='usage')[1].cost_usd>0);stream=false;
events=[];stall=true;s=await session();const pending=call(s).catch(()=>null);while(!events.some(x=>x[0]==='provider'))await new Promise(setImmediate);await s.finish(false);await pending;assert.equal(events.find(x=>x[0]==='usage')[1].status,'cancelled');assert.equal(events.at(-1)[0],'finish');assert.equal(events.at(-1)[1].p_success,false);stall=false;
events=[];s=await toolsBilling(req,env,'custom_part',undefined,upstream);const form=new FormData();form.set('model','gpt-image-2.6-sunburst');form.set('quality','high');form.set('n','4');form.set('image',new Blob(['synthetic'],{type:'image/png'}),'fixture.png');await(await fetch(s.env.CERIGA_OPENAI_PROXY+'/v1/images/edits',{method:'POST',body:form})).text();await s.finish(true);assert.equal(events[0][1].p_action,'custom_part');assert.equal(events.find(x=>x[0]==='usage')[1].image_count,1);
await assert.rejects(toolsOwner({headers:{}},env,upstream),/Sign in/);
console.log('PASS photo/custom billing: lazy holds, owner identity, deduplication, caps before provider, price acknowledgement, failed-provider refunds, retry ceiling, known pricing, secret isolation; zero paid calls.');
