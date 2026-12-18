import assert from'node:assert/strict';
import{randomUUID}from'node:crypto';
import{testDatabase}from'./support/testDatabase.mjs';
const db=await testDatabase(),user=randomUUID();
try{
 await db.query('insert into auth.users(id,email,email_confirmed_at)values($1,$2,now())',[user,'uploads@example.invalid']);
 const policies=(await db.query("select * from ai_credit_policies where action in ('custom_part','photo_to_mockup') order by action")).rows;
 assert.equal(policies.length,2);for(const p of policies){assert.equal(p.credits,null);assert.equal(Number(p.max_cost_usd),25);}
 await db.exec('set role service_role');
 const reserve=async(action)=>(await db.query('select reserve_ai_credits($1,$2,$3) r',[user,randomUUID(),action])).rows[0].r;
 const first=await reserve('custom_part'),second=await reserve('photo_to_mockup');assert.equal(first.credits,0);assert.equal(second.credits,0);
 await assert.rejects(reserve('photo_to_mockup'),/monthly AI spending ceiling/);
 await db.query('select finish_ai_credits($1,false,false)',[first.id]);
 const third=await reserve('photo_to_mockup');assert.equal(third.budgeted,true);
 await db.query('select finish_ai_credits($1,false,true)',[third.id]);
 await db.exec('reset role');
 const r=(await db.query('select status,budget_spent_usd from ai_credit_reservations where id=$1',[third.id])).rows[0];assert.equal(r.status,'released');assert.equal(Number(r.budget_spent_usd),25);
 await db.query('update ai_credit_accounts set daily_action_limit=0 where owner_id=$1',[user]);await db.exec('set role service_role');
 await assert.rejects(reserve('custom_part'),/daily/i);
 console.log('PASS upload policy database: provisional prices, shared concurrent budget, free local failures, conservative unknown provider costs, personal pause.');
}finally{await db.close()}
