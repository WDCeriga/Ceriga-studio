import { TASK_STATUSES, type TaskRow } from '../../../lib/adminTasks';
import { workload } from '../../../lib/tasksBoard';
import { Avatar, useTaskText } from './parts';
import type { TaskViewProps } from './useTaskWorkspace';

/** Figma names this tab but has no frame for it, so it follows the table: one line per person, busiest first. */
export function TaskWorkload({ rows, onPerson, ...view }: { rows: TaskRow[]; onPerson: (owner: string, due: '' | 'overdue' | 'week') => void } & TaskViewProps) {
  const t = useTaskText(), people = workload(rows, view.workspace.members, view.today), most = Math.max(1, ...people.map(item => item.open.length));
  const number = (owner: string, name: string, count: number, label: string, due: '' | 'overdue' | 'week') => count
    ? <button type="button" className={due === 'overdue' ? 'tb-late' : undefined} aria-label={`${name}, ${label}: ${count}`} onClick={() => onPerson(owner, due)}>{count}</button> : <span className="tb-muted">0</span>;
  return <div className="tb-table-wrap"><table className="tb-table tb-workload">
    <thead><tr><th scope="col">{t('owner')}</th><th scope="col">{t('openTasks')}</th><th scope="col">{t('bucket_overdue')}</th><th scope="col">{t('bucket_week')}</th><th scope="col" className="tb-hide-narrow">{t('status')}</th><th scope="col">{t('bucket_doneWeek')}</th></tr></thead>
    <tbody>{people.map(item => {
      const owner = item.person?.id ?? 'none', name = item.person?.name ?? t('unassigned');
      return <tr key={owner} className="tb-row"><th scope="row"><span>{item.person ? <Avatar person={item.person} /> : <span className="tb-avatar tb-avatar-more" aria-hidden>?</span>}{name}</span></th>
        <td>{number(owner, name, item.open.length, t('openTasks'), '')}</td><td>{number(owner, name, item.overdue, t('bucket_overdue'), 'overdue')}</td><td>{number(owner, name, item.week, t('bucket_week'), 'week')}</td>
        <td className="tb-hide-narrow"><span className="tb-mix" role="img" aria-label={TASK_STATUSES.map(status => { const count = item.open.filter(row => row.status === status).length; return count ? `${t('status_' + status)} ${count}` : ''; }).filter(Boolean).join(', ') || '0'} style={{ width: `${item.open.length / most * 100}%` }}>
          {TASK_STATUSES.map(status => { const count = item.open.filter(row => row.status === status).length; return count ? <i key={status} data-status={status} style={{ flexGrow: count }} title={`${t('status_' + status)}: ${count}`} /> : null; })}</span></td>
        <td>{item.doneWeek || <span className="tb-muted">0</span>}</td></tr>;
    })}</tbody>
  </table></div>;
}
