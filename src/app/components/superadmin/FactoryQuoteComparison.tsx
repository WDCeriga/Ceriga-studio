import { activeLocale as cerigaLocale } from '../../i18n/i18n';
import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { useEffect, useState } from 'react';
import { getSupabase } from '../../lib/supabaseClient';
import { invalidateSuperadminReads } from '../../lib/superadminDb';
import { formatMoney, isCurrency } from '../../lib/currency';
import type { ManufacturerQuoteTierRow } from '../../lib/ordersDb';
import type { SuperAdminOrder } from '../../data/superadminMock';
import './factory-quote-comparison.css';

type FactoryQuote = {
  orderId: string;
  factoryId: string;
  factory: string;
  status: string;
  dueOn: string;
  validUntil?: string;
  comments: string;
  workload: number;
  eligibility: { eligible: boolean; failures: string[]; warnings: string[] };
  tiers: ManufacturerQuoteTierRow[];
};

const statuses: Record<string, string> = {
  pending: 'Pending', submitted: 'Submitted', declined: 'Declined',
  expired: 'Expired', selected: 'Preferred', not_selected: 'Not selected',
};

function combined(tier: ManufacturerQuoteTierRow) {
  return tier.shipping && tier.shipping.currency === tier.currency && Number.isFinite(tier.shipping.priceCents)
    ? tier.manufacturerQuoteCents + tier.shipping.priceCents : null;
}

function money(cents: number | undefined, currency: unknown) {
  return cents != null && isCurrency(currency) ? formatMoney(cents, currency) : 'Missing';
}

export function FactoryQuoteComparison({ orders, focusedOrder, onSelect,canSelect=true }: {
  orders: SuperAdminOrder[]; focusedOrder?: string; canSelect?:boolean;onSelect: (orderId: string) => void;
}) {
  useCerigaTranslation();

  const [rows, setRows] = useState<FactoryQuote[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<FactoryQuote | null>(null);
  const [reason, setReason] = useState('');
  const [reviewed, setReviewed] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { data, error } = await getSupabase().rpc(focusedOrder?'review_factory_comparisons':'admin_factory_comparisons',focusedOrder?{p_order:focusedOrder}:{});
        if (error) throw new Error(error.message);
        if (active) {setRows(data ?? []);setError('');}
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : cerigaTranslate("interface.text_01f57db1941ad3bd"));
      }
    })();
    return () => { active = false; };
  }, [revision, focusedOrder, orders.map(order=>order.id).join(':')]);

  const select = async () => {
    if (!canSelect || !confirm || !reviewed || busy) return;
    setBusy(true);
    setError('');
    try {
      const { data, error } = await getSupabase().rpc('admin_select_factory_quote', {
        p_order: confirm.orderId, p_factory: confirm.factoryId, p_reason: reason.trim() || null,
      });
      if (error || data !== confirm.orderId) throw new Error(error?.message ?? 'Selection was not saved.');
      invalidateSuperadminReads();
      onSelect(confirm.orderId);
      setConfirm(null);
      setRevision(value => value + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : cerigaTranslate("interface.text_18e0b319ac1411c6"));
    } finally {setBusy(false);}
  };

  const orderIds = [...new Set(rows.map(row => row.orderId))];
  if (focusedOrder && orderIds.includes(focusedOrder)) {
    orderIds.splice(orderIds.indexOf(focusedOrder), 1);
    orderIds.unshift(focusedOrder);
  }
  if (!orderIds.length && !error) return null;
  // Figma "Production-review-4": one comparison table per order, a column per manufacturer.
  return <section className="fqc" aria-labelledby="fqc-title">
    <div className="fqc-head">
      <h2 id="fqc-title">{cerigaTranslate("adminReview.compareQuotes")}{orderIds.length > 1 && <span className="fqc-count">{orderIds.length}</span>}</h2>
      <button type="button" className="fqc-link" onClick={() => setRevision(value => value + 1)}>{cerigaTranslate("interface.text_f80e32b61e32f9fa")}</button>
    </div>
    {error && <p role="alert" className="fqc-error">{cerigaTranslateLabel(error)}</p>}
    {orderIds.map(orderId => {
      const quotes = rows.filter(row => row.orderId === orderId);
      const tierIds = [...new Set(quotes.flatMap(quote => quote.tiers.map(tier => tier.id)))];
      const tierLabel = (id: string) => quotes.flatMap(quote => quote.tiers).find(tier => tier.id === id);
      const tierOf = (quote: FactoryQuote, id: string) => quote.tiers.find(tier => tier.id === id);
      const rival = (quote: FactoryQuote, id: string) => quotes.find(candidate => candidate.factoryId !== quote.factoryId && ['submitted','selected'].includes(candidate.status))?.tiers.find(item => item.id === id);
      const confirming = confirm?.orderId === orderId ? confirm : null;
      return <article key={orderId} className="fqc-card">
        <p className="fqc-order">#{orderId.slice(0, 8)} · {orders.find(order => order.id === orderId)?.productName ?? orderId}</p>
        <div className="fqc-table-wrap">
          <table className="fqc-table">
            <thead>
              <tr>
                <th scope="col">{cerigaTranslate("adminReview.quoteDetail")}</th>
                {quotes.map(quote => <th key={quote.factoryId} scope="col">{quote.factory}<span className="fqc-status" data-status={quote.status}>{cerigaTranslateLabel(statuses[quote.status] ?? quote.status)}</span></th>)}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">{cerigaTranslate("adminReview.eligibility")}</th>
                {quotes.map(quote => <td key={quote.factoryId}>
                  {quote.eligibility.eligible ? cerigaTranslate("interface.text_2293fb444314610a") : <span className="fqc-alert">{quote.eligibility.failures.join(' · ')}</span>}
                  <small>{quote.workload}{" "}{cerigaTranslate("interface.text_0285970979d4cc5b")}</small>
                  {!!quote.eligibility.warnings.length && <small>{quote.eligibility.warnings.join(' · ')}</small>}
                </td>)}
              </tr>
              <tr>
                <th scope="row">{cerigaTranslate("manufacturerOrders.due")}</th>
                {quotes.map(quote => <td key={quote.factoryId}>{quote.dueOn}{quote.validUntil && <small>{cerigaTranslate("interface.text_734e5f9725e24162",{value0:(new Date(quote.validUntil).toLocaleDateString(cerigaLocale()))}).replace(/^ · /, '')}</small>}</td>)}
              </tr>
              {tierIds.map(id => {
                const label = tierLabel(id);
                return [
                  tierIds.length > 1 && <tr key={id + ':label'} className="fqc-tier"><th scope="rowgroup" colSpan={quotes.length + 1}>{cerigaTranslateLabel(label?.label ?? '')}</th></tr>,
                  <tr key={id + ':qty'}>
                    <th scope="row">{cerigaTranslate("adminReview.quantity")}</th>
                    {quotes.map(quote => { const tier = tierOf(quote, id); return <td key={quote.factoryId}>{tier ? tier.totalUnits + ' ' + cerigaTranslate("interface.text_c981a30c0e7b420b") : '—'}</td>; })}
                  </tr>,
                  <tr key={id + ':unit'}>
                    <th scope="row">{cerigaTranslate("adminReview.unitCost")}</th>
                    {quotes.map(quote => { const tier = tierOf(quote, id); return <td key={quote.factoryId}>{tier ? money(tier.unitPriceCents, tier.currency) : '—'}</td>; })}
                  </tr>,
                  <tr key={id + ':ship'}>
                    <th scope="row">{cerigaTranslate("nav.shipping")}</th>
                    {quotes.map(quote => { const tier = tierOf(quote, id); return <td key={quote.factoryId}>{tier ? money(tier.shipping?.priceCents, tier.shipping?.currency) : '—'}</td>; })}
                  </tr>,
                  <tr key={id + ':total'} className="fqc-total">
                    <th scope="row">{cerigaTranslate("adminReview.manufacturerTotal")}</th>
                    {quotes.map(quote => {
                      const tier = tierOf(quote, id), other = rival(quote, id);
                      if (!tier) return <td key={quote.factoryId}>—</td>;
                      const total = combined(tier), otherTotal = other ? combined(other) : null;
                      const sameCurrency = Boolean(other && isCurrency(tier.currency) && tier.currency === other.currency);
                      return <td key={quote.factoryId}>
                        {total == null ? <span className="fqc-muted">{cerigaTranslate("interface.text_861e3cde7a7bde2a")}</span> : money(total, tier.currency)}
                        {sameCurrency && total != null && otherTotal != null && total < otherTotal && <span className="fqc-badge">{cerigaTranslate("adminReview.lowerCost")}</span>}
                        {other && !sameCurrency && <small>{cerigaTranslate("interface.text_bcfdc66f97a172af")}</small>}
                      </td>;
                    })}
                  </tr>,
                  <tr key={id + ':lead'}>
                    <th scope="row">{cerigaTranslate("adminReview.leadTime")}</th>
                    {quotes.map(quote => {
                      const tier = tierOf(quote, id), other = rival(quote, id);
                      if (!tier) return <td key={quote.factoryId}>—</td>;
                      return <td key={quote.factoryId}>
                        {tier.leadTimeDays ? cerigaTranslate("adminReview.workingDays",{count:tier.leadTimeDays}) : <span className="fqc-muted">{cerigaTranslate("interface.text_405e947ad2a1245d")}</span>}
                        {tier.leadTimeDays && other?.leadTimeDays && tier.leadTimeDays < other.leadTimeDays ? <span className="fqc-badge">{cerigaTranslate("adminReview.shorterLead")}</span> : null}
                      </td>;
                    })}
                  </tr>,
                ];
              })}
              {!tierIds.length && <tr><th scope="row">{cerigaTranslate("adminReview.quoteDetail")}</th>{quotes.map(quote => <td key={quote.factoryId} className="fqc-muted">{cerigaTranslate("interface.text_fbc2262b8a83f576")}</td>)}</tr>}
              {quotes.some(quote => quote.comments) && <tr>
                <th scope="row">{cerigaTranslate("adminReview.comments")}</th>
                {quotes.map(quote => <td key={quote.factoryId} className="fqc-comments">{quote.comments || '—'}</td>)}
              </tr>}
              {canSelect && <tr className="fqc-actions">
                <th scope="row"><span className="sr-only">{cerigaTranslate("interface.text_f7cb3f64d7cf6713")}</span></th>
                {quotes.map(quote => <td key={quote.factoryId}>
                  {quote.status === 'submitted' && quote.eligibility.eligible && <button type="button" className="fqc-select" aria-pressed={confirming?.factoryId === quote.factoryId}
                    onClick={() => { setConfirm(quote); setReason(''); setReviewed(false); }}>{cerigaTranslate("adminReview.selectFactory", { factory: quote.factory })}</button>}
                </td>)}
              </tr>}
            </tbody>
          </table>
        </div>
        {confirming && <div className="fqc-confirm">
          <h3>{cerigaTranslate("adminReview.confirmFactory", { factory: confirming.factory })}</h3>
          <label>{cerigaTranslate("interface.text_c9f1c7eff4186033")}<textarea maxLength={500} value={reason} onChange={event => setReason(event.target.value)} /></label>
          <label className="fqc-check"><input type="checkbox" checked={reviewed} onChange={event => setReviewed(event.target.checked)} />{cerigaTranslate("interface.text_d2682767c4c2afd4")}</label>
          <div className="fqc-confirm-actions">
            <button type="button" className="fqc-cancel" disabled={busy} onClick={() => setConfirm(null)}>{cerigaTranslate("common.cancel")}</button>
            <button type="button" className="fqc-primary" disabled={!reviewed || busy} onClick={() => void select()}>{cerigaTranslate("common.confirm")}{" "}{confirming.factory}</button>
          </div>
        </div>}
      </article>;
    })}
  </section>;
}
