import {ManufacturerQuotationTerms} from '../../components/superadmin/ManufacturerQuotationTerms';
import {InternalWorkPanel} from '../../components/superadmin/InternalWorkPanel';
import { activeLocale as cerigaLocale } from '../../i18n/i18n';
import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { AdminRecordControls, type RecordRequest } from '../../components/superadmin/AdminRecordControls';
import { OrderCommunication } from '../../components/orders/OrderCommunication';
import { useOrderThreads } from '../../components/orders/useOrderThreads';
import { InternalOrderTask } from '../../components/superadmin/InternalOrderTask';
import { OrderFilesTab, OrderGarment, ProductionUpdates } from '../../components/superadmin/order/AdminOrderContent';
import { createUploadSignedUrls } from '../../lib/ordersDb';
import { fileRole, loadOrderFiles, useOrderFiles } from '../../components/superadmin/order/orderFiles';
import { OrderPaymentsCard } from '../../components/superadmin/order/OrderPaymentsCard';
import { FactoryPaymentsCard } from '../../components/manufacturer/order/FactoryPaymentsCard';
import { FactorySampleReview } from '../../components/manufacturer/FactorySampleReview';
import { PhoneLink } from '../../components/orders/PhoneLink';
import { SkipStage } from '../../components/superadmin/order/SkipStage';
import { Card, Facts, orderText, useOrderText } from '../../components/manufacturer/order/parts';
import { Empty, GarmentArt, HealthPill, boardText, dueText, joined, shortDate, useBoardText } from '../../components/orders/board/parts';
import '../../components/orders/board/orders-board.css';
import '../../components/manufacturer/order/order-page.css';
import './superadmin-order-detail.css';
import {FreightTotalPreview} from '../../components/freight/FreightTotalPreview';
import {FreightReview} from '../../components/freight/FreightReview';
import { amountToCents } from '../../lib/currency';
import { formatMoney as originalMoney } from '../../lib/currency';
import { displayMoney,useCurrency } from '../../lib/accountCurrency';
import { RejectQuotation } from '../../components/superadmin/RejectQuotation';
import { OrderRoutingHistory } from '../../components/superadmin/OrderRoutingHistory';
import { useEffect, useMemo, useState, useRef, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Flag,
  Loader2,
  Mail,
  Send,
  Star,
  Truck,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../contexts/AuthContext';
import { ADMIN_TABS, adminTab, factFromAdminOrder } from '../../lib/adminOrderPage';
import { orderSteps, requestedRuns, type OrderTab } from '../../lib/orderPage';
import { describeOrder, orderCode, type BoardOrder } from '../../lib/ordersBoard';
import { markOrder, useOrdersBoard } from '../../lib/ordersBoardDb';
import {
  getOrderQuoteTiers,
  resolveMarginForManufacturer,
  withCalculatedQuoteTiers,
  type CustomerTechPackRef,
  type SuperAdminOrder,
} from '../../data/superadminMock';
import { assignHref, QUOTES_TO_REVIEW } from '../../lib/ordersLinks';
import { resolveTechPackData } from '../../lib/techPackResolve';
import { useSuperadminData } from '../../hooks/useSuperadminData';
import { formatDeliveryLines } from '../../data/orderDelivery';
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
import { cn } from '../../components/ui/utils';

const EXPORT_LABEL = {
  pdf: 'PDF export',
  pdf_bundle: 'PDF + ZIP bundle',
} as const;

const CHARGES = { feesCents: 'Shipping service fee', taxCents: 'Taxes', dutiesCents: 'Known duties', otherCents: 'Other known charges' } as const;

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(cerigaLocale(), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

async function copyText(text: string, label: string) {
  try{await navigator.clipboard.writeText(text);toast.success(cerigaTranslate("interface.text_80d930b333bbfcc5",{value0:(label)}));}catch{toast.error(cerigaTranslate("interface.text_82fa53d778b3773a",{value0:(label)}));}
}

function displayPrice(order: SuperAdminOrder) {
  if (order.finalPriceCents != null) return displayMoney(order.finalPriceCents,order.currency);
  if (order.calculatedPriceCents != null) return displayMoney(order.calculatedPriceCents,order.manufacturerCurrency);
  return null;
}

const ORDERS = '/superadmin/orders';
const t = cerigaTranslate;

export function SuperAdminOrderDetail() {
  useCerigaTranslation();
  useCurrency();
  const o = useOrderText(), b = useBoardText();
  const { id } = useParams();
  const { user } = useAuth();
  const { orders, patchOrder, refresh, loading, error } = useSuperadminData({scope:'orders',orderId:id});
  const board = useOrdersBoard('admin', user && isSupabaseConfigured ? user.id ?? user.email : null);
  const order = id ? orders.find((item) => item.id === id) : undefined;
  const [request, setRequest] = useState<RecordRequest | null>(null);
  useEffect(() => { window.scrollTo(0, 0); setRequest(null); }, [id]);
  useEffect(() => { if (order?.id && isSupabaseConfigured) void markOrder(order.id, 'admin').catch(() => { /* A missed visit only changes the recent list. */ }); }, [order?.id]);

  if (!order && !loading) return <div className="ob op admin-order-detail">{error
    ? <div className="ob-error" role="alert"><p>{cerigaTranslateLabel(error)}</p><button type="button" className="ob-button" onClick={() => void refresh()}>{b('retry')}</button><Link className="ob-link" to={ORDERS}>{o('backToOrders')}</Link></div>
    : <Empty title={o('notFound')} text={t('adminOrderDetail.notFoundText')}><Link className="ob-button ob-dark" to={ORDERS}>{o('backToOrders')}</Link></Empty>}</div>;
  // The header waits for the list so the stage does not jump; without the list the order itself is enough.
  if (!order || (isSupabaseConfigured && !board.data && !board.error)) return <div className="ob op admin-order-detail" role="status" aria-label={b('loading')}><div className="ob-loading" aria-hidden><i /><i /><i /><i /><i /><b /></div></div>;

  const listed = board.data?.orders.find((item) => item.id === order.id);
  const stage = describeOrder(listed ?? factFromAdminOrder(order), 'admin');
  const header = { order, stage, problem: error || board.error, onRetry: () => { void refresh(); void board.refresh(); },
    onStar: listed ? () => void markOrder(order.id, 'admin', !stage.starred).then((saved) => board.setStarred(order.id, saved)).catch((cause) => { toast.error(cause instanceof Error ? cause.message : b('actionFailed')); }) : undefined,
    controls: <AdminRecordControls entity="order" id={order.id} onSaved={() => { void board.refresh(); return refresh(); }} request={request} />, onOpen: (view: RecordRequest['view']) => setRequest((previous) => ({ view, key: (previous?.key ?? 0) + 1 })) };
  if (order.kind === 'techpack') return <TechPackOrderDetail key={order.id} {...header} />;
  return (
    <CustomClothingOrderDetail
      key={order.id}
      {...header}
      onOpsChange={async(patch) => {
        const saved=await patchOrder(order.id,patch);if(!saved)throw new Error('Order update was not saved. Please try again.');void board.refresh();
      }}
      onOpsSubmitPricing={async (rows) => {
        const ok = await patchOrder(order.id, {
          approvedPrices: rows.map(row=>({id:row.id,cents:row.cents,...row.charges})),
          status: 'sent_to_brand',
          statusLabel: 'Quote sent to brand',
        });
        // The stage, owner and due date in the header come from the orders list.
        if (ok) void board.refresh();
        return ok;
      }}
    />
  );
}

type HeaderProps = { order: SuperAdminOrder; stage: BoardOrder; problem: string; onRetry: () => void; onStar?: () => void; controls: ReactNode; onOpen: (view: RecordRequest['view']) => void };
type Step = { key: string; label: string; state: 'done' | 'now' | 'next'; note: string };

const town = (order: SuperAdminOrder) => [order.deliveryCity, order.deliveryCountry].filter((part) => part && part !== '—').join(', ');
function quantityText(order: SuperAdminOrder) {
  const runs = requestedRuns(order), chosen = runs.find((run) => run.id === order.selectedOptionId);
  if (chosen) return t('adminOrders.units', { count: chosen.total });
  const sample = runs.find((run) => run.kind === 'sample'), bulk = runs.filter((run) => run.kind === 'bulk');
  return [sample && orderText('sampleOf', { count: sample.total }), bulk.length && orderText('bulkOf', { units: bulk.map((run) => run.total.toLocaleString(cerigaLocale())).join(' / ') })].filter(Boolean).join(' + ');
}
function customSteps(order: SuperAdminOrder, stage: BoardOrder): Step[] {
  return orderSteps({ ...stage, quotedAt: order.manufacturerSubmittedAt }, order).map((step) => ({ key: step.key, label: boardText('stage_' + step.key), state: step.state,
    note: step.note ? orderText(step.note, { date: shortDate(step.date) }) : step.state === 'done' ? t('orders.completed') : step.state === 'now' ? orderText('inProgress') : ' ' }));
}
function techPackSteps(order: SuperAdminOrder): Step[] {
  const at = order.status === 'completed' ? 3 : order.status === 'paid' ? 1 : 0;
  return (['Payment', 'Processing', 'Ready'] as const).map((label, index) => {
    const state = index < at ? 'done' as const : index === at ? 'now' as const : 'next' as const;
    return { key: label, label: cerigaTranslateLabel(label), state, note: state === 'done' ? t('orders.completed') : state === 'now' ? orderText('inProgress') : ' ' };
  });
}

function OrderHeader({ order, stage, problem, onRetry, onStar, controls, steps, children }: HeaderProps & { steps: Step[]; children?: ReactNode }) {
  const o = useOrderText(), b = useBoardText();
  return <>
    <header className="op-head">
      <nav className="op-crumb" aria-label={o('crumb')}><Link to={ORDERS}>{t('nav.orders')}</Link><span aria-hidden>›</span><Link to={ORDERS + '?view=' + (['quote', 'approval', 'declined'].includes(stage.group) ? 'quotes' : 'everything')}>{b('stage_' + stage.group)}</Link><span aria-hidden>›</span>
        <button type="button" className="od-code" onClick={() => void copyText(order.id, 'order ID')} aria-label={t('adminOrders.copy')} title={order.id}>{orderCode(order.id, 'admin')}<Copy aria-hidden /></button></nav>
      <div className="op-title"><GarmentArt order={stage} /><h1>{order.productName || b('untitled')}</h1><HealthPill health={stage.health} />
        {stage.owner !== 'none' && <span className={'ob-tag ob-to-' + stage.owner}>{b('owner_' + stage.owner)}</span>}
        <span className="op-title-actions">{onStar && <button type="button" className="ob-button op-more od-star" aria-pressed={stage.starred} aria-label={b(stage.starred ? 'unstar' : 'star', { title: order.productName })} onClick={onStar}><Star aria-hidden /></button>}{stage.released && ['sample', 'bulk'].includes(stage.group) && <PhoneLink orderId={order.id} title={order.productName || b('untitled')} />}{controls}{children}</span></div>
      <p>{joined(order.userName, b('where_' + stage.where), order.kind === 'custom_clothing' && quantityText(order), stage.days !== null && stage.health !== 'done' && dueText(stage))}</p>
    </header>
    {problem && <div className="ob-error" role="alert"><p>{cerigaTranslateLabel(problem)}</p><button type="button" className="ob-button" onClick={onRetry}>{b('retry')}</button></div>}
    <ol className="op-steps" aria-label={o('progress')}>{steps.map((step) => <li key={step.key} data-state={step.state} aria-current={step.state === 'now' ? 'step' : undefined}><i aria-hidden>{step.state === 'done' && <Check />}</i><strong>{step.label}</strong><small>{step.note}</small></li>)}</ol>
  </>;
}

const lines = (values: ReactNode[]) => <span className="od-lines">{values.filter(Boolean).map((value, index) => <span key={index}>{value}</span>)}</span>;

function CustomerCard({ order }: { order: SuperAdminOrder }) {
  return <Card title={t('adminOrders.customer')}>
    <div className="od-person"><strong>{order.userName}</strong><span>{order.userEmail}</span></div>
    <div className="op-files-row"><Link to={`/superadmin/users/${order.userId}`}>{t('adminOrders.viewProfile')}</Link>
      {order.userEmail && <a href={`mailto:${encodeURIComponent(order.userEmail)}?subject=${encodeURIComponent(`Ceriga order ${order.id}`)}`}><Mail aria-hidden />{t('adminOrderDetail.emailCustomer')}</a>}</div>
  </Card>;
}

function DeliveryCard({ order }: { order: SuperAdminOrder }) {
  const delivery = order.delivery;
  return <Card title={t('nav.delivery')}>{delivery ? <Facts rows={[
    [t('adminOrderDetail.contact'), lines([`${delivery.firstName ?? ''} ${delivery.lastName ?? ''}`.trim(), delivery.email, delivery.phone])],
    [t('adminOrderDetail.address'), lines(formatDeliveryLines(delivery))],
    [t('adminOrderDetail.instructions'), delivery.instructions],
  ]} /> : <p className="ob-muted">{town(order) || t('adminOrderDetail.notSet')}</p>}</Card>;
}

/** The stored factory status can also be a later one, such as in production; the header already names that stage. */
const QUOTE_STATES = ['new', 'reviewing', 'clarifying', 'quoted', 'rejected', 'declined', 'expired'];
function ManufacturerCard({ order, prices = false }: { order: SuperAdminOrder; prices?: boolean }) {
  const tiers = getOrderQuoteTiers(order), hasQuote = tiers.length > 0;
  return <Card title={t('adminOrders.factory')} side={<Link className="ob-link" to={assignHref(order.id)}>{order.manufacturerName ? t('adminOrderDetail.reassign') : t('adminOrders.assign')}</Link>}>
    {!order.manufacturerName ? <p className="ob-muted">{cerigaTranslate('interface.text_6369a2e68384742f')}</p> : <>
      <div className="od-person"><strong>{order.manufacturerName}</strong><span>{order.factoryQuoteStatus && QUOTE_STATES.includes(order.factoryQuoteStatus) ? t(`adminOrderDetail.fq_${order.factoryQuoteStatus}`) : hasQuote ? t('adminOrderDetail.fq_quoted') : t('adminOrders.awaitQuote')}</span></div>
      {!hasQuote && <p className="ob-muted">{cerigaTranslate('interface.text_b43312d5304c5eaf')}</p>}
      {order.factoryRejectReason && <p className="ob-text-late">{cerigaTranslate('interface.text_85be99c92549ca81')} {order.factoryRejectReason}</p>}
      {prices && hasQuote && <Facts rows={tiers.map((tier) => [cerigaTranslateLabel(tier.label), displayMoney(tier.manufacturerQuoteCents, tier.currency)])} />}
    </>}
  </Card>;
}

/** The few facts worth repeating beside the work on every tab. */
/** Lowest to highest approved price, while the brand still has several options to choose from. */
function sentPrices(order: SuperAdminOrder) {
  const tiers = getOrderQuoteTiers(order), prices = tiers.flatMap((tier) => tier.finalPriceCents ?? []);
  if (!prices.length || prices.length !== tiers.length || new Set(tiers.map((tier) => tier.currency)).size > 1) return null;
  return [...new Set([Math.min(...prices), Math.max(...prices)])].map((cents) => displayMoney(cents, tiers[0].currency)).join(' – ');
}
function SummaryCard({ order, stage }: { order: SuperAdminOrder; stage: BoardOrder }) {
  const tiers = getOrderQuoteTiers(order).length;
  return <Card title={orderText('details')}><Facts rows={[
    [t('adminOrderDetail.orderValue'), lines([displayPrice(order) ?? sentPrices(order) ?? t('adminOrders.notQuoted'), <small>{order.finalPriceCents != null || sentPrices(order) ? t('adminOrderDetail.valueApproved') : order.calculatedPriceCents != null ? t('adminOrderDetail.valueCalculated') : tiers ? t('adminOrders.tiers', { count: tiers }) : t('adminOrderDetail.valueWaiting')}</small>])],
    [t('adminOrderDetail.quantity'), quantityText(order) || t('adminOrderDetail.notSet')],
    [t('adminOrderDetail.deliverTo'), town(order) || t('adminOrderDetail.notSet')],
    [t('adminOrders.tracking'), order.trackingNumber],
    [t('manufacturerOrderDetails.dueDate'), stage.due && shortDate(stage.due, true)],
  ]} /></Card>;
}

/** Dates and identifiers kept for audits: everything the team may need to look up later. */
function OrderRecordCard({ order, marginPercent }: { order: SuperAdminOrder; marginPercent?: number }) {
  const day = (value?: string) => value && formatDate(value);
  return <Card title={t('adminOrderDetail.record')}><Facts rows={[
    [t('adminOrderDetail.orderId'), <span className="od-mono">{order.id}</span>],
    [t('adminOrders.type'), order.kind === 'techpack' ? t('adminOrders.techpack') : t('adminOrders.clothing')],
    [t('adminOrders.created'), day(order.createdAt)],
    [t('adminOrderDetail.assigned'), day(order.assignedAt)],
    [t('adminOrderDetail.quoteReceived'), day(order.manufacturerSubmittedAt)],
    [t('adminOrderDetail.offerExpires'), order.quoteExpiresAt && new Date(order.quoteExpiresAt).toLocaleString(cerigaLocale(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })],
    [t('adminOrderDetail.paymentVerified'), day(order.paymentVerifiedAt)],
    [t('adminOrderDetail.productionReleased'), day(order.productionReleasedAt)],
    [t('adminOrderDetail.margin'), order.kind !== 'techpack' && marginPercent != null && `${marginPercent}%`],
    [t('adminOrderDetail.currency'), order.currency],
    [t('adminOrderDetail.routing'), order.routingVersion === 2 && t('adminOrderDetail.routingAutomatic')],
    [t('adminOrderDetail.capabilities'), order.requiredCapabilities?.map(cerigaTranslateLabel).join(', ')],
    [t('adminOrders.notes'), order.notes],
  ]} /></Card>;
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
  // The tech pack made when the order was placed is the one the factory works from.
  const attached = await loadOrderFiles(order.id).then(({ files }) => files.find(file => fileRole(file.path) === 'techpack')).catch(() => undefined);
  const url = attached && (await createUploadSignedUrls([attached.path]).catch(() => ({} as Record<string, string>)))[attached.path];
  const saved = url ? await fetch(url).then(response => response.ok ? response.blob() : undefined).catch(() => undefined) : undefined;
  if (saved) {
    const link = document.createElement('a'), local = URL.createObjectURL(saved);
    link.href = local; link.download = `Tech pack - ${order.productName || order.id}.pdf`; document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(local), 30000);
    return;
  }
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
  // Loaded on demand: the PDF libraries are ~740 KB and only needed when a tech pack is downloaded.
  const { downloadTechPackPdf } = await import('../../lib/techPackPdf');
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
    <button type="button" className={cn('ob-button', primary && 'ob-dark', className)} onClick={() => void handle()} disabled={exporting}>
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
  if (!techPack) return <p className="ob-muted">{cerigaTranslate('interface.text_df108974640c479e')}</p>;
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
      <div className="op-checkin-actions">
        <button type="button" className="ob-button ob-dark" onClick={() => setViewerOpen(true)}><FileText aria-hidden />{cerigaTranslate('interface.text_d97ec00f47fd96a9')}</button>
        <a className="ob-button" href={builderUrl(techPack)} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden />{cerigaTranslate('interface.text_28516bcfe43e79de')}</a>
        <TechPackDownloadButton order={order} label={cerigaTranslate('interface.text_1d393b0081b632c5')} />
      </div>
      <TechPackViewerDialog techPack={techPack} customerName={order.userName} order={order} open={viewerOpen} onOpenChange={setViewerOpen} />
    </div>
  );
}

function TechPackOrderDetail(header: HeaderProps) {
  useCerigaTranslation();
  useCurrency();
  const { order } = header;
  const isReady = order.status === 'completed';
  const isPaid = order.status === 'paid' || isReady;
  return <div className="ob op admin-order-detail">
    <OrderHeader {...header} steps={techPackSteps(order)}>{isReady ? <TechPackDownloadButton order={order} primary /> : null}</OrderHeader>
    {order.quoteExpiresAt && <p className="ob-note">{cerigaTranslate('interface.text_14dbbdb2de98b6ba')} {new Date(order.quoteExpiresAt).toLocaleString(cerigaLocale())}{cerigaTranslate('interface.text_f46c191399dd8703')}</p>}
    <div className="op-columns"><div>
      <Card title={cerigaTranslate('interface.text_6e4e19b0b873d745')} text={isReady ? cerigaTranslate('interface.text_8b10ded78074384c') : !isPaid ? cerigaTranslate('interface.text_f6d939c193739283') : cerigaTranslate('adminOrders.processing')}
        side={<i className={cn('op-state', isReady ? 'op-done' : isPaid ? 'op-now' : 'op-delayed')}>{isReady ? t('adminOrders.downloadReady') : isPaid ? t('adminOrders.processing') : t('adminOrders.awaitPayment')}</i>}>
        {isReady && <div className="op-checkin-actions"><TechPackDownloadButton order={order} primary label={cerigaTranslate('interface.text_6183be0883d2a89c')} />
          <a className="ob-button" href={`mailto:${encodeURIComponent(order.userEmail)}?subject=${encodeURIComponent(`Download link for order ${order.id}`)}`}><Mail aria-hidden />{cerigaTranslate('interface.text_25a200daeda8bad0')}</a></div>}
      </Card>
      {order.routingVersion === 2 && <div className="od-legacy od-plain"><OrderRoutingHistory orderId={order.id} /></div>}
    </div><aside>
      <Card title={orderText('details')}><Facts rows={[
        [t('adminOrders.billing'), lines([displayPrice(order) ?? (isPaid ? t('adminOrders.paid') : t('adminOrders.awaitPayment')), <small>{t('adminOrders.perExport')}</small>])],
        [t('adminOrders.export'), cerigaTranslateLabel(order.exportFormat ? EXPORT_LABEL[order.exportFormat] : 'PDF export')],
        [orderText('garment'), order.garmentType && cerigaTranslateLabel(order.garmentType)],
        [t('nav.delivery'), t('adminOrders.digital')],
      ]} /></Card>
      <CustomerCard order={order} />
      <OrderRecordCard order={order} />
    </aside></div>
  </div>;
}

function CustomClothingOrderDetail({
  onOpsChange,
  onOpsSubmitPricing,
  ...header
}: HeaderProps & {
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
  const o = useOrderText(), b = useBoardText();
  const { order, stage } = header;
  const resolved = resolveMarginForManufacturer(order.manufacturerId, order.manufacturerName);
  const marginPercent = order.cerigaMarginPercent ?? resolved.platformMarginPercent;

  const quoteTiers = useMemo(
    () => withCalculatedQuoteTiers(getOrderQuoteTiers(order), marginPercent),
    [order, marginPercent],
  );

  // Typed prices only; until then each option starts from its stored subtotal or the calculated price.
  const [finalByTier, setFinalByTier] = useState<Record<string, string>>({});
  const finalPrice = (tier: (typeof quoteTiers)[number]) => {
    const cents = tier.manufacturingSubtotalCents ?? tier.calculatedPriceCents;
    return finalByTier[tier.id] ?? (cents != null ? (cents / 100).toFixed(2) : '');
  };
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
  const parseTierFinals = () => {
    const rows: { id: string; label: string; cents: number; calculated: number | null; charges:Record<string,number> }[] = [];
    for (const tier of quoteTiers) {
      const n = amountToCents(finalPrice(tier));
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
          : finalPrice(tier);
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

  const { user } = useAuth();
  const { hash } = useLocation();
  const [params] = useSearchParams();
  const asked = params.get('tab'), tab = adminTab(asked, hash, stage);
  const files = useOrderFiles(order.id);
  const threads = useOrderThreads(order.id, 'admin', user?.id, isSupabaseConfigured);
  const count: Partial<Record<OrderTab, number>> = { messages: threads.length, files: files.files.length };
  const navigate=useNavigate();
  const expiredOffer=Boolean(order.quoteExpiresAt && new Date(order.quoteExpiresAt).getTime()<=Date.now());
  const canPrepareQuote=['draft','submitted','assigned','pending_review'].includes(order.status)||(order.status==='sent_to_brand'&&expiredOffer);
  const fulfilment=['paid','in_production','shipped','completed'].includes(order.status);
  const pricingLocked = !canPrepareQuote || (!expiredOffer && (
    submitted ||
    (order.status === 'sent_to_brand' && quoteTiers.some(tier=>tier.finalPriceCents!=null)) ||
    quoteTiers.some((t) => t.finalPriceCents != null) ||
    order.finalPriceCents != null));

  const side = <><SummaryCard order={order} stage={stage} /><ManufacturerCard order={order} /></>;
  const quoteTitle = canPrepareQuote ? cerigaTranslate('interface.text_a46713fdca737282') : cerigaTranslate('interface.text_823daabd3ff07973');
  const priceLabel = t(pricingLocked ? 'adminOrderDetail.finalPrice' : 'adminOrderDetail.yourPrice');

  return (
    <div className="ob op admin-order-detail">
      <OrderHeader {...header} steps={customSteps(order, stage)}>
        {isSupabaseConfigured && <SkipStage orderId={order.id} onMoved={() => { header.onRetry(); for (const event of ['ceriga-orders-updated', 'ceriga-qc-updated']) window.dispatchEvent(new CustomEvent(event)); }} />}
        {canReview && !submitted && shippingReady && tab !== 'quote' ? <button type="button" className="ob-button ob-dark" onClick={submitToBrand} disabled={savingPricing}><Send aria-hidden />{cerigaTranslate('interface.text_7dad3d5a8fabf751')}</button> : null}
      </OrderHeader>
      <nav className="ob-tabs-row op-tabs" aria-label={o('tabs')}><div className="ob-tabs">{ADMIN_TABS.map((item) => <Link key={item} to={'?tab=' + item} replace={Boolean(asked)} preventScrollReset aria-current={item === tab ? 'page' : undefined}>{o('tab_' + item)}{Boolean(count[item]) && <b>{count[item]}</b>}</Link>)}</div></nav>
      {submitted && <p className="od-sent" role="status"><CheckCircle2 aria-hidden /><span><strong>{cerigaTranslate('interface.text_2fca47afd0bffdff')}</strong> {quoteTiers.length} {cerigaTranslate('interface.text_23da944803b4991c')} {order.userEmail}</span></p>}

      {tab === 'overview' && <div className="op-columns op-overview"><div>
        <InternalOrderTask order={order} stage={stage} shippingReady={shippingReady} onOpen={header.onOpen} />
        <OrderGarment order={order} files={files} />
        {isSupabaseConfigured && order.kind !== 'techpack' && <FactorySampleReview orderId={order.id} canAnswer={false} />}
        {order.routingVersion === 2 && <div className="od-legacy od-plain"><OrderRoutingHistory orderId={order.id} /></div>}
      </div><aside>
        <SummaryCard order={order} stage={stage} />
        <CustomerCard order={order} />
        <ManufacturerCard order={order} />
        <DeliveryCard order={order} />
        {isSupabaseConfigured && order.kind !== 'techpack' && <OrderPaymentsCard key={[order.id, order.status, order.paymentVerifiedAt, order.selectedOptionId].join()} orderId={order.id} />}
        {isSupabaseConfigured && order.kind !== 'techpack' && order.manufacturerId && <FactoryPaymentsCard key={'factory' + [order.id, order.manufacturerId, order.selectedOptionId].join()} orderId={order.id} admin />}
        <OrderRecordCard order={order} marginPercent={marginPercent} />
      </aside></div>}

      {/* Stays mounted: typed prices survive a look at another tab, and the header needs to know when shipping is approved. */}
      <div className="op-columns" hidden={tab !== 'quote'}><div>
        {quoteTiers.length > 0 ? <Card title={quoteTitle} text={<>{cerigaTranslate('interface.text_1f5c14216fb866c8')} {marginPercent}% {resolved.planName} {cerigaTranslate('interface.text_34e39f662ff56641')}</>}
          side={!pricingLocked && <button type="button" className="ob-link" onClick={useAllCalculated}>{cerigaTranslate('interface.text_3e4323a63fc4a9df')}</button>}>
          {canPrepareQuote && <p className="ob-muted">{cerigaTranslate('interface.text_9e1847bd1d397ccb')}</p>}
          <table className="op-table od-prices"><thead><tr><th scope="col">{o('option')}</th><th scope="col">{cerigaTranslate('interface.text_0de5a45c89895e77')}</th><th scope="col">{cerigaTranslate('interface.text_f1c6550050537f04')}</th><th scope="col">{priceLabel}</th></tr></thead>
            <tbody>{quoteTiers.map((tier) => {
              const cents = amountToCents(finalPrice(tier)), changed = tier.calculatedPriceCents != null && cents != null && cents > 0 && cents !== tier.calculatedPriceCents;
              return <tr key={tier.id}>
                <th scope="row">{cerigaTranslateLabel(tier.label)}<small>{joined(b(tier.kind === 'sample' ? 'stage_sample' : 'stage_bulk'), tier.totalUnits > 0 && t('adminOrders.units', { count: tier.totalUnits }))}</small></th>
                <td data-label={cerigaTranslate('interface.text_0de5a45c89895e77')}>{displayMoney(tier.manufacturerQuoteCents, tier.currency)}{(!tier.currency || originalMoney(tier.manufacturerQuoteCents, tier.currency) !== displayMoney(tier.manufacturerQuoteCents, tier.currency)) && <small>{cerigaTranslate('interface.text_71cd5f2db91a7385')} {tier.currency ? originalMoney(tier.manufacturerQuoteCents, tier.currency) : cerigaTranslate('interface.text_7e1bb820a1eb1b10')}</small>}</td>
                <td data-label={cerigaTranslate('interface.text_f1c6550050537f04')}>{tier.calculatedPriceCents != null ? displayMoney(tier.calculatedPriceCents, tier.currency) : '—'}</td>
                <td data-label={priceLabel}>{pricingLocked ? <>
                  {tier.finalPriceCents != null ? displayMoney(tier.finalPriceCents, tier.currency) : finalPrice(tier) ? `${finalPrice(tier)} ${tier.currency ?? ''}` : '—'}
                  <small>{tier.finalPriceCents != null ? cerigaTranslate('interface.text_6d3e027aaa96943f') : cerigaTranslate('interface.text_b6516040373a79b8')}</small>
                  {tier.payableCurrency && tier.payablePriceCents != null && <small>{cerigaTranslate('interface.text_d8e76aca7a91f729')} {originalMoney(tier.payablePriceCents, tier.payableCurrency)} {cerigaTranslate('interface.text_f832bb4f4783ada1')}</small>}
                </> : <>
                  <span className="od-money"><i aria-hidden>{tier.currency}</i><input id={`final-${tier.id}`} inputMode="decimal" placeholder="0.00" disabled={savingPricing} value={finalPrice(tier)}
                    aria-label={`${cerigaTranslate('interface.text_fcb8f31a271bca1d')} (${tier.currency ?? cerigaTranslate('interface.text_42e19750d12233c0')}), ${cerigaTranslateLabel(tier.label)}`}
                    onChange={(event) => setFinalByTier((previous) => ({ ...previous, [tier.id]: event.target.value }))} /></span>
                  {changed && <small className="ob-text-risk">{cerigaTranslate('interface.text_a2889aff5f141b3d')}</small>}
                </>}</td></tr>;
            })}</tbody></table>
        </Card> : <Card title={quoteTitle} text={awaitingQuote ? cerigaTranslate('interface.text_290d42a4f3d0fe0a', { value0: order.manufacturerName }) : cerigaTranslate('interface.text_3cb401c0f3c81e8e')}
          side={!order.manufacturerName && <Link className="ob-button ob-dark" to={assignHref(order.id)}>{t('adminOrders.assign')}</Link>} />}

        {!pricingLocked && quoteTiers.length > 0 && <Card title={t('adminOrderDetail.charges')} text={t('adminOrderDetail.chargesText')}>
          <table className="op-table od-charges"><thead><tr><th scope="col">{o('option')}</th>{Object.values(CHARGES).map((label) => <th key={label} scope="col">{cerigaTranslateLabel(label)}</th>)}</tr></thead>
            <tbody>{quoteTiers.map((tier) => <tr key={tier.id}><th scope="row">{cerigaTranslateLabel(tier.label)}<small>{tier.currency}</small></th>{Object.entries(CHARGES).map(([key, label]) => <td key={key} data-label={cerigaTranslateLabel(label)}>
              <input type="number" min="0" step="0.01" placeholder="0.00" disabled={savingPricing} aria-label={`${cerigaTranslateLabel(label)} (${tier.currency ?? ''}), ${cerigaTranslateLabel(tier.label)}`} value={charges[tier.id]?.[key] || ''}
                onChange={(event) => setCharges((previous) => ({ ...previous, [tier.id]: { ...previous[tier.id], [key]: event.target.value } }))} /></td>)}</tr>)}</tbody></table>
        </Card>}

        <div className="od-legacy od-freight">
          {canPrepareQuote ? <FreightReview orderId={order.id} onReady={setShippingReady} /> : <details className="op-card od-fold"><summary>{cerigaTranslate('interface.text_d8fd290490b326d9')}</summary><FreightReview orderId={order.id} /></details>}
          {!pricingLocked && <FreightTotalPreview orderId={order.id} prices={() => parseTierFinals()?.map((r) => ({ id: r.id, cents: r.cents, ...r.charges })) || null} />}
        </div>

        {!pricingLocked && quoteTiers.length > 0 && <>
          {order.factoryQuoteStatus === 'quoted' && <div className="od-legacy od-reject"><RejectQuotation orderId={order.id} onRejected={(action) => { toast.success(cerigaTranslateLabel(action === 'revise' ? 'Revised quotation requested from manufacturer' : 'Quotation rejected — choose another manufacturer')); header.onRetry(); if (action === 'reassign') navigate(assignHref(order.id)); }} /></div>}
          <div className="op-bar"><span>{shippingReady ? cerigaTranslate('interface.text_85724c38ef350cf1') : t('workflow.missingShipping')}</span>
            {canReview && <Link className="ob-button" to={QUOTES_TO_REVIEW}>{cerigaTranslate('interface.text_f6f3fa20b88d121a')}</Link>}
            <button type="button" className="ob-button ob-dark" disabled={savingPricing || !shippingReady} onClick={submitToBrand}><Send aria-hidden />{savingPricing ? cerigaTranslate('authentication.sending') : expiredOffer ? cerigaTranslate('interface.text_e350dac7311bbc08') : canReview ? cerigaTranslate('interface.text_250a02e057466a3b') : cerigaTranslate('interface.text_7af81e30fee5aee2')}</button></div>
        </>}
      </div><aside>
        <SummaryCard order={order} stage={stage} />
        <ManufacturerCard order={order} prices />
        {isSupabaseConfigured && <div className="od-legacy od-terms"><ManufacturerQuotationTerms orderId={order.id} /></div>}
      </aside></div>

      {tab === 'production' && <div className="op-columns"><div>
        {!fulfilment ? <Card title={o('productionClosed')} text={t('adminOrderDetail.productionClosedText')} />
          : isSupabaseConfigured ? <>{stage.group === 'approval' && <InternalOrderTask order={order} stage={stage} shippingReady={shippingReady} onOpen={header.onOpen} />}<ProductionUpdates orderId={order.id} /></>
            : <div className="od-legacy"><ProductionPulseCard order={order} onOpsChange={header.onRetry} /></div>}
      </div><aside>{side}</aside></div>}

      {tab === 'qc' && <div className="op-columns"><div>
        {!fulfilment ? <Card title={o('qcClosed')} text={t('adminOrderDetail.qcClosedText')} />
          : <div className="op-card od-legacy">{isSupabaseConfigured ? <OrderQualityControl orderId={order.id} view="quality" /> : <ProductionQcGallery orderId={order.id} emptyHint="No factory QC photos published for this order yet." />}</div>}
      </div><aside>{side}</aside></div>}

      {tab === 'shipping' && <div className="op-columns"><div>
        {!fulfilment || !isSupabaseConfigured ? <Card title={o('shippingClosed')} text={t('adminOrderDetail.shippingClosedText')} /> : <div className="op-card od-legacy"><OrderQualityControl orderId={order.id} view="delivery" /></div>}
      </div><aside>
        {fulfilment && <Card title={t('adminOrders.tracking')}><form className="od-tracking" onSubmit={async (e) => {
          e.preventDefault();
          if (trackingLock.current) return; trackingLock.current = true; setSavingTracking(true);
          try { if (!onOpsChange) throw new Error('Order updates are unavailable'); await onOpsChange({ tracking: tracking.trim() || null }); toast.success(cerigaTranslate('interface.text_fbbee35a17c54c96')); }
          catch (err) { toast.error(cerigaTranslateLabel(err instanceof Error ? err.message : 'Tracking could not be saved')); }
          finally { trackingLock.current = false; setSavingTracking(false); }
        }}>
          <Input value={tracking} onChange={(e) => setTracking(e.target.value)} aria-label={cerigaTranslate('interface.text_655d949d53580045')} placeholder={cerigaTranslate('interface.text_655d949d53580045')} />
          <button type="submit" className="ob-button" disabled={savingTracking}><Truck aria-hidden />{savingTracking ? cerigaTranslate('common.saving') : cerigaTranslate('interface.text_84991bae1c6db15b')}</button>
        </form></Card>}
        <SummaryCard order={order} stage={stage} />
        <DeliveryCard order={order} />
      </aside></div>}

      {tab === 'messages' && isSupabaseConfigured && <div className="op-columns"><div>
        <div className="od-legacy od-messages"><OrderCommunication orderId={order.id} scope="admin" /></div>
        <div className="od-legacy"><InternalWorkPanel orderId={order.id} kind="amendment" /></div>
      </div><aside><CustomerCard order={order} /><ManufacturerCard order={order} /></aside></div>}

      {tab === 'files' && <OrderFilesTab order={order} files={files} techPack={<TechPackBlock order={order} />} />}
    </div>
  );
}
