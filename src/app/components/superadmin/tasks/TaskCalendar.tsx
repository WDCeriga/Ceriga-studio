import { useState } from 'react';
import { ChevronLeft, ChevronRight, GripVertical, Plus, Repeat } from 'lucide-react';
import { weekdayLabel } from '../../../i18n/i18n';
import type { TaskRow } from '../../../lib/adminTasks';
import { byDue, calendarDays, isClosed, isOverdue, shiftCalendar, upcomingRepeats, type CalendarSpan } from '../../../lib/tasksBoard';
import { Popover, PopoverContent, PopoverTrigger } from '../../ui/popover';
import { Avatar, fmtDate, useTaskText } from './parts';
import { AddTask } from './QuickAdd';
import { startDrag, useTaskDrop } from './TaskColumns';
import type { TaskViewProps } from './useTaskWorkspace';

const UNSCHEDULED = 'unscheduled';

export function TaskCalendar({ rows, span, anchor, onAnchor, ...view }: { rows: TaskRow[]; span: CalendarSpan; anchor: string; onAnchor: (date: string) => void } & TaskViewProps) {
  const { workspace, today, onOpen } = view, t = useTaskText(), counts = workspace.data!.counts;
  const [adding, setAdding] = useState<string | null>(null), [all, setAll] = useState(false);
  const drop = useTaskDrop((id, key) => {
    const row = workspace.data?.rows.find(item => item.id === id), dueOn = key === UNSCHEDULED ? '' : key;
    if (row && (row.dueOn ?? '') !== dueOn) void workspace.change([id], { dueOn });
  });
  const days = calendarDays(anchor, span), month = anchor.slice(0, 7), perDay = span === 'week' ? 12 : 2;
  const byDay = new Map<string, TaskRow[]>(), repeats = new Map<string, TaskRow[]>();
  const put = (map: Map<string, TaskRow[]>, day: string, row: TaskRow) => map.set(day, [...map.get(day) ?? [], row]);
  for (const row of [...rows].sort((first, second) => Number(isClosed(first)) - Number(isClosed(second)) || byDue(first, second))) { // open work first, so finished jobs never hide it
    if (row.dueOn) put(byDay, row.dueOn, row);
    for (const day of upcomingRepeats(row, days[0], days.at(-1)!)) put(repeats, day, row);
  }
  const unscheduled = rows.filter(row => !row.dueOn && !isClosed(row)).sort(byDue), listed = all ? unscheduled : unscheduled.slice(0, 8);
  const event = (row: TaskRow) => <button type="button" key={row.id} className="tb-event" draggable onDragStart={item => startDrag(item, row.id)} data-status={row.status} data-late={isOverdue(row, today) ? '' : undefined}
    title={row.title} onClick={() => onOpen(row.id)}><span>{row.title}</span><span className="sr-only">, {t('status_' + row.status)}{isOverdue(row, today) ? ', ' + t('bucket_overdue') : ''}</span></button>;
  const title = span === 'month' ? fmtDate(anchor, { month: 'long', year: 'numeric' }) : `${fmtDate(days[0])} – ${fmtDate(days[6], { day: 'numeric', month: 'short', year: 'numeric' })}`;

  return <div className="tb-calendar-page">
    <section className="tb-calendar" aria-label={title}>
      <header><h2 aria-live="polite">{title}</h2>
        <button type="button" className="tb-button tb-square" aria-label={t('previous')} onClick={() => onAnchor(shiftCalendar(anchor, span, -1))}><ChevronLeft aria-hidden /></button>
        <button type="button" className="tb-button tb-square" aria-label={t('next')} onClick={() => onAnchor(shiftCalendar(anchor, span, 1))}><ChevronRight aria-hidden /></button>
        <button type="button" className="tb-button" onClick={() => onAnchor(today)}>{t('today')}</button>
        <p aria-hidden><i data-late />{t('bucket_overdue')}<i />{t('legendOpen')}<i data-done />{t('status_done')}</p></header>
      <div className="tb-weekdays" aria-hidden>{Array.from({ length: 7 }, (_, index) => <span key={index}>{weekdayLabel(index)}</span>)}</div>
      <div className="tb-days" data-span={span}>{days.map((day, index) => {
        const tasks = byDay.get(day) ?? [], coming = repeats.get(day) ?? [], hidden = tasks.length - perDay;
        return <div key={day} className="tb-day" data-outside={span === 'month' && day.slice(0, 7) !== month ? '' : undefined} data-weekend={index % 7 > 4 ? '' : undefined} data-empty={tasks.length || coming.length || day === today || adding === day ? undefined : ''} data-over={drop.over === day ? '' : undefined} {...drop.zone(day)}>
          <h3 aria-current={day === today ? 'date' : undefined}><span>{Number(day.slice(8))}</span><em>{fmtDate(day, { weekday: 'long', day: 'numeric', month: 'long' })}</em></h3>
          <button type="button" className="tb-icon tb-day-add" aria-label={t('addTaskTo', { group: fmtDate(day) })} onClick={() => setAdding(day)}><Plus aria-hidden /></button>
          {tasks.slice(0, perDay).map(event)}
          {coming.slice(0, Math.max(1, perDay - tasks.length)).map(row => <button type="button" key={'r' + row.id} className="tb-event" data-coming title={t('comesBack', { title: row.title })} onClick={() => onOpen(row.id)}><Repeat aria-hidden /><span>{row.title}</span></button>)}
          {hidden > 0 && <Popover><PopoverTrigger className="tb-day-more">{t('moreOnDay', { count: hidden })}</PopoverTrigger><PopoverContent align="start" className="tb-menu tb-day-list" aria-label={fmtDate(day)}><strong>{fmtDate(day, { weekday: 'long', day: 'numeric', month: 'long' })}</strong>{tasks.map(event)}</PopoverContent></Popover>}
          {drop.over === day && <p className="tb-drop">{t('dropToSchedule')}</p>}
          {adding === day && <AddTask startOpen onClose={() => setAdding(null)} workspace={workspace} today={today} defaults={{ dueOn: day }} />}
        </div>;
      })}</div>
    </section>
    <aside className="tb-unscheduled" data-over={drop.over === UNSCHEDULED ? '' : undefined} {...drop.zone(UNSCHEDULED)}>
      <h2>{t('unscheduled')} <small>{unscheduled.length}</small></h2><p>{t('unscheduledHint')}</p>
      <ul>{listed.map(row => <li key={row.id}><button type="button" draggable onDragStart={item => startDrag(item, row.id)} onClick={() => onOpen(row.id)}><GripVertical aria-hidden /><span>{row.title}</span>{row.assignees[0] && <Avatar person={row.assignees[0]} />}</button></li>)}</ul>
      {unscheduled.length > listed.length && <button type="button" className="tb-add" onClick={() => setAll(true)}>{t('showMore', { count: unscheduled.length - listed.length })}</button>}
      <AddTask workspace={workspace} today={today} defaults={{}} label={t('addUnscheduled')} />
      <h3>{t('bucket_week')}</h3>
      <dl><div><dt>{t('due')}</dt><dd>{counts.dueSoon}</dd></div><div><dt>{t('bucket_overdue')}</dt><dd className={counts.overdue ? 'tb-late' : undefined}>{counts.overdue}</dd></div><div><dt>{t('completed')}</dt><dd>{counts.completed7}</dd></div></dl>
    </aside>
  </div>;
}
