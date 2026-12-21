import { ChatAddMenu, ChatDay, ChatMessageActions, ChatOrderPicker, ChatOrderReference, chatDayKey, chatTimestamp } from '../../components/chat/ChatTools';
import { useAuth } from '../../contexts/AuthContext';
import type { MessageOrder } from '../../lib/manufacturerMessageOrders';
import { activeLocale as cerigaLocale, translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { MessageImagePreview } from '../../components/MessageImagePreview';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { ArrowDown, ArrowLeft, Check, Download, X } from 'lucide-react';
import type { ChatAttachment, ChatMessage, ChatThread } from '../../data/superadminMock';
import {
  adminChatAssignees, adminChatDetails, listAdminChatMessages, listAdminChatThreads, markAdminThreadRead, sendAdminChatMessage, updateAdminChatThread,
  type InboxAssignee, type InboxDetails,
} from '../../lib/adminChatDb';
import { getAlibabaConnectionStatus, syncAlibabaInbox, type AlibabaConnectionStatus } from '../../lib/alibabaChat';
import { messageContacts, startSharedChat, subscribeChatUpdates, type MessageContact } from '../../lib/sharedMessages';
import './superadmin-messages.css';

/** Superadmin Messages (Figma "Superadmin · Refined" → Messages · Inbox, Order context, New message).
 *  Also carries the manufacturer inbox tools: order references, camera/photos/documents, drag and drop,
 *  edit/delete own messages, jump-to-new-messages, day separators and keyboard shortcuts. */
const t = cerigaTranslate;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
type Pending = ChatAttachment & { id: string };
type Filter = 'all' | 'unread' | 'mine';
type Contacts = 'all' | 'manufacturer' | 'alibaba';
type Draft = { text: string; attachments: Pending[]; order: MessageOrder | null };

export const orderCode = (id: string) => 'ORD-' + id.slice(0, 8).toUpperCase();
const errorText = (cause: unknown, fallback: string) => (cause as { message?: string } | null)?.message || fallback;
const isAlibaba = (thread?: ChatThread | null) => thread?.type === 'alibaba' || thread?.channel === 'alibaba';
const roleLabel = (thread: ChatThread) => t(isAlibaba(thread) ? 'adminMessages.alibaba' : thread.subtitle === 'Worker' ? 'adminMessages.worker' : 'adminMessages.manufacturer');
export function fileSize(bytes?: number) {
  if (bytes == null) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
/** Inbox time: minutes / hours today, "Yesterday", then a short date. */
export function listTime(iso?: string, now = new Date()) {
  if (!iso) return '';
  const date = new Date(iso), minutes = Math.floor((now.getTime() - date.getTime()) / 60000);
  if (minutes < 1) return t('adminMessages.justNow');
  if (minutes < 60) return t('adminMessages.minutesAgo', { count: minutes });
  if (date.toDateString() === now.toDateString()) return t('adminMessages.hoursAgo', { count: Math.floor(minutes / 60) });
  if (date.toDateString() === new Date(now.getTime() - 86_400_000).toDateString()) return t('adminMessages.yesterday');
  return date.toLocaleDateString(cerigaLocale(), { day: 'numeric', month: 'short' });
}
const shortTime = (iso: string) => new Date(iso).toLocaleTimeString(cerigaLocale(), { hour: '2-digit', minute: '2-digit' });
function newPending(files: File[], onReject: (message: string) => void): Pending[] {
  const accepted: Pending[] = [];
  for (const file of files) {
    if (file.size === 0 || file.size > MAX_FILE_BYTES) { onReject(t('adminMessages.fileTooLarge', { name: file.name })); continue; }
    accepted.push({ id: `pending-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, kind: file.type.startsWith('image/') ? 'image' : 'file', name: file.name, size: file.size, mimeType: file.type, url: URL.createObjectURL(file) });
  }
  return accepted;
}
const revoke = (files: { url?: string }[]) => files.forEach(file => { if (file.url?.startsWith('blob:')) try { URL.revokeObjectURL(file.url); } catch { /* ignore */ } });

export function SuperAdminMessages() {
  useCerigaTranslation();
  const { user } = useAuth();
  const requestedFactory = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('factory');
  // useState order is relied on by scripts/test-superadmin-messages-ui.mjs.
  const [threads, setThreads] = useState<ChatThread[]>([]);                  // 0
  const [loading, setLoading] = useState(true);                              // 1
  const [listError, setListError] = useState('');                            // 2
  const [active, setActive] = useState('');                                  // 3
  const [search, setSearch] = useState('');                                  // 4
  const [filter, setFilter] = useState<Filter>('all');                       // 5
  const [contacts, setContacts] = useState<Contacts>('all');                 // 6
  const [messages, setMessages] = useState<ChatMessage[]>([]);               // 7
  const [messagesLoading, setMessagesLoading] = useState(false);             // 8
  const [messageError, setMessageError] = useState('');                      // 9
  const [draft, setDraft] = useState('');                                    // 10
  const [pending, setPending] = useState<Pending[]>([]);                     // 11
  const [order, setOrder] = useState<MessageOrder | null>(null);             // 12
  const [sending, setSending] = useState(false);                             // 13
  const [syncing, setSyncing] = useState(false);                             // 14
  const [alibaba, setAlibaba] = useState<AlibabaConnectionStatus | null>(null); // 15
  const [composing, setComposing] = useState(!!requestedFactory);                        // 16
  const [details, setDetails] = useState<InboxDetails | null>(null);         // 17
  const [detailsError, setDetailsError] = useState('');                      // 18
  const [showDetails, setShowDetails] = useState(() => typeof window === 'undefined' || !window.matchMedia || window.matchMedia('(min-width: 1280px)').matches); // 19
  const [assignees, setAssignees] = useState<InboxAssignee[]>([]);           // 20
  const [chatOpen, setChatOpen] = useState(!!requestedFactory);                          // 21 (mobile: conversation instead of list)
  const [unseen, setUnseen] = useState(false);                               // 22
  const [dragging, setDragging] = useState(false);                           // 23
  const [reload, setReload] = useState(0);                                   // 24
  const [notice, setNotice] = useState('');                                  // 25
  const [leaveComposer, setLeaveComposer] = useState<string | null>(null);   // 26

  const sendLock = useRef(false), drafts = useRef<Record<string, Draft>>({}), pendingRef = useRef(pending), activeRef = useRef(active);
  const bottom = useRef<HTMLDivElement>(null), nearBottom = useRef(true), lastSeen = useRef(''), composerDirty = useRef(false);
  const initialFactory = useRef(requestedFactory);
  pendingRef.current = pending; activeRef.current = active;

  const thread = threads.find(item => item.id === active) || null;
  const alibabaThread = isAlibaba(thread);
  const unreadCount = threads.filter(item => item.unread > 0).length;
  const canSend = !!thread && !messagesLoading && (draft.trim().length > 0 || (!alibabaThread && (pending.length > 0 || !!order)));

  const refreshThreads = useCallback(async () => {
    try { const next = await listAdminChatThreads(); setThreads(next); setListError(''); setActive(previous => next.some(item => item.id === previous) ? previous : ''); }
    catch (cause) { setListError(errorText(cause, t('adminMessages.loadError'))); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    void refreshThreads();
    void getAlibabaConnectionStatus().then(setAlibaba, () => setAlibaba(null));
    return subscribeChatUpdates(() => { void refreshThreads(); });
  }, [refreshThreads]);
  useEffect(() => () => { revoke(pendingRef.current); Object.values(drafts.current).forEach(item => revoke(item.attachments)); }, []);

  useEffect(() => {
    if (!active) { setMessages([]); return; }
    let cancelled = false;
    const load = async () => {
      setMessagesLoading(true);
      try {
        const rows = await listAdminChatMessages(active);
        if (cancelled) return;
        setMessages(rows); setMessageError('');
        try { await markAdminThreadRead(active); if (!cancelled) setThreads(previous => previous.map(item => item.id === active ? { ...item, unread: 0 } : item)); }
        catch { if (!cancelled) setMessageError(t('adminMessages.readNotSaved')); }
      } catch (cause) { if (!cancelled) setMessageError(errorText(cause, t('adminMessages.conversationError'))); }
      finally { if (!cancelled) setMessagesLoading(false); }
    };
    void load();
    const stop = subscribeChatUpdates(() => { void load(); });
    return () => { cancelled = true; stop(); };
  }, [active, reload]);

  useEffect(() => {
    if (!active || !showDetails) return;
    let cancelled = false;
    void adminChatDetails(active).then(value => { if (!cancelled) { setDetails(value); setDetailsError(''); } }, cause => { if (!cancelled) setDetailsError(errorText(cause, t('adminMessages.detailsError'))); });
    return () => { cancelled = true; };
  }, [active, showDetails, reload, messages.length]);
  useEffect(() => {
    if (!showDetails || assignees.length) return;
    void adminChatAssignees().then(setAssignees, () => undefined);
  }, [showDetails, assignees.length]);

  useEffect(() => {
    const id = active + ':' + (messages.at(-1)?.id || '');
    if (nearBottom.current) { bottom.current?.scrollIntoView?.({ block: 'nearest' }); setUnseen(false); lastSeen.current = id; }
    else if (messages.length && lastSeen.current !== id) setUnseen(true);
  }, [active, messages.at(-1)?.id]);

  const q = search.trim().toLocaleLowerCase();
  const visible = threads.filter(item => {
    if (filter === 'unread' && item.unread === 0) return false;
    if (filter === 'mine' && (!user?.id || item.assignedTo !== user.id)) return false;
    if (contacts === 'manufacturer' && isAlibaba(item)) return false;
    if (contacts === 'alibaba' && !isAlibaba(item)) return false;
    if (!q) return true;
    return [item.name, item.lastMessage, item.topic, item.email, item.linkedOrderId && orderCode(item.linkedOrderId), item.linkedOrderId, roleLabel(item)]
      .some(value => value?.toLocaleLowerCase().includes(q));
  });
  const showAlibabaConnect = contacts === 'alibaba' && alibaba?.configured !== true && !threads.some(isAlibaba);

  function openThread(id: string) {
    if (sendLock.current) return;
    if (composing && composerDirty.current) { setLeaveComposer(id); return; }
    setComposing(false); composerDirty.current = false;
    if (id === active) { setChatOpen(true); return; }
    if (active) drafts.current[active] = { text: draft, attachments: pending, order };
    const saved = drafts.current[id];
    setDraft(saved?.text || ''); setPending(saved?.attachments || []); setOrder(saved?.order || null);
    setMessages([]); setMessageError(''); setDetails(null); setDetailsError(''); setNotice('');
    nearBottom.current = true; setUnseen(false); setChatOpen(true); setActive(id);
  }
  function startNew() {
    if (sendLock.current) return;
    if (active) drafts.current[active] = { text: draft, attachments: pending, order };
    setPending([]); setDraft(''); setOrder(null);
    initialFactory.current = null;
    setActive(''); setComposing(true); setChatOpen(true); setNotice('');
  }
  function addFiles(files: File[]) {
    if (!thread || alibabaThread || sendLock.current || !files.length) return;
    setMessageError('');
    const accepted = newPending(files, setMessageError);
    if (accepted.length) setPending(previous => [...previous, ...accepted]);
  }

  async function send() {
    if (!thread || !canSend || sendLock.current) return;
    sendLock.current = true; setSending(true); setMessageError('');
    const id = thread.id, body = draft.trim();
    try {
      const saved = await sendAdminChatMessage({
        threadId: id, body, channel: alibabaThread ? 'alibaba' : 'ceriga',
        attachments: alibabaThread || !pending.length ? undefined : pending.map(({ id: _id, ...rest }) => rest),
        ...(!alibabaThread && order ? { orderId: order.id } : {}),
      });
      if (activeRef.current === id) {
        setMessages(previous => previous.some(message => message.id === saved.id) ? previous : [...previous, saved]);
        setDraft(''); setOrder(null); revoke(pending); setPending([]); nearBottom.current = true;
      }
      delete drafts.current[id];
      setThreads(previous => previous.map(item => item.id === id ? { ...item, lastMessage: body.slice(0, 200) || t('adminMessages.attachment'), lastMessageAt: saved.createdAt, unread: 0 } : item));
    } catch (cause) { setMessageError(errorText(cause, t('adminMessages.sendError'))); }
    finally { sendLock.current = false; setSending(false); }
  }

  async function markUnread() {
    if (!thread || sending) return;
    try {
      await updateAdminChatThread(thread.id, 'mark_unread');
      drafts.current[thread.id] = { text: draft, attachments: pending, order };
      setDraft(''); setPending([]); setOrder(null);
      setActive(''); setChatOpen(false); setDetails(null);
      setThreads(previous => previous.map(item => item.id === thread.id ? { ...item, unread: Math.max(item.unread, 1) } : item));
    } catch (cause) { setMessageError(errorText(cause, t('adminMessages.genericError'))); }
  }

  async function changeThread(action: 'topic' | 'link_order' | 'assign', value: string | null) {
    if (!thread) return false;
    try {
      const next = await updateAdminChatThread(thread.id, action, value);
      setDetails(next); setDetailsError('');
      setThreads(previous => previous.map(item => item.id === thread.id ? { ...item, topic: next.topic, linkedOrderId: next.linked_order?.id ?? null, assignedTo: next.assignee?.user_id ?? null } : item));
      setNotice(t(action === 'assign' ? 'adminMessages.assigneeSaved' : action === 'topic' ? 'adminMessages.subjectSaved' : 'adminMessages.orderSaved'));
      return true;
    } catch (cause) { setDetailsError(errorText(cause, t('adminMessages.genericError'))); return false; }
  }

  async function syncAlibaba() {
    if (syncing) return;
    setSyncing(true); setNotice('');
    try {
      const status = await getAlibabaConnectionStatus(); setAlibaba(status);
      if (status.configured === false) { setListError(status.message || t('adminMessages.alibabaNotConnected')); return; }
      const result = await syncAlibabaInbox(); await refreshThreads();
      setNotice(t('adminMessages.alibabaSynced', { count: Number(result.conversations) }));
    } catch (cause) { setListError(errorText(cause, t('adminMessages.alibabaSyncError'))); }
    finally { setSyncing(false); }
  }

  const ownMessage = (message: ChatMessage) => !alibabaThread && !!user?.id && message.senderUserId === user.id;
  const author = (message: ChatMessage) => message.from === 'contact' ? (thread?.name || t('adminMessages.contact')) : ownMessage(message) ? t('adminMessages.youCeriga') : t('adminMessages.ceriga');

  return <div className={`sa-page am-page ${chatOpen ? 'am-show-chat' : 'am-show-list'}`}>
    <p className="sa-crumb">{t('adminMessages.crumb')}</p>
    <header className="sa-page-head am-head">
      <div><h1>{t('nav.messages')}</h1><p className="sa-page-sub">{t('adminMessages.subtitle')}</p></div>
      <div className="sa-page-actions">
        <button type="button" className="sa-btn sa-btn-secondary" disabled={loading} onClick={() => { setLoading(true); void refreshThreads(); setReload(value => value + 1); }}>{t('adminMessages.refresh')}</button>
        <button type="button" className="sa-btn sa-btn-secondary" disabled={syncing} onClick={() => void syncAlibaba()}>{syncing ? t('adminMessages.syncing') : t('adminMessages.syncAlibaba')}</button>
        <button type="button" className="sa-btn sa-btn-primary" disabled={sending} onClick={startNew}>{t('adminMessages.newMessage')}</button>
      </div>
    </header>
    {listError && <div role="alert" className="am-alert"><span>{cerigaTranslateLabel(listError)}</span><button type="button" className="sa-btn sa-btn-secondary" onClick={() => { setListError(''); void refreshThreads(); }}>{t('adminMessages.retry')}</button></div>}
    {notice && <p role="status" className="am-notice">{notice}</p>}

    <div className={`am-workspace ${showDetails && thread && !composing ? 'am-with-details' : ''}`}>
      <aside className="sa-panel am-inbox" aria-label={t('adminMessages.inbox')}>
        <h2>{t('adminMessages.inbox')}</h2>
        <input className="sa-input am-search" type="search" aria-label={t('adminMessages.search')} placeholder={t('adminMessages.search')} value={search} onChange={event => setSearch(event.target.value)} />
        <div className="am-filters">
          {(['all', 'unread', 'mine'] as const).map(id => <button key={id} type="button" className="am-chip" aria-pressed={filter === id} onClick={() => setFilter(id)}>
            {id === 'unread' ? t('adminMessages.unreadCount', { count: unreadCount }) : t(id === 'all' ? 'adminMessages.all' : 'adminMessages.mine')}</button>)}
          <select className="sa-input sa-select am-contacts" aria-label={t('adminMessages.contactType')} value={contacts} onChange={event => setContacts(event.target.value as Contacts)}>
            <option value="all">{t('adminMessages.allContacts')}</option>
            <option value="manufacturer">{t('adminMessages.manufacturers')}</option>
            <option value="alibaba">{t('adminMessages.alibaba')}</option>
          </select>
        </div>
        <div className="am-thread-list">
          {loading && !threads.length ? <p role="status" className="am-empty">{t('adminMessages.loading')}</p>
            : showAlibabaConnect ? <div className="am-empty"><strong>{t('adminMessages.alibabaConnectTitle')}</strong><p>{t('adminMessages.alibabaConnectHelp')}</p><button type="button" className="sa-btn sa-btn-secondary" disabled={syncing} onClick={() => void syncAlibaba()}>{t('adminMessages.checkConnection')}</button></div>
            : !visible.length ? <div className="am-empty"><p>{threads.length ? t('adminMessages.noMatches') : t('adminMessages.noConversations')}</p>{(q || filter !== 'all' || contacts !== 'all') && threads.length > 0 && <button type="button" className="sa-btn sa-btn-secondary" onClick={() => { setSearch(''); setFilter('all'); setContacts('all'); }}>{t('adminMessages.clearFilters')}</button>}</div>
            : visible.map(item => <button key={item.id} type="button" className="am-thread" aria-pressed={item.id === active && !composing} aria-label={t('adminMessages.openConversation', { name: item.name })} disabled={sending} onClick={() => openThread(item.id)}>
              <span className="am-thread-top"><strong>{item.name}</strong><time dateTime={item.lastMessageAt}>{listTime(item.lastMessageAt)}</time>{item.unread > 0 && <span className="am-dot" aria-label={t('adminMessages.unreadMessages', { count: item.unread })} />}</span>
              <span className="am-thread-meta">{[item.topic || roleLabel(item), item.linkedOrderId && orderCode(item.linkedOrderId)].filter(Boolean).join(' · ')}</span>
              <span className="am-thread-preview">{item.lastMessage === '[Message deleted]' ? t('chatTools.deleted') : item.lastMessage === 'No messages yet' ? t('adminMessages.noMessagesYet') : item.lastMessage}</span>
            </button>)}
        </div>
      </aside>

      <section className="sa-panel am-chat" aria-label={t('adminMessages.conversation')}>
        {composing ? <NewMessage initialFactory={initialFactory.current} onCancel={() => { composerDirty.current = false; setComposing(false); setChatOpen(false); }} onDirty={dirty => { composerDirty.current = dirty; }}
          onSent={async id => { composerDirty.current = false; setComposing(false); await refreshThreads(); setActive(id); setReload(value => value + 1); setNotice(t('adminMessages.sent')); }} />
          : thread ? <>
            <header className="am-chat-head">
              <button type="button" className="am-back" aria-label={t('adminMessages.back')} disabled={sending} onClick={() => { drafts.current[active] = { text: draft, attachments: pending, order }; setChatOpen(false); }}><ArrowLeft size={16} aria-hidden /></button>
              <div><h2>{thread.name}</h2><p>{[roleLabel(thread), thread.topic].filter(Boolean).join(' · ')}</p></div>
              <div className="am-chat-actions">
                <button type="button" className="sa-btn sa-btn-secondary" disabled={sending} onClick={() => void markUnread()}>{t('adminMessages.markUnread')}</button>
                <button type="button" className="sa-btn sa-btn-secondary" aria-pressed={showDetails} onClick={() => setShowDetails(value => !value)}>{t(showDetails ? 'adminMessages.hideDetails' : 'adminMessages.details')}</button>
              </div>
            </header>
            {messageError && <div role="alert" className="am-alert am-alert-inline"><span>{cerigaTranslateLabel(messageError)}</span><button type="button" className="sa-btn sa-btn-secondary" disabled={sending} onClick={() => setReload(value => value + 1)}>{t('adminMessages.retry')}</button></div>}
            <div className="am-history" role="log" aria-label={t('adminMessages.history')} aria-live="polite" aria-busy={messagesLoading} onScroll={event => { const el = event.currentTarget; nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; if (nearBottom.current) setUnseen(false); }}>
              {messagesLoading && !messages.length ? <p role="status" className="am-empty">{t('adminMessages.loadingConversation')}</p>
                : !messages.length ? (messageError ? null : <div className="am-empty"><strong>{t('adminMessages.noMessagesYet')}</strong><p>{t('adminMessages.startHelp')}</p></div>)
                : messages.map((message, index) => {
                  const own = ownMessage(message), outbound = message.from === 'ceriga', created = message.createdAt;
                  const separator = created && (index === 0 || !messages[index - 1].createdAt || chatDayKey(created) !== chatDayKey(messages[index - 1].createdAt!));
                  return <div key={message.id} className="am-entry">{separator && <ChatDay date={created!} />}
                    <div className={`am-message ${outbound ? 'am-out' : 'am-in'}`}>
                      <div className="am-message-meta"><span>{author(message)}</span><span aria-hidden> · </span>
                        <time dateTime={created} title={created ? new Date(created).toLocaleString(cerigaLocale()) : message.at}>{created ? shortTime(created) : message.at}</time>
                        {own && <Check size={11} aria-label={t('adminMessages.delivered')} />}
                        {message.editedAt && !message.deletedAt && <span className="chat-edited-marker">{t('chatTools.edited')}</span>}
                        {own && !message.deletedAt && created && <ChatMessageActions id={message.id} body={message.text} expected={message.editedAt || created} onChanged={() => { setReload(value => value + 1); void refreshThreads(); }} />}
                      </div>
                      <div className="am-bubble">
                        {message.deletedAt ? <p className="chat-deleted-message">{t('chatTools.deleted')}</p> : message.text.trim() && <p>{message.text}</p>}
                        {message.orderId && !message.deletedAt && <ChatOrderReference id={message.orderId} phase={message.orderPhase} admin />}
                      </div>
                      {!message.deletedAt && (message.attachments ?? []).map((file, i) => file.kind === 'image'
                        ? <MessageImagePreview key={i} appearance="light" url={file.url} name={file.name} className="am-file"><span><Download size={13} aria-hidden />{file.name}<small>{fileSize(file.size)}</small></span></MessageImagePreview>
                        : <a key={i} className="am-file" href={file.url} download={file.name} target="_blank" rel="noopener noreferrer"><Download size={13} aria-hidden />{file.name}<small>{fileSize(file.size)}</small></a>)}
                    </div>
                  </div>;
                })}
              <div ref={bottom} />
            </div>
            {unseen && <button type="button" className="am-jump" onClick={() => { nearBottom.current = true; setUnseen(false); bottom.current?.scrollIntoView?.({ behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? 'auto' : 'smooth', block: 'nearest' }); }}>{t('adminMessages.newMessagesBelow')}<ArrowDown size={12} aria-hidden /></button>}
            <form className={`am-composer ${dragging ? 'am-dragging' : ''}`} onSubmit={event => { event.preventDefault(); void send(); }}
              onDragOver={event => { if (alibabaThread) return; event.preventDefault(); if (!sending) setDragging(true); }}
              onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
              onDrop={event => { event.preventDefault(); setDragging(false); addFiles(Array.from(event.dataTransfer.files)); }}>
              {alibabaThread && <p className="am-hint">{t('adminMessages.alibabaTextOnly')}</p>}
              <textarea className="sa-input am-textarea" rows={3} aria-label={t('adminMessages.reply')} placeholder={t('adminMessages.replyTo', { name: thread.name })} value={draft} disabled={sending || messagesLoading}
                onChange={event => setDraft(event.target.value)}
                onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && !window.matchMedia?.('(pointer: coarse)')?.matches) { event.preventDefault(); void send(); } }} />
              {order && !alibabaThread && <div className="chat-pending-order"><ChatOrderReference id={order.id} phase={order.phase} admin pending /><button type="button" disabled={sending} aria-label={t('chatTools.removeOrder')} onClick={() => setOrder(null)}><X size={14} /></button></div>}
              {pending.length > 0 && !alibabaThread && <PendingFiles files={pending} disabled={sending} onRemove={id => setPending(previous => { revoke(previous.filter(file => file.id === id)); return previous.filter(file => file.id !== id); })} />}
              <div className="am-composer-foot">
                {!alibabaThread && <ChatAddMenu key={active} threadId={active} disabled={sending || messagesLoading} onFiles={addFiles} onOrder={setOrder} />}
                {!alibabaThread && <span className="am-hint">{t('adminMessages.fileLimit')}</span>}
                <details className="am-shortcuts"><summary aria-label={t('adminMessages.shortcuts')}>?</summary><p>{t('adminMessages.shortcutsHelp')}</p></details>
                <button type="submit" className="sa-btn sa-btn-primary am-send" disabled={!canSend || sending}>{sending ? t('adminMessages.sending') : t('adminMessages.send')}</button>
              </div>
            </form>
          </>
          : <div className="am-blank"><h2>{loading ? t('adminMessages.loading') : threads.length ? t('adminMessages.chooseConversation') : t('adminMessages.noConversations')}</h2><p>{t('adminMessages.blankHelp')}</p>
            {!loading && <button type="button" className="sa-btn sa-btn-primary" onClick={startNew}>{t('adminMessages.newMessage')}</button>}</div>}
      </section>

      {showDetails && thread && !composing && <DetailsPanel thread={thread} details={details} error={detailsError} assignees={assignees} meId={user?.id} onClose={() => setShowDetails(false)} onChange={changeThread} />}
    </div>

    <ConfirmDialog open={!!leaveComposer} onOpenChange={open => { if (!open) setLeaveComposer(null); }} title={t('adminMessages.discardTitle')} description={t('adminMessages.discardHelp')} confirmLabel={t('adminMessages.discard')} tone="danger"
      onConfirm={() => { const id = leaveComposer; composerDirty.current = false; setComposing(false); setLeaveComposer(null); if (id) openThread(id); }} />
  </div>;
}

function PendingFiles({ files, disabled, onRemove }: { files: Pending[]; disabled: boolean; onRemove: (id: string) => void }) {
  return <ul className="am-pending">{files.map(file => <li key={file.id}>
    {file.kind === 'image' ? <img src={file.url} alt="" /> : <span className="am-pending-icon" aria-hidden>{file.name.split('.').pop()?.slice(0, 4).toUpperCase()}</span>}
    <span><strong>{file.name}</strong><small>{fileSize(file.size)}</small></span>
    <button type="button" disabled={disabled} aria-label={t('adminMessages.removeFile', { name: file.name })} onClick={() => onRemove(file.id)}><X size={13} aria-hidden /></button>
  </li>)}</ul>;
}

/* ---------- Conversation details (Figma "Messages · Order context") ---------- */
export function DetailsPanel({ thread, details, error, assignees, meId, onClose, onChange }: {
  thread: ChatThread; details: InboxDetails | null; error: string; assignees: InboxAssignee[]; meId?: string;
  onClose: () => void; onChange: (action: 'topic' | 'link_order' | 'assign', value: string | null) => Promise<boolean>;
}) {
  const [subject, setSubject] = useState<string | null>(null), [busy, setBusy] = useState(false), [picker, setPicker] = useState(false);
  const alibaba = isAlibaba(thread), order = details?.linked_order;
  const run = async (action: 'topic' | 'link_order' | 'assign', value: string | null) => { setBusy(true); const ok = await onChange(action, value); setBusy(false); return ok; };
  const saveSubject = async (event: FormEvent) => { event.preventDefault(); if (subject !== null && await run('topic', subject)) setSubject(null); };
  return <aside className="sa-panel am-details" aria-label={t('adminMessages.detailsTitle')}>
    <header><h2>{t('adminMessages.detailsTitle')}</h2><button type="button" className="am-close" aria-label={t('adminMessages.hideDetails')} onClick={onClose}><X size={15} aria-hidden /></button></header>
    {error && <p role="alert" className="am-alert am-alert-inline">{cerigaTranslateLabel(error)}</p>}
    {!details ? !error && <p role="status" className="am-muted">{t('adminMessages.loadingDetails')}</p> : <>
      <dl>
        <div><dt>{t('adminMessages.contact')}</dt><dd>{details.contact?.name || thread.name}{details.contact?.company && details.contact.company !== details.contact.name && <small>{details.contact.company}</small>}</dd></div>
        {details.contact?.email && <div><dt>{t('adminMessages.email')}</dt><dd><a href={`mailto:${details.contact.email}`}>{details.contact.email}</a></dd></div>}
        {details.contact?.phone && <div><dt>{t('adminMessages.phone')}</dt><dd>{details.contact.phone}</dd></div>}
      </dl>
      {!alibaba && <>
        <section>
          <h3>{t('adminMessages.subject')}</h3>
          {subject === null ? <div className="am-row"><span>{details.topic || <span className="am-muted">{t('adminMessages.noSubject')}</span>}</span><button type="button" className="sa-btn sa-btn-secondary" disabled={busy} onClick={() => setSubject(details.topic || '')}>{t(details.topic ? 'adminMessages.edit' : 'adminMessages.addSubject')}</button></div>
            : <form className="am-subject-form" onSubmit={saveSubject}><input className="sa-input" aria-label={t('adminMessages.subject')} maxLength={120} value={subject} disabled={busy} onChange={event => setSubject(event.target.value)} autoFocus />
              <button type="submit" className="sa-btn sa-btn-primary" disabled={busy}>{t('adminMessages.save')}</button><button type="button" className="sa-btn sa-btn-secondary" disabled={busy} onClick={() => setSubject(null)}>{t('adminMessages.cancel')}</button></form>}
        </section>
        <section>
          <h3>{t('adminMessages.linkedOrder')}</h3>
          {order ? <>
            <p className="am-strong">{orderCode(order.id)} · {order.title}</p>
            {order.status && <p className="am-muted">{cerigaTranslateLabel(order.status)}</p>}
            <div className="am-actions"><Link className="sa-btn sa-btn-secondary" to={`/superadmin/orders/${order.id}`}>{t('adminMessages.openOrder')}</Link>
              <button type="button" className="sa-btn sa-btn-secondary" disabled={busy} onClick={() => setPicker(true)}>{t('adminMessages.changeOrder')}</button>
              <button type="button" className="am-link" disabled={busy} onClick={() => void run('link_order', null)}>{t('adminMessages.removeLink')}</button></div>
          </> : <><p className="am-muted">{t('adminMessages.noOrder')}</p><button type="button" className="sa-btn sa-btn-secondary" disabled={busy} onClick={() => setPicker(true)}>{t('adminMessages.linkOrder')}</button></>}
        </section>
      </>}
      <section>
        <h3>{t('adminMessages.assignment')}</h3>
        <p className="am-strong">{details.assignee?.name || <span className="am-muted">{t('adminMessages.unassigned')}</span>}</p>
        <select className="sa-input sa-select" aria-label={t('adminMessages.changeAssignee')} value={details.assignee?.user_id || ''} disabled={busy} onChange={event => void run('assign', event.target.value || null)}>
          <option value="">{t('adminMessages.unassigned')}</option>
          {assignees.map(person => <option key={person.user_id} value={person.user_id}>{person.user_id === meId ? t('adminMessages.meName', { name: person.name }) : person.name}</option>)}
        </select>
        {meId && details.assignee?.user_id !== meId && assignees.some(person => person.user_id === meId) && <button type="button" className="am-link" disabled={busy} onClick={() => void run('assign', meId)}>{t('adminMessages.assignToMe')}</button>}
      </section>
      <section>
        <h3>{t('adminMessages.attachments')}</h3>
        {details.attachments.length ? <ul className="am-attachments">{details.attachments.map((file, i) => <li key={i}><a href={file.url || undefined} target="_blank" rel="noopener noreferrer" download={file.name}>{file.name}</a><small>{[fileSize(file.size), listTime(file.created_at)].filter(Boolean).join(' · ')}</small></li>)}</ul>
          : <p className="am-muted">{t('adminMessages.noAttachments')}</p>}
      </section>
    </>}
    {picker && !alibaba && <ChatOrderPicker threadId={thread.id} open onClose={() => setPicker(false)} onSelect={selected => { setPicker(false); void run('link_order', selected.id); }} />}
  </aside>;
}

/* ---------- New message (Figma "Messages · New message") ---------- */
export function NewMessage({ onCancel, onSent, onDirty, initialFactory }: { initialFactory?: string | null; onCancel: () => void; onSent: (threadId: string) => void | Promise<void>; onDirty: (dirty: boolean) => void }) {
  // 0 contacts, 1 contactsError, 2 query, 3 recipient, 4 order, 5 subject, 6 body, 7 files, 8 busy, 9 error, 10 pickerThread, 11 pickerOpen
  const [people, setPeople] = useState<MessageContact[] | null>(null);
  const [peopleError, setPeopleError] = useState('');
  const [query, setQuery] = useState('');
  const [recipient, setRecipient] = useState<MessageContact | null>(null);
  const [order, setOrder] = useState<MessageOrder | null>(null);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<Pending[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [pickerThread, setPickerThread] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null), filesRef = useRef(files);
  filesRef.current = files;
  useEffect(() => { void messageContacts(initialFactory).then(contacts => {
    setPeople(contacts);
    if (initialFactory) setRecipient(contacts.find(contact => contact.id === initialFactory) ?? null);
  }, cause => { setPeople([]); setPeopleError(errorText(cause, t('adminMessages.contactsError'))); }); }, [initialFactory]);
  useEffect(() => () => revoke(filesRef.current), []);
  useEffect(() => { onDirty(!!(recipient || subject.trim() || body.trim() || files.length || order)); }, [recipient, subject, body, files.length, order, onDirty]);
  const matches = (people ?? []).filter(person => !query.trim() || person.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).slice(0, 8);
  const ready = !!recipient && (body.trim().length > 0 || files.length > 0) && !busy;

  async function chooseOrder() {
    if (!recipient || busy) return;
    setBusy(true); setError('');
    try { setPickerThread(pickerThread || await startSharedChat(recipient.id)); setPickerOpen(true); } catch (cause) { setError(errorText(cause, t('adminMessages.genericError'))); } finally { setBusy(false); }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready || !recipient) return;
    setBusy(true); setError('');
    try {
      const threadId = pickerThread || await startSharedChat(recipient.id);
      if (!threadId) throw new Error(t('adminMessages.notConfirmed'));
      if (subject.trim()) await updateAdminChatThread(threadId, 'topic', subject.trim());
      if (order) await updateAdminChatThread(threadId, 'link_order', order.id);
      await sendAdminChatMessage({ threadId, body: body.trim(), attachments: files.length ? files.map(({ id: _id, ...rest }) => rest) : undefined, ...(order ? { orderId: order.id } : {}) });
      revoke(files); setFiles([]); onDirty(false);
      await onSent(threadId);
    } catch (cause) { setError(errorText(cause, t('adminMessages.sendError'))); setBusy(false); }
  }

  return <form className="am-new" onSubmit={submit}>
    <h2>{t('adminMessages.newMessageTitle')}</h2>
    {error && <p role="alert" className="am-alert am-alert-inline">{cerigaTranslateLabel(error)}</p>}
    <label className="am-field"><span>{t('adminMessages.recipient')}</span>
      {recipient ? <span className="am-selected"><strong>{recipient.name}</strong><button type="button" className="am-link" disabled={busy} onClick={() => { setRecipient(null); setOrder(null); setPickerThread(''); }}>{t('adminMessages.change')}</button></span>
        : <input className="sa-input" type="search" aria-label={t('adminMessages.recipient')} placeholder={t('adminMessages.searchRecipients')} value={query} disabled={busy} onChange={event => setQuery(event.target.value)} />}
    </label>
    {!recipient && <div className="am-recipients">{people === null ? <p role="status" className="am-muted">{t('adminMessages.loadingContacts')}</p>
      : peopleError ? <p role="alert" className="am-muted">{cerigaTranslateLabel(peopleError)}</p>
      : matches.length ? <ul>{matches.map(person => <li key={person.id}><button type="button" onClick={() => { setRecipient(person); setQuery(''); }}><strong>{person.name}</strong><small>{t('adminMessages.manufacturer')}</small></button></li>)}</ul>
      : <p className="am-muted">{t('adminMessages.noRecipients')}</p>}</div>}
    <div className="am-field"><span>{t('adminMessages.linkedRecord')}</span>
      {order ? <span className="am-selected"><strong>{orderCode(order.id)} · {order.title}</strong><button type="button" className="am-link" disabled={busy} onClick={() => setOrder(null)}>{t('adminMessages.removeLink')}</button></span>
        : <button type="button" className="sa-input am-picker-button" disabled={!recipient || busy} onClick={() => void chooseOrder()}>{recipient ? t('adminMessages.searchOrders') : t('adminMessages.chooseRecipientFirst')}</button>}
    </div>
    <label className="am-field"><span>{t('adminMessages.subject')}</span><input className="sa-input" maxLength={120} placeholder={t('adminMessages.subjectPlaceholder')} value={subject} disabled={busy} onChange={event => setSubject(event.target.value)} /></label>
    <label className="am-field"><span>{t('adminMessages.message')}</span><textarea className="sa-input am-textarea" rows={6} placeholder={t('adminMessages.messagePlaceholder')} value={body} disabled={busy} onChange={event => setBody(event.target.value)} /></label>
    {files.length > 0 && <PendingFiles files={files} disabled={busy} onRemove={id => setFiles(previous => { revoke(previous.filter(file => file.id === id)); return previous.filter(file => file.id !== id); })} />}
    <input ref={fileInput} type="file" multiple hidden className="sr-only" tabIndex={-1} aria-label={t('adminMessages.attachFile')} onChange={event => { const chosen = Array.from(event.target.files ?? []); event.target.value = ''; const accepted = newPending(chosen, setError); if (accepted.length) setFiles(previous => [...previous, ...accepted]); }} />
    <div><button type="button" className="sa-btn sa-btn-secondary" disabled={busy} onClick={() => fileInput.current?.click()}>{t('adminMessages.attachFile')}</button></div>
    <footer className="am-new-foot"><p>{t('adminMessages.recipientOnly')}</p>
      <button type="button" className="sa-btn sa-btn-secondary" disabled={busy} onClick={onCancel}>{t('adminMessages.cancel')}</button>
      <button type="submit" className="sa-btn sa-btn-primary" disabled={!ready}>{busy ? t('adminMessages.sending') : t('adminMessages.sendMessage')}</button></footer>
    {pickerThread && <ChatOrderPicker threadId={pickerThread} open={pickerOpen} onClose={() => setPickerOpen(false)} onSelect={selected => { setOrder(selected); setPickerOpen(false); }} />}
  </form>;
}
