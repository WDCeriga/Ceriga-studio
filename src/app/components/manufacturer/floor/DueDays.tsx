import { Link } from 'react-router';
import { activeLocale, useCerigaTranslation } from '../../../i18n/i18n';
import { floorColumn } from '../../../lib/factoryFloor';
import { orderHref, type BoardOrder } from '../../../lib/ordersBoard';
import { boardText, GarmentArt, joined, unitsText } from '../../orders/board/parts';

const iso = (date: Date) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
/** The next two weeks as a rail: every garment sits on the day it is due. */
export function DueDays({ orders, now }: { orders: BoardOrder[]; now: number }) {
  useCerigaTranslation();
  const start = new Date(now), days = Array.from({ length: 14 }, (_, index) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + index));
  return <ol className="fl-days">{days.map((day, index) => { const key = iso(day), due = orders.filter(order => order.due?.slice(0, 10) === key && floorColumn(order));
    return <li key={key} data-today={!index || undefined} data-off={day.getDay() % 6 === 0 || undefined}><time dateTime={key}>{day.toLocaleDateString(activeLocale(), { weekday: 'short' })}<b>{day.getDate()}</b></time>
      {due.slice(0, 2).map(order => { const title = order.title || boardText('untitled'); return <Link key={order.id} to={orderHref(order, 'factory')} aria-label={title} data-tip={[title, joined(unitsText(order), boardText('where_' + order.where))].join('\n')} style={{ '--stage': `var(--st-${floorColumn(order)})` } as React.CSSProperties}><GarmentArt order={order} /></Link>; })}
      {due.length > 2 && <small>+{due.length - 2}</small>}</li>; })}</ol>;
}
