// Renders the real superadmin and manufacturer Orders pages in every state and language.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { adminBoard, factoryBoard } from './support/ordersBoardFixtures.mjs';
import { fixtures, PERMISSIONS } from './support/ordersPreview.mjs';

const server = await createServer({ cacheDir: 'node_modules/.vite-orders-tests', logLevel: 'error', server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true }, appType: 'custom', plugins: [fixtures({ board: true })] });
try {
  const load = path => server.ssrLoadModule(path);
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { MemoryRouter } = await load('/__router.ts');
  const { SuperAdminOrders } = await load('/src/app/pages/superadmin/SuperAdminOrders.tsx');
  const { ManufacturerOrders } = await load('/src/app/pages/manufacturer/ManufacturerOrders.tsx');
  const { displayLanguage, prepareLanguage } = await load('/src/app/i18n/i18n.ts').catch(() => load('/src/app/i18n/i18n.tsx'));
  globalThis.document ??= { documentElement: {} };
  globalThis.window ??= { dispatchEvent() {}, addEventListener() {}, removeEventListener() {} };
  const show = (Page, path, board, permissions = PERMISSIONS) => {
    globalThis.__board = board;
    globalThis.__access = { factoryId: 'factory-1', role: 'owner', permissions, organisations: [] };
    return renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [path] }, createElement(Page)));
  };
  const admin = (query = '', data = adminBoard(), extra = {}) => show(SuperAdminOrders, '/superadmin/orders' + query, { data, ...extra });
  const factory = (query = '', data = factoryBoard(), permissions) => show(ManufacturerOrders, '/manufacturer/orders' + query, { data }, permissions);
  const count = (html, text) => html.split(text).length - 1;

  let html = admin();
  assert.match(html, /What needs Ceriga/); assert.equal(count(html, 'class="ob-task"'), 7);
  for (const link of ['/superadmin/assignment?order=', '#quotation-review', '#current-work']) assert.ok(html.includes(link), 'keeps the link to ' + link);
  assert.match(html, /Nudge 1 late factory order/); assert.match(html, /Gone quiet/); assert.match(html, /Create order/);
  html = admin('?view=everything');
  assert.equal(count(html, 'class="ob-order"'), 10, 'delivered orders start folded'); assert.match(html, /£4,800/);
  assert.match(admin('?q=' + encodeURIComponent('brand@example.test')), /value="brand@example.test"/);
  assert.match(admin('?q=' + 'x'.repeat(300)), new RegExp('value="x{120}"'));
  assert.match(admin('?q=zzz'), /No orders match “zzz”/);
  assert.match(admin('?view=everything&saved=late&factory=none'), /No orders match “Late · Unassigned”/);
  html = admin('?view=my');
  assert.match(html, /Recently viewed/); assert.match(html, /You assigned the factory/); assert.match(html, /aria-pressed="true" aria-label="Remove star from Black fleece hoodie"/);
  assert.match(admin('?view=my&show=gallery'), /class="ob-cards"/);
  assert.match(admin('?view=quotes&show=quick'), /0 of 2 done/);
  assert.match(admin('', { ...adminBoard(), total: 1500 }), /Showing the 11 most recent of 1500 orders/);
  assert.match(admin('', { ...adminBoard(), view: { defaultView: 'my', canSwitch: true } }), /Recently viewed/, 'opens on the saved view');
  html = admin('', null, { loading: true }); assert.match(html, /Loading orders/);
  html = admin('', null, { error: 'Database unavailable' }); assert.match(html, /role="alert".*Database unavailable/); assert.doesNotMatch(html, /ob-task|ob-table|No orders yet/);
  assert.match(admin('', adminBoard(), { error: 'Network lost' }), /may be out of date\. Network lost/);
  const empty = { orders: [], total: 0, delivered30: 0, view: { defaultView: null, canSwitch: true } };
  html = admin('', empty); assert.match(html, /No orders yet/); assert.match(html, /Invite a brand/);
  const waiting = adminBoard(); waiting.orders = waiting.orders.filter(order => ['Forest hoodie', 'Ecru heavyweight tee'].includes(order.title));
  assert.match(admin('', waiting), /You’re all caught up.*With factories: 1 order\. With brands: 1 order/);

  html = factory();
  assert.match(html, /What needs your factory/); assert.match(html, /82%/); assert.match(html, /90%/); assert.doesNotMatch(html, /Northline|example\.test|Create order|Delete/);
  html = factory('?view=quotes');
  assert.match(html, /75%/); assert.match(html, /250\+ tier above market/); assert.match(html, /£210/); assert.match(html, /Quick list/);
  html = factory('?view=quotes', undefined, ['view_orders', 'production']);
  assert.doesNotMatch(html, /£210|Build quote|Quick list/, 'prices and quote actions need their permissions');
  assert.match(factory('?view=production'), /Weekly check-in · 2 orders/);
  const overdueQuote = factoryBoard(); overdueQuote.orders = overdueQuote.orders.filter(order => order.title === 'Navy pullover hoodie').map(order => ({ ...order, due: '2020-01-01' }));
  const lateCard = page => page.match(/<button[^>]*ob-stat[^>]*>(?:(?!<\/button>).)*Late(?:(?!<\/button>).)*/)?.[0].replace(/<[^>]+>/g, '');
  assert.equal(lateCard(factory('?view=production', overdueQuote)), 'Late0', 'a late quote is not late production');
  assert.equal(lateCard(factory('?view=production')), 'Late1');
  assert.match(factory('?view=production&saved=late'), /Olive field jacket/); assert.doesNotMatch(factory('?view=production&saved=late'), /ob-order.*Forest hoodie/);
  assert.doesNotMatch(factory('?view=production', undefined, ['view_orders']), /Weekly check-in/);
  html = factory('?view=everything', { ...factoryBoard(), view: { defaultView: 'quality', canSwitch: false, setBy: 'Ana R.' } });
  assert.match(html, /Your view is set by your factory admin, Ana R\./); assert.doesNotMatch(html, /ob-tabs|ob-view-button/, 'a locked member cannot switch by changing the address');
  html = factory('', { ...empty, setup: { onboarded: true, status: 'onboarding', capacity: false } });
  assert.match(html, /Verified by Ceriga/); assert.match(html, /view=certifications/);

  for (const language of ['es', 'fr', 'pt', 'tr', 'zh-CN']) {
    await prepareLanguage(language); await displayLanguage(language);
    const text = JSON.parse(await readFile(`src/app/i18n/locales/${language}.json`, 'utf8')).ordersBoard;
    html = admin() + admin('?view=everything') + factory() + factory('?view=production');
    for (const key of ['title', 'needsAdmin', 'needsFactory', 'waitingOthers', 'savedViews', 'col_where', 'checkInStart', 'stage_bulk', 'health_late']) assert.ok(html.includes(text[key].replaceAll('&', '&amp;')), language + ' shows ' + key);
    assert.doesNotMatch(html, /ordersBoard\.|What needs|Waiting on others|Review quote|On track/);
    assert.match(html, /Northline Studio/);
  }
  console.log('PASS Orders pages: queues, tables, search links, gallery, quick list, permissions, locked view, errors, empty states and six languages.');
} finally { await server.close(); }
process.exit();
