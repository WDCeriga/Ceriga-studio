// Reorders against a private copy of the database: same factory, last quotation filled in, nothing the customer paid.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { testDatabase, asAccount } from './support/testDatabase.mjs';
const db = await testDatabase();
const [customer, factory, rival] = Array.from({ length: 3 }, () => randomUUID());
const one = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
const root = () => db.exec("reset role; select set_config('request.jwt.claims','',false)");
const input = units => ({ kind: 'production', product_name: 'Hoodie', garment_type: 'hoodie', specifications: { fabricType: 'Fleece' }, order_quantities: { sample: { id: 'sample', kind: 'sample', bySize: {} }, bulkRuns: [{ id: 'bulk-1', kind: 'bulk', targetTotal: units, bySize: { m: units } }] } });
try {
  for (const id of [customer, factory, rival]) await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, id + '@mail.ie']);
  for (const id of [factory, rival]) await db.query("insert into manufacturer_profiles(user_id,factory_name,status,onboarding_complete,monthly_capacity,contact_email) values($1,'Factory','active',true,1000,'f@mail.ie')", [id]);
  await asAccount(db, customer);
  const first = (await one('select create_customer_order($1)', [input(100)])).id;
  const again = async units => { await asAccount(db, customer); const id = (await one('select customer_create_linked_order($1,$2,false)', [input(units), first])).id; await root(); return (await db.query('select id,assigned_manufacturer_id f,due_quote_by is not null due,factory_status s from orders where id=$1', [id])).rows[0]; };
  assert.equal((await again(100)).f, null);
  console.log('PASS repeating an order nobody has made yet is assigned the usual way.');

  await db.exec('alter table orders disable trigger user');
  await db.query(`update orders set status='completed',factory_status='completed',assigned_manufacturer_id=$2,production_released_at=now(),quoted_at=now(),selected_price_option_id='bulk-1',price_options='[{"id":"bulk-1","priceCents":999900}]',
    manufacturer_quote='[{"id":"bulk-1","kind":"bulk","label":"Bulk","totalUnits":100,"unitPriceCents":2500,"manufacturerQuoteCents":250000,"currency":"EUR","leadTimeDays":30,"shipping":{"method":"Standard shipping","priceCents":9000,"currency":"EUR"}}]' where id=$1`, [first, factory]);
  await db.exec('alter table orders enable trigger user');
  const repeat = await again(120);
  assert.deepEqual([repeat.f, repeat.due, repeat.s], [factory, true, 'new']);
  assert.ok((await one("select count(*)::int from portal_notifications where user_id=$1", [factory])) > 0);
  console.log('PASS a repeat goes straight back to the factory that made it, and it is told.');

  await asAccount(db, factory);
  const last = await one('select factory_last_quote($1)', [repeat.id]);
  assert.deepEqual([last.made, last.tiers[0].unitPriceCents, last.tiers[0].leadTimeDays, last.tiers[0].method], ['bulk-1', 2500, 30, 'Standard shipping']);
  assert.doesNotMatch(JSON.stringify(last), /9999|priceCents"/);
  await asAccount(db, rival); await assert.rejects(one('select factory_last_quote($1)', [repeat.id]), /denied/);
  await asAccount(db, customer); await assert.rejects(one('select factory_last_quote($1)', [repeat.id]), /denied/);
  console.log('PASS only that factory sees its own last quotation, never the customer price.');

  await root(); await db.query("update manufacturer_profiles set status='paused' where user_id=$1", [factory]);
  assert.equal((await again(100)).f, null);
  console.log('PASS a paused factory is skipped and the order is kept.');
} finally { await db.close(); }
