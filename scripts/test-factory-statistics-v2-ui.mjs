import { localeMocks } from './support/localeMocks.mjs';
import { report, emptyReport, orders, ago } from './support/factoryStatisticsFixture.mjs';
import assert from 'node:assert/strict'; import { readFile } from 'node:fs/promises'; import { transformWithEsbuild } from 'vite'; import * as React from 'react'; import * as JsxRuntime from 'react/jsx-runtime'; import * as Icons from 'lucide-react'; import { renderToStaticMarkup } from 'react-dom/server';

const load = async (file, resolve) => { const mod = { exports: {} }; new Function('React', 'require', 'module', 'exports', (await transformWithEsbuild(await readFile(file, 'utf8'), file.split('/').pop(), { format: 'cjs' })).code)(React, resolve, mod, mod.exports); return mod.exports; };
let rates = { EUR: 1, GBP: 1.25, USD: 0.9 }, overrides = {}, hook = 0;
const currency = { useCurrency: () => ({ currency: 'EUR' }), sumConvertedMinor: (rows, target) => { let total = 0; for (const r of rows) { if (!(r.currency in rates) || !(target in rates)) return undefined; total += Math.round(r.cents * rates[r.currency] / rates[target]); } return total; } };
const base = { 'react/jsx-runtime': JsxRuntime, react: { ...React, useState: i => { const at = hook++; return [at in overrides ? overrides[at] : typeof i === 'function' ? i() : i, () => {}]; }, useMemo: f => f() },
  'react-router': { Link: ({ to, children, ...p }) => React.createElement('a', { href: to, ...p }, children) }, 'lucide-react': Icons, '../../lib/accountCurrency': currency,
  '../../lib/currency': { formatMoney: (n, c) => c + ' ' + (n / 100).toFixed(2) }, '../../i18n/i18n': localeMocks['../../i18n/i18n'],
  '../../lib/factoryTeam': { teamRoleNames: { owner: 'Owner', staff: 'Staff' } }, '../../lib/factoryOrderHistory': { orderLink: id => '/manufacturer/orders/' + id, orderReference: id => 'ORD-' + id.slice(0, 8).toUpperCase() },
  './floor/floorText': { floorText: key => key }, './floor/StatsArt': { Patchwork: ({ events, label }) => React.createElement('p', null, label(events.length)), GarmentMix: ({ items }) => React.createElement('p', null, items.map(item => item.name + ' ' + item.share).join(', ')), Inspected: ({ items }) => React.createElement('p', null, items.map(item => item.tip).join(', ')) },
  './ManufacturerFinanceStatistics': { ManufacturerFinanceStatistics: p => React.createElement('section', null, 'COST EDITOR ' + p.costsOnly) } };
const resolver = extra => n => { if (n.endsWith('.css')) return {}; const found = extra[n] ?? base[n]; if (!found) throw new Error('Unmocked import ' + n); return found; };
const shared = await load('src/app/lib/statisticsV2.ts', resolver({}));
const lib = await load('src/app/lib/factoryStatisticsV2.ts', resolver({ './statisticsV2': shared }));
const parts = await load('src/app/components/dashboard/statisticsParts.tsx', resolver({ '../../lib/statisticsV2': shared }));
const view = await load('src/app/components/manufacturer/ManufacturerStatisticsV2.tsx', resolver({ '../../lib/statisticsV2': shared, '../../lib/factoryStatisticsV2': lib, '../dashboard/statisticsParts': parts }));

const render = p => { hook = 0; return renderToStaticMarkup(React.createElement(view.ManufacturerStatisticsV2, { report, days: 30, loading: false, error: '', tab: 'overview', canOpenOrders: true, onTab() {}, onDays() {}, onRefresh() {}, ...p })); };
const text = html => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');
const kpi = (html, label) => { const m = html.match(new RegExp('<span>' + label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '</span><strong>([^<]*)</strong>')); assert.ok(m, 'KPI ' + label + ' is shown'); return m[1]; };

assert.ok(lib.validFactoryReport(report)); assert.ok(lib.validFactoryReport({ ...report, payouts: null, team: null }));
for (const bad of [null, {}, { ...report, orders: null }, { ...report, financial: 'yes' }, { ...report, since: 'bad' }, { ...report, orders: [{ id: 'x' }] }]) assert.equal(lib.validFactoryReport(bad), false);
const to = Date.parse(report.generatedAt) + 1, from = Date.parse(report.since);
assert.equal(lib.onTime(orders, from, to).count, 3); assert.equal(Math.round(lib.onTime(orders, from, to).daysLate * 10) / 10, 5);
assert.deepEqual(lib.lateOrders(orders, from, to).map(o => o.id), [orders[1].id, orders[3].id], 'Late means sent late, or overdue and not sent');
assert.deepEqual(lib.bookedUnits(orders, to).map(m => m.key), ['2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05'], 'Six months roll into next year');
assert.equal(lib.bookedUnits(orders, to)[1].units, 600);
const score = lib.factoryScore(report, orders, from, to);
// On time 2/3 (40), first QC 2/3 (30), updates 6/8... within the period, reply 3.5 h = 100 (15).
assert.equal(score.score, Math.round((66.667 * 40 + 66.667 * 30 + score.updates * 15 + 100 * 15) / 100)); assert.equal(score.gain.part, 'onTime');
assert.equal(lib.factoryScore({ reports: [], replies: report.replies }, [], from, to).score, null, 'One measure alone is not a score');
assert.deepEqual(lib.earnings([orders[0], orders[1], orders[2]], c => c), { orders: 3, cents: 600000, missing: 0, costed: 2, margin: (80000 / 300000) * 100, uncosted: 1 });
assert.equal(lib.isOverdue({ status: 'pending', expectedOn: '2026-12-18' }, to), false, 'A payout due today is not late');
console.log('PASS factory statistics v2 sums: report validation, promised-date lateness, capacity across years, score rules, margin on costed orders only.');

let html = render({}), plain = text(html);
for (const tab of ['Overview', 'Operations', 'Quality']) assert.match(html, new RegExp('aria-pressed="(true|false)">' + tab + '</button>'));
assert.match(plain, /Finance & clients Admins/);
assert.equal(kpi(html, 'Earnings · 30 days'), '€4.6k', 'Orders 3, 4, 5 (GBP converted) and 7'); assert.equal(kpi(html, 'Active orders'), '3'); assert.equal(kpi(html, 'Units in production'), '1,102');
assert.equal(kpi(html, 'Confirmed, not started'), '€1.5k'); assert.equal(kpi(html, 'Next payout'), '€2k'); assert.match(plain, /22 Dec scheduled/);
assert.match(plain, /Shipments due 1 overdue 1/); assert.match(plain, /Weekly updates due 2/);
assert.match(plain, /2 orders went a week without an update: ORD-00000002, ORD-00000004/); assert.match(plain, /DTG earns your best margin: 40% on average, against 20% for Screen print/);
assert.match(plain, /Jan is 60% booked, with room for about 400 more units/); assert.doesNotMatch(plain, /Top \d+%/, 'No invented ranking against other factories');
console.log('PASS factory statistics v2 overview: earnings, active work, payout, score, this week and insights.');

html = render({ tab: 'operations' }); plain = text(html);
assert.equal(kpi(html, 'On-time · bulk'), '50%'); assert.equal(kpi(html, 'On-time · samples'), '100%'); assert.equal(kpi(html, 'Avg days late'), '5'); assert.equal(kpi(html, 'Capacity used · Jan'), '60%');
assert.match(plain, /Preparations/); assert.match(plain, /Preparations adds the most time: \+2 days/); assert.match(plain, /Reasons recorded on 2 late orders/); assert.match(plain, /Materials 50%/);
assert.match(plain, /Delivery problems 2/); assert.match(plain, /ORD-00000002 6?.*Open/); assert.match(plain, /Ana R\. Owner 2 6 3\.5 h 67%/); assert.match(plain, /Ben T\. Cutting lead 0 0 — 0%/);
html = render({ tab: 'quality' }); plain = text(html);
assert.equal(kpi(html, 'First-time QC pass'), '67%'); assert.equal(kpi(html, 'Sent back'), '1'); assert.equal(kpi(html, 'Time to fix'), '1.5 days'); assert.equal(kpi(html, 'Re-samples'), '1'); assert.equal(kpi(html, 'Orders inspected'), '3');
assert.match(plain, /Loose stitching on the cuffs/); assert.match(html, /st2-target/); assert.match(plain, /Changes needed/);
html = render({ tab: 'finance' }); plain = text(html);
assert.equal(kpi(html, 'Margin'), '27%'); assert.match(plain, /on 2 of 7 orders/); assert.equal(kpi(html, 'Pending payouts'), '€2k'); assert.equal(kpi(html, 'Late payouts'), '1'); assert.equal(kpi(html, 'Paid out · YTD'), '€1k');
assert.match(plain, /5 orders have no complete costs yet/); assert.match(plain, /C-2001 2/); assert.match(plain, /Under your minimum of 250 50%/); assert.match(plain, /Repeat/); assert.doesNotMatch(plain, /COST EDITOR/);
hook = 0; overrides = { 3: true }; assert.match(text(render({ tab: 'finance' })), /COST EDITOR true/, 'Add costs opens the cost form'); overrides = {};
console.log('PASS factory statistics v2 operations, quality and finance tabs.');

rates = { EUR: 1 }; plain = text(render({ tab: 'finance' })); assert.match(plain, /1 order could not be converted to EUR/); rates = { EUR: 1, GBP: 1.25, USD: 0.9 };
const unverified = { ...report, orders: [{ ...orders[0], confirmedAt: null }] }; assert.match(text(render({ report: unverified })), /1 order in production or finished has no verified payment/);
// Staff without pricing access.
const staff = { ...report, financial: false, payouts: null, team: null, orders: orders.map(o => ({ ...o, value: null, cost: null, currency: null, client: null })) };
for (const tab of ['overview', 'operations', 'quality', 'finance']) { plain = text(render({ report: staff, tab, canOpenOrders: false })); assert.doesNotMatch(plain, /€|£|Finance & clients|C-1042|Ana R/, tab + ' hides money, clients and team'); }
assert.doesNotMatch(render({ report: staff, tab: 'quality', canOpenOrders: false }), /href="\/manufacturer\/orders/);
for (const tab of ['overview', 'operations', 'quality', 'finance']) { html = render({ report: emptyReport, tab }); plain = text(html); assert.doesNotMatch(plain, /NaN|Infinity|undefined|factoryStatsV2\./, tab); }
assert.match(text(render({ report: emptyReport })), /Not enough finished work/);
for (const tab of ['overview', 'operations', 'quality', 'finance']) assert.doesNotMatch(text(render({ tab })), /NaN|Infinity|undefined|factoryStatsV2\.|factoryStatistics\./, tab);
assert.match(text(render({ report: null, error: 'failed' })), /Could not load statistics\./); assert.match(text(render({ error: 'failed' })), /Showing the last report/);
const denied = render({ report: null, error: 'access' }); assert.match(text(denied), /do not have access/); assert.doesNotMatch(denied, /Retry/); assert.match(text(render({ report: null, loading: true })), /Loading/);
console.log('PASS factory statistics v2 states: missing rate, unverified payment, staff without pricing, empty factory, loading, failed, stale and denied.');

// Page: RPC arguments, invalid response, denied access and a late answer for another factory.
let effects = [], changes = [], calls = [], state = 0, factoryId = 'f1', permissions = ['analytics'], result = { data: report, error: null }, gate = null, lastProps; const refs = []; let ref = 0;
global.window = { addEventListener() {}, removeEventListener() {} }; global.document = { visibilityState: 'visible' };
const page = await load('src/app/pages/manufacturer/ManufacturerStatistics.tsx', n => ({ 'react/jsx-runtime': JsxRuntime, react: { ...React, useState: v => { const i = state++; return [v, x => changes.push([i, x])]; }, useRef: v => refs[ref++] ?? (refs[ref - 1] = { current: v }), useEffect: f => effects.push(f) },
  '../../contexts/AuthContext': { useAuth: () => ({ user: { id: 'u' }, authReady: true }) }, '../../contexts/FactoryAccessContext': { useFactoryAccess: () => ({ ready: true, access: { factoryId, permissions } }) }, '../../lib/factoryStatisticsV2': lib,
  '../../lib/supabaseClient': { isSupabaseConfigured: true, getSupabase: () => ({ rpc: (name, args) => { calls.push([name, args]); return { abortSignal: async () => { if (gate) await gate; return result; } }; } }) },
  '../../components/manufacturer/ManufacturerStatisticsV2': { ManufacturerStatisticsV2: p => { lastProps = p; return null; } } })[n]);
const run = () => { state = 0; ref = 0; effects = []; renderToStaticMarkup(React.createElement(page.ManufacturerStatistics)); }, settle = () => new Promise(r => setTimeout(r, 0));
run(); let stop = effects[0](); await settle(); stop(); assert.deepEqual(calls.at(-1), ['factory_statistics_v2', { p_days: 30 }]); assert.ok(changes.some(([i, v]) => i === 3 && v.report === report)); assert.equal(lastProps.canOpenOrders, false);
for (const bad of [{ data: null, error: { message: 'x' } }, { data: { orders: [] }, error: null }]) { result = bad; changes = []; run(); stop = effects[0](); await settle(); stop(); assert.ok(changes.some(([i, v]) => i === 5 && v === 'failed')); assert.ok(!changes.some(([i]) => i === 3)); }
result = { data: report, error: null }; let release; gate = new Promise(r => release = r); changes = []; run(); stop = effects[0](); factoryId = 'f2'; run(); release(); gate = null; await settle(); stop(); assert.ok(!changes.some(([i]) => i === 3), 'Another factory’s late answer is dropped');
permissions = []; calls = []; changes = []; run(); effects[0](); assert.equal(calls.length, 0); assert.ok(changes.some(([i, v]) => i === 5 && v === 'access'));
console.log('PASS manufacturer statistics page: RPC call, database error, invalid response, factory switch race and denied access.');
