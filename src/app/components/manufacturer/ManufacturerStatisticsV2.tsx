import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Download, Filter, Lock, RefreshCw } from 'lucide-react';
import { translateInterface as t, translateInterfaceLabel as tLabel, useCerigaTranslation, type TranslationKey } from '../../i18n/i18n';
import { sumConvertedMinor, useCurrency } from '../../lib/accountCurrency';
import { orderLink, orderReference } from '../../lib/factoryOrderHistory';
import { teamRoleNames } from '../../lib/factoryTeam';
import { at, csv, lastMonths, median, monthKey, share, within, type Convert, type Cur } from '../../lib/statisticsV2';
import {
  activeAt, bookedUnits, clientHabits, confirmedIn, earnings, factoryScore, filterFactoryOrders, firstReviews, groupBy, isOverdue, lateOrders, NO_FACTORY_FILTERS, onTime, passRate,
  REPLY_TARGET_MIN, resampleRate, SCORE_TARGET, unitsOf, waitingToStart, weeklyUpdates, yearStart,
  type FactoryFilters, type FactoryOrder, type FactoryPayout, type FactoryReport,
} from '../../lib/factoryStatisticsV2';
import { BarList, Card, ScoreRing, COLORS, Columns, CURRENCIES, daysLabel, dec, Delta, Empty, INK, Kpi, Legend, LineChart, Meter, minutesLabel, moneyFormat, monthName, num, pct, Rows, shortDate, Stack, sumMoney, Table, Tag } from '../dashboard/statisticsParts';
import { ManufacturerFinanceStatistics } from './ManufacturerFinanceStatistics';
import '../superadmin/superadmin-refined.css';
import '../dashboard/superadmin-statistics.css';
import './manufacturer-statistics-redesign.css';
import './manufacturer-statistics-v2.css';
import { floorText } from './floor/floorText';
import { GarmentMix, Inspected, Patchwork } from './floor/StatsArt';

/** Manufacturer Statistics (Figma "Statistics-v2 · MF"). The superadmin page is separate: SuperAdminStatisticsV2. */
export type FactoryTab = 'overview' | 'operations' | 'quality' | 'finance';
export const FACTORY_TABS: FactoryTab[] = ['overview', 'operations', 'quality', 'finance'];
const DAY = 864e5;
const STAGES = ['preparation', 'cutting', 'sewing', 'cutting_sewing', 'finishing', 'quality_control'];
const GREY = '#c9c9cc';
const tx = (key: string, values?: Record<string, unknown>) => t('factoryStatsV2.' + key as TranslationKey, values);
const garmentName = (g: string | null | undefined) => {
  if (!g || g === 'other') return tx('otherGarment');
  const key = 'adminStatistics.garment_' + g, name = t(key as TranslationKey);
  return name === key ? g.charAt(0).toUpperCase() + g.slice(1) : name;
};
const stageName = (s: string) => t('factoryStatistics.stage_' + s as TranslationKey);
const delayName = (s: string) => t('factoryStatistics.delay_' + s as TranslationKey);
const kindName = (k: string) => tx('kind_' + k);
/** A date-only value, shown without shifting it into the viewer's time zone. */
const dayOnly = (date: string | null) => date ? shortDate(date.slice(0, 10) + 'T12:00:00') : tx('dateUnknown');

type Ctx = {
  r: FactoryReport; orders: FactoryOrder[]; all: FactoryOrder[]; reports: FactoryReport['reports']; payouts: FactoryPayout[]; convert: Convert; cur: Cur; compare: boolean;
  from: number; to: number; prevFrom: number; financial: boolean; names: Map<string, FactoryOrder>; canOpen: boolean;
};
type Row = [ReactNode, ReactNode, ReactNode?];
const Admins = () => <span className="mf-admins"><Lock size={11} aria-hidden="true" />{tx('admins')}</span>;
function OrderRef({ id, c }: { id: string; c: Ctx }) { return c.canOpen ? <Link to={orderLink(id)}>{orderReference(id)}</Link> : <>{orderReference(id)}</>; }
const pendingPayouts = (c: Ctx) => c.payouts.filter(p => p.status === 'pending').sort((a, b) => (a.expectedOn ?? '9').localeCompare(b.expectedOn ?? '9'));
/** The next payout date that has not passed, with everything due that day. */
function nextPayout(c: Ctx) {
  const pending = pendingPayouts(c), next = pending.find(p => p.expectedOn && !isOverdue(p, c.to));
  return next ? { on: next.expectedOn, cents: sumMoney(pending.filter(p => p.expectedOn === next.expectedOn).map(p => [p.cents, p.currency]), c.convert) } : null;
}
const earned = (m: ReturnType<typeof moneyFormat>, e: { orders: number; missing: number; cents: number }) => m.short(e.orders || !e.missing ? e.cents : undefined);

/** Average margin per group, best first, from confirmed orders with complete costs. */
function marginsBy(orders: FactoryOrder[], keys: (o: FactoryOrder) => string[], from: number, to: number, convert: Convert) {
  const rows = confirmedIn(orders, from, to).flatMap(o => keys(o).map(key => ({ key, o })));
  return groupBy(rows, x => x.key).map(([label, xs]) => ({ label, margin: earnings(xs.map(x => x.o), convert).margin }))
    .filter((x): x is { label: string; margin: number } => x.margin != null).sort((a, b) => b.margin - a.margin);
}

/* ---------- Overview ---------- */
function Overview(c: Ctx) {
  const { r, orders, from, to, prevFrom, convert, cur, compare, financial } = c, m = moneyFormat(cur);
  const now = earnings(confirmedIn(orders, from, to), convert), prev = earnings(confirmedIn(orders, prevFrom, from), convert);
  const active = activeAt(orders, to, to), before = activeAt(orders, from, to), waiting = waitingToStart(orders), waitingMoney = earnings(waiting, convert);
  const source = { reports: c.reports, replies: r.replies };
  const score = factoryScore(source, orders, from, to), scorePrev = factoryScore(source, orders, prevFrom, from);
  const payout = nextPayout(c), months = lastMonths(to);
  const monthly = months.map(key => earnings(orders.filter(o => o.confirmedAt && monthKey(at(o.confirmedAt)) === key), convert).cents);
  const best = Math.max(...monthly), thisMonth = orders.filter(o => o.confirmedAt && monthKey(at(o.confirmedAt)) === months[11]);
  const bulkShare = share(earnings(thisMonth.filter(o => o.kind === 'bulk'), convert).cents, monthly[11]);
  const dueSoon = active.filter(o => o.dueAt && at(o.dueAt) < to + 7 * DAY), overdue = dueSoon.filter(o => at(o.dueAt) < to);
  const reportsDue = dueSoon.filter(o => o.qcStatus === 'not_submitted' || o.qcStatus === 'changes_required');
  const meters: [string, number | null, string, boolean][] = [
    ['onTime', score.onTime, pct(score.onTime), (score.onTime ?? 0) >= SCORE_TARGET],
    ['quality', score.quality, pct(score.quality), (score.quality ?? 0) >= SCORE_TARGET],
    ['updates', score.updates, pct(score.updates), (score.updates ?? 0) >= SCORE_TARGET],
    ['reply', score.reply == null ? null : Math.max(4, 100 - (score.reply / 60) * (100 / 48)), minutesLabel(score.reply), (score.reply ?? Infinity) <= REPLY_TARGET_MIN],
  ];
  const week: Row[] = [
    [tx('shipmentsDue'), num(dueSoon.length), overdue.length ? <Tag tone="bad">{tx('overdueCount', { count: overdue.length })}</Tag> : undefined],
    [tx('updatesDue'), num(active.filter(o => !o.updatedThisWeek).length)],
    [tx('reportsDue'), num(reportsDue.length)],
  ];
  if (financial) week.push([tx('payout'), payout ? m.short(payout.cents) : tx('none'), payout ? dayOnly(payout.on) : undefined]);
  const thisWeek = <Card title={tx('thisWeek')} help={tx('thisWeekHelp')}><Rows rows={week} /></Card>;
  return <>
    <div className="st2-kpis">
      {financial && <Kpi label={tx('earningsDays', { count: r.days })} value={earned(m, now)} delta={<Delta on={compare} cur={now.missing ? null : now.cents} prev={prev.missing ? null : prev.cents} />} />}
      <Kpi label={tx('activeOrders')} value={num(active.length)} delta={<Delta on={compare} mode="abs" cur={active.length} prev={before.length} />} />
      <Kpi label={tx('unitsInProduction')} value={num(unitsOf(active))} delta={<Delta on={compare} cur={unitsOf(active)} prev={unitsOf(before)} />} />
      <Kpi label={tx('confirmedNotStarted')} value={financial && waiting.length ? earned(m, waitingMoney) : num(waiting.length)} help={tx('ordersWaiting', { count: waiting.length })} />
      {financial && <Kpi label={tx('nextPayout')} value={payout ? m.short(payout.cents) : tx('none')} help={payout ? tx('payoutScheduled', { date: dayOnly(payout.on) }) : tx('noPayoutScheduled')} />}
      <Kpi label={tx('factoryScore')} value={score.score == null ? tx('none') : tx('outOf100', { value: score.score })} delta={<Delta on={compare} mode="abs" cur={score.score} prev={scorePrev.score} />} />
    </div>
    <div className={'st2-grid ' + (financial ? 'st2-grid-wide' : 'mf-grid-2')}>
      {financial && <Card title={tx('earningsByMonth')} help={tx('earningsByMonthHelp')}>
        {best > 0 ? <><Columns label={tx('earningsByMonth')} colors={['var(--sp-2, #a9c1f0)']} format={m.short} bars={months.map((key, i) => ({ label: monthName(key), values: [monthly[i]], highlight: i === 11 }))} />
          {monthly[11] > 0 && <p className="st2-foot">{monthly[11] >= best && monthly.filter(Boolean).length > 1 && tx('bestMonth') + ' '}{tx('bulkShare', { value: Math.round(bulkShare) })}</p>}</> : <Empty text={tx('noEarnings')} />}
      </Card>}
      <Card title={tx('factoryScore')} help={tx('factoryScoreHelp')}>
        {score.score == null ? <Empty text={tx('noScore')} /> : <ScoreRing value={score.score} note={tx('outOf')} />}
        <ul className="st2-barlist">{meters.map(([key, value, label, good]) => <li key={key}>
          <div><span>{tx('score_' + key)}</span><b>{label} {value != null && <Tag tone={good ? 'good' : 'warn'}>{tx(good ? 'onTarget' : 'belowTarget')}</Tag>}</b></div>
          <Meter value={value ?? 0} tone={value != null && !good ? 'warn' : undefined} /></li>)}</ul>
        {score.gain && <p className="mf-tip">{tx('gain_' + score.gain.part, { count: score.gain.points })}</p>}
        <p className="st2-foot">{tx('scoreWeights')}</p>
      </Card>
      {!financial && thisWeek}
    </div>
    <div className="st2-grid mf-grid-1"><Card title={floorText('workDays')} help={floorText('workDaysHelp')}><Patchwork to={to} label={count => floorText('workCount', { count })} events={[...orders.flatMap(o => [o.startedAt, o.dispatchedAt, ...o.updates.filter(u => u.ok).map(u => u.at)]), ...c.reports.map(x => x.submitted)].filter((at): at is string => Boolean(at))} /></Card></div>
    <div className={'st2-grid ' + (financial ? 'st2-grid-wide' : 'mf-grid-1')}><Insights {...c} />{financial && thisWeek}</div>
  </>;
}
function Insights(c: Ctx) {
  const { orders, all, from, to, convert, financial, r } = c, items: [string, 'good' | 'warn' | 'bad', string][] = [];
  const quiet = orders.filter(o => o.updates.some(u => !u.ok && within(u.at, from, to)));
  if (quiet.length) items.push(['updates', 'warn', tx('insightUpdates', { count: quiet.length, orders: quiet.slice(0, 3).map(o => orderReference(o.id)).join(', ') })]);
  if (financial) {
    const methods = marginsBy(orders, o => o.decorations, yearStart(to), to, convert), low = methods[methods.length - 1];
    if (methods.length > 1) items.push(['margin', 'good', tx('insightMargin', { best: methods[0].label, value: Math.round(methods[0].margin), other: low.label, otherValue: Math.round(low.margin) })]);
    const uncosted = earnings(confirmedIn(orders, yearStart(to), to), convert).uncosted;
    if (uncosted) items.push(['margin', 'warn', tx('insightCosts', { count: uncosted })]);
  }
  const next = bookedUnits(all, to)[1], capacity = r.factory.capacity;
  if (capacity) {
    const free = capacity - next.units, month = monthName(next.key);
    items.push(['capacity', free < 0 ? 'bad' : 'good', free < 0 ? tx('insightOverbooked', { month, count: -free }) : tx('insightCapacity', { month, value: Math.round(share(next.units, capacity)), free: num(free) })]);
  }
  const lates = lateOrders(orders, from, to), top = groupBy(lates.flatMap(o => o.delays), d => d)[0];
  if (top) items.push(['delays', 'warn', tx('insightDelay', { reason: delayName(top[0]), value: Math.round(share(top[1].length, lates.length)) })]);
  return <Card title={tx('insights')} help={tx('insightsHelp')}>
    {items.length ? <ul className="st2-attn">{items.map(([tag, tone, text], i) => <li key={i}><Tag tone={tone}>{tx('tag_' + tag)}</Tag><span>{text}</span></li>)}</ul> : <Empty text={tx('noInsights')} />}
  </Card>;
}

/* ---------- Operations ---------- */
function Operations(c: Ctx) {
  const { r, orders, all, from, to, prevFrom, compare } = c;
  const rate = (kind?: string) => { const rows = kind ? orders.filter(o => o.kind === kind) : orders; return [onTime(rows, from, to), onTime(rows, prevFrom, from)] as const; };
  const [bulk, bulkPrev] = rate('bulk'), [sample, samplePrev] = rate('sample'), [sent, sentPrev] = rate();
  const upd = weeklyUpdates(orders, from, to), updPrev = weeklyUpdates(orders, prevFrom, from), again = resampleRate(orders, from, to), againPrev = resampleRate(orders, prevFrom, from);
  const months = bookedUnits(all, to), capacity = r.factory.capacity, next = months[1], ids = new Set(orders.map(o => o.id));
  const stages = groupBy(r.stages.filter(s => ids.has(s.order) && within(s.at, from, to)), s => s.stage)
    .map(([stage, rows]) => ({ stage, planned: median(rows.map(x => x.planned)) ?? 0, actual: median(rows.map(x => x.actual)) ?? 0 }))
    .sort((a, b) => STAGES.indexOf(a.stage) - STAGES.indexOf(b.stage));
  const longest = Math.max(1, ...stages.flatMap(s => [s.planned, s.actual])), worst = [...stages].sort((a, b) => (b.actual - b.planned) - (a.actual - a.planned))[0];
  const late = lateOrders(orders, from, to), reasons = groupBy(late.flatMap(o => o.delays), d => d), unexplained = late.filter(o => !o.delays.length).length;
  const dispatched = orders.filter(o => within(o.dispatchedAt, from, to)), problems = r.problems.filter(p => ids.has(p.order) && within(p.at, from, to));
  const activeIds = new Set(activeAt(all, to, to).map(o => o.id));
  const team = (r.team ?? []).map(p => ({ ...p, active: p.orders.filter(id => activeIds.has(id)).length, reply: median(r.replies.filter(x => x.by === p.id && within(x.at, from, to)).map(x => x.min)) }));
  return <>
    <div className="st2-kpis">
      <Kpi label={tx('onTimeBulk')} value={pct(bulk.rate)} delta={<Delta on={compare} mode="pts" cur={bulk.rate} prev={bulkPrev.rate} />} />
      <Kpi label={tx('onTimeSamples')} value={pct(sample.rate)} delta={<Delta on={compare} mode="pts" cur={sample.rate} prev={samplePrev.rate} />} />
      <Kpi label={tx('avgDaysLate')} value={sent.daysLate == null ? tx('none') : dec(sent.daysLate)} delta={<Delta on={compare && sentPrev.daysLate != null} mode="abs" better="down" cur={sent.daysLate} prev={sentPrev.daysLate} />} help={tx('whenLate')} />
      <Kpi label={tx('updatesOnTime')} value={pct(upd.rate)} delta={<Delta on={compare} mode="pts" cur={upd.rate} prev={updPrev.rate} />} />
      <Kpi label={tx('resampleRate')} value={pct(again.rate)} delta={<Delta on={compare} mode="pts" better="down" cur={again.rate} prev={againPrev.rate} />} />
      <Kpi label={tx('capacityUsed', { month: monthName(next.key) })} value={capacity ? pct(share(next.units, capacity)) : tx('none')} help={tx(capacity ? 'ofMonthlyLimit' : 'noCapacity')} />
    </div>
    <div className="st2-grid st2-grid-wide">
      <Card title={tx('whereDaysGo')} help={tx('whereDaysGoHelp')}>
        {stages.length ? <><Legend items={[[tx('planned'), GREY], [tx('actual'), COLORS[0]]]} />
          <ul className="mf-stages">{stages.map(s => {
            const diff = Math.round((s.actual - s.planned) * 10) / 10;
            return <li key={s.stage}><span>{stageName(s.stage)}</span>
              <div><Meter value={share(s.planned, longest)} color={GREY} /><Meter value={share(s.actual, longest)} color={COLORS[0]} /></div>
              <b>{dec(s.planned)} → {daysLabel(s.actual)}</b>
              <small className={diff > 0 ? 'st2-bad' : undefined}>{diff > 0 ? tx('daysOver', { value: dec(diff) }) : diff < 0 ? tx('daysUnder', { value: dec(-diff) }) : tx('onPlan')}</small></li>;
          })}</ul>
          {worst && worst.actual - worst.planned >= 0.1 && <p className="st2-foot">{tx('worstStage', { stage: stageName(worst.stage), value: dec(worst.actual - worst.planned) })}</p>}</> : <Empty text={tx('noStages')} />}
      </Card>
      <Card title={tx('whyLate')} help={tx('whyLateHelp', { count: late.length })}>
        {late.length ? <BarList rows={[...reasons.map(([k, xs], i) => ({ label: delayName(k), value: share(xs.length, late.length), max: 100, color: i ? INK : COLORS[1] })),
          ...(unexplained ? [{ label: tx('noReason'), value: share(unexplained, late.length), max: 100, color: GREY }] : [])]} /> : <Empty text={tx('noLate')} />}
      </Card>
    </div>
    <div className="st2-grid st2-grid-wide">
      <Card title={tx('capacityNext')} help={capacity ? tx('capacityHelp', { value: num(capacity) }) : undefined}>
        {capacity ? <><Legend items={[[tx('booked'), COLORS[0]], [tx('stillFree'), '#dcdcde']]} />
          <ul className="st2-stackrows">{months.map(x => <li key={x.key}><span>{monthName(x.key)}</span><div className="st2-stackrow">
            <Stack parts={[{ value: Math.min(x.units, capacity), color: x.units > capacity ? '#b03a3a' : COLORS[0] }, { value: Math.max(0, capacity - x.units), color: '#dcdcde' }]} /><b>{pct(share(x.units, capacity))}</b></div></li>)}</ul>
          <p className={next.units > capacity ? 'mf-tip' : 'mf-good'}>{next.units > capacity ? tx('insightOverbooked', { month: monthName(next.key), count: next.units - capacity }) : tx('roomFor', { value: num(capacity - next.units), month: monthName(next.key) })}</p></> : <Empty text={tx('noCapacity')} />}
      </Card>
      <Card title={tx('shipping')} help={tx('thisPeriod')}>
        <Rows rows={[[tx('onTimeDispatch'), pct(sent.rate)], [tx('trackingAdded'), pct(dispatched.length ? share(dispatched.filter(o => o.tracked).length, dispatched.length) : null)], [tx('deliveryProblems'), num(problems.length)]]} />
        {problems.length > 0 && <><h3 className="st2-sub">{tx('recentProblems')}</h3>
          <Rows rows={problems.slice(0, 4).map((p): Row => [<OrderRef id={p.order} c={c} />, <Tag tone={p.resolved ? 'good' : 'warn'}>{tx(p.resolved ? 'resolved' : 'open')}</Tag>, shortDate(p.at)])} /></>}
      </Card>
    </div>
    {r.team && <div className="st2-grid mf-grid-1"><Card title={tx('team')} help={tx('thisPeriod')} action={<Admins />}>
      <Table empty={tx('noTeam')} head={[tx('member'), tx('role'), tx('activeOrders'), tx('updatesPosted'), tx('replyTime'), tx('workload')]}
        rows={team.map(p => { const load = activeIds.size ? share(p.active, activeIds.size) : 0; return [p.name, p.roleName ?? tLabel(teamRoleNames[p.role] ?? p.role), num(p.active), num(p.updates), minutesLabel(p.reply), <span className="st2-cap"><Meter value={load} />{pct(load)}</span>]; })} />
      <p className="st2-foot">{tx('teamNote')}</p>
    </Card></div>}
  </>;
}

/* ---------- Quality ---------- */
function Quality(c: Ctx) {
  const { orders, reports, from, to, prevFrom, compare, names } = c;
  const first = passRate(firstReviews(reports, from, to)), firstPrev = passRate(firstReviews(reports, prevFrom, from));
  const back = (a: number, b: number) => reports.filter(x => x.status === 'changes_required' && within(x.reviewed, a, b)), sent = (a: number, b: number) => reports.filter(x => within(x.submitted, a, b));
  const issues = (a: number, b: number) => { const s = sent(a, b); return s.length ? share(s.filter(x => x.issues).length, s.length) : null; };
  const fix = (a: number, b: number) => median(back(a, b).map(x => x.fixedD)), inspected = (a: number, b: number) => new Set(sent(a, b).map(x => x.order)).size;
  const again = resampleRate(orders, from, to), againPrev = resampleRate(orders, prevFrom, from), months = lastMonths(to);
  const reviews = firstReviews(reports, 0, to), trend = months.map(key => passRate(reviews.filter(x => monthKey(at(x.reviewed)) === key))), current = [...trend].reverse().find(v => v != null) ?? null;
  const garments = groupBy(firstReviews(reports, Math.min(from, to - 90 * DAY), to), x => names.get(x.order)?.garment ?? 'other')
    .map(([garment, xs]) => ({ garment, count: xs.length, pass: passRate(xs) ?? 0, back: xs.filter(x => x.status === 'changes_required').length }));
  const top = garments.length > 1 ? Math.max(...garments.map(g => g.pass)) : null, returned = back(from, to).reverse(), latest = [...reports].reverse().slice(0, 6);
  return <>
    <div className="st2-kpis">
      <Kpi label={tx('firstPass')} value={pct(first)} delta={<Delta on={compare} mode="pts" cur={first} prev={firstPrev} />} />
      <Kpi label={tx('sentBack')} value={num(returned.length)} delta={<Delta on={compare} mode="abs" better="down" cur={returned.length} prev={back(prevFrom, from).length} />} />
      <Kpi label={tx('withIssues')} value={pct(issues(from, to))} delta={<Delta on={compare} mode="pts" better="down" cur={issues(from, to)} prev={issues(prevFrom, from)} />} />
      <Kpi label={tx('timeToFix')} value={daysLabel(fix(from, to))} delta={<Delta on={compare} mode="abs" better="down" cur={fix(from, to)} prev={fix(prevFrom, from)} />} />
      <Kpi label={tx('resamples')} value={num(again.count)} delta={<Delta on={compare} mode="abs" better="down" cur={again.count} prev={againPrev.count} />} />
      <Kpi label={tx('ordersInspected')} value={num(inspected(from, to))} delta={<Delta on={compare} mode="abs" cur={inspected(from, to)} prev={inspected(prevFrom, from)} />} />
    </div>
    <div className="st2-grid st2-grid-wide">
      <Card title={tx('passRate')} help={tx('passRateHelp', { value: SCORE_TARGET })}>
        {current == null ? <Empty text={tx('noReviews')} /> : <><LineChart label={tx('passRate')} values={trend} labels={months.map(monthName)} target={SCORE_TARGET} />
          <p className="st2-foot">{current >= SCORE_TARGET ? tx('passAbove') : tx('passBelow', { count: Math.round(SCORE_TARGET - current) })}</p></>}
      </Card>
      <Card title={tx('whySentBack')} help={tx('whySentBackHelp')}>
        {returned.length ? <ul className="mf-reasons">{returned.slice(0, 5).map(x => <li key={x.order + x.version}><p>{x.reason ?? tx('noReason')}</p><small><OrderRef id={x.order} c={c} /> · {shortDate(x.reviewed ?? x.submitted)}</small></li>)}</ul> : <Empty text={tx('noneSentBack')} />}
      </Card>
    </div>
    <div className="st2-grid st2-grid-wide">
      <Card title={tx('byGarment')} help={t('adminStatistics.lastDays', { count: Math.max(90, c.r.days) })}>
        <Table empty={tx('noReviews')} head={[tx('garment'), tx('inspected'), tx('firstPass'), tx('sentBack')]} rows={garments.map(g => [garmentName(g.garment), num(g.count),
          <>{pct(g.pass)} {g.pass < SCORE_TARGET ? <Tag tone="warn">{tx('belowTarget')}</Tag> : g.pass === top && <Tag tone="good">{tx('best')}</Tag>}</>, num(g.back)])} />
      </Card>
      <Card title={tx('latestResults')} help={tx('latestResultsHelp')}>
        {latest.length > 0 && <Inspected items={[...reports].reverse().slice(0, 24).map(x => ({ key: x.order + x.version, garment: names.get(x.order)?.garment ?? 'other', state: x.status, tip: (names.get(x.order)?.name || garmentName(names.get(x.order)?.garment)) + '\n' + shortDate(x.reviewed ?? x.submitted) }))} />}
        {latest.length ? <Rows rows={latest.map((x): Row => [<span className="mf-result"><span>{names.get(x.order)?.name || garmentName(names.get(x.order)?.garment)}</span><small><OrderRef id={x.order} c={c} /> · {shortDate(x.reviewed ?? x.submitted)}</small></span>,
          x.status === 'approved' ? <Tag tone="good">{tx('passed')}</Tag> : x.status === 'changes_required' ? <Tag tone="bad">{tx('changesNeeded')}</Tag> : <Tag tone="warn">{tx('inReview')}</Tag>])} /> : <Empty text={tx('noReports')} />}
      </Card>
    </div>
  </>;
}

/* ---------- Finance & clients ---------- */
function Finance(c: Ctx & { onSaved: () => void }) {
  const { r, orders, payouts, to, convert, cur, compare } = c, m = moneyFormat(cur), [costs, setCosts] = useState(false);
  const start = yearStart(to), lastStart = yearStart(start - 1), ytd = confirmedIn(orders, start, to);
  const now = earnings(ytd, convert), prev = earnings(confirmedIn(orders, lastStart, lastStart + (to - start)), convert);
  const received = payouts.filter(p => p.status === 'received' && within(p.receivedAt, start, to)), pending = pendingPayouts(c), late = pending.filter(p => isOverdue(p, to)), next = nextPayout(c);
  const money = (rows: FactoryPayout[]) => sumMoney(rows.map(p => [p.cents, p.currency]), convert);
  const garments = groupBy(ytd.filter(o => o.value != null && o.currency), o => o.garment ?? 'other')
    .map(([garment, rows]) => ({ garment, sample: earnings(rows.filter(o => o.kind === 'sample'), convert).cents, bulk: earnings(rows.filter(o => o.kind === 'bulk'), convert).cents })).sort((a, b) => b.sample + b.bulk - a.sample - a.bulk);
  const samples = garments.reduce((n, g) => n + g.sample, 0), margins = marginsBy(orders, o => [o.garment ?? 'other'], start, to, convert), habits = clientHabits(orders, start, to);
  const clients = groupBy(ytd, o => o.client).map(([code, rows]) => ({ code, count: rows.length, e: earnings(rows, convert), last: Math.max(...rows.map(o => at(o.confirmedAt))) })).sort((a, b) => b.e.cents - a.e.cents);
  const returning = clients.filter(x => habits.returning.has(x.code)).reduce((n, x) => n + x.e.cents, 0), clientMoney = clients.reduce((n, x) => n + x.e.cents, 0);
  const mix = groupBy(ytd, o => o.garment ?? 'other'), fabrics = groupBy(ytd, o => o.fabric), decorations = groupBy(ytd.flatMap(o => o.decorations), d => d);
  const bulkUnits = ytd.filter(o => o.kind === 'bulk' && o.units).map(o => o.units as number), moq = r.factory.moq;
  const sizes: Row[] = [[tx('medianSize'), bulkUnits.length ? tx('units', { count: Math.round(median(bulkUnits)!) }) : tx('none')]];
  if (moq) sizes.push([tx('underMinimum', { value: num(moq) }), pct(bulkUnits.length ? share(bulkUnits.filter(u => u < moq).length, bulkUnits.length) : null)]);
  sizes.push([tx('largest'), bulkUnits.length ? tx('units', { count: Math.max(...bulkUnits) }) : tx('none')]);
  const clientTag = (code: string, weeks: number) => weeks >= 5 ? <Tag tone="warn">{tx('quiet', { count: weeks })}</Tag> : habits.returning.has(code) ? <Tag tone="good">{tx('repeat')}</Tag> : <Tag tone="good">{tx('new')}</Tag>;
  const shareRows = (rows: [string, unknown[]][]) => rows.length ? <BarList rows={rows.slice(0, 4).map(([label, xs]) => ({ label, value: share(xs.length, ytd.length), max: 100 }))} /> : <Empty text={tx('notRecorded')} />;
  return <>
    <p className="mf-banner"><Lock size={13} aria-hidden="true" />{tx('financeOnly')}</p>
    <div className="st2-kpis">
      <Kpi label={tx('earningsYtd')} value={earned(m, now)} delta={<Delta on={compare} cur={now.missing ? null : now.cents} prev={prev.missing ? null : prev.cents} />} />
      <Kpi label={tx('avgOrderValue')} value={now.orders ? m.full(now.cents / now.orders) : tx('none')} />
      <Kpi label={tx('margin')} value={pct(now.margin)} delta={<Delta on={compare && now.margin != null} mode="pts" cur={now.margin} prev={prev.margin} />} help={tx('marginOn', { costed: now.costed, count: now.orders })} />
      <Kpi label={tx('paidOutYtd')} value={received.length ? m.short(money(received)) : tx('none')} help={received.length ? tx('payoutCount', { count: received.length }) : tx('noPayoutsYet')} />
      <Kpi label={tx('pendingPayouts')} value={pending.length ? m.short(money(pending)) : tx('none')} help={next ? tx('nextOn', { date: dayOnly(next.on) }) : tx('noPayoutScheduled')} />
      <Kpi label={tx('latePayouts')} value={num(late.length)} />
    </div>
    <div className="st2-grid st2-grid-wide">
      <Card title={tx('earningsByGarment')} help={tx('ytdSplit')}>
        {now.cents > 0 ? <><Legend items={[[tx('samples'), COLORS[0]], [tx('bulk'), COLORS[1]]]} />
          <Columns label={tx('earningsByGarment')} colors={[COLORS[0], COLORS[1]]} format={m.short} bars={garments.slice(0, 8).map(g => ({ label: garmentName(g.garment), values: [g.sample, g.bulk] }))} />
          <p className="st2-foot">{tx('garmentFoot', { garment: garmentName(garments[0].garment), value: Math.round(share(garments[0].sample + garments[0].bulk, now.cents)), samples: Math.round(share(samples, now.cents)) })}</p></> : <Empty text={tx('noEarnings')} />}
      </Card>
      <Card title={tx('marginByGarment')} help={tx('marginByGarmentHelp')}>
        {margins.length ? <BarList rows={margins.map((x, i) => ({ label: garmentName(x.label), value: x.margin, max: 100, extra: margins.length > 1 && (i === 0 || i === margins.length - 1) ? <><Tag tone={i ? 'warn' : 'good'}>{tx(i ? 'lowest' : 'best')}</Tag> </> : undefined }))} /> : <Empty text={tx('noCosts')} />}
        {now.uncosted > 0 && <p className="mf-tip">{tx('uncosted', { count: now.uncosted })}</p>}
        <button type="button" className="sa-btn sa-btn-outline mf-costs-button" aria-expanded={costs} onClick={() => setCosts(v => !v)}>{tx(costs ? 'closeCosts' : 'addCosts')}</button>
      </Card>
    </div>
    {costs && <div className="st2-grid mf-grid-1"><div className="factory-statistics-redesign mf-costs"><ManufacturerFinanceStatistics costsOnly days={3650} garment="all" type="all" onSaved={c.onSaved} /></div></div>}
    <div className="st2-grid st2-grid-wide">
      <Card title={tx('topClients')} help={tx('topClientsHelp')}>
        <Table empty={tx('noClients')} head={[tx('client'), tx('orders'), tx('revenue'), tx('margin'), tx('lastOrder')]}
          rows={clients.slice(0, 6).map(x => [x.code, num(x.count), earned(m, x.e), pct(x.e.margin), <>{shortDate(new Date(x.last).toISOString())} {clientTag(x.code, Math.floor((to - x.last) / (7 * DAY)))}</>])} />
      </Card>
      <Card title={tx('clients')} help={tx('clientsHelp')}>
        <Rows rows={[[tx('reorderRate'), pct(habits.rate)], [tx('daysBetween'), habits.gap == null ? tx('none') : num(Math.round(habits.gap))], [tx('activeClients'), num(habits.active)]]} />
        {clientMoney > 0 && <><h3 className="st2-sub">{tx('earningsFrom')}</h3><Stack label={tx('earningsFrom')} parts={[{ value: returning, color: '#2f9d78' }, { value: clientMoney - returning, color: COLORS[0] }]} />
          <Legend items={[[tx('returning'), '#2f9d78', pct(share(returning, clientMoney))], [tx('new'), COLORS[0], pct(share(clientMoney - returning, clientMoney))]]} /></>}
      </Card>
    </div>
    <div className="st2-grid st2-grid-wide">
      <Card title={tx('whatYouMake')} help={tx('whatYouMakeHelp')}>
        {ytd.length ? <><h3 className="st2-sub">{tx('garments')}</h3>
          <GarmentMix items={mix.slice(0, 5).map(([g, rows]) => ({ key: g, name: garmentName(g), share: share(rows.length, ytd.length) }))} />
          <div className="st2-split"><div><h3 className="st2-sub">{tx('topFabrics')}</h3>{shareRows(fabrics)}</div><div><h3 className="st2-sub">{tx('decoration')}</h3>{shareRows(decorations)}</div></div>
          <h3 className="st2-sub">{tx('orderSize')}</h3><Rows rows={sizes} /></> : <Empty text={tx('noEarnings')} />}
      </Card>
      <Card title={tx('payouts')} help={tx('payoutsHelp')}>
        {payouts.length ? <Rows rows={[...pending, ...payouts.filter(p => p.status === 'received')].slice(0, 8).map((p): Row => {
          const state = p.status === 'received' ? 'paid' : isOverdue(p, to) ? 'late' : p.expectedOn ? 'scheduled' : 'pending';
          return [p.receivedAt && state === 'paid' ? shortDate(p.receivedAt) : dayOnly(p.expectedOn), <>{moneyFormat(p.currency).full(p.cents)} <Tag tone={state === 'paid' ? 'good' : state === 'late' ? 'bad' : 'warn'}>{tx(state)}</Tag></>, <OrderRef id={p.order} c={c} />];
        })} /> : <Empty text={tx('noPayoutsYet')} />}
      </Card>
    </div>
  </>;
}

/* ---------- Page ---------- */
export type ManufacturerStatisticsProps = {
  report: FactoryReport | null; days: number; loading: boolean; error: string; tab: FactoryTab; canOpenOrders: boolean;
  onTab: (tab: FactoryTab) => void; onDays: (days: number) => void; onRefresh: () => void;
};
export function ManufacturerStatisticsV2({ report, days, loading, error, tab, canOpenOrders, onTab, onDays, onRefresh }: ManufacturerStatisticsProps) {
  useCerigaTranslation();
  const currency = useCurrency();
  const [compare, setCompare] = useState(true), [filters, setFilters] = useState<FactoryFilters>(NO_FACTORY_FILTERS), [display, setDisplay] = useState<Cur | ''>('');
  const cur: Cur = display || (CURRENCIES.includes(currency?.currency as Cur) ? currency.currency as Cur : 'EUR');
  const convert: Convert = (cents, from) => sumConvertedMinor([{ cents, currency: from }], cur);
  const ctx = useMemo<Ctx | null>(() => {
    if (!report) return null;
    const orders = filterFactoryOrders(report.orders, filters), ids = new Set(orders.map(o => o.id)), filtered = !!(filters.client || filters.garment || filters.kind);
    return {
      r: report, all: report.orders, orders, reports: report.reports.filter(x => ids.has(x.order)), payouts: (report.payouts ?? []).filter(p => !filtered || ids.has(p.order)),
      convert, cur, compare, financial: report.financial, canOpen: canOpenOrders, names: new Map(report.orders.map(o => [o.id, o])),
      from: Date.parse(report.since), to: Date.parse(report.generatedAt) + 1, prevFrom: Date.parse(report.previousSince),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report, filters, cur, compare, canOpenOrders, currency?.rates]);
  const tabs = FACTORY_TABS.filter(id => id !== 'finance' || report?.financial), shown = tabs.includes(tab) ? tab : 'overview', moneyTab = shown === 'overview' || shown === 'finance';
  const options = (pick: (o: FactoryOrder) => string | null) => [...new Set((report?.orders ?? []).map(pick).filter((v): v is string => !!v))].sort();
  const priced = ctx?.financial ? ctx.orders.filter(o => o.value != null && o.currency) : [];
  const missing = priced.filter(o => o.confirmedAt && convert(o.value!, o.currency!) === undefined).length, unverified = priced.filter(o => o.releasedAt && !o.confirmedAt).length;
  const updated = report ? Math.max(0, Math.round((Date.now() - Date.parse(report.generatedAt)) / 60000)) : null;
  const exportCsv = () => {
    if (!ctx) return;
    const price = (n: number | null) => n == null ? '' : (n / 100).toFixed(2);
    const rows = ctx.orders.filter(o => [o.created, o.confirmedAt, o.dispatchedAt].some(d => within(d, ctx.from, ctx.to)));
    const body = csv([[tx('order'), tx('name'), tx('client'), tx('garment'), tx('sampleBulk'), tx('created'), tx('promised'), tx('dispatched'), tx('unitsColumn'), ...(ctx.financial ? [tx('currency'), tx('revenue'), tx('cost')] : [])],
      ...rows.map(o => [orderReference(o.id), o.name, o.client, o.garment, kindName(o.kind), o.created.slice(0, 10), o.dueAt?.slice(0, 10), o.dispatchedAt?.slice(0, 10), o.units, ...(ctx.financial ? [o.currency, price(o.value), price(o.cost)] : [])])]);
    const url = URL.createObjectURL(new Blob(['\ufeff' + body], { type: 'text/csv;charset=utf-8' })), link = document.createElement('a');
    link.href = url; link.download = 'factory-statistics-' + new Date().toISOString().slice(0, 10) + '.csv'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const select = (key: keyof FactoryFilters, label: string, list: [string, string][]) => list.length > 0 && <label className="st2-filter"><span className="sr-only">{label}</span>
    <select className="sa-input sa-select" aria-label={label} value={filters[key]} onChange={e => setFilters(f => ({ ...f, [key]: e.target.value }))}>
      <option value="">{label}</option>{list.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
    </select></label>;
  return <div className="sa-portal admin-statistics st2 mf-stats" aria-busy={loading}>
    <p className="sa-crumb">{tx('workspace')}<span aria-hidden="true"> / </span>{t('nav.statistics')}</p>
    <header className="sa-page-head">
      <div><h1>{t('nav.statistics')}</h1><p className="sa-page-sub">{tx('subtitle')}</p></div>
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
      {tabs.map(id => <button key={id} type="button" className="sa-tab" aria-pressed={shown === id} onClick={() => onTab(id)}>{tx('tab_' + id)}{id === 'finance' && <Admins />}</button>)}
    </nav>
    <div className="st2-filters">
      <Filter size={15} aria-hidden="true" />
      {select('client', tx('client'), options(o => o.client).map(v => [v, v]))}
      {select('garment', tx('garment'), options(o => o.garment).map(v => [v, garmentName(v)]))}
      {select('kind', tx('sampleBulk'), [['sample', kindName('sample')], ['bulk', kindName('bulk')]])}
      {report?.financial && moneyTab && <label className="st2-filter"><span className="sr-only">{tx('currency')}</span>
        <select className="sa-input sa-select" aria-label={tx('currency')} value={cur} onChange={e => setDisplay(e.target.value as Cur)}>
          {CURRENCIES.map(code => <option key={code} value={code}>{t('adminStatsV2.currencyValue', { code })}</option>)}
        </select></label>}
      {updated != null && <span className="st2-updated">{t('adminStatsV2.updated', { count: updated })}</span>}
    </div>
    {missing > 0 && moneyTab && <p role="status" className="st2-note st2-bad">{t('adminStatsV2.unconverted', { count: missing, code: cur })}</p>}
    {unverified > 0 && moneyTab && <p role="status" className="st2-note">{tx('unverified', { count: unverified })}</p>}
    {error && <div role="alert" className="st-error"><span>{tx('error_' + error)}{report && ' ' + tx('stale')}</span>{error !== 'access' && <button type="button" onClick={onRefresh}>{t('common.retry')}</button>}</div>}
    {!ctx ? !error && <p role="status" className="st-loading">{t('adminStatistics.loading')}</p>
      : shown === 'overview' ? <Overview {...ctx} />
      : shown === 'operations' ? <Operations {...ctx} />
      : shown === 'quality' ? <Quality {...ctx} />
      : <Finance {...ctx} onSaved={onRefresh} />}
  </div>;
}
