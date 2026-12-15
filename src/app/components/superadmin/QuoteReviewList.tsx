import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { Check, ChevronLeft, MessageSquare } from 'lucide-react';
import { ConfirmDialog } from '../ConfirmDialog';
import { FreightReview } from '../freight/FreightReview';
import { FactoryQuoteComparison } from './FactoryQuoteComparison';
import { translateInterfaceLabel } from '../../i18n/i18n';
import { getOrderQuoteTiers, resolveMarginForManufacturer, withCalculatedQuoteTiers, type SuperAdminOrder } from '../../data/superadminMock';
import { adminPatchOrder, fetchAllOrders, invalidateSuperadminReads } from '../../lib/superadminDb';
import { reviewManufacturerQuotation } from '../../lib/manufacturerQuote';
import { amountToCents, formatMoney, isCurrency } from '../../lib/currency';
import { daysSince, orderCode, type BoardOrder } from '../../lib/ordersBoard';
import { dueText, Empty, GarmentArt, HealthPill, joined, unitsText, useBoardText } from '../orders/board/parts';
import { QuickList, type QuickControls } from '../orders/board/QuickList';
import type { Workspace } from '../orders/board/OrdersWorkspace';

export function QuoteReviewList({ orders, workspace, onChanged }: { orders: BoardOrder[]; workspace: Workspace; onChanged: () => void }) {
  const b = useBoardText();
  const approve = useRef<() => void>(() => {});
  const at = (...keys: string[]) => orders.filter(order => keys.includes(order.where));
  const review = at('quoteReview');
  const oldest = Math.max(0, ...review.map(order => daysSince(order.updatedAt)));
  return <QuickList tabs={[{ key: 'review', label: b('quick_review'), orders: review }, { key: 'factory', label: b('quick_factory'), orders: at('waitingQuote', 'revision') }, { key: 'sent', label: b('quick_sent'), orders: at('withBrand') }]}
    line={order => joined(order.brand, order.factory ?? (order.quotesIn ? b('factoryQuotes', { count: order.quotesIn }) : ''), dueText(order))} note={review.length > 0 && b('oldest', { count: oldest })}
    shortcut={b('reviewKeys')} onShortcut={event => { const typing = (event.target as HTMLElement | null)?.closest('input,textarea,select'); if (typing || event.ctrlKey || event.metaKey || event.altKey || event.key.toLowerCase() !== 'a') return false; approve.current(); return true; }}
    done={<Empty done title={b('reviewDone')} text={b('reviewDoneText')}><button type="button" className="ob-button ob-dark" onClick={() => workspace.go({ view: 'needs' })}>{b('backToNeeds')}</button></Empty>}>
    {controls => <ReviewOrder key={controls.order.id} {...controls} workspace={workspace} approve={approve} onChanged={onChanged} />}
  </QuickList>;
}

function ReviewOrder({ order, position, previous, next, finish, workspace, approve, onChanged }: QuickControls & { workspace: Workspace; approve: { current: () => void }; onChanged: () => void }) {
  const b = useBoardText();
  const [full, setFull] = useState<SuperAdminOrder | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [shippingReady, setShippingReady] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [revising, setRevising] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const reviewable = order.where === 'quoteReview';

  useEffect(() => {
    let current = true;
    setError('');
    if (revision) invalidateSuperadminReads();
    fetchAllOrders(order.id).then(([found]) => {
      if (!current) return;
      if (!found) throw new Error('This order is no longer available.');
      setFull(found);
      const margin = found.cerigaMarginPercent ?? resolveMarginForManufacturer(found.manufacturerId, found.manufacturerName).platformMarginPercent;
      setPrices(Object.fromEntries(withCalculatedQuoteTiers(getOrderQuoteTiers(found), margin).map(tier => [tier.id, ((tier.finalPriceCents ?? tier.manufacturingSubtotalCents ?? tier.calculatedPriceCents ?? 0) / 100).toFixed(2)])));
    }).catch(cause => { if (current) setError(cause instanceof Error ? cause.message : b('actionFailed')); });
    return () => { current = false; };
  }, [order.id, revision]);

  const margin = full ? full.cerigaMarginPercent ?? resolveMarginForManufacturer(full.manufacturerId, full.manufacturerName).platformMarginPercent : 0;
  const tiers = full ? withCalculatedQuoteTiers(getOrderQuoteTiers(full), margin) : [];
  const choosing = reviewable && (order.quotesIn ?? 0) > 0 && !full?.manufacturerId;
  const cents = tiers.map(tier => amountToCents(prices[tier.id] ?? ''));
  const pricesValid = tiers.length > 0 && cents.every(value => value !== undefined && Number.isSafeInteger(value) && value > 0);
  const ready = reviewable && pricesValid && shippingReady && !busy;
  approve.current = () => { if (ready) setConfirming(true); else if (reviewable) toast.info(b(!pricesValid ? 'pricesNeeded' : 'shippingNeeded')); };
  const money = (value: number, currency: unknown) => isCurrency(currency) ? formatMoney(value, currency) : b('noCurrency');
  const record = order.factoryId ? workspace.data.onTime?.[order.factoryId] : undefined;

  const act = async (work: () => Promise<unknown>, result: string, message: string) => {
    if (busy) return;
    setBusy(true);
    try { await work(); toast.success(message); finish(order.id, result); onChanged(); }
    catch (cause) { toast.error(translateInterfaceLabel(cause instanceof Error ? cause.message : b('actionFailed'))); setBusy(false); }
  };

  return <section className="ob-quick-main" aria-busy={busy}>
    <header><GarmentArt order={order} /><div><h2><Link to={'/superadmin/orders/' + order.id} onClick={() => workspace.visit(order.id)}>{order.title}</Link><HealthPill health={order.health} /></h2>
      <p>{joined(orderCode(order.id, 'admin'), order.brand, unitsText(order), dueText(order))}</p></div>{position}</header>
    {error && <div className="ob-error" role="alert"><p>{translateInterfaceLabel(error)}</p><button type="button" className="ob-button" onClick={() => setRevision(value => value + 1)}>{b('retry')}</button></div>}
    {!full && !error && <p role="status" className="ob-muted">{b('loading')}</p>}
    {full && choosing && <FactoryQuoteComparison orders={[full]} focusedOrder={full.id} onSelect={() => { invalidateSuperadminReads(); setRevision(value => value + 1); onChanged(); }} />}
    {full && !choosing && tiers.length > 0 && <>
      <div><h3>{b('factoryQuotesFor')}</h3><div className="ob-scroll"><table className="ob-table"><thead><tr><th scope="col">{b('col_factory')}</th>{tiers.map(tier => <th scope="col" key={tier.id}>{translateInterfaceLabel(tier.label)}</th>)}<th scope="col">{b('leadTime')}</th><th scope="col">{b('onTime')}</th></tr></thead>
        <tbody><tr className="ob-picked"><td data-label={b('col_factory')}><strong>{order.factory ?? full.manufacturerName}</strong></td>{tiers.map(tier => <td key={tier.id} data-label={translateInterfaceLabel(tier.label)}>{money(tier.manufacturerQuoteCents, tier.currency)}{tier.totalUnits > 1 && <small> · {b('perUnit', { price: money(Math.round(tier.manufacturerQuoteCents / tier.totalUnits), tier.currency) })}</small>}</td>)}
          <td data-label={b('leadTime')}>{joined(...[...new Set(tiers.map(tier => tier.leadTimeDays))].map(days => days ? b('dayCount', { count: days }) : '')) || '—'}</td><td data-label={b('onTime')}>{record?.measured ? Math.round(record.onTime / record.measured * 100) + '%' : b('noHistory')}</td></tr></tbody></table></div></div>
      <div><h3>{b('priceToBrand', { factory: order.factory ?? full.manufacturerName ?? '' })}</h3><div className="ob-prices">{tiers.map((tier, index) => {
        const price = cents[index], share = price ? Math.round((price - tier.manufacturerQuoteCents) / price * 100) : null;
        return <div key={tier.id}><span className="ob-muted">{translateInterfaceLabel(tier.label)}</span><label>{money(tier.manufacturerQuoteCents, tier.currency)} →<input inputMode="decimal" disabled={!reviewable || busy} aria-label={b('priceFor', { option: translateInterfaceLabel(tier.label) })} value={prices[tier.id] ?? ''} onChange={event => setPrices(current => ({ ...current, [tier.id]: event.target.value }))} /></label>
          <small className="ob-muted">{share === null ? b('enterPrice') : joined(b('marginShare', { percent: share }), tier.totalUnits > 1 && price && b('perUnit', { price: money(Math.round(price / tier.totalUnits), tier.currency) }))}</small></div>;
      })}</div></div>
      {reviewable && <><FreightReview orderId={order.id} onReady={setShippingReady} />
        {pricesValid && (cents.every((value, index) => value! >= (tiers[index].calculatedPriceCents ?? 0)) ? <p className="ob-good">{b('marginGood', { percent: margin })}</p> : <p className="ob-warn">{b('marginLow', { percent: margin })}</p>)}
        {!shippingReady && <p className="ob-warn">{b('shippingNeeded')}</p>}</>}
    </>}
    {full && !choosing && !tiers.length && <p className="ob-muted">{b('noQuoteYet')}</p>}
    {revising && <form className="ob-revise" onSubmit={event => { event.preventDefault(); void act(() => reviewManufacturerQuotation(order.id, reason.trim(), 'revise'), b('sentBack'), b('sentBackToast')); }}>
      <label htmlFor="ob-revise-reason"><strong>{b('reviseReason')}</strong></label><textarea id="ob-revise-reason" autoFocus required minLength={3} maxLength={2000} rows={3} value={reason} onChange={event => setReason(event.target.value)} />
      <div><button type="button" className="ob-button" onClick={() => setRevising(false)}>{b('cancel')}</button><button type="submit" className="ob-button ob-dark" disabled={busy || reason.trim().length < 3}>{b('sendToFactory')}</button></div></form>}
    <footer><button type="button" className="ob-button" onClick={previous}><ChevronLeft aria-hidden />{b('previous')}<kbd aria-hidden>K</kbd></button><button type="button" className="ob-button" onClick={next}>{b('skip')}<kbd aria-hidden>J</kbd></button><span />
      {reviewable && !choosing && tiers.length > 0 && <><button type="button" className="ob-button" disabled={busy || revising} onClick={() => setRevising(true)}><MessageSquare aria-hidden />{b('askRevise')}</button>
        <button type="button" className="ob-button ob-red" disabled={!ready} onClick={() => setConfirming(true)}><Check aria-hidden />{b('approveSend')}<kbd aria-hidden>A</kbd></button></>}</footer>
    <ConfirmDialog className="ob-dialog" open={confirming} onOpenChange={setConfirming} title={b('approveTitle', { title: order.title })} description={b('approveText', { brand: order.brand ?? '', prices: joined(...tiers.map((tier, index) => translateInterfaceLabel(tier.label) + ' ' + money(cents[index] ?? 0, tier.currency))) })}
      confirmLabel={b('approveSend')} cancelLabel={b('cancel')} onConfirm={() => void act(() => adminPatchOrder(order.id, { approvedPrices: tiers.map((tier, index) => ({ id: tier.id, cents: cents[index]!, feesCents: 0, taxCents: 0, dutiesCents: 0, otherCents: 0 })) }), b('approved'), b('approvedToast'))} />
  </section>;
}
