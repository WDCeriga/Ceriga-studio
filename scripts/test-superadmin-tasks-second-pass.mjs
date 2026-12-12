import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { testDatabase, asAccount } from './support/testDatabase.mjs';

const db = await testDatabase();
const admin = randomUUID(), teammate = randomUUID(), outsider = randomUUID();
const value = async (sql, args = []) => (await db.query(sql, args)).rows[0]?.result;
const as = id => asAccount(db, id, id === admin ? 'owner@ceriga.io' : id === teammate ? 'maya.chen@ceriga.io' : 'outsider@example.invalid');
const iso = days => new Date(Date.now() + days * 86400e3).toISOString().slice(0, 10);
try {
  await db.query("insert into auth.users(id,email) values($1,'owner@ceriga.io'),($2,'maya.chen@ceriga.io'),($3,'outsider@example.invalid')", [admin, teammate, outsider]);
  // Stand-in for Supabase Vault so the secret path is exercised.
  await db.exec(`reset role;create schema if not exists vault;create table if not exists vault.secrets(id uuid primary key default gen_random_uuid(),name text unique,secret text,description text);
    create or replace view vault.decrypted_secrets as select id,name,secret as decrypted_secret from vault.secrets;
    create or replace function vault.create_secret(p_secret text,p_name text,p_description text)returns uuid language sql as $$insert into vault.secrets(name,secret,description)values(p_name,p_secret,p_description) returning id$$;`);
  const first = await fs.readFile('supabase/migrations/20261208010000_superadmin_tasks.sql', 'utf8');
  const second = await fs.readFile('supabase/migrations/20261208020000_superadmin_tasks_second_pass.sql', 'utf8');
  await db.exec(first); await db.exec(second); await db.exec(second); // repeatable
  const secret = (await db.query("select secret from vault.secrets where name='task_reminders_secret'")).rows[0].secret;
  assert.ok(secret.length >= 32, 'Vault secret created once');
  assert.equal((await db.query("select count(*)::int n from vault.secrets")).rows[0].n, 1);
  assert.equal((await db.query("select count(*)::int n from cron.job where jobname='ceriga-task-reminders'")).rows[0].n, 1);
  assert.match((await db.query("select value#>>'{}' v from public.platform_settings where key='task_reminders_endpoint'")).rows[0].v, /functions\/v1\/task-reminders$/);
  assert.equal((await db.query("select public from storage.buckets where id='task-attachments'")).rows[0].public, false);

  await as(admin);
  // Repeat + reminder validation.
  await assert.rejects(value("select public.admin_task_save(null,null,$1) result", [JSON.stringify({ title: 'No deadline repeat', repeatUnit: 'week' })]), /deadline for a repeating task/);
  await assert.rejects(value("select public.admin_task_save(null,null,$1) result", [JSON.stringify({ title: 'No deadline reminder', remindOverdue: true })]), /deadline to send reminders/);
  await assert.rejects(value("select public.admin_task_save(null,null,$1) result", [JSON.stringify({ title: 'Bad unit', repeatUnit: 'year', dueOn: iso(3) })]), /repeat_check/);

  // Repeating weekly task: completing it creates the next one once.
  const weekly = await value("select public.admin_task_save(null,null,$1) result", [JSON.stringify({ title: 'Weekly supplier check', dueOn: '2026-12-10', startOn: '2026-12-08', repeatUnit: 'week', repeatEvery: 2, assignees: [teammate], subtasks: ['Call supplier'] })]);
  let detail = await value("select public.admin_task_detail($1) result", [weekly.id]);
  assert.equal(detail.repeatUnit, 'week'); assert.equal(detail.repeatEvery, 2);
  detail = await value("select public.admin_task_action($1,'toggle_subtask',$2) result", [weekly.id, JSON.stringify({ id: detail.subtasks[0].id, done: true })]);
  detail = await value("select public.admin_task_action($1,'set_status','{\"status\":\"done\"}') result", [weekly.id]);
  assert.ok(detail.nextTask, 'Next occurrence created');
  const next = await value("select public.admin_task_detail($1) result", [detail.nextTask.id]);
  assert.equal(next.dueOn, '2026-12-24'); assert.equal(next.startOn, '2026-12-22'); assert.equal(next.status, 'todo');
  assert.equal(next.subtasks[0].done, false, 'Checklist copied with ticks cleared'); assert.equal(next.assignees[0].id, teammate);
  await value("select public.admin_task_action($1,'set_status','{\"status\":\"in_progress\"}') result", [weekly.id]);
  await value("select public.admin_task_action($1,'set_status','{\"status\":\"done\"}') result", [weekly.id]);
  assert.equal((await db.query("select count(*)::int n from public.admin_tasks where title='Weekly supplier check'")).rows[0].n, 2, 'Re-completing does not duplicate');
  // Monthly via save also spawns.
  const monthly = await value("select public.admin_task_save(null,null,$1) result", [JSON.stringify({ title: 'Month-end review', dueOn: '2027-01-31', repeatUnit: 'month', status: 'done' })]);
  assert.equal((await value("select public.admin_task_detail($1) result", [monthly.id])).nextTask.reference.startsWith('TSK-'), true);
  assert.equal((await db.query("select due_on::text d from public.admin_tasks where title='Month-end review' and status='todo'")).rows[0].d, '2027-02-28', 'Month end clamps');

  // Reminders: due soon (1 day before) and overdue.
  const soon = await value("select public.admin_task_save(null,null,$1) result", [JSON.stringify({ title: 'Approve swatch', dueOn: iso(1), remindBeforeDays: 1, assignees: [admin, teammate] })]);
  const late = await value("select public.admin_task_save(null,null,$1) result", [JSON.stringify({ title: 'Chase invoice', dueOn: iso(-2), remindOverdue: true, assignees: [teammate] })]);
  await value("select public.admin_task_save(null,null,$1) result", [JSON.stringify({ title: 'No reminders', dueOn: iso(-2), assignees: [teammate] })]);
  // Only the service role with the right secret can claim.
  await assert.rejects(value("select public.admin_task_reminders_claim($1) result", [secret]), /permission denied/);
  await db.exec('reset role; set role service_role');
  await assert.rejects(value("select public.admin_task_reminders_claim('wrong-secret-wrong-secret-wrong-secret') result"), /Reminder access denied/);
  const claimed = await value("select public.admin_task_reminders_claim($1) result", [secret]);
  assert.equal(claimed.length, 3, 'Two assignees for due-soon, one for overdue');
  assert.ok(claimed.some(r => r.kind === 'overdue' && r.taskId === late.id && r.email === 'maya.chen@ceriga.io'));
  assert.ok(claimed.every(r => r.reference.startsWith('TSK-') && r.title));
  assert.equal((await value("select public.admin_task_reminders_claim($1) result", [secret])).length, 0, 'Claimed reminders are not handed out twice');
  const results = claimed.map((r, i) => ({ id: r.id, sent: i !== 0, error: i === 0 ? 'Email provider returned 500' : undefined }));
  assert.equal(await value("select public.admin_task_reminders_complete($1,$2) result", [secret, JSON.stringify(results)]), 3);
  const retry = await value("select public.admin_task_reminders_claim($1) result", [secret]);
  assert.equal(retry.length, 1, 'A failed send is retried'); assert.equal(retry[0].id, claimed[0].id);
  await value("select public.admin_task_reminders_complete($1,$2) result", [secret, JSON.stringify([{ id: retry[0].id, sent: true }])]);
  assert.equal(await value("select public.admin_task_queue_reminders() result"), 0, 'Each reminder is queued once per deadline');
  await db.exec('reset role');
  assert.equal((await db.query("select count(*)::int n from public.admin_task_reminders where status='sent'")).rows[0].n, 3);
  await as(admin);
  detail = await value("select public.admin_task_detail($1) result", [soon.id]);
  assert.equal(detail.reminders.length, 2); assert.ok(detail.reminders.every(r => r.status === 'sent'));
  assert.ok(detail.events.some(e => e.action === 'reminder_sent'));

  // Attachments: must be uploaded to the task's folder in the bucket first.
  const path = `${soon.id}/${randomUUID()}-swatch.pdf`;
  await assert.rejects(value("select public.admin_task_action($1,'add_attachment',$2) result", [soon.id, JSON.stringify({ path, name: 'swatch.pdf' })]), /Upload the file/);
  await assert.rejects(value("select public.admin_task_action($1,'add_attachment',$2) result", [soon.id, JSON.stringify({ path: `${late.id}/x.pdf`, name: 'x.pdf' })]), /Invalid attachment path/);
  await db.exec('reset role');
  await db.query("insert into storage.objects(bucket_id,name,owner,metadata) values('task-attachments',$1,$2,'{\"size\":2048,\"mimetype\":\"application/pdf\"}')", [path, admin]);
  await as(admin);
  detail = await value("select public.admin_task_action($1,'add_attachment',$2) result", [soon.id, JSON.stringify({ path, name: 'swatch.pdf' })]);
  assert.equal(detail.attachments.length, 1); assert.equal(detail.attachments[0].size, 2048); assert.equal(detail.attachments[0].mimeType, 'application/pdf');
  detail = await value("select public.admin_task_action($1,'remove_attachment',$2) result", [soon.id, JSON.stringify({ id: detail.attachments[0].id })]);
  assert.equal(detail.attachments.length, 0); assert.ok(detail.events.some(e => e.action === 'attachment_removed'));

  // Non-admins: refused, and cannot read the reminder outbox or attachments.
  await as(outsider);
  await assert.rejects(value("select public.admin_task_detail($1) result", [soon.id]), /Task access denied/);
  assert.equal((await db.query('select count(*)::int n from public.admin_task_reminders')).rows[0].n, 0);
  assert.equal((await db.query('select count(*)::int n from public.admin_task_attachments')).rows[0].n, 0);
  await assert.rejects(value("select public.admin_task_reminders_dispatch() result"), /permission denied/);
  console.log('PASS superadmin tasks second pass: repeatable migration with Vault secret, cron job and private bucket; repeating tasks (weekly/monthly, once, checklist reset); reminder queueing, secret-checked claim/complete, retry and no duplicates; attachments tied to uploaded objects; non-admin isolation.');
} finally { await db.close(); }
