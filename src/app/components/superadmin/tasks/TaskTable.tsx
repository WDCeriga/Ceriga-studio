import { useState } from 'react';
import { ChevronDown, ChevronRight, MessageSquare, Repeat } from 'lucide-react';
import { TASK_STATUSES, type TaskRow } from '../../../lib/adminTasks';
import { isOverdue, type GroupBy, type TaskGroup } from '../../../lib/tasksBoard';
import { Avatars, dueLabel, DueMenu, LinkChips, OwnersMenu, PriorityMenu, PriorityPill, StatusMenu, StatusPill, useTaskText } from './parts';
import { AddTask } from './QuickAdd';
import { TaskMenu } from './TaskMenu';
import type { TaskViewProps } from './useTaskWorkspace';

const START_CLOSED = ['later', 'doneWeek', 'doneEarlier', 'done', 'cancelled'], STEP = 50;

export function groupLabel(by: GroupBy, group: TaskGroup, t: (key: string) => string, members: { id: string; name: string }[]) {
  if (by === 'deadline') return t('bucket_' + group.key);
  if (by === 'owner') return group.key === 'none' ? t('unassigned') : members.find(member => member.id === group.key)?.name ?? group.rows[0]?.assignees.find(person => person.id === group.key)?.name ?? '';
  return t(by + '_' + group.key);
}

export function WaitChips({ row }: { row: TaskRow }) {
  const t = useTaskText();
  return <>{row.waitingOn.length > 0 && row.status !== 'done' && <span className="tb-wait">{t('waitingOnShort', { refs: row.waitingOn.join(', ') })}</span>}{row.blockedReason && <span className="tb-wait">{row.blockedReason}</span>}</>;
}

export function TaskTable({ groups, by, ...view }: { groups: TaskGroup[]; by: GroupBy } & TaskViewProps) {
  const { workspace, today, openId, onOpen, selected, onSelect } = view, t = useTaskText();
  const [toggled, setToggled] = useState<Record<string, boolean>>({}), [limits, setLimits] = useState<Record<string, number>>({});
  const shown = groups.filter(group => group.rows.length), onlyOne = shown.length === 1;
  const rows = shown.flatMap(group => group.rows), all = rows.length > 0 && rows.every(row => selected.has(row.id));
  const line = (row: TaskRow) => {
    const late = isOverdue(row, today), change = (next: Parameters<typeof workspace.change>[1]) => void workspace.change([row.id], next);
    return <tr key={row.id} className="tb-row" data-picked={selected.has(row.id) ? '' : undefined} data-open={openId === row.id ? '' : undefined} onClick={event => { if (!(event.target as HTMLElement).closest('a, button, input, label, [role="menu"], [role="dialog"]')) onOpen(row.id); }}>
      <td className="tb-task"><input type="checkbox" aria-label={t('selectTask', { title: row.title })} checked={selected.has(row.id)} onChange={event => onSelect([row.id], event.target.checked)} />
        <span><button type="button" className="tb-title" data-done={row.status === 'done' ? '' : undefined} title={row.title} onClick={() => onOpen(row.id)}>{row.title}</button>
          <WaitChips row={row} />{row.repeats && <Repeat className="tb-repeat" role="img" aria-label={t('repeat')} />}</span></td>
      <td className="tb-owner"><OwnersMenu value={row.assignees} members={workspace.members} onPick={assignees => change({ assignees })} label={t('changeOwner', { title: row.title })}>{row.assignees.length ? <Avatars people={row.assignees} /> : <span className="tb-muted">—</span>}</OwnersMenu></td>
      <td><StatusMenu value={row.status} onPick={status => change({ status })} label={t('changeStatus', { title: row.title })}><StatusPill status={row.status} /></StatusMenu></td>
      <td><PriorityMenu value={row.priority} onPick={priority => change({ priority })} label={t('changePriority', { title: row.title })}><PriorityPill priority={row.priority} /></PriorityMenu></td>
      <td><DueMenu value={row.dueOn} today={today} onPick={dueOn => change({ dueOn })} label={t('changeDue', { title: row.title })}><span className={late ? 'tb-late' : row.dueOn === today ? 'tb-strong' : row.dueOn ? undefined : 'tb-muted'}>{row.dueOn ? dueLabel(row.dueOn, today) : '—'}</span></DueMenu></td>
      <td className="tb-hide-narrow">{row.links.order || row.links.manufacturer || row.links.customer ? <LinkChips links={row.links} first /> : <span className="tb-muted">—</span>}</td>
      <td className="tb-hide-narrow">{row.subtasks.total ? <span className="tb-progress" title={t('checklistProgress', { done: row.subtasks.done, count: row.subtasks.total })}><i><b style={{ width: `${row.subtasks.done / row.subtasks.total * 100}%` }} /></i>{row.subtasks.done}/{row.subtasks.total}</span> : <span className="tb-muted">—</span>}</td>
      <td className="tb-comments"><button type="button" data-new={row.newComments ? '' : undefined} aria-label={row.newComments ? t('newUpdates', { count: row.newComments }) : t('updatesCount', { count: row.comments })} onClick={() => onOpen(row.id)}><MessageSquare aria-hidden />{row.comments}</button></td>
      <td className="tb-end"><TaskMenu row={row} workspace={workspace} onOpen={onOpen} /></td>
    </tr>;
  };
  return <div className="tb-table-wrap"><table className="tb-table">
    <thead><tr><th scope="col" className="tb-task"><input type="checkbox" aria-label={t('selectAll')} checked={all} ref={box => { if (box) box.indeterminate = !all && rows.some(row => selected.has(row.id)); }} onChange={event => onSelect(rows.map(row => row.id), event.target.checked)} /><span>{t('task')}</span></th>
      <th scope="col">{t('owner')}</th><th scope="col">{t('status')}</th><th scope="col">{t('priority')}</th><th scope="col">{t('due')}</th><th scope="col" className="tb-hide-narrow">{t('linkedTo')}</th><th scope="col" className="tb-hide-narrow">{t('subtasks')}</th><th scope="col"><span className="sr-only">{t('updates')}</span></th><th scope="col"><span className="sr-only">{t('actions')}</span></th></tr></thead>
    {shown.map(group => {
      const open = toggled[group.key] ?? (onlyOne || !START_CLOSED.includes(group.key)), limit = limits[group.key] ?? STEP;
      return <tbody key={group.key} data-group={by === 'owner' ? 'owner' : group.key} data-closed={open ? undefined : ''}>
        <tr className="tb-group"><th scope="rowgroup" colSpan={9}><span><button type="button" aria-expanded={open} onClick={() => setToggled(current => ({ ...current, [group.key]: !open }))}>{open ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />}<strong>{groupLabel(by, group, t, workspace.members)}</strong></button>
          <small>{t('taskCount', { count: group.rows.length })}</small>
          {!open && <span className="tb-mix" aria-hidden>{TASK_STATUSES.map(status => { const count = group.rows.filter(row => row.status === status).length; return count ? <i key={status} data-status={status} style={{ flexGrow: count }} /> : null; })}</span>}</span></th></tr>
        {open && group.rows.slice(0, limit).map(line)}
        {open && group.rows.length > limit && <tr className="tb-add-row"><td colSpan={9}><button type="button" className="tb-add" onClick={() => setLimits(current => ({ ...current, [group.key]: limit + STEP }))}>{t('showMore', { count: group.rows.length - limit })}</button></td></tr>}
        {open && group.set && group.key !== 'done' && group.key !== 'cancelled' && <tr className="tb-add-row"><td colSpan={9}><AddTask workspace={workspace} today={today} defaults={group.set} /></td></tr>}
      </tbody>;
    })}
  </table></div>;
}
