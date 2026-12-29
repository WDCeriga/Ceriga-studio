// What the first live order showed: its picture and name, sample timings and old notices, against a private copy of the database.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { testDatabase, asAccount } from './support/testDatabase.mjs';
const db = await testDatabase();
const [customer, factory, rival] = Array.from({ length: 3 }, () => randomUUID());
const one = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
const root = () => db.exec("reset role; select set_config('request.jwt.claims','',false)");
const edit = async (sql, args) => { await root(); await db.exec('alter table orders disable trigger user'); await db.query(sql, args); await db.exec('alter table orders enable trigger user'); };
try {
  for (const id of [customer, factory, rival]) await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, id + '@mail.test']);
  for (const id of [factory, rival]) await db.query("insert into manufacturer_profiles(user_id,factory_name,status,onboarding_complete,monthly_capacity,typical_lead_days,contact_email) values($1,'Factory','active',true,100,21,'f@example.org')", [id]);
  const make = async (name, option) => {
    await asAccount(db, customer);
    const id = (await one('select create_customer_order($1)', [{ kind: 'production', product_name: name, garment_type: 'hoodie', order_quantities: { sample: { id: 'sample', kind: 'sample', targetTotal: 1, bySize: { m: 1 } }, bulkRuns: [] } }])).id;
    await edit("update orders set status='processing',factory_status='in_production',assigned_manufacturer_id=$2,production_released_at=now(),offer_issued_at=now(),selected_price_option_id='s',price_options=jsonb_build_array($3::jsonb||'{\"id\":\"s\"}') where id=$1", [id, factory, JSON.stringify(option)]);
    await db.query('select production_ensure_plan($1)', [id]); await db.query('select production_refresh($1,$2)', [id, factory]);
    return id;
  };
  const file = async (order, name) => {
    const path = customer + '/' + order + '/' + name;
    await edit("update orders set quote_request=coalesce(quote_request,'{}')||jsonb_build_object('storagePaths',coalesce(quote_request->'storagePaths','[]')||to_jsonb($2::text)) where id=$1", [order, path]);
    await db.query("insert into factory_order_documents(order_id,manufacturer_id,storage_path,purpose) values($1,$2,$3,'production')", [order, factory, path]);
    return one('select id from factory_order_documents where storage_path=$1', [path]);
  };
  const lengths = order => one("select jsonb_agg((s->>'duration')::int) from order_production_timelines,jsonb_array_elements(config->'stages') s where order_id=$1", [order]);

  const sample = await make('Untitled garment', { kind: 'sample', leadTimeDays: 14 }), bulk = await make('Stone hoodie', { kind: 'bulk', leadTimeDays: 14 }), roomy = await make('Untitled Stone hoodie', { kind: 'sample', leadTimeDays: 90 });
  const usual = await lengths(bulk), fitted = await lengths(sample);
  assert.deepEqual(await lengths(roomy), usual);
  assert.ok(fitted.every((days, i) => days >= 1 && days <= usual[i])); assert.ok(fitted.reduce((a, b) => a + b) <= 8);
  assert.ok(await one('select (expected_completion at time zone \'UTC\')::date<=order_promised_on(o) from order_production_timelines t join orders o on o.id=t.order_id where o.id=$1', [sample]));
  console.log('PASS a sample is planned inside the days quoted for it; bulk runs and roomy samples keep the usual lengths.');

  const print = await file(sample, 'studioArtwork-1ef9d86385922e2435e2f5f3.png'), pdf = await file(sample, 'submitted-tech-pack.pdf');
  const front = await file(bulk, 'submitted-mockup-front.png'); await file(bulk, 'artwork-1.png');
  await asAccount(db, factory);
  const floor = await one('select factory_floor()');
  assert.deepEqual([floor.covers, floor.art], [{ [bulk]: front }, { [sample]: print }]);
  assert.equal(await one('select factory_authorize_order_cover($1,$2)', [sample, print]), factory);
  await assert.rejects(one('select factory_authorize_order_cover($1,$2)', [sample, pdf]), /denied/);
  await asAccount(db, rival); await assert.rejects(one('select factory_authorize_order_cover($1,$2)', [sample, print]));
  await root();
  const name = title => one("select factory_safe_order_title($1,'hoodie',$2,null,null)", [title, customer]);
  assert.deepEqual([await name('Untitled garment'), await name('Untitled Stone hoodie'), await name('Stone')], ['Hoodie', 'Untitled Stone hoodie', 'Stone']);
  console.log('PASS an order without a garment picture shows its artwork, to its own factory only, and an unnamed one is called by its garment.');

  await db.query("delete from portal_notifications");
  const notice = (title, category, order, ago) => db.query("insert into portal_notifications(audience,user_id,category,title,body,href,order_id,created_at) values('manufacturer',$1,$2,$3,'Hoodie','/manufacturer/orders',$4,now()-$5::interval)", [factory, category, title, order, ago]);
  await notice('Quotation reminder', 'order', sample, '9 days'); await notice('Quotation approved', 'pricing', sample, '8 days'); await notice('New message', 'message', sample, '7 days');
  await notice('Quotation approved', 'pricing', bulk, '6 days'); await notice('Production authorised', 'order', sample, '1 day');
  assert.deepEqual((await db.query('select title from portal_notifications where not read order by created_at')).rows.map(row => row.title), ['New message', 'Quotation approved', 'Production authorised']);
  await asAccount(db, factory);
  const inbox = await one('select factory_notifications_inbox()');
  assert.deepEqual(inbox.rows.filter(row => row.orderId === sample && row.task).map(row => row.title), ['Production authorised']);
  assert.equal(inbox.rows.length, 5); assert.equal(await one('select factory_alert_badge()'), 3);
  console.log('PASS only the newest notice about an order asks for action; older ones are read and still in the list.');
} finally { await db.close(); }
