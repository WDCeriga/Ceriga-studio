import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { duplicateTasks, loadTaskMembers, loadTaskWorkspace, saveTask, updateTasks, type TaskChanges, type TaskFields, type TaskMember, type TaskRow, type TaskWorkspaceData } from '../../../lib/adminTasks';
import { taskError, taskText } from './parts';

export type NewTask = Partial<TaskFields> & { title: string };
export const EMPTY_TASK: TaskFields = { title: '', description: '', status: 'todo', priority: 'medium', startOn: '', dueOn: '', orderId: '', manufacturerId: '', customerId: '', assignees: [], subtasks: [], dependsOn: [], repeatUnit: '', repeatEvery: 1, remindBeforeDays: '', remindOverdue: false };

/** Loads the page, keeps it fresh, and saves changes. A change shows at once and goes back if the database refuses it. */
export function useTaskWorkspace() {
  const [data, setData] = useState<TaskWorkspaceData | null>(null), [members, setMembers] = useState<TaskMember[]>([]);
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [changes, setChanges] = useState(0);
  const sequence = useRef(0), saving = useRef(0);

  const refresh = useCallback(async () => {
    const run = ++sequence.current;
    try { const [next, people] = await Promise.all([loadTaskWorkspace(), loadTaskMembers()]); if (run === sequence.current) { setData(next); setMembers(people); setError(''); } }
    catch (cause) { if (run === sequence.current) setError(taskError(cause)); }
  }, []);
  useEffect(() => {
    void refresh();
    const update = () => { if (document.visibilityState === 'visible' && !saving.current) void refresh(); };
    const timer = setInterval(update, 60_000); window.addEventListener('focus', update);
    return () => { clearInterval(timer); window.removeEventListener('focus', update); sequence.current++; };
  }, [refresh]);

  const run = useCallback(async (work: () => Promise<unknown>) => {
    saving.current++; setBusy(true); sequence.current++; // a read that started earlier would bring the old values back
    let saved = true;
    try { await work(); } catch (cause) { saved = false; toast.error(taskError(cause)); }
    saving.current--; setBusy(saving.current > 0);
    if (!saving.current) await refresh();
    setChanges(count => count + 1);
    return saved;
  }, [refresh]);

  const change = useCallback((ids: string[], next: TaskChanges) => {
    const patch = (row: TaskRow): TaskRow => !ids.includes(row.id) ? row : { ...row,
      ...(next.status && { status: next.status, blockedReason: next.status === 'blocked' ? row.blockedReason : null, completedAt: next.status === 'done' ? row.completedAt ?? new Date().toISOString() : null }),
      ...(next.priority && { priority: next.priority }), ...(next.dueOn !== undefined && { dueOn: next.dueOn || null }),
      ...(next.assignees && { assignees: members.filter(member => next.assignees!.includes(member.id)) }) };
    setData(current => current && { ...current, rows: next.archived ? current.rows.filter(row => !ids.includes(row.id)) : current.rows.map(patch) });
    return run(() => updateTasks(ids, next));
  }, [members, run]);

  const archive = useCallback(async (ids: string[]) => {
    if (await change(ids, { archived: true })) toast.success(taskText('archivedToast', { count: ids.length }), { action: { label: taskText('undo'), onClick: () => void run(() => updateTasks(ids, { archived: false })) } });
  }, [change, run]);
  const duplicate = useCallback(async (ids: string[]) => {
    if (await run(() => duplicateTasks(ids, ' ' + taskText('copySuffix')))) toast.success(taskText('duplicatedToast', { count: ids.length }));
  }, [run]);
  const create = useCallback((task: NewTask) => run(() => saveTask(null, null, { ...EMPTY_TASK, ...task })), [run]);

  return { data, members, error, busy, changes, refresh, run, change, archive, duplicate, create };
}
export type TaskWorkspace = ReturnType<typeof useTaskWorkspace>;

/** What every view needs to show a task and act on it. */
export type TaskViewProps = {
  workspace: TaskWorkspace; today: string; openId: string | null; onOpen: (id: string) => void;
  selected: Set<string>; onSelect: (ids: string[], on: boolean) => void;
};
