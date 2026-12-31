import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';

const load = async (path, imports) => {
  const module = { exports: {} }, { code } = await transformWithEsbuild(await readFile(path, 'utf8'), path, { format: 'cjs', target: 'es2022' });
  new Function('React', 'require', 'module', 'exports', code)({ createElement: (type, props) => ({ type, props }) }, name => { if (!(name in imports)) throw Error('Unexpected dependency ' + name); return imports[name]; }, module, module.exports);
  return module.exports;
};
const page = await load('src/app/lib/orderPage.ts', { '../data/colourReferences': { screenColourName: hex => hex.toLowerCase() === '#3a3a3a' ? 'Charcoal' : '' }, '../data/builderSteps': { ORDER_SIZE_KEYS: ['s', 'm', 'l'] }, './designSummary': { designSummary: () => ({ fabric: [], methods: [] }) } });

// A colour saved only as a code also gets its name; an unknown one keeps the code.
assert.deepEqual(page.specSummary({ color: '#3a3a3a' }, id => id).colours, ['Charcoal #3A3A3A']);
assert.deepEqual(page.specSummary({ color: '#123456' }, id => id).colours, ['#123456']);

// Tabs follow the person's permissions, and a request shared between factories has nothing to make yet.
const everything = ['view_orders', 'quote', 'messages'];
assert.deepEqual(page.orderTabs({}, everything), ['overview', 'quote', 'production', 'qc', 'shipping', 'messages', 'files']);
assert.deepEqual(page.orderTabs({}, ['view_orders']), ['overview', 'production', 'qc', 'shipping', 'files']);
assert.deepEqual(page.orderTabs({ comparison: true }, everything), ['overview', 'quote', 'messages', 'files']);
assert.equal(page.openingTab({ group: 'bulk' }, everything), 'production');
assert.equal(page.openingTab({ group: 'bulk' }, everything, 'files'), 'files');
assert.equal(page.openingTab({ group: 'quote' }, ['view_orders'], 'quote'), 'overview', 'an address cannot open a tab the person may not see');
assert.equal(page.openingTab({ group: 'quote', comparison: true }, everything, 'production'), 'quote');
assert.equal(page.openingTab({ group: 'declined' }, everything, 'nonsense'), 'overview');

// The steps along the top.
const states = order => page.orderSteps({ owner: 'factory', ...order }).map(step => step.state).join(' ');
assert.equal(states({ group: 'quote' }), 'now next next next next next');
assert.equal(states({ group: 'sample', run: 'sample', released: true }), 'done done now next next next');
assert.equal(states({ group: 'delivered' }), 'done done done done done done');
assert.equal(states({ group: 'declined' }), 'next next next next next next');
assert.equal(page.orderSteps({ group: 'sample', run: 'sample' })[2].key, 'sample');
assert.equal(page.orderSteps({ group: 'bulk', run: 'bulk' })[2].key, 'bulk');
assert.equal(page.orderSteps({ group: 'bulk', run: 'bulk', released: false, due: '2026-12-20' })[2].date, null, 'no production date before release');

// Quantities before and after the client chooses a run.
const orderQuantities = { sample: { id: 'sample', kind: 'sample', targetTotal: 6, bySize: { s: 2, m: 4 } }, bulkRuns: [{ id: 'b1', kind: 'bulk', targetTotal: 300, bySize: { m: 100, l: 200 } }] };
assert.equal(page.orderUnits({ orderQuantities }), null);
assert.deepEqual(page.orderSizes({ orderQuantities }), [{ size: 'S', count: null }, { size: 'M', count: null }, { size: 'L', count: null }]);
assert.equal(page.orderUnits({ orderQuantities, selectedPriceOptionId: 'b1' }), 300);
assert.deepEqual(page.orderSizes({ orderQuantities, selectedPriceOptionId: 'b1' }), [{ size: 'M', count: 100 }, { size: 'L', count: 200 }]);
assert.deepEqual(page.requestedUnits({ orderQuantities }), { sample: 6, bulk: [300] });
assert.deepEqual(page.requestedUnits({}), { sample: 0, bulk: [] });
assert.deepEqual(page.requestedRuns({ orderQuantities }).map(run => [run.id, run.total]), [['sample', 6], ['b1', 300]]);
assert.deepEqual(page.requestedRuns({ orderQuantities: { sample: { id: 'sample', kind: 'sample', bySize: {} }, bulkRuns: [] } }), [], 'a run without a quantity is left out');
assert.deepEqual(page.requestedRuns({}), []);

// Capacity says nothing when it was never set, and the client record leaves out this order and other clients.
assert.equal(page.spareCapacity(null, 10), null);
assert.equal(page.spareCapacity({ capacity: 0, bookedUnits: 5 }, 10), null);
assert.deepEqual(page.spareCapacity({ capacity: 1000, bookedUnits: 800 }, 300), { left: 200, booked: 80, fits: false });
assert.deepEqual(page.spareCapacity({ capacity: 100, bookedUnits: 150 }, 0), { left: 0, booked: 150, fits: true });
const record = [{ id: 'a', client: 'C-1', quotedAt: 'x', released: true, status: 'completed' }, { id: 'b', client: 'C-1', quotedAt: 'x', status: 'submitted' }, { id: 'c', client: 'C-2', quotedAt: 'x', status: 'completed' }, { id: 'now', client: 'C-1', quotedAt: 'x', status: 'completed' }];
assert.deepEqual(page.clientRecord(record, 'C-1', 'now'), { orders: 2, quotes: 2, accepted: 1, delivered: 1 });
assert.equal(page.clientRecord(record, null, 'now'), null);

// Tech packs of different ages name things differently, and an empty one gives empty lists.
const name = id => id.replace('-', ' ');
assert.deepEqual(page.specSummary({}, name), { fabric: [], colours: [], decoration: [], packaging: [] });
assert.deepEqual(page.specSummary({ fabricType: 'cotton-jersey', gsm: 240, colours: [{ name: 'Navy' }, { name: 'Navy' }], decoration: [{ printMethod: 'Embroidery' }], packagingType: 'Polybag' }, name), { fabric: ['cotton jersey', '240 gsm'], colours: ['Navy'], decoration: ['Embroidery'], packaging: ['Polybag'] });

// Old addresses, which saved notifications still use, land on the right tab.
let at;
const { OrderPageRedirect, StageListRedirect } = await load('src/app/pages/manufacturer/OrderPageRedirect.tsx', {
  'react-router': { Navigate: 'navigate', useLocation: () => ({ pathname: at.split('?')[0], search: at.includes('?') ? '?' + at.split('?')[1] : '' }), useParams: () => ({ id: 'one' }) },
  '../../lib/orderPage': page,
});
const moved = [['quotations/one', 'one?tab=quote'], ['quotations/one?section=requests', 'one?tab=messages'], ['fulfilment/one', 'one'], ['fulfilment/one?step=quality', 'one?tab=qc'], ['fulfilment/one?step=delivery', 'one?tab=shipping'], ['production/one', 'one?tab=production'], ['quality/one', 'one?tab=qc'], ['shipping/one', 'one?tab=shipping']];
for (const [from, to] of moved) {
  at = '/manufacturer/' + from;
  assert.equal(OrderPageRedirect().props.to, '/manufacturer/orders/' + to, from);
}
at = '/manufacturer/shipping';
assert.equal(StageListRedirect().props.to, '/manufacturer/fulfilment?step=delivery');
at = '/manufacturer/quality';
assert.equal(StageListRedirect().props.to, '/manufacturer/fulfilment?step=quality');

console.log('PASS order page: tabs by permission, opening tab, steps, quantities, capacity, client record, tech pack summary and old addresses');
