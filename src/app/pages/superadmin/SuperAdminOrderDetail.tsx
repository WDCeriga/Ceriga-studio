import {ManufacturerQuotationTerms} from '../../components/superadmin/ManufacturerQuotationTerms';
import {InternalWorkPanel} from '../../components/superadmin/InternalWorkPanel';
import { formatQuantityLine as cerigaQuantityLine } from '../../i18n/i18n';
import { activeLocale as cerigaLocale } from '../../i18n/i18n';
import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { AdminRecordControls } from '../../components/superadmin/AdminRecordControls';
import { OrderCommunication } from '../../components/orders/OrderCommunication';
import { InternalOrderTask } from '../../components/superadmin/InternalOrderTask';
import { AdminFactoryDocuments } from '../../components/superadmin/AdminFactoryDocuments';
import './superadmin-order-detail.css';
import {FreightTotalPreview} from '../../components/freight/FreightTotalPreview';
import {FreightReview} from '../../components/freight/FreightReview';
import { ProductionProgress } from '../../components/manufacturer/ProductionProgress';
import { amountToCents } from '../../lib/currency';
import { formatMoney as originalMoney } from '../../lib/currency';
import { displayMoney,useCurrency } from '../../lib/accountCurrency';
import { RejectQuotation } from '../../components/superadmin/RejectQuotation';
import { OrderRoutingHistory } from '../../components/superadmin/OrderRoutingHistory';
import { AdminOrderDetailsTabs } from '../../components/superadmin/AdminOrderDetailsTabs';
import { useMemo, useState, useRef, type ReactNode } from 'react';
import { Link, useParams, useNavigate } from 'react-router';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronDown,
  Calculator,
  CheckCircle2,
  Circle,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Factory,
  FileText,
  Flag,
  Mail,
  MapPin,
  Package,
  Phone,
  Send,
  Shirt,
  Truck,
  User,
} from 'lucide-react';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import {
  STATUS_LABELS,
  formatMoney,
  getOrderQuoteTiers,
  resolveMarginForManufacturer,
  withCalculatedQuoteTiers,
  type CustomerTechPackRef,
  type OrderStatus,
  type SuperAdminOrder,
} from '../../data/superadminMock';
import { downloadTechPackPdf } from '../../lib/techPackPdf';
import { resolveTechPackData } from '../../lib/techPackResolve';
import type { UserOrder } from '../../data/userOrders';
import { useSuperadminData } from '../../hooks/useSuperadminData';
import { formatDeliveryLines, type OrderDeliveryInfo } from '../../data/orderDelivery';
import { formatOrderQuantitiesSummary, sumBreakdown } from '../../data/orderQuantities';
import { getProductById } from '../../data/products';
import { ProductionQcGallery } from '../../components/orders/ProductionQcGallery';
import { OrderQualityControl } from '../../components/quality/OrderQualityControl';
import { isSupabaseConfigured } from '../../lib/supabaseClient';
import {
  clearQcBrandFlag,
  flagQcForBrand,
  getProductionPulse,
} from '../../data/superadminOpsMock';
import { PRODUCTION_STAGE_LABEL } from '../../data/productionFloor';
import { Button } from '../../components/ui/button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { cn } from '../../components/ui/utils';

const KIND_STYLE = {
  techpack: 'border-violet-500/30 bg-violet-500/10 text-violet-200',
  custom_clothing: 'border-sky-500/30 bg-sky-500/10 text-sky-200',
} as const;

const EXPORT_LABEL = {
  pdf: 'PDF export',
  pdf_bundle: 'PDF + ZIP bundle',
} as const;

const TECHPACK_STEPS: { status: OrderStatus; label: string }[] = [
  { status: 'submitted', label: 'Payment' },
  { status: 'paid', label: 'Processing' },
  { status: 'completed', label: 'Ready' },
];

const CUSTOM_STEPS: { status: OrderStatus; label: string }[] = [
  { status: 'draft', label: 'Draft' },
  { status: 'submitted', label: 'Submitted' },
  { status: 'assigned', label: 'Assigned' },
  { status: 'pending_review', label: 'Review' },
  { status: 'sent_to_brand', label: 'To brand' },
  { status: 'in_production', label: 'Production' },
  { status: 'shipped', label: 'Shipped' },
  { status: 'completed', label: 'Done' },
];

const STATUS_RANK: Record<OrderStatus, number> = {
  draft: 0,
  submitted: 1,
  assigned: 2,
  priced: 2,
  pending_review: 3,
  sent_to_brand: 4,
  paid: 4,
  in_production: 5,
  shipped: 6,
  completed: 7,
};

function statusTone(status: OrderStatus) {
  if (status === 'pending_review') return 'border-[#CC2D24]/40 bg-[#CC2D24]/15 text-red-200';
  if (status === 'sent_to_brand' || status === 'paid' || status === 'completed')
    return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200';
  if (status === 'assigned' || status === 'in_production')
    return 'border-amber-500/30 bg-amber-500/10 text-amber-200';
  if (status === 'draft') return 'border-white/15 bg-white/5 text-white/55';
  return 'border-white/15 bg-white/5 text-white/60';
}

function techPackStatusLabel(status: OrderStatus) {
  if (status === 'completed') return 'Download ready';
  if (status === 'paid') return 'Processing export';
  if (status === 'submitted') return 'Awaiting payment';
  return STATUS_LABELS[status];
}

function customStatusLabel(status: OrderStatus) {
  if (status === 'draft') return 'Draft';
  return STATUS_LABELS[status];
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(cerigaLocale(), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function orderInitials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

async function copyText(text: string, label: string) {
  try{await navigator.clipboard.writeText(text);toast.success(cerigaTranslate("interface.text_80d930b333bbfcc5",{value0:(label)}));}catch{toast.error(cerigaTranslate("interface.text_82fa53d778b3773a",{value0:(label)}));}
}

function displayPrice(order: SuperAdminOrder) {
  if (order.finalPriceCents != null) return displayMoney(order.finalPriceCents,order.currency);
  if (order.calculatedPriceCents != null) return displayMoney(order.calculatedPriceCents,order.manufacturerCurrency);
  return null;
}

export function SuperAdminOrderDetail() {
  useCerigaTranslation();

  useCurrency();
  const { id } = useParams();
  const { orders, patchOrder, refresh,loading,error } = useSuperadminData({scope:'orders',orderId:id});
  const order = id ? orders.find((o) => o.id === id) : undefined;

  if (!order) {
    return (
      <div className="sa-page admin-order-detail">
        <p className="sa-crumb od-crumb"><Link to="/superadmin/orders"><ArrowLeft aria-hidden />{cerigaTranslate('nav.orders')}</Link></p>
        <div role={error ? 'alert' : loading ? 'status' : undefined} className="sa-panel od-missing">
          <Package aria-hidden />
          <h1>{error ? cerigaTranslateLabel(error) : loading ? cerigaTranslate('interface.text_5a5f7fb48c3b602b') : cerigaTranslate('interface.text_30658cae73f22632')}</h1>
          <div className="od-button-row">
            {error && <button type="button" className="sa-btn sa-btn-primary" onClick={() => void refresh()}>{cerigaTranslate('common.retry')}</button>}
            {loading ? null : <Link className="sa-btn sa-btn-outline" to="/superadmin/orders"><ArrowLeft aria-hidden />{cerigaTranslate('orders.back')}</Link>}
          </div>
        </div>
      </div>
    );
  }

  const actions = <AdminRecordControls entity="order" id={order.id} onSaved={refresh} />;
  if (order.kind === 'techpack') {
    return <TechPackOrderDetail order={order} actions={actions} />;
  }

  return (
    <CustomClothingOrderDetail
      order={order}
      actions={actions}
      onOpsChange={async(patch) => {
        const saved=await patchOrder(order.id,patch);if(!saved)throw new Error('Order update was not saved. Please try again.');
      }}
      onOpsSubmitPricing={async (rows) => {
        const ok = await patchOrder(order.id, {
          approvedPrices: rows.map(row=>({id:row.id,cents:row.cents,...row.charges})),
          status: 'sent_to_brand',
          statusLabel: 'Quote sent to brand',
        });
        return ok;
      }}
    />
  );
}

const t = cerigaTranslate;

function shortId(id: string) { return '#' + id.replace(/^order-/, '').slice(0, 8); }

function quantityTotals(order: SuperAdminOrder) {
  const plan = order.orderQuantities;
  if (!plan) return null;
  const sample = sumBreakdown(plan.sample.bySize);
  const bulk = plan.bulkRuns.map((run) => sumBreakdown(run.bySize)).filter((n) => n > 0);
  return sample > 0 || bulk.length ? { sample, bulk } : null;
}

function quantityValue(order: SuperAdminOrder) {
  const totals = quantityTotals(order);
  if (!totals) return { value: t('adminOrderDetail.notSet'), help: t('adminOrderDetail.quantityMissing') };
  const value = totals.bulk.length ? totals.bulk.map((n) => n.toLocaleString(cerigaLocale())).join(' / ') : t('adminOrders.units', { count: totals.sample });
  const help = totals.bulk.length
    ? [totals.sample > 0 ? t('adminOrderDetail.sampleUnits', { count: totals.sample }) : null, t('adminOrderDetail.bulkRuns', { count: totals.bulk.length })].filter(Boolean).join(' · ')
    : t('adminOrderDetail.sampleOnly');
  return { value, help };
}

function OrderCrumb({ order }: { order: SuperAdminOrder }) {
  useCerigaTranslation();
  return (
    <p className="sa-crumb od-crumb">
      <Link to="/superadmin/orders"><ArrowLeft aria-hidden />{t('nav.orders')}</Link>
      <span aria-hidden="true"> / </span>
      <span>{shortId(order.id)}</span>
    </p>
  );
}

function WorkflowPipeline({ order, steps }: { order: SuperAdminOrder; steps: { status: OrderStatus; label: string }[] }) {
  useCerigaTranslation();
  const currentRank = STATUS_RANK[order.status];
  const stepState = (stepStatus: OrderStatus) => {
    if (order.status === stepStatus) return 'current' as const;
    if (currentRank > STATUS_RANK[stepStatus]) return 'done' as const;
    return 'upcoming' as const;
  };
  const currentIndex = Math.max(0, steps.findIndex((s) => stepState(s.status) === 'current'));
  return (
    <section className="sa-panel od-progress" aria-label={t('adminOrders.progress')}>
      <div className="od-progress-head">
        <h2>{t('adminOrders.progress')}</h2>
        <span className="sa-muted">{t('adminOrderDetail.stepOf', { step: currentIndex + 1, count: steps.length })}</span>
      </div>
      <ol className="od-steps">
        {steps.map((step) => {
          const state = stepState(step.status);
          return (
            <li key={step.status} data-step-state={state} aria-current={state === 'current' ? 'step' : undefined}>
              <span className="od-step-dot" aria-hidden="true">{state === 'done' ? <Check /> : null}</span>
              <span className="od-step-label">{cerigaTranslateLabel(step.label)}</span>
              <span className="sr-only">{state === 'done' ? t('adminOrderDetail.stepDone') : state === 'current' ? t('adminOrderDetail.stepCurrent') : t('adminOrderDetail.stepUpcoming')}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function OrderHeader({ order, isTechPack, statusLabel, children }: { order: SuperAdminOrder; isTechPack: boolean; statusLabel: string; children?: ReactNode }) {
  useCerigaTranslation();
  const urgent = order.status === 'pending_review';
  return (
    <header className="od-head">
      <div className="od-head-main">
        <span className="od-icon" aria-hidden="true">{isTechPack ? <Package /> : <Shirt />}</span>
        <div className="od-head-text">
          <h1>{order.productName}</h1>
          <div className="od-meta">
            <span className={cn('sa-pill', urgent && 'od-pill-alert')}>{cerigaTranslateLabel(statusLabel)}</span>
            <span>{isTechPack ? t('adminOrders.techpack') : t('adminOrders.clothing')}</span>
            <span aria-hidden="true">·</span>
            <button type="button" className="od-id" onClick={() => copyText(order.id, 'order ID')} aria-label={t('adminOrders.copy')} title={order.id}>
              {shortId(order.id)}<Copy aria-hidden />
            </button>
            <span aria-hidden="true">·</span>
            <span>{t('adminOrderDetail.createdOn', { date: formatDate(order.createdAt) })}</span>
          </div>
        </div>
      </div>
      <div className="od-head-actions">{children}</div>
    </header>
  );
}

function Fact({ label, value, help, alert }: { label: string; value: ReactNode; help?: ReactNode; alert?: boolean }) {
  return (
    <div className={cn('sa-panel od-fact', alert && 'od-fact-alert')}>
      <span className="od-fact-label">{label}</span>
      <strong>{value}</strong>
      {help ? <small>{help}</small> : null}
    </div>
  );
}

function CustomFacts({ order }: { order: SuperAdminOrder }) {
  useCerigaTranslation();
  const price = displayPrice(order);
  const qty = quantityValue(order);
  const tiers = getOrderQuoteTiers(order);
  const active = ['paid', 'in_production', 'shipped', 'completed'].includes(order.status);
  const due = order.dueQuoteBy && !tiers.length && !active ? new Date(order.dueQuoteBy.length === 10 ? order.dueQuoteBy + 'T23:59:59' : order.dueQuoteBy) : null;
  const overdue = !!due && due.getTime() < Date.now();
  const delivery = order.delivery ? `${order.delivery.city}, ${order.delivery.country}` : [order.deliveryCity, order.deliveryCountry].filter(Boolean).join(', ');
  return (
    <div className="od-facts">
      <Fact
        label={t('adminOrderDetail.orderValue')}
        value={price ?? t('adminOrders.notQuoted')}
        help={order.finalPriceCents != null ? t('adminOrderDetail.valueApproved') : order.calculatedPriceCents != null ? t('adminOrderDetail.valueCalculated') : tiers.length ? t('adminOrders.tiers', { count: tiers.length }) : t('adminOrderDetail.valueWaiting')}
      />
      <Fact label={t('adminOrderDetail.quantity')} value={qty.value} help={qty.help} />
      <Fact
        label={t('adminOrders.factory')}
        value={order.manufacturerName ?? t('adminOrders.unassigned')}
        help={due ? (overdue ? t('adminOrders.quoteOverdue', { date: formatDate(due.toISOString()) }) : t('adminOrders.quoteDue', { date: formatDate(due.toISOString()) })) : order.assignedAt ? t('adminOrderDetail.assignedOn', { date: formatDate(order.assignedAt) }) : order.manufacturerName ? undefined : t('adminOrderDetail.needsAssignment')}
        alert={overdue || (!order.manufacturerName && order.status !== 'draft')}
      />
      <Fact label={t('adminOrderDetail.deliverTo')} value={delivery || t('adminOrderDetail.notSet')} help={order.trackingNumber ? t('adminOrderDetail.trackingValue', { value: order.trackingNumber }) : order.delivery ? `${order.delivery.firstName} ${order.delivery.lastName}`.trim() : undefined} />
    </div>
  );
}

function SideCard({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="sa-panel od-side-card">
      <div className="od-side-head"><h2>{title}</h2>{action}</div>
      {children}
    </section>
  );
}

function CustomerCard({ order }: { order: SuperAdminOrder }) {
  useCerigaTranslation();
  return (
    <SideCard title={t('adminOrders.customer')}>
      <div className="od-person">
        <span className="od-avatar" aria-hidden="true">{orderInitials(order.userName) || 'U'}</span>
        <div className="od-person-text">
          <strong>{order.userName}</strong>
          <span>{order.userEmail}</span>
        </div>
      </div>
      <div className="od-side-actions">
        <Link className="sa-btn sa-btn-outline" to={`/superadmin/users/${order.userId}`}><User aria-hidden />{t('adminOrders.viewProfile')}</Link>
        <a className="sa-btn sa-btn-outline od-icon-btn" href={`mailto:${encodeURIComponent(order.userEmail)}?subject=${encodeURIComponent(`Ceriga order ${order.id}`)}`} aria-label={t('adminOrderDetail.emailCustomer')} title={t('adminOrderDetail.emailCustomer')}><Mail aria-hidden /></a>
      </div>
    </SideCard>
  );
}

function DeliveryCard({ order }: { order: SuperAdminOrder }) {
  useCerigaTranslation();
  const delivery: OrderDeliveryInfo | undefined = order.delivery;
  return (
    <SideCard title={t('nav.delivery')}>
      {delivery ? (
        <dl className="od-dl">
          <div><dt>{t('adminOrderDetail.contact')}</dt><dd><strong>{delivery.firstName} {delivery.lastName}</strong>{delivery.email ? <span>{delivery.email}</span> : null}{delivery.phone ? <span className="od-inline-icon"><Phone aria-hidden />{delivery.phone}</span> : null}</dd></div>
          <div><dt>{t('adminOrderDetail.address')}</dt><dd>{formatDeliveryLines(delivery).map((line) => <span key={line}>{line}</span>)}</dd></div>
          {delivery.instructions ? <div><dt>{t('adminOrderDetail.instructions')}</dt><dd>{delivery.instructions}</dd></div> : null}
        </dl>
      ) : (
        <p className="sa-muted od-inline-icon"><MapPin aria-hidden />{[order.deliveryCity, order.deliveryCountry].filter(Boolean).join(', ') || t('adminOrderDetail.notSet')}</p>
      )}
    </SideCard>
  );
}

function ManufacturerCard({ order }: { order: SuperAdminOrder }) {
  useCerigaTranslation();
  const tiers = getOrderQuoteTiers(order);
  const hasQuote = tiers.length > 0;
  const awaitingQuote = Boolean(order.manufacturerName) && !hasQuote;
  return (
    <SideCard title={t('adminOrders.factory')} action={<Link className="sa-panel-link" to={`/superadmin/assignment?order=${encodeURIComponent(order.id)}`}>{order.manufacturerName ? t('adminOrderDetail.reassign') : t('adminOrders.assign')}</Link>}>
      {order.manufacturerName ? (
        <>
          <div className="od-person">
            <span className="od-avatar od-avatar-square" aria-hidden="true"><Factory /></span>
            <div className="od-person-text">
              <strong>{order.manufacturerName}</strong>
              <span>{order.factoryQuoteStatus ? t('adminOrderDetail.fq_' + order.factoryQuoteStatus) : hasQuote ? t('adminOrderDetail.fq_quoted') : t('adminOrders.awaitQuote')}</span>
            </div>
          </div>
          <p className={cn('od-note', awaitingQuote && 'od-note-wait')}>
            {hasQuote ? cerigaTranslate('interface.plural_6908bca22f99f40a', { value0: tiers.length, count: Number(tiers.length) }) : awaitingQuote ? cerigaTranslate('interface.text_b43312d5304c5eaf') : cerigaTranslate('interface.text_fb8d687288430613')}
          </p>
          {order.factoryRejectReason ? <p className="od-note od-note-alert">{cerigaTranslate('interface.text_85be99c92549ca81')} {order.factoryRejectReason}</p> : null}
          {hasQuote ? (
            <ul className="od-tier-list">
              {tiers.map((tier) => (
                <li key={tier.id}>
                  <span>{cerigaTranslateLabel(tier.label)}{tier.totalUnits > 0 ? <small>{t('adminOrders.units', { count: tier.totalUnits })}</small> : null}</span>
                  <span className="od-tier-money">
                    {displayMoney(tier.manufacturerQuoteCents, tier.currency)}
                    <small>{cerigaTranslate('interface.text_71cd5f2db91a7385')} {tier.currency ? originalMoney(tier.manufacturerQuoteCents, tier.currency) : cerigaTranslate('interface.text_7e1bb820a1eb1b10')}</small>
                    {tier.payableCurrency && tier.payablePriceCents != null ? <small>{cerigaTranslate('interface.text_d8e76aca7a91f729')} {originalMoney(tier.payablePriceCents, tier.payableCurrency)} {cerigaTranslate('interface.text_f832bb4f4783ada1')}</small> : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : (
        <p className="sa-muted">{cerigaTranslate('interface.text_6369a2e68384742f')}</p>
      )}
    </SideCard>
  );
}

/** Dates and identifiers kept for audits: everything the team may need to look up later. */
function OrderRecordCard({ order, marginPercent }: { order: SuperAdminOrder; marginPercent?: number }) {
  useCerigaTranslation();
  const rows: [string, ReactNode][] = [
    [t('adminOrderDetail.orderId'), <span className="od-mono">{order.id}</span>],
    [t('adminOrders.type'), order.kind === 'techpack' ? t('adminOrders.techpack') : t('adminOrders.clothing')],
    [t('adminOrders.created'), formatDate(order.createdAt)],
  ];
  if (order.assignedAt) rows.push([t('adminOrderDetail.assigned'), formatDate(order.assignedAt)]);
  if (order.manufacturerSubmittedAt) rows.push([t('adminOrderDetail.quoteReceived'), formatDate(order.manufacturerSubmittedAt)]);
  if (order.quoteExpiresAt) rows.push([t('adminOrderDetail.offerExpires'), new Date(order.quoteExpiresAt).toLocaleString(cerigaLocale(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })]);
  if (order.paymentVerifiedAt) rows.push([t('adminOrderDetail.paymentVerified'), formatDate(order.paymentVerifiedAt)]);
  if (order.productionReleasedAt) rows.push([t('adminOrderDetail.productionReleased'), formatDate(order.productionReleasedAt)]);
  if (order.kind !== 'techpack' && marginPercent != null) rows.push([t('adminOrderDetail.margin'), `${marginPercent}%`]);
  if (order.currency) rows.push([t('adminOrderDetail.currency'), order.currency]);
  if (order.routingVersion === 2) rows.push([t('adminOrderDetail.routing'), t('adminOrderDetail.routingAutomatic')]);
  if (order.requiredCapabilities?.length) rows.push([t('adminOrderDetail.capabilities'), order.requiredCapabilities.map(cerigaTranslateLabel).join(', ')]);
  return (
    <SideCard title={t('adminOrderDetail.record')}>
      <dl className="od-rows">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      {order.notes ? <div className="od-notes"><span className="sa-eyebrow">{t('adminOrders.notes')}</span><p>{order.notes}</p></div> : null}
    </SideCard>
  );
}

/** Collapsible main-column section with a title, one-line summary and chevron. */
function OrderSection({ id, title, summary, open, children, className }: { id?: string; title: string; summary?: ReactNode; open?: boolean; children: ReactNode; className?: string }) {
  return (
    <details id={id} className={cn('od-section', className)} open={open || (typeof window !== 'undefined' && !!id && window.location?.hash === '#' + id) || undefined}>
      <summary>
        <span className="od-section-title"><strong>{title}</strong>{summary ? <span>{summary}</span> : null}</span>
        <ChevronDown className="od-chevron" aria-hidden />
      </summary>
      <div className="od-section-body">{children}</div>
    </details>
  );
}

function ProductionPulseCard({
  order,
  onOpsChange,
}: {
  order: SuperAdminOrder;
  onOpsChange?: () => void;
}) {
  useCerigaTranslation();

  useCurrency();
  const [, refreshPulse] = useState(0);
  const pulse = getProductionPulse(order.id);
  const [flagOpen, setFlagOpen] = useState(false);

  return (
    <section className="rounded-2xl border border-[#252528] bg-[#111113] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">{cerigaTranslate("interface.text_e1a7cfbb2c6700c7")}</h2>
          <p className="mt-0.5 text-[11px] text-white/40">{cerigaTranslate("interface.text_36ca255e28f39199")}</p>
        </div>
        {pulse.flagged ? (
          <Button
            size="sm"
            variant="outline"
            className="border-white/15 bg-white/[0.03] text-white/80"
            onClick={() => {
              clearQcBrandFlag(order.id);
              toast.success(cerigaTranslate("interface.text_1c0885a69cc91a16"));
              refreshPulse(value => value + 1);
              onOpsChange?.();
            }}
          >{cerigaTranslate("interface.text_eaf05d552ed6174f")}</Button>
        ) : (
          <Button
            size="sm"
            className="bg-[#CC2D24] text-white hover:bg-[#CC2D24]/90"
            onClick={() => setFlagOpen(true)}
          >
            <Flag className="mr-1.5 h-3.5 w-3.5" />{cerigaTranslate("interface.text_be3ece5c6d23b291")}</Button>
        )}
      </div>

      {pulse.job ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-[#252528] bg-black/20 px-3 py-2.5">
            <p className="text-[10px] uppercase tracking-wide text-white/35">{cerigaTranslate("interface.text_de838855e4a6e04e")}</p>
            <p className="mt-0.5 text-sm font-medium text-white">
              {cerigaTranslateLabel(PRODUCTION_STAGE_LABEL[pulse.job.stage])}
            </p>
          </div>
          <div className="rounded-xl border border-[#252528] bg-black/20 px-3 py-2.5">
            <p className="text-[10px] uppercase tracking-wide text-white/35">{cerigaTranslate("interface.text_5e20d20e3978dcf8")}</p>
            <p className="mt-0.5 text-sm font-medium text-white">
              {pulse.job.assigneeName ?? cerigaTranslate("adminOrders.unassigned")}
            </p>
          </div>
          <div className="rounded-xl border border-[#252528] bg-black/20 px-3 py-2.5">
            <p className="text-[10px] uppercase tracking-wide text-white/35">{cerigaTranslate("interface.text_f88e7bfd339f8f17")}</p>
            <p className="mt-0.5 text-sm font-medium tabular-nums text-white">{pulse.photoCount}</p>
          </div>
        </div>
      ) : (
        <p className="mt-4 text-sm text-white/40">{cerigaTranslate("interface.text_cef537b0f6f48057")}</p>
      )}

      {pulse.flagged ? (
        <p className="mt-3 rounded-lg border border-violet-500/25 bg-violet-500/10 px-3 py-2 text-[12px] text-violet-100">{cerigaTranslate("interface.text_66c4900d1a56293e")}{pulse.flaggedAt ? ` · ${pulse.flaggedAt}` : ''}
          {pulse.flagNote ? ` — ${pulse.flagNote}` : ''}
        </p>
      ) : null}

      <ConfirmDialog
        open={flagOpen}
        onOpenChange={setFlagOpen}
        title={cerigaTranslate("interface.text_a695604c101170fa")}
        description={cerigaTranslate("interface.text_e4f9bbd73d121f3a")}
        confirmLabel={cerigaTranslate("interface.text_be3ece5c6d23b291")}
        onConfirm={() => {
          flagQcForBrand(order.id, 'Please review published QC photos');
          toast.success(cerigaTranslate("interface.text_c24a181a403f83df"));
          refreshPulse(value => value + 1);
          onOpsChange?.();
        }}
      />
    </section>
  );
}

function builderUrl(techPack: CustomerTechPackRef) {
  const params = new URLSearchParams({ project: techPack.projectId });
  return `/builder/${techPack.builderProductId}?${params.toString()}`;
}

/** Generate + download the real tech pack PDF for an order (live from the linked project). */
async function exportOrderTechPackPdf(order: SuperAdminOrder): Promise<void> {
  const techPack = order.customerTechPack;
  const techPackLike = order as unknown as {
    specifications?: Parameters<typeof resolveTechPackData>[0]['specifications'];
    orderQuantities?: Parameters<typeof resolveTechPackData>[0]['orderQuantities'];
  };
  const { data } = await resolveTechPackData({
    projectId: techPack?.projectId,
    productId: techPack?.builderProductId,
    productName: techPack?.name ?? order.productName,
    specifications: techPackLike.specifications,
    orderQuantities: techPackLike.orderQuantities ?? order.orderQuantities,
  });
  await downloadTechPackPdf(data);
}

/** Download button used across the tech pack surfaces. */
function TechPackDownloadButton({ order, label, primary = false,className }: { order: SuperAdminOrder; label?: string; primary?: boolean;className?:string }) {
  useCerigaTranslation();
  const [exporting, setExporting] = useState(false);
  const handle = async () => {
    setExporting(true);
    try {
      await exportOrderTechPackPdf(order);
      toast.success(cerigaTranslate('interface.text_fd9b10ceead5a657'));
    } catch (err) {
      console.error('Tech pack export failed', err);
      toast.error(cerigaTranslate('interface.text_4e2811a6ee9ccc94'));
    } finally {
      setExporting(false);
    }
  };
  return (
    <button type="button" className={cn('sa-btn', primary ? 'sa-btn-primary' : 'sa-btn-outline',className)} onClick={() => void handle()} disabled={exporting}>
      {exporting ? <Loader2 className="animate-spin" aria-hidden /> : <Download aria-hidden />}
      {exporting ? cerigaTranslate('interface.text_d20a4476a0a85978') : label ?? cerigaTranslateLabel('Download PDF')}
    </button>
  );
}

function exportFormatLabel(format?: CustomerTechPackRef['exportFormat']) {
  if (format === 'pdf_bundle') return 'PDF + ZIP bundle';
  return 'PDF export';
}

function TechPackViewerDialog({
  techPack,
  customerName,
  order,
  open,
  onOpenChange,
}: {
  techPack: CustomerTechPackRef;
  customerName: string;
  order: SuperAdminOrder;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  useCerigaTranslation();

  useCurrency();
  const product = getProductById(techPack.builderProductId);
  const builderHref = builderUrl(techPack);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto border-[#252528] bg-[#111113] text-white sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-lg text-white">{techPack.name}</DialogTitle>
          <DialogDescription className="text-white/45">{cerigaTranslate("interface.text_03960b7892291a6c")}{" "}{customerName}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {product?.image ? (
            <div className="overflow-hidden rounded-xl border border-[#252528] bg-black/40">
              <img
                src={product.image}
                alt={product.name}
                className="aspect-[4/3] w-full object-cover"
              />
            </div>
          ) : (
            <div className="flex aspect-[4/3] items-center justify-center rounded-xl border border-dashed border-white/15 bg-white/[0.02]">
              <FileText className="h-12 w-12 text-white/20" />
            </div>
          )}

          <dl className="divide-y divide-white/[0.06] rounded-xl border border-[#252528] bg-black/25">
            {[
              { label: 'Garment', value: techPack.garmentType },
              { label: 'Blueprint', value: product?.name ?? techPack.builderProductId },
              { label: 'Format', value: exportFormatLabel(techPack.exportFormat) },
              { label: 'Pages', value: techPack.pageCount ? cerigaTranslate("interface.text_33ba9ffc8e6096fd",{value0:(techPack.pageCount)}) : '—' },
              {
                label: 'Last exported',
                value: techPack.lastExportedAt ? formatDate(techPack.lastExportedAt) : '—',
              },
              { label: 'Project ID', value: techPack.projectId, mono: true },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
                <dt className="text-white/45">{cerigaTranslateLabel(row.label)}</dt>
                <dd className={cn('text-right font-medium text-white/85', row.mono && 'font-mono text-xs')}>
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>

          <div className="rounded-xl border border-[#252528] bg-white/[0.02] p-4">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-white/35">{cerigaTranslate("interface.text_df498282bede20a9")}</p>
            <ul className="mt-2 space-y-1.5 text-sm text-white/60">
              <li>{cerigaTranslate("interface.text_19200d3db3e5efac")}</li>
              <li>{cerigaTranslate("interface.text_7512424a9bd76e56")}</li>
              <li>{cerigaTranslate("interface.text_ddad9fb24ffa3f5a")}</li>
              <li>{cerigaTranslate("interface.text_d25a20d319b653c6")}</li>
            </ul>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button className="flex-1 bg-[#CC2D24] hover:bg-[#CC2D24]/90" asChild>
              <a href={builderHref} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="mr-2 h-4 w-4" />{cerigaTranslate("interface.text_28516bcfe43e79de")}</a>
            </Button>
            <TechPackDownloadButton
              order={order}
              className="flex-1 border-white/15 text-white hover:bg-white/10"
            />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Customer tech pack linked to this order: preview, open in builder and download. */
function TechPackBlock({ order }: { order: SuperAdminOrder }) {
  useCerigaTranslation();
  const techPack = order.customerTechPack;
  const [viewerOpen, setViewerOpen] = useState(false);
  if (!techPack) return <div className="sa-empty"><strong>{t('adminOrderDetail.noTechPack')}</strong>{cerigaTranslate('interface.text_df108974640c479e')}</div>;
  const product = getProductById(techPack.builderProductId);
  return (
    <div className="od-techpack">
      <button type="button" className="od-techpack-card" onClick={() => setViewerOpen(true)}>
        {product?.image ? <img src={product.image} alt="" /> : <span className="od-techpack-thumb" aria-hidden="true"><FileText /></span>}
        <span className="od-techpack-text">
          <strong>{techPack.name}</strong>
          <span>{techPack.garmentType} · {cerigaTranslateLabel(exportFormatLabel(techPack.exportFormat))}{techPack.pageCount ? cerigaTranslate('interface.text_cbb67f1b26438459', { value0: techPack.pageCount }) : ''}</span>
          {techPack.lastExportedAt ? <small>{cerigaTranslate('interface.text_391065e4dc23592a')} {formatDate(techPack.lastExportedAt)}</small> : null}
        </span>
        <ArrowUpRight aria-hidden />
      </button>
      <div className="od-button-row">
        <button type="button" className="sa-btn sa-btn-primary" onClick={() => setViewerOpen(true)}><FileText aria-hidden />{cerigaTranslate('interface.text_d97ec00f47fd96a9')}</button>
        <a className="sa-btn sa-btn-outline" href={builderUrl(techPack)} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden />{cerigaTranslate('interface.text_28516bcfe43e79de')}</a>
        <TechPackDownloadButton order={order} label={cerigaTranslate('interface.text_1d393b0081b632c5')} />
      </div>
      <TechPackViewerDialog techPack={techPack} customerName={order.userName} order={order} open={viewerOpen} onOpenChange={setViewerOpen} />
    </div>
  );
}

function TechPackOrderDetail({ order, actions }: { order: SuperAdminOrder; actions: ReactNode }) {
  useCerigaTranslation();
  useCurrency();
  const isReady = order.status === 'completed';
  const isPaid = order.status === 'paid' || isReady;
  const exportLabel = order.exportFormat ? EXPORT_LABEL[order.exportFormat] : 'PDF export';
  const price = displayPrice(order);

  return (
    <div className="sa-page admin-order-detail">
      <OrderCrumb order={order} />
      <OrderHeader order={order} isTechPack statusLabel={techPackStatusLabel(order.status)}>
        {actions}
        {isReady ? <TechPackDownloadButton order={order} primary /> : null}
      </OrderHeader>
      {order.quoteExpiresAt && <p className="sa-alert">{cerigaTranslate('interface.text_14dbbdb2de98b6ba')} {new Date(order.quoteExpiresAt).toLocaleString(cerigaLocale())}{cerigaTranslate('interface.text_f46c191399dd8703')}</p>}
      <WorkflowPipeline order={order} steps={TECHPACK_STEPS} />
      <div className="od-facts">
        <Fact label={t('adminOrders.billing')} value={price ?? t('adminOrders.awaitPayment')} help={t('adminOrders.perExport')} />
        <Fact label={t('adminOrders.export')} value={cerigaTranslateLabel(exportLabel)} help={order.garmentType ? cerigaTranslateLabel(order.garmentType) : undefined} />
        <Fact label={t('adminOrderDetail.deliverTo')} value={[order.deliveryCity, order.deliveryCountry].filter(Boolean).join(', ') || t('adminOrderDetail.notSet')} help={t('adminOrders.digital')} />
        <Fact label={t('adminOrders.created')} value={formatDate(order.createdAt)} />
      </div>
      {order.routingVersion === 2 && <OrderRoutingHistory orderId={order.id} />}
      <div className="od-layout">
        <div className="od-main">
          <section className="sa-panel">
            <div className="sa-panel-head"><h2>{cerigaTranslate('interface.text_6e4e19b0b873d745')}</h2></div>
            <div className={cn('od-status-box', isReady ? 'od-status-ok' : !isPaid ? 'od-status-wait' : '')}>
              {isReady ? <CheckCircle2 aria-hidden /> : <Clock aria-hidden />}
              <p>{isReady ? cerigaTranslate('interface.text_8b10ded78074384c') : !isPaid ? cerigaTranslate('interface.text_f6d939c193739283') : cerigaTranslate('adminOrders.processing')}</p>
            </div>
            {isReady ? (
              <div className="od-button-row">
                <TechPackDownloadButton order={order} primary label={cerigaTranslate('interface.text_6183be0883d2a89c')} />
                <a className="sa-btn sa-btn-outline" href={`mailto:${encodeURIComponent(order.userEmail)}?subject=${encodeURIComponent(`Download link for order ${order.id}`)}`}><Mail aria-hidden />{cerigaTranslate('interface.text_25a200daeda8bad0')}</a>
              </div>
            ) : null}
          </section>
        </div>
        <aside className="od-side">
          <CustomerCard order={order} />
          <OrderRecordCard order={order} />
        </aside>
      </div>
    </div>
  );
}

function CustomClothingOrderDetail({
  order,
  actions,
  onOpsChange,
  onOpsSubmitPricing,
}: {
  order: SuperAdminOrder;
  actions: ReactNode;
  onOpsChange?: (patch: {
    tracking?: string | null;
    opsNotes?: string | null;
  }) => Promise<void>;
  onOpsSubmitPricing?: (rows: {
    id: string;
    label: string;
    cents: number;
    calculated: number | null;
    charges?: Record<string,number>;
  }[]) => Promise<boolean | void>;
}) {
  useCerigaTranslation();

  useCurrency();
  const resolved = resolveMarginForManufacturer(order.manufacturerId, order.manufacturerName);
  const marginPercent = order.cerigaMarginPercent ?? resolved.platformMarginPercent;

  const quoteTiers = useMemo(
    () => withCalculatedQuoteTiers(getOrderQuoteTiers(order), marginPercent),
    [order, marginPercent],
  );

  const [finalByTier, setFinalByTier] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const tier of withCalculatedQuoteTiers(getOrderQuoteTiers(order), marginPercent)) {
      const cents = tier.manufacturingSubtotalCents ?? tier.calculatedPriceCents;
      init[tier.id] = cents != null ? (cents / 100).toFixed(2) : '';
    }
    return init;
  });
  const pricingLock=useRef(false);
  const [savingPricing,setSavingPricing]=useState(false);
  const [shippingReady,setShippingReady]=useState(false);
  const [charges,setCharges]=useState<Record<string,Record<string,string>>>({});
  const [tracking, setTracking] = useState(order.trackingNumber ?? '');
  const [savingTracking, setSavingTracking] = useState(false);
  const trackingLock=useRef(false);
  const [submitted, setSubmitted] = useState(false);

  const canReview = order.status === 'pending_review' && quoteTiers.length > 0;
  const awaitingQuote = Boolean(order.manufacturerName) && quoteTiers.length === 0;
  const quantityLines = order.orderQuantities
    ? formatOrderQuantitiesSummary(order.orderQuantities, cerigaQuantityLine).map(cerigaTranslateLabel)
    : [];

  const parseTierFinals = () => {
    const rows: { id: string; label: string; cents: number; calculated: number | null; charges:Record<string,number> }[] = [];
    for (const tier of quoteTiers) {
      const n = amountToCents(finalByTier[tier.id]??'');
      if (!Number.isSafeInteger(n) || n==null || n <= 0) return null;
      rows.push({
        id: tier.id,
        label: tier.label,
        cents: n!,
        calculated: tier.calculatedPriceCents ?? null,
        charges:Object.fromEntries(['feesCents','taxCents','dutiesCents','otherCents'].map(k=>[k,amountToCents(charges[tier.id]?.[k]||'0')??NaN])),
      });
    }
    return rows;
  };

  const useAllCalculated = () => {
    const next: Record<string, string> = {};
    for (const tier of quoteTiers) {
      next[tier.id] =
        tier.calculatedPriceCents != null
          ? (tier.calculatedPriceCents / 100).toFixed(2)
          : finalByTier[tier.id] ?? '';
    }
    setFinalByTier(next);
  };

  const submitToBrand = () => {
    if(pricingLock.current)return;
    if(!shippingReady){toast.error(cerigaTranslate("interface.text_56bd263bb5dc4df6"));return;}
    const rows = parseTierFinals();
    if (!rows || rows.length === 0) {
      toast.error(cerigaTranslate("interface.text_efd731e9508cd365"));
      return;
    }
    pricingLock.current=true;setSavingPricing(true);
    void (async () => { try {
      const ok = await onOpsSubmitPricing?.(rows);
      if (ok === false) {
        toast.error(cerigaTranslate("interface.text_66dc71aa4bf00d38"));
        return;
      }
      setSubmitted(true);
      toast.success(cerigaTranslate("interface.text_bb742dc95e400cc4"));
    }catch(e){toast.error(cerigaTranslateLabel(e instanceof Error?e.message:cerigaTranslate("interface.text_689aef46e4ebba56")));}finally{pricingLock.current=false;setSavingPricing(false);}})();
  };

  const navigate=useNavigate();
  const expiredOffer=Boolean(order.quoteExpiresAt && new Date(order.quoteExpiresAt).getTime()<=Date.now());
  const canPrepareQuote=['draft','submitted','assigned','pending_review'].includes(order.status)||(order.status==='sent_to_brand'&&expiredOffer);
  const fulfilment=['paid','in_production','shipped','completed'].includes(order.status);
  const deliveryStage=['shipped','completed'].includes(order.status);
  const pricingLocked = !canPrepareQuote || (!expiredOffer && (
    submitted ||
    (order.status === 'sent_to_brand' && quoteTiers.some(tier=>tier.finalPriceCents!=null)) ||
    quoteTiers.some((t) => t.finalPriceCents != null) ||
    order.finalPriceCents != null));

  const quotationSummary = quoteTiers.length
    ? (pricingLocked ? t('adminOrderDetail.quoteLocked', { count: quoteTiers.length }) : t('adminOrderDetail.quoteReady', { count: quoteTiers.length }))
    : awaitingQuote ? t('adminOrders.awaitQuote') : t('adminOrderDetail.noQuoteYet');

  return (
    <div className="sa-page admin-order-detail">
      <OrderCrumb order={order} />
      <OrderHeader order={order} isTechPack={false} statusLabel={customStatusLabel(order.status)}>
        {actions}
        {canReview && !submitted && shippingReady ? (
          <button type="button" className="sa-btn sa-btn-primary" onClick={submitToBrand} disabled={savingPricing}><Send aria-hidden />{cerigaTranslate('interface.text_7dad3d5a8fabf751')}</button>
        ) : null}
      </OrderHeader>

      <WorkflowPipeline order={order} steps={CUSTOM_STEPS} />
      <InternalOrderTask order={order} shippingReady={shippingReady} />
      <CustomFacts order={order} />

      {submitted ? (
        <div className="od-status-box od-status-ok od-banner" role="status">
          <CheckCircle2 aria-hidden />
          <p><strong>{cerigaTranslate('interface.text_2fca47afd0bffdff')}</strong> {quoteTiers.length} {cerigaTranslate('interface.text_23da944803b4991c')} {order.userEmail}</p>
        </div>
      ) : null}

      <div className="od-layout">
        <div className="od-main">
          {fulfilment && isSupabaseConfigured && (
            <section id="current-work" className="sa-panel od-current-work od-legacy">
              <div className="od-stage-heading">
                <span className="sa-eyebrow">{cerigaTranslate('interface.text_89b1b15f967e3553')}</span>
                <h2>{deliveryStage ? cerigaTranslate('interface.text_45b41c8d5ff43b57') : cerigaTranslate('interface.text_fa9028fa2df41fe9')}</h2>
                <p className="sa-muted">{deliveryStage ? cerigaTranslate('interface.text_fb93c5d31ef59008') : cerigaTranslate('interface.text_463c309690425bbe')}</p>
              </div>
              {!deliveryStage && <ProductionProgress orderId={order.id} />}
              <OrderQualityControl orderId={order.id} view={deliveryStage ? 'delivery' : 'quality'} />
            </section>
          )}

          <OrderSection
            id="quotation-review"
            className={cn(canReview && !submitted && 'od-section-alert')}
            title={canPrepareQuote ? cerigaTranslate('interface.text_a46713fdca737282') : cerigaTranslate('interface.text_823daabd3ff07973')}
            summary={quotationSummary}
            open={canReview && quoteTiers.length > 0}
          >
            <div className="od-legacy">
              <div className="od-quote-head">
                <p className="sa-muted">{cerigaTranslate('interface.text_1f5c14216fb866c8')} {marginPercent}% {resolved.planName} {cerigaTranslate('interface.text_34e39f662ff56641')}</p>
                {quoteTiers.length > 0 && !pricingLocked ? <button type="button" className="sa-link-button" onClick={useAllCalculated}>{cerigaTranslate('interface.text_3e4323a63fc4a9df')}</button> : null}
              </div>
              {quantityLines.length > 0 ? (
                <div className="od-qty-box">
                  <span className="sa-eyebrow">{cerigaTranslate('interface.text_92291e8eb6925ffd')}</span>
                  <ul>{quantityLines.map((line) => <li key={line}>{line}</li>)}</ul>
                </div>
              ) : null}

              <ManufacturerQuotationTerms orderId={order.id} />
              {canPrepareQuote && <FreightReview orderId={order.id} onReady={setShippingReady} />}
              {!canPrepareQuote && <details className="od-shipping-audit"><summary>{cerigaTranslate('interface.text_d8fd290490b326d9')}</summary><FreightReview orderId={order.id} /></details>}
              {!pricingLocked && <FreightTotalPreview orderId={order.id} prices={() => parseTierFinals()?.map((r) => ({ id: r.id, cents: r.cents, ...r.charges })) || null} />}
              {canPrepareQuote && <p className="sa-footnote">{cerigaTranslate('interface.text_9e1847bd1d397ccb')}</p>}

              {quoteTiers.length > 0 ? (
                <div className="od-tiers">
                  {quoteTiers.map((tier) => {
                    const edited = Number(finalByTier[tier.id]);
                    const editedCents = Number.isFinite(edited) && edited > 0 ? Math.round(edited * 100) : null;
                    const changed = tier.calculatedPriceCents != null && editedCents != null && editedCents !== tier.calculatedPriceCents;
                    return (
                      <div key={tier.id} className="od-tier">
                        <div className="od-tier-head">
                          <div>
                            <strong>{cerigaTranslateLabel(tier.label)}</strong>
                            <span>{tier.kind === 'sample' ? cerigaTranslate('interface.text_1405635fe7ab913d') : cerigaTranslate('interface.text_a23e5cc9e908115f')}{tier.totalUnits > 0 ? cerigaTranslate('interface.text_cd5d90c4d566a384', { value0: tier.totalUnits }) : ''}</span>
                          </div>
                          <span className="sa-pill">{tier.kind === 'sample' ? t('adminOrderDetail.kindSample') : t('adminOrderDetail.kindBulk')}</span>
                        </div>
                        <div className="od-tier-grid">
                          <div>
                            <span className="od-fact-label">{cerigaTranslate('interface.text_0de5a45c89895e77')}</span>
                            <strong>{displayMoney(tier.manufacturerQuoteCents, tier.currency)}</strong>
                            <small>{cerigaTranslate('interface.text_71cd5f2db91a7385')} {tier.currency ? originalMoney(tier.manufacturerQuoteCents, tier.currency) : cerigaTranslate('interface.text_7e1bb820a1eb1b10')}</small>
                            {tier.payableCurrency && tier.payablePriceCents != null && <small>{cerigaTranslate('interface.text_d8e76aca7a91f729')} {originalMoney(tier.payablePriceCents, tier.payableCurrency)} {cerigaTranslate('interface.text_f832bb4f4783ada1')}</small>}
                          </div>
                          <div>
                            <span className="od-fact-label">{cerigaTranslate('interface.text_f1c6550050537f04')}</span>
                            <strong>{tier.calculatedPriceCents != null ? displayMoney(tier.calculatedPriceCents, tier.currency) : '—'}</strong>
                          </div>
                          <div className="od-tier-final">
                            <Label htmlFor={`final-${tier.id}`} className="od-fact-label">
                              {pricingLocked ? (tier.finalPriceCents != null ? cerigaTranslate('interface.text_6d3e027aaa96943f') : cerigaTranslate('interface.text_b6516040373a79b8')) : cerigaTranslate('interface.text_fcb8f31a271bca1d')} ({tier.currency ?? cerigaTranslate('interface.text_42e19750d12233c0')})
                            </Label>
                            <Input
                              id={`final-${tier.id}`}
                              value={pricingLocked && tier.finalPriceCents != null ? (tier.finalPriceCents / 100).toFixed(2) : finalByTier[tier.id] ?? ''}
                              onChange={(e) => setFinalByTier((prev) => ({ ...prev, [tier.id]: e.target.value }))}
                              disabled={pricingLocked || savingPricing}
                              className="sa-input od-money-input"
                              placeholder="0.00"
                              inputMode="decimal"
                            />
                          </div>
                        </div>
                        {changed && !pricingLocked ? <p className="od-note od-note-wait">{cerigaTranslate('interface.text_a2889aff5f141b3d')}</p> : null}
                        {!pricingLocked && (
                          <div className="freight-fields od-charges">
                            {Object.entries({ feesCents: 'Shipping service fee', taxCents: 'Taxes', dutiesCents: 'Known duties', otherCents: 'Other known charges' }).map(([k, label]) => (
                              <label key={k}>{cerigaTranslateLabel(label)} ({tier.currency})<input type="number" min="0" step="0.01" value={charges[tier.id]?.[k] || ''} placeholder="0.00" onChange={(e) => setCharges((previous) => ({ ...previous, [tier.id]: { ...previous[tier.id], [k]: e.target.value } }))} /></label>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {!pricingLocked && order.factoryQuoteStatus === 'quoted' && <RejectQuotation orderId={order.id} onRejected={(action) => { toast.success(cerigaTranslateLabel(action === 'revise' ? 'Revised quotation requested from manufacturer' : 'Quotation rejected — choose another manufacturer')); if (action === 'reassign') navigate('/superadmin/assignment'); }} />}
                  {!pricingLocked ? (
                    <div className="od-button-row">
                      <button type="button" className="sa-btn sa-btn-primary" disabled={savingPricing || !shippingReady} onClick={submitToBrand}>
                        <Send aria-hidden />
                        {savingPricing ? cerigaTranslate('authentication.sending') : expiredOffer ? cerigaTranslate('interface.text_e350dac7311bbc08') : canReview ? cerigaTranslate('interface.text_250a02e057466a3b') : cerigaTranslate('interface.text_7af81e30fee5aee2')}
                      </button>
                      {canReview ? <Link className="sa-btn sa-btn-outline" to={`/superadmin/assignment?view=pricing&order=${encodeURIComponent(order.id)}`}>{cerigaTranslate('interface.text_f6f3fa20b88d121a')}</Link> : null}
                      <p className="od-draft-note">{cerigaTranslate('interface.text_85724c38ef350cf1')}</p>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="sa-empty od-empty-quote">
                  <strong>{awaitingQuote ? cerigaTranslate('interface.text_290d42a4f3d0fe0a', { value0: order.manufacturerName }) : cerigaTranslate('interface.text_3cb401c0f3c81e8e')}</strong>
                  {!order.manufacturerName ? <Link className="sa-link-button" to={`/superadmin/assignment?order=${encodeURIComponent(order.id)}`}>{t('adminOrders.assign')} →</Link> : null}
                </div>
              )}
            </div>
          </OrderSection>

          <OrderSection id="order-specifications" className="od-details-section" title={t('adminOrderDetail.orderDetails')} summary={cerigaTranslate('interface.text_709869099cf0baee')} open>
            <AdminOrderDetailsTabs order={order} statusLabel={customStatusLabel(order.status)} techPack={<TechPackBlock order={order} />} />
          </OrderSection>

          {isSupabaseConfigured && (
            <OrderSection id="customer-communication" title={cerigaTranslateLabel('Order communication')} summary={t('adminOrderDetail.communicationHelp')}>
              <div className="od-legacy"><OrderCommunication key={order.id} orderId={order.id} scope="admin" /></div>
            </OrderSection>
          )}
          {isSupabaseConfigured && <div className="od-legacy od-plain"><InternalWorkPanel orderId={order.id} kind="amendment" /></div>}
          {order.routingVersion === 2 && <div className="od-legacy od-plain"><OrderRoutingHistory orderId={order.id} /></div>}
          {!isSupabaseConfigured && <div className="od-legacy"><ProductionPulseCard order={order} /></div>}
          {!isSupabaseConfigured && <div className="od-legacy"><ProductionQcGallery orderId={order.id} emptyHint="No factory QC photos published for this order yet." /></div>}
        </div>

        <aside className="od-side">
          <CustomerCard order={order} />
          <ManufacturerCard order={order} />
          <DeliveryCard order={order} />
          {fulfilment ? (
            <SideCard title={t('adminOrders.tracking')}>
              <form className="od-tracking" onSubmit={async (e) => {
                e.preventDefault();
                if (trackingLock.current) return; trackingLock.current = true; setSavingTracking(true);
                try { if (!onOpsChange) throw new Error('Order updates are unavailable'); await onOpsChange({ tracking: tracking.trim() || null }); toast.success(cerigaTranslate('interface.text_fbbee35a17c54c96')); }
                catch (err) { toast.error(cerigaTranslateLabel(err instanceof Error ? err.message : 'Tracking could not be saved')); }
                finally { trackingLock.current = false; setSavingTracking(false); }
              }}>
                <Input value={tracking} onChange={(e) => setTracking(e.target.value)} className="sa-input od-mono" aria-label={cerigaTranslate('interface.text_655d949d53580045')} placeholder={cerigaTranslate('interface.text_655d949d53580045')} />
                <button type="submit" className="sa-btn sa-btn-secondary" disabled={savingTracking}><Truck aria-hidden />{savingTracking ? cerigaTranslate('common.saving') : cerigaTranslate('interface.text_84991bae1c6db15b')}</button>
              </form>
            </SideCard>
          ) : null}
          <OrderRecordCard order={order} marginPercent={marginPercent} />
        </aside>
      </div>
    </div>
  );
}
