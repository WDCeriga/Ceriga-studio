import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../i18n/i18n';
import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  type ReactNode,
} from 'react';
import { getSupabase, isSupabaseConfigured } from '../lib/supabaseClient';
import { passwordLogin } from '../lib/passwordLogin';

export type GoogleProfile = { email: string; name: string; credential?: string; nonce?: string };

export type AuthUser = {
  id: string | null;
  email: string;
  name: string;
  /** Role from public.profiles — brand | manufacturer | worker. */
  role?: 'brand' | 'manufacturer' | 'worker';
};

interface AuthContextType {
  isAuthenticated: boolean;
  authReady: boolean;
  /** True when VITE_SUPABASE_* env is set — real auth + DB. */
  usingSupabase: boolean;
  login: (email: string, password: string) => Promise<void>;
  signup: (email: string, password: string, name: string, role?: AuthUser['role']) => Promise<void>;
  loginWithGoogleProfile: (profile: GoogleProfile) => Promise<void>;
  signupWithGoogleProfile: (profile: GoogleProfile) => Promise<void>;
  /** Sends a password reset email (Supabase mode only). */
  requestPasswordReset: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  user: AuthUser | null;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const LOCAL_USER_KEY = 'user';

function nameFromEmail(email: string): string {
  return email.split('@')[0] || 'User';
}

function getLocalRole(userId: string | null | undefined, email: string | null | undefined): AuthUser['role'] | undefined {
  try {
    if (userId) {
      const r = localStorage.getItem(`ceriga_role_${userId}`);
      if (r === 'manufacturer' || r === 'worker' || r === 'brand') return r;
    }
    if (email) {
      const r = localStorage.getItem(`ceriga_role_${email.toLowerCase()}`);
      if (r === 'manufacturer' || r === 'worker' || r === 'brand') return r;
    }
  } catch {
    /* ignore */
  }
  return undefined;
}

/** Read role from public.profiles (RLS: users see their own row). */
async function fetchUserRole(
  supabase: ReturnType<typeof getSupabase>,
  userId: string,
): Promise<AuthUser['role'] | undefined> {
  try {
    const { data } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', userId)
      .maybeSingle();
    if (!data) return undefined;
    const role = (data as { role?: string }).role;
    return role === 'manufacturer' || role === 'worker' || role === 'brand' ? role : undefined;
  } catch {
    return undefined;
  }
}

function userFromLocalStorage(): AuthUser | null {
  try {
    const raw = localStorage.getItem(LOCAL_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { email?: string; name?: string; id?: string; role?: AuthUser['role'] };
    if (!parsed.email) return null;
    const role = parsed.role || getLocalRole(parsed.id, parsed.email);
    return {
      id: parsed.id ?? null,
      email: parsed.email,
      name: parsed.name || nameFromEmail(parsed.email),
      role,
    };
  } catch {
    return null;
  }
}

function persistLocalUser(user: AuthUser): void {
  localStorage.setItem(
    LOCAL_USER_KEY,
    JSON.stringify({ id: user.id, email: user.email, name: user.name, role: user.role }),
  );
  if (user.role) {
    if (user.id) localStorage.setItem(`ceriga_role_${user.id}`, user.role);
    if (user.email) localStorage.setItem(`ceriga_role_${user.email.toLowerCase()}`, user.role);
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  useCerigaTranslation();

  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      const saved = userFromLocalStorage();
      if (saved) {
        setUser(saved);
        setIsAuthenticated(true);
      }
      setAuthReady(true);
      return;
    }

    const supabase = getSupabase();

    const applySession = async () => {
      const { data } = await supabase.auth.getSession();
      const session = data.session;
      if (session?.user) {
        const email = session.user.email ?? '';
        const meta = session.user.user_metadata as { full_name?: string; name?: string; role?: string };
        const initialRole =
          meta.role === 'manufacturer' || meta.role === 'worker' || meta.role === 'brand'
            ? meta.role
            : getLocalRole(session.user.id, email);
        const next: AuthUser = {
          id: session.user.id,
          email,
          name: meta.full_name || meta.name || nameFromEmail(email),
          role: initialRole,
        };
        setUser(next);
        setIsAuthenticated(true);
        persistLocalUser(next);
        void fetchUserRole(supabase, session.user.id).then((role) => {
          if (role) {
            setUser((prev) => (prev && prev.id === session.user.id ? { ...prev, role } : prev));
          }
        });
      } else {
        setUser(null);
        setIsAuthenticated(false);
        localStorage.removeItem(LOCAL_USER_KEY);
      }
      setAuthReady(true);
      if (session?.user) {
        void import('../components/builder/measurementGuideStore').then((mod) => {
          void mod.hydrateMeasurementGuidesFromRemote();
        });
      }
    };

    void applySession();

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        const email = session.user.email ?? '';
        const meta = session.user.user_metadata as { full_name?: string; name?: string; role?: string };
        const initialRole =
          meta.role === 'manufacturer' || meta.role === 'worker' || meta.role === 'brand'
            ? meta.role
            : getLocalRole(session.user.id, email);
        const next: AuthUser = {
          id: session.user.id,
          email,
          name: meta.full_name || meta.name || nameFromEmail(email),
          role: initialRole,
        };
        setUser(next);
        setIsAuthenticated(true);
        persistLocalUser(next);
        void fetchUserRole(supabase, session.user.id).then((role) => {
          if (role) {
            setUser((prev) => (prev && prev.id === session.user.id ? { ...prev, role } : prev));
          }
        });
        void import('../components/builder/measurementGuideStore').then((mod) => {
          void mod.hydrateMeasurementGuidesFromRemote();
        });
      } else {
        setUser(null);
        setIsAuthenticated(false);
        localStorage.removeItem(LOCAL_USER_KEY);
      }
    });

    return () => {
      sub.subscription.unsubscribe();
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    if (!isSupabaseConfigured) {
      const storedRole = getLocalRole(null, email);
      const mockUser: AuthUser = { id: null, email, name: nameFromEmail(email), role: storedRole };
      setUser(mockUser);
      setIsAuthenticated(true);
      persistLocalUser(mockUser);
      return;
    }

    await passwordLogin(email, password);
  }, []);

  const signup = useCallback(async (email: string, password: string, name: string, role?: AuthUser['role']) => {
    try {
      localStorage.removeItem('ceriga_onboarding_done');
      localStorage.removeItem('ceriga_persona');
    } catch {
      /* ignore */
    }

    const assignedRole = role ?? 'brand';
    try {
      localStorage.setItem(`ceriga_role_${email.toLowerCase()}`, assignedRole);
    } catch {
      /* ignore */
    }

    if (!isSupabaseConfigured) {
      const mockUser: AuthUser = { id: null, email, name, role: assignedRole };
      setUser(mockUser);
      setIsAuthenticated(true);
      persistLocalUser(mockUser);
      return;
    }

    const supabase = getSupabase();
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: name, name, role: assignedRole } },
    });
    if (error) throw error;
  }, []);

  const loginWithGoogleProfile = useCallback(async (profile: GoogleProfile) => {
    if (!isSupabaseConfigured) {
      const next: AuthUser = { id: null, email: profile.email, name: profile.name };
      setUser(next);
      setIsAuthenticated(true);
      persistLocalUser(next);
      return;
    }

    if (!profile.credential) {
      throw new Error("Missing Google credential for Supabase sign-in");
    }

    const supabase = getSupabase();
    const { error } = await supabase.auth.signInWithIdToken({
      provider: 'google',
      token: profile.credential,
      nonce: profile.nonce,
    });
    if (error) throw error;
  }, []);

  const signupWithGoogleProfile = useCallback(async (profile: GoogleProfile) => {
    try {
      localStorage.removeItem('ceriga_onboarding_done');
      localStorage.removeItem('ceriga_persona');
    } catch {
      /* ignore */
    }
    await loginWithGoogleProfile(profile);
  }, [loginWithGoogleProfile]);

  const logout = useCallback(async () => {
    if (isSupabaseConfigured) {
      const supabase = getSupabase();
      await supabase.auth.signOut();
    }
    setUser(null);
    setIsAuthenticated(false);
    localStorage.removeItem(LOCAL_USER_KEY);
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    if (!isSupabaseConfigured) {
      throw new Error("Password reset is unavailable in local preview mode.");
    }
    const supabase = getSupabase();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) throw error;
  }, []);

  return (
    <AuthContext.Provider
      value={{
        isAuthenticated,
        authReady,
        usingSupabase: isSupabaseConfigured,
        login,
        signup,
        loginWithGoogleProfile,
        signupWithGoogleProfile,
        requestPasswordReset,
        logout,
        user,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  useCerigaTranslation();

  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
