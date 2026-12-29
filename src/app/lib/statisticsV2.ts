/** Superadmin Statistics v2: the report returned by admin_statistics_v2 and the pure sums the tabs use. */
export type Cur = 'EUR' | 'USD' | 'GBP';
export type OrderType = 'techpack' | 'custom' | 'both';
export type OrderFact = {
  id: string; name: string | null; created: string; status: string; type: OrderType; garment: string | null;
  factory: string | null; brand: string | null; country: string | null; currency: Cur | null;
  price: number | null; ship: number | null; fees: number | null; markup: number | null; sample: boolean; units: number | null;
  paid: number; paidAt: string | null; offerAt: string | null; expiresAt: string | null; dueOn: string | null; dispatchedAt: string | null;
  quoteH: number | null; acceptH: number | null; prodH: number | null; qcH: number | null; shipH: number | null; leadH: number | null;
  onTime: boolean | null; qcRounds: number; qcResult: string | null;
};
export type Role = 'brand' | 'manufacturer' | 'factory_worker' | 'team';
export type UserFact = { id: string; created: string; lastActive: string | null; role: Role; name: string; country: string | null; teamSize: number; onboarded: boolean; steps: Record<string, boolean> };
export type FactoryFact = { id: string; name: string; capacity: number | null; moq: number | null; status: string; replyH: number | null; requests: number; declined: number };
type Period<T> = { cur: T | null; prev: T | null };
type Funnel = { signed: number; onboarded: number; designed: number; quoted: number; checkout: number; paid: number };
type Waiting = { count: number; oldest: string | null };
type Review = { medianH: number | null; slowH: number | null; count: number };
export type V2Report = {
  days: number; generatedAt: string; since: string; previousSince: string;
  orders: OrderFact[]; users: UserFact[]; factories: FactoryFact[];
  money: { adjustments: { order: string; kind: 'refund' | 'chargeback'; cents: number; currency: Cur; on: string; reason: string | null }[]; payouts: { currency: Cur; cents: number; status: 'received' | 'pending'; count: number }[] };
  qc: { defects: { title: string; count: number }[]; passed: number; failed: number };
  usage: {
    cur: { users: number; sessions: number; median: number | null }; prev: { users: number; sessions: number; median: number | null };
    back: Period<{ users: number; returned: number }>; funnel: Period<Funnel>;
    devices: { device: string; sessions: number; median: number | null }[]; hours: number[];
    combos: { main: string; second: string; designs: number }[]; singles: { colour: string; designs: number }[]; designs: number;
    cohorts: { week: string; people: number; retained: number[] }[]; failures: { artwork: number; techpack: number };
  };
  support: { chats: number; firstReplyMin: number | null; solvedFirst: number; topics: { topic: string; count: number }[]; response: { channel: string; medianMin: number | null; slowMin: number | null; count: number }[] };
  team: {
    cur: { done: number; avgCloseDays: number | null }; prev: { done: number; avgCloseDays: number | null }; overdue: number; open: number;
    people: { id: string; name: string; open: number; done: number; overdue: number; avgClose: number | null }[];
    weeks: { week: string; done: number }[]; kinds: { orders: number; factories: number; support: number; admin: number };
    repeating: number; blocked: number; weekdays: number[]; quoteReview: Review; qcReview: Review;
    waiting: { quotes: Waiting; qc: Waiting; factories: Waiting; changes: Waiting };
  };
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** Shape check so a broken response shows an error rather than wrong figures. */
export function validV2(data: unknown): data is V2Report {
  if (!isObj(data)) return false;
  const u = data.usage, tm = data.team, m = data.money, q = data.qc, s = data.support;
  return typeof data.generatedAt === 'string' && typeof data.since === 'string' && typeof data.previousSince === 'string'
    && ['orders', 'users', 'factories'].every(k => Array.isArray(data[k]))
    && isObj(u) && isObj(u.cur) && Array.isArray(u.hours) && Array.isArray(u.devices) && Array.isArray(u.cohorts) && Array.isArray(u.combos) && isObj(u.failures)
    && isObj(tm) && Array.isArray(tm.people) && Array.isArray(tm.weeks) && Array.isArray(tm.weekdays) && isObj(tm.waiting)
    && isObj(m) && Array.isArray(m.adjustments) && Array.isArray(m.payouts) && isObj(q) && Array.isArray(q.defects) && isObj(s) && Array.isArray(s.response);
}

export const at = (iso: string | null | undefined) => iso ? Date.parse(iso) : NaN;
export const within = (iso: string | null | undefined, from: number, to: number) => { const v = at(iso); return v >= from && v < to; };
export function median(values: (number | null | undefined)[]): number | null {
  const xs = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  if (!xs.length) return null;
  const mid = Math.floor(xs.length / 2);
  return xs.length % 2 ? xs[mid] : (xs[mid - 1] + xs[mid]) / 2;
}
export function quantile(values: (number | null | undefined)[], q: number): number | null {
  const xs = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  if (!xs.length) return null;
  return xs[Math.min(xs.length - 1, Math.max(0, Math.ceil(q * xs.length) - 1))];
}
export const share = (part: number, whole: number) => whole > 0 ? (part / whole) * 100 : 0;

export type Filters = { garment: string; type: string; factory: string; country: string };
export const NO_FILTERS: Filters = { garment: '', type: '', factory: '', country: '' };
export const filterOrders = (orders: OrderFact[], f: Filters) => orders.filter(o =>
  (!f.garment || o.garment === f.garment) && (!f.type || o.type === f.type) && (!f.factory || o.factory === f.factory) && (!f.country || o.country === f.country));

/** Converts one amount to the display currency; undefined when the rate is missing. */
export type Convert = (cents: number, currency: Cur) => number | undefined;
export type Economics = { revenue: number; factory: number; shipFees: number; profit: number; costKnown: boolean };
/** Customer price split into factory cost, shipping and fees, and Ceriga's markup, in the display currency. */
export function economics(o: OrderFact, convert: Convert): Economics | null {
  if (!o.currency) return null;
  const price = o.price ?? (o.paid > 0 ? o.paid : null);
  if (price == null) return null;
  const revenue = convert(price, o.currency);
  if (revenue === undefined) return null;
  if (o.markup == null) return { revenue, factory: 0, shipFees: 0, profit: 0, costKnown: false };
  const shipFees = convert((o.ship ?? 0) + (o.fees ?? 0), o.currency) ?? 0, profit = convert(o.markup, o.currency) ?? 0;
  return { revenue, factory: Math.max(0, revenue - shipFees - profit), shipFees, profit, costKnown: true };
}
export type Totals = Economics & { orders: number; knownRevenue: number; margin: number | null; missing: number };
/** Sums for paid orders; margin uses only orders whose costs are recorded. */
export function totals(orders: OrderFact[], convert: Convert): Totals {
  const t: Totals = { revenue: 0, factory: 0, shipFees: 0, profit: 0, costKnown: true, orders: 0, knownRevenue: 0, margin: null, missing: 0 };
  for (const o of orders) {
    const e = economics(o, convert); if (!e) { if (o.currency && (o.price != null || o.paid > 0)) t.missing++; continue; }
    t.orders++; t.revenue += e.revenue;
    if (e.costKnown) { t.knownRevenue += e.revenue; t.factory += e.factory; t.shipFees += e.shipFees; t.profit += e.profit; } else t.costKnown = false;
  }
  t.margin = t.knownRevenue > 0 ? share(t.profit, t.knownRevenue) : null;
  return t;
}
/** Brands whose first sample was followed by a bulk (non-sample) production order. */
export function sampleToBulk(orders: OrderFact[], from: number, to: number) {
  const samples = orders.filter(o => o.sample && o.brand && within(o.created, from, to));
  const brands = [...new Set(samples.map(o => o.brand as string))];
  const converted = brands.filter(b => {
    const first = Math.min(...samples.filter(o => o.brand === b).map(o => at(o.created)));
    return orders.some(o => o.brand === b && !o.sample && o.type !== 'techpack' && at(o.created) > first);
  });
  return brands.length ? share(converted.length, brands.length) : null;
}
/** Balance still owed on an order that has been offered to the customer. */
export const balanceOf = (o: OrderFact) => o.price != null && (o.offerAt || o.paid > 0) && o.price > o.paid ? o.price - o.paid : 0;
export const monthKey = (ms: number) => { const d = new Date(ms); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0'); };
export function lastMonths(endMs: number, count = 12) {
  const end = new Date(endMs), keys: string[] = [];
  for (let i = count - 1; i >= 0; i--) keys.push(monthKey(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - i, 1)));
  return keys;
}
/** Hours → days with one decimal. */
export const days = (hours: number | null | undefined) => hours == null ? null : Math.round(hours / 2.4) / 10;
export function csv(rows: (string | number | null | undefined)[][]) {
  // Text starting with = + - @ is prefixed so spreadsheets never run it as a formula.
  return rows.map(r => r.map(v => { let s = v == null ? '' : String(v); if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\n');
}

/** Financial → Subscriptions (admin_subscription_statistics). Kept apart from order revenue; `mode` says whether the payments are real. */
export type SubscriptionStats = { mode: 'live' | 'test' | 'none'; plans: { name: string; priceCents: number; currency: string; subscribers: number }[]; topups: number; requests: number; creditsUsed: number };
export const validSubscriptions = (v: unknown): v is SubscriptionStats => {
  const s = v as SubscriptionStats | null;
  return !!s && ['live', 'test', 'none'].includes(s.mode) && Array.isArray(s.plans) && [s.topups, s.requests, s.creditsUsed].every(n => Number.isSafeInteger(n) && n >= 0);
};
