import { parseManufacturerReport, type ManufacturerReport } from './manufacturerStatistics';
export type FactoryStatisticsReport = {
  schemaVersion: 1;
  days: number;
  since: string;
  generatedAt: string;
  garments: string[];
  overview: {
    activeOrders: number;
    activity?: { production:number; quality:number; shipping:number; quotations:number; unverified:number };
    riskCount: number | null;
    riskCoverage: number;
    riskReason: string;
    nextWeekLoad: number | null;
    bottleneck: string | null;
  };
  production: {
    stages: {
      stage: string;
      hours: number;
      samples: number;
    }[];
    delays: {
      category: string;
      hours: number;
      samples: number;
    }[];
    weeks: {
      week: string;
      committedHours: number | null;
      availableHours: number | null;
      load: number | null;
      unscheduledOrders: number;
      scheduledOrders: number;
    }[];
  };
  quality: {
    firstReviewed: number;
    firstApproved: number;
    medianReviewHours: number | null;
    medianCorrectionDays: number | null;
    correctionSamples: number;
    reasons: {
      reason: string;
      n: number;
    }[];
    actions: {
      order_id: string;
      reason: string;
    }[];
  };
  quotes: {
    medianHours: number | null;
    samples: number;
    revisions: number;
    revisionsPerQuote: number | null;
    conversionEligible: number;
    conversionPaid: number;
    repeatOrders: number;
    repeatCustomers: number;
    byType: {
      run_type: string;
      hours: number;
      samples: number;
    }[];
  };
  finance: null | {
    totals: {
      currency: string;
      quoted_cents: string;
      funded_cents: string;
      unpaid_cents: string;
      orders: number;
    }[];
    missingAmounts: number;
    payoutsRecorded: boolean;
    orders: {
      id: string;
      created_at: string;
      quoted_at: string | null;
      status: string;
      funded: boolean;
      currency: string | null;
      cents: string | number | null;
    }[];
  };
  additional: ManufacturerReport;
};
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const count = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const amount = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const nullable = (v: unknown) => v === null || amount(v);
const date = (v: unknown) => typeof v === 'string' && Number.isFinite(Date.parse(v));
const minor = (v: unknown) => typeof v === 'string' && /^[0-9]{1,24}$/.test(v);
const currencies = ['EUR', 'USD', 'GBP'];
export function parseFactoryStatistics(value: unknown): FactoryStatisticsReport {
  const r = value as FactoryStatisticsReport;
  const fail = () => {
    throw Error('The statistics response is incomplete.');
  };
  if (!object(r) || r.schemaVersion !== 1 || !count(r.days) || !date(r.since) || !date(r.generatedAt) || !Array.isArray(r.garments) || !r.garments.every(v => typeof v === 'string') || !object(r.overview) || !object(r.production) || !object(r.quality) || !object(r.quotes)) return fail();
  if(r.overview.activity&&(!object(r.overview.activity)||!['production','quality','shipping','quotations','unverified'].every(k=>count((r.overview.activity as Record<string,unknown>)[k]))))return fail();
  if (!count(r.overview.activeOrders) || !nullable(r.overview.riskCount) || !count(r.overview.riskCoverage) || !nullable(r.overview.nextWeekLoad)) return fail();
  if (!Array.isArray(r.production.stages) || !r.production.stages.every(v => object(v) && typeof v.stage === 'string' && amount(v.hours) && count(v.samples)) || !Array.isArray(r.production.delays) || !r.production.delays.every(v => object(v) && typeof v.category === 'string' && amount(v.hours) && count(v.samples)) || !Array.isArray(r.production.weeks) || !r.production.weeks.every(v => object(v) && date(v.week) && nullable(v.committedHours) && nullable(v.availableHours) && nullable(v.load) && count(v.unscheduledOrders) && count(v.scheduledOrders))) return fail();
  if (!count(r.quality.firstReviewed) || !count(r.quality.firstApproved) || r.quality.firstApproved > r.quality.firstReviewed || !nullable(r.quality.medianReviewHours) || !nullable(r.quality.medianCorrectionDays) || !count(r.quality.correctionSamples) || !Array.isArray(r.quality.reasons) || !r.quality.reasons.every(v => object(v) && typeof v.reason === 'string' && count(v.n)) || !Array.isArray(r.quality.actions) || !r.quality.actions.every(v => object(v) && typeof v.order_id === 'string' && typeof v.reason === 'string')) return fail();
  if (!['samples', 'revisions', 'conversionEligible', 'conversionPaid', 'repeatOrders', 'repeatCustomers'].every(k => count(r.quotes[k as keyof typeof r.quotes])) || r.quotes.conversionPaid > r.quotes.conversionEligible || !nullable(r.quotes.medianHours) || !nullable(r.quotes.revisionsPerQuote) || !Array.isArray(r.quotes.byType) || !r.quotes.byType.every(v => object(v) && typeof v.run_type === 'string' && amount(v.hours) && count(v.samples))) return fail();
  if (r.finance !== null && (!object(r.finance) || !count(r.finance.missingAmounts) || typeof r.finance.payoutsRecorded !== 'boolean' || !Array.isArray(r.finance.totals) || !r.finance.totals.every(v => object(v) && currencies.includes(v.currency) && minor(v.quoted_cents) && minor(v.funded_cents) && minor(v.unpaid_cents) && count(v.orders)) || !Array.isArray(r.finance.orders) || !r.finance.orders.every(v => object(v) && typeof v.id === 'string' && date(v.created_at) && typeof v.funded === 'boolean' && (v.currency === null || currencies.includes(v.currency)) && (v.cents === null || minor(String(v.cents)))))) return fail();
  parseManufacturerReport(r.additional);
  return r;
}
/** Formats minor units exactly, without combining currencies or rounding large integer totals. */
export function formatStatisticsMoney(cents: string | number, currency: string, locale: string) {
  if (!minor(String(cents)) || !currencies.includes(currency)) return '—';
  const value = BigInt(cents),
    fraction = String(value % 100n).padStart(2, '0');
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).formatToParts(value / 100n).map(p => p.type === 'fraction' ? fraction : p.value).join('');
}
