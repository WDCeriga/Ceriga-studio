import { useId, type CSSProperties, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { activeLocale as cerigaLocale, translateInterface as t } from '../../i18n/i18n';
import { formatMoney } from '../../lib/currency';
import { share, type Convert, type Cur } from '../../lib/statisticsV2';

/** Building blocks shared by the superadmin and manufacturer Statistics pages (styles: superadmin-statistics.css). */
export const CURRENCIES: Cur[] = ['GBP', 'EUR', 'USD'];
export const COLORS = ['var(--sp-1, #2f6fe4)', 'var(--sp-2, #f07c2c)', 'var(--sp-3, #12a87e)', 'var(--sp-4, #e2a60c)', 'var(--sp-5, #e26aa7)'];
export const INK = '#2b2b2e';

export const num = (n: number) => n.toLocaleString(cerigaLocale());
export const dec = (n: number) => n.toLocaleString(cerigaLocale(), { maximumFractionDigits: 1 });
export const pct = (n: number | null) => n == null ? t('adminStatsV2.none') : Math.round(n) + '%';
export const daysLabel = (n: number | null) => n == null ? t('adminStatsV2.none') : t('adminStatsV2.daysValue', { value: dec(n) });
export const hoursLabel = (h: number | null | undefined) => h == null ? t('adminStatsV2.none') : h >= 48 ? daysLabel(h / 24) : t('adminStatsV2.hoursValue', { value: dec(h) });
export const minutesLabel = (m: number | null | undefined) => m == null ? t('adminStatsV2.none') : m >= 60 ? hoursLabel(m / 60) : t('adminStatsV2.minutesValue', { value: Math.round(m) });
export const shortDate = (iso: string) => new Date(iso).toLocaleDateString(cerigaLocale(), { day: 'numeric', month: 'short' });
export const monthName = (key: string) => new Date(key + '-01T00:00:00Z').toLocaleDateString(cerigaLocale(), { month: 'short', timeZone: 'UTC' });

export function moneyFormat(cur: Cur) {
  const compact = new Intl.NumberFormat(cerigaLocale(), { style: 'currency', currency: cur, notation: 'compact', maximumFractionDigits: 1 });
  const none = () => t('adminStatsV2.none');
  return { short: (cents: number | undefined) => cents === undefined ? none() : compact.format(cents / 100), full: (cents: number | undefined) => cents === undefined ? none() : formatMoney(Math.round(cents), cur) };
}
/** Money from totals, or — when every order in it lacks an exchange rate (a partial sum is flagged by the page note). */
export const totalMoney = (m: ReturnType<typeof moneyFormat>, x: { orders: number; missing: number }, cents: number) => x.orders || !x.missing ? m.short(cents) : m.short(undefined);
/** Sum in the display currency, or undefined when any amount cannot be converted, so a missing rate never reads as zero. */
export function sumMoney(items: [number, Cur | null | undefined][], convert: Convert): number | undefined {
  let total = 0;
  for (const [cents, from] of items) { if (!cents) continue; const v = from ? convert(cents, from) : undefined; if (v === undefined) return undefined; total += v; }
  return total;
}

export function Delta({ cur, prev, mode = 'pct', better = 'up', on }: { cur: number | null; prev: number | null; mode?: 'pct' | 'pts' | 'abs'; better?: 'up' | 'down'; on: boolean }) {
  if (!on) return null;
  if (cur == null || prev == null || (mode === 'pct' && prev === 0)) return <small className="st2-vs">{t('adminStatsV2.noComparison')}</small>;
  const change = mode === 'pct' ? ((cur - prev) / prev) * 100 : cur - prev;
  const label = mode === 'pts' ? t('adminStatsV2.pts', { value: dec(Math.abs(change)) }) : mode === 'pct' ? Math.round(Math.abs(change)) + '%' : dec(Math.abs(change));
  const tone = Math.abs(change) < 0.05 ? 'flat' : (change > 0) === (better === 'up') ? 'up' : 'down';
  return <small className="st2-vs"><b className={'st2-delta st2-delta-' + tone}>{change > 0.05 ? '▲' : change < -0.05 ? '▼' : '–'} {label}</b> {t('adminStatsV2.vsLast')}</small>;
}
export function Kpi({ label, value, delta, help }: { label: string; value: ReactNode; delta?: ReactNode; help?: string }) {
  return <div className="st2-kpi"><span>{label}</span><strong>{value}</strong>{delta}{help && <small className="st2-vs">{help}</small>}</div>;
}
export function Card({ title, help, action, children, className = '' }: { title: string; help?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={'st2-card ' + className}><header><div><h2>{title}</h2>{help && <p>{help}</p>}</div>{action}</header>{children}</section>;
}
export function Empty({ text }: { text?: string }) { return <p className="st-empty">{text || t('adminStatsV2.noDataPeriod')}</p>; }
export function Meter({ value, color = INK, tone }: { value: number; color?: string; tone?: 'warn' | 'bad' }) {
  return <span className={'st2-meter' + (tone ? ' st2-meter-' + tone : '')} aria-hidden="true"><i style={{ width: Math.max(0, Math.min(100, value)) + '%', background: tone ? undefined : color }} /></span>;
}
export function Stack({ parts, label }: { parts: { value: number; color: string }[]; label?: string }) {
  const total = parts.reduce((n, p) => n + Math.max(0, p.value), 0);
  return <span className="st2-stack" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    {total > 0 && parts.map((p, i) => p.value > 0 && <i key={i} style={{ width: share(p.value, total) + '%', background: p.color }} />)}
  </span>;
}
export function Legend({ items }: { items: [string, string, ReactNode?][] }) {
  return <ul className="st2-legend">{items.map(([label, color, value]) => <li key={label}><i style={{ background: color }} />{label}{value != null && <b>{value}</b>}</li>)}</ul>;
}
export function Tag({ tone, children }: { tone: 'good' | 'warn' | 'bad'; children: ReactNode }) {
  return <span className={'st2-tag st2-tag-' + tone}>{tone !== 'good' && <AlertTriangle size={11} aria-hidden="true" />}{children}</span>;
}
/** A score out of 100 as a stitched patch: the seam is sewn as far as the score reaches. */
export function ScoreRing({ value, note }: { value: number; note: string }) {
  const id = useId(), color = value >= 80 ? '#1f7a4d' : value >= 50 ? '#d9a514' : '#e8833a', ring = { cx: 60, cy: 60, r: 50, pathLength: 100 };
  return <div className="mf-ring" style={{ '--ring': color } as CSSProperties}><svg viewBox="0 0 120 120" aria-hidden="true">
    <defs><mask id={id}><circle {...ring} className="is-mask" strokeWidth="14" strokeDasharray={Math.max(0, Math.min(100, value)) + ' 100'} strokeLinecap="butt" /></mask></defs>
    <circle cx="60" cy="60" r="43" className="is-cloth" /><circle cx="60" cy="60" r="57" className="is-edge" /><circle {...ring} className="is-rest" /><circle {...ring} className="is-sewn" mask={`url(#${id})`} /></svg>
    <div><strong>{value}</strong><small>{note}</small></div></div>;
}
/** Vertical (optionally stacked) bars; the highlighted bar uses the accent colour. */
export function Columns({ bars, colors = [INK], format = num, totals: showTotals = true, label }: { bars: { label: string; values: number[]; highlight?: boolean }[]; colors?: string[]; format?: (n: number) => string; totals?: boolean; label: string }) {
  const max = Math.max(1, ...bars.map(b => b.values.reduce((n, v) => n + v, 0)));
  return <div className="st2-columns" role="img" aria-label={label}>
    {bars.map((b, i) => {
      const total = b.values.reduce((n, v) => n + v, 0);
      return <div key={i} className={'st2-col' + (b.highlight ? ' st2-col-hi' : '')} data-none={!total || undefined} data-tip={b.label + ' · ' + format(total)}>
        <div className="st2-col-bar">
          {showTotals && total > 0 && <b>{format(total)}</b>}
          <div style={{ height: share(total, max) + '%' }}>{[...b.values].reverse().map((v, j) => v > 0 && <i key={j} style={{ flexGrow: v, background: b.highlight && b.values.length === 1 ? COLORS[0] : colors[(b.values.length - 1 - j) % colors.length] }} />)}</div>
        </div>
        <span>{b.label}</span>
      </div>;
    })}
  </div>;
}
export function LineChart({ values, labels, target, label }: { values: (number | null)[]; labels: string[]; target?: number; label: string }) {
  const known = values.filter((v): v is number => v != null);
  if (!known.length) return <Empty />;
  const lo = Math.floor(Math.min(...known, target ?? Infinity) - 2), hi = Math.ceil(Math.max(...known, target ?? -Infinity) + 2), w = 600, h = 180;
  const x = (i: number) => 30 + (i * (w - 40)) / Math.max(1, values.length - 1), y = (v: number) => 10 + ((hi - v) * (h - 30)) / Math.max(1, hi - lo);
  const path = values.map((v, i) => v == null ? '' : (i && values[i - 1] != null ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join(' ');
  const last = values.length - 1 - [...values].reverse().findIndex(v => v != null);
  return <svg className="st2-line" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
    {[lo, (lo + hi) / 2, hi].map(v => <g key={v}><line x1="30" x2={w - 10} y1={y(v)} y2={y(v)} className="st2-gridline" /><text x="0" y={y(v) + 4}>{Math.round(v) + '%'}</text></g>)}
    {target != null && <line x1="30" x2={w - 10} y1={y(target)} y2={y(target)} className="st2-target" />}
    <path d={path} className="st2-path" />
    {values.map((v, i) => v != null && <g key={i} className="st2-point"><line className="st2-guide" x1={x(i)} x2={x(i)} y1="10" y2={h - 20} /><circle cx={x(i)} cy={y(v)} r={i === last ? 4 : 2.5} /><rect className="st2-hit" data-tip={labels[i] + ' · ' + Math.round(v) + '%'} x={x(i) - (w - 40) / Math.max(1, values.length - 1) / 2} y="0" width={(w - 40) / Math.max(1, values.length - 1)} height={h - 16} /></g>)}
    {labels.map((l, i) => <text key={l + i} x={x(i)} y={h - 2} textAnchor="middle">{l}</text>)}
  </svg>;
}
export function Table({ head, rows, empty }: { head: string[]; rows: ReactNode[][]; empty?: string }) {
  if (!rows.length) return <Empty text={empty} />;
  return <div className="st-table-wrap"><table className="st2-table">
    <thead><tr>{head.map((h, i) => <th key={i} scope="col">{h}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => j === 0 ? <th key={j} scope="row">{c}</th> : <td key={j}>{c}</td>)}</tr>)}</tbody>
  </table></div>;
}
export function Rows({ rows }: { rows: [ReactNode, ReactNode, ReactNode?][] }) {
  return <dl className="st2-rows">{rows.map(([k, v, extra], i) => <div key={i}><dt>{k}</dt><dd>{extra && <small>{extra}</small>}{v}</dd></div>)}</dl>;
}
export function BarList({ rows, format = pct }: { rows: { label: ReactNode; value: number; max?: number; tone?: 'warn' | 'bad'; color?: string; extra?: ReactNode }[]; format?: (n: number) => ReactNode }) {
  const max = Math.max(1, ...rows.map(r => r.max ?? r.value));
  return <ul className="st2-barlist">{rows.map((r, i) => <li key={i}><div><span>{r.label}</span><b>{r.extra}{format(r.value)}</b></div><Meter value={share(r.value, r.max ?? max)} color={r.color} tone={r.tone} /></li>)}</ul>;
}
