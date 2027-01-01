import { BackButton } from '../components/ui/BackButton';
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ChevronRight, CreditCard, FileText, Inbox as InboxIcon, MessageCircle, Package, Shield, Ship, Sparkles, Trash2 } from "lucide-react";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { OrderArt, StatusBadge } from "../components/studio/OrderArt";
import { useNotifications } from "../contexts/NotificationsContext";
import { type AppNotification, type NotificationCategory } from "../data/notifications";
import { checkoutPath, formatPriceValidUntil, useUserOrders, type UserOrder } from "../data/userOrders";
import { euro, orderNextStep } from "../lib/appOverview";
import { RETURN_STATE } from "../lib/navigation";
import { useIsPhone } from "../components/brand/Overlay";
import { useCerigaTranslation, type TranslationKey } from '../i18n/i18n';
import "../../styles/inbox.css";

type Group = "all" | "orders" | "quotes" | "support" | "system";
const GROUPS: [Group, TranslationKey][] = [["all", "inbox.groupAll"], ["orders", "inbox.groupOrders"], ["quotes", "inbox.groupQuotes"], ["support", "inbox.groupCeriga"], ["system", "inbox.groupSystem"]];
const GROUP_OF: Record<NotificationCategory, Exclude<Group, "all" | "quotes">> = { order: "orders", payment: "orders", shipping: "orders", admin: "support", system: "system" };
const LEGACY: Record<string, Group> = { order: "orders", payment: "orders", shipping: "orders", admin: "support", system: "system" };
const ICON: Record<NotificationCategory, typeof Package> = { admin: Shield, order: Package, payment: CreditCard, shipping: Ship, system: Sparkles };
const TONE: Record<NotificationCategory, string> = { admin: "ink", order: "green", payment: "red", shipping: "violet", system: "grey" };

/** A message in the list: a stored notification, or a quote waiting on the customer (from the order itself). */
type Message = AppNotification & { order?: UserOrder; quote?: boolean; synthetic?: boolean };

const orderIdOf = (href?: string) => href?.match(/^\/orders\/([^/?#]+)/)?.[1];
const isQuote = (m: Message) => Boolean(m.quote || /quote|pric/i.test(m.title) || (m.order && m.order.status === "priced"));

function dayTitle(iso: string, label: (text: string) => string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return label("Earlier");
  const today = new Date();
  const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return label("Today");
  if (d.toDateString() === yesterday.toDateString()) return label("Yesterday");
  return d.toLocaleDateString(undefined, { day: "numeric", month: "long", ...(d.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }) });
}
function when(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** Who or what a message is about: the garment for order messages, the Ceriga mark for the team, otherwise a coloured icon. */
function Avatar({ m, size = "sm" }: { m: Message; size?: "sm" | "md" }) {
  if (m.order) return <OrderArt order={m.order} size={size} />;
  if (m.category === "admin") {
    return <span className="ib-av" data-size={size} data-tone="ink" aria-hidden="true"><svg viewBox="0 0 32 32"><path d="M25.2 9.6A11 11 0 1 0 25.2 22.4" fill="none" stroke="currentColor" strokeWidth="4.6" strokeLinecap="round" /><circle cx="17.4" cy="16" r="3.6" fill="#e4322b" /></svg></span>;
  }
  const Icon = m.quote ? FileText : ICON[m.category];
  return <span className="ib-av" data-size={size} data-tone={m.quote ? "amber" : TONE[m.category]} aria-hidden="true"><Icon strokeWidth={1.75} /></span>;
}

function QuoteDetail({ order }: { order: UserOrder }) {
  const { t } = useCerigaTranslation();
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
      <div className="ib-quote-head"><b>{t('inbox.pricing')}</b>{order.pricedAt && <span>{t('inbox.pricesValidUntil', { date: formatPriceValidUntil(order.pricedAt) })}</span>}</div>
      <div className="ib-tiers" role="radiogroup" aria-label={t('inbox.chooseQuantity')}>
        {options.map((o) => (
          <label key={o.id} className="ib-tier" data-on={pick === o.id || undefined}>
            <input type="radio" name={`tier-${order.id}`} checked={pick === o.id} onChange={() => setPick(o.id)} />
            <span className="ib-tier-main"><b>{o.label}</b><small>{t('inbox.unitsEach', { units: o.totalUnits.toLocaleString(), price: euro(Math.round(unit(o) * 100) / 100) })}</small></span>
            {o.id === best?.id && options.filter((x) => x.kind === "bulk").length > 1 && <span className="ib-tag">{t('inbox.bestUnitPrice')}</span>}
            <span className="ib-tier-price">{euro(o.priceCents / 100)}</span>
          </label>
        ))}
      </div>
      {chosen?.description && <div className="ib-includes"><span>{t('inbox.includes')}</span><p>{chosen.description}</p></div>}
      <div className="ib-quote-acts">
        <Link to={`/orders/${order.id}`} state={RETURN_STATE} className="cx-btn cx-btn-line">{t('inbox.viewFullQuote')}</Link>
        <button type="button" className="cx-btn cx-btn-dark" disabled={!chosen} onClick={() => chosen && navigate(checkoutPath(order.id, chosen.id))}>{t('inbox.chooseQuantity')}</button>
      </div>
    </div>
  );
}

function Detail({ m, onBack, onDelete }: { m: Message; onBack: () => void; onDelete?: () => void }) {
  const { t } = useCerigaTranslation();
  const order = m.order;
  const next = order ? orderNextStep(order) : null;
  return (
    <article className="ib-detail" aria-label={m.title}>
      <div className="ib-detail-bar">
        <BackButton onClick={onBack}>{t('inbox.inbox')}</BackButton>
        <span className="ib-grow" />
        {onDelete && <button type="button" className="ib-iconbtn" onClick={onDelete} aria-label={t('inbox.deleteMessage')} title={t('inbox.delete')}><Trash2 size={15} /></button>}
      </div>
      <header className="ib-detail-head">
        <Avatar m={m} size="md" />
        <div>
          <h2>{m.title}</h2>
          <p>{m.category === "admin" ? t('inbox.fromCerigaTeam') : m.category === "system" ? t('inbox.fromCeriga') : t('inbox.orderUpdate')} · {new Date(m.createdAt).toLocaleString(undefined, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</p>
        </div>
      </header>
      <p className="ib-detail-body">{m.body}</p>
      {order && (
        <Link to={`/orders/${order.id}`} state={RETURN_STATE} className="ib-order">
          <OrderArt order={order} size="sm" />
          <span><b>{order.productName}</b><small>{order.id}</small></span>
          <StatusBadge order={order} />
          <ChevronRight size={15} />
        </Link>
      )}
      {order?.status === "priced" && <QuoteDetail order={order} />}
      {!order?.priceOptions?.length && (next || m.href) && (
        <div className="ib-detail-acts">
          {next ? <Link to={next.href} state={RETURN_STATE} className="cx-btn cx-btn-dark">{next.action}</Link> : m.href && <Link to={m.href} state={RETURN_STATE} className="cx-btn cx-btn-dark">{t('inbox.viewDetails')}</Link>}
          <Link to={`/support${order ? `?order=${encodeURIComponent(order.id)}` : ""}`} className="cx-btn cx-btn-line"><MessageCircle size={14} /> {t('inbox.reply')}</Link>
        </div>
      )}
    </article>
  );
}

/** Inbox: a list grouped by day beside the open message. Quotes open with their prices, ready to choose. */
export function Notifications() {
  const { t, label } = useCerigaTranslation();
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
      list.push({ id: `quote-${o.id}`, category: "order", title: t('inbox.quoteReadyTitle', { name: o.productName }), body: t('inbox.quoteReadyBody', { before: o.pricedAt ? t('inbox.beforeDate', { date: formatPriceValidUntil(o.pricedAt) }) : "" }), createdAt: o.pricedAt ?? new Date(Date.parse(o.orderDate) || Date.now()).toISOString(), read: false, href: `/orders/${o.id}`, order: o, quote: true, synthetic: true });
    }
    return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [items, orders, t]);

  const inGroup = (m: Message, g: Group) => g === "all" || (g === "quotes" ? isQuote(m) : GROUP_OF[m.category] === g);
  const counts = Object.fromEntries(GROUPS.map(([g]) => [g, messages.filter((m) => inGroup(m, g)).length])) as Record<Group, number>;
  const shown = messages.filter((m) => inGroup(m, group));
  const days: { title: string; rows: Message[] }[] = [];
  shown.forEach((m) => { const title = dayTitle(m.createdAt, label); const last = days[days.length - 1]; if (last?.title === title) last.rows.push(m); else days.push({ title, rows: [m] }); });

  const unread = messages.filter((m) => !m.read).length;
  const phone = useIsPhone();
  // On wider screens the first message (quotes first) is shown without marking it read.
  const open = messages.find((m) => m.id === openId) ?? (phone ? null : shown.find((m) => m.order?.status === "priced") ?? shown[0] ?? null);
  const select = (m: Message) => { if (!m.synthetic) markRead(m.id); set({ m: m.id }); };

  return (
    <div className="cx-page ib" data-open={openId && open ? true : undefined}>
      <div className="ib-wrap">
        <header className="ib-head">
          <div>
            <h1 className="cx-title">{t('inbox.inbox')}</h1>
            <p className="cx-sub">{unread > 0 ? t('inbox.unreadCount', { count: unread }) : t('inbox.allCaughtUp')}</p>
          </div>
          <div className="ib-head-acts">
            {unread > 0 && <button type="button" className="cx-btn cx-btn-line" onClick={() => markAllRead()}>{t('inbox.markAllRead')}</button>}
            <Link to="/support" className="cx-btn cx-btn-dark"><MessageCircle size={14} aria-hidden="true" /> {t('inbox.messageUs')}</Link>
          </div>
        </header>

        <div className="ib-panes">
          <div className="ib-list-pane">
            <div className="ib-chips" role="tablist" aria-label={t('inbox.show')}>
              {GROUPS.filter(([key]) => key === "all" || key === group || counts[key] > 0).map(([key, labelKey]) => (
                <button key={key} type="button" role="tab" aria-selected={group === key} onClick={() => set({ filter: key === "all" ? null : key })}>{t(labelKey)}<span>{counts[key]}</span></button>
              ))}
            </div>
            <div className="ib-scroll">
            {days.length === 0 ? (
              <div className="ib-empty">
                <InboxIcon size={20} />
                <strong>{messages.length === 0 ? t('inbox.yourInboxEmpty') : t('inbox.nothingHere')}</strong>
                <span>{t('inbox.emptyBody')}</span>
                {messages.length > 0 && <button type="button" className="cx-btn cx-btn-line cx-btn-sm" onClick={() => set({ filter: null })}>{t('inbox.showEverything')}</button>}
              </div>
            ) : days.map((day) => (
              <section key={day.title} aria-label={day.title}>
                <h2 className="ib-day">{day.title}</h2>
                <ul className="ib-list">
                  {day.rows.map((m) => {
                    return (
                      <li key={m.id}>
                        <button type="button" className="ib-row" aria-current={m.id === open?.id || undefined} data-unread={!m.read || undefined} onClick={() => select(m)}>
                          <Avatar m={m} />
                          <span className="ib-row-main">
                            <span className="ib-row-title">{m.title}</span>
                            <span className="ib-row-body">{m.body}</span>
                          </span>
                          <span className="ib-row-side"><time dateTime={m.createdAt}>{when(m.createdAt)}</time>{!m.read && <i className="ib-dot" aria-label={t('inbox.unread')} />}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
            </div>
            {items.length > 0 && <button type="button" className="ib-clear" onClick={() => setClearConfirmOpen(true)}>{t('inbox.clearInbox')}</button>}
          </div>

          <div className="ib-detail-pane">
            {open ? (
              <Detail m={open} onBack={() => set({ m: null })} onDelete={open.synthetic ? undefined : () => { remove(open.id); set({ m: null }); }} />
            ) : (
              <div className="ib-none"><InboxIcon size={22} /><span>{shown.length ? t('inbox.selectMessage') : t('inbox.noMessagesView')}</span></div>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog open={clearConfirmOpen} onOpenChange={setClearConfirmOpen} title={t('inbox.deleteAllTitle')} description={t('inbox.deleteAllBody')} confirmLabel={t('inbox.clearAll')} tone="danger" onConfirm={clearAll} />
    </div>
  );
}
