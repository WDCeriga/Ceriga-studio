import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { testDatabase, asAccount } from './support/testDatabase.mjs';

// Team & roles: owners row (super admins only) and per-member access activity from the worker audit log.
const db = await testDatabase();
const admin = randomUUID(), teammate = randomUUID(), worker = randomUUID(), outsider = randomUUID();
const value = async (sql, args = []) => (await db.query(sql, args)).rows[0]?.result;
const emails = { [admin]: 'owner@ceriga.io', [teammate]: 'maya.chen@ceriga.io', [worker]: 'aoife@example.invalid', [outsider]: 'outsider@example.invalid' };
const as = id => asAccount(db, id, emails[id]);
try {
  await db.query('insert into auth.users(id,email) values($1,$2),($3,$4),($5,$6),($7,$8)', [admin, emails[admin], teammate, emails[teammate], worker, emails[worker], outsider, emails[outsider]]);
  await db.query("insert into public.profiles(id,email,full_name,role) values($1,$2,'Sam Eboda','brand'),($3,$4,'','brand'),($5,$6,'Aoife Byrne','brand'),($7,$8,'Out Sider','brand') on conflict(id) do update set full_name=excluded.full_name",
    [admin, emails[admin], teammate, emails[teammate], worker, emails[worker], outsider, emails[outsider]]);
  const migration = await fs.readFile('supabase/migrations/20261208030000_superadmin_team_overview.sql', 'utf8');
  await db.exec(migration); await db.exec(migration); // repeatable

  const [ops, finance] = (await db.query(`insert into public.platform_worker_roles(name,permissions) values('Operations admin','{"orders.view":"all"}'),('Finance','{"reports.view":"all"}') returning id`)).rows.map(row => row.id);
  await db.query('insert into public.platform_workers(user_id,role_id) values($1,$2)', [worker, ops]);

  // Non-admins: refused, nothing leaks.
  await as(outsider);
  await assert.rejects(value('select public.platform_team_owners() result'), /Super admin access required/);
  await assert.rejects(value('select public.platform_worker_activity($1) result', [worker]), /Worker management access denied/);

  // Owners: allowlisted accounts only, the caller first, profile name or email fallback.
  await as(admin);
  const owners = await value('select public.platform_team_owners() result');
  assert.deepEqual(owners.map(owner => owner.email), ['owner@ceriga.io', 'maya.chen@ceriga.io']);
  assert.equal(owners[0].is_you, true); assert.equal(owners[0].name, 'Sam Eboda');
  assert.equal(owners[1].is_you, false); assert.equal(owners[1].name, 'maya.chen');
  assert.ok(!owners.some(owner => owner.email === emails[outsider] || owner.email === emails[worker]));

  // Activity: empty first, then real changes made through the existing management function.
  assert.deepEqual(await value('select public.platform_worker_activity($1) result', [worker]), []);
  await assert.rejects(value('select public.platform_worker_activity($1) result', [outsider]), /Worker not found/);
  await assert.rejects(value('select public.platform_worker_activity(null) result'), /Worker not found/);
  await value("select public.platform_worker_manage('change_role',$1) result", [JSON.stringify({ user_id: worker, revision: 1, role_id: finance })]);
  await value("select public.platform_worker_manage('suspend',$1) result", [JSON.stringify({ user_id: worker, revision: 2 })]);
  await db.query("reset role");
  await db.query("insert into public.platform_worker_audit(actor_id,action,subject_id,created_at) values($1,'accept_invitation',$2,now()-interval '3 days'),($3,'order_note',$1,now())", [worker, randomUUID(), admin]);
  await as(admin);
  const activity = await value('select public.platform_worker_activity($1) result', [worker]);
  assert.deepEqual(activity.map(item => item.action), ['suspend', 'change_role', 'accept_invitation'], 'newest first, unrelated audit rows excluded');
  assert.equal(activity[1].role_name, 'Finance'); assert.equal(activity[1].actor_name, 'Sam Eboda');
  assert.equal(activity[2].actor_name, 'Aoife Byrne');

  // A worker's own role decides access: without workers.view the activity is refused.
  await db.query("update public.platform_workers set status='active' where user_id=$1", [worker]);
  await as(worker);
  await assert.rejects(value('select public.platform_worker_activity($1) result', [worker]), /Worker management access denied/);
  await assert.rejects(value('select public.platform_team_owners() result'), /Super admin access required/);

  // The page reads both functions and keeps the worker portal on its own view.
  const page = await fs.readFile('src/app/pages/superadmin/SuperAdminTeam.tsx', 'utf8');
  assert.match(page, /platform_team_owners/); assert.match(page, /platform_worker_activity/);
  const routes = await fs.readFile('src/app/pages/superadmin/SuperAdminWorkers.tsx', 'utf8');
  assert.match(routes, /SuperAdminTeam rolesView/);
  const schema = await fs.readFile('supabase/schema.sql', 'utf8');
  assert.match(schema, /function public\.platform_worker_activity\(p_user uuid\)/);
  console.log('PASS team owners (super admin only), member activity from the audit log, worker isolation, empty and missing-member cases');
} finally {
  await db.close();
}
