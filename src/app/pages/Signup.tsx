import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAuth } from '../contexts/AuthContext';
import { AuthFrame } from '../components/AuthFrame';
import { CerigaLoader } from '../components/CerigaLoader';
import { GoogleAuthButton, googleSignInAvailable } from '../components/GoogleAuthButton';
import { passwordProblem, PASSWORD_RULE } from '../lib/passwordRule';
import { PasswordInput } from '../components/PasswordInput';
import { useCerigaTranslation } from '../i18n/i18n';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function Signup() {
  const { t } = useCerigaTranslation();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const { signup } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!name.trim() || !email.trim() || !password) return setError(t('auth.fillAll'));
    if (!EMAIL.test(email.trim())) return setError(t('auth.invalidEmail'));
    const weak = passwordProblem(password);
    if (weak) return setError(weak);
    setBusy(true);
    try {
      await signup(email.trim(), password, name.trim());
      navigate('/onboarding');
    } catch {
      setError(t('auth.signupFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame corner={<Link to="/login" className="cx-btn cx-btn-line cx-btn-sm">{t('auth.logIn')}</Link>}>
      <div className="au-head">
        <h1>{t('auth.createYourAccount')}</h1>
        <p>{t('auth.signupSub')}</p>
      </div>

      {error && <p className="au-error" role="alert">{error}</p>}

      <form onSubmit={handleSubmit} className="au-form fm" noValidate>
        <label className="fm-field">
          <span className="fm-label">{t('auth.name')}</span>
          <input className="fm-input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="fm-field">
          <span className="fm-label">{t('auth.email')}</span>
          <input className="fm-input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t('auth.emailPlaceholder')} />
        </label>
        <label className="fm-field">
          <span className="fm-label">{t('auth.password')}</span>
          <PasswordInput className="fm-input"  autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <span className="fm-hint">{PASSWORD_RULE}</span>
        </label>
        <button type="submit" className="cx-btn cx-btn-dark au-submit" disabled={busy}>{busy ? t('auth.creatingAccount') : t('auth.createAccount')}</button>
      </form>

      {googleSignInAvailable && <div className="au-or">{t('auth.or')}</div>}
      <GoogleAuthButton flow="signup" />

      {busy && <CerigaLoader variant="overlay" label={t('auth.creatingYourAccount')} delay={0.1} />}

      <p className="au-alt">{t('auth.alreadyHaveAccount')} <Link to="/login">{t('auth.logIn')}</Link></p>
    </AuthFrame>
  );
}
