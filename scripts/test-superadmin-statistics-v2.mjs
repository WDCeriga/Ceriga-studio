import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {testDatabase,asAccount} from './support/testDatabase.mjs';
const db=await testDatabase(),admin=randomUUID(),customer=randomUUID(),factory=randomUUID();
try{
 const migration=await readFile('supabase/migrations/202612190001_admin_statistics_v2.sql','utf8');
 await db.exec(migration);await db.exec(migration);
 await db.query("insert into auth.users(id,email) values($1,'owner@ceriga.io'),($2,'buyer@example.invalid'),($3,'factory@example.invalid')",[admin,customer,factory]);
 await db.query("update public.profiles set role='manufacturer' where id=$1",[factory]);
 const report=async(days=30)=> (await db.query('select public.admin_statistics_v2($1) r',[days])).rows[0].r;

 await asAccount(db,admin,'owner@ceriga.io');
 const empty=await report();
 assert.deepEqual(empty.orders,[],'No orders gives an empty list, never demo data');
 assert.deepEqual(empty.money.adjustments,[]);assert.deepEqual(empty.money.payouts,[]);
 assert.equal(empty.usage.cur.sessions,0);assert.deepEqual(empty.usage.combos,[]);
 assert.equal(empty.team.open,0);assert.equal(empty.support.chats,0);
 assert.ok(empty.users.some(u=>u.id===admin&&u.role==='team'),'Super admins are counted as the Ceriga team');
 assert.ok(empty.users.some(u=>u.id===factory&&u.role==='manufacturer'));

 await db.exec("reset role;set session_replication_role=replica"); // Fixture rows skip the order workflow triggers.
 const option={id:'sample',kind:'sample',currency:'EUR',priceCents:9875,totalUnits:1,
  currencySnapshot:{shippingCents:4000,feesCents:0,taxCents:0,markupCents:875}};
 const order=(await db.query(`insert into public.orders(user_id,kind,product_name,garment_type,status,status_label,price_options,selected_price_option_id,
   delivery_address,paid_amount_cents,payment_verified_at,created_at,fully_dispatched_at,completion_due_at)
  values($1,'production','Hoodie','Hoodie','shipping','Shipping',$2::jsonb,'sample','{"country":"UK"}'::jsonb,9875,now()-interval '2 days',
   now()-interval '5 days',now()-interval '1 day',now()+interval '3 days') returning id`,[customer,JSON.stringify([option])])).rows[0].id;
 await db.query("insert into public.orders(user_id,kind,product_name,status,status_label,created_at) values($1,'production','Admin draft','admin_draft','Draft',now())",[customer]);
 await db.exec('set session_replication_role=origin');

 await asAccount(db,admin,'owner@ceriga.io');
 const full=await report();
 assert.equal(full.orders.length,1,'Admin drafts are not orders');
 const row=full.orders[0];
 assert.equal(row.id,order);assert.equal(row.garment,'hoodie');assert.equal(row.type,'custom');assert.equal(row.country,'UK');
 assert.equal(row.currency,'EUR');assert.equal(row.price,9875);assert.equal(row.ship,4000);assert.equal(row.markup,875);assert.equal(row.fees,0);
 assert.equal(row.sample,true);assert.equal(row.units,1);assert.equal(row.paid,9875);assert.ok(row.paidAt);
 assert.equal(row.onTime,true,'Dispatched before the due date counts as on time');
 assert.ok(row.leadH>=95&&row.leadH<=97,'Lead time is created → dispatched in hours');

 await assert.rejects(report(0),/Reporting period/);
 await assert.rejects(report(367),/Reporting period/);
 for(const account of [customer,factory]){await asAccount(db,account);await assert.rejects(report(),/Superadmin access required/);}
 await db.exec("reset role;set role anon");await assert.rejects(report(),/permission denied/);
 await db.exec('reset role;set role authenticated');await assert.rejects(db.query("select public.admin_stats_cents('1'::jsonb)"),/permission denied/,'Helpers stay private');
 console.log('PASS superadmin statistics v2: repeatable migration, empty database, order economics and timing, drafts excluded, invalid period, customer/manufacturer/anonymous isolation, private helpers.');
}finally{await db.close();}
