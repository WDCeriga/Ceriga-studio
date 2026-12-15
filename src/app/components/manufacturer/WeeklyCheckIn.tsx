import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Bell, Check } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../ui/dialog';
import { activeLocale, translateInterfaceLabel } from '../../i18n/i18n';
import { sendProductionUpdate } from '../../lib/ordersBoardDb';
import { daysUntil, type BoardOrder } from '../../lib/ordersBoard';
import { GarmentArt, joined, shortDate, useBoardText } from '../orders/board/parts';

/** Blue banner on the production view and the dialog behind it: one answer per order keeps its date honest. */
export function WeeklyCheckIn({ orders, onSaved }: { orders: BoardOrder[]; onSaved: () => void }) {
  const b = useBoardText();
  const [queue, setQueue] = useState<BoardOrder[] | null>(null);
  const [saved, setSaved] = useState<string[]>([]);
  if (!orders.length && !queue) return null;
  const left = (queue ?? []).filter(order => !saved.includes(order.id));
  const close = () => { setQueue(null); setSaved([]); if (saved.length) onSaved(); };
  return <>
    {orders.length > 0 && <div className="ob-banner"><Bell aria-hidden /><div><strong>{b('checkInDue', { count: orders.length })}</strong><p>{b('checkInText')}</p></div><button type="button" className="ob-button" onClick={() => setQueue(orders)}>{b('checkInStart')}</button></div>}
    <Dialog open={Boolean(queue)} onOpenChange={open => { if (!open) close(); }}><DialogContent className="ob ob-sheet sm:max-w-xl">
      <DialogTitle>{b('checkInTitle')}</DialogTitle><DialogDescription>{b('checkInText')}</DialogDescription>
      {left.length ? <ul>{left.map(order => <CheckInRow key={order.id} order={order} onDone={() => setSaved(previous => [...previous, order.id])} />)}</ul>
        : <p className="ob-good" role="status">{b('checkInDone', { count: saved.length })}</p>}
      <button type="button" className="ob-button" onClick={close}>{b('close')}</button>
    </DialogContent></Dialog>
  </>;
}

function CheckInRow({ order, onDone }: { order: BoardOrder; onDone: () => void }) {
  const b = useBoardText();
  const [delayed, setDelayed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const promised = order.expected ?? order.due;
  const passed = (daysUntil(promised) ?? 0) < 0;
  const today = new Date().toLocaleDateString('en-CA');
  const save = async (expected: string | null, reason: string) => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      await sendProductionUpdate({ id: order.id, stage: order.stage ?? 'preparation', version: order.progressVersion ?? 0, expected, delay: reason,
        note: b(reason ? 'checkInNoteDelayed' : 'checkInNote', { date: new Date().toLocaleDateString(activeLocale()) }) });
      toast.success(b('checkInSaved', { title: order.title }));
      onDone();
    } catch (cause) { setError(cause instanceof Error ? cause.message : b('actionFailed')); setBusy(false); }
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void save(String(form.get('date')), String(form.get('reason')).trim());
  };
  return <li><div><span className="ob-order"><GarmentArt order={order} /><span><strong>{order.title}</strong><small>{joined(order.client, b('where_' + order.where), promised && b('shipBy', { date: shortDate(promised) }))}</small></span></span>
    <span className="ob-actions"><button type="button" className="ob-button" disabled={busy || passed} title={passed ? b('checkInPassed') : undefined} onClick={() => void save(promised?.slice(0, 10) ?? null, '')}><Check aria-hidden />{b('onTrack')}</button>
      <button type="button" className="ob-button" aria-expanded={delayed || passed} disabled={busy} onClick={() => setDelayed(value => !value)}>{b('delayed')}</button></span></div>
    {(delayed || passed) && <form onSubmit={submit}><label>{b('newDate')}<input type="date" name="date" required min={today} /></label><label>{b('delayReason')}<input name="reason" required minLength={3} maxLength={500} /></label>
      <button type="submit" className="ob-button ob-dark" disabled={busy}>{b('save')}</button></form>}
    {error && <p className="ob-text-late" role="alert">{translateInterfaceLabel(error)}</p>}</li>;
}
