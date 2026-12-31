import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { testDatabase, asAccount } from './support/testDatabase.mjs';

const db = await testDatabase();
const admin = randomUUID(), tester = randomUUID();
const as = id => asAccount(db, id, id === admin ? 'owner@ceriga.io' : 'tester@example.invalid');
const value = async (sql, args = []) => (await db.query(sql, args)).rows[0]?.result;
const createTask = (feedback, fields) => value('select public.admin_feedback_create_task($1,$2) result', [feedback, JSON.stringify(fields)]);
const detail = id => value('select public.admin_task_detail($1) result', [id]);
const fields = title => ({
  title, description: 'Reported from the feedback button', status: 'todo', priority: 'high', startOn: '2026-12-31', dueOn: '2027-01-03',
  orderId: '', manufacturerId: '', customerId: '', assignees: [admin], subtasks: ['Reproduce the issue', 'Find and fix the cause', 'Verify the fix'], dependsOn: [],
  repeatUnit: '', repeatEvery: 1, remindBeforeDays: 1, remindOverdue: true,
});

try {
  for (const [id, email] of [[admin, 'owner@ceriga.io'], [tester, 'tester@example.invalid']]) await db.query('insert into auth.users(id,email) values($1,$2)', [id, email]);

  // A tester files a bug report.
  await as(tester);
  const feedback = (await db.query("insert into public.tester_feedback(user_id,email,kind,message,page,context) values($1,$2,'bug','Checkout button does nothing on mobile','/checkout','{\"viewport\":\"390x844\"}') returning id", [tester, 'tester@example.invalid'])).rows[0].id;

  // Testers cannot create tasks from feedback or touch the task tables.
  await assert.rejects(createTask(feedback, fields('Hack')), /Task access denied/);
  await as(admin);

  // Super admin creates the task: linked back to the feedback, marked seen, with the checklist stored.
  const first = await createTask(feedback, fields('Bug: Checkout button does nothing'));
  assert.equal(first.reused, false);
  assert.match(first.reference, /^TSK-/);
  const linked = (await db.query('select task_id,status from public.tester_feedback where id=$1', [feedback])).rows[0];
  assert.equal(linked.task_id, first.id);
  assert.equal(linked.status, 'seen');
  const full = await detail(first.id);
  assert.equal(full.title, 'Bug: Checkout button does nothing');
  assert.equal(full.priority, 'high');
  assert.equal(full.subtasks.length, 3);
  assert.deepEqual(full.assignees.map(a => a.id), [admin]);

  // Asking again returns the same task instead of creating a duplicate.
  const again = await createTask(feedback, fields('A different title'));
  assert.equal(again.id, first.id);
  assert.equal(again.reused, true);
  assert.equal(again.reference, first.reference);
  assert.equal((await detail(first.id)).title, 'Bug: Checkout button does nothing');
  assert.equal((await db.query('select count(*)::int n from public.admin_tasks')).rows[0].n, 1);

  // Once the linked task is archived, the feedback can be turned into a new task.
  await value("select public.admin_task_update(array[$1]::uuid[],'{\"archived\":true}') result", [first.id]);
  const second = await createTask(feedback, fields('Second attempt'));
  assert.equal(second.reused, false);
  assert.notEqual(second.id, first.id);
  assert.equal((await db.query('select task_id from public.tester_feedback where id=$1', [feedback])).rows[0].task_id, second.id);

  // Failed saves leave the feedback untouched and create no task.
  const other = (await db.query("insert into public.tester_feedback(user_id,email,kind,message) values($1,'tester@example.invalid','idea','Add dark mode') returning id", [tester])).rows[0].id;
  await assert.rejects(createTask(other, { ...fields('Bad assignee'), assignees: [tester] }), /Assignees must be Ceriga super admin team members/);
  await assert.rejects(createTask(other, { ...fields('Bad link'), orderId: randomUUID() }), /Linked order not found/);
  const untouched = (await db.query('select task_id,status from public.tester_feedback where id=$1', [other])).rows[0];
  assert.equal(untouched.task_id, null);
  assert.equal(untouched.status, 'new');
  assert.equal((await db.query('select count(*)::int n from public.admin_tasks')).rows[0].n, 2);

  // Unknown feedback, bad payload and anonymous callers.
  await assert.rejects(createTask(randomUUID(), fields('Ghost')), /Feedback not found/);
  await assert.rejects(createTask(feedback, null), /Invalid task/);
  await db.exec('reset role;set role anon');
  await assert.rejects(createTask(feedback, fields('Anon')), /permission denied/);
  console.log('feedback tasks database checks passed');
} finally {
  await db.close();
}
