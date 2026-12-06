import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ArrowLeft, Bell, ChevronRight, CreditCard, FileText, Inbox as InboxIcon, MessageCircle, Package, Shield, Ship, Sparkles, Trash2 } from "lucide-react";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { GarmentFlatIcon } from "../components/studio/GarmentFlatIcon";
import { useNotifications } from "../contexts/NotificationsContext";
import { type AppNotification, type NotificationCategory } from "../data/notifications";
import { checkoutPath, formatPriceValidUntil, useUserOrders, type UserOrder } from "../data/userOrders";
import { euro, orderNextStep, ordersNeedingYou } from "../lib/appOverview";
import { RETURN_STATE } from "../lib/navigation";
import { useIsPhone } from "../components/brand/Overlay";
import "../../styles/inbox.css";

type Group = "all" | "orders" | "quotes" | "support" | "system";
const GROUPS: [Group, string][] = [["all", "All"], ["orders", "Orders"], ["quotes", "Quotes"], ["support", "From Ceriga"], ["system", "System"]];
const GROUP_OF: Record<NotificationCategory, Exclude<Group, "all" | "quotes">> = { order: "orders", payment: "orders", shipping: "orders", admin: "support", system: "system" };
const LEGACY: Record<string, Group> = { order: "orders", payment: "orders", shipping: "orders", admin: "support", system: "system" };
const ICON: Record<NotificationCategory, typeof Package> = { admin: Shield, order: Package, payment: CreditCard, shipping: Ship, system: Sparkles };

/** A message in the list: a stored notification, or a quote waiting on the customer (from the order itself). */
type Message = AppNotification & { order?: UserOrder; quote?: boolean; synthetic?: boolean };

const orderIdOf = (href?: string) => href?.match(/^\/orders\/([^/?#]+)/)?.[1];
const isQuote = (m: Message) => Boolean(m.quote || /quote|pric/i.test(m.title) || (m.order && m.order.status === "priced"));

function dayTitle(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Earlier";
  const today = new Date();
  const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "long", ...(d.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }) });
}
function when(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function QuoteDetail({ order }: { order: UserOrder }) {
  const navigate = useNavigate();
  const options = order.priceOptions ?? [];
  const unit = (o: { priceCents: number; totalUnits: number }) => o.priceCents / 100 / Math.max(1, o.totalUnits);
  const best = options.filter((o) => o.kind === "bulk").sort((a, b) => unit(a) - unit(b))[0];
  const [pick, setPick] = useState(order.selectedPriceOptionId ?? best?.id ?? options[0]?.id);
  useEffect(() => { setPick(order.selectedPriceOptionId ?? best?.id ?? options[0]?.id); }, [order.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const chosen = options.find((o) => o.id === pick);
  if (!options.length) return null;
  return (
    <div className="ib-quote">
      <div className="ib-quote-head"><b>Pricing</b>{order.pricedAt && <span>Prices valid until {formatPriceValidUntil(order.pricedAt)}</span>}</div>
      <div className="ib-tiers" role="radiogroup" aria-label="Choose a quantity">
        {options.map((o) => (
          <label key={o.id} className="ib-tier" data-on={pick === o.id || undefined}>
            <input type="radio" name={`tier-${order.id}`} checked={pick === o.id} onChange={() => setPick(o.id)} />
            <span className="ib-tier-main"><b>{o.label}</b><small>{o.totalUnits.toLocaleString()} units · {euro(Math.round(unit(o) * 100) / 100)} each</small></span>
            {o.id === best?.id && options.filter((x) => x.kind === "bulk").length > 1 && <span className="ib-tag">Best unit price</span>}
            <span className="ib-tier-price">{euro(o.priceCents / 100)}</span>
          </label>
        ))}
      </div>
      {chosen?.description && <div className="ib-includes"><span>Includes</span><p>{chosen.description}</p></div>}
      <div className="ib-quote-acts">
        <Link to={`/orders/${order.id}`} state={RETURN_STATE} className="cx-btn cx-btn-line">View full quote</Link>
        <button type="button" className="cx-btn cx-btn-dark" disabled={!chosen} onClick={() => chosen && navigate(checkoutPath(order.id, chosen.id))}>Choose a quantity</button>
      </div>
    </div>
  );
}

function Detail({ m, onBack, onDelete }: { m: Message; onBack: () => void; onDelete?: () => void }) {
  const Icon = m.quote ? FileText : ICON[m.category];
  const order = m.order;
  const next = order ? orderNextStep(order) : null;
  return (
    <article className="ib-detail" aria-label={m.title}>
      <div className="ib-detail-bar">
        <button type="button" className="ib-back" onClick={onBack}><ArrowLeft size={15} /> Inbox</button>
        <span className="ib-grow" />
        {onDelete && <button type="button" className="ib-iconbtn" onClick={onDelete} aria-label="Delete message" title="Delete"><Trash2 size={15} /></button>}
      </div>
      <header className="ib-detail-head">
        <span className="ib-ic" data-tone={isQuote(m) || next ? "red" : undefined} aria-hidden="true"><Icon size={16} strokeWidth={1.75} /></span>
        <div>
          <h2>{m.title}</h2>
          <p>{m.category === "admin" ? "From the Ceriga team" : m.category === "system" ? "Ceriga" : "Order update"} · {new Date(m.createdAt).toLocaleString(undefined, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</p>
        </div>
      </header>
      <p className="ib-detail-body">{m.body}</p>
      {order && (
        <Link to={`/orders/${order.id}`} state={RETURN_STATE} className="ib-order">
          <span className="ib-order-art" aria-hidden="true"><GarmentFlatIcon type={order.garmentType} /></span>
          <span><b>{order.productName}</b><small>{order.id} · {order.statusLabel}</small></span>
          <ChevronRight size={15} />
        </Link>
      )}
      {order?.status === "priced" && <QuoteDetail order={order} />}
      {!order?.priceOptions?.length && (next || m.href) && (
        <div className="ib-detail-acts">
          {next ? <Link to={next.href} state={RETURN_STATE} className="cx-btn cx-btn-dark">{next.action}</Link> : m.href && <Link to={m.href} state={RETURN_STATE} className="cx-btn cx-btn-dark">Open</Link>}
          <Link to={`/support${order ? `?order=${encodeURIComponent(order.id)}` : ""}`} className="cx-btn cx-btn-line"><MessageCircle size={14} /> Reply</Link>
        </div>
      )}
    </article>
  );
}

/** Inbox: a list grouped by day beside the open message. Quotes open with their prices, ready to choose. */
export function Notifications() {
  const { items, remove, clearAll, markRead, markAllRead } = useNotifications();
  const orders = useUserOrders();
  const [params, setParams] = useSearchParams();
  const raw = params.get("filter") ?? "all";
  const group: Group = (GROUPS.some(([key]) => key === raw) ? raw : LEGACY[raw] ?? "all") as Group;
  const openId = params.get("m");
  const set = (patch: Record<string, string | null>) => setParams((prev) => { const n = new URLSearchParams(prev); for (const [k, v] of Object.entries(patch)) { if (v) n.set(k, v); else n.delete(k); } return n; }, { replace: true });
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);

  const messages: Message[] = useMemo(() => {
    const byId = new Map(orders.map((o) => [o.id, o]));
    const list: Message[] = items.map((n) => ({ ...n, order: byId.get(orderIdOf(n.href) ?? "") }));
    // A quote that is waiting always has a message, even if no notification was sent for it.
    for (const o of orders.filter((x) => x.status === "priced" && x.priceOptions?.length)) {
      const hit = list.find((m) => m.order?.id === o.id && isQuote(m));
      if (hit) { hit.quote = true; continue; }
      list.push({ id: `quote-${o.id}`, category: "order", title: `Quote ready for ${o.productName}`, body: `Your quote is ready. Pick a quantity to confirm the price${o.pricedAt ? ` before ${formatPriceValidUntil(o.pricedAt)}` : ""}.`, createdAt: o.pricedAt ?? new Date(Date.parse(o.orderDate) || Date.now()).toISOString(), read: false, href: `/orders/${o.id}`, order: o, quote: true, synthetic: true });
    }
    return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [items, orders]);

  const inGroup = (m: Message, g: Group) => g === "all" || (g === "quotes" ? isQuote(m) : GROUP_OF[m.category] === g);
  const counts = Object.fromEntries(GROUPS.map(([g]) => [g, messages.filter((m) => inGroup(m, g)).length])) as Record<Group, number>;
  const shown = messages.filter((m) => inGroup(m, group));
  const days: { title: string; rows: Message[] }[] = [];
  shown.forEach((m) => { const t = dayTitle(m.createdAt); const last = days[days.length - 1]; if (last?.title === t) last.rows.push(m); else days.push({ title: t, rows: [m] }); });

  const needs = ordersNeedingYou(orders).length;
  const unread = messages.filter((m) => !m.read).length;
  const phone = useIsPhone();
  // On wider screens the first message (quotes first) is shown without marking it read.
  const open = messages.find((m) => m.id === openId) ?? (phone ? null : shown.find((m) => m.order?.status === "priced") ?? shown[0] ?? null);
  const stats: { key: Group; label: string; value: number; sub: string; icon: typeof Bell; tone?: "red" }[] = [
    { key: "orders", label: "Action needed", value: needs, sub: needs ? "orders waiting on you" : "nothing waiting", icon: Bell, tone: needs ? "red" : undefined },
    { key: "orders", label: "Order updates", value: messages.filter((m) => GROUP_OF[m.category] === "orders" && !m.read).length, sub: "unread", icon: Package },
    { key: "quotes", label: "Quotes", value: counts.quotes, sub: counts.quotes === 1 ? "quote" : "quotes", icon: FileText },
    { key: "support", label: "From Ceriga", value: counts.support, sub: counts.support === 1 ? "message" : "messages", icon: Shield },
  ];

  const select = (m: Message) => { if (!m.synthetic) markRead(m.id); set({ m: m.id }); };

  return (
    <div className="cx-page ib" data-open={openId && open ? true : undefined}>
      <div className="ib-wrap">
        <header className="ib-head">
          <div>
            <h1 className="cx-title">Inbox</h1>
            <p className="cx-sub">{unread > 0 ? `${unread} unread` : "All caught up"}</p>
          </div>
          <div className="ib-head-acts">
            {unread > 0 && <button type="button" className="cx-btn cx-btn-line" onClick={() => markAllRead()}>Mark all read</button>}
            <Link to="/support" className="cx-btn cx-btn-dark"><MessageCircle size={14} aria-hidden="true" /> Message us</Link>
          </div>
        </header>

        <div className="ib-stats">
          {stats.map((s) => (
            <button key={s.label} type="button" className="ib-stat" onClick={() => set({ filter: s.key === "all" ? null : s.key, m: null })}>
              <span className="ib-stat-ic" data-tone={s.tone}><s.icon size={15} /></span>
              <span className="ib-stat-l">{s.label}</span>
              <b className="ib-stat-v">{s.value}</b>
              <span className="ib-stat-s">{s.sub}</span>
            </button>
          ))}
        </div>

        <div className="ib-chips" role="tablist" aria-label="Show">
          {GROUPS.map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={group === key} onClick={() => set({ filter: key === "all" ? null : key })}>{label}<span>{counts[key]}</span></button>
          ))}
        </div>

        <div className="ib-panes">
          <div className="ib-list-pane">
            {days.length === 0 ? (
              <div className="ib-empty">
                <InboxIcon size={20} />
                <strong>{messages.length === 0 ? "Your inbox is empty" : "Nothing here"}</strong>
                <span>Order updates, quotes and messages from the Ceriga team arrive here.</span>
                {messages.length > 0 && <button type="button" className="cx-btn cx-btn-line cx-btn-sm" onClick={() => set({ filter: null })}>Show everything</button>}
              </div>
            ) : days.map((day) => (
              <section key={day.title} aria-label={day.title}>
                <h2 className="ib-day">{day.title}</h2>
                <ul className="ib-list">
                  {day.rows.map((m) => {
                    const Icon = m.quote ? FileText : ICON[m.category];
                    return (
                      <li key={m.id}>
                        <button type="button" className="ib-row" aria-current={m.id === open?.id || undefined} data-unread={!m.read || undefined} onClick={() => select(m)}>
                          <span className="ib-ic" data-tone={m.quote ? "red" : undefined} aria-hidden="true"><Icon size={15} strokeWidth={1.75} /></span>
                          <span className="ib-row-main">
                            <span className="ib-row-title">{m.title}</span>
                            <span className="ib-row-body">{m.body}</span>
                          </span>
                          <span className="ib-row-side"><time dateTime={m.createdAt}>{when(m.createdAt)}</time>{!m.read && <i className="ib-dot" aria-label="Unread" />}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
            {items.length > 0 && <button type="button" className="ib-clear" onClick={() => setClearConfirmOpen(true)}>Clear inbox</button>}
          </div>

          <div className="ib-detail-pane">
            {open ? (
              <Detail m={open} onBack={() => set({ m: null })} onDelete={open.synthetic ? undefined : () => { remove(open.id); set({ m: null }); }} />
            ) : (
              <div className="ib-none"><InboxIcon size={22} /><span>{shown.length ? "Select a message to read it" : "No messages"}</span></div>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog open={clearConfirmOpen} onOpenChange={setClearConfirmOpen} title="Delete all notifications?" description="This clears your entire inbox and cannot be undone. Quotes stay in Orders." confirmLabel="Clear all" tone="danger" onConfirm={clearAll} />
    </div>
  );
}
