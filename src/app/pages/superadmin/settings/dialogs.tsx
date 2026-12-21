import { useState, type FormEvent, type ReactNode } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../../components/ui/dialog';
import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel } from '../../../i18n/i18n';
import { getSupabase } from '../../../lib/supabaseClient';
import { recordSecurityEvent } from '../../../lib/adminSettings';
import { passwordProblem } from '../../../lib/passwordRule';
import { PasswordInput } from '../../../components/PasswordInput';

/** Password, email and two-step dialogs (unchanged from the previous Settings page). */
const t = cerigaTranslate;
const errorText = (cause: unknown) => (cause as { message?: string } | null)?.message || t('adminSettings.genericError');
export type Factor = { id: string; status: string; friendly_name?: string; factor_type?: string; created_at?: string };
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
