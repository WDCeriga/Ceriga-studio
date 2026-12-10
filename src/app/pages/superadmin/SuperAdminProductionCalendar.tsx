import { activeLocale as cerigaLocale, translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowUpRight, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { getSupabase, isSupabaseConfigured } from '../../lib/supabaseClient';
import { orderReference } from '../../lib/factoryOrderHistory';
import { calendarRange, dateList, localDate, orderOnDate, shiftDate, shiftMonth, stageName, type CalendarBlock, type CalendarData, type CalendarDay, type CalendarFactory } from '../../lib/productionCalendar';
import './superadmin-production-calendar.css';

/** Superadmin network calendar (Figma "Superadmin · Refined" → Calendar-coverage-1…3). Read-only: factories edit their own schedules. */
type Mode = 'month' | 'week';
type Gap = { first: string; last: string; working: number; total: number };

const isoDay = (date: string) => ((new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7) + 1;
const fmtDate = (date: string, options: Intl.DateTimeFormatOptions) => new Date(date + 'T12:00:00Z').toLocaleDateString(cerigaLocale(), { timeZone: 'UTC', ...options });

/** Availability for one day across the manufacturers in view. */
function coverage(day: CalendarDay | undefined): 'none' | 'closed' | 'unknown' | 'open' {
  if (!day || day.total === 0) return 'none';
  if (day.unknown >= day.total) return 'unknown';
  if (day.working === 0) return 'closed';
  return 'open';
}

function factoryDay(factory: CalendarFactory, date: string, blocks: CalendarBlock[]): { kind: 'closed' | 'off' | 'unknown' | 'open'; reason?: string } {
  const block = blocks.find(b => b.manufacturer_id === factory.id && b.status === 'approved' && date >= b.starts_on && date <= b.ends_on);
  if (block) return { kind: 'closed', reason: block.reason };
  if (factory.workdays === null) return { kind: 'unknown' };
  if (!factory.workdays.includes(isoDay(date))) return { kind: 'off' };
  return { kind: 'open' };
}

export function SuperAdminProductionCalendar() {
  useCerigaTranslation();
  const t = cerigaTranslate;
  const [params] = useSearchParams();
  const { user, authReady } = useAuth();
  const today = localDate();
  const [focus, setFocus] = useState(today);
  const [mode, setMode] = useState<Mode>('month');
  const [factory, setFactory] = useState(() => params.get('manufacturer') || '');
  const [garment, setGarment] = useState('');
  const [country, setCountry] = useState('');
  const [availability, setAvailability] = useState('all');
  const [workload, setWorkload] = useState('all');
  const [stage, setStage] = useState('all');
  const [loaded, setLoaded] = useState<{ key: string; data: CalendarData } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  const [detail, setDetail] = useState('');

  const range = calendarRange(focus, mode);
  const key = JSON.stringify([user?.id, range.start, range.end, factory, garment, country, availability, workload, stage]);
  const data = loaded?.key === key ? loaded.data : null;
  const month = focus.slice(0, 7);

  useEffect(() => {
    let active = true, inFlight = false;
    const abort = new AbortController();
    if (!authReady) return;
    if (!isSupabaseConfigured || !user) { setLoading(false); setError(t('adminCalendar.signIn')); return; }
    const load = async () => {
      if (inFlight) return;
      inFlight = true; setLoading(true);
      try {
        const response = await getSupabase().rpc('production_calendar', { p_start: range.start, p_end: range.end, p_admin: true, p_factory: factory || null, p_garment: garment, p_country: country, p_availability: availability, p_workload: workload, p_status: stage }).abortSignal(abort.signal);
        if (response.error) throw new Error(response.error.message);
        if (!response.data?.days) throw new Error('The database did not return calendar data');
        if (active) { setLoaded({ key, data: response.data as CalendarData }); setError(''); }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : t('adminCalendar.loadError'));
      } finally { inFlight = false; if (active) setLoading(false); }
    };
    void load();
    const refresh = () => { if (document.visibilityState === 'visible') void load(); };
    const events = ['focus', 'ceriga-manufacturer-data-updated', 'ceriga-orders-updated'];
    events.forEach(event => window.addEventListener(event, refresh));
    const timer = setInterval(refresh, 30000);
    return () => { active = false; abort.abort(); clearInterval(timer); events.forEach(event => window.removeEventListener(event, refresh)); };
  }, [key, authReady, tick]);

  const days = useMemo(() => new Map((data?.days ?? []).map(day => [day.date_key, day])), [data]);
  const factories = useMemo(() => {
    const seen = new Map<string, CalendarFactory>();
    for (const row of data?.factories ?? []) if (!seen.has(row.id) || row.month_start.slice(0, 7) === month) seen.set(row.id, row);
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [data, month]);
  const orders = data?.orders ?? [];
  const blocks = data?.blocks ?? [];
  const dates = dateList(range.start, range.end);
  const monthDates = dates.filter(date => date.slice(0, 7) === month);

  /** Consecutive days with no manufacturer available, within the visible month. */
  const gaps = useMemo(() => {
    const result: Gap[] = [];
    for (const date of mode === 'month' ? monthDates : dates) {
      const day = days.get(date);
      if (coverage(day) !== 'closed' || !day) continue;
      const last = result.at(-1);
      if (last && shiftDate(last.last, 1) === date) last.last = date;
      else result.push({ first: date, last: date, working: day.working, total: day.total });
    }
    return result;
  }, [days, month, mode, range.start]);
  const unknownFactories = factories.filter(f => f.workdays === null);
  const ordersInView = orders.filter(o => dates.some(d => orderOnDate(o, d)));
  const production = (date: string) => days.get(date)?.production ?? orders.filter(o => orderOnDate(o, date) && o.effort_active).length;

  const label = (date: string) => mode === 'month'
    ? fmtDate(month + '-01', { month: 'long', year: 'numeric' })
    : `${fmtDate(range.start, { day: 'numeric' })}–${fmtDate(range.end, { day: 'numeric', month: 'long', year: 'numeric' })}`;
  const gapLabel = (gap: Gap) => gap.first === gap.last ? fmtDate(gap.first, { day: 'numeric', month: 'long' })
    : `${fmtDate(gap.first, { day: 'numeric' })}–${fmtDate(gap.last, { day: 'numeric', month: 'long' })}`;
  const move = (step: number) => setFocus(mode === 'month' ? shiftMonth(focus, step) : shiftDate(focus, step * 7));
  const moreFilters = [country, availability !== 'all', workload !== 'all', stage !== 'all'].filter(Boolean).length;

  const filterSelect = (aria: string, value: string, onChange: (v: string) => void, first: string, options: { value: string; label: string }[], allValue = '') =>
    <select className="sa-input sa-input-outline sa-select" aria-label={aria} value={value} onChange={event => onChange(event.target.value)}>
      <option value={allValue}>{cerigaTranslateLabel(first)}</option>
      {options.map(option => <option key={option.value} value={option.value}>{cerigaTranslateLabel(option.label)}</option>)}
    </select>;

  const dayCell = (date: string) => {
    const day = days.get(date), state = coverage(day), count = production(date), outside = mode === 'month' && date.slice(0, 7) !== month;
    return <button key={date} type="button" className="pc-cell" data-state={state} data-outside={outside || undefined} data-today={date === today || undefined} aria-pressed={detail === date} onClick={() => setDetail(date)}
      aria-label={fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}>
      <span className="pc-date">{Number(date.slice(8))}</span>
      {count > 0 && <span className="sa-pill pc-pill" data-count={count}>{t('adminCalendar.inProduction', { count })}</span>}
      {!outside && day && day.total > 0 && <span className="pc-availability" data-count={state === 'unknown' ? '?' : day.working}>
        {state === 'unknown' ? t('adminCalendar.unconfirmed') : t('adminCalendar.available', { count: day.working })}
      </span>}
    </button>;
  };

  const weekLanes = <div className="pc-lanes" role="table" aria-label={t('adminCalendar.lanes')}>
    <div className="pc-lane pc-lane-head" role="row">
      <span role="columnheader" className="pc-lane-name" />
      {dates.map(date => { const day = days.get(date), state = coverage(day); return <button key={date} type="button" role="columnheader" className="pc-lane-day" data-state={state} aria-pressed={detail === date} onClick={() => setDetail(date)}>
        <strong>{fmtDate(date, { weekday: 'short', day: 'numeric' })}</strong>
        {day && day.total > 0 && <small>{state === 'unknown' ? t('adminCalendar.unconfirmed') : t('adminCalendar.available', { count: day.working })}</small>}
      </button>; })}
    </div>
    {factories.map(row => <div key={row.id} className="pc-lane" role="row">
      <span role="rowheader" className="pc-lane-name">{row.name}</span>
      {dates.map(date => {
        const state = factoryDay(row, date, blocks), work = orders.filter(o => o.manufacturer_id === row.id && orderOnDate(o, date));
        return <div key={date} role="cell" className="pc-lane-cell" data-kind={state.kind}>
          {state.kind === 'closed' && <span className="pc-lane-note">{state.reason ? cerigaTranslateLabel(state.reason) : t('adminCalendar.factoryClosed')}</span>}
          {state.kind === 'off' && <span className="pc-lane-note">{t('adminCalendar.nonWorking')}</span>}
          {work.map(order => <Link key={order.id} to={'/superadmin/orders/' + order.id} className="pc-bar" data-risk={order.at_risk || undefined}>{orderReference(order.id)} · {cerigaTranslateLabel(stageName(order.stage))}</Link>)}
        </div>;
      })}
    </div>)}
    {!factories.length && <p className="pc-empty">{t('adminCalendar.noFactories')}</p>}
  </div>;

  const selectedDay = days.get(detail);
  const dayOrders = orders.filter(o => detail && orderOnDate(o, detail));
  const dueOrders = orders.filter(o => o.due_on === detail);
  const dayBlocks = blocks.filter(b => b.status === 'approved' && detail >= b.starts_on && detail <= b.ends_on);
  const offFactories = factories.filter(f => f.workdays !== null && detail && !f.workdays.includes(isoDay(detail)) && !dayBlocks.some(b => b.manufacturer_id === f.id));
  const nextProduction = detail ? orders.map(o => o.starts_on).filter((d): d is string => Boolean(d && d > detail)).sort()[0] : undefined;
  const factoryName = (id: string) => data?.filterOptions.factories.find(f => f.id === id)?.name || t('adminCalendar.factory');

  return <div className="sa-page admin-production-calendar" aria-busy={loading}>
    <p className="sa-crumb">{t('adminShell.operations')}<span aria-hidden="true"> / </span>{t('adminCalendar.planning')}</p>
    <header className="sa-page-head">
      <h1>{t('adminShell.productionCalendar')}</h1>
      <div className="sa-page-actions"><button type="button" className="sa-btn sa-btn-outline" disabled={loading} onClick={() => setTick(n => n + 1)}>{t('adminCalendar.refresh')}</button></div>
    </header>

    <div className="pc-filters">
      {filterSelect(t('adminCalendar.manufacturer'), factory, setFactory, t('adminCalendar.allManufacturers'), (data?.filterOptions.factories ?? []).map(f => ({ value: f.id, label: f.name })))}
      {filterSelect(t('adminCalendar.garment'), garment, setGarment, t('adminCalendar.allGarments'), (data?.filterOptions.garments ?? []).map(g => ({ value: g, label: cerigaTranslateLabel(g) })))}
      <details className="pc-more">
        <summary className="sa-input sa-input-outline">{t('adminCalendar.moreFilters')}{moreFilters > 0 && <span className="pc-more-count">{moreFilters}</span>}</summary>
        <div className="pc-more-panel">
          <label>{t('adminCalendar.country')}{filterSelect(t('adminCalendar.country'), country, setCountry, t('adminCalendar.anyCountry'), (data?.filterOptions.countries ?? []).filter(Boolean).map(c => ({ value: c, label: c })))}</label>
          <label>{t('adminCalendar.availability')}{filterSelect(t('adminCalendar.availability'), availability, setAvailability, t('adminCalendar.anyAvailability'), [{ value: 'working', label: t('adminCalendar.working') }, { value: 'unavailable', label: t('adminCalendar.unavailable') }, { value: 'unknown', label: t('adminCalendar.unknown') }], 'all')}</label>
          <label>{t('adminCalendar.workload')}{filterSelect(t('adminCalendar.workload'), workload, setWorkload, t('adminCalendar.anyWorkload'), [{ value: 'available', label: t('adminCalendar.workloadAvailable') }, { value: 'busy', label: t('adminCalendar.workloadBusy') }, { value: 'full', label: t('adminCalendar.workloadFull') }, { value: 'unknown', label: t('adminCalendar.unknown') }], 'all')}</label>
          <label>{t('adminCalendar.stage')}{filterSelect(t('adminCalendar.stage'), stage, setStage, t('adminCalendar.anyStage'), ['not_updated', 'preparation', 'cutting', 'sewing', 'finishing', 'quality_control'].map(v => ({ value: v, label: cerigaTranslateLabel(stageName(v)) })), 'all')}</label>
        </div>
      </details>
      <span className="pc-note">{t('adminCalendar.utcNote')}</span>
    </div>

    {error && <div className="sa-alert" role="alert"><span>{cerigaTranslateLabel(error)}</span><button type="button" className="sa-link-button" onClick={() => setTick(n => n + 1)}>{t('adminDashboard.tryAgain')}</button></div>}

    <div className={mode === 'month' ? 'pc-layout' : 'pc-layout pc-layout-full'}>
      <section className="pc-card" aria-labelledby="pc-title">
        <div className="pc-toolbar">
          <h2 id="pc-title">{label(focus)}</h2>
          <div className="pc-controls">
            <button type="button" className="pc-icon" aria-label={t('adminCalendar.previous')} onClick={() => move(-1)}><ChevronLeft aria-hidden /></button>
            <button type="button" className="sa-btn sa-btn-outline pc-small" onClick={() => setFocus(today)}>{t('adminCalendar.today')}</button>
            <button type="button" className="pc-icon" aria-label={t('adminCalendar.next')} onClick={() => move(1)}><ChevronRight aria-hidden /></button>
            <div className="pc-segment" role="group" aria-label={t('adminCalendar.view')}>
              <button type="button" aria-pressed={mode === 'month'} onClick={() => setMode('month')}>{t('adminCalendar.month')}</button>
              <button type="button" aria-pressed={mode === 'week'} onClick={() => setMode('week')}>{t('adminCalendar.week')}</button>
            </div>
          </div>
        </div>
        {mode === 'month' ? <>
          <ul className="pc-legend">
            <li data-kind="production">{t('adminCalendar.legendProduction')}</li>
            <li data-kind="closed">{t('adminCalendar.legendClosed')}</li>
            <li data-kind="unknown">{t('adminCalendar.legendUnknown')}</li>
          </ul>
          {!data && loading ? <p className="pc-empty" role="status">{t('adminCalendar.loading')}</p> : <div className="pc-grid" role="grid">
            {dates.slice(0, 7).map(date => <span key={'h' + date} className="pc-weekday" role="columnheader">{fmtDate(date, { weekday: 'short' })}</span>)}
            {dates.map(dayCell)}
          </div>}
        </> : <>
          <p className="pc-subtitle">{t('adminCalendar.lanesNote')}</p>
          {!data && loading ? <p className="pc-empty" role="status">{t('adminCalendar.loading')}</p> : weekLanes}
          <p className="pc-footnote">{t('adminCalendar.selectDayNote')}</p>
        </>}
      </section>

      {mode === 'month' && <aside className="pc-side">
        <section className="pc-side-card">
          <h3>{t('adminCalendar.coverageGaps')}</h3>
          {gaps.length ? <>
            <p className="pc-gap">{gapLabel(gaps[0])}</p>
            <p>{t('adminCalendar.gapCount', { working: gaps[0].working, total: gaps[0].total })}</p>
            <p>{gaps.length > 1 ? t('adminCalendar.moreGaps', { count: gaps.length - 1 }) : t('adminCalendar.gapReason')}</p>
            <button type="button" className="sa-btn sa-btn-outline pc-small" onClick={() => setDetail(gaps[0].first)}>{t('adminCalendar.inspectDates')}<ArrowUpRight aria-hidden /></button>
          </> : <p>{t('adminCalendar.noGaps')}</p>}
        </section>
        <section className="pc-side-card">
          <h3>{t('adminCalendar.productionInView')}</h3>
          <p>{t('adminCalendar.ordersInView', { count: ordersInView.length })}</p>
          <p>{t('adminCalendar.selectDay')}</p>
        </section>
        <section className="pc-side-card">
          <h3>{t('adminCalendar.availabilityUnknown')}</h3>
          <p>{unknownFactories.length ? t('adminCalendar.unknownCount', { count: unknownFactories.length }) : t('adminCalendar.allScheduled')}</p>
          <p>{t('adminCalendar.confirmCoverage')}</p>
        </section>
      </aside>}
    </div>

    {detail && <div className="pc-overlay" onClick={() => setDetail('')}>
      <aside className="sa-portal pc-panel" role="dialog" aria-modal="true" aria-labelledby="pc-panel-title" onClick={event => event.stopPropagation()}>
        <header className="pc-panel-head">
          <div>
            <h2 id="pc-panel-title">{fmtDate(detail, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
            <p>{t('adminCalendar.factoriesInView', { count: selectedDay?.total ?? factories.length })}</p>
          </div>
          <button type="button" className="pc-icon" aria-label={t('adminCalendar.close')} onClick={() => setDetail('')}><X aria-hidden /></button>
        </header>
        <section className="pc-panel-card">
          <h3>{selectedDay && selectedDay.total > 0 && selectedDay.working === 0 ? t('adminCalendar.noneAvailable') : t('adminCalendar.availableTitle', { count: selectedDay?.working ?? 0 })}</h3>
          {selectedDay && <p className={selectedDay.working === 0 && selectedDay.total > 0 ? 'pc-alert-text' : undefined}>{t('adminCalendar.daySummary', { working: selectedDay.working, unavailable: selectedDay.unavailable, unknown: selectedDay.unknown })}</p>}
          {(dayBlocks.length > 0 || offFactories.length > 0) && <p>{t('adminCalendar.closureSummary', { closures: dayBlocks.length, off: offFactories.length })}</p>}
          {dayBlocks.length > 0 && <ul className="pc-list">{dayBlocks.map(block => <li key={block.id}><strong>{factoryName(block.manufacturer_id)}</strong><span>{block.reason ? cerigaTranslateLabel(block.reason) : t('adminCalendar.factoryClosed')}</span></li>)}</ul>}
        </section>
        <section className="pc-panel-card">
          <h3>{t('adminCalendar.scheduledProduction')}</h3>
          {dayOrders.length ? <ul className="pc-list">{dayOrders.map(order => <li key={order.id}><Link to={'/superadmin/orders/' + order.id}>{order.product}</Link><span>{orderReference(order.id)} · {factoryName(order.manufacturer_id)} · {cerigaTranslateLabel(stageName(order.stage))}</span></li>)}</ul>
            : <><p>{t('adminCalendar.noProduction')}</p>{nextProduction && <p>{t('adminCalendar.nextProduction', { date: fmtDate(nextProduction, { day: 'numeric', month: 'long' }) })}</p>}</>}
        </section>
        <section className="pc-panel-card">
          <h3>{t('adminCalendar.deadlines')}</h3>
          {dueOrders.length ? <ul className="pc-list">{dueOrders.map(order => <li key={order.id}><Link to={'/superadmin/orders/' + order.id}>{order.product}</Link><span>{orderReference(order.id)} · {factoryName(order.manufacturer_id)}{order.at_risk ? ' · ' + t('adminCalendar.atRisk') : ''}</span></li>)}</ul>
            : <p>{t('adminCalendar.noDeadlines')}</p>}
        </section>
        <Link to="/superadmin/manufacturers" className="sa-btn sa-btn-outline pc-small">{t('adminCalendar.viewSchedules')}</Link>
      </aside>
    </div>}
  </div>;
}
