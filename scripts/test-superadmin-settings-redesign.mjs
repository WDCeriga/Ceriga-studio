import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { testDatabase, asAccount } from './support/testDatabase.mjs';

// Database side of the redesigned superadmin Settings (migration 202612220001_superadmin_settings_redesign):
// profile, workspace settings, two-person approval, plans, data requests, audit log and isolation.
const db = await testDatabase();
const [admin, second, brand, outsider] = Array.from({ length: 4 }, randomUUID);
const email = id => id === admin ? 'owner@ceriga.io' : id === second ? 'maya.chen@ceriga.io' : id + '@example.invalid';
const as = id => asAccount(db, id, email(id));
const call = async (sql, args = []) => (await db.query(sql, args)).rows[0]?.v;
const refused = async (sql, args, pattern) => { await assert.rejects(db.query(sql, args), pattern); };
try {
  // The schema already has the AI credit tables; these definitions only cover a database without them.
  await db.exec(`alter table auth.users add column if not exists last_sign_in_at timestamptz;
    create table if not exists public.ai_credit_policies(action text primary key,credits integer,daily_limit integer not null default 10,max_cost_usd numeric,chargeable boolean not null default true);
    create table if not exists public.ai_credit_reservations(id uuid primary key default gen_random_uuid(),account_id uuid not null,request_key uuid not null default gen_random_uuid(),action text not null,status text not null,credits integer not null default 0,
      budget_reserved_usd numeric not null default 0,budget_spent_usd numeric,enforced boolean not null default true,expires_at timestamptz not null default now()+interval '1 hour',finished_at timestamptz,created_at timestamptz not null default now(),
      customer_request_id uuid,billing_only boolean not null default false,execution_stage text,provider_attempted boolean not null default false);
    insert into public.ai_credit_policies(action,credits,daily_limit,chargeable) values('tech_pack',5,10,true) on conflict do nothing;`);
  const migration = await readFile('supabase/migrations/202612220001_superadmin_settings_redesign.sql', 'utf8');
  await db.exec(migration); await db.exec(migration); // repeatable
  const connect = await readFile('supabase/migrations/202612240002_connect_ai_credits.sql', 'utf8'); await db.exec(connect); await db.exec(connect); // the later migration that joins plans and AI credits
  for (const id of [admin, second, brand, outsider]) await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, email(id)]);
  await db.query(`insert into public.profiles(id,email,full_name,role,message_credits) values($1,$2,'Sam Eboda','brand',0),($3,$4,'Maya Chen','brand',0),($5,$6,'Northline','brand',100),($7,$8,'Other','brand',0)
    on conflict(id) do update set full_name=excluded.full_name,message_credits=excluded.message_credits`, [admin, email(admin), second, email(second), brand, email(brand), outsider, email(outsider)]);
  await db.query('insert into public.ai_credit_accounts(id,owner_id) values($1,$1) on conflict do nothing', [brand]);
  await db.query(`insert into public.ai_credit_grants(account_id,source,credits,expires_at) values($1,'welcome:test',100,now()+interval '1 year')`, [brand]);
  await db.query(`insert into public.ai_credit_reservations(account_id,request_key,action,status,credits,enforced,budget_spent_usd,provider_attempted,finished_at) values($1,gen_random_uuid(),'tech_pack','settled',5,true,0.04,true,now())`, [brand]);

  /* Profile */
  await as(admin);
  assert.deepEqual((await call(`select public.admin_my_profile() v`)).prefs, { startPage: 'dashboard', density: 'comfortable', dateFormat: 'long' });
  const saved = await call(`select public.admin_my_profile_update($1) v`, [{ phone: '+44 7700 900456', signature: 'Sam · Ceriga', prefs: { density: 'compact' } }]);
  assert.equal(saved.phone, '+44 7700 900456'); assert.equal(saved.signature, 'Sam · Ceriga'); assert.equal(saved.prefs.density, 'compact'); assert.equal(saved.prefs.startPage, 'dashboard');
  await refused(`select public.admin_my_profile_update($1)`, [{ phone: 'call me' }], /phone/i);
  await refused(`select public.admin_my_profile_update($1)`, [{ avatar_path: second + '/avatar.png' }], /photo/i);
  await refused(`select public.admin_my_profile_update($1)`, [{ prefs: { density: 'tiny' } }], /./);

  /* Workspace settings: defaults, validation, audit trail */
  const company = await call(`select public.admin_settings_get(array['company','matching_rules']) v`);
  assert.equal(company.matching_rules.quoteHours, 48); assert.equal(company.company.legalName, '');
  assert.equal((await call(`select public.admin_settings_put('company',$1) v`, [{ legalName: 'Ceriga Ltd', supportEmail: 'help@ceriga.io' }])).company.legalName, 'Ceriga Ltd');
  await refused(`select public.admin_settings_put('company',$1)`, [{ supportEmail: 'nope' }], /email/i);
  await refused(`select public.admin_settings_put('company',$1)`, [{ shoeSize: 9 }], /./);
  await refused(`select public.admin_settings_put('matching_rules',$1)`, [{ ranking: ['rating', 'rating'] }], /./);
  await refused(`select public.admin_settings_put('nonsense',$1)`, [{}], /./);
  assert.equal((await call(`select public.admin_settings_put('audit_retention',$1) v`, [{ years: 0 }])).audit_retention.years, 0);

  /* Two-person approval for large credit changes */
  await call(`select public.admin_settings_put('sensitive_approvals',$1) v`, [{ credits: true, creditsOver: 1000 }]);
  const small = await call(`select public.admin_user_adjust_with_reason($1,50,100,'Goodwill') v`, [brand]);
  assert.equal(small.approvalPending ?? null, null); assert.equal(await call(`select public.admin_user_record($1)->'credits' v`, [brand]), 150);
  const big = await call(`select public.admin_user_adjust_with_reason($1,5000,150,'Launch bonus') v`, [brand]);
  assert.ok(big.approvalPending, 'large change waits for approval');
  assert.equal(await call(`select public.admin_user_record($1)->'credits' v`, [brand]), 150, 'balance unchanged until approved');
  await refused(`select public.admin_user_adjust_with_reason($1,5000,150,'Again')`, [brand], /already/i);
  await refused(`select public.admin_approval_decide($1,true,'')`, [big.approvalPending], /second superadmin/i);
  await as(second);
  const decided = await call(`select public.admin_approval_decide($1,true,'ok') v`, [big.approvalPending]);
  assert.equal(decided.find(r => r.id === big.approvalPending).status, 'done');
  await as(admin);
  assert.equal(await call(`select public.admin_user_record($1)->'credits' v`, [brand]), 5150);

  /* Plans, top-ups, coupons and credit costs */
  let plans = await call(`select public.admin_plans_overview() v`);
  assert.equal(plans.paymentsLive, false); assert.equal(plans.costs.find(c => c.action === 'request:real_view').uses, 0);
  plans = await call(`select public.admin_plan_save($1) v`, [{ name: 'Pro', priceCents: 4900, currency: 'EUR', credits: 2000, carryMonths: 1 }]);
  assert.equal(plans.plans.at(-1).name, 'Pro'); assert.equal(plans.plans.at(-1).carryMonths, 1);
  await refused(`select public.admin_plan_save($1)`, [{ name: 'Pro', priceCents: 100, credits: 1 }], /already exists/);
  plans = await call(`select public.admin_coupon_save($1) v`, [{ code: 'launch20', kind: 'percent', amount: 20, months: 3 }]);
  assert.equal(plans.coupons[0].code, 'LAUNCH20');
  plans = await call(`select public.admin_topup_save(50,400,'EUR') v`); assert.equal(plans.topups[0].credits, 50);
  plans = await call(`select public.admin_credit_cost_save('request:real_view',7) v`); assert.equal(plans.costs.find(c => c.action === 'request:real_view').credits, 7);
  await refused(`select public.admin_credit_cost_save('made_up',1)`, [], /./);
  plans = await call(`select public.admin_plan_item_delete('topup',$1) v`, [plans.topups[0].id]); assert.equal(plans.topups[0].credits, 100);

  /* Data requests */
  await as(brand);
  await call(`select public.request_my_data('export','Please send my data') v`);
  await refused(`select public.request_my_data('export','')`, [], /already/i);
  assert.equal(Number(await call(`select count(*) v from public.privacy_requests`)), 1, 'people see their own requests');
  await as(admin);
  const requests = await call(`select public.admin_privacy_requests() v`);
  assert.equal(requests.length, 1); assert.equal(requests[0].kind, 'export');
  const exported = await call(`select public.admin_privacy_export($1) v`, [requests[0].id]);
  assert.equal(exported.account.email, email(brand));
  assert.equal((await call(`select public.admin_privacy_request_set($1,'done') v`, [requests[0].id]))[0].status, 'done');

  /* Audit log */
  const audit = await call(`select public.admin_audit_v2(null,'settings','',30,1,25) v`);
  assert.ok(audit.total >= 3); assert.ok(audit.rows.every(r => r.kind === 'settings'));
  assert.ok(audit.people.some(p => p.id === admin));
  assert.equal((await call(`select public.admin_audit_v2(null,'all','no such thing',30,1,25) v`)).total, 0);
  const integrations = await call(`select public.admin_integrations_overview() v`);
  assert.equal(integrations.ai, true); assert.equal(integrations.slack, false);

  /* Isolation: ordinary accounts and anonymous visitors are refused, and see no rows. */
  await as(outsider);
  for (const sql of [`select public.admin_settings_get(array['company'])`, `select public.admin_plans_overview()`, `select public.admin_approvals()`, `select public.admin_privacy_requests()`, `select public.admin_audit_v2(null,'all','',30,1,25)`, `select public.admin_my_profile()`])
    await refused(sql, [], /Super admin access required|permission denied/i);
  for (const table of ['subscription_plans', 'subscription_coupons', 'admin_approval_requests', 'privacy_requests'])
    assert.equal(Number(await call(`select count(*) v from public.${table}`)), 0, table + ' hidden from ordinary accounts');
  await refused(`select public.admin_needs_approval('adjust_credits',5000)`, [], /permission denied/i);
  await db.exec('reset role'); await db.query("select set_config('request.jwt.claims','',false)"); await db.exec('set role anon');
  await refused(`select public.request_my_data('export','')`, [], /permission denied|sign in/i);
  console.log('PASS superadmin settings redesign database: profile and preferences, validated workspace settings, two-person credit approval, plans/coupons/top-ups/credit costs, data requests and export, audit log filters, integrations, repeatable migration and isolation for ordinary and anonymous accounts.');
} finally { await db.close(); }
