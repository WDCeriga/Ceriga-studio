import { BackButton } from '../components/ui/BackButton';
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ArrowRight, BadgeCheck, CalendarClock, Camera, CircleAlert, CreditCard, Inbox as InboxIcon, MessageCircle, PackageCheck, Scissors, Sparkles, Tag, Trash2, Truck } from "lucide-react";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { OrderArt, StatusBadge, orderTint } from "../components/studio/OrderArt";
import { OrderRun } from "../components/studio/OrderRun";
import { useNotifications } from "../contexts/NotificationsContext";
import { type AppNotification, type NotificationCategory } from "../data/notifications";
import { checkoutPath, formatPriceValidUntil, useUserOrders, type UserOrder } from "../data/userOrders";
import { euro, orderNextStep } from "../lib/appOverview";
import { orderReference } from "../lib/factoryOrderHistory";
import { RETURN_STATE } from "../lib/navigation";
import { useIsPhone } from "../components/brand/Overlay";
import { useCerigaTranslation, type TranslationKey } from '../i18n/i18n';
import "../../styles/inbox.css";

type Group = "all" | "orders" | "quotes" | "support" | "system";
const GROUPS: [Group, TranslationKey][] = [["all", "inbox.groupAll"], ["orders", "inbox.groupOrders"], ["quotes", "inbox.groupQuotes"], ["support", "inbox.groupCeriga"], ["system", "inbox.groupSystem"]];
const GROUP_OF: Record<NotificationCategory, Exclude<Group, "all" | "quotes">> = { order: "orders", payment: "orders", shipping: "orders", admin: "support", system: "system" };
const LEGACY: Record<string, Group> = { order: "orders", payment: "orders", shipping: "orders", admin: "support", system: "system" };
/** What happened, read from the message: each kind of update has its own icon and colour. */
const EVENTS: [RegExp, typeof Truck, string][] = [
  [/approve|confirm your order|on hold|payment due/i, CircleAlert, "red"],
  [/complete|delivered/i, PackageCheck, "green"],
  [/shipped|tracking/i, Truck, "blue"],
  [/payment/i, CreditCard, "green"],
  [/quote|pric/i, Tag, "amber"],
  [/photo/i, Camera, "violet"],
  [/schedule|date/i, CalendarClock, "amber"],
  [/sample/i, BadgeCheck, "violet"],
  [/message/i, MessageCircle, "blue"],
  [/forward|production|order/i, Scissors, "violet"],
];
const BY_CATEGORY: Record<NotificationCategory, [typeof Truck, string]> = { admin: [MessageCircle, "blue"], order: [Scissors, "violet"], payment: [CreditCard, "green"], shipping: [Truck, "blue"], system: [Sparkles, "amber"] };
function eventOf(m: Message): [typeof Truck, string] {
  if (m.quote) return [Tag, "amber"];
  const hit = m.category === "admin" || m.category === "system" ? undefined : EVENTS.find(([re]) => re.test(m.title));
  return hit ? [hit[1], hit[2]] : BY_CATEGORY[m.category];
}
function EventIcon({ m }: { m: Message }) {
  const [Icon, tone] = eventOf(m);
  return <span className="ib-ev" data-tone={tone} aria-hidden="true"><Icon strokeWidth={2} /></span>;
}

/** A message in the list: a stored notification, or a quote waiting on the customer (from the order itself). */
type Message = AppNotification & { order?: UserOrder; quote?: boolean; synthetic?: boolean };

/** Everything about one order in one place, newest first; a message about nothing in particular stands alone. */
type Thread = { key: string; order?: UserOrder; messages: Message[] };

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
  return Date.now() - d.getTime() < 48 * 36e5 ? d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** The order's garment on its colour, with what last happened in the corner; the Ceriga mark for the team. */
function Avatar({ thread }: { thread: Thread }) {
  const m = thread.messages[0];
  if (thread.order) return <span className="ib-tile" style={{ background: orderTint(thread.order) }}><OrderArt order={thread.order} /><EventIcon m={m} /></span>;
  if (m.category === "admin") {
    return <span className="ib-tile ib-mark" aria-hidden="true"><svg viewBox="0 0 32 32"><path d="M25.2 9.6A11 11 0 1 0 25.2 22.4" fill="none" stroke="currentColor" strokeWidth="4.6" strokeLinecap="round" /><circle cx="17.4" cy="16" r="3.6" fill="#e4322b" /></svg></span>;
  }
  return <span className="ib-tile ib-plain"><EventIcon m={m} /></span>;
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

function Detail({ thread, fresh, onBack, onDelete }: { thread: Thread; fresh: Set<string>; onBack: () => void; onDelete: (m: Message) => void }) {
  const { t } = useCerigaTranslation();
  const { order, messages } = thread;
  const latest = messages[0];
  const next = order ? orderNextStep(order) : null;
  const href = next?.href ?? (order ? undefined : latest.href);
  const reply = <Link to={`/support${order ? `?order=${encodeURIComponent(order.id)}` : ""}`} className="cx-btn cx-btn-line"><MessageCircle size={14} aria-hidden="true" /> {t('inbox.reply')}</Link>;
  return (
    <article className="ib-detail" aria-label={order?.productName ?? latest.title}>
      <div className="ib-detail-bar"><BackButton onClick={onBack}>{t('inbox.inbox')}</BackButton></div>
      {order ? (
        <header className="ib-hero">
          <span className="ib-hero-art" style={{ background: orderTint(order) }}><OrderArt order={order} size="lg" /></span>
          <div className="ib-hero-main">
            <div className="ib-hero-top"><div><h2>{order.productName}</h2><p>{orderReference(order.id)}</p></div>{order.kind === "tech-pack" && <StatusBadge order={order} />}</div>
            {order.kind === "production" && <OrderRun order={order} />}
            <div className="ib-acts">
              {next && order.status !== "priced" && <Link to={next.href} state={RETURN_STATE} className="cx-btn cx-btn-dark">{next.action}</Link>}
              <Link to={`/orders/${order.id}`} state={RETURN_STATE} className="cx-btn cx-btn-line">{t('ordersPage.viewOrder')} <ArrowRight size={13} aria-hidden="true" /></Link>
              {reply}
            </div>
          </div>
        </header>
      ) : (
        <header className="ib-solo"><Avatar thread={thread} /><div><h2>{latest.title}</h2><p>{latest.category === "admin" ? t('inbox.fromCerigaTeam') : t('inbox.fromCeriga')}</p></div></header>
      )}
      {order?.status === "priced" && <QuoteDetail order={order} />}
      {order && <h3 className="ib-updates">{t('inbox.updates')}</h3>}
      <ol className="ib-line" data-solo={!order || undefined}>
        {messages.map((m) => (
          <li key={m.id} data-new={fresh.has(m.id) || !m.read || undefined}>
            {order && <EventIcon m={m} />}
            <div>
              {order && <b>{m.title}</b>}
              <p>{m.body}</p>
              <time dateTime={m.createdAt}>{new Date(m.createdAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</time>
            </div>
            {!m.synthetic && <button type="button" className="ib-iconbtn" onClick={() => onDelete(m)} aria-label={t('inbox.deleteMessage')} title={t('inbox.delete')}><Trash2 size={14} /></button>}
          </li>
        ))}
      </ol>
      {!order && <div className="ib-acts">{href && <Link to={href} state={RETURN_STATE} className="cx-btn cx-btn-dark">{t('inbox.viewDetails')}</Link>}{reply}</div>}
    </article>
  );
}

/** Inbox: one row per order beside everything that happened to it. Quotes open with their prices, ready to choose. */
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

  const threads = useMemo(() => {
    const byKey = new Map<string, Thread>();
    for (const m of messages) {
      const key = m.order?.id ?? m.id, thread = byKey.get(key);
      if (thread) thread.messages.push(m); else byKey.set(key, { key, order: m.order, messages: [m] });
    }
    return [...byKey.values()];
  }, [messages]);

  const inGroup = (thread: Thread, g: Group) => g === "all" || thread.messages.some((m) => (g === "quotes" ? isQuote(m) : GROUP_OF[m.category] === g));
  const counts = Object.fromEntries(GROUPS.map(([g]) => [g, threads.filter((thread) => inGroup(thread, g)).length])) as Record<Group, number>;
  const shown = threads.filter((thread) => inGroup(thread, group));
  const days: { title: string; rows: Thread[] }[] = [];
  shown.forEach((thread) => { const title = dayTitle(thread.messages[0].createdAt, label); const last = days[days.length - 1]; if (last?.title === title) last.rows.push(thread); else days.push({ title, rows: [thread] }); });

  const unread = messages.filter((m) => !m.read).length;
  const phone = useIsPhone();
  // On wider screens the first conversation (quotes first) is shown without marking it read.
  const open = threads.find((thread) => thread.messages.some((m) => m.id === openId)) ?? (phone ? null : shown.find((thread) => thread.order?.status === "priced") ?? shown[0] ?? null);
  // What was new when the conversation was opened stays marked until another one is opened.
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const select = (thread: Thread) => {
    const unseen = thread.messages.filter((m) => !m.read);
    if (unseen.length || thread.key !== open?.key) setFresh(new Set(unseen.map((m) => m.id)));
    unseen.forEach((m) => { if (!m.synthetic) markRead(m.id); });
    set({ m: thread.messages[0].id });
  };
  const discard = (m: Message) => { remove(m.id); if (open && m.id === openId) set({ m: open.messages.find((x) => x.id !== m.id)?.id ?? null }); };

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
                  {day.rows.map((thread) => {
                    const m = thread.messages[0], fresh = thread.messages.filter((x) => !x.read).length;
                    return (
                      <li key={thread.key}>
                        <button type="button" className="ib-row" aria-current={thread.key === open?.key || undefined} data-unread={fresh > 0 || undefined} onClick={() => select(thread)}>
                          <Avatar thread={thread} />
                          <span className="ib-row-main">
                            <span className="ib-row-title">{thread.order?.productName ?? m.title}</span>
                            <span className="ib-row-body">{thread.order ? m.title : m.body}</span>
                          </span>
                          <span className="ib-row-side"><time dateTime={m.createdAt}>{when(m.createdAt)}</time>{fresh > 0 && <span className="ib-count" aria-label={t('inbox.unreadCount', { count: fresh })}>{fresh}</span>}</span>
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
              <Detail thread={open} fresh={fresh} onBack={() => set({ m: null })} onDelete={discard} />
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
