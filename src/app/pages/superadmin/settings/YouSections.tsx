import { useEffect, useRef, useState } from 'react';
import { LanguageSelect } from '../../../i18n/LanguageProvider';
import { AccountCurrencySettings } from '../../../components/Money';
import { translateInterface } from '../../../i18n/i18n';
import { getSupabase } from '../../../lib/supabaseClient';
import { deviceLabel, loadAdminSessions, recordSecurityEvent, revokeAdminSession, type AdminSession } from '../../../lib/adminSettings';
import { loadAdminNotifications, notificationCategories, saveAdminNotificationPreferences, type NotificationPreferences } from '../../../lib/adminNotifications';
import {
  cancelApproval, decideApproval, loadApprovals, loadMyProfile, loadSetting, profilePhotoUrl, saveSetting, updateMyProfile, uploadProfilePhoto,
  type Approval, type MyProfile, type ProfilePatch, type SensitiveApprovals,
} from '../../../lib/adminSettingsV2';
import { adminDeleteAccount } from '../../../lib/superadminDb';
import { EmailDialog, PasswordDialog, TwoFactorDialog, type Factor } from './dialogs';
import { AutoField, Card, Head, Loading, Pill, Problem, Row, Segmented, Toggle, dateLabel, errorText, saveOrThrow, ss, useSave } from './parts';

const FALLBACK_ZONES = ['Europe/Dublin', 'Europe/London', 'Europe/Lisbon', 'Europe/Madrid', 'Europe/Paris', 'Europe/Istanbul', 'Asia/Shanghai', 'Asia/Hong_Kong', 'America/New_York', 'America/Los_Angeles', 'UTC'];
export function timezones(): string[] {
  try { const zones = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.('timeZone'); if (zones?.length) return zones.includes('UTC') ? zones : [...zones, 'UTC']; } catch { /* older browsers */ }
  return FALLBACK_ZONES;
}
const initials = (name: string, email: string) => (name.trim() || email).split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map(part => part[0]!.toUpperCase()).join('');

/* ---------- 01 Profile ---------- */
export function ProfileSection() {
  const save = useSave();
  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [error, setError] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let live = true; setError('');
    loadMyProfile().then(value => { if (live) setProfile(value); }, cause => { if (live) setError(errorText(cause)); });
    return () => { live = false; };
  }, [reload]);
  useEffect(() => { let live = true; void profilePhotoUrl(profile?.avatar_path ?? null).then(url => { if (live) setPhoto(url); }); return () => { live = false; }; }, [profile?.avatar_path]);
  const patch = (value: ProfilePatch) => saveOrThrow(save, () => updateMyProfile(value)).then(next => { setProfile(next); return next; });
  async function choosePhoto(file: File | undefined) {
    if (!file) return;
    setPhotoBusy(true);
    await save(async () => {
      const { data } = await getSupabase().auth.getUser();
      if (!data.user) throw new Error(ss('signInAgain'));
      const path = await uploadProfilePhoto(data.user.id, file);
      setProfile(await updateMyProfile({ avatar_path: path }));
    });
    setPhotoBusy(false);
    if (fileInput.current) fileInput.current.value = '';
  }
  return <>
    <Head title={ss('nav_profile')} sub={ss('sub_profile')} />
    {error && <Problem message={error} onRetry={() => setReload(v => v + 1)} />}
    {!profile ? !error && <Loading /> : <>
      <Card title={ss('personalDetails')}>
        <div className="ss-avatar-row">
          {photo ? <img className="ss-avatar" src={photo} alt="" /> : <span className="ss-avatar" aria-hidden>{initials(profile.name, profile.email)}</span>}
          <button type="button" className="ss-btn" disabled={photoBusy} onClick={() => fileInput.current?.click()}>{photoBusy ? ss('uploading') : ss('changePhoto')}</button>
          {profile.avatar_path && <button type="button" className="ss-link" disabled={photoBusy} onClick={() => void patch({ avatar_path: null }).catch(() => undefined)}>{ss('removePhoto')}</button>}
          <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label={ss('changePhoto')} onChange={event => void choosePhoto(event.target.files?.[0])} />
        </div>
        <div className="ss-grid">
          <AutoField label={ss('fullName')} value={profile.name} onSave={value => patch({ name: value })} />
          <AutoField label={ss('role')} value={profile.role ? ss('roleNamed', { role: profile.role }) : ss('roleSuperadmin')} readOnly />
          <AutoField label={ss('email')} value={profile.email} readOnly note={profile.email_confirmed ? ss('verified') : ss('notVerified')} />
          <AutoField label={ss('phone')} value={profile.phone} type="tel" inputMode="tel" maxLength={40} placeholder="+44 7700 900000" onSave={value => patch({ phone: value })} />
        </div>
      </Card>
      <Card title={ss('signature')} help={ss('notInUse')}>
        <AutoField label={ss('signature')} value={profile.signature} maxLength={300} onSave={value => patch({ signature: value })} />
      </Card>
      <Card title={ss('display')}>
        <Row label={ss('language')} help={ss('languageHelp')}><LanguageSelect /></Row>
        <Row label={ss('startPage')} help={ss('notInUse')}><Segmented label={ss('startPage')} value={profile.prefs.startPage} options={[['dashboard', ss('start_dashboard')], ['orders', ss('start_orders')], ['tasks', ss('start_tasks')]]} onChange={value => void patch({ prefs: { startPage: value } }).catch(() => undefined)} /></Row>
        <Row label={ss('density')} help={ss('notInUse')}><Segmented label={ss('density')} value={profile.prefs.density} options={[['comfortable', ss('density_comfortable')], ['compact', ss('density_compact')]]} onChange={value => void patch({ prefs: { density: value } }).catch(() => undefined)} /></Row>
        <Row label={ss('dateFormat')} help={ss('notInUse')}><Segmented label={ss('dateFormat')} value={profile.prefs.dateFormat} options={[['long', '18 Dec 2026'], ['dmy', '18/12/2026'], ['iso', '2026-12-18']]} onChange={value => void patch({ prefs: { dateFormat: value } }).catch(() => undefined)} /></Row>
        <Row label={ss('timezone')}>
          <select className="ss-select" aria-label={ss('timezone')} value={profile.timezone ?? ''} onChange={event => void patch({ timezone: event.target.value || null }).catch(() => undefined)}>
            <option value="">{ss('workspaceTimezone')}</option>
            {timezones().map(zone => <option key={zone} value={zone}>{zone.replace(/_/g, ' ')}</option>)}
          </select>
        </Row>
        <div className="ss-row ss-row-block"><AccountCurrencySettings /></div>
      </Card>
    </>}
  </>;
}

/* ---------- 02 Sign-in & security ---------- */
type Identity = { identity_id: string; provider: string; created_at?: string };
export function SecuritySection() {
  const save = useSave();
  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [error, setError] = useState('');
  const [sessions, setSessions] = useState<AdminSession[] | null>(null);
  const [sessionsError, setSessionsError] = useState('');
  const [factors, setFactors] = useState<Factor[] | null>(null);
  const [identities, setIdentities] = useState<Identity[] | null>(null);
  const [dialog, setDialog] = useState<'password' | 'email' | '2fa' | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true; setError(''); setSessionsError('');
    loadMyProfile().then(value => { if (live) setProfile(value); }, cause => { if (live) setError(errorText(cause)); });
    loadAdminSessions().then(value => { if (live) setSessions(value); }, cause => { if (live) { setSessions([]); setSessionsError(errorText(cause)); } });
    const auth = getSupabase().auth;
    void auth.mfa.listFactors().then(({ data, error: cause }) => { if (live) setFactors(cause ? [] : ((data?.totp ?? []) as Factor[])); }, () => { if (live) setFactors([]); });
    void auth.getUserIdentities().then(({ data, error: cause }) => { if (live) setIdentities(cause ? [] : ((data?.identities ?? []) as Identity[])); }, () => { if (live) setIdentities([]); });
    return () => { live = false; };
  }, [reload]);
  const verified = (factors ?? []).filter(factor => factor.status === 'verified');
  const google = identities?.find(identity => identity.provider === 'google');
  const done = (message: string) => { setDialog(null); setNotice(message); setReload(v => v + 1); };
  async function act(id: string, work: () => Promise<void>, message: string) {
    setBusy(id); setNotice('');
    const ok = await save(async () => { await work(); return true; });
    setBusy('');
    if (ok) done(message);
  }
  const googleRow = () => {
    if (identities === null) return <span className="ss-muted">{ss('checking')}</span>;
    if (google) return <><Pill tone="good">{ss('on')}</Pill><button type="button" className="ss-btn" disabled={!!busy || (identities.length < 2)} title={identities.length < 2 ? ss('googleOnlyMethod') : undefined}
      onClick={() => void act('google', async () => { const { error: cause } = await getSupabase().auth.unlinkIdentity(google as never); if (cause) throw cause; await recordSecurityEvent('unlink_google').catch(() => undefined); }, ss('googleDisconnected'))}>{ss('disconnect')}</button></>;
    return <><Pill>{ss('notConnected')}</Pill><button type="button" className="ss-btn" disabled={!!busy}
      onClick={() => void act('google', async () => { const { error: cause } = await getSupabase().auth.linkIdentity({ provider: 'google', options: { redirectTo: window.location.href } }); if (cause) throw cause; }, ss('googleRedirect'))}>{ss('connect')}</button></>;
  };
  return <>
    <Head title={ss('nav_security')} sub={ss('sub_security')} />
    {error && <Problem message={error} onRetry={() => setReload(v => v + 1)} />}
    {notice && <p role="status" className="ss-notice">{notice}</p>}
    <Card title={ss('signIn')}>
      <Row label={ss('email')} help={profile ? profile.email : ''}><button type="button" className="ss-btn" disabled={!profile} onClick={() => setDialog('email')}>{ss('change')}</button></Row>
      <Row label={ss('password')} help={profile?.password_changed_at ? ss('lastChanged', { date: dateLabel(profile.password_changed_at) }) : ss('noPasswordChange')}><button type="button" className="ss-btn" disabled={!profile} onClick={() => setDialog('password')}>{ss('change')}</button></Row>
      <Row label={ss('google')} help={google ? ss('connected') : ss('googleHelp')}>{googleRow()}</Row>
    </Card>
    <Card title={ss('twoStep')} help={ss('twoStepHelp')} badge={factors === null ? null : verified.length ? <Pill tone="good">{ss('on')}</Pill> : <Pill tone="warn">{ss('off')}</Pill>}>
      <Row label={ss('authenticator')} help={factors === null ? ss('checking') : verified.length ? ss('authenticatorAdded', { date: dateLabel(verified[0].created_at) || '—' }) : ss('authenticatorMissing')}>
        <button type="button" className="ss-btn" disabled={factors === null} onClick={() => setDialog('2fa')}>{verified.length ? ss('manage') : ss('setUp')}</button>
      </Row>
      <Row label={ss('backupCodes')} help={ss('backupCodesHelp')}><Pill>{ss('notAvailable')}</Pill></Row>
    </Card>
    <Card title={ss('whereSignedIn')} action={<button type="button" className="ss-btn" disabled={!!busy || !sessions?.some(s => !s.current)}
      onClick={() => void act('others', async () => { const { error: cause } = await getSupabase().auth.signOut({ scope: 'others' }); if (cause) throw cause; await recordSecurityEvent('sign_out_others').catch(() => undefined); }, ss('signedOutOthers'))}>{ss('signOutOthers')}</button>}>
      {sessionsError && <Problem message={sessionsError} />}
      {sessions === null ? <Loading /> : !sessions.length ? !sessionsError && <p className="ss-muted">{ss('noSessions')}</p>
        : sessions.map(session => <Row key={session.id} label={session.current ? ss('thisBrowser') : deviceLabel(session.user_agent) || ss('unknownDevice')}
          help={session.current ? ss('activeNow') : ss('lastUsed', { date: dateLabel(session.last_active_at) })}>
          {session.current ? <Pill>{ss('current')}</Pill> : <button type="button" className="ss-btn" disabled={!!busy}
            onClick={() => void act('s' + session.id, async () => { setSessions(await revokeAdminSession(session.id)); }, ss('sessionEnded'))}>{ss('signOut')}</button>}
        </Row>)}
    </Card>
    <SensitiveActions />
    {dialog === 'password' && <PasswordDialog onClose={() => setDialog(null)} onDone={() => done(translateInterface('adminSettings.passwordChanged'))} />}
    {dialog === 'email' && profile && <EmailDialog current={profile.email} onClose={() => setDialog(null)} onDone={() => done(translateInterface('adminSettings.emailChangeSent'))} />}
    {dialog === '2fa' && <TwoFactorDialog factors={verified} onClose={() => setDialog(null)} onDone={message => done(message)} />}
  </>;
}

/* Two-person approval: settings plus the requests waiting for a second superadmin. */
export function SensitiveActions() {
  const save = useSave();
  const [rules, setRules] = useState<SensitiveApprovals | null>(null);
  const [approvals, setApprovals] = useState<Approval[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true; setError('');
    Promise.all([loadSetting('sensitive_approvals'), loadApprovals()]).then(([value, list]) => { if (live) { setRules(value); setApprovals(list); } }, cause => { if (live) setError(errorText(cause)); });
    return () => { live = false; };
  }, [reload]);
  const update = (value: Partial<SensitiveApprovals>) => saveOrThrow(save, () => saveSetting('sensitive_approvals', value)).then(next => { setRules(next); return next; });
  async function run(id: string, work: () => Promise<Approval[] | void>) {
    setBusy(id);
    await save(async () => { const next = await work(); if (next) setApprovals(next); else setApprovals(await loadApprovals()); });
    setBusy('');
  }
  const describe = (item: Approval) => item.action === 'adjust_credits'
    ? ss('approvalCredits', { amount: (item.payload.delta ?? 0) > 0 ? '+' + item.payload.delta : String(item.payload.delta), name: item.subjectName })
    : ss('approvalDelete', { name: item.subjectName });
  const open = (approvals ?? []).filter(item => item.status === 'pending' || item.status === 'approved');
  return <Card title={ss('sensitive')} help={ss('sensitiveHelp')}>
    {error && <Problem message={error} onRetry={() => setReload(v => v + 1)} />}
    {!rules ? !error && <Loading /> : <>
      <Row label={ss('creditsOver', { count: rules.creditsOver })} help={ss('creditLimitHelp')}>
        <AutoField label={ss('creditLimit')} value={String(rules.creditsOver)} inputMode="numeric" maxLength={7} suffix={ss('credits')} onSave={value => update({ creditsOver: Number(value) })} />
        <Toggle label={ss('creditsOver', { count: rules.creditsOver })} checked={rules.credits} onChange={value => void update({ credits: value }).catch(() => undefined)} />
      </Row>
      <Row label={ss('deletingAccounts')}><Toggle label={ss('deletingAccounts')} checked={rules.deletion} onChange={value => void update({ deletion: value }).catch(() => undefined)} /></Row>
      <p className="ss-help ss-foot">{ss('sensitiveScope')}</p>
      <h3 className="ss-subhead">{ss('waitingApproval')}</h3>
      {approvals === null ? <Loading /> : !open.length ? <p className="ss-muted">{ss('noApprovals')}</p> : open.map(item => <Row key={item.id} label={describe(item)}
        help={item.status === 'approved' ? ss('approvedBy', { name: item.decidedBy ?? '' }) : ss('requestedBy', { name: item.requestedBy, date: dateLabel(item.requestedAt, true) }) + (item.reason ? ' · ' + item.reason : '')}>
        {item.mine ? <button type="button" className="ss-btn" disabled={!!busy} onClick={() => void run(item.id, () => cancelApproval(item.id))}>{ss('cancelRequest')}</button>
          : item.status === 'pending' ? <>
            <button type="button" className="ss-btn" disabled={!!busy} onClick={() => void run(item.id, () => decideApproval(item.id, false))}>{ss('decline')}</button>
            <button type="button" className="ss-btn ss-btn-dark" disabled={!!busy} onClick={() => void run(item.id, () => decideApproval(item.id, true))}>{ss('approve')}</button>
          </> : item.action === 'delete_account' && item.decidedByMe ? <button type="button" className="ss-btn ss-btn-danger" disabled={!!busy}
            onClick={() => void run(item.id, async () => { await adminDeleteAccount(item.subject, item.id); })}>{ss('deleteNow')}</button> : <Pill tone="good">{ss('approved')}</Pill>}
      </Row>)}
    </>}
  </Card>;
}

/* ---------- 03 Notifications ---------- */
const channels = ['inApp', 'email', 'slack', 'phone'] as const;
export function NotificationsSection() {
  const save = useSave();
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [emailAvailable, setEmailAvailable] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true; setError('');
    loadAdminNotifications(1, 'newest').then(value => { if (live) { setPrefs(value.preferences); setEmailAvailable(value.emailAvailable); } }, cause => { if (live) setError(errorText(cause)); });
    return () => { live = false; };
  }, [reload]);
  async function toggle(key: keyof NotificationPreferences, channel: 'inApp' | 'email', on: boolean) {
    if (!prefs) return;
    const before = prefs, next = { ...prefs, [key]: { ...prefs[key], [channel]: on } };
    setPrefs(next);
    const saved = await save(() => saveAdminNotificationPreferences(next));
    setPrefs(saved ?? before);
  }
  return <>
    <Head title={ss('nav_notifications')} sub={ss('sub_notifications')} />
    {error && <Problem message={error} onRetry={() => setReload(v => v + 1)} />}
    {!prefs ? !error && <Loading /> : <Card title={ss('alerts')}>
      <div className="ss-table-wrap"><table className="ss-table ss-alerts">
        <thead><tr><th scope="col">{ss('event')}</th>{channels.map(channel => <th key={channel} scope="col">{ss('channel_' + channel)}</th>)}</tr></thead>
        <tbody>{notificationCategories.map(key => <tr key={key}>
          <th scope="row">{translateInterface('adminSettings.category_' + key)}</th>
          {channels.map(channel => {
            const real = channel === 'inApp' || channel === 'email';
            const label = ss('alertFor', { channel: ss('channel_' + channel), event: translateInterface('adminSettings.category_' + key) });
            return <td key={channel}><input type="checkbox" className="ss-check" aria-label={label} checked={real ? prefs[key][channel] : false}
              disabled={!real || (channel === 'email' && !emailAvailable)} onChange={event => real && void toggle(key, channel, event.target.checked)} /></td>;
          })}
        </tr>)}</tbody>
      </table></div>
      <p className="ss-help ss-foot">{emailAvailable ? ss('alertsFoot') : ss('alertsNoEmail')} {ss('alertsNotConnected')}</p>
    </Card>}
  </>;
}
