import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';
import * as React from 'react';
import * as Icons from 'lucide-react';
import { renderToStaticMarkup } from 'react-dom/server';
import { localeMocks } from './support/localeMocks.mjs';

// State order in DeliveryPartners: 0 carriers, 1 loading, 2 saving, 3 error, 4 reload, 5 draft, 6 removing.
const carriers = [{ id: 'one', name: 'DHL', modes: 'Air', notes: 'Route notes' }];
let hook = 0, effects = [], overrides = {}, updates = [], calls = [], messages = [], mode = 'ok', resolveWrite, tab = 'carriers', tabs = [];
const plain = type => ({ children }) => React.createElement(type, null, children);
const imports = {
  react: { ...React, useEffect: effect => effects.push(effect), useRef: () => ({ current: false }), useState: initial => { const i = hook++; return [i in overrides ? overrides[i] : i === 0 ? carriers : i === 1 ? false : initial, value => updates.push([i, value])]; } },
  'lucide-react': Icons, sonner: { toast: { success: v => messages.push(v) } },
  '../../lib/superadminDb': { getPlatformSetting: async () => { if (mode === 'unreadable') throw Error('Settings unavailable'); return carriers; }, setPlatformSetting: async (key, value) => { calls.push([key, value]); if (mode === 'throw') throw Error('Write failed'); if (mode === 'wait') await new Promise(done => { resolveWrite = done; }); } },
  '../ConfirmDialog': { ConfirmDialog: p => p.open ? React.createElement('div', { 'data-confirm': true }, p.title) : null }, '../freight/ForwarderDirectory': { ForwarderDirectory: () => React.createElement('section', { 'data-forwarders': true }) },
  '../orders/board/parts': { boardText: key => key }, '../ui/sheet': { Sheet: plain('div'), SheetContent: plain('div'), SheetTitle: plain('h2'), SheetDescription: plain('p') },
};
const path = 'src/app/components/superadmin/DeliveryPartners.tsx', loaded = { exports: {} };
new Function('React', 'require', 'module', 'exports', (await transformWithEsbuild(await readFile(path, 'utf8'), path, { format: 'cjs' })).code)(React, name => {
  if (name.endsWith('.css')) return {}; if (/i18n\/i18n$/.test(name)) return localeMocks['../../i18n/i18n'];
  if (!(name in imports)) throw Error('Unexpected import ' + name); return imports[name];
}, loaded, loaded.exports);
const tree = () => { hook = 0; effects = []; return loaded.exports.DeliveryPartners({ tab, onTab: value => tabs.push(value), onClose() {} }); };
const flat = node => !node || typeof node !== 'object' ? [] : [node, ...React.Children.toArray(node.props?.children).flatMap(flat)];
const text = node => typeof node === 'string' ? node : !node || typeof node !== 'object' ? '' : React.Children.toArray(node.props?.children).map(text).join('');
const html = () => renderToStaticMarkup(tree()), button = label => flat(tree()).find(node => node.type === 'button' && text(node).includes(label)), flush = () => new Promise(resolve => setImmediate(resolve));
const set = (next, how = 'ok') => { overrides = next; updates = []; calls = []; messages = []; mode = how; };
const submit = () => flat(tree()).find(node => node.type === 'form').props.onSubmit;

let page = html(); for (const word of [/Saved carriers/, /DHL/, /Route notes/, /Freight forwarders/]) assert.match(page, word); assert.doesNotMatch(page, /data-forwarders/);
button('Freight forwarders').props.onClick(); assert.deepEqual(tabs, ['forwarders']); tab = 'forwarders'; assert.match(html(), /data-forwarders/); tab = 'carriers';
set({ 0: [] }); assert.match(html(), /No carriers saved yet/); button('Add carrier').props.onClick(); assert.equal(updates.at(-1)[0], 5); assert.equal(updates.at(-1)[1].name, '');
set({ 5: { id: 'new', name: '', modes: '', notes: '' } }); assert.match(html(), /<button type="submit"[^>]*disabled=""/); set({ 5: carriers[0] }); assert.match(html(), /Edit carrier/);
const draft = { id: 'new', name: ' UPS ', modes: 'Road', notes: '' }, event = { preventDefault() {} };
set({ 5: draft }, 'wait'); const save = submit(); save(event); save(event); await flush(); assert.equal(calls.length, 1, 'a double submit writes once'); assert.equal(messages.length, 0);
resolveWrite(); await flush(); assert.deepEqual(calls[0], ['shipping_carriers', [...carriers, { ...draft, name: 'UPS' }]]); assert.ok(updates.some(([i, v]) => i === 5 && v === null)); assert.deepEqual(messages, ['Carrier saved.']);
set({ 5: draft }, 'throw'); submit()(event); await flush(); assert.ok(updates.some(([i, v]) => i === 3 && v === 'Write failed')); assert.ok(!updates.some(([i, v]) => i === 5 && v === null), 'a failed save keeps the form'); assert.equal(messages.length, 0);
set({ 5: { ...draft, name: 'dhl' } }); submit()(event); await flush(); assert.ok(updates.some(([i, v]) => i === 3 && /already exists/.test(v))); assert.equal(calls.length, 0);
set({ 6: carriers[0] }); flat(tree()).find(node => node.props?.className === 'shipping-confirmation').props.onConfirm(); await flush(); assert.deepEqual(calls, [['shipping_carriers', []]]);
set({}, 'unreadable'); tree(); effects[0](); await flush(); assert.ok(updates.some(([i, v]) => i === 3 && v === 'Settings unavailable')); set({ 3: 'Settings unavailable' }); assert.match(html(), /role="alert"/);
console.log('PASS carriers and forwarders: list, empty, add, edit, remove, one write per submit, failed writes, duplicate names, load error, tabs.');
