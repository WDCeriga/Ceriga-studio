import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {testDatabase,asAccount} from './support/testDatabase.mjs';
const db=await testDatabase(),admin=randomUUID(),customer=randomUUID(),factory=randomUUID();
try{
 const migration=await readFile('supabase/migrations/20261207020000_connected_admin_statistics.sql','utf8');
 await db.exec(migration);await db.exec(migration);
 await db.query("insert into auth.users(id,email) values($1,'owner@ceriga.io'),($2,'buyer@example.invalid'),($3,'factory@example.invalid')",[admin,customer,factory]);
 const report=async()=> (await db.query('select public.admin_statistics_connected(30) r')).rows[0].r;
 await asAccount(db,admin,'owner@ceriga.io');
 const empty=await report();assert.equal(empty.orders,0);assert.equal(empty.operations.active,0);assert.equal(empty.pendingRequests,0);assert.deepEqual(empty.verifiedRevenue,[]);
 await db.exec('reset role');
 await db.query("insert into public.orders(user_id,kind,product_name,status,status_label,created_at) values($1,'production','Older unfinished order','submitted','Submitted',now()-interval '100 days')",[customer]);
 await asAccount(db,admin,'owner@ceriga.io');
 const current=await report();assert.equal(current.orders,0,'Old order is outside the reporting cohort');
 assert.equal(current.operations.active,1,'Older unfinished work stays visible');
 assert.equal(current.operations.assignment,1,'Unassigned work uses the dashboard classification');
 assert.deepEqual(current.verifiedRevenue,[],'An order never becomes an invented payment');
 for(const days of [7,90,365,3650]){
  const row=(await db.query('select public.admin_statistics_connected($1) r',[days])).rows[0].r;
  assert.equal(row.operations.active,1,'Current work is independent of the selected reporting period');
 }
 await assert.rejects(db.query('select public.admin_statistics_connected(0)'),/reporting period/);
 for(const account of [customer,factory]){await asAccount(db,account);await assert.rejects(report(),/Superadmin access required/);}
 await db.exec("reset role;set role anon");await assert.rejects(report(),/permission denied/);
 console.log('PASS connected statistics: repeatable migration, empty database, older active work vs period cohort, verified-only finance, invalid period, customer/manufacturer/anonymous isolation.');
}finally{await db.close();}
