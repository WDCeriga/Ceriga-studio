/** Rules behind the factory's order page: which tabs it has, which opens first, and the steps along the top. No React, no requests. */
import { screenColourName } from '../data/colourReferences';
import type { UserOrder } from '../data/userOrders';
import { ORDER_SIZE_KEYS } from '../data/builderSteps';
import { designSummary } from './designSummary';
import type { BoardFact, BoardOrder, Stage } from './ordersBoard';

export type OrderTab = 'overview' | 'quote' | 'production' | 'materials' | 'qc' | 'shipping' | 'messages' | 'files';
export const orderTabHref = (id: string, tab?: OrderTab) => '/manufacturer/orders/' + id + (tab ? '?tab=' + tab : '');

/** A quotation request shared with several factories has no production, checks or delivery for this factory yet. */
/** Materials only appears when the factory tracks stock (Settings → Materials & stock). */
export function orderTabs(order: Pick<BoardOrder, 'comparison'>, permissions: string[], extra: { materials?: boolean } = {}): OrderTab[] {
  return (['overview', 'quote', ...(order.comparison ? [] : ['production']), ...(extra.materials ? ['materials'] : []), ...(order.comparison ? [] : ['qc', 'shipping']), 'messages', 'files'] as OrderTab[])
    .filter(tab => (tab !== 'quote' || permissions.includes('quote')) && (tab !== 'messages' || permissions.includes('messages')));
}
const STAGE_TAB: Partial<Record<Stage, OrderTab>> = { quote: 'quote', sample: 'production', bulk: 'production', qc: 'qc', shipping: 'shipping', delivered: 'shipping' };
/** Opens on the tab the order is waiting on, unless the address names one this person may see. */
export function openingTab(order: Pick<BoardOrder, 'group' | 'released' | 'comparison'>, permissions: string[], asked?: string | null): OrderTab {
  const tabs = orderTabs(order, permissions);
  if (asked && tabs.includes(asked as OrderTab)) return asked as OrderTab;
  const tab = STAGE_TAB[order.group];
  return tab && tabs.includes(tab) ? tab : 'overview';
}

export type OrderStep = { key: 'quote' | 'approval' | 'sample' | 'bulk' | 'qc' | 'shipping' | 'delivered'; state: 'done' | 'now' | 'next'; note: string | null; date: string | null };
const REACHED: Record<Stage, number> = { quote: 0, approval: 1, sample: 2, bulk: 2, qc: 3, shipping: 4, delivered: 6, declined: 0 };
/** One order makes either samples or a bulk run, so the making step is named after the run the client chose. */
export function orderSteps(order: BoardOrder, full?: Pick<UserOrder, 'productionReleasedAt' | 'dueQuoteBy'>): OrderStep[] {
  const at = REACHED[order.group];
  const step = (key: OrderStep['key'], index: number, done: [string, string | null | undefined], open: [string, string | null | undefined]): OrderStep => {
    const state = at > index ? 'done' : at === index && order.group !== 'declined' ? 'now' : 'next';
    const [note, date] = state === 'done' ? done : open;
    return { key, state, note: date ? note : null, date: date ?? null };
  };
  return [
    step('quote', 0, ['sentOn', order.quotedAt], order.quotedAt && order.owner !== 'factory' ? ['sentOn', order.quotedAt] : ['dueOn', full?.dueQuoteBy ?? (at === 0 ? order.due : null)]),
    step('approval', 1, ['releasedOn', full?.productionReleasedAt], ['', null]),
    step(order.run === 'sample' ? 'sample' : 'bulk', 2, ['', null], ['dueOn', order.released ? order.due : null]),
    step('qc', 3, ['', null], ['', null]),
    step('shipping', 4, ['', null], ['shipBy', order.released && at < 4 ? order.due : null]),
    step('delivered', 5, ['deliveredOn', order.completedAt], ['', null]),
  ];
}

/** Used when the orders list cannot supply the order, for example while somebody's list is locked to another stage. */
export function factFromOrder(order: UserOrder, comparison = false): BoardFact {
  const units = orderUnits(order);
  return {
    id: order.id, kind: order.kind, title: order.productName, garment: order.garmentType, colour: order.specifications?.colorName ?? null,
    units: units ? String(units) : null, run: selectedRun(order)?.kind ?? 'options', status: order.status, factoryStatus: order.factoryStatus ?? null,
    qcStatus: order.qcStatus ?? null, released: Boolean(order.productionReleasedAt), stage: null, progressAt: null, delayed: false,
    due: order.productionReleasedAt ? null : order.dueQuoteBy ?? null, createdAt: order.orderDate, updatedAt: null, completedAt: order.completedAt ?? null,
    starred: false, viewedAt: null, mine: false, lastAction: null, lastActionAt: null, ref: null, client: null,
    reason: order.factoryStatus === 'clarifying' ? order.factoryRejectReason ?? null : null, quotedAt: order.quotedAt ?? null, comparison,
  };
}

type Run = NonNullable<UserOrder['orderQuantities']>['sample'] | NonNullable<UserOrder['orderQuantities']>['bulkRuns'][number];
type Quantities = Pick<UserOrder, 'orderQuantities'>;
const runs = (order: Quantities): Run[] => order.orderQuantities?.sample ? [order.orderQuantities.sample, ...(order.orderQuantities.bulkRuns ?? [])] : [];
const total = (run: Run) => run.targetTotal ?? Object.values(run.bySize ?? {}).reduce((sum, count) => sum + (count ?? 0), 0);
const selectedRun = (order: UserOrder): Run | undefined => runs(order).find(run => run.id === order.selectedPriceOptionId);
export const orderUnits = (order: UserOrder): number | null => { const run = selectedRun(order); return run ? total(run) : null; };
/** Sizes of the run being made, or the size range of every requested run before one is chosen. */
export function orderSizes(order: UserOrder): { size: string; count: number | null }[] {
  const chosen = selectedRun(order), all = chosen ? [chosen] : runs(order);
  return ORDER_SIZE_KEYS.filter(size => all.some(run => (run.bySize?.[size] ?? 0) > 0))
    .map(size => ({ size: size.toUpperCase(), count: chosen ? chosen.bySize?.[size] ?? 0 : null }));
}
export function requestedUnits(order: Quantities) {
  return { sample: runs(order).filter(run => run.kind === 'sample').map(total)[0] ?? 0, bulk: runs(order).filter(run => run.kind === 'bulk').map(total).filter(Boolean) };
}

/** Every run the client asked for, samples first, leaving out runs without a quantity. */
export const requestedRuns = (order: Quantities) => runs(order).map(run => ({ id: run.id, kind: run.kind, total: total(run) ?? 0, bySize: run.bySize ?? {} })).filter(run => run.total > 0);

/** The factory's own record with one client, counted from the orders it can already see. */
export function clientRecord(orders: BoardFact[], client: string | null | undefined, except: string) {
  if (!client) return null;
  const others = orders.filter(order => order.client === client && order.id !== except);
  const quoted = others.filter(order => order.quotedAt);
  const won = quoted.filter(order => order.released || ['paid', 'processing', 'shipping', 'completed', 'ready'].includes(order.status));
  return { orders: others.length, quotes: quoted.length, accepted: won.length, delivered: others.filter(order => ['completed', 'ready'].includes(order.status)).length };
}

/** Spare units this month, or null when the factory has not set its capacity. */
export function spareCapacity(performance: { capacity: number | null; bookedUnits: number } | null | undefined, wanted: number) {
  if (!performance?.capacity || performance.capacity <= 0) return null;
  const left = Math.max(0, performance.capacity - performance.bookedUnits);
  return { left, booked: Math.min(999, Math.round(performance.bookedUnits / performance.capacity * 100)), fits: wanted <= left };
}
export const addDays = (days: number, from = Date.now()) => new Date(from + days * 86_400_000).toISOString();

type Spec = Record<string, unknown>;
const object = (value: unknown): Spec => value && typeof value === 'object' && !Array.isArray(value) ? value as Spec : {};
/** The readable names inside a specification value, whichever shape that version of the tech pack used. */
function names(value: unknown, keys: string[]): string[] {
  if (typeof value === 'string' || typeof value === 'number') return String(value).trim() ? [String(value).trim()] : [];
  if (Array.isArray(value)) return value.flatMap(item => names(item, keys));
  const item = object(value), key = keys.find(name => typeof item[name] === 'string' && (item[name] as string).trim());
  return key ? [String(item[key]).trim()] : [];
}
/** A bare colour code also says which colour it is, when it is close to one we know. */
const namedColour = (value: string) => { const name = /^#[0-9a-f]{6}$/i.test(value) ? screenColourName(value) : ''; return name ? `${name} ${value.toUpperCase()}` : value; };
const unique = (values: string[]) => [...new Set(values)];
/** The few facts of a tech pack the order page repeats beside the work. `name` turns an option id into its name. */
export function specSummary(specs: Spec, name: (id: string) => string) {
  const first = (...values: string[][]) => unique((values.find(list => list.length) ?? []).map(name));
  // Studio orders keep most choices inside the saved design.
  const design = designSummary(specs), weight = names(specs.gsm, [])[0];
  const fabric = first(names(specs.fabricType, ['name', 'label', 'type']), names(specs.fabric, ['name', 'label', 'type']), names(specs.materials, ['name', 'label', 'type']), design.fabric);
  return {
    fabric: [...fabric, ...(weight ? [/gsm/i.test(weight) ? weight : weight + ' gsm'] : [])],
    colours: first(names(specs.colours, ['name', 'label', 'colorName', 'pantone', 'hex']), names(specs.colorName, []), names(specs.colour, ['name', 'label']), names(specs.color, [])).map(namedColour),
    decoration: first(names(specs.decoration, ['printMethod', 'method', 'type']), names(specs.printing, ['printMethod', 'method', 'type']), names(specs.embroidery, ['method', 'type']), design.methods),
    packaging: first(names(specs.packagingType, ['name', 'label', 'type']), names(specs.packaging, ['packagingType', 'type', 'name', 'label'])),
  };
}
