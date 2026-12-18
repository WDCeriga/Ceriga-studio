import { activeLocale as cerigaLocale, translateInterface as t, translateInterfaceLabel as tLabel, useCerigaTranslation } from '../../i18n/i18n';
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, ArrowRight, Download, Filter, RefreshCw } from 'lucide-react';
import { sumConvertedMinor, useCurrency } from '../../lib/accountCurrency';
import { QUALITY_ORDERS, QUOTES_TO_REVIEW } from '../../lib/ordersLinks';
import { formatMoney } from '../../lib/currency';
import {
  at, balanceOf, csv, days as toDays, economics, filterOrders, lastMonths, median, monthKey, NO_FILTERS, quantile, sampleToBulk, share, totals, within,
  type Convert, type Cur, type Filters, type OrderFact, type V2Report,
} from '../../lib/statisticsV2';
import { featureName, garmentName, secondsLabel, stepSection, stepTitle, type SessionReport } from './SuperAdminStatisticsView';
import './superadmin-statistics.css';

/** Superadmin Statistics v2 (Figma "Statistics · Redesign"). The manufacturer statistics page is separate. */
export type V2Tab = 'overview' | 'usage' | 'orders' | 'financial' | 'users' | 'team';
export const V2_TABS: V2Tab[] = ['overview', 'usage', 'orders', 'financial', 'users', 'team'];
const CURRENCIES: Cur[] = ['GBP', 'EUR', 'USD'];
const COLORS = ['#2f6fe4', '#f07c2c', '#12a87e', '#e2a60c', '#e26aa7'];
const INK = '#2b2b2e';
/** Margin below this share of the customer price is flagged. */
export const MARGIN_TARGET = 25;
const ORDER_TYPES = ['techpack', 'custom', 'both'] as const;

type Props = {
  report: V2Report | null; sessions: SessionReport | null; days: number; loading: boolean; error: string;
  tab: V2Tab; onTab: (tab: V2Tab) => void; onDays: (n: number) => void; onRefresh: () => void; usersView?: ReactNode;
};
type Ctx = {
  r: V2Report; s: SessionReport | null; orders: OrderFact[]; all: OrderFact[]; convert: Convert; cur: Cur; compare: boolean;
  from: number; to: number; prevFrom: number; onTab: (tab: V2Tab) => void;
  names: Map<string, string>; factories: Map<string, string>;
};

const num = (n: number) => n.toLocaleString(cerigaLocale());
const dec = (n: number) => n.toLocaleString(cerigaLocale(), { maximumFractionDigits: 1 });
const pct = (n: number | null) => n == null ? t('adminStatsV2.none') : Math.round(n) + '%';
const daysLabel = (n: number | null) => n == null ? t('adminStatsV2.none') : t('adminStatsV2.daysValue', { value: dec(n) });
const hoursLabel = (h: number | null | undefined) => h == null ? t('adminStatsV2.none') : h >= 48 ? daysLabel(h / 24) : t('adminStatsV2.hoursValue', { value: dec(h) });
const minutesLabel = (m: number | null | undefined) => m == null ? t('adminStatsV2.none') : m >= 60 ? hoursLabel(m / 60) : t('adminStatsV2.minutesValue', { value: Math.round(m) });
const typeName = (type: string) => t('adminStatsV2.type_' + type);
const roleName = (role: string) => t('adminStatsV2.role_' + role);
const shortDate = (iso: string) => new Date(iso).toLocaleDateString(cerigaLocale(), { day: 'numeric', month: 'short' });
const monthName = (key: string) => new Date(key + '-01T00:00:00Z').toLocaleDateString(cerigaLocale(), { month: 'short', timeZone: 'UTC' });

function moneyFormat(cur: Cur) {
  const compact = new Intl.NumberFormat(cerigaLocale(), { style: 'currency', currency: cur, notation: 'compact', maximumFractionDigits: 1 });
  const none = () => t('adminStatsV2.none');
  return { short: (cents: number | undefined) => cents === undefined ? none() : compact.format(cents / 100), full: (cents: number | undefined) => cents === undefined ? none() : formatMoney(Math.round(cents), cur) };
}
/** Money from totals, or — when every order in it lacks an exchange rate (a partial sum is flagged by the page note). */
const totalMoney = (m: ReturnType<typeof moneyFormat>, x: { orders: number; missing: number }, cents: number) => x.orders || !x.missing ? m.short(cents) : m.short(undefined);
/** Sum in the display currency, or undefined when any amount cannot be converted, so a missing rate never reads as zero. */
function sumMoney(items: [number, Cur | null | undefined][], convert: Convert): number | undefined {
  let total = 0;
  for (const [cents, from] of items) { if (!cents) continue; const v = from ? convert(cents, from) : undefined; if (v === undefined) return undefined; total += v; }
  return total;
}

function Delta({ cur, prev, mode = 'pct', better = 'up', on }: { cur: number | null; prev: number | null; mode?: 'pct' | 'pts' | 'abs'; better?: 'up' | 'down'; on: boolean }) {
  if (!on) return null;
  if (cur == null || prev == null || (mode === 'pct' && prev === 0)) return <small className="st2-vs">{t('adminStatsV2.noComparison')}</small>;
  const change = mode === 'pct' ? ((cur - prev) / prev) * 100 : cur - prev;
  const label = mode === 'pts' ? t('adminStatsV2.pts', { value: dec(Math.abs(change)) }) : mode === 'pct' ? Math.round(Math.abs(change)) + '%' : dec(Math.abs(change));
  const tone = Math.abs(change) < 0.05 ? 'flat' : (change > 0) === (better === 'up') ? 'up' : 'down';
  return <small className="st2-vs"><b className={'st2-delta st2-delta-' + tone}>{change > 0.05 ? '▲' : change < -0.05 ? '▼' : '–'} {label}</b> {t('adminStatsV2.vsLast')}</small>;
}
function Kpi({ label, value, delta, help }: { label: string; value: ReactNode; delta?: ReactNode; help?: string }) {
  return <div className="st2-kpi"><span>{label}</span><strong>{value}</strong>{delta}{help && <small className="st2-vs">{help}</small>}</div>;
}
function Card({ title, help, action, children, className = '' }: { title: string; help?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={'st2-card ' + className}><header><div><h2>{title}</h2>{help && <p>{help}</p>}</div>{action}</header>{children}</section>;
}
function Empty({ text }: { text?: string }) { return <p className="st-empty">{text || t('adminStatsV2.noDataPeriod')}</p>; }
function Meter({ value, color = INK, tone }: { value: number; color?: string; tone?: 'warn' | 'bad' }) {
  return <span className={'st2-meter' + (tone ? ' st2-meter-' + tone : '')} aria-hidden="true"><i style={{ width: Math.max(0, Math.min(100, value)) + '%', background: tone ? undefined : color }} /></span>;
}
function Stack({ parts, label }: { parts: { value: number; color: string }[]; label?: string }) {
  const total = parts.reduce((n, p) => n + Math.max(0, p.value), 0);
  return <span className="st2-stack" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    {total > 0 && parts.map((p, i) => p.value > 0 && <i key={i} style={{ width: share(p.value, total) + '%', background: p.color }} />)}
  </span>;
}
function Legend({ items }: { items: [string, string, ReactNode?][] }) {
  return <ul className="st2-legend">{items.map(([label, color, value]) => <li key={label}><i style={{ background: color }} />{label}{value != null && <b>{value}</b>}</li>)}</ul>;
}
function Tag({ tone, children }: { tone: 'good' | 'warn' | 'bad'; children: ReactNode }) {
  return <span className={'st2-tag st2-tag-' + tone}>{tone !== 'good' && <AlertTriangle size={11} aria-hidden="true" />}{children}</span>;
}
/** Vertical (optionally stacked) bars; the highlighted bar uses the accent colour. */
function Columns({ bars, colors = [INK], format = num, totals: showTotals = true, label }: { bars: { label: string; values: number[]; highlight?: boolean }[]; colors?: string[]; format?: (n: number) => string; totals?: boolean; label: string }) {
  const max = Math.max(1, ...bars.map(b => b.values.reduce((n, v) => n + v, 0)));
  return <div className="st2-columns" role="img" aria-label={label}>
    {bars.map((b, i) => {
      const total = b.values.reduce((n, v) => n + v, 0);
      return <div key={i} className={'st2-col' + (b.highlight ? ' st2-col-hi' : '')}>
        <div className="st2-col-bar">
          {showTotals && total > 0 && <b>{format(total)}</b>}
          <div style={{ height: share(total, max) + '%' }}>{[...b.values].reverse().map((v, j) => v > 0 && <i key={j} style={{ flexGrow: v, background: b.highlight && b.values.length === 1 ? COLORS[0] : colors[(b.values.length - 1 - j) % colors.length] }} />)}</div>
        </div>
        <span>{b.label}</span>
      </div>;
    })}
  </div>;
}
function LineChart({ values, labels, target, label }: { values: (number | null)[]; labels: string[]; target?: number; label: string }) {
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
    {values.map((v, i) => v != null && <circle key={i} cx={x(i)} cy={y(v)} r={i === last ? 4 : 2.5} />)}
    {labels.map((l, i) => <text key={l + i} x={x(i)} y={h - 2} textAnchor="middle">{l}</text>)}
  </svg>;
}
function Table({ head, rows, empty }: { head: string[]; rows: ReactNode[][]; empty?: string }) {
  if (!rows.length) return <Empty text={empty} />;
  return <div className="st-table-wrap"><table className="st2-table">
    <thead><tr>{head.map((h, i) => <th key={i} scope="col">{h}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => j === 0 ? <th key={j} scope="row">{c}</th> : <td key={j}>{c}</td>)}</tr>)}</tbody>
  </table></div>;
}
function Rows({ rows }: { rows: [ReactNode, ReactNode, ReactNode?][] }) {
  return <dl className="st2-rows">{rows.map(([k, v, extra], i) => <div key={i}><dt>{k}</dt><dd>{extra && <small>{extra}</small>}{v}</dd></div>)}</dl>;
}
function BarList({ rows, format = pct }: { rows: { label: ReactNode; value: number; max?: number; tone?: 'warn' | 'bad'; color?: string; extra?: ReactNode }[]; format?: (n: number) => ReactNode }) {
  const max = Math.max(1, ...rows.map(r => r.max ?? r.value));
  return <ul className="st2-barlist">{rows.map((r, i) => <li key={i}><div><span>{r.label}</span><b>{r.extra}{format(r.value)}</b></div><Meter value={share(r.value, r.max ?? max)} color={r.color} tone={r.tone} /></li>)}</ul>;
}

/* ---------- Overview ---------- */
function Overview(c: Ctx) {
  const { orders, from, to, prevFrom, convert, cur, compare, r } = c, m = moneyFormat(cur);
  const paidNow = orders.filter(o => within(o.paidAt, from, to)), paidPrev = orders.filter(o => within(o.paidAt, prevFrom, from));
  const now = totals(paidNow, convert), prev = totals(paidPrev, convert);
  const created = orders.filter(o => within(o.created, from, to)), createdPrev = orders.filter(o => within(o.created, prevFrom, from));
  const s2b = sampleToBulk(orders, from - 365 * 864e5, to), s2bPrev = sampleToBulk(orders, prevFrom - 365 * 864e5, from);
  const activeBrands = r.users.filter(u => u.role === 'brand' && within(u.lastActive, from, to)).length;
  const aov = now.orders ? now.revenue / now.orders : null, aovPrev = prev.orders ? prev.revenue / prev.orders : null;
  const months = lastMonths(to);
  const byMonth = months.map(key => ORDER_TYPES.map(type => orders.filter(o => o.type === type && o.paidAt && monthKey(at(o.paidAt)) === key).reduce((n, o) => n + (economics(o, convert)?.revenue ?? 0), 0)));
  const typeCounts = ORDER_TYPES.map(type => created.filter(o => o.type === type).length);
  const garments = Object.entries(created.reduce<Record<string, number>>((acc, o) => { const g = o.garment || 'other'; acc[g] = (acc[g] || 0) + 1; return acc; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const brands = Object.entries(paidNow.reduce<Record<string, OrderFact[]>>((acc, o) => { if (o.brand) (acc[o.brand] ||= []).push(o); return acc; }, {}))
    .map(([id, list]) => ({ id, list, t: totals(list, convert) })).sort((a, b) => b.t.revenue - a.t.revenue).slice(0, 5);
  const dispatched = orders.filter(o => within(o.dispatchedAt, from, to));
  const timed = dispatched.filter(o => o.onTime != null), qcDone = r.qc.passed + r.qc.failed;
  const rounds = orders.filter(o => o.qcRounds > 0 && within(o.created, from - 365 * 864e5, to));
  return <>
    <div className="st2-kpis">
      <Kpi label={t('adminStatsV2.revenue')} value={totalMoney(m, now, now.revenue)} delta={<Delta on={compare} cur={now.revenue} prev={prev.revenue} />} />
      <Kpi label={t('adminStatsV2.grossMargin')} value={pct(now.margin)} delta={<Delta on={compare} mode="pts" cur={now.margin} prev={prev.margin} />} />
      <Kpi label={t('adminStatsV2.orders')} value={num(created.length)} delta={<Delta on={compare} cur={created.length} prev={createdPrev.length} />} />
      <Kpi label={t('adminStatsV2.sampleToBulk')} value={pct(s2b)} delta={<Delta on={compare} mode="pts" cur={s2b} prev={s2bPrev} />} />
      <Kpi label={t('adminStatsV2.activeBrands')} value={num(activeBrands)} help={t('adminStatsV2.activeBrandsHelp')} />
      <Kpi label={t('adminStatsV2.avgOrderValue')} value={aov == null ? t('adminStatsV2.none') : m.short(aov)} delta={<Delta on={compare} cur={aov} prev={aovPrev} />} />
    </div>
    <div className="st2-grid st2-grid-wide">
      <Card title={t('adminStatsV2.revenueByMonth')} help={t('adminStatsV2.revenueByMonthHelp')} action={<button type="button" className="st2-link" onClick={() => c.onTab('financial')}>{t('adminStatsV2.openFinancials')} <ArrowRight size={13} aria-hidden="true" /></button>}>
        <Legend items={ORDER_TYPES.map((type, i) => [typeName(type), COLORS[i]])} />
        {byMonth.some(v => v.some(Boolean)) ? <Columns label={t('adminStatsV2.revenueByMonth')} colors={COLORS} format={m.short} bars={months.map((k, i) => ({ label: monthName(k), values: byMonth[i] }))} /> : <Empty text={t('adminStatsV2.noPaidOrders')} />}
      </Card>
      <Card title={t('adminStatsV2.orderMix')} help={t('adminStatsV2.orderMixHelp')}>
        <h3 className="st2-sub">{t('adminStatsV2.orderType')}</h3>
        {created.length ? <><Stack label={t('adminStatsV2.orderType')} parts={typeCounts.map((v, i) => ({ value: v, color: COLORS[i] }))} />
          <Legend items={ORDER_TYPES.map((type, i) => [typeName(type), COLORS[i], pct(share(typeCounts[i], created.length))])} /></> : <Empty />}
        <h3 className="st2-sub">{t('adminStatsV2.topGarments')}</h3>
        {garments.length ? <BarList rows={garments.map(([g, n]) => ({ label: g === 'other' ? t('adminStatsV2.otherGarment') : garmentName(g), value: share(n, created.length), max: 100 }))} /> : <Empty />}
      </Card>
    </div>
    <div className="st2-grid">
      <Attention {...c} />
      <Card title={t('adminStatsV2.topBrands')} help={t('adminStatsV2.topBrandsHelp')} action={<Link className="st2-link" to="/superadmin/users">{t('adminStatsV2.allBrands')} <ArrowRight size={13} aria-hidden="true" /></Link>}>
        <Table empty={t('adminStatsV2.noPaidOrders')} head={[t('adminStatsV2.brand'), t('adminStatsV2.orders'), t('adminStatsV2.revenue'), t('adminStatsV2.margin')]}
          rows={brands.map(b => [c.names.get(b.id) ?? t('adminStatsV2.unknownAccount'), num(b.list.length), b.t.orders ? m.short(b.t.revenue) : t('adminStatsV2.none'), pct(b.t.margin)])} />
      </Card>
      <Card title={t('adminStatsV2.productionSpeed')} help={t('adminStatsV2.productionSpeedHelp')}>
        <div className="st2-pair">
          <div><span>{t('adminStatsV2.sample')}</span><strong>{daysLabel(toDays(median(dispatched.filter(o => o.sample).map(o => o.leadH))))}</strong></div>
          <div><span>{t('adminStatsV2.bulk')}</span><strong>{daysLabel(toDays(median(dispatched.filter(o => !o.sample && o.type !== 'techpack').map(o => o.leadH))))}</strong></div>
        </div>
        <Rows rows={[
          [t('adminStatsV2.onTime'), pct(timed.length ? share(timed.filter(o => o.onTime).length, timed.length) : null)],
          [t('adminStatsV2.qcPass'), pct(qcDone ? share(r.qc.passed, qcDone) : null)],
          [t('adminStatsV2.qcRoundsAvg'), rounds.length ? dec(rounds.reduce((n, o) => n + o.qcRounds, 0) / rounds.length) : t('adminStatsV2.none')],
        ]} />
      </Card>
    </div>
  </>;
}
function Attention(c: Ctx) {
  const { orders, from, to, convert, cur, r, s } = c, m = moneyFormat(cur), today = Date.parse(r.generatedAt);
  const items: { key: string; label: string; text: string }[] = [];
  const low = orders.filter(o => within(o.paidAt, from, to)).filter(o => { const e = economics(o, convert); return e?.costKnown && e.revenue > 0 && share(e.profit, e.revenue) < 20; });
  if (low.length) items.push({ key: 'margin', label: t('adminStatsV2.attnMargin'), text: t('adminStatsV2.attnMarginText', { count: low.length }) });
  if (s && s.ends.length) {
    const left = s.ends.reduce((n, e) => n + e.sessions, 0), top = [...s.ends].sort((a, b) => b.sessions - a.sessions)[0];
    if (left > 0 && share(top.sessions, left) >= 30) items.push({ key: 'dropoff', label: t('adminStatsV2.attnDropoff'), text: t('adminStatsV2.attnDropoffText', { step: stepTitle(top.step), value: Math.round(share(top.sessions, left)) }) });
  }
  const worst = c.r.factories.map(f => { const list = orders.filter(o => o.factory === f.id && o.onTime != null && within(o.dispatchedAt ?? o.created, from, to)); return { f, n: list.length, rate: share(list.filter(o => o.onTime).length, list.length) }; })
    .filter(x => x.n >= 2 && x.rate < 80).sort((a, b) => a.rate - b.rate)[0];
  if (worst) items.push({ key: 'factory', label: t('adminStatsV2.attnFactory'), text: t('adminStatsV2.attnFactoryText', { name: worst.f.name, value: Math.round(worst.rate) }) });
  const overdue = orders.filter(o => balanceOf(o) > 0 && o.dueOn && Date.parse(o.dueOn) < today);
  if (overdue.length) items.push({ key: 'cash', label: t('adminStatsV2.attnCash'), text: t('adminStatsV2.attnCashText', { count: overdue.length, value: m.short(sumMoney(overdue.map(o => [balanceOf(o), o.currency]), convert)) }) });
  const quotes = r.team.waiting.quotes;
  if (quotes.count && quotes.oldest && today - Date.parse(quotes.oldest) > 864e5) items.push({ key: 'quotes', label: t('adminStatsV2.attnQuotes'), text: t('adminStatsV2.attnQuotesText', { count: quotes.count, value: hoursLabel((today - Date.parse(quotes.oldest)) / 36e5) }) });
  return <Card title={t('adminStatsV2.needsAttention')} help={t('adminStatsV2.needsAttentionHelp')}>
    {items.length ? <ul className="st2-attn">{items.map(i => <li key={i.key}><Tag tone="bad">{i.label}</Tag><span>{i.text}</span></li>)}</ul> : <Empty text={t('adminStatsV2.nothingAttention')} />}
  </Card>;
}

/* ---------- Product usage ---------- */
function Usage(c: Ctx) {
  const { r, s, compare } = c, u = r.usage;
  const perUser = (p: { users: number; sessions: number }) => p.users ? p.sessions / p.users : null;
  const fc = u.funnel.cur, fp = u.funnel.prev;
  const paidRate = (f: typeof fc) => f && f.signed ? share(f.paid, f.signed) : null;
  const backRate = (b: typeof u.back.cur) => b && b.users ? share(b.returned, b.users) : null;
  const steps: [string, number][] = fc ? [[t('adminStatsV2.fSigned'), fc.signed], [t('adminStatsV2.fOnboarded'), fc.onboarded], [t('adminStatsV2.fDesigned'), fc.designed], [t('adminStatsV2.fQuoted'), fc.quoted], [t('adminStatsV2.fCheckout'), fc.checkout], [t('adminStatsV2.fPaid'), fc.paid]] : [];
  let biggest = -1, biggestDrop = 0;
  steps.forEach(([, n], i) => { if (i && steps[i - 1][1] > 0) { const drop = share(steps[i - 1][1] - n, steps[i - 1][1]); if (drop > biggestDrop) { biggestDrop = drop; biggest = i; } } });
  const ends = Object.values((s?.ends ?? []).reduce<Record<string, { step: number; sessions: number; median: number | null }>>((acc, e) => {
    const key = stepSection(e.step) || 'step' + e.step; const row = acc[key];
    if (!row) acc[key] = { step: e.step, sessions: e.sessions, median: e.median_active }; else row.sessions += e.sessions;
    return acc;
  }, {})).sort((a, b) => b.sessions - a.sessions);
  const leftTotal = ends.reduce((n, e) => n + e.sessions, 0);
  const devices = u.devices, deviceTotal = devices.reduce((n, d) => n + d.sessions, 0);
  const peak = u.hours.reduce((best, _, h) => { const v = u.hours[h] + (u.hours[(h + 1) % 24] ?? 0); return v > best.v ? { h, v } : best; }, { h: 0, v: -1 });
  const failures = u.failures.artwork + u.failures.techpack;
  return <>
    <div className="st2-kpis">
      <Kpi label={t('adminStatsV2.activeUsers')} value={num(u.cur.users)} delta={<Delta on={compare} cur={u.cur.users} prev={u.prev.users} />} />
      <Kpi label={t('adminStatsV2.medianSession')} value={secondsLabel(u.cur.median)} delta={<Delta on={compare} cur={u.cur.median} prev={u.prev.median} />} />
      <Kpi label={t('adminStatsV2.sessionsPerUser')} value={perUser(u.cur) == null ? t('adminStatsV2.none') : dec(perUser(u.cur) as number)} delta={<Delta on={compare} cur={perUser(u.cur)} prev={perUser(u.prev)} />} />
      <Kpi label={t('adminStatsV2.signupToPaid')} value={pct(paidRate(fc))} delta={<Delta on={compare} mode="pts" cur={paidRate(fc)} prev={paidRate(fp)} />} />
      <Kpi label={t('adminStatsV2.backIn7')} value={pct(backRate(u.back.cur))} delta={<Delta on={compare} mode="pts" cur={backRate(u.back.cur)} prev={backRate(u.back.prev)} />} />
      <Kpi label={t('adminStatsV2.failedUploads')} value={num(failures)} help={t('adminStatsV2.failedUploadsHelp')} />
    </div>
    <div className="st2-grid st2-grid-wide">
      <Card title={t('adminStatsV2.signupFunnel')} help={t('adminStatsV2.signupFunnelHelp')}>
        {fc && fc.signed ? <ol className="st2-funnel">{steps.map(([label, n], i) => <li key={label}>
          <div><span>{label}</span><b>{i > 0 && steps[i - 1][1] > 0 && n < steps[i - 1][1] && <em>{t('adminStatsV2.lost', { value: Math.round(share(steps[i - 1][1] - n, steps[i - 1][1])) })}</em>}{num(n)} · {pct(share(n, fc.signed))}</b></div>
          <Meter value={share(n, fc.signed)} />
        </li>)}</ol> : <Empty text={t('adminStatsV2.noSignups')} />}
        {biggest > 0 && <p className="st2-foot">{t('adminStatsV2.biggestDrop', { from: steps[biggest - 1][0], to: steps[biggest][0], value: Math.round(biggestDrop) })}</p>}
      </Card>
      <Card title={t('adminStatsV2.whereStop')} help={t('adminStatsV2.whereStopHelp')}>
        <Table empty={t('adminStatsV2.noSessions')} head={[t('adminStatsV2.screen'), t('adminStatsV2.exits'), t('adminStatsV2.share')]}
          rows={ends.slice(0, 6).map(e => [stepTitle(e.step), num(e.sessions), pct(share(e.sessions, leftTotal))])} />
        {ends.length > 0 && <p className="st2-foot">{t('adminStatsV2.medianBeforeLeaving')} <b>{secondsLabel(median(ends.map(e => e.median)))}</b></p>}
      </Card>
    </div>
    <div className="st2-grid">
      <Card title={t('adminStatsV2.featureUse')} help={t('adminStatsV2.featureUseHelp')}>
        {s && s.features.length && s.users ? <BarList rows={[...s.features].sort((a, b) => b.users - a.users).map(f => ({ label: featureName(f.feature), value: share(f.users, s.users), max: 100 }))} /> : <Empty text={t('adminStatsV2.noFeatures')} />}
      </Card>
      <Card title={t('adminStatsV2.colourCombos')} help={t('adminStatsV2.colourCombosHelp')}>
        {u.combos.length ? <ol className="st2-combos">{u.combos.map((x, i) => <li key={x.main + x.second}>
          <span className="st2-swatches" aria-hidden="true"><i style={{ background: x.main }} /><i style={{ background: x.second }} /></span>
          <span>{x.main} + {x.second}</span><small>{t('adminStatsV2.designsCount', { count: x.designs })}</small><b>{'#' + (i + 1)}</b>
        </li>)}</ol> : <Empty text={t('adminStatsV2.noDesigns')} />}
        {u.singles[0] && <Rows rows={[[t('adminStatsV2.topSingleColour'), <span className="st2-single"><i style={{ background: u.singles[0].colour }} aria-hidden="true" />{u.singles[0].colour + ' · ' + pct(share(u.singles[0].designs, u.designs))}</span>]]} />}
      </Card>
      <Card title={t('adminStatsV2.devicesTiming')} help={t('adminStatsV2.devicesTimingHelp')}>
        {deviceTotal ? <>
          <h3 className="st2-sub">{t('adminStatsV2.deviceSplit')}</h3>
          <Stack label={t('adminStatsV2.deviceSplit')} parts={devices.map((d, i) => ({ value: d.sessions, color: COLORS[i % COLORS.length] }))} />
          <Legend items={devices.map((d, i) => [t('adminStatsV2.device_' + (['desktop', 'mobile', 'tablet'].includes(d.device) ? d.device : 'other')), COLORS[i % COLORS.length], pct(share(d.sessions, deviceTotal))])} />
          <div className="st2-pair">{devices.slice(0, 2).map(d => <div key={d.device}><span>{t('adminStatsV2.deviceSession', { device: t('adminStatsV2.device_' + (['desktop', 'mobile', 'tablet'].includes(d.device) ? d.device : 'other')) })}</span><strong>{secondsLabel(d.median)}</strong></div>)}</div>
          <h3 className="st2-sub">{t('adminStatsV2.sessionsByHour')}</h3>
          <Columns label={t('adminStatsV2.sessionsByHour')} totals={false} bars={u.hours.map((v, h) => ({ label: h % 6 === 0 ? String(h).padStart(2, '0') + ':00' : '', values: [v], highlight: h === peak.h || h === (peak.h + 1) % 24 }))} />
          <p className="st2-foot">{t('adminStatsV2.busiest', { from: String(peak.h).padStart(2, '0') + ':00', to: String((peak.h + 2) % 24).padStart(2, '0') + ':00' })}</p>
        </> : <Empty text={t('adminStatsV2.noSessions')} />}
      </Card>
    </div>
    <div className="st2-grid st2-grid-wide">
      <Card title={t('adminStatsV2.comingBack')} help={t('adminStatsV2.comingBackHelp')}>
        {u.cohorts.length ? <div className="st-table-wrap"><table className="st2-cohort">
          <thead><tr><th scope="col">{t('adminStatsV2.weekOf')}</th><th scope="col">{t('adminStatsV2.people')}</th>{[0, 1, 2, 3, 4, 5, 6].map(k => <th key={k} scope="col">{t('adminStatsV2.weekN', { n: k })}</th>)}</tr></thead>
          <tbody>{u.cohorts.map(row => <tr key={row.week}><th scope="row">{shortDate(row.week)}</th><td>{num(row.people)}</td>
            {[0, 1, 2, 3, 4, 5, 6].map(k => row.retained[k] == null ? <td key={k} className="st2-heat-empty" /> : <td key={k} className="st2-heat" style={{ background: `rgba(47,111,228,${0.12 + row.retained[k] / 115})`, color: row.retained[k] > 55 ? '#fff' : INK }}>{row.retained[k] + '%'}</td>)}
          </tr>)}</tbody>
        </table></div> : <Empty text={t('adminStatsV2.noSignups')} />}
        <p className="st2-foot">{t('adminStatsV2.comingBackNote')}</p>
      </Card>
      <Card title={t('adminStatsV2.friction')} help={t('adminStatsV2.frictionHelp')}>
        <Rows rows={[
          [<><Tag tone={u.failures.artwork ? 'bad' : 'good'}>{t('adminStatsV2.error')}</Tag> {t('adminStatsV2.failedArtwork')}</>, num(u.failures.artwork)],
          [<><Tag tone={u.failures.techpack ? 'bad' : 'good'}>{t('adminStatsV2.error')}</Tag> {t('adminStatsV2.failedTechpack')}</>, num(u.failures.techpack)],
          [t('adminStatsV2.uploadAttempts'), s ? num(s.uploads.attempts) : t('adminStatsV2.none')],
        ]} />
      </Card>
    </div>
  </>;
}

/* ---------- Orders ---------- */
function Orders(c: Ctx) {
  const { orders, from, to, prevFrom, compare, r, convert, cur } = c, m = moneyFormat(cur);
  const created = orders.filter(o => within(o.created, from, to)), createdPrev = orders.filter(o => within(o.created, prevFrom, from));
  const dispatched = orders.filter(o => within(o.dispatchedAt, from, to)), dispatchedPrev = orders.filter(o => within(o.dispatchedAt, prevFrom, from));
  const lead = (list: OrderFact[], sample: boolean) => toDays(median(list.filter(o => o.sample === sample && (sample || o.type !== 'techpack')).map(o => o.leadH)));
  const onTime = (list: OrderFact[]) => { const x = list.filter(o => o.onTime != null); return x.length ? share(x.filter(o => o.onTime).length, x.length) : null; };
  const qcDone = r.qc.passed + r.qc.failed;
  const garments = Object.entries(created.reduce<Record<string, number[]>>((acc, o) => { const g = o.garment || 'other'; (acc[g] ||= [0, 0, 0])[ORDER_TYPES.indexOf(o.type)]++; return acc; }, {})).sort((a, b) => b[1].reduce((x, y) => x + y) - a[1].reduce((x, y) => x + y));
  const sized = created.filter(o => o.units != null && o.type !== 'techpack');
  const bands: [string, (n: number) => boolean][] = [['<50', n => n < 50], ['50–99', n => n >= 50 && n < 100], ['100–249', n => n >= 100 && n < 250], ['250–499', n => n >= 250 && n < 500], ['500+', n => n >= 500]];
  const moq = new Map(r.factories.map(f => [f.id, f.moq]));
  const withMoq = sized.filter(o => o.factory && moq.get(o.factory) != null);
  const stages: [string, keyof OrderFact][] = [['quote', 'quoteH'], ['accept', 'acceptH'], ['production', 'prodH'], ['qc', 'qcH'], ['shipping', 'shipH']];
  const finished = orders.filter(o => within(o.created, from - 365 * 864e5, to));
  const stageDays = (sample: boolean, q?: number) => stages.map(([, k]) => { const xs = finished.filter(o => o.sample === sample && o.type !== 'techpack').map(o => o[k] as number | null); return toDays(q ? quantile(xs, q) : median(xs)); });
  const sampleStages = stageDays(true), bulkStages = stageDays(false), bulkSlow = stageDays(false, 0.9);
  const rounds = finished.filter(o => o.qcRounds > 0);
  const refunds = r.money.adjustments.filter(a => a.kind === 'refund' && within(a.on, from, to)), disputes = r.money.adjustments.filter(a => a.kind === 'chargeback' && within(a.on, from, to));
  const reasons = Object.entries([...refunds, ...disputes].reduce<Record<string, number>>((acc, a) => { const k = (a.reason || '').trim(); if (k) acc[k] = (acc[k] || 0) + 1; return acc; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const byBrand = c.all.reduce<Record<string, number[]>>((acc, o) => { if (o.brand) (acc[o.brand] ||= []).push(at(o.created)); return acc; }, {});
  const brandsWithOrders = Object.values(byBrand), repeatBrands = brandsWithOrders.filter(l => l.length > 1);
  const gaps = repeatBrands.flatMap(l => { const s = [...l].sort((a, b) => a - b); return s.slice(1).map((v, i) => (v - s[i]) / 864e5); });
  const repeatIds = new Set(Object.entries(byBrand).filter(([, l]) => l.length > 1).map(([id]) => id));
  const countries = Object.entries(created.reduce<Record<string, number>>((acc, o) => { const k = o.country || '—'; acc[k] = (acc[k] || 0) + 1; return acc; }, {})).sort((a, b) => b[1] - a[1]);
  const topCountries = countries.slice(0, 3), otherCountries = countries.slice(3).reduce((n, [, v]) => n + v, 0);
  const factoryRows = r.factories.map(f => {
    const list = orders.filter(o => o.factory === f.id && within(o.created, from, to));
    const timed = orders.filter(o => o.factory === f.id && o.onTime != null && within(o.dispatchedAt ?? o.created, from, to));
    const qc = orders.filter(o => o.factory === f.id && o.qcResult && within(o.created, from - 365 * 864e5, to));
    const open = orders.filter(o => o.factory === f.id && !o.dispatchedAt && o.type !== 'techpack').reduce((n, o) => n + (o.units ?? 0), 0);
    return { f, n: list.length, onTime: timed.length ? share(timed.filter(o => o.onTime).length, timed.length) : null, qc: qc.length ? share(qc.filter(o => o.qcResult === 'passed').length, qc.length) : null, used: f.capacity ? share(open, f.capacity) : null };
  }).filter(x => x.n > 0 || x.f.requests > 0).sort((a, b) => b.n - a.n);
  return <>
    <div className="st2-kpis">
      <Kpi label={t('adminStatsV2.orders')} value={num(created.length)} delta={<Delta on={compare} cur={created.length} prev={createdPrev.length} />} />
      <Kpi label={t('adminStatsV2.medianSampleTime')} value={daysLabel(lead(dispatched, true))} delta={<Delta on={compare} better="down" cur={lead(dispatched, true)} prev={lead(dispatchedPrev, true)} />} />
      <Kpi label={t('adminStatsV2.medianBulkTime')} value={daysLabel(lead(dispatched, false))} delta={<Delta on={compare} better="down" cur={lead(dispatched, false)} prev={lead(dispatchedPrev, false)} />} />
      <Kpi label={t('adminStatsV2.sampleToBulk')} value={pct(sampleToBulk(orders, from - 365 * 864e5, to))} delta={<Delta on={compare} mode="pts" cur={sampleToBulk(orders, from - 365 * 864e5, to)} prev={sampleToBulk(orders, prevFrom - 365 * 864e5, from)} />} />
      <Kpi label={t('adminStatsV2.onTimeDelivery')} value={pct(onTime(dispatched))} delta={<Delta on={compare} mode="pts" cur={onTime(dispatched)} prev={onTime(dispatchedPrev)} />} />
      <Kpi label={t('adminStatsV2.qcPassRate')} value={pct(qcDone ? share(r.qc.passed, qcDone) : null)} help={t('adminStatsV2.qcReports', { count: qcDone })} />
    </div>
    <div className="st2-grid st2-grid-wide">
      <Card title={t('adminStatsV2.garmentsByType')} help={t('adminStatsV2.garmentsByTypeHelp')}>
        <Legend items={ORDER_TYPES.map((type, i) => [typeName(type), COLORS[i]])} />
        {garments.length ? <ul className="st2-stackrows">{garments.map(([g, v]) => <li key={g}><span>{g === 'other' ? t('adminStatsV2.otherGarment') : garmentName(g)}</span>
          <span className="st2-stackrow"><span style={{ width: share(v.reduce((x, y) => x + y), garments[0][1].reduce((x, y) => x + y)) + '%' }}><Stack parts={v.map((n, i) => ({ value: n, color: COLORS[i] }))} /></span><b>{num(v.reduce((x, y) => x + y))}</b></span>
        </li>)}</ul> : <Empty />}
      </Card>
      <Card title={t('adminStatsV2.orderSize')} help={t('adminStatsV2.orderSizeHelp')}>
        <div className="st2-pair st2-pair-3">
          <div><span>{t('adminStatsV2.median')}</span><strong>{median(sized.map(o => o.units)) == null ? t('adminStatsV2.none') : t('adminStatsV2.unitsValue', { count: Math.round(median(sized.map(o => o.units)) as number) })}</strong></div>
          <div><span>{t('adminStatsV2.samplesShare')}</span><strong>{pct(sized.length ? share(sized.filter(o => o.sample).length, sized.length) : null)}</strong></div>
          <div><span>{t('adminStatsV2.metMinimum')}</span><strong>{pct(withMoq.length ? share(withMoq.filter(o => (o.units ?? 0) >= (moq.get(o.factory as string) ?? 0)).length, withMoq.length) : null)}</strong></div>
        </div>
        {sized.length ? <Columns label={t('adminStatsV2.orderSize')} bars={bands.map(([label, test]) => ({ label, values: [sized.filter(o => test(o.units as number)).length] }))} /> : <Empty />}
        <p className="st2-foot">{t('adminStatsV2.orderSizeNote')}</p>
      </Card>
    </div>
    <div className="st2-grid st2-grid-wide">
      <Card title={t('adminStatsV2.timePerStage')} help={t('adminStatsV2.timePerStageHelp')}>
        <Legend items={stages.map(([k], i) => [t('adminStatsV2.stage_' + k), COLORS[i]])} />
        {[[t('adminStatsV2.sample'), sampleStages], [t('adminStatsV2.bulk'), bulkStages]].map(([label, list]) => {
          const values = list as (number | null)[], total = values.reduce<number>((n, v) => n + (v ?? 0), 0);
          return <div key={label as string} className="st2-stage"><span>{label as string}</span><Stack parts={values.map((v, i) => ({ value: v ?? 0, color: COLORS[i] }))} /><b>{total ? daysLabel(total) : t('adminStatsV2.none')}</b></div>;
        })}
        <Table head={[t('adminStatsV2.stage'), t('adminStatsV2.sample'), t('adminStatsV2.bulk'), t('adminStatsV2.bulkSlowest')]}
          rows={stages.map(([k], i) => [t('adminStatsV2.stage_' + k), daysLabel(sampleStages[i]), daysLabel(bulkStages[i]), daysLabel(bulkSlow[i])])} />
      </Card>
      <Card title={t('adminStatsV2.qcIssues')} help={t('adminStatsV2.qcIssuesHelp')}>
        {r.qc.defects.length ? <BarList format={num} rows={r.qc.defects.map(d => ({ label: d.title, value: d.count }))} /> : <Empty text={t('adminStatsV2.noDefects')} />}
        <div className="st2-pair"><div><span>{t('adminStatsV2.avgRounds')}</span><strong>{rounds.length ? dec(rounds.reduce((n, o) => n + o.qcRounds, 0) / rounds.length) : t('adminStatsV2.none')}</strong></div>
          <div><span>{t('adminStatsV2.needSecondRound')}</span><strong>{pct(rounds.length ? share(rounds.filter(o => o.qcRounds > 1).length, rounds.length) : null)}</strong></div></div>
      </Card>
    </div>
    <div className="st2-grid st2-grid-wide">
      <Card title={t('adminStatsV2.factoryPerformance')} help={t('adminStatsV2.thisPeriod')} action={<Link className="st2-link" to="/superadmin/manufacturers">{t('adminStatsV2.allFactories')} <ArrowRight size={13} aria-hidden="true" /></Link>}>
        <Table empty={t('adminStatsV2.noFactoryOrders')} head={[t('adminStatsV2.factory'), t('adminStatsV2.orders'), t('adminStatsV2.onTime'), t('adminStatsV2.qcPass'), t('adminStatsV2.reply'), t('adminStatsV2.declined'), t('adminStatsV2.capacityUsed')]}
          rows={factoryRows.map(x => [x.f.name, num(x.n),
            <>{pct(x.onTime)} {x.onTime != null && x.onTime < 80 && <Tag tone={x.onTime < 75 ? 'bad' : 'warn'}>{t(x.onTime < 75 ? 'adminStatsV2.low' : 'adminStatsV2.watch')}</Tag>}</>,
            pct(x.qc), hoursLabel(x.f.replyH), pct(x.f.requests ? share(x.f.declined, x.f.requests) : null),
            x.used == null ? t('adminStatsV2.none') : <span className="st2-cap"><Meter value={x.used} tone={x.used > 90 ? 'bad' : undefined} />{pct(x.used)}</span>])} />
      </Card>
      <Card title={t('adminStatsV2.refundsDisputes')} help={t('adminStatsV2.thisPeriod')}>
        <div className="st2-pair st2-pair-3">
          <div><span>{t('adminStatsV2.refunded')}</span><strong>{num(refunds.length)}</strong></div>
          <div><span>{t('adminStatsV2.refundedAmount')}</span><strong>{m.short(sumMoney(refunds.map(a => [a.cents, a.currency]), convert))}</strong></div>
          <div><span>{t('adminStatsV2.disputes')}</span><strong>{num(disputes.length)}</strong></div>
        </div>
        <h3 className="st2-sub">{t('adminStatsV2.topReasons')}</h3>
        {reasons.length ? <ul className="st2-chips">{reasons.map(([k]) => <li key={k}>{k}</li>)}</ul> : <Empty text={t('adminStatsV2.noRefunds')} />}
      </Card>
    </div>
    <div className="st2-grid st2-grid-wide">
      <Card title={t('adminStatsV2.repeatOrders')} help={t('adminStatsV2.repeatOrdersHelp')}>
        <div className="st2-pair st2-pair-3">
          <div><span>{t('adminStatsV2.brandsReordered')}</span><strong>{pct(brandsWithOrders.length ? share(repeatBrands.length, brandsWithOrders.length) : null)}</strong></div>
          <div><span>{t('adminStatsV2.daysBetween')}</span><strong>{median(gaps) == null ? t('adminStatsV2.none') : num(Math.round(median(gaps) as number))}</strong></div>
          <div><span>{t('adminStatsV2.fromRepeat')}</span><strong>{pct(created.length ? share(created.filter(o => o.brand && repeatIds.has(o.brand)).length, created.length) : null)}</strong></div>
        </div>
      </Card>
      <Card title={t('adminStatsV2.whereShip')} help={t('adminStatsV2.whereShipHelp')}>
        {countries.length ? <><Stack label={t('adminStatsV2.whereShip')} parts={[...topCountries.map(([, v], i) => ({ value: v, color: COLORS[i] })), { value: otherCountries, color: COLORS[3] }]} />
          <Legend items={[...topCountries.map(([k, v], i): [string, string, ReactNode] => [k, COLORS[i], pct(share(v, created.length))]), ...(otherCountries ? [[t('adminStatsV2.other'), COLORS[3], pct(share(otherCountries, created.length))] as [string, string, ReactNode]] : [])]} /></> : <Empty />}
      </Card>
    </div>
  </>;
}

/* ---------- Financial ---------- */
function Financial(c: Ctx) {
  const { orders, from, to, prevFrom, compare, convert, cur, r } = c, m = moneyFormat(cur), today = Date.parse(r.generatedAt);
  const paidNow = orders.filter(o => within(o.paidAt, from, to)), paidPrev = orders.filter(o => within(o.paidAt, prevFrom, from));
  const now = totals(paidNow, convert), prev = totals(paidPrev, convert);
  const samples = paidNow.filter(o => o.sample), bulk = paidNow.filter(o => !o.sample && o.type !== 'techpack');
  const samplesPrev = paidPrev.filter(o => o.sample), bulkPrev = paidPrev.filter(o => !o.sample && o.type !== 'techpack');
  const avg = (list: OrderFact[]) => { const x = totals(list, convert); return x.orders ? x.revenue / x.orders : null; };
  const byGarment = Object.entries(paidNow.reduce<Record<string, OrderFact[]>>((acc, o) => { (acc[o.garment || 'other'] ||= []).push(o); return acc; }, {}))
    .map(([g, list]) => ({ g, list, t: totals(list, convert) })).filter(x => x.t.knownRevenue > 0).sort((a, b) => b.t.revenue - a.t.revenue);
  const bySource = ORDER_TYPES.map(type => totals(paidNow.filter(o => o.type === type), convert).revenue);
  const months = lastMonths(to), marginByMonth = months.map(k => totals(orders.filter(o => o.paidAt && monthKey(at(o.paidAt)) === k), convert).margin);
  const unit = (list: OrderFact[], field: 'revenue' | 'factory') => { const xs = list.map(o => ({ e: economics(o, convert), u: o.units })).filter(x => x.e?.costKnown && x.u); const units = xs.reduce((n, x) => n + (x.u as number), 0); return units ? xs.reduce((n, x) => n + (x.e as { revenue: number; factory: number })[field], 0) / units : null; };
  const garmentCosts = Object.entries(orders.filter(o => within(o.paidAt, from - 365 * 864e5, to) && o.type !== 'techpack').reduce<Record<string, OrderFact[]>>((acc, o) => { (acc[o.garment || 'other'] ||= []).push(o); return acc; }, {}));
  const costRow = (label: string, list: OrderFact[]) => { const s = list.filter(o => o.sample), b = list.filter(o => !o.sample), st = totals(s, convert), bt = totals(b, convert);
    const cell = (v: number | null) => v == null ? t('adminStatsV2.none') : m.full(v);
    return [label, cell(st.orders ? st.revenue / st.orders : null), cell(st.orders && st.costKnown ? st.factory / st.orders : null), cell(unit(b, 'revenue')), cell(unit(b, 'factory')), cell(bt.orders ? bt.revenue / bt.orders : null)]; };
  const balances = orders.filter(o => balanceOf(o) > 0 && o.currency);
  const overdue = balances.filter(o => o.dueOn && Date.parse(o.dueOn) < today);
  const sumBal = (list: OrderFact[]) => sumMoney(list.map(o => [balanceOf(o), o.currency]), convert);
  const moneyIn = sumMoney(paidNow.map(o => [o.paid, o.currency]), convert);
  const payouts = (status: 'received' | 'pending') => sumMoney(r.money.payouts.filter(p => p.status === status).map(p => [p.cents, p.currency] as [number, Cur]), convert);
  const refunds = sumMoney(r.money.adjustments.filter(a => within(a.on, from, to)).map(a => [a.cents, a.currency]), convert);
  const byCurrency = CURRENCIES.map(code => paidNow.filter(o => o.currency === code).reduce((n, o) => n + (convert(o.price ?? o.paid, code) ?? 0), 0));
  const below = paidNow.map(o => ({ o, e: economics(o, convert) })).filter(x => x.e?.costKnown && x.e.revenue > 0 && share(x.e.profit, x.e.revenue) < MARGIN_TARGET)
    .sort((a, b) => share(a.e!.profit, a.e!.revenue) - share(b.e!.profit, b.e!.revenue)).slice(0, 6);
  const offered = orders.filter(o => o.offerAt && within(o.offerAt, today - 180 * 864e5, today)), converted = offered.filter(o => o.paidAt);
  const winRate = offered.length ? converted.length / offered.length : 0;
  const open = orders.filter(o => o.offerAt && !o.paidAt && o.paid === 0 && (!o.expiresAt || Date.parse(o.expiresAt) > today) && o.currency && o.price);
  const confirmed = sumBal(balances.filter(o => o.paid > 0 && (!o.dueOn || Date.parse(o.dueOn) <= today + 30 * 864e5)));
  const openSum = sumMoney(open.map(o => [o.price as number, o.currency]), convert), likely = openSum === undefined ? undefined : openSum * winRate;
  const forecast = confirmed === undefined || likely === undefined ? undefined : confirmed + likely;
  return <>
    <div className="st2-kpis">
      <Kpi label={t('adminStatsV2.revenue')} value={totalMoney(m, now, now.revenue)} delta={<Delta on={compare} cur={now.revenue} prev={prev.revenue} />} />
      <Kpi label={t('adminStatsV2.factoryCost')} value={totalMoney(m, now, now.factory)} delta={<Delta on={compare} better="down" cur={now.factory} prev={prev.factory} />} />
      <Kpi label={t('adminStatsV2.grossProfit')} value={totalMoney(m, now, now.profit)} delta={<Delta on={compare} cur={now.profit} prev={prev.profit} />} />
      <Kpi label={t('adminStatsV2.grossMargin')} value={pct(now.margin)} delta={<Delta on={compare} mode="pts" cur={now.margin} prev={prev.margin} />} />
      <Kpi label={t('adminStatsV2.avgSamplePrice')} value={avg(samples) == null ? t('adminStatsV2.none') : m.short(avg(samples) as number)} delta={<Delta on={compare} cur={avg(samples)} prev={avg(samplesPrev)} />} />
      <Kpi label={t('adminStatsV2.avgBulkOrder')} value={avg(bulk) == null ? t('adminStatsV2.none') : m.short(avg(bulk) as number)} delta={<Delta on={compare} cur={avg(bulk)} prev={avg(bulkPrev)} />} />
    </div>
    {!now.costKnown && <p className="st2-note">{t('adminStatsV2.costUnknownNote')}</p>}
    <div className="st2-grid st2-grid-wide">
      <Card title={t('adminStatsV2.whereMoneyGoes')} help={t('adminStatsV2.whereMoneyGoesHelp', { value: MARGIN_TARGET })}>
        <Legend items={[[t('adminStatsV2.factoryCost'), COLORS[0]], [t('adminStatsV2.shippingFees'), COLORS[1]], [t('adminStatsV2.cerigaProfit'), COLORS[2]]]} />
        {byGarment.length ? <ul className="st2-stackrows">{[...byGarment, { g: 'all', list: paidNow, t: now }].map(x => { const margin = x.t.margin ?? 0;
          return <li key={x.g} className={x.g === 'all' ? 'st2-total' : ''}><span>{x.g === 'all' ? t('adminStatsV2.allOrders') : x.g === 'other' ? t('adminStatsV2.otherGarment') : garmentName(x.g)}</span>
            <span className="st2-stackrow"><Stack parts={[{ value: x.t.factory, color: COLORS[0] }, { value: x.t.shipFees, color: COLORS[1] }, { value: x.t.profit, color: COLORS[2] }]} />
              <b className={margin < MARGIN_TARGET ? 'st2-bad' : ''}>{t('adminStatsV2.marginValue', { value: dec(margin) })}</b>{x.g !== 'all' && margin < MARGIN_TARGET && <Tag tone="bad">{t('adminStatsV2.belowTarget')}</Tag>}</span></li>; })}</ul>
          : <Empty text={t('adminStatsV2.noPaidOrders')} />}
      </Card>
      <Card title={t('adminStatsV2.revenueBySource')} help={t('adminStatsV2.thisPeriod')}>
        {now.revenue ? <BarList format={() => ''} rows={ORDER_TYPES.map((type, i) => ({ label: typeName(type), value: bySource[i], max: now.revenue, extra: m.short(bySource[i]) + ' · ' + pct(share(bySource[i], now.revenue)) }))} /> : <Empty text={t('adminStatsV2.noPaidOrders')} />}
        <h3 className="st2-sub">{t('adminStatsV2.samplesVsBulk')}</h3>
        {now.revenue ? <><Stack label={t('adminStatsV2.samplesVsBulk')} parts={[{ value: totals(samples, convert).revenue, color: COLORS[0] }, { value: totals(bulk, convert).revenue, color: COLORS[1] }]} />
          <Legend items={[[t('adminStatsV2.samples'), COLORS[0], pct(share(totals(samples, convert).revenue, now.revenue))], [t('adminStatsV2.bulk'), COLORS[1], pct(share(totals(bulk, convert).revenue, now.revenue))]]} /></> : <Empty />}
      </Card>
    </div>
    <div className="st2-grid st2-grid-wide">
      <Card title={t('adminStatsV2.avgCostGarment')} help={t('adminStatsV2.avgCostGarmentHelp')}>
        <Table empty={t('adminStatsV2.noPaidOrders')} head={[t('adminStatsV2.garment'), t('adminStatsV2.samplePrice'), t('adminStatsV2.sampleCost'), t('adminStatsV2.bulkUnit'), t('adminStatsV2.factoryUnit'), t('adminStatsV2.avgBulkOrder')]}
          rows={garmentCosts.length ? [...garmentCosts.map(([g, list]) => costRow(g === 'other' ? t('adminStatsV2.otherGarment') : garmentName(g), list)), costRow(t('adminStatsV2.allGarments'), garmentCosts.flatMap(([, l]) => l))] : []} />
      </Card>
      <Card title={t('adminStatsV2.subscriptions')} help={t('adminStatsV2.subscriptionsHelp')}><Empty text={t('adminStatsV2.noSubscriptions')} /></Card>
    </div>
    <div className="st2-grid st2-grid-wide">
      <Card title={t('adminStatsV2.marginByMonth')} help={t('adminStatsV2.marginByMonthHelp', { value: MARGIN_TARGET })}>
        <LineChart label={t('adminStatsV2.marginByMonth')} values={marginByMonth} labels={months.map(monthName)} target={MARGIN_TARGET} />
      </Card>
      <Card title={t('adminStatsV2.cashPayments')} help={t('adminStatsV2.thisPeriod')}>
        <Rows rows={[
          [t('adminStatsV2.moneyIn'), m.short(moneyIn)],
          [t('adminStatsV2.paidToFactories'), m.short(payouts('received'))],
          [t('adminStatsV2.payoutsPending'), m.short(payouts('pending'))],
          [t('adminStatsV2.outstanding'), m.short(sumBal(balances)), t('adminStatsV2.invoices', { count: balances.length })],
          [t('adminStatsV2.overdue'), m.short(sumBal(overdue)), overdue.length ? <Tag tone="bad">{t('adminStatsV2.overdueCount', { count: overdue.length })}</Tag> : undefined],
          [t('adminStatsV2.refundsChargebacks'), m.short(refunds)],
        ]} />
        <h3 className="st2-sub">{t('adminStatsV2.revenueByCurrency')}</h3>
        {byCurrency.some(Boolean) ? <><Stack label={t('adminStatsV2.revenueByCurrency')} parts={byCurrency.map((v, i) => ({ value: v, color: COLORS[i] }))} />
          <Legend items={CURRENCIES.map((code, i) => [code, COLORS[i], pct(share(byCurrency[i], byCurrency.reduce((a, b) => a + b, 0)))])} /></> : <Empty text={t('adminStatsV2.noPaidOrders')} />}
      </Card>
    </div>
    <div className="st2-grid st2-grid-wide">
      <Card title={t('adminStatsV2.belowMargin')} help={t('adminStatsV2.belowMarginHelp', { value: MARGIN_TARGET })}>
        <Table empty={t('adminStatsV2.noBelowMargin')} head={[t('adminStatsV2.order'), t('adminStatsV2.brand'), t('adminStatsV2.garment'), t('adminStatsV2.revenue'), t('adminStatsV2.factoryCost'), t('adminStatsV2.margin')]}
          rows={below.map(({ o, e }) => [<Link to={'/superadmin/orders/' + encodeURIComponent(o.id)}>{o.name || o.id.slice(0, 8)}</Link>, (o.brand && c.names.get(o.brand)) || t('adminStatsV2.unknownAccount'), o.garment ? garmentName(o.garment) : t('adminStatsV2.none'),
            m.full(e!.revenue), m.full(e!.factory), <>{pct(share(e!.profit, e!.revenue))} <Tag tone="bad">{t('adminStatsV2.low')}</Tag></>])} />
      </Card>
      <Card title={t('adminStatsV2.next30')} help={t('adminStatsV2.next30Help')}>
        <div className="st2-pair"><div><span>{t('adminStatsV2.forecast')}</span><strong>{m.short(forecast)}</strong></div></div>
        <BarList format={() => ''} rows={[
          { label: t('adminStatsV2.confirmedOrders'), value: confirmed ?? 0, max: Math.max(1, forecast ?? 0), extra: m.short(confirmed) },
          { label: t('adminStatsV2.likelyQuotes'), value: likely ?? 0, max: Math.max(1, forecast ?? 0), extra: m.short(likely) },
        ]} />
        <p className="st2-foot">{t('adminStatsV2.next30Note', { value: Math.round(winRate * 100) })}</p>
      </Card>
    </div>
  </>;
}

/* ---------- Users ---------- */
function Users(c: Ctx & { role: string }) {
  const { r, from, to, prevFrom, compare, role } = c, today = Date.parse(r.generatedAt);
  const people = r.users.filter(u => u.role !== 'team' && (!role || u.role === role));
  const accounts = people.filter(u => u.role === 'brand' || u.role === 'manufacturer');
  const newNow = accounts.filter(u => within(u.created, from, to)), newPrev = accounts.filter(u => within(u.created, prevFrom, from));
  const active = (list: typeof r.users, d: number) => list.filter(u => u.lastActive && today - at(u.lastActive) <= d * 864e5).length;
  const weekStart = (ms: number) => { const d = new Date(ms); const day = (d.getUTCDay() + 6) % 7; return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day); };
  const weeks = Array.from({ length: 12 }, (_, i) => weekStart(today) - (11 - i) * 7 * 864e5);
  const signups = weeks.map(w => ['brand', 'manufacturer'].map(rl => accounts.filter(u => u.role === rl && at(u.created) >= w && at(u.created) < w + 7 * 864e5).length));
  const roles = ['brand', 'manufacturer', 'factory_worker', 'team'] as const;
  const roleRows = roles.map(rl => { const list = r.users.filter(u => u.role === rl); return [roleName(rl), num(active(list, 1)), num(active(list, 7)), num(active(list, 30))]; });
  const everyone = r.users;
  const newBrands = newNow.filter(u => u.role === 'brand'), newFactories = newNow.filter(u => u.role === 'manufacturer');
  const step = (list: typeof r.users, key: string) => share(list.filter(u => u.steps?.[key]).length, list.length);
  const ordersByBrand = c.all.reduce<Record<string, number>>((acc, o) => { if (o.brand) acc[o.brand] = (acc[o.brand] || 0) + 1; return acc; }, {});
  const factoryOrders = c.all.reduce<Record<string, number>>((acc, o) => { if (o.factory) acc[o.factory] = (acc[o.factory] || 0) + 1; return acc; }, {});
  const replies = new Map(r.factories.map(f => [f.id, f.replyH]));
  const risk = accounts.filter(u => (u.role === 'brand' ? ordersByBrand[u.id] : factoryOrders[u.id]) && (!u.lastActive || today - at(u.lastActive) > 14 * 864e5))
    .map(u => { const idle = u.lastActive ? Math.floor((today - at(u.lastActive)) / 864e5) : null; const slow = u.role === 'manufacturer' && (replies.get(u.id) ?? 0) > 48;
      return { u, idle, signal: idle == null || idle > 30 ? 'noLogins' : slow ? 'slowReplies' : 'quiet' }; })
    .sort((a, b) => (b.idle ?? 1e9) - (a.idle ?? 1e9)).slice(0, 6);
  const countries = Object.entries(accounts.reduce<Record<string, number>>((acc, u) => { const k = u.country || t('adminStatsV2.unknownCountry'); acc[k] = (acc[k] || 0) + 1; return acc; }, {})).sort((a, b) => b[1] - a[1]);
  const sizeBands: [string, (n: number) => boolean][] = [['1', n => n === 1], ['2–5', n => n >= 2 && n <= 5], ['6–10', n => n >= 6 && n <= 10], ['11–25', n => n >= 11 && n <= 25], ['26+', n => n > 25]];
  const sp = r.support;
  return <>
    <div className="st2-kpis">
      <Kpi label={t('adminStatsV2.totalAccounts')} value={num(accounts.length)} delta={<Delta on={compare} cur={accounts.length} prev={accounts.filter(u => at(u.created) < from).length} />} />
      <Kpi label={t('adminStatsV2.newSignups')} value={num(newNow.length)} delta={<Delta on={compare} cur={newNow.length} prev={newPrev.length} />} />
      <Kpi label={t('adminStatsV2.weeklyActive')} value={num(active(people, 7))} help={t('adminStatsV2.weeklyActiveHelp')} />
      <Kpi label={t('adminStatsV2.finishedOnboarding')} value={pct(newNow.length ? share(newNow.filter(u => u.onboarded).length, newNow.length) : null)} delta={<Delta on={compare} mode="pts" cur={newNow.length ? share(newNow.filter(u => u.onboarded).length, newNow.length) : null} prev={newPrev.length ? share(newPrev.filter(u => u.onboarded).length, newPrev.length) : null} />} />
      <Kpi label={t('adminStatsV2.atRisk')} value={num(risk.length)} help={t('adminStatsV2.atRiskHelp')} />
      <Kpi label={t('adminStatsV2.factoryWorkers')} value={num(everyone.filter(u => u.role === 'factory_worker').length)} help={t('adminStatsV2.factoryWorkersHelp')} />
    </div>
    <div className="st2-grid st2-grid-wide">
      <Card title={t('adminStatsV2.signupsByWeek')} help={t('adminStatsV2.signupsByWeekHelp')}>
        <Legend items={[[t('adminStatsV2.brands'), COLORS[0]], [t('adminStatsV2.manufacturers'), COLORS[1]]]} />
        {signups.some(v => v[0] + v[1]) ? <Columns label={t('adminStatsV2.signupsByWeek')} colors={COLORS} bars={weeks.map((w, i) => ({ label: shortDate(new Date(w).toISOString()), values: signups[i] }))} /> : <Empty text={t('adminStatsV2.noSignups')} />}
      </Card>
      <Card title={t('adminStatsV2.activeByRole')} help={t('adminStatsV2.activeByRoleHelp')}>
        <Table head={[t('adminStatsV2.role'), t('adminStatsV2.daily'), t('adminStatsV2.weekly'), t('adminStatsV2.monthly')]} rows={roleRows} />
        <Rows rows={[[t('adminStatsV2.dailyMonthly'), pct(active(people, 30) ? share(active(people, 1), active(people, 30)) : null)]]} />
      </Card>
    </div>
    <div className="st2-grid st2-grid-wide">
      <Card title={t('adminStatsV2.onboarding')} help={t('adminStatsV2.onboardingHelp')}>
        <div className="st2-split">
          <div><h3 className="st2-sub">{t('adminStatsV2.brandsNew', { count: newBrands.length })}</h3>
            {newBrands.length ? <BarList rows={[{ label: t('adminStatsV2.obCreated'), value: 100, max: 100 }, ...['company', 'brandProfile', 'design', 'quote'].map(k => ({ label: t('adminStatsV2.ob_' + k), value: step(newBrands, k), max: 100, color: COLORS[0] }))]} /> : <Empty />}</div>
          <div><h3 className="st2-sub">{t('adminStatsV2.manufacturersNew', { count: newFactories.length })}</h3>
            {newFactories.length ? <BarList rows={['profile', 'capabilities', 'certificates', 'verified'].map(k => ({ label: t('adminStatsV2.ob_' + k), value: step(newFactories, k), max: 100, color: COLORS[1] }))} /> : <Empty />}</div>
        </div>
      </Card>
      <Card title={t('adminStatsV2.accountsAtRisk')} help={t('adminStatsV2.accountsAtRiskHelp')} action={<Link className="st2-link" to="/superadmin/users">{t('adminStatsV2.viewAll')} <ArrowRight size={13} aria-hidden="true" /></Link>}>
        <Table empty={t('adminStatsV2.noRisk')} head={[t('adminStatsV2.account'), t('adminStatsV2.type'), t('adminStatsV2.lastActive'), t('adminStatsV2.signal')]}
          rows={risk.map(x => [x.u.name, roleName(x.u.role), x.idle == null ? t('adminStatsV2.never') : t('adminStatsV2.daysAgo', { count: x.idle }),
            <Tag tone={x.signal === 'noLogins' ? 'bad' : 'warn'}>{t('adminStatsV2.signal_' + x.signal)}</Tag>])} />
      </Card>
    </div>
    <div className="st2-grid">
      <Card title={t('adminStatsV2.whereAccounts')} help={t('adminStatsV2.whereAccountsHelp')}>
        {countries.length ? <><Stack label={t('adminStatsV2.whereAccounts')} parts={countries.slice(0, 5).map(([, v], i) => ({ value: v, color: COLORS[i] }))} />
          <Legend items={countries.slice(0, 5).map(([k, v], i) => [k, COLORS[i], pct(share(v, accounts.length))])} /></> : <Empty />}
      </Card>
      <Card title={t('adminStatsV2.teamSize')} help={t('adminStatsV2.teamSizeHelp')}>
        {accounts.length ? <Columns label={t('adminStatsV2.teamSize')} bars={sizeBands.map(([label, test]) => ({ label, values: [accounts.filter(u => test(u.teamSize)).length] }))} /> : <Empty />}
      </Card>
      <Card title={t('adminStatsV2.support')} help={t('adminStatsV2.supportHelp')}>
        <div className="st2-pair st2-pair-3">
          <div><span>{t('adminStatsV2.chats')}</span><strong>{num(sp.chats)}</strong></div>
          <div><span>{t('adminStatsV2.firstReply')}</span><strong>{minutesLabel(sp.firstReplyMin)}</strong></div>
          <div><span>{t('adminStatsV2.solvedFirst')}</span><strong>{pct(sp.chats ? share(sp.solvedFirst, sp.chats) : null)}</strong></div>
        </div>
        <h3 className="st2-sub">{t('adminStatsV2.topTopics')}</h3>
        {sp.topics.length ? <BarList rows={sp.topics.map(x => ({ label: x.topic === 'general' ? t('adminStatsV2.topicGeneral') : tLabel(x.topic), value: share(x.count, sp.chats), max: 100 }))} /> : <Empty text={t('adminStatsV2.noChats')} />}
      </Card>
    </div>
    <Link className="st2-link st2-journeys" to="/superadmin/statistics?tab=users&view=individual">{t('adminStatsV2.individualJourneys')} <ArrowRight size={13} aria-hidden="true" /></Link>
  </>;
}

/* ---------- Team ---------- */
function Team(c: Ctx) {
  const { r, compare } = c, tm = r.team, today = Date.parse(r.generatedAt);
  const msg = (ch: string) => r.support.response.find(x => x.channel === ch);
  const allReplies = r.support.response.filter(x => x.medianMin != null);
  const replyMedian = allReplies.length ? allReplies.reduce((n, x) => n + (x.medianMin as number) * x.count, 0) / allReplies.reduce((n, x) => n + x.count, 0) : null;
  const avgOpen = tm.people.length ? tm.open / tm.people.length : 0, maxOpen = Math.max(1, ...tm.people.map(p => p.open));
  const overloaded = tm.people.find(p => p.open >= 3 && p.open >= avgOpen * 1.5), lightest = [...tm.people].sort((a, b) => a.open - b.open)[0];
  const response: [string, number | null, number | null, number][] = [
    ['brand', msg('brand')?.medianMin ?? null, msg('brand')?.slowMin ?? null, 60],
    ['manufacturer', msg('manufacturer')?.medianMin ?? null, msg('manufacturer')?.slowMin ?? null, 60],
    ['quotes', tm.quoteReview.medianH == null ? null : tm.quoteReview.medianH * 60, tm.quoteReview.slowH == null ? null : tm.quoteReview.slowH * 60, 480],
    ['qc', tm.qcReview.medianH == null ? null : tm.qcReview.medianH * 60, tm.qcReview.slowH == null ? null : tm.qcReview.slowH * 60, 720],
  ];
  const kinds: [string, number][] = [['orders', tm.kinds.orders], ['factories', tm.kinds.factories], ['support', tm.kinds.support], ['admin', tm.kinds.admin]];
  const kindTotal = kinds.reduce((n, [, v]) => n + v, 0);
  const waiting: [string, { count: number; oldest: string | null }, string][] = [['quotes', tm.waiting.quotes, QUOTES_TO_REVIEW], ['qc', tm.waiting.qc, QUALITY_ORDERS], ['factories', tm.waiting.factories, '/superadmin/manufacturers/submissions'], ['changes', tm.waiting.changes, '/superadmin/orders/communication']];
  const busiest = tm.weekdays.indexOf(Math.max(...tm.weekdays));
  const weekday = (i: number) => new Date(Date.UTC(2024, 0, 1 + i)).toLocaleDateString(cerigaLocale(), { weekday: 'short', timeZone: 'UTC' });
  return <>
    <div className="st2-kpis">
      <Kpi label={t('adminStatsV2.tasksCompleted')} value={num(tm.cur.done)} delta={<Delta on={compare} cur={tm.cur.done} prev={tm.prev.done} />} />
      <Kpi label={t('adminStatsV2.overdueTasks')} value={num(tm.overdue)} help={t('adminStatsV2.openTasks', { count: tm.open })} />
      <Kpi label={t('adminStatsV2.avgClose')} value={daysLabel(tm.cur.avgCloseDays)} delta={<Delta on={compare} better="down" mode="abs" cur={tm.cur.avgCloseDays} prev={tm.prev.avgCloseDays} />} />
      <Kpi label={t('adminStatsV2.quoteReviewTime')} value={hoursLabel(tm.quoteReview.medianH)} help={t('adminStatsV2.reviewedCount', { count: tm.quoteReview.count })} />
      <Kpi label={t('adminStatsV2.qcReviewTime')} value={hoursLabel(tm.qcReview.medianH)} help={t('adminStatsV2.reviewedCount', { count: tm.qcReview.count })} />
      <Kpi label={t('adminStatsV2.messageReply')} value={minutesLabel(replyMedian)} help={t('adminStatsV2.messageReplyHelp')} />
    </div>
    <div className="st2-grid st2-grid-wide">
      <Card title={t('adminStatsV2.tasksByPerson')} help={t('adminStatsV2.thisPeriod')} action={<Link className="st2-link" to="/superadmin/tasks">{t('adminStatsV2.openTasksLink')} <ArrowRight size={13} aria-hidden="true" /></Link>}>
        <Table empty={t('adminStatsV2.noTasks')} head={[t('adminStatsV2.person'), t('adminStatsV2.open'), t('adminStatsV2.done'), t('adminStatsV2.overdue'), t('adminStatsV2.avgCloseShort'), t('adminStatsV2.workload')]}
          rows={tm.people.map(p => [p.name, num(p.open), num(p.done), num(p.overdue), daysLabel(p.avgClose),
            <span className="st2-cap"><Meter value={share(p.open, maxOpen)} tone={p === overloaded ? 'bad' : undefined} />{p === overloaded ? <Tag tone="bad">{t('adminStatsV2.overloaded')}</Tag> : pct(share(p.open, maxOpen))}</span>])} />
        {overloaded && lightest && lightest !== overloaded && <p className="st2-foot">{t('adminStatsV2.rebalance', { name: overloaded.name, other: lightest.name })}</p>}
      </Card>
      <Card title={t('adminStatsV2.tasksByWeek')} help={t('adminStatsV2.last8Weeks')}>
        <Columns label={t('adminStatsV2.tasksByWeek')} bars={tm.weeks.map(w => ({ label: shortDate(w.week), values: [w.done] }))} />
      </Card>
    </div>
    <div className="st2-grid st2-grid-wide">
      <Card title={t('adminStatsV2.responseTimes')} help={t('adminStatsV2.responseTimesHelp')}>
        <Table head={[t('adminStatsV2.channel'), t('adminStatsV2.median'), t('adminStatsV2.slowest10'), t('adminStatsV2.target')]}
          rows={response.map(([k, med, slow, target]) => [t('adminStatsV2.channel_' + k), minutesLabel(med), minutesLabel(slow),
            <>{minutesLabel(target)} {med != null && <Tag tone={med > target ? 'bad' : slow != null && slow > target * 2 ? 'warn' : 'good'}>{t(med > target ? 'adminStatsV2.offTarget' : slow != null && slow > target * 2 ? 'adminStatsV2.slowTail' : 'adminStatsV2.onTarget')}</Tag>}</>])} />
      </Card>
      <Card title={t('adminStatsV2.waitingApproval')} help={t('adminStatsV2.waitingApprovalHelp')}>
        <ul className="st2-waiting">{waiting.map(([k, w, to]) => { const age = w.oldest ? (today - Date.parse(w.oldest)) / 36e5 : null;
          return <li key={k}><div><Link to={to}>{t('adminStatsV2.wait_' + k)}</Link><small>{w.count ? t('adminStatsV2.oldest', { value: hoursLabel(age) }) : t('adminStatsV2.nothingWaiting')}</small></div>
            <b>{num(w.count)}</b>{age != null && age > 24 && <Tag tone={age > 72 ? 'bad' : 'warn'}>{t(age > 72 ? 'adminStatsV2.overdue' : 'adminStatsV2.ageing')}</Tag>}</li>; })}</ul>
      </Card>
    </div>
    <div className="st2-grid st2-grid-wide">
      <Card title={t('adminStatsV2.whereTime')} help={t('adminStatsV2.whereTimeHelp')}>
        {kindTotal ? <><Stack label={t('adminStatsV2.whereTime')} parts={kinds.map(([, v], i) => ({ value: v, color: COLORS[i] }))} />
          <Legend items={kinds.map(([k, v], i) => [t('adminStatsV2.kind_' + k), COLORS[i], pct(share(v, kindTotal))])} /></> : <Empty text={t('adminStatsV2.noTasksDone')} />}
        <div className="st2-pair"><div><span>{t('adminStatsV2.repeatingTasks')}</span><strong>{num(tm.repeating)}</strong></div><div><span>{t('adminStatsV2.blockedTasks')}</span><strong>{num(tm.blocked)}</strong></div></div>
      </Card>
      <Card title={t('adminStatsV2.busiestDays')} help={t('adminStatsV2.busiestDaysHelp')}>
        <Columns label={t('adminStatsV2.busiestDays')} bars={tm.weekdays.map((v, i) => ({ label: weekday(i), values: [v], highlight: v > 0 && i === busiest }))} />
        {tm.weekdays.some(Boolean) && <p className="st2-foot">{t('adminStatsV2.busiestDay', { day: weekday(busiest) })}</p>}
      </Card>
    </div>
  </>;
}

/* ---------- Page ---------- */
export function SuperAdminStatisticsV2({ report, sessions, days, loading, error, tab, onTab, onDays, onRefresh, usersView }: Props) {
  useCerigaTranslation();
  const currency = useCurrency();
  const [compare, setCompare] = useState(true);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [role, setRole] = useState('');
  const [display, setDisplay] = useState<Cur | ''>('');
  const cur: Cur = display || (CURRENCIES.includes(currency?.currency as Cur) ? currency.currency as Cur : 'EUR');
  const convert: Convert = (cents, from) => sumConvertedMinor([{ cents, currency: from }], cur);
  const ctx = useMemo<Ctx | null>(() => {
    if (!report) return null;
    return {
      r: report, s: sessions, all: report.orders, orders: filterOrders(report.orders, filters), convert, cur, compare, onTab,
      from: Date.parse(report.since), to: Date.parse(report.generatedAt) + 1, prevFrom: Date.parse(report.previousSince),
      names: new Map(report.users.map(u => [u.id, u.name])), factories: new Map(report.factories.map(f => [f.id, f.name])),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report, sessions, filters, cur, compare, currency?.rates]);
  const garments = report ? [...new Set(report.orders.map(o => o.garment).filter((g): g is string => !!g))].sort() : [];
  const countries = report ? [...new Set(report.orders.map(o => o.country).filter((g): g is string => !!g))].sort() : [];
  const orderTabs = tab === 'overview' || tab === 'orders' || tab === 'financial';
  const unconverted = ctx ? ctx.orders.filter(o => o.currency && (o.price != null || o.paid > 0) && convert(o.price ?? o.paid, o.currency) === undefined).length : 0;
  const updated = report ? Math.max(0, Math.round((Date.now() - Date.parse(report.generatedAt)) / 60000)) : null;
  const exportCsv = () => {
    if (!ctx) return;
    const rows = ctx.orders.filter(o => within(o.created, ctx.from, ctx.to) || within(o.paidAt, ctx.from, ctx.to));
    const body = csv([[t('adminStatsV2.order'), t('adminStatsV2.created'), t('adminStatsV2.type'), t('adminStatsV2.garment'), t('adminStatsV2.status'), t('adminStatsV2.factory'), t('adminStatsV2.brand'), t('adminStatsV2.country'), t('adminStatsV2.currency'), t('adminStatsV2.price'), t('adminStatsV2.paid'), t('adminStatsV2.paidAt'), t('adminStatsV2.margin')],
      ...rows.map(o => { const e = economics(o, (c, from) => from === o.currency ? c : undefined);
        return [o.name || o.id, o.created.slice(0, 10), o.type, o.garment, o.status, o.factory ? ctx.factories.get(o.factory) : '', o.brand ? ctx.names.get(o.brand) : '', o.country, o.currency, o.price == null ? '' : (o.price / 100).toFixed(2), (o.paid / 100).toFixed(2), o.paidAt?.slice(0, 10), e?.costKnown && e.revenue ? share(e.profit, e.revenue).toFixed(1) : '']; })]);
    const url = URL.createObjectURL(new Blob(['\ufeff' + body], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = 'ceriga-statistics-' + new Date().toISOString().slice(0, 10) + '.csv'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const select = (key: keyof Filters, label: string, options: [string, string][]) => <label className="st2-filter"><span className="sr-only">{label}</span>
    <select className="sa-input sa-select" aria-label={label} value={filters[key]} onChange={e => setFilters(f => ({ ...f, [key]: e.target.value }))}>
      <option value="">{label}</option>{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
    </select></label>;
  return <div className="sa-page admin-statistics st2" aria-busy={loading}>
    <p className="sa-crumb">{t('adminShell.workspace')}<span aria-hidden="true"> / </span>{t('nav.statistics')}</p>
    <header className="sa-page-head">
      <div><h1>{t('nav.statistics')}</h1><p className="sa-page-sub">{t('adminStatsV2.subtitle')}</p></div>
      <div className="sa-page-actions">
        <label className="st2-toggle"><input type="checkbox" checked={compare} onChange={e => setCompare(e.target.checked)} /><span aria-hidden="true" />{t('adminStatsV2.compare')}</label>
        <select className="sa-input sa-select" aria-label={t('adminStatistics.period')} value={days} onChange={e => onDays(Number(e.target.value))}>
          {[7, 30, 90, 365].map(n => <option key={n} value={n}>{t('adminStatistics.lastDays', { count: n })}</option>)}
        </select>
        <button type="button" className="sa-btn sa-btn-outline" disabled={!ctx} onClick={exportCsv}><Download size={14} aria-hidden="true" />{t('adminStatsV2.export')}</button>
        <button type="button" className="sa-btn sa-btn-outline" aria-label={t('adminStatistics.refresh')} disabled={loading} onClick={onRefresh}><RefreshCw size={14} aria-hidden="true" /></button>
      </div>
    </header>
    <nav className="sa-tabs st-tabs" aria-label={t('adminStatistics.sections')}>
      {V2_TABS.map(id => <button key={id} type="button" className="sa-tab" aria-pressed={tab === id} onClick={() => onTab(id)}>{t('adminStatsV2.tab_' + id)}</button>)}
    </nav>
    {!(tab === 'users' && usersView) && tab !== 'usage' && tab !== 'team' && <div className="st2-filters">
      <Filter size={15} aria-hidden="true" />
      {orderTabs ? <>
        {select('garment', t('adminStatsV2.garment'), garments.map(g => [g, garmentName(g)]))}
        {select('type', t('adminStatsV2.orderType'), ORDER_TYPES.map(type => [type, typeName(type)]))}
        {select('factory', t('adminStatsV2.factory'), (report?.factories ?? []).map(f => [f.id, f.name]))}
        {select('country', t('adminStatsV2.country'), countries.map(c => [c, c]))}
        <label className="st2-filter"><span className="sr-only">{t('adminStatsV2.currency')}</span>
          <select className="sa-input sa-select" aria-label={t('adminStatsV2.currency')} value={cur} onChange={e => setDisplay(e.target.value as Cur)}>
            {CURRENCIES.map(code => <option key={code} value={code}>{t('adminStatsV2.currencyValue', { code })}</option>)}
          </select></label>
      </> : <label className="st2-filter"><span className="sr-only">{t('adminStatsV2.accountType')}</span>
        <select className="sa-input sa-select" aria-label={t('adminStatsV2.accountType')} value={role} onChange={e => setRole(e.target.value)}>
          <option value="">{t('adminStatsV2.accountType')}</option>
          {(['brand', 'manufacturer', 'factory_worker'] as const).map(rl => <option key={rl} value={rl}>{roleName(rl)}</option>)}
        </select></label>}
      {updated != null && <span className="st2-updated">{t('adminStatsV2.updated', { count: updated })}</span>}
    </div>}
    {orderTabs && unconverted > 0 && <p role="status" className="st2-note st2-bad">{t('adminStatsV2.unconverted', { count: unconverted, code: cur })}</p>}
    {error && <div role="alert" className="st-error"><span>{tLabel(error)}</span><button type="button" onClick={onRefresh}>{t('common.retry')}</button></div>}
    {tab === 'users' && usersView ? usersView
      : !ctx ? (!error && <p role="status" className="st-loading">{t('adminStatistics.loading')}</p>)
      : tab === 'overview' ? <Overview {...ctx} />
      : tab === 'usage' ? <Usage {...ctx} />
      : tab === 'orders' ? <Orders {...ctx} />
      : tab === 'financial' ? <Financial {...ctx} />
      : tab === 'users' ? <Users {...ctx} role={role} />
      : <Team {...ctx} />}
  </div>;
}
