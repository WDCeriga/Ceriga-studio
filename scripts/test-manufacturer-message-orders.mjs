import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {testDatabase,asAccount,issueTestWorkspaceInvitation} from './support/testDatabase.mjs';
import {shippingFixture,selectTestShipping,verifyTestPayment} from './support/shippingFixture.mjs';
const db=await testDatabase(),[admin,buyer,factory,other,staff]=Array.from({length:5},randomUUID);
const actor=id=>asAccount(db,id,id===admin?'owner@ceriga.io':id+'@example.invalid');
const lookup=async(search='',page=1)=>(await db.query('select factory_message_order_lookup($1,$2) r',[search,page])).rows[0].r;
const create=async(title)=>{await actor(buyer);return(await db.query('select create_customer_order($1)o',[{kind:'production',product_name:title,garment_type:'T-shirts',contact_name:'Private Buyer',contact_email:'private@example.invalid',order_quantities:{sample:{id:'sample',kind:'sample',bySize:{m:1}},bulkRuns:[]}}])).rows[0].o.id;};
try{
 for(const id of[admin,buyer,factory,other,staff])await db.query('insert into auth.users(id,email,email_confirmed_at)values($1,$2,now())',[id,id===admin?'owner@ceriga.io':id+'@example.invalid']);
 for(const id of[factory,other])await db.query("insert into manufacturer_profiles(user_id,factory_name,status,onboarding_complete,garments)values($1,'Lookup fixture','active',true,array['T-shirts'])",[id]);
 await actor(factory);assert.equal((await lookup()).total,0);await assert.rejects(lookup('x'.repeat(151)),/Invalid/);await assert.rejects(lookup('',0),/Invalid/);
 const order=await create('Private Buyer private@example.invalid');await actor(admin);await db.query('select assign_order_manufacturer($1,$2,current_date+3)',[order,factory]);
 await actor(factory);let r=await lookup();assert.equal(r.total,1);assert.equal(r.rows[0].id,order);assert.equal(r.rows[0].phase,'quotation');assert.deepEqual(Object.keys(r.rows[0]).sort(),['garment','id','phase','title']);assert.doesNotMatch(JSON.stringify(r),/Private Buyer|private@example|contact_email|unitPrice/);
 assert.equal((await lookup('ORD-'+order.slice(0,8))).total,1);assert.equal((await lookup('not-present')).total,0);
 await actor(other);assert.equal((await lookup()).total,0);await actor(buyer);await assert.rejects(lookup(),/access denied/);
 const dual=await create('Comparison garment');await actor(admin);await db.query('select admin_request_factory_comparison($1,$2,$3,current_date+2,current_date+3)',[dual,factory,other]);
 await actor(other);assert.equal((await lookup()).rows[0].id,dual);
 await actor(factory);const invite=await issueTestWorkspaceInvitation(db,{email:staff+'@example.invalid',role:'staff'});await actor(staff);await db.query('select accept_factory_invitation($1)',[invite.token]);await assert.rejects(lookup(),/access denied/);
 await db.exec('reset role');await db.query("update manufacturer_team_members set permissions=array['messages','view_orders','quote']where manufacturer_id=$1 and user_id=$2",[factory,staff]);await actor(staff);assert.equal((await lookup()).total,0);
 await actor(factory);await db.query('select factory_team_assign_order($1,$2,true)',[staff,order]);await db.exec('reset role');await db.query('insert into manufacturer_team_order_assignments(manufacturer_id,user_id,order_id)values($1,$2,$3)',[factory,staff,dual]);await actor(staff);assert.equal((await lookup()).total,2);
 await db.exec('reset role');await db.query("update order_factory_quotes set due_on=current_date-1 where order_id=$1 and factory_id=$2",[dual,factory]);await actor(staff);assert.equal((await lookup()).total,1,'Expired quotation requests are not actionable');
 await actor(factory);await db.query('select submit_manufacturer_quote($1,$2)',[order,[{id:'sample',kind:'sample',shipping:shippingFixture,unitPriceCents:1000,currency:'EUR',leadTimeDays:7}]]);await actor(admin);await selectTestShipping(db,order);await db.query('select publish_order_quote($1,$2)',[order,[{id:'sample',cents:10000}]]);await verifyTestPayment(db,order,'sample');await actor(factory);assert.equal((await lookup('ORD-'+order.slice(0,8))).rows[0].phase,'production');
 for(let i=0;i<21;i++){const id=await create('Paged garment '+i);await actor(admin);await db.query('select assign_order_manufacturer($1,$2,current_date+3)',[id,factory]);}
 await actor(factory);const first=await lookup('Paged'),second=await lookup('Paged',2);assert.equal(first.total,21);assert.equal(first.rows.length,20);assert.equal(second.rows.length,1);assert.ok(!first.rows.some(o=>o.id===second.rows[0].id));assert.equal((await lookup('Paged',3)).rows.length,0);
 await db.exec('reset role');await db.exec(await fs.readFile('supabase/migrations/20261130010000_manufacturer_message_order_lookup.sql','utf8'));await db.exec(await fs.readFile('supabase/migrations/20261130010000_manufacturer_message_order_lookup.sql','utf8'));
 await db.exec("set role anon");await assert.rejects(lookup(),/permission denied/);
 console.log('PASS Messages order lookup: private projection, assigned and comparison requests, factory/customer/staff isolation, explicit staff assignments, expired requests, search, empty/error cases, anonymous denial and repeatable migration.');
}catch(e){console.error(e.message,e.where??'');process.exitCode=1;}finally{await db.close();}
