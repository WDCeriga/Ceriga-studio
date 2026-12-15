import { useState, type ReactNode } from 'react';
import { GroupToggle, useBoardText, useShowMore } from './parts';
import type { BoardOrder } from '../../../lib/ordersBoard';

export type Column = { key: string; label: string; cell: (order: BoardOrder) => ReactNode; hideLabel?: boolean };
export type TableGroup = { key: string; label: ReactNode; note?: ReactNode; orders: BoardOrder[]; closed?: boolean };
type Selection = { selected: Set<string>; toggle: (ids: string[], on: boolean) => void };

export function OrdersTable({ caption, columns, groups, selection, footer, first = 5 }: {
  caption: string; columns: Column[]; groups: TableGroup[]; selection?: Selection; footer?: ReactNode; first?: number;
}) {
  const b = useBoardText();
  const all = groups.flatMap(group => group.orders.map(order => order.id));
  return <div className="ob-card ob-table-card"><table className="ob-table"><caption className="sr-only">{caption}</caption>
    <thead><tr>{selection && <th scope="col" className="ob-cell-check"><input type="checkbox" aria-label={b('selectAll')} checked={all.length > 0 && all.every(id => selection.selected.has(id))} onChange={event => selection.toggle(all, event.target.checked)} /></th>}
      {columns.map(column => <th scope="col" key={column.key} className={'ob-cell-' + column.key}>{column.hideLabel ? <span className="sr-only">{column.label}</span> : column.label}</th>)}</tr></thead>
    {groups.filter(group => group.orders.length || group.note).map(group => <Group key={group.key} group={group} columns={columns} selection={selection} first={first} />)}
  </table>{footer && <footer>{footer}</footer>}</div>;
}

function Group({ group, columns, selection, first }: { group: TableGroup; columns: Column[]; selection?: Selection; first: number }) {
  const b = useBoardText();
  const [open, setOpen] = useState(!group.closed);
  const { limit, left, more } = useShowMore(group.orders.length, first);
  const span = columns.length + (selection ? 1 : 0);
  return <tbody>
    {group.label && <tr className="ob-group-row"><th scope="rowgroup" colSpan={span}><GroupToggle open={open} onToggle={() => setOpen(value => !value)}>{group.label}<small>{group.note ?? group.orders.length}</small></GroupToggle></th></tr>}
    {open && group.orders.slice(0, limit).map(order => <tr key={order.id} data-selected={selection?.selected.has(order.id) ? '' : undefined}>
      {selection && <td className="ob-cell-check"><input type="checkbox" aria-label={b('selectOrder', { title: order.title })} checked={selection.selected.has(order.id)} onChange={event => selection.toggle([order.id], event.target.checked)} /></td>}
      {columns.map(column => <td key={column.key} className={'ob-cell-' + column.key} data-label={column.hideLabel ? undefined : column.label}>{column.cell(order)}</td>)}
    </tr>)}
    {open && left > 0 && <tr className="ob-more-row"><td colSpan={span}><button type="button" onClick={more}>{b('showMore', { count: left })}</button></td></tr>}
  </tbody>;
}
