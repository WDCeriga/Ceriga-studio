import { getSupabase } from './supabaseClient';

/** Superadmin Settings data (supabase/migrations/20261208060000_superadmin_settings.sql). */
export type AdminProfile = { name: string; email: string; email_confirmed: boolean; language: string | null; timezone: string | null; password_changed_at: string | null };
export type AdminSession = { id: string; user_agent: string | null; ip: string | null; created_at: string; last_active_at: string; current: boolean };
export type WorkspaceSettings = { name: string; contactEmail: string; timezone: string; language: string; currency: string; updated_at?: string | null };
export type AuditRow = { id: string; action: string; kind: 'settings' | 'security' | 'team'; record: string; actor_name: string; created_at: string; details: Record<string, unknown> };
export type AuditPage = { total: number; page: number; pageSize: number; rows: AuditRow[] };
export type IntegrationsOverview = { email: boolean; taskReminders: boolean; payments: boolean; shipping: boolean };
export type SecurityEvent = 'change_password' | 'change_email' | 'enable_2fa' | 'disable_2fa' | 'sign_out_others' | 'unlink_google';

async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await getSupabase().rpc(name, args);
  if (error) throw error;
  return data as T;
}
export const loadAdminProfile = () => rpc<AdminProfile>('admin_my_profile');
export const saveAdminProfile = (name: string, timezone: string | null) => rpc<AdminProfile>('admin_my_profile_save', { p_name: name, p_timezone: timezone });
export const loadAdminSessions = () => rpc<AdminSession[]>('admin_my_sessions');
export const revokeAdminSession = (id: string) => rpc<AdminSession[]>('admin_revoke_session', { p_session: id });
export const recordSecurityEvent = (action: SecurityEvent) => rpc<null>('admin_record_security_event', { p_action: action });
export const loadWorkspaceSettings = () => rpc<WorkspaceSettings>('admin_workspace_settings');
export const saveWorkspaceSettings = (settings: WorkspaceSettings) => rpc<WorkspaceSettings>('admin_workspace_settings_save', { p_settings: settings });
export const loadAuditLog = (search: string, type: string, days: number, page: number) => rpc<AuditPage>('admin_settings_audit_log', { p_search: search, p_type: type, p_days: days, p_page: page });
export const loadIntegrations = () => rpc<IntegrationsOverview>('admin_integrations_overview');

/** "Chrome on Windows" from a user agent string. */
export function deviceLabel(agent?: string | null) {
  if (!agent) return '';
  const browser = /Edg\//.test(agent) ? 'Edge' : /OPR\//.test(agent) ? 'Opera' : /Firefox\//.test(agent) ? 'Firefox' : /Chrome\//.test(agent) ? 'Chrome' : /Safari\//.test(agent) ? 'Safari' : '';
  const system = /iPhone/.test(agent) ? 'iPhone' : /iPad/.test(agent) ? 'iPad' : /Android/.test(agent) ? 'Android' : /Windows/.test(agent) ? 'Windows' : /Mac OS X|Macintosh/.test(agent) ? 'macOS' : /Linux/.test(agent) ? 'Linux' : '';
  return browser && system ? `${browser} · ${system}` : browser || system || agent.slice(0, 60);
}
