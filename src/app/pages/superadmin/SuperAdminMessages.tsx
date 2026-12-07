import { ChatAddMenu, ChatMessageActions, ChatOrderReference, ChatDay, chatDayKey, chatTimestamp } from '../../components/chat/ChatTools';
import { useAuth } from '../../contexts/AuthContext';
import type { MessageOrder } from '../../lib/manufacturerMessageOrders';
import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { MessageImagePreview } from '../../components/MessageImagePreview';
import './superadmin-messages.css';
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowLeft,
  Factory,
  FileText,
  Globe2,
  ImagePlus,
  MessageSquare,
  Paperclip,
  RefreshCw,
  Search,
  Send,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import type { ChatAttachment, ChatMessage, ChatThread } from '../../data/superadminMock';
import {
  createAdminChatThread,
  listAdminChatMessages,
  listAdminChatThreads,
  markAdminThreadRead,
  sendAdminChatMessage,
} from '../../lib/adminChatDb';
import {
  getAlibabaConnectionStatus,
  syncAlibabaInbox,
  type AlibabaConnectionStatus,
} from '../../lib/alibabaChat';
import { useSuperadminData } from '../../hooks/useSuperadminData';
import { subscribeChatUpdates } from '../../lib/sharedMessages';
import { PageLoadingFallback } from '../../components/PageLoadingFallback';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { ScrollArea } from '../../components/ui/scroll-area';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import { cn } from '../../components/ui/utils';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif';
const FILE_ACCEPT =
  '.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.zip,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/plain,application/zip';

type PendingAttachment = ChatAttachment & { id: string };
type ChannelFilter = 'all' | 'manufacturer' | 'alibaba';

function chatErrorMessage(error: unknown, fallback: string) {
  return (error as { message?: string } | null)?.message || fallback;
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
}

function threadRoleLabel(thread: ChatThread) {
  if (thread.subtitle === 'Worker') return 'Worker';
  if (thread.type === 'alibaba') return 'Alibaba';
  return thread.type === 'manufacturer' ? 'Manufacturer' : 'Brand';
}

function threadAccent(thread: ChatThread) {
  if (thread.type === 'alibaba') return '#ff6a00';
  return thread.type === 'manufacturer' ? '#f59e0b' : '#38bdf8';
}

function revokeBlobUrl(url?: string) {
  if (url?.startsWith('blob:')) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      /* ignore */
    }
  }
}

function formatFileSize(bytes?: number) {
  if (bytes == null) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function ThreadAvatar({ thread, size = 'md' }: { thread: ChatThread; size?: 'sm' | 'md' }) {
  const accent = threadAccent(thread);
  const dim = size === 'sm' ? 'h-10 w-10 text-xs' : 'h-11 w-11 text-sm';

  return (
    <div
      className={cn(
        'messages-avatar relative flex shrink-0 items-center justify-center rounded-full border font-semibold text-white',
        dim,
      )}
      style={{
        borderColor: `${accent}44`,
        background: `linear-gradient(145deg, ${accent}22 0%, rgba(0,0,0,0.45) 100%)`,
      }}
    >
      {initials(thread.name)}
      <span
        className={cn(
          'absolute -bottom-0.5 -right-0.5 flex items-center justify-center rounded-full border border-[#111113] bg-[#111113]',
          size === 'sm' ? 'h-4 w-4' : 'h-5 w-5',
        )}
      >
        {thread.type === 'alibaba' ? (
          <Globe2 className={cn('text-orange-300', size === 'sm' ? 'h-2.5 w-2.5' : 'h-3 w-3')} />
        ) : thread.type === 'manufacturer' ? (
          <Factory className={cn('text-amber-300', size === 'sm' ? 'h-2.5 w-2.5' : 'h-3 w-3')} />
        ) : (
          <User className={cn('text-sky-300', size === 'sm' ? 'h-2.5 w-2.5' : 'h-3 w-3')} />
        )}
      </span>
    </div>
  );
}

function AttachmentPreview({
  attachment,
  outbound,
}: {
  attachment: ChatAttachment;
  outbound: boolean;
}) {
  if (attachment.kind === 'image') {
    return (
      <MessageImagePreview
        url={attachment.url}
        name={attachment.name}
        className="block overflow-hidden rounded-lg border border-white/15"
        imageClassName="max-h-52 w-full max-w-[16rem] object-cover"
      />
    );
  }

  return (
    <a
      href={attachment.url}
      download={attachment.name}
      className={cn(
        'flex items-center gap-2.5 rounded-lg border px-3 py-2.5 transition hover:bg-white/[0.06]',
        outbound ? 'border-white/20 bg-black/15' : 'border-[#252528] bg-black/25',
      )}
    >
      <span
        className={cn(
          'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
          outbound ? 'bg-white/10' : 'bg-white/[0.06]',
        )}
      >
        <FileText className="h-4 w-4 text-white/70" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-white">{attachment.name}</span>
        {attachment.size != null ? (
          <span className="text-[10px] text-white/40">{formatFileSize(attachment.size)}</span>
        ) : null}
      </span>
    </a>
  );
}

function MessageBubble({ message, own, onChanged }: { message: ChatMessage; own?: boolean; onChanged: () => void }) {
  const outbound = message.from === 'ceriga';
  const hasText = !message.deletedAt && message.text.trim().length > 0;
  const attachments = message.deletedAt ? [] : message.attachments ?? [];

  return (
    <div className={cn('flex', outbound ? 'justify-end' : 'justify-start')}>
      <div
        className={cn(
          'messages-bubble '+(outbound?'messages-outbound ':'messages-inbound ')+'max-w-[min(100%,28rem)] px-3.5 py-2.5 text-sm leading-relaxed shadow-sm',
          outbound
            ? 'rounded-2xl rounded-br-md bg-gradient-to-br from-[#CC2D24] to-[#a8241c] text-white'
            : 'rounded-2xl rounded-bl-md border border-[#252528] bg-[#161618] text-white/90',
        )}
      >
        {attachments.length > 0 ? (
          <div className={cn('space-y-2', hasText && 'mb-2')}>
            {attachments.map((attachment, index) => (
              <AttachmentPreview
                key={`${message.id}-att-${index}`}
                attachment={attachment}
                outbound={outbound}
              />
            ))}
          </div>
        ) : null}
        {message.deletedAt ? <p className="chat-deleted-message">{cerigaTranslate('chatTools.deleted')}</p> : hasText ? <p>{message.text}</p> : null}
        {message.orderId && !message.deletedAt && <ChatOrderReference id={message.orderId} phase={message.orderPhase} admin />}
        <div className="chat-message-tools">
        <time dateTime={message.createdAt} title={message.createdAt ? new Date(message.createdAt).toLocaleString() : message.at}
          className={cn(
            'mt-1.5 block text-[10px] tabular-nums',
            outbound ? 'text-white/55' : 'text-white/35',
          )}
        >
          {message.createdAt ? chatTimestamp(message.createdAt) : message.at}
        </time>{message.editedAt && !message.deletedAt && <span className="chat-edited-marker">{cerigaTranslate('chatTools.edited')}</span>}{own && !message.deletedAt && message.createdAt && <ChatMessageActions id={message.id} body={message.text} expected={message.editedAt || message.createdAt} onChanged={onChanged} />}</div>
      </div>
    </div>
  );
}

export function SuperAdminMessages() {
  useCerigaTranslation();
  const { user } = useAuth();

  const { manufacturerList } = useSuperadminData({scope:'manufacturers'});
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState('');
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>('all');
  const [draft, setDraft] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [alibabaStatus, setAlibabaStatus] = useState<AlibabaConnectionStatus | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [newQuery, setNewQuery] = useState('');
  const [creatingConversation, setCreatingConversation] = useState(false);
  const [conversationError, setConversationError] = useState<string | null>(null);
  const [listError,setListError]=useState(''),[messageError,setMessageError]=useState(''),[mobileConversation,setMobileConversation]=useState(false),[unreadOnly,setUnreadOnly]=useState(false),[messageReload,setMessageReload]=useState(0);
  const sendLock=useRef(false),createLock=useRef(false),draftsRef=useRef<Record<string,{text:string;attachments:PendingAttachment[];order?:MessageOrder|null}>>({});
  const [order, setOrder] = useState<MessageOrder | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingRef = useRef(pendingAttachments);

  const thread = threads.find((t) => t.id === active);
  const isAlibabaThread = thread?.type === 'alibaba' || thread?.channel === 'alibaba';
  const totalUnread = threads.reduce((sum, t) => sum + t.unread, 0);
  const canSend =
    draft.trim().length > 0 || (!isAlibabaThread && (pendingAttachments.length > 0 || !!order));
  const alibabaConfigured = alibabaStatus?.configured === true;

  const refreshThreads = useCallback(async () => {
    try {
      const next = await listAdminChatThreads();
      setThreads(next);setListError('');
      setActive((prev) => {
        if (prev && next.some((t) => t.id === prev)) return prev;
        return '';
      });
    } catch (err) {
      setListError(chatErrorMessage(err, 'Failed to load conversations'));
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshAlibabaStatus = useCallback(async () => {
    try{const status = await getAlibabaConnectionStatus();setAlibabaStatus(status);}catch{setAlibabaStatus(null);}
  }, []);

  useEffect(() => {
    void refreshThreads();
    void refreshAlibabaStatus();
    return subscribeChatUpdates(() => { void refreshThreads(); });
  }, [refreshThreads, refreshAlibabaStatus]);

  useEffect(() => {
    if (!active) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    setMessagesLoading(true);setMessageError('');
    const loadMessages = async () => {
      try {
        const rows = await listAdminChatMessages(active);
        if (cancelled) return;
        setMessages(rows);
        try{await markAdminThreadRead(active);}catch{if(!cancelled)setMessageError('Messages loaded, but read status could not be saved.');return;}
        if(cancelled)return;
        setThreads((prev) =>
          prev.map((t) => (t.id === active ? { ...t, unread: 0 } : t)),
        );
      } catch (err) {
        if (!cancelled) {
          setMessageError(chatErrorMessage(err, 'Failed to load conversation'));
        }
      } finally {
        if (!cancelled) setMessagesLoading(false);
      }
    };
    void loadMessages();
    const stop = subscribeChatUpdates(() => { void loadMessages(); });
    return () => {
      cancelled = true;
      stop();
    };
  }, [active,messageReload]);

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return threads.filter((t) => {
      if(unreadOnly&&t.unread===0)return false;
      if (channelFilter === 'manufacturer' && t.type !== 'manufacturer') return false;
      if (channelFilter === 'alibaba' && t.type !== 'alibaba') return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.lastMessage.toLowerCase().includes(q) ||
        threadRoleLabel(t).toLowerCase().includes(q)
      );
    });
  }, [search, threads, channelFilter,unreadOnly]);

  const alibabaThreadCount = useMemo(
    () => threads.filter((t) => t.type === 'alibaba').length,
    [threads],
  );

  const newCandidates = useMemo(() => {
    const q = newQuery.trim().toLowerCase();
    const factories = manufacturerList.map((m) => ({
      id: m.userId,
      name: m.name,
      email: m.email,
      type: 'manufacturer' as const,
      displayRole: 'Manufacturer',
    }));
    return factories.filter((c) => {
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.displayRole.toLowerCase().includes(q)
      );
    });
  }, [manufacturerList, newQuery]);

  useEffect(() => {
    pendingRef.current = pendingAttachments;
  }, [pendingAttachments]);

  useEffect(() => {
    return () => {
      pendingRef.current.forEach((a) => revokeBlobUrl(a.url));Object.values(draftsRef.current).forEach(d=>d.attachments.forEach(a=>revokeBlobUrl(a.url)));
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [active, messages.length]);

  const clearPendingAttachments = () => {
    pendingAttachments.forEach((a) => revokeBlobUrl(a.url));
    setPendingAttachments([]);
  };

  const selectThread = (threadId: string) => {
    if (threadId === active){setMobileConversation(true);return;}if(sendLock.current)return;
    if(active)draftsRef.current[active]={text:draft,attachments:pendingAttachments,order};
    const saved=draftsRef.current[threadId];setDraft(saved?.text||'');setPendingAttachments(saved?.attachments||[]);setOrder(saved?.order||null);setMessages([]);setMessageError('');setMobileConversation(true);setActive(threadId);
  };

  const removePendingAttachment = (id: string) => {
    setPendingAttachments((prev) => {
      const target = prev.find((a) => a.id === id);
      revokeBlobUrl(target?.url);
      return prev.filter((a) => a.id !== id);
    });
  };

  const addFiles = (files: FileList | File[] | null, kind: 'image' | 'file') => {
    if (!files?.length || !thread || sendLock.current) return;

    const next: PendingAttachment[] = [];

    for (const file of Array.from(files)) {
      if (file.size === 0 || file.size > MAX_FILE_BYTES) {
        toast.error(cerigaTranslate("interface.text_7e00fd0299f3b2a6",{value0:(file.name)}));
        continue;
      }

      if (kind === 'image' && !['image/jpeg','image/png','image/webp','image/gif'].includes(file.type)) {
        toast.error(cerigaTranslate("interface.text_57368ccee8dd6a6f",{value0:(file.name)}));
        continue;
      }

      next.push({
        id: `pending-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        kind: kind === 'image' || file.type.startsWith('image/') ? 'image' : 'file',
        name: file.name,
        url: URL.createObjectURL(file),
        size: file.size,
        mimeType: file.type,
      });
    }

    if (next.length === 0) return;

    setPendingAttachments((prev) => [...prev, ...next]);
    toast.success(cerigaTranslateLabel(next.length === 1 ? cerigaTranslate("interface.text_f39a309fb0054d8e") : cerigaTranslate("interface.text_bbbea8125cd9b327",{value0:(next.length)})));
  };

  const onImageChange = (e: ChangeEvent<HTMLInputElement>) => {
    addFiles(e.target.files, 'image');
    e.target.value = '';
  };

  const onFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    addFiles(e.target.files, 'file');
    e.target.value = '';
  };

  const sendMessage = async () => {
    if (!thread || !canSend || sendLock.current || messagesLoading) return;
    sendLock.current=true;setMessageError('');

    const text = draft.trim();
    const attachments: ChatAttachment[] = isAlibabaThread
      ? []
      : pendingAttachments.map(({ id: _id, ...rest }) => rest);

    setSending(true);
    try {
      const saved = await sendAdminChatMessage({
        threadId: thread.id,
        body: text,
        attachments: attachments.length > 0 ? attachments : undefined,
        channel: isAlibabaThread ? 'alibaba' : 'ceriga',
        ...(!isAlibabaThread && order ? {orderId:order.id} : {}),
      });
      setMessages((prev) => prev.some(message => message.id === saved.id) ? prev : [...prev, saved]);
      setThreads((prev) =>
        prev.map((t) =>
          t.id === thread.id
            ? {
                ...t,
                lastMessage: text.slice(0, 200) || 'Attachment',
                lastAt: saved.at,
                unread: 0,
              }
            : t,
        ),
      );
      delete draftsRef.current[thread.id];setDraft('');setOrder(null);
      clearPendingAttachments();
    } catch (err) {
      setMessageError(chatErrorMessage(err, 'Message could not be sent. Your draft has been kept.'));
    } finally {
      sendLock.current=false;setSending(false);
    }
  };

  const handleSyncAlibaba = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      const status = await getAlibabaConnectionStatus();
      setAlibabaStatus(status);
      if (!status.configured) {
        toast.error(
          cerigaTranslateLabel(status.message ||
            cerigaTranslate("interface.text_f3e60a64aabc261d")),
        );
        return;
      }
      const result = await syncAlibabaInbox();
      await refreshThreads();
      toast.success(
        cerigaTranslate("interface.plural_f234f3c2fc2c4125",{value0:(result.conversations),count:Number(result.conversations)}),
      );
    } catch (err) {
      toast.error(cerigaTranslateLabel(err instanceof Error ? err.message : cerigaTranslate("interface.text_0538927a813d8ea6")));
    } finally {
      setSyncing(false);
    }
  };

  const startConversation = async (candidate: {
    id: string;
    name: string;
    type: 'brand' | 'manufacturer';
  }) => {
    if (createLock.current||sendLock.current) return;createLock.current=true;
    setCreatingConversation(true);
    setConversationError(null);
    try {
      const created = await createAdminChatThread({
        participantUserId: candidate.id,
        participantType: candidate.type,
        subject: candidate.name,
      });
      setThreads((prev) => [created, ...prev.filter(t=>t.id!==created.id)]);
      selectThread(created.id);
      setSearch('');
      setChannelFilter('all');
      setActive(created.id);
      setNewOpen(false);
      setNewQuery('');
      toast.success(cerigaTranslate("interface.text_b03afcd5dadf6db0",{value0:(candidate.name)}));
    } catch (err) {
      setConversationError(chatErrorMessage(err, 'Could not create conversation'));
    } finally {
      createLock.current=false;setCreatingConversation(false);
    }
  };

  if (loading) {
    return <div className="admin-messages"><h1>{cerigaTranslate("nav.messages")}</h1><p role="status" className="messages-loading">{cerigaTranslate("interface.text_1eec1dfc13a43e8f")}</p></div>;
  }

  const channelTabs: { id: ChannelFilter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'manufacturer', label: 'Manufacturer' },
    { id: 'alibaba', label: 'Alibaba' },
  ];

  const showAlibabaConnectPanel =
    channelFilter === 'alibaba' && !alibabaConfigured && alibabaThreadCount === 0;

  return (
    <div className={'admin-messages space-y-6 '+(mobileConversation?'messages-show-thread':'')}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#CC2D24]">{cerigaTranslate("interface.text_ef0086fac4eb7814")}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white sm:text-3xl">{cerigaTranslate("nav.messages")}</h1>
          <p className="messages-intro">{cerigaTranslate("interface.text_60ad5191d0c60ddb")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            className="border-orange-500/30 text-orange-200 hover:bg-orange-500/10"
            disabled={syncing}
            onClick={() => void handleSyncAlibaba()}
          >
            <RefreshCw className={cn('mr-2 h-3.5 w-3.5', syncing && 'animate-spin')} />
            {syncing ? cerigaTranslate("interface.text_8a046cc90ab0a981") : cerigaTranslate("interface.text_a26f01bb4dd1d988")}
          </Button>
          {totalUnread > 0 ? (
            <span className="inline-flex w-fit items-center gap-2 rounded-full border border-[#CC2D24]/30 bg-[#CC2D24]/10 px-3 py-1.5 text-xs font-medium text-red-100">
              <span className="h-1.5 w-1.5 rounded-full bg-[#CC2D24]" />
              {totalUnread}{" "}{cerigaTranslate("interface.text_2cc1c371db104eb5")}</span>
          ) : null}
        </div>
      </div>

      {listError&&<div role="alert" className="messages-error"><span>{cerigaTranslateLabel(listError)}</span><button type="button" onClick={()=>void refreshThreads()}>{cerigaTranslate("interface.text_b3046430ac275886")}</button></div>}
      <div className="messages-workspace flex min-h-[calc(100dvh-14rem)] flex-col overflow-hidden rounded-2xl border border-[#252528] bg-[#111113] lg:min-h-[calc(100dvh-12rem)] lg:flex-row">
        <aside className="messages-inbox flex w-full shrink-0 flex-col border-b border-[#252528] lg:w-[min(100%,360px)] lg:border-b-0 lg:border-r">
          <div className="border-b border-[#252528] p-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" />
              <Input
                aria-label={cerigaTranslate("interface.text_8abdf3b226e73179")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={cerigaTranslate("interface.text_8abdf3b226e73179")}
                className="h-10 border-[#252528] bg-black/30 pl-9 text-sm text-white placeholder:text-white/30"
              />
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {channelTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={channelFilter===tab.id} onClick={() => setChannelFilter(tab.id)}
                  className={cn(
                    'rounded-full border px-2.5 py-1 text-[11px] font-medium transition',
                    channelFilter === tab.id
                      ? 'border-white/20 bg-white/10 text-white'
                      : 'border-[#252528] text-white/45 hover:border-white/15 hover:text-white/70',
                  )}
                >
                  {cerigaTranslateLabel(tab.label)}
                </button>
              ))}
            </div>
            <label className="messages-unread"><input type="checkbox" checked={unreadOnly} onChange={e=>setUnreadOnly(e.target.checked)}/>{cerigaTranslate("interface.text_8ab25e81f97fb1c7")}</label>
            <Button
              size="sm"
              className="mt-3 w-full bg-[#CC2D24] hover:bg-[#CC2D24]/90"
              onClick={() => setNewOpen(true)}
              disabled={channelFilter === 'alibaba'||sending}
            >
              <UserPlus className="mr-2 h-4 w-4" />{cerigaTranslate("interface.text_396c946f0c795aa6")}</Button>
          </div>

          <ScrollArea className="max-h-[38vh] lg:max-h-none lg:flex-1">
            <div className="p-2">
              {showAlibabaConnectPanel ? (
                <div className="mx-1 rounded-xl border border-orange-500/25 bg-orange-500/[0.06] px-3 py-5 text-center">
                  <Globe2 className="mx-auto h-6 w-6 text-orange-300/80" />
                  <p className="mt-3 text-sm font-medium text-white">{cerigaTranslate("interface.text_b57a0230d1f5e0c8")}</p>
                  <p className="mt-1.5 text-xs leading-relaxed text-white/50">{cerigaTranslate("interface.text_d78f6bae12ea7243")}</p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-4 border-orange-500/35 text-orange-100"
                    disabled={syncing}
                    onClick={() => void handleSyncAlibaba()}
                  >{cerigaTranslate("interface.text_be5dff52eeb0fd5b")}</Button>
                </div>
              ) : filteredThreads.length === 0 ? (
                <p className="px-3 py-8 text-center text-sm text-white/40">
                  {channelFilter === 'alibaba'
                    ? alibabaConfigured
                      ? cerigaTranslate("interface.text_7596cec343ceafed")
                      : cerigaTranslate("interface.text_18aa8aaabe0e3cbb")
                    : threads.length === 0
                      ? cerigaTranslate("interface.text_52a8737366b2b6bd")
                      : cerigaTranslate("interface.text_d6572bd2e77380ce")}
                </p>
              ) : (
                filteredThreads.map((t) => {
                  const selected = active === t.id;
                  const accent = threadAccent(t);

                  return (
                    <button
                      key={t.id}
                      type="button"
                      aria-label={cerigaTranslate("interface.text_4d3517d684e103ec",{value0:(t.name)})} aria-pressed={selected} disabled={sending}
                      onClick={() => selectThread(t.id)}
                      className={cn(
                        'relative flex w-full gap-3 rounded-xl px-3 py-3 text-left transition',
                        selected
                          ? 'bg-white/[0.06] ring-1 ring-inset ring-white/10'
                          : 'hover:bg-white/[0.03]',
                      )}
                    >
                      {selected ? (
                        <span
                          className="absolute bottom-3 left-0 top-3 w-0.5 rounded-full"
                          style={{ background: accent }}
                        />
                      ) : null}
                      <ThreadAvatar thread={t} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-white">{t.name}</p>
                            <span
                              className="mt-0.5 inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium"
                              style={{
                                borderColor: `${accent}33`,
                                color: accent,
                                background: `${accent}12`,
                              }}
                            >
                              {cerigaTranslateLabel(threadRoleLabel(t))}
                            </span>
                          </div>
                          <span className="shrink-0 text-[10px] tabular-nums text-white/35">
                            {t.lastAt}
                          </span>
                        </div>
                        <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-white/45">
                          {t.lastMessage}
                        </p>
                      </div>
                      {t.unread > 0 ? (
                        <span className="mt-1 flex h-5 min-w-[1.25rem] shrink-0 items-center justify-center rounded-full bg-[#CC2D24] px-1.5 text-[10px] font-bold text-white">
                          {t.unread}
                        </span>
                      ) : null}
                    </button>
                  );
                })
              )}
            </div>
          </ScrollArea>
        </aside>

        <section className="messages-conversation flex min-h-[420px] flex-1 flex-col bg-[#09090B]">
          {thread ? (
            <>
              <div className="messages-thread-heading flex items-center justify-between gap-4 border-b border-[#252528] px-4 py-4 sm:px-6">
                <button type="button" className="messages-back" aria-label={cerigaTranslate("interface.text_d456fc75664472cc")} disabled={sending} onClick={()=>{if(active)draftsRef.current[active]={text:draft,attachments:pendingAttachments,order};setMobileConversation(false);setActive('');setMessages([]);}}><ArrowLeft size={18}/></button>
                <div className="flex min-w-0 items-center gap-3">
                  <ThreadAvatar thread={thread} />
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-semibold text-white">{thread.name}</h2>
                    <p className="text-xs text-white/40">{cerigaTranslateLabel(threadRoleLabel(thread))}</p>
                  </div>
                </div>
              </div>

              {messageError&&<div role="alert" className="messages-error"><span>{cerigaTranslateLabel(messageError)}</span><button type="button" disabled={sending} onClick={()=>setMessageReload(n=>n+1)}>{cerigaTranslate("interface.text_71b184ce73db4cce")}</button></div>}
              <ScrollArea className="messages-history flex-1">
                <div className="space-y-4 px-4 py-5 sm:px-6">
                  {messagesLoading ? (
                    <p className="py-8 text-center text-sm text-white/40">{cerigaTranslate("interface.text_3a496d425b0f4530")}</p>
                  ) : messageError&&messages.length===0?null:messages.length === 0 ? (
                    <p className="py-8 text-center text-sm text-white/40">{cerigaTranslate("interface.text_5119025b198927d3")}</p>
                  ) : (
                    messages.map((message,index) => <div key={message.id}>{message.createdAt && (index === 0 || !messages[index-1].createdAt || chatDayKey(message.createdAt) !== chatDayKey(messages[index-1].createdAt!)) && <ChatDay date={message.createdAt} />}<MessageBubble message={message} own={!isAlibabaThread && !!user?.id && message.senderUserId === user.id} onChanged={() => {setMessageReload(value=>value+1);void refreshThreads();}} /></div>)
                  )}
                  <div ref={bottomRef} />
                </div>
              </ScrollArea>

              <div className="messages-composer border-t border-[#252528] bg-[#111113]/80 p-4 backdrop-blur-sm sm:px-6">
                {isAlibabaThread ? (
                  <p className="mb-3 text-[11px] text-white/40">{cerigaTranslate("interface.text_4a63dac3b4c9e1c3")}</p>
                ) : null}
                <input
                  ref={imageInputRef}
                  type="file"
                  accept={IMAGE_ACCEPT}
                  multiple
                  className="hidden"
                  onChange={onImageChange}
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={FILE_ACCEPT}
                  multiple
                  className="hidden"
                  onChange={onFileChange}
                />

                {order && !isAlibabaThread && <div className="chat-pending-order"><ChatOrderReference id={order.id} phase={order.phase} admin pending /><button type="button" disabled={sending} aria-label={cerigaTranslate('chatTools.removeOrder')} onClick={() => setOrder(null)}><X size={14} /></button></div>}
                {pendingAttachments.length > 0 && !isAlibabaThread ? (
                  <div className="mb-3 flex flex-wrap gap-2">
                    {pendingAttachments.map((attachment) => (
                      <div
                        key={attachment.id}
                        className="group relative flex max-w-[10rem] items-center gap-2 rounded-xl border border-[#252528] bg-black/40 px-2 py-2"
                      >
                        {attachment.kind === 'image' ? (
                          <img
                            src={attachment.url}
                            alt=""
                            className="h-10 w-10 shrink-0 rounded-lg object-cover"
                          />
                        ) : (
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/[0.06]">
                            <FileText className="h-4 w-4 text-white/60" />
                          </span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[11px] font-medium text-white">
                            {attachment.name}
                          </span>
                          <span className="text-[10px] text-white/35">
                            {formatFileSize(attachment.size)}
                          </span>
                        </span>
                        <button
                          type="button"
                          disabled={sending} onClick={() => removePendingAttachment(attachment.id)}
                          className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-white/15 bg-[#161618] text-white/60 transition hover:text-white"
                          aria-label={cerigaTranslate("interface.text_e224cf245aada55a",{value0:(attachment.name)})}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : null}

                <div className="flex items-end gap-2 rounded-2xl border border-[#252528] bg-black/40 p-2">
                  {!isAlibabaThread && <ChatAddMenu key={active} threadId={active} disabled={sending || messagesLoading} onFiles={files => addFiles(files,'file')} onOrder={setOrder} />}
                  <textarea rows={2} aria-label={cerigaTranslate("interface.text_2f77668a9dfbf8d5")} disabled={sending||messagesLoading}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={
                      isAlibabaThread ? cerigaTranslate("interface.text_9a9a55cb39730711") : cerigaTranslate("interface.text_dc9f3f9fa011a11e")
                    }
                    className="min-h-10 flex-1 border-0 bg-transparent text-sm text-white shadow-none placeholder:text-white/30 focus-visible:ring-0"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        void sendMessage();
                      }
                    }}
                  />
                  <Button
                    size="icon"
                    aria-label={cerigaTranslate("interface.text_f6f4688ff23d50c6")}
                    className="h-10 w-10 shrink-0 rounded-xl bg-[#CC2D24] hover:bg-[#CC2D24]/90"
                    disabled={!canSend || sending||messagesLoading}
                    onClick={() => void sendMessage()}
                  >
                    <Send className="h-4 w-4" />
                  </Button>
                </div><p className="messages-compose-hint">{sending?cerigaTranslate("authentication.sending"):cerigaTranslate("interface.text_446f6e8f84740e88")}</p>
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#252528] bg-white/[0.03] text-white/25">
                <MessageSquare className="h-7 w-7" />
              </span>
              <p className="text-sm text-white/45">
                {showAlibabaConnectPanel
                  ? cerigaTranslate("interface.text_b304d9f6ba5c5a1d")
                  : threads.length === 0
                    ? cerigaTranslate("interface.text_21217515e9527b42")
                    : cerigaTranslate("interface.text_12d82ae5928141ae")}
              </p>
            </div>
          )}
        </section>
      </div>

      <Dialog open={newOpen} onOpenChange={(open) => { if (!creatingConversation) { setNewOpen(open); setConversationError(null); } }}>
        <DialogContent className="messages-new-dialog border-[#252528] bg-[#111113] text-white sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{cerigaTranslate("interface.text_396c946f0c795aa6")}</DialogTitle>
          </DialogHeader>
          {conversationError && <p role="alert" className="rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-xs text-red-300">{cerigaTranslateLabel(conversationError)}</p>}
          {creatingConversation && <p role="status" className="text-xs text-white/50">{cerigaTranslate("interface.text_83bf10e19e9c78db")}</p>}
          <Input
            aria-label={cerigaTranslate("interface.text_79271c94cae8c965")}
            value={newQuery}
            onChange={(e) => setNewQuery(e.target.value)}
            placeholder={cerigaTranslate("interface.text_ec054f02deadb787")}
            className="border-[#252528] bg-black/30 text-white"
          />
          <ScrollArea className="mt-2 h-64">
            <div className="space-y-1 pr-2">
              {newCandidates.length === 0 ? (
                <p className="py-8 text-center text-sm text-white/40">{cerigaTranslate("interface.text_7fae03bf4bd8e96b")}</p>
              ) : (
                newCandidates.map((c) => (
                  <button
                    key={`${c.type}-${c.id}`}
                    type="button"
                    onClick={() => void startConversation(c)}
                    disabled={creatingConversation}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-transparent px-3 py-2.5 text-left transition hover:border-[#252528] hover:bg-white/[0.04] disabled:cursor-wait disabled:opacity-50"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-white">{c.name}</p>
                      <p className="truncate text-xs text-white/40">{c.email}</p>
                    </div>
                    <span className="shrink-0 text-[10px] uppercase tracking-wide text-white/35">
                      {c.displayRole}
                    </span>
                  </button>
                ))
              )}
            </div>
          </ScrollArea>
          <DialogFooter>
            <Button
              variant="outline"
              className="border-white/15 text-white"
              onClick={() => setNewOpen(false)}
              disabled={creatingConversation}
            >{cerigaTranslate("common.cancel")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
