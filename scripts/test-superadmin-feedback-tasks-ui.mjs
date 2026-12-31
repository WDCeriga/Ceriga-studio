import { localeMocks } from './support/localeMocks.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';
import * as React from 'react';
import * as Icons from 'lucide-react';

const i18n = original => specifier => { if (/\/i18n\/i18n$/.test(specifier)) { let actual; try { actual = original(specifier); } catch {} if (!actual) return localeMocks['../../i18n/i18n']; for (const [key, value] of Object.entries(localeMocks['../../i18n/i18n'])) if (!(key in actual)) actual[key] = value; return actual; } return original(specifier); };
const jsx = (type, props, key) => React.createElement(type, key === undefined ? props : { ...props, key });
const runtime = { jsx, jsxs: jsx, Fragment: React.Fragment };
const stub = new Proxy({}, { get: (_, key) => key === '__esModule' ? false : () => null });
const load = async (file, resolve) => { const mod = { exports: {} }; new Function('React', 'require', 'module', 'exports', (await transformWithEsbuild(await readFile(file, 'utf8'), file.split('/').pop(), { format: 'cjs' })).code)(React, i18n(n => n.endsWith('.css') ? {} : /i18n\/i18n$/.test(n) ? undefined : resolve(n) ?? stub), mod, mod.exports); return mod.exports; };
const flat = n => !n || typeof n !== 'object' ? [] : [n, ...React.Children.toArray(n.props?.children).flatMap(flat)];
const text = n => typeof n === 'string' ? n : !n || !n.props ? '' : React.Children.toArray(n.props.children).map(text).join('');
const link = { Link: ({ to, children, ...p }) => React.createElement('a', { ...p, href: to }, children) };

// Pure mapping: title, priority, due date and checklist per feedback kind.
const t = localeMocks['../../i18n/i18n'].translateInterface;
const lib = await load('src/app/lib/feedbackTasks.ts', n => ({ '../../i18n/i18n': localeMocks['../../i18n/i18n'], './supabaseClient': {} })[n]);
assert.equal(lib.summarizeFeedback('  Checkout button\n does nothing on mobile.  Also the icon is missing.'), 'Checkout button does nothing on mobile');
const long = lib.summarizeFeedback('When I open the orders page on my phone and scroll down the list starts jumping around and the filter chips overlap the header badly');
assert.ok(long.length <= 89 && long.endsWith('…') && long.includes(' ') && !long.slice(0, -1).endsWith(' '), long);
const today = new Date(2026, 11, 31);
const bug = lib.buildFeedbackTaskFields({ id: 'f1', email: 'a@b.c', kind: 'bug', message: 'Checkout button does nothing. Happens on mobile.', page: '/checkout', context: { viewport: '390x844', language: 'en', host: 'app.ceriga.co' }, screenshot_path: 'u/1.png', created_at: '2026-12-30T10:00:00Z' }, { today, assigneeId: 'admin' });
assert.equal(bug.title, 'Bug: Checkout button does nothing');
assert.equal(bug.priority, 'high'); assert.equal(bug.startOn, '2026-12-31'); assert.equal(bug.dueOn, '2027-01-03');
assert.deepEqual(bug.assignees, ['admin']); assert.deepEqual(bug.subtasks, ['Reproduce the issue', 'Find and fix the cause', 'Verify the fix', 'Update the reporter']);
assert.match(bug.description, /Checkout button does nothing/); assert.match(bug.description, /a@b\.c/); assert.match(bug.description, /app\.ceriga\.co\/checkout/); assert.match(bug.description, /f1/);
const idea = lib.buildFeedbackTaskFields({ id: 'f2', email: null, kind: 'idea', message: 'Add dark mode', page: null, context: {}, screenshot_path: null, created_at: '2026-12-30T10:00:00Z' }, { today });
assert.equal(idea.title, 'Idea: Add dark mode'); assert.equal(idea.priority, 'medium'); assert.equal(idea.dueOn, '2027-01-14'); assert.deepEqual(idea.assignees, []); assert.equal(idea.subtasks.length, 3);
const other = lib.buildFeedbackTaskFields({ id: 'f3', email: null, kind: 'other', message: '', page: null, context: null, screenshot_path: null, created_at: '2026-12-30T10:00:00Z' }, { today });
assert.equal(other.title, 'Other: Other'); assert.equal(other.priority, 'low'); assert.equal(other.dueOn, '2027-01-07');
console.log('PASS feedback task mapping: title, priority, due dates, checklist, description.');

// Page: button, link, toast and row update.
const calls = { create: [], attach: [], toast: [] };
const row = (id, extra = {}) => ({ id, email: 'a@b.c', kind: 'bug', message: 'Checkout button does nothing', page: '/checkout', context: {}, screenshot_path: null, status: 'new', created_at: '2026-12-30T10:00:00Z', task_id: null, ...extra });
const updates = []; let hook = 0; let overrides = {};
const state = initial => { const i = hook++; return [i in overrides ? overrides[i] : typeof initial === 'function' ? initial() : initial, v => { if (typeof v === 'function') updates.push([i, v]); }]; };
const page = await load('src/app/pages/superadmin/SuperAdminFeedback.tsx', n => ({
  'react/jsx-runtime': runtime, react: { ...React, useState: state, useEffect: () => {}, useCallback: f => f, useMemo: f => f() },
  'react-router': link, 'lucide-react': Icons, sonner: { toast: { success: m => calls.toast.push(['success', m]), error: m => calls.toast.push(['error', m]), message: m => calls.toast.push(['message', m]) } },
  '../../lib/supabaseClient': { getSupabase: () => ({}) },
  '../../lib/adminTasks': { loadTaskMembers: async () => [] },
  './SuperAdminNotificationsPage': { relativeTime: () => 'now' },
  '../../lib/feedbackTasks': {
    createFeedbackTask: async (r, o) => { calls.create.push([r.id, o]); return { id: 'task-1', reference: 'TSK-9', reused: r.id === 'f-reused' }; },
    attachFeedbackScreenshot: async (taskId, path) => { calls.attach.push([taskId, path]); return true; },
  },
})[n]);
const render = (rows, extra = {}) => { hook = 0; overrides = { 0: rows, 1: {}, 2: 'all', 3: 'open', 4: '', 5: null, 6: null, 7: 'admin', ...extra }; return page.SuperAdminFeedback(); };
const settle = () => new Promise(r => setTimeout(r, 0));

let tree = render([row('f-new', { screenshot_path: 'u/1.png' }), row('f-linked', { task_id: 'task-9', status: 'seen' }), row('f-reused'), row('f-fail')]);
const buttons = flat(tree).filter(n => n.type === 'button' && text(n) === 'Create task');
assert.equal(buttons.length, 3, 'one Create task button per unlinked feedback');
const linked = flat(tree).find(n => n.type === 'a' && n.props.href === '/superadmin/tasks/task-9');
assert.equal(text(linked), 'View task');

// Create → linked row updates, screenshot moves to the task, success toast.
updates.length = 0; await buttons[0].props.onClick(); await settle(); await settle();
assert.deepEqual(calls.create.at(-1), ['f-new', { assigneeId: 'admin' }]);
assert.deepEqual(calls.attach.at(-1), ['task-1', 'u/1.png']);
assert.deepEqual(calls.toast.at(-1), ['success', 'Task TSK-9 created']);
const mapRows = updates.filter(([i]) => i === 0).at(-1)[1];
const next = mapRows([row('f-new', { screenshot_path: 'u/1.png' })]);
assert.equal(next[0].task_id, 'task-1'); assert.equal(next[0].status, 'seen');

// Reused: no screenshot copy, "already exists" toast.
calls.attach.length = 0; calls.toast.length = 0;
tree = render([row('f-reused', { screenshot_path: 'u/2.png' }), row('f-fail')]);
const actionButtons = flat(tree).filter(n => n.type === 'button' && text(n) === 'Create task');
await actionButtons[0].props.onClick(); await settle(); await settle();
assert.equal(calls.attach.length, 0, 'existing task keeps its first screenshot');
assert.deepEqual(calls.toast.at(-1), ['success', 'Task TSK-9 already exists']);

// Failure: error toast, no crash.
calls.toast.length = 0;
const failing = await load('src/app/pages/superadmin/SuperAdminFeedback.tsx', n => ({ 'react/jsx-runtime': runtime, react: { ...React, useState: state, useEffect: () => {}, useCallback: f => f, useMemo: f => f() }, 'react-router': link, 'lucide-react': Icons, sonner: { toast: { success: m => calls.toast.push(['success', m]), error: m => calls.toast.push(['error', m]), message: m => calls.toast.push(['message', m]) } }, '../../lib/supabaseClient': { getSupabase: () => ({}) }, '../../lib/adminTasks': { loadTaskMembers: async () => [] }, './SuperAdminNotificationsPage': { relativeTime: () => 'now' }, '../../lib/feedbackTasks': { createFeedbackTask: async () => { throw new Error('Task access denied'); }, attachFeedbackScreenshot: async () => true } })[n]);
hook = 0; overrides = { 0: [row('f-fail')], 1: {}, 2: 'all', 3: 'open', 4: '', 5: null, 6: null, 7: null };
const failTree = failing.SuperAdminFeedback();
await flat(failTree).find(n => n.type === 'button' && text(n) === 'Create task').props.onClick(); await settle(); await settle();
assert.deepEqual(calls.toast.at(-1), ['error', "Couldn't create the task. Try again."]);
assert.equal(text(flat(render([row('f-x')])).find(n => n.type === 'button' && text(n) === 'Create task')), 'Create task');
console.log('PASS feedback page: Create task button, View task link, screenshot copy, toasts and failure handling.');
