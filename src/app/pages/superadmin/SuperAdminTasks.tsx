import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Paperclip, X } from 'lucide-react';
import { toast } from 'sonner';
import {
  TASK_PRIORITIES, TASK_STATUSES, attachmentProblem, duplicateTasks, loadTask, loadTaskMembers, saveTask, searchTaskLinks, updateTasks, uploadTaskAttachment,
  type RepeatUnit, type TaskFields, type TaskMember, type TaskSearch,
} from '../../lib/adminTasks';
import { fileSize, taskError } from '../../components/superadmin/tasks/parts';
import { TaskPanel } from '../../components/superadmin/tasks/TaskPanel';
import { TasksWorkspace } from '../../components/superadmin/tasks/TasksWorkspace';
import { EMPTY_TASK } from '../../components/superadmin/tasks/useTaskWorkspace';
import './superadmin-tasks.css';

/** Superadmin tasks: the workspace (Figma "redesigned pages" → Tasks-v2), one task on its own address, and the full form. */
const t = cerigaTranslate;

function Crumb({ items }: { items: { label: string; to?: string }[] }) {
  return <p className="sa-crumb">{items.map((item, i) => <span key={i}>{i > 0 && <span aria-hidden="true"> / </span>}{item.to ? <Link to={item.to} className="tk-crumb-link">{item.label}</Link> : item.label}</span>)}</p>;
}

export function SuperAdminTasks() { return <div className="sa-page"><TasksWorkspace /></div>; }

/* ── One task on its own address: links in emails and notifications land here ── */
export function SuperAdminTaskDetail() {
  useCerigaTranslation();
  const { taskId = '' } = useParams(), navigate = useNavigate(), [params] = useSearchParams(), uploadFailed = params.get('uploadFailed');
  const [members, setMembers] = useState<TaskMember[]>([]);
  useEffect(() => { void loadTaskMembers().then(setMembers).catch(cause => toast.error(taskError(cause))); }, []);
  const leave = async (work: () => Promise<unknown>, done: string) => { try { await work(); toast.success(t(done, { count: 1 })); navigate('/superadmin/tasks'); } catch (cause) { toast.error(taskError(cause)); } };
  return <div className="sa-page tb">
    <Crumb items={[{ label: t('adminShell.workspace') }, { label: t('adminTasks.title'), to: '/superadmin/tasks' }, { label: t('adminTasks.details') }]} />
    {uploadFailed && <div className="sa-alert" role="alert"><span>{t('adminTasks.uploadFailed', { names: uploadFailed })}</span></div>}
    <TaskPanel variant="page" id={taskId} members={members} today={new Date().toISOString().slice(0, 10)} onChanged={nothing}
      onArchive={id => void leave(() => updateTasks([id], { archived: true }), 'adminTasks.archivedToast')} onDuplicate={id => void leave(() => duplicateTasks([id], ' ' + t('adminTasks.copySuffix')), 'adminTasks.duplicatedToast')} />
  </div>;
}
const nothing = () => { /* This page has no list beside it to refresh. */ };

/* ── New / edit ──────────────────────────────────────────── */
type Picked = { id: string; label: string; kind: 'order' | 'manufacturer' | 'customer' | 'task' };

export function SuperAdminTaskEditor() {
  useCerigaTranslation();
  const { taskId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const editing = Boolean(taskId);
  const [fields, setFields] = useState<TaskFields>({ ...EMPTY_TASK, ...(params.get('repeat') === 'week' && { repeatUnit: 'week' as const }) }), [revision, setRevision] = useState<number | null>(null);
  const [members, setMembers] = useState<TaskMember[]>([]), [picked, setPicked] = useState<Picked[]>([]);
  const [linkQuery, setLinkQuery] = useState(''), [taskQuery, setTaskQuery] = useState(''), [results, setResults] = useState<TaskSearch | null>(null), [searching, setSearching] = useState<'links' | 'tasks' | null>(null);
  const [subtask, setSubtask] = useState(''), [error, setError] = useState(''), [saving, setSaving] = useState(false), [ready, setReady] = useState(!editing);
  const [files, setFiles] = useState<File[]>([]), [customRepeat, setCustomRepeat] = useState(false);
  useEffect(() => { void loadTaskMembers().then(setMembers).catch(cause => setError(taskError(cause))); }, []);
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
    }).catch(cause => setError(taskError(cause)));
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
    } catch (cause) { setError(taskError(cause)); } finally { setSaving(false); }
  };
  const chosenMembers = members.filter(m => fields.assignees.includes(m.id));
  const linkResults: Picked[] = results ? [...results.orders.map(o => ({ ...o, kind: 'order' as const })), ...results.manufacturers.map(o => ({ ...o, kind: 'manufacturer' as const })), ...results.customers.map(o => ({ ...o, kind: 'customer' as const }))] : [];
  const taskResults: Picked[] = results ? results.tasks.filter(x => !fields.dependsOn.includes(x.id)).map(x => ({ id: x.id, label: x.label, kind: 'task' as const })) : [];

  return <form className="sa-page admin-tasks tk-editor" onSubmit={submit} noValidate>
    <Crumb items={[{ label: t('adminShell.workspace') }, { label: t('adminTasks.title'), to: '/superadmin/tasks' }, { label: editing ? t('adminTasks.editTask') : t('adminTasks.newTask') }]} />
    <header className="sa-page-head"><div><h1>{editing ? t('adminTasks.editTask') : t('adminTasks.newTask')}</h1><p className="sa-page-sub">{t('adminTasks.editorSubtitle')}</p></div></header>
    {error && <div className="sa-alert" role="alert"><span>{error}</span></div>}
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
