import { useState, type KeyboardEvent, type RefObject } from 'react';
import { CornerDownLeft, Plus } from 'lucide-react';
import { weekdayLabel } from '../../../i18n/i18n';
import { TASK_PRIORITIES, type TaskPriority } from '../../../lib/adminTasks';
import { parseQuickAdd } from '../../../lib/tasksBoard';
import { fmtDate, shortName, taskText, useTaskText } from './parts';
import type { NewTask, TaskWorkspace } from './useTaskWorkspace';

const localWords = () => ({
  today: taskText('today'), tomorrow: taskText('tomorrow'),
  weekdays: [6, 0, 1, 2, 3, 4, 5].map(index => weekdayLabel(index, 'long')),
  priorities: Object.fromEntries(TASK_PRIORITIES.map(level => [level, taskText('priority_' + level)])) as Record<TaskPriority, string>,
});

/** One line that becomes a task: a title, then optionally @person, a day at the end, and !priority. It shows what it understood before saving. */
function useQuickAdd(workspace: TaskWorkspace, today: string, defaults: Partial<NewTask>, onDone?: () => void) {
  const [text, setText] = useState(''), [saving, setSaving] = useState(false);
  const parsed = parseQuickAdd(text, workspace.members, today, localWords());
  const submit = async () => {
    if (!parsed.title || saving) return;
    setSaving(true);
    const saved = await workspace.create({ ...defaults, title: parsed.title, ...(parsed.owners.length && { assignees: parsed.owners.map(person => person.id) }), ...(parsed.dueOn && { dueOn: parsed.dueOn }), ...(parsed.priority && { priority: parsed.priority }) });
    setSaving(false);
    if (saved) { setText(''); onDone?.(); } // on failure the line stays, so nothing typed is lost
  };
  const understood = [parsed.owners.map(person => shortName(person.name)).join(', '), parsed.dueOn && fmtDate(parsed.dueOn, { weekday: 'short', day: 'numeric', month: 'short' }), parsed.priority && taskText('priority_' + parsed.priority)].filter(Boolean).join(' · ');
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter') { event.preventDefault(); void submit(); }
    else if (event.key === 'Escape' && onDone) { event.stopPropagation(); onDone(); }
  };
  return { text, setText, saving, submit, understood, onKeyDown, ready: Boolean(parsed.title) };
}

export function QuickAdd({ workspace, today, inputRef }: { workspace: TaskWorkspace; today: string; inputRef: RefObject<HTMLInputElement | null> }) {
  const t = useTaskText(), add = useQuickAdd(workspace, today, {});
  return <div className="tb-quick"><Plus aria-hidden />
    <input ref={inputRef} aria-label={t('quickAdd')} placeholder={t('quickAddExample')} maxLength={260} value={add.text} disabled={add.saving} onChange={event => add.setText(event.target.value)} onKeyDown={add.onKeyDown} />
    {add.understood && <em aria-live="polite">{add.understood}</em>}
    <button type="button" className="tb-key" disabled={!add.ready || add.saving} onClick={() => void add.submit()}><CornerDownLeft aria-hidden />{t('enterKey')}</button></div>;
}

export function AddTask({ workspace, today, defaults, label, startOpen = false, onClose }: { workspace: TaskWorkspace; today: string; defaults: Partial<NewTask>; label?: string; startOpen?: boolean; onClose?: () => void }) {
  const t = useTaskText(), [open, setOpen] = useState(startOpen), close = () => { setOpen(false); onClose?.(); }, add = useQuickAdd(workspace, today, defaults, close);
  if (!open) return <button type="button" className="tb-add" onClick={() => setOpen(true)}><Plus aria-hidden />{label ?? t('addTask')}</button>;
  return <div className="tb-add-open"><input autoFocus aria-label={label ?? t('addTask')} placeholder={t('titleField')} maxLength={260} value={add.text} disabled={add.saving} onChange={event => add.setText(event.target.value)} onKeyDown={add.onKeyDown} />
    {add.understood && <em aria-live="polite">{add.understood}</em>}
    <span><button type="button" className="tb-button tb-dark" disabled={!add.ready || add.saving} onClick={() => void add.submit()}>{t('add')}</button><button type="button" className="tb-button" onClick={close}>{t('cancel')}</button></span></div>;
}
