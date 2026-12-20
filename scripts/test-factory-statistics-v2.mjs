import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {testDatabase,asAccount} from './support/testDatabase.mjs';
const db=await testDatabase(),[admin,buyer,factory,other,staff,unassigned]=Array.from({length:6},randomUUID);
const mail=id=>id===admin?'owner@ceriga.io':id.slice(0,8)+'@example.invalid';
const as=id=>asAccount(db,id,mail(id));
const report=async(days=30,f=null)=>(await db.query('select public.factory_statistics_v2($1,$2) r',[days,f])).rows[0].r;
const ago=days=>new Date(Date.now()-days*864e5).toISOString();
try{
 const migration=await readFile('supabase/migrations/202612200001_factory_statistics_v2.sql','utf8');
 await db.exec(migration);await db.exec(migration);
 for(const id of[admin,buyer,factory,other,staff,unassigned])await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[id,mail(id)]);
 for(const id of[factory,other])await db.query("insert into public.manufacturer_profiles(user_id,factory_name,status,onboarding_complete,monthly_capacity) values($1,'Fixture factory','active',true,1000)",[id]);

 await as(factory);const empty=await report();
 for(const key of['orders','reports','stages','problems','replies','payouts'])assert.deepEqual(empty[key],[],key+' is empty, never demo data');
 assert.equal(empty.factory.capacity,1000);assert.equal(empty.team.length,1);

 await db.exec('reset role;set session_replication_role=replica'); // Fixture rows skip the order workflow triggers.
 const add=async({kind='bulk',released,dispatched=null,lead=10,f=factory,created=released+2,specs={}})=>{
  const option={id:'a',kind,currency:'EUR',priceCents:9000,totalUnits:100,leadTimeDays:lead};
  const id=(await db.query(`insert into public.orders(user_id,kind,product_name,garment_type,status,status_label,price_options,manufacturer_quote,selected_price_option_id,paid_amount_cents,paid_currency,
    payment_verified_at,production_released_at,created_at,fully_dispatched_at,completion_due_at,assigned_manufacturer_id,specifications,order_quantities)
   values($1,'production',$2,'Hoodie',$3,'x',$4::jsonb,$5::jsonb,'a',9000,'EUR',$6,$6,$7,$8::timestamptz,$8::timestamptz+interval '14 days',$9,$10::jsonb,'{}') returning id`,
   [buyer,'Hoodie for '+mail(buyer),dispatched==null?'processing':'shipping',JSON.stringify([option]),JSON.stringify([{...option,manufacturerQuoteCents:6000}]),ago(released),ago(created),dispatched==null?null:ago(dispatched),f,JSON.stringify(specs)])).rows[0].id;
  await db.query("insert into public.order_verified_payments(order_id,provider_event_id,option_id,amount_cents,currency,provider_paid_at) values($1,$3,'a',9000,'EUR',$2)",[id,ago(released),'evt-'+id]);
  return id;};
 const onTime=await add({released:20,dispatched:12}),late=await add({released:25,dispatched:5,specs:{fabricType:'Fleece',decoration:[{printMethod:'DTG'},{printMethod:'DTG'}]}}),active=await add({released:15,lead:30}),foreign=await add({released:20,dispatched:12,f:other});
 await db.query("insert into public.factory_customer_references(manufacturer_id,customer_id) values($1,$2) on conflict do nothing",[factory,buyer]);
 await db.query("insert into public.order_production_updates(order_id,manufacturer_id,submitted_by,version,stage,created_at) values($1,$2,$2,1,'cutting_sewing',$3)",[active,factory,ago(12)]);
 await db.query("insert into public.manufacturer_order_costs(order_id,manufacturer_id,currency,production_cents,fee_cents,complete) values($1,$2,'EUR',4000,500,true),($3,$2,'EUR',1000,0,false)",[onTime,factory,late]);
 const snapshot=(order,version,status,submitted,reviewed,note)=>db.query(`insert into public.qc_inspections(order_id,stage,batch,produced,inspected,result,submitted_at,reviewed_at,review_note,manufacturer_id,workflow_version,report_version,qc_status,order_snapshot,production_summary,manufacturer_confirmed,confirmed_at,photo_ids,has_issues)
  values($1,'final','b',1,1,$2,$3,$4,$5,$6,2,$7,$8,'s','done',true,now(),'["x"]',false)`,[order,status==='approved'?'passed':'failed',ago(submitted),ago(reviewed),note,factory,version,status]);
 await snapshot(late,1,'changes_required',10,9,'Loose stitching');await snapshot(late,2,'approved',7,6,'');
 await db.query("insert into public.order_logistics_events(id,order_id,status,details,created_by,created_at) values(gen_random_uuid(),$1,'exception','{\"note\":\"private\"}',$2,$3)",[late,admin,ago(4)]);
 const thread=(await db.query("insert into public.admin_chat_threads(participant_user_id,participant_type) values($1,'manufacturer') returning id",[factory])).rows[0].id;
 for(const[sender,at]of[['admin',3],['admin',2.5],['participant',2]])await db.query("insert into public.admin_chat_messages(thread_id,sender,sender_user_id,body,created_at) values($1,$2,$3,'hi',$4)",[thread,sender,sender==='admin'?admin:factory,ago(at)]);
 await db.query("insert into public.manufacturer_payout_records(order_id,manufacturer_id,provider,provider_event_id,transfer_reference,amount_cents,currency,status,expected_on,received_at,occurred_at) values($1,$2,'bank','evt1','tr-1',6000,'EUR','pending',current_date,null,$3),($1,$2,'bank','evt2','tr-1',6000,'EUR','received',current_date,$4,$4)",[onTime,factory,ago(5),ago(1)]);
 for(const id of[staff,unassigned])await db.query("insert into public.manufacturer_team_members(manufacturer_id,user_id,role,permissions) values($1,$2,'staff',array['analytics','view_orders'])",[factory,id]);
 await db.query('insert into public.manufacturer_team_order_assignments(manufacturer_id,user_id,order_id) values($1,$2,$3)',[factory,staff,active]);
 await db.exec('set session_replication_role=origin');

 await as(factory);const full=await report(),row=id=>full.orders.find(o=>o.id===id);
 assert.equal(full.orders.length,3,'Only this factory’s orders');assert.ok(!row(foreign));
 assert.ok(row(onTime).dispatchedAt<=row(onTime).dueAt,'Released 20 days ago with a 10-day lead, dispatched after 8 days: on time');
 assert.ok(row(late).dispatchedAt>row(late).dueAt,'Dispatched after 20 days with a 10-day lead: late, whatever the auto-completion date says');
 assert.equal(row(onTime).value,6000,'Earnings use the factory quotation, not the customer price');assert.equal(row(onTime).cost,4500);assert.equal(row(late).cost,null,'Incomplete costs are not used');
 assert.ok(row(onTime).confirmedAt);assert.equal(row(onTime).units,100);assert.match(row(onTime).client,/^C-/);
 assert.ok(!JSON.stringify(full).includes(mail(buyer)),'Customer identity never reaches the factory');assert.ok(!JSON.stringify(full).includes('private'));assert.ok(!JSON.stringify(full).includes('9000'),'Customer price is not exposed');
 assert.equal(row(late).fabric,'Fleece');assert.deepEqual(row(late).decorations,['DTG']);
 assert.deepEqual(row(active).updates.map(u=>u.ok),[true,false],'Two full weeks in production, one with an update');assert.equal(row(active).updatedThisWeek,false);
 assert.ok(row(active).startedAt);assert.equal(row(late).startedAt,null);
 assert.deepEqual(full.reports.map(r=>[r.version,r.status,r.reason,r.fixedD===null?null:Number(r.fixedD)]),[[1,'changes_required','Loose stitching',2],[2,'approved',null,null]]);
 assert.equal(full.problems.length,1);assert.equal(full.problems[0].resolved,false);
 assert.equal(full.replies.length,1,'Consecutive Ceriga messages count once');assert.equal(full.replies[0].min,1440);
 assert.equal(full.payouts.length,1,'The latest event for a transfer wins');assert.equal(full.payouts[0].status,'received');
 assert.equal(full.team.length,3);

 await as(staff);const limited=await report();
 assert.deepEqual(limited.orders.map(o=>o.id),[active],'Staff see only assigned orders');
 assert.equal(limited.financial,false);assert.equal(limited.payouts,null);assert.equal(limited.team,null);
 assert.ok(limited.orders.every(o=>o.value===null&&o.cost===null&&o.currency===null&&o.client===null),'No prices or clients without permission');
 await as(unassigned);assert.deepEqual((await report()).orders,[]);
 await as(other);assert.deepEqual((await report()).orders.map(o=>o.id),[foreign]);await assert.rejects(report(30,factory),/access denied/);
 await as(buyer);await assert.rejects(report(),/access denied/);
 await as(admin);assert.equal((await report(30,factory)).orders.length,3,'Super admins can open any factory');
 const shared=(await db.query('select public.admin_statistics_v2(30) r')).rows[0].r.orders;
 assert.equal(shared.find(o=>o.id===late).onTime,false,'Superadmin on-time uses the promised date too');assert.equal(shared.find(o=>o.id===onTime).onTime,true);assert.equal(shared.find(o=>o.id===active).onTime,null);
 await as(factory);await assert.rejects(report(0),/Reporting period/);await assert.rejects(report(367),/Reporting period/);
 await assert.rejects(db.query("select public.production_promised_at(now(),'{}'::jsonb)"),/permission denied/);
 await db.exec('reset role;set role anon');await assert.rejects(report(),/permission denied/);
 console.log('PASS factory statistics v2: repeatable migration, empty factory, promised-date on-time rule (factory and superadmin), earnings and costs, weekly updates, quality, replies, payouts, staff/factory/customer/anonymous isolation and no customer identity.');
}finally{await db.close();}
