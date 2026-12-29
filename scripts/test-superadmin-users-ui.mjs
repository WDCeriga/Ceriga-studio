import { localeMocks } from './support/localeMocks.mjs';
import assert from 'node:assert/strict'; import { readFile } from 'node:fs/promises'; import { transformWithEsbuild } from 'vite'; import * as React from 'react'; import * as Icons from 'lucide-react'; import { renderToStaticMarkup } from 'react-dom/server';

// Superadmin Users (Figma "Superadmin · Refined" → Users-Directory, Users-Overview, Users-Activity, Users-Edit-profile, Users-Manage-access).
// Hooks run against a plain state store so handlers can be called directly and the persisted calls checked.

/* ---------- 1. Data layer: RPC names, arguments, errors and cache invalidation ---------- */
let rpcCalls = [], rpcResult = { data: { ok: true }, error: null }, invalidations = 0;
const load = async (path, imports) => {
  const m = { exports: {} };
  new Function('React', 'require', 'module', 'exports', (await transformWithEsbuild(await readFile(path, 'utf8'), path, { format: 'cjs', target: 'es2022' })).code)(React, n => n.endsWith('.css') ? {} : (n in imports ? imports[n] : (() => { throw Error('Unexpected import ' + n + ' in ' + path); })()), m, m.exports);
  return m.exports;
};
const lib = await load('src/app/lib/adminUsers.ts', {
  './supabaseClient': { getSupabase: () => ({ rpc: async (name, args) => { rpcCalls.push([name, args]); return rpcResult; } }) },
  './superadminDb': { invalidateSuperadminReads: () => { invalidations++; } },
});
await lib.loadUserDirectory({ search: 'maya', status: 'suspended', country: 'Ireland', activity: 'with_orders', sort: 'orders', page: 2 });
assert.deepEqual(rpcCalls.pop(), ['admin_users_directory', { p_search: 'maya', p_status: 'suspended', p_country: 'Ireland', p_activity: 'with_orders', p_sort: 'orders', p_page: 2 }]);
await lib.loadUserRecord('u1'); assert.deepEqual(rpcCalls.pop(), ['admin_user_record', { p_user: 'u1' }]);
await lib.loadUserActivity('u1'); assert.deepEqual(rpcCalls.pop(), ['admin_user_activity', { p_user: 'u1', p_page: 1 }]);
assert.equal(invalidations, 0, 'reads do not clear the superadmin cache');
await lib.updateUserProfile('u1', 'Maya', 'Northline', 'Ireland'); assert.deepEqual(rpcCalls.pop(), ['admin_user_update_profile', { p_user: 'u1', p_name: 'Maya', p_brand: 'Northline', p_country: 'Ireland' }]);
await lib.setUserAccess('u1', true, 'Chargeback'); assert.deepEqual(rpcCalls.pop(), ['admin_user_set_access', { p_user: 'u1', p_suspend: true, p_reason: 'Chargeback' }]);
await lib.adjustUserCredits('u1', -5); assert.deepEqual(rpcCalls.pop(), ['admin_user_adjust_credits', { p_user: 'u1', p_delta: -5 }]);
await lib.setUserRole('u1', 'worker'); assert.deepEqual(rpcCalls.pop(), ['admin_user_set_role', { p_user: 'u1', p_role: 'worker' }]);
assert.equal(invalidations, 4, 'every write clears the superadmin cache');
rpcResult = { data: null, error: { message: 'Super admin access required' } };
await assert.rejects(lib.loadUserRecord('u1'), { message: 'Super admin access required' }, 'database errors reach the page');
await assert.rejects(lib.setUserRole('u1', 'brand'), { message: 'Super admin access required' }); assert.equal(invalidations, 5, 'failed writes still clear the cache');
assert.equal(lib.emailDraftLink([' Maya@Example.com', 'maya@example.com', 'leo@example.com', ''], ' Hello ', ' Body '), 'mailto:?bcc=maya%40example.com%2Cleo%40example.com&subject=Hello&body=Body', 'recipients are de-duplicated into BCC');
assert.equal(lib.emailDraftLink(['a@example.com'], 'Hi', 'x'.repeat(2000)), null, 'over-long drafts are refused');
console.log('PASS users data layer: RPC names and arguments, errors surface, writes clear the cache, BCC draft links.');

/* ---------- Mocked page imports ---------- */
let calls = [], fail = {}, params = new URLSearchParams(), routeId = 'u1', navigations = [];
const call = (name, ...args) => { calls.push([name, ...args]); if (fail[name]) return Promise.reject(Error(fail[name])); return null; };
const now = new Date(), yesterday = new Date(now.getTime() - 86_400_000);
const rows = [
  { id: 'u1', code: 'U-1042', name: 'Maya Chen', email: 'maya@example.com', brand: 'Northline Studio', country: 'Ireland', status: 'active', orders: 5, last_active: now.toISOString(), joined: '2026-10-18T10:00:00Z' },
  { id: 'u2', code: 'U-1043', name: 'Leo Park', email: 'leo@example.com', brand: null, country: null, status: 'unverified', orders: 0, last_active: null, joined: '2026-11-02T10:00:00Z' },
  { id: 'u3', code: 'U-1044', name: 'Sara Ruiz', email: 'sara@example.com', brand: 'Ruiz Denim', country: 'Portugal', status: 'suspended', orders: 2, last_active: yesterday.toISOString(), joined: '2025-03-04T10:00:00Z' },
];
let directory = { total: 3582, page: 1, pageSize: 25, counts: { all: 3582, active: 3400, unverified: 150, suspended: 32 }, countries: ['Ireland', 'Portugal'], rows };
const baseRecord = {
  id: 'u1', code: 'U-1042', name: 'Maya Chen', email: 'maya@example.com', email_verified: true, brand: 'Northline Studio', country: 'Ireland', status: 'active',
  suspended_at: null, suspension_reason: null, suspended_by: null, joined: '2026-10-18T10:00:00Z', last_sign_in: '2026-12-08T09:00:00Z', role: 'brand', credits: 40,
  is_superadmin: false, is_you: false, orders_total: 5, orders: [{ id: 'abcdef12-3456', title: 'Heavyweight hoodie', status: 'priced', status_label: null, updated_at: now.toISOString() }],
};
let record = { ...baseRecord };
const plan = { code: 'creator', name: 'Creator', priceCents: 2200, currency: 'EUR', credits: 350, status: 'active', periodEnd: '2027-01-14T12:00:00Z', cancelAtPeriodEnd: false, test: true };
const billing = { mode: 'preview', available: 40, reserved: 15, usedThisMonth: 23, refundedThisMonth: 0, nextExpiry: { at: '2027-01-14T12:00:00Z', credits: 30 }, plan, prices: [],
  requests: [{ id: 'q1', kind: 'real_view', views: ['front'], createdAt: now.toISOString(), finishedAt: null, status: 'succeeded', credits: 15, charged: true, enforced: true }, { id: 'q2', kind: 'photo_mockup', views: ['front'], createdAt: now.toISOString(), finishedAt: null, status: 'failed', credits: 60, charged: false, enforced: true }],
  grants: [{ kind: 'plan', credits: 350, createdAt: '2026-12-14T12:00:00Z', expiresAt: '2027-01-14T12:00:00Z' }, { kind: 'added', credits: 50, createdAt: '2026-12-10T12:00:00Z', expiresAt: '2027-12-10T12:00:00Z' }] };
let activity = { total: 4, page: 1, pageSize: 25, rows: [
  { id: 'a1', action: 'signed_in', actor: 'Maya Chen', by_admin: false, details: {}, created_at: '2026-12-08T09:00:00Z' },
  { id: 'a2', action: 'update_profile', actor: 'Aoife Byrne', by_admin: true, details: { brand: { from: 'North', to: 'Northline Studio' } }, created_at: '2026-12-07T09:00:00Z' },
  { id: 'a3', action: 'adjust_credits', actor: 'Aoife Byrne', by_admin: true, details: { from: 40, to: 30, delta: -10 }, created_at: '2026-12-06T09:00:00Z' },
  { id: 'a4', action: 'suspend', actor: 'Aoife Byrne', by_admin: true, details: { reason: 'Chargeback dispute' }, created_at: '2026-12-05T09:00:00Z' },
] };
const usersDb = {
  loadProfileInsights: async (id,days) => call('loadProfileInsights',id,days) ?? {
    days, since:'2026-12-01T00:00:00Z', providers:['email'], mfa:false, open:record.orders.length, orders:record.orders,
    daily:[{day:'2026-12-01',feature:'garment',calls:3}], calls:[{created_at:now.toISOString(),feature:'garment',result_code:'completed'}],
    notes:[], totals:[], payments:[], credits:[], signIns:[], sessions:4, seconds:120, drafts:2, stale:0, overdue:0
  },
  addProfileNote: async (id,reason) => call('addProfileNote',id,reason),
  loadUserBilling: async id => call('loadUserBilling', id) ?? billing,
  loadUserDirectory: async query => call('loadUserDirectory', query) ?? directory,
  loadUserRecord: async id => call('loadUserRecord', id) ?? record,
  loadUserActivity: async (id, page) => call('loadUserActivity', id, page) ?? activity,
  updateUserProfile: async (id, name, brand, country) => call('updateUserProfile', id, name, brand, country) ?? (record = { ...record, name, brand, country }),
  setUserAccess: async (id, suspend, reason) => call('setUserAccess', id, suspend, reason) ?? (record = { ...record, status: suspend ? 'suspended' : 'active', suspension_reason: suspend ? reason : null }),
  adjustCreditsWithReason: async ({id}, delta, reason) => call('adjustUserCredits', id, delta, reason) ?? (record = { ...record, credits: record.credits + delta }),
  setUserRole: async (id, role) => call('setUserRole', id, role) ?? { id, role },
  emailDraftLink: lib.emailDraftLink,
};
const el = React.createElement;
const imports = {
  'react/jsx-runtime': await import('react/jsx-runtime'),
  ...localeMocks, 'lucide-react': Icons,
  'react-router': {
    Link: ({ to, children, ...p }) => el('a', { ...p, href: to }, children),
    useNavigate: () => (to, options) => { navigations.push(options ? [to, options] : to); },
    useParams: () => ({ id: routeId }),
    useSearchParams: () => [params, next => { params = new URLSearchParams(next); }],
  },
  '../../lib/adminUsers': usersDb,
  '../../lib/superadminDb': { adminDeleteAccount: async id => call('adminDeleteAccount', id) },
  '../../data/superadminMock': { STATUS_LABELS: { priced: 'Priced', completed: 'Completed' } },
  '../../components/superadmin/AdminRecordControls': { AdminCreateOrder: ({ customerId }) => el('button', { type: 'button', 'data-customer': customerId }, 'Create order') },
  '../../components/ConfirmDialog': { ConfirmDialog: ({ open, title, description, confirmLabel, onConfirm }) => open ? el('div', { role: 'alertdialog' }, el('h2', null, title), el('p', null, description), el('button', { type: 'button', 'data-confirm': 'yes', onClick: onConfirm }, confirmLabel)) : null },
};

/* ---------- Plain hook store (lazy initialisers supported) ---------- */
let hook = 0, states = {}, effects = [];
imports.react = { ...React,
  useState: initial => { const i = hook++; if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial; return [states[i], value => { states[i] = typeof value === 'function' ? value(states[i]) : value; }]; },
  useEffect: effect => { effects.push(effect); },
};
const listeners = {};
globalThis.window = { addEventListener: (type, fn) => { listeners[type] = fn; }, removeEventListener: () => {}, location: { href: '' } };
const users = await load('src/app/pages/superadmin/SuperAdminUsers.tsx', imports);
imports['./SuperAdminUsers'] = users;
imports['./UserProfilePanels'] = await load('src/app/pages/superadmin/UserProfilePanels.tsx',imports);
const detail = await load('src/app/pages/superadmin/SuperAdminUserDetail.tsx', imports);

const flush = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms)).then(() => new Promise(resolve => setTimeout(resolve, 0)));
let Current;
const reset = () => { hook = 0; effects = []; };
const html = () => { reset(); return renderToStaticMarkup(el(Current)); };
const expand = node => Array.isArray(node) ? node.map(expand) : node && typeof node === 'object' && node.props ? typeof node.type === 'function' ? expand(node.type(node.props)) : { type: node.type, props: { ...node.props, children: expand(node.props.children) } } : node;
const nodes = () => { reset(); const all = [], walk = n => { if (Array.isArray(n)) n.forEach(walk); else if (n && typeof n === 'object' && n.props) { all.push(n); walk(n.props.children); } }; walk(expand(el(Current))); return all; };
const text = n => Array.isArray(n) ? n.map(text).join('') : n == null || typeof n === 'boolean' ? '' : typeof n === 'object' ? text(n.props?.children) : String(n);
const button = label => { const found = nodes().find(n => n.type === 'button' && !n.props['data-confirm'] && (text(n).trim() === label || n.props['aria-label'] === label)); assert.ok(found, 'button ' + label); return found.props; };
const confirm = () => { const found = nodes().find(n => n.props['data-confirm']); assert.ok(found, 'confirmation dialog'); return found.props.onClick(); };
const field = label => { const found = nodes().find(n => n.type === 'label' && text(n).startsWith(label)); assert.ok(found, 'field ' + label); const input = []; const walk = c => { if (Array.isArray(c)) c.forEach(walk); else if (c?.props) { if (['input', 'select', 'textarea'].includes(c.type)) input.push(c.props); walk(c.props.children); } }; walk(found.props.children); return input[0]; };
const type = (label, value) => field(label).onChange({ target: { value } });
const select = (label, value) => nodes().find(n => n.type === 'select' && n.props['aria-label'] === label).props.onChange({ target: { value } });
const submit = () => nodes().find(n => n.type === 'form').props.onSubmit({ preventDefault() {} });
async function mount(Component, wait = 0) { Current = Component; states = {}; calls = []; navigations = []; html(); effects.forEach(effect => effect()); await flush(wait); return html(); }
async function rerunEffects(wait = 0) { html(); effects.forEach(effect => effect()); await flush(wait); return html(); }
// A closed drawer unmounts in React; the plain store keeps its slots (record and notes use 0-14), so clear them before reopening.
const freshDrawer = () => { for (const key of Object.keys(states)) if (Number(key) >= 15) delete states[key]; };
const lastCall = name => calls.filter(entry => entry[0] === name).pop();

/* ---------- 2. Directory (Users-Directory) ---------- */
assert.equal(users.lastActiveLabel(null), '—');
assert.equal(users.lastActiveLabel('2026-12-08T08:00:00', new Date('2026-12-08T20:00:00')), 'Today');
assert.equal(users.lastActiveLabel('2026-12-07T23:00:00', new Date('2026-12-08T01:00:00')), 'Yesterday');
assert.equal(users.lastActiveLabel('2026-12-03T10:00:00', new Date('2026-12-08T10:00:00')), '3 Dec');
assert.equal(users.lastActiveLabel('2025-12-03T10:00:00', new Date('2026-12-08T10:00:00')), '3 Dec 2025');

Current = users.SuperAdminUsers; states = {};
assert.match(html(), /role="status"[^>]*>Loading…</, 'loading state before the first response');
let out = await mount(users.SuperAdminUsers, 280);
assert.deepEqual(lastCall('loadUserDirectory'), ['loadUserDirectory', { search: '', status: 'all', country: '', activity: 'all', sort: 'newest', page: 1 }]);
assert.match(out, /Management<span aria-hidden="true"> \/ <\/span>Users/); assert.match(out, /<h1>Users<\/h1>/); assert.match(out, /Find customer accounts, check access, and open their orders\./);
for (const label of ['All<span> · 3,582', 'Active<span> · 3,400', 'Unverified<span> · 150', 'Suspended<span> · 32']) assert.ok(out.includes(label), 'status tab ' + label);
assert.match(out, /placeholder="Name, email, brand or user ID"/); assert.match(out, />All countries</); assert.match(out, /<option value="Ireland">Ireland</); assert.match(out, />Order activity</); assert.match(out, />Newest first</);
for (const column of ['User', 'Brand', 'Account status', 'Orders', 'Last active', 'Joined']) assert.match(out, new RegExp('<th scope="col">' + column + '</th>'));
assert.match(out, /<strong>Maya Chen<\/strong><span class="us-code"> · U-1042<\/span><small>maya@example.com<\/small>/);
assert.match(out, /us-status-active">Active</); assert.match(out, /us-status-unverified">Unverified</); assert.match(out, /us-status-suspended">Suspended</);
assert.match(out, />Today</); assert.match(out, />Yesterday</); assert.match(out, />18 Oct 2026</); assert.match(out, /data-label="Brand">—</, 'missing brand shows a dash');
assert.match(out, /Showing 3 of 3,582 users/); assert.match(out, />Next →</); assert.doesNotMatch(out, /← Previous/);
assert.doesNotMatch(out, /AI chat|manufacturer|Delete/i, 'directory lists customers only, without credits or delete actions');

button('Next →').onClick(); out = await rerunEffects(280); assert.equal(lastCall('loadUserDirectory')[1].page, 2); assert.match(out, /← Previous/);
type('Search users', '  maya  '); out = await rerunEffects(280); assert.deepEqual(lastCall('loadUserDirectory')[1], { search: 'maya', status: 'all', country: '', activity: 'all', sort: 'newest', page: 1 }, 'search is trimmed and returns to page 1');
select('Country', 'Ireland'); select('Order activity', 'with_orders'); select('Sort users', 'orders'); button('Suspended · 32').onClick();
out = await rerunEffects(280); assert.deepEqual(lastCall('loadUserDirectory')[1], { search: 'maya', status: 'suspended', country: 'Ireland', activity: 'with_orders', sort: 'orders', page: 1 });
assert.match(out, /aria-pressed="true">Suspended/);

const row = () => nodes().find(n => n.type === 'tr' && n.props['aria-label'] === 'Open Maya Chen').props;
row().onClick(); assert.deepEqual(navigations, ['/superadmin/users/u1'], 'clicking a row opens the record');
const keyEvent = (target, key = 'Enter') => { const currentTarget = {}; return { key, target: target ?? currentTarget, currentTarget, preventDefault() {} }; };
navigations = []; row().onKeyDown(keyEvent()); assert.deepEqual(navigations, ['/superadmin/users/u1'], 'Enter on the row opens the record');
navigations = []; row().onKeyDown(keyEvent({})); row().onKeyDown(keyEvent(undefined, ' ')); assert.deepEqual(navigations, [], 'keys from the checkbox and other keys do not navigate');
let stopped = false; nodes().find(n => n.type === 'td' && n.props.className === 'us-check').props.onClick({ stopPropagation: () => { stopped = true; } }); assert.ok(stopped, 'checkbox cell does not open the row');

nodes().find(n => n.type === 'input' && n.props['aria-label'] === 'Select Maya Chen for an email draft').props.onChange();
nodes().find(n => n.type === 'input' && n.props['aria-label'] === 'Select Sara Ruiz for an email draft').props.onChange();
out = html(); assert.match(out, />Email 2 selected</); assert.match(out, />Clear selection</); assert.match(out, /aria-label="Select Maya Chen for an email draft" checked=""/);
nodes().find(n => n.type === 'input' && n.props['aria-label'] === 'Select Sara Ruiz for an email draft').props.onChange(); assert.match(html(), />Email 1 selected</, 'unticking removes the person');
button('Email 1 selected').onClick(); out = await rerunEffects(); assert.match(out, /role="dialog"/); assert.match(out, /Prepare email draft/); assert.match(out, /Maya Chen · maya@example.com/); assert.match(out, /Open email app \(1\)/);
listeners.keydown({ key: 'Escape' }); assert.doesNotMatch(html(), /role="dialog"/, 'Escape closes the draft');
button('Clear selection').onClick(); assert.match(html(), />Email draft</);

fail = { loadUserDirectory: 'permission denied for function admin_users_directory' };
out = await mount(users.SuperAdminUsers, 280); assert.match(out, /role="alert"[^>]*><span>permission denied for function admin_users_directory</); assert.doesNotMatch(out, /Maya Chen/, 'no stand-in rows when the database fails');
fail = {}; calls = []; button('Try again').onClick(); out = await rerunEffects(280); assert.equal(calls.length > 0, true); assert.match(out, /Maya Chen/, 'retry reloads');
directory = { ...directory, total: 0, counts: { all: 0, active: 0, unverified: 0, suspended: 0 }, countries: [], rows: [] };
out = await mount(users.SuperAdminUsers, 280); assert.match(out, /No customer accounts yet\./); assert.doesNotMatch(out, /Clear filters/);
button('Suspended · 0').onClick(); out = await rerunEffects(280); assert.match(out, /No users match these filters\./);
button('Clear filters').onClick(); out = await rerunEffects(280); assert.equal(lastCall('loadUserDirectory')[1].status, 'all'); assert.match(out, /Showing 0 of 0 users/);
directory = { ...directory, total: 1, counts: { all: 1, active: 1, unverified: 0, suspended: 0 }, rows: rows.slice(0, 1) };
out = await mount(users.SuperAdminUsers, 280); assert.match(out, /Showing 1 of 1 user</); assert.doesNotMatch(out, /Next →/);
console.log('PASS users directory: Figma header, status tabs with counts, filters reset paging, customer rows, row and keyboard navigation, selection, loading/empty/no-match/error states.');

/* ---------- 3. Email draft ---------- */
let opened = [], closed = 0;
const Draft = () => el(users.EmailDraft, { initial: { u1: { name: 'Maya Chen', email: 'maya@example.com' } }, onClose: () => { closed++; }, onOpen: link => opened.push(link) });
out = await mount(Draft); assert.match(out, /Opens a draft in your email app with recipients in BCC\. Ceriga does not send it\./); assert.match(out, /placeholder="name@company.com"/);
submit(); assert.match(html(), /Add a subject line\./);
type('Add an email', 'not-an-email'); button('Add').onClick(); assert.match(html(), /Enter a valid email address\./);
type('Add an email', 'MAYA@example.com'); button('Add').onClick(); assert.match(html(), /That email is already in the list\./);
type('Add an email', 'buyer@shop.example'); nodes().find(n => n.type === 'input' && n.props.type === 'email').props.onKeyDown({ key: 'Enter', preventDefault() {} });
out = html(); assert.match(out, /buyer@shop.example/); assert.match(out, /Open email app \(2\)/); assert.doesNotMatch(out, /role="alert"/);
type('Subject', 'Sampling update'); submit(); assert.match(html(), /Write your message\./);
type('Message', 'x'.repeat(1900)); submit(); assert.match(html(), /This draft is too long for an email link\./); assert.equal(opened.length, 0);
type('Message', 'Hello from Ceriga'); submit();
assert.deepEqual(opened, ['mailto:?bcc=maya%40example.com%2Cbuyer%40shop.example&subject=Sampling%20update&body=Hello%20from%20Ceriga']); assert.equal(closed, 1, 'opening the draft closes the panel');
button('Remove Maya Chen').onClick(); button('Remove buyer@shop.example').onClick(); out = html(); assert.match(out, /No recipients yet\./); submit(); assert.match(html(), /Add at least one recipient\./);
console.log('PASS email draft: BCC recipients, validation, duplicate and invalid emails, length limit, opens the email app without claiming delivery.');

/* ---------- 4. Record overview (Users-Overview) ---------- */
params = new URLSearchParams(); record = { ...baseRecord };
Current = detail.SuperAdminUserDetail; states = {}; assert.match(html(), /Loading…/);
out = await mount(detail.SuperAdminUserDetail);
assert.deepEqual(lastCall('loadUserRecord'), ['loadUserRecord', 'u1']); assert.deepEqual(lastCall('loadUserActivity'), ['loadUserActivity','u1',1]);
assert.match(out, /Management<span aria-hidden="true"> \/ <\/span><a href="\/superadmin\/users">Users<\/a><span aria-hidden="true"> \/ <\/span>U-1042/);
assert.match(out, /<h1>Maya Chen<\/h1>.*<p class="sa-page-sub">U-1042 · Northline Studio · Joined 18 Oct 2026<\/p>/);
assert.match(out, />Edit profile</); assert.match(out, />Manage access</);
assert.match(out, /role="tab" class="sa-tab" aria-selected="true">Overview</); assert.match(out, /aria-selected="false">Security &amp; audit</);
assert.match(out, /<a href="mailto:maya@example.com">maya@example.com<\/a>.*Email verified</); assert.match(out, /<dt>Country<\/dt><dd>Ireland<\/dd>/); assert.match(out, /<dt>Last sign-in<\/dt>/);
assert.match(out, /AI credits left<\/small><strong>40<\/strong>/);
assert.match(out, /data-customer="u1"[^>]*>Create order</); assert.match(out, />ORD-ABCDEF12</); assert.match(out, />Heavyweight hoodie</); assert.match(out, />Priced</);
assert.match(out, /href="\/superadmin\/orders\?q=maya%40example.com"[^>]*>View all 5 orders →</); assert.match(out, /href="\/superadmin\/statistics">Open Statistics →</);
nodes().find(n => n.type === 'tr' && n.props.tabIndex === 0).props.onKeyDown({ key: 'Enter' }); assert.deepEqual(navigations, ['/superadmin/orders/abcdef12-3456']);
assert.equal(detail.orderRef('abcdef12-3456'), 'ORD-ABCDEF12');
record = { ...baseRecord, email_verified: false, brand: null, country: null, last_sign_in: null, orders: [], orders_total: 0, status: 'suspended', suspended_by: 'Aoife Byrne', suspended_at: '2026-12-05T09:00:00Z', suspension_reason: 'Chargeback dispute' };
out = await mount(detail.SuperAdminUserDetail);
assert.match(out, /U-1042 · Joined 18 Oct 2026/); assert.match(out, /Email not verified/); assert.match(out, /Not signed in yet/); assert.match(out, /This customer has not placed any orders yet\./); assert.doesNotMatch(out, /View all/);
assert.match(out, /Suspended by Aoife Byrne on 5 Dec 2026<br\/><q>Chargeback dispute<\/q>/);
fail = { loadUserRecord: 'User not found' }; out = await mount(detail.SuperAdminUserDetail); assert.match(out, /<h1>User not found<\/h1>/); assert.match(out, />Back to users</); assert.doesNotMatch(out, /Try again/);
fail = { loadUserRecord: 'Super admin access required' }; out = await mount(detail.SuperAdminUserDetail); assert.match(out, /This account could not be loaded/); assert.match(out, /Super admin access required/);
fail = {}; button('Try again').onClick(); out = await rerunEffects(); assert.match(out, /<h1>Maya Chen<\/h1>/, 'retry loads the record');
console.log('PASS user overview: breadcrumb, Figma header and tabs, account card, credits, orders card with create/view-all links, builder note, unverified/suspended/empty states, not-found and access errors.');

/* ---------- 5. Activity tab (Users-Activity) ---------- */
record = { ...baseRecord }; params = new URLSearchParams({ tab: 'activity' });
out = await mount(detail.SuperAdminUserDetail);
assert.deepEqual(lastCall('loadUserActivity'), ['loadUserActivity', 'u1', 1]);
assert.match(out, /aria-selected="true">Security &amp; audit</); assert.match(out, /<h2>Account activity<\/h2>/);
for (const column of ['Event', 'Actor', 'Date']) assert.match(out, new RegExp('<th scope="col">' + column + '</th>'));
assert.match(out, /<th scope="row">Signed in<\/th><td data-label="Actor">Maya Chen<\/td>/);
assert.match(out, /Updated brand name<\/th><td data-label="Actor">Aoife Byrne \(Superadmin\)</);
assert.match(out, /Adjusted AI credits · 40 → 30/); assert.match(out, /Suspended access<small>Chargeback dispute<\/small>/);
assert.equal(detail.activityLabel({ action: 'created_order', details: { title: 'Bomber jacket' } }), 'Created order · Bomber jacket');
assert.equal(detail.activityLabel({ action: 'change_role', details: { to: 'worker' } }), 'Changed role to Internal worker');
assert.equal(detail.activityLabel({ action: 'update_profile', details: { name: {}, brand: {} } }), 'Updated profile');
assert.equal(detail.activityLabel({ action: 'future_event', details: {} }), 'Future event', 'unknown events still read cleanly');
button('Overview').onClick(); assert.equal(params.toString(), ''); button('Security & audit').onClick(); assert.equal(params.get('tab'), 'security');
activity = { total: 60, page: 1, pageSize: 25, rows: activity.rows }; out = await mount(detail.SuperAdminUserDetail); assert.match(out, /60 events/);
button('Next →').onClick(); await rerunEffects(); assert.deepEqual(lastCall('loadUserActivity'), ['loadUserActivity', 'u1', 2]);
activity = { total: 0, page: 1, pageSize: 25, rows: [] }; out = await mount(detail.SuperAdminUserDetail); assert.match(out, /No account activity yet\./);
fail = { loadUserActivity: 'Activity unavailable' }; out = await mount(detail.SuperAdminUserDetail); assert.match(out, /role="alert"[^>]*><span>Activity unavailable</); assert.match(out, /<h1>Maya Chen<\/h1>/, 'record stays visible when activity fails');
fail = {}; params = new URLSearchParams();
console.log('PASS user activity: tab in URL, Event/Actor/Date table, readable event labels with admin actor and reasons, paging, empty and error states.');

params = new URLSearchParams({tab:'usage'});
out=await mount(detail.SuperAdminUserDetail);
assert.match(out,/Review session history for U-1042 in Statistics/);
assert.match(out,/Recorded AI calls<\/small><strong>3<\/strong>/);
select('Period','7'); await rerunEffects(); assert.deepEqual(lastCall('loadProfileInsights'),['loadProfileInsights','u1',7]);
params = new URLSearchParams({tab:'team'});
out=await mount(detail.SuperAdminUserDetail);
assert.match(out,/Brand team memberships and invitations are not tracked yet/);
params = new URLSearchParams();
fail={loadProfileInsights:'Metrics unavailable'}; out=await mount(detail.SuperAdminUserDetail);
assert.match(out,/Metrics unavailable/); assert.match(out,/Heavyweight hoodie/); fail={};
out=await mount(detail.SuperAdminUserDetail);
button('+ Add').onClick(); selectNote('Contact tomorrow');
function selectNote(value){nodes().find(n=>n.type==='textarea' && n.props['aria-label']==='Internal notes').props.onChange({target:{value}});}
submit(); await flush(); assert.deepEqual(lastCall('addProfileNote'),['addProfileNote','u1','Contact tomorrow']);
button('Message').onClick(); assert.match(html(),/Prepare email draft/);

/* ---------- 6. AI credits: the customer's own plan, balance, requests and credits ---------- */
params = new URLSearchParams({tab:'billing'});
record = { ...baseRecord, plan }; out = await mount(detail.SuperAdminUserDetail);
for (const pattern of [/>Creator</, /€22 a month · 350 credits · Test payment|€22\.00 a month · 350 credits · Test payment/, /Renews 14 Jan 2027/, /15 held for running actions/, /Used this month<\/small><strong>23</, /Next to expire<\/small><strong>30</, /Real view/, /Garment from a photo/, /Didn(&#x27;|')t finish/, /Monthly plan credits/, /Added by Ceriga/]) assert.match(out, pattern);
fail = { loadUserBilling: 'Billing unavailable' }; out = await mount(detail.SuperAdminUserDetail); assert.match(out, /Billing unavailable/); fail = {};
record = { ...baseRecord }; out = await mount(detail.SuperAdminUserDetail); assert.match(out, /No plan/);
const applyDisabled = () => nodes().find(n => n.type === 'button' && text(n) === 'Apply' && !n.props['data-confirm']).props.disabled;
type('Adjust by', '10'); assert.equal(applyDisabled(),true); type('Reason (required)','Courtesy credit');
type('Adjust by', '-50'); out = html(); assert.match(out, /The balance cannot go below zero\./); assert.equal(applyDisabled(), true);
type('Adjust by', '0'); assert.match(html(), /Enter a whole number other than zero\./); assert.equal(applyDisabled(), true);
type('Adjust by', '1a0'); assert.equal(field('Adjust by').value, '10', 'non-numeric characters are dropped'); assert.equal(applyDisabled(), false);
button('Apply').onClick(); assert.match(html(), /role="alertdialog"><h2>Apply credit change\?<\/h2><p>\+10 AI credits\. The new balance will be 50\.<\/p>/);
confirm(); await flush(); out = await rerunEffects();
assert.deepEqual(lastCall('adjustUserCredits'), ['adjustUserCredits', 'u1', 10, 'Courtesy credit']); assert.match(out, /<strong>50<\/strong> AI credits left/); assert.match(out, /role="status" class="us-notice">Credits updated\./);
fail = { adjustUserCredits: 'Credits cannot go below zero' }; type('Adjust by', '-5'); type('Reason (required)','Correction'); button('Apply').onClick(); confirm(); await flush(); out = html();
assert.match(out, /role="alert" class="us-alert">Credits cannot go below zero</); assert.match(out, /<strong>50<\/strong>/, 'balance unchanged after a failure'); fail = {};
console.log('PASS credits: whole-number and below-zero validation, confirmation shows the new balance, persisted change, database errors shown.');

params = new URLSearchParams();
/* ---------- 7. Edit profile (Users-Edit-profile) ---------- */
record = { ...baseRecord }; out = await mount(detail.SuperAdminUserDetail);
button('Edit profile').onClick({currentTarget:{closest:()=>null}}); out = html();
assert.match(out, /role="dialog" aria-modal="true" aria-labelledby="us-edit-title"/); assert.match(out, /<h2 id="us-edit-title">Edit user profile<\/h2><p>Maya Chen · U-1042<\/p>/);
assert.match(out, /Full name.*value="Maya Chen"/s); assert.match(out, /Sign-in email<\/span><p>maya@example.com · Verified<\/p>/); assert.match(out, /Only the customer can change their sign-in email/);
assert.match(out, /type="submit" class="sa-btn sa-btn-primary" disabled="">Save changes/, 'save waits for a change');
type('Full name', '   '); submit(); await flush(); assert.match(html(), /Enter a full name\./); assert.equal(lastCall('updateUserProfile'), undefined);
type('Full name', 'Maya Chen'); type('Brand', ' Northline Labs '); type('Country', 'Portugal');
fail = { updateUserProfile: 'Brand name is too long' }; submit(); await flush(); out = html();
assert.match(out, /role="dialog"/); assert.match(out, /role="alert" class="us-alert">Brand name is too long</); fail = {};
submit(); await flush(); out = await rerunEffects();
assert.deepEqual(lastCall('updateUserProfile'), ['updateUserProfile', 'u1', 'Maya Chen', 'Northline Labs', 'Portugal']);
assert.doesNotMatch(out, /role="dialog"/); assert.match(out, /Profile updated\./); assert.match(out, /U-1042 · Northline Labs · Joined/); assert.match(out, /<dd>Portugal<\/dd>/);
freshDrawer(); button('Edit profile').onClick({currentTarget:{closest:()=>null}}); assert.match(await rerunEffects(), /role="dialog"/); listeners.keydown({ key: 'Escape' }); assert.doesNotMatch(html(), /role="dialog"/, 'Escape closes the drawer');
console.log('PASS edit profile: Figma drawer, read-only sign-in email, save only after changes, name required, errors keep the drawer open, saved values shown.');

/* ---------- 8. Manage access (Users-Manage-access), role and delete ---------- */
record = { ...baseRecord }; out = await mount(detail.SuperAdminUserDetail);
button('Manage access').onClick({currentTarget:{closest:()=>null}}); out = html();
assert.match(out, /<h2 id="us-access-title">Manage account access<\/h2>/); assert.match(out, /Suspension prevents this user from signing in/); assert.match(out, /Existing orders stay available to Superadmins\.<br\/>This change is recorded in account activity\./);
assert.match(out, /type="submit"[^>]*disabled="">Suspend access/, 'nothing changes until a new status is picked');
type('Account status', 'change'); out = html(); assert.match(out, /Internal reason \*/); assert.match(out, /placeholder="Explain why access is being suspended"/);
type('Internal reason *', 'ab'); out = html(); assert.match(out, /Use at least 3 characters\./); assert.match(out, /type="submit"[^>]*disabled="">Suspend access/);
type('Internal reason *', '  Chargeback dispute  '); submit(); await flush(); out = await rerunEffects();
assert.deepEqual(lastCall('setUserAccess'), ['setUserAccess', 'u1', true, 'Chargeback dispute']); assert.match(out, /Access suspended\. The user has been signed out\./); assert.match(out, /us-status-suspended/);
freshDrawer(); button('Manage access').onClick({currentTarget:{closest:()=>null}}); out = html(); assert.match(out, />Keep suspended</); assert.match(out, /Reactivating lets this user sign in again\./);
type('Account status', 'change'); assert.match(html(), /Internal note \(optional\)/); submit(); await flush(); out = await rerunEffects();
assert.deepEqual(lastCall('setUserAccess'), ['setUserAccess', 'u1', false, ''], 'reactivation needs no reason'); assert.match(out, /Access reactivated\./);

record = { ...baseRecord, is_you: true }; out = await mount(detail.SuperAdminUserDetail); button('Manage access').onClick({currentTarget:{closest:()=>null}}); out = html();
assert.match(out, /You cannot suspend your own account\./); assert.match(out, /<select class="sa-input sa-select" disabled="">/); assert.match(out, /disabled="">Delete account/); assert.match(out, /aria-label="Platform role" disabled=""/);
record = { ...baseRecord, is_superadmin: true }; out = await mount(detail.SuperAdminUserDetail); button('Manage access').onClick({currentTarget:{closest:()=>null}}); assert.match(html(), /Super admin accounts cannot be suspended here\./);

record = { ...baseRecord }; out = await mount(detail.SuperAdminUserDetail); button('Manage access').onClick({currentTarget:{closest:()=>null}});
assert.match(html(), /disabled="">Update role/, 'role button waits for a different role');
select('Platform role', 'manufacturer'); button('Update role').onClick(); assert.match(html(), /Change platform role\?<\/h2><p>This account becomes Manufacturer admin\./);
fail = { setUserRole: 'Role is unchanged' }; confirm(); await flush(); assert.match(html(), /role="alert" class="us-alert">Role is unchanged</); assert.deepEqual(navigations, []); fail = {};
button('Update role').onClick(); confirm(); await flush();
assert.deepEqual(lastCall('setUserRole'), ['setUserRole', 'u1', 'manufacturer']); assert.deepEqual(navigations, [['/superadmin/users', { replace: true }]], 'the account leaves the customer list');

record = { ...baseRecord }; out = await mount(detail.SuperAdminUserDetail); button('Manage access').onClick({currentTarget:{closest:()=>null}});
button('Delete account').onClick(); assert.match(html(), /Delete Maya Chen\?<\/h2><p>This permanently deletes the account and its profile data\. It cannot be undone\./);
fail = { adminDeleteAccount: 'Account owns orders' }; confirm(); await flush(); out = html(); assert.match(out, /role="alert" class="us-alert">Account owns orders</); assert.deepEqual(navigations, [], 'failed deletes stay on the record'); fail = {};
button('Delete account').onClick(); confirm(); await flush();
assert.deepEqual(lastCall('adminDeleteAccount'), ['adminDeleteAccount', 'u1']); assert.deepEqual(navigations, [['/superadmin/users', { replace: true }]]);
console.log('PASS manage access: suspend needs a reason and signs out, reactivate, self/super-admin protection, confirmed role change and delete with errors shown.');
