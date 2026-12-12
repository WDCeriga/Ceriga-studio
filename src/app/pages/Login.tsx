import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { useAuth } from '../contexts/AuthContext';
import { AuthFrame } from '../components/AuthFrame';
import { CerigaLoader } from '../components/CerigaLoader';
import { GoogleAuthButton, googleSignInAvailable } from '../components/GoogleAuthButton';
import { getSupabase, isSupabaseConfigured } from '../lib/supabaseClient';
import { workerRpc } from '../lib/platformWorkers';
import { redeemManufacturerInvite } from '../data/manufacturerInvites';
import { fetchMyProfileRole } from '../data/manufacturerDb';
import { canAccessSuperadminLocalPreview } from '../lib/superadminAccess';
import { fetchIsSuperadmin } from '../lib/superadminDb';

export function Login() {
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
    if (!email.trim() || !password) return setError('Enter your email and password.');
    setBusy(true);
    try {
      await login(email.trim(), password);
      // Factories, Ceriga staff and workers sign in here too: send each to their own portal.
      const pendingInvite = localStorage.getItem('ceriga_manufacturer_invite');
      if (pendingInvite) {
        try { await redeemManufacturerInvite(pendingInvite); localStorage.removeItem('ceriga_manufacturer_invite'); }
        catch (inviteErr) { console.warn('[Login] invite not redeemed', inviteErr); }
      }
      if (!manufacturerLogin) {
        let isSuper = false;
        try { isSuper = canAccessSuperadminLocalPreview(email) || (isSupabaseConfigured && await fetchIsSuperadmin()); } catch { /* not staff */ }
        if (isSuper) { navigate(redirectTo?.startsWith('/superadmin') ? redirectTo : '/superadmin'); return; }
      }
      if (isSupabaseConfigured) {
        const worker = await workerRpc('platform_worker_context').catch(() => null) as { status?: string } | null;
        if (worker?.status === 'active' || worker?.status === 'suspended') { navigate('/worker'); return; }
      }
      const role = await fetchMyProfileRole();
      if (role === 'manufacturer') { navigate('/manufacturer'); return; }
      if (manufacturerLogin) {
        setError('This account has no factory access. Use the invite link Ceriga sent you.');
        return;
      }
      if (redirectTo) {
        navigate(redirectTo);
        return;
      }
      let onboardingDone = false;
      try {
        onboardingDone = localStorage.getItem('ceriga_onboarding_done') === '1';
      } catch {
        /* ignore */
      }
      navigate(onboardingDone ? '/dashboard' : '/onboarding');
    } catch {
      setError('That email and password don’t match. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const forgot = async () => {
    const supabase = getSupabase();
    if (!email.trim()) return setError('Enter your email first, then press “Forgot password?”.');
    if (!supabase) return;
    const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` });
    if (err) toast.error('Could not send the link. Try again in a minute.');
    else toast.success(`If ${email.trim()} has an account, a reset link is on its way.`);
  };

  return (
    <AuthFrame corner={<Link to="/signup" className="cx-btn cx-btn-line cx-btn-sm">Sign up</Link>}>
      <div className="au-head">
        <h1>Log in</h1>
        <p>{manufacturerLogin ? 'Sign in to your factory portal.' : 'Welcome back to Ceriga.'}</p>
      </div>

      {error && <p className="au-error" role="alert">{error}</p>}

      <form onSubmit={handleSubmit} className="au-form fm" noValidate>
        <label className="fm-field">
          <span className="fm-label">Email</span>
          <input className="fm-input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@brand.com" />
        </label>
        <div className="fm-field">
          <div className="au-label-row">
            <label htmlFor="password" className="fm-label">Password</label>
            {usingSupabase && <button type="button" className="au-textbtn" onClick={forgot}>Forgot password?</button>}
          </div>
          <input id="password" className="fm-input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <button type="submit" className="cx-btn cx-btn-dark au-submit" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
      </form>

      {googleSignInAvailable && <div className="au-or">or</div>}
      <GoogleAuthButton flow="login" />

      <p className="au-alt">New to Ceriga? <Link to="/signup">Create an account</Link></p>

      {busy && <CerigaLoader variant="overlay" label="Signing you in" delay={0.1} />}

      {!usingSupabase && <div className="au-demo">
        <span>Demo portals</span>
        <button type="button" className="cx-btn cx-btn-line cx-btn-sm" onClick={async () => { await login('ops@northmills.io', 'demo'); navigate('/manufacturer'); }}>
          Enter as manufacturer (North Mills)
        </button>
        <button type="button" className="cx-btn cx-btn-line cx-btn-sm" onClick={async () => { await login('owner@ceriga.io', 'demo'); navigate('/superadmin'); }}>
          Enter as owner
        </button>
      </div>}
    </AuthFrame>
  );
}
