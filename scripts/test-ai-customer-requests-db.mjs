import assert from'node:assert/strict';import{randomUUID}from'node:crypto';import{testDatabase,asAccount}from'./support/testDatabase.mjs';
const db=await testDatabase(),user=randomUUID(),other=randomUUID(),admin=randomUUID();
const asService=()=>db.exec('reset role;set role service_role');
async function quote(kind='assistant',key=randomUUID()){return(await db.query('select quote_ai_customer_request($1,$2)q',[kind,key])).rows[0].q;}
async function accept(q){return(await db.query('select accept_ai_customer_request($1,$2)q',[q.id,q.credits])).rows[0].q;}
async function step(q,action='assistant_step',stage='assistant_step',key=randomUUID()){return(await db.query('select reserve_ai_credits_v2($1,$2,$3,$4,false,$5)r',[user,key,action,q.id,stage])).rows[0].r;}
async function finish(r,success=true,attempted=true){await db.query('select finish_ai_credits($1,$2,$3)',[r.id,success,attempted]);}
async function done(q,success=true,stage='assistant_final'){return(await db.query('select complete_ai_customer_request($1,$2,$3,$4)q',[user,q.id,success,stage])).rows[0].q;}
try{
 for(const id of[user,other,admin])await db.query('insert into auth.users(id,email,email_confirmed_at)values($1,$2,now())',[id,id===admin?'owner@ceriga.io':id+'@example.invalid']);
 await asAccount(db,user);let q=await quote();assert.equal(q.credits,0);assert.equal(q.enforced,false);await accept(q);
 await asAccount(db,other);await assert.rejects(accept(q),/not found/);await assert.rejects(db.query('select cancel_ai_customer_request($1)',[q.id]),/not found/);
 await asService();let r=await step(q);assert.equal(r.credits,0);await assert.rejects(step(q),/work in progress/);await finish(r);await done(q,true,'not_a_terminal');assert.equal((await db.query('select state from ai_customer_requests where id=$1',[q.id])).rows[0].state,'active');await done(q);assert.equal((await db.query('select count(*)n from ai_credit_reservations where customer_request_id=$1 and billing_only',[q.id])).rows[0].n,1);
 await db.exec('reset role');await db.query('update ai_billing_settings set monthly_usd_limit=100000,charging_enabled=true');await db.query('update ai_credit_accounts set charging_enabled=true,daily_action_limit=1 where owner_id=$1',[user]);await db.query("update ai_credit_policies set credits=5 where action='request:assistant'");
 await asAccount(db,admin,'owner@ceriga.io');await db.query("select admin_grant_ai_credits($1,30,'request-fixture',now()+interval '1 month')",[user]);
 await asAccount(db,user);q=await quote();assert.equal(q.credits,5);await assert.rejects(db.query('select accept_ai_customer_request($1,4)',[q.id]),/does not match/);await accept(q);
 await asService();await assert.rejects(step(q),/daily/);await db.exec('reset role');await db.query('update ai_credit_accounts set daily_action_limit=10 where owner_id=$1',[user]);await asService();
 r=await step(q);await finish(r);let second=await step(q);assert.equal(second.credits,0);await finish(second);await done(q);await done(q);
 await asAccount(db,user);let b=(await db.query('select ai_credit_balance()b')).rows[0].b;assert.equal(b.available,25);assert.equal(b.usedThisMonth,5);assert.equal(b.todayActions,2,'two customer requests, not four internal calls');assert.equal(b.history.filter(e=>e.kind==='reserve'&&e.credits<0).length,1);
 await asService();await assert.rejects(step(q),/not approved|expired/);
 await asAccount(db,user);let cancelled=await quote();await accept(cancelled);await asService();r=await step(cancelled);await finish(r);await asAccount(db,user);await db.query('select cancel_ai_customer_request($1)',[cancelled.id]);b=(await db.query('select ai_credit_balance()b')).rows[0].b;assert.equal(b.available,25);assert.equal(b.reserved,0);
 await db.exec('reset role');await db.query("update ai_credit_policies set credits=4 where action='request:photo_mockup'");await asAccount(db,user);const free=await quote('photo_mockup');await accept(free);await asService();await done(free,true,'photo_regions:front');assert.equal((await db.query('select count(*)n from ai_credit_reservations where customer_request_id=$1',[free.id])).rows[0].n,0,'local reuse has no hold');
 await asAccount(db,user);let stale=await quote();await db.exec('reset role');await db.query("update ai_credit_policies set credits=8 where action='request:assistant'");await asAccount(db,user);await assert.rejects(accept(stale),/price changed/);

 await asAccount(db,user);let both=(await db.query("select quote_ai_customer_request('photo_mockup',$1,array['front','back'])q",[randomUUID()])).rows[0].q;assert.equal(both.credits,8);await accept(both);await asService();
 r=await step(both,'photo_to_mockup','photo_regions:front');await finish(r);await done(both,true,'photo_regions:front');assert.equal((await db.query('select state from ai_customer_requests where id=$1',[both.id])).rows[0].state,'active');
 await assert.rejects(step(both,'photo_to_mockup','photo_regions:front'),/already been processed/);
 r=await step(both,'photo_to_mockup','photo_regions:back');await finish(r);await done(both,true,'photo_regions:back');assert.equal((await db.query('select state from ai_customer_requests where id=$1',[both.id])).rows[0].state,'succeeded');assert.equal((await db.query('select count(*)n from ai_credit_reservations where customer_request_id=$1 and billing_only',[both.id])).rows[0].n,1);
 await asAccount(db,user);await assert.rejects(db.query('select ai_customer_quote_json($1)',[both.id]),/permission denied/);
  await asAccount(db,other);assert.deepEqual((await db.query('select ai_customer_request_history()h')).rows[0].h,[]);
 console.log('PASS logical billing: server quotes, preview charging off, exact consent, account isolation, one charge across steps, one daily action, cancellation release, cache-free completion, stale prices and replay protection.');
}finally{await db.close()}
