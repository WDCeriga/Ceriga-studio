import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {testDatabase,asAccount} from './support/testDatabase.mjs';
const db=await testDatabase(),user=randomUUID(),other=randomUUID();
const as=async id=>asAccount(db,id);const service=async()=>{await db.exec('reset role');await db.exec('set role service_role');};
const overview=async id=>{await as(id);const v=(await db.query('select ai_billing_overview()v')).rows[0].v;await db.exec('reset role');return v;};
async function run(kind,success){
 await as(user);const q=(await db.query('select quote_ai_customer_request($1,$2)q',[kind,randomUUID()])).rows[0].q;
 await db.query('select accept_ai_customer_request($1,$2)',[q.id,q.credits]);await service();
 const r=(await db.query('select reserve_ai_credits_v2($1,$2,$3,$4,false,$3)r',[user,randomUUID(),kind,q.id])).rows[0].r;
 await db.query("insert into ai_usage_events(request_id,invocation_id,user_id,action,provider,model,status,cost_usd,cost_basis,http_status,duration_ms,started_at)values($1,$2,$3,$4,'openai','fixture','succeeded',0.01,'token_estimate',200,1,now())",[randomUUID(),r.id,user,kind]);
 await db.query('select finish_ai_credits($1,$2,true)',[r.id,success]);await db.query('select complete_ai_customer_request($1,$2,$3,$4)',[user,q.id,success,kind]);
 await db.exec('reset role');return q.id;
}
try{
 for(const id of[user,other])await db.query('insert into auth.users(id,email,email_confirmed_at)values($1,$2,now())',[id,id+'@example.invalid']);
 // Preview (charging off): prices are listed, nothing is charged.
 let v=await overview(user);assert.equal(v.mode,'preview');assert.equal(v.available,0);assert.deepEqual(v.requests,[]);
 assert.equal(v.prices.find(p=>p.kind==='real_view').credits,15);assert.equal(v.prices.find(p=>p.kind==='support_chat').credits,0);
 // Charging on, test database only, with two grants.
 await db.query("update ai_billing_settings set charging_enabled=true,monthly_usd_limit=100000");await db.query('update ai_credit_accounts set charging_enabled=true where owner_id=$1',[user]);
 const acct=(await db.query('select id from ai_credit_accounts where owner_id=$1',[user])).rows[0].id;
 await db.query("insert into ai_credit_grants(account_id,source,credits,expires_at)values($1,'topup:cs_test_1',100,now()+interval '1 year'),($1,'subscription:sub_1:2026-12',20,now()+interval '10 days')",[acct]);
 const done=await run('real_view',true);await run('artwork_image',false);
 v=await overview(user);
 assert.equal(v.mode,'enforced');assert.equal(v.available,105,'120 granted, 15 charged, failed image released');assert.equal(v.usedThisMonth,15);
 assert.equal(v.nextExpiry.credits,5,'the earliest-expiring grant is used first');
 const real=v.requests.find(r=>r.kind==='real_view'),image=v.requests.find(r=>r.kind==='artwork_image');
 assert.equal(real.status,'succeeded');assert.equal(real.credits,15);assert.equal(real.charged,true);
 assert.equal(image.status,'failed');assert.equal(image.credits,0);assert.equal(image.charged,false);
 assert.deepEqual(v.grants.map(g=>g.kind).sort(),['plan','topup']);assert(!JSON.stringify(v).includes('cs_test_1'),'grant references stay private');
 assert(!JSON.stringify(v).match(/cost_usd|0\.01|fixture/),'provider costs stay private');
 assert.equal(v.limits.todayActions,2);
 // Refund.
 const reservation=(await db.query('select reservation_id from ai_customer_requests where id=$1',[done])).rows[0].reservation_id;
 await db.query("update ai_credit_reservations set status='refunded' where id=$1",[reservation]);await db.query("insert into ai_credit_events(account_id,reservation_id,kind,credits)values($1,$2,'refund',15)",[acct,reservation]);
 v=await overview(user);assert.equal(v.requests.find(r=>r.kind==='real_view').status,'refunded');assert.equal(v.refundedThisMonth,15);assert.equal(v.available,120);
 // Another account sees none of it; anonymous callers are refused.
 const o=await overview(other);assert.deepEqual(o.requests,[]);assert.deepEqual(o.grants,[]);assert.equal(o.available,0);
 await db.exec('set role anon');await assert.rejects(db.query('select ai_billing_overview()'),/permission|Sign in/);await db.exec('reset role');
 console.log('PASS billing overview: preview prices, charges, failed-request release, refunds, grant expiry order, private references and costs, account isolation. No provider calls.');
}finally{await db.close();}
