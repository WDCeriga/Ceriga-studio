import { BackButton } from '../ui/BackButton';
import { useEffect, useState, type ReactNode } from 'react';
import { orderReference } from '../../lib/factoryOrderHistory';
import { Link } from 'react-router';
import { ArrowUpRight, Check, Clock, Copy, MessageCircle, Pencil, Receipt, RefreshCw, Repeat, Truck } from 'lucide-react';
import { countryLabel, unitText } from '../../data/orderDelivery';
import { LINE_STAGES, euro, garmentLabel, orderNextStep, stageIndex, units } from '../../lib/appOverview';
import { RETURN_STATE, useEditorExit } from '../../lib/navigation';
import {
  canEditOrder,
  canUseFreeRevision,
  checkoutPath,
  formatEuro,
  formatPriceValidUntil,
  getPriceOption,
  PRICE_VALIDITY_WEEKS,
  updateUserOrder,
  type OrderPriceOption,
  type UserOrder,
} from '../../data/userOrders';
import { ORDER_SIZE_KEYS } from '../../data/builderSteps';
import { sumBreakdown, type OrderQuantityPlan } from '../../data/orderQuantities';
import { useProgressPhotos } from '../../lib/progressPhotos';
import { GarmentFlatIcon } from '../studio/GarmentFlatIcon';
import { ClothRun, FabricRoll, SizePiles } from '../studio/OrderRun';
import { OrderArt, orderStatus } from '../studio/OrderArt';
import { useProjects } from '../../hooks/useProjects';
import { builderPath } from '../../lib/projectFlow';
import { OrderDates } from './OrderDates';
import { readTracking } from '../../lib/tracking';
import { usePriceChoice } from '../../lib/priceChoice';
import { SampleReview } from './SampleReview';
import { CustomerBulkSample, needsSampleApproval, useBulkSample } from './BulkSample';
import { ReorderDrawer } from './ReorderDrawer';
import '../../../styles/orders.css';

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => { if (!done) return; const t = setTimeout(() => setDone(false), 1600); return () => clearTimeout(t); }, [done]);
  return (
    <button type="button" className="od-copy" aria-label={done ? 'Copied' : `Copy ${label}`} title={done ? 'Copied' : `Copy ${label}`}
      onClick={() => { void navigator.clipboard?.writeText(text).then(() => setDone(true), () => undefined); }}>
      {done ? <Check size={13} /> : <Copy size={13} />}
    </button>
  );
}

/** The parcel: carrier, number to copy, and a link to the carrier's own tracking page. */
function Shipment({ order }: { order: UserOrder }) {
  if (!order.tracking) return null;
  const parcel = readTracking(order.tracking);
  const delivered = order.status === 'completed';
  return (
    <section className="od-card" aria-label="Shipment">
      <div className="od-card-h"><Truck size={14} aria-hidden="true" /><span>{delivered ? 'Delivered' : 'On its way'}</span>{parcel.name && <em>{parcel.name}</em>}</div>
      {parcel.number && <div className="od-trackno"><span className="od-mono">{parcel.number}</span><CopyButton text={parcel.number} label="tracking number" /></div>}
      {parcel.url && <a className="cx-btn cx-btn-line cx-btn-sm od-card-btn" href={parcel.url} target="_blank" rel="noreferrer noopener">Track parcel<ArrowUpRight size={13} aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span></a>}
    </section>
  );
}

/** What was ordered, from the order's own spec. Only fields the order has are shown. */
function Spec({ order }: { order: UserOrder }) {
  const sp = order.specifications;
  if (!sp) return null;
  const rows: [string, ReactNode][] = [];
  if (sp.color || sp.colorName) rows.push(['Colour', <span className="od-colour">{sp.color && <i style={{ background: sp.color }} />}{sp.colorName ?? sp.color}</span>]);
  if (sp.fabricType) rows.push(['Fabric', sp.gsm ? `${sp.fabricType}, ${sp.gsm} gsm` : sp.fabricType]);
  else if (sp.gsm) rows.push(['Weight', `${sp.gsm} gsm`]);
  const cap = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);
  if (sp.fit) rows.push(['Fit', cap(sp.fit)]);
  if (sp.neckType) rows.push(['Neck', cap(sp.neckType)]);
  if (sp.sleeveType || sp.sleeveLength) rows.push(['Sleeves', cap([sp.sleeveLength, sp.sleeveType].filter(Boolean).join(', '))]);
  if (!rows.length) return null;
  return (
    <section className="od-card" aria-label="Specification">
      <div className="od-card-h"><span>Specification</span></div>
      {(sp.fabricType || sp.gsm) && <FabricRoll colour={sp.color} gsm={sp.gsm} />}
      <dl className="od-facts od-facts-tight">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </section>
  );
}

/** Money: the price chosen, what has been paid or is due, and where the invoices are. */
function Payment({ order }: { order: UserOrder }) {
  const option = order.priceOptions?.find((o) => o.id === order.selectedPriceOptionId);
  const paid = order.paidAmountCents != null ? order.paidAmountCents / 100 : null;
  const due = order.status === 'awaiting_payment' ? order.total : null;
  if (!option && paid == null && due == null) return null;
  return (
    <section className="od-card" aria-label="Payment">
      <div className="od-card-h"><span>Payment</span>{paid != null ? <em className="od-ok">Paid</em> : due != null ? <em className="od-due">Due</em> : null}</div>
      <dl className="od-facts od-facts-tight">
        {option && <div><dt>Price chosen</dt><dd>{option.label} · {option.totalUnits.toLocaleString()} {option.totalUnits === 1 ? 'unit' : 'units'}</dd></div>}
        {option && option.totalUnits > 0 && <div><dt>Per unit</dt><dd>{euro(Math.round(option.priceCents / option.totalUnits) / 100)}</dd></div>}
        {paid != null && <div><dt>Paid</dt><dd>{euro(paid)}</dd></div>}
        {due != null && <div><dt>To pay</dt><dd>{euro(due)}</dd></div>}
      </dl>
      <Link to="/orders/billing" className="od-card-link"><Receipt size={13} aria-hidden="true" /> Invoices and receipts</Link>
    </section>
  );
}

/** The page frame: header, then the main column (what happens next) beside the order's facts. */
export function OrderDetailShell({ order, children }: { order: UserOrder; children: ReactNode }) {
  const exit = useEditorExit({ to: '/orders', label: 'Orders' });
  const next = orderNextStep(order);
  const qty = units(order);
  const { projects } = useProjects();
  const project = order.productId ? projects.find((p) => p.id === order.productId) : undefined;
  const designHref = project ? builderPath(project.product_id, project.flow_type, project.id) : null;
  const status = orderStatus(order);
  return (
    <div className="cx-page od">
      <div className="od-wrap">
        <BackButton to={exit.to} state={RETURN_STATE}>{exit.label}</BackButton>
        <header className="od-head">
          <div>
            <h1 className="cx-title">{order.productName}</h1>
            <p className="cx-sub">{order.kind === 'tech-pack' ? 'Tech pack' : 'Made by Ceriga'} · {orderReference(order.id)} · placed {order.orderDate}{order.reorderOf && <> · reorder of <Link to={`/orders/${order.reorderOf}`} className="od-inline-link">{order.reorderOf.toUpperCase()}</Link></>}</p>
          </div>
          <span className="ost od-status" data-tone={status.tone}><i aria-hidden="true" />{next?.label ?? status.label}</span>
        </header>

        <div className="od-grid">
          <div className="od-main">{children}</div>
          <aside className="od-side" aria-label="Order details">
            <div className="od-product"><OrderArt order={order} project={project} size="lg" />{designHref && <Link to={designHref} className="od-product-open">Open design <ArrowUpRight size={12} aria-hidden="true" /></Link>}</div>
            <dl className="od-facts">
              <div><dt>Product</dt><dd>{garmentLabel(order.garmentType)}</dd></div>
              <div><dt>Order</dt><dd className="od-idcell">{orderReference(order.id)}<CopyButton text={orderReference(order.id)} label="order number" /></dd></div>
              <div><dt>Placed</dt><dd>{order.orderDate}</dd></div>
              {order.kind === 'tech-pack' ? <div><dt>Format</dt><dd>{order.exportFormat === 'pdf_bundle' ? 'PDF and asset bundle' : 'PDF'}</dd></div> : qty ? <div><dt>Units</dt><dd>{qty}</dd></div> : null}
              {order.total != null && <div><dt>Total</dt><dd>{euro(order.total)}</dd></div>}
            </dl>
            <Shipment order={order} />
            <Payment order={order} />
            <Spec order={order} />
            {order.delivery && (
              <div className="od-ship">
                <span className="od-ship-h">Ship to</span>
                <address>
                  {order.delivery.firstName} {order.delivery.lastName}<br />
                  {order.delivery.address1}{order.delivery.address2 ? `, ${order.delivery.address2}` : ''}<br />
                  {order.delivery.city} {order.delivery.postcode}, {countryLabel(order.delivery.country)}<br />
                  <span className="od-ship-c">{order.delivery.email}{order.delivery.phone ? ` · ${order.delivery.phone}` : ''}</span>
                </address>
                {order.delivery.instructions && <p>{order.delivery.instructions}</p>}
              </div>
            )}
            {order.notes && (
              <div className="od-ship">
                <span className="od-ship-h">Your notes</span>
                <p className="od-notes">{order.notes}</p>
              </div>
            )}
            <Link to={`/support?order=${encodeURIComponent(order.id)}`} className="od-help"><MessageCircle size={14} aria-hidden="true" /><span><b>Questions about this order?</b><span>Chat with the Ceriga team</span></span></Link>
          </aside>
        </div>
      </div>
    </div>
  );
}

/** Stages the order data actually has. No dates or percentages are invented. */
function Timeline({ order }: { order: UserOrder }) {
  const at = stageIndex(order);
  const next = orderNextStep(order);
  if (at < 0) return null;
  return (
    <div className="od-progress">
    <ClothRun progress={(at + .5) / LINE_STAGES.length} colour={order.specifications?.color} done={LINE_STAGES[at] === 'Delivered' && !next} steps={LINE_STAGES.length} />
    <ol className="od-steps" aria-label={`Order progress: ${LINE_STAGES[at]}`}>
      {LINE_STAGES.map((stage, i) => (
        <li key={stage} data-state={i < at || (i === at && !next && stage === 'Delivered') ? 'done' : i === at ? (next ? 'you' : 'now') : 'todo'} aria-current={i === at ? 'step' : undefined}>
          <i /><span>{stage}</span>
        </li>
      ))}
    </ol>
    <p className="od-steps-now" aria-hidden="true">Step {at + 1} of {LINE_STAGES.length} · {LINE_STAGES[at]}</p>
    </div>
  );
}

function Next({ eyebrow, title, children, actions }: { eyebrow: string; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <section className="od-next" aria-labelledby="od-next-title">
      <span className="od-eyebrow">{eyebrow}</span>
      <h2 id="od-next-title">{title}</h2>
      {children}
      {actions && <div className="od-actions">{actions}</div>}
    </section>
  );
}

function Validity({ pricedAt }: { pricedAt?: string }) {
  return (
    <p className="od-valid"><Clock size={13} aria-hidden="true" />
      {pricedAt ? `Prices are held until ${formatPriceValidUntil(pricedAt)}.` : `Prices are held for ${PRICE_VALIDITY_WEEKS} weeks from the quote.`} After that, costs may change and you may need a new quote.
    </p>
  );
}

function OptionCard({ orderId, option, accepted }: { orderId: string; option: OrderPriceOption; accepted: boolean }) {
  const each = option.totalUnits > 0 ? option.priceCents / option.totalUnits : null;
  return (
    <div className="od-option" data-on={accepted || undefined}>
      <span className="od-option-kind">{option.kind === 'sample' ? 'Sample' : 'Production'}</span>
      <b>{option.label}</b>
      <span className="od-option-desc">{unitText(option.description)}</span>
      <span className="od-option-price">{formatEuro(option.priceCents)}</span>
      {each != null && <span className="od-option-each">{formatEuro(Math.round(each))} per unit</span>}
      {accepted ? <span className="od-option-ok"><Check size={13} aria-hidden="true" /> Accepted</span> : <Link to={checkoutPath(orderId, option.id)} className="cx-btn cx-btn-dark">Choose {formatEuro(option.priceCents)}</Link>}
    </div>
  );
}

/** Quantities per size for the sample and each production run, as folded piles. */
function Quantities({ plan, oneSize, colour, open = true, title = 'Quantities and sizes' }: { plan?: OrderQuantityPlan; oneSize?: boolean; colour?: string; open?: boolean; title?: string }) {
  if (!plan) return null;
  const rows = [{ name: 'Sample', line: plan.sample }, ...plan.bulkRuns.map((line, i) => ({ name: `Bulk ${i + 1}`, line }))].filter((r) => sumBreakdown(r.line.bySize) > 0);
  if (!rows.length) return null;
  const total = rows.reduce((n, r) => n + sumBreakdown(r.line.bySize), 0);
  return (
    <details className="od-block" open={open}>
      <summary><span>{title}</span><small>{rows.length} {rows.length === 1 ? 'run' : 'runs'} · {total} {total === 1 ? 'unit' : 'units'}</small></summary>
      <div className="od-runs">
        {rows.map(({ name, line }) => (
          <section key={line.id} aria-label={name}>
            <h3>{name} <small>{sumBreakdown(line.bySize).toLocaleString()}</small></h3>
            <SizePiles colour={colour} sizes={oneSize ? [{ name: 'One size', count: sumBreakdown(line.bySize) }] : ORDER_SIZE_KEYS.map((size) => ({ name: size.toUpperCase(), count: line.bySize[size] ?? 0 }))} />
          </section>
        ))}
      </div>
    </details>
  );
}

/** Photos the factory shared for this order, newest first. */
function FactoryPhotos({ orderId, inProduction }: { orderId: string; inProduction: boolean }) {
  const { photos } = useProgressPhotos(orderId);
  const shown = photos?.filter((photo) => photo.src) ?? [];
  if (!photos || (!shown.length && !inProduction)) return null;
  return (
    <section className="od-block od-photos" aria-labelledby="od-photos">
      <div className="od-block-head"><h2 id="od-photos">From the factory</h2>{shown.length > 0 && <small>{shown.length} {shown.length === 1 ? 'photo' : 'photos'}</small>}</div>
      {shown.length ? (
        <div className="od-photo-row">
          {shown.map((photo) => {
            const words = photo.caption || (photo.bucket === 'qc-evidence' ? 'Quality check' : 'Your order');
            return (
              <a key={photo.id} href={photo.src} target="_blank" rel="noopener noreferrer" className="od-photo">
                <img src={photo.src} alt={words} loading="lazy" decoding="async" />
                <span>{new Date(photo.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · {words}</span>
              </a>
            );
          })}
        </div>
      ) : (
        <p className="od-muted">Photos appear here when the factory shares them.</p>
      )}
    </section>
  );
}

function EditLink({ order }: { order: UserOrder }) {
  if (!canEditOrder(order) || !order.productId) return null;
  return <Link to={`/builder/${order.productId}`} state={{ returnToOrderId: order.id }} className="cx-btn cx-btn-line"><Pencil size={13} aria-hidden="true" /> Edit order</Link>;
}

function Production({ order }: { order: UserOrder }) {
  const { choice } = usePriceChoice(order.id, order.status === 'priced');
  if (order.status === 'submitted') {
    return <>
      <Next eyebrow="We're pricing your order" title="Your quote is on its way" actions={<EditLink order={order} />}>
        <p>Our team and the factory are pricing your sample and each production run. You can still change the spec until the quote is sent.</p>
      </Next>
      <Timeline order={order} />
      <Quantities colour={order.specifications?.color} oneSize={order.specifications?.sizing === 'One size'} plan={order.orderQuantities} open title="Quantities you submitted" />
    </>;
  }
  if (order.status === 'priced') {
    const options = order.priceOptions ?? [];
    return <>
      <Next eyebrow={choice ? 'Price accepted' : 'Your quote is ready'} title={choice ? 'We are sending your payment details' : 'Choose a price'}>
        <p>{choice ? 'Production starts once your payment arrives. You can still pick a different option until then.' : 'Start with a sample, or go straight to a production run. Each option is paid separately.'}</p>
        <div className="od-options" data-n={Math.min(options.length, 3)}>{options.map((option) => <OptionCard key={option.id} orderId={order.id} option={option} accepted={choice?.option === option.id} />)}</div>
        <Validity pricedAt={order.pricedAt} />
      </Next>
      <Timeline order={order} />
      <Quantities colour={order.specifications?.color} oneSize={order.specifications?.sizing === 'One size'} plan={order.orderQuantities} />
    </>;
  }
  return <ProductionLive order={order} />;
}

function ProductionLive({ order }: { order: UserOrder }) {
  const [reordering, setReordering] = useState(false);
  const { projects } = useProjects();
  const project = order.productId ? projects.find((p) => p.id === order.productId) : undefined;
  const paid = order.selectedPriceOptionId ? getPriceOption(order, order.selectedPriceOptionId) : undefined;
  const done = order.status === 'completed';
  const shipping = order.status === 'shipping';
  const parcel = order.tracking ? readTracking(order.tracking) : null;
  const bulk = useBulkSample(paid && paid.kind !== 'sample' ? order.id : ''), approving = !done && !shipping && needsSampleApproval(bulk.sample);
  return <>
    <Next
      eyebrow={approving ? 'Waiting for you' : done ? 'Delivered' : shipping ? 'On the way' : 'In production'}
      title={approving ? 'Approve your sample first' : done ? 'This order is complete' : shipping ? 'Your order has shipped' : 'Your order is being made'}
      actions={done || shipping ? <>
        {shipping && parcel?.url && <a className="cx-btn cx-btn-dark" href={parcel.url} target="_blank" rel="noreferrer noopener">Track parcel <ArrowUpRight size={13} aria-hidden="true" /><span className="sr-only">(opens in a new tab)</span></a>}
        <button type="button" className={'cx-btn ' + (shipping && parcel?.url ? 'cx-btn-line' : 'cx-btn-dark')} onClick={() => setReordering(true)}><Repeat size={13} aria-hidden="true" /> Reorder</button>
      </> : undefined}
    >
      {shipping && parcel && <p className="od-track"><Truck size={14} aria-hidden="true" /> {parcel.name ?? 'Tracking number'}{parcel.number && <span className="od-mono">{parcel.number}</span>}</p>}
      {approving && <CustomerBulkSample api={bulk} working hero />}
      {!done && !shipping && !approving && <p>{order.paymentVerifiedAt ? 'Payment received. ' : ''}The factory can share photos here while it works.</p>}
      {paid && (
        <div className="od-paid">
          <span><b>{paid.label}</b>{!paid.label.includes(paid.description) && <small>{unitText(paid.description)}</small>}</span>
          <span className="od-paid-amount">{formatEuro(order.paidAmountCents ?? paid.priceCents)}{order.paymentVerifiedAt && <> <small>paid</small></>}</span>
        </div>
      )}
    </Next>
    <Timeline order={order} />
    {!done && <OrderDates orderId={order.id} />}
    {!approving && <CustomerBulkSample api={bulk} working={!done && !shipping} />}
    <SampleReview orderId={order.id} sample={paid?.kind === 'sample'} />
    <FactoryPhotos orderId={order.id} inProduction={order.status === 'processing' || order.status === 'paid'} />
    <Quantities colour={order.specifications?.color} oneSize={order.specifications?.sizing === 'One size'} plan={order.orderQuantities} />
    {(done || shipping) && <ReorderDrawer order={order} project={project} open={reordering} onOpenChange={setReordering} />}
  </>;
}

function TechPack({ order }: { order: UserOrder }) {
  if (order.status === 'awaiting_payment' || order.status === 'submitted') {
    const cents = Math.round((order.total ?? 29) * 100);
    return <>
      <Next eyebrow="Payment due" title="Pay to unlock your tech pack" actions={<><Link to="/support" className="cx-btn cx-btn-dark"><MessageCircle size={13} aria-hidden="true" /> Arrange payment of {formatEuro(cents)}</Link><EditLink order={order} /></>}>
        <p>{order.exportFormat === 'pdf_bundle' ? 'PDF tech pack and asset bundle' : 'PDF tech pack'}, delivered after payment. You can still edit the project before you pay.</p>
        <Validity pricedAt={order.pricedAt} />
      </Next>
      <Quantities colour={order.specifications?.color} oneSize={order.specifications?.sizing === 'One size'} plan={order.orderQuantities} title="Quantities on file" />
    </>;
  }
  const revision = canUseFreeRevision(order);
  return (
    <Next
      eyebrow={order.downloadReady ? 'Ready' : 'Paid'}
      title={order.downloadReady ? 'Your tech pack is ready' : 'We are preparing your files'}
      actions={<>
        <Link to="/support" className="cx-btn cx-btn-dark"><MessageCircle size={13} aria-hidden="true" /> Ask for your files</Link>
        {revision && order.productId && <Link to={`/builder/${order.productId}`} state={{ freeRevision: true, orderId: order.id }} className="cx-btn cx-btn-line" onClick={() => updateUserOrder(order.id, { revisionUsed: true })}><RefreshCw size={13} aria-hidden="true" /> Use free revision</Link>}
      </>}
    >
      <p>{order.downloadReady ? 'Ask the Ceriga team in chat and they will send you the files.' : 'Payment received. The team will message you when the files are ready.'}{order.paidAmountCents != null ? ` You paid ${formatEuro(order.paidAmountCents)}.` : ''}</p>
      {revision ? <p className="od-muted">Includes one free revision: change the spec and export again at no charge.</p> : order.revisionUsed ? <p className="od-muted">Free revision used. Ask in chat for further changes.</p> : null}
    </Next>
  );
}

export function OrderDetailContent({ order }: { order: UserOrder }) {
  return order.kind === 'tech-pack' ? <TechPack order={order} /> : <Production order={order} />;
}
