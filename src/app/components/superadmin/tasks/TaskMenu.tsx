import { Link } from 'react-router';
import { MoreHorizontal } from 'lucide-react';
import { TASK_STATUSES, type TaskRow } from '../../../lib/adminTasks';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../../ui/dropdown-menu';
import { StatusPill, useTaskText } from './parts';
import type { TaskViewProps } from './useTaskWorkspace';

/** Everything dragging can do, for keyboard and touch. */
export function TaskMenu({ row, workspace, onOpen }: { row: TaskRow } & Pick<TaskViewProps, 'workspace' | 'onOpen'>) {
  const t = useTaskText();
  return <DropdownMenu><DropdownMenuTrigger className="tb-icon tb-more" aria-label={t('moreFor', { title: row.title })} onClick={event => event.stopPropagation()}><MoreHorizontal aria-hidden /></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="tb-menu" onClick={event => event.stopPropagation()}>
      <DropdownMenuItem onSelect={() => onOpen(row.id)}>{t('open')}</DropdownMenuItem>
      <DropdownMenuItem asChild><Link to={`/superadmin/tasks/${row.id}/edit`}>{t('editAll')}</Link></DropdownMenuItem>
      <DropdownMenuSeparator />
      {TASK_STATUSES.filter(status => status !== row.status).map(status => <DropdownMenuItem key={status} onSelect={() => void workspace.change([row.id], { status })}>{t('moveTo')} <StatusPill status={status} /></DropdownMenuItem>)}
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={() => void workspace.duplicate([row.id])}>{t('duplicate')}</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => void workspace.archive([row.id])}>{t('archive')}</DropdownMenuItem>
    </DropdownMenuContent></DropdownMenu>;
}
