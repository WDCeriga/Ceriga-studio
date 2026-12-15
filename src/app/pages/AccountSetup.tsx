import { translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../i18n/i18n';
import { LanguageSelect } from '../i18n/LanguageProvider';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Button } from '../components/ui/button';
import { getSupabase, isSupabaseConfigured } from '../lib/supabaseClient';
import { passwordProblem } from '../lib/passwordRule';
import { PasswordInput } from '../components/PasswordInput';

/**
 * Landing page for the "Create account" email a super admin sends from Users.
 * The link carries a one-time token in the fragment (#token=…&type=invite|recovery). We verify it, let the
 * customer create a password, then sign them out so they sign in with their new email and password.
 */
export function AccountSetup() {
  const { t, label: translateLabel } = useCerigaTranslation();
  const [stage, setStage] = useState<'verifying' | 'ready' | 'expired' | 'done'>('verifying');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const params = new URLSearchParams(window.location.hash.slice(1));
    const token = params.get('token'), type = params.get('type') === 'recovery' ? 'recovery' : 'invite';
    // Remove the token from the address bar and history straight away.
    window.history.replaceState(null, '', '/account-setup');
    if (!token || !isSupabaseConfigured) { setStage('expired'); return; }
    void (async () => {
      const client = getSupabase();
      await client.auth.signOut({ scope: 'local' }).catch(() => undefined);
      const { data, error: cause } = await client.auth.verifyOtp({ token_hash: token, type });
      if (cause || !data.user) { setStage('expired'); return; }
      setEmail(data.user.email ?? '');
      setStage('ready');
    })();
  }, []);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setError('');
    const weak = passwordProblem(password);
    if (weak) return setError(weak);
    if (password !== confirm) return setError('Passwords do not match');
    setSaving(true);
    try {
      const client = getSupabase();
      const { error: cause } = await client.auth.updateUser({ password });
      if (cause) throw cause;
      await client.auth.signOut();
      setPassword(''); setConfirm('');
      setStage('done');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Your password could not be saved. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const field = 'h-10 w-full rounded-lg border border-[#252528] bg-black/20 px-3 text-sm text-white placeholder:text-white/35 focus:border-[#CC2D24] focus:outline-none';
  const signIn = <Link to="/login" className="mt-5 inline-flex h-10 w-full items-center justify-center rounded-md bg-[#CC2D24] text-xs font-semibold text-white hover:bg-[#CC2D24]/90">{t('authentication.goToSignIn')}</Link>;

  return (
    <div className="flex min-h-screen items-center justify-center overflow-x-hidden bg-[#09090B] px-5 py-8">
      <div className="w-full max-w-[390px]">
        <div className="rounded-2xl border border-[#252528] bg-white/5 p-6">
          <div className="mb-3 flex justify-end"><LanguageSelect /></div>
          <div className="mb-2 text-[9px] font-bold uppercase tracking-[2px] text-[#CC2D24]">{t('common.account')}</div>
          <h1 className="font-['Plus_Jakarta_Sans',sans-serif] text-2xl font-extrabold text-white">{t('authentication.setupTitle')}</h1>

          {stage === 'verifying' && <p role="status" className="mt-4 text-sm text-white/55">{t('authentication.setupVerifying')}</p>}
          {stage === 'expired' && <><p role="alert" className="mt-4 text-sm text-white/70">{t('authentication.setupExpired')}</p>{signIn}</>}
          {stage === 'done' && <><p role="status" className="mt-4 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">{t('authentication.setupDone')}</p>{signIn}</>}
          {stage === 'ready' && <>
            <p className="mb-5 mt-1 text-sm text-white/55">{t('authentication.setupIntro')}</p>
            {error && <div role="alert" className="mb-4 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-sm text-red-400">{cerigaTranslateLabel(translateLabel(error))}</div>}
            <form onSubmit={save} className="space-y-4">
              <div>
                <label htmlFor="setup-email" className="mb-1.5 block text-[11px] uppercase tracking-wider text-white/55">{t('authentication.email')}</label>
                <input id="setup-email" type="email" readOnly autoComplete="username" value={email} className={field + ' text-white/70'} />
              </div>
              <div>
                <label htmlFor="setup-password" className="mb-1.5 block text-[11px] uppercase tracking-wider text-white/55">{t('authentication.password')}</label>
                <PasswordInput id="setup-password"  required minLength={8} value={password} onChange={e => setPassword(e.target.value)} className={field} placeholder={t('authentication.min')} autoComplete="new-password" />
              </div>
              <div>
                <label htmlFor="setup-confirm" className="mb-1.5 block text-[11px] uppercase tracking-wider text-white/55">{t('authentication.confirmPassword')}</label>
                <PasswordInput id="setup-confirm"  required minLength={8} value={confirm} onChange={e => setConfirm(e.target.value)} className={field} placeholder={t('authentication.repeat')} autoComplete="new-password" />
              </div>
              <Button type="submit" disabled={saving} className="h-10 w-full bg-[#CC2D24] text-xs font-semibold hover:bg-[#CC2D24]/90 disabled:opacity-50">
                {t(saving ? 'common.saving' : 'authentication.setupSave')}
              </Button>
            </form>
          </>}
        </div>
      </div>
    </div>
  );
}

export default AccountSetup;
