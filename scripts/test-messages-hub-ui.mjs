import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createServer } from 'vite';
import { launchBrowser } from './support/edgeBrowser.mjs';

// Messages (Figma "redesigned pages" → Messages · MF 01–03 for factories, SA 01–04 and SA 06 for superadmins) in a real browser.
// The database client is replaced completely: these checks never contact the real project.
const harness = '/__messages.tsx', shots = process.env.CERIGA_MESSAGES_SHOTS;
const NOW = '2026-12-22T11:40:00Z', at = minutes => new Date(Date.parse(NOW) - minutes * 60000).toISOString();
const thread = (id, extra) => ({ id, channel: 'team', scope: 'factory', is_group: false, section: 'team', title: null, other_id: null, factory_id: 'f-1', factory_name: 'Two Manufacturing', member_count: 2,
  last_message: null, last_message_at: at(300), last_sender: null, unread: 0, starred: false, archived: false, muted: false, view_only: false, assigned_to: null, topic: null, linked_order_id: null, ...extra });
const message = (id, thread_id, sender_user_id, body, minutes, extra) => ({ id, thread_id, sender: 'participant', sender_user_id, body, attachments: [], created_at: at(minutes), edited_at: null, deleted_at: null,
  order_id: null, order_phase: null, lang: 'en', pinned_at: null, audience: null, ...extra });
const person = (id, name, group, role, lang, is_you = false) => ({ id, name, group, role, lang, is_you });
const sam = person('u-sam', 'Sam E.', 'ceriga', 'account_manager', 'en'), priya = person('u-priya', 'Priya S.', 'ceriga', null, 'en');
const rui = person('u-rui', 'Rui Costa', 'factory', 'owner', 'pt'), aisha = person('u-aisha', 'Aisha K.', 'factory', 'production', 'pt'), li = person('u-li', 'Li M.', 'factory', 'staff', 'zh-CN'), joao = person('u-joao', 'João P.', 'factory', 'production', 'pt');
const authors = Object.fromEntries([sam, priya, rui, aisha, li, joao].map(p => [p.id, p.name]));
const info = (extra) => ({ can_post: true, is_member: true, channel: 'team', scope: 'factory', is_group: false, title: null, factory_id: 'f-1', factory_name: 'Two Manufacturing', people: [], authors,
  handover: null, reads: [], audit: null, notice: null, admins_can_read: true, auto_translate: true, ...extra });
const settings = { rules: { ceriga_factory: true, ceriga_team: true, factory_team: true, cross: true }, superadmin_read_team: true, factory_admin_read_team: true, notice: null, auto_translate: true, retention_years: 3 };

const factory = {
  user: 'u-rui', superadmin: false, admin: true, factoryId: 'f-1',
  threads: [
    thread('ann', { channel: 'announcement', scope: null, section: 'announcements', factory_id: null, factory_name: null, last_message: 'Holiday shipping cut-off is 20 December', last_message_at: at(1500), unread: 1 }),
    thread('sup', { channel: 'ceriga', scope: null, section: 'ceriga', title: 'Two Manufacturing', last_message: 'Can you send the bulk photos?', last_sender: 'Sam E.', last_message_at: at(4), unread: 2, member_count: 4 }),
    thread('prod', { is_group: true, title: 'production', last_message: 'Cutting starts at 2', last_sender: 'João P.', last_message_at: at(30), member_count: 4 }),
    thread('aisha', { title: 'Aisha K.', other_id: 'u-aisha', last_message: 'Thanks!', last_sender: 'Aisha K.', starred: true, last_message_at: at(90) }),
    thread('li', { title: 'Li M.', other_id: 'u-li', last_message: 'OK', muted: true, unread: 3, last_message_at: at(2000) }),
    thread('view1', { section: 'view', title: 'Aisha K. ↔ Li M.', view_only: true, last_message: 'Lunch?', last_sender: 'Li M.', last_message_at: at(50) }),
  ],
  messages: {
    ann: [message('a1', 'ann', 'u-sam', 'Holiday shipping cut-off is 20 December', 1500, { sender: 'admin' })],
    sup: [
      message('s1', 'sup', 'u-sam', '¿Puedes enviar las fotos del pedido?', 40, { sender: 'admin', lang: 'es' }),
      message('s2', 'sup', 'u-rui', 'Sending them this afternoon.', 20, { lang: 'pt' }),
      message('s3', 'sup', 'u-aisha', '', 10, { lang: 'pt', attachments: [{ kind: 'audio', name: 'voice-note.webm', url: '', duration: 12 }] }),
    ],
    prod: [message('p1', 'prod', 'u-joao', 'Cutting starts at 2', 60), message('p2', 'prod', 'u-rui', 'Great, thanks all.', 30)],
    aisha: [], li: [],
    view1: [message('v1', 'view1', 'u-li', 'Lunch?', 50, { lang: 'en' })],
  },
  info: {
    sup: info({ channel: 'ceriga', scope: null, people: [sam, priya, { ...rui, is_you: true }, aisha], handover: { name: 'Sam E.', starts_on: '2026-12-28', ends_on: '2027-01-04', cover: 'Priya S.' }, reads: [{ id: 'u-sam', name: 'Sam E.', at: at(5) }] }),
    prod: info({ is_group: true, title: 'production', people: [{ ...rui, is_you: true }, aisha, joao, li], reads: [{ id: 'u-aisha', name: 'Aisha K.', at: at(10) }, { id: 'u-joao', name: 'João P.', at: at(8) }] }),
    view1: info({ can_post: false, is_member: false, people: [aisha, li] }),
    ann: info({ channel: 'announcement', scope: null, can_post: false, people: [] }),
  },
  people: { ceriga: [{ id: 'u-sam', name: 'Sam E.' }], team: [{ id: 'u-aisha', name: 'Aisha K.' }, { id: 'u-li', name: 'Li M.' }, { id: 'u-joao', name: 'João P.' }] },
};
const admin = {
  user: 'u-sam', superadmin: true, admin: false, factoryId: null,
  threads: [
    thread('sup', { channel: 'ceriga', scope: null, section: 'factories', title: 'Two Manufacturing', last_message: 'Sending them this afternoon.', last_sender: 'Rui Costa', last_message_at: at(20), unread: 1 }),
    thread('atlas', { channel: 'ceriga', scope: null, section: 'factories', title: 'Atlas Knit', factory_id: 'f-2', factory_name: 'Atlas Knit', last_message: 'Fabric arrived', last_message_at: at(200) }),
    thread('ops', { scope: 'ceriga', is_group: true, section: 'ceriga_team', title: 'ops', factory_id: null, factory_name: null, last_message: 'Standup moved', last_sender: 'Priya S.', last_message_at: at(70) }),
    thread('tj', { scope: 'ceriga', section: 'view', title: 'Tom R. ↔ Jess W.', view_only: true, factory_id: null, factory_name: null, last_message: 'Sample is late', last_message_at: at(100) }),
  ],
  messages: { sup: [message('s2', 'sup', 'u-rui', 'Sending them this afternoon.', 20, { lang: 'pt' })], atlas: [], ops: [], tj: [message('t1', 'tj', 'u-tom', 'Sample is late', 100)] },
  info: {
    sup: info({ channel: 'ceriga', scope: null, people: [{ ...sam, is_you: true }, priya, rui, aisha] }),
    tj: info({ scope: 'ceriga', can_post: false, is_member: false, people: [person('u-tom', 'Tom R.', 'ceriga', null, 'en'), person('u-jess', 'Jess W.', 'ceriga', null, 'en')], audit: [{ name: 'Sam E.', at: at(1) }], authors: { 'u-tom': 'Tom R.' } }),
  },
  people: { ceriga: [{ id: 'u-sam', name: 'Sam E.' }, { id: 'u-priya', name: 'Priya S.' }, { id: 'u-tom', name: 'Tom R.' }],
    factories: [{ id: 'f-1', name: 'Two Manufacturing', country: 'Portugal' }, { id: 'f-2', name: 'Atlas Knit', country: 'Turkey' }, { id: 'f-3', name: 'Kora Apparel', country: 'Portugal' }],
    factory_people: [{ id: 'u-rui', name: 'Rui Costa', factory_id: 'f-1', factory_name: 'Two Manufacturing' }] },
  stats: { messages: [], unread_factories: [{ id: 'f-3', name: 'Kora Apparel', seen: 0, people: 5 }, { id: 'f-2', name: 'Atlas Knit', seen: 1, people: 4 }], latest_id: null, latest_at: null },
  quick: [{ id: 'q1', body: 'Thanks, noted', sort: 1 }, { id: 'q2', body: 'Can you send photos?', sort: 2 }],
};

const client = `
  export const isSupabaseConfigured = true;
  const copy = value => value == null ? value : JSON.parse(JSON.stringify(value));
  const db = window.db = Object.assign({ calls: [], fail: '', settings: ${JSON.stringify(settings)}, quick: [], away: [], stats: null }, copy(window.__fixture));
  window.__setup?.(db);
  const find = id => db.threads.find(t => t.id === id);
  let n = 0;
  const actions = {
    account_language_preference: () => localStorage.getItem('ceriga_language'),
    chat_list: () => ({ threads: db.threads, factory_id: db.factoryId, is_superadmin: db.superadmin, is_factory_admin: db.admin, settings: db.settings }),
    chat_info: a => db.info[a.p_thread] || { can_post: true, is_member: true, people: [], authors: {}, reads: [], handover: null, audit: null, notice: null, admins_can_read: false, auto_translate: true },
    chat_mark_read: a => { const t = find(a.p_thread); if (t) t.unread = 0; return null; },
    chat_log_view: () => null,
    chat_set_state: a => { const t = find(a.p_thread); if (a.p_field === 'marked_unread') t.unread = a.p_value ? 1 : 0; else t[a.p_field] = a.p_value; return null; },
    chat_people: () => db.people,
    chat_start: a => { const id = 'new-' + (++n); db.threads.unshift({ ...db.threads[0], id, channel: 'team', scope: 'factory', section: db.superadmin ? 'ceriga_team' : 'team', is_group: a.p_group, title: a.p_title || 'Aisha K.', unread: 0, last_message: null, view_only: false, starred: false, archived: false, muted: false }); db.messages[id] = []; return id; },
    start_chat: a => 'sup',
    chat_add_member: () => null,
    chat_pin_message: a => { for (const list of Object.values(db.messages)) for (const m of list) if (m.id === a.p_message) m.pinned_at = a.p_pinned ? new Date().toISOString() : null; return null; },
    chat_announcement_thread: () => { if (!find('ann')) { db.threads.unshift({ ...db.threads[0], id: 'ann', channel: 'announcement', scope: null, section: 'announcements', title: null, unread: 0, last_message: null }); db.messages.ann = []; db.info.ann = { can_post: true, is_member: true, people: [], authors: {}, reads: [], handover: null, audit: null, notice: null, admins_can_read: false, auto_translate: true }; } return 'ann'; },
    chat_announcement_stats: () => db.stats,
    chat_nudge_factories: a => a.p_factories.length * 3,
    chat_post_announcement: a => { const id = 'post-' + (++n); db.messages.ann.push({ id, thread_id: 'ann', sender: 'admin', sender_user_id: db.user, body: a.p_body, attachments: [], created_at: new Date().toISOString(), edited_at: null, deleted_at: null, order_id: null, order_phase: null, lang: 'en', pinned_at: null, audience: a.p_audience.type === 'all' ? null : { type: a.p_audience.type, country: a.p_audience.country ?? null, factory_ids: a.p_audience.ids ?? [] } }); return id; },
    admin_chat_inbox_details: a => ({ thread_id: a.p_thread, channel: 'ceriga', topic: db.topic ?? null, contact: { name: 'Rui Costa', company: 'Two Manufacturing', email: 'rui@two.example', phone: null }, linked_order: null, assignee: db.assignee ?? null, assigned_at: null, attachments: [] }),
    admin_chat_assignees: () => [{ user_id: 'u-sam', name: 'Sam E.', kind: 'owner', is_you: true }, { user_id: 'u-priya', name: 'Priya S.', kind: 'member', is_you: false }],
    admin_chat_update_thread: a => { if (a.p_action === 'assign') db.assignee = a.p_value ? { user_id: a.p_value, name: a.p_value === 'u-priya' ? 'Priya S.' : 'Sam E.' } : null; if (a.p_action === 'topic') db.topic = a.p_value; return actions.admin_chat_inbox_details(a); },
  };
  const tables = {
    admin_chat_messages: q => {
      if (q.op === 'insert') { const r = q.row; db.messages[r.thread_id].push({ id: 'sent-' + (++n), lang: 'en', pinned_at: null, audience: null, edited_at: null, deleted_at: null, order_id: null, order_phase: null, created_at: new Date().toISOString(), ...r }); return null; }
      const thread = q.filters.find(f => f[1] === 'thread_id')?.[2], words = q.filters.find(f => f[0] === 'ilike')?.[2]?.replaceAll('%', '').toLowerCase();
      if (words) return Object.values(db.messages).flat().filter(m => m.body.toLowerCase().includes(words)).map(m => ({ thread_id: m.thread_id, body: m.body }));
      return db.messages[thread] || [];
    },
    chat_settings: q => { if (q.op === 'update') { const { updated_at, updated_by, ...rest } = q.row; Object.assign(db.settings, rest); } return db.settings; },
    chat_quick_replies: q => {
      if (q.op === 'insert') db.quick.push({ id: 'q-' + (++n), body: q.row.body, sort: q.row.sort });
      if (q.op === 'update') Object.assign(db.quick.find(r => r.id === q.filters[0][2]), q.row);
      if (q.op === 'delete') db.quick = db.quick.filter(r => r.id !== q.filters[0][2]);
      return db.quick;
    },
    chat_away: q => {
      if (q.op === 'upsert') { db.away = db.away.filter(r => r.user_id !== q.row.user_id); const { updated_at, ...row } = q.row; db.away.push(row); }
      if (q.op === 'delete') db.away = db.away.filter(r => r.user_id !== q.filters[0][2]);
      return db.away;
    },
  };
  const fails = name => db.fail && new RegExp(db.fail).test(name);
  function from(table) {
    const q = { table, op: 'select', filters: [], row: null };
    const run = async () => {
      db.calls.push(['from:' + table + ':' + q.op, copy(q.row ?? q.filters)]); await new Promise(r => setTimeout(r, 5));
      if (fails(table + ':' + q.op)) return { data: null, error: { message: 'Connection lost' } };
      if (!tables[table]) return { data: null, error: { message: 'Unexpected table ' + table } };
      return { data: copy(tables[table](q)), error: null };
    };
    const b = { select: () => b, eq: (c, v) => (q.filters.push(['eq', c, v]), b), ilike: (c, v) => (q.filters.push(['ilike', c, v]), b), is: () => b, order: () => b, limit: () => b,
      insert: r => (q.op = 'insert', q.row = r, b), update: r => (q.op = 'update', q.row = r, b), upsert: r => (q.op = 'upsert', q.row = r, b), delete: () => (q.op = 'delete', b),
      single: () => b, maybeSingle: () => b, abortSignal: () => b, then: (ok, bad) => run().then(ok, bad) };
    return b;
  }
  const channel = { on: () => channel, subscribe: () => channel };
  export const supabaseFunctionUrl = name => 'https://db.example.test/functions/v1/' + name;
  export const getSupabase = () => ({ supabaseUrl: 'https://db.example.test', from, channel: () => channel, removeChannel: async () => null,
    storage: { from: () => ({ upload: async () => ({ error: null }), createSignedUrl: async () => ({ data: { signedUrl: '' }, error: null }) }) },
    auth: { getUser: async () => ({ data: { user: { id: db.user } }, error: null }), getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
    rpc: (name, args) => { const result = (async () => { db.calls.push([name, copy(args)]); await new Promise(r => setTimeout(r, 5));
      if (fails(name)) return { data: null, error: { message: db.failMessage || 'Connection lost' } };
      if (!actions[name]) return { data: null, error: { message: 'Unexpected call ' + name } };
      try { return { data: copy(actions[name](args || {})), error: null }; } catch (e) { return { data: null, error: { message: e.message } }; } })();
      return Object.assign(result, { abortSignal: () => result }); } });`;

const server = await createServer({
  cacheDir: '.sandbox/vite-messages', logLevel: 'error', server: { host: '127.0.0.1', port: Number(process.env.CERIGA_MESSAGES_PORT || 5197), hmr: false, watch: null },
  plugins: [{
    name: 'messages', enforce: 'pre', resolveId: id => id === harness ? id : undefined,
    transform(code, id) {
      const file = id.replaceAll('\\', '/').split('?')[0];
      if (file.endsWith('/src/app/lib/supabaseClient.ts')) return client;
      if (file.endsWith('/src/app/contexts/AuthContext.tsx')) return `export const useAuth=()=>({user:{id:window.__fixture.user,email:'person@example.test'},authReady:true,usingSupabase:true});export const AuthProvider=({children})=>children;`;
      if (file.endsWith('/src/app/contexts/FactoryAccessContext.tsx')) return `const access={factoryId:'f-1',role:'owner',permissions:['messages','view_orders']};export const useFactoryAccess=()=>({access,ready:true,can:p=>access.permissions.includes(p)});export const FactoryAccessProvider=({children})=>children;`;
    },
    load: id => id === harness ? `
      import React from 'react';import {createRoot} from 'react-dom/client';import {BrowserRouter,Routes,Route} from 'react-router';
      import {MessagesHub} from '/src/app/components/messages/MessagesHub.tsx';import {MessagesSection} from '/src/app/pages/superadmin/settings/MessagesSection.tsx';import {SaveProvider,SaveStatus} from '/src/app/pages/superadmin/settings/parts.tsx';
      import {LanguageProvider} from '/src/app/i18n/LanguageProvider.tsx';import '/src/styles/index.css';import '/src/app/components/superadmin/superadmin-refined.css';import '/src/app/pages/superadmin/superadmin-settings.css';
      createRoot(document.getElementById('root')).render(<LanguageProvider><BrowserRouter><div className="sa-shell superadmin-overview-shell"><main className="sa-main"><div className="sa-main-inner"><Routes>
        <Route path="/x/factory" element={<div className="sa-page"><MessagesHub role="manufacturer"/></div>}/>
        <Route path="/x/admin" element={<div className="sa-page"><MessagesHub role="superadmin"/></div>}/>
        <Route path="/x/settings" element={<SaveProvider><div className="sa-page ss-page"><SaveStatus/><MessagesSection/></div></SaveProvider>}/>
      </Routes></div></main></div></BrowserRouter></LanguageProvider>);` : undefined,
    configureServer(vite) { vite.middlewares.use('/x', async (req, res, next) => { try { res.setHeader('Content-Type', 'text/html'); res.end(await vite.transformIndexHtml('/x' + req.url, `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="${harness}"></script></body></html>`)); } catch (error) { next(error); } }); },
  }],
});

let browser;
try {
  await server.listen(); browser = await launchBrowser();
  const errors = [];
  const open = async (path, fixture, { setup, size, language, timeout } = {}) => {
    const page = await browser.newPage(size); page.errors = errors; page.timeout = timeout ?? 8000;
    await page.addInitScript(now => { const Real = Date, shift = Real.parse(now) - Real.now(); window.Date = class extends Real { constructor(...a) { a.length ? super(...a) : super(Real.now() + shift); } static now() { return Real.now() + shift; } }; }, NOW);
    await page.addInitScript(([data, lang]) => {
      window.__fixture = data; localStorage.setItem('ceriga_language', lang || 'en');
      window.Translator = { availability: async () => 'available', create: async ({ targetLanguage }) => ({ translate: async text => /fotos/.test(text) && targetLanguage === 'en' ? 'Can you send the order photos?' : text }) };
    }, [fixture, language]);
    if (setup) await page.addInitScript(setup);
    await page.goto(`http://127.0.0.1:${server.config.server.port}/x/` + path); await page.locator('h1, h2').first().waitFor().catch(error => { throw new Error(error.message + '\n' + errors.join('\n')); }); page.timeout = 8000; return page;
  };
  const calls = (page, name) => page.evaluate(n => db.calls.filter(c => c[0] === n).map(c => c[1]), name);
  const last = async (page, name) => (await calls(page, name)).at(-1);
  const shot = async (page, name) => { if (shots) { await fs.mkdir(shots, { recursive: true }); await new Promise(r => setTimeout(r, 300)); await page.screenshot({ path: shots + '/' + name + '.png' }); } };
  const text = page => page.evaluate('document.body.innerText');
  const untranslated = async page => { assert.doesNotMatch(await text(page), /msgHub\.|saSettings\.|\{\{|undefined|\bNaN|\[object/, 'No raw keys or broken values'); };
  const wait = (page, words) => page.getByText(words).first().waitFor();
  const until = async (check, what) => { for (let i = 0; i < 200; i++) { if (await check()) return; await new Promise(r => setTimeout(r, 30)); } throw new Error('Never happened: ' + what); };
  const button = (page, name) => page.getByRole('button', { name, exact: true });
  const called = (page, name) => until(async () => (await calls(page, name)).length, name);
  const chat = (page, name) => page.locator('.mh-thread', { hasText: name }).first();
  const noSideScroll = async page => assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'The page never scrolls sideways');

  // The first page load waits for Vite to prepare the modules.
  { const warm = await open('factory', factory, { timeout: 90000 }); await warm.close(); }

  // MF 01: the list is grouped as in the design; the Ceriga chat shows who is in it, translates Ceriga's Spanish, and plays voice notes.
  {
    const page = await open('factory', factory);
    await wait(page, 'From Ceriga'); await wait(page, 'Team chats you can view'); await untranslated(page);
    const list = await page.locator('.mh-list').innerText();
    for (const words of ['FROM CERIGA', 'Announcements', 'CERIGA', 'Ceriga · Two Manufacturing', 'Sam: Can you send the bulk photos?', 'TEAM', 'production', 'João: Cutting starts at 2', 'Aisha K. ↔ Li M.', 'Admin view', 'Muted', 'Pinned']) assert.ok(list.toUpperCase().includes(words.toUpperCase()), 'list shows ' + words);
    assert.equal(await chat(page, 'Two Manufacturing').locator('.mh-unread-count').innerText(), '2');
    assert.equal(await chat(page, 'Li M.').locator('.mh-unread-count').count(), 0, 'muted chats show no unread badge');
    await chat(page, 'Two Manufacturing').click(); await wait(page, 'Sending them this afternoon.');
    await wait(page, 'Can you send the order photos?'); await wait(page, 'Translated from Spanish');
    const head = await page.locator('.mh-chat-head').innerText();
    assert.match(head, /Sam E\. and Priya S\. from Ceriga · your team: Rui, Aisha/);
    await wait(page, 'Seen by Sam'); await page.locator('.mh-voice').waitFor(); await wait(page, '0:12');
    await called(page, 'chat_mark_read'); assert.deepEqual(await last(page, 'chat_mark_read'), { p_thread: 'sup' });
    await until(async () => (await chat(page, 'Two Manufacturing').locator('.mh-unread-count').count()) === 0, 'the unread badge clears after reading');
    const side = await page.locator('.mh-side').innerText();
    for (const words of ['Sam E.', 'Account manager', 'Priya S.', 'YOUR TEAM', 'Rui Costa', 'Owner · You', 'Handover', 'Priya S. covers this chat']) assert.ok(side.toUpperCase().includes(words.toUpperCase()), 'panel shows ' + words);
    await shot(page, 'mf01'); await noSideScroll(page);
    await button(page, 'See original').click(); await wait(page, '¿Puedes enviar las fotos del pedido?'); await button(page, 'See translation').click();

    // Sending: Enter sends, the message is saved for the right chat and the box empties.
    await page.getByLabel('Message', { exact: true }).fill('Photos are uploading now'); await button(page, 'Send').click();
    await until(async () => (await calls(page, 'from:admin_chat_messages:insert')).length, 'message saved');
    const sent = await last(page, 'from:admin_chat_messages:insert');
    assert.deepEqual([sent.thread_id, sent.sender, sent.sender_user_id, sent.body], ['sup', 'participant', 'u-rui', 'Photos are uploading now']);
    await until(async () => (await page.getByLabel('Message', { exact: true }).inputValue()) === '', 'the box empties after sending'); await page.locator('.mh-bubble', { hasText: 'Photos are uploading now' }).waitFor();

    // A failed send keeps the words and says so.
    await page.evaluate("db.fail = 'admin_chat_messages:insert'"); await page.getByLabel('Message', { exact: true }).fill('Keep this text'); await button(page, 'Send').click();
    await page.locator('.mh-composer [role=alert]').waitFor(); assert.equal(await page.getByLabel('Message', { exact: true }).inputValue(), 'Keep this text'); await untranslated(page);
    await page.evaluate("db.fail = ''");
    await page.close();
  }

  // MF 02: a team group shows who has seen the last message, and pins.
  {
    const page = await open('factory?chat=prod', factory);
    await wait(page, 'Great, thanks all.'); await wait(page, 'Seen by Aisha, João'); await untranslated(page);
    assert.match(await page.locator('.mh-chat-head').innerText(), /# production[\s\S]*Your team · 4 people · admins can read team chats/);
    await wait(page, 'Team chats can be read by admins'); assert.equal(await page.getByLabel('Message', { exact: true }).run('return all[0].placeholder;'), 'Message #production');
    await page.locator('#mh-m-p1 .mh-message-tools button', { hasText: 'Pin' }).run('all[0].click(); return true;');
    await called(page, 'chat_pin_message'); assert.deepEqual(await last(page, 'chat_pin_message'), { p_message: 'p1', p_pinned: true });
    await page.locator('.mh-side-tabs [role=tab]', { hasText: 'Pinned' }).click(); await page.locator('.mh-pins li').waitFor();
    assert.match(await page.locator('.mh-pins').innerText(), /João P\.[\s\S]*Cutting starts at 2/);
    await shot(page, 'mf02'); await page.close();
  }

  // MF 03: an admin can read a teammate chat without posting, and the view is logged.
  {
    const page = await open('factory?chat=view1', factory);
    await wait(page, 'Viewing as factory admin'); await wait(page, "You're viewing this chat as an admin. You can't send messages here."); await untranslated(page);
    assert.equal(await page.getByLabel('Message', { exact: true }).count(), 0, 'no composer'); await called(page, 'chat_log_view');
    await wait(page, 'What admins can see'); await shot(page, 'mf03');
    await button(page, 'Leave').click(); await wait(page, 'Choose a chat'); await page.close();
  }

  // Filters, search, list actions and a new group.
  {
    const page = await open('factory', factory);
    await wait(page, 'production');
    await button(page, 'Unread').click(); await until(async () => !(await page.locator('.mh-list').innerText()).includes('production'), 'unread filter');
    assert.match(await page.locator('.mh-list').innerText(), /Two Manufacturing/);
    await button(page, 'Starred').click(); await until(async () => (await page.locator('.mh-thread').count()) === 1, 'starred filter'); assert.match(await page.locator('.mh-list').innerText(), /Aisha K\./);
    await button(page, 'All').click();
    await page.getByLabel('Search messages, files, people').fill('afternoon'); await until(async () => (await page.locator('.mh-thread').count()) === 1, 'search found the chat by its message');
    await page.getByLabel('Search messages, files, people').fill('zzz'); await wait(page, 'Nothing matches'); await button(page, 'Clear filters').click();
    await chat(page, 'Aisha K.').click(); await page.locator('.mh-more').click(); await page.locator('[role=menuitem]', { hasText: 'Archive' }).click();
    await called(page, 'chat_set_state'); assert.deepEqual(await last(page, 'chat_set_state'), { p_thread: 'aisha', p_field: 'archived', p_value: true });
    await until(async () => !(await page.evaluate("[...document.querySelectorAll('.mh-list .mh-thread-top strong')].some(e => e.textContent === 'Aisha K.')")), 'archived chat leaves the list');
    await button(page, 'Archived').click(); await wait(page, 'Thanks!'); await button(page, 'All').click();

    await button(page, 'New chat').first().click(); await page.locator('.mh-dialog').waitFor(); await untranslated(page);
    assert.equal(await page.locator('.mh-dialog [role=tab]').count(), 2, 'factories start groups or direct chats');
    assert.ok(await button(page, 'Create group').isDisabled(), 'a group needs a name and members');
    await page.getByLabel('Group name').fill('qc'); await page.locator('.mh-pick-row', { hasText: 'Aisha K.' }).click(); await page.locator('.mh-pick-row', { hasText: 'Li M.' }).click();
    await shot(page, 'mf-new-chat'); await button(page, 'Create group').click(); await called(page, 'chat_start');
    const started = await last(page, 'chat_start'); assert.deepEqual(started, { p_members: ['u-aisha', 'u-li'], p_title: 'qc', p_group: true });
    await page.locator('.mh-dialog').waitFor({ state: 'detached' }); await wait(page, '# qc');

    // A rule switched off in settings comes back as a readable error and nothing is created.
    await page.evaluate("db.fail = 'chat_start'; db.failMessage = 'This kind of chat is turned off in Message settings'");
    await button(page, 'New chat').first().click(); await page.locator('.mh-dialog [role=tab]', { hasText: 'One person' }).click();
    await page.locator('.mh-pick-row', { hasText: 'João P.' }).click(); await button(page, 'Start chat').click();
    await page.locator('.mh-dialog [role=alert]').waitFor(); assert.match(await page.locator('.mh-dialog [role=alert]').innerText(), /turned off in Message settings/);
    await page.close();
  }

  // Empty, failing and switched-off inboxes.
  {
    const empty = await open('factory', { ...factory, threads: [], messages: {} }); await wait(empty, 'No chats yet'); await untranslated(empty); await empty.close();
    const broken = await open('factory', factory, { setup: () => { window.__setup = db => { db.fail = 'chat_list'; }; } });
    await broken.locator('.mh-threads [role=alert]').waitFor(); await broken.evaluate("db.fail = ''"); await button(broken, 'Try again').click(); await wait(broken, 'production'); await broken.close();
    const off = await open('factory', factory, { setup: () => { window.__setup = db => { db.fail = 'chat_list'; db.failMessage = 'Messaging is not available for this account'; }; } });
    await wait(off, "Messages aren't turned on for your account"); assert.equal(await button(off, 'New chat').count(), 0); await off.close();
  }

  // Phone width: the list and the chat take turns, with a way back, and nothing scrolls sideways.
  {
    const page = await open('factory', factory, { size: { width: 390, height: 844 } });
    await wait(page, 'production'); await noSideScroll(page); await shot(page, 'mf-phone-list');
    await chat(page, 'production').click(); await wait(page, 'Great, thanks all.'); await noSideScroll(page);
    assert.equal(await page.locator('.mh-list').count(), 0, 'the list hides while a chat is open'); await shot(page, 'mf-phone-chat');
    await button(page, 'Back to chats').click(); await wait(page, 'Ceriga · Two Manufacturing'); await page.close();
  }

  // The interface follows the reader's language.
  {
    const page = await open('factory', factory, { language: 'pt' });
    await wait(page, 'Mensagens'); await wait(page, 'Da Ceriga'); await untranslated(page); await page.close();
  }

  // SA 01: a factory chat with quick replies and the account tools in the side panel.
  {
    const page = await open('admin', admin, { setup: () => { window.__setup = db => { db.quick = window.__fixture.quick; db.stats = window.__fixture.stats; }; } });
    await wait(page, 'Factories'); await untranslated(page);
    const list = await page.locator('.mh-list').innerText();
    for (const words of ['ANNOUNCEMENTS', 'All factories', 'FACTORIES', 'Two Manufacturing', 'Atlas Knit', 'CERIGA TEAM', 'ops', 'TEAM CHATS YOU CAN VIEW', 'Tom R. ↔ Jess W.']) assert.ok(list.toUpperCase().includes(words.toUpperCase()), 'list shows ' + words);
    await chat(page, 'Two Manufacturing').click(); await wait(page, 'Sending them this afternoon.');
    await wait(page, '4 people · Ceriga + factory team · auto-translate on');
    await wait(page, 'Thanks, noted'); await button(page, 'Can you send photos?').click();
    assert.equal(await page.getByLabel('Message', { exact: true }).inputValue(), 'Can you send photos?');
    await button(page, 'Send').click(); await until(async () => (await calls(page, 'from:admin_chat_messages:insert')).length, 'reply saved');
    assert.equal((await last(page, 'from:admin_chat_messages:insert')).sender, 'admin');
    await page.getByLabel('Account manager').selectOption('u-priya'); await called(page, 'admin_chat_update_thread');
    assert.deepEqual(await last(page, 'admin_chat_update_thread'), { p_thread: 'sup', p_action: 'assign', p_value: 'u-priya' });
    await shot(page, 'sa01'); await noSideScroll(page);

    // SA 03: reading a Ceriga team chat is read-only and shows the audit entry.
    await chat(page, 'Tom R. ↔ Jess W.').click(); await wait(page, 'Viewing as superadmin'); await wait(page, 'Sam E. viewed this chat');
    await wait(page, 'What members see'); assert.equal(await page.getByLabel('Message', { exact: true }).count(), 0); await called(page, 'chat_log_view'); await shot(page, 'sa03');

    // SA 04: announcements go to the factories chosen, show who hasn't read and can nudge them.
    await chat(page, 'All factories').click(); await called(page, 'chat_announcement_thread');
    await wait(page, 'Kora Apparel'); await wait(page, '0 of 5 read'); await wait(page, 'Who can post'); await untranslated(page);
    await button(page, 'Pick factories').click(); await page.locator('.mh-pick-inline .mh-pick-row', { hasText: 'Kora Apparel' }).click();
    await page.getByLabel('Announcement', { exact: true }).fill('Office closed on 26 December'); await shot(page, 'sa04');
    await button(page, 'Post').click(); await called(page, 'chat_post_announcement');
    assert.deepEqual(await last(page, 'chat_post_announcement'), { p_body: 'Office closed on 26 December', p_attachments: [], p_audience: { type: 'factories', ids: ['f-3'] } });
    await wait(page, 'Office closed on 26 December');
    await button(page, 'Nudge these 2 factories').click(); await called(page, 'chat_nudge_factories');
    assert.deepEqual(await last(page, 'chat_nudge_factories'), { p_factories: ['f-3', 'f-2'] }); await wait(page, 'Reminder sent to 6 people.');

    // A country audience needs a country.
    await button(page, 'One country').click(); await page.getByLabel('Announcement', { exact: true }).fill('Portugal only update');
    assert.ok(await button(page, 'Post').isDisabled(), 'no country chosen yet');
    await page.getByLabel('Country').selectOption('Portugal'); await button(page, 'Post').click();
    await until(async () => (await last(page, 'chat_post_announcement'))?.p_audience?.type === 'country', 'country post');
    assert.deepEqual((await last(page, 'chat_post_announcement')).p_audience, { type: 'country', country: 'Portugal' });

    // Superadmins can start a factory chat from New chat.
    await button(page, 'New chat').first().click(); assert.equal(await page.locator('.mh-dialog [role=tab]').count(), 3);
    await page.locator('.mh-pick-row', { hasText: 'Atlas Knit' }).click(); await button(page, 'Start chat').click(); await called(page, 'start_chat');
    assert.deepEqual(await last(page, 'start_chat'), { p_recipient: 'f-2' });
    await page.close();
  }

  // SA 06: Message settings save to the database and say so; a failed save is not shown as saved.
  {
    const page = await open('settings', admin, { setup: () => { window.__setup = db => { db.quick = window.__fixture.quick; }; } });
    await wait(page, 'Who can message whom'); await wait(page, 'Thanks, noted'); await untranslated(page);
    for (const words of ['Ceriga ↔ factory', 'Factory team chats & groups', 'Superadmins can read Ceriga team chats', 'Notice shown to team members', 'Auto-translate messages', 'WhatsApp', 'Away & handover', 'Keep messages for']) await wait(page, words);
    await page.getByRole('switch', { name: 'Ceriga person ↔ factory person' }).click();
    await until(async () => (await calls(page, 'from:chat_settings:update')).length, 'rule saved');
    assert.deepEqual((await last(page, 'from:chat_settings:update')).rules, { ceriga_factory: true, ceriga_team: true, factory_team: true, cross: false });
    await button(page, '7 years').click(); await until(async () => (await last(page, 'from:chat_settings:update'))?.retention_years === 7, 'retention saved');
    await button(page, '+ Add').click(); await page.getByLabel('Quick replies').fill("I'll check and come back today"); await button(page, 'Save').click();
    await until(async () => (await calls(page, 'from:chat_quick_replies:insert')).length, 'quick reply saved'); await wait(page, "I'll check and come back today");
    await page.locator('.ss-msg-away li', { hasText: 'Sam E.' }).getByRole('button', { name: 'Set' }).click();
    await page.getByLabel('First day away').fill('2026-12-28'); await page.getByLabel('Last day away').fill('2027-01-04'); await page.getByLabel('Who covers').selectOption('u-priya');
    await page.locator('.ss-msg-away-form').getByRole('button', { name: 'Save' }).click();
    await until(async () => (await calls(page, 'from:chat_away:upsert')).length, 'away saved');
    assert.deepEqual(await last(page, 'from:chat_away:upsert'), { user_id: 'u-sam', starts_on: '2026-12-28', ends_on: '2027-01-04', cover_user_id: 'u-priya', updated_at: (await last(page, 'from:chat_away:upsert')).updated_at });
    await wait(page, 'Chats go to Priya S.'); await shot(page, 'sa06');
    await page.evaluate("db.fail = 'chat_settings:update'"); await page.getByRole('switch', { name: 'Auto-translate messages' }).click();
    await page.locator('.ss-status-error').waitFor(); await page.close();
  }

  assert.deepEqual(errors.filter(line => !/favicon|Download the React DevTools/.test(line)), [], 'No page errors');
  console.log('Messages hub browser tests passed');
} finally {
  await browser?.close(); await server.close();
}
