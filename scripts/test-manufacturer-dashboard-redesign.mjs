import {confirmProductionFixture} from './support/productionChecklistFixture.mjs';
process.on('uncaughtException',e=>{console.error(e.message,e.where??'');process.exit(1)});
import assert from'node:assert/strict';import fs from'node:fs/promises';import{randomUUID}from'node:crypto';
import{testDatabase,asAccount,issueTestWorkspaceInvitation}from'./support/testDatabase.mjs';
import{shippingFixture,selectTestShipping,verifyTestPayment}from'./support/shippingFixture.mjs';
const db=await testDatabase();const[admin,buyer,factory,other,staff]=Array.from({length:5},randomUUID);
const actor=id=>asAccount(db,id,id===admin?'owner@ceriga.io':id+'@example.invalid');
const overview=async(due='all',days=30)=>(await db.query("select manufacturer_operations_dashboard($1,'','all','deadline',$2)r",[days,due])).rows[0].r;
const create=async name=>{await actor(buyer);return(await db.query('select create_customer_order($1)o',[{kind:'production',product_name:name,garment_type:'T-shirts',order_quantities:{sample:{id:'sample',kind:'sample',targetTotal:6,bySize:{m:6}},bulkRuns:[]}}])).rows[0].o.id;};
const assign=async id=>{await actor(admin);await db.query('select assign_order_manufacturer($1,$2,current_date+3)',[id,factory]);};
const release=async id=>{await actor(factory);await db.query('select submit_manufacturer_quote($1,$2)',[id,[{id:'sample',kind:'sample',shipping:shippingFixture,unitPriceCents:1000,currency:'EUR',leadTimeDays:7}]]);await actor(admin);await selectTestShipping(db,id);await db.query('select publish_order_quote($1,$2)',[id,[{id:'sample',cents:10000}]]);await verifyTestPayment(db,id,'sample');};
try{
 for(const id of[admin,buyer,factory,other,staff])await db.query('insert into auth.users(id,email,email_confirmed_at)values($1,$2,now())',[id,id===admin?'owner@ceriga.io':id+'@example.invalid']);
 for(const id of[factory,other])await db.query("insert into manufacturer_profiles(user_id,factory_name,status,onboarding_complete,calendar_timezone)values($1,'Fixture factory','active',true,'Asia/Tokyo')",[id]);
 await actor(buyer);await assert.rejects(overview(),/authorised/);
 await actor(other);let data=await overview();assert.deepEqual(data.pipeline,{preparation:0,cutting_sewing:0,finishing:0,quality:0,dispatch:0});assert.equal(data.schedule.length,4);assert.ok(data.schedule.every(d=>d.count===0&&d.orders.length===0));assert.equal(data.metrics.quoteMedianHours,null);
 const quotes=[];
 for(const hours of[1,3,20]){
  const id=await create('Quote timing fixture');quotes.push(id);await assign(id);await db.exec('reset role');
  await db.query("insert into order_routing_events(order_id,manufacturer_id,event_type,actor_id,created_at)values($1,$2,'assigned',$3,now()-make_interval(hours=>$4)-interval '2 hours'),($1,$2,'quoted',$2,now()-interval '2 hours')",[id,factory,admin,hours]);
 }
 await actor(factory);data=await overview();assert.equal(data.metrics.quoteMedianHours,3);assert.equal(data.metrics.quoteHours,8);assert.equal(data.metrics.quoteSamples,3);assert.equal(data.timezone,'Asia/Tokyo');
 const active=await create('Private buyer name production'),undated=await create('Undated fixture');await assign(active);await assign(undated);await release(active);await release(undated);
 await actor(factory);data=await overview();assert.equal(data.pipeline.preparation,2);assert.equal(data.undatedProduction,2);
 await confirmProductionFixture(db,active);await db.query("select update_order_production($1,'preparation')",[active]);
 await confirmProductionFixture(db,active);await db.query("select update_order_production($1,'cutting','Started',$2::date,'',1)",[active,data.schedule[1].date]);
 data=await overview();assert.equal(data.pipeline.cutting_sewing,1);assert.equal(data.pipeline.preparation,1);assert.equal(data.undatedProduction,1);assert.equal(data.schedule[1].count,1);assert.equal(data.schedule[1].orders[0].id,active);assert.equal((await overview(data.schedule[1].date)).floorTotal,1);assert.equal((await overview('unset')).orders[0].id,undated);
 assert.equal((await overview(data.schedule[3].date)).floorTotal,0);await assert.rejects(overview('not-a-date'),/Invalid dashboard date/);await assert.rejects(overview('2026-99-99'),/out of range/);await assert.rejects(overview('all',365),/Invalid dashboard/);
 assert.ok(!JSON.stringify(data).includes(buyer));assert.ok(!JSON.stringify(data).includes(buyer+'@example.invalid'));
 const invite=await issueTestWorkspaceInvitation(db,{email:staff+'@example.invalid',role:'staff'});await actor(staff);await db.query('select accept_factory_invitation($1)',[invite.token]);await actor(factory);await db.query('select factory_team_assign_order($1,$2,true)',[staff,active]);
 await actor(staff);data=await overview();assert.equal(data.metrics,null);assert.equal(data.counts.active,1);assert.equal(data.pipeline.cutting_sewing,1);assert.equal(data.pipeline.preparation,0);assert.equal(data.undatedProduction,0);assert.equal(data.tasks.length,0);assert.ok(data.orders.every(row=>row.id===active));
 await actor(other);data=await overview();assert.equal(data.counts.active,0);assert.ok(data.schedule.every(d=>d.count===0));
 await db.exec('reset role');const migration=await fs.readFile('supabase/migrations/20261124010000_manufacturer_dashboard_redesign.sql','utf8');await db.exec(migration);await db.exec(migration);await actor(factory);assert.equal((await overview()).pipeline.cutting_sewing,1);
 console.log('PASS dashboard pipeline, four-day timezone schedule, exact-date/undated filters, separate median/mean, empty states, factory/staff isolation, analytics permissions, validation and repeatable additive migration.');
}finally{await db.close();}
