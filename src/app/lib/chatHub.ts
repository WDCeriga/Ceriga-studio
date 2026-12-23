import { getSupabase } from './supabaseClient';
import { persistChatAttachments, resolveChatAttachments } from './sharedMessages';
import type { ChatAttachment } from '../data/superadminMock';

/** Messages redesign data (Figma "Messages · Redesign"): every call goes to the app's own database. */
export type HubSection = 'announcements' | 'ceriga' | 'team' | 'view' | 'factories' | 'ceriga_team' | 'direct' | 'alibaba';
export type HubThread = {
  id: string; channel: 'ceriga' | 'alibaba' | 'team' | 'announcement'; scope: 'ceriga' | 'factory' | 'cross' | null; is_group: boolean;
  section: HubSection; title: string | null; other_id: string | null; factory_id: string | null; factory_name: string | null; member_count: number;
  last_message: string | null; last_message_at: string; last_sender: string | null; unread: number; starred: boolean; archived: boolean; muted: boolean;
  view_only: boolean; assigned_to: string | null; topic: string | null; linked_order_id: string | null;
};
export type HubSettings = { auto_translate: boolean; rules: Record<string, boolean>; notice: string | null; superadmin_read_team: boolean; factory_admin_read_team: boolean };
export type HubList = { threads: HubThread[]; factory_id: string | null; is_superadmin: boolean; is_factory_admin: boolean; settings: HubSettings };
export type HubPerson = { id: string; name: string; group: 'ceriga' | 'factory'; role: string | null; lang: string | null; is_you: boolean };
export type HubInfo = {
  can_post: boolean; is_member: boolean; channel: HubThread['channel']; scope: HubThread['scope']; is_group: boolean; title: string | null;
  factory_id: string | null; factory_name: string | null; people: HubPerson[]; authors: Record<string, string>;
  handover: { name: string; starts_on: string; ends_on: string; cover: string | null } | null;
  reads: { id: string; name: string; at: string }[]; audit: { name: string; at: string }[] | null; notice: string | null; admins_can_read: boolean; auto_translate: boolean;
};
export type HubMessage = {
  id: string; thread_id: string; sender: 'admin' | 'participant'; sender_user_id: string | null; body: string; attachments: ChatAttachment[];
  created_at: string; edited_at: string | null; deleted_at: string | null; order_id: string | null; order_phase: 'quotation' | 'production' | null;
  lang: string | null; pinned_at: string | null; audience: { type: string; country?: string | null; factory_ids: string[] } | null;
};
export type HubContact = { id: string; name: string; factory_id?: string; factory_name?: string; country?: string | null };
export type HubPeople = { ceriga: HubContact[]; team?: HubContact[]; factories?: HubContact[]; factory_people?: HubContact[] };
export type AnnouncementStats = {
  messages: { id: string; people: number; seen: number; factories: number; factories_seen: number }[];
  unread_factories: { id: string; name: string; seen: number; people: number }[]; latest_id?: string | null; latest_at?: string | null;
};
export type Audience = { type: 'all' } | { type: 'country'; country: string } | { type: 'factories'; ids: string[] };
export type QuickReply = { id: string; body: string; sort: number };
export type AwayEntry = { user_id: string; starts_on: string; ends_on: string; cover_user_id: string | null };
export type ChatSettingsRow = HubSettings & { retention_years: 1 | 3 | 7 };

async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await getSupabase().rpc(name, args);
  if (error) throw error;
  return data as T;
}
export const listChats = () => rpc<HubList>('chat_list');
export const chatInfo = (thread: string) => rpc<HubInfo>('chat_info', { p_thread: thread });
export const markChatRead = (thread: string) => rpc<void>('chat_mark_read', { p_thread: thread });
export const logChatView = (thread: string) => rpc<void>('chat_log_view', { p_thread: thread });
export const setChatState = (thread: string, field: 'starred' | 'archived' | 'muted' | 'marked_unread', value: boolean) => rpc<void>('chat_set_state', { p_thread: thread, p_field: field, p_value: value });
export const chatPeople = () => rpc<HubPeople>('chat_people');
export const startTeamChat = (members: string[], title: string | null, group: boolean) => rpc<string>('chat_start', { p_members: members, p_title: title, p_group: group });
export const addChatMember = (thread: string, user: string) => rpc<void>('chat_add_member', { p_thread: thread, p_user: user });
export const pinChatMessage = (message: string, pinned: boolean) => rpc<void>('chat_pin_message', { p_message: message, p_pinned: pinned });
export const announcementThread = () => rpc<string>('chat_announcement_thread');
export const announcementStats = () => rpc<AnnouncementStats>('chat_announcement_stats');
export const nudgeFactories = (ids: string[]) => rpc<number>('chat_nudge_factories', { p_factories: ids });

const MESSAGE_FIELDS = 'id,thread_id,sender,sender_user_id,body,attachments,created_at,edited_at,deleted_at,order_id,order_phase,lang,pinned_at,audience';
export async function chatMessages(thread: string): Promise<HubMessage[]> {
  const { data, error } = await getSupabase().from('admin_chat_messages').select(MESSAGE_FIELDS).eq('thread_id', thread).order('created_at', { ascending: true }).limit(500);
  if (error) throw error;
  return Promise.all(((data ?? []) as HubMessage[]).map(async message => ({ ...message, attachments: await resolveChatAttachments(message.attachments || []) })));
}
export async function sendChatMessage(thread: string, admin: boolean, body: string, attachments: ChatAttachment[] = [], orderId?: string | null): Promise<void> {
  if (!body.trim() && !attachments.length && !orderId) return;
  const { data: { user }, error: authError } = await getSupabase().auth.getUser();
  if (authError || !user) throw new Error('Sign in to send messages');
  const saved = await persistChatAttachments(thread, attachments);
  const { error } = await getSupabase().from('admin_chat_messages').insert({
    thread_id: thread, sender: admin ? 'admin' : 'participant', sender_user_id: user.id, body: body.trim(), attachments: saved, ...(orderId ? { order_id: orderId } : {}),
  });
  if (error) throw error;
}
export async function postAnnouncement(body: string, attachments: ChatAttachment[], audience: Audience): Promise<string> {
  const thread = await announcementThread();
  const saved = await persistChatAttachments(thread, attachments);
  return rpc<string>('chat_post_announcement', { p_body: body.trim(), p_attachments: saved, p_audience: audience });
}
/** Message bodies the reader can see that match the words typed in the search box. */
export async function searchChatMessages(query: string): Promise<{ thread_id: string; body: string }[]> {
  const words = query.trim().replace(/[%_,()]/g, ' ').trim();
  if (words.length < 2) return [];
  const { data, error } = await getSupabase().from('admin_chat_messages').select('thread_id,body').ilike('body', `%${words}%`).is('deleted_at', null).order('created_at', { ascending: false }).limit(40);
  if (error) throw error;
  return (data ?? []) as { thread_id: string; body: string }[];
}

/* ---------- Message settings (superadmin) ---------- */
export async function loadChatSettings(): Promise<ChatSettingsRow> {
  const { data, error } = await getSupabase().from('chat_settings').select('rules,superadmin_read_team,factory_admin_read_team,notice,auto_translate,retention_years').eq('id', 1).single();
  if (error) throw error;
  return data as ChatSettingsRow;
}
export async function saveChatSettings(patch: Partial<ChatSettingsRow>): Promise<ChatSettingsRow> {
  const { data: { user } } = await getSupabase().auth.getUser();
  const { data, error } = await getSupabase().from('chat_settings').update({ ...patch, updated_at: new Date().toISOString(), updated_by: user?.id ?? null }).eq('id', 1)
    .select('rules,superadmin_read_team,factory_admin_read_team,notice,auto_translate,retention_years').single();
  if (error) throw error;
  return data as ChatSettingsRow;
}
export async function listQuickReplies(): Promise<QuickReply[]> {
  const { data, error } = await getSupabase().from('chat_quick_replies').select('id,body,sort').order('sort').order('created_at');
  if (error) throw error;
  return (data ?? []) as QuickReply[];
}
export async function saveQuickReply(id: string | null, body: string, sort = 0): Promise<void> {
  const text = body.trim();
  if (!text) throw new Error('Write the quick reply');
  const { data: { user } } = await getSupabase().auth.getUser();
  const { error } = id ? await getSupabase().from('chat_quick_replies').update({ body: text }).eq('id', id)
    : await getSupabase().from('chat_quick_replies').insert({ body: text, sort, created_by: user?.id ?? null });
  if (error) throw error;
}
export async function deleteQuickReply(id: string): Promise<void> {
  const { error } = await getSupabase().from('chat_quick_replies').delete().eq('id', id);
  if (error) throw error;
}
export async function listAway(): Promise<AwayEntry[]> {
  const { data, error } = await getSupabase().from('chat_away').select('user_id,starts_on,ends_on,cover_user_id');
  if (error) throw error;
  return (data ?? []) as AwayEntry[];
}
export async function saveAway(entry: AwayEntry): Promise<void> {
  if (!entry.starts_on || !entry.ends_on) throw new Error('Choose the first and last day away');
  if (entry.ends_on < entry.starts_on) throw new Error('The last day must be on or after the first day');
  const { error } = await getSupabase().from('chat_away').upsert({ ...entry, updated_at: new Date().toISOString() });
  if (error) throw error;
}
export async function clearAway(user: string): Promise<void> {
  const { error } = await getSupabase().from('chat_away').delete().eq('user_id', user);
  if (error) throw error;
}
