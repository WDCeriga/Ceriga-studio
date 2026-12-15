import { TASK_PRIORITIES, TASK_STATUSES, type TaskChanges, type TaskPerson, type TaskPriority, type TaskRow, type TaskStatus } from './adminTasks';

/** Rules behind the Tasks page: filters, groups, quick add, calendar and workload. No network and no wording here. */
export type TaskView = 'table' | 'board' | 'calendar' | 'workload';
export type GroupBy = 'deadline' | 'status' | 'priority' | 'owner';
export type DueFilter = '' | 'overdue' | 'today' | 'week' | 'later' | 'none';
export type TaskFilters = { search: string; owner: string; status: '' | TaskStatus; priority: '' | TaskPriority; due: DueFilter; mine: boolean; hideDone: boolean };
export type TaskGroup = { key: string; rows: TaskRow[]; /** What a task needs to belong here. Missing when nothing can be moved or added here. */ set?: TaskChanges };
export const VIEWS: TaskView[] = ['table', 'board', 'calendar', 'workload'];
export const GROUPS: GroupBy[] = ['deadline', 'status', 'priority', 'owner'];
export const DUE_FILTERS: Exclude<DueFilter, ''>[] = ['overdue', 'today', 'week', 'later', 'none'];

export const isClosed = (row: Pick<TaskRow, 'status'>) => row.status === 'done' || row.status === 'cancelled';
export const addDays = (date: string, days: number) => new Date(Date.parse(date + 'T12:00:00Z') + days * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to + 'T12:00:00Z') - Date.parse(from + 'T12:00:00Z')) / 86_400_000);

/** Where an open task stands against today. "This week" is the next 7 days, today included in the counts. */
export function dueBucket(row: Pick<TaskRow, 'dueOn'>, today: string): Exclude<DueFilter, ''> {
  if (!row.dueOn) return 'none';
  const days = daysBetween(today, row.dueOn);
  return days < 0 ? 'overdue' : days === 0 ? 'today' : days < 7 ? 'week' : 'later';
}
export const isOverdue = (row: Pick<TaskRow, 'dueOn' | 'status'>, today: string) => !isClosed(row) && Boolean(row.dueOn && row.dueOn < today);
const finishedThisWeek = (row: TaskRow, today: string) => row.status === 'done' && Boolean(row.completedAt) && daysBetween(row.completedAt!.slice(0, 10), today) < 7;

const searchText = (row: TaskRow) => [row.reference, row.title, row.links.order?.label, row.links.manufacturer?.label, row.links.customer?.label, row.blockedReason, ...row.assignees.map(person => person.name)].filter(Boolean).join(' ').toLocaleLowerCase();

export function filterTasks(rows: TaskRow[], filters: TaskFilters, me: string, today: string) {
  const words = filters.search.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter(row => {
    if (filters.mine && !row.assignees.some(person => person.id === me)) return false;
    if (filters.owner && (filters.owner === 'none' ? row.assignees.length > 0 : !row.assignees.some(person => person.id === filters.owner))) return false;
    if (filters.status && row.status !== filters.status) return false;
    if (filters.priority && row.priority !== filters.priority) return false;
    if (filters.due) {
      if (isClosed(row)) return false;
      const bucket = dueBucket(row, today);
      if (bucket !== filters.due && !(filters.due === 'week' && bucket === 'today')) return false;
    }
    const text = words.length ? searchText(row) : '';
    return words.every(word => text.includes(word));
  });
}

/** Cancelled work only shows when it is asked for; finished work follows the "Hide done" switch. */
export function visibleTasks(rows: TaskRow[], filters: TaskFilters) {
  return filters.status ? rows : rows.filter(row => row.status !== 'cancelled' && !(filters.hideDone && row.status === 'done'));
}

const priorityRank = (row: TaskRow) => -TASK_PRIORITIES.indexOf(row.priority);
export const byDue = (first: TaskRow, second: TaskRow) => (first.dueOn ?? '9999').localeCompare(second.dueOn ?? '9999') || priorityRank(first) - priorityRank(second) || first.number - second.number;

const newestFirst = (rows: TaskRow[]) => [...rows].sort((first, second) => (second.completedAt ?? second.updatedAt).localeCompare(first.completedAt ?? first.updatedAt));

export function groupTasks(rows: TaskRow[], by: GroupBy, filters: TaskFilters, today: string, members: TaskPerson[]): TaskGroup[] {
  const sorted = [...rows].sort(byDue);
  if (by === 'deadline') {
    const open = sorted.filter(row => !isClosed(row)), inBucket = (bucket: string) => open.filter(row => dueBucket(row, today) === bucket);
    const closed = newestFirst(rows.filter(isClosed));
    const recent = closed.filter(row => finishedThisWeek(row, today));
    return ([
      { key: 'overdue', rows: inBucket('overdue') },
      { key: 'today', rows: inBucket('today'), set: { dueOn: today } },
      { key: 'week', rows: inBucket('week'), set: { dueOn: addDays(today, 6) } },
      { key: 'later', rows: inBucket('later'), set: { dueOn: addDays(today, 7) } },
      { key: 'none', rows: inBucket('none'), set: { dueOn: '' } },
      // The last week of finished work stays one click away even while older work is hidden.
      { key: 'doneWeek', rows: recent },
      { key: 'doneEarlier', rows: filters.hideDone && !filters.status ? [] : closed.filter(row => !recent.includes(row) && (row.status === 'done' || filters.status === 'cancelled')) },
    ] as TaskGroup[]);
  }
  const visible = visibleTasks(sorted, filters);
  if (by === 'status') return boardStatuses(visible, filters.hideDone).map(status => ({ key: status, rows: status === 'done' || status === 'cancelled' ? newestFirst(visible.filter(row => row.status === status)) : visible.filter(row => row.status === status), set: { status } }));
  if (by === 'priority') return [...TASK_PRIORITIES].reverse().map(priority => ({ key: priority, rows: visible.filter(row => row.priority === priority), set: { priority } }));
  const people = new Map(members.map(person => [person.id, person]));
  for (const row of visible) for (const person of row.assignees) if (!people.has(person.id)) people.set(person.id, person);
  // A shared task is listed once, under its first owner.
  return [...[...people.values()].map(person => ({ key: person.id, rows: visible.filter(row => row.assignees[0]?.id === person.id), ...(members.some(member => member.id === person.id) && { set: { assignees: [person.id] } }) })),
    { key: 'none', rows: visible.filter(row => !row.assignees.length), set: { assignees: [] as string[] } }];
}

/** On hold and Cancelled only take up a column while something is in them. */
export function boardStatuses(rows: TaskRow[], hideDone: boolean): TaskStatus[] {
  return TASK_STATUSES.filter(status => (status !== 'done' || !hideDone || rows.some(row => row.status === 'done')) && (!['on_hold', 'cancelled'].includes(status) || rows.some(row => row.status === status)));
}

/* ── Quick add: "Chase Atlas quote @Sam fri !high" ── */
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const plain = (text: string) => text.toLocaleLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[.,]$/, '');

/** `words` adds the person's own language: words for today and tomorrow, and weekday names from Sunday. */
export function parseQuickAdd(text: string, members: TaskPerson[], today: string, words: { today?: string; tomorrow?: string; weekdays?: string[]; priorities?: Partial<Record<TaskPriority, string>> } = {}) {
  let tokens = text.trim().split(/\s+/).filter(Boolean), priority: TaskPriority | null = null, dueOn: string | null = null;
  const owners: TaskPerson[] = [];
  const isPriority = (token: string) => TASK_PRIORITIES.find(level => plain(token) === level || (words.priorities?.[level] && plain(token) === plain(words.priorities[level]!)));
  const weekday = (token: string) => {
    const value = plain(token); if (value.length < 2) return -1;
    const local = words.weekdays?.findIndex(name => plain(name) === value || (value.length >= 3 && plain(name).startsWith(value))) ?? -1;
    return local >= 0 ? local : value.length >= 3 ? WEEKDAYS.findIndex(name => name.startsWith(value)) : -1;
  };
  const dateOf = (token: string): string | null => {
    const value = plain(token);
    if (value === 'today' || (words.today && value === plain(words.today))) return today;
    if (value === 'tomorrow' || (words.tomorrow && value === plain(words.tomorrow))) return addDays(today, 1);
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value ? value : null;
    const day = weekday(token);
    return day < 0 ? null : addDays(today, ((day - new Date(today + 'T12:00:00Z').getUTCDay() + 6) % 7) + 1); // always the next one, never today
  };
  tokens = tokens.filter(token => {
    if (token.length > 1 && token.startsWith('!')) { const found = isPriority(token.slice(1)); if (found) { priority = found; return false; } }
    if (token.length > 1 && token.startsWith('@')) {
      const name = plain(token.slice(1)), matches = members.filter(member => plain(member.name).replace(/\s/g, '').startsWith(name) || plain(member.name).split(/\s+/).some(part => part === name));
      if (matches.length === 1) { if (!owners.includes(matches[0])) owners.push(matches[0]); return false; }
    }
    return true;
  });
  // A date only counts at the end, so "Call Sun Textiles" keeps its name.
  if (tokens.length > 1) { dueOn = dateOf(tokens[tokens.length - 1]); if (dueOn) tokens = tokens.slice(0, -1); }
  return { title: tokens.join(' ').slice(0, 200), owners, dueOn: dueOn as string | null, priority: priority as TaskPriority | null };
}

/* ── Calendar ── */
export type CalendarSpan = 'month' | 'week';
export function calendarDays(anchor: string, span: CalendarSpan): string[] {
  const start = span === 'week' ? anchor : anchor.slice(0, 8) + '01';
  const first = addDays(start, -((new Date(start + 'T12:00:00Z').getUTCDay() + 6) % 7));
  if (span === 'week') return Array.from({ length: 7 }, (_, index) => addDays(first, index));
  const last = new Date(Date.UTC(Number(start.slice(0, 4)), Number(start.slice(5, 7)), 0)).toISOString().slice(0, 10);
  return Array.from({ length: Math.ceil((daysBetween(first, last) + 1) / 7) * 7 }, (_, index) => addDays(first, index));
}
export function shiftCalendar(anchor: string, span: CalendarSpan, step: number) {
  if (span === 'week') return addDays(anchor, step * 7);
  return new Date(Date.UTC(Number(anchor.slice(0, 4)), Number(anchor.slice(5, 7)) - 1 + step, 1)).toISOString().slice(0, 10);
}
const addMonths = (date: string, months: number) => {
  const year = Number(date.slice(0, 4)), month = Number(date.slice(5, 7)) - 1 + months, last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(Number(date.slice(8)), last))).toISOString().slice(0, 10);
};
/** Dates an open repeating task will come back on, shown before they exist. The database moves each date on from the one before it. */
export function upcomingRepeats(row: TaskRow, from: string, to: string): string[] {
  if (!row.repeatUnit || !row.dueOn || isClosed(row)) return [];
  const dates: string[] = []; let date = row.dueOn;
  for (let count = 0; count < 400; count++) {
    date = row.repeatUnit === 'month' ? addMonths(date, row.repeatEvery) : addDays(date, row.repeatEvery * (row.repeatUnit === 'week' ? 7 : 1));
    if (date > to) break;
    if (date >= from) dates.push(date);
  }
  return dates;
}

/* ── Workload ── */
export type Workload = { person: TaskPerson | null; open: TaskRow[]; overdue: number; week: number; doneWeek: number };
export function workload(rows: TaskRow[], members: TaskPerson[], today: string): Workload[] {
  const people = new Map(members.map(person => [person.id, person]));
  for (const row of rows) for (const person of row.assignees) if (!people.has(person.id)) people.set(person.id, person);
  const summary = (person: TaskPerson | null): Workload => {
    const own = rows.filter(row => person ? row.assignees.some(assignee => assignee.id === person.id) : !row.assignees.length), open = own.filter(row => !isClosed(row));
    return { person, open, overdue: open.filter(row => isOverdue(row, today)).length, week: open.filter(row => ['today', 'week'].includes(dueBucket(row, today))).length, doneWeek: own.filter(row => finishedThisWeek(row, today)).length };
  };
  const unassigned = summary(null);
  return [...[...people.values()].map(summary).sort((first, second) => second.open.length - first.open.length), ...(unassigned.open.length ? [unassigned] : [])];
}

/* ── Updates ── */
/** People named as "@Full Name" in an update. Longer names win, so "@Sam Eboda" is never read as "@Sam". */
export function mentionParts(body: string, members: TaskPerson[]): { text: string; person?: TaskPerson }[] {
  const names = [...members].sort((first, second) => second.name.length - first.name.length), parts: { text: string; person?: TaskPerson }[] = [];
  let rest = body, before = '';
  while (rest) {
    const at = rest.indexOf('@');
    if (at < 0) { before += rest; break; }
    const person = names.find(member => rest.startsWith(member.name, at + 1) && !/[\p{L}\p{N}]/u.test(rest.charAt(at + 1 + member.name.length)));
    before += rest.slice(0, at);
    if (!person) { before += '@'; rest = rest.slice(at + 1); continue; }
    if (before) parts.push({ text: before });
    parts.push({ text: '@' + person.name, person }); before = ''; rest = rest.slice(at + 1 + person.name.length);
  }
  if (before) parts.push({ text: before });
  return parts;
}
