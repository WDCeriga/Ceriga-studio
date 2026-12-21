import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createServer } from 'vite';
import { launchBrowser } from './support/edgeBrowser.mjs';

// The database client is replaced completely: these checks never contact the real project.
const harness = '/__factory-setup.tsx', shots = process.env.CERIGA_SETUP_SHOTS;
const client = `
  export const isSupabaseConfigured = true;
  const db = window.db = { details: null, settings: null, pricing: null, complete: false, calls: [], fail: '',
    capacity: { rules: { method: 'monthly', shiftHours: 8, efficiency: 80, bufferDays: 3, overtime: 0, warnOver: 90, pencilQuotes: true, confirmedAt: null, askedAt: null }, lines: [], minutes: [], partners: [], monthly: 9000, garments: [], workdays: null, timezone: 'UTC', revision: 0 }, certificates: { revision: 0, data: { items: [] } }, rows: { manufacturer_availability: [], manufacturer_portfolio_items: [] }, files: [],
    state: { members: [{ id: 'setup-tests', name: 'Ana Silva', role: 'owner', canEdit: true }, { id: 'm2', name: 'Rui Costa', role: 'admin', canEdit: true }, { id: 'm3', name: 'Lia', role: 'staff', canEdit: false }], assignments: [], requests: [], calendar: { workdays: null, timezone: 'UTC', revision: 0 }, verification: { status: 'not_submitted' }, verified: false, portfolio: 0 } };
  const copy = value => value == null ? value : JSON.parse(JSON.stringify(value));
  const actions = {
    factory_operational_settings: () => db.settings, factory_workspace_profile: () => db.details && { profile_details: db.details, pricing: db.pricing },
    save_manufacturer_profile: a => { if (a.p_complete) { if (!(a.p_profile.generalMoq > 0)) throw Error('Enter a minimum'); db.complete = true; } db.details = { ...a.p_profile, updatedAt: new Date().toISOString() }; return 'setup-tests'; },
    save_factory_operational_settings: a => { db.settings = a.p_settings; return true; }, save_factory_pricing: a => { db.pricing = a.p_pricing; return true; },
    factory_setup_state: () => db.state, factory_setup_matches: () => ({ orders: 20, fit: 9, gains: [{ kind: 'decoration', detail: 'Puff printing', count: 4 }, { kind: 'minimum', detail: '', count: 2 }] }),
    factory_setup_assign: a => { db.state.assignments = db.state.assignments.filter(x => x.section !== a.p_section); if (a.p_member) db.state.assignments.push({ section: a.p_section, member: a.p_member, at: new Date().toISOString(), remindedAt: null }); return db.state; },
    factory_setup_remind: a => { db.state.assignments.find(x => x.section === a.p_section).remindedAt = new Date().toISOString(); return db.state; },
    factory_setup_request: a => { db.state.requests.unshift({ id: 'r' + db.state.requests.length, kind: a.p_kind, language: a.p_language, preferredAt: a.p_preferred, message: a.p_message, at: new Date().toISOString(), status: 'open' }); return db.state; },
    factory_setup_request_cancel: a => { db.state.requests.find(x => x.id === a.p_id).status = 'cancelled'; return db.state; },
    save_calendar_schedule: a => { db.state.calendar = { workdays: a.p_days, timezone: a.p_timezone, revision: 1 }; return true; },
    save_calendar_availability: a => { if (a.p_remove) db.rows.manufacturer_availability.find(x => x.id === a.p_id).status = 'withdrawn'; else db.rows.manufacturer_availability.push({ id: 'c1', starts_on: a.p_ranges[0].start, ends_on: a.p_ranges[0].end, reason: a.p_reason, status: 'approved', revision: 1 }); return true; },
    factory_capacity: () => ({ ...db.capacity, garments: db.details?.garments ?? [] }),
    factory_line_save: a => { const n = a.p_line; db.capacity.lines.push({ id: 'l' + db.capacity.lines.length, area: n.area, name: n.name, garments: n.garments, machines: Number(n.machines) || null, people: Number(n.people) || null, shifts: Number(n.shifts), lead: n.lead, dailyUnits: Number(n.dailyUnits) || null, partnerId: n.partnerId || null }); return actions.factory_capacity(); },
    factory_minutes_save: a => { db.capacity.minutes = a.p_rows.map(x => ({ garment: x.garment, sewing: Number(x.sewing), finishing: null, lineId: null })); return actions.factory_capacity(); },
    factory_planning_save: a => { Object.assign(db.capacity.rules, a.p_rules); return actions.factory_capacity(); },
    factory_statistics_v2: () => ({ orders: [] }),
    factory_settings_section: a => { if (a.p_data) db.certificates = { revision: db.certificates.revision + 1, data: a.p_data }; return db.certificates; },
    current_factory_id: () => 'setup-tests',
    submit_factory_verification: () => { db.state.verification = { status: 'pending_review', submittedAt: new Date().toISOString() }; return true; },
    save_portfolio_item: a => { db.rows.manufacturer_portfolio_items.push({ ...a.p_item, id: 'p' + db.rows.manufacturer_portfolio_items.length, created_at: new Date().toISOString() }); db.state.portfolio++; return 'p'; },
  };
  const result = async (name, args) => { db.calls.push([name, copy(args)]); await new Promise(r => setTimeout(r, 5)); if (db.fail && new RegExp(db.fail).test(name)) return { data: null, error: { message: 'Connection lost' } }; if (!actions[name]) return { data: null, error: { message: 'No mock for ' + name } }; try { return { data: copy(actions[name](copy(args ?? {}))), error: null }; } catch (error) { return { data: null, error: { message: error.message } }; } };
  const thenable = promise => Object.assign(promise, { abortSignal: () => promise, maybeSingle: () => promise, single: () => promise });
  export const getSupabase = () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'setup-tests', email: 'a@example.test' } }, error: null }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
    rpc: (name, args) => thenable(result(name, args)),
    from: table => { const q = { select: () => q, order: () => q, range: () => q, eq: () => q, maybeSingle: async () => ({ data: null, error: null }), then: (ok, no) => Promise.resolve({ data: copy(db.rows[table] ?? []), error: null }).then(ok, no) }; return q; },
    storage: { from: () => ({ upload: async path => { db.files.push(path); return { data: { path }, error: null }; }, createSignedUrl: async () => ({ data: { signedUrl: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' }, error: null }), createSignedUrls: async paths => ({ data: paths.map(path => ({ path, signedUrl: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' })), error: null }) }) },
    functions: { invoke: async (name, o) => { db.calls.push([name, copy(o.body)]); return { data: { id: 'i1', delivery: 'sent' }, error: null }; } },
  });`;
const server = await createServer({
  cacheDir: '.sandbox/vite-factory-setup', logLevel: 'error', server: { host: '127.0.0.1', port: 5196, hmr: false, watch: null },
  plugins: [{
    name: 'factory-setup', enforce: 'pre', resolveId: id => id === harness ? id : undefined,
    transform(code, id) {
      const file = id.replaceAll('\\', '/').split('?')[0];
      if (file.endsWith('/src/app/lib/supabaseClient.ts')) return client;
      if (file.endsWith('/src/app/contexts/AuthContext.tsx')) return `const user={id:'setup-tests',email:'a@example.test'};export const useAuth=()=>({user,authReady:true,usingSupabase:true});export const AuthProvider=({children})=>children;`;
      if (file.endsWith('/src/app/contexts/FactoryAccessContext.tsx')) return `const access={factoryId:'setup-tests',role:'owner',permissions:(new URLSearchParams(location.search).get('permissions')||'settings,view_financial,calendar,analytics,verification,portfolio,team').split(','),organisations:[]};export const useFactoryAccess=()=>({access,ready:true,error:'',refresh:async()=>{}});export const factoryPageAllowed=()=>true;export const factoryPagePermission=()=>'';export const factoryManagementPages=[];`;
    },
    load: id => id === harness ? `
      import React from 'react';import {createRoot} from 'react-dom/client';import {BrowserRouter,Routes,Route} from 'react-router';
      import {ManufacturerOnboarding} from '/src/app/pages/manufacturer/ManufacturerOnboarding.tsx';import {ManufacturerOnboardingShell} from '/src/app/components/manufacturer/ManufacturerOnboardingShell.tsx';import {LanguageProvider} from '/src/app/i18n/LanguageProvider.tsx';
      import '/src/styles/index.css';
      createRoot(document.getElementById('root')).render(<BrowserRouter><Routes><Route path="/manufacturer/onboarding" element={<ManufacturerOnboardingShell><ManufacturerOnboarding/></ManufacturerOnboardingShell>}/><Route path="*" element={<h1>Left setup</h1>}/></Routes></BrowserRouter>);` : undefined,
    configureServer(vite) { vite.middlewares.use('/manufacturer/onboarding', async (req, res, next) => { try { res.setHeader('Content-Type', 'text/html'); res.end(await vite.transformIndexHtml('/manufacturer/onboarding', `<!doctype html><html lang="en" class="dark"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="${harness}"></script></body></html>`)); } catch (error) { next(error); } }); },
  }],
});
let browser;
try {
  await server.listen(); browser = await launchBrowser();
  const origin = 'http://127.0.0.1:5196', errors = [];
  const open = async (path = '', size) => { const page = await browser.newPage(size); page.errors = errors; await page.addInitScript(() => localStorage.setItem('user', JSON.stringify({ id: 'setup-tests', email: 'a@example.test' }))); await page.goto(origin + '/manufacturer/onboarding' + path); await page.locator('.fs-main h1').waitFor({ timeout: 120000 }); return page; };
  const heading = (page, name) => page.getByRole('heading', { level: 1, name }).waitFor();
  const next = (page, name = 'Save & continue') => page.getByRole('button', { name, exact: true }).click();
  const saved = page => page.getByText('All changes saved').waitFor();
  const shot = async (page, name) => { if (shots) { await fs.mkdir(shots, { recursive: true }); await page.screenshot({ path: shots + '/' + name + '.png' }); } };

  const page = await open();
  await heading(page, /Welcome\. Let’s get you ready/); await shot(page, '01-start');
  assert.equal(await page.getByText('We show a percentage').count(), 0);
  // A template only suggests; nothing is saved until it is confirmed.
  await page.getByRole('button', { name: 'Choose a template' }).click(); await page.getByRole('button', { name: 'Streetwear cut-and-sew' }).click();
  await heading(page, 'Check the template answers'); await shot(page, '02-review');
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('ceriga_mfg_full_profile_setup_tests')).capabilitiesMap), {});
  // Files are read here and differing numbers become a choice.
  if (!await page.locator('.fs-main input[type=file]').count()) await page.getByRole('navigation').getByRole('button', { name: 'Start', exact: true }).click();
  await page.locator('.fs-main input[type=file]').first().setInputFiles([{ name: 'a.csv', mimeType: 'text/csv', buffer: Buffer.from('MOQ,100 pcs\nMonthly capacity,9000 pieces\nSampling 7-10 days\n') }, { name: 'b.txt', mimeType: 'text/plain', buffer: Buffer.from('MOQ: 150 pcs\nsales@norte.example  +351 910 123 456') }]);
  await heading(page, 'We read your files. Please check.');
  await page.getByRole('button', { name: 'Use 100', exact: true }).waitFor(); await shot(page, '02b-conflict'); await page.getByRole('button', { name: 'Use 100', exact: true }).click();
  for (const text of ['Garment dyeing', 'Vintage wash', '3D puff embroidery']) { const row = page.locator('.fs-review li', { hasText: text }); if (await row.count()) await row.getByRole('button', { name: 'Ask per order' }).first().click(); }
  await page.getByRole('button', { name: 'Confirm all' }).click(); await page.getByText('Nothing left to check').waitFor();
  await page.getByRole('button', { name: 'Continue setup' }).click(); await heading(page, 'Your factory');
  assert.equal(await page.getByLabel(/^Email/).inputValue(), 'sales@norte.example');

  // Empty answers are listed and nothing moves on.
  await next(page); await page.getByText('Check these before you go on').waitFor(); assert.ok(await page.getByText('Factory name: Please fill this in.').count()); await shot(page, '03-factory-errors');
  for (const [label, value] of [[/^Factory name/, 'Norte Textil'], [/^Country/, 'Portugal'], [/^City/, 'Porto'], [/^Name/, 'Ana Silva']]) await page.getByLabel(label).first().fill(value);
  await page.getByRole('button', { name: 'Write it from my answers' }).click(); const box = page.getByLabel('What makes your factory'); await box.until(async () => /Norte Textil .* Porto, Portugal\. We make/.test(await box.inputValue()), 'writing the description');
  // A teammate changes another answer at the same time: both are kept.
  await saved(page); await page.evaluate(() => { db.details.website = 'norte.example'; });
  await next(page); await heading(page, 'What can you make?'); await saved(page);
  assert.deepEqual(await page.evaluate(() => [db.details.website, db.details.city]), ['norte.example', 'Porto']);
  await page.getByRole('button', { name: /^Bombers/ }).click(); await page.getByLabel('Search garments').fill('cap'); assert.equal(await page.getByRole('button', { name: /^Hoodies/ }).count(), 0); await page.getByLabel('Search garments').fill(''); await shot(page, '04-make');
  await next(page); await heading(page, 'Garment details'); await shot(page, '04b-garments');
  for (let i = 0; i < 7; i++) { const button = page.getByRole('button', { name: 'Looks right' }); if (!await button.count()) break; await button.click(); }
  await page.getByText('7 of 7 garments confirmed').waitFor(); await next(page);
  await heading(page, 'Printing, embroidery & washes'); await page.getByText('45%').waitFor(); await page.getByText('Decoration: Puff printing').waitFor();
  const embroidery = page.locator('.fs-group', { hasText: 'Patch embroidery' }); await embroidery.locator('.fs-all').getByRole('button', { name: 'Outsourced' }).click(); await embroidery.getByText('All: Outsourced').waitFor();
  await page.getByLabel('Minimum quantity: Patch embroidery').fill('75'); await shot(page, '06-decoration'); await next(page);
  await heading(page, /Minimums, capacity/); assert.equal(await page.getByLabel(/^Minimum per order/).inputValue(), '100');
  await next(page); await page.getByText(/Bulk lead time: Enter both/).waitFor();
  await page.getByLabel('Bulk lead time · From').fill('20'); await page.getByLabel('Bulk lead time · To').fill('30'); await page.getByLabel('Already booked next month').fill('25');
  await page.getByLabel('Price for Hoodies at 100 pieces').fill('18.50'); await page.getByLabel('Price for Hoodies at 1000 pieces').fill('14'); await page.getByLabel('Usual deposit').fill('30'); assert.equal(await page.locator('.fs-table tbody th').first().run('return getComputedStyle(all[0]).color;'), 'rgb(29, 29, 31)', 'Garment names are readable'); await shot(page, '08-capacity');
  await next(page); await heading(page, 'Where you ship'); await page.getByRole('switch', { name: 'European Union' }).check(); await page.getByLabel('Transit days: European Union').fill('4'); await page.getByRole('button', { name: 'Courier', exact: true }).click(); await shot(page, '10-shipping');
  // The database has the final word on finishing level 1.
  await saved(page); await page.evaluate(() => { db.fail = 'save_manufacturer_profile'; }); await next(page, 'Finish level 1'); await page.getByText(/Connection lost/).first().waitFor(); assert.equal(await page.evaluate(() => db.complete), false); await heading(page, 'Where you ship');
  await page.evaluate(() => { db.fail = ''; }); await next(page, 'Finish level 1'); await heading(page, 'You are ready for orders'); await shot(page, '01b-ready');
  const stored = await page.evaluate(() => ({ complete: db.complete, d: db.details, s: db.settings, p: db.pricing }));
  assert.equal(stored.complete, true); assert.equal(stored.d.onboardingComplete, true); assert.deepEqual(stored.d.factorySetup.done.sort(), ['capacity', 'decoration', 'factory', 'make', 'shipping']);
  assert.equal(stored.d.currentAvailableMonthlyCapacity, 6750); assert.deepEqual(stored.p.guidePrices.Hoodies.cents, [1850, null, 1400]); assert.equal(stored.p.depositPercent, 30); assert.equal(Object.values(stored.p.priceBooks)[0].hoodie.maxCents, 1850);
  assert.equal(stored.s.capabilitiesMap['Patch embroidery'], 'outsourced'); assert.equal(stored.s.capabilityAnswers['Garment dyeing'], 'ask'); assert.ok(stored.s.customMethodMoqs.some(x => x.method === 'Patch embroidery' && x.moq === 75)); assert.ok(stored.s.garmentDetails.Jackets.confirmed); assert.deepEqual(stored.d.factorySetup.regions, { EU: { days: 4 } });

  // Levels 2 and 3 and the team.
  const go = (name) => page.getByRole('navigation').getByRole('button', { name }).click();
  await go('How you make it'); await page.locator('.fs-all').first().getByRole('button', { name: 'In-house' }).click(); await shot(page, '05-how'); await next(page);
  await heading(page, 'Labels & packaging'); await shot(page, '07-labels'); await next(page);
  // Production lines save on their own; continuing turns per-line counting on, and a refusal keeps the person on the step.
  await heading(page, 'Production lines'); await page.getByText('Your capacity').first().waitFor(); await page.getByRole('button', { name: 'Add line' }).click(); await page.getByLabel('Machines').fill('12'); await page.locator('.sc-dialog').getByRole('button', { name: 'Save' }).click(); await page.locator('.sc-dialog').waitFor({ state: 'detached' });
  await page.getByLabel('Sewing minutes for Hoodies').fill('21'); await page.locator('.sc-setup').until(async () => (await page.evaluate(() => db.capacity.minutes)).length, 'the sewing time'); await saved(page);
  await page.locator('.sc-setup').until(async () => await page.getByLabel('Sewing minutes for Hoodies').inputValue() === '21', 'the saved minutes to show'); await shot(page, '08b-lines');
  assert.equal(await page.locator('.sc-minutes tbody th').first().run('return getComputedStyle(all[0]).color;'), 'rgb(36, 36, 40)', 'Garment names are readable');
  await page.evaluate(() => { db.fail = 'factory_planning_save'; }); await next(page); await page.getByText('Connection lost').first().waitFor(); await heading(page, 'Production lines'); await page.evaluate(() => { db.fail = ''; }); await next(page);
  await heading(page, 'Your calendar'); assert.deepEqual(await page.evaluate(() => [db.capacity.rules.method, db.capacity.lines[0].machines]), ['lines', 12]); await page.getByRole('button', { name: 'Add closure' }).click(); await page.getByLabel('From', { exact: true }).fill('2027-08-02'); await page.getByLabel('To', { exact: true }).fill('2027-08-13'); await page.getByRole('button', { name: 'Add closure' }).click(); await page.getByText('2 Aug 2027 – 13 Aug 2027').waitFor(); await shot(page, '09-calendar');
  await page.getByRole('combobox', { name: 'Assigned to' }).selectOption('m2'); await page.getByRole('button', { name: 'Send a reminder' }).click(); await page.getByRole('button', { name: 'Reminder sent' }).waitFor(); assert.equal(await page.locator('option', { hasText: 'Lia (cannot edit setup)' }).isDisabled(), true);
  await next(page); await heading(page, 'Quality checks'); assert.deepEqual(await page.evaluate(() => db.state.calendar.workdays), [1, 2, 3, 4, 5]);
  await next(page); await page.getByText('Who checks quality: Choose who').waitFor(); await page.getByRole('button', { name: 'Our own team' }).click(); await shot(page, '11-quality'); await next(page);
  await heading(page, 'Get verified'); await page.getByLabel(/^Registration number/).fill('PT-123'); await page.getByLabel(/^Registered address/).fill('Rua 1, Porto'); const send = page.getByRole('button', { name: 'Send for checking' }); assert.equal(await send.isDisabled(), true);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await page.locator('.fs-review li', { hasText: 'Company registration' }).locator('input[type=file]').setInputFiles({ name: 'registration.png', mimeType: 'image/png', buffer: png }); await page.getByText('registration.png').waitFor();
  await page.getByRole('button', { name: '+ GOTS' }).click(); await page.getByLabel('Expires', { exact: true }).fill(new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10)); await page.getByRole('button', { name: 'Save', exact: true }).click(); await page.getByText('Expiring soon').waitFor(); await shot(page, '12-proof');
  await send.click(); await page.getByText(/Ceriga is checking your documents/).waitFor(); assert.match((await page.evaluate(() => db.calls.find(([n]) => n === 'submit_factory_verification')))[1].p_documents[0], /^setup-tests\/onboarding\/.*registration/);
  await next(page); await heading(page, 'Show your work'); await page.locator('.fs-drop input[type=file]').setInputFiles([{ name: 'bomber_chenille.png', mimeType: 'image/png', buffer: png }, { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('x') }]);
  await page.getByText('Only JPG, PNG and WebP photos').waitFor(); await page.getByRole('button', { name: 'Confirm', exact: true }).click(); await page.getByText('Your photos show methods').waitFor(); await shot(page, '13-work'); await page.getByRole('button', { name: 'Mark as in-house' }).click();
  await saved(page); assert.equal(await page.evaluate(() => db.settings.capabilitiesMap['Chenille embroidery']), 'in_house'); await next(page);
  await heading(page, 'Your team'); await page.getByLabel('Name', { exact: true }).fill('Eva'); await page.getByLabel('Email', { exact: true }).fill('Eva@Example.test'); await page.getByRole('button', { name: 'Send invitation' }).click(); await page.getByText('Invitation email sent.').waitFor(); await page.getByLabel('A quote is due soon').selectOption('m2'); await shot(page, '14-team');
  await next(page, 'Finish setup'); await heading(page, 'You are ready for orders'); await page.getByText('13 of 13 steps done').waitFor();
  await page.getByRole('button', { name: 'Get help from Ceriga' }).click(); await page.getByLabel('What do you need help with?').fill('How do I add a garment?'); await page.getByRole('button', { name: 'Send to Ceriga' }).click(); await page.getByText('Question for Ceriga').waitFor(); await page.getByRole('button', { name: 'Cancel', exact: true }).click(); await page.getByText('Question for Ceriga').waitFor({ state: 'detached' });
  await saved(page);

  // Offline: the answer stays on the device, survives a reload, and "Try again" saves it.
  const keep = await page.evaluate(() => JSON.stringify({ details: db.details, settings: db.settings, pricing: db.pricing, state: db.state }));
  await page.evaluate(() => { db.fail = 'save_'; }); await go('Your factory'); await page.getByLabel(/^City/).fill('Braga'); await page.getByText('Not saved online').waitFor(); await shot(page, 'x-offline');
  await page.addInitScript(data => { const wait = setInterval(() => { if (window.db && !window.db.seeded) { Object.assign(window.db, JSON.parse(data), { seeded: true }); clearInterval(wait); } }, 0); }, keep);
  await page.evaluate(() => { db.fail = ''; }); await page.getByRole('button', { name: 'Try again' }).click(); await saved(page); assert.equal(await page.evaluate(() => db.details.city), 'Braga');
  await page.getByRole('button', { name: 'Exit setup' }).click(); await page.getByText('Left setup').waitFor();
  await page.close();

  // Without price, calendar or document access those parts explain themselves and nothing restricted is requested.
  const limited = await open('?step=capacity&permissions=settings'); await heading(limited, /Minimums, capacity/); await limited.getByText('Only people with access to prices').waitFor(); await limited.getByLabel(/^Minimum per order/).fill('70'); await saved(limited);
  assert.equal(await limited.evaluate(() => db.calls.some(([n]) => n === 'save_factory_pricing' || n === 'factory_settings_section')), false); await limited.close();

  // Phone: no sideways scrolling on any screen, in the longest language too.
  for (const language of ['en', 'fr']) { const phone = await open('', { width: 390, height: 844 }); await phone.evaluate(code => localStorage.setItem('ceriga_language', code), language);
    for (const step of ['start', 'import', 'factory', 'make', 'garments', 'decoration', 'capacity', 'shipping', 'how', 'labels', 'lines', 'calendar', 'quality', 'proof', 'work', 'team']) { await phone.goto(origin + '/manufacturer/onboarding?step=' + step); await phone.locator('.fs-main h1').waitFor(); const wide = await phone.evaluate(() => [document.documentElement.scrollWidth, innerWidth, [...document.querySelectorAll('.fs-layout *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('.fs-scroll')).slice(0, 3).map(e => e.className || e.tagName)]); assert.ok(wide[0] <= wide[1] && !wide[2].length, language + ' ' + step + ' ' + JSON.stringify(wide)); if (language === 'en') await shot(phone, 'm-' + step); }
    await phone.close(); }
  assert.deepEqual(errors, []);
  console.log('PASS factory setup in the browser: template and file review, all thirteen steps, teammate edits kept, database refusal, completion, calendar, verification, portfolio, team, help requests, offline recovery, limited access and phone layout.');
} finally { await browser?.close(); await server.close(); }
