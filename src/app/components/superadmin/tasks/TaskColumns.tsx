import { useState, type DragEvent } from 'react';
import { Clock, ListChecks, MessageSquare, MoreHorizontal, Plus, Repeat } from 'lucide-react';
import type { TaskRow } from '../../../lib/adminTasks';
import { isOverdue, type GroupBy, type TaskGroup } from '../../../lib/tasksBoard';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../ui/dropdown-menu';
import { Avatars, dueLabel, LinkChips, PriorityPill, useTaskText } from './parts';
import { AddTask } from './QuickAdd';
import { TaskMenu } from './TaskMenu';
import { groupLabel, WaitChips } from './TaskTable';
import type { TaskViewProps } from './useTaskWorkspace';

const DRAG = 'application/x-ceriga-task';
export const startDrag = (event: DragEvent, id: string) => { event.dataTransfer.setData(DRAG, id); event.dataTransfer.effectAllowed = 'move'; };
/** Makes an element accept a dragged task. `over` is true while one hovers above it. */
export function useTaskDrop(onDrop: (id: string, key: string) => void) {
  const [over, setOver] = useState<string | null>(null);
  return { over, zone: (key: string) => ({
    onDragOver: (event: DragEvent) => { if (event.dataTransfer.types.includes(DRAG)) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; if (over !== key) setOver(key); } },
    onDragLeave: (event: DragEvent) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(current => current === key ? null : current); },
    onDrop: (event: DragEvent) => { const id = event.dataTransfer.getData(DRAG); if (id) { event.preventDefault(); setOver(null); onDrop(id, key); } },
  }) };
}

export function TaskColumns({ groups, by, ...view }: { groups: TaskGroup[]; by: Exclude<GroupBy, 'deadline'> } & TaskViewProps) {
  const { workspace, today, openId, onOpen, selected, onSelect } = view, t = useTaskText();
  const [limits, setLimits] = useState<Record<string, number>>({}), [adding, setAdding] = useState<Record<string, number>>({}), [dragged, setDragged] = useState<string | null>(null);
  const drop = useTaskDrop((id, key) => {
    setDragged(null);
    const target = groups.find(group => group.key === key), row = workspace.data?.rows.find(item => item.id === id);
    if (!target?.set || !row || target.rows.some(item => item.id === id)) return;
    // Moving between owners swaps the first owner and leaves anyone sharing the task in place.
    void workspace.change([id], by === 'owner' ? { assignees: key === 'none' ? [] : [...new Set([key, ...row.assignees.slice(1).map(person => person.id)])] } : target.set);
  });
  const card = (row: TaskRow) => {
    const late = isOverdue(row, today);
    return <li key={row.id}><article className="tb-card" draggable data-dragged={dragged === row.id ? '' : undefined} data-done={row.status === 'done' ? '' : undefined} data-picked={selected.has(row.id) ? '' : undefined} data-open={openId === row.id ? '' : undefined}
      onDragStart={event => { startDrag(event, row.id); setDragged(row.id); }} onDragEnd={() => setDragged(null)} onClick={event => { if (!(event.target as HTMLElement).closest('a, button, input, [role="menu"]')) onOpen(row.id); }}>
      <header><LinkChips links={row.links} first /><PriorityPill priority={row.priority} /><TaskMenu row={row} workspace={workspace} onOpen={onOpen} /></header>
      <button type="button" className="tb-title" onClick={() => onOpen(row.id)}>{row.title}</button>
      {(row.blockedReason || row.waitingOn.length > 0) && <p><WaitChips row={row} /></p>}
      <footer>{row.assignees.length > 0 && <Avatars people={row.assignees} />}<span>
        {row.subtasks.total > 0 && <em title={t('checklistProgress', { done: row.subtasks.done, count: row.subtasks.total })}><ListChecks aria-hidden />{row.subtasks.done}/{row.subtasks.total}</em>}
        {row.comments > 0 && <em className={row.newComments ? 'tb-late' : undefined} title={row.newComments ? t('newUpdates', { count: row.newComments }) : t('updatesCount', { count: row.comments })}><MessageSquare aria-hidden />{row.comments}</em>}
        {row.repeats && <em title={t('repeat')}><Repeat aria-hidden /></em>}
        {row.dueOn && <em className={late ? 'tb-late' : row.dueOn === today ? 'tb-strong' : undefined}><Clock aria-hidden />{dueLabel(row.dueOn, today)}</em>}</span></footer>
    </article></li>;
  };
  return <div className="tb-columns">{groups.map(group => {
    const done = group.key === 'done' || group.key === 'cancelled', limit = limits[group.key] ?? (done ? 5 : 30), label = groupLabel(by, group, t, workspace.members), ids = group.rows.map(row => row.id);
    return <section key={group.key} className="tb-column" data-group={by === 'owner' ? 'owner' : group.key} aria-label={label} data-over={drop.over === group.key ? '' : undefined} {...(group.set && drop.zone(group.key))}>
      <header><i aria-hidden /><h2>{label}</h2><small>{group.rows.length}</small>
        {group.set && !done && <button type="button" className="tb-icon" aria-label={t('addTaskTo', { group: label })} onClick={() => setAdding(current => ({ ...current, [group.key]: (current[group.key] ?? 0) + 1 }))}><Plus aria-hidden /></button>}
        <DropdownMenu><DropdownMenuTrigger className="tb-icon" aria-label={t('moreFor', { title: label })}><MoreHorizontal aria-hidden /></DropdownMenuTrigger><DropdownMenuContent align="end" className="tb-menu">
          <DropdownMenuItem disabled={!ids.length} onSelect={() => onSelect(ids, true)}>{t('selectColumn')}</DropdownMenuItem>
          <DropdownMenuItem disabled={!ids.some(id => selected.has(id))} onSelect={() => onSelect(ids, false)}>{t('clearColumn')}</DropdownMenuItem></DropdownMenuContent></DropdownMenu></header>
      <ul>{group.rows.slice(0, limit).map(card)}</ul>
      {drop.over === group.key && !ids.includes(dragged ?? '') && <p className="tb-drop">{t('dropHere')}</p>}
      {group.rows.length > limit && <button type="button" className="tb-add" onClick={() => setLimits(current => ({ ...current, [group.key]: limit + 30 }))}>{t(done ? 'moreDone' : 'showMore', { count: group.rows.length - limit })}</button>}
      {group.set && !done && <AddTask key={adding[group.key] ?? 0} startOpen={Boolean(adding[group.key])} workspace={workspace} today={today} defaults={group.set} />}
    </section>;
  })}</div>;
}
