import { getSupabase } from './supabaseClient';
import { invalidateSuperadminReads } from './superadminDb';
import type { AiBillingOverview } from './aiCredits';

/** Superadmin Users data (supabase/migrations/20261208070000_superadmin_users_directory.sql). */
export type UserStatus = 'active' | 'unverified' | 'suspended';
export type DirectoryStatus = 'all' | UserStatus;
export type DirectoryActivity = 'all' | 'with_orders' | 'no_orders';
export type DirectorySort = 'newest' | 'oldest' | 'name' | 'last_active' | 'orders';
export type DirectoryQuery = { search: string; status: DirectoryStatus; country: string; activity: DirectoryActivity; sort: DirectorySort; page: number };
export type DirectoryRow = { id: string; code: string; name: string; email: string; brand: string | null; country: string | null; status: UserStatus; orders: number; last_active: string | null; joined: string };
export type DirectoryPage = { total: number; page: number; pageSize: number; counts: Record<DirectoryStatus, number>; countries: string[]; rows: DirectoryRow[] };
export type UserOrder = { id: string; title: string; status: string; status_label: string | null; updated_at: string };
export type UserRole = 'brand' | 'manufacturer' | 'worker';
/** The customer's Stripe plan; `test` means it was bought with a Stripe test card. */
export type UserPlan = { code: string; name: string; priceCents: number; currency: string; credits: number; status: string; periodEnd: string | null; cancelAtPeriodEnd: boolean; test: boolean };
/** The same figures the customer sees on Credits & usage. */
export type UserBilling = AiBillingOverview & { plan: UserPlan | null };
export type UserRecord = { approvalPending?: string;
  id: string; code: string; name: string; email: string; email_verified: boolean; brand: string | null; country: string | null; status: UserStatus;
  suspended_at: string | null; suspension_reason: string | null; suspended_by: string | null; joined: string; last_sign_in: string | null;
  role: UserRole; credits: number; plan?: UserPlan | null; is_superadmin: boolean; is_you: boolean; orders_total: number; orders: UserOrder[];
};
export type ActivityRow = { id: string; action: string; actor: string | null; by_admin: boolean; details: Record<string, unknown>; created_at: string };
export type ActivityPage = { total: number; page: number; pageSize: number; rows: ActivityRow[] };
type Money = { cents: number; currency: string };
export type ProfileInsights = {
  days: number; since: string; timezone: string | null; providers: string[]; mfa: boolean;
  signIns: string[]; adminActions: number; lastActive: string | null;
  drafts: number; stale: number; firstDesign: string | null; firstOrder: string | null;
  techPacks: number; quotes: number; samples: number; delivered: number; open: number; overdue: number;
  orders: (UserOrder & { factory: string | null; cents: number | null; currency: string | null; overdue: boolean | null })[];
  payments: (Money & { id: string; title: string; paid: string })[];
  totals: (Money & { orders: number })[];
  credits: { id: string; created_at: string; actor: string | null; details: { from: number; to: number; reason?: string } }[];
  notes: { id: string; created_at: string; actor: string | null; reason: string }[];
  feedback: number; unread: number; sessions: number; seconds: number; exports: number;
  daily: { day: string; feature: string; calls: number }[];
  calls: { created_at: string; feature: string; result_code: string | null }[];
};

async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await getSupabase().rpc(name, args);
  if (error) throw error;
  return data as T;
}
async function write<T>(name: string, args: Record<string, unknown>): Promise<T> {
  try { return await rpc<T>(name, args); } finally { invalidateSuperadminReads(); }
}

export const loadUserDirectory = (q: DirectoryQuery) => rpc<DirectoryPage>('admin_users_directory', { p_search: q.search, p_status: q.status, p_country: q.country, p_activity: q.activity, p_sort: q.sort, p_page: q.page });
export const loadUserRecord = (id: string) => rpc<UserRecord>('admin_user_record', { p_user: id });
export const loadUserBilling = (id: string) => rpc<UserBilling>('admin_user_billing', { p_user: id });
export const loadProfileInsights = (id: string, days: number) => rpc<ProfileInsights>('admin_user_insights', { p_user: id, p_days: days });
export const addProfileNote = (id: string, reason: string) => write('admin_record_action', {
  p_entity: 'customer', p_id: id, p_action: 'support', p_data: { reason },
});
export const adjustCreditsWithReason = (record: UserRecord, delta: number, reason: string) =>
  write<UserRecord>('admin_user_adjust_with_reason', { p_user: record.id, p_delta: delta, p_balance: record.credits, p_reason: reason });
export const loadUserActivity = (id: string, page = 1) => rpc<ActivityPage>('admin_user_activity', { p_user: id, p_page: page });
export const updateUserProfile = (id: string, name: string, brand: string, country: string) => write<UserRecord>('admin_user_update_profile', { p_user: id, p_name: name, p_brand: brand, p_country: country });
export const setUserAccess = (id: string, suspend: boolean, reason: string) => write<UserRecord>('admin_user_set_access', { p_user: id, p_suspend: suspend, p_reason: reason });
export const adjustUserCredits = (id: string, delta: number) => write<UserRecord>('admin_user_adjust_credits', { p_user: id, p_delta: delta });
export const setUserRole = (id: string, role: UserRole) => write<{ id: string; role: UserRole }>('admin_user_set_role', { p_user: id, p_role: role });

/** Opens a draft in the person's email app; Ceriga does not send it. Returns null when the link would be too long. */
export function emailDraftLink(recipients: string[], subject: string, body: string) {
  const unique = [...new Set(recipients.map(email => email.trim().toLowerCase()).filter(Boolean))];
  const link = 'mailto:?bcc=' + encodeURIComponent(unique.join(',')) + '&subject=' + encodeURIComponent(subject.trim()) + '&body=' + encodeURIComponent(body.trim());
  return link.length > 1800 ? null : link;
}

export type CustomerInvite = { email: string; name: string; brand: string; country: string };
export type CustomerInviteResult = { userId: string; resend: boolean; delivery: 'sent' | 'failed'; error?: string };

/** Creates a customer account (or renews an unused invite) and emails a link to create a password (supabase/functions/admin-invite-customer). */
export async function inviteCustomer(input: CustomerInvite): Promise<CustomerInviteResult> {
  try {
    const { data, error } = await getSupabase().functions.invoke('admin-invite-customer', { body: input });
    if (error) {
      const response = (error as { context?: Response }).context;
      const details = response ? await response.json().catch(() => null) : null;
      if (details?.delivery === 'failed') return details as CustomerInviteResult;
      throw new Error(details?.error || error.message);
    }
    if (!data?.userId) throw new Error(data?.error || 'The account was not created');
    return data as CustomerInviteResult;
  } finally { invalidateSuperadminReads(); }
}
