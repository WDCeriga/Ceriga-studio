import {passwordRule,passwordInput} from './support/passwordControls.mjs';
import { localeMocks } from './support/localeMocks.mjs';
import assert from 'node:assert/strict'; import { readFile } from 'node:fs/promises'; import { transformWithEsbuild } from 'vite'; import * as React from 'react'; import * as Icons from 'lucide-react'; import { renderToStaticMarkup } from 'react-dom/server';

// Superadmin Settings (Figma "Superadmin · Refined" → Settings: My profile, Security, Notifications, Workspace, Integrations, Audit log)
// plus the Operations section that keeps the existing workflow, matching and currency tools.
// Hooks run against a plain state store so handlers can be called directly and the persisted calls checked.

/* ---------- Mocked data layer ---------- */
let calls = [], fail = {}, params = new URLSearchParams(), paramWrites = [];
const call = (name, ...args) => { calls.push([name, ...args]); if (fail[name]) return Promise.reject(Error(fail[name])); return null; };
const profile = { name: 'Aoife Byrne', email: 'aoife@ceriga.example', email_confirmed: true, language: 'en', timezone: null, password_changed_at: null };
const sessionRows = [
  { id: 's-here', user_agent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/131.0', ip: '10.0.0.1', created_at: '2026-12-01T09:00:00Z', last_active_at: '2026-12-08T09:00:00Z', current: true },
  { id: 's-phone', user_agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Safari/604.1', ip: null, created_at: '2026-11-20T09:00:00Z', last_active_at: '2026-12-02T09:00:00Z', current: false },
];
const prefs = () => Object.fromEntries(['orders', 'production', 'shipping', 'payments', 'messages', 'tasks'].map(key => [key, { inApp: true, email: false }]));
const workspace = { name: 'Ceriga Operations', contactEmail: '', timezone: 'Europe/Dublin', language: 'en', currency: 'EUR' };
let auditPage = { total: 2, page: 1, pageSize: 25, rows: [
  { id: 'a1', action: 'update_workspace', kind: 'settings', record: 'Workspace', actor_name: 'Aoife Byrne', created_at: '2026-12-07T10:00:00Z', details: {} },
  { id: 'a2', action: 'invite', kind: 'team', record: 'jamie@ceriga.example', actor_name: 'Aoife Byrne', created_at: '2026-12-06T10:00:00Z', details: {} },
] };
let factors = [], emailAvailable = false, alibabaStatus = { configured: false, reason: 'missing' };
const settingsDb = {
  loadAdminProfile: async () => call('loadAdminProfile') ?? { ...profile },
  saveAdminProfile: async (name, timezone) => call('saveAdminProfile', name, timezone) ?? { ...profile, name, timezone },
  loadAdminSessions: async () => call('loadAdminSessions') ?? sessionRows,
  revokeAdminSession: async id => call('revokeAdminSession', id) ?? sessionRows.filter(row => row.id !== id),
  recordSecurityEvent: async action => call('recordSecurityEvent', action),
  loadWorkspaceSettings: async () => call('loadWorkspaceSettings') ?? { ...workspace },
  saveWorkspaceSettings: async settings => call('saveWorkspaceSettings', settings) ?? { ...settings },
  loadAuditLog: async (...args) => call('loadAuditLog', ...args) ?? auditPage,
  loadIntegrations: async () => call('loadIntegrations') ?? { email: true, taskReminders: true, payments: false, shipping: false },
  deviceLabel: agent => !agent ? '' : /iPhone/.test(agent) ? 'Safari · iPhone' : 'Chrome · Windows',
};
const auth = {
  updateUser: async input => { calls.push(['updateUser', input]); return { error: fail.updateUser ? { message: fail.updateUser } : null }; },
  mfa: {
    listFactors: async () => ({ data: { totp: factors }, error: null }),
    enroll: async input => { calls.push(['enroll', input.factorType]); return { data: { id: 'f-new', totp: { qr_code: 'data:image/svg+xml;base64,AA==', secret: 'SECRET123' } }, error: null }; },
    challengeAndVerify: async input => { calls.push(['verify', input]); return { error: fail.verify ? { message: fail.verify } : null }; },
    unenroll: async input => { calls.push(['unenroll', input.factorId]); return { error: null }; },
  },
};
const el = React.createElement;
const imports = {'../../components/superadmin/AiBudgetPanel':{AiBudgetPanel:()=>el('section',null,'AI provider budget')},'../../lib/passwordRule':passwordRule,'../../components/PasswordInput':passwordInput,
  ...localeMocks, 'lucide-react': Icons,
  'react-router': { Link: ({ to, children, ...p }) => el('a', { ...p, href: to }, children), useSearchParams: () => [params, next => { paramWrites.push(next); params = new URLSearchParams(next); }] },
  '../../components/superadmin/MatchingSettings': { MatchingSettings: () => el('section', null, 'Matching settings panel') },
  '../../components/superadmin/WorkflowHealth': { WorkflowHealth: () => el('section', null, 'Workflow health panel') },
  '../../components/superadmin/CurrencyReviewQueue': { CurrencyReviewQueue: () => el('section', null, 'Currency review queue panel') },
  '../../components/Money': { AccountCurrencySettings: () => el('div', null, 'Account currency panel') },
  '../../components/ConfirmDialog': { ConfirmDialog: ({ open, title, description, confirmLabel, onConfirm }) => open ? el('div', { role: 'alertdialog' }, title, ' ', description, el('button', { type: 'button', onClick: onConfirm }, confirmLabel)) : null },
  '../../components/ui/switch': { Switch: ({ checked, disabled, onCheckedChange, ...p }) => el('button', { type: 'button', role: 'switch', 'aria-checked': String(checked), disabled, 'aria-label': p['aria-label'], onClick: () => onCheckedChange(!checked) }) },
  '../../components/ui/dialog': { Dialog: ({ children }) => el('div', { role: 'dialog' }, children), DialogContent: ({ children }) => el('div', null, children), DialogHeader: ({ children }) => el('div', null, children), DialogFooter: ({ children }) => el('div', null, children), DialogTitle: ({ children }) => el('h2', null, children), DialogDescription: ({ children }) => el('p', null, children) },
  '../../lib/supabaseClient': { getSupabase: () => ({ auth }) },
  '../../lib/alibabaChat': { getAlibabaConnectionStatus: async () => { calls.push(['alibaba']); if (fail.alibaba) throw Error(fail.alibaba); return alibabaStatus; } },
  '../../lib/adminNotifications': {
    notificationCategories: ['orders', 'production', 'shipping', 'payments', 'messages', 'tasks'],
    loadAdminNotifications: async (...args) => call('loadAdminNotifications', ...args) ?? { items: [], preferences: prefs(), emailAvailable, unread: 0, actionCount: 0, total: 0 },
    saveAdminNotificationPreferences: async next => call('saveAdminNotificationPreferences', next) ?? next,
  },
  '../../lib/adminSettings': settingsDb,
};

/* ---------- Plain hook store ---------- */
let hook = 0, refIndex = 0, states = {}, refs = [], effects = [];
imports.react = { ...React,
  useState: initial => { const i = hook++; if (!(i in states)) states[i] = initial; return [states[i], value => { states[i] = typeof value === 'function' ? value(states[i]) : value; }]; },
  useRef: initial => { const i = refIndex++; return refs[i] || (refs[i] = { current: initial }); },
  useEffect: effect => { effects.push(effect); },
};
const path = 'src/app/pages/superadmin/SuperAdminSettings.tsx', m = { exports: {} };
new Function('React', 'require', 'module', 'exports', (await transformWithEsbuild(await readFile(path, 'utf8'), path, { format: 'cjs', target: 'es2022' })).code)(React, n => n.endsWith('.css') ? {} : (n in imports ? imports[n] : (() => { throw Error('Unexpected import ' + n); })()), m, m.exports);
const page = m.exports;

const flush = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms)).then(() => new Promise(resolve => setTimeout(resolve, 0)));
let Current;
const reset = () => { hook = 0; refIndex = 0; effects = []; };
const html = () => { reset(); return renderToStaticMarkup(el(Current)); };
// Expands function components so handlers inside Head/Card/Modal can be called directly.
const expand = node => Array.isArray(node) ? node.map(expand) : node && typeof node === 'object' && node.props ? typeof node.type === 'function' ? expand(node.type(node.props)) : { type: node.type, props: { ...node.props, children: expand(node.props.children) } } : node;
const nodes = () => { reset(); const all = [], walk = n => { if (Array.isArray(n)) n.forEach(walk); else if (n && typeof n === 'object' && n.props) { all.push(n); walk(n.props.children); } }; walk(expand(el(Current))); return all; };
const text = n => Array.isArray(n) ? n.map(text).join('') : n == null || typeof n === 'boolean' ? '' : typeof n === 'object' ? text(n.props?.children) : String(n);
const button = label => { const found = nodes().find(n => n.type === 'button' && (text(n).trim() === label || n.props['aria-label'] === label)); assert.ok(found, 'button ' + label); return found.props; };
const field = label => { const found = nodes().find(n => n.type === 'label' && text(n).startsWith(label)); assert.ok(found, 'field ' + label); const input = []; const walk = c => { if (Array.isArray(c)) c.forEach(walk); else if (c?.props) { if (c.type === 'input' || c.type === 'select') input.push(c.props); walk(c.props.children); } }; walk(found.props.children); return input[0]; };
const type = (label, value) => field(label).onChange({ target: { value } });
const submit = () => nodes().find(n => n.type === 'form').props.onSubmit({ preventDefault() {} });
async function mount(Component, wait = 0) { Current = Component; states = {}; refs = []; calls = []; html(); const first = effects; first.forEach(effect => effect()); await flush(wait); return html(); }
async function rerunEffects(wait = 0) { html(); effects.forEach(effect => effect()); await flush(wait); return html(); }

/* ---------- 1. Shell: in-page settings menu (Figma Settings sidebar) ---------- */
Current = page.SuperAdminSettings; states = {};
let out = html();
assert.match(out, /aria-label="Settings sections"/); assert.match(out, /href="\/superadmin"[^>]*>.*Back to workspace/); assert.match(out, />Personal</); assert.match(out, />Administration</);
for (const label of ['My profile', 'Security', 'Notifications', 'Workspace', 'Integrations', 'Operations', 'Audit log']) assert.match(out, new RegExp('se-nav-link"[^>]*>' + label + '<'));
assert.match(out, /aria-current="page">My profile</, 'profile is the default section'); assert.match(out, /href="\/superadmin\/workers"[^>]*>Team &amp; roles/);
assert.match(out, /Settings<span aria-hidden="true"> \/ <\/span>My profile/); assert.match(out, /Update your personal details and display preferences\./);
params = new URLSearchParams('section=audit'); states = {}; out = html(); assert.match(out, /aria-current="page">Audit log</); assert.match(out, /Review changes to access, settings and connected services\./);
params = new URLSearchParams('section=bogus'); states = {}; out = html(); assert.match(out, /aria-current="page">My profile</, 'unknown sections fall back to My profile');
paramWrites = []; states = {}; button('Security').onClick(); states = {}; button('My profile').onClick(); assert.deepEqual(paramWrites, [{ section: 'security' }, {}]);
params = new URLSearchParams();

/* ---------- 2. My profile ---------- */
Current = page.ProfileSection; states = {}; out = html(); assert.match(out, /role="status"[^>]*>Loading…/);
out = await mount(page.ProfileSection);
assert.match(out, /Personal details/); assert.match(out, /Used to identify you in assignments and activity\./); assert.match(out, /value="Aoife Byrne"/);
assert.match(out, /readonly="" aria-readonly="true" value="aoife@ceriga\.example"/); assert.match(out, /Change your sign-in email from Security\./);
assert.match(out, /These preferences apply to your account\./); assert.match(out, /Use workspace default/); assert.match(out, /Europe\/Dublin|Europe\/London/); assert.match(out, /Account currency panel/);
assert.match(out, /<button type="button" class="sa-btn sa-btn-primary" disabled="">Save changes/, 'nothing to save until edited');
type('Display name', '   '); out = html(); assert.doesNotMatch(out, /primary" disabled="">Save/); await button('Save changes').onClick(); await flush(); out = html();
assert.match(out, /role="alert"[^>]*><span>Enter a display name\./); assert.equal(calls.filter(c => c[0] === 'saveAdminProfile').length, 0, 'blank names are not saved');
type('Display name', 'Aoife B.'); type('Timezone', 'Europe/Paris'); calls = []; button('Save changes').onClick(); assert.match(html(), /primary" disabled="">Saving…/, 'disabled while saving'); await flush(); out = html();
assert.deepEqual(calls.filter(c => c[0] === 'saveAdminProfile'), [['saveAdminProfile', 'Aoife B.', 'Europe/Paris']], 'one save with the edited values');
assert.match(out, /role="status" class="se-notice">Changes saved\./); assert.match(out, /primary" disabled="">Save changes/, 'saved values become the baseline');
type('Display name', 'Kept draft'); fail = { saveAdminProfile: 'Display name is too long' }; button('Save changes').onClick(); await flush(); out = html();
assert.match(out, /Display name is too long/); assert.match(out, /value="Kept draft"/, 'failed saves keep the draft'); assert.doesNotMatch(out, /Changes saved/);
fail = { loadAdminProfile: 'Super admin access required' }; out = await mount(page.ProfileSection);
assert.match(out, /Super admin access required/); assert.doesNotMatch(out, /Personal details/, 'no demo data when the read fails'); assert.match(out, />Try again</);
fail = {}; button('Try again').onClick(); out = await rerunEffects(); assert.match(out, /value="Aoife Byrne"/, 'retry reloads the profile');

/* ---------- 3. Security ---------- */
out = await mount(page.SecuritySection);
assert.match(out, /Sign-in security/); assert.match(out, /No change recorded yet/); assert.match(out, /Not set up/); assert.match(out, /aoife@ceriga\.example · Verified/);
assert.match(out, /Chrome · Windows/); assert.match(out, /Current session/); assert.match(out, /Safari · iPhone/); assert.match(out, /Last active 2 December 2026/);
assert.equal((out.match(/>Revoke session</g) || []).length, 1, 'the current session cannot be revoked here');
button('Revoke session').onClick(); out = html(); assert.match(out, /role="alertdialog"[^>]*>Sign out this device\? Safari · iPhone will need to sign in again\./);
calls = []; nodes().find(n => n.type === 'button' && text(n) === 'Revoke session' && !n.props.className).props.onClick(); await flush(); out = html();
assert.deepEqual(calls, [['revokeAdminSession', 's-phone']]); assert.doesNotMatch(out, /Safari · iPhone/); assert.match(out, /Session revoked\./); assert.doesNotMatch(out, /alertdialog/);
states[0] = { ...profile, password_changed_at: '2026-11-03T10:00:00Z', email_confirmed: false }; out = html(); assert.match(out, /Last changed 3 November 2026/); assert.match(out, /Not verified/);
fail = { loadAdminSessions: 'Session list unavailable' }; out = await mount(page.SecuritySection); assert.match(out, /Session list unavailable/); assert.doesNotMatch(out, /No active sessions found/); fail = {};
calls = []; states[1] = []; out = html(); assert.match(out, /Session list unavailable/);
out = await mount(page.SecuritySection); states[1] = []; out = html(); assert.match(out, /No active sessions found\./);

// Change password dialog.
out = await mount(page.SecuritySection); button('Change password').onClick(); out = html();
assert.match(out, /role="dialog"/); assert.match(out, /Use at least 8 characters\. You stay signed in on this device\./); assert.match(out, /type="submit"[^>]*disabled=""[^>]*>Update password/);
type('New password', 'Strong-password-123'); type('Confirm new password', 'Strong-password-123'); calls=[]; submit(); await flush(); assert.deepEqual(calls, [], 'changing a password requires the current password');
type('Current password', 'Current-password-123'); type('New password', 'short'); type('Confirm new password', 'short'); out = html(); assert.match(out, /role="alert"[^>]*>Use at least 8 characters and add/);
type('New password', 'Strong-password-123'); type('Confirm new password', 'different1'); out = html(); assert.match(out, /The passwords do not match\./);
type('Confirm new password', 'Strong-password-123'); fail = { updateUser: 'New password should be different from the old password.' }; calls = []; submit(); await flush(); out = html();
assert.deepEqual(calls, [['updateUser', { password: 'Strong-password-123', current_password: 'Current-password-123' }]], 'no audit event when the password change fails'); assert.match(out, /New password should be different/); assert.match(out, /role="dialog"/);
fail = {}; calls = []; submit(); await flush(); out = html();
assert.deepEqual(calls.slice(0, 2), [['updateUser', { password: 'Strong-password-123', current_password: 'Current-password-123' }], ['recordSecurityEvent', 'change_password']]); assert.doesNotMatch(out, /role="dialog"/); assert.match(out, /Password changed\./);

// Change email dialog.
out = await mount(page.SecuritySection); button('Change email').onClick(); out = html(); assert.match(out, /You sign in with aoife@ceriga\.example/);
type('New email', 'AOIFE@ceriga.example'); out = html(); assert.match(out, /type="submit"[^>]*disabled=""[^>]*>Send confirmation/, 'the same email cannot be requested');
type('New email', 'aoife.byrne@ceriga.example'); calls = []; submit(); await flush(); out = html();
assert.deepEqual(calls.slice(0, 2), [['updateUser', { email: 'aoife.byrne@ceriga.example' }], ['recordSecurityEvent', 'change_email']]); assert.match(out, /Check your inbox to confirm the new email\./);

// Two-factor: enrol then verify; remove when enabled.
out = await mount(page.SecuritySection); button('Manage 2FA').onClick(); out = html(); assert.match(out, /Add an authenticator app/);
calls = []; submit(); await flush(); out = html(); assert.deepEqual(calls, [['enroll', 'totp']]); assert.match(out, /<img class="se-qr" src="data:image\/svg\+xml;base64,AA=="/); assert.match(out, /SECRET123/);
assert.match(out, /type="submit"[^>]*disabled=""[^>]*>Verify code/); type('6-digit code', '12a3456'); out = html(); assert.match(out, /value="123456"/, 'only digits are kept');
fail = { verify: 'Invalid TOTP code entered' }; calls = []; submit(); await flush(); out = html(); assert.match(out, /Invalid TOTP code entered/); assert.equal(calls.some(c => c[0] === 'recordSecurityEvent'), false);
fail = {}; calls = []; submit(); await flush(); out = html(); assert.deepEqual(calls.slice(0, 2), [['verify', { factorId: 'f-new', code: '123456' }], ['recordSecurityEvent', 'enable_2fa']]); assert.match(out, /Two-factor authentication is on\./);
factors = [{ id: 'f-1', status: 'verified', friendly_name: 'Ceriga 2026-12-01' }, { id: 'f-2', status: 'unverified' }];
out = await mount(page.SecuritySection); assert.match(out, /Authenticator app enabled/); button('Manage 2FA').onClick(); out = html(); assert.match(out, /Ceriga 2026-12-01/); assert.doesNotMatch(out, /f-2/);
calls = []; button('Remove').onClick(); await flush(); out = html(); assert.deepEqual(calls.slice(0, 2), [['unenroll', 'f-1'], ['recordSecurityEvent', 'disable_2fa']]); assert.match(out, /Two-factor authentication removed\./);
factors = [];

/* ---------- 4. Notifications (shared with the notification centre) ---------- */
out = await mount(page.NotificationsSection);
assert.deepEqual(calls[0], ['loadAdminNotifications', 1, 'newest']); assert.match(out, /Delivery channels/); assert.match(out, /Choose how you receive each category of notifications\./);
for (const label of ['Orders &amp; customer requests', 'Production &amp; QC', 'Shipping updates', 'Payments', 'Messages', 'Task reminders']) assert.match(out, new RegExp('<th scope="row">' + label + '</th>'));
assert.equal((out.match(/disabled="" aria-label="Email notifications for [^"]+"/g) || []).length, 6, 'email switches stay off until email by category exists');
assert.match(out, /Email by category is not set up yet/); assert.match(out, /primary" disabled="">Save changes/);
button('In-app notifications for Shipping updates').onClick(); out = html(); assert.match(out, /aria-checked="false"[^>]*aria-label="In-app notifications for Shipping updates"/);
calls = []; button('Save changes').onClick(); await flush(); out = html();
assert.equal(calls[0][0], 'saveAdminNotificationPreferences'); assert.equal(calls[0][1].shipping.inApp, false); assert.equal(calls[0][1].orders.inApp, true); assert.match(out, /Changes saved\./);
button('In-app notifications for Messages').onClick(); fail = { saveAdminNotificationPreferences: 'Notification preferences could not be saved' }; button('Save changes').onClick(); await flush(); out = html();
assert.match(out, /Notification preferences could not be saved/); assert.match(out, /aria-checked="false"[^>]*aria-label="In-app notifications for Messages"/, 'draft kept after a failed save'); fail = {};
emailAvailable = true; out = await mount(page.NotificationsSection); assert.doesNotMatch(out, /disabled="" aria-label="Email notifications for Payments"/); assert.match(out, /Task reminder timing is set on each task/); emailAvailable = false;
fail = { loadAdminNotifications: 'Super admin access required' }; out = await mount(page.NotificationsSection); assert.match(out, /Super admin access required/); assert.doesNotMatch(out, /Delivery channels/); fail = {};

/* ---------- 5. Workspace ---------- */
out = await mount(page.WorkspaceSection);
assert.match(out, /Workspace details/); assert.match(out, /Shown to internal team members\./); assert.match(out, /value="Ceriga Operations"/); assert.match(out, /Operations contact email/);
assert.match(out, /Regional defaults/); assert.match(out, /Used when a member has no personal override\./); assert.match(out, /Reporting currency does not change order or payment currencies\./);
assert.match(out, /<option value="zh-CN" lang="zh-CN">简体中文<\/option>/); assert.match(out, /<option value="GBP">GBP<\/option>/); assert.doesNotMatch(out, /<option value="CNY"/, 'only supported currencies');
type('Workspace name', 'Ceriga Ops'); type('Operations contact email', 'ops@ceriga.example'); type('Reporting currency', 'USD'); calls = []; button('Save changes').onClick(); await flush(); out = html();
assert.deepEqual(calls, [['saveWorkspaceSettings', { ...workspace, name: 'Ceriga Ops', contactEmail: 'ops@ceriga.example', currency: 'USD' }]]); assert.match(out, /Changes saved\./); assert.match(out, /primary" disabled="">Save changes/);
type('Operations contact email', 'not-an-email'); fail = { saveWorkspaceSettings: 'Enter a valid contact email' }; button('Save changes').onClick(); await flush(); out = html();
assert.match(out, /Enter a valid contact email/); assert.match(out, /value="not-an-email"/); fail = {};
fail = { loadWorkspaceSettings: 'Super admin access required' }; out = await mount(page.WorkspaceSection); assert.match(out, /Super admin access required/); assert.doesNotMatch(out, /Workspace details/); fail = {};

/* ---------- 6. Integrations ---------- */
out = await mount(page.IntegrationsSection);
assert.match(out, /Connected services/); assert.match(out, /Check status before changing a connection\./);
for (const label of ['Outbound email', 'Alibaba', 'Payments', 'Shipping &amp; tracking']) assert.match(out, new RegExp('<strong>' + label + '</strong>'));
assert.match(out, /Used for invitations and task reminders\./); assert.match(out, /Payment provider connection and webhook health\./); assert.match(out, /Carrier connection settings\./);
assert.equal((out.match(/class="se-state">Connected</g) || []).length, 1); assert.equal((out.match(/class="se-state">Not connected</g) || []).length, 3);
assert.match(out, /Manage →/); assert.match(out, /Team &amp; roles controls who can manage connected services\./); assert.doesNotMatch(out, /se-service-detail/);
states[3] = 'email'; out = html(); assert.match(out, /An email provider key is saved on the server/); assert.match(out, /Task reminder emails are scheduled hourly\./); assert.match(out, /aria-expanded="true">Close</);
states[3] = 'alibaba'; out = html(); assert.match(out, /href="https:\/\/developer\.alibaba\.com"[^>]*>developer\.alibaba\.com/); assert.match(out, /href="\/superadmin\/messages"/);
states[3] = 'payments'; out = html(); assert.match(out, /Payments are confirmed manually on each order\./); assert.doesNotMatch(out, />Connect</, 'no fake connect button');
fail = { alibaba: 'Edge Function unavailable' }; out = await mount(page.IntegrationsSection); assert.match(out, /role="alert">Check failed</); assert.match(out, /Connected</, 'other services still load'); fail = {};
fail = { loadIntegrations: 'Super admin access required' }; out = await mount(page.IntegrationsSection); assert.match(out, /Super admin access required/); assert.match(out, /class="se-state">Checking…<\/span>/); fail = {};
calls = []; button('Try again').onClick(); await flush(); out = html(); assert.equal(calls.filter(c => c[0] === 'loadIntegrations').length, 1); assert.doesNotMatch(out, /Super admin access required/);

/* ---------- 7. Operations keeps the existing tools; history loads only when opened ---------- */
out = await mount(page.OperationsSection);
assert.match(out, /Workflow health panel/); assert.match(out, /Matching settings panel/); assert.match(out, /Currency review history/); assert.doesNotMatch(out, /Currency review queue panel/);
states[0] = true; out = html(); assert.match(out, /Currency review queue panel/);

/* ---------- 8. Audit log ---------- */
out = await mount(page.AuditSection, 250);
assert.deepEqual(calls[0], ['loadAuditLog', '', 'all', 30, 1]);
assert.match(out, /placeholder="Search actor, event or record"/); assert.match(out, /<option value="all" selected="">All event types/); assert.match(out, /<option value="30" selected="">Last 30 days/);
assert.match(out, /<th scope="row">Updated workspace settings<\/th><td>Aoife Byrne<\/td><td>Workspace<\/td>/); assert.match(out, /<th scope="row">Sent invitation<\/th>/); assert.match(out, /jamie@ceriga\.example/);
assert.match(out, /2 workspace audit events/); assert.match(out, /disabled="">← Previous/); assert.match(out, /disabled="">Next →/);
assert.equal(page.eventLabel('future_action'), 'Future action', 'unknown events stay readable');
nodes().find(n => n.type === 'select' && n.props['aria-label'] === 'Event type').props.onChange({ target: { value: 'security' } }); calls = []; out = await rerunEffects(250); assert.deepEqual(calls[0], ['loadAuditLog', '', 'security', 30, 1]);
auditPage = { total: 60, page: 1, pageSize: 25, rows: auditPage.rows }; out = await rerunEffects(250); assert.doesNotMatch(out, /disabled="">Next →/);
calls = []; button('Next →').onClick(); out = await rerunEffects(250); assert.deepEqual(calls[0], ['loadAuditLog', '', 'security', 30, 2]);
nodes().find(n => n.type === 'input' && n.props.type === 'search').props.onChange({ target: { value: 'jamie' } }); calls = []; out = await rerunEffects(250); assert.deepEqual(calls[0], ['loadAuditLog', 'jamie', 'security', 30, 1], 'filters reset to page 1');
auditPage = { total: 0, page: 1, pageSize: 25, rows: [] }; out = await rerunEffects(250); assert.match(out, /No events match these filters\./); assert.match(out, /0 workspace audit events/);
out = await mount(page.AuditSection, 250); assert.match(out, /No events in this period\./);
fail = { loadAuditLog: 'Super admin access required' }; out = await mount(page.AuditSection, 250); assert.match(out, /role="alert"[^>]*><span>Super admin access required/); assert.doesNotMatch(out, /<table/); fail = {};

console.log('PASS settings UI: in-page menu and section routing, profile save/validation/failure, password/email/2FA flows with audit events, session revoke, shared notification preferences, workspace defaults, integration statuses without fake connections, lazy currency history, audit filters, paging, empty and error states.');
