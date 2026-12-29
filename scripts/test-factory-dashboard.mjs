import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createServer } from 'vite';
import { launchBrowser } from './support/edgeBrowser.mjs';
import { factory, ORDER, TODAY } from './support/scheduleFixture.mjs';
import { stock } from './support/materialsFixture.mjs';

// The factory dashboard (Figma "Dashboard · MF · D · Premium (clean & simple)"): its sums, then the page in a real browser.
// The database client is replaced completely: these checks never contact the real project.
const harness = '/__home.tsx', shots = process.env.CERIGA_HOME_SHOTS, NOW = TODAY + 'T09:30:00Z';
const day = n => new Date(Date.parse(TODAY) + n * 864e5).toISOString().slice(0, 10), at = n => day(n) + 'T08:00:00Z';
const order = (n, title, more = {}) => ({ id: ORDER(n), kind: 'production', title, garment: 'Hoodies', colour: 'Black', units: '400', run: 'bulk', status: 'processing', factoryStatus: 'accepted', qcStatus: null, released: true, stage: 'cutting_sewing', progressAt: at(0), delayed: false, due: day(30),
  createdAt: at(-40), updatedAt: at(0), completedAt: null, starred: false, viewedAt: null, mine: false, lastAction: null, lastActionAt: null, ref: 'P-1', client: 'C-1', drafting: false, expected: null, ...more });
const orders = [
  order(1, 'Spring Drop Hoodies', { units: '1200', colour: 'Sage' }), order(2, 'Club Tee', { stage: 'preparation', units: '2400', due: day(5), expected: day(7), progressAt: at(-20) }),
  order(3, 'Rush Hoodies', { stage: 'quality_control', units: '900', due: day(-3), colour: 'Red' }), order(6, 'Fleece Zip', { qcStatus: 'pending_review', units: '100' }), order(7, 'Track Top', { stage: 'finishing', units: '50' }),
  order(8, 'Winter Coat', { stage: 'finishing', units: '50', due: day(60) }),
  order(5, 'Winter Hoodie quote', { status: 'submitted', factoryStatus: 'pending', released: false, stage: null, due: day(2), units: '500' }), order(9, 'Old Tee', { status: 'completed', factoryStatus: 'completed', due: day(-60) }),
];
const sold = (id, confirmed, value, more = {}) => ({ id, name: id, garment: 'hoodie', kind: 'bulk', client: 'C-1', created: at(-90), status: 'processing', confirmedAt: confirmed, releasedAt: confirmed, startedAt: confirmed, dueAt: at(20), dispatchedAt: null, units: 100, tracked: false, qcStatus: 'none', resample: false, fabric: null, decorations: [], delays: [], updates: [], updatedThisWeek: true, currency: 'EUR', value, cost: null, ...more });
const report = { days: 180, generatedAt: NOW, since: at(-180), previousSince: at(-360), financial: true, factory: { name: 'Porto Knit Co', capacity: 9000, moq: 50 },
  orders: [sold('a', '2026-12-05T10:00:00Z', 4_820_000), sold('b', '2026-11-10T10:00:00Z', 4_000_000, { dispatchedAt: at(-5), dueAt: at(-2) }), sold('c', '2026-11-28T10:00:00Z', 9_000_000, { dispatchedAt: at(-4), dueAt: at(-6) })],
  reports: [{ order: 'b', version: 1, submitted: at(-8), reviewed: at(-7), status: 'approved', issues: false, reason: null, fixedD: null }], stages: [], problems: [], replies: [],
  payouts: [{ order: 'a', currency: 'EUR', cents: 1_240_000, status: 'pending', expectedOn: day(1), receivedAt: null }, { order: 'b', currency: 'EUR', cents: 500_000, status: 'received', expectedOn: null, receivedAt: at(-40) }], team: null };
const thread = (id, more = {}) => ({ id, channel: 'ceriga', scope: null, is_group: false, section: 'ceriga', title: 'Porto Knit Co', other_id: null, factory_id: 'f-1', factory_name: 'Porto Knit Co', member_count: 3, last_message: 'Can you ship by Friday?', last_message_at: at(0), last_sender: 'Sam E.', unread: 2, starred: false, archived: false, muted: false, view_only: false, assigned_to: null, topic: null, linked_order_id: null, ...more });
const threads = [thread('support'), thread('news', { channel: 'announcement', section: 'announcements', last_message: 'Holiday shipping cut-off', unread: 0, last_message_at: at(-1) }), thread('private', { channel: 'team', section: 'team', last_message: 'Private team words' })];
const board = { orders, total: orders.length, delivered30: 1, view: { defaultView: null, canSwitch: true }, setup: { onboarded: true, status: 'active', capacity: true } };
const ALL = ['view_orders', 'quote', 'production', 'qc', 'shipping', 'calendar', 'analytics', 'view_financial', 'inventory', 'settings', 'messages'];

const client = `
  export const isSupabaseConfigured = true;
  const copy = value => value == null ? value : JSON.parse(JSON.stringify(value));
  const db = globalThis.db = ${JSON.stringify({ calls: [], fail: '', board, facts: factory(), report, threads, stock: stock() })};
  globalThis.__setup?.(db);
  const actions = { factory_orders_board: () => db.board, factory_schedule: () => db.facts, factory_statistics_v2: () => db.report, chat_list: () => ({ threads: db.threads, factory_id: 'f-1' }), factory_stock: () => db.stock,
    account_language_preference: () => localStorage.getItem('ceriga_language'), currency_context: () => ({ currency: 'EUR', rates: null }) };
  export const supabaseFunctionUrl = name => name;
  const answer = async (name, args) => { db.calls.push([name, copy(args)]); await new Promise(r => setTimeout(r, 5)); if (db.fail && new RegExp(db.fail).test(name)) return { data: null, error: { message: 'Connection lost' } }; return actions[name] ? { data: copy(actions[name]()), error: null } : { data: null, error: { message: 'Unknown ' + name } }; };
  export const getSupabase = () => ({ auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) }, rpc: (name, args) => { const result = answer(name, args); result.abortSignal = () => result; return result; } });`;
const server = await createServer({
  optimizeDeps: { entries: [], include: ['react', 'react-dom/client', 'react-router', 'lucide-react', 'i18next', 'react-i18next', '@radix-ui/react-dropdown-menu', '@radix-ui/react-dialog'] }, cacheDir: '.sandbox/vite-home', logLevel: 'error', server: { host: '127.0.0.1', port: Number(process.env.CERIGA_HOME_PORT || 5209), hmr: false, watch: null },
  plugins: [{ name: 'home', enforce: 'pre', resolveId: id => id === harness ? id : undefined,
    transform(code, id) {
      const file = id.replaceAll('\\', '/').split('?')[0];
      if (file.endsWith('/src/app/lib/supabaseClient.ts')) return client;
      if (file.endsWith('/src/app/contexts/AuthContext.tsx')) return `const user={id:'u-1',email:'rui@factory.example',name:'Rui Costa'};export const useAuth=()=>({user,authReady:true,usingSupabase:true});export const AuthProvider=({children})=>children;`;
      if (file.endsWith('/src/app/contexts/FactoryAccessContext.tsx')) return code + `\nconst testAccess = { factoryId: window.__noFactory ? null : 'f-1', role: 'owner', permissions: window.__permissions ?? ${JSON.stringify(ALL)}, organisations: [] };`;
    },
    load: id => id === harness ? `
      import React from 'react';import {createRoot} from 'react-dom/client';import {BrowserRouter,Routes,Route,useLocation} from 'react-router';
      import {ManufacturerDashboard} from '/src/app/pages/manufacturer/ManufacturerDashboard.tsx';import {LanguageProvider} from '/src/app/i18n/LanguageProvider.tsx';
      import '/src/styles/index.css';import '/src/app/components/manufacturer/manufacturer-dashboard-shell.css';import '/src/styles/support-chat.css';
      const Elsewhere=()=>{const l=useLocation();return <h1 id="elsewhere">{l.pathname+l.search}</h1>};
      createRoot(document.getElementById('root')).render(<LanguageProvider><BrowserRouter><div className="min-h-dvh manufacturer-home-shell dashboard-redesign-shell"><main className="min-h-dvh" style={{marginLeft:innerWidth>1023?210:0}}><div className="mx-auto max-w-[1600px] px-4 py-6"><Routes><Route path="/x/home" element={<ManufacturerDashboard/>}/><Route path="*" element={<Elsewhere/>}/></Routes></div></main></div></BrowserRouter></LanguageProvider>);` : undefined,
    configureServer(vite) { vite.middlewares.use('/x', async (req, res, next) => { try { res.setHeader('Content-Type', 'text/html'); res.end(await vite.transformIndexHtml('/x', `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="${harness}"></script></body></html>`)); } catch (error) { next(error); } }); },
  }, { name: 'access', enforce: 'pre', transform(code, id) { if (id.replaceAll('\\', '/').split('?')[0].endsWith('/FactoryAccessContext.tsx')) { const next = code.replace(/export const useFactoryAccess=\(\)=>useContext\(Context\);/, 'export const useFactoryAccess=()=>({access:testAccess,ready:true,error:""});'); assert.notEqual(next, code); return next; } } }],
});
let browser;
try {
  await server.listen();
  // ---- Sums
  const h = await server.ssrLoadModule('/src/app/lib/factoryDashboard.ts'), b = await server.ssrLoadModule('/src/app/lib/ordersBoard.ts'), planner = await server.ssrLoadModule('/supabase/functions/_shared/schedulePlanner.ts'), now = Date.parse(NOW), cents = value => value;
  const described = orders.map(row => b.describeOrder(row, 'factory', ALL, now)), floor = h.making(described);
  assert.deepEqual(floor.map(row => row.title), ['Rush Hoodies', 'Club Tee', 'Spring Drop Hoodies', 'Fleece Zip', 'Track Top', 'Winter Coat']); assert.equal(h.unitCount(floor), 4700); assert.equal(h.lateOnes(floor).length, 1); assert.equal(h.dueThisWeek(floor).length, 1);
  const todo = h.tasks(described, threads, ALL, now); assert.deepEqual(todo.map(row => row.kind === 'chat' ? 'chat' : row.action), ['submitQc', 'buildQuote', 'chat', 'sendUpdate'], 'Late first, then nearly due, questions, the rest');
  assert.deepEqual(h.tasks(orders.map(row => b.describeOrder(row, 'factory', ['view_orders'], now)), threads, ['view_orders'], now).map(row => row.kind), ['chat'], 'Only steps this person may take');
  assert.equal(h.orderStatus(floor[0], new Set()).key, 'daysLate'); assert.deepEqual(h.orderStatus(floor[1], new Set()), { tone: 'warn', key: 'slips', values: { count: 2 } }); assert.equal(h.orderStatus(floor[3], new Set()).key, 'withCeriga'); assert.equal(h.orderStatus(floor[4], new Set([floor[4].id])).key, 'materialShort');
  assert.deepEqual(h.loadPeriod('2026-12-10'), { from: '2026-12-10', to: '2026-12-31' }); assert.deepEqual(h.loadPeriod('2026-12-27'), { from: '2027-01-01', to: '2027-01-31' });
  const money = h.owed(report.payouts, cents, now); assert.deepEqual([money.cents, money.count, money.overdue, money.next], [1_240_000, 1, 0, day(1)]); assert.equal(h.owed(report.payouts, () => undefined, now).cents, undefined, 'A missing rate is not zero');
  assert.equal(h.monthEarnings(report, cents, now).change, 21, 'Compared with the same days of November, so the order of the 28th is left out'); assert.equal(h.rating(report, now).onTime, 50);
  const plan = planner.planFactory(factory()), lines = h.onTheFloor(factory(), plan); assert.deepEqual(lines.map(row => [row.name, row.order?.fact.name ?? null]), [['Line A', 'Spring Drop Hoodies'], ['Line B', null]]);
  assert.equal(h.sparkline([0, 0, 0]), ''); assert.equal(h.sparkline([1, 3]).split(' ').length, 2);

  // ---- Page
  browser = await launchBrowser(); const errors = [];
  const open = async (setup, size = { width: 1440, height: 1100 }) => {
    const page = await browser.newPage(size); page.errors = errors; page.timeout = 25000;
    await page.addInitScript(now => { const Real = Date, shift = Real.parse(now) - Real.now(); window.Date = class extends Real { constructor(...a) { a.length ? super(...a) : super(Real.now() + shift); } static now() { return Real.now() + shift; } }; }, NOW);
    if (setup) await page.addInitScript(setup);
    await page.goto(`http://127.0.0.1:${server.config.server.port}/x/home`); await page.locator('#root>*').first().waitFor(); return page;
  };
  const text = page => page.evaluate('document.body.innerText'), shot = async (page, name) => { if (shots) { await fs.mkdir(shots, { recursive: true }); await new Promise(r => setTimeout(r, 250)); await page.screenshot({ path: shots + '/' + name + '.png' }); } };
  const until = async (check, what) => { for (let i = 0; i < 150; i++) { if (await check()) return; await new Promise(r => setTimeout(r, 30)); } throw new Error('Never happened: ' + what); };
  const clean = async page => { const all = await text(page); assert.doesNotMatch(all, /factoryHome\.|ordersBoard\.|\.\.|\{\{|undefined|\bNaN|\[object/, 'No raw keys or broken values'); assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'The page never scrolls sideways'); };
  const ready = page => until(async () => (await page.locator('.fh-wait,.fh-ghost').count()) === 0, 'everything loads'), press = (page, key) => page.send('Input.dispatchKeyEvent', { type: 'keyDown', key, text: key }).then(() => page.send('Input.dispatchKeyEvent', { type: 'keyUp', key }));
  const landed = async page => { await page.locator('#elsewhere').waitFor(); return page.locator('#elsewhere').innerText(); };

  // Home has two tabs: what to do now, and what is coming up.
  const ahead = async page => { await page.locator('.fh-tabs button:nth-of-type(2)').click(); await ready(page); await clean(page); return text(page); };
  let page = await open(); await ready(page); await clean(page); await shot(page, 'desktop'); let body = await text(page);
  assert.match(body, /Good (morning|afternoon), Rui\./); assert.match(body, /4 things need you\.\s+€12,400 is on its way\. Line [AB] is \d+% booked for (Dec|Jan)\./);
  for (const words of [/Active orders\s+6\s+4,700 units/, /Due this week\s+1\s+1 late/, /€12\.4K\s+paid 22 Dec/i, /€48\.2K\s+\+21% vs same days in Nov/i, /50% on time/, /Do this first[\s\S]*?Overdue 3 days\s+Rush Hoodies\s+900 pcs[^\n]*\s+Submit QC/, /Winter Hoodie quote[\s\S]*?Build quote/, /2,400\s+Prep\s*1 job/, /Ceriga sent you 2 messages/, /Holiday shipping cut-off/]) assert.match(body, words);
  assert.doesNotMatch(body, /Private team words|Old Tee/, 'Team chats and finished orders stay out');
  body = await ahead(page);
  for (const words of [/6 ORDERS|6 orders · see all/, /3d late/, /\+2 days/, /With Ceriga/, /Line B\s+Free today/, /Closed · Christmas/, /Brushed fleece/, /YKK zip/]) assert.match(body, words);
  assert.doesNotMatch(body, /Private team words|Old Tee/, 'Team chats and finished orders stay out');
  assert.equal(await page.locator('.fh-production li').count(), 5); assert.equal(await page.locator('.fh-steps .is-problem').count(), 1);
  await page.locator('.fh-new').click(); await page.locator('[role=menuitem]').first().waitFor(); await shot(page, 'menu'); await press(page, 'q'); assert.equal(await page.locator('#elsewhere').count(), 0, 'Shortcuts rest while the menu is open'); await page.locator('[role=menuitem]', { hasText: 'Closed day or visit' }).click(); assert.equal(await landed(page), '/manufacturer/schedule?view=month'); await page.close();
  page = await open(); await ready(page); await press(page, 'f'); assert.equal(await landed(page), '/manufacturer/schedule?view=capacity&fit=1'); await page.close();
  page = await open(); await ready(page); await page.getByRole('link', { name: /^Submit QC: Rush Hoodies/ }).click(); assert.equal(await landed(page), `/manufacturer/orders/${ORDER(3)}?tab=qc`); await page.close();

  // One part failing leaves the rest, says so, and can be tried again.
  page = await open(() => { window.__setup = db => { db.fail = 'factory_schedule|chat_list'; }; }); await until(async () => await page.locator('.fh-error').count() >= 1, 'the failed parts say so'); await ready(page); body = await text(page); assert.match(body, /Rush Hoodies/); body += await ahead(page); assert.ok(await page.locator('.fh-error').count() >= 2, 'So does the other tab'); assert.match(body, /could not be loaded/); assert.doesNotMatch(body, /booked for|Free today|No messages yet|Nothing planned/, 'Nothing is made up'); await shot(page, 'failed');
  await page.evaluate(() => { db.fail = ''; }); await page.locator('#fh-floor').waitFor(); await page.locator('section[aria-labelledby=fh-floor] button').click(); await until(async () => /Free today/.test(await text(page)), 'trying again works'); await page.close();
  // Staff see only what they may see, and nothing else is asked for.
  page = await open(() => { window.__permissions = ['view_orders', 'production']; }); await ready(page); body = await text(page); body += await ahead(page); assert.doesNotMatch(body, /Owed to you|Earnings|Rating|On the floor|Stock|Message Ceriga|New quote/i); assert.deepEqual(await page.evaluate(() => [...new Set(db.calls.map(c => c[0]))].filter(n => /^factory_|chat/.test(n))), ['factory_orders_board']); await clean(page); await shot(page, 'staff'); await page.close();
  page = await open(() => { window.__setup = db => { db.report.financial = false; db.report.payouts = null; }; }); await ready(page); body = await text(page); assert.doesNotMatch(body, /Owed to you|Earnings/); assert.match(body, /Rating/); await page.close();
  // A new factory.
  page = await open(() => { window.__setup = db => { Object.assign(db.board, { orders: [], setup: { onboarded: true, status: 'pending', capacity: false } }); Object.assign(db.facts, { orders: [], events: [], closures: [], lines: [], monthly: 0 }); Object.assign(db.report, { orders: [], reports: [], payouts: [] }); db.threads = []; db.stock.tracking = false; }; }); await ready(page); body = await text(page); await clean(page); await shot(page, 'new-factory'); body += await ahead(page);
  for (const words of [/Nothing needs you right now/, /Your first request will appear here/, /Nothing in production/, /Finish setting up/, /Set your capacity/, /nothing outstanding/, /not enough orders yet/, /Stock tracking is off/, /No messages yet/, /Nothing planned/]) assert.match(body, words); await page.close();
  page = await open(() => { window.__noFactory = true; }); await page.locator('[role=alert]').waitFor(); assert.match(await text(page), /active factory workspace/); await page.close();
  // Phone, and every language.
  page = await open(undefined, { width: 390, height: 844 }); await ready(page); await clean(page); await shot(page, 'phone'); await page.close();
  for (const language of ['es', 'fr', 'pt', 'tr', 'zh-CN']) { page = await open(new Function('localStorage.setItem("ceriga_language", ' + JSON.stringify(language) + ')')); await ready(page); await clean(page); assert.doesNotMatch(await text(page), /things need you|On the floor|On track/i, language + ' is translated'); await shot(page, language); await page.close(); }
  assert.deepEqual(errors, []); console.log('PASS factory dashboard: sums, layout, actions, shortcuts, failures, permissions, new factory, phone and languages');
} finally { await browser?.close(); await server.close(); }
