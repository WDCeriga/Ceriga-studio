import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {PGlite} from '../.tmp-workflow-test/node_modules/@electric-sql/pglite/dist/index.js';
const db=new PGlite();
await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema storage;create schema cron;
create table auth.users(id uuid primary key default gen_random_uuid(),email text,email_confirmed_at timestamptz,invited_at timestamptz,encrypted_password text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());create table auth.mfa_factors(id uuid primary key default gen_random_uuid(),user_id uuid references auth.users(id),status text,factor_type text default 'totp');
create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
create function auth.uid() returns uuid language sql stable as $$select nullif(auth.jwt()->>'sub','')::uuid$$;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,owner uuid,metadata jsonb);alter table storage.objects enable row level security;
create function storage.foldername(text) returns text[] language sql immutable as $$select string_to_array($1,'/')$$;
create table cron.job(jobid bigserial primary key,jobname text unique,schedule text,command text);
create function cron.schedule(text,text,text) returns bigint language sql as $$insert into cron.job(jobname,schedule,command)values($1,$2,$3)on conflict(jobname)do update set schedule=excluded.schedule,command=excluded.command returning jobid$$;
grant usage on schema public,auth,storage to authenticated,anon,service_role;grant all on all tables in schema storage to authenticated,service_role;`);
await db.exec(`create schema net;create table net._http_response(id bigint primary key,status_code integer,error_msg text,content text);create function net.http_get(url text,timeout_milliseconds integer)returns bigint language sql as $$select 1::bigint$$;`);
let schema=await fs.readFile('supabase/schema.sql','utf8');schema=schema.replace(/create extension if not exists "pgcrypto";/gi,'').replace(/create extension if not exists pg_cron with schema pg_catalog;/gi,'').replace('create extension if not exists pg_net with schema extensions;','');
await db.exec(schema);
// Repeatable: applying the migration a second time changes nothing.
await db.exec(await fs.readFile('supabase/migrations/202612250001_order_stage_skips.sql','utf8'));
const buyer='11111111-1111-1111-1111-111111111111',factory='22222222-2222-2222-2222-222222222222',other='33333333-3333-3333-3333-333333333333',admin='44444444-4444-4444-4444-444444444444';
const ids=Object.fromEntries(['paid','late','free','compare','confirm','draft','stale'].map((name,i)=>[name,`6666666${i}-6666-4666-8666-666666666666`]));
await db.exec(`insert into auth.users(id,email)values('${buyer}','buyer@example.invalid'),('${factory}','factory@example.invalid'),('${other}','other@example.invalid'),('${admin}','owner@ceriga.io');
insert into public.manufacturer_profiles(user_id,factory_name,onboarding_complete,status)values('${factory}','Test manufacturer',true,'active');`);
const shipping='{"provider":"Factory carrier","method":"Air","currency":"GBP","priceCents":1000,"manufacturingCents":9000,"serviceFeeCents":0,"taxCents":0,"dutiesCents":0,"otherCents":0,"tradeTerms":"DAP"}';
const options=`[{"id":"sample","label":"Sample","totalUnits":6,"priceCents":10000,"currency":"GBP","shipping":${shipping}},{"id":"bulk-1","label":"Bulk 1","totalUnits":100,"priceCents":90000,"currency":"GBP","shipping":${shipping}}]`;
for(const id of Object.values(ids))await db.exec(`insert into public.orders(id,user_id,kind,product_name,garment_type,status,status_label)values('${id}','${buyer}','production','Skip test','T-shirts','submitted','Submitted');`);
const price=async id=>db.exec(`select set_config('app.routing_write','${id}',false);update public.orders set assigned_manufacturer_id='${factory}',factory_status='quoted',status='priced',priced_at=now(),quote_expires_at=now()+interval '1 day',price_options='${options}' where id='${id}';`);
for(const name of ['paid','late','free','compare','stale'])await price(ids[name]);
for(const [name,status] of [['confirm','customer_confirmation'],['draft','admin_draft']])await db.exec(`select set_config('app.routing_write','${ids[name]}',false);update public.orders set status='${status}' where id='${ids[name]}';`);
await db.exec(`select set_config('app.routing_write','',false);`);
const actor=async id=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:id,email:id===admin?'owner@ceriga.io':'account@example.invalid',role:'authenticated'})]);await db.exec('set role authenticated');};
const look=async id=>(await db.query('select public.admin_order_stage_options($1) r',[id])).rows[0].r;
const skip=async(id,step,data={})=>(await db.query('select public.admin_skip_order_stage($1,$2,$3) r',[id,step,JSON.stringify(data)])).rows[0].r;
const row=async id=>{await db.exec('reset role');const r=(await db.query('select * from public.orders where id=$1',[id])).rows[0];await actor(admin);return r;};
const all=async(sql,values=[])=>{await db.exec('reset role');const r=(await db.query(sql,values)).rows;await actor(admin);return r;};
const today=(await db.query('select current_date::text d')).rows[0].d;
const money={option:'sample',cents:10000,currency:'GBP',method:'bank_transfer',reference:'INV-7',paidOn:today};

// Nobody but a superadmin.
for(const id of [buyer,factory,other]){await actor(id);await assert.rejects(look(ids.paid),/Super admin access required/);await assert.rejects(skip(ids.paid,'payment',money),/Super admin access required/);}
await db.exec('reset role;set role anon');await assert.rejects(skip(ids.paid,'payment',money),/permission denied/);
await actor(admin);await assert.rejects(db.query('select public.order_skippable_steps(o) from public.orders o'),/permission denied/);
await assert.rejects(look(other),/Order not found/);

// What each order offers.
let seen=await look(ids.paid);assert.deepEqual(seen.steps,['payment','release']);assert.deepEqual(seen.options.map(x=>[x.id,x.cents,x.currency,x.units]),[['sample',10000,'GBP',6],['bulk-1',90000,'GBP',100]]);
assert.deepEqual((await look(ids.draft)).steps,[]);assert.deepEqual((await look(ids.confirm)).steps,['confirm']);

// Refused input leaves the order alone.
for(const [change,wanted] of [[{cents:9999},/price has changed/],[{currency:'EUR'},/price has changed/],[{method:null},/how the money was paid/],[{method:'crypto'},/how the money was paid/],[{option:'nope'},/which option/],[{option:null},/which option/],[{paidOn:'2999-01-01'},/future/],[{paidOn:'2001-01-01'},/too long ago/],[{paidOn:''},/date the money arrived/],[{reference:'x'.repeat(201)},/Reference is too long/]])await assert.rejects(skip(ids.paid,'payment',{...money,...change}),wanted);
await assert.rejects(skip(ids.paid,'quality',{reason:'Not started'}),/cannot be skipped/);await assert.rejects(skip(ids.paid,'nonsense'),/Choose a step/);await assert.rejects(skip(ids.draft,'confirm',{reason:'Agreed'}),/cannot be skipped/);
await db.exec('reset role');await db.query("update public.manufacturer_profiles set status='paused' where user_id=$1",[factory]);await actor(admin);await assert.rejects(skip(ids.paid,'payment',money),/manufacturer is unavailable/);
await db.exec('reset role');await db.query("update public.manufacturer_profiles set status='active' where user_id=$1",[factory]);await actor(admin);
assert.equal((await row(ids.paid)).status,'priced');assert.equal((await all('select 1 from public.order_verified_payments')).length,0);assert.deepEqual(await all("select action,entity from public.admin_record_activity where entity='order'"),[]);

// Paid straight to Ceriga, on a quote that has since expired: production opens and the money counts as verified.
await db.exec('reset role');await db.query(`select set_config('app.routing_write',$1,false)`,[ids.paid]);await db.query("update public.orders set quote_expires_at=now()-interval '1 day' where id=$1",[ids.paid]);await db.exec(`select set_config('app.routing_write','',false)`);await actor(admin);
assert.equal((await look(ids.paid)).quoteExpired,true);
seen=await skip(ids.paid,'payment',money);assert.deepEqual(seen.steps,['quality']);
let o=await row(ids.paid);assert.equal(o.status,'processing');assert.equal(o.factory_status,'in_production');assert.equal(o.paid_amount_cents,10000);assert.equal(o.paid_currency,'GBP');assert.equal(o.selected_price_option_id,'sample');assert.ok(o.payment_verified_at&&o.production_released_at);assert.equal(o.manufacturer_submitted_at,null);
const [saved]=await all('select * from public.order_verified_payments where order_id=$1',[ids.paid]);assert.equal(saved.method,'bank_transfer');assert.equal(saved.reference,'INV-7');assert.equal(saved.recorded_by,admin);
assert.equal((await all('select public.production_release_authorized(o) ok from public.orders o where id=$1',[ids.paid]))[0].ok,true);
await assert.rejects(skip(ids.paid,'payment',money),/already moved on/,'one payment only');
const card=(await db.query('select public.admin_order_payments($1) r',[ids.paid])).rows[0].r;assert.equal(card.paidCents,10000);assert.equal(card.payments[0].method,'bank_transfer');assert.equal(card.payments[0].reference,'INV-7');
assert.ok((await all("select 1 from public.brand_notifications where user_id=$1 and title='Payment received'",[buyer])).length);assert.ok((await all("select 1 from public.portal_notifications where user_id=$1 and title='Production authorised'",[factory])).length);

// Quality check skipped, then the normal handover and delivery finish the order.
await assert.rejects(skip(ids.paid,'quality',{}),/Give a reason/);await assert.rejects(skip(ids.paid,'quality',{reason:'x'.repeat(501)}),/too long/);
seen=await skip(ids.paid,'quality',{reason:'Checked in person'});assert.deepEqual(seen.steps,[]);assert.equal((await row(ids.paid)).qc_status,'approved');
const [check]=await all('select * from public.qc_inspections where order_id=$1',[ids.paid]);assert.equal(check.quality_skipped,true);assert.equal(check.submitted_at,null);assert.equal(check.reviewed_at,null);assert.equal(check.manufacturer_confirmed,false);assert.equal(check.produced,6);
const [release]=await all('select * from public.qc_shipment_releases where order_id=$1',[ids.paid]);assert.equal(release.quantity,6);
await db.query("select public.qc_action($1,'dispatch',$2)",[ids.paid,JSON.stringify({id:release.id,tracking:'TRACK-1'})]);assert.equal((await row(ids.paid)).status,'shipping');
await db.query("select public.confirm_order_delivery($1,'Customer confirmed')",[ids.paid]);assert.equal((await row(ids.paid)).status,'completed');assert.deepEqual((await look(ids.paid)).steps,[]);

// Started without payment: nothing looks paid, and the money can be recorded afterwards.
await assert.rejects(skip(ids.late,'release',{option:'bulk-1'}),/Give a reason/);
seen=await skip(ids.late,'release',{option:'bulk-1',reason:'Pays on delivery'});assert.deepEqual(seen.steps,['payment','quality']);assert.deepEqual(seen.options.map(x=>x.id),['bulk-1']);
o=await row(ids.late);assert.equal(o.status,'processing');assert.equal(o.paid_amount_cents,null);assert.equal(o.payment_verified_at,null);assert.ok(o.manufacturer_submitted_at&&o.production_released_at);
const releasedAt=String(o.production_released_at);
await assert.rejects(skip(ids.late,'payment',money),/price has changed/,'the option is fixed once production started');
seen=await skip(ids.late,'payment',{...money,option:'bulk-1',cents:90000,method:'cash',reference:''});assert.deepEqual(seen.steps,['quality']);
o=await row(ids.late);assert.equal(o.paid_amount_cents,90000);assert.equal(String(o.production_released_at),releasedAt);assert.equal(o.status,'processing');

// A factory's unfinished report gives way, and a later one can still be started.
await actor(factory);const draft=(await db.query("select public.qc_action($1,'start_report','{}') id",[ids.late])).rows[0].id;await actor(admin);
await skip(ids.late,'quality',{reason:'Repeat order'});const reports=await all('select id,report_version,draft_superseded,quality_skipped from public.qc_inspections where order_id=$1 order by report_version',[ids.late]);assert.equal(reports[0].id,draft);assert.equal(reports[0].draft_superseded,true);assert.equal(reports[1].quality_skipped,true);assert.equal(reports[1].report_version,2);

// Orders priced by comparing manufacturers: the payment rule gives way only to this action.
await all(`insert into public.order_factory_quotes(order_id,factory_id,due_on,status) values($1,$2,current_date,'selected')`,[ids.compare,factory]);
await db.exec('reset role');await db.query(`select set_config('app.routing_write',$1,false)`,[ids.compare]);await assert.rejects(db.query('update public.orders set production_released_at=now() where id=$1',[ids.compare]),/Verified payment is required/);await db.exec(`select set_config('app.routing_write','',false)`);await actor(admin);
await skip(ids.compare,'release',{option:'sample',reason:'Trusted customer'});assert.equal((await row(ids.compare)).status,'processing');

// Confirmation agreed by phone.
seen=await skip(ids.confirm,'confirm',{reason:'Agreed by phone'});assert.equal(seen.status,'submitted');

// The protected fields are closed again after a skip, and each one is in the order's history.
await assert.rejects(all("update public.orders set status='completed' where id=$1",[ids.free]));
const history=(await db.query("select public.admin_record_action('order',$1,'read','{}') r",[ids.late])).rows[0].r.history.map(x=>[x.action,x.reason??null]);
for(const wanted of [['started_without_payment','Pays on delivery'],['payment_received_directly',null],['quality_check_skipped','Repeat order']])assert.ok(history.some(x=>x[0]===wanted[0]&&x[1]===wanted[1]),wanted[0]);
await actor(buyer);assert.equal((await db.query('select 1 from public.order_verified_payments')).rows.length,0);assert.equal((await db.query('select 1 from public.admin_record_activity')).rows.length,0);
console.log('PASS: direct payment, start without payment, quality check and confirmation skips; superadmin only, refused input, expired quote, later payment, comparison orders, dispatch, delivery and history.');
await db.close();
