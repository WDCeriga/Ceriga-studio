import {accountSetup} from './accountSetup';
import { isSupabaseConfigured } from './supabaseClient';
import { workerRpc } from './platformWorkers';
import { redeemManufacturerInvite } from '../data/manufacturerInvites';
import { fetchMyProfileRole } from '../data/manufacturerDb';
import { canAccessSuperadminLocalPreview } from './superadminAccess';
import { fetchIsSuperadmin } from './superadminDb';

/**
 * Where to send someone who has just signed in (password or Google).
 * Ceriga staff, workers and factories each go to their own area; customers to the
 * dashboard (or onboarding the first time). Returns null when the factory login
 * page was used by an account with no factory access.
 */
export async function landingAfterSignIn({ email, redirectTo, manufacturerLogin = false }: {
  email: string;
  redirectTo?: string | null;
  manufacturerLogin?: boolean;
}): Promise<string | null> {
  const pendingInvite = localStorage.getItem('ceriga_manufacturer_invite');
  if (pendingInvite) {
    try { await redeemManufacturerInvite(pendingInvite); localStorage.removeItem('ceriga_manufacturer_invite'); }
    catch (inviteErr) { console.warn('[sign-in] invite not redeemed', inviteErr); }
  }
  if (!manufacturerLogin) {
    let isSuper = false;
    try { isSuper = canAccessSuperadminLocalPreview(email) || (isSupabaseConfigured && await fetchIsSuperadmin()); } catch { /* not staff */ }
    if (isSuper) return redirectTo?.startsWith('/superadmin') ? redirectTo : '/superadmin';
  }
  if (isSupabaseConfigured) {
    const worker = await workerRpc('platform_worker_context').catch(() => null) as { status?: string } | null;
    if (worker?.status === 'active' || worker?.status === 'suspended') return '/worker';
  }
  const role = await fetchMyProfileRole();
  if (role === 'manufacturer') return '/manufacturer';
  if (manufacturerLogin) return null;
  // Only a page of this site, never another address.
  if (redirectTo && /^\/(?![\/\\])/.test(redirectTo)) return redirectTo;
  try{return (await accountSetup()).onboarding_completed_at?'/dashboard':'/onboarding';}
  catch(error){console.warn('Account setup could not be checked',error);return '/dashboard';}
}
