import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { activeLocale, translateInterface as t, useCerigaTranslation } from '../../../i18n/i18n';
import { Card, Facts } from '../../manufacturer/order/parts';
import { amountToCents, formatMoney } from '../../../lib/currency';
import { friendlyError } from '../../../lib/friendlyError';
import { deleteAdjustment, loadOrderPayments, recordAdjustment, setBalanceDue, type OrderPaymentRecord, type PaymentCurrency } from '../../../lib/orderPaymentRecords';

const today = () => new Date().toISOString().slice(0, 10);
const day = (value: string) => new Date(value.length === 10 ? value + 'T00:00:00' : value).toLocaleDateString(activeLocale(), { day: 'numeric', month: 'short', year: 'numeric' });

/** Payments on one order: what was paid, when the balance is due, and refunds or chargebacks. Feeds Statistics → Financial. */
export function OrderPaymentsCard({ orderId }: { orderId: string }) {
  useCerigaTranslation();
  const [record, setRecord] = useState<OrderPaymentRecord | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [due, setDue] = useState('');
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ kind: 'refund' as 'refund' | 'chargeback', amount: '', currency: 'EUR' as PaymentCurrency, occurredOn: today(), reason: '' });

  const apply = (next: OrderPaymentRecord) => { setRecord(next); setDue(next.balanceDueOn ?? ''); setError(''); };
  useEffect(() => {
    let off = false;
    loadOrderPayments(orderId).then(next => { if (!off) apply(next); }).catch(e => { if (!off) setError(friendlyError(e, t('adminOrderDetail.pay_loadFailed'))); });
    return () => { off = true; };
  }, [orderId]);

  const run = async (action: () => Promise<OrderPaymentRecord>, done: string) => {
    setBusy(true);
    try { apply(await action()); toast.success(done); return true; }
    catch (e) { toast.error(friendlyError(e, t('adminOrderDetail.pay_saveFailed'))); return false; }
    finally { setBusy(false); }
  };

  if (!record) return <Card title={t('adminOrderDetail.pay_title')}>{error ? <p role="alert" className="ob-muted">{error}</p> : <p role="status" className="ob-muted">{t('adminOrderDetail.pay_loading')}</p>}</Card>;

  const currency = record.priceCurrency ?? record.paidCurrency ?? 'EUR';
  const refunded = record.adjustments.filter(a => a.currency === currency).reduce((n, a) => n + a.cents, 0);
  const balance = record.priceCents != null ? Math.max(0, record.priceCents - record.paidCents) : null;
  const cents = amountToCents(form.amount);
  const validAmount = cents != null && Number.isFinite(cents) && cents > 0;
  const saveDue = () => run(() => setBalanceDue(orderId, due || null), due ? t('adminOrderDetail.pay_dueSaved') : t('adminOrderDetail.pay_dueCleared'));
  const add = async () => {
    if (!validAmount) return;
    if (await run(() => recordAdjustment(orderId, { kind: form.kind, cents: cents!, currency: form.currency, occurredOn: form.occurredOn, reason: form.reason }), t('adminOrderDetail.pay_adjustmentSaved'))) {
      setAdding(false); setForm(f => ({ ...f, amount: '', reason: '' }));
    }
  };

  return <Card title={t('adminOrderDetail.pay_title')} text={t('adminOrderDetail.pay_help')} className="od-payments">
    <Facts rows={[
      [t('adminOrderDetail.pay_price'), record.priceCents != null ? formatMoney(record.priceCents, currency) : t('adminOrderDetail.pay_noPrice')],
      [t('adminOrderDetail.pay_paid'), formatMoney(record.paidCents, currency)],
      [t('adminOrderDetail.pay_balance'), balance != null && formatMoney(balance, currency)],
      [t('adminOrderDetail.pay_refunded'), refunded > 0 && formatMoney(refunded, currency)],
    ]} />
    {record.payments.some(payment => payment.method) && <ul className="od-pay-list">{record.payments.filter(payment => payment.method).map((payment, index) => <li key={index}>
      <span><strong>{t('adminOrderDetail.pay_direct')} · {formatMoney(payment.cents, payment.currency)}</strong><small>{[day(payment.paidAt), t('adminOrderDetail.pay_method_' + payment.method), payment.reference].filter(Boolean).join(' · ')}</small></span>
    </li>)}</ul>}
    {balance != null && balance > 0 && <div className="od-pay-row">
      <label htmlFor={'due-' + orderId}>{t('adminOrderDetail.pay_dueBy')}</label>
      <input id={'due-' + orderId} type="date" value={due} disabled={busy} onChange={e => setDue(e.target.value)} />
      <button type="button" className="ob-button" disabled={busy || due === (record.balanceDueOn ?? '')} onClick={() => void saveDue()}>{t('common.save')}</button>
    </div>}
    {record.adjustments.length > 0 && <ul className="od-pay-list">{record.adjustments.map(a => <li key={a.id}>
      <span><strong>{t('adminOrderDetail.pay_kind_' + a.kind)} · {formatMoney(a.cents, a.currency)}</strong><small>{day(a.occurredOn)}{a.reason ? ' · ' + a.reason : ''}</small></span>
      <button type="button" className="ob-link" aria-label={t('adminOrderDetail.pay_remove')} title={t('adminOrderDetail.pay_remove')} disabled={busy}
        onClick={() => { if (window.confirm(t('adminOrderDetail.pay_removeConfirm'))) void run(() => deleteAdjustment(a.id), t('adminOrderDetail.pay_removed')); }}><Trash2 size={14} aria-hidden /></button>
    </li>)}</ul>}
    {adding ? <form className="od-pay-form" onSubmit={e => { e.preventDefault(); void add(); }}>
      <label>{t('adminOrderDetail.pay_type')}<select value={form.kind} onChange={e => setForm(f => ({ ...f, kind: e.target.value as 'refund' | 'chargeback' }))}>
        <option value="refund">{t('adminOrderDetail.pay_kind_refund')}</option><option value="chargeback">{t('adminOrderDetail.pay_kind_chargeback')}</option></select></label>
      <label>{t('adminOrderDetail.pay_amount')}<span className="od-pay-money">
        <select aria-label={t('adminOrderDetail.currency')} value={form.currency} onChange={e => setForm(f => ({ ...f, currency: e.target.value as PaymentCurrency }))}>{(['EUR', 'USD', 'GBP'] as const).map(c => <option key={c}>{c}</option>)}</select>
        <input inputMode="decimal" placeholder="0.00" required value={form.amount} aria-invalid={form.amount !== '' && !validAmount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} /></span></label>
      <label>{t('adminOrderDetail.pay_date')}<input type="date" max={today()} required value={form.occurredOn} onChange={e => setForm(f => ({ ...f, occurredOn: e.target.value }))} /></label>
      <label>{t('adminOrderDetail.pay_reason')}<input maxLength={500} value={form.reason} onChange={e => setForm(f => ({ ...f, reason: e.target.value }))} /></label>
      <div className="od-pay-actions"><button type="button" className="ob-button" disabled={busy} onClick={() => setAdding(false)}>{t('common.cancel')}</button>
        <button type="submit" className="ob-button ob-dark" disabled={busy || !validAmount}>{t('adminOrderDetail.pay_record')}</button></div>
    </form> : <button type="button" className="ob-button" onClick={() => { setForm(f => ({ ...f, currency })); setAdding(true); }}>{t('adminOrderDetail.pay_add')}</button>}
  </Card>;
}
