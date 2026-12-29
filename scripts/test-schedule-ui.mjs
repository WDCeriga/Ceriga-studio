import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createServer } from 'vite';
import { launchBrowser } from './support/edgeBrowser.mjs';
import { factory, network, ORDER, TODAY } from './support/scheduleFixture.mjs';

// The Schedule (Figma "Schedule · Redesign") for factories and superadmins in a real browser.
// The database client is replaced completely: these checks never contact the real project.
const harness = '/__schedule.tsx', shots = process.env.CERIGA_SCHEDULE_SHOTS;
const client = `
  export const isSupabaseConfigured = true;
  const copy = value => value == null ? value : JSON.parse(JSON.stringify(value));
  const db = window.db = { calls: [], fail: '', facts: ${JSON.stringify(factory())}, network: ${JSON.stringify(network())}, token: 'a'.repeat(64) };
  window.__setup?.(db);
  const refuse = message => { throw Error(message); };
  const order = key => db.facts.orders.find(o => o.key === key || o.id === key);
  const actions = {
    factory_schedule: () => db.facts, factory_capacity: () => db.facts, admin_schedule: () => db.network,
    factory_schedule_move: a => { const o = order(a.p_order); if (o.revision !== a.p_revision) refuse('Someone else changed this order. Check it and try again'); o.startOn = a.p_start; if (a.p_line) o.lineId = a.p_line; o.revision++; db.facts.log.unshift({ id: 'g' + db.calls.length, at: '${TODAY}T10:00:00Z', orderId: o.id, order: o.name, kind: 'move', before: a.p_before, after: a.p_after, days: a.p_days, missesDue: false, reason: a.p_reason, who: 'Marta' }); return db.facts; },
    factory_schedule_finish: a => { order(a.p_order).finishOn = a.p_finish; return db.facts; },
    factory_schedule_event_save: a => { if (a.p_remove) { db.facts.events = db.facts.events.filter(e => e.id !== a.p_id); db.facts.closures = db.facts.closures.filter(e => e.id !== a.p_id); } else if (a.p_event.kind === 'closure') db.facts.closures.push({ id: 'c' + db.calls.length, start: a.p_event.on, end: a.p_event.until || a.p_event.on, reason: a.p_event.title, revision: 1 }); else db.facts.events.push({ id: 'e' + db.calls.length, until: null, note: '', orderId: null, lineId: null, halfDay: false, details: {}, title: '', ...a.p_event }); return db.facts; },
    save_calendar_availability: a => { if (a.p_remove) db.facts.closures = db.facts.closures.filter(e => e.id !== a.p_id); else db.facts.closures.push({ id: 'c' + db.calls.length, ...a.p_ranges[0], reason: a.p_reason, revision: 1 }); return null; },
    factory_schedule_progress_save: a => { order(a.p_order).progress.push({ stage: a.p_stage, on: a.p_day, done: a.p_done }); return db.facts; },
    factory_planning_save: a => { Object.assign(db.facts.rules, a.p_rules, { askedAt: null, confirmedAt: '${TODAY}T10:00:00Z' }); return db.facts; },
    factory_line_save: a => { if (a.p_remove) db.facts.lines = db.facts.lines.filter(l => l.id !== a.p_id); else if (a.p_id) Object.assign(db.facts.lines.find(l => l.id === a.p_id), a.p_line); else db.facts.lines.push({ id: 'l' + db.calls.length, garments: [], machines: null, people: null, shifts: 1, lead: '', dailyUnits: null, partnerId: null, ...a.p_line }); return db.facts; },
    factory_minutes_save: a => { for (const r of a.p_rows) { db.facts.minutes = db.facts.minutes.filter(m => m.garment !== r.garment); if (r.sewing) db.facts.minutes.push(r); } return db.facts; },
    factory_partner_save: a => { db.facts.partners.push({ id: 'p' + db.calls.length, ...a.p_partner }); return db.facts; },
    factory_calendar_link: a => { if (a.p_reset) db.token = 'b'.repeat(64); return db.token; }, save_calendar_schedule: a => { db.facts.workdays = a.p_days; return null; },
    admin_schedule_ask_capacity: a => { db.network.factories.forEach(f => { if (a.p_factories.includes(f.id)) f.rules.askedAt = '${TODAY}T10:00:00Z'; }); return a.p_factories.length; },
  };
  export const supabaseFunctionUrl = name => 'https://db.example.test/functions/v1/' + name;
  export const getSupabase = () => ({ supabaseUrl: 'https://db.example.test', auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
    rpc: async (name, args) => { db.calls.push([name, copy(args)]); await new Promise(r => setTimeout(r, 5)); if (db.fail && new RegExp(db.fail).test(name)) return { data: null, error: { message: 'Connection lost' } }; if (!actions[name]) return { data: null, error: { message: 'Unknown ' + name } };
      try { return { data: copy(actions[name](args || {})), error: null }; } catch (e) { return { data: null, error: { message: e.message } }; } } });`;
const access = `const access = { factoryId: 'f-1', role: 'owner', permissions: window.__permissions ?? ['calendar','settings','quote','view_orders'] }; export const useFactoryAccess = () => ({ access, ready: true, can: p => access.permissions.includes(p) });`;
const server = await createServer({
  cacheDir: '.sandbox/vite-schedule', logLevel: 'error', server: { host: '127.0.0.1', port: Number(process.env.CERIGA_SCHEDULE_PORT || 5198), hmr: false, watch: null },
  plugins: [{
    name: 'schedule', enforce: 'pre', resolveId: id => id === harness ? id : undefined,
    transform(code, id) {
      const file = id.replaceAll('\\', '/').split('?')[0];
      if (file.endsWith('/src/app/lib/supabaseClient.ts')) return client;
      if (file.endsWith('/src/app/contexts/AuthContext.tsx')) return `const user={id:'u-1',email:'marta@factory.example'};export const useAuth=()=>({user,authReady:true,usingSupabase:true});export const AuthProvider=({children})=>children;`;
      if (file.endsWith('/src/app/contexts/FactoryAccessContext.tsx')) return access;
    },
    load: id => id === harness ? `
      import React from 'react';import {createRoot} from 'react-dom/client';import {BrowserRouter,Routes,Route} from 'react-router';import {Toaster} from 'sonner';
      import {ManufacturerSchedule} from '/src/app/pages/manufacturer/ManufacturerSchedule.tsx';import {CapacityLinesSettings} from '/src/app/pages/manufacturer/CapacityLinesSettings.tsx';import {SuperAdminSchedule} from '/src/app/pages/superadmin/SuperAdminSchedule.tsx';
      import {LanguageProvider} from '/src/app/i18n/LanguageProvider.tsx';import '/src/styles/index.css';import '/src/app/components/superadmin/superadmin-refined.css';
      createRoot(document.getElementById('root')).render(<LanguageProvider><BrowserRouter><div className="sa-shell superadmin-overview-shell"><main className="sa-main"><div className="sa-main-inner"><Routes><Route path="/x/manufacturer" element={<ManufacturerSchedule/>}/><Route path="/x/lines" element={<CapacityLinesSettings/>}/><Route path="/x/superadmin" element={<SuperAdminSchedule/>}/><Route path="*" element={<p>Elsewhere</p>}/></Routes></div></main></div><Toaster/></BrowserRouter></LanguageProvider>);` : undefined,
    configureServer(vite) { vite.middlewares.use('/x', async (req, res, next) => { try { res.setHeader('Content-Type', 'text/html'); res.end(await vite.transformIndexHtml('/x', `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="${harness}"></script></body></html>`)); } catch (error) { next(error); } }); },
  }],
});
let browser;
try {
  await server.listen(); browser = await launchBrowser();
  const errors = [];
  const open = async (path, setup, size) => {
    const page = await browser.newPage(size); page.errors = errors; page.timeout = 40000; // The first load compiles the app.
    // Every date in the fixture is around this moment.
    await page.addInitScript(now => { const Real = Date, shift = Real.parse(now) - Real.now(); window.Date = class extends Real { constructor(...a) { a.length ? super(...a) : super(Real.now() + shift); } static now() { return Real.now() + shift; } }; }, TODAY + 'T10:00:00Z');
    if (setup) await page.addInitScript(setup);
    await page.goto(`http://127.0.0.1:${server.config.server.port}/x/` + path); await page.locator('h1').waitFor().catch(error => { throw new Error(error.message + '\n' + errors.join('\n')); }); page.timeout = 8000; return page;
  };
  const calls = (page, name) => page.evaluate(n => db.calls.filter(c => c[0] === n).map(c => c[1]), name);
  const shot = async (page, name) => { if (shots) { await fs.mkdir(shots, { recursive: true }); await new Promise(r => setTimeout(r, 250)); await page.screenshot({ path: shots + '/' + name + '.png' }); } };
  const untranslated = async page => { const text = await page.evaluate('document.body.innerText'); assert.doesNotMatch(text, /schedule\.[a-z]|\{\{|undefined|\bNaN|\[object/, 'No raw keys or broken values'); };
  const text = page => page.evaluate('document.body.innerText');
  const wait = (page, words) => page.getByText(words).first().waitFor();
  const last = async (page, name) => (await calls(page, name)).at(-1);
  const until = async (check, what) => { for (let i = 0; i < 100; i++) { if (await check()) return; await new Promise(r => setTimeout(r, 30)); } throw new Error('Never happened: ' + what); };
  const button = (page, name) => page.getByRole('button', { name, exact: true });

  const earlier = async () => {
    const page = await open('manufacturer?view=timeline'); await page.locator('.pb').waitFor();
    // The week labels stand exactly above the rows, and every step has its name on the bar or in the list.
    const lined = await page.evaluate(() => [...document.querySelectorAll('.pb .pb-row .pb-track, .pb .pb-weeks')].map(t => { const r = t.getBoundingClientRect(); return Math.round(r.x) + ':' + Math.round(r.width); })); assert.equal(new Set(lined).size, 1, 'Week labels line up with the bars: ' + lined);
    assert.ok(await page.locator('.pb-block b').count() > 3, 'Blocks carry the name of the step');
    // Moving earlier: an order still waiting for materials can be brought forward with the buttons, the date and by dragging.
    await page.evaluate(day => { const o = db.facts.orders.find(x => x.state === 'active' && x.id); const add = n => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);
      Object.assign(o, { name: 'Pull Me', stage: 'preparation', stageOn: add(-1), releasedOn: add(-1), history: [], progress: [], expectedOn: null, finishOn: null, startOn: null, dueOn: add(12), stages: [{ id: 'preparation', duration: 9, unit: 'working_days' }] }); db.facts.events = db.facts.events.filter(e => e.orderId !== o.id); dispatchEvent(new Event('focus')); }, TODAY);
    await page.locator('.pb-name', { hasText: 'Pull Me' }).click(); await button(page, 'Move').click(); await wait(page, 'Moving: Pull Me');
    const date = page.locator('.sc-dialog input[type=date]'), first = await date.inputValue(), finish = () => page.locator('.sc-steps li').run('return all.at(-1).innerText;');
    const before = await finish(); await wait(page, 'Choose another date or line to save'); assert.equal(await button(page, 'Save move').isDisabled(), true);
    await button(page, '1 day earlier').click(); await until(async () => await date.inputValue() < first, 'the date moves earlier'); await button(page, '1 day earlier').click(); await button(page, '1 day earlier').click();
    await wait(page, 'Materials must be ready by'); await until(async () => await finish() !== before, 'the finish moves with it'); await wait(page, 'Add a short reason to save');
    assert.match(await page.locator('.sc-steps').innerText(), /Materials[\s\S]*Cutting[\s\S]*Sewing[\s\S]*Finishing[\s\S]*Quality check[\s\S]*Pack & ship/); await untranslated(page); await shot(page, 'move-earlier');
    const early = await date.inputValue(), grab = await page.evaluate(() => { const bar = document.querySelector('.sc-dialog .is-movable'); bar.scrollIntoView({ block: 'center' }); const r = bar.getBoundingClientRect(), t = bar.closest('.sc-track'); return { x: r.x + r.width / 2, y: r.y + 9, day: t.getBoundingClientRect().width / (Number(getComputedStyle(t.closest('.sc-gantt')).getPropertyValue('--sc-weeks')) * 7) }; });
    const pull = (type, x, buttons) => page.send('Input.dispatchMouseEvent', { type, x, y: grab.y, button: 'left', buttons, clickCount: 1 });
    await pull('mousePressed', grab.x, 1); await pull('mouseMoved', grab.x + grab.day * 3, 1); await pull('mouseMoved', grab.x + grab.day * 7, 1); await pull('mouseReleased', grab.x + grab.day * 7, 0); await until(async () => await date.inputValue() > early, 'dragging in the window moves the date');
    await date.fill(early); await page.getByLabel('Reason (saved to the log)').fill('Fabric is here'); await button(page, 'Save move').click(); await page.getByText('Moving: Pull Me').waitFor({ state: 'detached' });
    const pulledUp = await last(page, 'factory_schedule_move'); assert.equal(pulledUp.p_start, early); assert.ok(pulledUp.p_days < 0 && pulledUp.p_after < pulledUp.p_before, 'Saved as an earlier finish');
    await page.close();
  };
  const timeline = async () => {
    const page = await open('manufacturer?view=timeline'); await page.locator('.pb').waitFor();
    assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'The page never scrolls sideways'); await untranslated(page); await shot(page, 'mf01');
    const body = await text(page); assert.match(body, /All\s*5/); assert.match(body, /1 needs help/); assert.match(body, /13 days late/);
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('.pb-row')].filter(r => r.querySelector('[data-state=quote]')).length), 1, 'Quotes are dashed'); assert.equal(await page.locator('.pb-back small').count(), 1, 'A closure runs down every row');
    // Dragging opens a preview and saves nothing by itself.
    const at = await page.evaluate(() => { const row = [...document.querySelectorAll('.pb-group .pb-row')].find(r => r.textContent.includes('Club Tee')), bar = row.querySelectorAll('[data-move]')[1].getBoundingClientRect(); return { x: bar.x + bar.width / 2, y: bar.y + 9, day: row.querySelector('.pb-track').getBoundingClientRect().width / 56 }; });
    const mouse = (type, x, buttons) => page.send('Input.dispatchMouseEvent', { type, x, y: at.y, button: 'left', buttons, clickCount: 1 });
    await page.evaluate(() => scrollTo(0, 0)); await mouse('mousePressed', at.x, 1); await mouse('mouseMoved', at.x + at.day * 3, 1); await mouse('mouseMoved', at.x + at.day * 7, 1); await mouse('mouseReleased', at.x + at.day * 7, 0);
    await wait(page, 'Moving: Club Tee'); await untranslated(page); await shot(page, 'mf05'); assert.deepEqual(await calls(page, 'factory_schedule_move'), [], 'A drag alone saves nothing');
    assert.equal(await button(page, 'Save move').isDisabled(), true, 'A move needs a reason'); assert.match(await page.locator('.sc-changes').innerText(), /Club Tee finishes/);
    await page.getByLabel('Reason (saved to the log)').fill('Fabric later'); await page.evaluate(() => { db.fail = 'factory_schedule_move'; }); await button(page, 'Save move').click();
    await page.locator('.sc-alert', { hasText: 'Connection lost' }).waitFor(); await page.evaluate(() => { db.fail = ''; }); await button(page, 'Save move').click(); await page.getByText('Moving: Club Tee').waitFor({ state: 'detached' });
    const move = await last(page, 'factory_schedule_move'); assert.equal(move.p_order, ORDER(2)); assert.equal(move.p_reason, 'Fabric later'); assert.equal(move.p_revision, 0); assert.ok(move.p_days > 0 && move.p_start > TODAY && move.p_after >= move.p_before); await page.locator('.or-log summary').click(); await wait(page, '“Fabric later”');
    await page.locator('.pb-name', { hasText: 'Rush Hoodies' }).click(); await page.locator('.sc-dialog').waitFor(); await untranslated(page); await shot(page, 'mf-details'); await button(page, 'Cancel').count().then(n => n ? button(page, 'Cancel').click() : page.locator('.sc-dialog').getByRole('button', { name: 'Close' }).first().click());
    // A block opens a card with the reason for the delay and what can be done about it.
    await page.locator('.pb-row[data-late] .pb-block').first().click(); await page.locator('.pb-card').waitFor(); await new Promise(r => setTimeout(r, 400)); assert.match(await page.locator('.pb-card').innerText(), /Rush Hoodies[\s\S]*\d+ days late[\s\S]*Waiting for Fleece 320 gsm[\s\S]*Open order/); await untranslated(page);
    await button(page, 'Log new date').click(); await shot(page, 'mf-log'); await page.getByLabel('Reason (the customer sees this)').fill('Late fabric'); await button(page, 'Save date').click(); await until(async () => (await calls(page, 'factory_schedule_finish')).length, 'finish date saved');
    assert.equal((await last(page, 'factory_schedule_finish')).p_order, ORDER(3));
    await button(page, 'Sync to calendar').click(); await page.getByLabel('Private calendar address').waitFor(); assert.match(await page.getByLabel('Private calendar address').inputValue(), /schedule-calendar\?key=a{64}$/);
    await button(page, 'Replace link').click(); await button(page, 'Yes, replace it').click(); await until(async () => /b{64}$/.test(await page.getByLabel('Private calendar address').inputValue()), 'a new address'); await page.close();
  };
  const capacity = async () => {
    // The dashboard's "Can I fit it?" link opens the check, ready to type, and only once.
    const linked = await open('manufacturer?view=capacity&fit=1'); await until(async () => linked.evaluate("!!document.activeElement?.closest('#fit-check') && !location.search.includes('fit=')"), 'the fit check is ready'); await linked.close();
    const page = await open('manufacturer?view=capacity', () => { window.__setup = db => { db.facts.rules.askedAt = '2026-12-20T10:00:00Z'; }; }); await page.locator('.sc-heat').waitFor(); await untranslated(page);
    await button(page, 'Yes, it’s right').click(); await page.getByText('Ceriga asked if').waitFor({ state: 'detached' }); assert.deepEqual(await last(page, 'factory_planning_save'), { p_rules: {} }); await shot(page, 'mf02');
    assert.match(await page.locator('.sc-heat').innerText(), /Line A[\s\S]*Line B[\s\S]*Print room/);
    await button(page, 'Check').click(); await wait(page, /Yes, finishes/); await untranslated(page); await shot(page, 'mf02-fit'); await button(page, 'Pencil it in').click(); await until(async () => (await calls(page, 'factory_schedule_event_save')).length, 'pencilled in');
    assert.equal((await last(page, 'factory_schedule_event_save')).p_event.kind, 'pencil');
    await page.getByLabel('Needed by').fill('2026-12-29'); await button(page, 'Check').click(); await wait(page, /Not in time, finishes/);
    await button(page, 'Add 2 Jan').click(); await until(async () => (await last(page, 'factory_schedule_event_save')).p_event.kind === 'overtime', 'overtime'); await page.close();
  };
  const month = async () => {
    const page = await open('manufacturer?view=month'); await page.locator('.sc-calendar').waitFor(); await untranslated(page); await shot(page, 'mf03'); assert.match(await text(page), /December 2026/); assert.match(await page.locator('.sc-calendar').innerText(), /Christmas/);
    await button(page, 'Add closure').click(); await page.getByLabel('Reason').fill('Stock count'); await page.getByLabel('From').fill('2026-12-31'); await shot(page, 'mf03-add'); await button(page, 'Save').click(); await wait(page, 'Stock count');
    assert.deepEqual((await last(page, 'save_calendar_availability')).p_ranges, [{ start: '2026-12-31', end: '2026-12-31' }]);
    await button(page, 'Add closure').click(); await page.getByLabel('What is it?').selectOption('delivery'); await page.getByLabel('What', { exact: true }).fill('Zips'); await page.getByLabel('For order').selectOption(ORDER(2)); await button(page, 'Save').click(); await wait(page, 'In: Zips');
    await button(page, 'Remove Zips').click(); await page.getByText('In: Zips').waitFor({ state: 'detached' }); await page.close();
    const day = await open('manufacturer?view=today'); await day.locator('.sc-floor').waitFor(); await untranslated(day); await shot(day, 'mf04');
    await day.locator('.sc-floor').getByRole('button', { name: 'Update' }).first().click(); await day.getByLabel('Pieces done today').fill('120'); await day.locator('.sc-update').getByRole('button', { name: 'Save' }).click(); await wait(day, /120 of \d+ pieces today/);
    assert.deepEqual(await last(day, 'factory_schedule_progress_save'), { p_order: ORDER(1), p_stage: 'sewing', p_day: TODAY, p_done: 120 });
    await button(day, 'Floor screen mode').click(); await day.locator('.is-floor').waitFor(); await shot(day, 'mf04-floor'); await button(day, 'Leave floor screen').click(); await day.locator('.is-floor').waitFor({ state: 'detached' });
    await button(day, 'Pull forward').click(); await wait(day, /Moving: /); await day.close();
  };
  const settings = async () => {
    const page = await open('lines'); await page.locator('.sc-choice').waitFor(); await untranslated(page); await shot(page, 'mf07');
    await button(page, 'Add line').click(); await page.getByLabel('Name').fill('Line C'); await page.getByLabel('Machines').fill('6'); await shot(page, 'mf07-line'); await page.locator('.sc-dialog').getByRole('button', { name: 'Save' }).click(); await page.getByText('Add line', { exact: true }).first().waitFor(); await until(async () => /Line C/.test(await page.locator('.st2-table').first().innerText()), 'the new line'); await until(async () => await page.locator('.sc-dialog').count() === 0, 'dialog closed'); assert.equal((await last(page, 'factory_line_save')).p_line.machines, '6');
    await page.getByLabel('Usual efficiency').fill('200'); await page.evaluate(() => document.activeElement.blur()); await wait(page, /Use a number from/); assert.deepEqual(await calls(page, 'factory_planning_save'), [], 'A wrong number is not saved');
    await page.getByLabel('Usual efficiency').fill('80'); await page.evaluate(() => document.activeElement.blur()); await until(async () => (await calls(page, 'factory_planning_save')).length, 'efficiency saved'); assert.deepEqual(await last(page, 'factory_planning_save'), { p_rules: { efficiency: 80 } });
    await page.getByLabel('Sewing minutes for T-shirts').fill('11'); await page.evaluate(() => document.activeElement.blur()); await until(async () => (await calls(page, 'factory_minutes_save')).length, 'minutes saved'); assert.equal((await last(page, 'factory_minutes_save')).p_rows[0].sewing, '11');
    await page.getByRole('button', { name: /^Monthly units/ }).click(); await until(async () => (await last(page, 'factory_planning_save')).p_rules.method === 'monthly', 'monthly');
    await button(page, 'Sat').click(); await page.locator('.sc-stack > .st2-card', { hasText: 'Time zone' }).getByRole('button', { name: 'Save' }).click(); await until(async () => (await calls(page, 'save_calendar_schedule')).length, 'working days'); assert.deepEqual((await last(page, 'save_calendar_schedule')).p_days, [1, 2, 3, 4, 5, 6]); await page.close();
  };
  const limits = async () => {
    const empty = await open('manufacturer', () => { window.__setup = db => { Object.assign(db.facts, { orders: [], events: [], closures: [], log: [], lines: [], minutes: [], monthly: 0, garments: [] }); db.facts.rules.method = 'monthly'; }; });
    for (const view of ['Timeline', 'Capacity', 'Month', 'Today']) { await empty.locator('.sc-views').getByRole('button', { name: view }).click(); await untranslated(empty); await shot(empty, 'empty-' + view.toLowerCase()); } assert.match(await text(empty), /capacity is not set/); await empty.close();
    const refused = await open('manufacturer', () => { window.__permissions = ['view_orders']; }); await wait(refused, /You need calendar access/); assert.deepEqual(await calls(refused, 'factory_schedule'), [], 'Nothing is asked without access'); await refused.close();
    const broken = await open('manufacturer', () => { window.__setup = db => { db.fail = 'factory_schedule'; }; }); await wait(broken, 'The schedule could not be loaded.'); assert.equal(await broken.locator('.pb').count(), 0, 'No made-up schedule'); await broken.evaluate(() => { db.fail = ''; }); await button(broken, 'Try again').click(); await broken.locator('.pb').waitFor(); await broken.close();
    for (const path of ['manufacturer?view=timeline', 'manufacturer?view=month', 'manufacturer?view=capacity', 'lines', 'superadmin?view=network', 'superadmin?view=timeline']) { const phone = await open(path, undefined, { width: 390, height: 844 }); await phone.locator(".st2-card, .pb, .cb").first().waitFor(); const over = await phone.evaluate('document.documentElement.scrollWidth - innerWidth'); await shot(phone, 'phone-' + path.replace(/\W+/g, '-')); assert.ok(over <= 0, path + ' is ' + over + 'px too wide on a phone'); await phone.close(); }
  };
  const superadmin = async () => {
    const page = await open('superadmin'); await page.locator('.sc-heat').waitFor(); await untranslated(page); await shot(page, 'sa01'); const body = await text(page);
    assert.match(body, /Using per-line capacity\n+1 of 3/); assert.match(body, /Porto Knit Co is closed/); assert.match(body, /Lima Tops[\s\S]*\?/);
    await button(page, 'Ask Izmir Denim to confirm').click(); await until(async () => (await calls(page, 'admin_schedule_ask_capacity')).length, 'asked'); assert.deepEqual(await last(page, 'admin_schedule_ask_capacity'), { p_factories: ['f-2'] }); await button(page, 'Ask Izmir Denim to confirm').waitFor({ state: 'detached' });
    await page.getByLabel('Country').selectOption('Turkey'); assert.equal(await page.locator('.sc-heat tbody tr').count(), 1); await page.getByLabel('Country').selectOption('');
    await button(page, 'Timeline').click(); await page.locator('.sc-gantt').waitFor(); await untranslated(page); await shot(page, 'sa02'); assert.equal(await page.locator('.is-movable').count(), 0, 'Superadmins cannot move factory work'); assert.match(await text(page), /18 Dec/);
    await button(page, 'Only at risk').click(); await until(async () => await page.locator('.sc-gantt .sc-name').count() === 1, 'only the late order');
    await button(page, 'Find room').click(); await page.getByLabel('Or start from an order').selectOption('o-9'); await page.getByLabel('Needed by').fill('2027-03-01'); await page.locator('form').getByRole('button', { name: 'Find room' }).click(); await wait(page, /factories can do it/); await untranslated(page); await shot(page, 'sa03');
    const found = await text(page); assert.match(found, /2 factories can do it/); assert.match(found, /Porto Knit Co[\s\S]*90%[\s\S]*Per line/); assert.match(found, /Izmir Denim[\s\S]*Estimate/); assert.match(found, /Lima Tops[\s\S]*Doesn’t make/); assert.equal(await page.getByRole('link', { name: 'Assign' }).count(), 2);
    await page.getByLabel('Needed by').fill('2026-12-23'); await page.locator('form').getByRole('button', { name: 'Find room' }).click(); await wait(page, /No factory can make this in time/); assert.match(await text(page), /days too late/); await page.close();
    const denied = await open('superadmin', () => { window.__setup = db => { db.fail = 'admin_schedule'; }; }); await wait(denied, 'The schedule could not be loaded.'); await denied.close();
  };
  const parts = { timeline, earlier, capacity, month, settings, limits, superadmin }, only = process.argv[2], names = only ? only.split(',') : Object.keys(parts), failed = [];
  for (const name of names) try { await parts[name](); console.log('PASS schedule ' + name); } catch (error) { failed.push(name); console.error('FAIL schedule ' + name + ': ' + error.message.slice(0, 1800)); }
  assert.deepEqual(failed, [], 'Every part passes');
  assert.deepEqual(errors, [], 'No page errors');
  console.log('schedule ui: ok');
} finally { await browser?.close(); await server.close(); }
