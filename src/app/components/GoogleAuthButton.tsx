import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { i18n, useCerigaTranslation } from '../i18n/i18n';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { landingAfterSignIn } from '../lib/landingAfterSignIn';
import { GoogleLogin, type CredentialResponse } from '@react-oauth/google';
import { useAuth } from '../contexts/AuthContext';
import { toast } from 'sonner';
import { friendlyError } from '../lib/friendlyError';
import { isSupabaseConfigured } from '../lib/supabaseClient';

function decodeGoogleJwt(credential: string): { email?: string; name?: string; given_name?: string } {
  const segment = credential.split('.')[1];
  if (!segment) return {};
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
  const json = decodeURIComponent(
    atob(base64)
      .split('')
      .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
      .join(''),
  );
  return JSON.parse(json) as { email?: string; name?: string; given_name?: string };
}

function profileFromCredential(res: CredentialResponse) {
  const cred = res.credential;
  if (!cred) return null;
  const p = decodeGoogleJwt(cred);
  const email = (p.email || '').trim();
  if (!email) return null;
  const name = (p.name || p.given_name || email.split('@')[0] || 'User').trim();
  return { email, name, credential: cred };
}

type Flow = 'login' | 'signup';

/** Supabase checks a one-time code: Google gets its SHA-256, Supabase the original. */
function useSignInNonce() {
  const [raw] = useState(() => {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  });
  const [hashed, setHashed] = useState('');
  useEffect(() => {
    let active = true;
    void crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw)).then(buffer => {
      if (active) setHashed(Array.from(new Uint8Array(buffer), b => b.toString(16).padStart(2, '0')).join(''));
    });
    return () => { active = false; };
  }, [raw]);
  return { raw, hashed };
}

/** False when the real database is on but Google sign-in has no client ID yet: hide the button and its divider. */
export const googleSignInAvailable = Boolean((import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim()) || !isSupabaseConfigured;

export function GoogleAuthButton({ flow }: { flow: Flow }) {
  const { t, label } = useCerigaTranslation();
  const navigate = useNavigate();
  const { loginWithGoogleProfile, signupWithGoogleProfile } = useAuth();
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
  const nonce = useSignInNonce();
  // Google draws its own button: redraw it in the site's language and at the form's width (pixels only, 400 max).
  const { i18n: lang } = useTranslation('translation', { i18n });
  const holder = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const node = holder.current;
    if (!node) return;
    const measure = () => setWidth(Math.max(200, Math.min(400, Math.round(node.getBoundingClientRect().width))));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [nonce.hashed]);
  const [searchParams] = useSearchParams();
  const redirectTo = searchParams.get('redirectTo');
  const manufacturerLogin = useLocation().pathname === '/manufacturer/login';

  const finish = async (profile: { email: string; name: string; credential?: string }) => {
    if (flow === 'login') await loginWithGoogleProfile({ ...profile, nonce: nonce.raw });
    else await signupWithGoogleProfile({ ...profile, nonce: nonce.raw });
    const to = await landingAfterSignIn({ email: profile.email, redirectTo, manufacturerLogin });
    navigate(to ?? '/dashboard');
  };

  const onGoogleSuccess = (res: CredentialResponse) => {
    const profile = profileFromCredential(res);
    if (!profile) {
      toast.error(t('auth.googleReadError'));
      return;
    }
    void finish(profile).catch((err: unknown) => {
      const message = friendlyError(err, t('auth.signInError'));
      toast.error(message);
    });
  };

  const onDemo = () => {
    const n = Math.floor(Math.random() * 9000) + 1000;
    void finish({ email: `demo.user.${n}@gmail.com`, name: 'Demo Google user' }).catch(() =>
      toast.error(t('auth.signInFailed')),
    );
  };

  // With the real database, Google sign-in needs VITE_GOOGLE_CLIENT_ID; the demo account is local only.
  if (!googleSignInAvailable) return null;
  if (!clientId?.trim()) {
    return (
      <button type="button" onClick={onDemo} className="au-google">
        <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true"><path fill="#4285F4" d="M45.1 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11.8c-.5 2.8-2.1 5.1-4.4 6.7v5.5h7.1c4.2-3.9 6.6-9.6 6.6-16.2z"/><path fill="#34A853" d="M24 46c5.9 0 10.9-2 14.5-5.3l-7.1-5.5c-2 1.3-4.5 2.1-7.4 2.1-5.7 0-10.5-3.8-12.2-9H4.5v5.7C8.1 41.1 15.5 46 24 46z"/><path fill="#FBBC05" d="M11.8 28.3c-.4-1.3-.7-2.8-.7-4.3s.3-3 .7-4.3V14H4.5C3 17 2.2 20.4 2.2 24s.8 7 2.3 10l7.3-5.7z"/><path fill="#EA4335" d="M24 10.7c3.2 0 6.1 1.1 8.4 3.3l6.3-6.3C34.9 4.2 29.9 2 24 2 15.5 2 8.1 6.9 4.5 14l7.3 5.7c1.7-5.2 6.5-9 12.2-9z"/></svg>
        {label('Continue with Google')} <small>{t('auth.demo')}</small>
      </button>
    );
  }

  if (!nonce.hashed) return <div className="h-10 w-full" aria-hidden="true" />;
  return (
    <div ref={holder} className="flex min-h-10 w-full justify-center [&>div]:!w-full [&_iframe]:!mx-auto">
      {width > 0 && <GoogleLogin
        key={`${lang.language}-${width}`}
        nonce={nonce.hashed}
        onSuccess={onGoogleSuccess}
        onError={() => toast.error(t('auth.googleCancelled'))}
        useOneTap={false}
        theme="outline"
        size="large"
        width={width}
        text={flow === 'login' ? 'signin_with' : 'signup_with'}
        shape="rectangular"
        logo_alignment="left"
        type="standard"
      />}
    </div>
  );
}
