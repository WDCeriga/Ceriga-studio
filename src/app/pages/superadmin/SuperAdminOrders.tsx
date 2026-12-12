import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { activeLocale, i18n } from '../../i18n/i18n';
import { AdminCreateOrder } from '../../components/superadmin/AdminRecordControls';
import './superadmin-orders.css';
import {convertMinor} from '../../lib/currency';
import { displayMoney,useCurrency } from '../../lib/accountCurrency';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowRight, ArrowUpRight, Check, ChevronLeft, ChevronRight, Copy, MoreHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import {
  ORDER_STAGE_GROUPS,
  STATUS_LABELS,
  SUPERADMIN_REVIEW_STATUSES,
  formatMoney,
  getOrderQuoteTiers,
  type OrderKind,
  type OrderStageFilter,
  type OrderStatus,
  type SuperAdminOrder,
} from '../../data/superadminMock';
import { useSuperadminData } from '../../hooks/useSuperadminData';
import { DeleteRecordButton } from '../../components/DeleteRecordButton';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '../../components/ui/sheet';
import { cn } from '../../components/ui/utils';

const TECHPACK_STEPS: { status: OrderStatus; label: string }[] = [
  { status: 'submitted', label: 'Payment' },
  { status: 'paid', label: 'Processing' },
  { status: 'completed', label: 'Ready' },
];

const CUSTOM_STEPS: { status: OrderStatus; label: string }[] = [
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

async function copyText(text: string, label: string) { try { await navigator.clipboard.writeText(text); toast.success(cerigaTranslateLabel(i18n.t('adminOrders.copied'))); } catch { toast.error(cerigaTranslateLabel(i18n.t('adminOrders.copyFailed'))); } }

const KIND_LABEL: Record<OrderKind, string> = {
  techpack: 'Tech pack',
  custom_clothing: 'Custom clothing',
};

type KindFilter = 'all' | OrderKind;
type SortField = 'order' | 'customer' | 'status' | 'date' | 'price';
type SortDir = 'asc' | 'desc';

const STAGE_LABELS: Record<OrderStageFilter, string> = {
  all: 'All stages',
  review: 'Awaiting your review',
  at_manufacturer: 'At manufacturer',
  with_brand: 'With brand',
  fulfilment: 'In fulfilment',
};

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(activeLocale(), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function displayPrice(order: SuperAdminOrder) {
  if (order.finalPriceCents != null) return displayMoney(order.finalPriceCents,order.currency);
  if (order.calculatedPriceCents != null) return displayMoney(order.calculatedPriceCents,order.manufacturerCurrency);
  return '—';
}

function orderStatusLabel(order: SuperAdminOrder) {
  if (order.kind === 'techpack') {
    if (order.status === 'completed') return 'Download ready';
    if (order.status === 'paid') return 'Processing';
    if (order.status === 'submitted') return 'Awaiting payment';
  }
  return STATUS_LABELS[order.status];
}

/** Tabs from the Figma "Orders" frame; each maps to an existing stage filter. */
const STAGE_TABS: { stage: OrderStageFilter; key: string }[] = [
  { stage: 'all', key: 'adminOrders.allOrders' },
  { stage: 'review', key: 'adminOrders.awaitingReview' },
  { stage: 'at_manufacturer', key: 'adminOrders.atFactory' },
  { stage: 'with_brand', key: 'adminOrders.withBrand' },
  { stage: 'fulfilment', key: 'adminOrders.fulfilment' },
];

const SORT_OPTIONS: { value: string; field: SortField; dir: SortDir; key: string }[] = [
  { value: 'date:desc', field: 'date', dir: 'desc', key: 'adminOrders.sortNewest' },
  { value: 'date:asc', field: 'date', dir: 'asc', key: 'adminOrders.sortOldest' },
  { value: 'price:desc', field: 'price', dir: 'desc', key: 'adminOrders.sortValueHigh' },
  { value: 'price:asc', field: 'price', dir: 'asc', key: 'adminOrders.sortValueLow' },
  { value: 'customer:asc', field: 'customer', dir: 'asc', key: 'adminOrders.sortCustomer' },
];

/** The small line under the stage pill: quote deadline, production authorised or calculated price. */
function stageNote(order: SuperAdminOrder): { text: string; alert?: boolean } | null {
  if (order.status === 'assigned' && order.dueQuoteBy) {
    const due = new Date(order.dueQuoteBy.length === 10 ? order.dueQuoteBy + 'T23:59:59' : order.dueQuoteBy);
    if (!Number.isNaN(due.getTime())) {
      const date = due.toLocaleDateString(activeLocale(), { day: 'numeric', month: 'short' });
      return due.getTime() < Date.now()
        ? { text: cerigaTranslate('adminOrders.quoteOverdue', { date }), alert: true }
        : { text: cerigaTranslate('adminOrders.quoteDue', { date }) };
    }
  }
  if (order.status === 'paid' || order.status === 'in_production') return { text: cerigaTranslate('adminOrders.productionAuthorised') };
  if (order.status === 'pending_review' && order.calculatedPriceCents != null) return { text: cerigaTranslate('adminOrders.calculated') };
  return null;
}

/** Desktop and mobile actions lead to the same contextual workflow. */
function nextOrderAction(order: SuperAdminOrder) {
  const needsReview = order.status === 'pending_review';
  const needsAssignment = order.kind === 'custom_clothing' && (order.status === 'submitted' || ['rejected','declined','expired'].includes(order.factoryQuoteStatus ?? ''));
  const workActive = ['paid','in_production','shipped'].includes(order.status);
  return {
    href: needsAssignment ? '/superadmin/assignment?order=' + order.id : '/superadmin/orders/' + order.id + (needsReview ? '#quotation-review' : workActive ? '#current-work' : ''),
    label: needsAssignment ? cerigaTranslate('adminOrders.assign') : needsReview ? cerigaTranslate('adminOrders.reviewQuote') : workActive ? cerigaTranslateLabel(order.status === 'shipped' ? 'View delivery' : 'Open production') : cerigaTranslate('adminOrders.open'),
  };
}

/** Dashboard "+ Create order" links here with ?create=1 so the dialog opens straight away. */
function createRequested() {
  return typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('create') === '1';
}

export function SuperAdminOrders() {
  

  const { t, label: translateLabel } = useCerigaTranslation();
  const currencyState=useCurrency();
  const navigate = useNavigate();
  // Read ?create=1 once, then drop it from the address so a refresh or Back does not reopen the dialog.
  const createOnLoad = useMemo(createRequested, []);
  useEffect(() => {
    if (!createOnLoad) return;
    const params = new URLSearchParams(window.location.search); params.delete('create');
    const query = params.toString();
    navigate({ pathname: window.location.pathname, search: query ? '?' + query : '' }, { replace: true });
  }, [createOnLoad, navigate]);

  const [search, setSearch] = useState(() => typeof window === 'undefined' ? '' : (new URLSearchParams(window.location.search).get('q') ?? '').slice(0, 120)); // User pages link here with ?q=<email>
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [stageFilter, setStageFilter] = useState<OrderStageFilter>('all');
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const {orders:MOCK_SUPER_ORDERS,users,loading,error,deleteOrder,refresh,orderPage,usersError}=useSuperadminData({orderPage:{search,kind:kindFilter,stage:stageFilter,sort:sortField,direction:sortDir,currency:currencyState.currency,offset:(page-1)*pageSize,statusLabels:Object.fromEntries(Object.entries(STATUS_LABELS).map(([status,text])=>[status,translateLabel(text)]))}});

  const activeOrder = useMemo(
    () => MOCK_SUPER_ORDERS.find((o) => o.id === activeOrderId) ?? null,
    [activeOrderId, MOCK_SUPER_ORDERS],
  );


  const filteredOrders = useMemo(() => {
    if(orderPage)return MOCK_SUPER_ORDERS;
    const q = search.trim().toLowerCase();
    return MOCK_SUPER_ORDERS.filter((o) => {
      if (kindFilter !== 'all' && o.kind !== kindFilter) return false;
      if (stageFilter !== 'all' && !ORDER_STAGE_GROUPS[stageFilter].includes(o.status))
        return false;
      if (!q) return true;
      return (
        o.id.toLowerCase().includes(q) ||
        o.productName.toLowerCase().includes(q) ||
        o.userName.toLowerCase().includes(q) ||
        o.userEmail.toLowerCase().includes(q) ||
        (o.manufacturerName?.toLowerCase().includes(q) ?? false) ||
        o.deliveryCity.toLowerCase().includes(q) ||
        translateLabel(STATUS_LABELS[o.status]).toLowerCase().includes(q)
      );
    });
  }, [MOCK_SUPER_ORDERS, orderPage, search, kindFilter, stageFilter, i18n.resolvedLanguage]);

  const sortedOrders = useMemo(() => {
    if(orderPage)return filteredOrders;
    const list = [...filteredOrders];
    list.sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'order':
          cmp = a.id.localeCompare(b.id) || a.productName.localeCompare(b.productName);
          break;
        case 'customer':
          cmp = a.userName.localeCompare(b.userName) || a.id.localeCompare(b.id);
          break;
        case 'status':
          cmp =
            STATUS_LABELS[a.status].localeCompare(STATUS_LABELS[b.status]) ||
            a.createdAt.localeCompare(b.createdAt);
          break;
        case 'date':
          cmp = a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
          break;
        case 'price': {
 const price=(o:SuperAdminOrder)=>{try{const amount=o.finalPriceCents??o.calculatedPriceCents,source=o.finalPriceCents!=null?o.currency:o.manufacturerCurrency;return amount==null||!source?null:convertMinor(amount,source,currencyState.currency,currencyState.rates);}catch{return null;}};
 const av=price(a),bv=price(b);if(av===null||bv===null)return av===bv?a.id.localeCompare(b.id):av===null?1:-1;cmp=av-bv||a.id.localeCompare(b.id);break;
 }
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [filteredOrders, orderPage, sortField, sortDir, currencyState.currency, currencyState.rates]);

  const filteredTotal=orderPage?.total??sortedOrders.length;
  const pageCount=Math.max(1,Math.ceil(filteredTotal/pageSize));
  const currentPage=Math.min(page,pageCount);
  const visibleOrders=orderPage?sortedOrders:sortedOrders.slice((currentPage-1)*pageSize,currentPage*pageSize);
  const toggleSort = (field: SortField) => {
    setPage(1);
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
      return;
    }
    setSortField(field);
    setSortDir(field === 'date' || field === 'price' ? 'desc' : 'asc');
  };

  const hasFilters = kindFilter !== 'all' || stageFilter !== 'all' || search.trim().length > 0;
  const statusMessage = cerigaTranslateLabel(translateLabel(loading ? cerigaTranslate('adminOrders.loading') : error ? cerigaTranslate('adminOrders.error') : hasFilters ? cerigaTranslate('adminOrders.noMatch') : cerigaTranslate('adminOrders.empty')));
  const pickStage = (stage: OrderStageFilter) => { setStageFilter(stage); setPage(1); };
  const sortValue = SORT_OPTIONS.some((option) => option.value === sortField + ':' + sortDir) ? sortField + ':' + sortDir : 'date:desc';

  return (
    <div className="sa-page admin-orders">
      <p className="sa-crumb">
        {cerigaTranslate('adminShell.operations')}<span aria-hidden="true"> / </span>{cerigaTranslate('adminShell.orders')}
      </p>
      <header className="sa-page-head">
        <h1>{t('nav.orders')}</h1>
        <div className="sa-page-actions">
          <AdminCreateOrder users={users ?? []} loadError={usersError} defaultOpen={createOnLoad} />
        </div>
      </header>

      {error ? (
        <div role="alert" className="sa-alert">
          <span>{t('adminOrders.error')} {cerigaTranslateLabel(error)}</span>
          <button type="button" className="sa-link-button" disabled={loading} onClick={()=>void refresh()}>{cerigaTranslate("interface.text_942087cc2d41e013")}</button>
        </div>
      ) : null}

      <div className="sa-tabs" role="tablist" aria-label={t('adminOrders.stage')}>
        {STAGE_TABS.map((tab) => (
          <button key={tab.stage} type="button" role="tab" className="sa-tab" aria-selected={stageFilter === tab.stage} onClick={() => pickStage(tab.stage)}>
            {t(tab.key)}
          </button>
        ))}
      </div>

      <div className="sa-toolbar orders-toolbar">
        <input
          type="search"
          name="platform-order-filter"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          data-1p-ignore
          data-lpignore="true"
          className="sa-input sa-input-outline orders-search"
          value={search}
          aria-label={t('common.searchOrders')}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          placeholder={t('adminOrders.search')}
        />
        <div className="sa-toolbar-end">
          <select className="sa-input sa-input-outline sa-select" aria-label={t('adminOrders.type')} value={kindFilter} onChange={e=>{setKindFilter(e.target.value as KindFilter);setPage(1);}}><option value="all">{t('adminOrders.allTypes')}</option><option value="techpack">{t('adminOrders.techpack')}</option><option value="custom_clothing">{t('adminOrders.clothing')}</option></select>
          <select className="sa-input sa-input-outline sa-select" aria-label={cerigaTranslate('adminDashboard.sortLabel')} value={sortValue} onChange={e=>{const option=SORT_OPTIONS.find(o=>o.value===e.target.value);if(!option)return;setSortField(option.field);setSortDir(option.dir);setPage(1);}}>{SORT_OPTIONS.map(option=><option key={option.value} value={option.value}>{t(option.key)}</option>)}</select>
        </div>
      </div>

      {hasFilters ? (
        <p className="orders-filter-summary">
          <span>{t('adminOrders.showing', {count:filteredTotal,total:orderPage?.totalAll??MOCK_SUPER_ORDERS.length})}</span>
          <button type="button" className="sa-link-button" onClick={() => { setPage(1); setSearch(''); setKindFilter('all'); setStageFilter('all'); }}>
            {t('orders.clear')}
          </button>
        </p>
      ) : null}

      <section className="orders-card">
        <div className="sa-table-wrap orders-table">
          <table className="orders-grid">
            <thead>
              <tr>
                <th scope="col">{t('adminOrders.order')}</th>
                <th scope="col">{t('adminOrders.customer')}</th>
                <th scope="col">{t('adminOrders.colStage')}</th>
                <th scope="col">{t('adminOrders.factory')}</th>
                <th scope="col">{t('adminOrders.quotedValue')}</th>
                <th scope="col">{t('adminOrders.nextAction')}</th>
              </tr>
            </thead>
            <tbody>
              {sortedOrders.length === 0 ? (
                <tr className="orders-empty-row">
                  <td colSpan={6}><p role="status">{statusMessage}</p></td>
                </tr>
              ) : (
                visibleOrders.map((o) => (
                  <OrderTableRow
                    key={o.id}
                    order={o}
                    active={activeOrderId === o.id}
                    onOpen={() => setActiveOrderId(o.id)}
                    onDelete={async () => {
                      await deleteOrder(o.id);
                      if (activeOrderId === o.id) setActiveOrderId(null);
                    }}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="orders-mobile-list">
          {visibleOrders.map(o=>{
            const note=stageNote(o);
            return (
              <article key={o.id}>
                <button type="button" className="orders-mobile-preview" onClick={()=>setActiveOrderId(o.id)}>
                  <strong>{o.productName}</strong>
                  <span>#{o.id.slice(0,8)} · {cerigaTranslateLabel(translateLabel(KIND_LABEL[o.kind]))} · {formatDate(o.createdAt)}</span>
                  <span>{o.userName} · {o.kind === 'techpack' ? t('adminOrders.digital') : o.manufacturerName ?? t('adminOrders.unassigned')}</span>
                  <span className="orders-mobile-status"><span className="sa-pill">{cerigaTranslateLabel(translateLabel(orderStatusLabel(o)))}</span><b>{displayQuoted(o)}</b></span>
                  {note ? <span className={note.alert ? 'orders-note-line orders-note-alert' : 'orders-note-line'}>{note.text}</span> : null}
                </button>
                <Link className="sa-btn sa-btn-outline" to={nextOrderAction(o).href}>{nextOrderAction(o).label}<ArrowUpRight aria-hidden /></Link>
              </article>
            );
          })}
          {!visibleOrders.length&&<p role="status" className="orders-mobile-empty">{cerigaTranslateLabel(translateLabel(loading?cerigaTranslate("adminOrders.loading"):error?cerigaTranslate("adminOrders.error"):hasFilters?cerigaTranslate("adminOrders.noMatch"):cerigaTranslate("adminOrders.none")))}</p>}
        </div>

        <nav className="orders-pagination" aria-label={t('adminOrders.pages')}>
          <span>{t('adminOrders.range', {start:filteredTotal?(currentPage-1)*pageSize+1:0, end:Math.min(currentPage*pageSize,filteredTotal), count:filteredTotal})}</span>
          <div>
            <span>{t('adminOrders.page', {page:currentPage,count:pageCount})}</span>
            <button type="button" className="orders-page-button" aria-label={t('common.previous')} disabled={loading||currentPage<=1} onClick={()=>setPage(currentPage-1)}><ChevronLeft aria-hidden /></button>
            <button type="button" className="orders-page-button" aria-label={t('common.next')} disabled={loading||currentPage>=pageCount} onClick={()=>setPage(currentPage+1)}><ChevronRight aria-hidden /></button>
          </div>
        </nav>
      </section>
      <p className="sa-footnote orders-note">{t('adminOrders.note')}</p>

      <Sheet open={activeOrderId != null} onOpenChange={(open) => !open && setActiveOrderId(null)}>
        <SheetContent side="right" className="sa-portal admin-order-preview flex w-full flex-col gap-0 p-0 sm:max-w-[440px]">
          {activeOrder ? (
            <OrderPreview
              order={activeOrder}
              onClose={() => setActiveOrderId(null)}
              onOpenFull={() => {
                setActiveOrderId(null);
                navigate(`/superadmin/orders/${activeOrder.id}`);
              }}
            />
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}

/** Quoted value column: the brand price when set, otherwise the calculated price, otherwise "Not quoted". */
function displayQuoted(order: SuperAdminOrder) {
  const value = displayPrice(order);
  return value === '—' ? cerigaTranslate('adminOrders.notQuoted') : value;
}

function OrderTableRow({
  order,
  active,
  onOpen,
  onDelete,
}: {
  order: SuperAdminOrder;
  active: boolean;
  onOpen: () => void;
  onDelete: () => Promise<void>;
}) {
  const { t, label: translateLabel } = useCerigaTranslation();
  useCurrency();
  const {href:taskHref,label:taskLabel} = nextOrderAction(order);
  const note = stageNote(order);
  const quoted = displayQuoted(order);

  return (
    <tr
      role="button"
      tabIndex={0}
      aria-current={active ? 'true' : undefined}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onOpen();
        }
      }}
      className={cn('orders-row', active && 'orders-row-active')}
    >
      <td>
        <div className="orders-product-name" title={order.productName}>{order.productName}</div>
        <div className="orders-order-meta"><span title={order.id}>#{order.id.slice(0,8)}</span> · {cerigaTranslateLabel(translateLabel(KIND_LABEL[order.kind]))}</div>
        <time className="orders-order-meta" dateTime={order.createdAt}>{formatDate(order.createdAt)}</time>
      </td>
      <td><span className="orders-customer" title={order.userEmail}>{order.userName}</span></td>
      <td>
        <span className="sa-pill">{cerigaTranslateLabel(translateLabel(orderStatusLabel(order)))}</span>
        {note ? <span className={note.alert ? 'orders-note-line orders-note-alert' : 'orders-note-line'}>{note.text}</span> : null}
      </td>
      <td>
        {order.kind === 'techpack'
          ? t('adminOrders.digital')
          : order.manufacturerName ?? <span className="orders-muted">{t('adminOrders.unassigned')}</span>}
      </td>
      <td><span className={quoted === cerigaTranslate('adminOrders.notQuoted') ? 'orders-quoted orders-quoted-none' : 'orders-quoted'}>{quoted}</span></td>
      <td className="orders-action-cell" onClick={e=>e.stopPropagation()}>
        <Link className="sa-btn sa-btn-outline" to={taskHref}>{taskLabel}<ArrowUpRight aria-hidden /></Link>
        <details className="orders-secondary-actions">
          <summary aria-label={translateLabel('Actions')}><MoreHorizontal aria-hidden /></summary>
          <DeleteRecordButton label={t('adminOrders.order') + ' ' + order.id} description={cerigaTranslate("adminOrders.deleteDescription")} onDelete={onDelete} />
        </details>
      </td>
    </tr>
  );
}

function OrderPreview({
  order,
  onClose,
  onOpenFull,
}: {
  order: SuperAdminOrder;
  onClose: () => void;
  onOpenFull: () => void;
}) {
  const { t, label: translateLabel } = useCerigaTranslation();
  useCurrency();
  const needsReview = order.status === 'pending_review';
  const isTechPack = order.kind === 'techpack';
  const steps = isTechPack ? TECHPACK_STEPS : CUSTOM_STEPS;
  const currentRank = STATUS_RANK[order.status];
  const tiers = getOrderQuoteTiers(order);

  const stepState = (stepStatus: OrderStatus) => {
    if (order.status === stepStatus) return 'current' as const;
    if (currentRank > STATUS_RANK[stepStatus]) return 'done' as const;
    return 'upcoming' as const;
  };

  return (
    <>
      <SheetHeader className="op-head">
        <div className="op-id">
          <span title={order.id}>#{order.id.slice(0, 8)}</span>
          <button type="button" className="op-icon-button" onClick={() => copyText(order.id, 'order ID')} aria-label={t('adminOrders.copy')}>
            <Copy aria-hidden />
          </button>
        </div>
        <SheetTitle className="op-title">{order.productName}</SheetTitle>
        <SheetDescription asChild>
          <div className="op-tags">
            <span className="sa-pill">{cerigaTranslateLabel(translateLabel(orderStatusLabel(order)))}</span>
            <span className="op-kind">{cerigaTranslateLabel(translateLabel(KIND_LABEL[order.kind]))}</span>
          </div>
        </SheetDescription>
        <dl className="op-figures">
          <div>
            <dt>{cerigaTranslateLabel(translateLabel(isTechPack ? cerigaTranslate("adminOrders.exportPrice") : needsReview ? cerigaTranslate("adminOrders.calculatedPrice") : cerigaTranslate("adminOrders.brandPrice")))}</dt>
            <dd className="op-price">{displayPrice(order)}</dd>
          </div>
          <div>
            <dt>{t('adminOrders.created')}</dt>
            <dd>{formatDate(order.createdAt)}</dd>
          </div>
        </dl>
      </SheetHeader>

      <div className="op-body">
        <section>
          <h3 className="op-label">{t('adminOrders.progress')}</h3>
          <ol className="op-steps">
            {steps.map((step) => {
              const state = stepState(step.status);
              return (
                <li key={step.status} data-state={state} data-review={state === 'current' && needsReview ? 'true' : undefined}>
                  <span className="op-step-mark" aria-hidden>{state === 'done' ? <Check /> : null}</span>
                  <span className="op-step-label">{cerigaTranslateLabel(translateLabel(step.label))}</span>
                </li>
              );
            })}
          </ol>
        </section>

        {!isTechPack && needsReview && tiers.length > 0 ? (
          <section className="op-callout">
            <h3>{t('adminOrders.readyReview')}</h3>
            <dl className="op-rows">
              {tiers.map((tier) => (
                <div key={tier.id}>
                  <dt>{cerigaTranslateLabel(tier.label)}{tier.totalUnits > 0 ? ' · ' + t('adminOrders.units', {count:tier.totalUnits}) : ''}</dt>
                  <dd>{displayMoney(tier.manufacturerQuoteCents,tier.currency)}</dd>
                </div>
              ))}
              <div>
                <dt>{cerigaTranslate("interface.text_44312abb6f8c35e0")}</dt>
                <dd>{order.cerigaMarginPercent ?? 17.5}%</dd>
              </div>
            </dl>
          </section>
        ) : null}

        <section>
          <h3 className="op-label">{t('adminOrders.customer')}</h3>
          <p className="op-customer"><strong>{order.userName}</strong><span>{order.userEmail}</span></p>
        </section>

        <section>
          <h3 className="op-label">{t('adminOrders.details')}</h3>
          <dl className="op-rows">
            {isTechPack ? (
              <>
                <DetailRow label={t('adminOrders.garment')} value={order.garmentType ?? '—'} />
                <DetailRow label={t('adminOrders.export')} value={order.exportFormat === 'pdf_bundle' ? 'PDF + ZIP' : 'PDF'} />
                <DetailRow label={t('adminOrders.billing')} value={t('adminOrders.perExport')} />
              </>
            ) : (
              <>
                <DetailRow label={t('adminOrders.factory')} value={order.manufacturerName ?? t('adminOrders.unassigned')} />
                <DetailRow
                  label={t('adminOrders.factoryQuotes')}
                  value={tiers.length > 0 ? t('adminOrders.tiers', {count:tiers.length}) + ' · ' + tiers.map((tier) => tier.label).join(', ') : t('adminOrders.awaitQuote')}
                />
                {order.trackingNumber ? <DetailRow label={t('adminOrders.tracking')} value={order.trackingNumber} mono /> : null}
              </>
            )}
            <DetailRow label={t('nav.delivery')} value={`${order.deliveryCity}, ${order.deliveryCountry}`} />
          </dl>
        </section>

        {order.notes ? (
          <section>
            <h3 className="op-label">{t('adminOrders.notes')}</h3>
            <p className="op-notes">{order.notes}</p>
          </section>
        ) : null}
      </div>

      <div className="op-foot">
        <button type="button" className="sa-btn sa-btn-primary" onClick={onOpenFull}>
          {cerigaTranslateLabel(translateLabel(isTechPack ? cerigaTranslate("adminOrders.openFull") : needsReview ? cerigaTranslate("adminOrders.reviewSubmit") : cerigaTranslate("adminOrders.openFull")))}
          <ArrowRight aria-hidden />
        </button>
        <Link to={`/superadmin/users/${order.userId}`} onClick={onClose} className="sa-btn sa-btn-secondary">
          {t('adminOrders.viewProfile')}
        </Link>
      </div>
    </>
  );
}

function DetailRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  useCerigaTranslation();
  return (
    <div>
      <dt>{cerigaTranslateLabel(label)}</dt>
      <dd className={mono ? 'op-mono' : undefined}>{value}</dd>
    </div>
  );
}
