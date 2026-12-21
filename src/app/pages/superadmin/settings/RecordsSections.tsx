import { useEffect, useState, type FormEvent } from 'react';
import { Download } from 'lucide-react';
import { Link } from 'react-router';
import { translateInterface } from '../../../i18n/i18n';
import {
  auditCsv, downloadFile, exportPrivacyData, loadAudit, loadPrivacyRequests, loadSetting, logPrivacyRequest, saveSetting, setPrivacyRequest,
  type AiPrivacy, type AuditPageV2, type AuditQuery, type AuditRetention, type DataRetention, type PrivacyRequest,
} from '../../../lib/adminSettingsV2';
import { Card, Head, Loading, Pill, Problem, Row, Segmented, Toggle, dateLabel, errorText, saveOrThrow, ss, useSave } from './parts';

export function eventLabel(action: string) {
  for (const key of ['saSettings.event_' + action, 'adminSettings.event_' + action]) { const label = translateInterface(key); if (label !== key) return label; }
  return action.replace(/[_:]/g, ' ').replace(/^./, c => c.toUpperCase());
}
const detailText = (details: Record<string, unknown>) => {
  if (!details || !Object.keys(details).length) return '';
  const from = details.from, to = details.to;
  if (from !== undefined && to !== undefined && typeof from !== 'object' && typeof to !== 'object') return `${String(from)} → ${String(to)}`;
  const flat = Object.entries(details).filter(([, value]) => value != null && typeof value !== 'object').map(([key, value]) => `${key}: ${String(value)}`);
  return flat.slice(0, 3).join(' · ');
};

/* ---------- 09 Audit log ---------- */
export function AuditSection() {
  const save = useSave();
  const [query, setQuery] = useState<AuditQuery>({ person: null, kind: 'all', search: '', days: 30, page: 1 });
  const [searchDraft, setSearchDraft] = useState('');
  const [data, setData] = useState<AuditPageV2 | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [retention, setRetention] = useState<AuditRetention | null>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => { const timer = setTimeout(() => setQuery(current => current.search === searchDraft.trim() ? current : { ...current, search: searchDraft.trim(), page: 1 }), 250); return () => clearTimeout(timer); }, [searchDraft]);
  useEffect(() => {
    let live = true; setLoading(true); setError('');
    loadAudit(query).then(value => { if (live) setData(value); }, cause => { if (live) { setData(null); setError(errorText(cause)); } }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [query, reload]);
  useEffect(() => { let live = true; loadSetting('audit_retention').then(value => { if (live) setRetention(value); }, () => undefined); return () => { live = false; }; }, []);
  const set = (patch: Partial<AuditQuery>) => setQuery(current => ({ ...current, ...patch, page: patch.page ?? 1 }));
  async function exportCsv() {
    setExporting(true);
    await save(async () => { const all = await loadAudit(query, true); downloadFile(`ceriga-audit-${new Date().toISOString().slice(0, 10)}.csv`, auditCsv(all.rows, eventLabel), 'text/csv;charset=utf-8'); });
    setExporting(false);
  }
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const filtered = query.person || query.kind !== 'all' || query.search;
  return <>
    <Head title={ss('nav_audit')} sub={ss('sub_audit')} />
    <Card title={ss('changes')} action={<button type="button" className="ss-btn" disabled={exporting || !data?.total} onClick={() => void exportCsv()}><Download size={13} aria-hidden />{exporting ? ss('exporting') : ss('exportCsv')}</button>}>
      <div className="ss-filters">
        <select className="ss-select" aria-label={ss('person')} value={query.person ?? ''} onChange={event => set({ person: event.target.value || null })}>
          <option value="">{ss('everyone')}</option>{(data?.people ?? []).map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</select>
        <select className="ss-select" aria-label={ss('actionType')} value={query.kind} onChange={event => set({ kind: event.target.value as AuditQuery['kind'] })}>
          {(['all', 'settings', 'security', 'team', 'accounts', 'records'] as const).map(kind => <option key={kind} value={kind}>{ss('kind_' + kind)}</option>)}</select>
        <input className="ss-input" type="search" aria-label={ss('brandOrFactory')} placeholder={ss('searchAudit')} value={searchDraft} onChange={event => setSearchDraft(event.target.value)} />
        <select className="ss-select" aria-label={ss('date')} value={query.days} onChange={event => set({ days: Number(event.target.value) as AuditQuery['days'] })}>
          {([1, 7, 30, 90, 365, 3650] as const).map(days => <option key={days} value={days}>{ss('days_' + days)}</option>)}</select>
      </div>
      {error ? <Problem message={error} onRetry={() => setReload(v => v + 1)} /> : !data ? <Loading /> : !data.rows.length
        ? <p className="ss-muted ss-empty">{filtered ? ss('noMatches') : ss('noEvents')}</p>
        : <div className="ss-table-wrap" aria-busy={loading}><table className="ss-table">
          <thead><tr><th scope="col">{ss('when')}</th><th scope="col">{ss('who')}</th><th scope="col">{ss('action')}</th><th scope="col">{ss('on')}</th><th scope="col">{ss('details')}</th></tr></thead>
          <tbody>{data.rows.map(row => <tr key={row.kind + row.id}>
            <td className="ss-nowrap">{dateLabel(row.created_at, true)}</td><td>{row.actor_name}</td><th scope="row">{eventLabel(row.action)}</th><td>{row.record}</td><td className="ss-muted">{detailText(row.details)}</td>
          </tr>)}</tbody>
        </table></div>}
      {data && <div className="ss-pager">
        <span className="ss-muted">{ss('eventCount', { count: data.total })}</span>
        <button type="button" className="ss-btn" disabled={query.page <= 1 || loading} onClick={() => set({ page: query.page - 1 })}>{ss('previous')}</button>
        <span>{ss('pageOf', { page: query.page, pages })}</span>
        <button type="button" className="ss-btn" disabled={query.page >= pages || loading} onClick={() => set({ page: query.page + 1 })}>{ss('next')}</button>
      </div>}
    </Card>
    <Card title={ss('keepRecords')} help={ss('notInUse')}>
      {retention ? <Segmented label={ss('keepRecords')} value={retention.years} options={[[2, ss('years', { count: 2 })], [7, ss('years', { count: 7 })], [0, ss('forever')]]}
        onChange={years => void saveOrThrow(save, () => saveSetting('audit_retention', { years })).then(setRetention).catch(() => undefined)} /> : <Loading />}
    </Card>
  </>;
}

/* ---------- 10 Data & privacy ---------- */
export function PrivacySection() {
  const save = useSave();
  const [requests, setRequests] = useState<PrivacyRequest[] | null>(null);
  const [retention, setRetention] = useState<DataRetention | null>(null);
  const [ai, setAi] = useState<AiPrivacy | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [form, setForm] = useState<{ user: string; kind: 'export' | 'delete'; note: string } | null>(null);
  const [formError, setFormError] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true; setError('');
    Promise.all([loadPrivacyRequests(), loadSetting('data_retention'), loadSetting('ai_privacy')]).then(([a, b, c]) => { if (live) { setRequests(a); setRetention(b); setAi(c); } }, cause => { if (live) setError(errorText(cause)); });
    return () => { live = false; };
  }, [reload]);
  async function run(id: string, work: () => Promise<PrivacyRequest[] | void>) {
    setBusy(id);
    await save(async () => { const next = await work(); if (next) setRequests(next); });
    setBusy('');
  }
  const prepare = (item: PrivacyRequest) => run(item.id, async () => {
    const document = await exportPrivacyData(item.id);
    downloadFile(`ceriga-data-${item.who.split(' ')[0] || 'account'}-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(document, null, 2), 'application/json');
    return item.status === 'open' ? setPrivacyRequest(item.id, 'in_progress') : undefined;
  });
  async function logRequest(event: FormEvent) {
    event.preventDefault(); if (!form) return; setFormError('');
    const user = form.user.trim();
    if (!/^[0-9a-f-]{36}$/i.test(user)) { setFormError(ss('userIdNeeded')); return; }
    try { setRequests(await saveOrThrow(save, () => logPrivacyRequest(user, form.kind, form.note.trim()))); setForm(null); } catch (cause) { setFormError(errorText(cause)); }
  }
  const open = (requests ?? []).filter(item => item.status === 'open' || item.status === 'in_progress');
  const overdue = (item: PrivacyRequest) => new Date(item.dueOn + 'T23:59:59') < new Date();
  const putRetention = (value: Partial<DataRetention>) => void saveOrThrow(save, () => saveSetting('data_retention', value)).then(setRetention).catch(() => undefined);
  const putAi = (value: Partial<AiPrivacy>) => void saveOrThrow(save, () => saveSetting('ai_privacy', value)).then(setAi).catch(() => undefined);
  return <>
    <Head title={ss('nav_privacy')} sub={ss('sub_privacy')} />
    {error && <Problem message={error} onRetry={() => setReload(v => v + 1)} />}
    {!requests || !retention || !ai ? !error && <Loading /> : <>
      <Card title={ss('dataRequests')} badge={open.length ? <Pill tone="warn">{ss('openCount', { count: open.length })}</Pill> : null}
        action={!form && <button type="button" className="ss-btn" onClick={() => { setFormError(''); setForm({ user: '', kind: 'export', note: '' }); }}>{ss('logRequest')}</button>}>
        <p className="ss-help">{ss('dataRequestsHelp')}</p>
        {form && <form className="ss-form" onSubmit={event => void logRequest(event)}>
          <label className="ss-field"><span>{ss('userId')}</span><input className="ss-input" required value={form.user} placeholder="00000000-0000-0000-0000-000000000000" onChange={event => setForm({ ...form, user: event.target.value })} /></label>
          <label className="ss-field"><span>{ss('type')}</span><select className="ss-select" value={form.kind} onChange={event => setForm({ ...form, kind: event.target.value as 'export' | 'delete' })}><option value="export">{ss('req_export')}</option><option value="delete">{ss('req_delete')}</option></select></label>
          <label className="ss-field"><span>{ss('note')}</span><input className="ss-input" maxLength={300} value={form.note} onChange={event => setForm({ ...form, note: event.target.value })} /></label>
          <div className="ss-form-actions">{formError && <p role="alert" className="ss-field-error">{formError}</p>}<button type="button" className="ss-btn" onClick={() => setForm(null)}>{ss('cancel')}</button><button type="submit" className="ss-btn ss-btn-dark">{ss('logRequest')}</button></div>
        </form>}
        {!requests.length ? <p className="ss-muted ss-empty">{ss('noRequests')}</p> : <div className="ss-table-wrap"><table className="ss-table">
          <thead><tr><th scope="col">{ss('requested')}</th><th scope="col">{ss('who')}</th><th scope="col">{ss('type')}</th><th scope="col">{ss('due')}</th><th scope="col"><span className="sr-only">{ss('actions')}</span></th></tr></thead>
          <tbody>{requests.map(item => <tr key={item.id}>
            <td className="ss-nowrap">{dateLabel(item.requestedAt)}</td><th scope="row">{item.who}{item.note && <small className="ss-cell-note">{item.note}</small>}</th>
            <td>{ss('req_' + item.kind)}</td>
            <td className="ss-nowrap">{item.status === 'done' || item.status === 'declined' ? '—' : <span className={overdue(item) ? 'ss-overdue' : ''}>{dateLabel(item.dueOn)}</span>}</td>
            <td className="ss-end">{item.status === 'done' ? <Pill tone="good">{ss('status_done')}</Pill> : item.status === 'declined' ? <Pill>{ss('status_declined')}</Pill> : <span className="ss-actions">
              {item.kind === 'export' && item.userId && <button type="button" className="ss-btn" disabled={!!busy} onClick={() => void prepare(item)}>{ss('prepareExport')}</button>}
              {item.kind === 'delete' && item.userId && <Link className="ss-btn" to={`/superadmin/users/${item.userId}`}>{ss('review')}</Link>}
              <button type="button" className="ss-btn ss-btn-dark" disabled={!!busy} onClick={() => void run(item.id, () => setPrivacyRequest(item.id, 'done'))}>{item.kind === 'export' ? ss('markSent') : ss('markDone')}</button>
              <button type="button" className="ss-link" disabled={!!busy} onClick={() => void run(item.id, () => setPrivacyRequest(item.id, 'declined'))}>{ss('decline')}</button>
            </span>}</td>
          </tr>)}</tbody>
        </table></div>}
      </Card>
      <div className="ss-two">
        <Card title={ss('backups')} badge={<Pill>{ss('notConnected')}</Pill>}><p className="ss-help">{ss('backupsHelp')}</p></Card>
        <Card title={ss('keepData')} help={ss('notInUse')}>
          <Row label={ss('closedAccounts')}><Segmented label={ss('closedAccounts')} value={retention.closedAccountsDays} options={[[30, ss('daysCount', { count: 30 })], [90, ss('daysCount', { count: 90 })], [365, ss('years', { count: 1 })]]} onChange={value => putRetention({ closedAccountsDays: value })} /></Row>
          <Row label={ss('orderRecords')}><Segmented label={ss('orderRecords')} value={retention.orderYears} options={[[7, ss('years', { count: 7 })], [10, ss('years', { count: 10 })]]} onChange={value => putRetention({ orderYears: value })} /></Row>
          <Row label={ss('aiLogs')}><Segmented label={ss('aiLogs')} value={retention.aiLogMonths} options={[[6, ss('monthsCount', { count: 6 })], [12, ss('monthsCount', { count: 12 })], [24, ss('monthsCount', { count: 24 })]]} onChange={value => putRetention({ aiLogMonths: value })} /></Row>
        </Card>
      </div>
      <Card title={ss('aiDesigns')} help={ss('notInUse')}>
        <Row label={ss('noTraining')}><Toggle label={ss('noTraining')} checked={ai.noTraining} onChange={value => putAi({ noTraining: value })} /></Row>
        <Row label={ss('feedbackDefault')}><Toggle label={ss('feedbackDefault')} checked={ai.feedbackSharingDefault} onChange={value => putAi({ feedbackSharingDefault: value })} /></Row>
      </Card>
    </>}
  </>;
}
