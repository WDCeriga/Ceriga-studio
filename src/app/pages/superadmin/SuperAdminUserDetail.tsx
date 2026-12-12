import { activeLocale as cerigaLocale, translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { AdminCreateOrder } from '../../components/superadmin/AdminRecordControls';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { STATUS_LABELS, type OrderStatus } from '../../data/superadminMock';
import { adminDeleteAccount } from '../../lib/superadminDb';
import { adjustUserCredits, loadUserActivity, loadUserRecord, setUserAccess, setUserRole, updateUserProfile, type ActivityPage, type ActivityRow, type UserRecord, type UserRole } from '../../lib/adminUsers';
import { joinedLabel, lastActiveLabel, statusLabel, UsersPanel } from './SuperAdminUsers';
import './superadmin-users.css';

/** Superadmin user record (Figma "Superadmin · Refined" → Users-Overview, Users-Activity, Users-Edit-profile, Users-Manage-access). */
const t = cerigaTranslate;
const errorText = (cause: unknown) => (cause as { message?: string } | null)?.message || t('adminUsers.genericError');
const dateTime = (iso: string) => new Date(iso).toLocaleString(cerigaLocale(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const shortDate = (iso: string) => lastActiveLabel(iso);
export const orderRef = (id: string) => 'ORD-' + id.slice(0, 8).toUpperCase();
const ROLES: UserRole[] = ['brand', 'manufacturer', 'worker'];
export const orderStatusLabel = (status: string, label: string | null) => cerigaTranslateLabel(STATUS_LABELS[status as OrderStatus] || label || status);

/** Readable activity line, e.g. "Updated brand name", "Adjusted AI chat credits · 40 → 30". */
export function activityLabel(row: ActivityRow) {
  const details = row.details || {};
  if (row.action === 'update_profile') {
    const fields = Object.keys(details);
    return fields.length === 1 ? t('adminUsers.event_update_' + fields[0]) : t('adminUsers.event_update_profile');
  }
  if (row.action === 'adjust_credits') return t('adminUsers.event_adjust_credits', { from: String(details.from ?? ''), to: String(details.to ?? '') });
  if (row.action === 'change_role') return t('adminUsers.event_change_role', { role: t('adminUsers.role_' + String(details.to ?? '')) });
  if (row.action === 'created_order') return t('adminUsers.event_created_order', { title: String(details.title || t('adminUsers.order')) });
  const key = 'adminUsers.event_' + row.action, label = t(key);
  return label === key ? row.action.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()) : label;
}

export function SuperAdminUserDetail() {
  useCerigaTranslation();
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'activity' ? 'activity' : 'overview';
  // 0 record, 1 error, 2 reload, 3 activity, 4 activityError, 5 activityPage, 6 drawer, 7 notice
  const [record, setRecord] = useState<UserRecord | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [activity, setActivity] = useState<ActivityPage | null>(null);
  const [activityError, setActivityError] = useState('');
  const [activityPage, setActivityPage] = useState(1);
  const [drawer, setDrawer] = useState<'edit' | 'access' | null>(null);
  const [notice, setNotice] = useState('');

  useEffect(() => { let live = true; setError(''); void loadUserRecord(id).then(value => { if (live) setRecord(value); }, cause => { if (live) setError(errorText(cause)); }); return () => { live = false; }; }, [id, reload]);
  useEffect(() => {
    if (tab !== 'activity') return;
    let live = true; setActivityError('');
    void loadUserActivity(id, activityPage).then(value => { if (live) setActivity(value); }, cause => { if (live) setActivityError(errorText(cause)); });
    return () => { live = false; };
  }, [id, tab, activityPage, reload]);

  const updated = (next: UserRecord, message: string) => { setRecord(next); setDrawer(null); setNotice(message); setActivity(null); setReload(v => v + 1); };
  if (error && !record) return <div className="sa-page us-page">
    <p className="sa-crumb"><Link to="/superadmin/users">{t('adminUsers.title')}</Link></p>
    <div className="sa-panel us-missing" role="alert"><h1>{/not found/i.test(error) ? t('adminUsers.notFound') : t('adminUsers.loadFailed')}</h1><p>{cerigaTranslateLabel(error)}</p>
      <div><Link className="sa-btn sa-btn-secondary" to="/superadmin/users">{t('adminUsers.backToUsers')}</Link>{!/not found/i.test(error) && <button type="button" className="sa-btn sa-btn-secondary" onClick={() => setReload(v => v + 1)}>{t('adminUsers.retry')}</button>}</div></div>
  </div>;
  if (!record) return <div className="sa-page us-page"><p role="status" className="us-muted">{t('adminUsers.loading')}</p></div>;

  const subtitle = [record.code, record.brand, t('adminUsers.joinedOn', { date: joinedLabel(record.joined) })].filter(Boolean).join(' · ');
  return <div className="sa-page us-page us-record">
    <p className="sa-crumb">{t('adminUsers.management')}<span aria-hidden> / </span><Link to="/superadmin/users">{t('adminUsers.title')}</Link><span aria-hidden> / </span>{record.code}</p>
    <header className="sa-page-head us-record-head">
      <div><h1>{record.name}</h1><p className="sa-page-sub">{subtitle}</p></div>
      <div className="sa-page-actions">
        <button type="button" className="sa-btn sa-btn-secondary" onClick={() => setDrawer('edit')}>{t('adminUsers.editProfile')}</button>
        <button type="button" className="sa-btn sa-btn-secondary" onClick={() => setDrawer('access')}>{t('adminUsers.manageAccess')}</button>
      </div>
    </header>
    <div className="sa-tabs" role="tablist" aria-label={t('adminUsers.recordSections')}>
      {(['overview', 'activity'] as const).map(id => <button key={id} type="button" role="tab" className="sa-tab" aria-selected={tab === id} onClick={() => setParams(id === 'overview' ? {} : { tab: id })}>{t('adminUsers.tab_' + id)}</button>)}
    </div>
    {notice && <p role="status" className="us-notice">{notice}</p>}
    {error && <div role="alert" className="us-alert"><span>{cerigaTranslateLabel(error)}</span></div>}

    <div className="us-grid">
      <div className="us-side">
        <AccountCard record={record} />
        <CreditsCard record={record} onSaved={next => updated(next, t('adminUsers.creditsSaved'))} />
      </div>
      {tab === 'overview' ? <div className="us-main">
        <section className="sa-panel us-card">
          <div className="us-card-head"><h2>{t('adminUsers.orders')}</h2>
            <div className="us-create"><AdminCreateOrder customerId={record.id} users={[{ id: record.id, name: record.name, email: record.email, role: 'brand', credits: record.credits, createdAt: record.joined, lastActive: record.last_sign_in ?? '', ordersCount: record.orders_total }]} /></div></div>
          {!record.orders.length ? <p className="us-muted">{t('adminUsers.noOrders')}</p> :
            <div className="us-table-wrap"><table className="us-table us-mini">
              <thead><tr><th scope="col">{t('adminUsers.order')}</th><th scope="col">{t('adminUsers.item')}</th><th scope="col">{t('adminUsers.status')}</th><th scope="col">{t('adminUsers.updated')}</th></tr></thead>
              <tbody>{record.orders.map(order => <tr key={order.id} tabIndex={0} onClick={() => void navigate('/superadmin/orders/' + order.id)} onKeyDown={event => { if (event.key === 'Enter') void navigate('/superadmin/orders/' + order.id); }}>
                <th scope="row"><Link to={'/superadmin/orders/' + order.id} onClick={event => event.stopPropagation()}>{orderRef(order.id)}</Link></th>
                <td data-label={t('adminUsers.item')}>{order.title}</td><td data-label={t('adminUsers.status')}>{orderStatusLabel(order.status, order.status_label)}</td><td data-label={t('adminUsers.updated')}>{shortDate(order.updated_at)}</td>
              </tr>)}</tbody></table></div>}
          {record.orders_total > 0 && <Link className="us-more" to={'/superadmin/orders?q=' + encodeURIComponent(record.email)}>{t('adminUsers.viewAllOrders', { count: record.orders_total })}</Link>}
          <div className="us-builder"><h3>{t('adminUsers.builderActivity')}</h3><p>{t('adminUsers.builderHelp', { code: record.code })} <Link to="/superadmin/statistics">{t('adminUsers.openStatistics')}</Link></p></div>
        </section>
      </div> : <div className="us-main">
        <section className="sa-panel us-card">
          <h2>{t('adminUsers.accountActivity')}</h2>
          {activityError ? <div role="alert" className="us-alert"><span>{cerigaTranslateLabel(activityError)}</span><button type="button" className="sa-btn sa-btn-secondary" onClick={() => setReload(v => v + 1)}>{t('adminUsers.retry')}</button></div>
            : !activity ? <p role="status" className="us-muted">{t('adminUsers.loading')}</p>
            : !activity.rows.length ? <p className="us-muted">{t('adminUsers.noActivity')}</p>
            : <div className="us-table-wrap"><table className="us-table us-mini us-activity">
                <thead><tr><th scope="col">{t('adminUsers.event')}</th><th scope="col">{t('adminUsers.actor')}</th><th scope="col">{t('adminUsers.date')}</th></tr></thead>
                <tbody>{activity.rows.map(row => <tr key={row.id}>
                  <th scope="row">{activityLabel(row)}{typeof row.details?.reason === 'string' && <small>{row.details.reason}</small>}</th>
                  <td data-label={t('adminUsers.actor')}>{row.by_admin ? t('adminUsers.actorAdmin', { name: row.actor || '' }) : row.actor || '—'}</td>
                  <td data-label={t('adminUsers.date')}><time dateTime={row.created_at} title={dateTime(row.created_at)}>{joinedLabel(row.created_at)}</time></td>
                </tr>)}</tbody></table></div>}
          {activity && activity.total > activity.pageSize && <footer className="us-foot"><span>{t('adminUsers.eventCount', { count: activity.total })}</span><div>
            {activityPage > 1 && <button type="button" className="us-page-link" onClick={() => setActivityPage(v => v - 1)}>{t('adminUsers.previous')}</button>}
            {activityPage * activity.pageSize < activity.total && <button type="button" className="us-page-link" onClick={() => setActivityPage(v => v + 1)}>{t('adminUsers.next')}</button>}</div></footer>}
        </section>
      </div>}
    </div>

    {drawer === 'edit' && <EditProfile record={record} onClose={() => setDrawer(null)} onSaved={next => updated(next, t('adminUsers.profileSaved'))} />}
    {drawer === 'access' && <ManageAccess record={record} onClose={() => setDrawer(null)} onSaved={(next, message) => updated(next, message)}
      onRoleChanged={() => { setDrawer(null); void navigate('/superadmin/users', { replace: true }); }} onDeleted={() => void navigate('/superadmin/users', { replace: true })} />}
  </div>;
}

export function AccountCard({ record }: { record: UserRecord }) {
  return <section className="sa-panel us-card us-account">
    <h2>{t('adminUsers.account')}</h2>
    <span className={'us-status us-status-' + record.status}>{statusLabel(record.status)}</span>
    {record.status === 'suspended' && <p className="us-suspension">{t('adminUsers.suspendedBy', { name: record.suspended_by || '—', date: record.suspended_at ? joinedLabel(record.suspended_at) : '' })}{record.suspension_reason && <><br /><q>{record.suspension_reason}</q></>}</p>}
    <dl>
      <div><dt>{t('adminUsers.email')}</dt><dd><a href={'mailto:' + record.email}>{record.email}</a><small>{record.email_verified ? t('adminUsers.emailVerified') : t('adminUsers.emailNotVerified')}</small></dd></div>
      <div><dt>{t('adminUsers.brand')}</dt><dd>{record.brand || '—'}</dd></div>
      <div><dt>{t('adminUsers.country')}</dt><dd>{record.country || '—'}</dd></div>
      <div><dt>{t('adminUsers.lastSignIn')}</dt><dd>{record.last_sign_in ? dateTime(record.last_sign_in) : t('adminUsers.neverSignedIn')}</dd></div>
    </dl>
  </section>;
}

export function CreditsCard({ record, onSaved }: { record: UserRecord; onSaved: (next: UserRecord) => void }) {
  // 0 amount, 1 busy, 2 error, 3 confirming
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const delta = /^-?\d{1,6}$/.test(amount.trim()) ? Number(amount.trim()) : NaN;
  const valid = Number.isInteger(delta) && delta !== 0 && record.credits + delta >= 0;
  async function apply() {
    if (!valid || busy) return;
    setBusy(true); setError('');
    try { const next = await adjustUserCredits(record.id, delta); setAmount(''); onSaved(next); }
    catch (cause) { setError(errorText(cause)); } finally { setBusy(false); setConfirming(false); }
  }
  return <section className="sa-panel us-card us-credits">
    <h2>{t('adminUsers.credits')}</h2>
    <p className="us-balance"><strong>{record.credits.toLocaleString(cerigaLocale())}</strong> {t('adminUsers.messagesLeft')}</p>
    <div className="us-inline">
      <label className="us-field"><span>{t('adminUsers.adjustBy')}</span><input className="sa-input" inputMode="numeric" placeholder={t('adminUsers.adjustPlaceholder')} value={amount} disabled={busy} onChange={event => { setAmount(event.target.value.replace(/[^\d-]/g, '')); setError(''); }} /></label>
      <button type="button" className="sa-btn sa-btn-secondary" disabled={!valid || busy} onClick={() => setConfirming(true)}>{t('adminUsers.apply')}</button>
    </div>
    {amount.trim() && !valid && <small className="us-hint">{Number.isInteger(delta) && delta !== 0 ? t('adminUsers.creditsBelowZero') : t('adminUsers.creditsWholeNumber')}</small>}
    {error && <p role="alert" className="us-alert">{cerigaTranslateLabel(error)}</p>}
    <ConfirmDialog open={confirming} onOpenChange={open => { if (!open && !busy) setConfirming(false); }} title={t('adminUsers.creditsConfirmTitle')}
      description={t('adminUsers.creditsConfirm', { change: (delta > 0 ? '+' : '') + delta, total: record.credits + (Number.isInteger(delta) ? delta : 0) })} confirmLabel={t('adminUsers.apply')} onConfirm={() => void apply()} />
  </section>;
}

export function EditProfile({ record, onClose, onSaved }: { record: UserRecord; onClose: () => void; onSaved: (next: UserRecord) => void }) {
  // 0 name, 1 brand, 2 country, 3 busy, 4 error
  const [name, setName] = useState(record.name);
  const [brand, setBrand] = useState(record.brand ?? '');
  const [country, setCountry] = useState(record.country ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dirty = name.trim() !== record.name || brand.trim() !== (record.brand ?? '') || country.trim() !== (record.country ?? '');
  async function save() {
    if (busy || !dirty) return;
    if (!name.trim()) { setError(t('adminUsers.nameRequired')); return; }
    setBusy(true); setError('');
    try { onSaved(await updateUserProfile(record.id, name.trim(), brand.trim(), country.trim())); }
    catch (cause) { setError(errorText(cause)); setBusy(false); }
  }
  return <UsersPanel labelId="us-edit-title" title={t('adminUsers.editTitle')} subtitle={`${record.name} · ${record.code}`} busy={busy} onClose={onClose} onSubmit={() => void save()}
    footer={<><button type="button" className="sa-btn sa-btn-secondary" disabled={busy} onClick={onClose}>{t('adminUsers.cancel')}</button><button type="submit" className="sa-btn sa-btn-primary" disabled={busy || !dirty}>{busy ? t('adminUsers.saving') : t('adminUsers.saveChanges')}</button></>}>
    <label className="us-field"><span>{t('adminUsers.fullName')}</span><input className="sa-input" maxLength={120} value={name} disabled={busy} onChange={event => setName(event.target.value)} /></label>
    <label className="us-field"><span>{t('adminUsers.brand')}</span><input className="sa-input" maxLength={120} value={brand} disabled={busy} onChange={event => setBrand(event.target.value)} /></label>
    <label className="us-field"><span>{t('adminUsers.country')}</span><input className="sa-input" maxLength={80} value={country} disabled={busy} onChange={event => setCountry(event.target.value)} /></label>
    <div className="us-field us-readonly"><span>{t('adminUsers.signInEmail')}</span><p>{record.email} · {record.email_verified ? t('adminUsers.verified') : t('adminUsers.notVerified')}</p><small>{t('adminUsers.emailChangeNote')}</small></div>
    {error && <p role="alert" className="us-alert">{cerigaTranslateLabel(error)}</p>}
  </UsersPanel>;
}

export function ManageAccess({ record, onClose, onSaved, onRoleChanged, onDeleted }: { record: UserRecord; onClose: () => void; onSaved: (next: UserRecord, message: string) => void; onRoleChanged: () => void; onDeleted: () => void }) {
  const suspended = record.status === 'suspended';
  // 0 change, 1 reason, 2 role, 3 busy, 4 error, 5 confirm
  const [change, setChange] = useState(false);
  const [reason, setReason] = useState('');
  const [role, setRole] = useState<UserRole>(record.role);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState<'role' | 'delete' | null>(null);
  const protectedAccount = record.is_you || record.is_superadmin;
  const reasonOk = suspended || reason.trim().length >= 3;
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError('');
    try { await action(); } catch (cause) { setError(errorText(cause)); setBusy(false); setConfirm(null); }
  }
  const saveAccess = () => { if (!change || !reasonOk) return; void run(async () => onSaved(await setUserAccess(record.id, !suspended, reason.trim()), suspended ? t('adminUsers.reactivated') : t('adminUsers.suspended'))); };
  return <UsersPanel labelId="us-access-title" title={t('adminUsers.accessTitle')} subtitle={`${record.name} · ${record.code}`} busy={busy} onClose={onClose} onSubmit={saveAccess}
    footer={<><button type="button" className="sa-btn sa-btn-secondary" disabled={busy} onClick={onClose}>{t('adminUsers.cancel')}</button>
      <button type="submit" className={'sa-btn ' + (suspended ? 'sa-btn-primary' : 'sa-btn-primary us-danger')} disabled={busy || !change || !reasonOk || (!suspended && protectedAccount)}>{busy ? t('adminUsers.saving') : suspended ? t('adminUsers.reactivateAccess') : t('adminUsers.suspendAccess')}</button></>}>
    <label className="us-field"><span>{t('adminUsers.accountStatus')}</span>
      <select className="sa-input sa-select" value={change ? 'change' : 'keep'} disabled={busy || (!suspended && protectedAccount)} onChange={event => setChange(event.target.value === 'change')}>
        <option value="keep">{suspended ? t('adminUsers.keepSuspended') : t('adminUsers.keepActive')}</option>
        <option value="change">{suspended ? t('adminUsers.reactivateAccess') : t('adminUsers.suspendAccess')}</option>
      </select>
      <small>{suspended ? t('adminUsers.reactivateHelp') : protectedAccount ? (record.is_you ? t('adminUsers.cannotSuspendSelf') : t('adminUsers.cannotSuspendAdmin')) : t('adminUsers.suspendHelp')}</small></label>
    {change && <label className="us-field"><span>{suspended ? t('adminUsers.noteOptional') : t('adminUsers.internalReason')}</span>
      <textarea className="sa-input" rows={4} maxLength={500} value={reason} disabled={busy} placeholder={suspended ? t('adminUsers.reactivatePlaceholder') : t('adminUsers.reasonPlaceholder')} onChange={event => setReason(event.target.value)} />
      {!suspended && reason.trim().length > 0 && !reasonOk && <small>{t('adminUsers.reasonShort')}</small>}</label>}
    <p className="us-note">{t('adminUsers.ordersStay')}<br />{t('adminUsers.recorded')}</p>

    <section className="us-section"><h3>{t('adminUsers.platformRole')}</h3><p className="us-note">{t('adminUsers.roleHelp')}</p>
      <div className="us-inline"><select className="sa-input sa-select" aria-label={t('adminUsers.platformRole')} value={role} disabled={busy || record.is_you} onChange={event => setRole(event.target.value as UserRole)}>
        {ROLES.map(id => <option key={id} value={id}>{t('adminUsers.role_' + id)}</option>)}</select>
        <button type="button" className="sa-btn sa-btn-secondary" disabled={busy || role === record.role || record.is_you} onClick={() => setConfirm('role')}>{t('adminUsers.updateRole')}</button></div>
    </section>
    <section className="us-section us-danger-zone"><h3>{t('adminUsers.deleteAccount')}</h3><p className="us-note">{t('adminUsers.deleteHelp')}</p>
      <button type="button" className="sa-btn sa-btn-secondary us-danger-text" disabled={busy || protectedAccount} onClick={() => setConfirm('delete')}>{t('adminUsers.deleteAccount')}</button></section>
    {error && <p role="alert" className="us-alert">{cerigaTranslateLabel(error)}</p>}
    <ConfirmDialog open={confirm === 'role'} onOpenChange={open => { if (!open && !busy) setConfirm(null); }} title={t('adminUsers.roleConfirmTitle')} description={t('adminUsers.roleConfirm', { role: t('adminUsers.role_' + role) })}
      confirmLabel={t('adminUsers.updateRole')} onConfirm={() => void run(async () => { await setUserRole(record.id, role); onRoleChanged(); })} />
    <ConfirmDialog open={confirm === 'delete'} onOpenChange={open => { if (!open && !busy) setConfirm(null); }} title={t('adminUsers.deleteConfirmTitle', { name: record.name })} description={t('adminUsers.deleteConfirm')}
      confirmLabel={t('adminUsers.deleteAccount')} tone="danger" onConfirm={() => void run(async () => { await adminDeleteAccount(record.id); onDeleted(); })} />
  </UsersPanel>;
}
