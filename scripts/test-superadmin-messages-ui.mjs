import { chatToolsMocks } from './support/chatToolsMocks.mjs';
import { localeMocks } from './support/localeMocks.mjs';
import assert from 'node:assert/strict'; import { readFile } from 'node:fs/promises'; import { transformWithEsbuild } from 'vite'; import * as React from 'react'; import * as Icons from 'lucide-react'; import { renderToStaticMarkup } from 'react-dom/server';

// Superadmin Messages (Figma Messages · Inbox / Order context / New message) plus the manufacturer inbox tools.
const now = Date.now(), iso = minutes => new Date(now - minutes * 60000).toISOString();
const threads = [
  { id: 'one', name: 'Northline Studio', type: 'manufacturer', channel: 'ceriga', subtitle: 'Manufacturer', lastMessage: 'Can we adjust the sleeve length?', lastAt: '', lastMessageAt: iso(12), unread: 2, topic: 'Sample feedback', linkedOrderId: '1042aaaa-0000-4000-8000-000000000000', assignedTo: 'admin', email: 'maya@northline.example' },
  { id: 'two', name: 'Atlas Apparel', type: 'manufacturer', channel: 'ceriga', subtitle: 'Manufacturer', lastMessage: 'We can offer a similar shade.', lastAt: '', lastMessageAt: iso(45), unread: 0, topic: null, linkedOrderId: null, assignedTo: null },
  { id: 'ali', name: 'Field Supply', type: 'alibaba', channel: 'alibaba', subtitle: 'Alibaba', lastMessage: 'Thanks, the cartons arrived.', lastAt: '', lastMessageAt: iso(60 * 30), unread: 0 },
];
const messages = [
  { id: 'm1', from: 'contact', text: 'Can we adjust the sleeve length on the sample?', at: '', createdAt: '2026-12-05T13:06:00Z', senderUserId: 'factory', attachments: [{ kind: 'file', name: 'Updated measurements.pdf', url: 'https://files.example/m.pdf', size: 2048 }] },
  { id: 'm2', from: 'ceriga', text: 'Thanks, Maya. I’ll check the measurements.', at: '', createdAt: '2026-12-05T13:14:00Z', senderUserId: 'admin', orderId: '1042aaaa-0000-4000-8000-000000000000', editedAt: '2026-12-05T13:20:00Z' },
];
const details = { thread_id: 'one', channel: 'ceriga', topic: 'Sample feedback', contact: { name: 'Maya Chen', company: 'Northline Studio', email: 'maya@northline.example', phone: null }, linked_order: { id: '1042aaaa-0000-4000-8000-000000000000', title: 'Hoodie sample', status: 'In quality review', phase: 'production' }, assignee: { user_id: 'admin', name: 'Aoife Byrne' }, assigned_at: iso(5), attachments: [{ kind: 'file', name: 'Updated measurements.pdf', url: 'https://files.example/m.pdf', size: 2048, created_at: iso(30) }] };
const assignees = [{ user_id: 'admin', name: 'Aoife Byrne', kind: 'owner', is_you: true }, { user_id: 'w1', name: 'Jamie Walsh', kind: 'member', is_you: false }];

let calls = [], mode = 'ok', resolveSend, updates = [];
const db = {
  listAdminChatThreads: async () => { if (mode === 'readfail') throw Error('Inbox unavailable'); return threads; },
  listAdminChatMessages: async () => { if (mode === 'readfail') throw Error('Conversation unavailable'); return messages; },
  markAdminThreadRead: async () => {},
  sendAdminChatMessage: async p => { calls.push(p); if (mode === 'wait') await new Promise(r => { resolveSend = r; }); if (mode === 'error') throw Error('Send failed'); return { id: 'saved', from: 'ceriga', text: p.body, at: '', createdAt: new Date().toISOString(), senderUserId: 'admin' }; },
  adminChatDetails: async () => details, adminChatAssignees: async () => assignees,
  updateAdminChatThread: async (id, action, value) => { updates.push([id, action, value]); if (mode === 'updatefail') throw Error('Choose an active Ceriga team member'); return { ...details, topic: action === 'topic' ? value : details.topic }; },
};
const base = {
  ...localeMocks, 'lucide-react': Icons,
  'react-router': { Link: ({ to, children, ...p }) => React.createElement('a', { ...p, href: to }, children) },
  '../../components/chat/ChatTools': { ...chatToolsMocks, ChatOrderPicker: ({ open }) => open ? React.createElement('div', { role: 'dialog' }, 'Attach an order') : null },
  '../../contexts/AuthContext': { useAuth: () => ({ user: { id: 'admin' } }) },
  '../../components/MessageImagePreview': { MessageImagePreview: ({ name, children }) => React.createElement('button', { type: 'button' }, children || name) },
  '../../components/ConfirmDialog': { ConfirmDialog: ({ open, title }) => open ? React.createElement('div', { role: 'alertdialog' }, title) : null },
  '../../lib/adminChatDb': db,
  '../../lib/alibabaChat': { getAlibabaConnectionStatus: async () => ({ configured: false }), syncAlibabaInbox: async () => ({ conversations: 0 }) },
  '../../lib/sharedMessages': { subscribeChatUpdates: () => () => {}, messageContacts: async () => [], startSharedChat: async () => 'one' },
};
const load = async react => {
  const m = { exports: {} }, path = 'src/app/pages/superadmin/SuperAdminMessages.tsx', imports = { ...base, react };
  const runtime = await import('react/jsx-runtime');
  new Function('React', 'require', 'module', 'exports', (await transformWithEsbuild(await readFile(path, 'utf8'), path, { format: 'cjs', target: 'es2022' })).code)(React, n => n === 'react/jsx-runtime' ? runtime : n.endsWith('.css') ? {} : (n in imports ? imports[n] : (() => { throw Error('Unexpected import ' + n); })()), m, m.exports);
  return m.exports;
};

/* ---- 1. Rendered states (real React state with index overrides) ---- */
let index = 0, overrides = {};
const view = await load({ ...React, useEffect: () => {}, useCallback: f => f, useRef: v => ({ current: v }), useState: init => { const i = index++; return React.useState(i in overrides ? overrides[i] : init); } });
const render = () => renderToStaticMarkup(React.createElement(() => { index = 0; return React.createElement(view.SuperAdminMessages); }));
let html;
overrides = { 0: threads, 1: false, 19: false }; html = render();
assert.match(html, /Communications \/ Messages/); assert.match(html, /Keep manufacturer conversations in one inbox/); assert.match(html, /\+ New message/); assert.match(html, /Sync Alibaba/);
assert.match(html, /Search people, messages or order ID/); assert.match(html, /Unread · 1/); assert.match(html, /Assigned to me/); assert.match(html, /All contacts/);
assert.match(html, /Sample feedback · ORD-1042AAAA/, 'topic and linked order under the name'); assert.match(html, /12 min/); assert.match(html, /45 min/); assert.match(html, /Yesterday|Dec/);
assert.match(html, /aria-label="2 unread messages"/); assert.equal((html.match(/class="am-dot"/g) || []).length, 1);
assert.match(html, /Choose a conversation/);

overrides = { 0: threads, 1: false, 3: 'one', 7: messages, 19: false }; html = render();
assert.match(html, /<h2>Northline Studio<\/h2>/); assert.match(html, /Manufacturer · Sample feedback/); assert.match(html, /Mark unread/); assert.match(html, />Details</);
assert.match(html, /Northline Studio<\/span><span aria-hidden="true"> · <\/span>/, 'contact author line'); assert.match(html, /You · Ceriga/); assert.match(html, /aria-label="Sent"/);
assert.match(html, /Updated measurements\.pdf<small>2 KB/); assert.match(html, /ORD-1042aaaa/); assert.match(html, /Edited|edited/i); assert.match(html, /Message actions/);
assert.match(html, /Reply to Northline Studio…/); assert.match(html, /Add to message/); assert.match(html, /Up to 10 MB per file/); assert.match(html, /Shift \+ Enter/);
assert.match(html, /<button type="submit"[^>]*disabled=""[^>]*>Send</, 'empty draft cannot be sent');
overrides = { ...overrides, 10: 'Hello' }; html = render(); assert.doesNotMatch(html, /<button type="submit"[^>]*disabled=""[^>]*>Send</);
overrides = { ...overrides, 22: true }; html = render(); assert.match(html, /New messages/);

// Details panel (Figma "Order context").
overrides = { 0: threads, 1: false, 3: 'one', 7: messages, 17: details, 19: true, 20: assignees }; html = render();
assert.match(html, /am-with-details/); assert.match(html, /Conversation details/); assert.match(html, /Maya Chen/); assert.match(html, /mailto:maya@northline\.example/);
assert.match(html, /ORD-1042AAAA · Hoodie sample/); assert.match(html, /In quality review/); assert.match(html, /href="\/superadmin\/orders\/1042aaaa-0000-4000-8000-000000000000"[^>]*>Open order →/);
assert.match(html, /Aoife Byrne \(you\)/); assert.match(html, /Jamie Walsh/); assert.match(html, /Remove link/); assert.match(html, /Attachments/); assert.doesNotMatch(html, /Assign to me/, 'already assigned to me');
overrides = { ...overrides, 17: { ...details, linked_order: null, assignee: null, topic: null, attachments: [] } }; html = render();
assert.match(html, /No order linked/); assert.match(html, /Link order/); assert.match(html, /Unassigned/); assert.match(html, /Assign to me/); assert.match(html, /No subject/); assert.match(html, /No files shared yet/);
overrides = { ...overrides, 17: null, 18: 'Super admin access required' }; html = render(); assert.match(html, /role="alert"[^>]*>Super admin access required/);
overrides = { ...overrides, 17: null, 18: '' }; html = render(); assert.match(html, /Loading details/);

// Alibaba thread: text only, no order/subject tools.
overrides = { 0: threads, 1: false, 3: 'ali', 7: [], 17: { ...details, channel: 'alibaba', contact: { name: 'Field Supply' }, linked_order: null }, 19: true, 20: assignees }; html = render();
assert.match(html, /Alibaba replies support text only/); assert.doesNotMatch(html, /Add to message/); assert.doesNotMatch(html, /Linked order/); assert.match(html, /Assignment/);

// New message (Figma "New message").
overrides = { 0: threads, 1: false, 16: true, 19: false, 27: [{ id: 'f1', name: 'Northline Studio', role: 'manufacturer' }, { id: 'f2', name: 'Atlas Apparel', role: 'manufacturer' }] }; html = render();
assert.match(html, /<h2>New message<\/h2>/); assert.match(html, /Recipient/); assert.match(html, /Search manufacturers/); assert.match(html, /Linked record · Optional/); assert.match(html, /Choose a recipient first/);
assert.match(html, /Add a subject/); assert.match(html, /Write your message…/); assert.match(html, /\+ Attach file/); assert.match(html, /Only the selected recipient will receive this message/);
assert.match(html, /<button type="submit"[^>]*disabled=""[^>]*>Send message/); assert.match(html, /Atlas Apparel/);
overrides = { ...overrides, 30: { id: 'f1', name: 'Northline Studio', role: 'manufacturer' }, 33: 'Hi team' }; html = render();
assert.match(html, /Search by order ID/); assert.doesNotMatch(html, /<button type="submit"[^>]*disabled=""[^>]*>Send message/);
overrides = { ...overrides, 27: [], 28: 'Manufacturers could not be loaded.', 30: null }; html = render(); assert.match(html, /role="alert"[^>]*>Manufacturers could not be loaded/);

// Loading, error, empty and filtered states.
overrides = {}; html = render(); assert.match(html, /Loading conversations/);
overrides = { 1: false, 2: 'Inbox unavailable' }; html = render(); assert.match(html, /role="alert"[^>]*><span>Inbox unavailable/); assert.match(html, /Try again/); assert.match(html, /No conversations yet/);
overrides = { 0: threads, 1: false, 4: 'nobody' }; html = render(); assert.match(html, /No conversations match these filters/); assert.match(html, /Clear filters/);
overrides = { 0: threads, 1: false, 4: 'ord-1042' }; html = render(); assert.match(html, /Open conversation with Northline Studio/); assert.doesNotMatch(html, /Open conversation with Atlas Apparel/, 'order ID search');
overrides = { 0: threads, 1: false, 5: 'mine' }; html = render(); assert.match(html, /Open conversation with Northline Studio/); assert.doesNotMatch(html, /Atlas Apparel/);
overrides = { 0: threads, 1: false, 6: 'alibaba' }; html = render(); assert.match(html, /Field Supply/); assert.doesNotMatch(html, /Northline Studio/);
overrides = { 0: [], 1: false, 6: 'alibaba', 15: { configured: false } }; html = render(); assert.match(html, /Alibaba is not connected/);
assert.equal(view.listTime(iso(0.2)), 'Now'); assert.equal(view.orderCode('abcdef12-0000'), 'ORD-ABCDEF12'); assert.equal(view.fileSize(3 * 1024 * 1024), '3.0 MB');

/* ---- 2. Interactions (plain state store; the component is called as a function) ---- */
let states = {}, hook = 0, refs = [], ref = 0, effects = [];
const live = await load({ ...React, useCallback: f => f, useState: init => { const i = hook++; if (!(i in states)) states[i] = typeof init === 'function' ? init() : init; return [states[i], v => { states[i] = typeof v === 'function' ? v(states[i]) : v; }]; }, useRef: init => { const i = ref++; return refs[i] || (refs[i] = { current: init }); }, useEffect: f => effects.push(f) });
const tree = () => { hook = 0; ref = 0; effects = []; return live.SuperAdminMessages(); };
const flat = n => !n || typeof n !== 'object' ? [] : [n, ...React.Children.toArray(n.props?.children).flatMap(flat)];
const find = label => flat(tree()).find(n => n.props?.['aria-label'] === label), byText = text => flat(tree()).find(n => typeof n.props?.children === 'string' && n.props.children === text);
const flush = () => new Promise(r => setImmediate(r));
states = { 0: threads, 1: false, 3: 'one', 7: messages, 10: 'Unsent draft', 19: false };
// Per-thread drafts survive switching conversations.
find('Open conversation with Atlas Apparel').props.onClick(); assert.equal(states[3], 'two'); assert.equal(states[10], ''); assert.equal(states[21], true);
find('Reply').props.onChange({ target: { value: 'Second draft' } });
find('Open conversation with Northline Studio').props.onClick(); assert.equal(states[10], 'Unsent draft');
// Duplicate-send guard; the draft is cleared only after the saved response.
states[7] = messages; mode = 'wait'; calls = [];
const form = flat(tree()).find(n => n.type === 'form'); form.props.onSubmit({ preventDefault() {} }); form.props.onSubmit({ preventDefault() {} });
assert.equal(calls.length, 1); assert.equal(states[10], 'Unsent draft'); resolveSend(); await flush(); assert.equal(states[10], ''); assert.equal(states[7].at(-1).id, 'saved');
// Failed sends keep the draft and show the error.
states[10] = 'Retry draft'; mode = 'error'; flat(tree()).find(n => n.type === 'form').props.onSubmit({ preventDefault() {} }); await flush();
assert.equal(states[10], 'Retry draft'); assert.equal(states[9], 'Send failed');
// Mark unread persists, closes the conversation and keeps the draft for later.
mode = 'ok'; updates = []; await byText('Mark unread').props.onClick(); await flush();
assert.deepEqual(updates[0].slice(0, 2), ['one', 'mark_unread']); assert.equal(states[3], ''); assert.equal(states[0].find(t => t.id === 'one').unread >= 1, true);
find('Open conversation with Northline Studio').props.onClick(); assert.equal(states[10], 'Retry draft');
// Inbox and read failures are explicit, never an empty inbox.
mode = 'readfail'; tree(); const stop = effects[0](); await flush(); assert.equal(states[2], 'Inbox unavailable'); assert.equal(states[0].length, 3); stop?.();
tree(); const cleanup = effects[2](); await flush(); assert.equal(states[9], 'Conversation unavailable'); cleanup();
// A dirty new message asks before it is discarded.
mode = 'ok'; states[16] = true; tree(); refs[7].current = true; // composerDirty (useRef order: sendLock, drafts, pendingRef, activeRef, bottom, nearBottom, lastSeen, composerDirty)
find('Open conversation with Atlas Apparel').props.onClick(); assert.equal(states[26], 'two'); assert.equal(states[16], true);

// Page wiring.
const page = await readFile('src/app/pages/superadmin/SuperAdminMessages.tsx', 'utf8');
assert.doesNotMatch(page, /useSuperadminData/, 'recipients come from chat_contacts, not the full admin dataset');
console.log('PASS superadmin Messages: inbox filters and order-ID search, thread meta, conversation tools, details panel (contact, subject, linked order, assignee, files), new message, Alibaba, loading/error/empty states, drafts, send guard, mark unread and discard confirmation');
