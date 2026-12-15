import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { lastActionKey, orderCode, orderHref, type BoardOrder } from '../../../lib/ordersBoard';
import { ago, GarmentArt, HealthPill, joined, shortDate, StageChip, StarButton, unitsText, useBoardText, useShowMore } from './parts';
import type { Workspace } from './OrdersWorkspace';

export function OrderCards({ workspace, title, orders, picture }: { workspace: Workspace; title: ReactNode; orders: BoardOrder[]; picture?: (order: BoardOrder) => ReactNode }) {
  const b = useBoardText();
  const { role, visit, star } = workspace;
  const { limit, left, more } = useShowMore(orders.length, 8);
  if (!orders.length) return null;
  return <section className="ob-cards"><h2>{title}<small>{orders.length}</small></h2><ul>{orders.slice(0, limit).map(order => {
    const last = lastActionKey(order.lastAction);
    return <li key={order.id}>
      <div className="ob-card-image">{picture?.(order) ?? <GarmentArt order={order} large />}{order.ref && <em>{b('refCode', { ref: order.ref })}</em>}<StarButton order={order} onStar={star} /></div>
      <div className="ob-card-body"><Link to={orderHref(order, role)} onClick={() => visit(order.id)}>{order.title || b('untitled')}</Link>
        <small>{role === 'admin' ? joined(order.brand, unitsText(order), orderCode(order.id, role)) : joined(order.client, orderCode(order.id, role), order.due && b('shipBy', { date: shortDate(order.due) }))}</small>
        <span><StageChip stage={order.group} /><HealthPill health={order.health} /></span>
        <small>{last ? joined(b('last_' + last), ago(order.lastActionAt)) : b('updatedAgo', { when: ago(order.updatedAt) })}</small></div>
    </li>;
  })}</ul>{left > 0 && <button type="button" className="ob-more" onClick={more}>{b('showMore', { count: left })}</button>}</section>;
}
