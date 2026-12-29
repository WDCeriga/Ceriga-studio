import { useEffect, useState } from 'react';
import { photoStep } from './privatePhotos';

export type DateChange = { at: string; before: string | null; after: string | null; reason: string };
export type OrderDatesInfo = {
  stage: 'preparation' | 'cutting_sewing' | 'finishing' | 'quality_control' | 'packing' | 'shipped';
  readyOn: string | null; firstOn: string | null; onHold: boolean; holdReason: string;
  arrivesOn: string | null; shipping: string | null; changes: DateChange[];
};

/** What happens inside "Production", in the order it happens. */
export const FACTORY_STAGES = [['preparation', 'Preparing'], ['cutting_sewing', 'Cutting and sewing'], ['finishing', 'Finishing'], ['quality_control', 'Final checks'], ['packing', 'Packing']] as const;

const at = (iso: string) => new Date(iso + 'T00:00:00Z').getTime();
export const dayLabel = (iso: string, today: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC', ...(iso.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) });
const gap = (from: string, to: string) => { const days = Math.round((at(to) - at(from)) / 864e5), n = Math.abs(days); return days ? `${n} ${n === 1 ? 'day' : 'days'} ${days < 0 ? 'earlier' : 'later'}` : 'same day'; };

/** The headline, the arrival line and what moved, in plain words. */
export function orderDateWords(info: OrderDatesInfo, today: string) {
  const shipped = info.stage === 'shipped', { readyOn, firstOn } = info;
  const overdue = !shipped && !!readyOn && readyOn < today, checking = info.stage === 'quality_control' || info.stage === 'packing';
  const title = shipped ? (info.arrivesOn && info.arrivesOn >= today ? `Expected ${dayLabel(info.arrivesOn, today)}` : 'On its way to you')
    : info.onHold ? 'On hold at the factory'
    : !readyOn ? 'Waiting for a date from the factory'
    : overdue ? (checking ? 'Almost ready to ship' : 'Running late')
    : `Ready to ship ${dayLabel(readyOn, today)}`;
  const line = shipped ? ''
    : info.onHold ? `${info.holdReason ? info.holdReason.replace(/[. ]+$/, '') + '. ' : ''}The new date shows here as soon as there is one.`
    : overdue ? (checking ? 'Your order is made and going through its last checks.' : `It was due to be ready on ${dayLabel(readyOn!, today)}. We are waiting for a new date from the factory.`)
    : info.arrivesOn && readyOn ? `Should reach you around ${dayLabel(info.arrivesOn, today)}.`
    : readyOn ? 'Delivery time comes on top of this.' : '';
  const moved = !shipped && !info.onHold && !overdue && readyOn && firstOn && readyOn !== firstOn && info.changes.length ? { was: dayLabel(firstOn, today), gap: gap(firstOn, readyOn), late: readyOn > firstOn } : null;
  return { title, line, moved };
}
export const changeWords = (change: DateChange, today: string) => !change.after ? 'Put on hold' : `${dayLabel(change.after, today)}${change.before ? `, ${gap(change.before, change.after)}` : ''}`;

export function useOrderDates(orderId: string) {
  /** null until read, before production starts, or while this database has no dates. */
  const [info, setInfo] = useState<OrderDatesInfo | null>(null);
  useEffect(() => {
    let off = false;
    const read = () => void photoStep<OrderDatesInfo>('customer_order_dates', { p_order: orderId }).then(found => { if (!off) setInfo(found); }).catch(() => undefined);
    setInfo(null); read();
    window.addEventListener('focus', read);
    return () => { off = true; window.removeEventListener('focus', read); };
  }, [orderId]);
  return info;
}
