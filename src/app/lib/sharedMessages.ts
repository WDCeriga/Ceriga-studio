import{privateAssetUrl}from './privateAssetUrls';
import { getSupabase } from './supabaseClient';
import type { ChatAttachment } from '../data/superadminMock';

export type MessageContact = { id: string; name: string; role: string };
export type SharedThread = { id: string; participant_user_id: string; recipient_user_id: string | null; subject: string; last_message: string; last_message_at: string };
export type SharedMessage = { id: string; sender: string; sender_user_id: string | null; body: string; created_at: string; attachments: ChatAttachment[]; order_id?: string | null; order_phase?: 'quotation' | 'production' | null; edited_at?: string | null; deleted_at?: string | null };
export async function messageContacts(factoryId?:string|null): Promise<MessageContact[]> {
  const { data, error } = await getSupabase().rpc('chat_contacts');
  if (error) throw error;
  // Only enrich an existing authorised contact. Factory names can differ from account names.
  if (factoryId && data?.some((contact:MessageContact) => contact.id===factoryId)) {
    const result=await getSupabase().from('manufacturer_profiles').select('factory_name').eq('user_id',factoryId).maybeSingle();
    if(result.error) throw result.error;
    const name=result.data?.factory_name;
    if(name) return data.map((contact:MessageContact)=>contact.id===factoryId && name!==contact.name
      ? {...contact,name:name+' · '+contact.name} : contact);
  }
  return data || [];
}
export async function sharedThreads(): Promise<SharedThread[]> {
  const { data, error } = await getSupabase().from('admin_chat_threads').select('*').eq('channel', 'ceriga').order('last_message_at', { ascending: false });
  if (error) throw error;
  return (data || []).filter(row => row.recipient_user_id === null && row.participant_type === 'manufacturer');
}
export async function startSharedChat(recipientId: string): Promise<string> {
  const { data, error } = await getSupabase().rpc('start_chat', { p_recipient: recipientId === 'support' ? null : recipientId });
  if (error) throw error;
  return data;
}
export async function persistChatAttachments(threadId: string, attachments: ChatAttachment[]): Promise<ChatAttachment[]> {
  return Promise.all(attachments.map(async attachment => {
    if (!attachment.url.startsWith('blob:')) return attachment;
    const blob = await (await fetch(attachment.url)).blob();
    if (blob.size > 10 * 1024 * 1024) throw new Error('Attachments must be smaller than 10 MB');
    const path = `${threadId}/${crypto.randomUUID()}/${attachment.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const { error } = await getSupabase().storage.from('chat-attachments').upload(path, blob, { contentType: attachment.mimeType || blob.type || 'application/octet-stream' });
    if (error) throw error;
    return { ...attachment, url: '', storagePath: path };
  }));
}
export async function resolveChatAttachments(attachments: ChatAttachment[] = []): Promise<ChatAttachment[]> {
  return Promise.all(attachments.map(async attachment => {
    if (!attachment.storagePath) return attachment;
    return { ...attachment, url: await privateAssetUrl('chat-attachments',attachment.storagePath,3600) };
  }));
}
export async function sharedMessages(threadId: string): Promise<SharedMessage[]> {
  const { data, error } = await getSupabase().from('admin_chat_messages').select('*').eq('thread_id', threadId).order('created_at', { ascending: true });
  if (error) throw error;
  return Promise.all((data || []).map(async message => ({ ...message, attachments: await resolveChatAttachments(message.attachments || []) })));
}
export async function sendSharedMessage(threadId: string, body: string, attachments: ChatAttachment[] = [], orderId?: string): Promise<void> {
  if (!body.trim() && !attachments.length && !orderId) return;
  const { data: { user }, error: authError } = await getSupabase().auth.getUser();
  if (authError || !user) throw new Error('Sign in to send messages');
  const savedAttachments = await persistChatAttachments(threadId, attachments);
  const { error } = await getSupabase().from('admin_chat_messages').insert({ thread_id: threadId, sender: 'participant', sender_user_id: user.id, body: body.trim(), attachments: savedAttachments, ...(orderId ? { order_id: orderId } : {}) });
  if (error) throw error;
}
export function subscribeChatUpdates(refresh: () => void): () => void {
  const client = getSupabase();
  const channel = client.channel(`messages-${crypto.randomUUID()}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'admin_chat_threads' }, refresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'admin_chat_messages' }, refresh).subscribe();
  const timer = window.setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 10000);
  const onFocus = () => refresh();
  window.addEventListener('focus', onFocus);
  return () => { window.clearInterval(timer); window.removeEventListener('focus', onFocus); void client.removeChannel(channel); };
}

export async function changeChatMessage(id: string, action: 'edit' | 'delete', expected: string, body?: string): Promise<void> {
  const { data, error } = await getSupabase().rpc('change_chat_message', { p_message: id, p_action: action, p_body: body ?? null, p_expected: expected });
  if (error) throw error;
  if (data !== id) throw new Error('The message change was not confirmed. Please retry.');
}
