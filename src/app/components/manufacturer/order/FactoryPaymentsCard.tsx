import { useState } from 'react';
import { Check, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { activeLocale, translateInterface, useCerigaTranslation, type TranslationKey } from '../../../i18n/i18n';
import { amountToCents, formatMoney } from '../../../lib/currency';
import { paymentTotals, useFactoryPayments, type FactoryPayment } from '../../../lib/factoryPayments';
import { friendlyError } from '../../../lib/friendlyError';
import { ConfirmDialog } from '../../ConfirmDialog';
import { Card } from './parts';
import './factory-payments.css';

const fp = (key: string, values?: Record<string, string | number>) => translateInterface(('factoryPay.' + key) as TranslationKey, values);
const today = () => new Date().toISOString().slice(0, 10);
const day = (value: string) => new Date(value + 'T12:00:00').toLocaleDateString(activeLocale(), { day: 'numeric', month: 'short', year: 'numeric' });

/** One order's payments to the factory: what was agreed, what is paid, what is left. Ceriga keeps the record; the factory reads it. */
export function FactoryPaymentsCard({ orderId, admin = false }: { orderId: string; admin?: boolean }) {
  useCerigaTranslation();
  const { data, error, save } = useFactoryPayments(orderId, admin);
  const [busy, setBusy] = useState(false), [removing, setRemoving] = useState<FactoryPayment | null>(null), [form, setForm] = useState<{ amount: string; on: string; paid: boolean; note: string } | null>(null);
  if (!data) return admin && error ? <Card title={fp('titleAdmin')}><p role="alert" className="ob-muted">{friendlyError(error, fp('failed'))}</p></Card> : null;
  const { agreed, paid, planned, left, unplanned } = paymentTotals(data), money = (cents: number) => formatMoney(cents, data.currency);
  if (!admin && agreed === null && !data.payments.length) return null;
  const run = async (work: () => Promise<void>, done: string) => { setBusy(true); try { await work(); toast.success(done); return true; } catch (cause) { toast.error(friendlyError(cause, fp('failed'))); return false; } finally { setBusy(false); } };
  const cents = form ? amountToCents(form.amount) : null, valid = cents != null && Number.isFinite(cents) && cents > 0;
  const quick = agreed && unplanned ? [...(!data.payments.length ? [{ label: fp('half'), cents: Math.round(agreed / 2) }] : []), { label: fp(data.payments.length ? 'rest' : 'full'), cents: unplanned }] : [];
  return <Card title={fp(admin ? 'titleAdmin' : 'title')} text={admin ? fp('help', { factory: data.factory }) : undefined} className="fpay">
    {agreed !== null && <>
      <p className="fpay-left"><strong>{money(left!)}</strong> {fp(left ? 'left' : 'allPaid')}</p>
      <div className="fpay-bar" aria-hidden><i style={{ width: `${Math.min(100, paid / Math.max(1, agreed) * 100)}%` }} /><i style={{ width: `${Math.min(100, planned / Math.max(1, agreed) * 100)}%` }} /></div>
      <p className="fpay-facts">{fp('ofAgreed', { paid: money(paid), total: money(agreed) })}{Boolean(data.shippingCents) && ' · ' + fp('withShipping', { amount: money(data.shippingCents!) })}</p>
    </>}
    {data.payments.length > 0 && <ul className="fpay-list">{data.payments.map(row => <li key={row.id}>
      <span data-paid={row.status === 'received' || undefined} aria-hidden>{row.status === 'received' && <Check />}</span>
      <div><b>{formatMoney(row.cents, row.currency)}</b><small>{[row.status === 'received' ? fp('paidOn', { date: day(row.paidOn!) }) : row.expectedOn ? fp('dueOn', { date: day(row.expectedOn) }) : fp('planned'), row.note].filter(Boolean).join(' · ')}</small></div>
      {admin && <>{row.status === 'pending' && <button type="button" className="ob-button" disabled={busy} onClick={() => void run(() => save({ id: row.id, status: 'received', on: today() }), fp('saved'))}>{fp('markPaid')}</button>}
        <button type="button" className="ob-link" disabled={busy} aria-label={fp('remove')} onClick={() => setRemoving(row)}><Trash2 size={14} aria-hidden /></button></>}
    </li>)}</ul>}
    {!admin && !data.payments.length && <p className="ob-muted">{fp('noneYet')}</p>}
    {admin && (form ? <form className="fpay-form" onSubmit={event => { event.preventDefault(); if (valid) void run(() => save({ status: form.paid ? 'received' : 'pending', cents: cents!, currency: data.currency, on: form.on, note: form.note }), fp('saved')).then(ok => { if (ok) setForm(null); }); }}>
      <div className="fpay-choice" role="group" aria-label={fp('state')}>{[true, false].map(value => <button key={String(value)} type="button" aria-pressed={form.paid === value} onClick={() => setForm({ ...form, paid: value })}>{fp(value ? 'alreadyPaid' : 'toPay')}</button>)}</div>
      <label>{fp('amount', { currency: data.currency })}<input autoFocus inputMode="decimal" placeholder="0.00" value={form.amount} onChange={event => setForm({ ...form, amount: event.target.value })} /></label>
      {quick.length > 0 && <div className="fpay-quick">{quick.map(item => <button type="button" key={item.label} onClick={() => setForm({ ...form, amount: (item.cents / 100).toFixed(2) })}>{item.label} · {money(item.cents)}</button>)}</div>}
      <label>{fp(form.paid ? 'date' : 'dueDate')}<input type="date" required={form.paid} max={form.paid ? today() : undefined} value={form.on} onChange={event => setForm({ ...form, on: event.target.value })} /></label>
      <label>{fp('note')}<input maxLength={300} placeholder={fp('noteHint')} value={form.note} onChange={event => setForm({ ...form, note: event.target.value })} /></label>
      <div className="fpay-end"><button type="button" className="ob-button" onClick={() => setForm(null)}>{translateInterface('common.cancel')}</button><button type="submit" className="ob-button ob-dark" disabled={busy || !valid}>{translateInterface('common.save')}</button></div>
    </form> : <button type="button" className="ob-button" onClick={() => setForm({ amount: '', on: today(), paid: true, note: '' })}>{fp('add')}</button>)}
    <ConfirmDialog className="ob-dialog" tone="danger" open={Boolean(removing)} onOpenChange={open => { if (!open) setRemoving(null); }} title={fp('removeTitle')} description={removing ? formatMoney(removing.cents, removing.currency) : ''} confirmLabel={fp('remove')} cancelLabel={translateInterface('common.cancel')}
      onConfirm={() => { const row = removing; if (row) void run(() => save({ id: row.id, status: 'cancelled' }), fp('removed')); }} />
  </Card>;
}
