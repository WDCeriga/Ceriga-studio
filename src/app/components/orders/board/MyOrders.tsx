import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Clock, Eye, Star, Users } from 'lucide-react';
import { activeLocale } from '../../../i18n/i18n';
import { lastActionKey, myGroup, orderHref, orderType, TINTS, whereKey, type BoardOrder, type MyGroup } from '../../../lib/ordersBoard';
import { ago, Empty, FilterSelect, GarmentArt, HealthPill, OrderTitle, OwnerPill, shortDate, StageChip, StarButton, useBoardText } from './parts';
import { OrdersTable, type Column } from './OrdersTable';
import { OrderCards } from './OrderCards';
import type { Workspace } from './OrdersWorkspace';

const GROUPS: { key: MyGroup; icon: typeof Star }[] = [{ key: 'starred', icon: Star }, { key: 'assigned', icon: Users }, { key: 'worked', icon: Clock }, { key: 'quiet', icon: Eye }];
const unique = (values: (string | null | undefined)[]) => [...new Set(values.filter((value): value is string => Boolean(value)))];
const startedIn = (order: BoardOrder) => order.createdAt.slice(0, 7);

export function MyOrders({ workspace, orders, gallery, picture, searching }: { workspace: Workspace; orders: BoardOrder[]; gallery: boolean; picture?: (order: BoardOrder) => ReactNode; searching: boolean }) {
  const b = useBoardText();
  const { role, visit, star } = workspace, admin = role === 'admin';
  const [narrow, setNarrow] = useState({ garment: '', tint: '', who: '', month: '', type: '' });
  const pick = (key: keyof typeof narrow, value: string) => setNarrow(previous => ({ ...previous, [key]: previous[key] === value ? '' : value }));
  const who = (order: BoardOrder) => (admin ? order.brand : order.client) ?? '';
  const recent = workspace.orders.filter(order => order.viewedAt).sort((first, second) => second.viewedAt!.localeCompare(first.viewedAt!)).slice(0, 6);
  const shown = orders.filter(order => (!narrow.garment || order.garmentType === narrow.garment) && (!narrow.tint || order.tint === narrow.tint) && (!narrow.who || who(order) === narrow.who)
    && (!narrow.month || startedIn(order) === narrow.month) && (!narrow.type || orderType(order) === narrow.type));
  const narrowed = Object.values(narrow).some(Boolean);
  const clear = <button type="button" className="ob-button ob-dark" onClick={() => setNarrow({ garment: '', tint: '', who: '', month: '', type: '' })}>{b('clearFilters')}</button>;
  const groups = GROUPS.map(({ key, icon: Icon }) => {
    const rows = shown.filter(order => myGroup(order) === key);
    if (key === 'worked') rows.sort((first, second) => (second.lastActionAt ?? '').localeCompare(first.lastActionAt ?? ''));
    return { key, rows, title: <><Icon aria-hidden className={key === 'starred' ? 'ob-gold' : undefined} />{b('my_' + key)}</> };
  });

  const columns: Column[] = [{ key: 'order', label: b('col_order'), cell: order => <OrderTitle order={order} role={role} onVisit={visit} /> },
    ...(admin ? [] : [{ key: 'client', label: b('col_client'), cell: (order: BoardOrder) => order.client ?? '—' }]),
    { key: 'where', label: b('col_where'), cell: order => <span className="ob-where"><StageChip stage={order.group} /><small>{b('where_' + whereKey(order))}</small></span> },
    { key: 'health', label: b('col_health'), cell: order => <HealthPill health={order.health} /> },
    ...(admin ? [{ key: 'owner', label: b('col_next'), cell: (order: BoardOrder) => <OwnerPill owner={order.owner} role={role} /> }] : []),
    { key: 'last', label: b('col_last'), cell: order => { const last = lastActionKey(order.lastAction); return last ? <span>{b('last_' + last)}<small>{ago(order.lastActionAt)}</small></span> : <span className="ob-muted">—</span>; } },
    { key: 'due', label: b(admin ? 'col_due' : 'col_shipBy'), cell: order => <span className={order.health === 'late' ? 'ob-text-late' : undefined}>{shortDate(order.due)}</span> },
    { key: 'menu', label: b('starShort'), hideLabel: true, cell: order => <StarButton order={order} onStar={star} /> }];

  return <div className="ob-my">
    {recent.length > 0 && <section className="ob-recent"><h2><Eye aria-hidden />{b('recentlyViewed')}</h2><ul>{recent.map(order => <li key={order.id}><Link to={orderHref(order, role)} onClick={() => visit(order.id)}><GarmentArt order={order} />
      <span><strong>{order.title || b('untitled')}</strong><small>{who(order)}</small><small>{ago(order.viewedAt)}</small></span></Link></li>)}</ul></section>}
    {orders.length > 0 && <div className="ob-narrow"><span>{b('narrow')}</span>
      {unique(orders.map(order => order.garmentType)).map(value => <button type="button" key={value} aria-pressed={narrow.garment === value} onClick={() => pick('garment', value)}>{b('garment_' + value)}</button>)}
      {unique(orders.map(order => order.tint)).map(value => <button type="button" key={value} className="ob-swatch" style={{ background: TINTS.find(([name]) => name === value)?.[2] }} aria-label={b('colour_' + value)} title={b('colour_' + value)} aria-pressed={narrow.tint === value} onClick={() => pick('tint', value)} />)}
      <FilterSelect label={b(admin ? 'filter_brand' : 'filter_client')} value={narrow.who} onChange={value => setNarrow({ ...narrow, who: value })} options={unique(orders.map(who)).sort().map(value => ({ value, label: value }))} />
      <FilterSelect label={b('filter_started')} value={narrow.month} onChange={value => setNarrow({ ...narrow, month: value })} options={unique(orders.map(startedIn)).sort().reverse().map(value => ({ value, label: b('startedIn', { month: new Date(value + '-15T12:00:00').toLocaleDateString(activeLocale(), { month: 'short', year: 'numeric' }) }) }))} />
      {!admin && <FilterSelect label={b('filter_type')} value={narrow.type} onChange={value => setNarrow({ ...narrow, type: value })} options={unique(orders.map(orderType)).map(value => ({ value, label: b('type_' + value) }))} />}
    </div>}
    {!shown.length ? <Empty title={b(narrowed || searching ? 'emptyFiltered' : 'emptyMy')} text={narrowed || searching ? undefined : b('emptyMyText')}>
        {narrowed ? clear : <button type="button" className="ob-button ob-dark" onClick={() => workspace.go({ view: 'everything' })}>{b('viewAll')}</button>}</Empty>
      : gallery ? groups.map(group => <OrderCards key={group.key} workspace={workspace} title={group.title} orders={group.rows} picture={picture} />)
      : <OrdersTable caption={b('view_my')} columns={columns} groups={groups.map(group => ({ key: group.key, label: group.title, orders: group.rows, closed: group.key === 'quiet' }))} footer={<span>{b(admin ? 'myFooterAdmin' : 'myFooterFactory')}</span>} />}
  </div>;
}
