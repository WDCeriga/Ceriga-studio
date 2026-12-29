import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Check, Star, X } from 'lucide-react';
import { useCerigaTranslation } from '../../../i18n/i18n';
import { pieces } from '../../../lib/factoryFloor';
import { DUE_GROUPS, orderCode, orderHref, type BoardOrder } from '../../../lib/ordersBoard';
import { boardText, dueText, GarmentArt, joined, shortDate } from '../../orders/board/parts';
import { AssignPeople } from './AssignPeople';
import { Pager, usePages } from './Pager';
import { StationBars, stationOf, STATIONS, type Station } from './StationBars';
import { floorText as f } from './floorText';
import './line-board.css';

type Actions = { visit?: (id: string) => void; menu?: (order: BoardOrder) => ReactNode };
export const piecesText = (order: BoardOrder) => Number(order.units) > 0 ? Number(order.units).toLocaleString() + ' ' + f('pcs') : order.units;

/** Every order as a job on the production line, soonest first. The flow on top shows how much is at each station and filters the jobs. */
export function LineBoard({ orders, stations = true, ...actions }: { orders: BoardOrder[]; stations?: boolean } & Actions) {
  useCerigaTranslation();
  const [picked, setPicked] = useState<Station | null>(null), at = STATIONS.findIndex(station => station.key === picked), making = orders.filter(order => stationOf(order) > 0);
  const only = at >= 0 && orders.some(order => stationOf(order) === at) ? picked : null, shown = only ? orders.filter(order => stationOf(order) === at) : orders;
  // Soonest first, then cut into pages; a heading keeps the count of its whole group.
  const { shown: here, pager } = usePages(DUE_GROUPS.flatMap(key => shown.filter(order => order.dueGroup === key)), 8, only + ':' + orders.length);
  const groups = DUE_GROUPS.map(key => ({ key, all: shown.filter(order => order.dueGroup === key).length, orders: here.filter(order => order.dueGroup === key) })).filter(group => group.orders.length);
  return <div className="lb">
    {stations && <section className="fx-card lb-flow"><header><p><b>{pieces(making).toLocaleString()}</b> {f('piecesOnLine')}</p>{only && <button type="button" className="lb-clear" onClick={() => setPicked(null)}><X aria-hidden />{f('allStations')}</button>}</header><div><StationBars orders={orders} picked={only} onPick={key => setPicked(only === key ? null : key)} /></div></section>}
    <section className="fx-card lb-table"><div className="lb-cols" aria-hidden><span>{f('col_order')}</span><span>{f('col_progress')}</span><span>{f('col_due')}</span><span>{f('col_next')}</span></div>
      {groups.map(group => <Group key={group.key} name={group.key} count={group.all} orders={group.orders} actions={actions} />)}<Pager {...pager} /></section>
  </div>;
}
function Group({ name, count, orders, actions }: { name: string; count: number; orders: BoardOrder[]; actions: Actions }) {
  return <section className="lb-group"><h2 data-late={name === 'overdue' || undefined}>{boardText('group_' + name)}<b>{count}</b></h2>
    <ul>{orders.map(order => <JobTicket key={order.id} order={order} {...actions} />)}</ul></section>;
}

/** How far along the stations an order is. */
export function JobSteps({ order }: { order: BoardOrder }) {
  const at = stationOf(order), done = order.health === 'done';
  return <span className="lb-line"><span aria-hidden>{order.group !== 'declined' && STATIONS.map((station, index) => <i key={station.key} data-state={done || index < at ? 'done' : index === at ? 'now' : undefined} />)}</span><small>{boardText('where_' + order.where)}</small></span>;
}
/** One job: what and how many, where it is on the line, how long is left, who has it, and the next thing to do. */
export function JobTicket({ order, visit, menu }: { order: BoardOrder } & Actions) {
  const title = order.title || boardText('untitled'), mine = order.owner === 'factory' && order.action !== 'view', done = order.health === 'done', days = order.days, tone = order.health === 'late' ? 'late' : days !== null && days <= 2 && !done ? 'soon' : undefined;
  return <li className="lb-job" data-tone={tone}>
    <span className="lb-thumb" aria-hidden><GarmentArt order={order} /></span>
    <span className="lb-what"><Link to={orderHref(order, 'factory')} onClick={() => visit?.(order.id)}>{title}{order.starred && <Star aria-label={f('starred')} />}</Link>
      <small>{joined(piecesText(order), order.run === 'sample' && boardText('stage_sample'), order.returning && f('repeat'), orderCode(order.id, 'factory'), order.ref)}</small></span>
    <JobSteps order={order} />
    <span className="lb-due" data-tone={tone}><span className="sr-only">{dueText(order)}</span>{done ? <Check aria-hidden /> : <><b aria-hidden>{order.due ? shortDate(order.due) : '–'}</b><small aria-hidden>{days === null ? f('noDate') : Math.abs(days) + ' ' + f(days < 0 ? 'daysLate' : 'daysLeft', { count: Math.abs(days) })}</small></>}</span>
    <span className="lb-end"><AssignPeople orderId={order.id} title={title} />{mine && <Link className="lb-do" to={order.href} onClick={() => visit?.(order.id)} aria-label={boardText('action_' + order.action) + ': ' + title}>{boardText('action_' + order.action)}</Link>}{menu?.(order)}</span>
  </li>;
}
