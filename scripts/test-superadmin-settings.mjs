import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { testDatabase, asAccount } from './support/testDatabase.mjs';

// Settings: my profile, sessions, security events, workspace defaults, audit log and integrations (super admins only).
const db = await testDatabase();
const [admin, teammate, worker, outsider] = Array.from({ length: 4 }, randomUUID);
const email = id => id === admin ? 'owner@ceriga.io' : id === teammate ? 'maya.chen@ceriga.io' : id + '@example.invalid';
const value = async (sql, args = []) => (await db.query(sql, args)).rows[0]?.v;
const as = (id, session) => session
  ? db.exec('reset role').then(() => db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({ sub: id, email: email(id), role: 'authenticated', session_id: session })])).then(() => db.exec('set role authenticated'))
  : asAccount(db, id, email(id));
try {
  await db.exec(`create table if not exists auth.sessions(id uuid primary key default gen_random_uuid(),user_id uuid references auth.users(id) on delete cascade,created_at timestamptz default now(),updated_at timestamptz,refreshed_at timestamp,not_after timestamptz,user_agent text,ip inet)`);
  const migration = await readFile('supabase/migrations/20261208060000_superadmin_settings.sql', 'utf8');
  await db.exec(migration); await db.exec(migration); // repeatable
  for (const id of [admin, teammate, worker, outsider]) await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, email(id)]);
  await db.query("insert into public.profiles(id,email,full_name,role) values($1,$2,'Sam Eboda','brand'),($3,$4,'Maya Chen','brand'),($5,$6,'Ops Person','brand') on conflict(id) do update set full_name=excluded.full_name", [admin, email(admin), teammate, email(teammate), worker, email(worker)]);
  const [current, phone, other] = [randomUUID(), randomUUID(), randomUUID()];
  await db.query("insert into auth.sessions(id,user_id,user_agent,ip,refreshed_at,created_at) values($1,$4,'Chrome on Windows','10.0.0.1',now(),now()-interval '1 day'),($2,$4,'Safari on iPhone','10.0.0.2',now()-interval '4 days',now()-interval '9 days'),($3,$5,'Teammate laptop','10.0.0.3',now(),now())", [current, phone, other, admin, teammate]);

  // Non-admin isolation: every function is refused.
  for (const id of [worker, outsider]) {
    await as(id);
    for (const sql of ['select admin_my_profile() v', "select admin_my_profile_save('x') v", 'select admin_my_sessions() v', 'select admin_workspace_settings() v', "select admin_workspace_settings_save('{}') v", 'select admin_settings_audit_log() v', 'select admin_integrations_overview() v', "select admin_record_security_event('change_password') v"])
      await assert.rejects(value(sql), /Super admin access required/, sql);
    await assert.rejects(value('select admin_revoke_session($1) v', [phone]), /Super admin access required/);
    assert.equal((await db.query('select * from admin_settings_audit')).rows.length, 0, 'audit rows are private');
  }
  await as(outsider); await assert.rejects(value("select admin_settings_log('x_y_z','r') v"), /permission denied/);

  // Profile: read, save, validation.
  await as(admin, current);
  let profile = await value('select admin_my_profile() v');
  assert.deepEqual({ name: profile.name, email: profile.email, confirmed: profile.email_confirmed, zone: profile.timezone, changed: profile.password_changed_at }, { name: 'Sam Eboda', email: 'owner@ceriga.io', confirmed: true, zone: null, changed: null });
  profile = await value("select admin_my_profile_save('  Sam E.  ','Europe/Dublin') v");
  assert.equal(profile.name, 'Sam E.'); assert.equal(profile.timezone, 'Europe/Dublin');
  profile = await value("select admin_my_profile_save('Sam E.','') v"); assert.equal(profile.timezone, null, 'blank = workspace default');
  await assert.rejects(value("select admin_my_profile_save('   ') v"), /Display name/);
  await assert.rejects(value("select admin_my_profile_save('Sam','Mars/Olympus') v"), /valid timezone/);

  // Sessions: own sessions only, current first; current cannot be revoked; others can, once.
  let sessions = await value('select admin_my_sessions() v');
  assert.deepEqual(sessions.map(s => [s.user_agent, s.current]), [['Chrome on Windows', true], ['Safari on iPhone', false]]);
  await assert.rejects(value('select admin_revoke_session($1) v', [current]), /current session/);
  await assert.rejects(value('select admin_revoke_session($1) v', [other]), /Session not found/, "another person's session");
  sessions = await value('select admin_revoke_session($1) v', [phone]);
  assert.deepEqual(sessions.map(s => s.user_agent), ['Chrome on Windows']);
  await assert.rejects(value('select admin_revoke_session($1) v', [phone]), /Session not found/);
  await db.exec('reset role'); assert.equal((await db.query('select count(*)::int n from auth.sessions where id=$1', [other])).rows[0].n, 1); await as(admin, current);

  // Security events: allow-listed only; password change date comes back on the profile.
  await value("select admin_record_security_event('change_password') v");
  await assert.rejects(value("select admin_record_security_event('grant_superadmin') v"), /Unknown security event/);
  assert.ok((await value('select admin_my_profile() v')).password_changed_at);

  // Workspace: defaults first, then a validated save that logs only changed fields.
  let workspace = await value('select admin_workspace_settings() v');
  assert.deepEqual({ ...workspace, updated_at: undefined }, { name: 'Ceriga Operations', contactEmail: '', timezone: 'Europe/Dublin', language: 'en', currency: 'EUR', updated_at: undefined });
  const good = { name: 'Ceriga Operations', contactEmail: 'Operations@Example.com', timezone: 'Europe/London', language: 'en', currency: 'GBP' };
  workspace = await value('select admin_workspace_settings_save($1) v', [good]);
  assert.equal(workspace.contactEmail, 'operations@example.com'); assert.equal(workspace.timezone, 'Europe/London'); assert.ok(workspace.updated_at);
  await value('select admin_workspace_settings_save($1) v', [good]); // no changes → no new audit row
  for (const [patch, message] of [[{ name: '' }, /Workspace name/], [{ contactEmail: 'nope' }, /valid contact email/], [{ timezone: 'Nowhere' }, /valid timezone/], [{ language: 'de' }, /supported language/], [{ currency: 'CNY' }, /supported currency/]])
    await assert.rejects(value('select admin_workspace_settings_save($1) v', [{ ...good, ...patch }]), message);
  await assert.rejects(value("select admin_workspace_settings_save('[]') v"), /Invalid workspace settings/);

  // Audit log: settings + security + team events, newest first, filters and search.
  await db.exec('reset role');
  const role = (await db.query("insert into platform_worker_roles(name,permissions) values('Production reviewer','{}') returning id")).rows[0].id;
  await db.query("insert into platform_worker_audit(actor_id,action,subject_id,details,created_at) values($1,'revoke',null,$2,now()-interval '1 hour'),($1,'order_note',null,'{}',now()-interval '2 hours'),($1,'save_role',null,$3,now()-interval '40 days')", [teammate, JSON.stringify({ email: 'ops@example.com' }), JSON.stringify({ role_id: role })]);
  await as(admin, current);
  let log = await value('select admin_settings_audit_log() v');
  assert.deepEqual(log.rows.map(r => r.action), ['update_workspace', 'change_password', 'revoke_session', 'update_profile', 'update_profile', 'revoke'], 'newest first');
  assert.equal(log.total, 6, 'one workspace save (second had no changes), password, revoke, two profile saves, one invitation; the 40-day-old role save is outside 30 days');
  assert.equal(log.rows.filter(r => r.action === 'update_workspace').length, 1);
  assert.deepEqual(log.rows.find(r => r.action === 'update_workspace').details.fields.sort(), ['contactEmail', 'currency', 'timezone']);
  assert.equal(log.rows.find(r => r.action === 'revoke').record, 'ops@example.com');
  assert.equal(log.rows.find(r => r.action === 'revoke').actor_name, 'Maya Chen');
  assert.equal((await value("select admin_settings_audit_log('',$1) v", ['security'])).total, 2);
  assert.equal((await value("select admin_settings_audit_log('',$1) v", ['team'])).total, 1);
  assert.equal((await value("select admin_settings_audit_log('',$1,90) v", ['team'])).rows[1].record, 'Production reviewer');
  assert.equal((await value("select admin_settings_audit_log('ops@example') v")).total, 1);
  assert.equal((await value("select admin_settings_audit_log('nothing matches this') v")).total, 0);
  assert.equal((await value("select admin_settings_audit_log('',$1,30,2) v", ['all'])).rows.length, 0, 'empty second page');
  await assert.rejects(value("select admin_settings_audit_log('',$1) v", ['billing']), /Invalid audit query/);
  await assert.rejects(value("select admin_settings_audit_log('','all',3) v"), /Invalid audit query/);

  // Integrations overview.
  const integrations = await value('select admin_integrations_overview() v');
  assert.deepEqual(Object.keys(integrations).sort(), ['email', 'payments', 'shipping', 'taskReminders']);
  assert.equal(integrations.payments, false); assert.equal(integrations.shipping, false);

  // A second super admin sees the shared workspace but only their own profile and sessions.
  await as(teammate, other);
  assert.equal((await value('select admin_workspace_settings() v')).timezone, 'Europe/London');
  assert.equal((await value('select admin_my_profile() v')).name, 'Maya Chen');
  assert.deepEqual((await value('select admin_my_sessions() v')).map(s => s.user_agent), ['Teammate laptop']);

  // Wiring.
  await db.exec('reset role');
  const page = (await Promise.all(['src/app/pages/superadmin/SuperAdminSettings.tsx', 'src/app/pages/superadmin/settings/YouSections.tsx', 'src/app/pages/superadmin/settings/CerigaSections.tsx', 'src/app/pages/superadmin/settings/RecordsSections.tsx', 'src/app/lib/adminSettings.ts'].map(file => readFile(file, 'utf8')))).join('\n');
  for (const name of ['admin_my_profile_save', 'admin_my_sessions', 'admin_revoke_session', 'admin_workspace_settings_save', 'admin_settings_audit_log', 'admin_integrations_overview', 'saveAdminNotificationPreferences']) assert.match(page, new RegExp(name));
  const schema = await readFile('supabase/schema.sql', 'utf8');
  for (const name of ['admin_settings_audit_log', 'admin_workspace_settings_save', 'preferred_timezone']) assert.ok(schema.includes(name), `schema.sql includes ${name}`);
  console.log('Super admin settings database tests passed');
} finally {
  await db.close();
}
