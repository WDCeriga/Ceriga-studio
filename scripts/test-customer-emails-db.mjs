// Customer order emails against a private copy of the database. No network, no email.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { testDatabase, asAccount } from './support/testDatabase.mjs';
const db = await testDatabase();
const [ann, off, fake, unconfirmed] = Array.from({ length: 4 }, () => randomUUID()), secret = 's'.repeat(40);
const one = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
const note = (user, title, { ago = 10, category = 'order', href = '/orders/a', read = false } = {}) => one("insert into brand_notifications(user_id,category,title,body,href,read,created_at) values($1,$2,$3,'Hoodie',$4,$5,now()-make_interval(mins=>$6)) returning id", [user, category, title, href, read, ago]);
const claim = () => one('select customer_order_emails_claim($1)', [secret]);
const titles = list => list.flatMap(p => p.items.map(i => i.title)).sort();
try {
  for (const [id, email] of [[ann, 'ann@shop.ie'], [off, 'off@shop.ie'], [fake, 'user1@user.com'], [unconfirmed, 'new@shop.ie']]) await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,$3)', [id, email, id === unconfirmed ? null : new Date()]);
  await db.exec(`create schema if not exists vault; create table if not exists vault.decrypted_secrets(name text,decrypted_secret text); insert into vault.decrypted_secrets values('task_reminders_secret','${secret}');
    delete from brand_notifications; update platform_settings set value=jsonb_build_object('since',now()-interval '1 day') where key='customer_order_emails'`);
  await db.query(`update profiles set display_prefs='{"settings":{"notifyEmail":false}}' where id=$1`, [off]);
  for (const id of [off, fake, unconfirmed]) await note(id, 'Your quote is ready');
  assert.deepEqual(await claim(), []);
  console.log('PASS nothing goes to people who turned emails off, made-up addresses or unconfirmed accounts.');

  await note(ann, 'Your quote is ready', { ago: 30 }); await note(ann, 'Your quote is ready');
  await note(ann, 'Order shipped', { category: 'shipping' }); await note(ann, 'Your order moved forward'); await note(ann, 'Too fresh', { ago: 1 }); await note(ann, 'Seen', { read: true });
  await note(ann, 'Old', { ago: 60 * 30 }); await note(ann, 'Welcome', { category: 'admin', href: '/create' });
  const first = await claim();
  assert.deepEqual([first.length, first[0].email, titles(first)], [1, 'ann@shop.ie', ['Order shipped', 'Your quote is ready']]);
  assert.deepEqual(await claim(), []);
  console.log('PASS one email holds what is new, unread and worth an email, once.');

  const done = (list, sent) => db.query('select customer_order_emails_complete($1,$2::jsonb)', [secret, JSON.stringify(list.map(p => ({ userId: p.userId, ids: p.items.map(i => i.id), sent, error: sent ? undefined : 'Email provider returned 500' })))]);
  await done(first, false); const again = await claim(); assert.equal(titles(again).length, 2); await done(again, true); assert.deepEqual(await claim(), []);
  await note(ann, 'New photos of your order', { ago: 20 }); const photos = await claim(); assert.equal(photos.length, 1); await done(photos, true);
  await note(ann, 'New photos of your order', { ago: 5 }); assert.deepEqual(await claim(), []);
  console.log('PASS a failed email is tried again, and photos are one email a day.');

  await assert.rejects(one('select customer_order_emails_claim($1)', ['x'.repeat(40)]), /denied/);
  await asAccount(db, ann); await assert.rejects(claim(), /permission/); await assert.rejects(db.query('select * from brand_notification_emails'), /permission/);
  console.log('PASS only the email service can ask who to email.');
} finally { await db.close(); }
