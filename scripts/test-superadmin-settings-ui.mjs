import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createServer } from 'vite';
import { launchBrowser } from './support/edgeBrowser.mjs';

// Superadmin Settings (Figma "redesigned pages" → Settings · SA 01–10) in a real browser.
// The database client is replaced completely: these checks never contact the real project.
const harness = '/__superadmin-settings.tsx', shots = process.env.CERIGA_SETTINGS_SHOTS;
const client = `
  export const isSupabaseConfigured = true;
  const me = 'sa-1', other = 'sa-2';
  const copy = value => value == null ? value : JSON.parse(JSON.stringify(value));
  const categories = ['orders','production','shipping','payments','messages','tasks'];
  const db = window.db = { calls: [], fail: '', denied: !!window.__denied, files: [], signedOut: [], identities: [{ identity_id: 'g1', provider: 'google', created_at: '2026-10-01T09:00:00Z' }, { identity_id: 'e1', provider: 'email' }],
    profile: { name: 'Aoife Byrne', email: 'aoife@ceriga.example', email_confirmed: true, timezone: null, password_changed_at: '2026-11-03T10:00:00Z', phone: '', signature: '', avatar_path: null, prefs: { startPage: 'dashboard', density: 'comfortable', dateFormat: 'long' }, role: 'Operations lead' },
    sessions: [{ id: 's-here', user_agent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/131.0', created_at: '2026-12-01T09:00:00Z', last_active_at: '2026-12-19T09:00:00Z', current: true }, { id: 's-phone', user_agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Safari/604.1', created_at: '2026-11-20T09:00:00Z', last_active_at: '2026-12-02T09:00:00Z', current: false }],
    prefs: Object.fromEntries(categories.map(k => [k, { inApp: true, email: false }])),
    workspace: { name: 'Ceriga Operations', contactEmail: '', timezone: 'Europe/Dublin', language: 'en', currency: 'GBP' },
    settings: {
      company: { legalName: 'Ceriga Ltd', companyNumber: '', vatNumber: '', address: '', supportEmail: 'help@ceriga.example', workingHours: '' },
      account_defaults: { measurements: 'cm', fabricWeight: 'gsm', languages: ['en', 'pt', 'zh-CN'] },
      sensitive_approvals: { credits: true, creditsOver: 1000, deletion: true },
      matching_rules: { minLevel: 'ready', unknown: 'warning', saidNo: 'exclude', excludePaused: true, ranking: ['capacity','unknowns','rating','verified','active'], quoteHours: 48, remindHours: 12, capacityStaleDays: 30, askReminderHours: 24, suggestSecond: true },
      factory_rating_rules: { ordersNeeded: 3, windowMonths: 12, recentBoost: 1.5, recentDays: 90, reviewRequestDays: 2, warnBelow: 65, warnMonths: 2, brandsSeeStars: true, brandsSeeScore: false, factoriesSeeScore: true },
      plan_rules: { trialDays: 14, trialPlan: '', rollover: false }, audit_retention: { years: 7 },
      data_retention: { closedAccountsDays: 90, orderYears: 7, aiLogMonths: 12 }, ai_privacy: { feedbackSharingDefault: false, noTraining: true },
    },
    approvals: [
      { id: 'ap-1', action: 'adjust_credits', subject: 'u-9', subjectName: 'Northline Studio', payload: { delta: 5000 }, reason: 'Launch bonus', requestedBy: 'Jamie', mine: false, requestedAt: '2026-12-19T10:00:00Z', status: 'pending', decidedBy: null, decidedByMe: false, decidedAt: null },
      { id: 'ap-2', action: 'delete_account', subject: 'u-7', subjectName: 'Old Brand', payload: {}, reason: '', requestedBy: 'Aoife Byrne', mine: true, requestedAt: '2026-12-18T10:00:00Z', status: 'pending', decidedBy: null, decidedByMe: false, decidedAt: null },
    ],
    plans: [['creator', 'Creator', 2200, 350, 0, 1], ['studio', 'Studio', 5900, 1000, 1, 0], ['brand', 'Brand', 14900, 2500, 1, 0]].map(([id, name, priceCents, credits, carryMonths, subscribers]) => ({ id, name, priceCents, currency: 'EUR', credits, carryMonths, subscribers })),
    topups: [[100, 700], [500, 2900], [1500, 7500]].map(([credits, priceCents]) => ({ id: 'topup_' + credits, credits, priceCents, currency: 'EUR', validMonths: 12 })), coupons: [],
    costs: [['photo_mockup', 60], ['real_view', 15], ['custom_part', 14], ['photo_regions', 10], ['assistant', 8], ['artwork_image', 6], ['support_chat', 0], ['techpack_analysis', 0], ['techpack_review', 0], ['techpack_submit', 0]].map(([kind, credits]) => ({ action: 'request:' + kind, credits, dailyLimit: 20, uses: kind === 'real_view' ? 12 : 0, avgCostUsd: kind === 'real_view' ? 0.041 : null })),
    mode: 'manual', weights: { quality: 20, delivery: 15, reviews: 15, speed: 10, price: 10, communication: 8, variety: 7, production: 5, reliability: 5, verification: 5 },
    audit: [
      { id: 'a1', action: 'update_settings', kind: 'settings', record: 'company', actor_name: 'Aoife Byrne', created_at: '2026-12-19T10:00:00Z', details: { from: 'cm', to: 'inches' } },
      { id: 'a2', action: 'invite', kind: 'team', record: 'jamie@ceriga.example', actor_name: 'Jamie', created_at: '2026-12-18T10:00:00Z', details: {} },
      { id: 'a3', action: 'adjust_credits', kind: 'accounts', record: 'U-1025 Northline', actor_name: 'Jamie', created_at: '2026-12-17T10:00:00Z', details: { delta: 200 } },
    ],
    privacy: [{ id: 'pr-1', userId: 'u-3', who: 'U-1031 · Lena Park', kind: 'export', note: 'Asked by email', requestedAt: '2026-12-01T10:00:00Z', dueOn: '2026-12-31', status: 'open', handledAt: null },
      { id: 'pr-2', userId: 'u-4', who: 'U-1040 · Tom Ellis', kind: 'delete', note: '', requestedAt: '2026-11-01T10:00:00Z', dueOn: '2026-12-01', status: 'open', handledAt: null }],
  };
  const refuse = message => { throw Error(message); };
  const overview = () => ({ plans: db.plans, topups: db.topups, coupons: db.coupons, costs: db.costs, paymentsMode: 'test', paymentsLive: false, charging: false });
  const checks = {
    company: v => { if (v.supportEmail !== undefined && v.supportEmail && !/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(v.supportEmail)) refuse('Enter a valid support email'); },
    sensitive_approvals: v => { if (v.creditsOver !== undefined && !(v.creditsOver >= 1 && v.creditsOver <= 1000000)) refuse('Use a limit between 1 and 1,000,000'); },
    matching_rules: v => { if (v.quoteHours !== undefined && !(v.quoteHours >= 1 && v.quoteHours <= 720)) refuse('Use 1 to 720 hours'); },
  };
  const actions = {
    admin_my_profile: () => db.profile,
    admin_my_profile_update: a => { const p = a.p_patch; if (p.phone !== undefined && p.phone && !/^[+0-9 ()-]{6,40}$/.test(p.phone)) refuse('Enter a valid phone number');
      const { prefs, ...rest } = p; db.profile = { ...db.profile, ...rest, prefs: { ...db.profile.prefs, ...(prefs || {}) } }; return db.profile; },
    admin_my_sessions: () => db.sessions, admin_revoke_session: a => (db.sessions = db.sessions.filter(s => s.id !== a.p_session)),
    admin_record_security_event: () => null,
    admin_notification_workspace_filtered: () => ({ items: [], preferences: db.prefs, emailAvailable: true, unread: 0, actionCount: 0, total: 0 }),
    admin_notification_preferences_save: a => (db.prefs = a.p_channels),
    admin_settings_get: a => Object.fromEntries(a.p_keys.map(k => [k, db.settings[k]])),
    admin_settings_put: a => { checks[a.p_key]?.(a.p_value); db.settings[a.p_key] = { ...db.settings[a.p_key], ...a.p_value }; return { [a.p_key]: db.settings[a.p_key] }; },
    admin_workspace_settings: () => db.workspace, admin_workspace_settings_save: a => (db.workspace = { ...a.p_settings }),
    admin_currency_overview: () => ({ rates: { EUR: 1, GBP: 0.84, USD: 1.05 }, rateDate: '2026-12-19', provider: 'Frankfurter / ECB', error: null }),
    admin_approvals: () => db.approvals,
    admin_approval_decide: a => { const r = db.approvals.find(x => x.id === a.p_id); if (r.mine) refuse('A second superadmin must approve your own request'); r.status = a.p_approve ? (r.action === 'adjust_credits' ? 'done' : 'approved') : 'declined'; r.decidedBy = 'Aoife Byrne'; r.decidedByMe = true; return db.approvals; },
    admin_approval_cancel: a => { db.approvals.find(x => x.id === a.p_id).status = 'cancelled'; return db.approvals; },
    admin_plans_overview: overview,
    admin_plan_save: a => { const p = a.p_plan; if (db.plans.some(x => x.name === p.name && x.id !== p.id)) refuse('A plan with this name already exists'); if (p.id) Object.assign(db.plans.find(x => x.id === p.id), p); else db.plans.push({ ...p, id: 'pl' + db.plans.length, subscribers: 0 }); return overview(); },
    admin_topup_save: a => { db.topups.push({ id: 't' + (db.topups.length + 1), credits: a.p_credits, priceCents: a.p_price_cents, currency: a.p_currency, validMonths: 12 }); return overview(); },
    admin_coupon_save: a => { const c = a.p_coupon; if (!/^[A-Z0-9_-]{3,24}$/.test(c.code)) refuse('Codes use 3 to 24 letters or numbers'); db.coupons.unshift({ id: 'c' + db.coupons.length, code: c.code, kind: c.kind, amount: c.amount, months: c.months, plan: null, planId: c.planId ?? null, endsOn: c.endsOn ?? null, used: 0 }); return overview(); },
    admin_plan_item_delete: a => { const list = { plan: 'plans', topup: 'topups', coupon: 'coupons' }[a.p_kind]; db[list] = db[list].filter(x => x.id !== a.p_id); return overview(); },
    admin_credit_cost_save: a => { if (!(a.p_credits >= 0 && a.p_credits <= 1000)) refuse('Use 0 to 1000 credits'); db.costs.find(x => x.action === a.p_action).credits = a.p_credits; return overview(); },
    admin_ai_provider_budget: () => ({ limitUsd: 200, chargingEnabled: false, spentUsd: 12, heldUsd: 0, resetsAt: '2027-01-01T00:00:00Z', unpricedCalls: 0, estimatedProviderUsd: 9.6, uncertainUsd: 0, rejectedAttempts: 0, reconciliationCount: 0 }),
    admin_assignment_mode: a => { if (a?.p_mode) db.mode = a.p_mode; return db.mode; },
    admin_matching_settings: () => ({ settings: {}, revision: 1 }), admin_workflow_health: () => null,
    save_factory_weights: a => { db.weights = a.p_weights; return true; },
    admin_integrations_overview: () => ({ email: true, taskReminders: true, payments: true, paymentsMode: 'test', shipping: false, ai: true, aiSpendUsd: 3.42, aiRequests: 57, slack: false, whatsapp: false }),
    admin_audit_v2: a => { let rows = db.audit.filter(r => (a.p_kind === 'all' || r.kind === a.p_kind) && (!a.p_search || JSON.stringify(r).toLowerCase().includes(a.p_search.toLowerCase())));
      return { total: rows.length, page: a.p_page, pageSize: a.p_page_size, rows: rows.slice((a.p_page - 1) * a.p_page_size, a.p_page * a.p_page_size), people: [{ id: me, name: 'Aoife Byrne' }, { id: other, name: 'Jamie' }] }; },
    admin_privacy_requests: () => db.privacy,
    admin_privacy_request_set: a => { db.privacy.find(x => x.id === a.p_id).status = a.p_status; return db.privacy; },
    admin_privacy_request_log: a => { db.privacy.unshift({ id: 'pr-' + db.privacy.length + 1, userId: a.p_user, who: 'U-1099 · New person', kind: a.p_kind, note: a.p_note, requestedAt: new Date().toISOString(), dueOn: '2027-01-19', status: 'open', handledAt: null }); return db.privacy; },
    admin_privacy_export: () => ({ generatedAt: new Date().toISOString(), account: { email: 'lena@example.test' }, orders: [] }),
  };
  const result = async (name, args) => { db.calls.push([name, copy(args)]); await new Promise(r => setTimeout(r, 5));
    if (db.denied) return { data: null, error: { message: 'Super admin access required' } };
    if (db.fail && new RegExp(db.fail).test(name)) return { data: null, error: { message: 'Connection lost' } };
    if (!actions[name]) return { data: null, error: null };
    try { return { data: copy(actions[name](args || {})), error: null }; } catch (e) { return { data: null, error: { message: e.message } }; } };
  const thenable = promise => Object.assign(promise, { abortSignal: () => promise, maybeSingle: () => promise, single: () => promise });
  export const getSupabase = () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: me, email: db.profile.email } }, error: null }), getSession: async () => ({ data: { session: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      getUserIdentities: async () => ({ data: { identities: db.identities }, error: null }),
      unlinkIdentity: async identity => { db.calls.push(['unlinkIdentity', identity.provider]); db.identities = db.identities.filter(i => i.identity_id !== identity.identity_id); return { error: null }; },
      linkIdentity: async o => { db.calls.push(['linkIdentity', o.provider]); return { error: null }; },
      signOut: async o => { db.calls.push(['signOut', o?.scope]); db.sessions = db.sessions.filter(s => s.current); return { error: null }; },
      updateUser: async input => { db.calls.push(['updateUser', input]); return { error: null }; },
      mfa: { listFactors: async () => ({ data: { totp: [{ id: 'f-1', status: 'verified', friendly_name: 'Phone', created_at: '2026-10-02T09:00:00Z' }] }, error: null }), enroll: async () => ({ data: null, error: null }), challengeAndVerify: async () => ({ error: null }), unenroll: async () => ({ error: null }) },
    },
    rpc: (name, args) => thenable(result(name, args)),
    from: table => { const q = { select: () => q, order: () => q, range: () => q, eq: () => q, in: () => q, limit: () => q,
      maybeSingle: async () => { db.calls.push(['from', table]); if (db.denied) return { data: null, error: { message: 'Super admin access required' } }; return { data: table === 'platform_settings' ? { value: copy(db.weights) } : null, error: null }; },
      then: (ok, no) => Promise.resolve({ data: [], error: null }).then(ok, no) }; return q; },
    storage: { from: () => ({ upload: async (path, file) => { db.files.push([path, file.type]); return { data: { path }, error: null }; }, createSignedUrl: async () => ({ data: { signedUrl: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' }, error: null }) }) },
    functions: { invoke: async (name, o) => { db.calls.push([name, copy(o?.body)]); if (name === 'alibaba-status') return { data: { configured: false, reason: 'missing_secrets' }, error: null }; if (name === 'admin-delete-account') return { data: { deleted: true }, error: null }; return { data: null, error: null }; } },
  });`;
const server = await createServer({
  cacheDir: '.sandbox/vite-superadmin-settings', logLevel: 'error', server: { host: '127.0.0.1', port: 5197, hmr: false, watch: null },
  plugins: [{
    name: 'superadmin-settings', enforce: 'pre', resolveId: id => id === harness ? id : undefined,
    transform(code, id) {
      const file = id.replaceAll('\\', '/').split('?')[0];
      if (file.endsWith('/src/app/lib/supabaseClient.ts')) return client;
      if (file.endsWith('/src/app/contexts/AuthContext.tsx')) return `const user={id:'sa-1',email:'aoife@ceriga.example'};export const useAuth=()=>({user,authReady:true,usingSupabase:true});export const AuthProvider=({children})=>children;`;
    },
    load: id => id === harness ? `
      import React from 'react';import {createRoot} from 'react-dom/client';import {BrowserRouter,Routes,Route} from 'react-router';
      import {SuperAdminSettings} from '/src/app/pages/superadmin/SuperAdminSettings.tsx';import {LanguageProvider} from '/src/app/i18n/LanguageProvider.tsx';
      import '/src/styles/index.css';import '/src/app/components/superadmin/superadmin-refined.css';
      createRoot(document.getElementById('root')).render(<LanguageProvider><BrowserRouter><div className="sa-shell superadmin-overview-shell"><main className="sa-main"><div className="sa-main-inner"><Routes><Route path="/superadmin/settings" element={<SuperAdminSettings/>}/></Routes></div></main></div></BrowserRouter></LanguageProvider>);` : undefined,
    configureServer(vite) { vite.middlewares.use('/superadmin/settings', async (req, res, next) => { try { res.setHeader('Content-Type', 'text/html'); res.end(await vite.transformIndexHtml('/superadmin/settings', `<html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="${harness}"></script></body></html>`)); } catch (error) { next(error); } }); },
  }],
});
let browser;
try {
  await server.listen(); browser = await launchBrowser();
  const origin = 'http://127.0.0.1:5197', errors = [];
  const open = async (query = '', size, setup) => { const page = await browser.newPage(size); page.errors = errors; if (setup) await page.addInitScript(setup); await page.goto(origin + '/superadmin/settings' + query); await page.locator('.ss-head h1').waitFor().catch(error => { throw new Error(error.message + '\nPage errors: ' + errors.join('\n')); }); return page; };
  const heading = (page, name) => page.getByRole('heading', { level: 1, name }).waitFor();
  const saved = page => page.getByText('All changes saved').waitFor();
  const calls = (page, name) => page.evaluate(n => db.calls.filter(c => c[0] === n).map(c => c[1]), name);
  const blur = page => page.evaluate(() => document.activeElement?.blur());
  const go = async (page, name) => { await page.getByRole('navigation', { name: 'Settings sections' }).getByRole('button', { name }).click(); await heading(page, name); };
  const shot = async (page, name) => { if (shots) { await fs.mkdir(shots, { recursive: true }); await page.screenshot({ path: shots + '/' + name + '.png' }); } };

  /* 01 Profile: the menu, autosave and the "All changes saved" confirmation. */
  const page = await open();
  await heading(page, 'Profile'); assert.equal(await page.getByLabel(/^Role/).inputValue(), 'Operations lead · Superadmin');
  for (const group of ['You', 'Ceriga', 'Records']) await page.locator('.ss-nav-heading', { hasText: group }).waitFor();
  assert.equal(await page.locator('.ss-nav-link').count(), 11);
  assert.equal(await page.locator('.ss-new').count(), 3, 'Plans, Matching and Messages are marked New');
  await page.getByLabel(/^Full name/).fill('Aoife B.'); await blur(page); await saved(page);
  assert.deepEqual((await calls(page, 'admin_my_profile_update')).at(-1), { p_patch: { name: 'Aoife B.' } });
  await page.getByLabel(/^Phone/).fill('not a phone'); await blur(page);
  await page.locator('.ss-field-error', { hasText: 'Enter a valid phone number' }).waitFor(); await page.locator('.ss-status-error').waitFor();
  assert.equal(await page.evaluate(() => db.profile.phone), '', 'refused values are not stored');
  await page.getByLabel(/^Phone/).fill('+44 7700 900456'); await blur(page); await saved(page);
  await page.getByLabel('Start page', { exact: true }).getByRole('button', { name: 'Orders' }).click(); await saved(page);
  await page.getByLabel('Date format', { exact: true }).getByRole('button', { name: '2026-12-18' }).click(); await saved(page);
  assert.deepEqual(await page.evaluate(() => db.profile.prefs), { startPage: 'orders', density: 'comfortable', dateFormat: 'iso' });
  await page.locator('input[type=file]').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: Buffer.from('89504e47', 'hex') }); await saved(page);
  assert.match(await page.evaluate(() => db.profile.avatar_path), /^sa-1\/avatar-\d+\.png$/); await page.locator('img.ss-avatar').waitFor();
  await shot(page, '01-profile');

  /* 02 Sign-in & security: sessions, Google, two-person approval. */
  await go(page, 'Sign-in & security');
  await page.getByText('Safari · iPhone').waitFor(); await page.getByText('Last changed 3 Nov 2026').waitFor();
  await page.getByRole('button', { name: 'Sign out everywhere else' }).click(); await page.getByText('Signed out of every other device.').waitFor();
  assert.deepEqual(await calls(page, 'signOut'), ['others']); assert.deepEqual((await calls(page, 'admin_record_security_event')).at(-1), { p_action: 'sign_out_others' });
  await page.getByText('Safari · iPhone').waitFor({ state: 'detached' });
  assert.equal(await page.getByText('Not available').count(), 1, 'backup codes are shown as not available, not faked');
  await page.getByText('5000 credits for Northline Studio').waitFor(); await page.getByText('Delete Old Brand').waitFor();
  assert.equal(await page.locator('.ss-row', { hasText: 'Delete Old Brand' }).getByRole('button', { name: 'Approve' }).count(), 0, 'your own request cannot be approved by you');
  await page.locator('.ss-row', { hasText: 'Northline Studio' }).getByRole('button', { name: 'Approve' }).click(); await saved(page);
  await page.getByText('5000 credits for Northline Studio').waitFor({ state: 'detached' });
  await page.locator('.ss-row', { hasText: 'Delete Old Brand' }).getByRole('button', { name: 'Cancel request' }).click(); await page.getByText('Nothing is waiting for approval.').waitFor();
  await page.getByRole('switch', { name: 'Deleting a user or factory account' }).click(); await saved(page);
  assert.equal(await page.evaluate(() => db.settings.sensitive_approvals.deletion), false);
  await page.getByLabel(/^Credit limit/).fill('0'); await blur(page); await page.getByText('Use a limit between 1 and 1,000,000').waitFor();
  await page.getByRole('button', { name: 'Disconnect' }).click(); await page.getByText('Google sign-in disconnected.').waitFor();
  await shot(page, '02-security');

  /* 03 Notifications: In-app and Email save on tick; Slack and the phone app stay off. */
  await go(page, 'Notifications');
  await page.getByLabel('Email alerts for Payments').check(); await saved(page);
  assert.equal(await page.evaluate(() => db.prefs.payments.email), true);
  assert.equal(await page.getByLabel('Slack alerts for Payments').isDisabled(), true); assert.equal(await page.getByLabel('Phone app alerts for Payments').isDisabled(), true);
  await shot(page, '03-notifications');

  /* 04 Company & regional. */
  await go(page, 'Company & regional');
  await page.getByText('Rates from Frankfurter / ECB').waitFor();
  await page.getByLabel(/^Support email/).fill('not-an-email'); await blur(page); await page.getByText('Enter a valid support email').waitFor();
  assert.equal(await page.evaluate(() => db.settings.company.supportEmail), 'help@ceriga.example');
  await page.getByLabel(/^VAT number/).fill('GB123456789'); await blur(page); await saved(page);
  await page.getByLabel('Measurements', { exact: true }).getByRole('button', { name: 'inches' }).click(); await saved(page);
  await page.getByLabel('Languages offered', { exact: true }).getByRole('button', { name: 'Türkçe' }).click(); await saved(page);
  assert.deepEqual(await page.evaluate(() => [db.settings.company.vatNumber, db.settings.account_defaults.measurements, db.settings.account_defaults.languages]), ['GB123456789', 'inches', ['en', 'pt', 'zh-CN', 'tr']]);
  await page.locator('tr', { hasText: 'USD' }).getByRole('button', { name: 'Use for reports' }).click(); await saved(page);
  assert.equal(await page.evaluate(() => db.workspace.currency), 'USD');
  await shot(page, '04-company');

  /* 05 Plans & AI credits: the same plans, packs and AI prices customers see on Credits & usage. */
  await go(page, 'Plans & AI credits');
  await page.getByText('Payments are in test mode').waitFor(); await page.getByText('AI is free while we test it').waitFor();
  assert.deepEqual(await page.evaluate(() => [...document.querySelector('.ss-card tbody').children].map(r => [...r.children].slice(0, 5).map(c => c.textContent))),
    [['Creator', '€22/mo', '350', "Don't carry over", '1'], ['Studio', '€59/mo', '1,000', 'Carry over 1 month', '0'], ['Brand', '€149/mo', '2,500', 'Carry over 1 month', '0']]);
  for (const text of ['100 credits', '€7', '500 credits', '€29', '1,500 credits', '€75', 'Bought credits last 12 months.']) await page.getByText(text, { exact: true }).waitFor();
  await page.locator('tr', { hasText: 'Real view' }).getByText('a side').waitFor(); await page.locator('tr', { hasText: 'Support chat' }).getByText('Free').waitFor();
  await page.getByRole('button', { name: 'Edit Studio' }).click(); await page.getByLabel('Price per month (EUR)', { exact: true }).fill('65'); await page.getByRole('button', { name: 'Save plan' }).click();
  await page.locator('tr', { hasText: 'Studio' }).getByText('€65/mo').waitFor();
  assert.deepEqual((await calls(page, 'admin_plan_save')).at(-1).p_plan, { id: 'studio', name: 'Studio', priceCents: 6500, currency: 'EUR', credits: 1000, carryMonths: 1 });
  await page.getByRole('button', { name: 'Add plan' }).click();
  for (const [label, value] of [['Name', 'Studio'], ['Price per month (EUR)', '49'], ['AI credits per month', '2000']]) await page.getByLabel(label, { exact: true }).fill(value);
  await page.getByRole('button', { name: 'Save plan' }).click(); await page.getByText('A plan with this name already exists').waitFor();
  await page.getByLabel('Name', { exact: true }).fill('Pro'); await page.getByRole('button', { name: 'Save plan' }).click(); await page.locator('tr', { hasText: 'Pro' }).getByText('€49/mo').waitFor();
  assert.deepEqual((await calls(page, 'admin_plan_save')).at(-1).p_plan, { name: 'Pro', priceCents: 4900, currency: 'EUR', credits: 2000, carryMonths: 0 });
  await page.getByRole('button', { name: 'New coupon' }).click(); await page.getByLabel('Code', { exact: true }).fill('launch20'); await page.getByRole('button', { name: 'Save coupon' }).click();
  await page.locator('tr', { hasText: 'LAUNCH20' }).getByText('20% off for 3 months').waitFor(); await page.getByText("These codes aren't accepted at checkout yet.", { exact: false }).waitFor();
  await page.getByLabel('Credits for Real view').fill('7'); await blur(page); await saved(page);
  assert.equal(await page.evaluate(() => db.costs.find(c => c.action === 'request:real_view').credits), 7);
  await page.getByRole('button', { name: 'Add credit pack' }).click(); await page.getByLabel('Credits', { exact: true }).fill('250'); await page.getByLabel('Price (EUR)', { exact: true }).fill('16,50'); await page.getByRole('button', { name: 'Add', exact: true }).click(); await saved(page);
  assert.deepEqual((await calls(page, 'admin_topup_save')).at(-1), { p_credits: 250, p_price_cents: 1650, p_currency: 'EUR' });
  // Taking something off sale reaches customers at once, so it asks first.
  await page.getByRole('button', { name: 'Take 500 credits off sale' }).click(); await page.locator('[role=alertdialog]').getByRole('button', { name: 'Cancel' }).click(); await page.locator('[role=alertdialog]').waitFor({ state: 'detached' }); assert.equal((await calls(page, 'admin_plan_item_delete')).length, 0);
  await page.getByRole('button', { name: 'Take 500 credits off sale' }).click(); await page.locator('[role=alertdialog]').getByRole('button', { name: 'Take off sale' }).click(); await page.locator('[role=alertdialog]').waitFor({ state: 'detached' }); await saved(page);
  await page.getByText('500 credits', { exact: true }).waitFor({ state: 'detached' }); assert.deepEqual((await calls(page, 'admin_plan_item_delete')).at(-1), { p_kind: 'topup', p_id: 'topup_500' });
  await page.getByRole('heading', { name: 'AI provider budget' }).waitFor(); assert.equal(await page.getByLabel('Monthly budget (USD)').inputValue(), '200', 'the AI provider budget stays reachable under Plans');
  await shot(page, '05-plans');

  /* 06 Matching & assignment. */
  await go(page, 'Matching & assignment');
  await page.getByLabel('Minimum setup level', { exact: true }).getByRole('button', { name: 'Verified' }).click(); await saved(page);
  await page.getByRole('button', { name: 'Move Manufacturer rating up' }).click(); await saved(page);
  assert.deepEqual(await page.evaluate(() => db.settings.matching_rules.ranking), ['capacity', 'rating', 'unknowns', 'verified', 'active']);
  await page.getByLabel(/^Default quote deadline/).fill('900'); await blur(page); await page.getByText('Use 1 to 720 hours').waitFor();
  await page.getByRole('switch', { name: 'Auto-assign the top match' }).click(); await page.getByText('New orders go straight to the top match.').waitFor();
  assert.equal(await page.evaluate(() => db.mode), 'automatic');
  await page.getByRole('button', { name: 'Rating settings →' }).click(); await heading(page, 'Manufacturer rating');
  assert.match(await page.evaluate(() => location.search), /section=rating/);

  /* 07 Manufacturer rating: weights must total 100. */
  await page.getByText('Total 100%').waitFor(); await page.locator('.ss-bars li', { hasText: 'Quality' }).getByText('20%').waitFor();
  await page.getByRole('button', { name: 'Edit weights' }).click(); await page.getByLabel(/^Quality/).fill('25');
  await page.getByText('Weights add up to 105%').waitFor(); assert.equal(await page.getByRole('button', { name: 'Save weights' }).isDisabled(), true);
  await page.getByLabel(/^On-time delivery/).fill('10'); await page.getByRole('button', { name: 'Save weights' }).click(); await page.locator('.ss-bars li', { hasText: 'Quality' }).getByText('25%').waitFor();
  assert.deepEqual((await calls(page, 'save_factory_weights')).at(-1).p_previous.quality, 20);
  await page.getByLabel('Orders needed for a score').selectOption('5'); await saved(page);
  await page.getByRole('switch', { name: 'Brands see the full score' }).click(); await saved(page);
  assert.deepEqual(await page.evaluate(() => [db.settings.factory_rating_rules.ordersNeeded, db.settings.factory_rating_rules.brandsSeeScore]), [5, true]);
  await shot(page, '07-rating');

  /* 08 Integrations: only real statuses; nothing pretends to connect. */
  await go(page, 'Integrations');
  await page.locator('.ss-services li', { hasText: 'AI provider' }).getByText('$3.42 this month, 57 requests').waitFor();
  assert.equal(await page.locator('.ss-services li', { hasText: 'Slack' }).getByText('Not connected').count(), 1);
  assert.equal(await page.locator('.ss-services li', { hasText: 'Payments' }).getByText('Test mode', { exact: true }).count(), 1);
  await page.locator('.ss-services li', { hasText: 'Email sending' }).getByText('Connected').waitFor();
  await page.locator('.ss-services li', { hasText: 'Alibaba sourcing' }).getByRole('button', { name: 'Details' }).click(); await page.getByText("Alibaba isn't connected.").waitFor();
  assert.equal(await page.getByRole('button', { name: 'Connect' }).count(), 0, 'no fake connect buttons');
  await shot(page, '08-integrations');

  /* 09 Audit log: filters reach the database, CSV export, retention. */
  await go(page, 'Audit log');
  await page.getByText('Changed settings').waitFor(); await page.getByText('cm → inches').waitFor(); await page.getByText('3 changes').waitFor();
  await page.getByLabel('Action').selectOption('accounts'); await page.getByText('1 change').waitFor();
  await page.getByLabel('Person').selectOption('sa-2'); await page.getByLabel('Date').selectOption('90');
  await page.getByLabel('Brand or factory').fill('nobody'); await page.getByText('No changes match these filters.').waitFor();
  assert.deepEqual((await calls(page, 'admin_audit_v2')).at(-1), { p_person: 'sa-2', p_kind: 'accounts', p_search: 'nobody', p_days: 90, p_page: 1, p_page_size: 25 });
  await page.getByLabel('Brand or factory').fill(''); await page.getByLabel('Action').selectOption('all'); await page.getByText('3 changes').waitFor();
  await page.evaluate(() => { window.downloads = []; URL.createObjectURL = blob => { window.downloads.push(blob); return 'blob:x'; }; });
  await page.getByRole('button', { name: 'Export CSV' }).click(); await saved(page);
  assert.equal((await calls(page, 'admin_audit_v2')).at(-1).p_page_size, 5000, 'the export reads every matching row');
  assert.match(await page.evaluate(() => window.downloads[0].text()), /^When,Who,Action,On,Details\n.*Changed settings,company,"\{""from"":""cm"",""to"":""inches""\}"/);
  await page.getByLabel('Keep records for', { exact: true }).getByRole('button', { name: 'Forever' }).click(); await saved(page);
  assert.equal(await page.evaluate(() => db.settings.audit_retention.years), 0);
  await shot(page, '09-audit');

  /* 10 Data & privacy. */
  await go(page, 'Data & privacy');
  await page.getByText('2 open').waitFor(); await page.locator('.ss-overdue').waitFor();
  await page.evaluate(() => { window.downloads = []; URL.createObjectURL = blob => { window.downloads.push(blob); return 'blob:x'; }; });
  await page.locator('tr', { hasText: 'Lena Park' }).getByRole('button', { name: 'Prepare export' }).click(); await saved(page);
  assert.match(await page.evaluate(() => window.downloads[0].text()), /lena@example\.test/);
  assert.equal(await page.evaluate(() => db.privacy[0].status), 'in_progress');
  await page.locator('tr', { hasText: 'Lena Park' }).getByRole('button', { name: 'Mark sent' }).click(); await page.locator('tr', { hasText: 'Lena Park' }).getByText('Done').waitFor();
  await page.getByText('1 open').waitFor();
  await page.getByRole('button', { name: 'Log a request' }).click(); await page.getByLabel('User ID').fill('someone'); await page.locator('.ss-form').getByRole('button', { name: 'Log a request' }).click();
  await page.getByText("Paste the user's ID from their profile page.").waitFor();
  assert.equal((await calls(page, 'admin_privacy_request_log')).length, 0, 'bad ids never reach the database');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByLabel('AI usage logs', { exact: true }).getByRole('button', { name: '24 months' }).click(); await saved(page);
  await page.getByRole('switch', { name: 'Share feedback by default' }).click(); await saved(page);
  assert.deepEqual(await page.evaluate(() => [db.settings.data_retention.aiLogMonths, db.settings.ai_privacy.feedbackSharingDefault]), [24, true]);
  assert.equal(await page.locator('.ss-card', { hasText: 'Backups' }).getByText('Not connected').count(), 1);
  await shot(page, '10-privacy');
  await page.close();

  /* Links saved before the redesign keep working. */
  const old = await open('?section=operations'); await heading(old, 'Matching & assignment'); await old.close();
  const old2 = await open('?section=workspace'); await heading(old2, 'Company & regional'); await old2.close();

  /* Not a superadmin: every section shows the refusal and no stand-in data. */
  const denied = await open('', undefined, () => { window.__denied = true; });
  for (const name of ['Profile', 'Sign-in & security', 'Notifications', 'Company & regional', 'Plans & AI credits', 'Matching & assignment', 'Manufacturer rating', 'Integrations', 'Audit log', 'Data & privacy']) {
    if (name !== 'Profile') await go(denied, name);
    await denied.locator('.ss-alert', { hasText: 'Super admin access required' }).first().waitFor();
    for (const leak of ['Aoife', 'Ceriga Ltd', 'Northline', 'Lena Park', 'LAUNCH20', 'Total 100%']) assert.equal(await denied.getByText(leak).count(), 0, leak + ' shown to a non-superadmin on ' + name);
  }
  await denied.close();

  /* Phone: no sideways scrolling on any section. */
  const phone = await open('', { width: 390, height: 844 });
  for (const section of ['', 'security', 'notifications', 'company', 'plans', 'matching', 'rating', 'integrations', 'audit', 'privacy']) {
    await phone.goto(origin + '/superadmin/settings' + (section ? '?section=' + section : '')); await phone.locator('.ss-card').first().waitFor();
    assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, 'sideways scroll on ' + (section || 'profile'));
  }
  await shot(phone, 'phone-plans'); await phone.close();
  assert.deepEqual(errors, []);
  console.log('PASS superadmin settings in the browser: ten sections with autosave and "All changes saved", refused values kept out, two-person approvals, sessions and Google, notification channels, company and currencies, plans/coupons/top-ups/credit costs, matching and rating rules, honest integration statuses, audit filters and CSV, data requests and retention, old links, non-superadmin refusal and phone layout.');
} finally { await browser?.close(); await server.close(); }
