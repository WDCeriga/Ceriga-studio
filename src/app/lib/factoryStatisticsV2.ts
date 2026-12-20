/** Manufacturer Statistics: the report returned by factory_statistics_v2 and the pure sums the tabs use. */
import { at, lastMonths, median, monthKey, share, within, type Convert, type Cur } from './statisticsV2';

const DAY = 864e5;
export type FactoryOrder = {
  id: string; name: string | null; garment: string | null; kind: 'sample' | 'bulk'; client: string | null;
  created: string; status: string; confirmedAt: string | null; releasedAt: string | null; startedAt: string | null; dueAt: string | null; dispatchedAt: string | null;
  units: number | null; tracked: boolean; qcStatus: string; resample: boolean; fabric: string | null; decorations: string[]; delays: string[];
  updates: { at: string; ok: boolean }[]; updatedThisWeek: boolean; currency: Cur | null; value: number | null; cost: number | null;
};
export type FactoryQcReport = { order: string; version: number; submitted: string; reviewed: string | null; status: string; issues: boolean; reason: string | null; fixedD: number | null };
export type FactoryPayout = { order: string; currency: Cur; cents: number; status: 'pending' | 'received'; expectedOn: string | null; receivedAt: string | null };
export type FactoryMember = { id: string; name: string; role: string; roleName: string | null; orders: string[]; updates: number };
export type FactoryReport = {
  days: number; generatedAt: string; since: string; previousSince: string; financial: boolean;
  factory: { name: string | null; capacity: number | null; moq: number | null };
  orders: FactoryOrder[]; reports: FactoryQcReport[]; stages: { order: string; stage: string; at: string; planned: number; actual: number }[];
  problems: { order: string; at: string; resolved: boolean }[]; replies: { at: string; min: number; by: string | null }[];
  payouts: FactoryPayout[] | null; team: FactoryMember[] | null;
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** Shape check so a broken response shows an error rather than wrong figures. */
export function validFactoryReport(d: unknown): d is FactoryReport {
  return isObj(d) && ['generatedAt', 'since', 'previousSince'].every(k => typeof d[k] === 'string' && Number.isFinite(Date.parse(d[k] as string)))
    && typeof d.financial === 'boolean' && isObj(d.factory) && ['orders', 'reports', 'stages', 'problems', 'replies'].every(k => Array.isArray(d[k]))
    && (d.payouts === null || Array.isArray(d.payouts)) && (d.team === null || Array.isArray(d.team))
    && (d.orders as unknown[]).every(o => isObj(o) && typeof o.id === 'string' && Array.isArray(o.updates) && Array.isArray(o.decorations) && Array.isArray(o.delays));
}

export type FactoryFilters = { client: string; garment: string; kind: string };
export const NO_FACTORY_FILTERS: FactoryFilters = { client: '', garment: '', kind: '' };
export const filterFactoryOrders = (orders: FactoryOrder[], f: FactoryFilters) => orders.filter(o =>
  (!f.client || o.client === f.client) && (!f.garment || o.garment === f.garment) && (!f.kind || o.kind === f.kind));

const CLOSED = ['completed', 'cancelled', 'canceled', 'declined', 'rejected', 'refunded'];
/** In production at a moment: released to the factory and not yet dispatched. */
export const activeAt = (orders: FactoryOrder[], when: number, now: number) => orders.filter(o =>
  at(o.releasedAt) <= when && !(at(o.dispatchedAt) <= when) && (when < now || !CLOSED.includes(o.status)));
export const unitsOf = (orders: FactoryOrder[]) => orders.reduce((n, o) => n + (o.units ?? 0), 0);
export const waitingToStart = (orders: FactoryOrder[]) => orders.filter(o => (o.confirmedAt || o.releasedAt) && !o.startedAt && !o.dispatchedAt && !CLOSED.includes(o.status));

/** Share of dispatched orders that left by the promised date. Orders without a promised date are left out. */
export function onTime(orders: FactoryOrder[], from: number, to: number) {
  const sent = orders.filter(o => within(o.dispatchedAt, from, to) && o.dueAt);
  const late = sent.filter(o => at(o.dispatchedAt) > at(o.dueAt));
  return { count: sent.length, rate: sent.length ? share(sent.length - late.length, sent.length) : null,
    daysLate: late.length ? late.reduce((n, o) => n + (at(o.dispatchedAt) - at(o.dueAt)) / DAY, 0) / late.length : null };
}
/** Orders that ran late in the period: sent after the promised date, or still not sent past it. */
export const lateOrders = (orders: FactoryOrder[], from: number, to: number) => orders.filter(o => o.dueAt && (
  within(o.dispatchedAt, from, to) ? at(o.dispatchedAt) > at(o.dueAt) : !o.dispatchedAt && !CLOSED.includes(o.status) && at(o.dueAt) < to));
export function weeklyUpdates(orders: FactoryOrder[], from: number, to: number) {
  const weeks = orders.flatMap(o => o.updates.filter(u => within(u.at, from, to))), ok = weeks.filter(w => w.ok).length;
  return { total: weeks.length, missed: weeks.length - ok, rate: weeks.length ? share(ok, weeks.length) : null };
}
export function resampleRate(orders: FactoryOrder[], from: number, to: number) {
  const samples = orders.filter(o => o.kind === 'sample' && within(o.created, from, to)), again = samples.filter(o => o.resample).length;
  return { count: again, rate: samples.length ? share(again, samples.length) : null };
}

/** The first quality report of each order, once Ceriga has reviewed it. */
export const firstReviews = (reports: FactoryQcReport[], from: number, to: number) =>
  reports.filter(r => r.version === 1 && (r.status === 'approved' || r.status === 'changes_required') && within(r.reviewed, from, to));
export const passRate = (first: FactoryQcReport[]) => first.length ? share(first.filter(r => r.status === 'approved').length, first.length) : null;

export const SCORE_TARGET = 90;
export const REPLY_TARGET_MIN = 24 * 60;
/** 100 for a reply within 4 hours, falling to 0 at 48 hours. */
const replyScore = (minutes: number) => Math.max(0, Math.min(100, 100 - ((minutes / 60 - 4) * 100) / 44));
export type Score = { score: number | null; onTime: number | null; quality: number | null; updates: number | null; reply: number | null; gain: { part: 'onTime' | 'quality' | 'updates' | 'reply'; points: number } | null };
/** 40% on-time dispatch, 30% first-time QC, 15% weekly updates, 15% reply time; parts with no data are left out, and at least two are needed. */
export function factoryScore(r: Pick<FactoryReport, 'reports' | 'replies'>, orders: FactoryOrder[], from: number, to: number): Score {
  const reply = median(r.replies.filter(x => within(x.at, from, to)).map(x => x.min));
  const values = { onTime: onTime(orders, from, to).rate, quality: passRate(firstReviews(r.reports, from, to)), updates: weeklyUpdates(orders, from, to).rate, reply };
  const parts = ([['onTime', values.onTime, 40], ['quality', values.quality, 30], ['updates', values.updates, 15], ['reply', reply == null ? null : replyScore(reply), 15]] as const).filter(p => p[1] != null);
  const weight = parts.reduce((n, p) => n + p[2], 0);
  if (parts.length < 2) return { ...values, score: null, gain: null };
  const gains = parts.map(p => ({ part: p[0], points: Math.round(((100 - (p[1] as number)) * p[2]) / weight) })).sort((a, b) => b.points - a.points);
  return { ...values, score: Math.round(parts.reduce((n, p) => n + (p[1] as number) * p[2], 0) / weight), gain: gains[0].points > 0 ? gains[0] : null };
}

/** Units booked per calendar month by promised date; work already overdue counts in the current month. */
export function bookedUnits(orders: FactoryOrder[], now: number, months = 6) {
  const d = new Date(now), keys = lastMonths(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months - 1, 1), months);
  const booked = new Map(keys.map(k => [k, 0]));
  for (const o of orders) {
    if (!o.dueAt || !o.units || (!o.dispatchedAt && CLOSED.includes(o.status))) continue;
    const key = !o.dispatchedAt && at(o.dueAt) < now ? keys[0] : monthKey(at(o.dueAt));
    if (booked.has(key)) booked.set(key, booked.get(key)! + o.units);
  }
  return keys.map(key => ({ key, units: booked.get(key)! }));
}

export type Earned = { orders: number; cents: number; missing: number; costed: number; margin: number | null; uncosted: number };
/** Factory earnings on orders whose payment is verified. Margin uses only orders with complete recorded costs. */
export function earnings(orders: FactoryOrder[], convert: Convert): Earned {
  const e: Earned = { orders: 0, cents: 0, missing: 0, costed: 0, margin: null, uncosted: 0 };
  let known = 0, profit = 0;
  for (const o of orders) {
    if (o.value == null || !o.currency) continue;
    const value = convert(o.value, o.currency);
    if (value === undefined) { e.missing++; continue; }
    e.orders++; e.cents += value;
    if (o.cost == null) { e.uncosted++; continue; }
    e.costed++; known += value; profit += value - (convert(o.cost, o.currency) ?? 0);
  }
  e.margin = known > 0 ? (profit / known) * 100 : null;
  return e;
}
export const confirmedIn = (orders: FactoryOrder[], from: number, to: number) => orders.filter(o => within(o.confirmedAt, from, to));
export const yearStart = (ms: number) => Date.UTC(new Date(ms).getUTCFullYear(), 0, 1);
export function groupBy<T>(rows: T[], key: (row: T) => string | null | undefined): [string, T[]][] {
  const map = new Map<string, T[]>();
  for (const row of rows) { const k = key(row); if (k) map.set(k, [...(map.get(k) ?? []), row]); }
  return [...map].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
}
/** How often clients come back, from paid orders. */
export function clientHabits(all: FactoryOrder[], from: number, to: number) {
  const clients = groupBy(all.filter(o => o.confirmedAt && at(o.confirmedAt) < to), o => o.client).map(([code, rows]) => ({ code, times: rows.map(o => at(o.confirmedAt)).sort((a, b) => a - b) }));
  const active = clients.filter(c => c.times.some(x => x >= from)), repeat = active.filter(c => c.times.length > 1);
  const gaps = clients.flatMap(c => c.times.slice(1).map((x, i) => (x - c.times[i]) / DAY));
  return { active: active.length, rate: active.length ? share(repeat.length, active.length) : null, gap: median(gaps), returning: new Set(repeat.map(c => c.code)) };
}
/** Local calendar date of a date-only value, compared as text so time zones never move it. */
export const isOverdue = (p: FactoryPayout, now: number) => p.status === 'pending' && !!p.expectedOn && p.expectedOn < new Date(now).toISOString().slice(0, 10);
