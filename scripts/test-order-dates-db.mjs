// Delivery dates against a private copy of the database: what the factory changes is what the customer is told.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { testDatabase, asAccount } from './support/testDatabase.mjs';
const db = await testDatabase();
const [customer, stranger, factory] = Array.from({ length: 3 }, () => randomUUID());
const one = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
const root = () => db.exec("reset role; select set_config('request.jwt.claims','',false)");
const day = (iso, n) => new Date(Date.parse(iso + 'T00:00Z') + n * 864e5).toISOString().slice(0, 10);
try {
  for (const id of [customer, stranger, factory]) await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, id + '@mail.test']);
  await db.query("insert into manufacturer_profiles(user_id,factory_name,status,onboarding_complete,monthly_capacity,contact_email) values($1,'Porto Knits','active',true,100,'f@example.org')", [factory]);
  await asAccount(db, customer);
  const order = (await one('select create_customer_order($1)', [{ kind: 'production', product_name: 'Hoodie', garment_type: 'hoodie', order_quantities: { sample: { id: 'sample', kind: 'sample', targetTotal: 1, bySize: { m: 1 } }, bulkRuns: [] } }])).id;
  const dates = async (who = customer) => { await asAccount(db, who); return one('select customer_order_dates($1)', [order]); };
  assert.equal(await dates(), null);
  await db.exec('reset role; alter table orders disable trigger user');
  await db.query(`update orders set status='processing',factory_status='in_production',assigned_manufacturer_id=$2,production_released_at=now(),offer_issued_at=now(),selected_price_option_id='s',price_options='[{"id":"s","shipping":{"transitDays":7}}]' where id=$1`, [order, factory]);
  await db.exec('alter table orders enable trigger user');
  await asAccount(db, factory);
  const plan = async () => { await root(); return (await db.query('select t.revision,coalesce((select max(version) from order_production_updates where order_id=t.order_id),0) version from order_production_timelines t where order_id=$1', [order])).rows[0]; };
  const act = async (action, data = {}) => { const p = await plan(); await asAccount(db, factory); return one('select production_action($1,$2,$3::jsonb,$4,$5,$6)', [order, action, JSON.stringify(data), p.revision, p.version, randomUUID()]); };
  const told = async () => { await root(); const rows = (await db.query('select title,body from brand_notifications order by created_at')).rows; await db.exec('delete from brand_notifications'); return rows; };
  await root(); await db.query('select production_ensure_plan($1)', [order]); await db.query('select production_refresh($1,$2)', [order, factory]); await told();

  const start = await dates();
  assert.deepEqual([start.stage, start.readyOn, start.arrivesOn, start.changes.length], ['preparation', start.firstOn, day(start.readyOn, 7), 0]);
  await assert.rejects(dates(stranger), /denied/); await assert.rejects(dates(factory), /denied/);
  await assert.rejects(db.query('select * from order_date_updates'), /permission/);
  console.log('PASS the customer sees the date, the arrival and the stage; nobody else does.');

  await act('delay', { days: 7, reason: 'Fabric arrived late.' });
  const late = await dates();
  const later = (Date.parse(late.readyOn) - Date.parse(start.readyOn)) / 864e5; assert.ok(later > 0); assert.equal(late.firstOn, start.firstOn);
  assert.deepEqual(late.changes.map(c => [c.before, c.after, c.reason]), [[start.readyOn, late.readyOn, 'Fabric arrived late.']]);
  let sent = await told();
  assert.deepEqual(sent.map(n => n.title), ['New date for your order']); assert.ok(sent[0].body.endsWith(`${later} days later than planned. Reason: Fabric arrived late.`), sent[0].body);
  await act('delay', { days: 7, reason: 'Call Porto Knits on +351 912 345 678' });
  assert.equal((await dates()).changes[0].reason, ''); assert.doesNotMatch((await told())[0].body, /Porto|912/);
  await act('comment', { comment: 'Machine 4 is noisy' }); assert.deepEqual(await told(), []);
  console.log('PASS a delay gives the new date and the reason, without contact details or factory notes.');

  await act('block', { reason: 'Waiting for zips' });
  const held = await dates(); assert.deepEqual([held.onHold, held.readyOn, held.holdReason], [true, null, 'Waiting for zips']);
  assert.deepEqual((await told()).map(n => n.title), ['Your order is on hold']);
  await act('resume'); assert.equal((await dates()).onHold, false); assert.equal((await told()).length, 1);
  console.log('PASS a hold and its end are both passed on.');

  // The factory calendar used to tell nobody.
  const finish = day(new Date().toISOString().slice(0, 10), 60);
  await asAccount(db, factory);
  await db.query('select factory_schedule_finish($1,$2::date,$3,null)', [order, finish, 'Printer repaired']);
  assert.equal((await dates()).readyOn, finish); sent = await told(); assert.equal(sent.length, 1); assert.match(sent[0].body, /Printer repaired/);
  await act('estimate', { completion: day(finish, 4) + 'T12:00:00Z', reason: 'Extra wash' });
  assert.equal((await dates()).readyOn, day(finish, 4)); assert.equal((await told()).length, 1);
  console.log('PASS the last date the factory set wins, from the calendar or the order.');

  // The factory's own checklist has its own test.
  await root(); await db.exec('create or replace function production_checklist_ready(p_order uuid,p_stage text) returns boolean language sql as $$select true$$');
  await act('advance'); assert.equal((await dates()).stage, 'cutting_sewing');
  sent = await told(); assert.equal(sent.length, 1); assert.doesNotMatch(sent[0].body, /_/);
  await act('advance'); await root(); const event = await one("select id from production_timeline_events where order_id=$1 and kind='manual' order by created_at desc limit 1", [order]);
  const before = (await dates()).changes.length; await act('undo', { event }); assert.ok((await dates()).changes.length >= before - 1 && before - 1 >= 4); assert.deepEqual(await told(), []); assert.equal((await dates()).stage, 'cutting_sewing');
  console.log('PASS a finished stage is one plain message, and an undo leaves none.');

  // The promise the factory quoted is the due date for everybody, not the estimate from default stage lengths.
  await root();
  const second = await (async () => { await asAccount(db, customer); return (await one('select create_customer_order($1)', [{ kind: 'production', product_name: 'Sample hoodie', garment_type: 'hoodie', order_quantities: { sample: { id: 'sample', kind: 'sample', targetTotal: 1, bySize: { m: 1 } }, bulkRuns: [] } }])).id; })();
  await db.exec('reset role; alter table orders disable trigger user');
  await db.query(`update orders set status='processing',factory_status='in_production',assigned_manufacturer_id=$2,production_released_at=now(),offer_issued_at=now(),selected_price_option_id='s',price_options='[{"id":"s","leadTimeDays":14}]' where id=$1`, [second, factory]);
  await db.exec('alter table orders enable trigger user');
  await db.query('insert into factory_customer_references(manufacturer_id,customer_id) values($1,$2) on conflict do nothing', [factory, customer]);
  await db.query('insert into order_product_history(order_id) values($1) on conflict do nothing', [second]);
  await root(); await db.query('select production_ensure_plan($1)', [second]); await db.query('select production_refresh($1,$2)', [second, factory]);
  const promise = await one("select (production_released_at at time zone 'UTC')::date::text from orders where id=$1", [second]).then(from => day(from, 14));
  const seen = async () => { await asAccount(db, customer); return one('select customer_order_dates($1)', [second]); };
  const first = await seen(); assert.deepEqual([first.readyOn, first.firstOn, first.changes.length], [promise, promise, 0]);
  await asAccount(db, factory);
  assert.equal((await one('select factory_orders_board()')).orders.find(row => row.id === second).due, promise);
  assert.equal((await one('select factory_schedule()')).orders.find(row => row.id === second).dueOn, promise);
  await root(); const row = (await db.query('select t.revision,coalesce((select max(version) from order_production_updates where order_id=t.order_id),0) version from order_production_timelines t where order_id=$1', [second])).rows[0];
  await asAccount(db, factory);
  await one('select production_action($1,$2,$3::jsonb,$4,$5,$6)', [second, 'delay', JSON.stringify({ days: 7, reason: 'Late fabric' }), row.revision, row.version, randomUUID()]);
  const slipped = await seen(); assert.equal(slipped.firstOn, promise); assert.ok(slipped.readyOn > promise);
  await asAccount(db, factory); assert.equal((await one('select factory_orders_board()')).orders.find(item => item.id === second).due, promise);
  console.log('PASS the promised day is the due date everywhere, and a delay moves only what the customer is told.');
} finally { await db.close(); }
