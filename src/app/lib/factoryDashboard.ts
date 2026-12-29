/** Factory dashboard (Figma "Dashboard · MF · Premium"): pure sums over the facts the other factory pages already load. */
import { byUrgency, isActive, needsCheckIn, type BoardOrder } from './ordersBoard';
import { addDays, daysBetween, factoryLoad, unitsBetween, weekStart, type FactoryFacts, type Plan, type PlannedOrder, type StageKey } from '../../../supabase/functions/_shared/schedulePlanner';
import { activeAt, confirmedIn, earnings, factoryScore, isOverdue, type FactoryPayout, type FactoryReport } from './factoryStatisticsV2';
import { lastMonths, monthKey, type Convert } from './statisticsV2';
import { materialName, runsOut, type Holding, type Stock, type StockPlan } from './materials';
import type { HubThread } from './chatHub';

const DAY = 864e5;
const overlaps = (from: string, to: string, start: string, end: string) => from <= end && to >= start;
export type Tone = 'bad' | 'warn' | 'good' | 'calm';

// ---------------------------------------------------------------- Orders
/** Being made: released to the factory, not yet handed to the courier. */
export const making = (orders: BoardOrder[]) => orders.filter(order => isActive(order) && order.released && order.owner !== 'courier').sort(byUrgency);
export const unitCount = (orders: BoardOrder[]) => orders.reduce((sum, order) => sum + (Number(order.units) || 0), 0);
export const dueThisWeek = (orders: BoardOrder[]) => orders.filter(order => order.days !== null && order.days >= 0 && order.days <= 7);
export const lateOnes = (orders: BoardOrder[]) => orders.filter(order => order.days !== null && order.days < 0);
/** Orders due in each of the next weeks; work already late counts in the first. */
export const dueByWeek = (orders: BoardOrder[], weeks = 6) => Array.from({ length: weeks }, (_, week) => orders.filter(order => order.days !== null && Math.max(0, Math.floor(order.days / 7)) === week).length);

/** Six steps on the floor: preparation, cutting and sewing, finishing, quality check, Ceriga's review, ready to ship. */
const STEPS = ['preparation', 'cutting_sewing', 'finishing', 'quality_control', 'qcReview', 'readyShip'];
export const STEP_COUNT = STEPS.length;
export const floorStep = (order: BoardOrder) => order.where === 'qcFix' ? 4 : STEPS.indexOf(order.where) + 1;

export type Task = { kind: 'order'; id: string; order: BoardOrder; action: string; href: string; tone: Tone } | { kind: 'chat'; id: string; thread: HubThread; tone: Tone };
/** What the factory can do now: its own steps, orders without an update this week, and messages from Ceriga nobody has read. */
export function tasks(orders: BoardOrder[], threads: HubThread[], permissions: string[], now = Date.now()): Task[] {
  const tone = (order: BoardOrder): Tone => order.days !== null && order.days < 0 ? 'bad' : order.days !== null && order.days <= 2 ? 'warn' : 'calm';
  const mine = orders.filter(order => isActive(order) && (order.task !== null || permissions.includes('production') && needsCheckIn(order, now))).sort(byUrgency)
    .map((order): Task => ({ kind: 'order', id: order.id, order, action: order.task ? order.action : 'sendUpdate', href: order.href, tone: tone(order) }));
  const chats = threads.filter(thread => thread.section === 'ceriga' && thread.unread > 0 && !thread.archived && !thread.muted).map((thread): Task => ({ kind: 'chat', id: thread.id, thread, tone: 'calm' }));
  // Late and nearly due work first, then questions, then the rest.
  const urgent = mine.filter(task => task.tone !== 'calm');
  return [...urgent, ...chats, ...mine.filter(task => task.tone === 'calm')];
}

export type Status = { tone: Tone; key: string; values?: Record<string, unknown> };
/** One short reason per order, the most serious first. */
export function orderStatus(order: BoardOrder, short: Set<string>): Status {
  if (order.days !== null && order.days < 0) return { tone: 'bad', key: 'daysLate', values: { count: -order.days } };
  if (order.where === 'qcFix') return { tone: 'bad', key: 'qcChanges' };
  const slip = order.expected && order.due ? daysBetween(order.due, order.expected) : 0;
  if (slip > 0) return { tone: 'warn', key: 'slips', values: { count: slip } };
  if (short.has(order.id)) return { tone: 'warn', key: 'materialShort' };
  if (order.delayed) return { tone: 'warn', key: 'delayed' };
  if (order.owner === 'ceriga') return { tone: 'calm', key: 'withCeriga' };
  if (order.owner === 'brand') return { tone: 'calm', key: 'withBrand' };
  if (order.quietDays >= 7) return { tone: 'warn', key: 'noUpdate' };
  return order.health === 'risk' ? { tone: 'warn', key: 'dueSoon' } : { tone: 'good', key: 'onTrack' };
}

// ---------------------------------------------------------------- Schedule
/** This month, or the next one in its last ten days, when there is little of this one left to plan. Past days are left out. */
export function loadPeriod(today: string) {
  const [year, month] = today.split('-').map(Number), end = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  if (daysBetween(today, end) >= 10) return { from: today, to: end };
  return { from: addDays(end, 1), to: new Date(Date.UTC(year, month + 1, 0)).toISOString().slice(0, 10) };
}
export function lineLoad(facts: FactoryFacts, plan: Plan) {
  const { from, to } = loadPeriod(facts.today), units = unitsBetween(facts, plan, from, to), monday = weekStart(facts.today);
  const lines = plan.resources.filter(item => item.area === 'sewing').map(item => { const load = plan.load(item.id, from, to); return { name: item.line?.name ?? null, percent: load.available > 0 ? Math.round(load.booked / load.available * 100) : null }; });
  const busiest = lines.filter(line => line.percent !== null).sort((a, b) => b.percent! - a.percent!)[0] ?? null;
  return { from, percent: factoryLoad(plan, from, to), possible: units.possible, busiest,
    weeks: Array.from({ length: 6 }, (_, index) => { const start = addDays(monday, index * 7); return factoryLoad(plan, index ? start : facts.today, addDays(start, 6)) ?? 0; }) };
}

export type Floor = { id: string; name: string | null; order: PlannedOrder | null; stage: StageKey | null; done: number; target: number };
/** Today on each sewing line. */
export function onTheFloor(facts: FactoryFacts, plan: Plan): Floor[] {
  const day = facts.today;
  return plan.resources.filter(item => item.area === 'sewing').flatMap((item): Floor[] => {
    const jobs = plan.orders.filter(order => !order.tentative).flatMap(order => order.stages.filter(stage => stage.key === 'sewing' && !stage.done && overlaps(stage.start, stage.end, day, day) && (stage.lineId ?? 'factory') === item.id).map((stage): Floor => ({
      id: item.id + order.key, name: item.line?.name ?? null, order, stage: stage.key, target: plan.target(order.key, 'sewing', day), done: order.fact.progress.find(row => row.stage === 'sewing' && row.on === day)?.done ?? 0,
    })));
    return jobs.length ? jobs : [{ id: item.id, name: item.line?.name ?? null, order: null, stage: null, done: 0, target: 0 }];
  });
}
export const lineNames = (plan: Plan) => new Map(plan.orders.filter(order => order.id && order.lineId).map(order => [order.id!, plan.resources.find(item => item.id === order.lineId)?.line?.name ?? '']));

export type WeekItem = { on: string; kind: 'due' | 'ships' | 'supply' | 'event' | 'closed'; name: string; key: string };
export function thisWeek(facts: FactoryFacts, plan: Plan, stock: Stock | null): WeekItem[] {
  const from = facts.today, to = addDays(from, 7), materialOf = (id: string | null) => { const found = stock?.materials.find(row => row.id === id); return found && materialName(found); }, inside = (day: string | null): day is string => !!day && day >= from && day <= to, items: WeekItem[] = [];
  for (const order of plan.orders.filter(row => !row.tentative)) {
    if (inside(order.due)) items.push({ on: order.due, kind: 'due', name: order.fact.name ?? '', key: 'd' + order.key });
    if (inside(order.finish) && order.finish !== order.due) items.push({ on: order.finish, kind: 'ships', name: order.fact.name ?? '', key: 's' + order.key });
  }
  for (const event of facts.events) if (event.kind !== 'pencil' && inside(event.on)) items.push({ on: event.on, kind: 'event', name: event.title, key: event.id });
  for (const closed of facts.closures) if (overlaps(closed.start, closed.end, from, to)) items.push({ on: closed.start < from ? from : closed.start, kind: 'closed', name: closed.reason, key: closed.id });
  if (stock?.tracking) for (const supply of stock.supplies) if (!supply.receivedOn && inside(supply.on)) items.push({ on: supply.on, kind: 'supply', name: supply.name || (materialOf(supply.materialId) ?? ''), key: supply.id });
  return items.sort((a, b) => a.on.localeCompare(b.on));
}

// ---------------------------------------------------------------- Money and score
/** Sum in one currency. Undefined when an amount has no exchange rate, so a missing rate never reads as less money. */
function sum(rows: FactoryPayout[], convert: Convert): number | undefined {
  let total = 0;
  for (const row of rows) { const value = convert(row.cents, row.currency); if (value === undefined) return undefined; total += value; }
  return total;
}
export function owed(payouts: FactoryPayout[], convert: Convert, now = Date.now()) {
  const pending = payouts.filter(row => row.status === 'pending'), today = new Date(now).toISOString().slice(0, 10);
  return { count: pending.length, cents: sum(pending, convert), overdue: pending.filter(row => isOverdue(row, now)).length,
    next: pending.map(row => row.expectedOn).filter((on): on is string => !!on && on >= today).sort()[0] ?? null,
    history: lastMonths(now, 6).map(key => sum(payouts.filter(row => row.status === 'received' && row.receivedAt?.slice(0, 7) === key), convert) ?? 0) };
}
/** Confirmed orders this month against the same number of days last month, so a part month is never compared with a whole one. */
export function monthEarnings(report: FactoryReport, convert: Convert, now = Date.now()) {
  const date = new Date(now), start = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1), before = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 1, 1);
  const current = earnings(confirmedIn(report.orders, start, now + 1), convert), last = earnings(confirmedIn(report.orders, before, Math.min(start, before + (now - start))), convert);
  const months = lastMonths(now, 6);
  return { cents: current.missing ? undefined : current.cents, change: !current.missing && !last.missing && last.cents > 0 ? Math.round((current.cents - last.cents) / last.cents * 100) : null, previous: new Date(before).toISOString().slice(0, 10),
    history: months.map(key => earnings(report.orders.filter(order => order.confirmedAt && monthKey(Date.parse(order.confirmedAt)) === key), convert).cents) };
}
export function rating(report: FactoryReport, now = Date.now()) {
  const at = (end: number) => factoryScore(report, report.orders, end - 90 * DAY, end), score = at(now);
  const past = [150, 120, 90, 60, 30].map(days => at(now - days * DAY).score);
  return { score: score.score, onTime: score.onTime, history: score.score !== null && past.every(value => value !== null) ? [...past, score.score] as number[] : [] };
}
export const activeHistory = (report: FactoryReport, now = Date.now()) => Array.from({ length: 8 }, (_, index) => activeAt(report.orders, now - (7 - index) * 7 * DAY, now).length);

// ---------------------------------------------------------------- Stock
export type StockRow = { holding: Holding; tone: Tone; runsOut: string | null; neededBy: string | null };
/** Materials to look at first: missing, waiting for a delivery, low, then whatever runs out soonest. */
export function stockRows(stock: Stock, plan: StockPlan): StockRow[] {
  const order = { short: 0, onOrder: 1, low: 2, ok: 3 };
  return [...plan.holdings.values()].map((holding): StockRow => ({ holding, tone: holding.status === 'short' ? 'bad' : holding.status === 'ok' ? 'good' : 'warn', runsOut: runsOut(stock, holding.material),
    neededBy: holding.needs.find(need => need.status === 'short')?.order.name ?? null }))
    .sort((a, b) => order[a.holding.status] - order[b.holding.status] || (a.runsOut ?? '9999').localeCompare(b.runsOut ?? '9999') || a.holding.material.name.localeCompare(b.holding.material.name));
}
export const shortOrders = (plan: StockPlan | null) => new Set((plan?.short ?? []).map(order => order.id).filter((id): id is string => !!id));

/** Points for a 48 by 18 line, or nothing when there is no movement to show. */
export function sparkline(values: number[], width = 48, height = 18): string {
  if (values.length < 2 || values.every(value => value === 0)) return '';
  const low = Math.min(...values), range = Math.max(...values) - low || 1;
  return values.map((value, index) => `${(1 + index * (width - 2) / (values.length - 1)).toFixed(1)},${(height - 2 - (value - low) / range * (height - 4)).toFixed(1)}`).join(' ');
}
export const greetingKey = (hour: number) => hour < 5 ? 'evening' : hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
