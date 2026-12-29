import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { Bell, Check, ChevronDown, LayoutGrid, List, ListFilter, Lock, MoreHorizontal, RefreshCw, Rows3, Search, Send, Star, Truck } from 'lucide-react';
import { ConfirmDialog } from '../../ConfirmDialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../../ui/dropdown-menu';
import { translateInterfaceLabel } from '../../../i18n/i18n';
import { markOrder, nudgeOrders, requestOrdersView, saveOrdersView, type useOrdersBoard } from '../../../lib/ordersBoardDb';
import {
  byUrgency, describeOrder, factoryKey, inView, isActive, isMine, matchesFilters, matchesSaved, needsCheckIn, NO_FILTERS, orderCode, orderHref, orderType, SAVED_VIEWS, STAGES,
  type BoardData, type BoardOrder, type BoardRole, type BoardView, type Filters, type SavedView, whereKey,
} from '../../../lib/ordersBoard';
import { assignHref } from '../../../lib/ordersLinks';
import { boardText, Empty, FilterSelect, joined, Segments, StatCard, unitsText, useBoardText } from './parts';
import { LineBoard } from '../../manufacturer/floor/LineBoard';
import { floorText } from '../../manufacturer/floor/floorText';
import { NeedsAction } from './NeedsAction';
import { AllOrders } from './AllOrders';
import { MyOrders } from './MyOrders';
import './orders-board.css';

export type Workspace = {
  role: BoardRole; orders: BoardOrder[]; permissions: string[]; data: BoardData;
  visit: (id: string) => void; star: (order: BoardOrder) => void; menu: (order: BoardOrder) => ReactNode;
  go: (next: Record<string, string>) => void; nudge: (orders: BoardOrder[]) => void;
};
type Props = {
  role: BoardRole; board: ReturnType<typeof useOrdersBoard>; permissions?: string[]; crumb: string; actions?: ReactNode; viewTools?: (view: BoardView) => ReactNode; person?: { name: string; detail: string };
  onDelete?: (id: string) => Promise<void>; emptyState: ReactNode; productionBanner?: (orders: BoardOrder[]) => ReactNode; picture?: (order: BoardOrder) => ReactNode;
  quickList?: (orders: BoardOrder[], workspace: Workspace) => ReactNode;
};

const VIEWS: BoardView[] = ['my', 'needs', 'everything', 'quotes', 'production', 'quality', 'shipping'];
const VIEW_ICONS = { my: Star, needs: Bell, everything: Rows3, quotes: Send, production: RefreshCw, quality: Check, shipping: Truck };
const FILTER_KEYS = ['q', 'stage', 'health', 'owner', 'factory', 'brand', 'type'] as const;
const message = (cause: unknown) => translateInterfaceLabel(cause instanceof Error ? cause.message : boardText('actionFailed'));

export function OrdersWorkspace({ role, board, permissions = [], crumb, actions, viewTools, person, onDelete, emptyState, productionBanner, picture, quickList }: Props) {
  const b = useBoardText();
  const { data, error, loading, refresh } = board;
  const [params, setParams] = useSearchParams();
  const search = useRef<HTMLInputElement>(null);
  const [nudging, setNudging] = useState<BoardOrder[] | null>(null);
  const [deleting, setDeleting] = useState<BoardOrder | null>(null);
  const [busy, setBusy] = useState(false);
  const permissionKey = permissions.join();
  const orders = useMemo(() => (data?.orders ?? []).map(order => describeOrder(order, role, permissions)).sort(byUrgency), [data, role, permissionKey]);

  const locked = Boolean(data && !data.view.canSwitch);
  const home: BoardView = data?.view.defaultView ?? (role === 'factory' ? 'everything' : 'needs');
  const asked = params.get('view') as BoardView | null;
  const filterAsked = params.get('saved') || FILTER_KEYS.some(key => params.get(key));
  const view: BoardView = locked ? home : asked && VIEWS.includes(asked) ? asked : filterAsked ? 'everything' : home;
  const saved = (SAVED_VIEWS.includes(params.get('saved') as SavedView) ? params.get('saved') : '') as SavedView | '';
  const filters = Object.fromEntries(FILTER_KEYS.map(key => [key, (params.get(key) ?? '').slice(0, 120)])) as Filters;
  const tab = view === 'my' || view === 'needs' ? view : 'all';
  // The factory sees pictures first; the table is one tap away.
  const list = params.get('show') === 'list';
  const quick = Boolean(quickList) && view === 'quotes' && params.get('show') === 'quick';

  // Older links use the status names of the previous Orders page.
  const status = params.get('status');
  useEffect(() => {
    if (status === 'pending_review') setParams({ view: 'everything', stage: 'quote', owner: 'ceriga' }, { replace: true });
    else if (status) setParams({ view: status === 'processing' ? 'production' : 'everything' }, { replace: true });
  }, [status]);
  useEffect(() => {
    const focus = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && search.current) { event.preventDefault(); search.current.focus(); }
    };
    window.addEventListener('keydown', focus);
    return () => window.removeEventListener('keydown', focus);
  }, []);

  const go = (next: Record<string, string>) => setParams(Object.fromEntries(Object.entries(next).filter(([, value]) => value)), { preventScrollReset: true });
  const change = (next: Record<string, string>) => setParams(previous => {
    const result = new URLSearchParams(previous);
    if (!result.get('view')) result.set('view', view);
    for (const [key, value] of Object.entries(next)) if (value) result.set(key, value); else result.delete(key);
    return result;
  }, { replace: true, preventScrollReset: true });
  const visit = (id: string) => { void markOrder(id, role).catch(() => { /* Visit history is a convenience; opening the order must still work. */ }); };
  const star = async (order: BoardOrder) => {
    board.setStarred(order.id, !order.starred);
    try { await markOrder(order.id, role, !order.starred); } catch (cause) { board.setStarred(order.id, order.starred); toast.error(message(cause)); }
  };
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); toast.success(b('copied')); } catch { toast.error(b('copyFailed')); } };
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await work(); } catch (cause) { toast.error(message(cause)); } finally { setBusy(false); }
  };

  const menu = (order: BoardOrder) => <DropdownMenu>
    <DropdownMenuTrigger className="ob-icon-button" aria-label={b('moreFor', { title: order.title })}><MoreHorizontal aria-hidden /></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="ob-menu">
      <DropdownMenuItem asChild><Link to={orderHref(order, role)} onClick={() => visit(order.id)}>{b('openOrder')}</Link></DropdownMenuItem>
      <DropdownMenuItem onSelect={() => void star(order)}>{b(order.starred ? 'unstarShort' : 'starShort')}</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => void copy(order.id)}>{b('copyId')}</DropdownMenuItem>
      {role === 'admin' && <>
        {order.brandEmail && <DropdownMenuItem onSelect={() => void copy(order.brandEmail!)}>{b('copyEmail')}</DropdownMenuItem>}
        {order.kind !== 'tech-pack' && order.group === 'quote' && <DropdownMenuItem asChild><Link to={assignHref(order.id)}>{b(order.factoryId ? 'action_reassign' : 'action_assignFactory')}</Link></DropdownMenuItem>}
        {order.owner === 'factory' && order.factoryId && <DropdownMenuItem onSelect={() => setNudging([order])}>{b('nudge')}</DropdownMenuItem>}
        {onDelete && <><DropdownMenuSeparator /><DropdownMenuItem className="ob-danger" onSelect={() => setDeleting(order)}>{b('delete')}</DropdownMenuItem></>}
      </>}
    </DropdownMenuContent>
  </DropdownMenu>;

  // A factory's Mine, like All, is the work still in hand.
  const openOnly = (which: BoardView) => which === 'everything' || (which === 'my' && role === 'factory');
  const count = (which: BoardView) => orders.filter(order => inView(order, which) && (!openOnly(which) || isActive(order))).length;
  const viewMenu = () => <><DropdownMenu>
    <DropdownMenuTrigger className="ob-view-button"><span>{b('viewLabel')}</span><strong>{b('view_' + view)}</strong>{view === home && <em>{b('yourDefault')}</em>}<ChevronDown aria-hidden /></DropdownMenuTrigger>
    <DropdownMenuContent align="start" className="ob-menu ob-view-menu">
      {VIEWS.map(item => { const Icon = VIEW_ICONS[item]; return <DropdownMenuItem key={item} data-current={item === view ? '' : undefined} onSelect={() => go({ view: item })}>
        <Icon aria-hidden /><span>{b('view_' + item)}</span>{item === home && <em>{b('default')}</em>}<small>{count(item)}</small></DropdownMenuItem>; })}
      <DropdownMenuSeparator />
      <DropdownMenuItem className="ob-danger" disabled={view === home || busy} onSelect={() => void run(async () => { await saveOrdersView(role, view); board.setDefaultView(view); toast.success(b('defaultSaved', { view: b('view_' + view) })); })}>{b('makeDefault')}</DropdownMenuItem>
    </DropdownMenuContent></DropdownMenu>
    {data?.view.setBy && <span className="ob-set-by">{b('setBy', { name: data.view.setBy })}</span>}</>;
  const searchBox = <label className="ob-search"><Search aria-hidden /><input ref={search} type="search" maxLength={120} value={filters.q} aria-label={b('search')} placeholder={b(role === 'admin' ? 'searchAdmin' : 'searchFactory')}
    onChange={event => change({ q: event.target.value, ...(view === 'needs' && event.target.value ? { view: 'everything' } : {}) })} /><kbd aria-hidden>⌘K</kbd></label>;
  const head = (right: ReactNode) => <header className="ob-head"><p>{crumb}</p><div><h1>{b('title')}</h1>{data && !locked && viewMenu()}<span className="ob-head-actions">{right}</span></div></header>;

  if (!data) return <div className="ob" data-role={role}>{head(actions)}
    {error ? <div className="ob-error" role="alert"><p>{translateInterfaceLabel(error)}</p><button type="button" className="ob-button" onClick={() => void refresh()}>{b('retry')}</button></div>
      : <div role="status" className="ob-loading"><span className="sr-only">{b('loading')}</span>{[0, 1, 2, 3, 4].map(index => <i key={index} />)}<b /></div>}
  </div>;

  const workspace: Workspace = { role, orders, permissions, data, visit, star: order => void star(order), menu, go, nudge: setNudging };
  const words = (order: BoardOrder) => joined(b('stage_' + order.group), b('where_' + whereKey(order)), b('health_' + order.health), unitsText(order));
  const shown = orders.filter(order => inView(order, view) && matchesSaved(order, saved) && matchesFilters(order, filters, role, words(order)));
  const filtered = Boolean(saved || FILTER_KEYS.some(key => filters[key]));
  const clearButton = <button type="button" className="ob-button ob-dark" onClick={() => go(locked ? {} : { view })}>{b('clearFilters')}</button>;
  const modeSwitch = (first: 'table' | 'list', second: 'quick' | 'gallery') => <Segments label={b('layout')} value={params.get('show') === second ? second : first}
    options={[{ value: first, label: <><List aria-hidden />{b('show_' + first)}</> }, { value: second, label: <>{second === 'quick' ? <Send aria-hidden /> : <LayoutGrid aria-hidden />}{b('show_' + second)}</> }]}
    onChange={value => change({ show: value === first ? '' : value })} />;

  const dialogs = <>
    <ConfirmDialog className="ob-dialog" open={Boolean(nudging)} onOpenChange={open => { if (!open) setNudging(null); }} title={b('nudgeTitle', { count: nudging?.length ?? 0 })} description={b('nudgeText')} confirmLabel={b('nudgeConfirm')} cancelLabel={b('cancel')}
      onConfirm={() => { const ids = (nudging ?? []).map(order => order.id).slice(0, 100); void run(async () => {
        const result = await nudgeOrders(ids);
        if (result.sent) toast.success(b('nudged', { count: result.sent })); else toast.info(b('nudgedNone'));
        void refresh();
      }); }} />
    {onDelete && <ConfirmDialog className="ob-dialog" tone="danger" open={Boolean(deleting)} onOpenChange={open => { if (!open) setDeleting(null); }} title={b('deleteTitle', { title: deleting ? joined(deleting.title, orderCode(deleting.id, role)) : '' })} description={b('deleteText')} confirmLabel={b('delete')} cancelLabel={b('cancel')}
      onConfirm={() => { const id = deleting?.id; if (id) void run(async () => { await onDelete(id); toast.success(b('deleted')); await refresh(); }); }} />}
  </>;
  const notices = <>
    {error && <div className="ob-error" role="alert"><p>{b('staleError')} {translateInterfaceLabel(error)}</p><button type="button" className="ob-button" onClick={() => void refresh()}>{b('retry')}</button></div>}
    {data.total > orders.length && <p className="ob-note" role="status">{b('tooMany', { shown: orders.length, total: data.total })}</p>}
  </>;

  if (locked) return <div className="ob" data-role={role} aria-busy={loading}>{head(searchBox)}
    {error && notices}
    <div className="ob-lock"><Lock aria-hidden /><strong>{b('view_' + view)}</strong><em>{b('orderCount', { count: orders.length })}</em><span>{data.view.setBy ? b('lockedBy', { name: data.view.setBy }) : b('lockedText')}</span>
      <button type="button" className="ob-button" disabled={busy} onClick={() => void run(async () => { toast.success(b(await requestOrdersView() ? 'accessAsked' : 'accessAlready')); })}>{b('askAccess')}</button></div>
    {shown.length ? role === 'factory' ? <LineBoard orders={shown} visit={visit} /> : <AllOrders workspace={workspace} orders={shown} view={view} locked /> : <Empty title={b(filtered ? 'emptyFiltered' : 'emptyLocked')} text={filtered ? undefined : b('emptyLockedText')}>{filtered && clearButton}</Empty>}
  </div>;

  const layoutSwitch = <Segments label={b('layout')} value={quick ? 'quick' : list ? 'list' : 'cards'} onChange={value => change({ show: value === 'cards' ? '' : value })}
    options={[{ value: 'cards', label: <><Rows3 aria-hidden />{floorText('line')}</> }, { value: 'list', label: <><List aria-hidden />{b('show_list')}</> }, ...(view === 'quotes' && quickList ? [{ value: 'quick', label: <><Send aria-hidden />{b('show_quick')}</> }] : [])]} />;
  if (quick) return <div className="ob" data-role={role} aria-busy={loading}>{head(role === 'factory' ? layoutSwitch : modeSwitch('table', 'quick'))}{notices}{quickList!(orders, workspace)}{dialogs}</div>;

  const needs = orders.filter(order => order.task);
  const numbers = (key: SavedView) => orders.filter(order => matchesSaved(order, key)).length;
  const savedChip = (key: SavedView) => ({ key: key as string, count: numbers(key), active: saved === key, to: { view: 'everything', saved: key } as Record<string, string> });
  const viewChip = (key: BoardView, total = count(key)) => ({ key: key as string, count: total, active: view === key, to: { view: key } as Record<string, string> });
  const savedChips = role === 'admin' ? (['late', 'risk', 'waitingFactory', 'shippingWeek'] as const).map(savedChip)
    : [savedChip('late'), ...(permissions.includes('quote') ? [viewChip('quotes', orders.filter(order => order.task === 'quotes').length)] : []), viewChip('production'), viewChip('quality'), savedChip('shippingWeek')];
  const statLink = (key: SavedView) => ({ value: numbers(key), active: saved === key, onClick: () => go(saved === key ? { view: 'everything' } : { view: 'everything', saved: key }) });
  const at = (...keys: string[]) => orders.filter(order => keys.includes(order.where)).length;
  const made = (group: 'sample' | 'bulk') => orders.filter(order => order.released && order.group === group).length;
  const decided = data.decided ? data.decided.won + data.decided.lost : 0;
  const stats = role === 'factory' && view === 'quotes' ? <>
    <StatCard label={b('stat_new')} value={orders.filter(order => order.where === 'newRequest' && !order.drafting).length} />
    <StatCard label={b('stat_drafting')} value={orders.filter(order => order.where === 'newRequest' && order.drafting).length} />
    <StatCard label={b('stat_revision')} value={at('revision')} /><StatCard label={b('stat_waitingCeriga')} value={at('quoteReview')} />
    {data.decided && <StatCard label={b('stat_winRate')} value={decided ? Math.round(data.decided.won / decided * 100) + '%' : '—'} />}
  </> : role === 'factory' && view === 'production' ? <>
    <StatCard label={b('stat_samples')} value={made('sample')} /><StatCard label={b('stat_bulk')} value={made('bulk')} />
    <StatCard label={b('stat_readyQc')} value={at('quality_control', 'qcFix')} /><StatCard label={b('stat_readyShip')} value={at('readyShip')} /><StatCard label={b('saved_late')} tone="late" value={orders.filter(order => inView(order, 'production') && matchesSaved(order, 'late')).length}
      active={saved === 'late'} onClick={() => go({ view: 'production', saved: saved === 'late' ? '' : 'late' })} />
  </> : <>
    <StatCard label={b('saved_late')} tone="late" {...statLink('late')} /><StatCard label={b('saved_risk')} tone="risk" {...statLink('risk')} />
    <StatCard label={b(role === 'admin' ? 'stat_waitingCeriga' : 'stat_waitingYou')} value={needs.length} active={view === 'needs'} onClick={() => go({ view: 'needs' })} /><StatCard label={b('stat_dueWeek')} {...statLink('dueWeek')} />
    <StatCard label={b('stat_delivered')} value={data.delivered30} active={filters.stage === 'delivered'} onClick={() => go({ view: 'everything', stage: 'delivered' })} />
  </>;

  const choices = (pick: (order: BoardOrder) => [string, string] | null) => {
    const found = new Map<string, string>();
    for (const order of orders) { const entry = inView(order, view) ? pick(order) : null; if (entry) found.set(...entry); }
    return [...found].map(([value, label]) => ({ value, label })).sort((first, second) => first.label.localeCompare(second.label));
  };
  const factories = choices(order => factoryKey(order) === 'none' ? ['none', b('unassigned')] : [order.factoryId!, order.factory || b('untitled')]);
  const filterRow = <div className="ob-filters"><ListFilter aria-hidden />
    <FilterSelect label={b('filter_stage')} value={filters.stage} onChange={value => change({ stage: value })} options={STAGES.filter(stage => orders.some(order => order.group === stage)).map(value => ({ value, label: b('stage_' + value) }))} />
    <FilterSelect label={b('filter_health')} value={filters.health} onChange={value => change({ health: value })} options={['late', 'risk', 'ok', 'done'].map(value => ({ value, label: b('health_' + value) }))} />
    {role === 'admin' && <>
      <FilterSelect label={b('filter_owner')} value={filters.owner} onChange={value => change({ owner: value })} options={['ceriga', 'factory', 'brand', 'courier'].map(value => ({ value, label: b('owner_' + value) }))} />
      <FilterSelect label={b('filter_factory')} value={filters.factory} onChange={value => change({ factory: value })} options={factories} />
    </>}
    <FilterSelect label={b(role === 'admin' ? 'filter_brand' : 'filter_client')} value={filters.brand} onChange={value => change({ brand: value })} options={choices(order => role === 'admin' ? [order.brandId ?? '', order.brand ?? ''] : order.client ? [order.client, order.client] : null)} />
    <FilterSelect label={b('filter_type')} value={filters.type} onChange={value => change({ type: value })} options={choices(order => [orderType(order), b('type_' + orderType(order))])} />
    {filtered && <button type="button" className="ob-link" onClick={() => go({ view })}>{b('clearFilters')}</button>}
  </div>;
  const name = (list: { value: string; label: string }[], value: string) => list.find(item => item.value === value)?.label;
  const filterNames = joined(filters.q, saved && b('saved_' + saved), filters.stage && b('stage_' + filters.stage), filters.health && b('health_' + filters.health), filters.owner && b('owner_' + filters.owner),
    filters.factory && name(factories, filters.factory), filters.brand && name(choices(order => [order.brandId ?? order.client ?? '', order.brand ?? order.client ?? '']), filters.brand), filters.type && b('type_' + filters.type));

  if (role === 'factory') {
    const pills = (['everything', 'needs', 'quotes', 'production', 'quality', 'shipping', 'my'] as const).filter(item => item !== 'quotes' || permissions.includes('quote') || view === 'quotes');
    const active = shown.filter(order => !openOnly(view) || filtered || isActive(order));
    const grouped = { ...workspace, visit, menu };
    return <div className="ob fl-page" data-role={role} aria-busy={loading}>
      <header className="fl-head"><h1>{b('title')}</h1>{searchBox}{layoutSwitch}{actions}</header>
      <div className="fl-pills-row"><nav className="fl-pills" aria-label={b('tabs')}>{pills.map(item => <button key={item} type="button" aria-current={item === view ? 'page' : undefined} onClick={() => go({ view: item, ...(list && { show: 'list' }) })}>
          {floorText('view_' + item)}{count(item) > 0 && <b data-alert={item === 'needs' || undefined}>{count(item)}</b>}</button>)}</nav>
        <span className="fl-chips">{(['late', 'dueWeek'] as const).filter(key => saved === key || numbers(key) > 0).map(key => <button key={key} type="button" data-tone={key === 'late' ? 'late' : undefined} aria-pressed={saved === key} onClick={() => change({ saved: saved === key ? '' : key, view: view === 'needs' ? 'needs' : view })}>{b('saved_' + key)}<b>{numbers(key)}</b></button>)}
          {view !== home && <button type="button" className="fl-default" disabled={busy} onClick={() => void run(async () => { await saveOrdersView(role, view); board.setDefaultView(view); toast.success(b('defaultSaved', { view: b('view_' + view) })); })}>{floorText('startHere')}</button>}</span></div>
      {notices}
      {view === 'production' && productionBanner?.(orders.filter(order => needsCheckIn(order)))}
      {list && orders.length > 0 && filterRow}
      {!orders.length ? emptyState
        : !active.length ? <Empty done={view === 'needs' && !filtered} title={filtered ? b('emptyFiltered') : view === 'needs' ? floorText('allDone') : b('emptyView')} text={!filtered && view === 'needs' ? floorText('allDoneText') : undefined}>{filtered ? clearButton : view !== 'everything' && <button type="button" className="ob-button ob-dark" onClick={() => go({ view: 'everything' })}>{b('viewAll')}</button>}</Empty>
        : list ? <AllOrders key={view + saved} workspace={grouped} orders={shown} view={view} />
        : <LineBoard key={view} orders={active} visit={visit} menu={menu} />}
      {dialogs}
    </div>;
  }

  const tabButton = (key: 'my' | 'needs' | 'all', to: BoardView, Icon: typeof Star, label: string, total: number) => <button type="button" aria-current={tab === key ? 'page' : undefined} onClick={() => go({ view: to })}>
    <Icon aria-hidden />{label}<b data-alert={key === 'needs' && tab === 'needs' && total ? '' : undefined}>{total}</b></button>;
  return <div className="ob" data-role={role} aria-busy={loading}>
    {head(<>{searchBox}{viewTools?.(view)}{actions}</>)}
    <div className="ob-tabs-row"><nav className="ob-tabs" aria-label={b('tabs')}>
      {tabButton('my', 'my', Star, b('view_my'), count('my'))}
      {tabButton('needs', 'needs', Bell, b('view_needs'), needs.length)}
      {tabButton('all', 'everything', Rows3, b('allOrders'), count('everything'))}
    </nav>
      {tab === 'my' ? <div className="ob-person">{person && <span><i aria-hidden>{person.name.trim().slice(0, 2).toUpperCase()}</i>{joined(person.name, person.detail)}</span>}{modeSwitch('list', 'gallery')}</div>
        : <div className="ob-saved"><span>{b('savedViews')}</span>{savedChips.map(chip => <button type="button" key={chip.key} aria-pressed={chip.active} onClick={() => go(chip.active ? { view: 'everything' } : chip.to)}>{b('saved_' + chip.key)}<b>{chip.count}</b></button>)}</div>}
    </div>
    {notices}
    {view === 'production' && productionBanner?.(orders.filter(order => needsCheckIn(order)))}
    {tab !== 'my' && orders.length > 0 && <div className="ob-stats">{stats}</div>}
    {tab === 'all' && orders.length > 0 && <div className="ob-filter-row">{filterRow}{view === 'quotes' && quickList && modeSwitch('table', 'quick')}</div>}
    {!orders.length ? emptyState
      : tab === 'needs' ? <NeedsAction workspace={workspace} orders={needs} />
      : tab === 'my' ? <MyOrders workspace={workspace} orders={orders.filter(order => isMine(order) && matchesFilters(order, { ...NO_FILTERS, q: filters.q }, role, words(order)))} gallery={params.get('show') === 'gallery'} picture={picture} searching={Boolean(filters.q)} />
      : shown.length ? <AllOrders key={view + saved} workspace={workspace} orders={shown} view={view} />
      : filtered ? <Empty title={b('emptyMatch', { filters: filterNames })}>{clearButton}</Empty>
      : <Empty title={b('emptyView')} text={b('emptyViewText')}><button type="button" className="ob-button ob-dark" onClick={() => go({ view: 'everything' })}>{b('viewAll')}</button></Empty>}
    {dialogs}
  </div>;
}
