import { formatStatisticsMoney } from './factoryStatistics';
export type FinanceOrder = {
  id: string;
  confirmedAt: string;
  kind: string;
  currency: string;
  valueCents: string;
  profitCents: string | null;
  costs: null | {
    productionCents: string;
    feeCents: string;
    complete: boolean;
    revision: number;
  };
};
export type FinanceSummary = {
  currency: string;
  orderValueCents: string;
  confirmedOrders: number;
  costedOrders: number;
  profitCents: string | null;
  marginPercent: number | null;
  receivedCents: string | null;
  pendingCents: string | null;
  nextPayoutDate: string | null;
  monthToDateCents: string;
  previousMonthToDateCents: string;
  averages: {
    kind: string;
    orders: number;
    averageCents: string | null;
  }[];
  months: {
    month: string;
    cents: string;
  }[];
};
export type FactoryFinanceReport = {
  schemaVersion: 1;
  days: number;
  since: string;
  generatedAt: string;
  payoutsConfigured: boolean;
  excludedOrders: number;
  summary: FinanceSummary[];
  orders: FinanceOrder[];
  payouts: {
    orderId: string;
    currency: string;
    amountCents: string;
    status: string;
    expectedOn: string | null;
    receivedAt: string | null;
  }[];
};
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v),
  minor = (v: unknown, signed = false) => typeof v === 'string' && (signed ? /^-?\d{1,24}$/ : /^\d{1,24}$/).test(v),
  currency = (v: unknown) => ['EUR', 'USD', 'GBP'].includes(String(v)),
  count = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0,
  date = (v: unknown) => typeof v === 'string' && Number.isFinite(Date.parse(v)),
  nullableMinor = (v: unknown, signed = false) => v === null || minor(v, signed);
export function parseFactoryFinance(value: unknown): FactoryFinanceReport {
  const r = value as FactoryFinanceReport;
  if (!object(r) || r.schemaVersion !== 1 || !count(r.days) || !date(r.since) || !date(r.generatedAt) || typeof r.payoutsConfigured !== 'boolean' || !count(r.excludedOrders) || !Array.isArray(r.summary) || !r.summary.length || !Array.isArray(r.orders) || !Array.isArray(r.payouts)) throw Error('Invalid financial response');
  for (const row of r.summary) if (!object(row) || !currency(row.currency) || !minor(row.orderValueCents) || !count(row.confirmedOrders) || !count(row.costedOrders) || row.costedOrders > row.confirmedOrders || !nullableMinor(row.profitCents, true) || !(row.marginPercent === null || typeof row.marginPercent === 'number' && Number.isFinite(row.marginPercent)) || !nullableMinor(row.receivedCents) || !nullableMinor(row.pendingCents) || !(row.nextPayoutDate === null || date(row.nextPayoutDate)) || !minor(row.monthToDateCents) || !minor(row.previousMonthToDateCents) || !Array.isArray(row.averages) || !row.averages.every(a => object(a) && ['sample', 'bulk', 'repeat_bulk'].includes(a.kind) && count(a.orders) && nullableMinor(a.averageCents)) || !Array.isArray(row.months) || !row.months.every(m => object(m) && date(m.month) && minor(m.cents))) throw Error('Invalid financial summary');
  for (const o of r.orders) if (!object(o) || typeof o.id !== 'string' || !date(o.confirmedAt) || !['sample', 'bulk', 'repeat_bulk'].includes(o.kind) || !currency(o.currency) || !minor(o.valueCents) || !nullableMinor(o.profitCents, true) || !(o.costs === null || object(o.costs) && minor(o.costs.productionCents) && minor(o.costs.feeCents) && typeof o.costs.complete === 'boolean' && count(o.costs.revision) && o.costs.revision > 0)) throw Error('Invalid financial order');
  for (const p of r.payouts) if (!object(p) || typeof p.orderId !== 'string' || !currency(p.currency) || !minor(p.amountCents) || !['pending', 'received'].includes(p.status) || !(p.expectedOn === null || date(p.expectedOn)) || !(p.receivedAt === null || date(p.receivedAt))) throw Error('Invalid payout record');
  return r;
}
export function parseFactoryCost(value: string): number | null {
  const clean = value.trim().replace(',', '.');
  if (!/^\d+(?:\.\d{1,2})?$/.test(clean)) return null;
  const [a, b = ''] = clean.split('.'),
    minor = BigInt(a) * 100n + BigInt(b.padEnd(2, '0'));
  return minor <= 100000000000n ? Number(minor) : null;
}
export function formatFinanceMoney(cents: string | null, currency: string, locale: string): string {
  if (cents === null || !minor(cents, true) || !['EUR', 'USD', 'GBP'].includes(currency)) return '—';
  if (!cents.startsWith('-')) return formatStatisticsMoney(cents, currency, locale);
  const absolute = BigInt(cents.slice(1)),
    whole = absolute / 100n;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).formatToParts(whole === 0n ? -0 : -whole).map(p => p.type === 'fraction' ? String(absolute % 100n).padStart(2, '0') : p.value).join('');
}
