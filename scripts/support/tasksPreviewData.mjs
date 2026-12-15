// Fake people and tasks for the Tasks tests and preview. No imports: the preview page loads this file in the browser.
export const people = [{ id: 'se', name: 'Sam Eboda' }, { id: 'jw', name: 'Jo Wren' }, { id: 'ab', name: 'Aoife Byrne' }, { id: 'mk', name: 'Maya Khan' }].map(person => ({ ...person, email: person.id + '@example.test' }));

/** `day` moves a date by whole days from today, so the sample always has overdue, current and later work. */
export function sampleTasks(today) {
  const day = days => days === null ? null : new Date(Date.parse(today + 'T12:00:00Z') + days * 86400000).toISOString().slice(0, 10), person = id => { const { name } = people.find(item => item.id === id); return { id, name }; };
  const order = label => ({ order: { id: 'o1', label }, manufacturer: null, customer: null }), maker = label => ({ order: null, manufacturer: { id: 'm1', label }, customer: null }), none = { order: null, manufacturer: null, customer: null };
  const task = (number, title, owners, status, priority, due, links = none, extra = {}) => ({ id: 't' + number, number, reference: 'TSK-' + number, title, status, priority, startOn: null, dueOn: day(due), completedAt: status === 'done' ? day(extra.finished ?? -1) + 'T10:00:00Z' : null, updatedAt: today + 'T08:00:00Z', blockedReason: null,
    repeats: Boolean(extra.repeatUnit), repeatUnit: null, repeatEvery: 1, links, waitingOn: [], assignees: owners.map(person), subtasks: { done: 0, total: 0 }, comments: 0, newComments: 0, ...extra });
  return [
    task(118, 'Review hoodie sample QC', ['se', 'ab'], 'in_review', 'urgent', -8, order('ORD-3570F239 · Premium hoodie'), { subtasks: { done: 2, total: 4 }, comments: 3, newComments: 1, waitingOn: ['TSK-101'] }),
    task(112, 'Chase lab dip approval', ['jw'], 'in_progress', 'high', -3, maker('Atlas Garments'), { comments: 1 }),
    task(109, 'Reply to Northline about sizing', ['mk'], 'todo', 'medium', -1),
    task(101, 'Approve fabric swatch', ['ab'], 'in_progress', 'high', 0, order('ORD-11AB20C4 · Boxy tee'), { subtasks: { done: 1, total: 2 } }),
    task(121, 'Weekly factory check-in', ['se'], 'todo', 'medium', 0, none, { repeatUnit: 'week' }),
    task(122, 'Confirm revised shipping quote', ['jw', 'mk', 'ab', 'se'], 'blocked', 'urgent', 2, order('ORD-88C1D402 · Shorts'), { blockedReason: 'Waiting on factory', comments: 4 }),
    task(123, 'Prepare January production calendar', ['ab'], 'todo', 'low', 5),
    task(124, 'A very long title that has to wrap over more than one line without pushing the other columns off the page at all', ['mk'], 'in_review', 'medium', 6, maker('Istanbul Knitwear and Finishing Company Limited'), { subtasks: { done: 5, total: 5 } }),
    task(125, 'Renew care label supplier', [], 'on_hold', 'low', 14), task(126, 'Plan spring sampling', ['se'], 'todo', 'medium', 20),
    task(127, 'Update supplier reference notes', ['mk'], 'todo', 'low', null), task(128, 'Photograph new trims', [], 'todo', 'medium', null), task(129, 'Draft packaging guide', ['jw'], 'in_progress', 'medium', null),
    ...Array.from({ length: 9 }, (_, index) => task(90 - index, 'Finished job ' + (index + 1), [['se', 'jw', 'ab', 'mk'][index % 4]], 'done', 'medium', -index * 2, none, { finished: -index * 2 })),
    task(70, 'Old supplier visit', ['se'], 'cancelled', 'low', -12),
  ];
}
export const countTasks = (rows, today) => {
  const open = rows.filter(row => !['done', 'cancelled'].includes(row.status)), ahead = date => Math.round((Date.parse(date) - Date.parse(today)) / 86400000), done = days => rows.filter(row => row.status === 'done' && -ahead(row.completedAt.slice(0, 10)) < days).length;
  return { overdue: open.filter(row => row.dueOn && row.dueOn < today).length, dueSoon: open.filter(row => row.dueOn && ahead(row.dueOn) >= 0 && ahead(row.dueOn) < 7).length, open: open.length, completed30: done(30), completed7: done(7) };
};
export const sampleWorkspace = (today, rows = sampleTasks(today)) => ({ today, me: 'se', total: rows.length, online: ['se', 'jw', 'ab'], views: [{ id: 'v1', name: 'Urgent this week', filters: { priority: 'urgent', due: 'week' } }], rows, counts: countTasks(rows, today) });
export const sampleDetail = row => ({ ...row, description: 'Compare the new sample with the approved spec and note anything the factory must fix.', revision: 2, archivedAt: null, remindBeforeDays: 1, remindOverdue: true, nextTask: null, blocked: row.waitingOn.length > 0, createdAt: row.updatedAt, createdBy: 'Sam Eboda', reminders: [],
  subtasks: row.subtasks.total ? Array.from({ length: row.subtasks.total }, (_, index) => ({ id: 's' + index, title: ['Confirm measurements', 'Review stitching photos', 'Check print placement', 'Send notes to factory', 'Sign off'][index], done: index < row.subtasks.done, dueOn: index === row.subtasks.done ? row.dueOn : null, assignee: index % 2 ? null : row.assignees[0] ?? null })) : [],
  dependsOn: row.waitingOn.map(reference => ({ id: reference.replace('TSK-', 't'), reference, title: 'Approve fabric swatch', status: 'in_progress' })), blocks: [],
  attachments: row.comments ? [{ id: 'f1', path: row.id + '/qc.pdf', name: 'sample-qc-report.pdf', mimeType: 'application/pdf', size: 204800, uploadedBy: 'Aoife Byrne', createdAt: row.updatedAt, commentId: 'c1' }] : [],
  comments: row.comments ? [{ id: 'c1', author: 'Aoife Byrne', authorId: 'ab', parentId: null, body: '@Sam Eboda the left sleeve is 1.5 cm long. Photos attached.', createdAt: row.updatedAt, reactions: [{ emoji: '👍', names: ['Sam Eboda', 'Jo Wren'], mine: true }, { emoji: '👀', names: ['Maya Khan'], mine: false }] }, { id: 'c2', author: 'Sam Eboda', authorId: 'se', parentId: 'c1', body: 'Thanks, I will ask for a new one.', createdAt: row.updatedAt, reactions: [] }, { id: 'c3', author: 'Jo Wren', authorId: 'jw', parentId: null, body: 'Factory confirmed they received it.', createdAt: row.updatedAt, reactions: [] }].slice(0, row.comments) : [],
  events: [{ id: 3, actor: 'Sam Eboda', action: 'due_changed', detail: { from: null, to: row.dueOn }, createdAt: row.updatedAt }, { id: 2, actor: 'Sam Eboda', action: 'status_changed', detail: { from: 'todo', to: 'in_review' }, createdAt: row.updatedAt }, { id: 1, actor: 'Sam Eboda', action: 'created', detail: {}, createdAt: row.updatedAt }] });
