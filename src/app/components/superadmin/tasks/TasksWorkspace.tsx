import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { Archive, CalendarDays, Check, ChevronDown, Columns3, Copy, ListFilter, MoveVertical, Plus, Search, Table2, Users, X } from 'lucide-react';
import { deleteTaskView, saveTaskView, TASK_PRIORITIES, TASK_STATUSES } from '../../../lib/adminTasks';
import { DUE_FILTERS, filterTasks, GROUPS, groupTasks, VIEWS, visibleTasks, type CalendarSpan, type DueFilter, type GroupBy, type TaskFilters, type TaskView } from '../../../lib/tasksBoard';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '../../ui/popover';
import { Avatars, DueMenu, FilterSelect, fmtDate, OwnersMenu, StatusMenu, Toggle, useTaskText } from './parts';
import { QuickAdd } from './QuickAdd';
import { TaskCalendar } from './TaskCalendar';
import { TaskColumns } from './TaskColumns';
import { TaskPanel } from './TaskPanel';
import { groupLabel, TaskTable } from './TaskTable';
import { TaskWorkload } from './TaskWorkload';
import { useTaskWorkspace } from './useTaskWorkspace';
import './tasks-board.css';

const ICONS = { table: Table2, board: Columns3, calendar: CalendarDays, workload: Users };
const pick = <T extends string>(value: string | null, allowed: readonly T[], fallback: T) => allowed.includes(value as T) ? value as T : fallback;
const MY_OVERDUE = { mine: '1', due: 'overdue' };

/** The Tasks page: one set of tasks and filters, shown as a table, board, calendar or workload. The address holds the view, so a link or the Back button restores it. */
export function TasksWorkspace() {
  const t = useTaskText(), workspace = useTaskWorkspace(), { data, members } = workspace;
  const [params, setParams] = useSearchParams(), [selection, setSelection] = useState<Set<string>>(new Set());
  const search = useRef<HTMLInputElement>(null), quick = useRef<HTMLInputElement>(null), lastOpened = useRef<HTMLElement | null>(null);
  const view = pick<TaskView>(params.get('view'), VIEWS, 'table'), by = view === 'board' ? pick<GroupBy>(params.get('columns'), ['status', 'priority', 'owner'], 'status') : pick<GroupBy>(params.get('group'), GROUPS, 'deadline');
  const span = pick<CalendarSpan>(params.get('span'), ['month', 'week'], 'month'), openId = params.get('task');
  const filters: TaskFilters = { search: params.get('q') ?? '', owner: params.get('owner') ?? '', status: pick(params.get('status'), ['', ...TASK_STATUSES], ''), priority: pick(params.get('priority'), ['', ...TASK_PRIORITIES], ''),
    due: pick<DueFilter>(params.get('due'), ['', ...DUE_FILTERS], ''), mine: params.get('mine') === '1', hideDone: params.has('done') ? params.get('done') === 'hide' : view === 'table' || view === 'workload' };
  const today = data?.today ?? new Date().toISOString().slice(0, 10), anchor = /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') ?? '') ? params.get('date')! : today;

  const change = useCallback((next: Record<string, string>, push = false) => setParams(previous => {
    const result = new URLSearchParams(previous);
    for (const [key, value] of Object.entries(next)) if (value) result.set(key, value); else result.delete(key);
    return result;
  }, { replace: !push, preventScrollReset: true }), [setParams]);
  const open = useCallback((id: string) => { lastOpened.current = document.activeElement as HTMLElement | null; change({ task: id }, true); }, [change]);
  const close = useCallback(() => { change({ task: '' }); requestAnimationFrame(() => lastOpened.current?.focus?.()); }, [change]);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); search.current?.focus(); search.current?.select(); } };
    window.addEventListener('keydown', shortcut); return () => window.removeEventListener('keydown', shortcut);
  }, []);

  const matching = filterTasks(data?.rows ?? [], filters, data?.me ?? '', today), rows = visibleTasks(matching, filters);
  const groups = groupTasks(matching, by, filters, today, members);
  const filterKeys = ['q', 'owner', 'status', 'priority', 'due', 'mine'], filtered = filterKeys.some(key => params.get(key));
  const clear = () => change(Object.fromEntries(filterKeys.map(key => [key, ''])));
  // Only tasks on screen can be picked, so a bulk change never touches something the filters hide.
  const onScreen = view === 'table' || view === 'board' ? new Set(groups.flatMap(group => group.rows.map(row => row.id))) : new Set<string>();
  const selected = new Set([...selection].filter(id => onScreen.has(id))), chosen = [...selected];
  const onSelect = (ids: string[], on: boolean) => setSelection(current => { const next = new Set([...current].filter(id => onScreen.has(id))); for (const id of ids) if (on) next.add(id); else next.delete(id); return next; });
  const bulk = async (work: Promise<unknown>) => { if (await work !== false) setSelection(new Set()); };
  const shared = { workspace, today, openId, onOpen: open, selected, onSelect };

  const counts = data?.counts;
  const pills: [string, number | undefined, boolean, () => void][] = [
    ['pillOverdue', counts?.overdue, filters.due === 'overdue', () => change({ due: filters.due === 'overdue' ? '' : 'overdue', status: '' })],
    ['pillWeek', counts?.dueSoon, filters.due === 'week', () => change({ due: filters.due === 'week' ? '' : 'week', status: '' })],
    ['pillOpen', counts?.open, false, () => change({ due: '', status: '', done: 'hide' })],
    ['pillDone', counts?.completed30, filters.status === 'done', () => change({ due: '', status: filters.status === 'done' ? '' : 'done' })],
  ];
  const online = (data?.online ?? []).flatMap(id => members.find(member => member.id === id) ?? []);

  const head = <><p className="tb-crumb">{t('breadcrumb')}</p>
    <header className="tb-head"><h1>{t('title')}</h1>
      <div className="tb-counts">{pills.map(([key, value, active, apply], index) => <button type="button" key={key} data-alert={!index && value ? '' : undefined} aria-pressed={active} onClick={apply}>{value === undefined ? t(key, { count: 0 }).replace('0', '–') : <Counted text={t(key, { count: value })} />}</button>)}</div>
      <div className="tb-head-actions">{online.length > 0 && <span className="tb-online"><Avatars people={online} />{t('online', { count: online.length })}</span>}
        <span className="tb-new"><Link to="/superadmin/tasks/new"><Plus aria-hidden />{t('newTask')}</Link>
          <DropdownMenu><DropdownMenuTrigger aria-label={t('moreWays')}><ChevronDown aria-hidden /></DropdownMenuTrigger><DropdownMenuContent align="end" className="tb-menu">
            <DropdownMenuItem onSelect={() => { change({ view: 'table' }); setTimeout(() => quick.current?.focus(), 60); }}>{t('quickAdd')}</DropdownMenuItem>
            <DropdownMenuItem asChild><Link to="/superadmin/tasks/new?repeat=week">{t('newRepeating')}</Link></DropdownMenuItem></DropdownMenuContent></DropdownMenu></span></div></header></>;

  if (!data) return <div className="tb">{head}{workspace.error
    ? <div className="tb-error" role="alert"><p>{workspace.error}</p><button type="button" className="tb-button" onClick={() => void workspace.refresh()}>{t('tryAgain')}</button></div>
    : <p className="tb-loading" role="status">{t('loading')}</p>}</div>;

  const empty = filtered ? <div className="tb-empty"><h2>{t('noMatches')}</h2><p>{t('noMatchesNote')}</p><button type="button" className="tb-button" onClick={clear}>{t('clearFilters')}</button></div>
    : <div className="tb-empty"><h2>{t('empty')}</h2><p>{t('emptyNote')}</p></div>;
  const moves = groups.filter(group => group.set);

  return <div className="tb" aria-busy={workspace.busy} data-panel={openId ? '' : undefined}>{head}
    <nav className="tb-views" aria-label={t('views')}>{VIEWS.map(item => { const Icon = ICONS[item]; return <button type="button" key={item} aria-current={item === view ? 'page' : undefined} onClick={() => change({ view: item === 'table' ? '' : item, done: '' }, true)}><Icon aria-hidden />{t('view_' + item)}</button>; })}
      <SavedViews params={params} onApply={saved => setParams(new URLSearchParams(saved))} workspace={workspace} /></nav>
    {workspace.error && <div className="tb-error" role="alert"><p>{t('staleError')} {workspace.error}</p><button type="button" className="tb-button" onClick={() => void workspace.refresh()}>{t('tryAgain')}</button></div>}
    {data.total > data.rows.length && <p className="tb-muted" role="status">{t('tooMany', { shown: data.rows.length, total: data.total })}</p>}
    <div className="tb-filters">
      <label className="tb-search"><Search aria-hidden /><input ref={search} type="search" maxLength={100} aria-label={t('searchLabel')} placeholder={t('searchPlaceholder')} value={filters.search} onChange={event => change({ q: event.target.value })} /><kbd aria-hidden>{/Mac|iP/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</kbd></label>
      <FilterSelect label={t('owner')} value={filters.owner} onChange={owner => change({ owner })} options={[...members.map(member => ({ value: member.id, label: member.name })), { value: 'none', label: t('unassigned') }]} />
      <FilterSelect label={t('status')} value={filters.status} onChange={status => change({ status })} options={TASK_STATUSES.map(value => ({ value, label: t('status_' + value) }))} />
      <FilterSelect label={t('priority')} value={filters.priority} onChange={priority => change({ priority })} options={[...TASK_PRIORITIES].reverse().map(value => ({ value, label: t('priority_' + value) }))} />
      <FilterSelect label={t('dueDate')} value={filters.due} onChange={due => change({ due })} options={DUE_FILTERS.map(value => ({ value, label: t('bucket_' + value) }))} />
      {view === 'table' && <FilterSelect always icon={<ListFilter aria-hidden />} label={t('group')} value={by} onChange={group => change({ group: group === 'deadline' ? '' : group })} options={GROUPS.map(value => ({ value, label: t('group_by_' + value) }))} />}
      {view === 'board' && <FilterSelect always icon={<Columns3 aria-hidden />} label={t('columns')} value={by} onChange={columns => change({ columns: columns === 'status' ? '' : columns })} options={(['status', 'priority', 'owner'] as const).map(value => ({ value, label: t('group_by_' + value) }))} />}
      {view === 'calendar' && <FilterSelect always icon={<CalendarDays aria-hidden />} label={t('show')} value={span} onChange={next => change({ span: next === 'month' ? '' : next })} options={(['month', 'week'] as const).map(value => ({ value, label: t('span_' + value) }))} />}
      {filtered && <button type="button" className="tb-text-link" onClick={clear}>{t('clearFilters')}</button>}
      <span className="tb-toggles"><Toggle label={t('mineOnly')} checked={filters.mine} onChange={on => change({ mine: on ? '1' : '' })} />{view !== 'workload' && <Toggle label={t('hideDone')} checked={filters.hideDone} onChange={on => change({ done: on ? 'hide' : 'show' })} />}</span>
    </div>
    {view === 'table' && <section className="tb-sheet"><QuickAdd workspace={workspace} today={today} inputRef={quick} />{groups.some(group => group.rows.length) ? <TaskTable groups={groups} by={by} {...shared} /> : empty}</section>}
    {view === 'board' && (filtered && !groups.some(group => group.rows.length) ? <section className="tb-sheet">{empty}</section> : <TaskColumns groups={groups} by={by as Exclude<GroupBy, 'deadline'>} {...shared} />)}
    {view === 'calendar' && <TaskCalendar rows={rows} span={span} anchor={anchor} onAnchor={date => change({ date: date === today ? '' : date })} {...shared} />}
    {view === 'workload' && <section className="tb-sheet"><TaskWorkload rows={matching} onPerson={(owner, due) => change({ view: '', owner, due }, true)} {...shared} /></section>}

    {chosen.length > 0 && <div className="tb-bulk" role="toolbar" aria-label={t('selectedCount', { count: chosen.length })}><strong role="status"><b>{chosen.length}</b>{t('selected')}</strong>
      <StatusMenu className="tb-bulk-button" label={t('status')} disabled={workspace.busy} onPick={status => void bulk(workspace.change(chosen, { status }))}><Check aria-hidden />{t('status')}</StatusMenu>
      <OwnersMenu className="tb-bulk-button" label={t('assign')} disabled={workspace.busy} value={[]} members={members} onPick={addAssignees => void bulk(workspace.change(chosen, { addAssignees }))}><Users aria-hidden />{t('assign')}</OwnersMenu>
      <DueMenu className="tb-bulk-button" label={t('dueDate')} disabled={workspace.busy} today={today} onPick={dueOn => void bulk(workspace.change(chosen, { dueOn }))}><CalendarDays aria-hidden />{t('dueDate')}</DueMenu>
      {moves.length > 0 && <DropdownMenu><DropdownMenuTrigger className="tb-bulk-button" disabled={workspace.busy}><MoveVertical aria-hidden />{t('moveToGroup')}</DropdownMenuTrigger><DropdownMenuContent className="tb-menu">{moves.map(group => <DropdownMenuItem key={group.key} onSelect={() => void bulk(workspace.change(chosen, group.set!))}>{groupLabel(by, group, t, members)}{by === 'deadline' && group.set!.dueOn && <small>{fmtDate(group.set!.dueOn, { weekday: 'short', day: 'numeric', month: 'short' })}</small>}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>}
      <button type="button" className="tb-bulk-button" disabled={workspace.busy} onClick={() => void bulk(workspace.duplicate(chosen))}><Copy aria-hidden />{t('duplicate')}</button>
      <button type="button" className="tb-bulk-button" disabled={workspace.busy} onClick={() => void bulk(workspace.archive(chosen))}><Archive aria-hidden />{t('archive')}</button>
      <button type="button" className="tb-bulk-button" aria-label={t('clearSelection')} onClick={() => setSelection(new Set())}><X aria-hidden /></button></div>}

    {openId && <TaskPanel variant="panel" id={openId} members={members} today={today} version={workspace.changes} onClose={close} onChanged={workspace.refresh} onDuplicate={id => void workspace.duplicate([id])} onArchive={id => { close(); void workspace.archive([id]); }} />}
  </div>;
}

/** Puts the number of a translated count in bold, wherever the language places it. */
function Counted({ text }: { text: string }) {
  const found = /[\d., ]*\d/.exec(text);
  return found ? <>{text.slice(0, found.index)}<b>{found[0]}</b>{text.slice(found.index + found[0].length)}</> : <>{text}</>;
}

function SavedViews({ params, onApply, workspace }: { params: URLSearchParams; onApply: (filters: Record<string, string>) => void; workspace: ReturnType<typeof useTaskWorkspace> }) {
  const t = useTaskText(), [open, setOpen] = useState(false), [name, setName] = useState('');
  const current = Object.fromEntries([...params].filter(([key, value]) => value && key !== 'task' && key !== 'date'));
  const same = (filters: Record<string, string>) => JSON.stringify(Object.entries(filters).sort()) === JSON.stringify(Object.entries(current).sort());
  const submit = async (event: FormEvent) => {
    event.preventDefault(); if (!name.trim()) return;
    if (await workspace.run(() => saveTaskView(name.trim(), current))) { setOpen(false); setName(''); toast.success(t('viewSaved')); }
  };
  return <span className="tb-saved"><em>{t('savedViews')}</em>
    <button type="button" aria-pressed={same(MY_OVERDUE)} onClick={() => onApply(same(MY_OVERDUE) ? {} : MY_OVERDUE)}>{t('myOverdue')}</button>
    {workspace.data!.views.map(view => <span key={view.id}><button type="button" aria-pressed={same(view.filters)} onClick={() => onApply(same(view.filters) ? {} : view.filters)}>{view.name}</button>
      {same(view.filters) && <button type="button" className="tb-icon" aria-label={t('deleteView', { name: view.name })} title={t('deleteView', { name: view.name })} onClick={() => void workspace.run(() => deleteTaskView(view.id)).then(removed => { if (removed) toast.success(t('viewDeleted'), { action: { label: t('undo'), onClick: () => void workspace.run(() => saveTaskView(view.name, view.filters)) } }); })}><X aria-hidden /></button>}</span>)}
    <Popover open={open} onOpenChange={setOpen}><PopoverTrigger className="tb-save-view"><Plus aria-hidden />{t('saveView')}</PopoverTrigger><PopoverContent align="start" className="tb-menu tb-save-form" aria-label={t('saveView')}>
      <form onSubmit={submit}><label>{t('viewName')}<input className="tb-input" maxLength={40} value={name} onChange={event => setName(event.target.value)} placeholder={t('viewNameExample')} /></label><p>{t('saveViewHint')}</p><button type="submit" className="tb-button tb-dark" disabled={!name.trim() || workspace.busy}>{t('saveView')}</button></form></PopoverContent></Popover></span>;
}
