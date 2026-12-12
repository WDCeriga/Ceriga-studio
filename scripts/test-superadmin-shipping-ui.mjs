import { localeMocks } from './support/localeMocks.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';
import * as React from 'react';
import * as Icons from 'lucide-react';
import { renderToStaticMarkup } from 'react-dom/server';

// Hook order in SuperAdminShippingOnboard: 0 tab, 1 carriers, 2 loading, 3 saving, 4 error, 5 reload, 6 search,
// 7 status, 8 page, 9 draft, 10 removing, 11 delivery, 12 forwarderKey.
let hook = 0, overrides = {}, effects = [], updates = [], errorMode = false, loadError = false, calls = [], messages = [], resolveWrite, wait = false, dataState = {};
const carriers = [{ id: 'one', name: 'DHL', modes: 'Air', notes: 'Route notes' }];
const orders = Array.from({ length: 23 }, (_, i) => ({ id: 'order-' + String(i).padStart(4, '0') + '-abcd', kind: 'custom_clothing', status: i % 2 ? 'completed' : 'shipped', productName: 'Shirt ' + i, userName: 'Brand', manufacturerName: 'Factory', deliveryCity: 'Porto', deliveryCountry: 'Portugal', trackingNumber: 'TRACK-' + i, createdAt: '2026-10-' + String(10 + (i % 20)).padStart(2, '0') }));
orders.push({ ...orders[0], id: 'digital', kind: 'techpack', productName: 'Digital tech pack' });
orders.push({ ...orders[0], id: 'no-tracking-0001', productName: 'Untracked tee', trackingNumber: '', deliveryCity: '—', deliveryCountry: '', manufacturerName: '', createdAt: '2026-01-01' });
const sheet = {
  Sheet: ({ open, children }) => open ? React.createElement('div', { 'data-sheet': true }, children) : null,
  SheetContent: ({ children, className }) => React.createElement('div', { className }, children),
  SheetTitle: ({ children }) => React.createElement('h2', null, children),
  SheetDescription: ({ children }) => React.createElement('p', null, children),
};
const imports = {
  react: { ...React, useMemo: f => f(), useEffect: f => effects.push(f), useRef: () => ({ current: false }), useState: initial => { const i = hook++; const base = typeof initial === 'function' ? initial() : initial; return [i in overrides ? overrides[i] : i === 1 ? carriers : i === 2 ? false : base, v => updates.push([i, v])]; } },
  'react-router': { Link: ({ to, children, ...p }) => React.createElement('a', { ...p, href: to }, children) },
  'lucide-react': Icons,
  sonner: { toast: { success: v => messages.push(['success', v]), error: v => messages.push(['error', v]) } },
  '../../lib/superadminDb': { getPlatformSetting: async () => { if (loadError) throw Error('Settings unavailable'); return carriers; }, setPlatformSetting: async (k, v) => { calls.push([k, v]); if (errorMode) throw Error('Write failed'); if (wait) await new Promise(r => { resolveWrite = r; }); } },
  '../../hooks/useSuperadminData': { useSuperadminData: () => ({ orders, loading: false, error: '', refresh: async () => { calls.push(['refresh']); }, ...dataState }) },
  '../../lib/accountCurrency': { useCurrency: () => {}, sumConvertedMinor: rows => rows.length, formatAccountTotal: n => 'Converted ' + n },
  '../../components/ConfirmDialog': { ConfirmDialog: p => p.open ? React.createElement('div', { 'data-confirm': true, onClick: p.onConfirm }, p.title) : null },
  '../../components/ui/sheet': sheet,
  '../../components/freight/ForwarderDirectory': { ForwarderDirectory: () => React.createElement('section', { 'data-forwarders': true }, 'Forwarder table') },
};
const m = { exports: {} };
new Function('React', 'require', 'module', 'exports', (await transformWithEsbuild(await readFile('src/app/pages/superadmin/SuperAdminShippingOnboard.tsx', 'utf8'), 'shipping.tsx', { format: 'cjs' })).code)(React, ((original) => specifier => { if (/\/i18n\/i18n$/.test(specifier)) { let actual; try { actual = original(specifier); } catch {} if (!actual) return localeMocks['../../i18n/i18n']; for (const [key, value] of Object.entries(localeMocks['../../i18n/i18n'])) if (!(key in actual)) actual[key] = value; return actual; } return original(specifier); })(n => n.endsWith('.css') ? {} : imports[n]), m, m.exports);
const tree = () => { hook = 0; effects = []; return m.exports.SuperAdminShippingOnboard(); }, html = () => renderToStaticMarkup(tree());
const flat = n => !n || typeof n !== 'object' ? [] : [n, ...React.Children.toArray(n.props?.children).flatMap(flat)];
const flush = () => new Promise(r => setImmediate(r));
const text = n => typeof n === 'string' || typeof n === 'number' ? String(n) : !n || typeof n !== 'object' ? '' : React.Children.toArray(n.props?.children).map(text).join('');
const button = (label, root = tree()) => flat(root).find(n => n.type === 'button' && text(n).includes(label));

// Header, tabs and the shipments table.
let s = html();
assert.match(s, /Operations<span aria-hidden="true"> \/ <\/span>Logistics/);
assert.match(s, />Refresh</);
for (const tab of ['Shipments', 'Carrier directory', 'Freight forwarders']) assert.match(s, new RegExp('>' + tab + '<'));
for (const col of ['Order', 'Destination', 'Tracking', 'Status', 'Next action']) assert.match(s, new RegExp('<th scope="col">' + col + '</th>'));
assert.doesNotMatch(s, /Digital tech pack/, 'Digital-only orders are not shipments');
assert.match(s, /Search by order, customer or tracking reference/);
assert.match(s, /#order-00 · Brand · Factory/);
assert.match(s, /Porto, Portugal/);
assert.match(s, /24 shipments · 13 in transit · 11 completed/);
assert.match(s, /Physical production orders only\./);
assert.match(s, /href="\/superadmin\/orders"/);
assert.match(s, /1 \/ 2/);
assert.doesNotMatch(s, /sh-summary/, 'Stat cards are removed');
assert.match(s, /<details class="sh-value">/, 'Order value stays available but collapsed');
// Newest first; missing values show clear fallbacks.
assert.ok(s.indexOf('>Shirt 19<') > 0 && s.indexOf('>Shirt 19<') < s.indexOf('>Shirt 18<'), 'Shipments are ordered newest first');
overrides = { 8: 2 }; s = html();
assert.match(s, /Untracked tee/); assert.match(s, /Destination not recorded/); assert.match(s, /Manufacturer not recorded/); assert.match(s, /Not recorded/);
overrides = { 7: 'shipped' }; assert.match(html(), /13 shipments · 13 in transit · 0 completed/);
overrides = { 6: 'not-found' }; s = html(); assert.match(s, /No matching shipments/); assert.match(s, /Clear filters/);
dataState = { orders: [] }; overrides = {}; assert.match(html(), /No dispatched production orders yet/); dataState = {};
dataState = { error: 'Orders unavailable' }; s = html(); assert.match(s, /role="alert"/); assert.match(s, /Shipment data could not be loaded/); assert.doesNotMatch(s, /sh-foot/); dataState = {};
console.log('PASS shipping shipments tab: breadcrumb, tabs, Destination/Next action table, footer counts, paging, newest-first, fallbacks, filters, empty and error states.');

// Delivery drawer.
overrides = {}; updates = [];
button('View delivery').props.onClick(); assert.equal(updates.at(-1)[0], 11);
const delivered = orders[1];
overrides = { 11: delivered }; s = html();
assert.match(s, /Delivery details/); assert.match(s, /Shirt 1 · #order-00/); assert.match(s, /Tracking reference/); assert.match(s, /TRACK-1/); assert.match(s, /Copy tracking/);
assert.match(s, /href="\/superadmin\/orders\/order-0001-abcd#current-work"[^>]*>Manage on order/);
globalThis.navigator ??= {}; let copied = '';
Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async v => { copied = v; } } }, configurable: true });
messages = []; button('Copy tracking').props.onClick(); await flush(); assert.equal(copied, 'TRACK-1'); assert.deepEqual(messages.at(-1), ['success', 'Tracking reference copied.']);
Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async () => { throw Error('denied'); } } }, configurable: true });
button('Copy tracking').props.onClick(); await flush(); assert.equal(messages.at(-1)[0], 'error');
overrides = { 11: orders.at(-1) }; assert.doesNotMatch(html(), /Copy tracking/, 'No copy button without a tracking reference');
console.log('PASS shipping delivery drawer: details, order link, copy success/failure, untracked shipments.');

// Carrier directory and drawer.
overrides = { 0: 'carriers' }; s = html();
assert.match(s, /Saved carriers/); assert.match(s, /Store carrier names, transport modes and operating notes\./); assert.match(s, /DHL/); assert.match(s, /Route notes/);
overrides = { 0: 'carriers', 1: [] }; s = html(); assert.match(s, /No carriers saved yet/); assert.match(s, /Add carrier/);
updates = []; button('Add carrier').props.onClick(); assert.equal(updates.at(-1)[0], 9); assert.equal(updates.at(-1)[1].name, '');
overrides = { 0: 'carriers', 9: { id: 'new', name: '', modes: '', notes: '' } }; s = html();
assert.match(s, /Reference details for your team\./); assert.match(s, /Notes · Optional/); assert.match(s, /e\.g\. DHL Express/);
assert.match(s, /<button type="submit"[^>]*disabled=""/, 'Save is disabled until a name is entered');
const draft = { id: 'new', name: 'UPS', modes: 'Road', notes: 'Keep this draft' };
overrides = { 0: 'carriers', 9: draft };
const submit = () => flat(tree()).find(n => n.type === 'form').props.onSubmit({ preventDefault: () => {} });
wait = true; updates = []; calls = []; messages = [];
{ const once = flat(tree()).find(n => n.type === 'form').props.onSubmit; once({ preventDefault: () => {} }); once({ preventDefault: () => {} }); } await flush();
assert.equal(calls.length, 1, 'Double submit writes once'); assert.equal(messages.length, 0); assert.ok(!updates.some(([i, v]) => i === 9 && v === null));
resolveWrite(); await flush();
assert.ok(updates.some(([i, v]) => i === 9 && v === null)); assert.equal(calls[0][1].length, 2); assert.deepEqual(messages.at(-1), ['success', 'Carrier saved.']);
wait = false; errorMode = true; updates = []; messages = []; submit(); await flush();
assert.ok(updates.some(([i, v]) => i === 4 && v === 'Write failed')); assert.ok(!updates.some(([i, v]) => i === 9 && v === null)); assert.equal(messages.length, 0);
errorMode = false; overrides = { 0: 'carriers', 9: { ...draft, name: 'dhl' } }; updates = []; calls = []; submit(); await flush();
assert.ok(updates.some(([i, v]) => i === 4 && /already exists/.test(v))); assert.equal(calls.length, 0, 'Duplicate names are rejected before writing');
overrides = { 0: 'carriers', 9: { ...carriers[0] } }; assert.match(html(), /Edit carrier/);
overrides = { 0: 'carriers', 10: carriers[0] }; updates = []; calls = [];
flat(tree()).find(n => n.props?.className === 'shipping-confirmation').props.onConfirm(); await flush();
assert.deepEqual(calls.at(-1), ['shipping_carriers', []]); assert.ok(updates.some(([i, v]) => i === 10 && v === null));
loadError = true; overrides = { 0: 'carriers' }; updates = []; tree(); await effects[0](); await flush(); assert.ok(updates.some(([i, v]) => i === 4 && v === 'Settings unavailable')); loadError = false;
console.log('PASS shipping carrier directory: list, empty state, add/edit drawer, single write, write error, duplicate guard, remove confirm, load error.');

// Forwarders tab and refresh.
overrides = { 0: 'forwarders' }; assert.match(html(), /data-forwarders/);
overrides = {}; updates = []; calls = []; button('Refresh').props.onClick(); await flush();
assert.ok(updates.some(([i]) => i === 5) && updates.some(([i]) => i === 12) && calls.some(c => c[0] === 'refresh'));
console.log('PASS shipping forwarders tab and refresh reloads carriers, orders and forwarders.');
