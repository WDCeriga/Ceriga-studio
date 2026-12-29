// The private phone link: what it shows, what it can send and when it stops, against a private copy of the database.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { testDatabase, asAccount } from './support/testDatabase.mjs';
const db = await testDatabase();
const [customer, factory, worker, rival] = Array.from({ length: 4 }, () => randomUUID());
const one = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
const root = () => db.exec("reset role; select set_config('request.jwt.claims','',false),set_config('request.headers','',false),set_config('app.team_actor','',false)");
const edit = async (sql, args) => { await root(); await db.exec('alter table orders disable trigger user'); await db.query(sql, args); await db.exec('alter table orders enable trigger user'); };
const day = (iso, n) => new Date(Date.parse(iso + 'T00:00Z') + n * 864e5).toISOString().slice(0, 10);
/** As the order-update service, which is the only one that may use a link. */
const service = async (sql, args) => { await root(); await db.exec('set role service_role'); try { return await one(sql, args); } finally { await root(); } };
const open = token => service('select order_update_open($1)', [token]);
const report = (token, version, date = null, reason = '') => service('select order_update_report($1,$2,$3,$4)', [token, version, date, reason]);
try {
  for (const id of [customer, factory, worker, rival]) await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, id + '@mail.test']);
  for (const id of [factory, rival]) await db.query("insert into manufacturer_profiles(user_id,factory_name,status,onboarding_complete,monthly_capacity,contact_email) values($1,'Porto Knits','active',true,100,'f@example.org')", [id]);
  await db.query("insert into manufacturer_team_members(manufacturer_id,user_id,role) values($1,$2,'staff')", [factory, worker]);
  // A second sign-in step on the account must not break a link the account handed out.
  await db.query("insert into auth.mfa_factors(user_id,status) values($1,'verified')", [factory]);
  const make = async () => { await asAccount(db, customer); return (await one('select create_customer_order($1)', [{ kind: 'production', product_name: 'Stone hoodie', garment_type: 'hoodie', order_quantities: { sample: { id: 'sample', kind: 'sample', targetTotal: 1, bySize: { m: 1 } }, bulkRuns: [] } }])).id; };
  const order = await make(), other = await make();
  const asFactory = async () => { await asAccount(db, factory); await db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({ sub: factory, role: 'authenticated', aal: 'aal2' })]); };
  await edit("update orders set assigned_manufacturer_id=$2 where id=$1", [order, factory]);
  await asFactory(); await assert.rejects(one('select order_update_link_create($1)', [order]), /once production has started/);
  for (const id of [order, other]) {
    await edit(`update orders set status='processing',factory_status='in_production',assigned_manufacturer_id=$2,production_released_at=now(),offer_issued_at=now(),selected_price_option_id='s',price_options='[{"id":"s","kind":"sample","leadTimeDays":14,"totalUnits":1,"priceCents":18100}]' where id=$1`, [id, factory]);
    await db.query('select production_ensure_plan($1)', [id]); await db.query('select production_refresh($1,$2)', [id, factory]);
  }

  for (const id of [customer, rival, worker]) { await asAccount(db, id); await assert.rejects(one('select order_update_link_create($1)', [order]), /denied/); await assert.rejects(one('select order_update_link_status($1)', [order]), /denied/); }
  await asFactory(); const token = await one('select order_update_link_create($1)', [order]);
  assert.match(token, /^[0-9a-f]{64}$/);
  await assert.rejects(one('select order_update_open($1)', [token]), /permission/); await assert.rejects(db.query('select * from order_update_links'), /permission/);
  await root(); assert.equal(await one('select count(*)::int from order_update_links where token_hash=$1', [token]), 0);
  await db.exec('set role anon'); await assert.rejects(one('select order_update_open($1)', [token]), /permission/); await assert.rejects(one('select order_update_link_create($1)', [order]), /permission/);
  console.log('PASS only the factory of the order hands out a link; nobody else can make, read or use one directly.');

  const first = await open(token);
  assert.equal(first.title, 'Stone hoodie'); assert.equal(first.version, 0); assert.equal(first.canReport, true); assert.equal(first.expected, first.due); assert.equal(first.units, 1);
  assert.ok(!JSON.stringify(first).includes(customer) && !/price|cents|mail|contact|181/i.test(JSON.stringify(first)));
  for (const wrong of ['', 'x', token.slice(1), '0'.repeat(64)]) await assert.rejects(open(wrong), /closed/);
  console.log('PASS the link shows its order without the client, prices or contact details.');

  const good = await report(token, 0);
  assert.deepEqual([good.version, good.sentKind, good.expected, good.due], [1, 'onTrack', first.due, first.due]);
  await assert.rejects(report(token, 0), /changed/);
  assert.equal(await one("select submitted_by from order_production_updates where order_id=$1", [order]), factory);
  await root(); await db.exec('delete from brand_notifications');
  await assert.rejects(report(token, 1, first.due, 'Fabric is late'), /date/); await assert.rejects(report(token, 1, day(first.due, 900), 'Fabric is late'), /date/);
  await assert.rejects(report(token, 1, day(first.due, 5), 'x'), /words/); await assert.rejects(report(token, 1, day(first.due, 5), 'Call me on +351 912 345 678'), /words/); await assert.rejects(report(token, 1, day(first.due, 5), 'Porto Knits is closed'), /words/);
  const late = await report(token, 1, day(first.due, 5), 'Fabric is late');
  assert.deepEqual([late.version, late.sentKind, late.expected, late.due], [2, 'delayed', day(first.due, 5), first.due]);
  await root(); const told = (await db.query('select title,body from brand_notifications')).rows;
  assert.equal(told.length, 1); assert.match(told[0].body, /5 days later than planned. Reason: Fabric is late/);
  await asFactory(); assert.deepEqual((({ active, sentKind, ready }) => ({ active, sentKind, ready }))(await one('select order_update_link_status($1)', [order])), { active: 1, sentKind: 'delayed', ready: true });
  console.log('PASS on track and delayed are saved as the factory; a delay tells the customer once, with the new date and reason.');

  const folder = await service('select order_update_photo_folder($1)', [token]); assert.equal(folder, factory + '/' + order);
  const photo = folder + '/' + randomUUID() + '.jpg', foreign = factory + '/' + other + '/' + randomUUID() + '.jpg';
  await root(); for (const path of [photo, foreign]) await db.query("insert into storage.objects(bucket_id,name) values('progress-photos',$1)", [path]);
  await assert.rejects(service('select order_update_photos($1,$2)', [token, [foreign]]), /Invalid photo/); await assert.rejects(service('select order_update_photos($1,$2)', [token, []]), /photo/);
  assert.deepEqual((await service('select order_update_photos($1,$2)', [token, [photo]])).photos, [photo]);
  await asAccount(db, customer); assert.deepEqual((await one('select order_progress_photo_list($1)', [order])).map(item => item.path), [photo]);
  console.log('PASS photos reach the customer, and only for the order of the link.');

  await root(); await db.exec('update order_update_links set day=current_date,day_count=40'); await assert.rejects(report(token, 2), /limit/);
  await db.exec("update order_update_links set day=current_date-1"); assert.equal((await report(token, 2)).version, 3);
  await edit("update orders set qc_status='pending_review' where id=$1", [order]); assert.equal((await open(token)).canReport, false); await assert.rejects(report(token, 3), /closed/);
  for (const [off, on] of [["status='shipping'", "status='processing'"], [`assigned_manufacturer_id='${rival}'`, `assigned_manufacturer_id='${factory}'`]]) {
    await edit(`update orders set ${off} where id=$1`, [order]); await assert.rejects(open(token), /closed/); await edit(`update orders set ${on} where id=$1`, [order]); await open(token);
  }
  await db.exec("update order_update_links set expires_at=now()-interval '1 minute'"); await assert.rejects(open(token), /closed/); await db.exec("update order_update_links set expires_at=now()+interval '1 day'"); await open(token);
  await asAccount(db, worker); await assert.rejects(one('select order_update_link_off($1)', [order]), /denied/);
  await asFactory(); await one('select order_update_link_off($1)', [order]); await assert.rejects(open(token), /closed/);
  await asFactory(); const again = await one('select order_update_link_create($1)', [order]); for (let i = 0; i < 10; i++) await one('select order_update_link_create($1)', [order]);
  assert.equal((await one('select order_update_link_status($1)', [order])).active, 10);
  console.log('PASS the link stops when turned off, out of date, shipped or moved to another factory, and after 40 sends in a day.');
  void again;
} finally { await db.close(); }
