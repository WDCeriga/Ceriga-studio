import { useEffect } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { isSupabaseConfigured } from '../../lib/supabaseClient';

/** Keeps a signed-in brand's builder libraries (brushes, fonts, uploads, colours, guides) saved to their account. */
export function AccountLibrarySync() {
  const { authReady, isAuthenticated, user } = useAuth();
  const uid = user?.id;
  const brand = !user?.role || user.role === 'brand';
  useEffect(() => {
    if (!isSupabaseConfigured || !authReady || !isAuthenticated || !uid || !brand) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    void import('../../lib/accountLibrary').then(({ startAccountLibrarySync }) => {
      if (!cancelled) stop = startAccountLibrarySync(uid);
    });
    return () => { cancelled = true; stop?.(); };
  }, [authReady, isAuthenticated, uid, brand]);
  return null;
}
