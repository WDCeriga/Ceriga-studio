// Bulk made from a sample: cutting waits for the customer's approval and the factory's confirmation. No network, no email.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { testDatabase, asAccount as sign } from './support/testDatabase.mjs';
const db = await testDatabase(), [customer, stranger, factory, rival, boss, sample, bulk, repeat] = Array.from({ length: 8 }, () => randomUUID());
const as = id => sign(db, id, id + '@mail.test'), one = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
const root = () => db.exec("reset role; select set_config('request.jwt.claims','',false)");
const raw = async (sql, args) => { await root(); await db.exec('set session_replication_role=replica'); await db.query(sql, args); await db.exec('set session_replication_role=origin'); };
// Only this guard is under test: the checklist and schedule guards have their own.
const move = async (order, stage, version = 1) => { await root(); await db.exec('alter table order_production_updates disable trigger user; alter table order_production_updates enable trigger bulk_sample_guard'); return db.query("insert into order_production_updates(order_id,manufacturer_id,submitted_by,version,stage,note) values($1,$2,$2,$3,$4,'x')", [order, factory, version, stage]); };
const view = (who, order = bulk) => as(who).then(() => one('select bulk_sample($1)', [order]));
try {
  for (const id of [customer, stranger, factory, rival, boss]) await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, id + '@mail.test']);
  for (const id of [factory, rival]) await db.query("insert into manufacturer_profiles(user_id,factory_name,status,onboarding_complete,monthly_capacity,contact_email) values($1,'Porto Knits','active',true,100,'f@example.org')", [id]);
  await db.query('insert into superadmin_emails(email) values($1)', [boss + '@mail.test']);
  const add = (id, status, kind) => raw(`insert into orders(id,user_id,kind,product_name,status,status_label,assigned_manufacturer_id,factory_status,offer_issued_at,price_options,selected_price_option_id) values($1,$2,'production','Hoodie',$3,'x',$4,'in_production',now(),$5,'a')`, [id, customer, status, factory, JSON.stringify([{ id: 'a', kind }])]);
  await add(sample, 'completed', 'sample'); await add(bulk, 'processing', 'bulk'); await add(repeat, 'processing', 'bulk');
  for (const [id, source] of [[sample, null], [bulk, sample], [repeat, bulk]]) await raw('insert into order_product_history(order_id,source_order_id) values($1,$2) on conflict(order_id) do update set source_order_id=excluded.source_order_id', [id, source]);

  // Release asks the customer, once, and only where a sample is waiting.
  await root(); await db.exec('delete from brand_notifications; alter table orders disable trigger user; alter table orders enable trigger bulk_sample_ask');
  await db.query('update orders set production_released_at=now() where id=any($1)', [[bulk, repeat]]); await db.exec('alter table orders enable trigger user');
  assert.deepEqual((await db.query("select title,href from brand_notifications")).rows, [{ title: 'Approve your sample', href: '/orders/' + bulk }]);
  assert.equal(await view(factory, repeat), null, 'a repeat of a bulk order needs no sample'); await move(repeat, 'cutting_sewing');
  for (const id of [stranger, rival]) await assert.rejects(view(id), /denied/);

  // Not approved: nobody but Ceriga can move it on. Preparation stays open.
  assert.equal((await view(factory)).approvedAt, null); await move(bulk, 'preparation');
  await assert.rejects(move(bulk, 'cutting_sewing', 2), /customer has not approved/);
  await as(factory); await assert.rejects(one('select bulk_sample_confirm($1)', [bulk]), /customer has not approved/);
  await as(customer); await assert.rejects(one('select bulk_sample_confirm($1)', [bulk]), /denied/);
  console.log('PASS cutting waits for the customer; materials can be prepared; a repeat bulk order is free.');

  // Open points stop the approval; drafts are never shown to the factory.
  const photo = randomUUID(), issue = extra => ({ id: randomUUID(), photoId: photo, x: .5, y: .5, area: 'fit', text: 'Sleeve', ...extra });
  await raw('insert into order_sample_reviews(order_id,photos,issues,rounds) values($1,$2,$3,$4)', [sample, JSON.stringify([{ id: photo, path: sample + '/' + photo + '.jpg', name: 'jane.jpg' }]), JSON.stringify([issue({ round: 1, fixed: true }), issue({ text: 'draft' })]), JSON.stringify([{ n: 1, sentAt: new Date().toISOString() }])]);
  await as(customer); await assert.rejects(one('select bulk_sample_approve($1)', [bulk]), /open changes/);
  const seen = await view(factory); assert.equal(seen.issues.length, 1); assert.equal(seen.photos.length, 1); assert.ok(!JSON.stringify(seen).includes('jane'));
  await raw("update order_sample_reviews set issues=issues-1 where order_id=$1", [sample]);
  await as(stranger); await assert.rejects(one('select bulk_sample_approve($1)', [bulk]), /denied/);
  await as(customer); assert.ok((await one('select bulk_sample_approve($1)', [bulk])).approvedAt); await one('select bulk_sample_approve($1)', [bulk]);
  await root(); assert.equal(await one('select jsonb_array_length(rounds) from order_sample_reviews where order_id=$1', [sample]), 2, 'approving twice is one approval');
  assert.equal(await one("select count(*)::int from portal_notifications where title='Sample approved'"), 2);

  // Approved is not enough: the factory has to have it in hand.
  await assert.rejects(move(bulk, 'cutting_sewing', 2), /Confirm you have the approved sample/);
  await as(rival); await assert.rejects(one('select bulk_sample_confirm($1)', [bulk]), /denied/);
  await as(factory); assert.ok((await one('select bulk_sample_confirm($1)', [bulk])).confirmedAt); await move(bulk, 'cutting_sewing', 2);
  console.log('PASS open changes block approval; the factory confirms, then cutting opens.');

  // A new factory has to confirm again; Ceriga can let it through, with a reason.
  await raw('update orders set assigned_manufacturer_id=$2 where id=$1', [bulk, rival]);
  const other = await view(rival); assert.equal(other.confirmedAt, null); assert.equal(other.sampleId, null); assert.equal(other.photos.length, 0); assert.equal(other.issues.length, 1);
  await as(boss); await assert.rejects(one('select bulk_sample_confirm($1)', [bulk]), /Say why/);
  assert.equal((await one("select bulk_sample_confirm($1,'Sample is on its way')", [bulk])).byCeriga, true);
  await as(customer); await assert.rejects(db.query('select * from order_sample_checks'), /permission/);
  console.log('PASS a new factory confirms again; Ceriga can clear it with a reason; the table is closed.');
} finally { await db.close?.(); }
