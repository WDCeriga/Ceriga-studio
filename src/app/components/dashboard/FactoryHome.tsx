import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowRight, Banknote, Boxes, CalendarClock, CalendarSearch, Camera, ClipboardCheck, FileText, MessageCircle, Package, Plus, TrendingUp, type LucideIcon } from 'lucide-react';
import { floorText } from '../manufacturer/floor/floorText';
import { DueDays } from '../manufacturer/floor/DueDays';
import { JobSteps, JobTicket, piecesText } from '../manufacturer/floor/LineBoard';
import { StationBars } from '../manufacturer/floor/StationBars';
import { activeLocale, translateInterface, useCerigaTranslation, type TranslationKey } from '../../i18n/i18n';
import { activeHistory, dueByWeek, dueThisWeek, floorStep, greetingKey, lateOnes, lineLoad, lineNames, making, monthEarnings, onTheFloor, orderStatus, owed, rating, shortOrders, sparkline, STEP_COUNT, stockRows, tasks, thisWeek, unitCount, type Task, type Tone } from '../../lib/factoryDashboard';
import type { FactoryReport } from '../../lib/factoryStatisticsV2';
import type { HubThread } from '../../lib/chatHub';
import { amount, day as stockDay, materialName, orderTitle, type Stock, type StockPlan } from '../../lib/materials';
import { orderCode, orderHref, whereKey, type BoardOrder } from '../../lib/ordersBoard';
import { count, dayShort, monthLabel, orderName, weekday, type FactoryFacts, type Plan } from '../../lib/schedule';
import type { Convert, Cur } from '../../lib/statisticsV2';
import { ago, boardText, dueText, GarmentArt, joined, shortDate, unitsText } from '../orders/board/parts';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { moneyFormat } from './statisticsParts';
import './factory-home.css';

/** Factory dashboard, "Premium (clean & simple)" in Figma. Each part has its own data, so one that fails never empties the page. */
export const fh = (key: string, values?: Record<string, unknown>) => translateInterface(('factoryHome.' + key) as TranslationKey, values);
export type Source<T> = { on: boolean; data: T | null; error: boolean; retry: () => void };
export type HomeProps = {
  name: string; permissions: string[]; now: number; currency: Cur; convert: Convert; pages: { messages: boolean; materials: boolean; statistics: boolean };
  orders: Source<BoardOrder[]>; schedule: Source<{ facts: FactoryFacts; plan: Plan }>; report: Source<FactoryReport>; chats: Source<HubThread[]>; stock: Source<{ stock: Stock; plan: StockPlan }>;
  setup: { onboarded: boolean; capacity: boolean } | null;
};
const ICONS: Record<string, LucideIcon> = { q: FileText, c: Camera, p: ClipboardCheck, f: CalendarSearch, d: Boxes, m: MessageCircle };
const SHOWN = { today: 4, production: 5, week: 6, chats: 3, stock: 4 };

function Section({ title, side, source, children, id }: { title: string; side?: ReactNode; source: Source<unknown>; children: () => ReactNode; id: string }) {
  return <section className={"fh-section fx-card fh-is-" + id} aria-labelledby={'fh-' + id} aria-busy={!source.data && !source.error}><header><h2 id={'fh-' + id}>{title}</h2>{source.data !== null && side && <span>{side}</span>}</header>
    {source.data !== null ? children() : source.error ? <p className="fh-error" role="alert">{fh('partFailed')} <button type="button" onClick={source.retry}>{fh('retry')}</button></p> : <p className="fh-wait" role="status"><span className="sr-only">{fh('loading')}</span></p>}</section>;
}
const Dot = ({ tone }: { tone: Tone }) => <i className={'fh-dot is-' + tone} aria-hidden />;
function Metric({ icon: Icon, label, value, sub, tone, line, red, to, source }: { icon: LucideIcon; label: string; value?: ReactNode; sub?: ReactNode; tone?: 'bad' | 'good'; line?: number[]; red?: boolean; to?: string; source: Source<unknown> }) {
  const points = line ? sparkline(line) : '', body = <><span className="fh-label">{label}<Icon aria-hidden /></span><span className="fh-value"><b>{source.data !== null ? value : source.error ? '—' : <i className="fh-ghost" />}</b>{points && <svg width="48" height="18" viewBox="0 0 48 18" aria-hidden className={red ? 'is-red' : ''}><polyline points={points} /></svg>}</span>
    <small className={tone ? 'is-' + tone : ''}>{source.data !== null ? sub : source.error ? fh('notLoaded') : ' '}</small></>;
  return to ? <Link className="fh-metric" to={to}>{body}</Link> : <div className="fh-metric">{body}</div>;
}
/** Not while someone types, uses a shortcut of the browser, or has a window or menu open. */
const typing = (event: KeyboardEvent) => event.ctrlKey || event.metaKey || event.altKey || event.repeat || event.defaultPrevented || !!(event.target as Element | null)?.closest?.('input,textarea,select,[contenteditable=true]') || !!document.querySelector('[role=dialog],[role=alertdialog],[role=menu],[role=listbox]');

export function FactoryHome({ name, permissions, now, currency, convert, pages, orders, schedule, report, chats, stock, setup }: HomeProps) {
  useCerigaTranslation();
  const navigate = useNavigate(), can = (permission: string) => permissions.includes(permission), money = moneyFormat(currency);
  const list = orders.data ?? [], floor = making(list), late = lateOnes(floor), due = dueThisWeek(floor), threads = (chats.data ?? []).filter(thread => (thread.section === 'ceriga' || thread.section === 'announcements') && !thread.archived);
  const todo = tasks(list, threads, permissions, now), load = schedule.data && lineLoad(schedule.data.facts, schedule.data.plan), lines = schedule.data ? lineNames(schedule.data.plan) : null, short = shortOrders(stock.data?.plan ?? null);
  const pay = report.data?.payouts ? owed(report.data.payouts, convert, now) : null, earned = report.data?.financial ? monthEarnings(report.data, convert, now) : null, score = report.data && rating(report.data, now), month = load && monthLabel(load.from);
  const support = threads.find(thread => thread.section === 'ceriga' && thread.channel === 'ceriga') ?? threads.find(thread => thread.section === 'ceriga'), tracking = !!stock.data?.stock.tracking;
  const actions = [
    can('quote') && { key: 'q', label: fh('newQuote'), to: '/manufacturer/quotations' },
    can('view_orders') && can('production') && { key: 'c', label: fh('logCheckIn'), to: '/manufacturer/orders?view=production' },
    can('view_orders') && can('qc') && { key: 'p', label: fh('qcPhotos'), to: floor.find(order => order.task === 'qc')?.href ?? '/manufacturer/orders?view=quality' },
    can('calendar') && { key: 'f', label: fh('canFit'), to: '/manufacturer/schedule?view=capacity&fit=1' },
    pages.materials && { key: 'd', label: fh('receiveDelivery'), to: '/manufacturer/settings/materials?tab=deliveries' },
    pages.messages && { key: 'm', label: fh('messageCeriga'), to: '/manufacturer/messages' + (support ? '?chat=' + support.id : '') },
  ].filter((item): item is { key: string; label: string; to: string } => !!item);
  const latest = useRef(actions); latest.current = actions;
  useEffect(() => {
    const press = (event: KeyboardEvent) => { if (typing(event)) return; const hit = latest.current.find(item => item.key === event.key.toLowerCase()); if (hit) { event.preventDefault(); navigate(hit.to); } };
    window.addEventListener('keydown', press); return () => window.removeEventListener('keydown', press);
  }, [navigate]);
  const created = [
    can('quote') && { label: fh('newQuote'), to: '/manufacturer/quotations' }, pages.messages && { label: fh('newMessage'), to: '/manufacturer/messages' },
    can('calendar') && { label: fh('newClosure'), to: '/manufacturer/schedule?view=month' }, pages.materials && { label: fh('newMaterial'), to: '/manufacturer/settings/materials' },
  ].filter((item): item is { label: string; to: string } => !!item);
  // Only facts that have loaded are mentioned.
  const waiting = orders.data !== null || chats.data !== null, needs = waiting ? todo.length ? fh('waiting', { count: todo.length }) : fh('nothingWaiting') : '', sentence = [
    pay && pay.count > 0 && pay.cents !== undefined && fh('onItsWay', { amount: money.full(pay.cents).replace(/[.,]00(?!\d)/, '') }),
    load?.busiest && month && (load.busiest.name ? fh('lineBooked', { line: load.busiest.name, percent: load.busiest.percent, month }) : fh('factoryBooked', { percent: load.busiest.percent, month })),
  ].filter(Boolean).join(' ').replace(/\.\./g, '.'); // Short month names end with a full stop in some languages.
  const date = new Date(now), metrics = [
    orders.on && <Metric key="active" icon={Package} source={orders} label={fh('activeOrders')} value={count(floor.length)} sub={fh('units', { count: unitCount(floor), value: count(unitCount(floor)) })} line={report.data ? activeHistory(report.data, now) : undefined} to="/manufacturer/orders?view=production" />,
    orders.on && <Metric key="due" icon={CalendarClock} source={orders} label={fh('dueThisWeek')} value={count(due.length)} sub={late.length ? fh('late', { count: late.length }) : fh('noneLate')} tone={late.length ? 'bad' : undefined} line={dueByWeek(floor)} red={late.length > 0} to="/manufacturer/orders?view=everything&saved=dueWeek" />,
    report.on && (!report.data || report.data.payouts) && <Metric key="owed" icon={Banknote} source={report} label={fh('owed')} value={pay ? money.short(pay.cents) : ''} sub={!pay ? '' : pay.cents === undefined ? fh('noRate') : pay.overdue ? fh('overduePayments', { count: pay.overdue }) : pay.next ? fh('nextPayment', { date: dayShort(pay.next) }) : fh(pay.count ? 'noPayDate' : 'nothingOwed')} tone={pay?.overdue ? 'bad' : undefined} line={pay?.history} to={pages.statistics ? '/manufacturer/statistics' : undefined} />,
    report.on && (!report.data || report.data.financial) && <Metric key="earned" icon={TrendingUp} source={report} label={fh('earningsMonth', { month: monthLabel(date.toISOString().slice(0, 10)) })} value={earned ? money.short(earned.cents) : ''} sub={!earned ? '' : earned.cents === undefined ? fh('noRate') : earned.change === null ? fh('noComparison') : fh('versus', { change: (earned.change > 0 ? '+' : '') + earned.change + '%', month: monthLabel(earned.previous) })} tone={earned?.change ? earned.change > 0 ? 'good' : 'bad' : undefined} line={earned?.history} to={pages.statistics ? '/manufacturer/statistics' : undefined} />,
  ].filter(Boolean);
  const [tab, setTab] = useState<'today' | 'ahead'>('today');
  const newcomer = orders.data !== null && !list.length && setup && (!setup.onboarded || !setup.capacity);

  const jobs = todo.filter(task => task.kind !== 'chat'), first = jobs[0]?.order, then = jobs.slice(1, SHOWN.today), asked = todo.filter(task => task.kind === 'chat').slice(0, 3);
  return <div className="fh">
    <header className="fh-head"><div><p>{date.toLocaleDateString(activeLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}</p><h1>{fh('greet_' + greetingKey(date.getHours()) + (name ? '_name' : ''), { name })} <span aria-live="polite">{needs}</span></h1><p className="fh-sentence">{sentence || ' '}</p></div>
      {created.length > 0 && <DropdownMenu><DropdownMenuTrigger asChild><button type="button" className="fh-new"><Plus size={14} aria-hidden />{fh('new')}</button></DropdownMenuTrigger><DropdownMenuContent align="end" className="fh-menu">{created.map(item => <DropdownMenuItem key={item.to} onSelect={() => navigate(item.to)}>{item.label}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>}</header>
    {actions.length > 0 && <nav className="fh-actions" aria-label={fh('quickActions')}>{actions.map(item => { const Icon = ICONS[item.key]!; return <Link key={item.key} to={item.to} aria-keyshortcuts={item.key.toUpperCase()}><Icon aria-hidden /><span>{item.label}</span><kbd aria-hidden>{item.key.toUpperCase()}</kbd></Link>; })}</nav>}
    {newcomer && <p className="fh-setup">{fh('setupText')} {can('settings') && <Link to={'/manufacturer/onboarding' + (setup.onboarded ? '?step=capacity' : '')}>{fh('setupLink')} →</Link>}</p>}
    {metrics.length > 0 && <div className="fh-metrics">{metrics}</div>}
    <div className="fh-tabs" role="tablist">{(['today', 'ahead'] as const).map(key => <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>{floorText('tab_' + key)}</button>)}</div>
    {tab === 'today' && <div className="fh-top">
      {orders.on && list.length > 0 && <Section id="stages" title={floorText('floorNow')} side={<Link to="/manufacturer/orders">{floorText('openBoard')} <ArrowRight aria-hidden /></Link>} source={orders}>{() => <div className="fh-flow"><StationBars orders={list} /></div>}</Section>}
      {(orders.on || chats.on) && <Section id="today" title={floorText('firstTitle')} side={todo.length > 1 ? <Link to="/manufacturer/orders?view=needs">{floorText('seeAllTasks', { count: todo.length })} <ArrowRight aria-hidden /></Link> : null} source={orders.on ? orders : chats}>{() => first ? <NextJob order={first} />
        : <p className="fh-empty">{todo.length ? fh('cerigaAsks', { count: todo.length }) : list.length ? fh('allDone') : floorText('nothingYet')}</p>}</Section>}</div>}
    <div className="fh-columns" key={tab}><div>
      {tab === 'today' && then.length + asked.length > 0 && <Section id="then" title={floorText('thenTitle')} source={orders.on ? orders : chats}>{() => <>{then.length > 0 && <div className="lb lb-home"><ul>{then.map(task => <JobTicket key={task.id} order={task.order} />)}</ul></div>}
        {asked.length > 0 && <ul className="fh-today">{asked.map(task => <TaskRow key={task.kind + task.id} task={task} now={now} />)}</ul>}</>}</Section>}
      {tab === 'ahead' && orders.on && list.length > 0 && <Section id="days" title={floorText('twoWeeks')} side={schedule.on && <Link to="/manufacturer/schedule?view=month">{floorText('openCalendar')} <ArrowRight aria-hidden /></Link>} source={orders}>{() => <DueDays orders={list} now={now} />}</Section>}
      {tab === 'ahead' && orders.on && <Section id="production" title={fh('inProduction')} side={floor.length > 0 && <Link to="/manufacturer/orders?view=production">{fh('ordersSeeAll', { count: floor.length })}</Link>} source={orders}>{() => floor.length ? <ul className="fh-production">{floor.slice(0, SHOWN.production).map(order => { const status = orderStatus(order, short), step = floorStep(order), problem = status.tone === 'bad';
        return <li key={order.id}><GarmentArt order={order} /><div className="fh-what"><Link to={orderHref(order, 'factory')}>{order.title || boardText('untitled')}</Link><small>{joined(orderCode(order.id, 'factory'), Number(order.units) > 0 && count(Number(order.units)), lines?.get(order.id))}</small></div>
          <div className="fh-steps"><span aria-hidden>{Array.from({ length: STEP_COUNT }, (_, index) => <i key={index} className={index + 1 < step ? 'is-done' : index + 1 === step ? problem ? 'is-problem' : 'is-now' : ''} />)}</span><small>{boardText('where_' + whereKey(order))}</small></div>
          <div className="fh-due"><b>{order.due ? shortDate(order.due) : '—'}</b><small>{fh('due')}</small></div><span className={'fh-status is-' + status.tone}><Dot tone={status.tone} />{fh('status_' + status.key, status.values)}</span></li>; })}</ul> : <p className="fh-empty">{fh('noProduction')}</p>}</Section>}
    </div><div>
      {tab === 'today' && (report.on || schedule.on) && <Section id="health" title={floorText('health')} source={report.on ? report : schedule}>{() => <div className="fh-tapes">
        {report.on && <div><span>{fh('rating')}</span><b>{score?.score ?? '—'}</b><i className="fh-bar" aria-hidden><i style={{ width: (score?.score ?? 0) + '%' }} /></i><small>{score?.score == null ? fh('noScore') : score.onTime !== null ? fh('onTime', { percent: Math.round(score.onTime) }) : fh('outOf100')}</small></div>}
        {schedule.data && <div><span>{month ? fh('lineLoadMonth', { month }) : fh('lineLoad')}</span><b>{load?.percent == null ? '—' : load.percent + '%'}</b><i className="fh-bar" aria-hidden><i style={{ width: (load?.percent ?? 0) + '%' }} /></i><small>{load && load.possible > 0 ? fh('ofUnits', { value: count(load.possible) }) : fh('setCapacity')}</small></div>}</div>}</Section>}
      {tab === 'ahead' && schedule.on && <Section id="floor" title={fh('onTheFloor')} side={<Link to="/manufacturer/schedule?view=today">{fh('scheduleLink')} →</Link>} source={schedule}>{() => <ul className="fh-floor">{onTheFloor(schedule.data!.facts, schedule.data!.plan).map(row => <li key={row.id}><div><b>{row.name ?? fh('sewing')}</b><span>{row.order ? orderName(row.order) : fh('freeToday')}</span><small>{row.order && row.target > 0 ? count(row.done) + ' / ' + count(row.target) : '—'}</small></div>
        <i className="fh-bar" role={row.target ? 'progressbar' : undefined} aria-label={row.target ? fh('piecesToday') : undefined} aria-valuemin={row.target ? 0 : undefined} aria-valuemax={row.target || undefined} aria-valuenow={row.target ? Math.min(row.done, row.target) : undefined}><i style={{ width: row.target ? Math.min(100, row.done / row.target * 100) + '%' : 0 }} /></i></li>)}</ul>}</Section>}
      {tab === 'ahead' && schedule.on && <Section id="week" title={fh('thisWeek')} source={schedule}>{() => { const week = thisWeek(schedule.data!.facts, schedule.data!.plan, stock.data?.stock ?? null); return week.length ? <ul className="fh-week">{week.slice(0, SHOWN.week).map(item => <li key={item.key}><b>{weekday(item.on)} {Number(item.on.slice(8))}</b><span>{item.kind === 'event' ? item.name : fh('week_' + item.kind, { name: item.name || (item.kind === 'closed' ? '' : fh('anOrder')) }).replace(/ · $/, '')}</span></li>)}
        {week.length > SHOWN.week && <li className="fh-more"><Link to="/manufacturer/schedule?view=month">{fh('more', { count: week.length - SHOWN.week })}</Link></li>}</ul> : <p className="fh-empty">{fh('quietWeek')}</p>; }}</Section>}
      {tab === 'today' && chats.on && <Section id="ceriga" title="Ceriga" side={threads.some(thread => thread.unread) ? fh('newMessages', { count: threads.reduce((sum, thread) => sum + thread.unread, 0) }) : null} source={chats}>{() => { const rows = threads.filter(thread => thread.last_message).sort((a, b) => b.last_message_at.localeCompare(a.last_message_at)).slice(0, SHOWN.chats); return rows.length ? <ul className="fh-chats">{rows.map(thread => <li key={thread.id}><Link to={'/manufacturer/messages?chat=' + (thread.section === 'announcements' ? 'announcements' : thread.id)} className={thread.unread ? 'is-new' : ''}><span><b>{thread.section === 'announcements' ? fh('announcement') : thread.last_sender === 'you' ? fh('you') : thread.last_sender ?? 'Ceriga'}</b><time dateTime={thread.last_message_at}>{ago(thread.last_message_at, now)}</time></span><p>{thread.last_message}</p></Link></li>)}</ul> : <p className="fh-empty">{fh('noMessages')}</p>; }}</Section>}
      {tab === 'ahead' && stock.on && <Section id="stock" title={fh('stock')} side={tracking && <Link to="/manufacturer/settings/materials">{fh('seeAll')}</Link>} source={stock}>{() => { const { stock: held, plan } = stock.data!; if (!tracking) return pages.materials ? <p className="fh-empty">{fh('stockOff')} <Link to="/manufacturer/settings/materials">{fh('stockTurnOn')} →</Link></p> : <p className="fh-empty">{fh('stockOff')}</p>;
        const rows = stockRows(held, plan).slice(0, SHOWN.stock); return rows.length ? <ul className="fh-stock">{rows.map(({ holding, tone, runsOut, neededBy }) => <li key={holding.material.id}><Dot tone={tone} /><div><Link to={'/manufacturer/settings/materials?material=' + holding.material.id}>{materialName(holding.material)}</Link><small>{holding.status === 'short' ? joined(fh('missing', { amount: amount(holding.short, holding.material.unit) }), neededBy && fh('neededFor', { name: orderTitle({ name: neededBy }) })) : joined(fh('free', { amount: amount(holding.free, holding.material.unit) }), holding.status === 'onOrder' ? fh('onOrder') : runsOut ? fh('runsOut', { date: stockDay(runsOut) }) : holding.status === 'low' && fh('low'))}</small></div></li>)}</ul> : <p className="fh-empty">{fh('stockEmpty')}</p>; }}</Section>}
    </div></div>
  </div>;
}

/** The most urgent job, big enough to act on without reading a list. */
function NextJob({ order }: { order: BoardOrder }) {
  const title = order.title || boardText('untitled');
  return <div className="fh-next"><div className="fh-next-art"><GarmentArt order={order} large /><span data-late={order.health === 'late' || undefined}>{dueText(order)}</span></div>
    <div className="fh-next-text"><div><Link to={orderHref(order, 'factory')}>{title}</Link><small>{joined(piecesText(order), orderCode(order.id, 'factory'), order.ref)}</small></div>
      <Link className="fh-next-do" to={order.href} aria-label={boardText('action_' + order.action) + ': ' + title}>{boardText('action_' + order.action)}</Link></div><JobSteps order={order} /></div>;
}

function TaskRow({ task, now }: { task: Task; now: number }) {
  if (task.kind === 'chat') return <li><span className="fh-when is-calm"><Dot tone="calm" />{ago(task.thread.last_message_at, now)}</span><div><b>{fh('cerigaAsks', { count: task.thread.unread })}</b><small>{joined(task.thread.last_sender !== 'you' && task.thread.last_sender, task.thread.last_message)}</small></div><Link to={'/manufacturer/messages?chat=' + task.thread.id}>{fh('do_answer')} →</Link></li>;
  const { order, action, tone } = task, title = order.title || boardText('untitled');
  const when = order.days === null ? fh('anytime') : order.days < 0 ? fh('status_daysLate', { count: -order.days }) : order.days === 0 ? fh('today') : order.days === 1 ? fh('tomorrow') : shortDate(order.due);
  return <li><span className={'fh-when is-' + tone}><Dot tone={tone} />{when}</span><div><b>{fh('task_' + action, { name: title })}</b><small>{joined(orderCode(order.id, 'factory'), unitsText(order), boardText('where_' + whereKey(order)))}</small></div><Link to={task.href} aria-label={fh('do_' + action) + ': ' + title}>{fh('do_' + action)} →</Link></li>;
}
