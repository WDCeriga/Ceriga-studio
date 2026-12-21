import { activeLocale, translateInterface as t, translateInterfaceLabel as label, type TranslationKey } from '../i18n/i18n';
import { addDays, daysBetween, garmentKey } from '../../../supabase/functions/_shared/schedulePlanner';
import { orderReference } from './factoryOrderHistory';

/**
 * Materials & stock for the factory and superadmin. The database returns plain facts (factory_stock / admin_factory_stock);
 * everything shown — needs, reservations, shortages, averages — is worked out here so both portals always agree.
 */
export type MaterialKind = 'fabric' | 'trim' | 'packaging' | 'other';
export const KINDS: MaterialKind[] = ['fabric', 'trim', 'packaging', 'other'];
export type Unit = 'metres' | 'kg' | 'yards' | 'rolls' | 'units' | 'cones';
export const UNITS: Unit[] = ['metres', 'kg', 'yards', 'rolls', 'units', 'cones'];
export type Lot = { id: string; lot: string; rolls: number | null; quantity: number; on: string };
export type Estimate = { garment: string; perUnit: number; waste: number };
export type Material = {
  id: string; name: string; kind: MaterialKind; colour: string; hex: string | null; gsm: number | null; unit: Unit; quantity: number; reorderAt: number;
  supplierId: string | null; supplier: string; certificate: string; location: string; notes: string; cost: number | null; costCurrency: string | null; lots: Lot[]; estimates: Estimate[];
};
export type Fabric = { name: string; gsm: number | null; colour: string; hex: string | null };
export type OrderLine = { materialId: string; used: boolean; perUnit: number | null; lotId: string | null; ignored: boolean };
/** Orders this person may not open keep their place in the queue, but have no id or name. */
export type StockOrder = {
  id: string | null; key: string; name: string | null; garment: string; state: 'confirmed' | 'quote'; cuttable: boolean; holds: boolean; cut: boolean; at: string; dueOn: string | null;
  units: number | null; weighted: number | null; fabric: Fabric; lines: OrderLine[];
};
export type Supply = {
  id: string; number: number; source: 'supplier' | 'brand'; supplierId: string | null; supplier: string; materialId: string | null; name: string; quantity: number | null; orderId: string | null; forOrder: boolean; orderName: string | null;
  orderedOn: string; on: string; firstOn: string; confirmed: boolean; received: number; receivedOn: string | null; revision: number;
};
export const WASTE = ['marker', 'faults', 'recuts', 'rollEnd'] as const;
export type Waste = Partial<Record<typeof WASTE[number], number>>;
export type Usage = { materialId: string | null; name: string; kind: MaterialKind; unit: Unit; lot: string; estimate: number | null; used: number; waste: Waste | null; cost: number | null; currency: string | null };
export type CutLog = { orderId: string | null; name: string | null; garment: string; pieces: number; weighted: number; at: string; photos: string[]; usage: Usage[] };
export type Supplier = { id: string; name: string; supplies: string; leadDays: number | null; minimum: string };
export type Stock = {
  factoryId: string; today: string; timezone: string; costs: boolean; currency: string; garments: string[]; tracking: boolean; since: string | null; stocktakeAt: string | null; askedAt: string | null;
  suppliers: Supplier[]; materials: Material[]; orders: StockOrder[]; supplies: Supply[]; logs: CutLog[]; averageWaste?: number | null;
};
export type HistoryEntry = { id: string; at: string; kind: 'opening' | 'received' | 'cutting' | 'undo' | 'stocktake' | 'correction'; change: number; lot: string; details: { estimate?: number; used?: number; rolls?: number; number?: number; counted?: number; source?: string }; orderId: string | null; who: string };

// ---------------------------------------------------------------- Words
export const m = (key: string, values?: Record<string, unknown>) => t('stock.' + key as TranslationKey, values);
export const number = (value: number, digits = 1) => value.toLocaleString(activeLocale(), { maximumFractionDigits: digits });
export const amount = (value: number, unit: Unit, digits?: number) => m('amount_' + unit, { value: number(value, digits ?? (Math.abs(value) < 10 ? 2 : 1)) });
export const money = (value: number, currency: string, digits = 2) => value.toLocaleString(activeLocale(), { style: 'currency', currency, minimumFractionDigits: digits === 0 ? 0 : 2, maximumFractionDigits: digits });
export const shortMoney = (value: number, currency: string) => value.toLocaleString(activeLocale(), { style: 'currency', currency, notation: value >= 10000 ? 'compact' : 'standard', maximumFractionDigits: value >= 10000 ? 1 : 0 });
export const day = (date: string | null | undefined) => date ? new Date(date.slice(0, 10) + 'T12:00:00Z').toLocaleDateString(activeLocale(), { timeZone: 'UTC', day: 'numeric', month: 'short' }) : '—';
export const orderRef = (id: string | null) => id ? orderReference(id) : '';
export const orderTitle = (order: { id?: string | null; orderId?: string | null; name: string | null }) => order.name || m('hiddenOrder');
/** "Brushed fleece 380 GSM · Black". The weight is left out when the name already has it. */
export const materialName = (item: Pick<Material, 'name' | 'colour' | 'gsm'>) => [item.gsm && !item.name.includes(String(item.gsm)) ? `${item.name} ${item.gsm} GSM` : item.name, item.colour].filter(Boolean).join(' · ');
export const fabricName = (fabric: Fabric) => [[label(fabric.name), fabric.gsm && !fabric.name.includes(String(fabric.gsm)) && fabric.gsm + ' GSM'].filter(Boolean).join(' '), fabric.colour || fabric.hex].filter(Boolean).join(' · ');
/** Accepts "1.234,5", "1,234.5" and "12,5". Empty stays empty; anything else that is not an amount is null. */
export function readNumber(text: string): number | null {
  let clean = text.trim().replace(/[\s\u00a0']/g, '');
  if (!clean) return null;
  const comma = clean.lastIndexOf(','), dot = clean.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) clean = comma > dot ? clean.replace(/\./g, '').replace(',', '.') : clean.replace(/,/g, '');
  else if (comma >= 0) clean = /^\d{1,3}(,\d{3})+$/.test(clean) ? clean.replace(/,/g, '') : clean.replace(',', '.');
  return /^\d{1,9}(\.\d+)?$/.test(clean) ? Math.round(Number(clean) * 1e4) / 1e4 : null;
}
export const round = (value: number, digits = 2) => { const by = 10 ** digits; return Math.round((value + Number.EPSILON) * by) / by; };

// ---------------------------------------------------------------- Fabric per garment
/** Fabric follows the sizes in the order; a zip or a label is one per piece whatever the size. */
export const piecesFor = (kind: MaterialKind, order: { units: number | null; weighted: number | null }) => kind === 'fabric' ? order.weighted ?? order.units : order.units;
export type Average = { perUnit: number; waste: number | null; orders: number };
export function averageUse(stock: Pick<Stock, 'logs'>, material: Pick<Material, 'id'>, garment: string): Average | null {
  let used = 0, pieces = 0, orders = 0, lost = 0, lostOf = 0;
  for (const log of stock.logs) if (garmentKey(log.garment) === garmentKey(garment)) {
    const rows = log.usage.filter(item => item.materialId === material.id);
    if (!rows.length) continue;
    orders++; pieces += rows[0].kind === 'fabric' ? log.weighted : log.pieces;
    for (const row of rows) { used += row.used; const waste = wasted(row); if (waste !== null) { lost += waste; lostOf += row.used; } }
  }
  return pieces > 0 && used > 0 ? { perUnit: used / pieces, waste: lostOf ? lost / lostOf * 100 : null, orders } : null;
}
export const wasted = (row: Pick<Usage, 'waste'>) => row.waste && Object.keys(row.waste).length ? Object.values(row.waste).reduce((sum, value) => sum + (value ?? 0), 0) : null;
/** After this many logged orders the real average replaces the typed estimate. */
export const LEARN_AFTER = 3;
export type PerPiece = { value: number; from: 'order' | 'average' | 'estimate' };
export function perPiece(stock: Stock, material: Material, garment: string, own?: number | null): PerPiece | null {
  if (own) return { value: own, from: 'order' };
  const estimate = material.estimates.find(item => garmentKey(item.garment) === garmentKey(garment)), average = averageUse(stock, material, garment);
  if (average && (!estimate || average.orders >= LEARN_AFTER)) return { value: average.perUnit, from: 'average' };
  return estimate ? { value: estimate.perUnit * (1 + estimate.waste / 100), from: 'estimate' } : null;
}

// ---------------------------------------------------------------- Which stock an order uses
const words = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[-_/]+/g, ' ').replace(/\b\d+\s*g(?:sm|\/m2)?\b/g, ' ').replace(/\s+/g, ' ').trim();
const near = (left: string | null, right: string | null) => {
  if (!left || !right) return false;
  const rgb = (hex: string) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16)), [a, b] = [rgb(left), rgb(right)];
  return Math.hypot(...a.map((value, index) => value - b[index])) < 24;
};
/** The fabric in stock that is the one on the tech pack: same name, no conflicting weight or colour. The closest match wins. */
export function matchFabric(materials: Material[], fabric: Fabric): Material | null {
  const name = words(fabric.name);
  if (!name) return null;
  const scored = materials.filter(item => item.kind === 'fabric').flatMap(item => {
    const own = words(item.name);
    if (!own.includes(name) && !name.includes(own) || fabric.gsm && item.gsm && fabric.gsm !== item.gsm) return [];
    const wants = Boolean(fabric.colour || fabric.hex), has = Boolean(item.colour || item.hex);
    const colour = fabric.colour && item.colour && words(fabric.colour) === words(item.colour) || near(fabric.hex, item.hex);
    if (wants && has && !colour) return [];
    return [{ item, score: (colour ? 4 : 0) + (fabric.gsm && fabric.gsm === item.gsm ? 2 : 0) + (own === name ? 1 : 0) }];
  });
  return scored.sort((a, b) => b.score - a.score)[0]?.item ?? null;
}
export type NeedStatus = 'reserved' | 'enough' | 'onOrder' | 'short' | 'unknown';
export type Need = {
  order: StockOrder; material: Material; auto: boolean; ignored: boolean; each: PerPiece | null; needed: number | null;
  /** What is free for this order: stock minus everything promised to orders before it. */
  available: number; status: NeedStatus; missing: number; lot: Lot | null; split: boolean; arrives: Supply | null;
};
export type Holding = { material: Material; reserved: number; free: number; needs: Need[]; status: 'short' | 'onOrder' | 'low' | 'ok'; short: number };
export type StockPlan = { holdings: Map<string, Holding>; needs: Need[]; short: StockOrder[] };

export const openSupplies = (stock: Stock) => stock.supplies.filter(item => !item.receivedOn);
const leftToCome = (item: Supply) => Math.max(0, (item.quantity ?? 0) - item.received);

function linesFor(stock: Stock, order: StockOrder) {
  const chosen = order.lines.flatMap(line => { const material = stock.materials.find(item => item.id === line.materialId); return material ? [{ material, line }] : []; });
  const lines: { material: Material; line: OrderLine | null }[] = chosen.filter(item => item.line.used), match = matchFabric(stock.materials, order.fabric);
  // The tech pack's fabric joins by itself, unless the factory already placed it (or took it off) for this order.
  if (match && !chosen.some(item => item.material.id === match.id)) lines.unshift({ material: match, line: null });
  return lines;
}
/** Confirmed orders are served first come, first served. Quotes only see what would be left and never hold anything back. */
export function planStock(stock: Stock): StockPlan {
  const pools = new Map(stock.materials.map(item => [item.id, item.quantity])), lots = new Map(stock.materials.flatMap(item => item.lots.map(lot => [lot.id, lot.quantity] as const)));
  const coming = new Map(openSupplies(stock).filter(item => item.materialId).map(item => [item.id, leftToCome(item)]));
  const holdings = new Map<string, Holding>(stock.materials.map(material => [material.id, { material, reserved: 0, free: material.quantity, needs: [], status: 'ok', short: 0 }])), needs: Need[] = [];
  const queue = [...stock.orders.filter(order => order.holds), ...stock.orders.filter(order => order.state === 'quote')];
  for (const order of queue) for (const { material, line } of linesFor(stock, order)) {
    const each = perPiece(stock, material, order.garment, line?.perUnit), pieces = piecesFor(material.kind, order), needed = each && pieces ? round(each.value * pieces, material.unit === 'units' ? 0 : 1) : null;
    const pool = pools.get(material.id) ?? 0, available = Math.max(0, pool), need: Need = { order, material, auto: !line, ignored: line?.ignored ?? false, each, needed, available, status: 'unknown', missing: 0, lot: null, split: false, arrives: null };
    needs.push(need);
    if (needed === null) continue;
    const gap = round(needed - available, 2), holds = order.holds;
    if (gap <= 0) {
      need.status = holds ? 'reserved' : 'enough';
      const room = material.lots.filter(lot => (lots.get(lot.id) ?? 0) >= needed), chosen = material.lots.find(lot => lot.id === line?.lotId);
      need.lot = chosen ?? room[0] ?? null;
      // One order is cut from one dye lot. Say so when no single lot is big enough.
      need.split = material.lots.length > 1 && !room.some(lot => !chosen || lot.id === chosen.id);
      if (holds && need.lot) lots.set(need.lot.id, (lots.get(need.lot.id) ?? 0) - needed);
    } else {
      const own = openSupplies(stock).filter(item => item.materialId === material.id && (!item.forOrder || item.orderId === order.id)).sort((a, b) => Number(b.orderId === order.id && !!order.id) - Number(a.orderId === order.id && !!order.id) || a.on.localeCompare(b.on));
      let open = gap;
      for (const item of own) {
        const take = Math.min(open, coming.get(item.id) ?? 0);
        if (take <= 0) continue;
        open = round(open - take, 2); if (!need.arrives || item.on > need.arrives.on) need.arrives = item;
        if (holds) coming.set(item.id, (coming.get(item.id) ?? 0) - take);
        if (open <= 0) break;
      }
      need.missing = Math.max(0, open); need.status = open > 0 ? 'short' : 'onOrder';
    }
    if (holds) {
      pools.set(material.id, pool - needed);
      const holding = holdings.get(material.id)!;
      holding.reserved = round(holding.reserved + needed); holding.needs.push(need); holding.short = round(holding.short + need.missing);
    }
  }
  for (const holding of holdings.values()) {
    holding.free = round(holding.material.quantity - holding.reserved);
    holding.status = holding.short > 0 ? 'short' : holding.free < 0 ? 'onOrder' : holding.material.reorderAt > 0 && holding.free < holding.material.reorderAt ? 'low' : 'ok';
  }
  const short = [...new Map(needs.filter(need => need.order.holds && need.status === 'short' && !need.ignored).map(need => [need.order.key, need.order])).values()];
  return { holdings, needs, short };
}
/** What one order needs, in the order the factory reads it: its fabric first, then trims. */
export const needsOf = (plan: StockPlan, orderId: string) => plan.needs.filter(need => need.order.id === orderId);
/** The tech pack's fabric when nothing in stock matches it. */
export const missingFabric = (stock: Stock, order: StockOrder) => order.fabric.name && !matchFabric(stock.materials, order.fabric) ? order.fabric : null;
/** Fabrics of open orders that are not tracked yet: "Start with what my orders need". */
export function wantedFabrics(stock: Stock): { fabric: Fabric; orders: StockOrder[] }[] {
  const found = new Map<string, { fabric: Fabric; orders: StockOrder[] }>();
  for (const order of stock.orders) {
    const fabric = !order.cut && missingFabric(stock, order);
    if (!fabric) continue;
    const key = [words(fabric.name), fabric.gsm, words(fabric.colour) || fabric.hex].join('|'), item = found.get(key);
    if (item) item.orders.push(order); else found.set(key, { fabric, orders: [order] });
  }
  return [...found.values()];
}
/** When stock ends at the pace of the last 90 days. Null without cutting logs to go on. */
export function runsOut(stock: Stock, material: Material): string | null {
  const from = addDays(stock.today, -90), logs = stock.logs.filter(log => log.at.slice(0, 10) >= from), used = logs.flatMap(log => log.usage).filter(row => row.materialId === material.id).reduce((sum, row) => sum + row.used, 0);
  if (used <= 0) return null;
  const first = logs.map(log => log.at.slice(0, 10)).sort()[0], span = Math.max(14, daysBetween(first, stock.today) + 1), days = Math.floor(material.quantity / (used / span));
  return days > 730 ? null : addDays(stock.today, days);
}

// ---------------------------------------------------------------- Deliveries
export type SupplyStatus = 'received' | 'delayed' | 'confirmed' | 'waiting';
export const supplyStatus = (item: Supply, today: string): SupplyStatus => item.receivedOn ? 'received' : item.on > item.firstOn || item.on < today ? 'delayed' : item.confirmed ? 'confirmed' : 'waiting';
export const supplyRef = (item: { number: number }) => 'SO-' + String(item.number).padStart(3, '0');

// ---------------------------------------------------------------- Usage and costs
export type UsageReport = {
  orders: number; fabric: { unit: Unit; used: number }[]; waste: number | null; wasteBefore: number | null; versus: number | null; cost: { currency: string; total: number }[]; uncosted: number; perUnit: { currency: string; value: number } | null;
  garments: { garment: string; estimate: number | null; actual: number; unit: Unit; waste: number | null; orders: number; learned: number | null }[];
  perOrder: { orderId: string | null; name: string | null; currency: string; total: number; each: number }[]; reasons: { reason: typeof WASTE[number]; share: number }[];
};
const mean = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
const wasteShare = (logs: CutLog[]) => mean(logs.flatMap(log => log.usage).filter(row => row.kind === 'fabric' && row.used > 0).flatMap(row => { const lost = wasted(row); return lost === null ? [] : [lost / row.used * 100]; }));
/** A total only when every material used has a price, so a missing price is never read as zero. */
export function logCost(log: CutLog): { currency: string; total: number } | null {
  const currency = log.usage[0]?.currency;
  return currency && log.usage.every(row => row.cost !== null && row.currency === currency) ? { currency, total: log.usage.reduce((sum, row) => sum + row.used * row.cost!, 0) } : null;
}
export function usageReport(stock: Stock, days: number): UsageReport {
  const from = addDays(stock.today, -days), before = addDays(from, -days), on = (log: CutLog) => log.at.slice(0, 10), logs = stock.logs.filter(log => on(log) > from), rows = logs.flatMap(log => log.usage), fabric = rows.filter(row => row.kind === 'fabric');
  const units = new Map<Unit, number>(), costs = new Map<string, number>(), priced = logs.flatMap(log => { const cost = logCost(log); return cost ? [{ log, cost }] : []; });
  fabric.forEach(row => units.set(row.unit, (units.get(row.unit) ?? 0) + row.used)); priced.forEach(({ cost }) => costs.set(cost.currency, (costs.get(cost.currency) ?? 0) + cost.total));
  const main = [...costs].sort((a, b) => b[1] - a[1])[0]?.[0], mainLogs = priced.filter(item => item.cost.currency === main), pieces = mainLogs.reduce((sum, item) => sum + item.log.pieces, 0);
  const keys = [...new Map(logs.map(log => [garmentKey(log.garment), log.garment])).values()];
  const garments = keys.flatMap(garment => {
    const own = logs.filter(log => garmentKey(log.garment) === garmentKey(garment)), share = new Map<Unit, number>();
    own.flatMap(log => log.usage).filter(row => row.kind === 'fabric').forEach(row => share.set(row.unit, (share.get(row.unit) ?? 0) + row.used));
    const unit = [...share].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (!unit) return [];
    const uses = own.map(log => ({ log, rows: log.usage.filter(row => row.kind === 'fabric' && row.unit === unit) })).filter(item => item.rows.length), estimated = uses.filter(item => item.rows.every(row => row.estimate !== null));
    const each = (list: typeof uses, value: (row: Usage) => number) => { const count = list.reduce((sum, item) => sum + item.log.weighted, 0); return count ? list.flatMap(item => item.rows).reduce((sum, row) => sum + value(row), 0) / count : null; };
    const estimate = each(estimated, row => row.estimate!), actual = each(uses, row => row.used)!, all = stock.logs.filter(log => garmentKey(log.garment) === garmentKey(garment) && log.usage.some(row => row.kind === 'fabric')).length;
    return [{ garment, unit, estimate, actual, waste: wasteShare(own), orders: uses.length, learned: estimate && all >= LEARN_AFTER ? (actual / estimate - 1) * 100 : null }];
  }).sort((a, b) => b.orders - a.orders);
  const reasoned = fabric.filter(row => row.used > 0 && wasted(row) !== null);
  return {
    orders: logs.length, fabric: [...units].map(([unit, used]) => ({ unit, used })).sort((a, b) => b.used - a.used), waste: wasteShare(logs), wasteBefore: wasteShare(stock.logs.filter(log => on(log) > before && on(log) <= from)),
    versus: mean(rows.filter(row => row.estimate).map(row => (row.used / row.estimate! - 1) * 100)), cost: [...costs].map(([currency, total]) => ({ currency, total })).sort((a, b) => b.total - a.total), uncosted: logs.length - priced.length,
    perUnit: main && pieces ? { currency: main, value: costs.get(main)! / pieces } : null, garments,
    perOrder: priced.map(({ log, cost }) => ({ orderId: log.orderId, name: log.name, ...cost, each: cost.total / log.pieces })),
    reasons: WASTE.flatMap(reason => { const share = mean(reasoned.map(row => (row.waste![reason] ?? 0) / row.used * 100)); return share ? [{ reason, share }] : []; }).sort((a, b) => b.share - a.share),
  };
}
export const stockValue = (stock: Stock) => {
  const totals = new Map<string, number>();
  for (const item of stock.materials) if (item.cost !== null && item.costCurrency) totals.set(item.costCurrency, (totals.get(item.costCurrency) ?? 0) + item.quantity * item.cost);
  return [...totals].map(([currency, total]) => ({ currency, total })).sort((a, b) => b.total - a.total);
};

// ---------------------------------------------------------------- For Ceriga
/** Free fabric that could start an order now: how many of the garment the factory knows best it would make. */
export function readyFabrics(stock: Stock, plan: StockPlan) {
  return [...plan.holdings.values()].filter(item => item.material.kind === 'fabric' && item.free > 0).flatMap(item => {
    const choices = [...item.material.estimates.map(estimate => estimate.garment), ...stock.logs.filter(log => log.usage.some(row => row.materialId === item.material.id)).map(log => log.garment)];
    const best = choices.map(garment => ({ garment, each: perPiece(stock, item.material, garment)! })).filter(choice => choice.each).map(choice => ({ garment: choice.garment, pieces: Math.floor(item.free / choice.each.value) })).sort((a, b) => b.pieces - a.pieces)[0];
    return best && best.pieces >= 50 ? [{ material: item.material, free: item.free, ...best }] : [];
  }).sort((a, b) => b.pieces - a.pieces).slice(0, 4);
}
/** Whether this factory could start the order without waiting for fabric. Null when it cannot be known. */
export function fabricReady(stock: Stock, order: { garment: string; fabric: Fabric; units: number | null; weighted: number | null }): boolean | null {
  const material = matchFabric(stock.materials, order.fabric), each = material && perPiece(stock, material, order.garment), pieces = piecesFor('fabric', order);
  if (!material || !each || !pieces) return null;
  return planStock(stock).holdings.get(material.id)!.free >= each.value * pieces;
}
