// Rules behind the Tasks page: filters, groups, quick add, calendar, repeats, workload and mentions.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';
import { people, sampleTasks } from './support/tasksPreviewData.mjs';

const load = async (path, imports = {}) => { const module = { exports: {} }; new Function('module', 'exports', 'require', (await transformWithEsbuild(await readFile(path, 'utf8'), path, { format: 'cjs' })).code)(module, module.exports, name => imports[name]); return module.exports; };
const calls = [], lib = await load('src/app/lib/adminTasks.ts', { './supabaseClient': { getSupabase: () => ({ rpc: async (name, args) => { calls.push([name, args]); return name === 'admin_task_view_save' ? { data: null, error: { message: 'You can keep up to 20 saved views' } } : { data: 1, error: null }; } }) } });
const board = await load('src/app/lib/tasksBoard.ts', { './adminTasks': lib });
const today = '2026-12-15', rows = sampleTasks(today), any = { search: '', owner: '', status: '', priority: '', due: '', mine: false, hideDone: true };
const find = (filters, me = 'se') => board.filterTasks(rows, { ...any, ...filters }, me, today).map(row => row.number);

// Database calls, and a refusal reaches the page as an error
await lib.updateTasks(['a', 'b'], { dueOn: '' }); assert.deepEqual(calls.at(-1), ['admin_task_update', { p_tasks: ['a', 'b'], p_changes: { dueOn: '' } }]);
await lib.taskAction('a', 'seen', {}); assert.deepEqual(calls.at(-1), ['admin_task_action', { p_task: 'a', p_action: 'seen', p_payload: {} }]);
await assert.rejects(lib.saveTaskView('x', {}), /20 saved views/);
assert.equal(lib.attachmentProblem({ size: 11 * 1024 * 1024, type: 'application/pdf' }), 'tooLarge'); assert.equal(lib.attachmentProblem({ size: 10, type: 'application/x-msdownload' }), 'badType'); assert.equal(lib.attachmentProblem({ size: 10, type: 'image/png' }), null);

// Filters
assert.deepEqual(find({ due: 'overdue' }), [118, 112, 109], 'cancelled and finished work is never overdue');
assert.deepEqual(find({ due: 'overdue', mine: true }), [118]);
assert.deepEqual(find({ due: 'week' }), [101, 121, 122, 123, 124], 'the week includes today');
assert.deepEqual(find({ search: 'ord-3570 sam' }), [118]); assert.deepEqual(find({ search: 'tsk-12 atlas' }), []); assert.deepEqual(find({ owner: 'none' }), [125, 128]); assert.deepEqual(find({ status: 'blocked', priority: 'urgent' }), [122]);

// Groups
const groups = (by, filters = {}, list = rows) => Object.fromEntries(board.groupTasks(list, by, { ...any, ...filters }, today, people).map(group => [group.key, group]));
let all = groups('deadline');
assert.deepEqual(['overdue', 'today', 'week', 'later', 'none', 'doneWeek', 'doneEarlier'].map(key => all[key].rows.length), [3, 2, 3, 2, 3, 4, 0]);
assert.equal(groups('deadline', { hideDone: false }).doneEarlier.rows.length, 5); assert.equal(all.overdue.set, undefined, 'nothing can be added to Overdue');
assert.deepEqual([all.today.set, all.week.set, all.later.set, all.none.set], [{ dueOn: today }, { dueOn: '2026-12-21' }, { dueOn: '2026-12-22' }, { dueOn: '' }]);
for (const key of ['today', 'week', 'later']) assert.equal(board.dueBucket(all[key].set, today), key, 'moving to ' + key + ' lands there');
all = groups('status', { hideDone: false });
assert.deepEqual(Object.keys(all), ['todo', 'in_progress', 'in_review', 'on_hold', 'blocked', 'done']); assert.deepEqual(all.done.rows.slice(0, 2).map(row => row.number), [90, 89], 'newest finished first');
assert.deepEqual(Object.keys(groups('status', { hideDone: false }, [])), ['todo', 'in_progress', 'in_review', 'blocked', 'done']); assert.ok(!('done' in groups('status')));
all = groups('owner'); assert.deepEqual(all.none.rows.map(row => row.number), [125, 128]); assert.equal(Object.values(all).flatMap(group => group.rows).filter(row => row.number === 122).length, 1, 'a shared task is listed once');

// Quick add
const add = (text, words) => { const { title, owners, dueOn, priority } = board.parseQuickAdd(text, people, today, words); return [title, owners.map(person => person.id), dueOn, priority]; };
assert.deepEqual(add('Chase Atlas quote @Sam fri !high'), ['Chase Atlas quote', ['se'], '2026-12-18', 'high']);
assert.deepEqual(add('Call Sun Textiles'), ['Call Sun Textiles', [], null, null], 'a day only counts at the end'); assert.deepEqual(add('Sunday'), ['Sunday', [], null, null]);
assert.deepEqual(add('Plan tue'), ['Plan', [], '2026-12-22', null], 'a weekday is always the next one'); assert.deepEqual(add('Plan 2026-02-30'), ['Plan 2026-02-30', [], null, null]); assert.deepEqual(add('Plan 2027-02-28')[2], '2027-02-28');
assert.deepEqual(add('Mail a@b.com @nobody !later'), ['Mail a@b.com @nobody !later', [], null, null], 'unknown marks stay in the title');
assert.deepEqual(add('Llamar mañana !alta', { tomorrow: 'Mañana', priorities: { high: 'Alta' } }), ['Llamar', [], '2026-12-16', 'high']); assert.equal(add('Llamar vie', { weekdays: ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'] })[2], '2026-12-18');

// Calendar and repeats
let days = board.calendarDays('2026-12-15', 'month'); assert.deepEqual([days[0], days.at(-1), days.length], ['2026-11-30', '2027-01-03', 35]);
days = board.calendarDays('2027-02-10', 'month'); assert.equal(days.length, 28); assert.deepEqual(board.calendarDays('2026-12-20', 'week')[0], '2026-12-14');
assert.equal(board.shiftCalendar('2026-12-31', 'month', 1), '2027-01-01'); assert.equal(board.shiftCalendar('2026-01-31', 'month', -1), '2025-12-01');
assert.deepEqual(board.upcomingRepeats({ repeatUnit: 'month', repeatEvery: 1, dueOn: '2027-01-31', status: 'todo' }, '2027-02-01', '2027-03-31'), ['2027-02-28', '2027-03-28'], 'same steps as the database');
assert.deepEqual(board.upcomingRepeats({ repeatUnit: 'week', repeatEvery: 2, dueOn: today, status: 'done' }, today, '2027-03-31'), []);

// Workload and mentions
const load1 = board.workload(rows, people, today); assert.deepEqual([load1[0].open.length, load1.at(-1).person, load1.at(-1).open.length], [4, null, 2]); assert.equal(load1.find(item => item.person?.id === 'se').overdue, 1);
assert.deepEqual(board.mentionParts('Hi @Sam Eboda, mail x@y and @Sam Ebodas', people).map(part => part.person?.id ?? part.text), ['Hi ', 'se', ', mail x@y and @Sam Ebodas']);
console.log('PASS tasks board: database calls, filters, groups, quick add, calendar, repeats, workload and mentions.');
