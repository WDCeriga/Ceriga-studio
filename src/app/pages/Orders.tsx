import { useMemo, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { Check, ChevronDown, ChevronLeft, ChevronRight, Factory, FileText, LayoutGrid, List, MoreHorizontal, Search, Clock, CircleCheck, Wallet } from 'lucide-react';
import { useUserOrders, type UserOrder, type UserOrderKind } from '../data/userOrders';
import { useProjects } from '../hooks/useProjects';
import { GarmentFlatIcon } from '../components/studio/GarmentFlatIcon';
import { euro, orderNextStep, units } from '../lib/appOverview';
import { builderPath } from '../lib/projectFlow';
import '../../styles/orders.css';
import '../../styles/orders-page.css';

type Status = 'you' | 'live' | 'done';
const STATUS: { key: Status; label: string }[] = [
  { key: 'you', label: 'Awaiting action' },
  { key: 'live', label: 'In production' },
  { key: 'done', label: 'Completed' },
];
const RANGES = [
  { key: '30', label: 'Last 30 days', days: 30 },
  { key: '90', label: 'Last 90 days', days: 90 },
  { key: '365', label: 'Last 12 months', days: 365 },
] as const;
const STEPS = ['Confirmed', 'In production', 'QC', 'Shipping'] as const;
const PAGE = 10;

/** Where an order stands, in the customer's terms. */
export function statusOf(order: UserOrder): Status {
  if (orderNextStep(order) && order.status !== 'ready') return 'you';
  if (order.status === 'completed' || order.status === 'ready') return 'done';
  return 'live';
}

/** Steps done, and the one in progress, for a production order. QC has no status of its own yet, so it is never marked done early. */
function progress(order: UserOrder): { done: number; current: number | null; note?: string } {
  switch (order.status) {
    case 'submitted': return { done: 0, current: null, note: 'In review' };
    case 'priced': return { done: 0, current: null, note: 'Quote ready' };
    case 'awaiting_payment': return { done: 0, current: null, note: 'Payment due' };
    case 'paid': return { done: 1, current: 1 };
    case 'processing': return { done: 1, current: 1 };
    case 'shipping': return { done: 3, current: 3 };
    case 'completed': case 'ready': return { done: 4, current: null };
    default: return { done: 0, current: null };
  }
}

const dateOf = (o: UserOrder) => { const t = Date.parse(o.orderDate); return Number.isFinite(t) ? t : 0; };
const spentOn = (o: UserOrder) => (o.paidAmountCents != null ? o.paidAmountCents / 100 : ['paid', 'processing', 'shipping', 'completed', 'ready'].includes(o.status) ? o.total ?? 0 : 0);

function Stepper({ order }: { order: UserOrder }) {
  if (order.kind === 'tech-pack') {
    return <span className="op-step-note" data-you={orderNextStep(order) && order.status !== 'ready' ? true : undefined}>{order.status === 'ready' || order.downloadReady ? 'Ready to download' : order.statusLabel}</span>;
  }
  const p = progress(order);
  if (p.note) return <span className="op-step-note" data-you={orderNextStep(order) ? true : undefined}>{p.note}</span>;
  return (
    <ol className="op-steps" aria-label={`Progress: ${p.current != null ? STEPS[p.current] : p.done >= 4 ? 'Delivered' : STEPS[Math.max(0, p.done - 1)]}`}>
      {STEPS.map((s, i) => (
        <li key={s} data-state={i < p.done && i !== p.current ? 'done' : i === p.current ? 'now' : 'next'}>
          <i aria-hidden="true">{i < p.done && i !== p.current && <Check size={9} strokeWidth={3} />}</i>
          <span>{s}</span>
        </li>
      ))}
    </ol>
  );
}

function Filter({ label, value, options, onChange }: { label: string; value: string | null; options: { key: string; label: string }[]; onChange: (v: string | null) => void }) {
  const on = options.find((o) => o.key === value);
  return (
    <Menu.Root>
      <Menu.Trigger className="op-filter" data-on={on ? true : undefined}>{on ? on.label : label}<ChevronDown size={13} /></Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className="op-menu" align="start" sideOffset={6}>
          <Menu.RadioGroup value={value ?? ''} onValueChange={(v) => onChange(v || null)}>
            <Menu.RadioItem value="" className="op-menu-item">All<Menu.ItemIndicator><Check size={13} /></Menu.ItemIndicator></Menu.RadioItem>
            {options.map((o) => <Menu.RadioItem key={o.key} value={o.key} className="op-menu-item">{o.label}<Menu.ItemIndicator><Check size={13} /></Menu.ItemIndicator></Menu.RadioItem>)}
          </Menu.RadioGroup>
          {options.length === 0 && <p className="op-menu-empty">Nothing to filter by yet</p>}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

function RowMenu({ order, projectHref }: { order: UserOrder; projectHref?: string }) {
  const navigate = useNavigate();
  return (
    <Menu.Root>
      <Menu.Trigger className="op-more" aria-label={`More for ${order.productName}`}><MoreHorizontal size={16} /></Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className="op-menu" align="end" sideOffset={6}>
          <Menu.Item className="op-menu-item" onSelect={() => navigate(`/orders/${order.id}`)}>View order</Menu.Item>
          {projectHref && <Menu.Item className="op-menu-item" onSelect={() => navigate(projectHref)}>Open project</Menu.Item>}
          <Menu.Item className="op-menu-item" onSelect={() => navigate('/orders/billing')}>Billing and invoices</Menu.Item>
          <Menu.Item className="op-menu-item" onSelect={() => navigate(`/support?order=${encodeURIComponent(order.id)}`)}>Ask about this order</Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

function Stat({ icon, label, value, sub, to, tone }: { icon: ReactNode; label: string; value: ReactNode; sub: string; to?: string; tone?: 'red' }) {
  const body = (<><span className="op-stat-ic" data-tone={tone}>{icon}</span><span className="op-stat-l">{label}</span><b className="op-stat-v">{value}</b><span className="op-stat-s">{sub}</span></>);
  return to ? <Link to={to} className="op-stat">{body}</Link> : <div className="op-stat">{body}</div>;
}

/** Orders: what needs you, what is being made, what is done, and what it all cost. */
export function Orders() {
  const orders = useUserOrders();
  const { projects } = useProjects();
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
  const view = params.get('view') === 'grid' ? 'grid' : 'list';
  const page = Math.max(1, Number(params.get('page')) || 1);

  // Brand comes from the Brand Kit stamp on the project an order was made from.
  const projectById = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const brandOf = (o: UserOrder) => (o.productId ? (projectById.get(o.productId)?.state as { brand?: { brandName?: string } } | undefined)?.brand?.brandName : undefined);
  const brands = [...new Set(orders.map(brandOf).filter((b): b is string => Boolean(b)))].sort();
  const garments = [...new Set(orders.filter((o) => o.kind === 'production').map((o) => o.garmentType).filter(Boolean))].sort();

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const since = range ? Date.now() - range.days * 864e5 : 0;
    return orders
      .filter((o) => (!kind || o.kind === kind) && (!status || statusOf(o) === status) && (!garment || o.garmentType === garment) && (!brand || brandOf(o) === brand)
        && (!range || dateOf(o) >= since) && (!needle || `${o.productName} ${o.id} ${o.garmentType}`.toLowerCase().includes(needle)))
      .sort((a, b) => dateOf(b) - dateOf(a));
    // brandOf depends on projectById
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders, kind, status, garment, brand, range, q, projectById]);

  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const shown = list.slice((Math.min(page, pages) - 1) * PAGE, Math.min(page, pages) * PAGE);
  const filtered = Boolean(status || range || brand || garment || q);

  const stats = useMemo(() => {
    const spent = orders.reduce((n, o) => n + spentOn(o), 0);
    return {
      live: orders.filter((o) => statusOf(o) === 'live').length,
      you: orders.filter((o) => statusOf(o) === 'you').length,
      done: orders.filter((o) => statusOf(o) === 'done').length,
      spent,
      paid: orders.filter((o) => spentOn(o) > 0).length,
    };
  }, [orders]);
  const counts = { all: orders.length, production: orders.filter((o) => o.kind === 'production').length, 'tech-pack': orders.filter((o) => o.kind === 'tech-pack').length };
  const projectHref = (o: UserOrder) => { const p = o.productId ? projectById.get(o.productId) : undefined; return p ? builderPath(p.product_id, p.flow_type, p.id) : undefined; };

  return (
    <div className="cx-page op">
      <div className="op-wrap">
        <header className="op-head">
          <div>
            <h1 className="cx-title">Orders</h1>
            <p className="cx-sub">Track production, quotes and tech pack purchases.</p>
          </div>
          <Link to="/create" className="cx-btn cx-btn-dark">New order</Link>
        </header>

        <div className="op-stats">
          <Stat icon={<Factory size={16} />} label="In production" value={stats.live} sub={stats.live === 1 ? 'order being made' : 'orders being made'} to="/orders?status=live" />
          <Stat icon={<Clock size={16} />} label="Awaiting action" value={stats.you} sub={stats.you ? 'need a reply from you' : 'nothing waiting on you'} to="/orders?status=you" tone={stats.you ? 'red' : undefined} />
          <Stat icon={<CircleCheck size={16} />} label="Completed" value={stats.done} sub="delivered or ready" to="/orders?status=done" />
          <Stat icon={<Wallet size={16} />} label="Total spend" value={euro(Math.round(stats.spent * 100) / 100)} sub={`across ${stats.paid} paid ${stats.paid === 1 ? 'order' : 'orders'}`} to="/orders/billing" />
        </div>

        <div className="op-tabs" role="tablist" aria-label="Order type">
          {([[null, 'All orders', counts.all], ['production', 'Made by Ceriga', counts.production], ['tech-pack', 'Tech packs', counts['tech-pack']]] as [UserOrderKind | null, string, number][]).map(([key, label, n]) => (
            <button key={label} type="button" role="tab" aria-selected={kind === key} onClick={() => set({ kind: key })}>{label}<span>{n}</span></button>
          ))}
        </div>

        <div className="op-bar">
          <Filter label="Status" value={status} options={STATUS} onChange={(v) => set({ status: v })} />
          <Filter label="Type" value={garment} options={garments.map((g) => ({ key: g, label: g }))} onChange={(v) => set({ type: v })} />
          <Filter label="Brand" value={brand} options={brands.map((b) => ({ key: b, label: b }))} onChange={(v) => set({ brand: v })} />
          <Filter label="Date range" value={range?.key ?? null} options={[...RANGES]} onChange={(v) => set({ range: v })} />
          {filtered && <button type="button" className="op-clear" onClick={() => set({ status: null, type: null, brand: null, range: null, q: null })}>Clear</button>}
          <span className="op-grow" />
          <label className="cx-search op-search"><Search size={14} aria-hidden="true" /><span className="sr-only">Search orders</span><input type="search" placeholder="Search orders" value={q} onChange={(e) => set({ q: e.target.value || null })} /></label>
          <div className="op-view" role="radiogroup" aria-label="Layout">
            <button type="button" role="radio" aria-checked={view === 'list'} aria-label="List" onClick={() => set({ view: null, page: params.get('page') })}><List size={15} /></button>
            <button type="button" role="radio" aria-checked={view === 'grid'} aria-label="Grid" onClick={() => set({ view: 'grid', page: params.get('page') })}><LayoutGrid size={15} /></button>
          </div>
        </div>

        {list.length === 0 ? (
          <div className="op-empty">
            <strong>{orders.length ? 'No orders match' : 'No orders yet'}</strong>
            <span>{orders.length ? 'Try another filter or search.' : 'Send a project for a quote, or buy a tech pack, and it shows up here.'}</span>
            {orders.length ? <button type="button" className="cx-btn cx-btn-line cx-btn-sm" onClick={() => set({ status: null, type: null, brand: null, range: null, q: null, kind: null })}>Show all orders</button> : <Link to="/create" className="cx-btn cx-btn-line cx-btn-sm">Start a project</Link>}
          </div>
        ) : view === 'list' ? (
          <div className="op-table" role="table" aria-label="Orders">
            <div className="op-tr op-th" role="row">
              <span role="columnheader">Order</span><span role="columnheader">Type</span><span role="columnheader">Quantity</span><span role="columnheader">Progress</span><span role="columnheader">Total</span><span role="columnheader">Date</span><span role="columnheader"><span className="sr-only">Actions</span></span>
            </div>
            {shown.map((o) => {
              const next = orderNextStep(o);
              const qty = o.kind === 'production' ? units(o) : null;
              return (
                <div key={o.id} className="op-tr" role="row" data-you={statusOf(o) === 'you' || undefined}>
                  <Link to={`/orders/${o.id}`} className="op-name" role="cell">
                    <span className="op-thumb" aria-hidden="true">{o.kind === 'tech-pack' ? <FileText size={18} /> : <GarmentFlatIcon type={o.garmentType} />}</span>
                    <span><b>{o.productName}</b><small>{o.id}</small></span>
                  </Link>
                  <span role="cell"><span className="op-pill" data-kind={o.kind}>{o.kind === 'tech-pack' ? 'Tech pack' : 'Made by Ceriga'}</span></span>
                  <span role="cell" className="op-num">{qty ? `${qty.toLocaleString()} units` : o.kind === 'tech-pack' ? (o.exportFormat === 'pdf_bundle' ? 'PDF bundle' : 'PDF') : '—'}</span>
                  <span role="cell"><Stepper order={o} /></span>
                  <span role="cell" className="op-num op-total">{o.total != null ? euro(o.total) : '—'}</span>
                  <span role="cell" className="op-date">{o.orderDate}</span>
                  <span role="cell" className="op-acts">
                    {next ? <Link to={next.href} className="cx-btn cx-btn-dark cx-btn-sm">{next.action}</Link> : <Link to={`/orders/${o.id}`} className="cx-btn cx-btn-line cx-btn-sm">View</Link>}
                    <RowMenu order={o} projectHref={projectHref(o)} />
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="op-grid">
            {shown.map((o) => {
              const next = orderNextStep(o);
              const qty = o.kind === 'production' ? units(o) : null;
              return (
                <article key={o.id} className="op-card" data-you={statusOf(o) === 'you' || undefined}>
                  <Link to={`/orders/${o.id}`} className="op-card-art" aria-label={`Open ${o.productName}`}>{o.kind === 'tech-pack' ? <FileText size={28} /> : <GarmentFlatIcon type={o.garmentType} />}</Link>
                  <div className="op-card-top"><span className="op-pill" data-kind={o.kind}>{o.kind === 'tech-pack' ? 'Tech pack' : 'Made by Ceriga'}</span><RowMenu order={o} projectHref={projectHref(o)} /></div>
                  <Link to={`/orders/${o.id}`} className="op-card-name"><b>{o.productName}</b><small>{o.id} · {o.orderDate}</small></Link>
                  <Stepper order={o} />
                  <div className="op-card-foot"><span>{qty ? `${qty.toLocaleString()} units` : ''}</span><b>{o.total != null ? euro(o.total) : ''}</b>{next && <Link to={next.href} className="cx-btn cx-btn-dark cx-btn-sm">{next.action}</Link>}</div>
                </article>
              );
            })}
          </div>
        )}

        {list.length > PAGE && (
          <nav className="op-pages" aria-label="Pages">
            <span>{(Math.min(page, pages) - 1) * PAGE + 1}–{Math.min(Math.min(page, pages) * PAGE, list.length)} of {list.length}</span>
            <button type="button" className="op-more" aria-label="Previous page" disabled={page <= 1} onClick={() => set({ page: String(page - 1) })}><ChevronLeft size={15} /></button>
            {Array.from({ length: pages }, (_, i) => i + 1).map((n) => <button key={n} type="button" className="op-page" aria-current={n === Math.min(page, pages) ? 'page' : undefined} onClick={() => set({ page: n === 1 ? null : String(n) })}>{n}</button>)}
            <button type="button" className="op-more" aria-label="Next page" disabled={page >= pages} onClick={() => set({ page: String(page + 1) })}><ChevronRight size={15} /></button>
          </nav>
        )}
      </div>
    </div>
  );
}
