import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { CalendarClock, Check } from 'lucide-react';
import { activeLocale, translateInterfaceLabel } from '../../../i18n/i18n';
import { sendProductionUpdate } from '../../../lib/ordersBoardDb';
import { daysUntil, QUIET_DAYS, type BoardOrder } from '../../../lib/ordersBoard';
import { addDays, orderTabHref } from '../../../lib/orderPage';
import { shortDate, useBoardText } from '../../orders/board/parts';
import { ProductionChecklist } from '../ProductionChecklist';
import { ProductionWorkspace } from '../ProductionWorkspace';
import { OrderPhotos } from './OrderPhotos';
import { Card, useOrderText } from './parts';

export function OrderProductionTab({ order, permissions, releasedAt, factoryId }: { factoryId: string; order: BoardOrder; permissions: string[]; releasedAt?: string }) {
  const o = useOrderText();
  const making = order.group === 'sample' || order.group === 'bulk';
  if (!order.released) return <Card title={o('productionClosed')} text={o('productionClosedText')} />;
  const canUpdate = permissions.includes('production');
  return <>
    {making && canUpdate && <CheckIn key={order.id + ':' + order.progressVersion} order={order} releasedAt={releasedAt} />}
    {(making || order.where === 'quality_control') && canUpdate ? <ProductionWorkspace onlyOrder={order.id} sheet />
      : <ProductionChecklist orderId={order.id} readOnly plan={{ planned: {} }} />}
    <OrderPhotos orderId={order.id} factoryId={factoryId} canAdd={canUpdate} />
    {!making && order.group !== 'delivered' && <Card title={o('nextQc')} text={o(order.group === 'qc' ? 'qcOpenText' : 'qcDoneText')}
      side={<Link className="ob-button" to={orderTabHref(order.id, 'qc')}>{o(order.action === 'submitQc' || order.action === 'fixQc' ? 'submitQc' : 'openQc')}</Link>} />}
  </>;
}

/** The weekly question for one order. Saves through the same production update as the check-in on the Orders page. */
function CheckIn({ order, releasedAt }: { order: BoardOrder; releasedAt?: string }) {
  const o = useOrderText(), b = useBoardText();
  const [delayed, setDelayed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const promised = order.expected ?? order.due, passed = (daysUntil(promised) ?? 0) < 0;
  const last = order.progressAt ?? releasedAt, due = last ? addDays(QUIET_DAYS, Date.parse(last)) : null, late = (daysUntil(due) ?? 1) <= 0;
  const save = async (expected: string | null, reason: string) => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      await sendProductionUpdate({ id: order.id, stage: order.stage ?? 'preparation', version: order.progressVersion ?? 0, expected, delay: reason,
        note: b(reason ? 'checkInNoteDelayed' : 'checkInNote', { date: new Date().toLocaleDateString(activeLocale()) }) });
      toast.success(b('checkInSaved', { title: order.title }));
      window.dispatchEvent(new Event('ceriga-orders-updated'));
      setDelayed(false); setBusy(false);
    } catch (cause) { setError(cause instanceof Error ? cause.message : b('actionFailed')); setBusy(false); }
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void save(String(form.get('date')), String(form.get('reason')).trim());
  };
  return <section className="op-card op-checkin" aria-busy={busy}>
    <header><div><h2>{o('checkIn')}{due && <span className={'op-due' + (late ? ' op-due-now' : '')}><CalendarClock aria-hidden />{o('checkInDue', { date: shortDate(due) })}</span>}</h2>
      <p>{promised ? o('checkInQuestion', { date: shortDate(promised) }) : o('checkInQuestionNoDate')} <small>{order.progressAt ? o('lastCheckIn', { date: shortDate(order.progressAt), state: b(order.delayed ? 'delayed' : 'onTrack') }) : o('noCheckIn')}</small></p></div>
    <div className="op-checkin-actions">
      <button type="button" className="ob-button ob-dark" disabled={busy || passed || !promised} onClick={() => void save(promised?.slice(0, 10) ?? null, '')}><Check aria-hidden />{o('onTrack')}</button>
      <button type="button" className="ob-button" disabled={busy} aria-expanded={delayed || passed} onClick={() => setDelayed(value => !value)}>{o('setNewDate')}</button>
    </div></header>
    {passed && <p>{b('checkInPassed')}</p>}
    {(delayed || passed || !promised) && <form onSubmit={submit}><label>{b('newDate')}<input type="date" name="date" required min={new Date().toLocaleDateString('en-CA')} /></label><label>{b('delayReason')}<input name="reason" required minLength={3} maxLength={500} /></label><button type="submit" className="ob-button ob-dark" disabled={busy}>{b('save')}</button></form>}
    {error && <p className="ob-text-late" role="alert">{translateInterfaceLabel(error)}</p>}
  </section>;
}

export type Event = { id: string; text: ReactNode; at: string };
export function Activity({ events, error }: { events: Event[]; error?: string }) {
  const o = useOrderText();
  const shown = [...events].filter(event => Number.isFinite(Date.parse(event.at))).sort((left, right) => Date.parse(right.at) - Date.parse(left.at)).slice(0, 8);
  return <Card title={o('activity')}>{error && <p role="alert" className="ob-text-late">{translateInterfaceLabel(error)}</p>}
    {shown.length ? <ol className="op-activity">{shown.map(event => <li key={event.id}><span>{event.text}</span><time dateTime={event.at}>{shortDate(event.at)}</time></li>)}</ol> : !error && <p className="ob-muted">{o('noActivity')}</p>}</Card>;
}
