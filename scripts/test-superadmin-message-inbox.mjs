import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { testDatabase, asAccount } from './support/testDatabase.mjs';

// Messages inbox: details panel, mark unread, subject, linked order and assignee (super admins only).
const db = await testDatabase();
const [admin, teammate, worker, suspended, buyer, factory, other] = Array.from({ length: 7 }, randomUUID);
const email = id => id === admin ? 'owner@ceriga.io' : id === teammate ? 'maya.chen@ceriga.io' : id + '@example.invalid';
const as = id => asAccount(db, id, email(id));
const value = async (sql, args = []) => (await db.query(sql, args)).rows[0]?.v;
try {
  const migration = await readFile('supabase/migrations/20261208050000_superadmin_message_inbox.sql', 'utf8');
  await db.exec(migration); await db.exec(migration); // repeatable
  for (const id of [admin, teammate, worker, suspended, buyer, factory, other]) await db.query('insert into auth.users(id,email) values($1,$2)', [id, email(id)]);
  await db.query("insert into public.profiles(id,email,full_name,role) values($1,$2,'Aoife Byrne','brand'),($3,$4,'Ops Person','brand'),($5,$6,'Gone Person','brand') on conflict(id) do update set full_name=excluded.full_name", [admin, email(admin), worker, email(worker), suspended, email(suspended)]);
  for (const id of [factory, other]) await db.query("insert into manufacturer_profiles(user_id,factory_name,contact_name,contact_email,status,onboarding_complete,garments) values($1,'Northline Studio','Maya Chen','maya@northline.example','active',true,array['T-shirts'])", [id]);
  const role = (await db.query("insert into public.platform_worker_roles(name,permissions) values('Support','{}') returning id")).rows[0].id;
  await db.query("insert into public.platform_workers(user_id,role_id,status) values($1,$3,'active'),($2,$3,'suspended')", [worker, suspended, role]);

  await as(factory); const thread = await value('select start_chat(null) v');
  await as(other); const otherThread = await value('select start_chat(null) v');
  await as(buyer);
  const spec = title => ({ kind: 'production', product_name: title, garment_type: 'Hoodie', order_quantities: { sample: { kind: 'sample', targetTotal: 1 }, bulkRuns: [] } });
  const order = (await db.query('select create_customer_order($1) o', [spec('Hoodie sample')])).rows[0].o.id;
  const foreign = (await db.query('select create_customer_order($1) o', [spec('Other factory order')])).rows[0].o.id;
  await as(admin);
  await db.query('select assign_order_manufacturer($1,$2,current_date+3)', [order, factory]);
  await db.query('select assign_order_manufacturer($1,$2,current_date+3)', [foreign, other]);

  // Empty state: no topic, order, assignee or files yet; contact comes from the manufacturer profile.
  let details = await value('select admin_chat_inbox_details($1) v', [thread]);
  assert.equal(details.topic, null); assert.equal(details.linked_order, null); assert.equal(details.assignee, null);
  assert.deepEqual(details.attachments, []);
  assert.deepEqual(details.contact, { name: 'Maya Chen', company: 'Northline Studio', email: 'maya@northline.example', phone: null });
  await assert.rejects(value('select admin_chat_inbox_details($1) v', [randomUUID()]), /Conversation not found/);

  // Assignees: super admins and active team members only, caller first.
  const people = await value('select admin_chat_assignees() v');
  assert.deepEqual(people.map(person => person.user_id).sort(), [admin, teammate, worker].sort());
  assert.equal(people[0].user_id, admin); assert.equal(people[0].is_you, true);
  assert.ok(!people.some(person => person.user_id === suspended), 'suspended members cannot be assigned');

  // Writes persist and come back through the details function.
  details = await value("select admin_chat_update_thread($1,'topic','  Sample feedback ') v", [thread]);
  assert.equal(details.topic, 'Sample feedback');
  details = await value("select admin_chat_update_thread($1,'link_order',$2) v", [thread, order]);
  assert.deepEqual({ id: details.linked_order.id, title: details.linked_order.title, phase: details.linked_order.phase }, { id: order, title: 'Hoodie sample', phase: 'quotation' });
  details = await value("select admin_chat_update_thread($1,'assign',$2) v", [thread, worker]);
  assert.equal(details.assignee.name, 'Ops Person'); assert.ok(details.assigned_at);
  const row = (await db.query('select topic,linked_order_id,assigned_to from admin_chat_threads where id=$1', [thread])).rows[0];
  assert.deepEqual(row, { topic: 'Sample feedback', linked_order_id: order, assigned_to: worker });

  // Mark unread raises the unread count to at least one and never lowers it.
  await db.query('update admin_chat_threads set unread_admin=0 where id=$1', [thread]);
  await value("select admin_chat_update_thread($1,'mark_unread') v", [thread]);
  assert.equal((await db.query('select unread_admin from admin_chat_threads where id=$1', [thread])).rows[0].unread_admin, 1);
  await db.query('update admin_chat_threads set unread_admin=4 where id=$1', [thread]);
  await value("select admin_chat_update_thread($1,'mark_unread') v", [thread]);
  assert.equal((await db.query('select unread_admin from admin_chat_threads where id=$1', [thread])).rows[0].unread_admin, 4);

  // Database errors: wrong factory's order, bad ids, inactive assignees, long subjects, unknown actions.
  await assert.rejects(value("select admin_chat_update_thread($1,'link_order',$2) v", [thread, foreign]), /linked to this manufacturer/);
  await assert.rejects(value("select admin_chat_update_thread($1,'link_order','not-a-uuid') v", [thread]), /linked to this manufacturer/);
  await assert.rejects(value("select admin_chat_update_thread($1,'assign',$2) v", [thread, suspended]), /active Ceriga team member/);
  await assert.rejects(value("select admin_chat_update_thread($1,'assign',$2) v", [thread, factory]), /active Ceriga team member/);
  await assert.rejects(value("select admin_chat_update_thread($1,'topic',$2) v", [thread, 'x'.repeat(121)]), /120 characters/);
  await assert.rejects(value("select admin_chat_update_thread($1,'archive') v", [thread]), /Unknown conversation action/);
  await assert.rejects(value("select admin_chat_update_thread($1,'topic','x') v", [randomUUID()]), /Conversation not found/);

  // Attachments list: newest first, deleted messages excluded.
  await db.query("insert into admin_chat_messages(thread_id,sender,body,attachments,created_at) values($1,'admin','First',$2,now()-interval '1 hour')", [thread, JSON.stringify([{ kind: 'file', name: 'measurements.pdf', size: 2048, url: '', storagePath: 'x/measurements.pdf' }])]);
  await db.query("insert into admin_chat_messages(thread_id,sender,body,attachments) values($1,'admin','Second',$2)", [thread, JSON.stringify([{ kind: 'image', name: 'sample.jpg', size: 4096, url: '', storagePath: 'x/sample.jpg' }])]);
  details = await value('select admin_chat_inbox_details($1) v', [thread]);
  assert.deepEqual(details.attachments.map(file => file.name), ['sample.jpg', 'measurements.pdf']);

  // Clearing values works.
  details = await value("select admin_chat_update_thread($1,'assign',null) v", [thread]);
  assert.equal(details.assignee, null); assert.equal(details.assigned_at, null);
  details = await value("select admin_chat_update_thread($1,'link_order','') v", [thread]);
  assert.equal(details.linked_order, null);

  // Non-admin isolation: manufacturers, team members and buyers are refused by every function.
  for (const id of [factory, worker, buyer]) {
    await as(id);
    await assert.rejects(value('select admin_chat_inbox_details($1) v', [thread]), /Super admin access required/);
    await assert.rejects(value('select admin_chat_assignees() v'), /Super admin access required/);
    await assert.rejects(value("select admin_chat_update_thread($1,'mark_unread') v", [thread]), /Super admin access required/);
  }
  await as(other);
  assert.equal((await db.query('select id from admin_chat_threads where id=$1', [thread])).rows.length, 0, 'another factory cannot read the thread');
  assert.equal((await db.query('select id from admin_chat_threads where id=$1', [otherThread])).rows.length, 1);

  // Page and schema wiring.
  await db.query('reset role');
  const page = await readFile('src/app/pages/superadmin/SuperAdminMessages.tsx', 'utf8');
  for (const name of ['admin_chat_inbox_details', 'admin_chat_assignees', 'admin_chat_update_thread']) assert.match(page + await readFile('src/app/lib/adminChatDb.ts', 'utf8'), new RegExp(name));
  const schema = await readFile('supabase/schema.sql', 'utf8');
  for (const name of ['admin_chat_inbox_details', 'admin_chat_assignees', 'admin_chat_update_thread', 'linked_order_id uuid references public.orders']) assert.ok(schema.includes(name), `schema.sql includes ${name}`);
  console.log('Super admin message inbox database tests passed');
} finally {
  await db.close();
}
