import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { testDatabase, asAccount } from './support/testDatabase.mjs';

const db = await testDatabase();
const admin = randomUUID(), teammate = randomUUID(), outsider = randomUUID();
const emails = { [admin]: 'owner@ceriga.io', [teammate]: 'maya.chen@ceriga.io', [outsider]: 'outsider@example.invalid' };
const as = id => asAccount(db, id, emails[id]);
const value = async (sql, args = []) => (await db.query(sql, args)).rows[0]?.result;
const day = offset => new Date(Date.now() + offset * 86400e3).toISOString().slice(0, 10);
const create = async fields => (await value('select public.admin_task_save(null,null,$1) result', [JSON.stringify(fields)])).id;
const update = (ids, changes) => value('select public.admin_task_update($1,$2) result', [ids, JSON.stringify(changes)]);
const detail = id => value('select public.admin_task_detail($1) result', [id]);
const action = (id, name, payload = {}) => value('select public.admin_task_action($1,$2,$3) result', [id, name, JSON.stringify(payload)]);
const workspace = () => value('select public.admin_task_workspace() result');
const row = async id => (await workspace()).rows.find(item => item.id === id);
const NEW_TABLES = ['admin_task_reactions', 'admin_task_reads', 'admin_task_views', 'admin_task_presence'];
try {
  for (const [id, email] of Object.entries(emails)) await db.query('insert into auth.users(id,email) values($1,$2)', [id, email]);
  await db.query("insert into public.profiles(id,email,full_name,role) values($1,$2,'Sam Eboda','brand'),($3,$4,'Maya Chen','brand') on conflict(id) do update set full_name=excluded.full_name", [admin, emails[admin], teammate, emails[teammate]]);
  const migration = await fs.readFile('supabase/migrations/202612150003_tasks_workspace.sql', 'utf8');
  await db.exec(migration); await db.exec(migration); // repeatable

  // Only super admins: functions, direct reads and direct writes.
  await as(admin);
  const seeded = await create({ title: 'Private', assignees: [admin] });
  await value("select public.admin_task_view_save('Mine','{}') result"); await workspace();
  await as(outsider);
  for (const call of ['admin_task_workspace()', `admin_task_update(array['${seeded}']::uuid[],'{"title":"x"}')`, `admin_task_duplicate(array['${seeded}']::uuid[])`, `admin_task_detail('${seeded}')`,
    `admin_task_action('${seeded}','seen')`, "admin_task_view_save('x','{}')", `admin_task_view_delete('${seeded}')`]) await assert.rejects(value(`select public.${call} result`), /Task access denied/, call);
  for (const table of NEW_TABLES) assert.equal((await db.query(`select count(*)::int n from public.${table}`)).rows[0].n, 0, table);
  await assert.rejects(db.query('insert into public.admin_task_presence(user_id) values($1)', [outsider]), /row-level security/);
  await db.exec('reset role;set role anon');
  await assert.rejects(value('select public.admin_task_workspace() result'), /permission denied/);
  await as(admin);
  await update([seeded], { archived: true });

  // Inline edits change only what was sent.
  const first = await create({ title: 'Approve colour request', assignees: [teammate], dueOn: day(3), priority: 'medium' });
  const second = await create({ title: 'Review hoodie sample QC', assignees: [admin], dueOn: day(-2), dependsOn: [first], subtasks: ['Compare measurements', 'Photograph print'] });
  assert.equal(await update([second], { priority: 'urgent' }), 1);
  let task = await detail(second);
  assert.deepEqual([task.priority, task.title, task.dueOn, task.assignees.length, task.dependsOn.length], ['urgent', 'Review hoodie sample QC', day(-2), 1, 1]);
  assert.ok(task.events.some(event => event.action === 'priority_changed'));
  const before = task.revision; await update([second], { priority: 'urgent' });
  assert.equal((await detail(second)).revision, before, 'No change, no new revision');

  // Blocked needs no prerequisite, keeps its reason, and loses it when work restarts.
  await update([second], { status: 'blocked', blockedReason: 'Waiting on factory' });
  assert.equal((await row(second)).blockedReason, 'Waiting on factory');
  await update([second], { status: 'in_review' });
  assert.equal((await row(second)).blockedReason, null);
  assert.deepEqual((await row(second)).subtasks, { done: 0, total: 2 });
  assert.equal((await row(second)).waitingOn.length, 1);

  // Refusals, and a failed bulk change leaves every task as it was.
  await assert.rejects(update([second], { status: 'done' }), /prerequisite/);
  await assert.rejects(update([first, randomUUID()], { priority: 'low' }), /Task not found/);
  await assert.rejects(update([], { priority: 'low' }), /between 1 and 200/);
  await assert.rejects(update([first], { revision: 9 }), /Invalid task/);
  await assert.rejects(update([first], { status: null }), /Invalid status/);
  await assert.rejects(update([first], { title: ' ' }), /Enter a title/);
  await assert.rejects(update([first], { assignees: [outsider] }), /super admin team members/);
  await update([first], { startOn: day(2) });
  await assert.rejects(update([second, first], { dueOn: day(0) }), /on or after the start date/);
  assert.equal((await detail(second)).dueOn, day(-2), 'Nothing is half changed');
  const reminded = await create({ title: 'Payout report', dueOn: day(1), remindOverdue: true, assignees: [admin] });
  await assert.rejects(update([reminded], { dueOn: '' }), /deadline to send reminders/);

  // Bulk: finish a task together with the one it waits on; add an owner without removing the others.
  await update([first, second], { addAssignees: [teammate] });
  assert.deepEqual((await detail(second)).assignees.map(person => person.name).sort(), ['Maya Chen', 'Sam Eboda']);
  assert.equal(await update([second, first], { status: 'done' }), 2);
  assert.ok((await detail(second)).completedAt);
  await update([second], { assignees: [] });
  assert.ok((await detail(second)).events.some(event => event.action === 'unassigned'));
  const weekly = await create({ title: 'Weekly check', dueOn: day(0), repeatUnit: 'week', subtasks: ['Call'] });
  const call = (await detail(weekly)).subtasks[0];
  await action(weekly, 'update_subtask', { id: call.id, assigneeId: teammate, dueOn: day(0) });
  await update([weekly], { status: 'done' });
  const next = await detail((await detail(weekly)).nextTask.id);
  assert.deepEqual([next.dueOn, next.subtasks[0].dueOn, next.subtasks[0].assignee.name], [day(7), day(7), 'Maya Chen']);

  // Duplicate: same content, starts over, no repeat and no reminders.
  await value("select public.admin_task_duplicate($1,' (copy)') result", [[weekly]]);
  const copy = (await workspace()).rows.find(item => item.title === 'Weekly check (copy)');
  assert.deepEqual([copy.status, copy.repeats, copy.subtasks.total], ['todo', false, 1]);

  // Updates: replies stay in one thread, files attach, mentions notify, reactions toggle.
  const file = `${reminded}/${randomUUID()}-cuff.jpg`;
  await db.exec('reset role'); await db.query("insert into storage.objects(bucket_id,name,metadata) values('task-attachments',$1,'{\"size\":5,\"mimetype\":\"image/jpeg\"}')", [file]); await as(admin);
  task = await action(reminded, 'add_attachment', { path: file, name: 'cuff.jpg' });
  task = await action(reminded, 'comment', { body: '@Maya Chen the cuff is uneven', mentions: [teammate, admin, outsider], files: [task.attachments[0].id] });
  const comment = task.comments[0];
  assert.equal(task.attachments[0].commentId, comment.id);
  await db.exec('reset role');
  const notices = (await db.query("select user_id,href,body from public.portal_notifications where title='You were mentioned in a task'")).rows;
  assert.deepEqual(notices.map(notice => notice.user_id), [teammate], 'Only the teammate: not yourself, not outsiders');
  assert.equal(notices[0].href, '/superadmin/tasks/' + reminded);
  await as(teammate);
  assert.equal((await row(reminded)).newComments, 1);
  assert.equal((await value("select public.admin_notification_workspace(50,'newest') result")).items[0].category, 'tasks');
  task = await action(reminded, 'seen');
  assert.equal((await row(reminded)).newComments, 0);
  task = await action(reminded, 'comment', { body: 'On it', parentId: comment.id });
  const reply = task.comments.find(item => item.parentId);
  task = await action(reminded, 'comment', { body: 'Done', parentId: reply.id });
  assert.ok(task.comments.filter(item => item.id !== comment.id).every(item => item.parentId === comment.id));
  const reactions = () => task.comments.find(item => item.id === comment.id).reactions;
  task = await action(reminded, 'react', { id: comment.id, emoji: '👍' });
  assert.deepEqual(reactions(), [{ emoji: '👍', names: ['Maya Chen'], mine: true }]);
  task = await action(reminded, 'react', { id: comment.id, emoji: '👍' });
  assert.deepEqual(reactions(), []);
  await assert.rejects(action(reminded, 'react', { id: comment.id, emoji: 'x' }), /Invalid task action/);
  await assert.rejects(action(first, 'comment', { body: 'x', parentId: comment.id }), /Update not found/);
  await assert.rejects(action(first, 'react', { id: comment.id, emoji: '👍' }), /Update not found/);

  // Saved views are personal and reusing a name replaces the view.
  assert.deepEqual((await workspace()).views, []);
  const saved = await value(`select public.admin_task_view_save(' QC ','{"search":"qc"}') result`);
  assert.equal(await value(`select public.admin_task_view_save('qc','{"search":"qc2"}') result`), saved);
  assert.deepEqual((await workspace()).views, [{ id: saved, name: 'qc', filters: { search: 'qc2' } }]);
  await as(admin);
  await assert.rejects(value('select public.admin_task_view_delete($1) result', [saved]), /Saved view not found/);
  assert.deepEqual((await workspace()).views.map(view => view.name), ['Mine']);

  // Counts, presence, archive.
  const page = await workspace();
  assert.equal(page.online.length, 2); assert.equal(page.online[0], admin); assert.equal(page.me, admin);
  assert.ok(!page.rows.some(item => item.id === seeded), 'Archived tasks leave the page');
  const open = page.rows.filter(item => !['done', 'cancelled'].includes(item.status)).length;
  assert.equal(page.counts.open, open); assert.equal(page.counts.completed30, 3); assert.equal(page.total, page.rows.length);
  assert.ok(page.rows.slice(0, open).every(item => item.status !== 'done'), 'Open tasks come first');
  await update([reminded], { dueOn: day(-1) }); await update([reminded], { archived: true });
  await db.exec('reset role'); await db.query('delete from public.admin_task_reminders');
  await db.query("update public.admin_task_presence set seen_at=now()-interval '10 minutes' where user_id=$1", [teammate]);
  assert.equal(await value('select public.admin_task_queue_reminders() result'), 0, 'Archived tasks send nothing');
  await as(admin);
  assert.deepEqual((await workspace()).online, [admin]);
  await update([reminded], { archived: false });
  assert.ok(await row(reminded));
  console.log('PASS tasks workspace database: access, inline and bulk edits, blocked reason, duplicate, repeat, replies, reactions, mentions, unread, saved views, online and archive.');
} finally { await db.close(); }
