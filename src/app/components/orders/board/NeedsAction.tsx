import { useState } from 'react';
import { Link } from 'react-router';
import { Bell, Clock, Send } from 'lucide-react';
import { byUrgency, daysSince, DUE_GROUPS, isActive, matchesSaved, orderCode, whereKey, type BoardOrder, type DueGroup, type TaskKind } from '../../../lib/ordersBoard';
import { dueText, Empty, GarmentArt, GroupToggle, HealthPill, joined, OwnerPill, Segments, StageChip, unitsText, useBoardText, useShowMore } from './parts';
import type { Workspace } from './OrdersWorkspace';

const KINDS: ('all' | TaskKind)[] = ['all', 'quotes', 'qc', 'payments', 'chasers'];

export function NeedsAction({ workspace, orders }: { workspace: Workspace; orders: BoardOrder[] }) {
  const b = useBoardText();
  const admin = workspace.role === 'admin';
  const [kind, setKind] = useState<'all' | TaskKind>('all');
  const of = (value: 'all' | TaskKind) => orders.filter(order => value === 'all' || order.task === value);
  const shown = of(kind);
  return <div className="ob-needs">
    {orders.length ? <section className="ob-card ob-queue"><header><div><h2>{b(admin ? 'needsAdmin' : 'needsFactory')}</h2><p>{b('itemsUrgent', { count: orders.length })}</p></div>
      {admin && <Segments<'all' | TaskKind> label={b('taskType')} value={kind} onChange={setKind} options={KINDS.map(value => ({ value, label: b('kind_' + value), count: of(value).length }))} />}</header>
      {shown.length ? DUE_GROUPS.map(group => <DueSection key={group + kind} group={group} orders={shown.filter(order => order.dueGroup === group)} workspace={workspace} />) : <p className="ob-queue-none">{b('noneOfKind')}</p>}
    </section> : <CaughtUp workspace={workspace} />}
    <aside>{!admin && <Performance workspace={workspace} />}<Waiting workspace={workspace} />{!admin && <CheckInStrip workspace={workspace} />}</aside>
  </div>;
}

function DueSection({ group, orders, workspace }: { group: DueGroup; orders: BoardOrder[]; workspace: Workspace }) {
  const b = useBoardText();
  const [open, setOpen] = useState(true);
  const { limit, left, more } = useShowMore(orders.length, 6);
  if (!orders.length) return null;
  return <div className="ob-due-group" data-group={group}><h3><GroupToggle open={open} onToggle={() => setOpen(value => !value)}>{b('group_' + group)}<small>{orders.length}</small></GroupToggle></h3>
    {open && <ul>{orders.slice(0, limit).map(order => <TaskRow key={order.id} order={order} workspace={workspace} />)}</ul>}
    {open && left > 0 && <button type="button" className="ob-more" onClick={more}>{b('showMore', { count: left })}</button>}
  </div>;
}

function TaskRow({ order, workspace }: { order: BoardOrder; workspace: Workspace }) {
  const b = useBoardText();
  const { role, visit, menu } = workspace, admin = role === 'admin';
  return <li className="ob-task">
    <HealthPill health={order.health} />
    <div className="ob-order"><GarmentArt order={order} /><span><Link to={order.href} onClick={() => visit(order.id)}>{b('task_' + order.action, { count: daysSince(order.progressAt ?? order.updatedAt) })}</Link>
      <small>{admin ? joined(order.title, order.brand, unitsText(order), orderCode(order.id, role)) : joined(order.title, order.client, orderCode(order.id, role), order.ref && b('refCode', { ref: order.ref }))}</small></span></div>
    <StageChip stage={order.group} />
    <span className={'ob-task-who' + (admin && !order.factory ? ' ob-text-late' : '')}>{admin ? order.factory || (order.kind === 'tech-pack' ? '—' : b('unassigned')) : order.client || '—'}</span>
    <span className={'ob-task-due' + (order.health === 'late' ? ' ob-text-late' : '')}><Clock aria-hidden />{dueText(order)}</span>
    <Link className={'ob-button' + (order.health === 'late' || order.dueGroup === 'today' ? ' ob-dark' : '')} to={order.href} onClick={() => visit(order.id)}>{b('action_' + order.action)}</Link>
    {menu(order)}
  </li>;
}

function CaughtUp({ workspace }: { workspace: Workspace }) {
  const b = useBoardText();
  const { role, orders, go } = workspace, admin = role === 'admin';
  const held = (owner: string) => b('orderCount', { count: orders.filter(order => isActive(order) && order.owner === owner).length });
  const next = orders.filter(order => isActive(order) && order.days !== null && order.days >= 0).sort(byUrgency).slice(0, 3);
  return <div className="ob-caught"><section className="ob-card">
    <Empty done title={b(admin ? 'caughtAdmin' : 'caughtFactory')} text={admin ? b('caughtAdminText', { factories: held('factory'), brands: held('brand') }) : b('caughtFactoryText', { ceriga: held('ceriga'), clients: held('brand') })}>
      <button type="button" className="ob-button ob-dark" onClick={() => go({ view: 'everything' })}>{b('viewAll')}</button>
      {admin ? <button type="button" className="ob-button" onClick={() => go({ view: 'everything', saved: 'dueWeek' })}>{b('seeDueWeek')}</button>
        : workspace.permissions.includes('calendar') && <Link className="ob-button" to="/manufacturer/capacity">{b('updateCapacity')}</Link>}
    </Empty></section>
    {next.length > 0 && <section className="ob-card ob-next"><h2>{b('comingNext')}</h2><ul>{next.map(order => <li key={order.id}>
      <div className="ob-order"><GarmentArt order={order} /><span><Link to={order.href} onClick={() => workspace.visit(order.id)}>{order.title}</Link><small>{joined(b('where_' + whereKey(order)), admin ? order.brand : order.client)}</small></span></div>
      <OwnerPill owner={order.owner} role={role} /><span className="ob-task-due"><Clock aria-hidden />{dueText(order)}</span></li>)}</ul></section>}
  </div>;
}

function Waiting({ workspace }: { workspace: Workspace }) {
  const b = useBoardText();
  const { role, orders, go, nudge, visit } = workspace, admin = role === 'admin';
  const active = orders.filter(isActive);
  const late = active.filter(order => order.owner === 'factory' && order.health === 'late' && order.factoryId);
  const quiet = active.filter(order => matchesSaved(order, 'quiet')).sort((first, second) => second.quietDays - first.quietDays);
  const note = (owner: string, rows: BoardOrder[]) => {
    const slow = rows.filter(order => order.health === 'late').length;
    if (!admin) return b('waitNote_' + owner);
    if (!rows.length) return b('nothingWaiting');
    if (owner === 'courier') return slow ? b('delayedTransit', { count: slow }) : b('noDelays');
    return b('oldest', { count: Math.max(...rows.map(order => order.quietDays)) });
  };
  return <>
    <section className="ob-card ob-waiting"><h2>{b('waitingOthers')}</h2><p>{b(admin ? 'waitingAdminText' : 'waitingFactoryText')}</p>
      <ul>{(admin ? ['factory', 'brand', 'courier'] as const : ['ceriga', 'brand', 'courier'] as const).map(owner => {
        const rows = active.filter(order => order.owner === owner);
        const body = <><span><OwnerPill owner={owner} role={role} /><small>{note(owner, rows)}</small></span><strong>{b('orderCount', { count: rows.length })}</strong></>;
        return <li key={owner}>{admin && rows.length ? <button type="button" onClick={() => go({ view: 'everything', owner })}>{body}</button> : <div>{body}</div>}</li>;
      })}</ul>
      {admin && late.length > 0 && <button type="button" className="ob-button" onClick={() => nudge(late)}><Send aria-hidden />{b('nudgeLate', { count: late.length })}</button>}
    </section>
    {admin && quiet.length > 0 && <section className="ob-card ob-quiet"><header><h2>{b('goneQuiet')}</h2><button type="button" className="ob-link" onClick={() => go({ view: 'everything', saved: 'quiet' })}>{b('viewAllCount', { count: quiet.length })}</button></header><p>{b('goneQuietText')}</p>
      <ul>{quiet.slice(0, 3).map(order => <li key={order.id}><Link to={'/superadmin/orders/' + order.id} onClick={() => visit(order.id)}>{orderCode(order.id, role)}</Link><span>{order.factory ?? order.brand}</span><b className="ob-text-late">{b('dayCount', { count: order.quietDays })}</b></li>)}</ul></section>}
  </>;
}

function Performance({ workspace }: { workspace: Workspace }) {
  const b = useBoardText();
  const performance = workspace.data.performance;
  if (!performance) return null;
  const { capacity, bookedUnits, onTime, replyHours } = performance;
  const booked = capacity ? Math.round(bookedUnits / capacity * 100) : null;
  return <section className="ob-card ob-month"><h2>{b('thisMonth')}</h2><p>{b('howDoing')}</p><span>{b('capacityBooked')}</span>
    <div className="ob-bar" role="img" aria-label={booked === null ? b('noCapacity') : booked + '%'}><i style={{ width: Math.min(100, booked ?? 0) + '%' }} /></div>
    <dl><div><dt>{b('booked')}</dt><dd>{booked === null ? '—' : booked + '%'}</dd></div><div><dt>{b('onTime')}</dt><dd>{onTime.measured ? Math.round(onTime.onTime / onTime.measured * 100) + '%' : '—'}</dd></div>
      <div><dt>{b('avgReply')}</dt><dd>{replyHours === null ? '—' : replyHours < 48 ? b('hours', { count: Math.max(1, Math.round(replyHours)) }) : b('dayCount', { count: Math.round(replyHours / 24) })}</dd></div></dl></section>;
}

function CheckInStrip({ workspace }: { workspace: Workspace }) {
  const b = useBoardText();
  const making = workspace.orders.some(order => order.released && ['sample', 'bulk'].includes(order.group));
  if (!making || !workspace.permissions.includes('production')) return null;
  return <button type="button" className="ob-strip" onClick={() => workspace.go({ view: 'production' })}><Bell aria-hidden />{b('mondayStrip')}</button>;
}
