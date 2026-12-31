// The customer accepts a price: Ceriga is told, nothing starts, and a new quote clears the choice. No network, no email.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { testDatabase, asAccount as sign } from './support/testDatabase.mjs';
const db = await testDatabase(), [customer, stranger, factory, boss, order] = Array.from({ length: 5 }, () => randomUUID());
const as = id => sign(db, id, id + '@mail.test'), one = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
const raw = async (sql, args) => { await db.exec("reset role; select set_config('request.jwt.claims','',false); set session_replication_role=replica"); await db.query(sql, args); await db.exec('set session_replication_role=origin'); };
const choose = async (who, option) => { await as(who); return one('select customer_choose_price($1,$2)', [order, option]); };
const seen = async who => { await as(who); return one('select order_price_choice($1)', [order]); };
const notes = async () => { await db.exec('reset role'); return (await db.query("select title,href from portal_notifications where audience='superadmin' and order_id=$1 order by created_at", [order])).rows; };
try {
  for (const id of [customer, stranger, factory, boss]) await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, id + '@mail.test']);
  await db.query("insert into manufacturer_profiles(user_id,factory_name,status,onboarding_complete,monthly_capacity,contact_email) values($1,'Porto Knits','active',true,100,'f@example.org')", [factory]);
  await db.query('insert into superadmin_emails(email) values($1)', [boss + '@mail.test']);
  const prices = [{ id: 'sample', kind: 'sample', label: 'Samples', totalUnits: 1, priceCents: 9000, currency: 'EUR' }, { id: 'bulk', kind: 'bulk', label: 'Bulk 50', totalUnits: 50, priceCents: 90000, currency: 'EUR' }];
  await raw(`insert into orders(id,user_id,kind,product_name,status,status_label,assigned_manufacturer_id,factory_status,priced_at,quote_expires_at,price_options)
    values($1,$2,'production','Hoodie','priced','x',$3,'quoted',now()-interval '1 day',now()+interval '20 days',$4)`, [order, customer, factory, JSON.stringify(prices)]);
  await raw('delete from portal_notifications', []);

  assert.equal(await seen(customer), null);
  for (const id of [stranger, factory]) { await assert.rejects(choose(id, 'bulk'), /denied/); await assert.rejects(seen(id), /denied/); }
  await assert.rejects(choose(customer, 'made-up'), /one of the prices/);
  const picked = await choose(customer, 'bulk'); assert.equal(picked.option, 'bulk'); assert.equal(Number(picked.cents), 90000);
  await choose(customer, 'bulk'); assert.deepEqual(await notes(), [{ title: 'Price accepted', href: '/superadmin/orders/' + order }], 'pressing twice tells Ceriga once');
  assert.equal((await seen(boss)).option, 'bulk');
  await db.exec('reset role');
  assert.deepEqual((await db.query('select status,production_released_at,paid_amount_cents,selected_price_option_id from orders where id=$1', [order])).rows, [{ status: 'priced', production_released_at: null, paid_amount_cents: null, selected_price_option_id: null }], 'nothing starts and nothing is paid');
  assert.equal((await choose(customer, 'sample')).option, 'sample'); assert.equal((await notes()).length, 2);
  await as(customer); await assert.rejects(db.query('select * from order_price_choices'), /permission denied/);
  console.log('PASS only the customer accepts, Ceriga hears once, nothing starts or is marked paid.');

  await raw('update orders set price_options=$2 where id=$1', [order, JSON.stringify(prices.map(price => ({ ...price, issuedAt: 'later' })))]); assert.equal(await seen(boss), null, 'a new quote needs a new answer');
  await raw("update orders set priced_at=now()-interval '40 days',quote_expires_at=now()-interval '1 day' where id=$1", [order]); await assert.rejects(choose(customer, 'bulk'), /expired/);
  await raw("update orders set status='processing',quote_expires_at=now()+interval '9 days' where id=$1", [order]); await assert.rejects(choose(customer, 'bulk'), /not waiting/); assert.equal(await seen(boss), null);
  console.log('PASS a new quote clears the choice; expired and started orders refuse it.');
} finally { await db.close?.(); }
