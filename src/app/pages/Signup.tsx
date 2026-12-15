import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAuth } from '../contexts/AuthContext';
import { AuthFrame } from '../components/AuthFrame';
import { CerigaLoader } from '../components/CerigaLoader';
import { GoogleAuthButton, googleSignInAvailable } from '../components/GoogleAuthButton';
import { passwordProblem, PASSWORD_RULE } from '../lib/passwordRule';
import { PasswordInput } from '../components/PasswordInput';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function Signup() {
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
    if (!name.trim() || !email.trim() || !password) return setError('Fill in your name, email and a password.');
    if (!EMAIL.test(email.trim())) return setError('Enter a valid email address.');
    const weak = passwordProblem(password);
    if (weak) return setError(weak);
    setBusy(true);
    try {
      await signup(email.trim(), password, name.trim());
      navigate('/onboarding');
    } catch {
      setError('We couldn’t create your account. Try again, or log in if you already have one.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame corner={<Link to="/login" className="cx-btn cx-btn-line cx-btn-sm">Log in</Link>}>
      <div className="au-head">
        <h1>Create your account</h1>
        <p>Design garments, build tech packs and order production.</p>
      </div>

      {error && <p className="au-error" role="alert">{error}</p>}

      <form onSubmit={handleSubmit} className="au-form fm" noValidate>
        <label className="fm-field">
          <span className="fm-label">Name</span>
          <input className="fm-input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="fm-field">
          <span className="fm-label">Email</span>
          <input className="fm-input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@brand.com" />
        </label>
        <label className="fm-field">
          <span className="fm-label">Password</span>
          <PasswordInput className="fm-input"  autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <span className="fm-hint">{PASSWORD_RULE}</span>
        </label>
        <button type="submit" className="cx-btn cx-btn-dark au-submit" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
      </form>

      {googleSignInAvailable && <div className="au-or">or</div>}
      <GoogleAuthButton flow="signup" />

      {busy && <CerigaLoader variant="overlay" label="Creating your account" delay={0.1} />}

      <p className="au-alt">Already have an account? <Link to="/login">Log in</Link></p>
    </AuthFrame>
  );
}
