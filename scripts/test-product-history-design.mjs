import { backButtonMock } from './support/backButtonMock.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';
import * as React from 'react';
import * as Icons from 'lucide-react';
import { renderToStaticMarkup } from 'react-dom/server';
import { localeMocks } from './support/localeMocks.mjs';
const calls = [], file = 'src/app/components/manufacturer/FactoryHistoryOrders.tsx', module = { exports: {} };
const imports = {
  react: React, 'lucide-react': Icons,
  'react-router': { Link: ({ to, children, ...props }) => React.createElement('a', { href: to, ...props }, children), useParams: () => ({ code: 'C-TEST' }), useSearchParams: () => [new URLSearchParams('product=P-TEST')] },
  '../../contexts/FactoryAccessContext': { useFactoryAccess: () => ({ ready: true, access: { factoryId: 'factory-test', permissions: ['view_orders'] } }) },
  '../../lib/manufacturerOrderView': { orderGroups: [{ key: 'all', label: 'All orders' }] },
  '../../lib/supabaseClient': { getSupabase: () => { throw Error('No live calls in UI test'); } },
  '../../lib/factoryOrderHistory': { historyDate: value => value ?? '—', runLabels: {}, stageLabels: {}, useFactoryHistory: (name, args, scope) => { calls.push({ name, args, scope }); return { data: name === 'factory_order_mockups' ? [] : { rows: [], total: 0, counts: {}, products: [] }, loading: false, error: '', refresh() {} }; } },
};
new Function('React', 'require', 'module', 'exports', (await transformWithEsbuild(await fs.readFile(file, 'utf8'), file, { format: 'cjs' })).code)(React, name => /ui\/BackButton$/.test(name) ? backButtonMock : name.endsWith('.css') ? {} : /i18n\/i18n$/.test(name) ? localeMocks['../../i18n/i18n'] : imports[name], module, module.exports);
const html = renderToStaticMarkup(React.createElement(module.exports.FactoryCustomerHistory));
assert.match(html, /manufacturer-orders-redesign/); assert.match(html, /data-client-history="true"/);
assert.match(html, /href="\/manufacturer\/orders"/);
assert.ok(calls.some(call => call.name === 'factory_order_history_list' && call.args.p_customer === 'C-TEST' && call.args.p_search === 'P-TEST' && call.scope === 'factory-test'));
const css = await fs.readFile('src/app/components/manufacturer/manufacturer-orders-redesign.css', 'utf8');
assert.match(css, /data-client-history=true/); assert.match(css, /@container\(max-width:760px\)/);
console.log('PASS product-history destination uses current manufacturer design, retains anonymous customer/product filters, scoped reads and current Orders return route.');
