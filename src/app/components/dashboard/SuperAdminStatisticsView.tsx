import { ORDERS_TO_ASSIGN, QUALITY_ORDERS } from '../../lib/ordersLinks';
import { activeLocale as cerigaLocale, translateInterface as t, translateInterfaceLabel as tLabel, useCerigaTranslation } from '../../i18n/i18n';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import { sumConvertedMinor, formatAccountTotal, useCurrency } from '../../lib/accountCurrency';
import { formatMoney } from '../../lib/currency';
import type { Report } from '../PortalReport';
import './superadmin-statistics.css';

/** Superadmin Statistics (Figma "Superadmin · Refined" → Statistics-Overview/Builder/Users/Operations/Financial). */
export type ConnectedReport = Report & { operations?: { active: number; assignment: number; production: number; quoteReview: number; qcPending: number; delayed: number; dispatch: number; qcChangesRequired?: number }; pendingRequests?: number };
type Bucket = 'not_due' | 'overdue_1_30' | 'overdue_31_plus' | 'no_due_date';
type Money = { currency: 'EUR' | 'USD' | 'GBP'; cents: number; count: number };
export type RefinedReport = {
  days: number; generatedAt: string;
  builder: {
    users: number; designsSaved: number; ordersSubmitted: number; orderingUsers: number; returnedDesigns: number; medianHoursToOrder: number | null;
    funnel: { saved: number; progressed: number; completed: number; ordered: number };
    stops: { step: number; drafts: number; median_days_idle: number | null }[];
    garments: { garment: string; users: number; designs: number; completed: number }[];
  };
  financial: {
    /** kind: deposit (first payment below the price), final_balance (a later payment) or paid_in_full. */
    payments: (Money & { kind: string })[];
    /** bucket: from the balance-due date a super admin sets on the order. */
    balances: (Money & { bucket: Bucket })[];
    payoutsReceived: Money[]; payoutsPending: Money[];
    /** Refunds and chargebacks recorded on orders. */
    adjustments?: (Money & { kind: 'refund' | 'chargeback' })[];
  };
  /** Tracked builder sessions (admin_statistics_sessions); absent or empty until customers use the builder with tracking on. */
  sessions?: SessionReport;
};
export type SessionReport = {
  trackingSince: string | null; sessions: number; users: number; totalActiveSeconds: number; medianActiveSeconds: number | null; medianSecondsToFirstEdit: number | null; returnedWithin7Days: number;
  funnel: { opened: number; edited: number; saved: number; exported: number; ordered: number };
  outcomes: { left: number; saved: number; exported: number; ordered: number };
  ends: { step: number; sessions: number; median_active: number | null }[];
  features: { feature: string; users: number; uses: number; repeat_users: number }[];
  uploads: { attempts: number; failed: number };
};
const tracked = (refined: RefinedReport) => refined.sessions && refined.sessions.sessions > 0 ? refined.sessions : null;
export type StatsTab = 'overview' | 'builder' | 'users' | 'operations' | 'financial';
export const STATS_TABS: StatsTab[] = ['overview', 'builder', 'users', 'operations', 'financial'];
type Props = {
  report: ConnectedReport | null; refined?: RefinedReport | null; days: number; loading: boolean; error: string;
  tab?: StatsTab; onTab?: (tab: StatsTab) => void; onDays: (n: number) => void; onRefresh: () => void; usersView?: ReactNode;
};

const num = (n: number) => n.toLocaleString(cerigaLocale());
const pct = (part: number, whole: number) => whole > 0 ? Math.round((part / whole) * 100) : 0;
/** Builder steps as the current builder's sections. The old builder's construction steps (3–8) share one section. */
export const stepSection = (step: number) => step === 1 ? 'fit' : step === 2 ? 'fabrics' : step >= 3 && step <= 8 ? 'construction' : step === 9 ? 'artwork' : step === 10 ? 'labels' : step === 11 ? 'packaging' : step === 12 ? 'order' : step === 13 ? 'review' : '';
export const stepTitle = (step: number) => { const section = stepSection(step); return section ? t('adminStatistics.section_' + section) : t('adminStatistics.stepNumber', { step }); };
/** Session ends added up by builder section, largest first. */
const endsBySection = (ends: SessionReport['ends']) => Object.values(ends.reduce<Record<string, { step: number; sessions: number; median_active: number | null }>>((acc, r) => {
  const key = stepSection(r.step) || 'step' + r.step, row = acc[key];
  if (!row) acc[key] = { ...r };
  else { if (r.sessions > row.sessions) row.median_active = r.median_active; row.sessions += r.sessions; }
  return acc;
}, {})).sort((a, b) => b.sessions - a.sessions);
export const garmentName = (garment: string) => { const key = 'adminStatistics.garment_' + garment; const value = t(key); return value === key ? garment : value; };
/** "8m 42s", "1h 05m" or "318 h" for active time. */
export const secondsLabel = (total: number | null | undefined) => {
  if (total == null) return t('adminStatistics.noData');
  const s = Math.max(0, Math.round(total)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (h >= 24) return t('adminStatistics.hoursShort', { value: num(h) });
  if (h) return t('adminStatistics.hm', { h, m: String(m).padStart(2, '0') });
  return t('adminStatistics.ms', { m, s: String(sec).padStart(2, '0') });
};
export const featureName = (feature: string) => { const key = 'adminStatistics.feature_' + feature; const value = t(key); return value === key ? feature : value; };
function TrackingNote({ refined }: { refined: RefinedReport }) {
  const since = refined.sessions?.trackingSince;
  return <p className="st-foot">{since ? t('adminStatistics.trackingSince', { date: new Date(since).toLocaleDateString(cerigaLocale(), { day: 'numeric', month: 'short', year: 'numeric' }) }) : t('adminStatistics.trackingPending')}</p>;
}
export const durationLabel = (hours: number | null | undefined) => hours == null ? t('adminStatistics.noData') : hours < 48 ? t('adminStatistics.hours', { count: Math.round(hours) }) : t('adminStatistics.days', { count: Math.round(hours / 24) });

function Kpi({ label, value, help }: { label: string; value: ReactNode; help: string }) {
  return <div className="st-kpi"><span>{label}</span><strong>{value}</strong><small>{help}</small></div>;
}
function Panel({ title, help, children, className = '' }: { title: string; help?: string; children: ReactNode; className?: string }) {
  return <section className={'st-panel ' + className}><header><h2>{title}</h2>{help && <p>{help}</p>}</header>{children}</section>;
}
function Rows({ rows, empty }: { rows: [ReactNode, ReactNode][]; empty?: string }) {
  if (!rows.length) return <p className="st-empty">{empty || t('adminStatistics.noData')}</p>;
  return <dl className="st-rows">{rows.map(([k, v], i) => <div key={i}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}

function TrackedOverview({ refined, s }: { refined: RefinedReport; s: SessionReport }) {
  const b = refined.builder, f = s.funnel;
  const steps: [string, number][] = [[t('adminStatistics.funnelOpened'), f.opened], [t('adminStatistics.funnelEdited'), f.edited], [t('adminStatistics.funnelSaved'), f.saved], [t('adminStatistics.funnelExported'), f.exported], [t('adminStatistics.funnelOrdered'), f.ordered]];
  const ends = endsBySection(s.ends), left = ends.reduce((n, r) => n + r.sessions, 0), top = ends.slice(0, 3), other = ends.slice(3).reduce((n, r) => n + r.sessions, 0);
  return <>
    <div className="st-kpis">
      <Kpi label={t('adminStatistics.builderUsers')} value={num(s.users)} help={t('adminStatistics.openedHelp')} />
      <Kpi label={t('adminStatistics.medianSession')} value={secondsLabel(s.medianActiveSeconds)} help={t('adminStatistics.medianSessionHelp')} />
      <Kpi label={t('adminStatistics.designsSaved')} value={num(b.designsSaved)} help={t('adminStatistics.savedShare', { value: pct(f.saved, f.opened) })} />
      <Kpi label={t('adminStatistics.ordersSubmitted')} value={num(b.ordersSubmitted)} help={t('adminStatistics.orderingShare', { value: pct(f.ordered, f.opened) })} />
    </div>
    <div className="st-split">
      <Panel title={t('adminStatistics.funnelTitle')} help={t('adminStatistics.funnelHelp')}>
        <ol className="st-funnel">{steps.map(([label, n]) => <li key={label}>
          <div><span>{label}</span><strong>{num(n)} · {pct(n, f.opened)}%</strong></div>
          <span className="st-bar" aria-hidden="true"><i style={{ width: pct(n, f.opened) + '%' }} /></span>
        </li>)}</ol>
        <p className="st-foot">{t('adminStatistics.funnelTrackedNote')}</p>
      </Panel>
      <Panel title={t('adminStatistics.whereStop')} help={t('adminStatistics.whereStopTrackedHelp')}>
        <Rows empty={t('adminStatistics.noUnsavedSessions')} rows={[...top.map(r => [stepTitle(r.step), pct(r.sessions, left) + '%'] as [ReactNode, ReactNode]), ...(other ? [[t('adminStatistics.otherSteps'), pct(other, left) + '%'] as [ReactNode, ReactNode]] : [])]} />
        <h3 className="st-subhead">{t('adminStatistics.returning')}</h3>
        <p className="st-muted">{t('adminStatistics.returningTrackedHelp', { value: pct(s.returnedWithin7Days, b.designsSaved) })}</p>
        <Link className="st-link" to="/superadmin/statistics?tab=users&view=individual">{t('adminStatistics.exploreJourneys')} <ArrowRight size={13} aria-hidden="true" /></Link>
      </Panel>
    </div>
    <TrackingNote refined={refined} />
  </>;
}

function Overview({ refined }: { refined: RefinedReport }) {
  const s = tracked(refined);
  if (s) return <TrackedOverview refined={refined} s={s} />;
  const b = refined.builder, f = b.funnel;
  const steps: [string, number][] = [[t('adminStatistics.funnelSaved'), f.saved], [t('adminStatistics.funnelProgressed'), f.progressed], [t('adminStatistics.funnelCompleted'), f.completed], [t('adminStatistics.funnelOrdered'), f.ordered]];
  const stalled = b.stops.reduce((s, r) => s + r.drafts, 0), top = b.stops.slice(0, 3), other = b.stops.slice(3).reduce((s, r) => s + r.drafts, 0);
  return <>
    <div className="st-kpis">
      <Kpi label={t('adminStatistics.builderUsers')} value={num(b.users)} help={t('adminStatistics.builderUsersHelp')} />
      <Kpi label={t('adminStatistics.timeToOrder')} value={durationLabel(b.medianHoursToOrder)} help={t('adminStatistics.timeToOrderHelp')} />
      <Kpi label={t('adminStatistics.designsSaved')} value={num(b.designsSaved)} help={t('adminStatistics.designsSavedHelp')} />
      <Kpi label={t('adminStatistics.ordersSubmitted')} value={num(b.ordersSubmitted)} help={t('adminStatistics.orderingShare', { value: pct(f.ordered, b.users) })} />
    </div>
    <div className="st-split">
      <Panel title={t('adminStatistics.funnelTitle')} help={t('adminStatistics.funnelHelp')}>
        {b.users ? <ol className="st-funnel">{steps.map(([label, n]) => <li key={label}>
          <div><span>{label}</span><strong>{num(n)} · {pct(n, f.saved)}%</strong></div>
          <span className="st-bar" aria-hidden="true"><i style={{ width: pct(n, f.saved) + '%' }} /></span>
        </li>)}</ol> : <p className="st-empty">{t('adminStatistics.noBuilderActivity')}</p>}
        <TrackingNote refined={refined} />
      </Panel>
      <Panel title={t('adminStatistics.whereStop')} help={t('adminStatistics.whereStopHelp')}>
        <Rows empty={t('adminStatistics.noStalledDrafts')} rows={[...top.map(r => [stepTitle(r.step), pct(r.drafts, stalled) + '%'] as [ReactNode, ReactNode]), ...(other ? [[t('adminStatistics.otherSteps'), pct(other, stalled) + '%'] as [ReactNode, ReactNode]] : [])]} />
        <h3 className="st-subhead">{t('adminStatistics.returning')}</h3>
        <p className="st-muted">{t('adminStatistics.returningHelp', { value: pct(b.returnedDesigns, b.designsSaved) })}</p>
        <Link className="st-link" to="/superadmin/statistics?tab=users&view=individual">{t('adminStatistics.exploreJourneys')} <ArrowRight size={13} aria-hidden="true" /></Link>
      </Panel>
    </div>
  </>;
}

function FeatureAdoption({ s }: { s: SessionReport }) {
  return <Panel title={t('adminStatistics.featureAdoption')} help={t('adminStatistics.featureAdoptionHelp')}>
    {s.features.length ? <div className="st-table-wrap"><table className="st-table">
      <thead><tr><th scope="col">{t('adminStatistics.feature')}</th><th scope="col">{t('adminStatistics.users')}</th><th scope="col">{t('adminStatistics.adoption')}</th><th scope="col">{t('adminStatistics.uses')}</th><th scope="col">{t('adminStatistics.repeatUse')}</th></tr></thead>
      <tbody>{s.features.map(f => <tr key={f.feature}><th scope="row">{featureName(f.feature)}</th><td>{num(f.users)}</td><td>{pct(f.users, s.users)}%</td><td>{num(f.uses)}</td><td>{pct(f.repeat_users, f.users)}%</td></tr>)}</tbody>
    </table></div> : <p className="st-empty">{t('adminStatistics.noFeatureUse')}</p>}
    <p className="st-foot">{t('adminStatistics.repeatUseNote')}</p>
  </Panel>;
}

function Builder({ refined }: { refined: RefinedReport }) {
  const s = tracked(refined);
  const b = refined.builder, top = b.garments[0];
  const completed = b.garments.reduce((s, g) => s + g.completed, 0), designs = b.garments.reduce((s, g) => s + g.designs, 0);
  return <>
    {s ? <div className="st-kpis">
      <Kpi label={t('adminStatistics.topFeature')} value={s.features[0] ? featureName(s.features[0].feature) : t('adminStatistics.noData')} help={s.features[0] ? t('adminStatistics.topGarmentHelp', { users: num(s.features[0].users), value: pct(s.features[0].users, s.users) }) : t('adminStatistics.noFeatureUse')} />
      <Kpi label={t('adminStatistics.timeToEdit')} value={secondsLabel(s.medianSecondsToFirstEdit)} help={t('adminStatistics.timeToEditHelp')} />
      <Kpi label={t('adminStatistics.draftReturn7')} value={pct(s.returnedWithin7Days, b.designsSaved) + '%'} help={t('adminStatistics.draftReturn7Help')} />
      <Kpi label={t('adminStatistics.uploadFailures')} value={(s.uploads.attempts ? Math.round((s.uploads.failed / s.uploads.attempts) * 1000) / 10 : 0) + '%'} help={t('adminStatistics.uploadFailuresHelp', { failed: num(s.uploads.failed), count: s.uploads.attempts })} />
    </div> : <div className="st-kpis">
      <Kpi label={t('adminStatistics.topGarment')} value={top ? garmentName(top.garment) : t('adminStatistics.noData')} help={top ? t('adminStatistics.topGarmentHelp', { users: num(top.users), value: pct(top.users, b.users) }) : t('adminStatistics.noBuilderActivity')} />
      <Kpi label={t('adminStatistics.timeToOrder')} value={durationLabel(b.medianHoursToOrder)} help={t('adminStatistics.timeToOrderHelp')} />
      <Kpi label={t('adminStatistics.draftReturn')} value={pct(b.returnedDesigns, b.designsSaved) + '%'} help={t('adminStatistics.draftReturnHelp')} />
      <Kpi label={t('adminStatistics.completionRate')} value={pct(completed, designs) + '%'} help={t('adminStatistics.completionRateHelp', { completed: num(completed), designs: num(designs) })} />
    </div>}
    {s && <FeatureAdoption s={s} />}
    <Panel className={s ? 'st-gap' : ''} title={t('adminStatistics.garmentAdoption')} help={t('adminStatistics.garmentAdoptionHelp')}>
      {b.garments.length ? <div className="st-table-wrap"><table className="st-table">
        <thead><tr><th scope="col">{t('adminStatistics.garment')}</th><th scope="col">{t('adminStatistics.users')}</th><th scope="col">{t('adminStatistics.adoption')}</th><th scope="col">{t('adminStatistics.designs')}</th><th scope="col">{t('adminStatistics.completed')}</th></tr></thead>
        <tbody>{b.garments.map(g => <tr key={g.garment}><th scope="row">{garmentName(g.garment)}</th><td>{num(g.users)}</td><td>{pct(g.users, b.users)}%</td><td>{num(g.designs)}</td><td>{pct(g.completed, g.designs)}%</td></tr>)}</tbody>
      </table></div> : <p className="st-empty">{t('adminStatistics.noBuilderActivity')}</p>}
      {!s && <TrackingNote refined={refined} />}
    </Panel>
  </>;
}

function TrackedUsers({ refined, s }: { refined: RefinedReport; s: SessionReport }) {
  const ends = endsBySection(s.ends), left = ends.reduce((n, r) => n + r.sessions, 0);
  return <>
    <div className="st-kpis">
      <Kpi label={t('adminStatistics.uniqueUsers')} value={num(s.users)} help={t('adminStatistics.openedHelp')} />
      <Kpi label={t('adminStatistics.sessions')} value={num(s.sessions)} help={t('adminStatistics.sessionsPerUser', { value: s.users ? (s.sessions / s.users).toLocaleString(cerigaLocale(), { maximumFractionDigits: 2 }) : '0' })} />
      <Kpi label={t('adminStatistics.totalActive')} value={secondsLabel(s.totalActiveSeconds)} help={t('adminStatistics.totalActiveHelp')} />
      <Kpi label={t('adminStatistics.medianSession')} value={secondsLabel(s.medianActiveSeconds)} help={t('adminStatistics.medianSessionAll')} />
    </div>
    <div className="st-split">
      <Panel title={t('adminStatistics.whereSessionsEnd')} help={t('adminStatistics.whereSessionsEndHelp', { count: left })}>
        {ends.length ? <div className="st-table-wrap"><table className="st-table">
          <thead><tr><th scope="col">{t('adminStatistics.lastStep')}</th><th scope="col">{t('adminStatistics.sessions')}</th><th scope="col">{t('adminStatistics.share')}</th><th scope="col">{t('adminStatistics.medianActive')}</th></tr></thead>
          <tbody>{ends.map(r => <tr key={r.step}><th scope="row">{stepTitle(r.step)}</th><td>{num(r.sessions)}</td><td>{pct(r.sessions, left)}%</td><td>{secondsLabel(r.median_active)}</td></tr>)}</tbody>
        </table></div> : <p className="st-empty">{t('adminStatistics.noUnsavedSessions')}</p>}
        <p className="st-foot">{t('adminStatistics.whereSessionsEndNote')}</p>
      </Panel>
      <Panel title={t('adminStatistics.sessionOutcomes')} help={t('adminStatistics.sessionOutcomesHelp')}>
        <Rows rows={[[t('adminStatistics.outcomeLeft'), num(s.outcomes.left)], [t('adminStatistics.outcomeSaved'), num(s.outcomes.saved)], [t('adminStatistics.outcomeExported'), num(s.outcomes.exported)], [t('adminStatistics.funnelOrdered'), num(s.outcomes.ordered)]]} />
        <h3 className="st-subhead">{t('adminStatistics.individual')}</h3>
        <p className="st-muted">{t('adminStatistics.individualHelp')}</p>
        <Link className="st-link" to="/superadmin/statistics?tab=users&view=individual">{t('adminStatistics.viewIndividual')} <ArrowRight size={13} aria-hidden="true" /></Link>
      </Panel>
    </div>
    <TrackingNote refined={refined} />
  </>;
}

function UsersTotals({ refined }: { refined: RefinedReport }) {
  const s = tracked(refined);
  if (s) return <TrackedUsers refined={refined} s={s} />;
  const b = refined.builder, f = b.funnel, stalled = b.stops.reduce((s, r) => s + r.drafts, 0);
  return <>
    <div className="st-kpis">
      <Kpi label={t('adminStatistics.uniqueUsers')} value={num(b.users)} help={t('adminStatistics.builderUsersHelp')} />
      <Kpi label={t('adminStatistics.designsSaved')} value={num(b.designsSaved)} help={t('adminStatistics.perUser', { value: b.users ? (b.designsSaved / b.users).toLocaleString(cerigaLocale(), { maximumFractionDigits: 1 }) : '0' })} />
      <Kpi label={t('adminStatistics.usersOrdered')} value={num(f.ordered)} help={t('adminStatistics.orderingShare', { value: pct(f.ordered, b.users) })} />
      <Kpi label={t('adminStatistics.timeToOrder')} value={durationLabel(b.medianHoursToOrder)} help={t('adminStatistics.timeToOrderHelp')} />
    </div>
    <div className="st-split">
      <Panel title={t('adminStatistics.whereDraftsStop')} help={t('adminStatistics.whereDraftsStopHelp', { count: stalled })}>
        {b.stops.length ? <div className="st-table-wrap"><table className="st-table">
          <thead><tr><th scope="col">{t('adminStatistics.lastStep')}</th><th scope="col">{t('adminStatistics.drafts')}</th><th scope="col">{t('adminStatistics.share')}</th><th scope="col">{t('adminStatistics.medianIdle')}</th></tr></thead>
          <tbody>{b.stops.map(r => <tr key={r.step}><th scope="row">{stepTitle(r.step)}</th><td>{num(r.drafts)}</td><td>{pct(r.drafts, stalled)}%</td><td>{r.median_days_idle == null ? '—' : t('adminStatistics.days', { count: Math.round(r.median_days_idle) })}</td></tr>)}</tbody>
        </table></div> : <p className="st-empty">{t('adminStatistics.noStalledDrafts')}</p>}
        <p className="st-foot">{t('adminStatistics.whereDraftsStopNote')}</p>
      </Panel>
      <Panel title={t('adminStatistics.outcomes')} help={t('adminStatistics.outcomesHelp')}>
        <Rows rows={[[t('adminStatistics.funnelSaved'), num(f.saved)], [t('adminStatistics.funnelCompleted'), num(f.completed)], [t('adminStatistics.funnelOrdered'), num(f.ordered)]]} />
        <h3 className="st-subhead">{t('adminStatistics.individual')}</h3>
        <p className="st-muted">{t('adminStatistics.individualHelp')}</p>
        <Link className="st-link" to="/superadmin/statistics?tab=users&view=individual">{t('adminStatistics.viewIndividual')} <ArrowRight size={13} aria-hidden="true" /></Link>
      </Panel>
    </div>
  </>;
}

function Operations({ report }: { report: ConnectedReport }) {
  const ops = report.operations, samples = report.quoteDeadlineSamples, onTime = pct(report.quotesOnTime, samples);
  const rows: [string, number | undefined, string][] = [
    [t('adminStatistics.awaitingAssignment'), ops?.assignment ?? report.awaitingAssignment, ORDERS_TO_ASSIGN],
    [t('adminStatistics.inProduction'), ops?.production ?? report.production, '/superadmin/orders?status=processing'],
    [t('adminStatistics.qcAwaiting'), ops?.qcPending ?? report.pendingQc, QUALITY_ORDERS],
    [t('adminStatistics.qcChanges'), ops?.qcChangesRequired ?? report.changesRequired, QUALITY_ORDERS],
    [t('adminStatistics.quotesToReview'), ops?.quoteReview, '/superadmin/orders?status=pending_review'],
    [t('adminStatistics.customerRequests'), report.pendingRequests, '/superadmin/orders/communication'],
  ];
  return <>
    <div className="st-split">
      <Panel title={t('adminStatistics.followUp')} help={t('adminStatistics.followUpHelp')}>
        <dl className="st-rows">{rows.filter(([, n]) => n !== undefined).map(([label, n, to]) => <div key={label}><dt><Link to={to}>{label}</Link></dt><dd>{num(n!)}</dd></div>)}</dl>
        <p className="st-foot">{t('adminStatistics.followUpNote')}</p>
      </Panel>
      <Panel title={t('adminStatistics.quotePerformance')}>
        {samples ? <>
          <strong className="st-big">{onTime}%</strong>
          <p className="st-muted">{t('adminStatistics.onTimeHelp', { onTime: num(report.quotesOnTime), count: samples })}</p>
          <span className="st-bar st-bar-strong" aria-hidden="true"><i style={{ width: onTime + '%' }} /></span>
        </> : <p className="st-empty">{t('adminStatistics.noDatedQuotes')}</p>}
        <Rows rows={[[t('adminStatistics.recordedResponses'), num(report.quotesSubmitted)]]} />
        <p className="st-foot">{t('adminStatistics.quoteNote')}</p>
      </Panel>
    </div>
    <Panel title={t('adminStatistics.howCalculated')} className="st-method">
      <p className="st-muted">{t('adminStatistics.methodOrders')}</p>
      <p className="st-muted">{t('adminStatistics.methodQuotes')}</p>
    </Panel>
  </>;
}

function Financial({ refined }: { refined: RefinedReport }) {
  const fin = refined.financial, adjustments = fin.adjustments ?? [];
  const money = (rows: Money[]) => formatAccountTotal(sumConvertedMinor(rows.map(r => ({ cents: Number(r.cents), currency: r.currency }))));
  const count = (rows: Money[]) => rows.reduce((n, r) => n + Number(r.count), 0);
  const kinds: [string, string][] = [['deposit', t('adminStatistics.pay_deposit')], ['final_balance', t('adminStatistics.pay_final_balance')], ['paid_in_full', t('adminStatistics.pay_paid_in_full')]];
  const buckets: [Bucket, string][] = [['not_due', t('adminStatistics.bucket_not_due')], ['overdue_1_30', t('adminStatistics.bucket_overdue_1_30')], ['overdue_31_plus', t('adminStatistics.bucket_overdue_31_plus')]];
  if (fin.balances.some(b => b.bucket === 'no_due_date')) buckets.push(['no_due_date', t('adminStatistics.bucket_no_due_date')]);
  const byCurrency = Object.values(fin.payments.reduce<Record<string, Money & { refunded: number }>>((acc, p) => { const row = acc[p.currency] ||= { currency: p.currency, cents: 0, count: 0, refunded: 0 }; row.cents += Number(p.cents); row.count += Number(p.count); return acc; }, {}));
  for (const a of adjustments) { const row = byCurrency.find(r => r.currency === a.currency); if (row) row.refunded += Number(a.cents); else byCurrency.push({ currency: a.currency, cents: 0, count: 0, refunded: Number(a.cents) }); }
  // Net collections: verified receipts less refunds and chargebacks, converted to the display currency.
  const net = formatAccountTotal(sumConvertedMinor([...fin.payments.map(r => ({ cents: Number(r.cents), currency: r.currency })), ...adjustments.map(r => ({ cents: -Number(r.cents), currency: r.currency }))]));
  const overdue = fin.balances.filter(b => b.bucket === 'overdue_1_30' || b.bucket === 'overdue_31_plus');
  return <>
    <div className="st-kpis">
      <Kpi label={t('adminStatistics.customerPayments')} value={money(fin.payments)} help={t('adminStatistics.customerPaymentsCount', { count: count(fin.payments) })} />
      <Kpi label={t('adminStatistics.netCollections')} value={net} help={t('adminStatistics.netCollectionsHelp')} />
      <Kpi label={t('adminStatistics.balancesDue')} value={money(fin.balances)} help={overdue.length ? t('adminStatistics.overdueHelp', { value: money(overdue) }) : t('adminStatistics.balancesDueHelp')} />
      <Kpi label={t('adminStatistics.payoutsReceived')} value={money(fin.payoutsReceived)} help={t('adminStatistics.payoutsReceivedHelp')} />
    </div>
    <div className="st-split st-split-even">
      <Panel title={t('adminStatistics.collections')} help={t('adminStatistics.collectionsHelp')}>
        <Rows empty={t('adminStatistics.noPayments')} rows={fin.payments.length ? kinds.map(([k, label]) => [label, money(fin.payments.filter(p => p.kind === k))] as [ReactNode, ReactNode]) : []} />
      </Panel>
      <Panel title={t('adminStatistics.outstanding')} help={t('adminStatistics.outstandingHelp')}>
        <Rows empty={t('adminStatistics.noBalances')} rows={fin.balances.length ? buckets.map(([k, label]) => [label, money(fin.balances.filter(b => b.bucket === k))] as [ReactNode, ReactNode]) : []} />
      </Panel>
      <Panel title={t('adminStatistics.receiptsByCurrency')}>
        {byCurrency.length ? <div className="st-table-wrap"><table className="st-table">
          <thead><tr><th scope="col">{t('adminStatistics.currency')}</th><th scope="col">{t('adminStatistics.payments')}</th><th scope="col">{t('adminStatistics.grossReceipts')}</th><th scope="col">{t('adminStatistics.netReceipts')}</th></tr></thead>
          <tbody>{byCurrency.map(r => <tr key={r.currency}><th scope="row">{r.currency}</th><td>{num(r.count)}</td><td>{formatMoney(r.cents, r.currency)}</td><td>{formatMoney(r.cents - r.refunded, r.currency)}</td></tr>)}</tbody>
        </table></div> : <p className="st-empty">{t('adminStatistics.noPayments')}</p>}
      </Panel>
      <Panel title={t('adminStatistics.adjustments')}>
        <Rows rows={[[t('adminStatistics.refunds'), adjustments.length ? money(adjustments) : t('adminStatistics.noneRecorded')], [t('adminStatistics.payoutsPending'), money(fin.payoutsPending)]]} />
        <p className="st-foot">{t('adminStatistics.adjustmentsNote')}</p>
      </Panel>
    </div>
    <p className="st-note">{t('adminStatistics.financialNote')}</p>
  </>;
}

export function SuperAdminStatisticsView({ report, refined, days, loading, error, tab: controlledTab, onTab, onDays, onRefresh, usersView }: Props) {
  useCerigaTranslation();
  useCurrency();
  const [localTab, setLocalTab] = useState<StatsTab>(refined === undefined ? 'operations' : 'overview'); // Callers without the refined report only have operations data.
  const tab = controlledTab ?? localTab;
  const select = (next: StatsTab) => { setLocalTab(next); onTab?.(next); };
  const subtitle = t('adminStatistics.sub_' + tab);
  const needsRefined = tab !== 'operations';
  const ready = needsRefined ? !!refined : !!report;
  return <div className="sa-page admin-statistics" aria-busy={loading}>
    <p className="sa-crumb">{t('adminShell.workspace')}<span aria-hidden="true"> / </span>{t('nav.statistics')}</p>
    <header className="sa-page-head">
      <div><h1>{t('nav.statistics')}</h1><p className="sa-page-sub">{subtitle}</p></div>
      <div className="sa-page-actions">
        <select className="sa-input sa-select" aria-label={t('adminStatistics.period')} value={days} onChange={e => onDays(Number(e.target.value))}>
          {[7, 30, 90, 365].map(n => <option key={n} value={n}>{t('adminStatistics.lastDays', { count: n })}</option>)}
        </select>
        <button type="button" className="sa-btn sa-btn-outline" aria-label={t('adminStatistics.refresh')} disabled={loading} onClick={onRefresh}>{t('adminStatistics.refreshShort')}</button>
      </div>
    </header>
    <nav className="sa-tabs st-tabs" aria-label={t('adminStatistics.sections')}>
      {STATS_TABS.map(id => <button key={id} type="button" className="sa-tab" aria-pressed={tab === id} onClick={() => select(id)}>{t('adminStatistics.tab_' + id)}</button>)}
    </nav>
    {error && <div role="alert" className="st-error"><span>{tLabel(error)}</span><button type="button" onClick={onRefresh}>{t('common.retry')}</button></div>}
    {tab === 'users' && usersView ? usersView
      : !ready ? (!error && <p role="status" className="st-loading">{t('adminStatistics.loading')}</p>)
      : tab === 'overview' ? <Overview refined={refined!} />
      : tab === 'builder' ? <Builder refined={refined!} />
      : tab === 'users' ? <UsersTotals refined={refined!} />
      : tab === 'operations' ? <Operations report={report!} />
      : <Financial refined={refined!} />}
  </div>;
}
