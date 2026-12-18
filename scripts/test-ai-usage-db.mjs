import assert from 'node:assert/strict';import fs from 'node:fs/promises';import {randomUUID}from'node:crypto';import {testDatabase,asAccount}from'./support/testDatabase.mjs';
const db=await testDatabase(),[owner,other,admin]=Array.from({length:3},()=>randomUUID());
try{
 for(const id of[owner,other,admin])await db.query('insert into auth.users(id,email)values($1,$2)',[id,id===admin?'owner@ceriga.io':id+'@example.invalid']);
 const migration=await fs.readFile('supabase/migrations/20261218010000_ai_usage_metering.sql','utf8');await db.exec(migration);await db.exec(migration);
 const id=randomUUID();const insert=()=>db.query("insert into ai_usage_events(request_id,invocation_id,user_id,action,provider,model,status,cost_basis,duration_ms,started_at)values($1,$2,$3,'real_view','openai','unpriced-test','succeeded','unpriced',25,now())",[id,randomUUID(),owner]);
 await db.exec('set role service_role');await insert();await assert.rejects(insert(),/duplicate/);await db.exec('reset role');
 await asAccount(db,owner);assert.equal((await db.query('select * from ai_usage_events')).rows.length,0);await assert.rejects(db.query('select admin_ai_usage_summary(14)'),/Super admin/);await assert.rejects(insert(),/row-level security|permission/);
 await asAccount(db,other);assert.equal((await db.query('select * from ai_usage_events')).rows.length,0);await db.exec('set role anon');await assert.rejects(db.query('select * from ai_usage_events'),/permission/);await db.exec('reset role');
 await asAccount(db,admin,'owner@ceriga.io');assert.equal((await db.query('select * from ai_usage_events')).rows.length,1);const summary=(await db.query('select admin_ai_usage_summary(14) r')).rows[0].r;assert.equal(summary.calls,1);assert.equal(summary.unpricedCalls,1);assert.equal(summary.knownCostUsd,0);assert.equal(summary.actions[0].unpriced_calls,1);await assert.rejects(db.query('select admin_ai_usage_summary(0)'),/between/);
 await db.query('update ai_usage_events set duration_ms=26 where request_id=$1',[id]);await db.query('delete from ai_usage_events where request_id=$1',[id]);assert.equal((await db.query('select admin_ai_usage_summary(14) r')).rows[0].r.calls,0);
 console.log('PASS usage database: service writes, duplicate protection, owner/cross-account/anonymous isolation, superadmin summary and CRUD, unknown costs, empty results and repeatable migration.');
}finally{await db.close()}
