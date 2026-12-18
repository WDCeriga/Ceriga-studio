import { useState } from 'react';
import { Link } from 'react-router';
import { Download, LayoutGrid, List, Send, X } from 'lucide-react';
import { displayMoney, useCurrency } from '../../../lib/accountCurrency';
import { isCurrency } from '../../../lib/currency';
import { DUE_GROUPS, isActive, orderHref, ordersCsv, orderType, productionStep, STAGES, whereKey, type BoardOrder, type BoardView, type Owner, type Stage } from '../../../lib/ordersBoard';
import { assignHref } from '../../../lib/ordersLinks';
import { ago, dueText, FilterSelect, HealthPill, joined, OrderTitle, OwnerPill, Segments, shortDate, StageChip, StarButton, useBoardText } from './parts';
import { OrdersTable, type Column, type TableGroup } from './OrdersTable';
import { OrderCards } from './OrderCards';
import type { Workspace } from './OrdersWorkspace';

const OWNERS: Owner[] = ['ceriga', 'factory', 'brand', 'courier', 'none'];
const GROUPINGS = ['stage', 'owner', 'due'] as const;
const money = (cents: number | null | undefined, currency: string | null | undefined) => cents != null && isCurrency(currency) ? displayMoney(cents, currency) : '—';

export function AllOrders({ workspace, orders, view, locked = false }: { workspace: Workspace; orders: BoardOrder[]; view: BoardView; locked?: boolean }) {
  const b = useBoardText();
  useCurrency();
  const { role, visit, star, menu, nudge, permissions } = workspace, admin = role === 'admin';
  const quotes = !admin && view === 'quotes', production = !admin && view === 'production';
  const [grouping, setGrouping] = useState<(typeof GROUPINGS)[number]>('stage');
  const [gallery, setGallery] = useState(false);
  const [selected, setSelected] = useState(new Set<string>());
  const chosen = orders.filter(order => selected.has(order.id));
  const toggle = (ids: string[], on: boolean) => setSelected(previous => {
    const next = new Set(previous);
    for (const id of ids) if (on) next.add(id); else next.delete(id);
    return next;
  });

  const whereText = (order: BoardOrder) => b('where_' + whereKey(order));
  const dueCell = (order: BoardOrder) => quotes && order.quotedAt && !['newRequest', 'revision'].includes(order.where) ? b('sentAgo', { when: ago(order.quotedAt) }) : shortDate(order.due);
  const column: Record<string, Column> = {
    title: { key: 'order', label: b(quotes ? 'col_request' : 'col_order'), cell: order => <OrderTitle order={order} role={role} onVisit={visit} /> },
    client: { key: 'client', label: b('col_client'), cell: order => order.client ? <Link className="ob-plain" to={'/manufacturer/clients/' + encodeURIComponent(order.client)}>{order.client}</Link> : '—' },
    quantity: { key: 'quantity', label: b('col_quantity'), cell: order => joined(b('type_' + orderType(order)), order.units) },
    where: { key: 'where', label: b('col_where'), cell: whereText },
    health: { key: 'health', label: b('col_health'), cell: order => <HealthPill health={order.health} /> },
    owner: { key: 'owner', label: b('col_next'), cell: order => <OwnerPill owner={order.owner} role={role} you={!admin} /> },
    factory: { key: 'factory', label: b('col_factory'), cell: order => order.factory || (order.kind === 'tech-pack' ? '—' : order.quotesAsked ? b('factoriesAsked', { count: order.quotesAsked }) : <span className="ob-text-late">{b('unassigned')}</span>) },
    due: { key: 'due', label: b(quotes ? 'col_quoteDue' : production ? 'col_shipBy' : 'col_due'), cell: order => <span className={order.health === 'late' ? 'ob-text-late' : undefined} title={order.days === null ? undefined : dueText(order)}>{dueCell(order)}</span> },
    value: { key: 'value', label: b('col_value'), cell: order => money(order.valueCents, order.currency) },
    price: { key: 'price', label: b('col_price'), cell: order => money(order.priceCents, order.currency) },
    updated: { key: 'updated', label: b('col_updated'), cell: order => <span className={order.quietDays >= 7 && isActive(order) ? 'ob-text-late' : 'ob-muted'}>{ago(order.progressAt ?? order.updatedAt)}</span> },
    status: { key: 'status', label: b('col_status'), cell: order => <QuoteStatus order={order} /> },
    step: { key: 'step', label: b('col_step'), cell: order => {
      const step = productionStep(order);
      return <span className="ob-step">{joined(whereText(order), step && b('stepOf', { step }))}<span className="ob-bar" aria-hidden><i style={{ width: (step ?? 0) * 25 + '%' }} /></span></span>;
    } },
    action: { key: 'action', label: b('col_action'), hideLabel: true, cell: order => <span className="ob-actions">
      {quotes && order.where === 'revision' && order.reason && <Link className="ob-button" to={'/manufacturer/orders/' + order.id + '?tab=messages'} onClick={() => visit(order.id)}>{b('seeFeedback')}</Link>}
      <Link className={'ob-button' + (order.task ? ' ob-dark' : '')} to={order.href} onClick={() => visit(order.id)}>{b('action_' + order.action)}</Link></span> },
    more: { key: 'menu', label: b('moreActions'), hideLabel: true, cell: order => <span className="ob-actions"><StarButton order={order} onStar={star} />{menu(order)}</span> },
  };
  const layout = admin ? ['title', 'where', 'health', 'owner', 'factory', 'due', 'value', 'updated', 'more']
    : quotes ? ['title', 'client', 'quantity', 'status', 'due', ...(permissions.includes('view_financial') ? ['price'] : []), 'action']
    : production ? ['title', 'client', 'quantity', 'step', 'health', 'due', 'updated', 'action']
    : ['title', 'client', 'quantity', 'where', 'health', 'owner', 'due', 'action', ...(locked ? [] : ['more'])];

  const counts = (rows: BoardOrder[]) => {
    const late = rows.filter(order => order.health === 'late').length, risk = rows.filter(order => order.health === 'risk').length;
    return <>{b('orderCount', { count: rows.length })}{late > 0 && <span className="ob-text-late"> ● {b('lateCount', { count: late })}</span>}{risk > 0 && <span className="ob-text-risk"> ● {b('riskCount', { count: risk })}</span>}</>;
  };
  const at = (where: string) => orders.filter(order => order.where === where);
  const wins = workspace.data.decided;
  const keys: string[] = grouping === 'stage' ? STAGES : grouping === 'owner' ? OWNERS : DUE_GROUPS;
  const groups: TableGroup[] = quotes ? [
    { key: 'needs', label: b('quotes_needs'), orders: at('newRequest') },
    { key: 'revision', label: <span className="ob-text-risk">{b('quotes_revision')}</span>, orders: at('revision') },
    { key: 'sent', label: b('quotes_sent'), orders: at('quoteReview') },
    { key: 'decided', label: b('quotes_decided'), closed: true, orders: orders.filter(order => !['newRequest', 'revision', 'quoteReview'].includes(order.where)), note: wins && wins.won + wins.lost > 0 ? b('decidedNote', { won: wins.won, lost: wins.lost }) : undefined },
  ] : keys.map(key => {
    const rows = orders.filter(order => (grouping === 'stage' ? order.group : grouping === 'owner' ? order.owner : order.dueGroup) === key);
    return { key: grouping + key, orders: rows, closed: key === 'delivered' && orders.some(isActive), note: rows.length ? counts(rows) : undefined,
      label: grouping === 'stage' ? <StageChip stage={key as Stage} /> : grouping === 'owner' ? (key === 'none' ? b('noNextStep') : <OwnerPill owner={key as Owner} role={role} you={!admin} />) : b('group_' + key) };
  });

  const exportCsv = () => {
    const csv = ordersCsv([[b('col_order'), 'ID', b('filter_brand'), b('filter_stage'), b('col_health'), b('col_next'), b('col_factory'), b('col_due'), b('col_value'), b('currency')],
      ...chosen.map(order => [order.title, order.id, order.brand, b('stage_' + order.group), b('health_' + order.health), order.owner === 'none' ? '' : b('owner_' + order.owner), order.factory, order.due, order.valueCents == null ? '' : (order.valueCents / 100).toFixed(2), order.currency])]);
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url; link.download = 'ceriga-orders.csv'; link.click();
    URL.revokeObjectURL(url);
  };
  const reachable = chosen.filter(order => order.owner === 'factory' && order.factoryId);

  return <>
    {!locked && !quotes && <div className="ob-group-tools">
      <FilterSelect label={b('groupBy', { by: b('groupBy_' + grouping) })} value="" onChange={value => { if (value) setGrouping(value as typeof grouping); }} options={GROUPINGS.map(value => ({ value, label: b('groupBy_' + value) }))} />
      <Segments label={b('layout')} value={gallery ? 'gallery' : 'table'} onChange={value => setGallery(value === 'gallery')} options={[
        { value: 'table', label: <><List aria-hidden /><span className="sr-only">{b('show_table')}</span></> }, { value: 'gallery', label: <><LayoutGrid aria-hidden /><span className="sr-only">{b('show_gallery')}</span></> }]} /></div>}
    {gallery && !quotes ? groups.map(group => <OrderCards key={group.key} workspace={workspace} title={group.label} orders={group.orders} />)
      : <OrdersTable caption={b('allOrders')} columns={layout.map(key => column[key])} groups={groups} selection={admin ? { selected, toggle } : undefined}
        footer={admin ? <><span>{b('activeTotal', { count: orders.filter(isActive).length })}</span><span>{b('bulkHint')}</span></> : quotes ? <span>{b('quotesFooter')}</span> : undefined} />}
    {chosen.length > 0 && <div className="ob-bulk" role="region" aria-label={b('bulkActions')}><strong>{b('selected', { count: chosen.length })}</strong>
      {chosen.length === 1 && chosen[0].group === 'quote' && chosen[0].kind !== 'tech-pack' && <Link className="ob-button" to={assignHref(chosen[0].id)}>{b('action_reassign')}</Link>}
      <button type="button" className="ob-button" disabled={!reachable.length} title={reachable.length ? undefined : b('nudgeNobody')} onClick={() => nudge(reachable)}><Send aria-hidden />{b('nudge')}</button>
      <button type="button" className="ob-button" onClick={exportCsv}><Download aria-hidden />{b('export')}</button>
      <button type="button" className="ob-icon-button" aria-label={b('clearSelection')} onClick={() => setSelected(new Set())}><X aria-hidden /></button></div>}
  </>;
}

function QuoteStatus({ order }: { order: BoardOrder }) {
  const b = useBoardText();
  const state = whereKey(order);
  const tone = state === 'newRequest' ? 'factory' : state === 'revision' ? 'amber' : state === 'quoteReview' ? 'brand' : 'courier';
  return <span><span className={'ob-tag ob-to-' + tone}>{b('where_' + state)}</span>{state === 'revision' && order.reason && <small className="ob-reason" title={order.reason}>{order.reason}</small>}</span>;
}
