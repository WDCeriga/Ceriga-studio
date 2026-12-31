import { measurementTolerance, plain } from './designSummary';
import { isWithinTolerance } from './measurementTolerances';
import type { ProducedLine } from '../data/qualityControl';

/** What the factory measured on one finished garment per size: { chestWidth: { m: '55.2' } }, in the order's unit. */
export type MeasuredSizes = Record<string, Record<string, string>>;
export type SizePoint = { key: string; name: string; targets: Record<string, string>; allowed: Record<string, string> };
export type SizePlan = { unit: string; sizes: string[]; points: SizePoint[]; /** A hat or bag: no size letter. */ oneSize?: boolean };
export type SizeResult = 'ok' | 'out' | 'measured' | 'missing';

const SIZE_ORDER = ['xxxs', 'xxs', 'xs', 's', 'm', 'l', 'xl', 'xxl', 'xxxl'];
export const bySize = (a: string, b: string) => SIZE_ORDER.indexOf(a) - SIZE_ORDER.indexOf(b) || a.localeCompare(b, undefined, { numeric: true });
const sizeOf = (id: string) => /:size:(.+)$/.exec(id)?.[1].toLowerCase() ?? '';

/** The order's lines from smallest to largest. With one run, each is named by its size alone. */
export function sizeLines<T extends Pick<ProducedLine, 'id' | 'label'>>(lines: T[]): { line: T; name: string }[] {
  const oneRun = lines.length > 1 && lines.every(line => sizeOf(line.id)) && new Set(lines.map(line => line.id.replace(/:size:.+$/, ''))).size === 1;
  const run = (line: T) => line.id.replace(/:size:.+$/, '');
  const runs = [...new Set(lines.map(run))];
  return [...lines].sort((a, b) => runs.indexOf(run(a)) - runs.indexOf(run(b)) || bySize(sizeOf(a.id), sizeOf(b.id))).map(line => ({ line, name: oneRun ? sizeOf(line.id).toUpperCase() : line.label }));
}

type Data = Record<string, unknown>;
const object = (value: unknown): Data => value && typeof value === 'object' && !Array.isArray(value) ? value as Data : {};
const NUMBER = /^\d{1,4}(?:\.\d{1,2})?$/;
/** Keyboards on a phone may give a comma. */
export const tidyMeasure = (value: string) => value.replace(',', '.').replace(/[^\d.]/g, '').replace(/^(\d*\.?\d{0,2}).*$/, '$1').slice(0, 7);

/** The agreed sizes this order is made in, or null when it has none to compare with. */
export function sizePlan(specs: Data, lines: Pick<ProducedLine, 'id' | 'ordered'>[]): SizePlan | null {
  const names = object(specs.measurementLabels), all = object(specs.measurements);
  const rows = Object.entries(all).map(([key, value]) => ({ key, values: Object.fromEntries(Object.entries(object(value)).map(([size, target]) => [size.toLowerCase(), String(target ?? '').trim()])) }))
    .filter(row => Object.values(row.values).some(value => Number(value) > 0));
  if (!rows.length) return null;
  const made = [...new Set(lines.filter(line => line.ordered > 0).flatMap(line => { const found = /:size:(.+)$/.exec(line.id); return found ? [found[1].toLowerCase()] : []; }))];
  const known = [...new Set(rows.flatMap(row => Object.keys(row.values).filter(size => Number(row.values[size]) > 0)))];
  const sizes = (made.some(size => known.includes(size)) ? known.filter(size => made.includes(size)) : known).sort((a, b) => bySize(a, b));
  const unit = String(specs.measurementUnit || 'cm');
  const points = rows.map(({ key, values }) => ({ key, name: String(names[key] ?? plain(key)), targets: Object.fromEntries(sizes.flatMap(size => Number(values[size]) > 0 ? [[size, values[size]]] : [])),
    // Tolerances are agreed in centimetres.
    allowed: unit === 'cm' ? Object.fromEntries(sizes.flatMap(size => { const value = measurementTolerance(specs, key, size); return value ? [[size, value]] : []; })) : {} })).filter(point => Object.keys(point.targets).length);
  return points.length && sizes.length ? { unit, sizes, points, ...(specs.sizing === 'One size' ? { oneSize: true } : {}) } : null;
}

export function sizeResult(point: SizePoint, size: string, measured: MeasuredSizes): SizeResult {
  const value = measured[point.key]?.[size] ?? '';
  if (!NUMBER.test(value) || !point.targets[size]) return 'missing';
  return !point.allowed[size] ? 'measured' : isWithinTolerance(value, point.targets[size], point.allowed[size]) ? 'ok' : 'out';
}

export function sizeTotals(plan: SizePlan, measured: MeasuredSizes, size?: string) {
  const results = plan.points.flatMap(point => (size ? [size] : plan.sizes).filter(key => point.targets[key]).map(key => sizeResult(point, key, measured)));
  return { wanted: results.length, done: results.filter(result => result !== 'missing').length, out: results.filter(result => result === 'out').length };
}
/** Only complete numbers are saved. */
export const savedMeasures = (measured: MeasuredSizes): MeasuredSizes => Object.fromEntries(Object.entries(measured).flatMap(([key, sizes]) => {
  const kept = Object.entries(sizes).map(([size, value]) => [size, value.replace(/\.$/, '')] as const).filter(([, value]) => NUMBER.test(value));
  return kept.length ? [[key, Object.fromEntries(kept)]] : [];
}));
