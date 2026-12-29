import { activeLocale as cerigaLocale, translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { AdminCreateOrder } from '../../components/superadmin/AdminRecordControls';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Ellipsis, Mail } from 'lucide-react';
import { Overview, Billing, Security, Team, Usage, ExportRows } from './UserProfilePanels';
export { orderRef, orderStatusLabel } from './UserProfilePanels';
import { adminDeleteAccount } from '../../lib/superadminDb';
import { adjustCreditsWithReason, loadProfileInsights, loadUserBilling, type ProfileInsights, type UserBilling, loadUserActivity, loadUserRecord, setUserAccess, setUserRole, updateUserProfile, type ActivityPage, type ActivityRow, type UserRecord, type UserRole } from '../../lib/adminUsers';
import { joinedLabel, lastActiveLabel, statusLabel, EmailDraft, UsersPanel } from './SuperAdminUsers';
import './superadmin-users.css';
import './user-profile.css';

const t = cerigaTranslate;
const errorText = (cause: unknown) => (cause as { message?: string } | null)?.message || t('adminUsers.genericError');
const dateTime = (iso: string) => new Date(iso).toLocaleString(cerigaLocale(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const ROLES: UserRole[] = ['brand', 'manufacturer', 'worker'];

/** Readable activity line, e.g. "Updated brand name", "Adjusted AI credits · 40 → 30". */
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

const tabs = ['overview','billing','usage','team','security'] as const;
type Tab = typeof tabs[number];
type Drawer = 'edit' | 'access' | 'message' | null;
const p = (key: string) => t('adminProfile.' + key);

export function SuperAdminUserDetail() {
  const { id = '' } = useParams();
  // Never reuse another customer's record, drafts or open confirmation on navigation.
  return <UserProfile key={id} id={id} />;
}

function UserProfile({ id }: { id: string }) {
  useCerigaTranslation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const requested = params.get('tab');
  const tab = requested === 'activity' ? 'security' : tabs.find(key => key === requested) ?? 'overview';
  const [record, setRecord] = useState<UserRecord | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [activity, setActivity] = useState<ActivityPage | null>(null);
  const [activityError, setActivityError] = useState('');
  const [activityPage, setActivityPage] = useState(1);
  const [drawer, setDrawer] = useState<Drawer>(null);
  const [notice, setNotice] = useState('');
  const [days, setDays] = useState(30);
  const [insights, setInsights] = useState<ProfileInsights | null>(null);
  const [insightError, setInsightError] = useState('');
  const [billing, setBilling] = useState<UserBilling | null>(null);
  const [billingError, setBillingError] = useState('');
  const period = tab === 'usage' ? days : 30;
  const data = period === insights?.days ? insights : null;
  const page = tab === 'security' ? activityPage : 1;
  const showActivity = tab === 'security' || tab === 'overview';
  const retry = () => setReload(value => value + 1);
  function select(key: Tab) {
    const next = new URLSearchParams(params);
    if (key === 'overview') next.delete('tab'); else next.set('tab',key);
    setActivityPage(1);
    setNotice('');
    setParams(next);
  }
  useEffect(() => {
    let live = true;
    setError('');
    void loadUserRecord(id).then(value => { if (live) setRecord(value); }, cause => { if (live) setError(errorText(cause)); });
    return () => { live = false; };
  }, [id,reload]);
  useEffect(() => {
    let live = true;
    setInsightError('');
    void loadProfileInsights(id, period).then(value => { if (live) setInsights(value); }, cause => {
      if (live) { setInsights(null); setInsightError(errorText(cause)); }
    });
    return () => { live = false; };
  }, [id,period,reload]);
  useEffect(() => {
    if (tab !== 'billing') return;
    let live = true;
    setBillingError('');
    void loadUserBilling(id).then(value => { if (live) setBilling(value); }, cause => {
      if (live) { setBilling(null); setBillingError(errorText(cause)); }
    });
    return () => { live = false; };
  }, [id,tab,reload]);
  useEffect(() => {
    if (!showActivity) return;
    let live = true;
    setActivityError('');
    void loadUserActivity(id,page).then(value => { if (live) setActivity(value); }, cause => { if (live) setActivityError(errorText(cause)); });
    return () => { live = false; };
  }, [id,showActivity,page,reload]);

  const updated = (next: UserRecord, message: string) => {
    setRecord(next); setDrawer(null); setNotice(message); setActivity(null); setInsights(null); retry();
  };
  const alert = (message: string) => <div role="alert" className="us-alert"><span>{cerigaTranslateLabel(message)}</span>
    <button className="sa-btn sa-btn-secondary" onClick={retry}>{t('adminUsers.retry')}</button></div>;
  const loading = <p role="status" className="us-muted">{t('adminUsers.loading')}</p>;
  if (error && !record) return <div className="sa-page us-page">
    <p className="sa-crumb"><Link to="/superadmin/users">{t('adminUsers.title')}</Link></p>
    <div className="sa-panel us-missing" role="alert"><h1>{/not found/i.test(error) ? t('adminUsers.notFound') : t('adminUsers.loadFailed')}</h1><p>{cerigaTranslateLabel(error)}</p>
      <div><Link className="sa-btn sa-btn-secondary" to="/superadmin/users">{t('adminUsers.backToUsers')}</Link>{!/not found/i.test(error) && <button type="button" className="sa-btn sa-btn-secondary" onClick={retry}>{t('adminUsers.retry')}</button>}</div></div>
  </div>;
  if (!record) return <div className="sa-page us-page">{loading}</div>;

  const subtitle = [record.code, record.brand, t('adminUsers.joinedOn', { date: joinedLabel(record.joined) })].filter(Boolean).join(' · ');
  const initials = record.name.trim().split(/\s+/).slice(0,2).map(word => Array.from(word)[0]).join('').toUpperCase();
  const activityContent = activityError ? alert(activityError) : !activity || activity.page!==page ? loading :
    !activity.rows.length ? <p className="us-muted">{t('adminUsers.noActivity')}</p> :
    tab === 'overview' ? <ul className="up-events">{activity.rows.slice(0,5).map(row => <li key={row.id}>
      <div>{activityLabel(row)}<small>{row.actor}</small></div>
      <time dateTime={row.created_at} title={dateTime(row.created_at)}>{lastActiveLabel(row.created_at)}</time>
    </li>)}</ul> : <ActivityTable activity={activity} onPage={setActivityPage} />;

  return <div className="sa-page us-page up-profile">
    <p className="sa-crumb">{t('adminUsers.management')}<span aria-hidden> / </span><Link to="/superadmin/users">{t('adminUsers.title')}</Link><span aria-hidden> / </span>{record.code}</p>
    <header className="up-header">
      <div className="up-identity"><span className="up-avatar" aria-hidden>{initials}</span>
        <div><div className="up-title"><h1>{record.name}</h1>
          <span className={'us-status us-status-' + record.status}>{statusLabel(record.status)}</span>
          {!!data?.overdue && <span className="up-tag up-warn">{p('check')}</span>}
        </div><p className="sa-page-sub">{subtitle}</p></div>
      </div>
      <div className="up-actions">
        <button className="sa-btn sa-btn-outline" onClick={() => setDrawer('message')} disabled={!record.email}><Mail size={14} aria-hidden />{p('message')}</button>
        <button className="sa-btn sa-btn-outline" onClick={() => {
          if (tab !== 'billing') select('billing');
          requestAnimationFrame(() => document.getElementById('up-amount')?.focus());
        }}><span aria-hidden>±</span>{p('adjust')}</button>
        <div className="us-create"><AdminCreateOrder customerId={record.id} users={[{ id: record.id, name: record.name, email: record.email, role: 'brand', credits: record.credits, createdAt: record.joined, lastActive: record.last_sign_in ?? '', ordersCount: record.orders_total }]} /></div>
        <details className="up-more" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open=false; }}
          onKeyDown={e => { if(e.key==='Escape'){ e.currentTarget.open=false; e.currentTarget.querySelector('summary')?.focus(); } }}>
          <summary className="sa-btn sa-btn-outline" aria-label={p('more')}><Ellipsis size={18}/></summary>
          <div className="sa-panel">{(['edit','access'] as const).map(key => <button key={key} onClick={e => {
            e.currentTarget.closest('details')?.removeAttribute('open'); setDrawer(key);
          }}>{t(key==='edit'?'adminUsers.editProfile':'adminUsers.manageAccess')}</button>)}</div>
        </details>
      </div>
    </header>
    <div className="sa-tabs" role="tablist" aria-label={t('adminUsers.recordSections')}>
      {tabs.map((key,i) => <button key={key} type="button" id={'up-'+key} aria-controls="up-content" tabIndex={key===tab?0:-1}
        onKeyDown={e => {
          const index = {ArrowLeft:(i+tabs.length-1)%tabs.length,ArrowRight:(i+1)%tabs.length,Home:0,End:tabs.length-1}[e.key];
          if (index===undefined) return;
          e.preventDefault(); select(tabs[index]); document.getElementById('up-'+tabs[index])?.focus();
        }} onClick={() => select(key)} role="tab" className="sa-tab" aria-selected={tab===key}>{key==='overview'?t('adminUsers.tab_overview'):p(key)}</button>)}
    </div>
    {notice && <p role="status" className="us-notice">{notice}</p>}
    {error && alert(error)}
    {insightError && alert(insightError)}
    {tab==='billing' && billingError && alert(billingError)}
    <div role="tabpanel" id="up-content" aria-labelledby={'up-'+tab}>
      {tab==='overview' && <Overview record={record} data={data} onEdit={() => setDrawer('edit')} more={() => select('security')}
        onNote={() => { setNotice(p('noteSaved')); retry(); }} activity={activityContent} />}
      {tab==='billing' && <Billing record={record} data={data} billing={billing}>
        <CreditsCard record={record} onSaved={next => updated(next,t('adminUsers.creditsSaved'))} />
      </Billing>}
      {tab==='usage' && <Usage record={record} data={data} days={days} setDays={setDays} />}
      {tab==='team' && <Team record={record} data={data}/>}
      {tab==='security' && <Security record={record} data={data} manage={() => setDrawer('access')} edit={() => setDrawer('edit')}>{activityContent}</Security>}
    </div>
    {drawer==='message' && <EmailDraft initial={{[id]:{name:record.name,email:record.email}}} onClose={() => setDrawer(null)} />}
    {drawer === 'edit' && <EditProfile record={record} onClose={() => setDrawer(null)} onSaved={next => updated(next, t('adminUsers.profileSaved'))} />}
    {drawer === 'access' && <ManageAccess record={record} onClose={() => setDrawer(null)} onSaved={updated}
      onRoleChanged={() => void navigate('/superadmin/users', { replace: true })} onDeleted={() => void navigate('/superadmin/users', { replace: true })} />}
  </div>;
}

function ActivityTable({ activity, onPage }: { activity: ActivityPage; onPage: (page:number)=>void }) {
  const {page,rows,total,pageSize} = activity;
  const actor = (row:ActivityRow) => row.by_admin ? t('adminUsers.actorAdmin', { name: row.actor || '' }) : row.actor || '—';
  const headings = ['event','actor','date'].map(key=>t('adminUsers.'+key));
  return <>
    <ExportRows name="activity" headings={[...headings,t('interface.text_f81ab834de5f8491')]} rows={rows.map(row=>[activityLabel(row),actor(row),row.created_at,String(row.details?.reason??'')])}/>
    <div className="up-scroll"><table><thead><tr>{headings.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.id}>
        <th scope="row">{activityLabel(row)}{typeof row.details?.reason === 'string' && <small>{row.details.reason}</small>}</th>
        <td data-label={t('adminUsers.actor')}>{actor(row)}</td>
        <td data-label={t('adminUsers.date')}><time dateTime={row.created_at}>{dateTime(row.created_at)}</time></td>
      </tr>)}</tbody></table></div>
    {total>pageSize && <footer className="us-foot"><span>{t('adminUsers.eventCount',{count:total})}</span><div>
      {page>1 && <button className="us-page-link" onClick={()=>onPage(page-1)}>{t('adminUsers.previous')}</button>}
      {page*pageSize<total && <button className="us-page-link" onClick={()=>onPage(page+1)}>{t('adminUsers.next')}</button>}</div></footer>}
  </>;
}

export function CreditsCard({ record, onSaved }: { record: UserRecord; onSaved: (next: UserRecord) => void }) {
  const [reason, setReason] = useState('');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const delta = /^-?\d{1,6}$/.test(amount.trim()) ? Number(amount.trim()) : NaN;
  const valid = Number.isInteger(delta) && delta !== 0 && Math.abs(delta)<=100000 && record.credits + delta >= 0;
  async function apply() {
    if (!valid || busy || reason.trim().length<3) return;
    setBusy(true); setError(''); setPending(false);
    try {
      const next = await adjustCreditsWithReason(record, delta, reason.trim()); setAmount(''); setReason('');
      if (next.approvalPending) setPending(true); else onSaved(next);
    }
    catch (cause) { setError(errorText(cause)); } finally { setBusy(false); setConfirming(false); }
  }
  return <section className="sa-panel up-card up-adjust">
    <h2>{p('adjust')}</h2>
    <p className="us-balance"><strong>{record.credits.toLocaleString(cerigaLocale())}</strong> {t('adminUsers.creditsLeft')}</p>
    <small className="us-hint">{t('adminUsers.creditsAddedHelp')}</small>
    <div className="up-stack">
      <label className="us-field"><span>{t('adminUsers.adjustBy')}</span><input id="up-amount" className="sa-input" inputMode="text" placeholder={t('adminUsers.adjustPlaceholder')} value={amount} disabled={busy} onChange={event => { setAmount(event.target.value.replace(/[^\d-]/g, '')); setError(''); }} /></label>
      <label className="us-field"><span>{p('reason')}</span><textarea rows={2} className="sa-input" disabled={busy} maxLength={500} required minLength={3} value={reason} onChange={event=>setReason(event.target.value)} /></label>
      <button type="button" className="sa-btn sa-btn-primary" disabled={!valid || busy || reason.trim().length<3} onClick={() => setConfirming(true)}>{t('adminUsers.apply')}</button>
    </div>
    {amount.trim() && !valid && <small className="us-hint">{Math.abs(delta)>100000 ? cerigaTranslateLabel('Adjust by 100000 or less at a time') : Number.isInteger(delta) && delta !== 0 ? t('adminUsers.creditsBelowZero') : t('adminUsers.creditsWholeNumber')}</small>}
    {error && <p role="alert" className="us-alert">{cerigaTranslateLabel(error)}</p>}
    {pending && <p role="status" className="us-note">{t('saSettings.creditsPending')}</p>}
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
