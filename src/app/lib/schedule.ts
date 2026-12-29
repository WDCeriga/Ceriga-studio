import { activeLocale, translateInterface as t, translateInterfaceLabel as label, type TranslationKey } from '../i18n/i18n';
import { addDays, daysBetween, type FactoryFacts, type PlannedOrder, type StageKey } from '../../../supabase/functions/_shared/schedulePlanner';
import { orderReference } from './factoryOrderHistory';

/** Schedule helpers for both portals. The planning rules live in supabase/functions/_shared/schedulePlanner.ts. */
export * from '../../../supabase/functions/_shared/schedulePlanner';
export const s = (key: string, values?: Record<string, unknown>) => t('schedule.' + key as TranslationKey, values);
export const STAGE_COLORS: Record<StageKey, string> = { materials: 'var(--sc-materials, #a9abb1)', cutting: 'var(--sc-cutting, #3f74d9)', sewing: 'var(--sc-sewing, #e8833a)', printing: 'var(--sc-printing, #8d62c9)', embroidery: 'var(--sc-embroidery, #8d62c9)', washes: 'var(--sc-washes, #8d62c9)', finishing: 'var(--sc-finishing, #2f9d78)', qc: 'var(--sc-qc, #d9a514)', pack: 'var(--sc-pack, #d9659d)' };
export const stageLabel = (stage: StageKey) => s('stage_' + stage);
const format = (date: string, options: Intl.DateTimeFormatOptions) => new Date(date.slice(0, 10) + 'T12:00:00Z').toLocaleDateString(activeLocale(), { timeZone: 'UTC', ...options });
export const dayShort = (date: string | null | undefined) => date ? format(date, { day: 'numeric', month: 'short' }) : s('unknown');
export const dayLong = (date: string) => format(date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
export const weekday = (date: string) => format(date, { weekday: 'short' });
export const monthLabel = (date: string, year = false) => format(date.slice(0, 7) + '-01', { month: year ? 'long' : 'short', ...(year ? { year: 'numeric' } : {}) });
export const rangeLabel = (from: string, to: string) => from === to ? dayShort(from) : new Intl.DateTimeFormat(activeLocale(), { timeZone: 'UTC', day: 'numeric', month: 'short' }).formatRange(new Date(from + 'T12:00:00Z'), new Date(to + 'T12:00:00Z'));
export const count = (value: number) => value.toLocaleString(activeLocale());
export const orderName = (order: PlannedOrder) => order.fact.name || s('otherOrder');
export const orderRef = (order: PlannedOrder) => order.id ? orderReference(order.id) : '';
export const garmentLabel = (name: string) => label(name);
export const monthStart = (date: string) => date.slice(0, 7) + '-01';
export function addMonths(date: string, months: number) { const value = new Date(monthStart(date) + 'T12:00:00Z'); value.setUTCMonth(value.getUTCMonth() + months); return value.toISOString().slice(0, 10); }
export const monthEnd = (date: string) => addDays(addMonths(date, 1), -1);
/** "8 days late", "3 days to spare", or nothing without a due date. */
export const lateLabel = (late: number | null) => late === null ? s('noDue') : late > 0 ? s('daysLate', { count: late }) : late === 0 ? s('justInTime') : s('daysSpare', { count: -late });
/** Heat bands from the design: free, 40–70, 70–85, 85–95, full. */
export const heatBand = (value: number | null) => value === null ? 'closed' : value < 40 ? 'free' : value < 70 ? 'low' : value < 85 ? 'mid' : value < 95 ? 'high' : 'full';
/** Why an order is at risk, from facts only. */
export function riskReason(order: PlannedOrder, facts: FactoryFacts): string {
  if (order.fact.rework) return s('reasonRework');
  if (order.fact.problem) return order.fact.problem;
  if (!order.finish) return s('reasonNoRoom');
  const delivery = facts.events.find(item => item.kind === 'delivery' && item.orderId === order.id && item.on >= facts.today);
  if (delivery) return s('reasonDelivery', { name: delivery.title, date: dayShort(delivery.on) });
  const closure = facts.closures.find(item => item.start <= order.finish! && item.end >= facts.today);
  if (closure) return s('reasonClosure', { date: rangeLabel(closure.start, closure.end) });
  const sewing = order.stages.find(stage => stage.key === 'sewing' && !stage.done);
  return sewing ? s('reasonSewing', { from: dayShort(sewing.start), to: dayShort(sewing.end) }) : s('reasonFinish', { date: dayShort(order.finish) });
}
export function csvDownload(name: string, rows: (string | number | null | undefined)[][]) {
  // A leading = + - @ could run as a formula in a spreadsheet, so those cells are quoted as text.
  const cell = (value: unknown) => { const text = String(value ?? ''), safe = /^[=+\-@\t]/.test(text) && Number.isNaN(Number(text)) ? "'" + text : text; return '"' + safe.replaceAll('"', '""') + '"'; };
  const url = URL.createObjectURL(new Blob(['\ufeff' + rows.map(row => row.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' })), link = document.createElement('a');
  link.href = url; link.download = name + '.csv'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const overlaps = (from: string, to: string, start: string, end: string) => from <= end && to >= start;
export const span = (from: string, to: string) => daysBetween(from, to) + 1;
