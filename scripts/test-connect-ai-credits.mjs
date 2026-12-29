import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { testDatabase, asAccount } from './support/testDatabase.mjs';

// Plans and AI credits have one source: what a superadmin sees and changes is what the customer's Credits & usage page shows.
const db = await testDatabase();
const [admin, brand, other] = Array.from({ length: 3 }, randomUUID);
const email = id => id === admin ? 'owner@ceriga.io' : id + '@example.invalid';
const as = id => asAccount(db, id, email(id));
const service = () => db.exec('reset role');
const call = async (sql, args = []) => (await db.query(sql, args)).rows[0]?.v;
const refused = (sql, args, pattern) => assert.rejects(db.query(sql, args), pattern);
const customer = async (id, fn) => { await as(id); const v = await call(`select public.${fn}() v`); await as(admin); return v; };
try {
  await db.exec(`alter table auth.users add column if not exists last_sign_in_at timestamptz; create table if not exists auth.sessions(id uuid primary key default gen_random_uuid(),user_id uuid,created_at timestamptz default now())`);
  const migration = await readFile('supabase/migrations/202612240002_connect_ai_credits.sql', 'utf8');
  await db.exec(migration); // repeatable after the full schema
  for (const id of [admin, brand, other]) {
    await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, email(id)]);
    await db.query(`insert into public.profiles(id,email,full_name,role) values($1,$2,$3,'brand') on conflict(id) do nothing`, [id, email(id), 'Name ' + id.slice(0, 4)]);
    await db.query('insert into public.customer_accounts(user_id) values($1) on conflict do nothing', [id]);
  }

  /* The superadmin list is the customer list. */
  await as(admin);
  let admins = await call('select public.admin_plans_overview() v'), mine = await customer(brand, 'billing_plan_overview');
  const plansOf = v => v.products.filter(p => p.kind === 'plan').map(p => [p.name, p.amountCents, p.credits, p.carryMonths]);
  assert.deepEqual(admins.plans.map(p => [p.name, p.priceCents, p.credits, p.carryMonths]), [['Creator', 2200, 350, 0], ['Studio', 5900, 1000, 1], ['Brand', 14900, 2500, 1]]);
  assert.deepEqual(plansOf(mine), admins.plans.map(p => [p.name, p.priceCents, p.credits, p.carryMonths]));
  assert.deepEqual(admins.topups.map(t => [t.credits, t.priceCents, t.currency, t.validMonths]), [[100, 700, 'EUR', 12], [500, 2900, 'EUR', 12], [1500, 7500, 'EUR', 12]]);
  const prices = (await customer(brand, 'ai_billing_overview')).prices;
  assert.deepEqual(admins.costs.map(c => [c.action.slice(8), c.credits]).sort(), prices.map(p => [p.kind, p.credits]).sort());
  assert.ok(prices.length >= 9); assert.equal(admins.paymentsMode, 'none'); assert.equal(admins.charging, false);

  /* Changes reach the customer page. */
  admins = await call('select public.admin_plan_save($1) v', [{ id: 'studio', name: 'Studio', priceCents: 6500, currency: 'EUR', credits: 1100, carryMonths: 2 }]);
  mine = await customer(brand, 'billing_plan_overview');
  assert.deepEqual(plansOf(mine)[1], ['Studio', 6500, 1100, 2]);
  admins = await call('select public.admin_plan_save($1) v', [{ name: 'Agency Plus', priceCents: 29900, currency: 'EUR', credits: 6000, carryMonths: 1 }]);
  assert.equal(admins.plans.at(-1).id, 'agency_plus');
  await refused('select public.admin_plan_save($1)', [{ name: 'studio', priceCents: 6500, credits: 10 }], /already exists/);
  await refused('select public.admin_plan_save($1)', [{ name: 'Tiny', priceCents: 10, credits: 10 }], /Check the plan figures/);
  await refused('select public.admin_plan_save($1)', [{ id: 'topup_100', name: 'Sneaky', priceCents: 100, credits: 10 }], /Plan not found/);
  admins = await call("select public.admin_topup_save(250,1600,'EUR') v");
  assert.deepEqual((await customer(brand, 'billing_plan_overview')).products.filter(p => p.kind === 'topup').map(p => p.credits), [100, 250, 500, 1500], 'packs stay in order of size');
  await call("select public.admin_credit_cost_save('request:real_view',18) v");
  assert.equal((await customer(brand, 'ai_billing_overview')).prices.find(p => p.kind === 'real_view').credits, 18);
  await refused("select public.admin_credit_cost_save('real_view',3)", [], /Unknown AI action/);
  await call("select public.admin_plan_item_delete('topup','topup_250') v");
  assert.equal((await customer(brand, 'billing_plan_overview')).products.some(p => p.code === 'topup_250'), false);
  admins = await call("select public.admin_topup_save(250,1700,'EUR') v"); assert.equal(admins.topups.find(t => t.id === 'topup_250').priceCents, 1700, 'a pack can go back on sale');
  admins = await call('select public.admin_coupon_save($1) v', [{ code: 'STUDIO1', kind: 'free_months', amount: 1, planId: 'studio' }]); assert.equal(admins.coupons[0].plan, 'Studio');

  /* A Stripe plan and top-up show on the profile, in Settings and in Statistics. */
  await service();
  await db.query("select public.billing_begin_event('evt_1','invoice.paid',false)");
  await db.query("select public.billing_upsert_subscription($1,'sub_1','studio','active',now()+interval '20 days',false,false,now())", [brand]);
  await db.query("select public.billing_grant_credits($1,'studio','subscription:in_1',now()+interval '20 days')", [brand]);
  await db.query("select public.billing_grant_credits($1,'topup_100','topup:cs_test_1',null)", [brand]);
  await as(admin);
  const record = () => call('select public.admin_user_record($1) v', [brand]);
  let r = await record(); assert.equal(r.credits, 1200); assert.equal(r.plan.name, 'Studio'); assert.equal(r.plan.test, true);
  assert.equal((await call('select public.admin_user_record($1) v', [other])).plan, null);
  let billing = await call('select public.admin_user_billing($1) v', [brand]);
  const own = await customer(brand, 'ai_billing_overview');
  assert.equal(billing.available, own.available); assert.deepEqual(billing.grants, own.grants); assert.deepEqual(billing.prices, own.prices);
  admins = await call('select public.admin_plans_overview() v'); assert.equal(admins.paymentsMode, 'test'); assert.equal(admins.plans.find(p => p.id === 'studio').subscribers, 1);
  let stats = await call('select public.admin_subscription_statistics(30) v');
  assert.deepEqual([stats.mode, stats.plans.find(p => p.name === 'Studio').subscribers, stats.topups, stats.creditsUsed], ['test', 1, 1, 0]);
  const integrations = await call('select public.admin_integrations_overview() v'); assert.equal(integrations.payments, true); assert.equal(integrations.paymentsMode, 'test');
  // Taking a plan off sale keeps it for the customer who is on it.
  await call("select public.admin_plan_item_delete('plan','studio') v");
  assert.ok((await customer(brand, 'billing_plan_overview')).products.some(p => p.code === 'studio')); assert.equal((await customer(other, 'billing_plan_overview')).products.some(p => p.code === 'studio'), false);

  /* Manual changes move the real balance. */
  const adjust = (delta, balance, reason = 'Support') => call('select public.admin_user_adjust_with_reason($1,$2,$3,$4) v', [brand, delta, balance, reason]);
  assert.equal((await adjust(50, 1200)).credits, 1250);
  assert.equal((await customer(brand, 'ai_billing_overview')).grants[0].kind, 'added');
  await refused('select public.admin_user_adjust_with_reason($1,5,1200,$2)', [brand, 'Stale'], /Balance changed/);
  assert.equal((await adjust(-70, 1250)).credits, 1180); assert.equal((await customer(brand, 'ai_billing_overview')).available, 1180);
  await refused('select public.admin_user_adjust_with_reason($1,-1181,1180,$2)', [brand, 'Too much'], /below zero/);
  // Spent credits are untouched when the rest is removed.
  await service();
  const account = await call('select id v from public.ai_credit_accounts where owner_id=$1', [brand]);
  await db.query('update public.ai_billing_settings set charging_enabled=true'); await db.query('update public.ai_credit_accounts set charging_enabled=true where id=$1', [account]);
  await as(brand); const quote = await call("select public.quote_ai_customer_request('real_view',$1,array['front']) v", [randomUUID()]); assert.equal(quote.credits, 18);
  await call('select public.accept_ai_customer_request($1,18) v', [quote.id]); await service();
  await call("select public.reserve_ai_credits_v2($1,$2,'request:real_view',$3,true,'request') v", [brand, quote.id, quote.id]); await as(admin);
  assert.equal((await record()).credits, 1162);
  assert.equal((await adjust(-1162, 1162)).credits, 0); assert.equal((await customer(brand, 'ai_billing_overview')).reserved, 18);
  assert.equal((await call('select public.admin_user_insights($1,30) v', [brand])).credits.length, 3);

  /* Only superadmins. */
  await as(other);
  for (const sql of ['select public.admin_plans_overview()', `select public.admin_user_billing('${brand}')`, 'select public.admin_subscription_statistics(30)', "select public.admin_plan_save('{}')", "select public.admin_plan_item_delete('plan','brand')", "select public.admin_credit_cost_save('request:real_view',0)"]) await refused(sql, [], /Super admin access required/);
  for (const sql of [`select public.ai_billing_overview_for('${brand}')`, `select public.admin_user_ai_credits('${brand}')`, `select public.admin_user_plan('${brand}')`, `select public.admin_change_ai_credits('${brand}',5)`]) await refused(sql, [], /permission denied/);
  console.log('PASS connected AI credits: one catalogue and price list on both sides, changes reach the customer page, plans, top-ups and balances on profiles, settings, statistics and integrations, manual changes move the real balance, and only superadmins can see or change it.');
} finally { await db.close(); }
