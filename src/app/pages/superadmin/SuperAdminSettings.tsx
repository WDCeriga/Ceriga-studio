import {AiBudgetPanel} from '../../components/superadmin/AiBudgetPanel';
import { MatchingSettings } from '../../components/superadmin/MatchingSettings';
import { WorkflowHealth } from '../../components/superadmin/WorkflowHealth';
import { CurrencyReviewQueue } from '../../components/superadmin/CurrencyReviewQueue';
import { AccountCurrencySettings } from '../../components/Money';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Switch } from '../../components/ui/switch';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { activeLocale as cerigaLocale, translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { LanguageSelect } from '../../i18n/LanguageProvider';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import { getSupabase } from '../../lib/supabaseClient';
import { getAlibabaConnectionStatus, type AlibabaConnectionStatus } from '../../lib/alibabaChat';
import { loadAdminNotifications, notificationCategories, saveAdminNotificationPreferences, type NotificationPreferences } from '../../lib/adminNotifications';
import {
  deviceLabel, loadAdminProfile, loadAdminSessions, loadAuditLog, loadIntegrations, loadWorkspaceSettings, recordSecurityEvent, revokeAdminSession, saveAdminProfile, saveWorkspaceSettings,
  type AdminProfile, type AdminSession, type AuditPage, type IntegrationsOverview, type WorkspaceSettings,
} from '../../lib/adminSettings';
import './superadmin-settings.css';
import { passwordProblem } from '../../lib/passwordRule';
import { PasswordInput } from '../../components/PasswordInput';

/** Superadmin Settings (Figma "Superadmin · Refined" → Settings · My profile, Security, Notifications, Workspace, Integrations, Audit log).
 *  "Operations" keeps the existing workflow reminder, matching and currency review tools. */
const t = cerigaTranslate;
export const sections = ['profile', 'security', 'notifications', 'workspace', 'integrations', 'operations', 'audit'] as const;
export type Section = (typeof sections)[number];
const personal: Section[] = ['profile', 'security', 'notifications'], admin: Section[] = ['workspace', 'integrations', 'operations', 'audit'];
const errorText = (cause: unknown) => (cause as { message?: string } | null)?.message || t('adminSettings.genericError');
const date = (iso?: string | null) => iso ? new Date(iso).toLocaleDateString(cerigaLocale(), { day: 'numeric', month: 'long', year: 'numeric' }) : '';
const dateTime = (iso: string) => new Date(iso).toLocaleString(cerigaLocale(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const FALLBACK_ZONES = ['Europe/Dublin', 'Europe/London', 'Europe/Lisbon', 'Europe/Madrid', 'Europe/Paris', 'Europe/Istanbul', 'Asia/Shanghai', 'Asia/Hong_Kong', 'America/New_York', 'America/Los_Angeles', 'UTC'];
export function timezones(): string[] {
  try { const zones = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.('timeZone'); if (zones?.length) return zones.includes('UTC') ? zones : [...zones, 'UTC']; } catch { /* older browsers */ }
  return FALLBACK_ZONES;
}
export function eventLabel(action: string) {
  const key = 'adminSettings.event_' + action, label = t(key);
  return label === key ? action.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()) : label;
}

export function SuperAdminSettings() {
  useCerigaTranslation();
  const [params, setParams] = useSearchParams();
  const requested = params.get('section') as Section | null;
  const section: Section = requested && (sections as readonly string[]).includes(requested) ? requested : 'profile';
  const go = (next: Section) => setParams(next === 'profile' ? {} : { section: next });
  return <div className="sa-page se-page">
    <div className="se-layout">
      <nav className="se-nav" aria-label={t('adminSettings.menu')}>
        <Link className="se-back" to="/superadmin"><ArrowLeft size={13} aria-hidden />{t('adminSettings.backToWorkspace')}</Link>
        <p className="se-nav-title">{t('nav.settings')}</p>
        <p className="se-nav-heading">{t('adminSettings.personal')}</p>
        {personal.map(id => <button key={id} type="button" className="se-nav-link" aria-current={section === id ? 'page' : undefined} onClick={() => go(id)}>{t('adminSettings.nav_' + id)}</button>)}
        <p className="se-nav-heading">{t('adminSettings.administration')}</p>
        {admin.map(id => <button key={id} type="button" className="se-nav-link" aria-current={section === id ? 'page' : undefined} onClick={() => go(id)}>{t('adminSettings.nav_' + id)}</button>)}
        <Link className="se-nav-out" to="/superadmin/workers">{t('adminSettings.teamRoles')}<ArrowUpRight size={12} aria-hidden /></Link>
      </nav>
      <div className="se-main">
        {section === 'profile' ? <ProfileSection /> : section === 'security' ? <SecuritySection /> : section === 'notifications' ? <NotificationsSection />
          : section === 'workspace' ? <WorkspaceSection /> : section === 'integrations' ? <IntegrationsSection /> : section === 'operations' ? <OperationsSection /> : <AuditSection />}
      </div>
    </div>
  </div>;
}

function Head({ id, action }: { id: Section; action?: ReactNode }) {
  return <>
    <p className="sa-crumb">{t('nav.settings')}<span aria-hidden> / </span>{t('adminSettings.nav_' + id)}</p>
    <header className="sa-page-head se-head"><div><h1>{t('adminSettings.nav_' + id)}</h1><p className="sa-page-sub">{t('adminSettings.sub_' + id)}</p></div>{action && <div className="sa-page-actions">{action}</div>}</header>
  </>;
}
function Card({ title, help, children, className = '' }: { title: string; help?: string; children: ReactNode; className?: string }) {
  return <section className={'sa-panel se-card ' + className}><h2>{title}</h2>{help && <p className="se-help">{help}</p>}{children}</section>;
}
function Problem({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <div role="alert" className="se-alert"><span>{cerigaTranslateLabel(message)}</span>{onRetry && <button type="button" className="sa-btn sa-btn-secondary" onClick={onRetry}>{t('adminSettings.retry')}</button>}</div>;
}
function SaveButton({ dirty, busy, onClick, disabled }: { dirty: boolean; busy: boolean; onClick: () => void; disabled?: boolean }) {
  return <button type="button" className="sa-btn sa-btn-primary" disabled={!dirty || busy || disabled} onClick={onClick}>{busy ? t('adminSettings.saving') : t('adminSettings.saveChanges')}</button>;
}

/* ---------- My profile ---------- */
export function ProfileSection() {
  // 0 profile, 1 name, 2 timezone, 3 error, 4 busy, 5 notice, 6 reload
  const [profile, setProfile] = useState<AdminProfile | null>(null);
  const [name, setName] = useState('');
  const [zone, setZone] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => { let live = true; setError(''); void loadAdminProfile().then(value => { if (!live) return; setProfile(value); setName(value.name); setZone(value.timezone || ''); }, cause => { if (live) setError(errorText(cause)); }); return () => { live = false; }; }, [reload]);
  const dirty = !!profile && (name.trim() !== profile.name || zone !== (profile.timezone || ''));
  async function save() {
    if (!dirty || busy) return;
    if (!name.trim()) { setError(t('adminSettings.nameRequired')); return; }
    setBusy(true); setError(''); setNotice('');
    try { const next = await saveAdminProfile(name.trim(), zone || null); setProfile(next); setName(next.name); setZone(next.timezone || ''); setNotice(t('adminSettings.saved')); }
    catch (cause) { setError(errorText(cause)); } finally { setBusy(false); }
  }
  return <>
    <Head id="profile" action={<SaveButton dirty={dirty} busy={busy} onClick={() => void save()} />} />
    {error && <Problem message={error} onRetry={profile ? undefined : () => setReload(v => v + 1)} />}
    {notice && <p role="status" className="se-notice">{notice}</p>}
    {!profile ? !error && <p role="status" className="se-muted">{t('adminSettings.loading')}</p> : <>
      <Card title={t('adminSettings.personalDetails')} help={t('adminSettings.personalDetailsHelp')}>
        <div className="se-grid">
          <label className="se-field"><span>{t('adminSettings.displayName')}</span><input className="sa-input" maxLength={120} value={name} disabled={busy} onChange={event => setName(event.target.value)} /></label>
          <label className="se-field"><span>{t('adminSettings.signInEmail')}</span><input className="sa-input" value={profile.email} readOnly aria-readonly="true" /><small>{t('adminSettings.emailFromSecurity')}</small></label>
        </div>
      </Card>
      <Card title={t('adminSettings.displayPreferences')} help={t('adminSettings.displayPreferencesHelp')}>
        <div className="se-grid">
          <div className="se-field se-language"><LanguageSelect preference /><small>{t('adminSettings.languageSavesNow')}</small></div>
          <label className="se-field"><span>{t('adminSettings.timezone')}</span><select className="sa-input sa-select" value={zone} disabled={busy} onChange={event => setZone(event.target.value)}>
            <option value="">{t('adminSettings.useWorkspaceDefault')}</option>
            {timezones().map(item => <option key={item} value={item}>{item.replace(/_/g, ' ')}</option>)}
          </select></label>
        </div>
        <div className="se-currency"><AccountCurrencySettings embedded /></div>
      </Card>
    </>}
  </>;
}

/* ---------- Security ---------- */
type Factor = { id: string; status: string; friendly_name?: string; factor_type?: string };
export function SecuritySection() {
  // 0 profile, 1 sessions, 2 factors, 3 error, 4 sessionsError, 5 dialog, 6 revoke, 7 notice, 8 busy, 9 reload
  const [profile, setProfile] = useState<AdminProfile | null>(null);
  const [sessions, setSessions] = useState<AdminSession[] | null>(null);
  const [factors, setFactors] = useState<Factor[] | null>(null);
  const [error, setError] = useState('');
  const [sessionsError, setSessionsError] = useState('');
  const [dialog, setDialog] = useState<'password' | 'email' | '2fa' | null>(null);
  const [revoke, setRevoke] = useState<AdminSession | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true; setError(''); setSessionsError('');
    void loadAdminProfile().then(value => { if (live) setProfile(value); }, cause => { if (live) setError(errorText(cause)); });
    void loadAdminSessions().then(value => { if (live) setSessions(value); }, cause => { if (live) { setSessions([]); setSessionsError(errorText(cause)); } });
    void getSupabase().auth.mfa.listFactors().then(({ data, error: cause }) => { if (!live) return; if (cause) { setFactors([]); return; } setFactors(((data?.totp ?? []) as Factor[])); }, () => { if (live) setFactors([]); });
    return () => { live = false; };
  }, [reload]);
  const verified = (factors ?? []).filter(factor => factor.status === 'verified');
  async function confirmRevoke() {
    if (!revoke || busy) return;
    setBusy(true); setSessionsError('');
    try { setSessions(await revokeAdminSession(revoke.id)); setNotice(t('adminSettings.sessionRevoked')); }
    catch (cause) { setSessionsError(errorText(cause)); } finally { setBusy(false); setRevoke(null); }
  }
  const done = (message: string) => { setDialog(null); setNotice(message); setReload(v => v + 1); };
  return <>
    <Head id="security" />
    {error && <Problem message={error} onRetry={() => setReload(v => v + 1)} />}
    {notice && <p role="status" className="se-notice">{notice}</p>}
    <Card title={t('adminSettings.signInSecurity')} help={t('adminSettings.signInSecurityHelp')}>
      <dl className="se-rows">
        <div><dt>{t('adminSettings.password')}</dt><dd>{profile?.password_changed_at ? t('adminSettings.lastChanged', { date: date(profile.password_changed_at) }) : t('adminSettings.noPasswordChange')}</dd><button type="button" className="sa-btn sa-btn-secondary" disabled={!profile} onClick={() => setDialog('password')}>{t('adminSettings.changePassword')}</button></div>
        <div><dt>{t('adminSettings.twoFactor')}</dt><dd>{factors === null ? t('adminSettings.checking') : verified.length ? t('adminSettings.twoFactorOn') : t('adminSettings.twoFactorOff')}</dd><button type="button" className="sa-btn sa-btn-secondary" disabled={factors === null} onClick={() => setDialog('2fa')}>{t('adminSettings.manage2fa')}</button></div>
        <div><dt>{t('adminSettings.signInEmail')}</dt><dd>{profile ? `${profile.email} · ${profile.email_confirmed ? t('adminSettings.verified') : t('adminSettings.notVerified')}` : ''}</dd><button type="button" className="sa-btn sa-btn-secondary" disabled={!profile} onClick={() => setDialog('email')}>{t('adminSettings.changeEmail')}</button></div>
      </dl>
    </Card>
    <Card title={t('adminSettings.activeSessions')} help={t('adminSettings.activeSessionsHelp')}>
      {sessionsError && <Problem message={sessionsError} />}
      {sessions === null ? <p role="status" className="se-muted">{t('adminSettings.loading')}</p> : !sessions.length ? (!sessionsError && <p className="se-muted">{t('adminSettings.noSessions')}</p>) :
        <dl className="se-rows">{sessions.map(session => <div key={session.id}>
          <dt>{deviceLabel(session.user_agent) || t('adminSettings.unknownDevice')}</dt>
          <dd>{session.current ? t('adminSettings.currentSession') : t('adminSettings.lastActive', { date: date(session.last_active_at) })}{session.ip && <small> · {session.ip}</small>}</dd>
          {!session.current && <button type="button" className="sa-btn sa-btn-secondary" disabled={busy} onClick={() => setRevoke(session)}>{t('adminSettings.revokeSession')}</button>}
        </div>)}</dl>}
    </Card>
    {dialog === 'password' && <PasswordDialog onClose={() => setDialog(null)} onDone={() => done(t('adminSettings.passwordChanged'))} />}
    {dialog === 'email' && profile && <EmailDialog current={profile.email} onClose={() => setDialog(null)} onDone={() => done(t('adminSettings.emailChangeSent'))} />}
    {dialog === '2fa' && <TwoFactorDialog factors={verified} onClose={() => setDialog(null)} onDone={message => done(message)} />}
    <ConfirmDialog open={!!revoke} onOpenChange={open => { if (!open && !busy) setRevoke(null); }} title={t('adminSettings.revokeTitle')} description={t('adminSettings.revokeHelp', { device: deviceLabel(revoke?.user_agent) || t('adminSettings.unknownDevice') })} confirmLabel={t('adminSettings.revokeSession')} tone="danger" onConfirm={() => void confirmRevoke()} />
  </>;
}

function Modal({ title, help, busy, error, onClose, onSubmit, submitLabel, disabled, children }: { title: string; help: string; busy: boolean; error: string; onClose: () => void; onSubmit?: () => void; submitLabel?: string; disabled?: boolean; children?: ReactNode }) {
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className="sa-portal se-dialog">
      <form onSubmit={(event: FormEvent) => { event.preventDefault(); onSubmit?.(); }}>
        <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{help}</DialogDescription></DialogHeader>
        <div className="se-dialog-body">{children}{error && <p role="alert" className="se-alert">{cerigaTranslateLabel(error)}</p>}</div>
        <DialogFooter><button type="button" className="sa-btn sa-btn-secondary" disabled={busy} onClick={onClose}>{t('adminSettings.cancel')}</button>
          {onSubmit && <button type="submit" className="sa-btn sa-btn-primary" disabled={busy || disabled}>{busy ? t('adminSettings.saving') : submitLabel}</button>}</DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
export function PasswordDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [current, setCurrent] = useState(''), [password, setPassword] = useState(''), [confirm, setConfirm] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const problem = password && passwordProblem(password) ? passwordProblem(password) : confirm && confirm !== password ? t('adminSettings.passwordMismatch') : '';
  async function submit() {
    if (busy || problem || !current || !password || !confirm) return;
    setBusy(true); setError('');
    try { const { error: cause } = await getSupabase().auth.updateUser({ password, current_password: current }); if (cause) throw cause; await recordSecurityEvent('change_password').catch(() => undefined); onDone(); }
    catch (cause) { setError(errorText(cause)); setBusy(false); }
  }
  return <Modal title={t('adminSettings.changePassword')} help={t('adminSettings.passwordHelp')} busy={busy} error={error || problem} onClose={onClose} onSubmit={() => void submit()} submitLabel={t('adminSettings.updatePassword')} disabled={!current || !password || !confirm || !!problem}>
    <label className="se-field"><span>{t('adminSettings.currentPassword')}</span><PasswordInput className="sa-input" autoComplete="current-password" value={current} disabled={busy} onChange={event => setCurrent(event.target.value)} /></label>
    <label className="se-field"><span>{t('adminSettings.newPassword')}</span><PasswordInput className="sa-input" autoComplete="new-password" value={password} disabled={busy} onChange={event => setPassword(event.target.value)} /></label>
    <label className="se-field"><span>{t('adminSettings.confirmPassword')}</span><PasswordInput className="sa-input" autoComplete="new-password" value={confirm} disabled={busy} onChange={event => setConfirm(event.target.value)} /></label>
  </Modal>;
}
export function EmailDialog({ current, onClose, onDone }: { current: string; onClose: () => void; onDone: () => void }) {
  const [email, setEmail] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const valid = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()) && email.trim().toLowerCase() !== current.toLowerCase();
  async function submit() {
    if (busy || !valid) return;
    setBusy(true); setError('');
    try { const { error: cause } = await getSupabase().auth.updateUser({ email: email.trim() }); if (cause) throw cause; await recordSecurityEvent('change_email').catch(() => undefined); onDone(); }
    catch (cause) { setError(errorText(cause)); setBusy(false); }
  }
  return <Modal title={t('adminSettings.changeEmail')} help={t('adminSettings.emailHelp', { email: current })} busy={busy} error={error} onClose={onClose} onSubmit={() => void submit()} submitLabel={t('adminSettings.sendConfirmation')} disabled={!valid}>
    <label className="se-field"><span>{t('adminSettings.newEmail')}</span><input className="sa-input" type="email" autoComplete="email" value={email} disabled={busy} onChange={event => setEmail(event.target.value)} /></label>
  </Modal>;
}
export function TwoFactorDialog({ factors, onClose, onDone }: { factors: Factor[]; onClose: () => void; onDone: (message: string) => void }) {
  const [enroll, setEnroll] = useState<{ id: string; qr: string; secret: string } | null>(null), [code, setCode] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const mfa = () => getSupabase().auth.mfa;
  async function start() {
    setBusy(true); setError('');
    try { const { data, error: cause } = await mfa().enroll({ factorType: 'totp', friendlyName: 'Ceriga ' + new Date().toISOString().slice(0, 10) }); if (cause) throw cause; setEnroll({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret }); }
    catch (cause) { setError(errorText(cause)); } finally { setBusy(false); }
  }
  async function verify() {
    if (!enroll || !/^\d{6}$/.test(code.trim())) return;
    setBusy(true); setError('');
    try { const { error: cause } = await mfa().challengeAndVerify({ factorId: enroll.id, code: code.trim() }); if (cause) throw cause; await recordSecurityEvent('enable_2fa').catch(() => undefined); onDone(t('adminSettings.twoFactorEnabled')); }
    catch (cause) { setError(errorText(cause)); setBusy(false); }
  }
  async function remove(id: string) {
    setBusy(true); setError('');
    try { const { error: cause } = await mfa().unenroll({ factorId: id }); if (cause) throw cause; await recordSecurityEvent('disable_2fa').catch(() => undefined); onDone(t('adminSettings.twoFactorRemoved')); }
    catch (cause) { setError(errorText(cause)); setBusy(false); }
  }
  async function cancel() { if (enroll) await mfa().unenroll({ factorId: enroll.id }).catch(() => undefined); onClose(); }
  if (factors.length) return <Modal title={t('adminSettings.manage2fa')} help={t('adminSettings.twoFactorOnHelp')} busy={busy} error={error} onClose={onClose}>
    <ul className="se-factors">{factors.map(factor => <li key={factor.id}><span>{factor.friendly_name || t('adminSettings.authenticatorApp')}</span><button type="button" className="sa-btn sa-btn-secondary" disabled={busy} onClick={() => void remove(factor.id)}>{t('adminSettings.remove2fa')}</button></li>)}</ul>
  </Modal>;
  return <Modal title={t('adminSettings.manage2fa')} help={t(enroll ? 'adminSettings.scanHelp' : 'adminSettings.twoFactorOffHelp')} busy={busy} error={error} onClose={() => void cancel()}
    onSubmit={enroll ? () => void verify() : () => void start()} submitLabel={enroll ? t('adminSettings.verifyCode') : t('adminSettings.setUp2fa')} disabled={!!enroll && !/^\d{6}$/.test(code.trim())}>
    {enroll && <><img className="se-qr" src={enroll.qr} alt={t('adminSettings.qrAlt')} /><p className="se-muted">{t('adminSettings.secretLabel')} <code>{enroll.secret}</code></p>
      <label className="se-field"><span>{t('adminSettings.sixDigitCode')}</span><input className="sa-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} disabled={busy} onChange={event => setCode(event.target.value.replace(/\D/g, ''))} /></label></>}
  </Modal>;
}

/* ---------- Notifications (reuses the notification centre's per-person preferences) ---------- */
export function NotificationsSection() {
  // 0 preferences, 1 saved, 2 emailAvailable, 3 error, 4 busy, 5 notice, 6 reload
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [saved, setSaved] = useState('');
  const [emailAvailable, setEmailAvailable] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => { let live = true; setError(''); void loadAdminNotifications(1, 'newest').then(value => { if (!live) return; setPrefs(value.preferences); setSaved(JSON.stringify(value.preferences)); setEmailAvailable(value.emailAvailable); }, cause => { if (live) setError(errorText(cause)); }); return () => { live = false; }; }, [reload]);
  const dirty = !!prefs && JSON.stringify(prefs) !== saved;
  async function save() {
    if (!prefs || !dirty || busy) return;
    setBusy(true); setError(''); setNotice('');
    try { const next = await saveAdminNotificationPreferences(prefs); setPrefs(next); setSaved(JSON.stringify(next)); setNotice(t('adminSettings.saved')); }
    catch (cause) { setError(errorText(cause)); } finally { setBusy(false); }
  }
  const set = (key: keyof NotificationPreferences, channel: 'inApp' | 'email', on: boolean) => setPrefs(previous => previous && { ...previous, [key]: { ...previous[key], [channel]: on } });
  return <>
    <Head id="notifications" action={<SaveButton dirty={dirty} busy={busy} onClick={() => void save()} />} />
    {error && <Problem message={error} onRetry={prefs ? undefined : () => setReload(v => v + 1)} />}
    {notice && <p role="status" className="se-notice">{notice}</p>}
    {!prefs ? !error && <p role="status" className="se-muted">{t('adminSettings.loading')}</p> :
      <Card title={t('adminSettings.deliveryChannels')} help={t('adminSettings.deliveryChannelsHelp')}>
        <table className="se-table se-channels"><thead><tr><th scope="col">{t('adminSettings.category')}</th><th scope="col">{t('adminSettings.inApp')}</th><th scope="col">{t('adminSettings.email')}</th></tr></thead>
          <tbody>{notificationCategories.map(key => <tr key={key}><th scope="row">{t('adminSettings.category_' + key)}</th>
            <td><Switch aria-label={t('adminSettings.inAppFor', { category: t('adminSettings.category_' + key) })} checked={prefs[key].inApp} disabled={busy} onCheckedChange={on => set(key, 'inApp', on)} /></td>
            <td><Switch aria-label={t('adminSettings.emailFor', { category: t('adminSettings.category_' + key) })} checked={prefs[key].email} disabled={busy || !emailAvailable} onCheckedChange={on => set(key, 'email', on)} /></td></tr>)}</tbody></table>
        <p className="se-help se-foot">{emailAvailable ? t('adminSettings.taskTiming') : t('adminSettings.emailNotAvailable')}</p>
      </Card>}
  </>;
}

/* ---------- Workspace ---------- */
const LANGUAGES: [string, string][] = [['en', 'English'], ['zh-CN', '简体中文'], ['tr', 'Türkçe'], ['pt', 'Português'], ['es', 'Español'], ['fr', 'Français']];
const CURRENCIES = ['EUR', 'GBP', 'USD'];
const ALIBABA_DEVELOPER_HOST = 'developer.alibaba.com'; // Domain name, not interface text.
export function WorkspaceSection() {
  // 0 settings, 1 draft, 2 error, 3 busy, 4 notice, 5 reload
  const [settings, setSettings] = useState<WorkspaceSettings | null>(null);
  const [draft, setDraft] = useState<WorkspaceSettings | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => { let live = true; setError(''); void loadWorkspaceSettings().then(value => { if (live) { setSettings(value); setDraft(value); } }, cause => { if (live) setError(errorText(cause)); }); return () => { live = false; }; }, [reload]);
  const keys = ['name', 'contactEmail', 'timezone', 'language', 'currency'] as const;
  const dirty = !!settings && !!draft && keys.some(key => draft[key] !== settings[key]);
  const patch = (key: (typeof keys)[number], value: string) => setDraft(previous => previous && { ...previous, [key]: value });
  async function save() {
    if (!draft || !dirty || busy) return;
    setBusy(true); setError(''); setNotice('');
    try { const next = await saveWorkspaceSettings(draft); setSettings(next); setDraft(next); setNotice(t('adminSettings.saved')); }
    catch (cause) { setError(errorText(cause)); } finally { setBusy(false); }
  }
  return <>
    <Head id="workspace" action={<SaveButton dirty={dirty} busy={busy} onClick={() => void save()} />} />
    {error && <Problem message={error} onRetry={settings ? undefined : () => setReload(v => v + 1)} />}
    {notice && <p role="status" className="se-notice">{notice}</p>}
    {!draft ? !error && <p role="status" className="se-muted">{t('adminSettings.loading')}</p> : <>
      <Card title={t('adminSettings.workspaceDetails')} help={t('adminSettings.workspaceDetailsHelp')}>
        <div className="se-grid">
          <label className="se-field"><span>{t('adminSettings.workspaceName')}</span><input className="sa-input" maxLength={80} value={draft.name} disabled={busy} onChange={event => patch('name', event.target.value)} /></label>
          <label className="se-field"><span>{t('adminSettings.contactEmail')}</span><input className="sa-input" type="email" value={draft.contactEmail} disabled={busy} onChange={event => patch('contactEmail', event.target.value)} /></label>
        </div>
      </Card>
      <Card title={t('adminSettings.regionalDefaults')} help={t('adminSettings.regionalDefaultsHelp')}>
        <div className="se-grid se-grid-3">
          <label className="se-field"><span>{t('adminSettings.timezone')}</span><select className="sa-input sa-select" value={draft.timezone} disabled={busy} onChange={event => patch('timezone', event.target.value)}>{timezones().map(item => <option key={item} value={item}>{item.replace(/_/g, ' ')}</option>)}</select></label>
          <label className="se-field"><span>{t('adminSettings.language')}</span><select className="sa-input sa-select" value={draft.language} disabled={busy} onChange={event => patch('language', event.target.value)}>{LANGUAGES.map(([code, label]) => <option key={code} value={code} lang={code}>{label}</option>)}</select></label>
          <label className="se-field"><span>{t('adminSettings.reportingCurrency')}</span><select className="sa-input sa-select" value={draft.currency} disabled={busy} onChange={event => patch('currency', event.target.value)}>{CURRENCIES.map(code => <option key={code} value={code}>{code}</option>)}</select></label>
        </div>
        <p className="se-help se-foot">{t('adminSettings.currencyNote')}</p>
      </Card>
    </>}
  </>;
}

/* ---------- Integrations ---------- */
export function IntegrationsSection() {
  // 0 overview, 1 error, 2 alibaba, 3 open, 4 checking
  const [overview, setOverview] = useState<IntegrationsOverview | null>(null);
  const [error, setError] = useState('');
  const [alibaba, setAlibaba] = useState<AlibabaConnectionStatus | null>(null);
  const [open, setOpen] = useState('');
  const [checking, setChecking] = useState(false);
  const generation = useRef(0);
  const check = async () => {
    const g = ++generation.current; setChecking(true); setError('');
    const [summary, provider] = await Promise.allSettled([loadIntegrations(), getAlibabaConnectionStatus()]);
    if (g !== generation.current) return;
    if (summary.status === 'fulfilled') setOverview(summary.value); else setError(errorText(summary.reason));
    setAlibaba(provider.status === 'fulfilled' ? provider.value : { configured: false, reason: 'error', message: errorText(provider.reason) } as AlibabaConnectionStatus);
    setChecking(false);
  };
  useEffect(() => { void check(); return () => { generation.current++; }; }, []);
  const alibabaFailed = !!alibaba && alibaba.configured === false && alibaba.reason === 'error';
  const rows: { id: string; connected: boolean | null; failed?: boolean; detail: ReactNode }[] = [
    { id: 'email', connected: overview ? overview.email : null, detail: <><p>{t(overview?.email ? 'adminSettings.emailConnectedDetail' : 'adminSettings.emailMissingDetail')}</p>{overview && <p className="se-muted">{t(overview.taskReminders ? 'adminSettings.remindersScheduled' : 'adminSettings.remindersNotScheduled')}</p>}</> },
    { id: 'alibaba', connected: alibaba ? alibaba.configured : null, failed: alibabaFailed, detail: <>
      <p>{alibaba?.configured ? t('adminSettings.alibabaConnected', { account: alibaba.accountId || '' }) : alibabaFailed ? t('adminSettings.alibabaError') : t('adminSettings.alibabaMissing')}</p>
      {alibaba && alibaba.configured === false && alibaba.message && <p className="se-muted">{alibaba.message}</p>}
      <ol className="se-steps"><li>{t('adminSettings.alibabaStep1')} <a href="https://developer.alibaba.com" target="_blank" rel="noopener noreferrer">{ALIBABA_DEVELOPER_HOST}</a></li><li>{t('adminSettings.alibabaStep2')}</li><li>{t('adminSettings.alibabaStep3')}</li></ol>
      <Link className="sa-btn sa-btn-secondary" to="/superadmin/messages">{t('adminSettings.openMessages')}</Link></> },
    { id: 'payments', connected: overview ? overview.payments : null, detail: <p>{t('adminSettings.paymentsDetail')}</p> },
    { id: 'shipping', connected: overview ? overview.shipping : null, detail: <p>{t('adminSettings.shippingDetail')}</p> },
  ];
  return <>
    <Head id="integrations" action={<button type="button" className="sa-btn sa-btn-secondary" disabled={checking} onClick={() => void check()}>{checking ? t('adminSettings.checking') : t('adminSettings.checkAgain')}</button>} />
    {error && <Problem message={error} onRetry={() => void check()} />}
    <Card title={t('adminSettings.connectedServices')} help={t('adminSettings.connectedServicesHelp')}>
      <ul className="se-services">{rows.map(row => <li key={row.id}>
        <div className="se-service-row">
          <div><strong>{t('adminSettings.service_' + row.id)}</strong><small>{t('adminSettings.serviceHelp_' + row.id)}</small></div>
          <span className={'se-state' + (row.failed ? ' se-state-error' : '')} role={row.failed ? 'alert' : undefined}>{row.connected === null ? t('adminSettings.checking') : row.failed ? t('adminSettings.connectionError') : row.connected ? t('adminSettings.connected') : t('adminSettings.notConnected')}</span>
          <button type="button" className="sa-btn sa-btn-secondary" aria-expanded={open === row.id} onClick={() => setOpen(open === row.id ? '' : row.id)}>{open === row.id ? t('adminSettings.close') : row.connected ? t('adminSettings.manage') : t('adminSettings.details')}</button>
        </div>
        {open === row.id && <div className="se-service-detail">{row.detail}</div>}
      </li>)}</ul>
    </Card>
    <p className="se-help">{t('adminSettings.integrationsFoot')}</p>
  </>;
}

/* ---------- Operations (existing tools) ---------- */
export function OperationsSection() {
  const [reviewOpen, setReviewOpen] = useState(false);
  return <>
    <Head id="operations" />
    <AiBudgetPanel /><div className="se-ops"><WorkflowHealth /><MatchingSettings /></div>
    <details className="sa-panel se-card se-history" onToggle={event => setReviewOpen(event.currentTarget.open)}><summary>{t('adminSettings.currencyHistory')}</summary><p className="se-help">{t('adminSettings.currencyHistoryHelp')}</p>{reviewOpen && <CurrencyReviewQueue />}</details>
  </>;
}

/* ---------- Audit log ---------- */
export function AuditSection() {
  // 0 search, 1 type, 2 days, 3 page, 4 data, 5 error, 6 loading, 7 reload
  const [search, setSearch] = useState('');
  const [type, setType] = useState('all');
  const [days, setDays] = useState(30);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AuditPage | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true; setLoading(true); setError('');
    const timer = setTimeout(() => { void loadAuditLog(search.trim(), type, days, page).then(value => { if (live) setData(value); }, cause => { if (live) setError(errorText(cause)); }).finally(() => { if (live) setLoading(false); }); }, 200);
    return () => { live = false; clearTimeout(timer); };
  }, [search, type, days, page, reload]);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  return <>
    <Head id="audit" />
    <section className="sa-panel se-card se-audit">
      <div className="se-filters">
        <input className="sa-input" type="search" maxLength={120} aria-label={t('adminSettings.searchAudit')} placeholder={t('adminSettings.searchAudit')} value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} />
        <select className="sa-input sa-select" aria-label={t('adminSettings.eventType')} value={type} onChange={event => { setType(event.target.value); setPage(1); }}>
          {['all', 'settings', 'security', 'team'].map(id => <option key={id} value={id}>{t('adminSettings.type_' + id)}</option>)}</select>
        <select className="sa-input sa-select" aria-label={t('adminSettings.period')} value={days} onChange={event => { setDays(Number(event.target.value)); setPage(1); }}>
          {[7, 30, 90, 365].map(value => <option key={value} value={value}>{t('adminSettings.lastDays', { count: value })}</option>)}</select>
      </div>
      {error ? <Problem message={error} onRetry={() => setReload(v => v + 1)} /> : !data ? <p role="status" className="se-muted">{t('adminSettings.loading')}</p> : !data.rows.length ?
        <div className="se-empty"><p>{search || type !== 'all' ? t('adminSettings.noAuditMatches') : t('adminSettings.noAudit')}</p></div> :
        <div className="se-table-wrap"><table className="se-table" aria-busy={loading}><thead><tr><th scope="col">{t('adminSettings.event')}</th><th scope="col">{t('adminSettings.actor')}</th><th scope="col">{t('adminSettings.record')}</th><th scope="col">{t('adminSettings.date')}</th></tr></thead>
          <tbody>{data.rows.map(row => <tr key={row.id}><th scope="row">{eventLabel(row.action)}</th><td>{row.actor_name}</td><td>{row.record === 'Workspace' || row.record === 'My profile' || row.record === 'My account' ? t('adminSettings.record_' + row.record.replace(/\s/g, '')) : row.record}</td><td><time dateTime={row.created_at}>{dateTime(row.created_at)}</time></td></tr>)}</tbody></table></div>}
      <footer className="se-audit-foot"><span>{data ? t('adminSettings.auditCount', { count: data.total }) : ''}</span>
        <button type="button" className="sa-btn sa-btn-secondary" disabled={page <= 1 || loading} onClick={() => setPage(v => v - 1)}>{t('adminSettings.previous')}</button>
        <button type="button" className="sa-btn sa-btn-secondary" disabled={page >= pages || loading} onClick={() => setPage(v => v + 1)}>{t('adminSettings.next')}</button></footer>
    </section>
  </>;
}
