import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { AtSign, ExternalLink, FileText, MoreHorizontal, Paperclip, Plus, SmilePlus, Smile, X } from 'lucide-react';
import { attachmentProblem, loadTask, openTaskAttachment, removeTaskAttachment, TASK_REACTIONS, taskAction, updateTasks, uploadTaskAttachment, type RepeatUnit, type TaskAttachment, type TaskChanges, type TaskComment, type TaskDetail, type TaskPerson } from '../../../lib/adminTasks';
import { daysBetween, isOverdue, mentionParts } from '../../../lib/tasksBoard';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../../ui/dropdown-menu';
import { ago, Avatar, Avatars, DueMenu, dueLabel, fileSize, fmtDate, fmtStamp, LinkChips, OwnersMenu, PriorityMenu, PriorityPill, shortName, StatusMenu, StatusPill, taskError, taskText, useTaskText } from './parts';

type Tab = 'updates' | 'activity' | 'files';
type Act = (action: Parameters<typeof taskAction>[1], payload: Record<string, unknown>) => Promise<boolean>;

export const repeatText = (unit: RepeatUnit | '' | null, every: number) => !unit ? taskText('doesNotRepeat') : every === 1 ? taskText('repeat_' + unit) : taskText('repeatEvery_' + unit, { count: every });
const reminderText = (task: TaskDetail) => [task.remindBeforeDays === null ? '' : task.remindBeforeDays === 0 ? taskText('remindOnDay') : taskText('remindBefore', { count: task.remindBeforeDays }), task.remindOverdue ? taskText('remindWhenOverdue') : ''].filter(Boolean).join(' · ') || taskText('remindersOff');

function eventText(event: TaskDetail['events'][number]) {
  const detail = event.detail as Record<string, string | string[] | null>;
  if (event.action === 'status_changed') return taskText('event_status', { status: taskText('status_' + detail.to) });
  if (event.action === 'priority_changed') return taskText('event_priority', { priority: taskText('priority_' + detail.to) });
  if (event.action === 'due_changed') return detail.to ? taskText('event_due', { date: fmtDate(detail.to as string) }) : taskText('event_dueCleared');
  if (event.action === 'assigned') return taskText('event_assigned', { names: (detail.names as string[] ?? []).join(', ') });
  if (event.action === 'reminder_sent') return taskText('event_reminder_sent', { count: Number(detail.count) || 1, kind: taskText('delivery_kind_' + detail.kind) });
  return taskText('event_' + event.action, detail as Record<string, string>);
}

/** One task with everything on it. Shown beside the list (`panel`) or on its own address (`page`). */
export function TaskPanel({ id, members, today, variant, version = 0, onClose, onChanged, onArchive, onDuplicate }: {
  id: string; members: TaskPerson[]; today: string; variant: 'panel' | 'page'; /** Bump to read the task again after the list changed it. */ version?: number;
  onClose?: () => void; onChanged: () => void; onArchive: (id: string) => void; onDuplicate: (id: string) => void;
}) {
  const t = useTaskText();
  const [task, setTask] = useState<TaskDetail | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [tab, setTab] = useState<Tab>('updates');
  const run = useRef(0), box = useRef<HTMLElement>(null), opened = useRef('');

  // Opening a task marks its updates as read. The list then needs its "new" marks refreshed.
  useEffect(() => {
    const own = ++run.current, first = opened.current !== id; opened.current = id;
    if (first) { setTask(null); setTab('updates'); }
    (first ? taskAction(id, 'seen', {}) : loadTask(id)).then(next => { if (own !== run.current) return; setTask(next); setError(''); if (first && next.comments.length) onChanged(); })
      .catch(cause => { if (own === run.current) setError(taskError(cause)); });
    return () => { run.current++; };
    // onChanged only refreshes the list; a new copy of it must not load the task again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, version]);
  useEffect(() => { if (variant === 'panel') box.current?.focus({ preventScroll: true }); }, [id, variant]);

  const save = useCallback(async (work: () => Promise<TaskDetail>) => {
    setBusy(true); run.current++;
    try { setTask(await work()); onChanged(); return true; } catch (cause) { toast.error(taskError(cause)); return false; } finally { setBusy(false); }
  }, [onChanged]);
  const act: Act = (action, payload) => save(() => taskAction(id, action, payload));
  const change = (changes: TaskChanges) => save(async () => { await updateTasks([id], changes); return loadTask(id); });
  const upload = async (files: FileList | null) => {
    const added: TaskAttachment[] = [];
    for (const file of Array.from(files ?? [])) {
      const problem = attachmentProblem(file);
      if (problem) { toast.error(t('file_' + problem, { name: file.name })); continue; }
      const before = new Set(task?.attachments.map(item => item.id).concat(added.map(item => item.id)));
      await save(async () => { const next = await uploadTaskAttachment(id, file); added.push(...next.attachments.filter(item => !before.has(item.id) && item.name === file.name).slice(-1)); return next; });
    }
    return added;
  };
  const openFile = async (file: TaskAttachment) => { try { window.open(await openTaskAttachment(file), '_blank', 'noopener'); } catch (cause) { toast.error(taskError(cause)); } };
  const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.defaultPrevented && onClose) { event.stopPropagation(); onClose(); } };
  const copyLink = async () => { try { await navigator.clipboard.writeText(`${location.origin}/superadmin/tasks/${id}`); toast.success(t('linkCopied')); } catch { toast.error(t('genericError')); } };

  const late = task && isOverdue(task, today);
  const head = <header className="tb-panel-head"><p>{task?.reference}{late && <b> · {t('bucket_overdue')}</b>}{task?.archivedAt && <b> · {t('archived')}</b>}</p>
    {variant === 'panel' && <Link className="tb-icon" to={'/superadmin/tasks/' + id} aria-label={t('openFull')} title={t('openFull')}><ExternalLink aria-hidden /></Link>}
    {task && <DropdownMenu><DropdownMenuTrigger className="tb-icon" aria-label={t('moreFor', { title: task.title })}><MoreHorizontal aria-hidden /></DropdownMenuTrigger><DropdownMenuContent align="end" className="tb-menu">
      <DropdownMenuItem asChild><Link to={`/superadmin/tasks/${id}/edit`}>{t('editAll')}</Link></DropdownMenuItem><DropdownMenuItem onSelect={() => void copyLink()}>{t('copyLink')}</DropdownMenuItem>
      <DropdownMenuSeparator /><DropdownMenuItem onSelect={() => onDuplicate(id)}>{t('duplicate')}</DropdownMenuItem>
      {task.archivedAt ? <DropdownMenuItem onSelect={() => void change({ archived: false })}>{t('restore')}</DropdownMenuItem> : <DropdownMenuItem onSelect={() => onArchive(id)}>{t('archive')}</DropdownMenuItem>}</DropdownMenuContent></DropdownMenu>}
    {onClose && <button type="button" className="tb-icon" aria-label={t('close')} onClick={onClose}><X aria-hidden /></button>}</header>;

  if (!task) return <aside ref={box} tabIndex={-1} className="tb-panel" data-variant={variant} aria-label={t('details')} onKeyDown={onKeyDown}>{head}
    <div className="tb-panel-body">{error ? <div className="tb-error" role="alert"><p>{error}</p><button type="button" className="tb-button" onClick={() => { setError(''); void loadTask(id).then(setTask).catch(cause => setError(taskError(cause))); }}>{t('tryAgain')}</button></div> : <p className="tb-muted" role="status">{t('loading')}</p>}</div></aside>;

  const done = task.subtasks.filter(item => item.done).length;
  const tabs: [Tab, number | null][] = [['updates', task.comments.length], ['activity', null], ['files', task.attachments.length]];
  return <aside ref={box} tabIndex={-1} className="tb-panel" data-variant={variant} aria-label={task.title} onKeyDown={onKeyDown}>{head}
    <div className="tb-panel-body">
      {error && <div className="tb-error" role="alert"><p>{error}</p></div>}
      <EditableText key={'t' + task.id} value={task.title} label={t('titleField')} maxLength={200} heading onSave={title => change({ title })} />
      <dl className="tb-fields">
        <div><dt>{t('status')}</dt><dd><StatusMenu value={task.status} onPick={status => void change({ status })} label={t('changeStatus', { title: task.title })} disabled={busy}><StatusPill status={task.status} /></StatusMenu></dd></div>
        {task.status === 'blocked' && <div><dt>{t('blockedReason')}</dt><dd><EditableText value={task.blockedReason ?? ''} label={t('blockedReason')} placeholder={t('blockedReasonHint')} maxLength={200} onSave={blockedReason => change({ blockedReason })} /></dd></div>}
        <div><dt>{t('owners')}</dt><dd><OwnersMenu value={task.assignees} members={members} onPick={assignees => void change({ assignees })} label={t('changeOwner', { title: task.title })} disabled={busy}>
          {task.assignees.length > 0 && <><Avatars people={task.assignees} /><span aria-hidden>{task.assignees.map(person => shortName(person.name)).join(', ')}</span></>}<em>{t('addOwner')}</em></OwnersMenu></dd></div>
        <div><dt>{t('priority')}</dt><dd><PriorityMenu value={task.priority} onPick={priority => void change({ priority })} label={t('changePriority', { title: task.title })} disabled={busy}><PriorityPill priority={task.priority} /></PriorityMenu></dd></div>
        <div><dt>{t('dueDate')}</dt><dd><DueMenu value={task.dueOn} today={today} onPick={dueOn => void change({ dueOn })} label={t('changeDue', { title: task.title })} disabled={busy}>
          <span className={late ? 'tb-late' : undefined}>{task.dueOn ? fmtDate(task.dueOn, { day: 'numeric', month: 'short', year: 'numeric' }) : t('noDate')}{late && <small> · {t('daysOverdue', { count: daysBetween(task.dueOn!, today) })}</small>}</span></DueMenu></dd></div>
        {task.startOn && <div><dt>{t('startDate')}</dt><dd>{fmtDate(task.startOn, { day: 'numeric', month: 'short', year: 'numeric' })}</dd></div>}
        <div><dt>{t('linkedTo')}</dt><dd>{task.links.order || task.links.manufacturer || task.links.customer ? <LinkChips links={task.links} /> : <Link className="tb-text-link" to={`/superadmin/tasks/${id}/edit`}>{t('addLink')}</Link>}</dd></div>
        {task.dependsOn.length > 0 && <div><dt>{t('blockedBy')}</dt><dd>{task.dependsOn.map(item => <Link key={item.id} className="tb-wait" data-done={['done', 'cancelled'].includes(item.status) ? '' : undefined} to={'/superadmin/tasks/' + item.id}>{item.reference} · {item.title}</Link>)}</dd></div>}
        {task.blocks.length > 0 && <div><dt>{t('blocks')}</dt><dd>{task.blocks.map(item => <Link key={item.id} className="tb-link-chip" to={'/superadmin/tasks/' + item.id}>{item.reference} · {item.title}</Link>)}</dd></div>}
        <div><dt>{t('reminders')}</dt><dd>{reminderText(task)}{task.reminders.some(item => item.status === 'failed') && <span className="tb-late">{t('reminderFailed')}</span>}</dd></div>
        {task.repeatUnit && <div><dt>{t('repeat')}</dt><dd>{repeatText(task.repeatUnit, task.repeatEvery)}{task.nextTask && <Link className="tb-text-link" to={'/superadmin/tasks/' + task.nextTask.id}>{task.nextTask.reference}</Link>}</dd></div>}
      </dl>
      <EditableText key={'d' + task.id} value={task.description} label={t('description')} placeholder={t('addDescription')} maxLength={5000} multiline onSave={description => change({ description })} />

      <section className="tb-subtasks"><h3>{t('subtasks')}{task.subtasks.length > 0 && <><small>{t('doneOf', { done, count: task.subtasks.length })}</small><span className="tb-progress" aria-hidden><i><b style={{ width: `${done / task.subtasks.length * 100}%` }} /></i></span></>}</h3>
        <ul>{task.subtasks.map(item => <li key={item.id} data-done={item.done ? '' : undefined}>
          <label><input type="checkbox" checked={item.done} disabled={busy} onChange={event => void act('toggle_subtask', { id: item.id, done: event.target.checked })} /><span>{item.title}</span></label>
          {!item.done && <><DueMenu value={item.dueOn} today={today} className="tb-mini" onPick={dueOn => void act('update_subtask', { id: item.id, dueOn })} label={t('changeDue', { title: item.title })} disabled={busy}><span className={item.dueOn && item.dueOn < today ? 'tb-late' : item.dueOn ? undefined : 'tb-faint'}>{item.dueOn ? dueLabel(item.dueOn, today) : t('date')}</span></DueMenu>
            <OwnersMenu single value={item.assignee ? [item.assignee] : []} members={members} className="tb-mini" onPick={([assigneeId = '']) => void act('update_subtask', { id: item.id, assigneeId })} label={t('changeOwner', { title: item.title })} disabled={busy}>{item.assignee ? <Avatar person={item.assignee} /> : <span className="tb-avatar tb-avatar-empty" aria-hidden><Plus /></span>}</OwnersMenu></>}
          <button type="button" className="tb-icon" aria-label={t('removeSubtask', { title: item.title })} disabled={busy} onClick={() => void act('remove_subtask', { id: item.id })}><X aria-hidden /></button></li>)}</ul>
        <AddSubtask busy={busy} onAdd={title => act('add_subtask', { title })} /></section>

      <div className="tb-tabs" role="tablist" aria-label={t('details')}>{tabs.map(([key, count]) => <button type="button" role="tab" key={key} id={'tb-tab-' + key} aria-controls="tb-tab-panel" aria-selected={tab === key} onClick={() => setTab(key)}>{t('tab_' + key)}{count ? <small>{count}</small> : null}</button>)}</div>
      <div id="tb-tab-panel" role="tabpanel" aria-labelledby={'tb-tab-' + tab}>
        {tab === 'updates' && <Updates task={task} members={members} busy={busy} act={act} upload={upload} openFile={openFile} />}
        {tab === 'activity' && <ul className="tb-events">{task.events.map(event => <li key={event.id}><strong>{eventText(event)}</strong><span>{event.actor} · <time dateTime={event.createdAt}>{fmtStamp(event.createdAt)}</time></span></li>)}</ul>}
        {tab === 'files' && <div className="tb-files"><UploadButton label={t('uploadFiles')} busy={busy} onFiles={files => void upload(files)} />
          <ul>{task.attachments.map(file => <li key={file.id}><FileText aria-hidden /><span><button type="button" onClick={() => void openFile(file)}>{file.name}</button><small>{fileSize(file.size)} · {file.uploadedBy} · {fmtDate(file.createdAt)}</small></span>
            <button type="button" className="tb-icon" aria-label={t('removeFile', { name: file.name })} disabled={busy} onClick={() => void save(() => removeTaskAttachment(id, file))}><X aria-hidden /></button></li>)}</ul>
          {!task.attachments.length && <p className="tb-muted">{t('noAttachments')}</p>}<p className="tb-muted">{t('fileLimits')}</p></div>}
      </div>
    </div></aside>;
}

/** Text that turns into a field when clicked. Enter saves one line, Ctrl+Enter saves a paragraph, Escape puts it back. */
function EditableText({ value, label, placeholder, maxLength, heading = false, multiline = false, onSave }: { value: string; label: string; placeholder?: string; maxLength: number; heading?: boolean; multiline?: boolean; onSave: (value: string) => Promise<boolean> }) {
  const t = useTaskText(), [draft, setDraft] = useState<string | null>(null), closing = useRef(false);
  const finish = async (saveIt: boolean) => {
    if (draft === null || closing.current) return;
    const next = draft.trim();
    if (!saveIt || next === value || (heading && !next)) { setDraft(null); return; }
    closing.current = true; const saved = await onSave(next); closing.current = false;
    if (saved) setDraft(null);
  };
  if (draft === null) {
    const button = <button type="button" className={'tb-editable' + (value ? '' : ' tb-faint')} aria-label={t('editField', { field: label, value: value || (placeholder ?? '') })} onClick={() => setDraft(value)}>{value || placeholder}</button>;
    return heading ? <h2 className="tb-panel-title">{button}</h2> : multiline ? <div className="tb-description">{button}</div> : button;
  }
  const shared = { autoFocus: true, 'aria-label': label, maxLength, value: draft, placeholder, onBlur: () => void finish(true),
    onKeyDown: (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); void finish(false); } else if (event.key === 'Enter' && !event.nativeEvent.isComposing && (!multiline || event.ctrlKey || event.metaKey)) { event.preventDefault(); void finish(true); } } };
  return multiline ? <textarea className="tb-input" rows={5} {...shared} onChange={event => setDraft(event.target.value)} /> : <input className={'tb-input' + (heading ? ' tb-input-title' : '')} {...shared} onChange={event => setDraft(event.target.value)} />;
}

function AddSubtask({ busy, onAdd }: { busy: boolean; onAdd: (title: string) => Promise<boolean> }) {
  const t = useTaskText(), [open, setOpen] = useState(false), [title, setTitle] = useState('');
  if (!open) return <button type="button" className="tb-add" onClick={() => setOpen(true)}><Plus aria-hidden />{t('addSubtask')}</button>;
  return <form className="tb-inline" onSubmit={event => { event.preventDefault(); if (title.trim()) void onAdd(title.trim()).then(saved => { if (saved) setTitle(''); }); }}>
    <input className="tb-input" autoFocus maxLength={300} aria-label={t('subtaskTitle')} placeholder={t('subtaskPlaceholder')} value={title} onChange={event => setTitle(event.target.value)} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); setOpen(false); } }} />
    <button type="submit" className="tb-button tb-dark" disabled={busy || !title.trim()}>{t('add')}</button><button type="button" className="tb-button" onClick={() => { setOpen(false); setTitle(''); }}>{t('cancel')}</button></form>;
}

function UploadButton({ label, busy, onFiles, icon = false }: { label: string; busy: boolean; onFiles: (files: FileList | null) => void; icon?: boolean }) {
  return <label className={icon ? 'tb-icon' : 'tb-button'} title={icon ? label : undefined} data-disabled={busy ? '' : undefined}><Paperclip aria-hidden />{icon ? <span className="sr-only">{label}</span> : label}
    <input type="file" multiple disabled={busy} onChange={event => { onFiles(event.target.files); event.target.value = ''; }} /></label>;
}

type UpdateProps = { task: TaskDetail; members: TaskPerson[]; busy: boolean; act: Act; upload: (files: FileList | null) => Promise<TaskAttachment[]>; openFile: (file: TaskAttachment) => void };

function Updates({ task, members, busy, act, upload, openFile }: UpdateProps) {
  const t = useTaskText(), [threads, setThreads] = useState<Set<string>>(new Set());
  const top = task.comments.filter(comment => !comment.parentId).reverse();
  const entry = (comment: TaskComment, replies: TaskComment[] | null) => {
    const files = task.attachments.filter(file => file.commentId === comment.id), open = threads.has(comment.id);
    const author = { id: comment.authorId ?? comment.author, name: comment.author };
    const toggle = () => setThreads(current => { const next = new Set(current); if (open) next.delete(comment.id); else next.add(comment.id); return next; });
    return <li key={comment.id}><Avatar person={author} /><div>
      <p className="tb-update-head"><strong>{shortName(comment.author)}</strong><time dateTime={comment.createdAt} title={fmtStamp(comment.createdAt)}>{ago(comment.createdAt)}</time></p>
      <p className="tb-update-body">{mentionParts(comment.body, members).map((part, index) => part.person ? <b key={index}>@{shortName(part.person.name)}</b> : part.text)}</p>
      {files.length > 0 && <p className="tb-update-files">{files.map(file => <button type="button" key={file.id} className="tb-link-chip" onClick={() => openFile(file)}><Paperclip aria-hidden /><span>{file.name}</span></button>)}</p>}
      <p className="tb-reactions">{comment.reactions.map(reaction => <button type="button" key={reaction.emoji} aria-pressed={reaction.mine} disabled={busy} title={reaction.names.join(', ')} aria-label={`${reaction.emoji} ${reaction.names.join(', ')}`} onClick={() => void act('react', { id: comment.id, emoji: reaction.emoji })}>{reaction.emoji} {reaction.names.length}</button>)}
        <EmojiMenu label={t('addReaction')} disabled={busy} onPick={emoji => void act('react', { id: comment.id, emoji })}><SmilePlus aria-hidden /></EmojiMenu></p>
      {replies && <>{!open && <button type="button" className="tb-thread" onClick={toggle} aria-expanded={false}>{replies.length ? <><Avatars people={[...new Map(replies.map(reply => [reply.authorId ?? reply.author, { id: reply.authorId ?? reply.author, name: reply.author }])).values()]} /><b>{t('replies', { count: replies.length })}</b><small>{t('lastReply', { when: ago(replies.at(-1)!.createdAt) })}</small></> : <b>{t('reply')}</b>}</button>}
        {open && <div className="tb-replies">{replies.length > 0 && <ul>{replies.map(reply => entry(reply, null))}</ul>}
          <Composer task={task} members={members} busy={busy} act={act} upload={upload} parentId={comment.id} onClose={toggle} /></div>}</>}
    </div></li>;
  };
  return <><Composer task={task} members={members} busy={busy} act={act} upload={upload} />
    {top.length ? <ul className="tb-updates">{top.map(comment => entry(comment, task.comments.filter(reply => reply.parentId === comment.id)))}</ul> : <p className="tb-muted">{t('noUpdates')}</p>}</>;
}

function EmojiMenu({ label, onPick, children, disabled }: { label: string; onPick: (emoji: string) => void; children: React.ReactNode; disabled?: boolean }) {
  return <DropdownMenu><DropdownMenuTrigger className="tb-icon" aria-label={label} title={label} disabled={disabled}>{children}</DropdownMenuTrigger>
    <DropdownMenuContent align="start" className="tb-menu tb-emoji-menu">{TASK_REACTIONS.map(emoji => <DropdownMenuItem key={emoji} onSelect={() => onPick(emoji)}>{emoji}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>;
}

function Composer({ task, members, busy, act, upload, parentId, onClose }: Omit<UpdateProps, 'openFile'> & { parentId?: string; onClose?: () => void }) {
  const t = useTaskText(), [body, setBody] = useState(''), [files, setFiles] = useState<TaskAttachment[]>([]), [active, setActive] = useState(0), [dismissed, setDismissed] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null), [caret, setCaret] = useState(0);
  const query = dismissed ? null : /(?:^|\s)@([\p{L}\p{N}'-]*)$/u.exec(body.slice(0, caret))?.[1] ?? null;
  const people = query === null ? [] : members.filter(member => member.name.toLocaleLowerCase().split(/\s+/).some(part => part.startsWith(query.toLocaleLowerCase()))).slice(0, 6), current = Math.min(active, people.length - 1);
  const insert = (text: string, replace = 0) => {
    const at = field.current?.selectionStart ?? body.length, next = body.slice(0, at - replace) + text + body.slice(at), position = at - replace + text.length;
    setBody(next); setCaret(position); setDismissed(false);
    requestAnimationFrame(() => { field.current?.focus(); field.current?.setSelectionRange(position, position); });
  };
  const mention = (person: TaskPerson) => insert(`@${person.name} `, (query?.length ?? 0) + 1);
  const send = async () => {
    if (!body.trim() || busy) return;
    const mentions = [...new Set(mentionParts(body, members).flatMap(part => part.person ? [part.person.id] : []))];
    const kept = files.filter(file => task.attachments.some(item => item.id === file.id)).map(file => file.id);
    if (await act('comment', { body: body.trim(), mentions, files: kept, ...(parentId && { parentId }) })) { setBody(''); setFiles([]); }
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (people.length && ['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(event.key)) {
      event.preventDefault(); event.stopPropagation();
      if (event.key === 'Escape') setDismissed(true);
      else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') setActive((current + (event.key === 'ArrowDown' ? 1 : people.length - 1)) % people.length);
      else mention(people[current]);
    } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void send(); }
    else if (event.key === 'Escape' && onClose && !body) { event.stopPropagation(); onClose(); }
  };
  const list = 'tb-people-' + (parentId ?? 'new');
  return <div className="tb-composer"><textarea ref={field} rows={parentId ? 1 : 2} maxLength={5000} autoFocus={Boolean(parentId)} aria-label={t(parentId ? 'writeReply' : 'writeUpdate')} placeholder={t(parentId ? 'writeReply' : 'writeUpdate')} value={body}
    role="combobox" aria-expanded={people.length > 0} aria-controls={list} aria-autocomplete="list" aria-activedescendant={people.length ? list + current : undefined}
    onChange={event => { setBody(event.target.value); setCaret(event.target.selectionStart); setActive(0); setDismissed(false); }} onSelect={event => setCaret(event.currentTarget.selectionStart)} onKeyDown={onKeyDown} />
    {people.length > 0 && <ul id={list} role="listbox" aria-label={t('mention')} className="tb-mentions">{people.map((person, index) => <li key={person.id} id={list + index} role="option" aria-selected={index === current} onMouseDown={event => { event.preventDefault(); mention(person); }}><Avatar person={person} />{person.name}</li>)}</ul>}
    {files.length > 0 && <p className="tb-update-files">{files.map(file => <span key={file.id} className="tb-link-chip"><Paperclip aria-hidden /><span>{file.name}</span></span>)}</p>}
    <footer><button type="button" className="tb-icon" aria-label={t('mention')} title={t('mention')} onClick={() => insert(body && !/\s$/.test(body.slice(0, field.current?.selectionStart ?? body.length)) ? ' @' : '@')}><AtSign aria-hidden /></button>
      <UploadButton icon label={t('uploadFiles')} busy={busy} onFiles={picked => void upload(picked).then(added => setFiles(list => [...list, ...added]))} />
      <EmojiMenu label={t('emoji')} onPick={emoji => insert(emoji)}><Smile aria-hidden /></EmojiMenu>
      {onClose && <button type="button" className="tb-button" onClick={onClose}>{t('close')}</button>}
      <button type="button" className="tb-button tb-dark" disabled={busy || !body.trim()} onClick={() => void send()}>{t('send')}</button></footer></div>;
}
