import assert from 'node:assert/strict';import fs from 'node:fs/promises';import{randomUUID}from'node:crypto';import{testDatabase,asAccount}from'./support/testDatabase.mjs';
const db=await testDatabase(),[root,factory,other,buyer]=Array.from({length:4},()=>randomUUID());
const actor=id=>asAccount(db,id,id===root?'owner@ceriga.io':'test@example.invalid');const call=async(action='read')=>(await db.query('select public.manufacturer_account_deletion($1)r',[action])).rows[0].r;
try{
for(const id of[root,factory,other,buyer])await db.query('insert into auth.users(id,email,email_confirmed_at)values($1,$2,now())',[id,id===root?'owner@ceriga.io':'test@example.invalid']);
for(const id of[factory,other])await db.query("insert into manufacturer_profiles(user_id,factory_name,status,onboarding_complete)values($1,'Security test','active',true)",[id]);
await actor(buyer);await assert.rejects(call('request'),/authentication/);
await actor(factory);assert.equal((await call()).status,'none');await assert.rejects(call('invalid'),/Invalid/);assert.equal((await call('request')).status,'pending');const first=await call();assert.equal((await call('request')).requestedAt,first.requestedAt);assert.equal((await call('cancel')).status,'cancelled');
await actor(other);assert.equal((await call()).status,'none');assert.equal((await db.query('select * from manufacturer_account_deletion_requests')).rows.length,0);await assert.rejects(db.query("insert into manufacturer_account_deletion_requests(user_id)values($1)",[factory]),/permission|policy/);
await db.exec('reset role');await db.query("insert into auth.mfa_factors(user_id,status)values($1,'verified')",[factory]);await actor(factory);assert.equal((await db.query("select factory_has_permission($1,'settings')r",[factory])).rows[0].r,false);await assert.rejects(call(),/authentication/);
await db.exec('reset role');await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:factory,role:'authenticated',aal:'aal2'})]);await db.exec('set role authenticated');assert.equal((await db.query("select factory_has_permission($1,'settings')r",[factory])).rows[0].r,true);assert.equal((await call('request')).status,'pending');
await actor(root);assert.equal((await db.query('select * from manufacturer_account_deletion_requests')).rows.length,1);
await db.exec('reset role');const migration=await fs.readFile('supabase/migrations/20261205010000_manufacturer_account_security.sql','utf8');await db.exec(migration);await db.exec(migration);assert.equal((await db.query("select has_function_privilege('anon','public.manufacturer_account_deletion(text)','execute')r")).rows[0].r,false);
console.log('PASS self-scoped deletion requests/cancellation, duplicate protection, persisted records, invalid/unauthorised errors, cross-account isolation, superadmin access, MFA AAL1 denial/AAL2 permission and repeatable migration.');
}finally{await db.close();}
