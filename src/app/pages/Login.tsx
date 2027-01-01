import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { useAuth } from '../contexts/AuthContext';
import { AuthFrame } from '../components/AuthFrame';
import { CerigaLoader } from '../components/CerigaLoader';
import { GoogleAuthButton, googleSignInAvailable } from '../components/GoogleAuthButton';
import { getSupabase, isSupabaseConfigured } from '../lib/supabaseClient';
import { landingAfterSignIn } from '../lib/landingAfterSignIn';
import { PasswordInput } from '../components/PasswordInput';
import { FactoryWelcome } from '../components/manufacturer/floor/FactoryWelcome';
import { useCerigaTranslation } from '../i18n/i18n';

export function Login() {
  const { t } = useCerigaTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { login, usingSupabase } = useAuth();
  const redirectTo = searchParams.get('redirectTo');
  const manufacturerLogin = useLocation().pathname === '/manufacturer/login';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) return setError(t('auth.enterEmailPassword'));
    setBusy(true);
    try {
      await login(email.trim(), password);
      // Factories, Ceriga staff and workers sign in here too: send each to their own portal.
      const to = await landingAfterSignIn({ email, redirectTo, manufacturerLogin });
      if (!to) {
        setError(t('auth.noFactoryAccess'));
        return;
      }
      navigate(to);
    } catch {
      setError(t('auth.wrongCredentials'));
    } finally {
      setBusy(false);
    }
  };

  const forgot = async () => {
    const supabase = getSupabase();
    if (!email.trim()) return setError(t('auth.enterEmailFirst'));
    if (!supabase) return;
    const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` });
    if (err) toast.error(t('auth.sendLinkError'));
    else toast.success(t('auth.resetLinkSent', { email: email.trim() }));
  };

  const form = (
    <>
      <div className="au-head">
        <h1>{t('auth.logIn')}</h1>
        <p>{manufacturerLogin ? t('auth.factoryPortalSub') : t('auth.welcomeBack')}</p>
      </div>

      {error && <p className="au-error" role="alert">{error}</p>}

      <form onSubmit={handleSubmit} className="au-form fm" noValidate>
        <label className="fm-field">
          <span className="fm-label">{t('auth.email')}</span>
          <input className="fm-input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t('auth.emailPlaceholder')} />
        </label>
        <div className="fm-field">
          <div className="au-label-row">
            <label htmlFor="password" className="fm-label">{t('auth.password')}</label>
            {usingSupabase && <button type="button" className="au-textbtn" onClick={forgot}>{t('auth.forgotPassword')}</button>}
          </div>
          <PasswordInput id="password" className="fm-input"  autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <button type="submit" className="cx-btn cx-btn-dark au-submit" disabled={busy}>{busy ? t('auth.loggingIn') : t('auth.logIn')}</button>
      </form>

      {googleSignInAvailable && <div className="au-or">{t('auth.or')}</div>}
      <GoogleAuthButton flow="login" />

      <p className="au-alt">{t('auth.newToCeriga')} <Link to={manufacturerLogin ? '/manufacturer/signup' : '/signup'}>{t('auth.createAnAccount')}</Link></p>

      {busy && <CerigaLoader variant="overlay" label={t('auth.signingYouIn')} delay={0.1} />}

      {!usingSupabase && <div className="au-demo">
        <span>{t('auth.demoPortals')}</span>
        <button type="button" className="cx-btn cx-btn-line cx-btn-sm" onClick={async () => { await login('ops@northmills.io', 'demo'); navigate('/manufacturer'); }}>
          {t('auth.enterAsManufacturer')}
        </button>
        <button type="button" className="cx-btn cx-btn-line cx-btn-sm" onClick={async () => { await login('owner@ceriga.io', 'demo'); navigate('/superadmin'); }}>
          {t('auth.enterAsOwner')}
        </button>
      </div>}
    </>
  );
  if (manufacturerLogin) return <FactoryWelcome><div className="cx">{form}</div></FactoryWelcome>;
  return <AuthFrame corner={<Link to="/signup" className="cx-btn cx-btn-line cx-btn-sm">{t('auth.signUp')}</Link>}>{form}</AuthFrame>;
}
