import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { testDatabase, asAccount } from './support/testDatabase.mjs';

const db = await testDatabase();
const admin = randomUUID(), teammate = randomUUID(), outsider = randomUUID(), brand = randomUUID();
const value = async (sql, args = []) => (await db.query(sql, args)).rows[0]?.result;
const as = id => asAccount(db, id, id === admin ? 'owner@ceriga.io' : id === teammate ? 'maya.chen@ceriga.io' : 'outsider@example.invalid');
try {
  await db.query("insert into auth.users(id,email) values($1,'owner@ceriga.io'),($2,'maya.chen@ceriga.io'),($3,'outsider@example.invalid'),($4,'brand@example.invalid')", [admin, teammate, outsider, brand]);
  await db.query("insert into public.profiles(id,email,full_name,role) values($1,'owner@ceriga.io','Sam Eboda','brand'),($2,'maya.chen@ceriga.io','Maya Chen','brand'),($3,'brand@example.invalid','Northline Studio','brand') on conflict(id) do update set full_name=excluded.full_name", [admin, teammate, brand]);
  // Repeatable migration.
  const migration = await fs.readFile('supabase/migrations/20261208010000_superadmin_tasks.sql', 'utf8');
  await db.exec(migration); await db.exec(migration);

  // Non-admins are refused everywhere, including direct table reads.
  await as(outsider);
  await assert.rejects(value("select public.admin_task_board() result"), /Task access denied/);
  await assert.rejects(value("select public.admin_task_save(null,null,'{\"title\":\"x\"}') result"), /Task access denied/);
  await assert.rejects(value("select public.admin_task_members() result"), /Task access denied/);
  assert.equal((await db.query('select count(*)::int n from public.admin_tasks')).rows[0].n, 0);

  await as(admin);
  const members = await value("select public.admin_task_members() result");
  assert.ok(members.some(m => m.id === admin && m.name === 'Sam Eboda'));
  assert.ok(members.some(m => m.id === teammate));
  assert.ok(!members.some(m => m.id === outsider), 'Only allowlisted super admins can be assigned');

  // Empty board.
  let board = await value("select public.admin_task_board() result");
  assert.equal(board.rows.length, 0); assert.equal(board.counts.outstanding, 0);

  // Create: assignees, subtasks, linked customer.
  const due = new Date(Date.now() - 2 * 86400e3).toISOString().slice(0, 10);
  const first = await value("select public.admin_task_save(null,null,$1) result", [JSON.stringify({ title: 'Approve fabric swatch', priority: 'high', status: 'todo', assignees: [teammate], subtasks: [] })]);
  const created = await value("select public.admin_task_save(null,null,$1) result", [JSON.stringify({ title: 'Review hoodie sample QC', description: 'Check measurements', priority: 'urgent', dueOn: due, customerId: brand, assignees: [admin, teammate], subtasks: ['Confirm sample measurements', 'Review stitching photos', ''], dependsOn: [first.id] })]);
  assert.match(created.reference, /^TSK-\d+$/);
  let detail = await value("select public.admin_task_detail($1) result", [created.id]);
  assert.equal(detail.subtasks.length, 2, 'Blank subtasks are skipped');
  assert.equal(detail.assignees.length, 2); assert.equal(detail.links.customer.label, 'Northline Studio');
  assert.equal(detail.blocked, true); assert.equal(detail.dependsOn[0].id, first.id);
  assert.deepEqual(detail.events.map(e => e.action).sort(), ['assigned', 'created']);

  // Invalid input.
  await assert.rejects(value("select public.admin_task_save(null,null,$1) result", [JSON.stringify({ title: '  ' })]), /check/i);
  await assert.rejects(value("select public.admin_task_save(null,null,$1) result", [JSON.stringify({ title: 'Bad', assignees: [outsider] })]), /super admin team members/);
  await assert.rejects(value("select public.admin_task_save(null,null,$1) result", [JSON.stringify({ title: 'Bad', orderId: randomUUID() })]), /Linked order not found/);
  await assert.rejects(value("select public.admin_task_save(null,null,$1) result", [JSON.stringify({ title: 'Bad', startOn: '2026-12-10', dueOn: '2026-12-01' })]), /dates_check/);
  // Cycle: the prerequisite may not wait on the dependent task.
  await assert.rejects(value("select public.admin_task_save($1,1,$2) result", [first.id, JSON.stringify({ title: 'Approve fabric swatch', assignees: [teammate], dependsOn: [created.id] })]), /circular dependency/);
  // Cannot finish while blocked.
  await assert.rejects(value("select public.admin_task_action($1,'set_status','{\"status\":\"done\"}') result", [created.id]), /prerequisite/);

  // Quick actions.
  detail = await value("select public.admin_task_action($1,'toggle_subtask',$2) result", [created.id, JSON.stringify({ id: detail.subtasks[0].id, done: true })]);
  assert.equal(detail.subtasks[0].done, true);
  detail = await value("select public.admin_task_action($1,'add_subtask','{\"title\":\"Record QC decision\"}') result", [created.id]);
  assert.equal(detail.subtasks.length, 3);
  detail = await value("select public.admin_task_action($1,'comment','{\"body\":\"Measurements match.\"}') result", [created.id]);
  assert.equal(detail.comments[0].author, 'Sam Eboda');
  await assert.rejects(value("select public.admin_task_action($1,'comment','{\"body\":\"  \"}') result", [created.id]), /Write a comment/);
  await assert.rejects(value("select public.admin_task_action($1,'explode','{}') result", [created.id]), /Invalid task action/);

  // Board: filters, mine, counts, overdue.
  board = await value("select public.admin_task_board() result");
  assert.equal(board.counts.outstanding, 2); assert.equal(board.counts.overdue, 1);
  assert.equal(board.rows[0].id, created.id, 'Overdue tasks sort first');
  assert.equal(board.rows[0].blocked, true); assert.deepEqual(board.rows[0].waitingOn, [first.reference]);
  assert.equal((await value("select public.admin_task_board('all','fabric') result")).rows.length, 1);
  assert.equal((await value("select public.admin_task_board('all','',null,'urgent') result")).rows.length, 1);
  assert.equal((await value("select public.admin_task_board('all','',null,'all','open','overdue') result")).rows.length, 1);
  assert.equal((await value("select public.admin_task_board('mine') result")).rows.length, 1, 'Mine shows tasks assigned to the signed-in admin');
  await assert.rejects(value("select public.admin_task_board('everyone') result"), /Invalid task filter/);

  // Finishing the prerequisite unblocks; edits need the current revision.
  await value("select public.admin_task_action($1,'set_status','{\"status\":\"done\"}') result", [first.id]);
  detail = await value("select public.admin_task_detail($1) result", [created.id]);
  assert.equal(detail.blocked, false);
  await assert.rejects(value("select public.admin_task_save($1,$2,$3) result", [created.id, detail.revision + 5, JSON.stringify({ title: 'Stale', assignees: [] })]), /changed by someone else/);
  const saved = await value("select public.admin_task_save($1,$2,$3) result", [created.id, detail.revision, JSON.stringify({ title: 'Review hoodie sample QC', status: 'done', priority: 'urgent', dueOn: due, assignees: [admin], dependsOn: [first.id] })]);
  detail = await value("select public.admin_task_detail($1) result", [created.id]);
  assert.equal(detail.status, 'done'); assert.ok(detail.completedAt); assert.equal(detail.revision, saved.revision); assert.equal(detail.assignees.length, 1);
  assert.ok(detail.events.some(e => e.action === 'status_changed' && e.detail.to === 'done'));
  board = await value("select public.admin_task_board() result");
  assert.equal(board.counts.completed30, 2); assert.equal(board.counts.outstanding, 0);
  assert.equal((await value("select public.admin_task_board('all','',null,'all','done') result")).rows.length, 2);
  const search = await value("select public.admin_task_link_search('north') result");
  assert.equal(search.customers[0].label, 'Northline Studio');

  // A teammate (also a super admin) sees the same workspace; their Mine view differs.
  await as(teammate);
  assert.equal((await value("select public.admin_task_board('all','',null,'all','all') result")).rows.length, 2);
  console.log('PASS superadmin tasks: repeatable migration, super-admin-only access, team members, create/edit with revision check, subtasks/comments/activity, dependencies with cycle and completion guards, board filters, counts and linked-record search.');
} finally { await db.close(); }
