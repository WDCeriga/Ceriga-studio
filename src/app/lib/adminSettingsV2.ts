import { getSupabase } from './supabaseClient';

/** Data layer for the redesigned superadmin Settings (migration 202612220001_superadmin_settings_redesign). */
async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await getSupabase().rpc(name, args);
  if (error) throw new Error(error.message);
  if (data == null) throw new Error('No data returned');
  return data as T;
}

export type DisplayPrefs = { startPage: 'dashboard' | 'orders' | 'tasks'; density: 'comfortable' | 'compact'; dateFormat: 'long' | 'dmy' | 'iso' };
export type MyProfile = {
  name: string; email: string; email_confirmed: boolean; timezone: string | null; password_changed_at: string | null;
  phone: string; signature: string; avatar_path: string | null; prefs: DisplayPrefs; role: string;
};
export type ProfilePatch = Partial<{ name: string; phone: string; signature: string; timezone: string | null; avatar_path: string | null; prefs: Partial<DisplayPrefs> }>;
export const loadMyProfile = () => rpc<MyProfile>('admin_my_profile');
export const updateMyProfile = (patch: ProfilePatch) => rpc<MyProfile>('admin_my_profile_update', { p_patch: patch });

export async function uploadProfilePhoto(userId: string, file: File): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Use a JPG, PNG or WebP image');
  if (file.size > 2 * 1024 * 1024) throw new Error('Photos must be 2 MB or smaller');
  const path = `${userId}/avatar-${Date.now()}.${file.type.split('/')[1].replace('jpeg', 'jpg')}`;
  const { error } = await getSupabase().storage.from('profile-photos').upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw new Error(error.message);
  return path;
}
export async function profilePhotoUrl(path: string | null): Promise<string | null> {
  if (!path) return null;
  const { data, error } = await getSupabase().storage.from('profile-photos').createSignedUrl(path, 3600);
  if (error) return null;
  return data.signedUrl;
}

/* ---------- workspace-wide settings ---------- */
export type CompanySettings = { legalName: string; companyNumber: string; vatNumber: string; address: string; supportEmail: string; workingHours: string };
export type AccountDefaults = { measurements: 'cm' | 'inches'; fabricWeight: 'gsm' | 'oz'; languages: string[] };
export type SensitiveApprovals = { credits: boolean; creditsOver: number; deletion: boolean };
export type RankFactor = 'capacity' | 'unknowns' | 'rating' | 'verified' | 'active';
export type MatchingRules = {
  minLevel: 'ready' | 'full' | 'verified'; unknown: 'warning' | 'exclude'; saidNo: 'exclude' | 'warning'; excludePaused: boolean; ranking: RankFactor[];
  quoteHours: number; remindHours: number; capacityStaleDays: number; askReminderHours: number; suggestSecond: boolean;
};
export type RatingRules = {
  ordersNeeded: number; windowMonths: number; recentBoost: number; recentDays: number; reviewRequestDays: number; warnBelow: number; warnMonths: number;
  brandsSeeStars: boolean; brandsSeeScore: boolean; factoriesSeeScore: boolean;
};
export type PlanRules = { trialDays: number; trialPlan: string; rollover: boolean };
export type AuditRetention = { years: 2 | 7 | 0 };
export type DataRetention = { closedAccountsDays: 30 | 90 | 365; orderYears: 7 | 10; aiLogMonths: 6 | 12 | 24 };
export type AiPrivacy = { feedbackSharingDefault: boolean; noTraining: boolean };
export type SettingsMap = {
  company: CompanySettings; account_defaults: AccountDefaults; sensitive_approvals: SensitiveApprovals; matching_rules: MatchingRules;
  factory_rating_rules: RatingRules; plan_rules: PlanRules; audit_retention: AuditRetention; data_retention: DataRetention; ai_privacy: AiPrivacy;
};
export type SettingKey = keyof SettingsMap;
export async function loadSetting<K extends SettingKey>(key: K): Promise<SettingsMap[K]> {
  const all = await rpc<Partial<SettingsMap>>('admin_settings_get', { p_keys: [key] });
  if (!all[key]) throw new Error('Settings could not be loaded');
  return all[key] as SettingsMap[K];
}
export async function saveSetting<K extends SettingKey>(key: K, value: Partial<SettingsMap[K]>): Promise<SettingsMap[K]> {
  const all = await rpc<Partial<SettingsMap>>('admin_settings_put', { p_key: key, p_value: value });
  return all[key] as SettingsMap[K];
}

/* ---------- workspace (existing) and currencies ---------- */
export type CurrencyOverview = { rates: Record<string, number> | null; rateDate: string | null; provider: string; error: string | null };
export const loadCurrencies = () => rpc<CurrencyOverview>('admin_currency_overview');

/* ---------- two-person approval ---------- */
export type Approval = {
  id: string; action: 'adjust_credits' | 'delete_account'; subject: string; subjectName: string; payload: { delta?: number }; reason: string;
  requestedBy: string; mine: boolean; requestedAt: string; status: 'pending' | 'approved' | 'declined' | 'cancelled' | 'done';
  decidedBy: string | null; decidedByMe: boolean; decidedAt: string | null;
};
export const loadApprovals = () => rpc<Approval[]>('admin_approvals');
export const decideApproval = (id: string, approve: boolean, note = '') => rpc<Approval[]>('admin_approval_decide', { p_id: id, p_approve: approve, p_note: note });
export const cancelApproval = (id: string) => rpc<Approval[]>('admin_approval_cancel', { p_id: id });

/* ---------- plans and AI credits ---------- */
/** The catalogue customers see on Credits & usage (billing_products) and the credit prices they are charged (ai_credit_policies). */
export type Plan = { id: string; name: string; priceCents: number; currency: string; credits: number; carryMonths: number; subscribers: number };
export type Topup = { id: string; credits: number; priceCents: number; currency: string; validMonths: number };
export type Coupon = { id: string; code: string; kind: 'percent' | 'free_months'; amount: number; months: number; plan: string | null; planId: string | null; endsOn: string | null; used: number };
export type CreditCost = { action: string; credits: number; dailyLimit: number; uses: number; avgCostUsd: number | null };
export type PaymentsMode = 'live' | 'test' | 'none';
export type PlansOverview = { plans: Plan[]; topups: Topup[]; coupons: Coupon[]; costs: CreditCost[]; paymentsMode: PaymentsMode; paymentsLive: boolean; charging: boolean };
export const loadPlans = () => rpc<PlansOverview>('admin_plans_overview');
export const savePlan = (plan: Partial<Plan>) => rpc<PlansOverview>('admin_plan_save', { p_plan: plan });
export const saveTopup = (credits: number, priceCents: number, currency = 'EUR') => rpc<PlansOverview>('admin_topup_save', { p_credits: credits, p_price_cents: priceCents, p_currency: currency });
export const saveCoupon = (coupon: { code: string; kind: Coupon['kind']; amount: number; months: number; planId?: string; endsOn?: string }) => rpc<PlansOverview>('admin_coupon_save', { p_coupon: coupon });
export const deletePlanItem = (kind: 'plan' | 'topup' | 'coupon', id: string) => rpc<PlansOverview>('admin_plan_item_delete', { p_kind: kind, p_id: id });
export const saveCreditCost = (action: string, credits: number) => rpc<PlansOverview>('admin_credit_cost_save', { p_action: action, p_credits: credits });

/* ---------- integrations ---------- */
export type IntegrationsV2 = { email: boolean; taskReminders: boolean; payments: boolean; paymentsMode: PaymentsMode; shipping: boolean; ai: boolean; aiSpendUsd: number; aiRequests: number; slack: boolean; whatsapp: boolean };
export const loadIntegrationsV2 = () => rpc<IntegrationsV2>('admin_integrations_overview');

/* ---------- audit log ---------- */
export type AuditKind = 'all' | 'settings' | 'security' | 'team' | 'accounts' | 'records';
export type AuditRowV2 = { id: string; action: string; kind: Exclude<AuditKind, 'all'>; record: string; actor_name: string; created_at: string; details: Record<string, unknown> };
export type AuditPageV2 = { total: number; page: number; pageSize: number; rows: AuditRowV2[]; people: { id: string; name: string }[] };
export type AuditQuery = { person: string | null; kind: AuditKind; search: string; days: 1 | 7 | 30 | 90 | 365 | 3650; page: number };
export const loadAudit = (q: AuditQuery, all = false) => rpc<AuditPageV2>('admin_audit_v2', {
  p_person: q.person, p_kind: q.kind, p_search: q.search, p_days: q.days, p_page: all ? 1 : q.page, p_page_size: all ? 5000 : 25,
});
const cell = (value: unknown) => { const text = value == null ? '' : typeof value === 'string' ? value : JSON.stringify(value); return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text; };
export function auditCsv(rows: AuditRowV2[], label: (action: string) => string): string {
  const head = ['When', 'Who', 'Action', 'On', 'Details'];
  return [head, ...rows.map(row => [row.created_at, row.actor_name, label(row.action), row.record, Object.keys(row.details ?? {}).length ? row.details : ''])]
    .map(line => line.map(cell).join(',')).join('\n');
}

/* ---------- data requests ---------- */
export type PrivacyRequest = { id: string; userId: string | null; who: string; kind: 'export' | 'delete'; note: string; requestedAt: string; dueOn: string; status: 'open' | 'in_progress' | 'done' | 'declined'; handledAt: string | null };
export const loadPrivacyRequests = () => rpc<PrivacyRequest[]>('admin_privacy_requests');
export const logPrivacyRequest = (userId: string, kind: 'export' | 'delete', note: string) => rpc<PrivacyRequest[]>('admin_privacy_request_log', { p_user: userId, p_kind: kind, p_note: note });
export const setPrivacyRequest = (id: string, status: PrivacyRequest['status']) => rpc<PrivacyRequest[]>('admin_privacy_request_set', { p_id: id, p_status: status });
export const exportPrivacyData = (id: string) => rpc<Record<string, unknown>>('admin_privacy_export', { p_id: id });

export function downloadFile(name: string, body: string, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const link = document.createElement('a');
  link.href = url; link.download = name; document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
