import type { FormEvent } from 'react';
import { Check, Plus, Repeat, Send } from 'lucide-react';
import type { LastQuote } from '../../../lib/lastQuote';
import type { UserOrder } from '../../../data/userOrders';
import { activeLocale, translateInterface, translateInterfaceLabel, useCerigaTranslation } from '../../../i18n/i18n';
import { amountToCents, currencySymbol, formatMoney, type Currency } from '../../../lib/currency';
import { QUOTE_INCLUDES } from '../../../lib/manufacturerQuote';
import { addDays } from '../../../lib/orderPage';
import { ago, shortDate } from '../../orders/board/parts';
import { Card, useOrderText } from './parts';

type Row = { id: string; kind: 'sample' | 'bulk'; label: string; quantity: number; unitPrice: string; days: string };
export type QuoteSheetProps = {
  order: UserOrder; rows: Row[]; currency: Currency; shippingCurrency: Currency; canQuote: boolean; locked: boolean; saving: boolean; stale: boolean; sent: boolean;
  error: string; warnings: string[]; unsaved: boolean; savedAt: string | null; methods: string[]; shippingFor: (id: string) => { priceCents: string; method: string };
  today?: string; validUntil: string; includes: string[]; notes: string; capacity?: (wanted: number) => { left: number; booked: number; fits: boolean } | null;
  /** Set for a repeat order: the prices below started from this earlier quotation. */
  last?: LastQuote | null;
  onRow: (index: number, field: 'unitPrice' | 'days', value: string) => void; onShipping: (id: string, field: 'priceCents' | 'method', value: string) => void;
  onValidUntil: (value: string) => void; onNotes: (value: string) => void; onInclude: (key: string) => void;
  onSave: () => void; onSubmit: (event: FormEvent) => void; onLatest: (keep: boolean) => void;
  declining: boolean; reason: string; onDeclining: (open: boolean) => void; onReason: (value: string) => void; onDecline: () => void;
};

/** How a factory's quotation looks on the order page. Every rule and request stays in ManufacturerQuoteForm. */
export function OrderQuoteSheet(q: QuoteSheetProps) {
  const o = useOrderText();
  const { t } = useCerigaTranslation();
  const number = (value: number) => value.toLocaleString(activeLocale());
  const readOnly = !q.canQuote, off = readOnly || q.locked;
  const sample = q.rows.findIndex(row => row.kind === 'sample');
  const bulk = q.rows.map((row, index) => ({ row, index })).filter(({ row }) => row.kind === 'bulk');
  const wanted = bulk.map(({ row }) => row.quantity), space = wanted.length ? q.capacity?.(Math.max(...wanted)) : null;
  /** A bulk order after a sample has nothing to fill in from. */
  const repeats = Boolean(q.last?.tiers.some(tier => tier.unitPriceCents && q.rows.some(row => row.kind === tier.kind)));
  const quoted = Boolean(q.order.manufacturerQuote?.length);
  const ready = (days: string) => /^[1-9]\d{0,3}$/.test(days) && Number(days) <= 3650 ? o('readyAbout', { date: shortDate(addDays(Number(days))) }) : ' ';
  const price = (row: Row, index: number) => <span className="op-money"><i aria-hidden>{currencySymbol(q.currency)}</i>
    <input type="number" inputMode="decimal" min="0.01" max="1000000000" step="0.01" required disabled={off} placeholder="0.00" value={row.unitPrice} aria-label={o('priceFor', { option: translateInterfaceLabel(row.label), currency: q.currency })} onChange={event => q.onRow(index, 'unitPrice', event.target.value)} /></span>;
  const days = (row: Row, index: number) => <span className="op-days"><input type="number" inputMode="numeric" min="1" max="3650" step="1" required disabled={off} value={row.days} aria-label={o('daysFor', { option: translateInterfaceLabel(row.label) })} onChange={event => q.onRow(index, 'days', event.target.value)} /><i aria-hidden>{o('days')}</i></span>;
  const total = (row: Row) => { const cents = amountToCents(row.unitPrice); return cents ? formatMoney(cents * row.quantity, q.currency) : '—'; };
  const name = (row: Row) => row.kind === 'sample' ? o('sampleUnits', { count: row.quantity }) : t('adminOrders.units', { count: row.quantity });

  if (readOnly && !quoted) return <Card title={o('quoteClosed')} text={q.order.factoryRejectReason ? undefined : translateInterface('interface.text_24b225a56af2e767')}>
    {q.order.factoryRejectReason && <p className="op-note">{q.order.factoryRejectReason}</p>}</Card>;

  return <form className="op-quote" onSubmit={q.onSubmit} aria-busy={q.saving}>
    {q.warnings.map(text => <p key={text} role="alert" className="ob-note">{text}</p>)}
    {q.stale && <div role="alert" className="ob-note"><p>{t('workflow.draftConflict')}</p><span className="ob-actions"><button type="button" className="ob-button" disabled={q.saving} onClick={() => q.onLatest(true)}>{t('workflow.keepDraft')}</button><button type="button" className="ob-button" disabled={q.saving} onClick={() => q.onLatest(false)}>{t('workflow.loadLatest')}</button></span></div>}
    {q.canQuote && q.order.factoryStatus === 'quoted' && !q.unsaved && <p role="status" className="ob-good">{o('quoteSentNote')}</p>}
    {readOnly && <p className="ob-good">{o('quoteFinal')}</p>}
    {q.canQuote && q.last && !quoted && <p className="op-repeat"><Repeat aria-hidden /><span><strong>{o('repeatTitle')}</strong>{repeats ? o('repeatText', { units: q.last.tiers.filter(tier => tier.kind === 'bulk' || q.last!.tiers.length === 1).map(tier => number(tier.units)).join(' / '), date: shortDate(q.last.at ?? undefined) }) : o('repeatSampleOnly', { date: shortDate(q.last.at ?? undefined) })}</span></p>}
    {!q.rows.length && <p role="alert" className="ob-note">{translateInterface('interface.text_8da1af6b3efeae82')}</p>}

    {sample >= 0 && <Card title={o('sampleTitle')} text={o('sampleText', { count: q.rows[sample].quantity })}>
      <div className="op-fields">
        <label><span>{o('samplePrice')}</span>{price(q.rows[sample], sample)}</label>
        <label><span>{o('unitsLabel')}</span><input disabled value={number(q.rows[sample].quantity)} readOnly /><small>{o('setByClient')}</small></label>
        <label><span>{o('leadTime')}</span>{days(q.rows[sample], sample)}<small>{ready(q.rows[sample].days)}</small></label>
      </div>
    </Card>}

    {bulk.length > 0 && <Card title={o('bulkTitle')} text={o('bulkText')}>
      <table className="op-table"><thead><tr><th scope="col">{t('orders.quantity')}</th><th scope="col">{o('unitPrice')}</th><th scope="col">{o('leadTime')}</th><th scope="col">{o('totalAtQuantity')}</th></tr></thead>
        <tbody>{bulk.map(({ row, index }) => <tr key={row.id}><th scope="row"><span className="op-fixed">{number(row.quantity)}</span></th><td data-label={o('unitPrice')}>{price(row, index)}</td><td data-label={o('leadTime')}>{days(row, index)}</td><td data-label={o('totalAtQuantity')}><strong aria-live="polite">{total(row)}</strong></td></tr>)}</tbody></table>
      {q.canQuote && space && <p className={space.fits ? 'ob-good' : 'ob-warn'}>{space.fits && <Check aria-hidden />}{o(space.fits ? 'roomFor' : 'roomShort', { left: number(space.left), booked: space.booked, wanted: wanted.map(number).join(' / ') })}</p>}
    </Card>}

    {q.rows.length > 0 && <Card title={o('shippingTitle')} text={o('shippingText')}>
      {q.canQuote && !q.locked && !q.methods.length && <p className="ob-note">{translateInterface('interface.text_b2f94701fd0e2dd5')}</p>}
      <table className="op-table"><thead><tr><th scope="col">{o('option')}</th><th scope="col">{o('shippingMethod')}</th><th scope="col">{o('shippingPrice')}</th></tr></thead>
        <tbody>{q.rows.map(row => { const shipping = q.shippingFor(row.id), methods = readOnly && shipping.method && !q.methods.includes(shipping.method) ? [shipping.method] : q.methods; return <tr key={row.id}><th scope="row">{name(row)}</th>
          <td data-label={o('shippingMethod')}><select required disabled={off || !q.methods.length} value={shipping.method} aria-label={o('methodFor', { option: name(row) })} onChange={event => q.onShipping(row.id, 'method', event.target.value)}>
            <option value="" disabled>{o('chooseMethod')}</option>{methods.map(method => <option key={method} value={method}>{translateInterfaceLabel(method)}</option>)}</select></td>
          <td data-label={o('shippingPrice')}><span className="op-money"><i aria-hidden>{currencySymbol(q.shippingCurrency)}</i><input type="number" inputMode="decimal" min="0" step="0.01" required disabled={off} placeholder="0.00" value={shipping.priceCents} aria-label={o('shippingFor', { option: name(row), currency: q.shippingCurrency })} onChange={event => q.onShipping(row.id, 'priceCents', event.target.value)} /></span></td></tr>; })}</tbody></table>
      <label className="op-valid"><span>{t('manufacturerQuotes.validUntil')}</span><input type="date" required disabled={off} min={q.today} value={q.validUntil} onChange={event => q.onValidUntil(event.target.value)} /><small>{t('manufacturerQuotes.validityHelp')}</small></label>
    </Card>}

    <Card title={o('includedTitle')} text={o('includedText')}>
      <div className="op-chips" role="group" aria-label={o('includedTitle')}>{QUOTE_INCLUDES.map(key => { const on = q.includes.includes(key); return <button type="button" key={key} aria-pressed={on} disabled={off} onClick={() => q.onInclude(key)}>{on ? <Check aria-hidden /> : <Plus aria-hidden />}{o('include_' + key)}</button>; })}</div>
    </Card>

    <Card title={o('noteTitle')} text={o('noteText')}><textarea rows={3} maxLength={2000} disabled={off} value={q.notes} aria-label={o('noteTitle')} placeholder={q.canQuote ? o('notePlaceholder') : undefined} onChange={event => q.onNotes(event.target.value)} /></Card>

    {q.declining && q.canQuote && <Card title={o('declineTitle')} text={o('declineText')} className="op-decline">
      <textarea rows={3} maxLength={2000} autoFocus disabled={q.saving} value={q.reason} aria-label={o('declineText')} onChange={event => q.onReason(event.target.value)} />
      <div className="ob-actions"><button type="button" className="ob-button" disabled={q.saving} onClick={() => q.onDeclining(false)}>{t('common.cancel')}</button><button type="button" className="ob-button ob-red" disabled={q.saving || q.reason.trim().length < 3} onClick={q.onDecline}>{o('declineConfirm')}</button></div>
    </Card>}

    {q.error && <p role="alert" className="ob-error">{translateInterfaceLabel(q.error)}</p>}
    {q.canQuote && <footer className="op-bar">
      <span role="status">{q.saving ? t('common.saving') : q.unsaved ? o('unsaved') : q.savedAt ? <><Check aria-hidden />{o('draftSaved', { time: ago(q.savedAt) })}</> : null}</span>
      <button type="button" className="ob-button" disabled={q.saving} aria-expanded={q.declining} onClick={() => q.onDeclining(!q.declining)}>{o('decline')}</button>
      <button type="button" className="ob-button" disabled={q.saving || q.stale || !q.rows.length} onClick={q.onSave}>{t('adminOrders.saveDraft')}</button>
      <button type="submit" className="ob-button ob-red" disabled={q.locked || q.stale || q.sent || !q.rows.length}><Send aria-hidden />{o(q.order.factoryStatus === 'quoted' ? 'updateQuote' : 'submitQuote')}</button>
    </footer>}
  </form>;
}
