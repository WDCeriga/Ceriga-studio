import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ChevronRight, Search } from 'lucide-react';
import { useUserOrders, type UserOrder, type UserOrderKind } from '../data/userOrders';
import { GarmentFlatIcon } from '../components/studio/GarmentFlatIcon';
import { euro, orderNextStep, orderStage, units } from '../lib/appOverview';
import '../../styles/projects.css';
import '../../styles/orders.css';

type Group = { key: string; title: string; orders: UserOrder[] };

function line(order: UserOrder) {
  const bits: string[] = [];
  if (order.kind === 'tech-pack') bits.push(order.exportFormat === 'pdf_bundle' ? 'Tech pack · PDF bundle' : 'Tech pack · PDF');
  else {
    const qty = units(order);
    bits.push(qty ? `${qty} units` : order.garmentType);
  }
  bits.push(order.orderDate);
  return bits.join(' · ');
}

function tone(order: UserOrder) {
  const next = orderNextStep(order);
  if (next && order.status !== 'ready') return 'you';
  if (order.status === 'completed' || order.status === 'ready' || order.status === 'paid') return 'done';
  return orderStage(order) === 'Review' ? 'wait' : 'live';
}

const STATUS = [
  { key: 'you', title: 'Awaiting action' },
  { key: 'live', title: 'In production' },
  { key: 'done', title: 'Completed' },
];

/** Orders, grouped the way you think about them: what needs you, what's being made, what's done. */
export function Orders() {
  const orders = useUserOrders();
  // Type, status and search live in the URL so the sidebar can link to them and Back restores them.
  const [params, setParams] = useSearchParams();
  const kind = (['production', 'tech-pack'] as UserOrderKind[]).find((k) => k === params.get('kind')) ?? 'all';
  const query = params.get('q') ?? '';
  const status = STATUS.find((s) => s.key === params.get('status'));
  const setParam = (key: string, value: string | null) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    if (value) next.set(key, value); else next.delete(key);
    return next;
  }, { replace: true });
  const setKind = (k: 'all' | UserOrderKind) => setParam('kind', k === 'all' ? null : k);
  const setQuery = (q: string) => setParam('q', q || null);

  const groups: Group[] = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = orders.filter((o) => (kind === 'all' || o.kind === kind)
      && (!q || `${o.productName} ${o.id} ${o.garmentType}`.toLowerCase().includes(q)));
    return [
      { key: 'you', title: 'Needs you', orders: list.filter((o) => tone(o) === 'you') },
      { key: 'live', title: 'In progress', orders: list.filter((o) => tone(o) === 'live' || tone(o) === 'wait') },
      { key: 'done', title: 'Done', orders: list.filter((o) => tone(o) === 'done') },
    ].filter((g) => !status || g.key === status.key);
  }, [orders, kind, query, status]);
  const total = groups.reduce((n, g) => n + g.orders.length, 0);

  const counts = useMemo(() => ({
    all: orders.length,
    production: orders.filter((o) => o.kind === 'production').length,
    'tech-pack': orders.filter((o) => o.kind === 'tech-pack').length,
  }), [orders]);

  return (
    <div className="cx-page ol">
      <div className="ol-wrap">
        <header className="ol-head">
          <div>
            <h1 className="cx-title">{status ? status.title : 'Orders'}</h1>
            {status ? <Link to="/orders" className="cx-link cx-sub" style={{ display: 'inline-block' }}>Show all orders</Link> : <p className="cx-sub">Quotes, production and tech pack purchases.</p>}
          </div>
          <label className="cx-search ol-search">
            <Search size={14} aria-hidden="true" />
            <span className="sr-only">Search orders</span>
            <input type="search" placeholder="Search orders" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
        </header>

        <div className="ol-bar" role="tablist" aria-label="Order type">
          {([['all', 'All'], ['production', 'Made by Ceriga'], ['tech-pack', 'Tech packs']] as ['all' | UserOrderKind, string][]).map(([key, label]) => (
            <button key={key} type="button" role="tab" className="pj-kind" aria-selected={kind === key} onClick={() => setKind(key)}>{label} <span>{counts[key]}</span></button>
          ))}
        </div>

        {total === 0 ? (
          <div className="pj-empty">
            <strong>{orders.length ? 'No orders match' : 'No orders yet'}</strong>
            <span>{orders.length ? 'Try another type or search.' : 'Submit a project for a quote, or buy a tech pack, and it shows up here.'}</span>
            {orders.length ? <Link to="/orders" className="cx-btn cx-btn-line cx-btn-sm">Show all orders</Link> : <Link to="/create" className="cx-btn cx-btn-line cx-btn-sm">Start a project</Link>}
          </div>
        ) : (
          groups.filter((g) => g.orders.length).map((group) => (
            <section key={group.key} className="ol-group" aria-labelledby={`ol-${group.key}`}>
              <h2 id={`ol-${group.key}`}>{group.title} <span>{group.orders.length}</span></h2>
              <div className="ol-list">
                {group.orders.map((order) => {
                  const next = orderNextStep(order);
                  return (
                    <Link key={order.id} to={`/orders/${order.id}`} className="ol-row">
                      <span className="ol-thumb" aria-hidden="true"><GarmentFlatIcon type={order.garmentType} /></span>
                      <span className="ol-main">
                        <span className="ol-name">{order.productName}</span>
                        <span className="ol-line">{line(order)}</span>
                      </span>
                      <span className="ol-side">
                        {order.total != null && <span className="ol-total">{euro(order.total)}</span>}
                        {group.key === 'you' && next ? (
                          <span className="cx-btn cx-btn-dark cx-btn-sm">{next.action}</span>
                        ) : (
                          <span className="cx-status" data-tone={tone(order)}><i />{order.status === 'ready' ? 'Ready' : order.statusLabel}</span>
                        )}
                      </span>
                      <ChevronRight size={16} className="ol-go" aria-hidden="true" />
                    </Link>
                  );
                })}
              </div>
            </section>
          ))
        )}
      </div>
    </div>
  );
}
