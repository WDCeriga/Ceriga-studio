/**
 * Orders workspace logic shared by the superadmin and manufacturer Orders pages.
 * The database returns plain facts per order; this file decides the stage, health, who has the next step
 * and what that step is. No React and no requests here, so every rule can be tested on its own.
 */
import { assignHref } from './ordersLinks';

export type BoardRole = 'admin' | 'factory';
export type Stage = 'quote' | 'sample' | 'approval' | 'bulk' | 'qc' | 'shipping' | 'delivered' | 'declined';
export type Owner = 'ceriga' | 'factory' | 'brand' | 'courier' | 'none';
export type Health = 'late' | 'risk' | 'ok' | 'done';
export type TaskKind = 'quotes' | 'qc' | 'payments' | 'chasers' | 'other';
export type DueGroup = 'overdue' | 'today' | 'week' | 'later' | 'undated';
export type BoardView = 'my' | 'needs' | 'everything' | 'quotes' | 'production' | 'quality' | 'shipping';

/** One order exactly as admin_orders_board() / factory_orders_board() returns it. */
export type BoardFact = {
  id: string; kind: string; title: string; garment: string | null; colour: string | null; units: string | null; run: string | null;
  status: string; factoryStatus: string | null; qcStatus: string | null; released: boolean;
  stage: string | null; progressAt: string | null; delayed: boolean; due: string | null;
  createdAt: string; updatedAt: string | null; completedAt: string | null;
  starred: boolean; viewedAt: string | null; mine: boolean; lastAction: string | null; lastActionAt: string | null;
  // Superadmin only
  brand?: string; brandId?: string; brandEmail?: string; factory?: string | null; factoryId?: string | null;
  paid?: boolean; paymentVerified?: boolean; valueCents?: number | null; currency?: string | null; quotesAsked?: number; quotesIn?: number;
  // Factory only
  ref?: string | null; client?: string | null; returning?: boolean; productRef?: string | null; progressVersion?: number; expected?: string | null;
  /** When the factory's own schedule finishes the work. Only on factory pages, for people who may see the schedule. */
  finish?: string | null;
  reason?: string | null; quotedAt?: string | null; drafting?: boolean; priceCents?: number | null; comparison?: boolean;
};

export type OnTime = { measured: number; onTime: number };
export type BoardData = {
  orders: BoardFact[]; total: number; delivered30: number;
  view: { defaultView: BoardView | null; canSwitch: boolean; setBy?: string | null };
  onTime?: Record<string, OnTime>;
  decided?: { won: number; lost: number } | null;
  performance?: { capacity: number | null; bookedUnits: number; onTime: OnTime; replyHours: number | null } | null;
  setup?: { onboarded: boolean; status: string; capacity: boolean } | null;
};

export type BoardOrder = BoardFact & {
  group: Stage; owner: Owner; where: string; action: string; task: TaskKind | null; href: string;
  days: number | null; /** Days the work runs past the promised day. */ slip: number; health: Health; dueGroup: DueGroup; quietDays: number; garmentType: GarmentType; tint: string | null;
};

const DAY = 86_400_000;
/** Days without a production update before an order counts as quiet. Matches the weekly check-in. */
export const QUIET_DAYS = 7;
const RISK_DAYS = 2;

const startOfDay = (time: number) => { const date = new Date(time); date.setHours(0, 0, 0, 0); return date.getTime(); };
/** Whole calendar days from now until a date; negative when it has passed. */
export function daysUntil(date: string | null | undefined, now = Date.now()): number | null {
  if (!date) return null;
  const time = Date.parse(date.length === 10 ? date + 'T00:00:00' : date);
  return Number.isFinite(time) ? Math.round((startOfDay(time) - startOfDay(now)) / DAY) : null;
}
export function daysSince(date: string | null | undefined, now = Date.now()): number {
  const days = daysUntil(date, now);
  return days === null ? 0 : Math.max(0, -days);
}

export type GarmentType = 'tee' | 'hoodie' | 'jacket' | 'cap' | 'joggers' | 'shorts';
const GARMENTS: [RegExp, GarmentType][] = [
  [/short/i, 'shorts'], [/jogger|pant|trouser|legging|jean|chino/i, 'joggers'], [/cap\b|hat|beanie|snapback|trucker/i, 'cap'],
  [/jacket|coat|gilet|vest|bomber/i, 'jacket'], [/hood|sweat|crew|jumper|fleece/i, 'hoodie'],
];
export function garmentType(order: Pick<BoardFact, 'garment' | 'title'>): GarmentType {
  for (const text of [order.garment, order.title]) for (const [pattern, type] of GARMENTS) if (text && pattern.test(text)) return type;
  return 'tee';
}

export const TINTS: [string, RegExp, string][] = [
  ['black', /black|noir|negro|preto/i, '#232326'], ['white', /white|ecru|cream|natural|ivory|bone/i, '#f1ece0'], ['navy', /navy|blue/i, '#22345e'],
  ['green', /green|olive|forest|khaki|sage/i, '#3c5a3f'], ['sand', /sand|beige|brown|tan\b|camel|oat|stone/i, '#d3bd95'], ['red', /red|burgundy|maroon|wine/i, '#a52a27'],
  ['grey', /gr[ea]y|charcoal|silver|ash/i, '#7d8087'], ['lilac', /lilac|purple|lavender|violet/i, '#b9a6dd'], ['pink', /pink|rose|coral/i, '#e3a1ae'],
];
/** The colour family named on the order, when it names one we can draw. Pantone codes stay undrawn. */
export function colourTint(order: Pick<BoardFact, 'colour' | 'title'>): string | null {
  for (const text of [order.colour, order.title]) for (const [name, pattern] of TINTS) if (text && pattern.test(text)) return name;
  return null;
}

type Step = { group: Stage; owner: Owner; where: string; action: string; task?: TaskKind; href?: string; permission?: string };
const PRODUCTION_WHERE = ['preparation', 'cutting_sewing', 'finishing', 'quality_control'];

function productionGroup(order: BoardFact): Stage { return order.run === 'sample' ? 'sample' : 'bulk'; }

function adminStep(order: BoardFact, overdue: boolean, quiet: boolean): Step {
  const open = '/superadmin/orders/' + order.id, assign = assignHref(order.id);
  const done = ['completed', 'ready'].includes(order.status);
  if (order.kind === 'tech-pack') {
    if (done) return { group: 'delivered', owner: 'none', where: 'techpackReady', action: 'view' };
    if (['paid', 'processing'].includes(order.status)) return { group: 'approval', owner: 'ceriga', where: 'techpack', action: 'techpack', task: 'other' };
    return { group: 'approval', owner: 'brand', where: 'awaitPayment', action: 'view' };
  }
  if (done) return { group: 'delivered', owner: 'none', where: 'delivered', action: 'view' };
  if (order.status === 'shipping') return { group: 'shipping', owner: 'courier', where: 'inTransit', action: overdue ? 'checkDelivery' : 'view', ...(overdue && { task: 'chasers' as const }), href: open + '#current-work' };
  if (['paid', 'processing'].includes(order.status)) {
    if (!order.released) return order.paymentVerified
      ? { group: 'approval', owner: 'ceriga', where: 'waitingRelease', action: 'release', task: 'other', href: open + '#current-work' }
      : { group: 'approval', owner: 'ceriga', where: 'paymentCheck', action: 'checkPayment', task: 'payments', href: open + '#current-work' };
    const work = open + '#current-work';
    if (order.qcStatus === 'pending_review') return { group: 'qc', owner: 'ceriga', where: 'qcReview', action: 'reviewQc', task: 'qc', href: work };
    const chase = overdue || quiet ? { action: 'chaseUpdate', task: 'chasers' as const } : { action: 'view' };
    if (order.qcStatus === 'approved') return { group: 'shipping', owner: 'factory', where: 'readyShip', href: work, ...chase };
    if (order.qcStatus === 'changes_required') return { group: 'qc', owner: 'factory', where: 'qcFix', href: work, ...chase };
    if (order.stage === 'quality_control') return { group: 'qc', owner: 'factory', where: 'quality_control', href: work, ...chase };
    return { group: productionGroup(order), owner: 'factory', where: order.stage ?? 'preparation', href: work, ...chase };
  }
  if (order.status === 'priced') return overdue
    ? { group: 'approval', owner: 'ceriga', where: 'quoteExpired', action: 'renewQuote', task: 'quotes', href: open + '#quotation-review' }
    : { group: 'approval', owner: 'brand', where: 'withBrand', action: 'view' };
  if (order.status === 'admin_draft') return { group: 'quote', owner: 'ceriga', where: 'draft', action: 'finishDraft', task: 'other' };
  if (order.status === 'customer_confirmation') return { group: 'quote', owner: 'brand', where: 'confirming', action: 'view' };
  const review: Step = { group: 'quote', owner: 'ceriga', where: 'quoteReview', action: 'reviewQuote', task: 'quotes', href: open + '#quotation-review' };
  if (order.factoryStatus === 'quoted' || (order.quotesIn ?? 0) > 0) return review;
  if (order.factoryStatus === 'rejected') return { group: 'quote', owner: 'ceriga', where: 'unassigned', action: 'reassign', task: 'other', href: assign };
  if (!order.factoryId && !order.quotesAsked) return { group: 'quote', owner: 'ceriga', where: 'unassigned', action: 'assignFactory', task: 'other', href: assign };
  return { group: 'quote', owner: 'factory', where: order.factoryStatus === 'clarifying' ? 'revision' : 'waitingQuote', ...(overdue ? { action: 'chaseQuote', task: 'chasers' as const } : { action: 'view' }) };
}

function factoryStep(order: BoardFact, overdue: boolean, quiet: boolean): Step {
  const page = '/manufacturer/orders/' + order.id + '?tab=', quote = page + 'quote';
  const floor = page + (order.status === 'shipping' || order.qcStatus === 'approved' ? 'shipping' : ['pending_review', 'changes_required'].includes(order.qcStatus ?? '') || order.stage === 'quality_control' ? 'qc' : 'production');
  if (['completed', 'ready'].includes(order.status) || order.factoryStatus === 'completed') return { group: 'delivered', owner: 'none', where: 'delivered', action: 'view' };
  if (order.status === 'shipping') return { group: 'shipping', owner: 'courier', where: 'inTransit', action: 'view', href: floor };
  if (order.factoryStatus === 'rejected') return { group: 'declined', owner: 'none', where: 'declined', action: 'view' };
  if (['paid', 'processing'].includes(order.status)) {
    if (!order.released) return { group: 'approval', owner: 'ceriga', where: 'waitingRelease', action: 'view' };
    if (order.qcStatus === 'pending_review') return { group: 'qc', owner: 'ceriga', where: 'qcReview', action: 'view', href: floor };
    if (order.qcStatus === 'approved') return { group: 'shipping', owner: 'factory', where: 'readyShip', action: 'bookCourier', task: 'other', href: floor, permission: 'shipping' };
    if (order.qcStatus === 'changes_required') return { group: 'qc', owner: 'factory', where: 'qcFix', action: 'fixQc', task: 'qc', href: floor, permission: 'qc' };
    if (order.stage === 'quality_control') return { group: 'qc', owner: 'factory', where: 'quality_control', action: 'submitQc', task: 'qc', href: floor, permission: 'qc' };
    return { group: productionGroup(order), owner: 'factory', where: order.stage ?? 'preparation', href: floor, permission: 'production',
      ...(overdue ? { action: 'newDate', task: 'other' as const } : quiet ? { action: 'sendUpdate', task: 'other' as const } : { action: 'updateProgress' }) };
  }
  if (order.status === 'priced') return { group: 'approval', owner: 'brand', where: 'withBrand', action: 'view' };
  if (order.factoryStatus === 'quoted') return { group: 'quote', owner: 'ceriga', where: 'quoteReview', action: 'viewQuote', href: quote, permission: 'quote' };
  return { group: 'quote', owner: 'factory', where: order.factoryStatus === 'clarifying' ? 'revision' : 'newRequest', task: 'quotes', href: quote, permission: 'quote',
    action: order.factoryStatus === 'clarifying' ? 'reviseQuote' : order.drafting ? 'continueQuote' : 'buildQuote' };
}

/** Turns the stored facts into what the page shows. `permissions` limits factory staff to steps they may take. */
export function describeOrder(order: BoardFact, role: BoardRole, permissions: string[] = [], now = Date.now()): BoardOrder {
  // Once a parcel is with the courier the factory has met its date; the remaining date belongs to Ceriga.
  const due = role === 'factory' && order.status === 'shipping' ? null : order.due;
  const days = daysUntil(due, now), overdue = days !== null && days < 0;
  const inProduction = order.released && ['paid', 'processing'].includes(order.status);
  const quietDays = daysSince(inProduction ? order.progressAt ?? order.updatedAt : order.updatedAt, now);
  const quiet = inProduction && quietDays >= QUIET_DAYS;
  // `due` stays the promised day. Once the factory has given a new one, nobody is asked for it again until that passes too.
  const promised = inProduction && (daysUntil(order.expected ?? null, now) ?? -1) >= 0;
  const step = (role === 'admin' ? adminStep : factoryStep)(order, overdue && !promised, quiet);
  const allowed = role === 'admin' || !step.permission || permissions.includes(step.permission);
  // The date the factory gave itself, or else where its schedule ends, against the promised day.
  const ends = inProduction ? order.expected ?? order.finish : null, slip = ends && due ? Math.max(0, (daysUntil(ends, now) ?? 0) - days!) : 0;
  const finished = step.group === 'delivered' || step.group === 'declined';
  const health: Health = finished ? 'done' : overdue ? 'late'
    : (days !== null && days <= RISK_DAYS && step.owner !== 'courier') || slip > 0 || order.delayed || order.qcStatus === 'changes_required' || quiet ? 'risk' : 'ok';
  const base = role === 'admin' ? '/superadmin/orders/' : '/manufacturer/orders/';
  return {
    ...order, title: order.title === 'tshirt' ? 'T-shirt' : order.title, due, group: step.group, owner: step.owner, where: step.where,
    action: allowed ? step.action : 'view', task: allowed && !finished ? step.task ?? null : null,
    href: allowed && step.href ? step.href : base + order.id,
    days, slip, health, quietDays, garmentType: garmentType(order), tint: colourTint(order),
    dueGroup: days === null ? 'undated' : days < 0 ? 'overdue' : days === 0 ? 'today' : days <= 7 ? 'week' : 'later',
  };
}

/** The wording for where an order is: a request with a saved draft reads "Drafting". */
export const whereKey = (order: BoardOrder) => order.where === 'newRequest' && order.drafting ? 'drafting' : order.where;
/** Full order page. */
export const orderHref = (order: BoardOrder, role: BoardRole) => (role === 'admin' ? '/superadmin/orders/' : '/manufacturer/orders/') + order.id;
export const orderCode = (id: string, role: BoardRole) => (role === 'admin' ? 'CER-' : 'ORD-') + id.slice(0, 8).toUpperCase();

/** Step 1 to 4 of the factory floor, or null when the order is not being made. */
export function productionStep(order: BoardOrder): number | null {
  if (order.where === 'readyShip' || order.where === 'inTransit' || order.where === 'qcReview') return 4;
  if (order.where === 'qcFix') return 4;
  const index = PRODUCTION_WHERE.indexOf(order.where);
  return index < 0 ? null : index + 1;
}

export const isActive = (order: BoardOrder) => order.group !== 'delivered' && order.group !== 'declined';
export const STAGES: Stage[] = ['quote', 'sample', 'approval', 'bulk', 'qc', 'shipping', 'delivered', 'declined'];
export const DUE_GROUPS: DueGroup[] = ['overdue', 'today', 'week', 'later', 'undated'];

/** Same stages as the server uses to enforce a locked view. */
export function inView(order: BoardOrder, view: BoardView): boolean {
  if (view === 'my') return isMine(order);
  if (view === 'needs') return order.task !== null;
  if (view === 'quotes') return order.group === 'quote' || order.group === 'declined' || order.group === 'approval';
  if (view === 'production') return order.released && (order.group === 'sample' || order.group === 'bulk');
  if (view === 'quality') return order.group === 'qc';
  if (view === 'shipping') return order.group === 'shipping';
  return true;
}

const RECENT = 90;
export const workedOn = (order: BoardOrder, now = Date.now()) => Boolean(order.lastActionAt) && daysSince(order.lastActionAt, now) <= RECENT;
export const isMine = (order: BoardOrder) => order.starred || order.mine || workedOn(order);

const rank = (order: BoardOrder) => order.days ?? 9999;
/** Most urgent first; ties go to the order that has waited longest. */
export const byUrgency = (a: BoardOrder, b: BoardOrder) => rank(a) - rank(b) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);

export type Filters = { q: string; stage: string; health: string; owner: string; factory: string; brand: string; type: string };
export const NO_FILTERS: Filters = { q: '', stage: '', health: '', owner: '', factory: '', brand: '', type: '' };
export type SavedView = 'late' | 'risk' | 'waitingFactory' | 'shippingWeek' | 'dueWeek' | 'quiet';
export const SAVED_VIEWS: SavedView[] = ['late', 'risk', 'waitingFactory', 'shippingWeek', 'dueWeek', 'quiet'];

export function matchesSaved(order: BoardOrder, saved: SavedView | ''): boolean {
  if (!saved) return true;
  if (!isActive(order)) return false;
  if (saved === 'late' || saved === 'risk') return order.health === saved;
  if (saved === 'waitingFactory') return order.owner === 'factory';
  // Nothing has moved for a week while someone other than the reader has the next step.
  if (saved === 'quiet') return order.owner !== 'ceriga' && order.owner !== 'courier' && order.quietDays >= QUIET_DAYS;
  if (saved === 'dueWeek') return order.days !== null && order.days >= 0 && order.days <= 7;
  return order.released && order.owner !== 'courier' && order.days !== null && order.days >= 0 && order.days <= 7;
}

export const orderType = (order: BoardOrder) => order.kind === 'tech-pack' ? 'techpack' : order.run === 'sample' ? 'sample' : order.run === 'bulk' ? 'bulk' : 'options';

/** A declined order still names its old factory, but it counts as unassigned: someone must choose a new one. */
export const factoryKey = (order: BoardOrder) => order.where === 'unassigned' ? 'none' : order.factoryId ?? 'none';

/** `text` adds translated words (stage, step) so search works in the reader's language. */
export function matchesFilters(order: BoardOrder, filters: Filters, role: BoardRole, text = ''): boolean {
  if (filters.stage && order.group !== filters.stage) return false;
  if (filters.health && order.health !== filters.health) return false;
  if (filters.owner && order.owner !== filters.owner) return false;
  if (filters.factory && factoryKey(order) !== filters.factory) return false;
  if (filters.brand && (role === 'admin' ? order.brandId : order.client) !== filters.brand) return false;
  if (filters.type && orderType(order) !== filters.type) return false;
  const words = filters.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const haystack = [order.id, orderCode(order.id, role), order.title, order.garment, order.colour, order.brand, order.brandEmail, order.factory,
    order.ref, order.client, order.productRef, order.units, text].filter(Boolean).join(' ').toLowerCase();
  return words.every(word => haystack.includes(word));
}

/** CSV for the bulk export. Cells that a spreadsheet could run as a formula are quoted as text. */
export function ordersCsv(rows: (string | number | null | undefined)[][]): string {
  const cell = (value: string | number | null | undefined) => {
    const text = String(value ?? '');
    return '"' + (/^[=+\-@\t\r]/.test(text) ? "'" + text : text).replaceAll('"', '""') + '"';
  };
  return rows.map(row => row.map(cell).join(',')).join('\r\n');
}

/** Groups for "My orders". Each order appears once, in the first group it fits. */
export type MyGroup = 'starred' | 'assigned' | 'worked' | 'quiet';
export function myGroup(order: BoardOrder, now = Date.now()): MyGroup | null {
  if (!isMine(order)) return null;
  if (order.starred) return 'starred';
  if (isActive(order) && !order.task && daysSince(order.lastActionAt ?? order.createdAt, now) > 14) return 'quiet';
  return order.mine ? 'assigned' : 'worked';
}

const ACTIONS: Record<string, string> = {
  submitted: 'created', create: 'created', assigned: 'assigned', matching_quote_submitted: 'quoted', quote: 'quoted', submit_quote: 'quoted',
  manufacturer_quotation_rejected: 'returnedQuote', currency_requote_requested: 'returnedQuote', factory_reminded: 'chased', approve_report: 'approvedQc',
  update_order_production: 'updatedProduction', production_update: 'updatedProduction', qc_action: 'handledQc', submit_report: 'handledQc', manufacturer_declined: 'declined',
};
/** Text key for the reader's own last action. Actions without their own wording read as a general update. */
export const lastActionKey = (action: string | null) => action ? ACTIONS[action] ?? 'updated' : null;

/** Orders being made that have had no production update since Monday. */
export function needsCheckIn(order: BoardOrder, now = Date.now()): boolean {
  if (!order.released || order.owner !== 'factory' || !['sample', 'bulk'].includes(order.group)) return false;
  const monday = new Date(startOfDay(now)); monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
  return !order.progressAt || Date.parse(order.progressAt) < monday.getTime();
}
