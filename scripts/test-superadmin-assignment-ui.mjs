import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';
import * as React from 'react';
import * as Icons from 'lucide-react';
import { renderToStaticMarkup } from 'react-dom/server';
import { localeMocks } from './support/localeMocks.mjs';

// State order in AssignFactory: 0 factory, 1 due, 2 committing, 3 save error, 4 search, 5 ranking, 6 ranking error,
// 7 retry, 8 history, 9 history error, 10 history loading, 11 override reason, 12 compare two, 13 second, 14 second due.
let hook = 0, effects = [], overrides = {}, updates = [], messages = [], calls = [], saveMode = 'ok', resolveSave, rpcError = null, closed = 0, saved = 0, data = {};
const factory = { userId: 'factory', factoryName: 'Factory One', onboardingComplete: true, status: 'active' }, other = { ...factory, userId: 'other', factoryName: 'Factory Two' }, bad = { ...factory, userId: 'bad', factoryName: 'Incompatible factory' };
const order = { id: 'order-0', kind: 'custom_clothing', status: 'submitted', productName: 'Cotton shirt', userName: 'Brand One', manufacturerId: null };
const write = async (...args) => { calls.push(args); if (saveMode === 'throw') throw Error('Database write failed'); if (saveMode === 'wait') await new Promise(done => { resolveSave = done; }); return true; };
const tag = type => ({ children, variant, ...props }) => React.createElement(type, props, children);
const imports = {
  react: { ...React, useEffect: effect => effects.push(effect), useRef: () => ({ current: false }), useState: initial => { const i = hook++; return [i in overrides ? overrides[i] : initial, value => updates.push([i, value])]; } },
  'react-router': { Link: ({ to, children, ...p }) => React.createElement('a', { ...p, href: to }, children) }, 'lucide-react': Icons,
  sonner: { toast: { error: v => messages.push(['error', v]), success: v => messages.push(['success', v]) } },
  '../../lib/supabaseClient': { getSupabase: () => ({ rpc: async (name, args) => { if (name === 'admin_request_factory_comparison') { calls.push([name, args]); return { data: args.p_order, error: null }; } return { data: [], error: rpcError }; } }) },
  '../../lib/superadminDb': { assignMatchedManufacturer: write, invalidateSuperadminReads() {} },
  '../../data/assignmentRecommendation': { recommendManufacturers: () => [{ factory }], checkManufacturerProduction: (_order, m) => ({ eligible: m === factory, failures: m === factory ? [] : ['Unsupported garment'], warnings: [], reasons: [] }) },
  '../../hooks/useSuperadminData': { useSuperadminData: () => ({ orders: [order], manufacturers: [bad, factory], loading: false, error: '', patchOrder: write, refresh: async () => {}, ...data }) },
  '../orders/board/parts': { boardText: key => key }, '../ui/button': { Button: tag('button') }, '../ui/input': { Input: tag('input') }, '../ui/utils': { cn: (...v) => v.filter(Boolean).join(' ') },
  '../ui/dialog': { Dialog: ({ children }) => children, DialogContent: tag('div'), DialogTitle: tag('h2'), DialogDescription: tag('p') },
};
const path = 'src/app/components/superadmin/AssignFactory.tsx', loaded = { exports: {} };
new Function('React', 'require', 'module', 'exports', (await transformWithEsbuild(await readFile(path, 'utf8'), path, { format: 'cjs' })).code)(React, name => {
  if (name.endsWith('.css')) return {}; if (/i18n\/i18n$/.test(name)) return localeMocks['../../i18n/i18n'];
  if (!(name in imports)) throw Error('Unexpected import ' + name); return imports[name];
}, loaded, loaded.exports);

const future = '2099-01-01', match = (item, rank, extra = {}) => ({ id: item.userId, name: item.factoryName, rank, eligible: true, reasons: ['Supports garment'], warnings: ['Confirm scheduling'], failures: [], ...extra });
const ranking = { key: 'order-0:' + future + ':0', windowDays: 60, candidates: [match(factory, 1), match(other, 2), match(bad, undefined, { eligible: false, failures: ['Unsupported garment'] })] };
const open = extra => { overrides = { 0: 'factory', 1: future, 5: ranking, ...extra }; updates = []; calls = []; messages = []; closed = saved = 0; };
const tree = () => { hook = 0; effects = []; return loaded.exports.AssignFactory({ orderId: 'order-0', onClose: () => closed++, onSaved: () => saved++ }); };
const flat = node => !node || typeof node !== 'object' ? [] : [node, ...React.Children.toArray(node.props?.children).flatMap(flat)];
const html = () => renderToStaticMarkup(tree()), find = test => flat(tree()).find(node => test(node.props ?? {}));
const commit = () => find(p => p.className === 'assignment-commit').props.onClick();

open(); let page = html();
for (const text of [/Recommended/, /Confirm scheduling/, /Requirements not met/, /Unsupported garment/, /Cotton shirt/, /Brand One · Unassigned/]) assert.match(page, text);
assert.ok(find(p => p.type === 'radio' && p.value === 'factory').props.checked); assert.ok(!find(p => p.type === 'radio' && p.value === 'bad'), 'an unsuitable factory cannot be picked');
open({ 4: 'no such factory' }); assert.match(html(), /No suitable manufacturers match your search/);
data = { orders: [], loading: true }; open(); assert.match(html(), /role="status"/); assert.doesNotMatch(html(), /assignment-commit/);
data = { orders: [] }; assert.match(html(), /assignUnavailable/, 'an order that moved on is explained'); data = { orders: [], error: 'Database unavailable' }; assert.match(html(), /role="alert"[^>]*>Database unavailable/); data = {};

open(); saveMode = 'wait'; const press = find(p => p.className === 'assignment-commit').props.onClick, first = press(); await press();
assert.equal(calls.length, 1, 'a double click saves once'); assert.deepEqual(calls[0], ['order-0', 'factory', future, null]); assert.equal(saved, 0); assert.equal(messages.length, 0);
resolveSave(); await first; assert.equal(saved, 1); assert.equal(messages[0][0], 'success');
open({ 0: 'other', 11: 'Closer to the brand' }); saveMode = 'ok'; await commit(); assert.deepEqual(calls[0], ['order-0', 'other', future, 'Closer to the brand']);
open(); saveMode = 'throw'; await commit(); assert.ok(updates.some(([i, v]) => i === 3 && v === 'Database write failed')); assert.equal(saved, 0); assert.equal(messages.length, 0);
saveMode = 'ok'; open({ 1: '2000-01-01', 5: { ...ranking, key: 'order-0:2000-01-01:0' } }); await commit(); assert.equal(calls.length, 0, 'past deadlines are refused');
open({ 0: 'bad' }); await commit(); assert.equal(calls.length, 0);
open({ 12: true }); await commit(); assert.equal(calls[0][0], 'admin_request_factory_comparison'); assert.equal(calls[0][1].p_second, 'other'); assert.equal(saved, 1);
open(); find(p => p.className === 'assignment-cancel').props.onClick(); assert.equal(closed, 1); assert.equal(calls.length, 0);

const run = async () => { tree(); effects[0](); await new Promise(resolve => setImmediate(resolve)); };
open({ 5: null }); rpcError = { code: 'PGRST202', message: 'Missing function' }; await run();
const basic = updates.find(([i, v]) => i === 5 && v?.legacy)?.[1]; assert.ok(basic); open({ 5: basic }); assert.match(html(), /Basic matching is available/); await commit(); assert.equal(calls.length, 1);
open({ 5: null }); rpcError = { code: '42501', message: 'Access denied' }; await run(); assert.ok(updates.some(([i, v]) => i === 6 && v === 'Access denied')); assert.ok(!updates.some(([i, v]) => i === 5 && v?.legacy));
console.log('PASS assign a factory: recommendations, unsuitable factories, missing orders, one save per click, override reason, comparison, failed writes stay open, basic matching, denied access.');
