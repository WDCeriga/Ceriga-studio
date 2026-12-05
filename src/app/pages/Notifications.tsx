import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { ChevronRight, CreditCard, MessageCircle, Package, Shield, Ship, Sparkles, Trash2 } from "lucide-react";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { GarmentFlatIcon } from "../components/studio/GarmentFlatIcon";
import { useNotifications } from "../contexts/NotificationsContext";
import { type AppNotification, type NotificationCategory } from "../data/notifications";
import { useUserOrders, type UserOrder } from "../data/userOrders";
import { euro, orderNextStep, ordersNeedingYou } from "../lib/appOverview";
import { RETURN_STATE } from "../lib/navigation";
import "../../styles/orders.css";
import "../../styles/projects.css";
import "../../styles/inbox.css";

type Group = "all" | "orders" | "support" | "system";

/** Chips group the stored categories: payments and shipping are order news; messages from the team are support. */
const GROUP_OF: Record<NotificationCategory, Exclude<Group, "all">> = {
  order: "orders",
  payment: "orders",
  shipping: "orders",
  admin: "support",
  system: "system",
};
const GROUPS: [Group, string][] = [["all", "All"], ["orders", "Orders"], ["support", "From Ceriga"], ["system", "System"]];
/** Older links used the raw category in ?filter=. */
const LEGACY: Record<string, Group> = { order: "orders", payment: "orders", shipping: "orders", admin: "support", system: "system" };

const ICON: Record<NotificationCategory, typeof Package> = {
  admin: Shield,
  order: Package,
  payment: CreditCard,
  shipping: Ship,
  system: Sparkles,
};

function dayKey(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "unknown" : d.toDateString();
}

function dayTitle(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Earlier";
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", ...(d.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }) });
}

function time(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

function needLine(order: UserOrder) {
  const next = orderNextStep(order);
  const price = order.priceOptions?.length
    ? `from ${euro(Math.min(...order.priceOptions.map((o) => o.priceCents)) / 100)}`
    : order.total != null ? euro(order.total) : "";
  return [next?.label, price, order.id.toUpperCase()].filter(Boolean).join(" · ");
}

/** Inbox: what needs the customer first, then every update grouped by day. */
export function Notifications() {
  const { items, remove, clearAll, markRead, markAllRead } = useNotifications();
  const orders = useUserOrders();
  const [params, setParams] = useSearchParams();
  const raw = params.get("filter") ?? "all";
  const group: Group = (GROUPS.some(([key]) => key === raw) ? raw : LEGACY[raw] ?? "all") as Group;
  const setGroup = (g: Group) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    if (g === "all") next.delete("filter"); else next.set("filter", g);
    next.delete("sort");
    return next;
  }, { replace: true });
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);

  const needs = ordersNeedingYou(orders);
  const counts = useMemo(() => {
    const c: Record<Group, number> = { all: items.length, orders: 0, support: 0, system: 0 };
    items.forEach((n) => { c[GROUP_OF[n.category]] += 1; });
    return c;
  }, [items]);

  const days = useMemo(() => {
    const list = (group === "all" ? items : items.filter((n) => GROUP_OF[n.category] === group))
      .slice()
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const out: { key: string; title: string; rows: AppNotification[] }[] = [];
    list.forEach((n) => {
      const key = dayKey(n.createdAt);
      const last = out[out.length - 1];
      if (last?.key === key) last.rows.push(n);
      else out.push({ key, title: dayTitle(n.createdAt), rows: [n] });
    });
    return out;
  }, [group, items]);

  const unread = items.filter((n) => !n.read).length;
  const showNeeds = needs.length > 0 && (group === "all" || group === "orders");

  return (
    <div className="cx-page ol ib">
      <div className="ol-wrap ib-wrap">
        <header className="ol-head">
          <div>
            <h1 className="cx-title">Inbox</h1>
            <p className="cx-sub">{unread > 0 ? `${unread} unread` : "All caught up"}</p>
          </div>
          {unread > 0 && <button type="button" className="cx-btn cx-btn-line cx-btn-sm" onClick={() => markAllRead()}>Mark all read</button>}
          <Link to="/support" className="cx-btn cx-btn-dark cx-btn-sm"><MessageCircle size={13} aria-hidden="true" /> Message us</Link>
        </header>

        {showNeeds && (
          <section className="ib-needs" aria-labelledby="ib-needs">
            <h2 id="ib-needs">Needs you <span>{needs.length}</span></h2>
            <div className="ib-needs-list">
              {needs.map((order) => {
                const next = orderNextStep(order);
                return (
                  <Link key={order.id} to={`/orders/${order.id}`} state={RETURN_STATE} className="ib-need">
                    <span className="ol-thumb" aria-hidden="true"><GarmentFlatIcon type={order.garmentType} /></span>
                    <span className="ol-main">
                      <span className="ol-name">{order.productName}</span>
                      <span className="ol-line">{needLine(order)}</span>
                    </span>
                    {next && <span className="cx-btn cx-btn-dark cx-btn-sm">{next.action}</span>}
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        <div className="ol-bar" role="tablist" aria-label="Show">
          {GROUPS.map(([key, label]) => (
            <button key={key} type="button" role="tab" className="pj-kind" aria-selected={group === key} onClick={() => setGroup(key)}>
              {label} <span>{counts[key]}</span>
            </button>
          ))}
        </div>

        {days.length === 0 ? (
          <div className="pj-empty">
            <strong>{items.length === 0 ? "Your inbox is empty" : "Nothing here"}</strong>
            <span>Order updates, payments and messages from the Ceriga team arrive here.</span>
            {items.length > 0 && <button type="button" className="cx-btn cx-btn-line cx-btn-sm" onClick={() => setGroup("all")}>Show everything</button>}
          </div>
        ) : (
          days.map((day) => (
            <section key={day.key} className="ol-group" aria-label={day.title}>
              <h2>{day.title}</h2>
              <ul className="ol-list ib-list">
                {day.rows.map((n) => {
                  const Icon = ICON[n.category];
                  const body = (
                    <>
                      <span className="ib-icon" aria-hidden="true"><Icon size={15} strokeWidth={1.75} /></span>
                      <span className="ib-main">
                        <span className="ib-title">{!n.read && <i className="ib-unread" aria-label="Unread" />}{n.title}</span>
                        <span className="ib-body">{n.body}</span>
                      </span>
                      <time className="ib-time" dateTime={n.createdAt}>{time(n.createdAt)}</time>
                      {n.href && <ChevronRight size={14} className="ib-go" aria-hidden="true" />}
                    </>
                  );
                  return (
                    <li key={n.id} className="ib-row" data-unread={!n.read || undefined}>
                      {n.href ? (
                        <Link to={n.href} state={RETURN_STATE} className="ib-hit" onClick={() => markRead(n.id)}>{body}</Link>
                      ) : (
                        <button type="button" className="ib-hit" onClick={() => markRead(n.id)}>{body}</button>
                      )}
                      <button type="button" className="ib-del" onClick={() => remove(n.id)} aria-label={`Delete ${n.title}`} title="Delete">
                        <Trash2 size={14} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}

        {items.length > 0 && (
          <button type="button" className="pj-clear" onClick={() => setClearConfirmOpen(true)} style={{ border: 0, background: "none", padding: 0, cursor: "pointer" }}>
            Clear inbox
          </button>
        )}
      </div>

      <ConfirmDialog
        open={clearConfirmOpen}
        onOpenChange={setClearConfirmOpen}
        title="Delete all notifications?"
        description="This clears your entire inbox and cannot be undone."
        confirmLabel="Clear all"
        tone="danger"
        onConfirm={clearAll}
      />
    </div>
  );
}
