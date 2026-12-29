import assert from 'node:assert/strict';
import {randomUUID,createHmac} from 'node:crypto';
import {build} from 'esbuild';
import {testDatabase,asAccount} from './support/testDatabase.mjs';
// Stripe billing end to end: the real billing and stripe-webhook functions against a test database, with a synthetic
// Stripe API and locally signed events. No network calls to Stripe.
const db=await testDatabase(),user=randomUUID(),other=randomUUID(),unverified=randomUUID();
const WHSEC='whsec_synthetic_test_secret';let env={STRIPE_SECRET_KEY:'sk_test_synthetic',STRIPE_WEBHOOK_SECRET:WHSEC,SUPABASE_URL:'x',SUPABASE_ANON_KEY:'x',SUPABASE_SERVICE_ROLE_KEY:'x'};
let signedIn=null;const stripeCalls=[];let subscription=null;
async function asService(fn){await db.exec('reset role');await db.exec('set role service_role');try{return await fn();}finally{await db.exec('reset role');}}
async function rpc(name,args){const keys=Object.keys(args);
 try{return await asService(async()=>({data:(await db.query('select public.'+name+'('+keys.map((k,i)=>k+'=>$'+(i+1)).join(',')+')v',keys.map(k=>args[k]))).rows[0].v,error:null}));}
 catch(e){return{data:null,error:{message:e.message,code:e.code}};}}
/** Just enough of the Supabase query builder for the billing function: select/eq/in/limit/maybeSingle. */
function from(table){const where=[],params=[];let limit=null,single=false;
 const q={select:()=>q,eq:(c,v)=>{params.push(v);where.push(c+'=$'+params.length);return q;},in:(c,v)=>{params.push(v);where.push(c+'=any($'+params.length+')');return q;},limit:n=>{limit=n;return q;},maybeSingle:()=>{single=true;return q;},
  then:(ok,bad)=>asService(()=>db.query('select * from public.'+table+(where.length?' where '+where.join(' and '):'')+(limit?' limit '+limit:''),params)).then(r=>({data:single?r.rows[0]??null:r.rows,error:null})).then(ok,bad)};
 return q;}
globalThis.__client={auth:{getUser:async()=>signedIn?{data:{user:signedIn},error:null}:{data:{user:null},error:{message:'no'}}},rpc,from};
globalThis.Deno={env:{get:n=>env[n]},serve:f=>globalThis.__handler=f};
async function load(entry){const out=await build({entryPoints:[entry],bundle:true,format:'cjs',platform:'node',write:false,plugins:[{name:'test-client',setup(b){b.onResolve({filter:/^npm:/},()=>({path:'client',namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:'export const createClient=()=>globalThis.__client;'}));}}]});new Function(out.outputFiles[0].text)();return globalThis.__handler;}
const billing=await load('supabase/functions/billing/index.ts'),webhook=await load('supabase/functions/stripe-webhook/index.ts');
globalThis.fetch=async(url,init)=>{const path=String(url).replace('https://api.stripe.com/v1/','');stripeCalls.push({path,method:init.method,body:init.body?new URLSearchParams(init.body):null,headers:init.headers});
 const ok=v=>new Response(JSON.stringify(v),{headers:{'content-type':'application/json'}});
 if(path==='customers')return ok({id:'cus_Test'+stripeCalls.length});
 if(path==='checkout/sessions')return ok({id:'cs_test_1',url:'https://checkout.stripe.com/c/pay/cs_test_1'});
 if(path==='billing_portal/sessions')return ok({url:'https://billing.stripe.com/p/session/test'});
 if(path.startsWith('subscriptions/'))return ok(subscription);
 return new Response(JSON.stringify({error:{message:'unexpected'}}),{status:400});};
const call=(body,origin='https://testing.ceriga.co')=>billing(new Request('https://x',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify(body)}));
const now=()=>Math.floor(Date.now()/1000);
const sign=(payload,t=now(),secret=WHSEC)=>`t=${t},v1=${createHmac('sha256',secret).update(t+'.'+payload).digest('hex')}`;
let n=0;const event=(type,object,extra={})=>({id:'evt_test'+(++n),type,livemode:false,created:now(),data:{object},...extra});
const send=(e,header)=>{const payload=JSON.stringify(e);return webhook(new Request('https://x',{method:'POST',headers:{'Stripe-Signature':header??sign(payload)},body:payload}));};
const credits=async id=>{await asAccount(db,id);try{return(await db.query('select ai_billing_overview()v')).rows[0].v;}finally{await db.exec('reset role');}};
const grants=async id=>(await db.query('select g.source,g.credits,g.expires_at from ai_credit_grants g join ai_credit_accounts a on a.id=g.account_id where a.owner_id=$1 order by g.created_at',[id])).rows;
try{
 await db.query("insert into auth.users(id,email,email_confirmed_at)values($1,'buyer@example.invalid',now()),($2,'other@example.invalid',now()),($3,'new@example.invalid',null)",[user,other,unverified]);
 const buyer={id:user,email:'buyer@example.invalid',email_confirmed_at:new Date().toISOString()};

 // Checkout: sign-in and verified email required; server sets the price; return links stay on Ceriga.
 signedIn=null;assert.equal((await call({action:'checkout',product:'topup_100'})).status,401);
 signedIn={id:unverified,email:'new@example.invalid',email_confirmed_at:null};assert.equal((await call({action:'checkout',product:'topup_100'})).status,403);
 signedIn=buyer;
 let r=await call({action:'checkout',product:'topup_100',amount:1}),body=await r.json();assert.equal(r.status,200,JSON.stringify(body));assert.match(body.url,/^https:\/\/checkout\.stripe\.com\//);
 let s=stripeCalls.find(c=>c.path==='checkout/sessions').body;
 assert.equal(s.get('mode'),'payment');assert.equal(s.get('line_items[0][price_data][unit_amount]'),'700');assert.equal(s.get('line_items[0][price_data][currency]'),'eur');
 assert.equal(s.get('line_items[0][price_data][tax_behavior]'),'inclusive');assert.equal(s.get('metadata[owner_id]'),user);assert.equal(s.get('metadata[product]'),'topup_100');
 assert.equal(s.get('success_url'),'https://testing.ceriga.co/settings/ai-usage?checkout=success');
 assert.equal(stripeCalls.filter(c=>c.path==='customers').length,1);
 stripeCalls.length=0;await call({action:'checkout',product:'studio'},'https://evil.example');s=stripeCalls.find(c=>c.path==='checkout/sessions').body;
 assert.equal(stripeCalls.filter(c=>c.path==='customers').length,0,'the Stripe customer is reused');
 assert.equal(s.get('mode'),'subscription');assert.equal(s.get('line_items[0][price_data][recurring][interval]'),'month');assert.equal(s.get('line_items[0][price_data][unit_amount]'),'5900');
 assert.equal(s.get('subscription_data[metadata][owner_id]'),user);assert.match(s.get('success_url'),/^https:\/\/testing\.ceriga\.co\//,'unknown origins fall back to Ceriga');
 assert.equal((await call({action:'checkout',product:'free_money'})).status,400);
 assert.equal((await call({action:'checkout',product:'nope'})).status,400);
 env.STRIPE_SECRET_KEY='sk_live_synthetic';assert.equal((await call({action:'checkout',product:'topup_100'})).status,503,'live keys are refused until switched on');env.STRIPE_SECRET_KEY='sk_test_synthetic';
 signedIn={id:other,email:'other@example.invalid',email_confirmed_at:new Date().toISOString()};assert.equal((await call({action:'portal'})).status,400,'no portal before any payment');signedIn=buyer;
 r=await call({action:'portal'});assert.match((await r.json()).url,/^https:\/\/billing\.stripe\.com\//);

 // Webhook: signatures.
 const paid={id:'cs_test_paid1',mode:'payment',payment_status:'paid',metadata:{owner_id:user,product:'topup_100'}};
 let e=event('checkout.session.completed',paid);
 assert.equal((await send(e,sign(JSON.stringify(e),now(),'whsec_wrong'))).status,400,'wrong secret');
 assert.equal((await send(e,sign(JSON.stringify(e),now()-3600))).status,400,'too old');
 assert.equal((await send(e,'t=1,v1=abc')).status,400);
 assert.equal((await grants(user)).length,0);
 // Paid top-up: credits once, for 12 months, even when Stripe repeats or sends the async success too.
 r=await send(e);assert.equal((await r.json()).outcome,'top-up credited');
 r=await send(e);assert.equal((await r.json()).duplicate,true);
 await send(event('checkout.session.async_payment_succeeded',paid));
 let g=await grants(user);assert.equal(g.length,1);assert.equal(g[0].credits,100);assert.equal(g[0].source,'topup:cs_test_paid1');
 assert(new Date(g[0].expires_at)>new Date(Date.now()+360*864e5));
 // Unpaid (e.g. bank transfer pending): nothing yet.
 await send(event('checkout.session.completed',{...paid,id:'cs_test_unpaid',payment_status:'unpaid'}));assert.equal((await grants(user)).length,1);
 // A Stripe event in live mode is ignored by a test-mode setup.
 r=await send(event('checkout.session.completed',{...paid,id:'cs_live_x'},{livemode:true}));assert.equal((await r.json()).ignored,'mode mismatch');assert.equal((await grants(user)).length,1);

 // Plan: each paid invoice adds that month's credits, lasting to the period end plus Studio's one-month carry-over.
 const periodEnd=now()+30*86400;
 subscription={id:'sub_Test1',status:'active',current_period_end:periodEnd,cancel_at_period_end:false,metadata:{owner_id:user,product:'studio'}};
 r=await send(event('invoice.paid',{id:'in_test1',subscription:'sub_Test1'}));assert.equal((await r.json()).outcome,'plan credited');
 await send(event('invoice.paid',{id:'in_test1',subscription:'sub_Test1'}));// same invoice, new event id
 g=(await grants(user)).filter(x=>x.source.startsWith('subscription:'));assert.equal(g.length,1);assert.equal(g[0].credits,1000);
 const expiry=new Date(g[0].expires_at).getTime()/1000;assert(expiry>periodEnd+27*86400&&expiry<periodEnd+32*86400,'one month carried over');
 // Newer API shape: the subscription id sits under parent.subscription_details.
 r=await send(event('invoice.paid',{id:'in_test2',parent:{subscription_details:{subscription:'sub_Test1'}}}));assert.equal((await r.json()).outcome,'plan credited');
 assert.equal((await grants(user)).filter(x=>x.source.startsWith('subscription:')).length,2);
 r=await send(event('invoice.paid',{id:'in_oneoff'}));assert.equal((await r.json()).outcome,'not a plan invoice');
 // Customer sees the plan; a second plan checkout is refused.
 await asAccount(db,user);let plan=(await db.query('select billing_plan_overview()v')).rows[0].v;await db.exec('reset role');
 assert.equal(plan.subscription.product,'studio');assert.equal(plan.subscription.status,'active');assert.equal(plan.products.length,6);assert(!JSON.stringify(plan).includes('sub_Test1'),'no Stripe ids reach the browser');
 assert.equal((await call({action:'checkout',product:'brand'})).status,409);
 // Out-of-order events: an older update never overwrites a newer one.
 await send(event('customer.subscription.updated',{...subscription,cancel_at_period_end:true},{created:now()+10}));
 await send(event('customer.subscription.updated',{...subscription,status:'past_due'},{created:now()-100}));
 let row=(await db.query('select status,cancel_at_period_end from billing_subscriptions where stripe_subscription_id=$1',['sub_Test1'])).rows[0];
 assert.equal(row.status,'active');assert.equal(row.cancel_at_period_end,true);
 await send(event('customer.subscription.deleted',{...subscription,status:'canceled'},{created:now()+20}));
 await asAccount(db,user);plan=(await db.query('select billing_plan_overview()v')).rows[0].v;await db.exec('reset role');assert.equal(plan.subscription,null);
 // Credits added show in the customer's history; the other account sees nothing.
 const v=await credits(user);assert.deepEqual(v.grants.map(x=>x.kind).sort(),['plan','plan','topup']);assert.equal(v.available,2100);
 assert.equal((await credits(other)).grants.length,0);
 // A forged owner in metadata fails closed: no grant, Stripe is asked to retry (500).
 r=await send(event('checkout.session.completed',{...paid,id:'cs_test_forged',metadata:{owner_id:randomUUID(),product:'topup_1500'}}));assert.equal(r.status,500);
 assert.equal(Number((await db.query("select count(*)n from ai_credit_grants where source='topup:cs_test_forged'")).rows[0].n),0);
 // Customers cannot read or write billing tables directly, nor call the service functions.
 await asAccount(db,user);
 for(const t of['billing_products','billing_customers','billing_subscriptions','stripe_events']){const rows=await db.query('select * from '+t).then(x=>x.rows,e=>{assert.match(e.message,/permission denied/);return[];});assert.equal(rows.length,0,t+' is hidden from customers');}
 await assert.rejects(db.query("select billing_grant_credits($1,'topup_1500','topup:cs_self',null)",[user]),/permission denied/);
 await db.exec('reset role');
 assert.equal((await db.query('select charging_enabled from ai_billing_settings')).rows[0].charging_enabled,false,'buying credits never switches charging on');
 console.log('PASS Stripe billing: server-set prices, verified email, return links on Ceriga, live keys refused, one customer per account, signed events only, top-ups credited once, unpaid sessions wait, live events ignored, plan credits per invoice with carry-over, both invoice shapes, one plan at a time, out-of-order safety, forged owners fail closed, tables private. No Stripe calls.');
}finally{await db.close();}
