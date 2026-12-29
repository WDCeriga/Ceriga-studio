// What Ceriga owes a factory, against a private copy of the database.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { testDatabase, asAccount } from './support/testDatabase.mjs';
const db = await testDatabase();
const [admin, customer, factory, rival] = Array.from({ length: 4 }, () => randomUUID());
const one = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
const root = () => db.exec("reset role; select set_config('request.jwt.claims','',false)");
try {
  for (const id of [admin, customer, factory, rival]) await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, id + '@mail.ie']);
  await db.query('insert into superadmin_emails(email) values($1)', [admin + '@mail.ie']);
  for (const id of [factory, rival]) await db.query("insert into manufacturer_profiles(user_id,factory_name,status,onboarding_complete,monthly_capacity,contact_email) values($1,'Factory','active',true,1000,'f@mail.ie')", [id]);
  await asAccount(db, customer);
  const order = (await one('select create_customer_order($1)', [{ kind: 'production', product_name: 'Hoodie', garment_type: 'hoodie', order_quantities: { sample: { id: 'sample', kind: 'sample', bySize: {} }, bulkRuns: [{ id: 'b', kind: 'bulk', targetTotal: 10, bySize: { m: 10 } }] } }])).id;
  await root(); await db.exec('alter table orders disable trigger user');
  await db.query(`update orders set status='processing',factory_status='in_production',assigned_manufacturer_id=$2,production_released_at=now(),selected_price_option_id='b',price_options='[{"id":"b","priceCents":999900,"totalUnits":10}]',
    manufacturer_quote='[{"id":"b","totalUnits":10,"manufacturerQuoteCents":250000,"currency":"EUR","shipping":{"priceCents":9000,"currency":"EUR"}}]' where id=$1`, [order, factory]);
  await db.exec('alter table orders enable trigger user');
  const save = (id, status, cents, on, note = null) => one('select admin_save_factory_payment($1,$2,$3,$4,$5,$6,$7)', [order, id, status, cents, cents ? 'EUR' : null, on, note]);
  const today = new Date().toISOString().slice(0, 10);
  await asAccount(db, admin, admin + '@mail.ie');
  let s = await save(null, 'pending', 125000, '2030-01-01', 'Deposit');
  assert.deepEqual([s.productionCents, s.shippingCents, s.payments.length, s.payments[0].status], [250000, 9000, 1, 'pending']);
  s = await save(s.payments[0].id, 'received', null, today);
  assert.deepEqual([s.payments.length, s.payments[0].status, s.payments[0].cents, s.payments[0].paidOn, s.payments[0].note], [1, 'received', 125000, today, 'Deposit']);
  await assert.rejects(save(null, 'received', 100, '2030-01-01'), /future/); await assert.rejects(save(null, 'pending', 0, today), /above zero/);
  console.log('PASS a planned payment becomes paid, with the agreed price and shipping beside it.');
  await asAccount(db, factory);
  const seen = await one('select factory_order_payments($1)', [order]);
  assert.equal(seen.payments[0].cents, 125000); assert.doesNotMatch(JSON.stringify(seen), /9999/);
  assert.equal(await one("select count(*)::int from portal_notifications where user_id=$1 and title='Payment sent'", [factory]), 1);
  await assert.rejects(save(null, 'received', 100, today));
  await asAccount(db, rival); await assert.rejects(one('select factory_order_payments($1)', [order]), /denied/);
  await asAccount(db, customer); await assert.rejects(one('select factory_order_payments($1)', [order]), /denied/); await assert.rejects(one('select admin_factory_payments($1)', [order]));
  console.log('PASS the factory sees its own payments and is told; nobody else can, and it cannot record one.');
  await asAccount(db, admin, admin + '@mail.ie'); s = await save(s.payments[0].id, 'cancelled', null, null); assert.equal(s.payments.length, 0);
  await assert.rejects(save(seen.payments[0].id, 'received', null, today), /not found/);
  console.log('PASS a mistake can be taken back.');
} finally { await db.close(); }
