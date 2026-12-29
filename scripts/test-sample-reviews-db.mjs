// Sample feedback, factory photos and factory emails against a private copy of the database. No network, no email.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { testDatabase, asAccount } from './support/testDatabase.mjs';
const db = await testDatabase();
const [customer, stranger, factory, staff, rival, admin] = Array.from({ length: 6 }, () => randomUUID());
const one = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
const secret = 's'.repeat(40);
try {
  for (const id of [customer, stranger, factory, staff, rival, admin]) await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, id === admin ? 'owner@ceriga.io' : id + '@mail.test']);
  await db.query("update profiles set full_name='Jane Doeworth' where id=$1", [customer]);
  for (const id of [factory, rival]) await db.query("insert into manufacturer_profiles(user_id,factory_name,status,onboarding_complete,monthly_capacity,contact_email) values($1,'Factory','active',true,100,'f@example.org')", [id]);
  await db.query("insert into manufacturer_team_members(manufacturer_id,user_id,role) values($1,$2,'staff')", [factory, staff]);
  await asAccount(db, customer);
  const order = (await one('select create_customer_order($1)', [{ kind: 'production', product_name: 'Hoodie', garment_type: 'hoodie', order_quantities: { sample: { id: 'sample', kind: 'sample', targetTotal: 1, bySize: { m: 1 } }, bulkRuns: [] } }])).id;
  const photo = randomUUID(), path = `${order}/${photo}.jpg`, first = randomUUID(), second = randomUUID();
  const draft = (id, text) => ({ id, photoId: photo, x: .4, y: .2, area: 'fit', text, point: 'Sleeve length', specCm: 64, measuredCm: 66 });
  const save = drafts => one('select sample_review_save($1,$2::jsonb,$3::jsonb)', [order, JSON.stringify([{ id: photo, path, name: 'jane.jpg' }]), JSON.stringify(drafts)]);
  await assert.rejects(save([]), /being made/);
  await db.exec('reset role; alter table orders disable trigger user');
  await db.query("update orders set status='processing',assigned_manufacturer_id=$2,production_released_at=now(),offer_issued_at=now() where id=$1", [order, factory]);
  await db.exec('alter table orders enable trigger user; delete from portal_notifications; delete from brand_notifications');

  // Drafts are the customer's own; nobody else can read them.
  await asAccount(db, customer);
  assert.equal(await one('select sample_review($1)', [order]), null);
  assert.equal((await save([draft(first, 'Sleeves too long')])).issues.length, 1);
  await assert.rejects(one('select sample_review_save($1,$2::jsonb,$3::jsonb)', [order, JSON.stringify([{ id: photo, path: 'other/' + photo + '.jpg' }]), '[]']), /Invalid sample photo/);
  assert.equal(await one("select sample_photo_allowed($1,'remove')", [path]), true);
  await asAccount(db, factory);
  assert.equal(await one('select sample_review($1)', [order]), null);
  assert.equal(await one("select sample_photo_allowed($1,'read')", [path]), false);
  for (const id of [stranger, rival]) { await asAccount(db, id); await assert.rejects(one('select sample_review($1)', [order]), /denied/); assert.equal(await one("select sample_photo_allowed($1,'read')", [path]), false); }
  await assert.rejects(db.query('select * from order_sample_reviews'), /permission/);
  console.log('PASS drafts stay with the customer.');

  // A name never reaches the factory; sending tells the factory and Ceriga.
  await asAccount(db, customer);
  await save([draft(first, 'Ask Jane Doeworth')]);
  await assert.rejects(one('select sample_review_send($1)', [order]), /Take out names/);
  await save([draft(first, 'Sleeves too long')]);
  assert.equal((await one('select sample_review_send($1)', [order])).rounds.length, 1);
  await assert.rejects(one('select sample_review_send($1)', [order]), /at least one/);
  await assert.rejects(one('select sample_review_send($1,true)', [order]), /not fixed/);
  assert.equal(await one("select sample_photo_allowed($1,'remove')", [path]), false);
  // A stale window cannot change what was sent.
  assert.deepEqual((await save([draft(first, 'Changed'), draft(second, 'Logo off')])).issues.map(i => [i.text, i.round ?? 0]), [['Sleeves too long', 1], ['Logo off', 0]]);
  await asAccount(db, factory);
  const seen = await one('select sample_review($1)', [order]);
  assert.deepEqual([seen.issues.length, seen.photos.length, 'name' in seen.photos[0]], [1, 1, false]);
  assert.equal(await one("select sample_photo_allowed($1,'read')", [path]), true); assert.equal(await one("select sample_photo_allowed($1,'add')", [path]), false);
  await assert.rejects(one('select sample_review_reply($1,$2,true)', [order, second]), /no longer/);
  await assert.rejects(one('select sample_review_reply($1,$2,true,$3)', [order, first, 'mail me a@b.co']), /Take out emails/);
  assert.equal((await one('select sample_review_reply($1,$2,true,$3)', [order, first, 'Shortened'])).issues[0].factoryNote, 'Shortened');
  await assert.rejects(save([]), /denied/); await assert.rejects(one('select sample_review_send($1,true)', [order]), /denied/);
  await asAccount(db, staff); await assert.rejects(one('select sample_review($1)', [order]), /denied/);
  await asAccount(db, customer);
  await assert.rejects(one('select sample_review_send($1,true)', [order]), /open points/);
  await save([]); assert.equal((await one('select sample_review_send($1,true)', [order])).rounds[1].approved, true);
  await assert.rejects(save([]), /already approved/);
  await db.exec('reset role');
  assert.deepEqual((await db.query('select title from brand_notifications')).rows.map(r => r.title), ['Sample changes made']);
  assert.equal(await one("select count(*)::int from portal_notifications where audience='manufacturer' and user_id=$1", [factory]), 2);
  assert.equal(await one("select count(*)::int from portal_notifications where audience='superadmin'"), 2);
  console.log('PASS feedback, answers and approval reach the other side, and only in that order.');

  // Photos: the factory adds, the customer sees, strangers and rivals do not.
  const shot = `${factory}/${order}/${randomUUID()}.jpg`;
  await asAccount(db, factory);
  await assert.rejects(one('select order_progress_photo_add($1,$2)', [order, [shot]]), /Invalid photo/);
  assert.equal(await one("select progress_photo_allowed($1,'add')", [shot]), true);
  await db.exec('reset role'); await db.query("insert into storage.objects(bucket_id,name) values('progress-photos',$1)", [shot]);
  await asAccount(db, customer); assert.equal(await one("select progress_photo_allowed($1,'read')", [shot]), false);
  await asAccount(db, rival); assert.equal(await one("select progress_photo_allowed($1,'add')", [shot]), false); await assert.rejects(one('select order_progress_photo_add($1,$2)', [order, [shot]]), /denied/);
  await asAccount(db, factory);
  const [added] = await one('select order_progress_photo_add($1,$2,$3)', [order, [shot], 'Cutting today']);
  await asAccount(db, customer);
  assert.equal((await one('select order_progress_photo_list($1)', [order]))[0].caption, 'Cutting today'); assert.equal(await one("select progress_photo_allowed($1,'read')", [shot]), true);
  await assert.rejects(one('select order_progress_photo_remove($1)', [added.id]), /denied/);
  await asAccount(db, stranger); await assert.rejects(one('select order_progress_photo_list($1)', [order]), /denied/);
  await asAccount(db, factory); assert.equal(await one('select order_progress_photo_remove($1)', [added.id]), shot); assert.equal(await one("select progress_photo_allowed($1,'remove')", [shot]), true);
  console.log('PASS the customer sees factory photos and nobody else can.');

  // Emails: right people, once, no customer name, respecting their settings.
  await assert.rejects(one('select factory_alert_emails_claim($1)', [secret]), /permission/);
  await db.exec("reset role; create schema if not exists vault; create table if not exists vault.decrypted_secrets(name text,decrypted_secret text)");
  await db.query("insert into vault.decrypted_secrets values('task_reminders_secret',$1)", [secret]);
  await db.exec('delete from portal_notifications');
  const tell = (category, title, body, id = order) => db.query("insert into portal_notifications(audience,user_id,category,title,body,href,order_id) values('manufacturer',$1,$2,$3,$4,'/manufacturer',$5)", [factory, category, title, body, id]);
  await tell('order', 'New order', 'For Jane Doeworth'); await tell('system', 'Quiet by default', 'x', null);
  await db.exec('set role service_role');
  await assert.rejects(one('select factory_alert_emails_claim($1)', ['x'.repeat(40)]), /denied/);
  const claimed = await one('select factory_alert_emails_claim($1)', [secret]);
  assert.deepEqual(claimed.map(a => [a.memberId, a.email, a.items.map(i => [i.title, i.body])]), [[factory, factory + '@mail.test', [['New order', 'Order update']]]]);
  assert.deepEqual(await one('select factory_alert_emails_claim($1)', [secret]), []);
  const finish = sent => db.query('select factory_alert_emails_complete($1,$2::jsonb)', [secret, JSON.stringify([{ memberId: factory, ids: claimed[0].items.map(i => i.id), sent, error: sent ? undefined : 'x' }])]);
  await finish(false); assert.equal((await one('select factory_alert_emails_claim($1)', [secret])).length, 1);
  await finish(true); assert.deepEqual(await one('select factory_alert_emails_claim($1)', [secret]), []);
  await asAccount(db, factory);
  await one("select factory_settings_hub($1,'alerts',$2,0)", [factory, { email_order: 'off', email_system: 'on', quiet: 'off', start: '19:00', end: '07:00', zone: 'UTC' }]);
  await db.exec('reset role'); await tell('order', 'Another', 'x');
  assert.deepEqual((await one('select factory_alert_emails_claim($1)', [secret])).flatMap(a => a.items.map(i => i.title)), ['Quiet by default']);
  await db.query("insert into manufacturer_team_order_assignments(manufacturer_id,order_id,user_id) values($1,$2,$3)", [factory, order, staff]);
  assert.deepEqual((await one('select factory_alert_emails_claim($1)', [secret])).map(a => a.memberId), [staff]);
  // Quiet hours hold an email back until they end.
  await tell('shipping', 'Ship it', 'x');
  const clock = shift => new Date(Date.now() + shift * 36e5).toISOString().slice(11, 16);
  await db.query("update factory_workspace_preferences set preferences=preferences||jsonb_build_object('quiet','on','start',$1::text,'end',$2::text)", [clock(-2), clock(2)]);
  assert.ok(!(await one('select factory_alert_emails_claim($1)', [secret])).some(a => a.memberId === factory));
  await db.query("update factory_workspace_preferences set preferences=preferences||jsonb_build_object('start',$1::text,'end',$2::text)", [clock(2), clock(4)]);
  assert.ok((await one('select factory_alert_emails_claim($1)', [secret])).some(a => a.memberId === factory && a.items[0].title === 'Ship it'));
  console.log('PASS each factory member is emailed once, by their own settings, without the customer’s name.');
} finally { await db.close(); }
