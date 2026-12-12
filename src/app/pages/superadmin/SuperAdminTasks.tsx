import { activeLocale as cerigaLocale, translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { ArrowRight, ChevronRight, Paperclip, Plus, X } from 'lucide-react';
import {
  TASK_PRIORITIES, TASK_STATUSES, attachmentProblem, deadlineGroup, loadTask, loadTaskBoard, loadTaskMembers, openTaskAttachment, removeTaskAttachment, saveTask, searchTaskLinks, taskAction, uploadTaskAttachment,
  type BoardFilters, type RepeatUnit, type TaskAttachment, type TaskBoard, type TaskDetail, type TaskFields, type TaskLinks, type TaskMember, type TaskPerson, type TaskRow, type TaskSearch,
} from '../../lib/adminTasks';
import './superadmin-tasks.css';

/** Superadmin task workspace (Figma "Superadmin · Refined" → Task-workspace-All-tasks, Mine, New-task, Comments, Activity). */
const t = cerigaTranslate;
const message = (cause: unknown) => cause instanceof Error ? cause.message : t('adminTasks.genericError');
const fmtDate = (date: string, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) => new Date(date.length === 10 ? date + 'T12:00:00Z' : date).toLocaleDateString(cerigaLocale(), { timeZone: date.length === 10 ? 'UTC' : undefined, ...options });
const fmtStamp = (iso: string) => `${fmtDate(iso)}, ${new Date(iso).toLocaleTimeString(cerigaLocale(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}`;
const shortName = (name: string) => { const [first, ...rest] = name.trim().split(/\s+/); return rest.length ? `${first} ${rest.at(-1)![0]}.` : first; };
const people = (list: TaskPerson[]) => list.length ? shortName(list[0].name) + (list.length > 1 ? ` +${list.length - 1}` : '') : t('adminTasks.unassigned');
const fileSize = (bytes: number) => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
const repeatText = (unit: RepeatUnit | '' | null, every: number) => !unit ? t('adminTasks.doesNotRepeat') : every === 1 ? t('adminTasks.repeat_' + unit) : t('adminTasks.repeatEvery_' + unit, { count: every });
const reminderText = (before: number | '' | null, overdue: boolean) => {
  const parts = [before === '' || before === null ? '' : before === 0 ? t('adminTasks.remindOnDay') : t('adminTasks.remindBefore', { count: before }), overdue ? t('adminTasks.remindWhenOverdue') : ''].filter(Boolean);
  return parts.length ? [t('adminTasks.remindersOn'), ...parts].join(' · ') : t('adminTasks.remindersOff');
};
const linkSummary = (links: TaskLinks) => [links.order?.label.split(' · ')[0], links.manufacturer?.label, links.customer?.label].filter(Boolean).join(' · ');

function Crumb({ items }: { items: { label: string; to?: string }[] }) {
  return <p className="sa-crumb">{items.map((item, i) => <span key={i}>{i > 0 && <span aria-hidden="true"> / </span>}{item.to ? <Link to={item.to} className="tk-crumb-link">{item.label}</Link> : item.label}</span>)}</p>;
}

/* ── List: All tasks / My tasks ─────────────────────────── */
export function SuperAdminTasks() {
  useCerigaTranslation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'mine' ? 'mine' : 'all';
  const [search, setSearch] = useState(''), [query, setQuery] = useState('');
  const [assignee, setAssignee] = useState(''), [priority, setPriority] = useState<BoardFilters['priority']>('all');
  const [status, setStatus] = useState<BoardFilters['status']>('open'), [deadline, setDeadline] = useState<BoardFilters['deadline']>('any');
  const [grouped, setGrouped] = useState(true);
  const [board, setBoard] = useState<TaskBoard | null>(null), [members, setMembers] = useState<TaskMember[]>([]);
  const [loading, setLoading] = useState(true), [error, setError] = useState(''), [tick, setTick] = useState(0);
  const sequence = useRef(0);
  useEffect(() => { const timer = setTimeout(() => setQuery(search.trim()), 300); return () => clearTimeout(timer); }, [search]);
  useEffect(() => { void loadTaskMembers().then(setMembers).catch(() => setMembers([])); }, []);
  useEffect(() => {
    const run = ++sequence.current; setLoading(true);
    loadTaskBoard({ view, search: query, assignee, priority, status, deadline })
      .then(data => { if (run === sequence.current) { setBoard(data); setError(''); } })
      .catch(cause => { if (run === sequence.current) setError(message(cause)); })
      .finally(() => { if (run === sequence.current) setLoading(false); });
  }, [view, query, assignee, priority, status, deadline, tick]);
  const setView = (next: 'all' | 'mine') => setParams(previous => { const p = new URLSearchParams(previous); if (next === 'mine') p.set('view', 'mine'); else p.delete('view'); return p; }, { replace: true });
  const rows = board?.rows ?? [];
  const today = board?.today ?? new Date().toISOString().slice(0, 10);
  const groups: { key: string; label: string; rows: TaskRow[] }[] = grouped && status !== 'done' && status !== 'cancelled'
    ? (['overdue', 'today', 'upcoming', 'none', 'closed'] as const).map(key => ({ key, label: t('adminTasks.group_' + key), rows: rows.filter(r => deadlineGroup(r, today) === key) })).filter(g => g.rows.length)
    : [{ key: 'all', label: '', rows }];
  const filtered = Boolean(query) || Boolean(assignee) || priority !== 'all' || status !== 'open' || deadline !== 'any';
  const counts = board?.counts;
  const kpis = [
    { key: 'overdue', label: t('adminTasks.kpiOverdue'), value: counts?.overdue, alert: true, apply: () => { setStatus('open'); setDeadline('overdue'); } },
    { key: 'soon', label: t('adminTasks.kpiDueSoon'), value: counts?.dueSoon, apply: () => { setStatus('open'); setDeadline('week'); } },
    { key: 'open', label: t('adminTasks.kpiOutstanding'), value: counts?.outstanding, apply: () => { setStatus('open'); setDeadline('any'); } },
    { key: 'done', label: t('adminTasks.kpiCompleted'), value: counts?.completed30, apply: () => { setStatus('done'); setDeadline('any'); } },
  ];

  return <div className="sa-page admin-tasks">
    <Crumb items={[{ label: t('adminShell.workspace') }, { label: t('adminTasks.title') }]} />
    <header className="sa-page-head">
      <div><h1>{t('adminTasks.title')}</h1><p className="sa-page-sub">{view === 'mine' ? t('adminTasks.mineSubtitle') : t('adminTasks.subtitle')}</p></div>
      <div className="sa-page-actions"><Link to="/superadmin/tasks/new" className="sa-btn sa-btn-primary"><Plus aria-hidden />{t('adminTasks.newTask')}</Link></div>
    </header>
    <div className="sa-tabs" role="tablist" aria-label={t('adminTasks.title')}>
      <button type="button" role="tab" className="sa-tab" aria-selected={view === 'all'} onClick={() => setView('all')}>{t('adminTasks.allTasks')}</button>
      <button type="button" role="tab" className="sa-tab" aria-selected={view === 'mine'} onClick={() => setView('mine')}>{t('adminTasks.myTasks')}</button>
    </div>
    {error && <div className="sa-alert" role="alert"><span>{cerigaTranslateLabel(error)}</span><button type="button" className="sa-link-button" onClick={() => setTick(n => n + 1)}>{t('adminDashboard.tryAgain')}</button></div>}
    <section className="tk-kpis" aria-label={t('adminTasks.summary')}>
      {kpis.map(kpi => <button key={kpi.key} type="button" className="tk-kpi" onClick={kpi.apply}>
        <span>{kpi.label}</span><strong className={kpi.alert && kpi.value ? 'is-alert' : undefined}>{counts ? kpi.value : '—'}</strong>
      </button>)}
    </section>
    <section className="tk-card">
      <div className="tk-toolbar">
        <input type="search" className="sa-input tk-search" aria-label={t('adminTasks.searchLabel')} placeholder={t('adminTasks.searchPlaceholder')} maxLength={100} value={search} onChange={e => setSearch(e.target.value)} />
        <select className="sa-input sa-select" aria-label={t('adminTasks.assignee')} value={assignee} onChange={e => setAssignee(e.target.value)}>
          <option value="">{t('adminTasks.allAssignees')}</option>{members.map(m => <option key={m.id} value={m.id}>{cerigaTranslateLabel(m.name)}</option>)}
        </select>
        <select className="sa-input sa-select" aria-label={t('adminTasks.priority')} value={priority} onChange={e => setPriority(e.target.value as BoardFilters['priority'])}>
          <option value="all">{t('adminTasks.allPriorities')}</option>{TASK_PRIORITIES.map(p => <option key={p} value={p}>{t('adminTasks.priority_' + p)}</option>)}
        </select>
        <select className="sa-input sa-select" aria-label={t('adminTasks.status')} value={status} onChange={e => setStatus(e.target.value as BoardFilters['status'])}>
          <option value="open">{t('adminTasks.openStatuses')}</option><option value="all">{t('adminTasks.allStatuses')}</option>{TASK_STATUSES.map(s => <option key={s} value={s}>{t('adminTasks.status_' + s)}</option>)}
        </select>
        <select className="sa-input sa-select" aria-label={t('adminTasks.deadline')} value={deadline} onChange={e => setDeadline(e.target.value as BoardFilters['deadline'])}>
          <option value="any">{t('adminTasks.anyDeadline')}</option><option value="overdue">{t('adminTasks.group_overdue')}</option><option value="week">{t('adminTasks.kpiDueSoon')}</option><option value="none">{t('adminTasks.group_none')}</option>
        </select>
        <button type="button" className="sa-btn sa-btn-secondary tk-group" aria-pressed={grouped} onClick={() => setGrouped(g => !g)}>{grouped ? t('adminTasks.groupByDeadline') : t('adminTasks.noGrouping')}</button>
      </div>
      {!board && loading ? <p className="tk-empty-line" role="status">{t('adminTasks.loading')}</p>
        : !rows.length ? <div className="tk-empty"><h3>{filtered ? t('adminTasks.noMatches') : view === 'mine' ? t('adminTasks.emptyMine') : t('adminTasks.empty')}</h3><p>{filtered ? t('adminTasks.noMatchesNote') : t('adminTasks.emptyNote')}</p>{!filtered && <Link to="/superadmin/tasks/new" className="sa-btn sa-btn-outline">{t('adminTasks.newTask')}</Link>}</div>
        : <div className="tk-table-wrap"><table className="tk-table">
          <thead><tr><th scope="col">{t('adminTasks.task')}</th><th scope="col">{t('adminTasks.assignees')}</th><th scope="col">{t('adminTasks.status')}</th><th scope="col">{t('adminTasks.deadline')}</th><th scope="col"><span className="sr-only">{t('adminTasks.open')}</span></th></tr></thead>
          {groups.map(group => <tbody key={group.key}>
            {group.label && <tr className="tk-group-row"><th scope="rowgroup" colSpan={5} data-group={group.key}>{group.label}</th></tr>}
            {group.rows.map(row => { const g = deadlineGroup(row, today); return <tr key={row.id} className="tk-row" onClick={() => navigate('/superadmin/tasks/' + row.id)}>
              <td data-label={t('adminTasks.task')}>
                <Link to={'/superadmin/tasks/' + row.id} className="tk-title" onClick={e => e.stopPropagation()}>{row.title}</Link>
                <span className="tk-meta">{[row.reference, linkSummary(row.links), t('adminTasks.priority_' + row.priority)].filter(Boolean).join(' · ')}{row.blocked && row.waitingOn?.length ? ` · ${t('adminTasks.waitingOnShort', { refs: row.waitingOn.join(', ') })}` : ''}</span>
              </td>
              <td data-label={t('adminTasks.assignees')}>{people(row.assignees)}</td>
              <td data-label={t('adminTasks.status')}><span className="tk-status" data-status={row.status}>{t('adminTasks.status_' + row.status)}</span></td>
              <td data-label={t('adminTasks.deadline')}><span className={g === 'overdue' ? 'tk-due is-overdue' : 'tk-due'}>{!row.dueOn ? '—' : g === 'today' ? t('adminTasks.today') : fmtDate(row.dueOn)}</span></td>
              <td className="tk-chevron"><ChevronRight aria-hidden /></td>
            </tr>; })}
          </tbody>)}
        </table></div>}
      {status !== 'done' && <button type="button" className="tk-footer-link" onClick={() => { setStatus('done'); setDeadline('any'); }}>{t('adminTasks.viewCompleted')}<ArrowRight aria-hidden /></button>}
      {status === 'done' && <button type="button" className="tk-footer-link" onClick={() => setStatus('open')}>{t('adminTasks.viewOpen')}<ArrowRight aria-hidden /></button>}
    </section>
  </div>;
}

/* ── Detail ──────────────────────────────────────────────── */
export function SuperAdminTaskDetail() {
  useCerigaTranslation();
  const { taskId = '' } = useParams();
  const [task, setTask] = useState<TaskDetail | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'comments' | 'activity'>('comments');
  const [comment, setComment] = useState(''), [subtask, setSubtask] = useState(''), [adding, setAdding] = useState(false);
  const [params] = useSearchParams();
  const uploadFailed = params.get('uploadFailed');
  const load = useCallback(async () => { try { setTask(await loadTask(taskId)); setError(''); } catch (cause) { setError(message(cause)); } }, [taskId]);
  useEffect(() => { void load(); }, [load]);
  const act = async (action: Parameters<typeof taskAction>[1], payload: Record<string, unknown>, after?: () => void) => {
    if (busy) return; setBusy(true); setError('');
    try { setTask(await taskAction(taskId, action, payload)); after?.(); } catch (cause) { setError(message(cause)); } finally { setBusy(false); }
  };
  const upload = async (files: FileList | null) => {
    if (!files?.length || busy) return;
    setBusy(true); setError('');
    try {
      for (const file of Array.from(files)) {
        const problem = attachmentProblem(file);
        if (problem) { setError(t('adminTasks.file_' + problem, { name: file.name })); continue; }
        setTask(await uploadTaskAttachment(taskId, file));
      }
    } catch (cause) { setError(message(cause)); } finally { setBusy(false); }
  };
  const openFile = async (file: TaskAttachment) => { try { window.open(await openTaskAttachment(file), '_blank', 'noopener'); } catch (cause) { setError(message(cause)); } };
  const removeFile = async (file: TaskAttachment) => { if (busy) return; setBusy(true); setError(''); try { setTask(await removeTaskAttachment(taskId, file)); } catch (cause) { setError(message(cause)); } finally { setBusy(false); } };
  if (!task) return <div className="sa-page admin-tasks"><Crumb items={[{ label: t('adminShell.workspace') }, { label: t('adminTasks.title'), to: '/superadmin/tasks' }]} />
    {error ? <div className="sa-alert" role="alert"><span>{cerigaTranslateLabel(error)}</span><button type="button" className="sa-link-button" onClick={() => void load()}>{t('adminDashboard.tryAgain')}</button></div> : <p className="tk-empty-line" role="status">{t('adminTasks.loading')}</p>}</div>;
  const done = task.subtasks.filter(s => s.done).length;
  const today = new Date().toISOString().slice(0, 10);
  const overdue = deadlineGroup(task, today) === 'overdue';
  const describe = (e: TaskDetail['events'][number]) => {
    const d = e.detail as Record<string, string | string[]>;
    if (e.action === 'status_changed') return t('adminTasks.event_status', { status: t('adminTasks.status_' + d.to) });
    if (e.action === 'assigned') return t('adminTasks.event_assigned', { names: (d.names as string[] ?? []).join(', ') });
    if (e.action.startsWith('subtask_')) return t('adminTasks.event_' + e.action, { title: d.title as string });
    if (e.action === 'reminder_sent') return t('adminTasks.event_reminder_sent', { count: Number(d.count) || 1, kind: t('adminTasks.delivery_kind_' + d.kind) });
    return t('adminTasks.event_' + e.action, d as Record<string, string>);
  };
  return <div className="sa-page admin-tasks tk-detail">
    <Crumb items={[{ label: t('adminShell.workspace') }, { label: t('adminTasks.title'), to: '/superadmin/tasks' }, { label: task.reference }]} />
    <header className="sa-page-head">
      <div><h1>{task.title}</h1><p className="sa-page-sub">{[task.reference, task.description.split('\n')[0]].filter(Boolean).join(' · ')}</p></div>
      <div className="sa-page-actions"><Link to={`/superadmin/tasks/${task.id}/edit`} className="sa-btn sa-btn-primary">{t('adminTasks.editTask')}</Link></div>
    </header>
    {error && <div className="sa-alert" role="alert"><span>{cerigaTranslateLabel(error)}</span></div>}
    {uploadFailed && !error && <div className="sa-alert" role="alert"><span>{t('adminTasks.uploadFailed', { names: uploadFailed })}</span></div>}
    <div className="tk-detail-grid">
      <section className="tk-card tk-pad">
        <h2>{t('adminTasks.overview')}</h2>
        <p className="tk-description">{task.description || t('adminTasks.noDescription')}</p>
        <div className="tk-section-head"><h3>{t('adminTasks.checklist')}</h3><span>{t('adminTasks.checklistProgress', { done, count: task.subtasks.length })}</span></div>
        {task.subtasks.length ? <ul className="tk-checklist">{task.subtasks.map(s => <li key={s.id}>
          <label><input type="checkbox" checked={s.done} disabled={busy} onChange={e => void act('toggle_subtask', { id: s.id, done: e.target.checked })} /><span className={s.done ? 'is-done' : undefined}>{s.title}</span></label>
          <button type="button" className="tk-icon" aria-label={t('adminTasks.removeSubtask', { title: s.title })} disabled={busy} onClick={() => void act('remove_subtask', { id: s.id })}><X aria-hidden /></button>
        </li>)}</ul> : <p className="tk-muted">{t('adminTasks.noSubtasks')}</p>}
        {adding ? <form className="tk-inline" onSubmit={e => { e.preventDefault(); if (subtask.trim()) void act('add_subtask', { title: subtask.trim() }, () => { setSubtask(''); setAdding(false); }); }}>
          <input className="sa-input sa-input-outline" autoFocus maxLength={300} aria-label={t('adminTasks.subtaskTitle')} placeholder={t('adminTasks.subtaskPlaceholder')} value={subtask} onChange={e => setSubtask(e.target.value)} />
          <button type="submit" className="sa-btn sa-btn-primary tk-small" disabled={busy || !subtask.trim()}>{t('adminTasks.add')}</button>
          <button type="button" className="sa-btn sa-btn-outline tk-small" onClick={() => { setAdding(false); setSubtask(''); }}>{t('adminTasks.cancel')}</button>
        </form> : <button type="button" className="sa-btn sa-btn-secondary tk-small" onClick={() => setAdding(true)}><Plus aria-hidden />{t('adminTasks.addSubtask')}</button>}
        <div className="tk-section-head tk-subhead-row"><h3>{t('adminTasks.attachments')}</h3>
          <label className="sa-btn sa-btn-secondary tk-small tk-upload"><Paperclip aria-hidden />{t('adminTasks.uploadFiles')}<input type="file" multiple disabled={busy} onChange={e => { void upload(e.target.files); e.target.value = ''; }} /></label></div>
        {task.attachments.length ? <ul className="tk-files">{task.attachments.map(file => <li key={file.id}>
          <button type="button" className="tk-file-name" onClick={() => void openFile(file)}>{file.name}</button>
          <span className="tk-file-meta">{fileSize(file.size)} · {file.uploadedBy} · {fmtDate(file.createdAt)}</span>
          <button type="button" className="tk-icon" aria-label={t('adminTasks.removeFile', { name: file.name })} disabled={busy} onClick={() => void removeFile(file)}><X aria-hidden /></button>
        </li>)}</ul> : <p className="tk-muted">{t('adminTasks.noAttachments')}</p>}
        <p className="tk-hint">{t('adminTasks.fileLimits')}</p>
        <div className="sa-tabs tk-tabs" role="tablist">
          <button type="button" role="tab" className="sa-tab" aria-selected={tab === 'comments'} onClick={() => setTab('comments')}>{t('adminTasks.comments')}</button>
          <button type="button" role="tab" className="sa-tab" aria-selected={tab === 'activity'} onClick={() => setTab('activity')}>{t('adminTasks.activity')}</button>
        </div>
        {tab === 'comments' ? <>
          {task.comments.length ? <ul className="tk-comments">{task.comments.map(c => <li key={c.id}><p className="tk-comment-meta"><strong>{c.author}</strong> · {fmtStamp(c.createdAt)}</p><p>{c.body}</p></li>)}</ul> : <p className="tk-muted">{t('adminTasks.noComments')}</p>}
          <form className="tk-comment-form" onSubmit={e => { e.preventDefault(); if (comment.trim()) void act('comment', { body: comment.trim() }, () => setComment('')); }}>
            <label htmlFor="tk-comment">{t('adminTasks.addComment')}</label>
            <textarea id="tk-comment" className="sa-input sa-input-outline" maxLength={5000} placeholder={t('adminTasks.commentPlaceholder')} value={comment} onChange={e => setComment(e.target.value)} />
            <button type="submit" className="sa-btn sa-btn-primary" disabled={busy || !comment.trim()}>{t('adminTasks.postComment')}</button>
          </form>
        </> : <table className="tk-activity"><thead><tr><th scope="col">{t('adminTasks.change')}</th><th scope="col">{t('adminTasks.by')}</th><th scope="col">{t('adminTasks.when')}</th></tr></thead>
          <tbody>{task.events.map(e => <tr key={e.id}><td><strong>{describe(e)}</strong></td><td>{e.actor}</td><td>{fmtStamp(e.createdAt)}</td></tr>)}</tbody></table>}
      </section>
      <aside className="tk-card tk-pad tk-side">
        <h2>{t('adminTasks.details')}</h2>
        <div className="tk-pair">
          <label>{t('adminTasks.status')}<select className="sa-input sa-input-outline sa-select" value={task.status} disabled={busy} onChange={e => void act('set_status', { status: e.target.value })}>{TASK_STATUSES.map(s => <option key={s} value={s}>{t('adminTasks.status_' + s)}</option>)}</select></label>
          <div><span className="tk-label">{t('adminTasks.priority')}</span><span className="tk-box" data-priority={task.priority}>{t('adminTasks.priority_' + task.priority)}</span></div>
        </div>
        <div><span className="tk-label">{t('adminTasks.assignees')}</span><span className="tk-box">{task.assignees.map(a => a.name).join(' · ') || t('adminTasks.unassigned')}</span></div>
        <div className="tk-pair">
          <div><span className="tk-label">{t('adminTasks.startDate')}</span><span className="tk-box">{task.startOn ? fmtDate(task.startOn, { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}</span></div>
          <div><span className="tk-label">{t('adminTasks.dueDate')}</span><span className={overdue ? 'tk-box is-overdue' : 'tk-box'}>{task.dueOn ? fmtDate(task.dueOn) + (overdue ? ' · ' + t('adminTasks.group_overdue') : '') : '—'}</span></div>
        </div>
        <div><span className="tk-label">{t('adminTasks.reminders')}</span><p className="tk-muted">{reminderText(task.remindBeforeDays, task.remindOverdue)}</p>
          {(task.remindBeforeDays !== null || task.remindOverdue) && <p className="tk-hint">{t('adminTasks.remindersRecipients')}</p>}
          {task.reminders.length > 0 && <ul className="tk-deliveries">{task.reminders.map((r, i) => <li key={i} data-status={r.status}>{t('adminTasks.delivery_' + r.kind, { date: fmtDate(r.dueOn) })} · {r.recipient} · <span>{t('adminTasks.deliveryStatus_' + r.status)}</span>{r.status === 'failed' && r.error ? ' (' + cerigaTranslateLabel(r.error) + ')' : ''}</li>)}</ul>}
        </div>
        <div><span className="tk-label">{t('adminTasks.repeat')}</span><p className="tk-muted">{repeatText(task.repeatUnit, task.repeatEvery)}</p>
          {task.nextTask && <p className="tk-hint">{t('adminTasks.nextOccurrence')} <Link to={'/superadmin/tasks/' + task.nextTask.id}>{task.nextTask.reference}</Link></p>}
          {task.repeatUnit && !task.nextTask && <p className="tk-hint">{t('adminTasks.repeatHint')}</p>}
        </div>
        <div><span className="tk-label">{t('adminTasks.linkedRecords')}</span>
          {task.links.order || task.links.manufacturer || task.links.customer ? <ul className="tk-links">
            {task.links.order && <li><Link to={'/superadmin/orders/' + task.links.order.id}>{task.links.order.label}</Link></li>}
            {task.links.manufacturer && <li><Link to={'/superadmin/manufacturers/' + task.links.manufacturer.id}>{task.links.manufacturer.label}</Link></li>}
            {task.links.customer && <li><Link to={'/superadmin/users/' + task.links.customer.id}>{task.links.customer.label}</Link></li>}
          </ul> : <p className="tk-muted">{t('adminTasks.noLinks')}</p>}
        </div>
        <div className="tk-deps"><h3>{t('adminTasks.dependencies')}</h3>
          {task.blocked && <span className="tk-blocked">{t('adminTasks.blocked')}</span>}
          {task.dependsOn.map(d => <p key={d.id}>{t('adminTasks.waitingOn')} <Link to={'/superadmin/tasks/' + d.id}>{d.reference}</Link> · {d.title} <span className="tk-dep-status">({t('adminTasks.status_' + d.status)})</span></p>)}
          {task.blocks.map(d => <p key={d.id} className="tk-muted">{t('adminTasks.blocks')} <Link to={'/superadmin/tasks/' + d.id}>{d.reference}</Link> · {d.title}</p>)}
          {!task.dependsOn.length && !task.blocks.length && <p className="tk-muted">{t('adminTasks.noDependencies')}</p>}
        </div>
      </aside>
    </div>
  </div>;
}

/* ── New / edit ──────────────────────────────────────────── */
const EMPTY: TaskFields = { title: '', description: '', status: 'todo', priority: 'medium', startOn: '', dueOn: '', orderId: '', manufacturerId: '', customerId: '', assignees: [], subtasks: [], dependsOn: [], repeatUnit: '', repeatEvery: 1, remindBeforeDays: '', remindOverdue: false };
type Picked = { id: string; label: string; kind: 'order' | 'manufacturer' | 'customer' | 'task' };

export function SuperAdminTaskEditor() {
  useCerigaTranslation();
  const { taskId } = useParams();
  const navigate = useNavigate();
  const editing = Boolean(taskId);
  const [fields, setFields] = useState<TaskFields>(EMPTY), [revision, setRevision] = useState<number | null>(null);
  const [members, setMembers] = useState<TaskMember[]>([]), [picked, setPicked] = useState<Picked[]>([]);
  const [linkQuery, setLinkQuery] = useState(''), [taskQuery, setTaskQuery] = useState(''), [results, setResults] = useState<TaskSearch | null>(null), [searching, setSearching] = useState<'links' | 'tasks' | null>(null);
  const [subtask, setSubtask] = useState(''), [error, setError] = useState(''), [saving, setSaving] = useState(false), [ready, setReady] = useState(!editing);
  const [files, setFiles] = useState<File[]>([]), [customRepeat, setCustomRepeat] = useState(false);
  useEffect(() => { void loadTaskMembers().then(setMembers).catch(cause => setError(message(cause))); }, []);
  useEffect(() => {
    if (!taskId) return;
    loadTask(taskId).then(task => {
      setFields({ title: task.title, description: task.description, status: task.status, priority: task.priority, startOn: task.startOn ?? '', dueOn: task.dueOn ?? '',
        orderId: task.links.order?.id ?? '', manufacturerId: task.links.manufacturer?.id ?? '', customerId: task.links.customer?.id ?? '', assignees: task.assignees.map(a => a.id), dependsOn: task.dependsOn.map(d => d.id),
        repeatUnit: task.repeatUnit ?? '', repeatEvery: task.repeatEvery, remindBeforeDays: task.remindBeforeDays ?? '', remindOverdue: task.remindOverdue });
      setPicked([
        ...(task.links.order ? [{ ...task.links.order, kind: 'order' as const }] : []), ...(task.links.manufacturer ? [{ ...task.links.manufacturer, kind: 'manufacturer' as const }] : []),
        ...(task.links.customer ? [{ ...task.links.customer, kind: 'customer' as const }] : []), ...task.dependsOn.map(d => ({ id: d.id, label: `${d.reference} · ${d.title}`, kind: 'task' as const }))]);
      setRevision(task.revision); setReady(true);
    }).catch(cause => setError(message(cause)));
  }, [taskId]);
  useEffect(() => {
    const term = searching === 'tasks' ? taskQuery : linkQuery;
    if (!searching) return;
    const timer = setTimeout(() => { void searchTaskLinks(term.trim(), taskId).then(setResults).catch(() => setResults(null)); }, 250);
    return () => clearTimeout(timer);
  }, [linkQuery, taskQuery, searching, taskId]);
  const set = <K extends keyof TaskFields>(key: K, value: TaskFields[K]) => setFields(f => ({ ...f, [key]: value }));
  const pick = (item: Picked) => {
    setPicked(list => [...list.filter(p => item.kind === 'task' ? !(p.kind === 'task' && p.id === item.id) : p.kind !== item.kind), item]);
    if (item.kind === 'order') set('orderId', item.id); else if (item.kind === 'manufacturer') set('manufacturerId', item.id); else if (item.kind === 'customer') set('customerId', item.id);
    else setFields(f => ({ ...f, dependsOn: [...new Set([...f.dependsOn, item.id])] }));
    setSearching(null); setLinkQuery(''); setTaskQuery('');
  };
  const unpick = (item: Picked) => {
    setPicked(list => list.filter(p => !(p.kind === item.kind && p.id === item.id)));
    if (item.kind === 'order') set('orderId', ''); else if (item.kind === 'manufacturer') set('manufacturerId', ''); else if (item.kind === 'customer') set('customerId', '');
    else setFields(f => ({ ...f, dependsOn: f.dependsOn.filter(id => id !== item.id) }));
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (!fields.title.trim()) { setError(t('adminTasks.titleRequired')); return; }
    if (fields.startOn && fields.dueOn && fields.dueOn < fields.startOn) { setError(t('adminTasks.dateOrder')); return; }
    if ((fields.repeatUnit || fields.remindBeforeDays !== '' || fields.remindOverdue) && !fields.dueOn) { setError(t('adminTasks.deadlineNeeded')); return; }
    setSaving(true); setError('');
    try {
      const result = await saveTask(taskId ?? null, revision, editing ? { ...fields, subtasks: undefined } : fields);
      // Files need the task to exist (they are stored under its id), so they upload after saving.
      const failed: string[] = [];
      for (const file of files) { try { await uploadTaskAttachment(result.id, file); } catch { failed.push(file.name); } }
      navigate('/superadmin/tasks/' + result.id + (failed.length ? '?uploadFailed=' + encodeURIComponent(failed.join(', ')) : ''));
    } catch (cause) { setError(message(cause)); } finally { setSaving(false); }
  };
  const chosenMembers = members.filter(m => fields.assignees.includes(m.id));
  const linkResults: Picked[] = results ? [...results.orders.map(o => ({ ...o, kind: 'order' as const })), ...results.manufacturers.map(o => ({ ...o, kind: 'manufacturer' as const })), ...results.customers.map(o => ({ ...o, kind: 'customer' as const }))] : [];
  const taskResults: Picked[] = results ? results.tasks.filter(x => !fields.dependsOn.includes(x.id)).map(x => ({ id: x.id, label: x.label, kind: 'task' as const })) : [];

  return <form className="sa-page admin-tasks tk-editor" onSubmit={submit} noValidate>
    <Crumb items={[{ label: t('adminShell.workspace') }, { label: t('adminTasks.title'), to: '/superadmin/tasks' }, { label: editing ? t('adminTasks.editTask') : t('adminTasks.newTask') }]} />
    <header className="sa-page-head"><div><h1>{editing ? t('adminTasks.editTask') : t('adminTasks.newTask')}</h1><p className="sa-page-sub">{t('adminTasks.editorSubtitle')}</p></div></header>
    {error && <div className="sa-alert" role="alert"><span>{cerigaTranslateLabel(error)}</span></div>}
    {!ready ? <p className="tk-empty-line" role="status">{t('adminTasks.loading')}</p> : <div className="tk-editor-grid">
      <section className="tk-card tk-pad tk-form">
        <h2>{t('adminTasks.details')}</h2>
        <label>{t('adminTasks.titleField')} *<input className="sa-input sa-input-outline" required maxLength={200} placeholder={t('adminTasks.titlePlaceholder')} value={fields.title} onChange={e => set('title', e.target.value)} /></label>
        <label>{t('adminTasks.description')}<textarea className="sa-input sa-input-outline" maxLength={5000} placeholder={t('adminTasks.descriptionPlaceholder')} value={fields.description} onChange={e => set('description', e.target.value)} /></label>
        <div className="tk-field"><span>{t('adminTasks.assignees')}</span>
          <div className="tk-chips">{chosenMembers.map(m => <span key={m.id} className="tk-chip">{m.name}<button type="button" aria-label={t('adminTasks.removeAssignee', { name: m.name })} onClick={() => set('assignees', fields.assignees.filter(id => id !== m.id))}><X aria-hidden /></button></span>)}
            <select className="sa-input sa-input-outline sa-select tk-chip-select" aria-label={t('adminTasks.addAssignee')} value="" onChange={e => { if (e.target.value) set('assignees', [...fields.assignees, e.target.value]); }}>
              <option value="">{t('adminTasks.addAssignee')}</option>{members.filter(m => !fields.assignees.includes(m.id)).map(m => <option key={m.id} value={m.id}>{cerigaTranslateLabel(m.name)}</option>)}
            </select>
          </div>
        </div>
        <div className="tk-pair">
          <label>{t('adminTasks.priority')}<select className="sa-input sa-input-outline sa-select" value={fields.priority} onChange={e => set('priority', e.target.value as TaskFields['priority'])}>{TASK_PRIORITIES.map(p => <option key={p} value={p}>{t('adminTasks.priority_' + p)}</option>)}</select></label>
          <label>{t('adminTasks.status')}<select className="sa-input sa-input-outline sa-select" value={fields.status} onChange={e => set('status', e.target.value as TaskFields['status'])}>{TASK_STATUSES.map(s => <option key={s} value={s}>{t('adminTasks.status_' + s)}</option>)}</select></label>
        </div>
        <div className="tk-field"><span>{t('adminTasks.attachments')}</span>
          {files.length > 0 && <ul className="tk-files">{files.map((file, i) => <li key={i}><span className="tk-file-name">{file.name}</span><span className="tk-file-meta">{fileSize(file.size)}</span>
            <button type="button" className="tk-icon" aria-label={t('adminTasks.removeFile', { name: file.name })} onClick={() => setFiles(list => list.filter((_, j) => j !== i))}><X aria-hidden /></button></li>)}</ul>}
          <label className="sa-btn sa-btn-secondary tk-small tk-upload"><Paperclip aria-hidden />{t('adminTasks.uploadFiles')}<input type="file" multiple onChange={e => {
            const picked = Array.from(e.target.files ?? []); e.target.value = '';
            const problem = picked.map(file => [file, attachmentProblem(file)] as const).find(([, p]) => p);
            if (problem) setError(t('adminTasks.file_' + problem[1], { name: problem[0].name }));
            setFiles(list => [...list, ...picked.filter(file => !attachmentProblem(file))]);
          }} /></label>
          <p className="tk-hint">{t('adminTasks.fileLimits')}</p>
        </div>
        {!editing && <div className="tk-field"><span>{t('adminTasks.subtasks')}</span>
          {(fields.subtasks ?? []).length > 0 && <ul className="tk-checklist">{(fields.subtasks ?? []).map((s, i) => <li key={i}><span>{s}</span><button type="button" className="tk-icon" aria-label={t('adminTasks.removeSubtask', { title: s })} onClick={() => set('subtasks', (fields.subtasks ?? []).filter((_, j) => j !== i))}><X aria-hidden /></button></li>)}</ul>}
          <div className="tk-inline"><input className="sa-input sa-input-outline" maxLength={300} aria-label={t('adminTasks.subtaskTitle')} placeholder={t('adminTasks.addChecklistItem')} value={subtask} onChange={e => setSubtask(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (subtask.trim()) { set('subtasks', [...(fields.subtasks ?? []), subtask.trim()]); setSubtask(''); } } }} />
            <button type="button" className="sa-btn sa-btn-secondary tk-small" disabled={!subtask.trim()} onClick={() => { set('subtasks', [...(fields.subtasks ?? []), subtask.trim()]); setSubtask(''); }}>{t('adminTasks.add')}</button></div>
        </div>}
      </section>
      <section className="tk-card tk-pad tk-form">
        <h2>{t('adminTasks.scheduleLinks')}</h2>
        <div className="tk-pair">
          <label>{t('adminTasks.startDate')}<input type="date" className="sa-input sa-input-outline" value={fields.startOn} onChange={e => set('startOn', e.target.value)} /></label>
          <label>{t('adminTasks.deadline')}<input type="date" className="sa-input sa-input-outline" min={fields.startOn || undefined} value={fields.dueOn} onChange={e => set('dueOn', e.target.value)} /></label>
        </div>
        <div className="tk-field"><span>{t('adminTasks.repeat')}</span>
          <select className="sa-input sa-input-outline sa-select" aria-label={t('adminTasks.repeat')} value={customRepeat || (fields.repeatUnit && fields.repeatEvery > 1) ? 'custom' : fields.repeatUnit}
            onChange={e => { const v = e.target.value; if (v === 'custom') { setCustomRepeat(true); if (!fields.repeatUnit) set('repeatUnit', 'week'); } else { setCustomRepeat(false); setFields(f => ({ ...f, repeatUnit: v as TaskFields['repeatUnit'], repeatEvery: 1 })); } }}>
            <option value="">{t('adminTasks.doesNotRepeat')}</option><option value="day">{t('adminTasks.repeat_day')}</option><option value="week">{t('adminTasks.repeat_week')}</option><option value="month">{t('adminTasks.repeat_month')}</option><option value="custom">{t('adminTasks.repeatCustom')}</option>
          </select>
          {(customRepeat || (fields.repeatUnit !== '' && fields.repeatEvery > 1)) && <div className="tk-pair tk-repeat-custom">
            <label>{t('adminTasks.repeatEveryLabel')}<input type="number" className="sa-input sa-input-outline" min={1} max={365} value={fields.repeatEvery} onChange={e => set('repeatEvery', Math.min(365, Math.max(1, Number(e.target.value) || 1)))} /></label>
            <label>{t('adminTasks.repeatUnitLabel')}<select className="sa-input sa-input-outline sa-select" value={fields.repeatUnit || 'week'} onChange={e => set('repeatUnit', e.target.value as RepeatUnit)}><option value="day">{t('adminTasks.unit_day')}</option><option value="week">{t('adminTasks.unit_week')}</option><option value="month">{t('adminTasks.unit_month')}</option></select></label>
          </div>}
          <p className="tk-hint">{t('adminTasks.repeatHint')}</p>
        </div>
        <div className="tk-field"><span>{t('adminTasks.reminders')}</span>
          <label className="tk-check"><input type="checkbox" checked={fields.remindBeforeDays !== ''} onChange={e => set('remindBeforeDays', e.target.checked ? 1 : '')} />{t('adminTasks.remindBeforeLabel')}</label>
          {fields.remindBeforeDays !== '' && <select className="sa-input sa-input-outline sa-select" aria-label={t('adminTasks.remindBeforeLabel')} value={fields.remindBeforeDays} onChange={e => set('remindBeforeDays', Number(e.target.value))}>
            {[0, 1, 2, 3, 5, 7, 14].map(d => <option key={d} value={d}>{d === 0 ? t('adminTasks.remindOnDay') : t('adminTasks.remindBefore', { count: d })}</option>)}
          </select>}
          <label className="tk-check"><input type="checkbox" checked={fields.remindOverdue} onChange={e => set('remindOverdue', e.target.checked)} />{t('adminTasks.remindWhenOverdue')}</label>
          <p className="tk-hint">{t('adminTasks.remindersRecipients')}</p>
        </div>
        <div className="tk-field"><span>{t('adminTasks.linkedRecords')}</span>
          <div className="tk-chips">{picked.filter(p => p.kind !== 'task').map(p => <span key={p.kind} className="tk-chip"><small>{t('adminTasks.kind_' + p.kind)}</small>{p.label}<button type="button" aria-label={t('adminTasks.removeLink', { label: p.label })} onClick={() => unpick(p)}><X aria-hidden /></button></span>)}</div>
          <div className="tk-search-box"><input type="search" className="sa-input sa-input-outline" aria-label={t('adminTasks.linkSearch')} placeholder={t('adminTasks.linkSearch')} value={linkQuery} onFocus={() => setSearching('links')} onChange={e => { setLinkQuery(e.target.value); setSearching('links'); }} />
            {searching === 'links' && <ul className="tk-results">{linkResults.length ? linkResults.map(r => <li key={r.kind + r.id}><button type="button" onClick={() => pick(r)}><small>{t('adminTasks.kind_' + r.kind)}</small>{r.label}</button></li>) : <li className="tk-muted">{t('adminTasks.noResults')}</li>}</ul>}
          </div>
        </div>
        <div className="tk-field"><span>{t('adminTasks.waitingOnField')}</span>
          <div className="tk-chips">{picked.filter(p => p.kind === 'task').map(p => <span key={p.id} className="tk-chip">{p.label}<button type="button" aria-label={t('adminTasks.removeLink', { label: p.label })} onClick={() => unpick(p)}><X aria-hidden /></button></span>)}</div>
          <div className="tk-search-box"><input type="search" className="sa-input sa-input-outline" aria-label={t('adminTasks.prerequisiteSearch')} placeholder={t('adminTasks.prerequisiteSearch')} value={taskQuery} onFocus={() => setSearching('tasks')} onChange={e => { setTaskQuery(e.target.value); setSearching('tasks'); }} />
            {searching === 'tasks' && <ul className="tk-results">{taskResults.length ? taskResults.map(r => <li key={r.id}><button type="button" onClick={() => pick(r)}>{r.label}</button></li>) : <li className="tk-muted">{t('adminTasks.noResults')}</li>}</ul>}
          </div>
          <p className="tk-hint">{t('adminTasks.dependencyHint')}</p>
        </div>
      </section>
    </div>}
    <div className="tk-actions">
      <Link to={taskId ? '/superadmin/tasks/' + taskId : '/superadmin/tasks'} className="sa-btn sa-btn-outline">{t('adminTasks.cancel')}</Link>
      <button type="submit" className="sa-btn sa-btn-primary" disabled={saving || !ready}>{saving ? t('adminTasks.saving') : editing ? t('adminTasks.saveChanges') : t('adminTasks.createTask')}</button>
    </div>
  </form>;
}
