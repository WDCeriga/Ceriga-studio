import { MenuSelect } from '../components/MenuSelect';
import { useUrlText } from '../hooks/useUrlText';
import { useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { AlertCircle, ArrowDown, ArrowRight, ArrowUp, ArrowUpDown, ArrowUpRight, Check, CheckCircle2, ChevronLeft, Circle, ChevronRight, Clock, Download, LayoutGrid, List, MoreHorizontal, Package, Plus, Search, Tag, Wallet } from 'lucide-react';
import { useUserOrdersState, type UserOrder, type UserOrderKind } from '../data/userOrders';
import { useProjects } from '../hooks/useProjects';
import { OrderArt, StatusBadge, orderStatus } from '../components/studio/OrderArt';
import { euro, orderNextStep, units } from '../lib/appOverview';
import { builderPath } from '../lib/projectFlow';
import '../../styles/orders.css';
import '../../styles/orders-page.css';
import { useCerigaTranslation, type TranslationKey } from '../i18n/i18n';

type Status = 'you' | 'live' | 'done';
const STATUS: { key: Status; labelKey: TranslationKey }[] = [
  { key: 'you', labelKey: 'ordersPage.statusNeedsYou' },
  { key: 'live', labelKey: 'ordersPage.statusLive' },
  { key: 'done', labelKey: 'ordersPage.statusDone' },
];
const RANGES = [
  { key: '30', labelKey: 'ordersPage.range30' as TranslationKey, days: 30 },
  { key: '90', labelKey: 'ordersPage.range90' as TranslationKey, days: 90 },
  { key: '365', labelKey: 'ordersPage.range365' as TranslationKey, days: 365 },
] as const;
const PAGE = 10;

/** Where an order stands, in the customer's terms. */
export function statusOf(order: UserOrder): Status {
  if (orderNextStep(order) && order.status !== 'ready') return 'you';
  if (order.status === 'completed' || order.status === 'ready') return 'done';
  return 'live';
}

const dateOf = (o: UserOrder) => { const t = Date.parse(o.orderDate); return Number.isFinite(t) ? t : 0; };
/** The order's price: its fixed total, or what was paid for the quote the customer chose. */
const totalOf = (o: UserOrder) => o.total ?? (o.paidAmountCents != null ? o.paidAmountCents / 100 : null);
const spentOn = (o: UserOrder) => (o.paidAmountCents != null ? o.paidAmountCents / 100 : ['paid', 'processing', 'shipping', 'completed', 'ready'].includes(o.status) ? o.total ?? 0 : 0);

const MADE: TranslationKey[] = ['ordersPage.stepQuote', 'ordersPage.stepPaid', 'ordersPage.stepMaking', 'ordersPage.stepShipped', 'ordersPage.stepDelivered'];
const PACK: TranslationKey[] = ['ordersPage.stepPaid', 'ordersPage.stepPreparing', 'ordersPage.stepReady'];
/** The tracker for an order: its steps, how many are done, and the one in progress. QC has no status of its own, so it is part of Making. */
function track(o: UserOrder): { steps: TranslationKey[]; done: number; now: number | null } {
  if (o.kind === 'tech-pack') {
    if (o.status === 'awaiting_payment') return { steps: PACK, done: 0, now: 0 };
    if (o.status === 'ready' || o.status === 'completed') return { steps: PACK, done: 3, now: null };
    return { steps: PACK, done: 1, now: 1 };
  }
  switch (o.status) {
    case 'awaiting_payment': return { steps: MADE, done: 1, now: 1 };
    case 'paid': case 'processing': return { steps: MADE, done: 2, now: 2 };
    case 'shipping': return { steps: MADE, done: 3, now: 3 };
    case 'completed': case 'ready': return { steps: MADE, done: 5, now: null };
    default: return { steps: MADE, done: 0, now: 0 };
  }
}

function Tracker({ order }: { order: UserOrder }) {
  const { t } = useCerigaTranslation();
  const tr = track(order);
  const { tone } = orderStatus(order);
  const at = tr.now ?? tr.steps.length - 1;
  return (
    <ol className="oc-track" data-tone={tone} aria-label={tr.now == null ? t('ordersPage.allStepsDone') : t('ordersPage.stepOf', { n: at + 1, total: tr.steps.length, step: t(tr.steps[at]) })}>
      {tr.steps.map((s, i) => <li key={s} data-s={i === tr.now ? 'now' : i < tr.done ? 'done' : undefined}><i aria-hidden="true" /><span>{t(s)}</span></li>)}
    </ol>
  );
}


const TINT: [RegExp, number][] = [[/hood/i, 1], [/sweat|crew|jumper/i, 3], [/tank|vest/i, 5], [/trouser|jogger|pant|short/i, 4], [/tee|t-?shirt|shirt/i, 2]];
/** The card's backdrop: a colour for the garment type, like the Home tiles. The ordered colour shows as a swatch instead. */
function stageTint(o: UserOrder) {
  const tile = o.kind === 'tech-pack' ? 4 : TINT.find(([re]) => re.test(o.garmentType))?.[1] ?? 3;
  return `var(--hue-tile-${tile})`;
}

function Select({ label, value, options, onChange }: { label: string; value: string | null; options: { key: string; label: string }[]; onChange: (v: string | null) => void }) {
  return <MenuSelect label={label} className="op-select" active={Boolean(value)} value={value ?? ''}
    options={[{ value: '', label }, ...options.map(o => ({ value: o.key, label: o.label }))]} onChange={v => onChange(v || null)} />;
}

function CardMenu({ order, projectHref }: { order: UserOrder; projectHref?: string }) {
  const { t } = useCerigaTranslation();
  const navigate = useNavigate();
  return (
    <Menu.Root>
      <Menu.Trigger className="op-more" aria-label={t('ordersPage.moreFor', { name: order.productName })}><MoreHorizontal size={16} /></Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className="op-menu" align="end" sideOffset={6}>
          <Menu.Item className="op-menu-item" onSelect={() => navigate(`/orders/${order.id}`)}>{t('ordersPage.viewOrder')}</Menu.Item>
          {projectHref && <Menu.Item className="op-menu-item" onSelect={() => navigate(projectHref)}>{t('ordersPage.openProject')}</Menu.Item>}
          <Menu.Item className="op-menu-item" onSelect={() => navigate('/orders/billing')}>{t('ordersPage.billingInvoices')}</Menu.Item>
          <Menu.Item className="op-menu-item" onSelect={() => navigate(`/support?order=${encodeURIComponent(order.id)}`)}>{t('ordersPage.askAboutOrder')}</Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

/** What the price line says: the total, or the cheapest quote, or that a price is on its way. */
function price(o: UserOrder, t: ReturnType<typeof useCerigaTranslation>['t']): { value: string; note: string } {
  const paid = o.paidAmountCents != null || ['paid', 'processing', 'shipping', 'completed', 'ready'].includes(o.status);
  if (o.status === 'priced' && o.priceOptions?.length) {
    const low = Math.min(...o.priceOptions.map((p) => p.priceCents)) / 100;
    return { value: t('ordersPage.priceFrom', { amount: euro(low) }), note: o.priceOptions.length === 1 ? t('ordersPage.priceChoiceOne', { count: 1 }) : t('ordersPage.priceChoiceOther', { count: o.priceOptions.length }) };
  }
  const total = totalOf(o);
  if (total == null) return { value: t('ordersPage.priceToCome'), note: t('ordersPage.priceEta') };
  return { value: euro(total), note: o.status === 'awaiting_payment' ? t('ordersPage.toPay') : paid ? t('ordersPage.paid') : t('ordersPage.estimate') };
}

function OrderCard({ order: o, project, projectHref }: { order: UserOrder; project?: Parameters<typeof OrderArt>[0]['project']; projectHref?: string }) {
  const { t } = useCerigaTranslation();
  const next = orderNextStep(o);
  const qty = o.kind === 'production' ? units(o) : null;
  const pay = o.status === 'awaiting_payment';
  const p = price(o, t);
  return (
    <article className="oc" data-you={statusOf(o) === 'you' || undefined}>
      <Link to={`/orders/${o.id}`} className="oc-stage" style={{ background: stageTint(o) }} aria-label={t('ordersPage.openOrder', { name: o.productName })}>
        <span className="oc-badge"><StatusBadge order={o} /></span>
        <OrderArt order={o} project={project} size="lg" />
      </Link>
      <div className="oc-body">
        <div className="oc-title">
          <Link to={`/orders/${o.id}`} className="oc-name">{o.productName}</Link>
          <CardMenu order={o} projectHref={projectHref} />
        </div>
        <p className="oc-meta">{o.specifications?.color && <span className="oc-sw" style={{ background: o.specifications.color }} title={o.specifications.colorName} />}{[o.kind === 'tech-pack' ? (o.exportFormat === 'pdf_bundle' ? t('ordersPage.techPackPdfBundle') : t('ordersPage.techPackPdf')) : o.garmentType, qty ? (qty === 1 ? t('ordersPage.unitOne', { count: qty.toLocaleString() }) : t('ordersPage.unitOther', { count: qty.toLocaleString() })) : null, o.orderDate].filter(Boolean).join(' · ')}</p>
        <Tracker order={o} />
        <div className="oc-foot">
          <span className="oc-price"><b>{p.value}</b><small>{p.note}</small></span>
          {next
            ? <Link to={next.href} className={`cx-btn cx-btn-sm ${pay ? 'cx-btn-red' : 'cx-btn-dark'}`}>{pay && o.total != null ? t('ordersPage.payAmount', { amount: euro(o.total) }) : next.action}</Link>
            : <Link to={`/orders/${o.id}`} className="cx-btn cx-btn-line cx-btn-sm">{o.status === 'shipping' && o.tracking ? t('ordersPage.trackParcel') : t('ordersPage.viewOrder')}</Link>}
        </div>
      </div>
    </article>
  );
}

const STEPS: TranslationKey[] = ['ordersPage.stepConfirmed', 'ordersPage.stepInProduction', 'ordersPage.stepQc', 'ordersPage.stepShipping'];
/** The production stepper for paid orders; a status pill for everything before payment, delivered or a tech pack. QC has no status of its own, so it counts as passed once the order ships. */
function StatusCell({ order: o }: { order: UserOrder }) {
  const { t } = useCerigaTranslation();
  const live = o.kind === 'production' && ['paid', 'processing', 'shipping', 'completed', 'ready'].includes(o.status);
  if (!live) {
    const s = orderStatus(o);
    const waiting = o.status === 'submitted' && o.kind === 'production';
    const Icon = waiting ? Circle : s.tone === 'red' ? AlertCircle : s.tone === 'green' || s.tone === 'grey' ? CheckCircle2 : s.tone === 'amber' ? Tag : Clock;
    return <span className="ot-pill" data-tone={waiting ? 'amber' : s.tone}><Icon size={14} strokeWidth={2} aria-hidden="true" />{waiting ? t('ordersPage.awaitingQuote') : s.label}</span>;
  }
  const delivered = o.status === 'completed' || o.status === 'ready';
  const now = delivered ? 4 : o.status === 'shipping' ? 3 : 1;
  return (
    <ol className="ot-steps" aria-label={delivered ? t('ordersPage.deliveredAll') : t('ordersPage.stepOf4', { n: now + 1, step: t(STEPS[now]) })}>
      {STEPS.map((s, i) => (
        <li key={s} data-s={i < now ? 'done' : i === now ? 'now' : undefined}>
          <i aria-hidden="true">{i < now ? <Check size={10} strokeWidth={3.2} /> : i === now ? <b /> : null}</i><span>{t(s)}</span>
        </li>
      ))}
    </ol>
  );
}

const ORDER_REF = (o: UserOrder) => o.id.toUpperCase();
type SortKey = 'date' | 'name' | 'total';

function SortHead({ label, k, sort, dir, onSort, className }: { label: string; k: SortKey; sort: SortKey; dir: 'asc' | 'desc'; onSort: (k: SortKey) => void; className?: string }) {
  const on = sort === k;
  return (
    <span className={className} role="columnheader" aria-sort={on ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="ot-sort" data-on={on || undefined} onClick={() => onSort(k)}>{label}{on ? (dir === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />) : <ArrowUpDown size={12} />}</button>
    </span>
  );
}

function exportCsv(rows: UserOrder[]) {
  const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [['Order', 'Name', 'Type', 'Units', 'Status', 'Total (EUR)', 'Date'].join(',')]
    .concat(rows.map((o) => [ORDER_REF(o), o.productName, o.kind === 'tech-pack' ? 'Tech pack' : 'Production', o.kind === 'production' ? units(o) ?? '' : '', orderStatus(o).label, totalOf(o) ?? '', o.orderDate].map(cell).join(',')));
  const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `ceriga-orders-${new Date().toISOString().slice(0, 10)}.csv` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Orders: what needs you, what is being made, what is done, and what it all cost. */
export function Orders() {
  const { t } = useCerigaTranslation();
  const { orders, ready } = useUserOrdersState();
  const { projects } = useProjects({ designs: true });
  const [params, setParams] = useSearchParams();
  const set = (patch: Record<string, string | null>) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    for (const [k, v] of Object.entries(patch)) { if (v) next.set(k, v); else next.delete(k); }
    if (!('page' in patch)) next.delete('page');
    return next;
  }, { replace: true });

  const kind = (['production', 'tech-pack'] as UserOrderKind[]).find((k) => k === params.get('kind')) ?? null;
  const status = STATUS.find((s) => s.key === params.get('status'))?.key ?? null;
  const range = RANGES.find((r) => r.key === params.get('range')) ?? null;
  const brand = params.get('brand');
  const garment = params.get('type');
  const q = params.get('q') ?? '';
  const [qText, setQText] = useUrlText(q, (v) => set({ q: v || null }));
  const page = Math.max(1, Number(params.get('page')) || 1);
  const view = params.get('view') === 'grid' ? 'grid' : 'list';
  const sort = (['date', 'name', 'total'] as SortKey[]).find((k) => k === params.get('sort')) ?? 'date';
  const dir = params.get('dir') === 'asc' ? 'asc' : params.get('dir') === 'desc' ? 'desc' : sort === 'name' ? 'asc' : 'desc';
  const onSort = (k: SortKey) => set({ sort: k === 'date' ? null : k, dir: sort === k ? (dir === 'asc' ? 'desc' : 'asc') : null });

  // Brand comes from the Brand Kit stamp on the project an order was made from.
  const projectById = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const brandOf = (o: UserOrder) => (o.productId ? (projectById.get(o.productId)?.state as { brand?: { brandName?: string } } | undefined)?.brand?.brandName : undefined);
  const brands = [...new Set(orders.map(brandOf).filter((b): b is string => Boolean(b)))].sort();
  const garments = [...new Set(orders.filter((o) => o.kind === 'production').map((o) => o.garmentType).filter(Boolean))].sort();

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const since = range ? Date.now() - range.days * 864e5 : 0;
    const sign = dir === 'asc' ? 1 : -1;
    return orders
      .filter((o) => (!kind || o.kind === kind) && (!status || statusOf(o) === status) && (!garment || o.garmentType === garment) && (!brand || brandOf(o) === brand)
        && (!range || dateOf(o) >= since) && (!needle || `${o.productName} ${o.id} ${o.garmentType}`.toLowerCase().includes(needle)))
      .sort((a, b) => sign * (sort === 'name' ? a.productName.localeCompare(b.productName) : sort === 'total' ? (totalOf(a) ?? -1) - (totalOf(b) ?? -1) : dateOf(a) - dateOf(b)));
    // brandOf depends on projectById
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders, kind, status, garment, brand, range, q, projectById, sort, dir]);

  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const shown = list.slice((Math.min(page, pages) - 1) * PAGE, Math.min(page, pages) * PAGE);
  const filtered = Boolean(status || range || brand || garment || q);

  const stats = useMemo(() => ({
    live: orders.filter((o) => statusOf(o) === 'live').length,
    you: orders.filter((o) => statusOf(o) === 'you').length,
    done: orders.filter((o) => statusOf(o) === 'done').length,
    spent: orders.reduce((n, o) => n + spentOn(o), 0),
  }), [orders]);
  const counts = { all: orders.length, production: orders.filter((o) => o.kind === 'production').length, 'tech-pack': orders.filter((o) => o.kind === 'tech-pack').length };
  const projectHref = (o: UserOrder) => { const p = o.productId ? projectById.get(o.productId) : undefined; return p ? builderPath(p.product_id, p.flow_type, p.id) : undefined; };
  const clearAll = () => set({ status: null, type: null, brand: null, range: null, q: null, kind: null });

  const tiles: { key: Status | 'spend'; label: string; value: string; icon: React.ReactNode; tone: string }[] = [
    { key: 'live', label: t('ordersPage.statusLive'), value: ready ? String(stats.live) : '–', icon: <Package size={17} />, tone: 'green' },
    { key: 'you', label: t('ordersPage.statusNeedsYou'), value: ready ? String(stats.you) : '–', icon: <Clock size={17} />, tone: stats.you ? 'red' : 'amber' },
    { key: 'done', label: t('ordersPage.statusDone'), value: ready ? String(stats.done) : '–', icon: <Check size={17} />, tone: 'violet' },
    { key: 'spend', label: t('ordersPage.totalSpend'), value: ready ? euro(Math.round(stats.spent * 100) / 100) : '–', icon: <Wallet size={17} />, tone: 'blue' },
  ];

  return (
    <div className="cx-page op">
      <div className="op-wrap">
        <header className="op-head">
          <div>
            <h1 className="cx-title">{t('ordersPage.title')}</h1>
            <p className="cx-sub">{t('ordersPage.sub')}</p>
          </div>
          <button type="button" className="cx-btn cx-btn-line" onClick={() => exportCsv(list)} disabled={!list.length}><Download size={14} aria-hidden="true" /> {t('ordersPage.export')}</button>
          <Link to="/create" className="cx-btn cx-btn-dark"><Plus size={15} aria-hidden="true" /> {t('ordersPage.newOrder')}</Link>
        </header>

        <div className="op-stats">
          {tiles.map((tile) => {
            const on = tile.key !== 'spend' && status === tile.key;
            const body = <><span className="op-stat-ic" aria-hidden="true">{tile.icon}</span><span className="op-stat-txt"><small>{tile.label}</small><b>{tile.value}</b></span><ArrowUpRight className="op-stat-go" size={15} aria-hidden="true" /></>;
            return tile.key === 'spend'
              ? <Link key={tile.key} to="/orders/billing" className="op-stat" data-tone={tile.tone} aria-label={t('ordersPage.totalSpendAria', { value: tile.value })}>{body}</Link>
              : <button key={tile.key} type="button" className="op-stat" data-tone={tile.tone} aria-pressed={on} onClick={() => set({ status: on ? null : tile.key })}>{body}</button>;
          })}
        </div>

        <div className="op-kinds" role="tablist" aria-label={t('ordersPage.orderType')}>
          {([[null, t('ordersPage.allOrders'), counts.all], ['production', t('ordersPage.madeByCeriga'), counts.production], ['tech-pack', t('ordersPage.techPacks'), counts['tech-pack']]] as [UserOrderKind | null, string, number][]).map(([key, label, n]) => (
            <button key={label} type="button" role="tab" aria-selected={kind === key} onClick={() => set({ kind: key })}>{label}{ready && <span>{n}</span>}</button>
          ))}
        </div>

        <div className="op-bar">
          <Select label={t('ordersPage.anyStatus')} value={status} options={STATUS.map((s) => ({ key: s.key, label: t(s.labelKey) }))} onChange={(v) => set({ status: v })} />
          {garments.length > 1 && <Select label={t('ordersPage.anyGarment')} value={garment} options={garments.map((g) => ({ key: g, label: g }))} onChange={(v) => set({ type: v })} />}
          {brands.length > 0 && <Select label={t('ordersPage.anyBrand')} value={brand} options={brands.map((b) => ({ key: b, label: b }))} onChange={(v) => set({ brand: v })} />}
          <Select label={t('ordersPage.anyDate')} value={range?.key ?? null} options={RANGES.map((r) => ({ key: r.key, label: t(r.labelKey) }))} onChange={(v) => set({ range: v })} />
          {filtered && <button type="button" className="op-clear" onClick={clearAll}>{t('ordersPage.clear')}</button>}
          <span className="op-grow" />
          <label className="cx-search op-search"><Search size={14} aria-hidden="true" /><span className="sr-only">{t('ordersPage.searchOrders')}</span><input type="search" placeholder={t('ordersPage.searchOrders')} value={qText} onChange={(e) => setQText(e.target.value)} /></label>
          <div className="op-view" role="group" aria-label={t('ordersPage.view')}>
            <button type="button" aria-pressed={view === 'grid'} aria-label={t('ordersPage.cards')} onClick={() => set({ view: 'grid' })}><LayoutGrid size={15} /></button>
            <button type="button" aria-pressed={view === 'list'} aria-label={t('ordersPage.table')} onClick={() => set({ view: null })}><List size={15} /></button>
          </div>
        </div>

        {!ready ? (
          <div className="op-loading" aria-busy="true" aria-label={t('ordersPage.loadingOrders')}>{[0, 1, 2].map((i) => <span key={i} />)}</div>
        ) : list.length === 0 ? (
          <div className="op-empty">
            <strong>{orders.length ? (status === 'you' ? t('ordersPage.nothingNeedsYou') : t('ordersPage.noOrdersMatch')) : t('ordersPage.noOrdersYet')}</strong>
            <span>{orders.length ? (status === 'you' ? t('ordersPage.nothingNeedsYouSub') : t('ordersPage.noOrdersMatchSub')) : t('ordersPage.noOrdersYetSub')}</span>
            {orders.length ? <button type="button" className="cx-btn cx-btn-line cx-btn-sm" onClick={clearAll}>{t('ordersPage.showAllOrders')}</button> : <Link to="/create" className="cx-btn cx-btn-line cx-btn-sm">{t('ordersPage.startProject')}</Link>}
          </div>
        ) : view === 'grid' ? (
          <div className="op-grid">
            {shown.map((o) => <OrderCard key={o.id} order={o} project={o.productId ? projectById.get(o.productId) : undefined} projectHref={projectHref(o)} />)}
          </div>
        ) : (
          <div className="ot" role="table" aria-label={t('ordersPage.title')}>
            <div className="ot-row ot-headrow" role="row">
              <SortHead label={t('ordersPage.colOrder')} k="name" sort={sort} dir={dir} onSort={onSort} className="ot-c-order" />
              <span role="columnheader" className="ot-c-type">{t('ordersPage.colType')}</span>
              <span role="columnheader" className="ot-c-qty">{t('ordersPage.colQuantity')}</span>
              <span role="columnheader" className="ot-c-status">{t('ordersPage.colStatus')}</span>
              <SortHead label={t('ordersPage.colTotal')} k="total" sort={sort} dir={dir} onSort={onSort} className="ot-c-total" />
              <SortHead label={t('ordersPage.colDate')} k="date" sort={sort} dir={dir} onSort={onSort} className="ot-c-date" />
              <span role="columnheader" className="ot-c-act"><span className="sr-only">{t('ordersPage.colActions')}</span></span>
            </div>
            {shown.map((o) => {
              const next = orderNextStep(o);
              const qty = o.kind === 'production' ? units(o) : null;
              const pay = o.status === 'awaiting_payment';
              const project = o.productId ? projectById.get(o.productId) : undefined;
              return (
                <div key={o.id} className="ot-row" role="row" data-you={statusOf(o) === 'you' || undefined}>
                  <span role="cell" className="ot-c-order">
                    <Link to={`/orders/${o.id}`} className="ot-order">
                      <span className="ot-thumb" style={{ background: stageTint(o) }}><OrderArt order={o} project={project} /></span>
                      <span className="ot-name"><b>{o.productName}</b><small>{ORDER_REF(o)}</small></span>
                    </Link>
                  </span>
                  <span role="cell" className="ot-c-type"><span className="ot-type" data-kind={o.kind}>{o.kind === 'tech-pack' ? t('ordersPage.techPack') : t('ordersPage.production')}</span></span>
                  <span role="cell" className="ot-c-qty">{qty ? (qty === 1 ? t('ordersPage.unitOne', { count: qty.toLocaleString() }) : t('ordersPage.unitOther', { count: qty.toLocaleString() })) : <span className="ot-faint">—</span>}</span>
                  <span role="cell" className="ot-c-status"><StatusCell order={o} /></span>
                  <span role="cell" className="ot-c-total">{totalOf(o) != null ? euro(totalOf(o)!) : o.status === 'priced' && o.priceOptions?.length ? <span className="ot-faint">{t('ordersPage.priceChoiceOther', { count: o.priceOptions.length })}</span> : <span className="ot-faint">—</span>}</span>
                  <span role="cell" className="ot-c-date">{o.orderDate}</span>
                  <span role="cell" className="ot-c-act">
                    {next
                      ? <Link to={next.href} className={`cx-btn cx-btn-sm ${pay ? 'cx-btn-red' : 'cx-btn-dark'}`}>{pay && o.total != null ? t('ordersPage.payAmount', { amount: euro(o.total) }) : next.action}</Link>
                      : <Link to={`/orders/${o.id}`} className="cx-btn cx-btn-line cx-btn-sm">{o.status === 'shipping' && o.tracking ? t('ordersPage.track') : t('ordersPage.view')} <ArrowRight size={13} aria-hidden="true" /></Link>}
                    <CardMenu order={o} projectHref={projectHref(o)} />
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {list.length > 0 && (
          <nav className="op-pages" aria-label={t('ordersPage.pages')}>
            <span>{t('ordersPage.rangeOf', { from: (Math.min(page, pages) - 1) * PAGE + 1, to: Math.min(Math.min(page, pages) * PAGE, list.length), total: list.length, orders: list.length === 1 ? t('ordersPage.ordersWordOne') : t('ordersPage.ordersWordOther') })}</span>
            {pages > 1 && <>
              <button type="button" className="op-pg" aria-label={t('ordersPage.previousPage')} disabled={page <= 1} onClick={() => set({ page: String(page - 1) })}><ChevronLeft size={15} /></button>
              {Array.from({ length: pages }, (_, i) => i + 1).map((n) => <button key={n} type="button" className="op-pg" aria-current={n === Math.min(page, pages) ? 'page' : undefined} onClick={() => set({ page: n === 1 ? null : String(n) })}>{n}</button>)}
              <button type="button" className="op-pg" aria-label={t('ordersPage.nextPage')} disabled={page >= pages} onClick={() => set({ page: String(page + 1) })}><ChevronRight size={15} /></button>
            </>}
          </nav>
        )}
      </div>
    </div>
  );
}
