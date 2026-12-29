import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { testDatabase, asAccount } from './support/testDatabase.mjs';

// Users directory and customer record: filters, status tabs, profile edits, enforced suspension, credits, role and activity (super admins only).
const db = await testDatabase();
const [admin, maya, jamie, nia, noah, factory, outsider] = Array.from({ length: 7 }, randomUUID);
const email = id => ({ [admin]: 'owner@ceriga.io', [maya]: 'maya@northline.example', [jamie]: 'jamie@field.example', [nia]: 'nia@form.example', [noah]: 'noah@stitch.example', [factory]: 'factory@example.invalid' })[id] || id + '@example.invalid';
const value = async (sql, args = []) => (await db.query(sql, args)).rows[0]?.v;
const as = id => asAccount(db, id, email(id));
const asPostgres = () => db.exec('reset role');
try {
  await db.exec(`alter table auth.users add column if not exists last_sign_in_at timestamptz; alter table auth.users add column if not exists banned_until timestamptz;
    create table if not exists auth.sessions(id uuid primary key default gen_random_uuid(),user_id uuid references auth.users(id) on delete cascade,created_at timestamptz default now(),updated_at timestamptz,refreshed_at timestamp,not_after timestamptz,user_agent text,ip inet)`);
  // An existing customer before the migration gets an account row from the backfill.
  await db.query("insert into auth.users(id,email,email_confirmed_at,created_at,last_sign_in_at) values($1,$2,now()-interval '59 days',now()-interval '60 days',now()-interval '2 hours')", [maya, email(maya)]);
  await db.query("insert into public.profiles(id,email,full_name,role,message_credits,created_at) values($1,$2,'Maya Chen','brand',40,now()-interval '60 days') on conflict(id) do update set full_name=excluded.full_name, role='brand', message_credits=40, created_at=excluded.created_at", [maya, email(maya)]);
  const migration = await readFile('supabase/migrations/20261208070000_superadmin_users_directory.sql', 'utf8');
  await db.exec(migration); await db.exec(migration); // repeatable
  const connect = await readFile('supabase/migrations/202612240002_connect_ai_credits.sql', 'utf8'); await db.exec(connect); await db.exec(connect); // the later migration that joins plans and AI credits
  await db.query(`insert into public.ai_credit_accounts(owner_id) values($1) on conflict do nothing`, [maya]);
  await db.query(`insert into public.ai_credit_grants(account_id,source,credits,expires_at) select id,'welcome:test',40,now()+interval '1 year' from public.ai_credit_accounts where owner_id=$1`, [maya]);
  assert.equal(await value('select count(*)::int v from customer_accounts where user_id=$1', [maya]), 1, 'backfilled existing customer');

  const users = [[admin, 'Owner', 'brand', true, 90], [jamie, 'Jamie Walsh', 'brand', true, 20], [nia, 'Nia Reed', 'brand', false, 5], [noah, 'Noah Ellis', 'brand', true, 70], [factory, 'Factory Owner', 'manufacturer', true, 30], [outsider, 'Outsider', 'brand', true, 1]];
  for (const [id, name, role, verified, days] of users) {
    await db.query(`insert into auth.users(id,email,email_confirmed_at,created_at) values($1,$2,${verified ? "now()-interval '1 day'*$3" : 'null'},now()-interval '1 day'*$3)`, [id, email(id), days]);
    await db.query("insert into public.profiles(id,email,full_name,role,created_at) values($1,$2,$3,$4,now()-interval '1 day'*$5) on conflict(id) do update set full_name=excluded.full_name, role=excluded.role, created_at=excluded.created_at", [id, email(id), name, role, days]);
  }
  await as(admin); await assert.rejects(value('select admin_user_record($1) v', [factory]), /Customer account not found/, 'manufacturers are not customer accounts'); await asPostgres();
  assert.equal(await value('select count(*)::int v from customer_accounts where user_id=$1', [jamie]), 1, 'new customers get an account row');
  await db.query("update customer_accounts set brand_name='Northline Studio', country='Ireland' where user_id=$1", [maya]);
  await db.query("update customer_accounts set brand_name='Field Supply', country='United Kingdom' where user_id=$1", [jamie]);
  await db.query("insert into public.orders(id,user_id,kind,product_name,garment_type,status,status_label,created_at,updated_at) values($1,$3,'production','Heavyweight hoodie','hoodie','priced','Quote sent',now()-interval '6 days',now()-interval '6 days'),($2,$3,'production','Hoodie sample','hoodie','completed','Delivered',now()-interval '10 days',now()-interval '10 days')", [randomUUID(), randomUUID(), maya]);

  // Non-admin isolation.
  for (const id of [maya, outsider]) {
    await as(id);
    for (const [sql, args] of [['select admin_users_directory() v', []], ['select admin_user_record($1) v', [jamie]], ['select admin_user_activity($1) v', [jamie]], ["select admin_user_update_profile($1,'x',null,null) v", [jamie]], ["select admin_user_set_access($1,true,'Fraud check') v", [jamie]], ['select admin_user_adjust_credits($1,5) v', [jamie]], ["select admin_user_set_role($1,'worker') v", [jamie]]])
      await assert.rejects(value(sql, args), /Super admin access required/, sql);
    assert.equal((await db.query('select * from account_activity')).rows.length, 0, 'activity is private');
    assert.deepEqual((await db.query('select user_id from customer_accounts')).rows.map(r => r.user_id), [id], 'customers only see their own account row');
    await assert.rejects(db.query("update customer_accounts set suspended_at=null where user_id=$1", [id]).then(r => { if (!r.affectedRows) throw Error('no rows'); }), /no rows|permission/, 'customers cannot clear their own suspension');
  }
  await asPostgres(); await assert.rejects(db.query("select admin_account_log($1,'probe_entry')", [jamie]).then(() => db.exec('set role authenticated')).then(() => db.query("select admin_account_log($1,'probe_entry')", [jamie])), /permission denied/);
  await asPostgres(); await db.query("delete from account_activity where action='probe_entry'");

  await as(admin);
  // Directory: customers only, counts per tab, filters, search and sort.
  let page = await value('select admin_users_directory() v');
  assert.equal(page.total, 6); assert.deepEqual(page.counts, { all: 6, active: 5, unverified: 1, suspended: 0 });
  assert.ok(!page.rows.some(r => r.id === factory), 'manufacturers are excluded');
  assert.deepEqual(page.countries, ['Ireland', 'United Kingdom']); assert.equal(page.pageSize, 25);
  const row = page.rows.find(r => r.id === maya);
  assert.match(row.code, /^U-\d{4,}$/); assert.equal(row.brand, 'Northline Studio'); assert.equal(row.orders, 2); assert.equal(row.status, 'active'); assert.ok(row.last_active);
  assert.equal(page.rows[0].id, outsider, 'newest first by default');
  assert.equal((await value("select admin_users_directory('',  'unverified') v")).rows[0].id, nia);
  assert.deepEqual((await value("select admin_users_directory('northline') v")).rows.map(r => r.id), [maya], 'search by brand');
  assert.deepEqual((await value('select admin_users_directory($1) v', [row.code.toLowerCase()])).rows.map(r => r.id), [maya], 'search by user ID');
  assert.deepEqual((await value("select admin_users_directory('JAMIE@FIELD') v")).rows.map(r => r.id), [jamie], 'search by email, case-insensitive');
  assert.deepEqual((await value("select admin_users_directory('%') v")).rows, [], 'wildcards are literal');
  assert.deepEqual((await value("select admin_users_directory('', 'all', 'Ireland') v")).rows.map(r => r.id), [maya]);
  assert.deepEqual((await value("select admin_users_directory('', 'all', '', 'with_orders') v")).rows.map(r => r.id), [maya]);
  assert.equal((await value("select admin_users_directory('', 'all', '', 'no_orders') v")).total, 5);
  assert.equal((await value("select admin_users_directory('', 'all', '', 'all', 'name') v")).rows[0].name, 'Jamie Walsh');
  assert.equal((await value("select admin_users_directory('', 'all', '', 'all', 'oldest') v")).rows[0].id, admin);
  assert.equal((await value("select admin_users_directory('', 'all', '', 'all', 'last_active') v")).rows[0].id, maya);
  assert.equal((await value("select admin_users_directory('', 'all', '', 'all', 'orders') v")).rows[0].id, maya);
  assert.deepEqual((await value("select admin_users_directory('', 'all', '', 'all', 'newest', 2) v")).rows, [], 'empty later page');
  assert.deepEqual((await value("select admin_users_directory('nobody-matches') v")).counts, { all: 0, active: 0, unverified: 0, suspended: 0 });
  await assert.rejects(value("select admin_users_directory('', 'deleted') v"), /Unsupported filter/);
  await assert.rejects(value("select admin_users_directory($1) v", ['x'.repeat(121)]), /Search is too long/);

  // Record.
  let record = await value('select admin_user_record($1) v', [maya]);
  assert.equal(record.name, 'Maya Chen'); assert.equal(record.email_verified, true); assert.equal(record.country, 'Ireland'); assert.equal(record.credits, 40); assert.equal(record.orders_total, 2);
  assert.deepEqual(record.orders.map(o => o.title), ['Heavyweight hoodie', 'Hoodie sample']); assert.equal(record.is_superadmin, false); assert.equal(record.status, 'active');
  await assert.rejects(value('select admin_user_record($1) v', [factory]), /Customer account not found/);
  await assert.rejects(value('select admin_user_record($1) v', [randomUUID()]), /Customer account not found/);

  // Profile edits: validated and logged with only the changed fields.
  await assert.rejects(value("select admin_user_update_profile($1,'  ','x',null) v", [maya]), /Enter a full name/);
  await assert.rejects(value("select admin_user_update_profile($1,'Maya','x',$2) v", [maya, 'y'.repeat(81)]), /Country is too long/);
  record = await value("select admin_user_update_profile($1,' Maya Chen ','Northline Studios','Ireland') v", [maya]);
  assert.equal(record.brand, 'Northline Studios');
  await value("select admin_user_update_profile($1,'Maya Chen','Northline Studios','Ireland') v", [maya]); // no change, no log
  let logs = (await db.query("select action, details from account_activity where user_id=$1", [maya])).rows;
  assert.deepEqual(logs, [{ action: 'update_profile', details: { brand: { from: 'Northline Studio', to: 'Northline Studios' } } }]);

  // Suspension: reason required, enforced in Auth, sessions removed, self and super admins protected.
  await asPostgres(); await db.query('insert into auth.sessions(user_id) values($1),($1)', [jamie]); await as(admin);
  await assert.rejects(value("select admin_user_set_access($1,true,'') v", [jamie]), /Explain why/);
  await assert.rejects(value("select admin_user_set_access($1,true,'Testing') v", [admin]), /your own account/);
  await assert.rejects(value("select admin_user_set_access($1,false) v", [jamie]), /not suspended/);
  record = await value("select admin_user_set_access($1,true,'Chargeback under review') v", [jamie]);
  assert.equal(record.status, 'suspended'); assert.equal(record.suspension_reason, 'Chargeback under review'); assert.equal(record.suspended_by, 'Owner');
  await asPostgres(); await db.query("delete from account_activity where action='probe_entry'");
  assert.ok(await value('select banned_until is not null and banned_until > now() v from auth.users where id=$1', [jamie]), 'Auth blocks sign-in');
  assert.equal(await value('select count(*)::int v from auth.sessions where user_id=$1', [jamie]), 0, 'signed out everywhere');
  await as(admin);
  await assert.rejects(value("select admin_user_set_access($1,true,'Again') v", [jamie]), /already suspended/);
  assert.deepEqual((await value("select admin_users_directory('', 'suspended') v")).rows.map(r => r.id), [jamie]);
  record = await value("select admin_user_set_access($1,false,'Resolved') v", [jamie]);
  assert.equal(record.status, 'active'); assert.equal(record.suspension_reason, null);
  await asPostgres(); assert.equal(await value('select banned_until v from auth.users where id=$1', [jamie]), null); await as(admin);

  // Credits and role.
  await assert.rejects(value('select admin_user_adjust_credits($1,0) v', [maya]), /non-zero/);
  await assert.rejects(value('select admin_user_adjust_credits($1,-41) v', [maya]), /below zero/);
  assert.equal((await value('select admin_user_adjust_credits($1,-10) v', [maya])).credits, 30);
  await assert.rejects(value("select admin_user_set_role($1,'admin') v", [maya]), /Invalid account role/);
  await assert.rejects(value("select admin_user_set_role($1,'brand') v", [maya]), /Role unchanged/);
  await assert.rejects(value("select admin_user_set_role($1,'worker') v", [admin]), /your own role/);
  assert.equal((await value("select admin_user_set_role($1,'worker') v", [outsider])).role, 'worker');
  assert.equal((await value('select admin_users_directory() v')).total, 5, 'accounts moved off brand leave the customer list');

  // Activity: admin changes plus milestones, newest first.
  const activity = await value('select admin_user_activity($1) v', [maya]);
  const actions = activity.rows.map(r => r.action);
  for (const action of ['adjust_credits', 'update_profile', 'signed_in', 'created_order', 'verified_email', 'joined']) assert.ok(actions.includes(action), action);
  assert.equal(actions[0], 'adjust_credits'); assert.equal(actions.at(-1), 'joined');
  assert.equal(activity.rows.find(r => r.action === 'update_profile').actor, 'Owner'); assert.equal(activity.rows.find(r => r.action === 'update_profile').by_admin, true);
  assert.equal(activity.rows.find(r => r.action === 'created_order').details.title, 'Heavyweight hoodie');
  const suspensionLog = (await value('select admin_user_activity($1) v', [jamie])).rows.filter(r => ['suspend', 'reactivate'].includes(r.action)).map(r => [r.action, r.details.reason]);
  assert.deepEqual(suspensionLog, [['reactivate', 'Resolved'], ['suspend', 'Chargeback under review']]);
  assert.deepEqual((await value('select admin_user_activity($1, 9) v', [maya])).rows, [], 'empty later page');
  await assert.rejects(value('select admin_user_activity($1) v', [factory]), /Customer account not found/);

  // Profile redesign. The fresh schema and the standalone upgrade must agree.
  await asPostgres();
  await db.exec(await readFile('supabase/migrations/202612180001_superadmin_user_insights.sql', 'utf8')); await db.exec(connect);
  const insights = id => value('select admin_user_insights($1,30) v', [id]);
  const adjust = balance => value("select admin_user_adjust_with_reason($1,5,$2,'Support adjustment') v", [maya, balance]);
  await as(outsider);
  await assert.rejects(insights(maya), /Super admin access required/);
  await assert.rejects(adjust(0), /Super admin access required/);
  await asPostgres();
  await db.query("insert into public.projects(user_id, product_id, progress) values($1,'test',20),($1,'test',100)", [maya]);
  await db.query("insert into public.ai_traces(id,owner_id,trace) values ('profile-test',$1,$2)", [maya, {area:'garment',status:'completed',request:['private']}]);
  await db.query("insert into public.builder_sessions(id,user_id,active_seconds) values(gen_random_uuid(),$1,150)", [maya]);
  await db.query("insert into public.order_verified_payments(order_id,provider_event_id,option_id,amount_cents,currency,provider_paid_at) select id,'test-'||id,'sample',1234,'GBP',now() from orders where user_id=$1 and status='completed'", [maya]);
  await as(admin);
  await assert.rejects(insights(factory), /Customer account not found/);
  await assert.rejects(value('select admin_user_insights($1,0) v', [maya]), /Invalid period/);
  assert.deepEqual((await insights(nia)).orders, []);
  await value("select admin_record_action('customer',$1,'support','{\"reason\":\"Support note\"}') v", [maya]);
  const profile = await insights(maya);
  assert.equal(profile.notes[0].reason, 'Support note');
  assert.equal(profile.drafts, 1);
  assert.equal(profile.open, 1);
  assert.equal(profile.delivered, 1);
  assert.equal(profile.seconds, 150);
  assert.equal(profile.daily[0].calls, 1);
  assert.equal(profile.calls[0].request, undefined);
  assert.deepEqual(profile.totals, [{ currency:'GBP', cents:1234, orders:1 }]);
  const balance = (await value('select admin_user_record($1) v', [maya])).credits;
  assert.equal((await adjust(balance)).credits, balance+5);
  await assert.rejects(adjust(balance), /Balance changed/);
  assert.equal((await insights(maya)).credits[0].details.reason, 'Support adjustment');
  assert.equal((await insights(nia)).credits.length, 0);

  // Deleting an account removes its customer row and history.
  await asPostgres(); await db.query('delete from auth.users where id=$1', [nia]);
  assert.equal(await value('select count(*)::int v from customer_accounts where user_id=$1', [nia]), 0);
  console.log('Super admin users directory database tests passed');
} finally { await db.close(); }
