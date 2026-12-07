import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ArrowUpRight, RefreshCw } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useFactoryAccess } from '../../contexts/FactoryAccessContext';
import { getSupabase, isSupabaseConfigured } from '../../lib/supabaseClient';
import { activeLocale, translateInterface as t, translateInterfaceLabel, useCerigaTranslation, type TranslationKey } from '../../i18n/i18n';
import { garmentTypeLabel } from '../../lib/techPackData';
import { parseFactoryStatistics, type FactoryStatisticsReport } from '../../lib/factoryStatistics';
import { ManufacturerStatisticsView } from './ManufacturerStatisticsView';
import './manufacturer-statistics-redesign.css';
import {ManufacturerFinanceStatistics} from './ManufacturerFinanceStatistics';
const text = (key: string) => t('factoryStatistics.' + key as TranslationKey);
const stageText = (v: string) => text('stage_' + v),
  typeText = (v: string) => text('type_' + v),
  periodText = (v: number) => text('period' + v),
  delayText = (v: string) => text('delay_' + v),
  productionLink = (v: string) => '/manufacturer/fulfilment/' + v + '?step=quality';
const countText = (key: string, count: number) => t('factoryStatistics.' + key as TranslationKey, {
  count
});
const tabs = ['overview', 'production', 'quality', 'quotes', 'finance', 'additional'] as const;
type Tab = typeof tabs[number];
export function ManufacturerStatisticsFigmaView() {
  useCerigaTranslation();
  const {
      user,
      authReady
    } = useAuth(),
    {
      access,
      ready
    } = useFactoryAccess();
  const [days, setDays] = useState(90),
    [garment, setGarment] = useState('all'),
    [type, setType] = useState('all'),
    [tab, setTab] = useState<Tab>('overview');
  const [snapshot, setSnapshot] = useState<{
      key: string;
      report: FactoryStatisticsReport;
    } | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [tick, setTick] = useState(0);
  const canRead = !!access?.permissions.includes('analytics'),
    canFinance = !!access?.permissions.includes('view_financial');
  const key = JSON.stringify([user?.id, access?.factoryId, access?.permissions, days, garment, type]),
    identity = useRef(key);
  identity.current = key;
  const report = snapshot?.key === key && canRead ? snapshot.report : null;
  useEffect(() => {
    let active = true,
      inFlight = false;
    const abort = new AbortController();
    setError('');
    if (!authReady || !ready) {
      setLoading(true);
      return;
    }
    if (!isSupabaseConfigured || !user || !access?.factoryId || !canRead) {
      setError('access');
      setLoading(false);
      return;
    }
    const load = async () => {
      if (inFlight) return;
      inFlight = true;
      setLoading(true);
      try {
        const result = await getSupabase().rpc('factory_statistics_report', {
          p_days: days,
          p_garment: garment,
          p_type: type
        }).abortSignal(abort.signal);
        if (result.error) throw result.error;
        const next = parseFactoryStatistics(result.data);
        if (active && identity.current === key) {
          setSnapshot({
            key,
            report: next
          });
          setError('');
        }
      } catch {
        if (active && identity.current === key) setError('failed');
      } finally {
        inFlight = false;
        if (active && identity.current === key) setLoading(false);
      }
    };
    void load();
    const refresh = () => {
      if (document.visibilityState === 'visible') void load();
    };
    const events = ['focus', 'ceriga-orders-updated', 'ceriga-qc-updated', 'ceriga-manufacturer-data-updated'];
    events.forEach(e => window.addEventListener(e, refresh));
    const timer = setInterval(refresh, 60000);
    return () => {
      active = false;
      abort.abort();
      clearInterval(timer);
      events.forEach(e => window.removeEventListener(e, refresh));
    };
  }, [key, authReady, ready, canRead, tick]);
  const locale = activeLocale(),
    n = (v: number) => new Intl.NumberFormat(locale, {
      maximumFractionDigits: 1
    }).format(v),
    date = (v: string) => new Date(v).toLocaleDateString(locale, {
      day: 'numeric',
      month: 'short'
    }),
    hours = (v: number | null) => v === null ? '—' : n(v) + ' ' + text('hours');
  const shownTabs = tabs.filter(v => v !== 'finance' || canFinance && (!report || report.finance !== null)),
    selected = shownTabs.includes(tab) ? tab : 'overview';
  const shortcut = (to: string, permission: string, label: string) => access?.permissions.includes(permission) ? <Link className="fs-link" to={to}>{text(label)}<ArrowUpRight size={13} /></Link> : null;
  const empty = <p className="fs-empty">{text('noData')}</p>;
  const card = (label: string, value: ReactNode, note: string) => <section className="fs-kpi" key={label}><h2>{text(label)}</h2><strong>{value}</strong><p>{note}</p></section>;
  const panel = (title: string, sub: string, content: ReactNode, action?: ReactNode) => <section className="fs-panel"><header><div><h2>{text(title)}</h2><p>{text(sub)}</p></div>{action}</header>{content}</section>;
  const bars = (rows: {
    label: string;
    value: number;
    count: number;
  }[]) => rows.length ? <div className="fs-bars">{rows.map((row, i) => <div key={row.label}><div><span>{row.label}</span><strong>{hours(row.value)}</strong></div><div className="fs-track"><span className={i === 0 ? 'fs-bar-primary' : ''} style={{
          width: `${row.value / Math.max(1, ...rows.map(v => v.value)) * 100}%`
        }} /></div><p>{countText('records', row.count)}</p></div>)}</div> : empty;
  const capacity = report && <div className="fs-table-wrap"><table><thead><tr>{['week', 'scheduled', 'unscheduled', 'committed', 'available', 'load'].map(k => <th key={k}>{text(k)}</th>)}</tr></thead><tbody>{report.production.weeks.map(w => <tr key={w.week}><td>{date(w.week)}</td><td>{n(w.scheduledOrders)}</td><td>{n(w.unscheduledOrders)}</td><td>{hours(w.committedHours)}</td><td>{hours(w.availableHours)}</td><td>{w.load === null ? text('unknown') : n(w.load) + '%'}</td></tr>)}</tbody></table></div>;
  return <section className="factory-statistics-redesign">
  <header className="fs-heading"><div><p>{text('breadcrumb')}</p><h1>{text('title')}</h1></div><div className="fs-filters"><select aria-label={text('period')} value={days} onChange={e => setDays(Number(e.target.value))}>{[7, 30, 90, 365, 3650].map(v => <option value={v} key={v}>{periodText(v)}</option>)}</select><select aria-label={text('garment')} value={garment} onChange={e => setGarment(e.target.value)}><option value="all">{text('allGarments')}</option>{(report?.garments ?? (garment === 'all' ? [] : [garment])).map(v => <option value={v} key={v}>{translateInterfaceLabel(garmentTypeLabel(v))}</option>)}</select><select aria-label={text('orderType')} value={type} onChange={e => setType(e.target.value)}>{['all', 'sample', 'bulk', 'sample_bulk'].map(v => <option value={v} key={v}>{typeText(v)}</option>)}</select><button className="fs-icon" aria-label={text('refresh')} disabled={loading} onClick={() => setTick(v => v + 1)}><RefreshCw size={14} className={loading ? 'animate-spin' : ''} /></button></div></header>
  <div role="tablist" aria-label={text('title')} className="fs-tabs">{shownTabs.map((v, i) => <button key={v} id={'fs-tab-' + v} role="tab" aria-selected={selected === v} aria-controls="fs-panel" tabIndex={selected === v ? 0 : -1} onClick={() => setTab(v)} onKeyDown={e => {
        let next = i;
        if (e.key === 'ArrowRight') next = (i + 1) % shownTabs.length;else if (e.key === 'ArrowLeft') next = (i + shownTabs.length - 1) % shownTabs.length;else if (e.key === 'Home') next = 0;else if (e.key === 'End') next = shownTabs.length - 1;else return;
        e.preventDefault();
        setTab(shownTabs[next]);
        document.getElementById('fs-tab-' + shownTabs[next])?.focus();
      }}>{text(v)}</button>)}</div>
  {error && <div role="alert" className="fs-error"><div>{text(error)}{report && <p>{text('stale')}</p>}</div><button onClick={() => setTick(v => v + 1)} disabled={loading}>{text('retry')}</button></div>}
  {!report ? <div className="fs-loading" role="status">{loading || !error ? text('loading') : text('unavailable')}</div> : <div id="fs-panel" role="tabpanel" aria-labelledby={'fs-tab-' + selected} aria-busy={loading}>
   {selected === 'overview' && <>
    <div className="fs-kpis fs-kpis-four">{card('risk', report.overview.riskCount === null ? text('unknown') : n(report.overview.riskCount), text('deadlineMissing'))}{card('concentrated', report.overview.bottleneck ? stageText(report.overview.bottleneck) : '—', text('stageNote'))}{card('firstPass', report.quality.firstReviewed ? n(report.quality.firstApproved / report.quality.firstReviewed * 100) + '%' : '—', countText('reviewed', report.quality.firstReviewed))}{card('nextLoad', report.overview.nextWeekLoad === null ? text('unknown') : n(report.overview.nextWeekLoad) + '%', text('capacityMissing'))}</div>
    <div className="fs-columns">{panel('activity', 'activityDescription', <><div className="fs-week-list">{report.overview.activity&&(['production','quality','shipping','quotations'] as const).map(key=><div key={key}><span>{t('statisticsActivity.'+key)}</span><strong>{n(report.overview.activity![key])}</strong></div>)}</div><p className="fs-note">{text('deadlineMissing')} {text('quoteNotDelivery')}</p></>, shortcut('/manufacturer/fulfilment', 'view_orders', 'openProduction'))}{panel('capacity', 'capacityDescription', <><div className="fs-week-list">{report.production.weeks.map(w => <div key={w.week}><span>{date(w.week)}</span><strong>{t('statisticsActivity.scheduled',{count:w.scheduledOrders})}</strong></div>)}</div><p className="fs-note">{text('capacityMissing')}</p></>, shortcut('/manufacturer/capacity', 'calendar', 'calendar'))}</div>
   </>}
   {selected === 'production' && <><div className="fs-columns">{panel('stageDelay', 'stageDescription', bars(report.production.stages.map(s => ({
            label: stageText(s.stage),
            value: s.hours,
            count: s.samples
          }))))}{panel('delayDrivers', 'delayDescription', bars(report.production.delays.map(s => ({
            label: delayText(s.category),
            value: s.hours,
            count: s.samples
          }))))}</div>{panel('capacity', 'capacityDescription', <>{capacity}<p className="fs-note">{text('capacityMissing')}</p></>, shortcut('/manufacturer/capacity', 'calendar', 'calendar'))}<p className="fs-note">{text('timingCoverage')}</p></>}
   {selected === 'quality' && <><div className="fs-kpis">{card('firstPass', report.quality.firstReviewed ? n(report.quality.firstApproved / report.quality.firstReviewed * 100) + '%' : '—', n(report.quality.firstReviewed) + ' ' + text('reviewed'))}{card('correctionCycle', report.quality.medianCorrectionDays === null ? '—' : n(report.quality.medianCorrectionDays) + ' ' + text('days'), countText('correctionDescription', report.quality.correctionSamples))}{card('reviewWait', hours(report.quality.medianReviewHours), text('reviewDescription'))}</div><div className="fs-columns">{panel('correctionReasons', 'reasonsDescription', report.quality.reasons.length ? <ul className="fs-reasons">{report.quality.reasons.map((r, i) => <li key={i}><span>{r.reason === 'Correction requested' ? text('correctionRequested') : r.reason}</span><strong>{n(r.n)}</strong></li>)}</ul> : empty)}{panel('corrections', 'correctionsDescription', report.quality.actions.length ? <ul className="fs-actions">{report.quality.actions.map(r => <li key={r.order_id}><span><strong>{text('order')} {r.order_id.slice(0, 8)}</strong><small>{r.reason === 'Correction requested' ? text('correctionRequested') : r.reason}</small></span>{shortcut(productionLink(r.order_id), 'view_orders', 'open')}</li>)}</ul> : empty, shortcut('/manufacturer/quality', 'view_orders', 'openQuality'))}</div><p className="fs-note">{text('qualityCaution')}</p></>}
   {selected === 'quotes' && <><div className="fs-kpis">{card('turnaround', hours(report.quotes.medianHours), countText('submitted', report.quotes.samples))}{card('revisions', report.quotes.revisionsPerQuote === null ? '—' : n(report.quotes.revisionsPerQuote), text('revisionDescription'))}{card('conversion', report.quotes.conversionEligible ? n(report.quotes.conversionPaid / report.quotes.conversionEligible * 100) + '%' : '—', countText('eligibleSamples', report.quotes.conversionEligible))}</div><div className="fs-columns">{panel('turnaroundType', 'turnaroundDescription', bars(report.quotes.byType.map(r => ({
            label: typeText(r.run_type),
            value: r.hours,
            count: r.samples
          }))))}{panel('repeatWork', 'repeatDescription', <div className="fs-repeat"><div><span>{text('repeatOrders')}</span><strong>{n(report.quotes.repeatOrders)}</strong></div><div><span>{text('returningClients')}</span><strong>{n(report.quotes.repeatCustomers)}</strong></div><p>{text('repeatCaution')}</p></div>, shortcut('/manufacturer/quotations', 'quote', 'openQuotes'))}</div><p className="fs-note">{text('conversionCaution')}</p></>}
   {selected === 'finance' && canFinance && <ManufacturerFinanceStatistics unverifiedReleases={report.overview.activity?.unverified} days={days} garment={garment} type={type} refreshKey={tick}/>}
   {selected === 'additional' && <ManufacturerStatisticsView providedReport={report.additional} embedded />}
   <footer className="fs-footer"><span>{text('coverage')} {new Date(report.since).toLocaleDateString(locale)} – {new Date(report.generatedAt).toLocaleDateString(locale)}</span><span>{loading ? text('updating') : text('updated') + ' ' + new Date(report.generatedAt).toLocaleTimeString(locale, {
            hour: '2-digit',
            minute: '2-digit'
          })}</span></footer>
  </div>}
 </section>;
}
