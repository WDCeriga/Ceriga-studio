import { ordersLinks } from './support/ordersLinks.mjs';
// Rules behind both Orders pages: stage, next owner, health, filters, groups, and the wording they need in every language.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';
import { adminBoard, day, fact, factoryBoard, time } from './support/ordersBoardFixtures.mjs';

const loaded = { exports: {} };
new Function('require', 'module', 'exports', (await transformWithEsbuild(await readFile('src/app/lib/ordersBoard.ts', 'utf8'), 'board.ts', { format: 'cjs' })).code)(() => ordersLinks, loaded, loaded.exports);
const board = loaded.exports;
const all = ['quote', 'production', 'qc', 'shipping'];
const admin = values => board.describeOrder(fact({ factoryId: 'f', ...values }), 'admin');
const factory = (values, permissions = all) => board.describeOrder(fact(values), 'factory', permissions);
const made = values => ({ status: 'processing', factoryStatus: 'in_production', released: true, progressAt: time(0), ...values });
const step = order => [order.group, order.owner, order.action, order.task];

// Superadmin steps
assert.deepEqual(step(admin({ factoryId: null, factoryStatus: null })), ['quote', 'ceriga', 'assignFactory', 'other']);
assert.deepEqual(step(admin({ factoryStatus: 'rejected' })), ['quote', 'ceriga', 'reassign', 'other']);
assert.deepEqual(step(admin({ factoryStatus: 'quoted' })), ['quote', 'ceriga', 'reviewQuote', 'quotes']);
assert.deepEqual(step(admin({ factoryId: null, factoryStatus: null, quotesAsked: 3 })), ['quote', 'factory', 'view', null], 'several factories asked, none replied');
assert.deepEqual(step(admin({ factoryId: null, factoryStatus: null, quotesAsked: 3, quotesIn: 1 })), ['quote', 'ceriga', 'reviewQuote', 'quotes']);
assert.deepEqual(step(admin({ due: day(-1) })), ['quote', 'factory', 'chaseQuote', 'chasers']);
assert.deepEqual(step(admin({ status: 'priced' })), ['approval', 'brand', 'view', null]);
assert.deepEqual(step(admin({ status: 'priced', due: day(-1) })), ['approval', 'ceriga', 'renewQuote', 'quotes']);
assert.deepEqual(step(admin({ status: 'paid' })), ['approval', 'ceriga', 'checkPayment', 'payments']);
assert.deepEqual(step(admin({ status: 'paid', paymentVerified: true })), ['approval', 'ceriga', 'release', 'other']);
assert.deepEqual(step(admin(made({ run: 'sample' }))), ['sample', 'factory', 'view', null]);
assert.deepEqual(step(admin(made({ progressAt: time(-8) }))), ['bulk', 'factory', 'chaseUpdate', 'chasers']);
assert.deepEqual(step(admin(made({ qcStatus: 'pending_review' }))), ['qc', 'ceriga', 'reviewQc', 'qc']);
assert.deepEqual(step(admin({ status: 'shipping', released: true, due: day(-1) })), ['shipping', 'courier', 'checkDelivery', 'chasers']);
assert.deepEqual(step(admin({ status: 'completed' })), ['delivered', 'none', 'view', null]);
assert.equal(admin({ status: 'completed', due: day(-9) }).health, 'done', 'a finished order is never late');
assert.equal(admin({ kind: 'tech-pack', status: 'paid' }).action, 'techpack');

// Factory steps, and staff only get tasks they have permission for
assert.deepEqual(step(factory({})), ['quote', 'factory', 'buildQuote', 'quotes']);
assert.deepEqual(step(factory({ drafting: true })), ['quote', 'factory', 'continueQuote', 'quotes']);
assert.deepEqual(step(factory({ factoryStatus: 'clarifying' })), ['quote', 'factory', 'reviseQuote', 'quotes']);
assert.deepEqual(step(factory({ factoryStatus: 'quoted' })), ['quote', 'ceriga', 'viewQuote', null]);
assert.deepEqual(step(factory(made({ stage: 'quality_control' }))), ['qc', 'factory', 'submitQc', 'qc']);
assert.deepEqual(step(factory(made({ qcStatus: 'changes_required' }))), ['qc', 'factory', 'fixQc', 'qc']);
assert.deepEqual(step(factory(made({ qcStatus: 'approved' }))), ['shipping', 'factory', 'bookCourier', 'other']);
assert.deepEqual(step(factory(made({ due: day(-1) }))), ['bulk', 'factory', 'newDate', 'other']);
assert.deepEqual(step(factory({}, ['production'])), ['quote', 'factory', 'view', null], 'no quote permission, no quote task');
assert.match(factory({}, []).href, /^\/manufacturer\/orders\//);
assert.equal(factory({ status: 'shipping', released: true, due: day(-4) }).health, 'ok', 'a dispatched order is no longer late for the factory');

// Health
assert.equal(admin({ due: day(-1) }).health, 'late');
assert.equal(admin({ due: day(1) }).health, 'risk');
assert.equal(admin({ due: day(9) }).health, 'ok');
assert.equal(admin({ due: null }).dueGroup, 'undated');
assert.equal(admin(made({ due: day(20), progressAt: time(-7) })).health, 'risk', 'a week without an update is a risk');
assert.equal(admin(made({ due: day(20), delayed: true })).health, 'risk');
assert.equal(board.daysUntil('not a date'), null);

// Views, saved views, search and filters
const orders = adminBoard().orders.map(order => board.describeOrder(order, 'admin')).sort(board.byUrgency);
assert.equal(orders[0].title, 'Black fleece hoodie', 'most overdue first');
const filter = values => orders.filter(order => board.matchesFilters(order, { ...board.NO_FILTERS, ...values }, 'admin', 'Quote review')).map(order => order.title);
assert.deepEqual(filter({ q: 'saltwater joggers' }), ['Navy joggers'], 'every word must match');
assert.equal(filter({ q: 'brand@example.test' }).length, 11, 'user records link here with an email');
assert.deepEqual(filter({ q: board.orderCode(orders[0].id, 'admin') }), [orders[0].title]);
assert.deepEqual(filter({ factory: 'none' }).sort(), ['Hoodie tech pack', 'Lilac snapback cap']);
assert.deepEqual(filter({ type: 'techpack' }), ['Hoodie tech pack']);
assert.deepEqual(filter({ q: 'nothing like this' }), []);
assert.ok(orders.filter(order => board.matchesSaved(order, 'late')).every(order => order.days < 0));
assert.ok(!orders.filter(order => board.matchesSaved(order, 'waitingFactory')).some(order => order.owner !== 'factory'));
for (const order of orders) {
  const groups = ['starred', 'assigned', 'worked', 'quiet'].filter(group => board.myGroup(order) === group);
  assert.equal(groups.length, board.isMine(order) ? 1 : 0, order.title + ' shows once in My orders');
}

// Weekly check-in covers orders being made that nobody updated this week
const now = new Date('2026-12-16T12:00:00').getTime();
const check = values => board.needsCheckIn(board.describeOrder(fact(made(values)), 'factory', all, now), now);
assert.equal(check({ progressAt: '2026-12-13T12:00:00' }), true);
assert.equal(check({ progressAt: '2026-12-14T09:00:00' }), false);
assert.equal(check({ progressAt: null }), true);
assert.equal(check({ stage: 'quality_control', progressAt: null }), false);

// Export cannot run a formula in a spreadsheet
assert.equal(board.ordersCsv([['=1+1', 'a "b"', null, 5]]), `"'=1+1","a ""b""","","5"`);

// Every rule has wording in every language
const words = new Set();
const describe = [...orders, ...factoryBoard().orders.map(order => board.describeOrder(order, 'factory', all))];
for (const order of describe) words.add('stage_' + order.group).add('where_' + order.where).add('action_' + order.action).add('health_' + order.health).add('type_' + board.orderType(order)).add('garment_' + order.garmentType);
const source = await readFile('src/app/lib/ordersBoard.ts', 'utf8');
for (const [, where] of source.matchAll(/where: (?:order\.[^?\n]*\? )?'(\w+)'/g)) words.add('where_' + where);
for (const [, action] of source.matchAll(/(?<!\w)action: (?:order\.[^?\n]*\? )?'(\w+)'/g)) words.add('action_' + action);
for (const [, action] of source.matchAll(/action: '(\w+)'[^}]*task: '/g)) words.add('task_' + action);
for (const [name] of board.TINTS) words.add('colour_' + name);
for (const action of ['submitted', 'assigned', 'quote', 'factory_reminded', 'approve_report', 'update_order_production', 'qc_action', 'manufacturer_declined', 'manufacturer_quotation_rejected', 'anything']) words.add('last_' + board.lastActionKey(action));
const files = (await readdir('src/app/components/orders/board')).filter(name => name.endsWith('.tsx')).map(name => 'src/app/components/orders/board/' + name)
  .concat(['QuoteQuickList', 'WeeklyCheckIn', 'TeamOrdersViews', 'FactoryOrdersBoard'].map(name => `src/app/components/manufacturer/${name}.tsx`), 'src/app/components/superadmin/QuoteReviewList.tsx', 'src/app/pages/superadmin/SuperAdminOrders.tsx');
for (const file of files) for (const [, key] of (await readFile(file, 'utf8')).matchAll(/\b(?:b|boardText)\('(\w+)'(?!\s*\+)/g)) words.add(key);
for (const language of ['en', 'es', 'fr', 'pt', 'tr', 'zh-CN']) {
  const text = JSON.parse(await readFile(`src/app/i18n/locales/${language}.json`, 'utf8')).ordersBoard;
  for (const key of words) assert.ok(text[key] || (text[key + '_one'] && text[key + '_other']), `${language} is missing ordersBoard.${key}`);
}
console.log(`PASS orders board: steps, permissions, health, views, filters, check-in, export and ${words.size} texts in six languages.`);

// Addresses of the pages that Orders replaced: saved links and stored notifications still use them.
for (const [from, to] of [
  ['/superadmin/assignment', '/superadmin/orders?view=quotes&factory=none'], ['/superadmin/assignment/', '/superadmin/orders?view=quotes&factory=none'],
  ['/superadmin/assignment?order=o1', '/superadmin/orders?assign=o1'],
  ['/superadmin/assignment?view=pricing&order=o1', '/superadmin/orders/o1#quotation-review'], ['/superadmin/assignment?view=pricing', '/superadmin/orders?view=quotes&show=quick'], ['/superadmin/orders/review?order=o1', '/superadmin/orders/o1#quotation-review'],
  ['/superadmin/assignment?view=quality', '/superadmin/orders?view=quality'], ['/superadmin/quality-control', '/superadmin/orders?view=quality'],
  ['/superadmin/quality-control/o1', '/superadmin/orders/o1#current-work'], ['/superadmin/assignment/quality/o1', '/superadmin/orders/o1#current-work'],
  ['/superadmin/time-off', '/superadmin/orders?view=production'], ['/superadmin/time-off?manufacturer=f1', '/superadmin/orders?view=everything&factory=f1'],
  ['/superadmin/shipping-onboard', '/superadmin/orders?view=shipping'], ['/superadmin/shipping-onboard#forwarders', '/superadmin/orders?view=shipping&partners=forwarders'],
]) { const url = new URL(from, 'http://x'); assert.equal(ordersLinks.replacedPageHref(url.pathname, url.search, url.hash), to, from); }
assert.equal(ordersLinks.replacedPageHref('/superadmin/orders/review', '', '', 'o2'), '/superadmin/orders/o2#quotation-review');
const routes = await readFile('src/app/routes.tsx', 'utf8');
for (const path of ['quality-control', 'quality-control/:orderId', 'assignment', 'assignment/quality/:orderId', 'orders/review', 'time-off', 'shipping-onboard']) assert.ok(routes.includes('"' + path + '"'), path + ' still redirects');
assert.doesNotMatch(await readFile('src/app/components/superadmin/SuperAdminLayout.tsx', 'utf8'), /assignment|time-off|shipping-onboard/);
console.log('PASS pages replaced by Orders: gone from the sidebar, old addresses lead to the matching view or order.');
