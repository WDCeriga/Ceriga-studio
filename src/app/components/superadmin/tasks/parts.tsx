import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Check, ChevronDown, Link2 } from 'lucide-react';
import { activeLocale, translateInterface, translateInterfaceLabel, useCerigaTranslation, type TranslationKey } from '../../../i18n/i18n';
import { TASK_PRIORITIES, TASK_STATUSES, type TaskLinks, type TaskPerson, type TaskPriority, type TaskStatus } from '../../../lib/adminTasks';
import { addDays } from '../../../lib/tasksBoard';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '../../ui/popover';

/** Text of the Tasks pages. Keys live in the `adminTasks` section of every language file. */
export const taskText = (key: string, options?: Record<string, unknown>) => translateInterface(('adminTasks.' + key) as TranslationKey, options);
export function useTaskText() { useCerigaTranslation(); return taskText; }

const KNOWN_ERRORS: [RegExp, string][] = [
  [/prerequisite tasks before/, 'error_prerequisites'], [/on or after the start date|admin_tasks_dates_check/, 'dateOrder'], [/deadline (for a repeating task|to send reminders)/i, 'error_needsDeadline'],
  [/changed by someone else/, 'error_changed'], [/Task not found/, 'error_notFound'], [/up to 20 saved views/, 'error_viewLimit'], [/Task access denied/, 'error_access'],
];
/** Says what went wrong in the person's language; anything unexpected keeps the message it came with. */
export function taskError(cause: unknown) {
  const text = cause instanceof Error ? cause.message : '';
  const known = KNOWN_ERRORS.find(([pattern]) => pattern.test(text));
  return known ? taskText(known[1]) : text ? translateInterfaceLabel(text) : taskText('genericError');
}

export const fmtDate = (date: string, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) => new Date(date.length === 10 ? date + 'T12:00:00Z' : date).toLocaleDateString(activeLocale(), { timeZone: date.length === 10 ? 'UTC' : undefined, ...options });
export const fmtStamp = (iso: string) => `${fmtDate(iso)}, ${new Date(iso).toLocaleTimeString(activeLocale(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}`;
export const dueLabel = (date: string | null, today: string) => !date ? taskText('noDate') : date === today ? taskText('today') : fmtDate(date, { day: 'numeric', month: 'short', ...(date.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }) });
export const fileSize = (bytes: number) => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
export const shortName = (name: string) => { const [first, ...rest] = name.trim().split(/\s+/); return rest.length ? `${first} ${rest.at(-1)![0]}.` : first; };
export function ago(iso: string, now = Date.now()) {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000)), format = new Intl.RelativeTimeFormat(activeLocale(), { numeric: 'auto', style: 'narrow' });
  return minutes < 60 ? format.format(-minutes, 'minute') : minutes < 1440 ? format.format(-Math.round(minutes / 60), 'hour') : minutes < 10080 ? format.format(-Math.round(minutes / 1440), 'day') : fmtDate(iso);
}

const initials = (name: string) => { const words = name.trim().split(/\s+/); return ((words[0]?.[0] ?? '?') + (words.length > 1 ? words.at(-1)![0] : words[0]?.[1] ?? '')).toLocaleUpperCase(); };
const colourOf = (id: string) => [...id].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7) % 8;
export function Avatar({ person }: { person: TaskPerson }) { return <span className="tb-avatar" data-colour={colourOf(person.id)} title={person.name} aria-hidden>{initials(person.name)}</span>; }
export function Avatars({ people, max = 3 }: { people: TaskPerson[]; max?: number }) {
  return <span className="tb-avatars">{people.slice(0, max).map(person => <Avatar key={person.id} person={person} />)}
    {people.length > max && <span className="tb-avatar tb-avatar-more" aria-hidden>+{people.length - max}</span>}
    <span className="sr-only">{people.length ? people.map(person => person.name).join(', ') : taskText('unassigned')}</span></span>;
}

export function StatusPill({ status }: { status: TaskStatus }) { const t = useTaskText(); return <span className="tb-pill" data-status={status}>{t('status_' + status)}</span>; }
export function PriorityPill({ priority }: { priority: TaskPriority }) { const t = useTaskText(); return <span className="tb-pill" data-priority={priority}>{t('priority_' + priority)}</span>; }

export function LinkChips({ links, first = false }: { links: TaskLinks; first?: boolean }) {
  const all = [links.order && { id: links.order.id, to: '/superadmin/orders/' + links.order.id, label: first ? links.order.label.split(' · ')[0] : links.order.label },
    links.manufacturer && { id: links.manufacturer.id, to: '/superadmin/manufacturers/' + links.manufacturer.id, label: links.manufacturer.label },
    links.customer && { id: links.customer.id, to: '/superadmin/users/' + links.customer.id, label: links.customer.label }].filter((link): link is { id: string; to: string; label: string } => Boolean(link));
  const shown = first ? all.slice(0, 1) : all;
  if (!shown.length) return null;
  return <span className="tb-links">{shown.map(link => <Link key={link.to} className="tb-link-chip" to={link.to} onClick={event => event.stopPropagation()} title={first ? all.map(item => item.label).join(' · ') : link.label}><Link2 aria-hidden /><span>{link.label}</span></Link>)}
    {all.length > shown.length && <small>+{all.length - shown.length}</small>}</span>;
}

/* ── Menus that change one field. The trigger is whatever the page shows for that field. ── */
export function StatusMenu({ value, onPick, children, label, className = 'tb-cell-button', disabled }: { value?: TaskStatus; onPick: (status: TaskStatus) => void; children: ReactNode; label: string; className?: string; disabled?: boolean }) {
  return <DropdownMenu><DropdownMenuTrigger className={className} aria-label={label} disabled={disabled}>{children}</DropdownMenuTrigger>
    <DropdownMenuContent align="start" className="tb-menu">{TASK_STATUSES.map(status => <DropdownMenuItem key={status} onSelect={() => { if (status !== value) onPick(status); }}><StatusPill status={status} />{status === value && <Check aria-hidden />}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>;
}
export function PriorityMenu({ value, onPick, children, label, className = 'tb-cell-button', disabled }: { value?: TaskPriority; onPick: (priority: TaskPriority) => void; children: ReactNode; label: string; className?: string; disabled?: boolean }) {
  return <DropdownMenu><DropdownMenuTrigger className={className} aria-label={label} disabled={disabled}>{children}</DropdownMenuTrigger>
    <DropdownMenuContent align="start" className="tb-menu">{[...TASK_PRIORITIES].reverse().map(priority => <DropdownMenuItem key={priority} onSelect={() => { if (priority !== value) onPick(priority); }}><PriorityPill priority={priority} />{priority === value && <Check aria-hidden />}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>;
}
/** Ticks several people, then saves once when the menu closes. */
export function OwnersMenu({ value, members, onPick, children, label, className = 'tb-cell-button', single = false, disabled }: { value: TaskPerson[]; members: TaskPerson[]; onPick: (ids: string[]) => void; children: ReactNode; label: string; className?: string; single?: boolean; disabled?: boolean }) {
  const t = useTaskText(), [draft, setDraft] = useState<string[] | null>(null), current = value.map(person => person.id), chosen = draft ?? current;
  return <DropdownMenu onOpenChange={open => {
    if (open) setDraft(current);
    else { if (draft && [...draft].sort().join() !== [...current].sort().join()) onPick(draft); setDraft(null); }
  }}><DropdownMenuTrigger className={className} aria-label={label} disabled={disabled}>{children}</DropdownMenuTrigger>
    <DropdownMenuContent align="start" className="tb-menu tb-people-menu">
      {!members.length && <p className="tb-menu-note">{t('noResults')}</p>}
      {members.map(member => <DropdownMenuCheckboxItem key={member.id} checked={chosen.includes(member.id)} onSelect={event => { if (!single) event.preventDefault(); }}
        onCheckedChange={on => setDraft(single ? on ? [member.id] : [] : on ? [...chosen, member.id] : chosen.filter(id => id !== member.id))}><Avatar person={member} /><span>{member.name}</span></DropdownMenuCheckboxItem>)}
    </DropdownMenuContent></DropdownMenu>;
}
export function DueMenu({ value, today, onPick, children, label, className = 'tb-cell-button', clear = true, disabled }: { /** Leave out when several tasks with different dates are changed at once. */ value?: string | null; today: string; onPick: (date: string) => void; children: ReactNode; label: string; className?: string; clear?: boolean; disabled?: boolean }) {
  const t = useTaskText(), [open, setOpen] = useState(false), [date, setDate] = useState('');
  const pick = (next: string) => { setOpen(false); if (value === undefined || next !== (value ?? '')) onPick(next); };
  return <Popover open={open} onOpenChange={next => { setOpen(next); if (next) setDate(value ?? ''); }}><PopoverTrigger className={className} aria-label={label} disabled={disabled}>{children}</PopoverTrigger>
    <PopoverContent align="start" className="tb-menu tb-due-menu" aria-label={label}>
      {[[today, 'today'], [addDays(today, 1), 'tomorrow'], [addDays(today, 7), 'inOneWeek']].map(([day, key]) => <button type="button" key={key} onClick={() => pick(day)}><span>{t(key)}</span><small>{fmtDate(day, { weekday: 'short', day: 'numeric', month: 'short' })}</small></button>)}
      {clear && value !== null && <button type="button" onClick={() => pick('')}><span>{t('noDate')}</span></button>}
      <form onSubmit={event => { event.preventDefault(); if (date) pick(date); }}><input type="date" min="2020-01-01" max="2099-12-31" aria-label={t('pickDate')} value={date} onChange={event => setDate(event.target.value)} /><button type="submit" className="tb-button tb-dark" disabled={!date}>{t('setDate')}</button></form>
    </PopoverContent></Popover>;
}

/** Filter chip: a native select underneath, so keyboard, phone and screen reader all work. */
export function FilterSelect({ label, value, onChange, options, icon, always = false }: { label: string; value: string; onChange: (value: string) => void; options: { value: string; label: string }[]; icon?: ReactNode; /** Always has a value, shown after the label. */ always?: boolean }) {
  const t = useTaskText(), chosen = options.find(option => option.value === value)?.label;
  return <label className="tb-filter" data-set={value && !always ? '' : undefined}>{icon}<span aria-hidden>{always ? `${label}: ${chosen ?? ''}` : chosen ?? label}</span><ChevronDown aria-hidden />
    <select aria-label={label} value={value} onChange={event => onChange(event.target.value)}>{!always && <option value="">{t('anyOption', { label })}</option>}
      {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>;
}
export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return <button type="button" role="switch" className="tb-toggle" aria-checked={checked} onClick={() => onChange(!checked)}><i aria-hidden />{label}</button>;
}
