import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {testDatabase,asAccount} from './support/testDatabase.mjs';
const db=await testDatabase(),user=randomUUID(),other=randomUUID(),admin=randomUUID();
try{
 for(const id of[user,other,admin])await db.query('insert into auth.users(id,email,email_confirmed_at)values($1,$2,now())',[id,id===admin?'owner@ceriga.io':id+'@example.invalid']);
 const reserve=async(action='real_view')=>(await db.query('select reserve_ai_credits($1,$2,$3)r',[user,randomUUID(),action])).rows[0].r;
 const usage=async(id,{cost=null,status='succeeded',http=200,basis=cost===null?'unpriced':'token_estimate',who=user,provider='openai'}={})=>db.query(`insert into ai_usage_events(request_id,invocation_id,user_id,action,provider,model,status,cost_usd,cost_basis,http_status,duration_ms,started_at)values($1,$2,$3,'real_view',$4,'fixture',$5,$6,$7,$8,1,now())`,[randomUUID(),id,who,provider,status,cost,basis,http]);
 await db.exec('set role service_role');const a=await reserve(),b=await reserve();
 for(const r of[a,b]){await usage(r.id,{cost:0.1});await usage(r.id,{status:'failed',http:400});await db.query('select finish_ai_credits($1,true,true)',[r.id]);}
 await assert.rejects(reserve(),/ceiling/);
 await db.exec('reset role');const migration=await fs.readFile('supabase/migrations/20261218060000_ai_budget_accounting_audit.sql','utf8');await db.exec(migration);await db.exec(migration);
 assert.equal(Number((await db.query('select sum(budget_spent_usd)n from ai_credit_reservations')).rows[0].n),0.25);
 assert.equal((await db.query('select count(*)n from ai_budget_reconciliations')).rows[0].n,2,'reconciliation must be idempotent and audited');
 await db.exec('set role service_role');const unknown=await reserve();await usage(unknown.id,{status:'failed',http:500});await db.query('select finish_ai_credits($1,false,true)',[unknown.id]);
 assert.equal(Number((await db.query('select budget_spent_usd from ai_credit_reservations where id=$1',[unknown.id])).rows[0].budget_spent_usd),25);
 // Foreign-account telemetry can never reduce the allowance.
 await usage(unknown.id,{cost:0,who:other});await db.query('select ai_reconcile_provider_budget()');assert.equal(Number((await db.query('select budget_spent_usd from ai_credit_reservations where id=$1',[unknown.id])).rows[0].budget_spent_usd),25);
 const late=await reserve('support_chat');await db.query('select finish_ai_credits($1,false,true)',[late.id]);await usage(late.id,{cost:0,provider:'openrouter',basis:'provider_reported'});await db.query('select ai_reconcile_provider_budget()');assert.equal(Number((await db.query('select budget_spent_usd from ai_credit_reservations where id=$1',[late.id])).rows[0].budget_spent_usd),0);
 await asAccount(db,user);await assert.rejects(db.query('select ai_reconcile_provider_budget()'),/permission/);assert.deepEqual((await db.query('select * from ai_budget_reconciliations')).rows,[]);
 const quote=(await db.query("select quote_ai_customer_request('support_chat',$1)q",[randomUUID()])).rows[0].q;assert.equal(quote.credits,0);assert.equal(quote.enforced,false);await db.query('select accept_ai_customer_request($1,0)',[quote.id]);await db.exec('reset role;set role service_role');const stage=(await db.query("select reserve_ai_credits_v2($1,$2,'support_chat',$3,false,'support_chat')r",[user,randomUUID(),quote.id])).rows[0].r;await usage(stage.id,{cost:0,provider:'openrouter',basis:'provider_reported'});await db.query('select finish_ai_credits($1,true,true)',[stage.id]);await db.query("select complete_ai_customer_request($1,$2,true,'support_chat')",[user,quote.id]);
 await asAccount(db,admin,'owner@ceriga.io');const budget=(await db.query('select admin_ai_provider_budget()b')).rows[0].b;assert.equal(budget.chargingEnabled,false);assert.equal(budget.limitUsd,50);assert.equal(budget.rejectedAttempts,2);assert(budget.uncertainUsd>=25);assert((await db.query('select * from ai_budget_reconciliations')).rows.length>=3);
 console.log('PASS accounting: rejected attempts reconciled with audit, $50 unchanged, uncertain costs retained, late usage, tenant isolation, repeatable migration and grouped support credits. No provider calls.');
}finally{await db.close();}
