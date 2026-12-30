import { ordersLinks } from './support/ordersLinks.mjs';
import { localeMocks } from './support/localeMocks.mjs';
import { report, sessions } from './support/statisticsV2Fixture.mjs';
import assert from 'node:assert/strict'; import { readFile } from 'node:fs/promises'; import { transformWithEsbuild } from 'vite'; import * as React from 'react'; import * as JsxRuntime from 'react/jsx-runtime'; import * as Icons from 'lucide-react'; import { renderToStaticMarkup } from 'react-dom/server';

const load = async (file, resolve) => { const mod = { exports: {} }; new Function('React', 'require', 'module', 'exports', (await transformWithEsbuild(await readFile(file, 'utf8'), file.split('/').pop(), { format: 'cjs' })).code)(React, resolve, mod, mod.exports); return mod.exports; };
// Rates to GBP; a currency missing here cannot be converted, like a missing cached rate.
let rates = { GBP: 1, USD: 0.8, EUR: 0.85 };
const currency = { useCurrency: () => ({ currency: 'GBP' }), formatAccountTotal: n => String(n),
  sumConvertedMinor: (rows, target) => { let total = 0; for (const r of rows) { if (!(r.currency in rates) || !(target in rates)) return undefined; total += Math.round(r.cents * rates[r.currency] / rates[target]); } return total; } };
const base = { 'react/jsx-runtime': JsxRuntime, react: { ...React, useState: i => [typeof i === 'function' ? i() : i, () => {}], useMemo: f => f() }, 'react-router': { Link: ({ to, children, ...p }) => React.createElement('a', { href: to, ...p }, children) }, 'lucide-react': Icons,
  '../../lib/ordersLinks': ordersLinks, '../../lib/accountCurrency': currency, '../../lib/currency': { formatMoney: (n, c) => c + ' ' + (n / 100).toFixed(2) }, '../../i18n/i18n': localeMocks['../../i18n/i18n'],
  '../../data/builderSteps': { builderSteps: [{ id: 1, title: 'Measurement' }, { id: 2, title: 'Fabric' }, { id: 4, title: 'Sleeves' }, { id: 9, title: 'Upload references' }] } };
const resolver = extra => n => n.endsWith('.css') ? {} : n in extra ? extra[n] : base[n];
const oldView = await load('src/app/components/dashboard/SuperAdminStatisticsView.tsx', resolver({}));
const lib = await load('src/app/lib/statisticsV2.ts', resolver({}));
const parts = await load('src/app/components/dashboard/statisticsParts.tsx', resolver({ '../../lib/statisticsV2': lib }));
const v2 = await load('src/app/components/dashboard/SuperAdminStatisticsV2.tsx', resolver({ '../orders/StepDays': { StepDaysReport: () => React.createElement('section', null, 'Where the days go') }, './SuperAdminStatisticsView': oldView, './statisticsParts': parts, '../../lib/statisticsV2': lib }));

const props = { report, sessions, days: 30, loading: false, error: '', onTab: () => {}, onDays: () => {}, onRefresh: () => {} };
const render = p => renderToStaticMarkup(React.createElement(v2.SuperAdminStatisticsV2, { ...props, ...p }));
const text = html => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');
const kpi = (html, label) => { const m = html.match(new RegExp('<span>' + label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '</span><strong>([^<]*)</strong>')); assert.ok(m, 'KPI ' + label + ' is shown'); return m[1]; };

assert.ok(lib.validV2(report), 'The fixture matches the RPC shape');
assert.equal(lib.validV2({ ...report, orders: null }), false); assert.equal(lib.validV2(null), false);
assert.equal(lib.csv([['=SUM(A1)', 'a,b', 'say "hi"', null, 3]]), "'=SUM(A1),\"a,b\",\"say \"\"hi\"\"\",,3", 'CSV escapes formulas, commas and quotes');
assert.deepEqual(lib.economics(report.orders[2], (c, cur) => cur === 'GBP' ? c : undefined), { revenue: 9875, factory: 5000, shipFees: 4000, profit: 875, costKnown: true }, 'Price splits into factory, shipping and markup');
assert.equal(lib.economics({ ...report.orders[0], markup: null }, c => c).costKnown, false, 'Orders without a cost breakdown are flagged');
console.log('PASS statistics v2 lib: report validation, CSV escaping and price split.');

let html = render({ tab: 'overview' }), plain = text(html);
for (const tab of ['Overview', 'Product usage', 'Orders', 'Financial', 'Users', 'Team']) assert.match(html, new RegExp('aria-pressed="(true|false)">' + tab + '</button>'));
assert.match(html, /aria-pressed="true">Overview/); assert.match(plain, /Compare to previous period/); assert.match(plain, /Last 30 days/);
assert.equal(kpi(html, 'Revenue'), '£1.7k', 'Paid orders this period, USD converted to the account currency');
assert.equal(kpi(html, 'Orders'), '5', 'Orders created this period, drafts excluded by the database');
assert.equal(kpi(html, 'Active brands'), '3');
assert.match(plain, /▲ 112%/, 'Revenue is compared with the previous period');
assert.doesNotMatch(plain, /could not be converted/, 'No conversion warning when every rate is known');
assert.match(plain, /2 orders below 20% margin/); assert.match(plain, /1 balance overdue · £600/); assert.match(plain, /2 factory quotes waiting · oldest 28 h/);
assert.match(html, /href="\/superadmin\/users"/);
console.log('PASS statistics v2 overview: six tabs, converted revenue with comparison, active brands, attention items and links.');

rates = { GBP: 1, EUR: 0.85 };
plain = text(render({ tab: 'overview' }));
assert.match(plain, /1 order could not be converted to GBP because exchange rates are unavailable/, 'A missing rate is reported, not counted as zero');
plain = text(render({ tab: 'financial' }));
assert.match(plain, /Money in —/, 'Money in is unknown when a paid order cannot be converted');
rates = {};
html = render({ tab: 'financial' });
assert.equal(kpi(html, 'Revenue'), '—', 'Revenue is unknown, not £0, when no order converts');
rates = { GBP: 1, USD: 0.8, EUR: 0.85 };
console.log('PASS statistics v2 currency: missing-rate warning, unknown money shown as a dash.');

html = render({ tab: 'usage' }); plain = text(html);
assert.equal(kpi(html, 'Active users'), '9'); assert.equal(kpi(html, 'Back within 7 days'), '33%'); assert.equal(kpi(html, 'Failed uploads'), '2');
assert.match(plain, /Signed up 7 · 100%/); assert.match(plain, /Paid 1 · 14%/); assert.match(plain, /Biggest drop: Saved first design → Requested a quote \(50% lost\)/);
assert.match(plain, /#242B32 \+ #9B9B91/); assert.match(plain, /Busiest: 20:00–22:00/); assert.match(plain, /Desktop 88%/);
console.log('PASS statistics v2 usage: KPIs, sign-up funnel and biggest drop, colour combos, busiest hours, devices.');

html = render({ tab: 'orders' }); plain = text(html);
assert.equal(kpi(html, 'Orders'), '5'); assert.equal(kpi(html, 'On-time delivery'), '75%'); assert.equal(kpi(html, 'QC pass rate'), '75%');
assert.match(plain, /Fit \/ measurements 3/); assert.match(plain, /Timeline too long/); assert.match(plain, /Atlas Apparel 3 100%/);
console.log('PASS statistics v2 orders: delivery and QC KPIs, QC issues, refund reasons, factory table.');

html = render({ tab: 'financial' }); plain = text(html);
assert.equal(kpi(html, 'Gross margin'), '32%');
assert.match(plain, /Order o3 Kith & Co Hoodie GBP 98.75 GBP 50.00 9%/, 'Below-margin orders show the factory cost');
assert.match(plain, /Subscriptions could not be loaded/, 'Missing subscription figures are said, not invented');
const subscriptions = { mode: 'test', plans: [{ name: 'Creator', priceCents: 2200, currency: 'EUR', subscribers: 1 }, { name: 'Studio', priceCents: 5900, currency: 'EUR', subscribers: 2 }], topups: 1, requests: 12, creditsUsed: 180 };
assert.equal(lib.validSubscriptions(subscriptions), true); assert.equal(lib.validSubscriptions({ ...subscriptions, plans: null }), false); assert.equal(lib.validSubscriptions(null), false);
const withSubs = text(render({ tab: 'financial', subscriptions }));
assert.match(withSubs, /Creator 1 subscriber/); assert.match(withSubs, /Studio 2 subscribers/); assert.match(withSubs, /Monthly value GBP 119\.00/, '€22 + 2 × €59, converted'); assert.match(withSubs, /AI credits used 180/); assert.match(withSubs, /not counted in revenue/);
assert.equal(withSubs.replace(/Subscriptions Customers.*?not counted in revenue\./, ''), plain.replace(/Subscriptions Customers.*?Refresh to try again\./, ''), 'test payments never change the revenue figures');
assert.doesNotMatch(text(render({ tab: 'financial', subscriptions: { ...subscriptions, mode: 'live' } })), /Test mode/);
assert.match(plain, /Paid to factories £400/); assert.match(plain, /Factory payouts pending £200/);
console.log('PASS statistics v2 financial: margin, below-margin orders, cash and payouts, honest subscriptions state.');

html = render({ tab: 'users' }); plain = text(html);
assert.equal(kpi(html, 'Total accounts'), '5', 'Brands and manufacturers, not team or workers'); assert.equal(kpi(html, 'Factory workers'), '1');
assert.match(plain, /Atlas Apparel Manufacturer 40 days No activity/); assert.match(plain, /View individual user journeys/);
assert.match(render({ tab: 'users', usersView: React.createElement('p', null, 'Drill-down here') }), /Drill-down here/);
console.log('PASS statistics v2 users: account counts, at-risk accounts, journeys link and drill-down slot.');

html = render({ tab: 'team' }); plain = text(html);
assert.equal(kpi(html, 'Tasks completed'), '12'); assert.equal(kpi(html, 'Overdue tasks'), '2');
assert.match(plain, /Sam E\. 6 8 2/); assert.match(plain, /Overloaded/); assert.match(plain, /Factory applications Oldest 3.3 days 1 Overdue/);
assert.match(plain, /Tue is busiest/);
console.log('PASS statistics v2 team: task KPIs, workload, approvals waiting, busiest day.');

const empty = { ...report, orders: [], users: [], factories: [], money: { adjustments: [], payouts: [] }, qc: { defects: [], passed: 0, failed: 0 },
  usage: { ...report.usage, cur: { users: 0, sessions: 0, median: null }, prev: { users: 0, sessions: 0, median: null }, funnel: { cur: {}, prev: {} }, devices: [], hours: Array(24).fill(0), combos: [], singles: [], designs: 0, cohorts: [], failures: { artwork: 0, techpack: 0 } },
  support: { chats: 0, firstReplyMin: null, solvedFirst: 0, topics: [], response: [] },
  team: { ...report.team, cur: { done: 0, avgCloseDays: null }, prev: { done: 0, avgCloseDays: null }, overdue: 0, open: 0, people: [], weeks: [], kinds: {}, repeating: 0, blocked: 0, weekdays: Array(7).fill(0), waiting: { quotes: { count: 0, oldest: null }, qc: { count: 0, oldest: null }, factories: { count: 0, oldest: null }, changes: { count: 0, oldest: null } } } };
for (const tab of lib.V2_TABS ?? v2.V2_TABS) assert.doesNotThrow(() => render({ report: empty, sessions: null, tab }), 'Empty ' + tab + ' renders');
assert.match(text(render({ report: empty, sessions: null, tab: 'overview' })), /Nothing crossed a threshold/);
assert.match(text(render({ report: empty, sessions: null, tab: 'financial' })), /No paid orders in this period/);
assert.match(text(render({ report: empty, sessions: null, tab: 'team' })), /Nothing waiting/);
assert.match(render({ report: null, loading: true, tab: 'overview' }), /role="status"/);
html = render({ report: null, error: 'Database unavailable', tab: 'overview' }); assert.match(html, /role="alert"/); assert.match(html, /Database unavailable/);
console.log('PASS statistics v2 states: empty period on every tab, loading and database error.');
