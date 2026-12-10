import { activeLocale as cerigaLocale, translateInterface as t, translateInterfaceLabel as tLabel, useCerigaTranslation } from '../../i18n/i18n';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, ArrowRight, Search } from 'lucide-react';
import { getSupabase } from '../../lib/supabaseClient';
import { featureName, garmentName, secondsLabel, stepTitle } from './SuperAdminStatisticsView';

/** Statistics → Users → individual drill-down (Figma Statistics-Users-individual-drilldown). */
export type JourneyRow = { userId: string; name: string | null; email: string | null; designs: number; orders: number; lastActive: string; lastStep: number; lastGarment: string | null; outcome: 'ordered' | 'completed' | 'draft'; sessions?: number; activeSeconds?: number; device?: string | null };
type SessionEvent = { type: string; step: number | null; feature: string | null; quantity: number; at: string };
export type Detail = { designs: { id: string; name: string; garment_type: string; current_step: number; progress: number; created_at: string; updated_at: string }[]; orders: { id: string; status: string; created_at: string; product_name: string | null }[]; sessions?: number; activeSeconds?: number; latestSession?: { id: string; startedAt: string; device: string; activeSeconds: number; lastStep: number | null; saved: boolean; exported: boolean; events: SessionEvent[] } | null };
export function validDetail(data: unknown): data is Detail {
  if (!data || typeof data !== 'object') return false;
  const d = data as Detail;
  return Array.isArray(d.designs) && Array.isArray(d.orders) && (d.latestSession == null || (typeof d.latestSession.startedAt === 'string' && Array.isArray(d.latestSession.events)));
}
/** Plain-language line for one tracked builder event. */
export function eventText(e: SessionEvent) {
  const step = e.step ? stepTitle(e.step) : '';
  switch (e.type) {
    case 'step_viewed': return t('adminStatistics.ev_step', { step });
    case 'first_edit': return t('adminStatistics.ev_firstEdit', { step });
    case 'feature_used': return t('adminStatistics.ev_feature', { feature: featureName(e.feature || ''), count: e.quantity });
    case 'design_saved': return t('adminStatistics.ev_saved');
    case 'artwork_uploaded': return t('adminStatistics.ev_upload', { count: e.quantity });
    case 'artwork_upload_failed': return t('adminStatistics.ev_uploadFailed', { count: e.quantity });
    case 'techpack_exported': return t('adminStatistics.ev_export');
    case 'techpack_export_failed': return t('adminStatistics.ev_exportFailed');
    case 'order_started': return t('adminStatistics.ev_order');
    case 'session_ended': return t('adminStatistics.ev_end', { step });
    default: return e.type;
  }
}
const PAGE = 10;
const date = (iso: string) => new Date(iso).toLocaleDateString(cerigaLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
const time = (iso: string) => new Date(iso).toLocaleString(cerigaLocale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const userLabel = (row: Pick<JourneyRow, 'name' | 'email' | 'userId'>) => row.name?.trim() || row.email || 'U-' + row.userId.slice(0, 6).toUpperCase();

export function validJourneys(data: unknown): data is { total: number; rows: JourneyRow[] } {
  if (!data || typeof data !== 'object') return false;
  const d = data as { total?: unknown; rows?: unknown };
  return typeof d.total === 'number' && Array.isArray(d.rows) && d.rows.every(r => r && typeof r.userId === 'string' && typeof r.lastActive === 'string');
}

export function SuperAdminStatisticsUsers({ days, revision }: { days: number; revision: number }) {
  useCerigaTranslation();
  const [search, setSearch] = useState(''), [query, setQuery] = useState(''), [outcome, setOutcome] = useState('all'), [page, setPage] = useState(0);
  const [list, setList] = useState<{ total: number; rows: JourneyRow[] } | null>(null), [error, setError] = useState(''), [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string | null>(null), [detail, setDetail] = useState<Detail | null>(null), [detailError, setDetailError] = useState('');

  useEffect(() => { const id = setTimeout(() => { setQuery(search.trim()); setPage(0); }, 250); return () => clearTimeout(id); }, [search]);
  useEffect(() => {
    let active = true; setLoading(true); setError('');
    void (async () => {
      try {
        const { data, error } = await getSupabase().rpc('admin_statistics_builder_users', { p_days: days, p_search: query, p_outcome: outcome, p_limit: PAGE, p_offset: page * PAGE });
        if (error) throw new Error(error.message);
        if (!validJourneys(data)) throw new Error('User activity was not returned');
        if (active) { setList(data); setSelected(s => s && data.rows.some(r => r.userId === s) ? s : data.rows[0]?.userId ?? null); }
      } catch (e) { if (active) setError(e instanceof Error ? e.message : 'User activity was not returned'); }
      finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [days, query, outcome, page, revision]);
  useEffect(() => {
    if (!selected) { setDetail(null); return; }
    let active = true; setDetail(null); setDetailError('');
    void (async () => {
      try {
        const { data, error } = await getSupabase().rpc('admin_statistics_builder_user', { p_user: selected, p_days: days });
        if (error) throw new Error(error.message);
        if (!validDetail(data)) throw new Error('Activity could not be loaded');
        if (active) setDetail(data);
      } catch (e) { if (active) setDetailError(e instanceof Error ? e.message : 'Activity could not be loaded'); }
    })();
    return () => { active = false; };
  }, [selected, days, revision]);

  const row = list?.rows.find(r => r.userId === selected);
  const session = detail?.latestSession;
  const sessionEvents = session ? session.events.filter(e => e.type !== 'step_viewed' || session.events.length <= 8).slice(-8).map(e => ({ at: e.at, text: eventText(e), last: false })) : [];
  if (sessionEvents.length) sessionEvents[sessionEvents.length - 1].last = true;
  const events = session && sessionEvents.length ? sessionEvents : detail ? [
    ...detail.designs.flatMap(d => [{ at: d.created_at, text: t('adminStatistics.eventCreated', { name: d.name, garment: garmentName(d.garment_type) }) }, ...(d.updated_at > d.created_at ? [{ at: d.updated_at, text: t('adminStatistics.eventSaved', { name: d.name, step: stepTitle(d.current_step), progress: d.progress }) }] : [])]),
    ...detail.orders.map(o => ({ at: o.created_at, text: t('adminStatistics.eventOrdered', { id: o.id.slice(0, 8), name: o.product_name || '' }), order: o.id })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8).map(e => ({ ...e, last: false })) : [];
  const from = list && list.total ? page * PAGE + 1 : 0, to = list ? Math.min(list.total, (page + 1) * PAGE) : 0;

  return <>
    <Link className="sa-btn sa-btn-outline st-back" to="/superadmin/statistics?tab=users"><ArrowLeft size={14} aria-hidden="true" />{t('adminStatistics.backToTotals')}</Link>
    <div className="st-split st-journeys">
      <section className="st-panel">
        <header><h2>{t('adminStatistics.journeys')}</h2></header>
        <div className="st-filters">
          <label><Search size={14} aria-hidden="true" /><input type="search" maxLength={120} aria-label={t('adminStatistics.searchUsers')} placeholder={t('adminStatistics.searchUsers')} value={search} onChange={e => setSearch(e.target.value)} /></label>
          <select className="sa-input sa-select" aria-label={t('adminStatistics.outcome')} value={outcome} onChange={e => { setOutcome(e.target.value); setPage(0); }}>
            {['all', 'ordered', 'completed', 'draft'].map(o => <option key={o} value={o}>{t('adminStatistics.outcome_' + o)}</option>)}
          </select>
        </div>
        {error ? <div role="alert" className="st-error"><span>{tLabel(error)}</span></div>
          : !list ? <p role="status" className="st-loading">{t('adminStatistics.loading')}</p>
          : list.rows.length ? <div className="st-table-wrap"><table className="st-table st-select-table">
            <thead><tr><th scope="col">{t('adminStatistics.user')}</th><th scope="col">{t('adminStatistics.activeTime')}</th><th scope="col">{t('adminStatistics.sessions')}</th><th scope="col">{t('adminStatistics.lastStep')}</th><th scope="col">{t('adminStatistics.lastActive')}</th><th scope="col">{t('adminStatistics.outcome')}</th></tr></thead>
            <tbody>{list.rows.map(r => <tr key={r.userId} aria-selected={r.userId === selected}>
              <th scope="row"><button type="button" className="st-user" aria-pressed={r.userId === selected} onClick={() => setSelected(r.userId)}>{userLabel(r)}</button></th>
              <td>{r.sessions ? secondsLabel(r.activeSeconds ?? 0) : '—'}</td><td>{r.sessions ?? 0}</td><td>{stepTitle(r.lastStep)}</td><td>{r.lastActive ? date(r.lastActive) : '—'}</td>
              <td><span className={'st-outcome st-outcome-' + r.outcome}>{t('adminStatistics.outcome_' + r.outcome)}</span></td>
            </tr>)}</tbody>
          </table></div>
          : <p className="st-empty">{query || outcome !== 'all' ? t('adminStatistics.noMatchingUsers') : t('adminStatistics.noBuilderActivity')}</p>}
        <footer className="st-pager">
          <span>{t('adminStatistics.userRange', { from, to, count: list?.total ?? 0 })}</span>
          <div>
            <button type="button" className="sa-link-button" disabled={loading || page === 0} onClick={() => setPage(p => p - 1)}>{t('common.previous')}</button>
            <button type="button" className="sa-link-button" disabled={loading || !list || to >= list.total} onClick={() => setPage(p => p + 1)}>{t('common.next')} <ArrowRight size={12} aria-hidden="true" /></button>
          </div>
        </footer>
      </section>
      <section className="st-panel st-user-panel" aria-live="polite">
        {!row ? <p className="st-empty">{t('adminStatistics.selectUser')}</p> : <>
          <header className="st-user-head"><div><h2>{userLabel(row)}</h2><p>{row.sessions ? t('adminStatistics.userSessions', { count: row.sessions, active: secondsLabel(row.activeSeconds ?? 0) }) : t('adminStatistics.userSummary', { designs: row.designs, orders: row.orders })}</p></div><span className={'st-outcome st-outcome-' + row.outcome}>{t('adminStatistics.outcome_' + row.outcome)}</span></header>
          <h3 className="st-subhead">{session ? t('adminStatistics.latestSession') : t('adminStatistics.recentActivity')}</h3>
          {session && <p className="st-muted">{t('adminStatistics.latestSessionLine', { date: time(session.startedAt), device: t('adminStatistics.device_' + session.device), active: secondsLabel(session.activeSeconds) })}</p>}
          {detailError ? <p role="alert" className="st-error">{tLabel(detailError)}</p>
            : !detail ? <p role="status" className="st-loading">{t('adminStatistics.loading')}</p>
            : events.length ? <ol className="st-timeline">{events.map((e, i) => <li key={i} className={e.last ? 'st-last' : ''}><time dateTime={e.at}>{session ? new Date(e.at).toLocaleTimeString(cerigaLocale(), { hour: '2-digit', minute: '2-digit' }) : time(e.at)}</time><span>{e.text}</span></li>)}</ol>
            : <p className="st-empty">{t('adminStatistics.noActivity')}</p>}
          {row.outcome !== 'ordered' && <><h3 className="st-subhead">{t('adminStatistics.possibleExit')}</h3><p className="st-muted">{t('adminStatistics.possibleExitHelp', { step: stepTitle(session?.lastStep ?? row.lastStep) })}</p></>}
        </>}
      </section>
    </div>
  </>;
}
