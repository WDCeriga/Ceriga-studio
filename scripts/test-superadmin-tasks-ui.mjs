// Renders the real Tasks pages in every view, state and language.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { people, sampleTasks, sampleWorkspace } from './support/tasksPreviewData.mjs';
import { fixtures } from './support/tasksPreview.mjs';

const server = await createServer({ cacheDir: 'node_modules/.vite-tasks-tests', logLevel: 'error', server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true }, appType: 'custom', plugins: [fixtures({ data: true })] });
try {
  const load = path => server.ssrLoadModule(path), { createElement } = await import('react'), { renderToStaticMarkup } = await import('react-dom/server');
  const { MemoryRouter } = await load('/__router.ts');
  const { SuperAdminTasks, SuperAdminTaskDetail, SuperAdminTaskEditor } = await load('/src/app/pages/superadmin/SuperAdminTasks.tsx');
  const { displayLanguage, prepareLanguage } = await load('/src/app/i18n/i18n.ts');
  globalThis.document ??= { documentElement: {} }; globalThis.window ??= { dispatchEvent() {}, addEventListener() {}, removeEventListener() {} };
  const today = new Date().toISOString().slice(0, 10), count = (html, text) => html.split(text).length - 1;
  const show = (Page, path) => renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [path] }, createElement(Page)));
  const tasks = (query = '', state = { data: sampleWorkspace(today) }) => { globalThis.__tasks = { members: people, ...state }; return show(SuperAdminTasks, '/superadmin/tasks' + query); };

  let html = tasks();
  for (const text of ['<b>3</b> overdue', '<b>5</b> due this week', '<b>13</b> open', '<b>9</b> done · 30 days', '3 online', 'Quick add', 'Saved views', 'My overdue', 'Urgent this week', 'Waiting on TSK-101', 'Waiting on factory', 'Completed this week']) assert.ok(html.includes(text), 'table shows ' + text);
  assert.equal(count(html, 'class="tb-row"'), 11, 'later and finished work starts folded'); assert.match(html, /href="\/superadmin\/tasks\/new"/); assert.match(html, /href="\/superadmin\/orders\/o1"/); assert.doesNotMatch(html, /Old supplier visit/); assert.match(html, /aria-label="Group"/);
  html = tasks('?due=overdue&mine=1'); assert.equal(count(html, 'class="tb-row"'), 1); assert.match(html, /aria-pressed="true">My overdue/);
  assert.match(tasks('?q=zzz'), /No matching tasks/); assert.match(tasks('?status=cancelled'), /Old supplier visit/);
  assert.match(tasks('?view=nonsense&group=nonsense&status=nonsense'), /class="tb-table"/, 'a broken link still shows the table');
  html = tasks('?view=board'); for (const name of ['To do', 'In progress', 'In review', 'On hold', 'Blocked', 'Done']) assert.ok(html.includes(`<h2>${name}</h2>`), name); assert.match(html, /\+ 4 more done/); assert.equal(count(html, 'draggable="true"'), 18);
  assert.match(tasks('?view=board&columns=owner'), /<h2>Aoife Byrne<\/h2>/);
  // The sample task comes back in a week; in the last days of some months that is past the last week the month shows.
  const lastDay = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0)), gridEnd = lastDay.getTime() + (7 - lastDay.getUTCDay()) % 7 * 864e5, comesBack = Date.parse(today) + 7 * 864e5 <= gridEnd;
  html = tasks('?view=calendar'); assert.match(html, /aria-current="date"/); assert.match(html, /Unscheduled <small>3</); assert.equal(/data-coming/.test(html), comesBack); assert.match(tasks('?view=calendar&span=week'), /data-span="week"/);
  html = tasks('?view=workload'); assert.match(html, /Sam Eboda, Overdue: 1/); assert.match(html, /Unassigned/); assert.doesNotMatch(html, /Hide done/);
  html = tasks('', { data: sampleWorkspace(today, []) }); assert.match(html, /No tasks yet/); assert.match(html, /<b>0<\/b> open/);
  html = tasks('', { data: null }); assert.match(html, /Loading tasks/); assert.doesNotMatch(html, /0 overdue/);
  html = tasks('', { data: null, error: 'Only super admins can use tasks.' }); assert.match(html, /role="alert"/); assert.match(html, /Try again/); assert.doesNotMatch(html, /tb-table/);
  html = tasks('', { data: sampleWorkspace(today), error: 'Offline' }); assert.match(html, /may be out of date/); assert.match(html, /tb-table/, 'a failed refresh keeps the last list');
  assert.match(tasks('', { data: { ...sampleWorkspace(today), total: 1200 } }), /of 1200 tasks/);

  assert.match(show(SuperAdminTaskDetail, '/superadmin/tasks/t1?uploadFailed=a.pdf'), /these files did not upload: a\.pdf/);
  html = show(SuperAdminTaskEditor, '/superadmin/tasks/new?repeat=week'); for (const text of ['New task', 'Create task', 'Blocked', 'Add super admin member', 'Select prerequisite tasks', 'When overdue', 'up to 10 MB each']) assert.ok(html.includes(text), 'form shows ' + text); assert.match(html, /value="week" selected/);

  for (const language of ['es', 'fr', 'pt', 'tr', 'zh-CN']) {
    await prepareLanguage(language); await displayLanguage(language);
    for (const view of ['', '?view=board', '?view=calendar', '?view=workload']) { const page = tasks(view); assert.doesNotMatch(page, /adminTasks\.|\{\{|due this week|Hide done|Add task|Saved views|>Unassigned</, language + view); }
  }
  const routes = await readFile('src/app/routes.tsx', 'utf8'); for (const path of ['/superadmin/tasks', '/superadmin/tasks/new', '/superadmin/tasks/:taskId', '/superadmin/tasks/:taskId/edit']) assert.ok(routes.includes(`path: "${path}"`));
  assert.match(await readFile('src/app/components/superadmin/SuperAdminLayout.tsx', 'utf8'), /superadmin\/tasks/); assert.equal(sampleTasks(today).length, 23);
  console.log('PASS superadmin tasks UI: table, board, calendar, workload, filters, loading, empty, error, form, routes and five translations.');
} finally { await server.close(); }
