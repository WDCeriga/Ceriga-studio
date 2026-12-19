import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {build} from 'esbuild';
import {testDatabase,asAccount} from './support/testDatabase.mjs';
// Billing failure cases, end to end: the real ceriga-assistant edge function against a real test database with charging
// switched on (in this database only) and a synthetic provider. No paid calls.
const db=await testDatabase(),user=randomUUID();
let providerCalls=0,duringProvider=null,providerFails=false;
async function rpc(name,args){
 const keys=Object.keys(args);await db.exec('reset role');await db.exec('set role service_role');
 try{const r=await db.query('select public.'+name+'('+keys.map((k,i)=>k+'=>$'+(i+1)).join(',')+')v',keys.map(k=>args[k]));return{data:r.rows[0].v,error:null};}
 catch(e){return{data:null,error:{message:e.message,code:e.code}};}finally{await db.exec('reset role');}
}
globalThis.__client={auth:{getUser:async()=>({data:{user:{id:user}},error:null})},rpc,from:()=>({upsert:async()=>({error:null}),insert:async()=>({error:null})})};
const bundle=await build({entryPoints:['supabase/functions/ceriga-assistant/index.ts'],bundle:true,format:'cjs',platform:'node',write:false,plugins:[{name:'test-client',setup(b){b.onResolve({filter:/^npm:/},()=>({path:'client',namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:'export const createClient=()=>globalThis.__client;'}));}}]});
globalThis.Deno={env:{get:n=>n==='OPENAI_API_KEY'?'synthetic-no-paid-key':n==='CERIGA_AI_RATE_CARD'?undefined:n==='OPENAI_IMAGE_MODEL'?'gpt-image-2.6-sunburst':n==='CERIGA_AI_MODEL'?'gpt-6.2-astra':n==='CERIGA_AI_REASONING'?'low':'synthetic'},serve:f=>globalThis.__handler=f};
new Function(bundle.outputFiles[0].text)();
globalThis.fetch=async()=>{providerCalls++;if(duringProvider)await duringProvider();
 return providerFails?new Response(JSON.stringify({error:{message:'Synthetic provider failure'}}),{status:500,headers:{'content-type':'application/json'}})
  :new Response(JSON.stringify({data:[{b64_json:'U1lOVEhFVElD'}]}),{headers:{'content-type':'application/json'}});};
const asUser=async(sql,params)=>{await asAccount(db,user);try{return(await db.query(sql,params)).rows[0];}finally{await db.exec('reset role');}};
const quote=async()=>(await asUser('select quote_ai_customer_request($1,$2)q',['artwork_image',randomUUID()])).q;
const accept=async q=>(await asUser('select accept_ai_customer_request($1,$2)q',[q.id,q.credits])).q;
const cancel=async id=>(await asUser('select cancel_ai_customer_request($1)q',[id])).q;
const overview=async()=>(await asUser('select ai_billing_overview()v')).v;
const state=async id=>(await db.query('select state from ai_customer_requests where id=$1',[id])).rows[0].state;
const image=customerRequestId=>__handler(new Request('https://example.invalid',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'image',prompt:'A small star',requestId:randomUUID(),customerRequestId})}));
const approved=async()=>accept(await quote());
try{
 await db.query("insert into auth.users(id,email,email_confirmed_at)values($1,'failures@example.invalid',now())",[user]);
 await db.query('update ai_billing_settings set charging_enabled=true,monthly_usd_limit=100000');
 await overview();await db.query('update ai_credit_accounts set charging_enabled=true where owner_id=$1',[user]);
 const acct=(await db.query('select id from ai_credit_accounts where owner_id=$1',[user])).rows[0].id;
 await db.query("insert into ai_credit_grants(account_id,source,credits,expires_at)values($1,'topup:test',20,now()+interval '1 year')",[acct]);

 // 1. Success charges the agreed price once.
 let q=await approved();assert.equal(q.credits,6);let r=await image(q.id);assert.equal(r.status,200);
 assert.equal((await overview()).available,14);assert.equal(await state(q.id),'succeeded');
 // 2. Replaying a finished request: no provider call, no second charge.
 let calls=providerCalls;r=await image(q.id);assert.notEqual(r.status,200);assert.equal(providerCalls,calls);assert.equal((await overview()).available,14);
 // 3. Provider failure: nothing charged, request marked failed.
 q=await approved();providerFails=true;r=await image(q.id);providerFails=false;assert.equal(r.status,502);
 assert.equal((await overview()).available,14);assert.equal(await state(q.id),'failed');
 // 4. Cancelled while the provider was working: nothing charged and the result is not handed over.
 q=await approved();duringProvider=()=>cancel(q.id);r=await image(q.id);duringProvider=null;
 const body=await r.json();assert.equal(r.status,409,JSON.stringify(body));assert.equal(body.image,undefined);assert.match(body.error,/stopped before it finished/);
 assert.equal((await overview()).available,14);assert.equal(await state(q.id),'cancelled');
 // 5. Request expired while working (hold timed out): nothing charged, result withheld.
 q=await approved();duringProvider=async()=>{await db.query("update ai_customer_requests set expires_at=now()-interval '1 second' where id=$1",[q.id]);await db.query("update ai_credit_reservations set expires_at=now()-interval '1 second' where customer_request_id=$1",[q.id]);};
 r=await image(q.id);duringProvider=null;assert.equal(r.status,409);assert.equal((await overview()).available,14);
 // 6. Two approved requests with credits for only one: the second stops before the provider.
 await db.query('update ai_credit_grants set credits=12 where account_id=$1',[acct]);// 12 - 6 already spent = 6 left
 const first=await approved(),second=await approved();
 r=await image(first.id);assert.equal(r.status,200);calls=providerCalls;
 r=await image(second.id);assert.equal(r.status,429);assert.match((await r.json()).error,/Not enough AI credits/);assert.equal(providerCalls,calls);
 assert.equal((await overview()).available,0);await cancel(second.id);assert.equal(await state(second.id),'cancelled');
 // 7. Accepting with too few credits is refused up front.
 const third=await quote();await assert.rejects(accept(third),/Not enough AI credits/);
 // 8. A personal monthly limit stops a request before the provider.
 await db.query('update ai_credit_grants set credits=100 where account_id=$1',[acct]);await db.query('update ai_credit_accounts set monthly_credit_limit=15 where id=$1',[acct]);
 q=await approved();calls=providerCalls;r=await image(q.id);assert.equal(r.status,429);assert.match((await r.json()).error,/monthly credit limit/);assert.equal(providerCalls,calls);
 await cancel(q.id);await db.query('update ai_credit_accounts set monthly_credit_limit=null where id=$1',[acct]);
 // 9. The customer's history matches: two charges of 6, everything else free, no hold left behind.
 const v=await overview();
 assert.deepEqual(v.requests.filter(x=>x.charged).map(x=>x.credits),[6,6]);assert.equal(v.usedThisMonth,12);
 assert(v.requests.some(x=>x.status==='failed'&&x.credits===0));assert(v.requests.filter(x=>x.status==='cancelled').every(x=>x.credits===0));
 assert.equal(Number((await db.query("select count(*)n from ai_credit_reservations where status='held'")).rows[0].n),0,'no hold is left behind');
 console.log('PASS billing failures: single charge, no replay charge, provider failure, cancel during work withholds the result, expiry during work, balance race, accept without credits, monthly limit, matching history, no stuck holds. Synthetic provider only.');
}finally{await db.close();}
