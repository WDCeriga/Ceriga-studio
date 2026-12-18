// Renders the real superadmin order page on every tab, in every state and language, with a fake database.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { adminBoard } from './support/ordersBoardFixtures.mjs';
import { orderPageFakes } from './support/orderPageFakes.mjs';
import { fixtures } from './support/ordersPreview.mjs';

const server = await createServer({ cacheDir: 'node_modules/.vite-orders-tests', logLevel: 'error', server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true }, appType: 'custom', plugins: [fixtures({ board: true })] });
try {
  const load = path => server.ssrLoadModule(path);
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { MemoryRouter, Route, Routes } = await load('/__router.ts');
  const { SuperAdminOrderDetail } = await load('/src/app/pages/superadmin/SuperAdminOrderDetail.tsx');
  const { adminTab, factFromAdminOrder, workTab } = await load('/src/app/lib/adminOrderPage.ts');
  const { describeOrder } = await load('/src/app/lib/ordersBoard.ts');
  const { toSuperAdminOrder } = await load('/src/app/lib/superadminDb.ts');
  const { rowToUserOrder } = await load('/src/app/lib/ordersDb.ts');
  const files = await load('/src/app/components/superadmin/order/orderFiles.ts');
  const { displayLanguage, prepareLanguage } = await load('/src/app/i18n/i18n.ts').catch(() => load('/src/app/i18n/i18n.tsx'));
  globalThis.document ??= { documentElement: {} };
  globalThis.window ??= { dispatchEvent() {}, addEventListener() {}, removeEventListener() {} };

  const data = adminBoard(), fakes = orderPageFakes(data.orders, true), named = title => data.orders.find(order => order.title === title);
  let state = {}, board = { data };
  globalThis.__order = id => ({ loading: false, error: null, row: fakes.row(id), fact: data.orders.find(order => order.id === id), ...state });
  const show = (title, rest = '', overrides = {}, listed = { data }) => {
    state = overrides; board = globalThis.__board = listed;
    const path = '/superadmin/orders/' + (named(title)?.id ?? 'missing') + rest;
    // Server rendering has no effects, so this is the page as it first appears.
    return renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [path] }, createElement(Routes, null, createElement(Route, { path: '/superadmin/orders/:id', element: createElement(SuperAdminOrderDetail) }))));
  };
  const open = html => html.match(/aria-current="page"[^>]*>([^<]+)/)?.[1];

  // Overview of a quote that waits for Ceriga.
  let html = show('Black fleece hoodie');
  assert.match(html, /<h1>Black fleece hoodie<\/h1>/); assert.match(html, /CER-00000001/); assert.match(html, /aria-label="Copy order ID"/);
  assert.match(html, /ob-to-ceriga/); assert.equal(open(html), 'Overview'); assert.equal((html.match(/<li data-state=/g) ?? []).length, 6);
  for (const tab of ['overview', 'quote', 'production', 'qc', 'shipping', 'messages', 'files']) assert.ok(html.includes('?tab=' + tab), 'has the tab ' + tab);
  assert.match(html, /Next action.*Review quote/); assert.match(html, />Actions/); assert.match(html, /aria-pressed="true" aria-label="Remove star from Black fleece hoodie"/);
  assert.match(html, /href="\/superadmin\/users\/brand-1"/); assert.match(html, /href="mailto:brand%40example\.test\?subject=/); assert.match(html, /href="\/superadmin\/orders\?assign=00000001[^>]*>Reassign/);
  assert.match(html, /Order record.*00000001-0000-4000-8000-000000000000/); assert.match(html, /Ceriga margin<\/dt><dd>17\.5%/);
  assert.match(html, /Front view not provided|Loading/); assert.match(html, /<td><b>300<\/b><\/td>/);

  // Pricing is rendered behind every tab, so typed prices and the shipping check survive a look elsewhere.
  for (const rest of ['', '?tab=files', '?tab=quote']) assert.equal((show('Black fleece hoodie', rest).match(/id="final-/g) ?? []).length, 3, 'three prices on ' + (rest || 'overview'));
  assert.match(show('Black fleece hoodie'), /class="op-columns" hidden=""/);
  html = show('Black fleece hoodie', '?tab=quote');
  assert.doesNotMatch(html, /class="op-columns" hidden=""/); assert.match(html, /value="3313\.50"/, 'starts from the factory price plus margin');
  for (const charge of ['Shipping service fee', 'Taxes', 'Known duties', 'Other known charges']) assert.ok(html.includes(charge), charge);
  assert.match(html, /Use calculated for all/); assert.match(html, /Shipping approval required/); assert.match(html, /disabled="">(<svg.*?<\/svg>)?Submit all tiers to brand/, 'cannot send before shipping is approved');
  assert.match(html, /Reject quotation/); assert.match(html, /Review all in queue/);
  html = show('Ecru heavyweight tee', '?tab=quote');
  assert.doesNotMatch(html, /id="final-|Submit all tiers/, 'a sent quote is closed');
  html = show('Lilac snapback cap', '?tab=quote');
  assert.match(html, /Assign manufacturer/);

  assert.match(show('Ecru heavyweight tee'), /£267\.90 – £5,170\.00/, 'shows the range of the prices sent');

  // Links from notifications, emails and the orders list still open the right place.
  const links = { '#quotation-review': 'Quote', '#order-specifications': 'Overview', '#customer-communication': 'Messages', '#internal-amendment': 'Messages', '#shipping-preparation': 'Shipping', '#current-work': 'QC', '#unknown': 'Overview', '?tab=nonsense': 'Overview', '?tab=files#current-work': 'Files' };
  for (const [rest, tab] of Object.entries(links)) assert.equal(open(show('White cotton tee', rest)), tab, rest);
  for (const [title, tab] of [['Olive field jacket', 'Production'], ['Sand cargo shorts', 'Production'], ['Charcoal joggers', 'Shipping'], ['Red 5-panel cap', 'Shipping']]) assert.equal(open(show(title, '#current-work')), tab, title);
  for (const order of data.orders) { const described = describeOrder(order, 'admin'); if (described.href.includes('#current-work')) assert.notEqual(workTab(described), 'overview', order.title); }

  // Work tabs: closed before payment, open after it.
  assert.match(show('Navy joggers', '?tab=production'), /Production has not started.*once the brand has accepted the quote and paid/);
  assert.match(show('Navy joggers', '?tab=qc'), /QC is not open yet/); assert.match(show('Navy joggers', '?tab=shipping'), /Shipping is not open yet/);
  assert.match(show('Olive field jacket', '?tab=production'), /Production updates/);
  assert.match(show('Sand cargo shorts', '?tab=production'), /<button type="button" class="ob-button ob-dark">Check payment/);
  assert.match(show('Forest hoodie', '?tab=shipping'), /Save tracking/, 'tracking and shipping preparation are open as soon as the order is paid');
  assert.doesNotMatch(show('Navy joggers', '?tab=shipping'), /Save tracking/);
  assert.doesNotMatch(show('Olive field jacket'), /adminOrderDetail\.|orderPage\.|ordersBoard\./, 'no raw text keys');

  // Tech pack orders have no factory work, so no tabs.
  html = show('Hoodie tech pack');
  assert.equal((html.match(/<li data-state=/g) ?? []).length, 3); assert.equal(open(html), undefined); assert.match(html, /Processing/); assert.doesNotMatch(html, /Download PDF/);

  // Loading, failed and missing.
  html = show('Navy joggers', '', { row: null, loading: true }); assert.match(html, /role="status" aria-label="Loading orders/); assert.doesNotMatch(html, /not available/);
  html = show('Navy joggers', '', { row: null, error: 'Database unavailable' }); assert.match(html, /role="alert".*Database unavailable/); assert.match(html, /<button/);
  html = show('Nothing'); assert.match(html, /This order is not available/); assert.match(html, /href="\/superadmin\/orders"/);
  assert.match(show('Navy joggers', '', {}, { data: null, loading: true }), /role="status"/);
  html = show('Navy joggers', '', {}, { data: null, error: 'List unavailable' });
  assert.match(html, /role="alert".*List unavailable/); assert.match(html, /<h1>Navy joggers<\/h1>/); assert.match(html, /ob-to-ceriga/, 'the order itself still says who acts next'); assert.doesNotMatch(html, /aria-label="Star/);

  // Without the list, the order gives the same stage.
  for (const fact of data.orders) {
    const order = toSuperAdminOrder(rowToUserOrder(fakes.row(fact.id)), { userId: 'brand-1', createdAtIso: fact.createdAt, userName: fact.brand, manufacturerName: fact.factory ?? undefined });
    const wanted = describeOrder(fact, 'admin').group, got = describeOrder(factFromAdminOrder(order), 'admin').group;
    if (fact.stage !== 'quality_control' && fact.run !== 'sample') assert.equal(got, wanted, fact.title);
  }
  assert.equal(adminTab(null, '', { group: 'qc' }), 'overview');
  console.log('PASS superadmin order page: header, steps, seven tabs, pricing kept behind tabs, old links, closed and open work tabs, tech pack orders, loading, error and missing states.');

  // Files: names decide the role, only mockups are signed up front, and failures are reported.
  assert.deepEqual(['u/o/1-submitted-mockup.png', 'u/o/1-submitted-mockup-back.png', 'u/o/garment-front.png', 'u/o/1-submitted-tech-pack.pdf', 'u/o/1-artwork-2.png', 'u/o/1-label-1.jpg', 'u/o/1-packaging-1.pdf', 'u/o/brief.docx'].map(files.fileRole), ['front', 'back', 'front', 'techpack', 'artwork', 'label', 'packaging', 'reference']);
  assert.equal(files.validFiles({ documents: [] }), true); assert.equal(files.validFiles({ documents: [{ path: 1 }] }), false); assert.equal(files.validFiles(null), false);
  let answer, signed = {}; const calls = [];
  const sign = async paths => { calls.push(['sign', ...paths]); return { data: paths.map(path => ({ path, signedUrl: signed[path] ?? null, error: signed[path] ? null : 'missing' })), error: null }; };
  globalThis.__db = { rpc: async (name, args) => { calls.push([name, args]); return answer; }, storage: { from: () => ({ createSignedUrls: sign, createSignedUrl: async path => { const result = await sign([path]); return { data: { signedUrl: result.data[0].signedUrl }, error: signed[path] ? null : { message: 'missing' } }; } }) } };
  const documents = [{ path: 'u/o/1-submitted-mockup.png', name: 'Mockup', pinned: false, purpose: 'quotation' }, { path: 'u/o/2-artwork-1.png', name: 'Artwork', pinned: false, purpose: null }];
  answer = { data: { documents }, error: null }; signed = { 'u/o/1-submitted-mockup.png': 'https://signed.example/front' };
  let result = await files.loadOrderFiles('order-1');
  assert.deepEqual(calls[0], ['admin_factory_order_share_options', { p_order: 'order-1' }]); assert.equal(result.files.length, 2); assert.equal(result.urls['u/o/1-submitted-mockup.png'], 'https://signed.example/front');
  assert.ok(!calls.flat().includes('u/o/2-artwork-1.png'), 'other files are signed only when opened');
  answer = { data: { documents: [] }, error: null }; assert.deepEqual((await files.loadOrderFiles('order-1')).files, []);
  answer = { data: null, error: { message: 'Superadmin authorisation required' } }; await assert.rejects(files.loadOrderFiles('order-1'), /Superadmin authorisation required/);
  answer = { data: { documents: 'x' }, error: null }; await assert.rejects(files.loadOrderFiles('order-1'), /could not be loaded/);
  const opened = []; globalThis.window.open = (...args) => opened.push(args);
  await files.openOrderFile('u/o/1-submitted-mockup.png'); assert.deepEqual(opened, [['https://signed.example/front', '_blank', 'noopener,noreferrer']]);
  await assert.rejects(files.openOrderFile('u/o/2-artwork-1.png')); assert.equal(opened.length, 1);
  console.log('PASS order files: roles, mockup-only signing, empty list, refused access, invalid data, open in a new tab and open failure.');

  for (const language of ['es', 'fr', 'pt', 'tr', 'zh-CN']) {
    await prepareLanguage(language); await displayLanguage(language);
    for (const tab of ['overview', 'quote', 'production', 'qc', 'shipping', 'files']) assert.doesNotMatch(show('Navy joggers', '?tab=' + tab), /adminOrderDetail\.|orderPage\.|ordersBoard\.|Order record|Price before shipping|Production has not started/, language + ' ' + tab);
  }
  console.log('PASS superadmin order page in every language');
} finally { await server.close(); }
