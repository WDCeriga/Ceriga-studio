import { ChatAddMenu, ChatMessageActions, ChatOrderReference, chatDate, chatTimestamp } from '../chat/ChatTools';
import type { MessageOrder } from '../../lib/manufacturerMessageOrders';
import { activeLocale as cerigaLocale } from '../../i18n/i18n';
import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { useNavigate } from 'react-router';
import { ManufacturerMessageOrderLookup } from './ManufacturerMessageOrderLookup';
import { MessageImagePreview } from '../MessageImagePreview';
import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, Check, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useFactoryAccess } from '../../contexts/FactoryAccessContext';
import { useMessagingAccess } from '../../lib/useMessagingAccess';
import { sharedThreads, sharedMessages, startSharedChat, sendSharedMessage, subscribeChatUpdates, type SharedThread, type SharedMessage } from '../../lib/sharedMessages';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import type { ChatAttachment } from '../../data/superadminMock';
import '../dashboard/manufacturer-dashboard.css';
import './manufacturer-messages.css';
import './manufacturer-messages-redesign.css';
const text = (key: string, values?: Record<string, unknown>) => cerigaTranslate('manufacturerMessages.' + key, values);
const errorText = (cause: unknown) => (cause as {
  message?: string;
})?.message || 'Messages could not be loaded. Please try again.';
const time = (value: string) => new Date(value).toLocaleTimeString(cerigaLocale(), {
  hour: '2-digit',
  minute: '2-digit'
});
const dayKey = (value: string) => new Date(value).toLocaleDateString(cerigaLocale());
const dayLabel = chatDate;
const threadTime = (value: string) => dayKey(value) === new Date().toLocaleDateString(cerigaLocale()) ? time(value) : new Date(value).toLocaleDateString(cerigaLocale(), {
  day: 'numeric',
  month: 'short'
});
const bytes = (size?: number) => size === undefined ? 'File' : size < 1024 * 1024 ? `${Math.max(1, Math.round(size / 1024))} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`;
export function ManufacturerMessagesView() {
  useCerigaTranslation();
  const navigate = useNavigate();
  const {
      user,
      authReady,
      isAuthenticated,
      usingSupabase
    } = useAuth(),
    {
      access,
      ready
    } = useFactoryAccess(),
    messaging = useMessagingAccess();
  const factoryId = access?.factoryId || '',
    scope = `${user?.id || ''}:${factoryId}`,
    connected = !!(authReady && ready && isAuthenticated && usingSupabase && messaging.allowed && access?.permissions.includes('messages') && factoryId);
  const [threads, setThreads] = useState<SharedThread[]>([]),
    [loadedFor, setLoadedFor] = useState(''),
    [active, setActive] = useState(''),
    [history, setHistory] = useState<{
      key: string;
      rows: SharedMessage[];
    } | null>(null),
    [draft, setDraft] = useState(''),
    [attachments, setAttachments] = useState<ChatAttachment[]>([]),
    [loading, setLoading] = useState(true),
    [historyLoading, setHistoryLoading] = useState(false),
    [listError, setListError] = useState(''),
    [historyError, setHistoryError] = useState(''),
    [sendError, setSendError] = useState(''),
    [sending, setSending] = useState(false),
    [creating, setCreating] = useState(false),
    [search, setSearch] = useState(''),
    [tick, setTick] = useState(0),
    [showList, setShowList] = useState(true),
    [unseen, setUnseen] = useState(false),
    [switchTo, setSwitchTo] = useState(''),
    [dragging, setDragging] = useState(false);
  const [lookupOpen, setLookupOpen] = useState(false),
    [navigationTarget, setNavigationTarget] = useState('');
  const [order, setOrder] = useState<MessageOrder | null>(null);
  const identity = useRef(scope),
    activeRef = useRef(active),
    pending = useRef(attachments),
    sendLock = useRef(false),
    createLock = useRef(false),
    mounted = useRef(true),
    bottom = useRef<HTMLDivElement>(null),
    nearBottom = useRef(true),
    input = useRef<HTMLInputElement>(null),
    lastSeen = useRef('');
  identity.current = scope;
  activeRef.current = active;
  pending.current = attachments;
  const visibleThreads = loadedFor === scope ? threads : [],
    filtered = visibleThreads.filter(thread => [thread.subject, thread.last_message, cerigaTranslate('interface.text_3f17e6f237319bf9')].some(value => value?.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))),
    selected = filtered.find(thread => thread.id === active),
    historyKey = scope + ':' + active,
    historyReady = history?.key === historyKey,
    messages = historyReady ? history.rows : [];
  const refresh = () => setTick(t => t + 1);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      pending.current.forEach(f => URL.revokeObjectURL(f.url));
    };
  }, []);
  useEffect(() => {
    pending.current.forEach(f => URL.revokeObjectURL(f.url));
    setThreads([]);
    setLoadedFor('');
    setActive('');
    setHistory(null);
    setDraft('');
    setAttachments([]);
    setSearch('');
    setShowList(true);
    setLoading(true);
    setListError('');
    setHistoryError('');
    setSendError('');
    nearBottom.current = true;
    lastSeen.current = '';
    setUnseen(false);
    setSwitchTo('');
    setDragging(false);
    setLookupOpen(false);
    setNavigationTarget('');
    setOrder(null);
  }, [scope]);
  useEffect(() => {
    if (!connected) return;
    return subscribeChatUpdates(() => setTick(t => t + 1));
  }, [connected, scope]);
  useEffect(() => {
    if (!connected) return;
    let current = true;
    const requested = scope;
    setLoading(true);
    void sharedThreads().then(rows => {
      if (!current || identity.current !== requested) return;
      const scoped = rows.filter(t => t.participant_user_id === factoryId && t.recipient_user_id === null);
      setThreads(scoped);
      setLoadedFor(requested);
      setListError('');
      setActive(previous => scoped.some(t => t.id === previous) ? previous : scoped[0]?.id || '');
    }).catch(cause => {
      if (current && requested === identity.current) {
        setListError(errorText(cause));
        setLoadedFor(requested);
      }
    }).finally(() => {
      if (current && requested === identity.current) setLoading(false);
    });
    return () => {
      current = false;
    };
  }, [connected, scope, tick]);
  useEffect(() => {
    if (!connected || !active) return;
    let current = true;
    const requested = scope,
      id = active;
    setHistoryLoading(true);
    void sharedMessages(id).then(rows => {
      if (current && requested === identity.current && id === activeRef.current) {
        setHistory({
          key: `${requested}:${id}`,
          rows
        });
        setHistoryError('');
      }
    }).catch(cause => {
      if (current && requested === identity.current && id === activeRef.current) setHistoryError(errorText(cause));
    }).finally(() => {
      if (current && requested === identity.current && id === activeRef.current) setHistoryLoading(false);
    });
    return () => {
      current = false;
    };
  }, [connected, scope, active, tick]);
  useEffect(() => {
    if (showList && window.matchMedia?.('(max-width: 767px)')?.matches) return;
    const id = historyKey + ':' + (messages.at(-1)?.id || '');
    if (nearBottom.current) {
      bottom.current?.scrollIntoView({
        block: 'nearest'
      });
      setUnseen(false);
      lastSeen.current = id;
    } else if (messages.length && lastSeen.current !== id) setUnseen(true);
  }, [historyKey, messages.at(-1)?.id, showList]);
  const clearAttachments = () => {
    pending.current.forEach(f => URL.revokeObjectURL(f.url));
    setAttachments([]);
  };
  const openThread = (id: string) => {
    if (id !== active) {
      setActive(id);
      setHistory(null);
      setDraft('');
      setOrder(null);
      clearAttachments();
      setHistoryError('');
      setSendError('');
      nearBottom.current = true;
      setUnseen(false);
    }
    setShowList(false);
    setSwitchTo('');
  };
  const choose = (id: string) => {
    if (sendLock.current || createLock.current) return;
    if (id !== active && (draft.trim() || attachments.length || order)) {
      setSwitchTo(id);
      return;
    }
    openThread(id);
  };
  async function create() {
    if (createLock.current || sendLock.current || !connected) return;
    createLock.current = true;
    setCreating(true);
    setListError('');
    const requested = scope;
    try {
      const id = await startSharedChat(factoryId);
      if (!id) throw new Error("The conversation was not confirmed. Please retry.");
      if (mounted.current && identity.current === requested) {
        setActive(id);
        setHistory(null);
        setShowList(false);
        nearBottom.current = true;
        setUnseen(false);
        refresh();
      }
    } catch (cause) {
      if (mounted.current && identity.current === requested) setListError(errorText(cause));
    } finally {
      createLock.current = false;
      if (mounted.current) setCreating(false);
    }
  }
  async function send() {
    if (sendLock.current || createLock.current || !connected || !selected || !historyReady || !!historyError || !!listError || !draft.trim() && !attachments.length && !order) return;
    const requested = scope,
      id = active;
    sendLock.current = true;
    setSending(true);
    setSendError('');
    try {
      if (order) await sendSharedMessage(id, draft, attachments, order.id);
      else await sendSharedMessage(id, draft, attachments);
      if (mounted.current && identity.current === requested && activeRef.current === id) {
        setDraft('');
        setOrder(null);
        clearAttachments();
        nearBottom.current = true;
        refresh();
      }
    } catch (cause) {
      if (mounted.current && identity.current === requested) setSendError(errorText(cause));
    } finally {
      sendLock.current = false;
      if (mounted.current) setSending(false);
    }
  }
  const attach = (files: File[]) => {
    if (sendLock.current) return;
    if (files.some(f => f.size === 0 || f.size > 10 * 1024 * 1024)) {
      setSendError('Choose non-empty attachments up to 10 MB each.');
      return;
    }
    setSendError('');
    setAttachments(previous => [...previous, ...files.map(f => ({
      kind: f.type.startsWith('image/') ? 'image' as const : 'file' as const,
      name: f.name,
      size: f.size,
      mimeType: f.type,
      url: URL.createObjectURL(f)
    }))]);
  };
  const chooseOrder = (href: string) => {
    setLookupOpen(false);
    if (draft.trim() || attachments.length || order) setNavigationTarget(href);else navigate(href);
  };
  let accessMessage = '';
  if (!authReady || !ready) accessMessage = text('loading');else if (messaging.loading) accessMessage = text('checking');else if (messaging.error) accessMessage = text('accessError', {
    message: messaging.error
  });else if (!connected) accessMessage = text('accessDenied');
  return <section className="factory-home factory-messages messages-figma">
 <header className="messages-heading"><div><p className="fh-eyebrow">{text('breadcrumb')}</p><h1>{cerigaTranslate('nav.messages')}</h1></div><div className="messages-heading-actions"><button className="messages-outline" aria-label={cerigaTranslate('interface.text_0141733faecc8ea9')} disabled={!connected || loading || sending || creating} onClick={refresh}>{text('refresh')}</button>{connected && access?.permissions.includes('view_orders') && <button className="messages-outline" type="button" disabled={sending || creating} onClick={() => setLookupOpen(true)}>{text('findOrder')} ↗</button>}</div></header>
 {accessMessage ? <div role={messaging.error ? 'alert' : 'status'} className="messages-empty"><p>{accessMessage}</p></div> : <>
 {listError && <div role="alert" className="messages-error">{cerigaTranslateLabel(listError)}<button disabled={loading} onClick={refresh}>{cerigaTranslate('interface.text_942087cc2d41e013')}</button></div>}
 <div className={`messages-workspace ${showList ? 'messages-show-list' : 'messages-show-chat'}`}>
 <aside className="messages-sidebar" aria-label={text('conversationCount', {
          count: visibleThreads.length
        })}><div className="messages-sidebar-heading"><h2>{cerigaTranslate('interface.text_1d432f58690c2b4a')}</h2></div><label className="messages-search"><input type="search" aria-label={cerigaTranslate('interface.text_8abdf3b226e73179')} placeholder={cerigaTranslate('interface.text_bd2b64636d366765')} value={search} onChange={event => setSearch(event.target.value)} /></label>
 <div className="messages-thread-list">{loading && loadedFor !== scope ? <p role="status" className="messages-list-note">{cerigaTranslate('interface.text_1eec1dfc13a43e8f')}</p> : filtered.length ? filtered.map(thread => <button key={thread.id} className="messages-thread" aria-pressed={thread.id === active} disabled={sending || creating} onClick={() => choose(thread.id)}><span><span className="messages-thread-title"><strong>{cerigaTranslate('interface.text_3f17e6f237319bf9')}</strong><time>{thread.last_message_at ? threadTime(thread.last_message_at) : ''}</time></span><span className="messages-thread-preview">{(thread.last_message === '[Message deleted]' ? cerigaTranslate('chatTools.deleted') : thread.last_message) || cerigaTranslate('interface.text_e5e09a778387b945')}</span></span></button>) : <div className="messages-sidebar-empty"><p>{search.trim() ? cerigaTranslate('interface.text_f337dbaa27274208') : listError ? cerigaTranslate('interface.text_c96fc9eaad5a089c') : cerigaTranslate('interface.text_52a8737366b2b6bd')}</p>{search && <button type="button" onClick={() => setSearch('')}>{cerigaTranslate('interface.text_3b7ea51793e9d906')}</button>}</div>}</div><p className="messages-shared-note">{text('shared')}</p></aside>
 <section className="messages-conversation" aria-label={cerigaTranslate('interface.text_a10bdaaa095eba51')}>
 <header className="messages-chat-heading"><button type="button" className="messages-back messages-icon" aria-label={cerigaTranslate('interface.text_d456fc75664472cc')} onClick={() => setShowList(true)}><ArrowLeft size={16} /></button><div><h2>{selected ? cerigaTranslate('interface.text_3f17e6f237319bf9') : cerigaTranslate('interface.text_1d432f58690c2b4a')}</h2><p>{selected ? text('supportHelp') : text('searchSupport')}</p></div></header>
 {selected ? <>
 {historyError && <div role="alert" className="messages-history-error">{cerigaTranslateLabel(historyError)}<button onClick={refresh}>{cerigaTranslate('interface.text_942087cc2d41e013')}</button></div>}
 <div className="messages-history" role="log" aria-label={cerigaTranslate('interface.text_95ae8355923fb801')} aria-live="polite" aria-busy={historyLoading} onScroll={event => {
              const el = event.currentTarget;
              nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
              if (nearBottom.current) setUnseen(false);
            }}>
 {(!historyReady || historyLoading) && !messages.length && !historyError ? <div role="status" className="messages-history-empty">{cerigaTranslate('interface.text_5eb1e4a3be4147b4')}</div> : !messages.length && !historyError ? <div className="messages-history-empty"><h3>{cerigaTranslate('interface.text_d65c56ee7cad8ec5')}</h3><p>{cerigaTranslate('interface.text_d4296e9647106805')}</p></div> : messages.map((message, index) => {
                const own = message.sender_user_id === user?.id,
                  separator = index === 0 || dayKey(messages[index - 1].created_at) !== dayKey(message.created_at);
                return <div key={message.id} className="messages-entry">{separator && <div className="messages-day"><span>{cerigaTranslateLabel(dayLabel(message.created_at))}</span></div>}<div className={`messages-message ${own ? 'messages-message-own' : 'messages-message-received'}`}><div className="messages-message-meta"><span className="messages-author">{own ? cerigaTranslate('interface.text_08b041935798fbf6') : message.sender === 'admin' ? cerigaTranslate('interface.text_49c6fd48ec76ae54') : cerigaTranslate('interface.text_8062dbb50d1094a8')}</span><span aria-hidden> · </span><time dateTime={message.created_at} title={new Date(message.created_at).toLocaleString(cerigaLocale())}>{chatTimestamp(message.created_at)}{own && <Check size={10} aria-label={cerigaTranslate('interface.text_b5c120b316c237a0')} />}</time>{message.edited_at && !message.deleted_at && <span className="chat-edited-marker">{cerigaTranslate('chatTools.edited')}</span>}{own && !message.deleted_at && <ChatMessageActions id={message.id} body={message.body} expected={message.edited_at || message.created_at} onChanged={refresh} />}</div><div className={`messages-bubble ${own ? 'messages-own' : 'messages-received'}`}>{message.deleted_at ? <p className="chat-deleted-message">{cerigaTranslate('chatTools.deleted')}</p> : message.body && <p>{message.body}</p>}{message.order_id && !message.deleted_at && <ChatOrderReference id={message.order_id} phase={message.order_phase} />}{message.attachments.map((file, i) => file.kind === 'image' ? <MessageImagePreview appearance="light" className="messages-saved-file" key={i} url={file.url} name={file.name}><span>{file.name}<small>{bytes(file.size)} · {text('preview')} ↗</small></span></MessageImagePreview> : <a className="messages-saved-file" key={i} href={file.url} target="_blank" rel="noopener noreferrer"><span>{file.name}<small>{bytes(file.size)} · {text('openFile')} ↗</small></span></a>)}</div></div></div>;
              })}<div ref={bottom} />
 </div>
 {unseen && <button type="button" className="messages-new" onClick={() => {
              nearBottom.current = true;
              setUnseen(false);
              bottom.current?.scrollIntoView({
                behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? 'auto' : 'smooth',
                block: 'nearest'
              });
            }}>{cerigaTranslate('interface.text_ef5df7e6051540ca')}<ArrowDown size={12} /></button>}
 <form className={`messages-composer ${dragging ? 'messages-drop-active' : ''}`} onDragOver={event => {
              event.preventDefault();
              if (!sending && historyReady) setDragging(true);
            }} onDragLeave={event => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
            }} onDrop={event => {
              event.preventDefault();
              setDragging(false);
              if (!sending && historyReady && !historyError && !listError) attach(Array.from(event.dataTransfer.files));
            }} onSubmit={event => {
              event.preventDefault();
              void send();
            }}>
 {sendError && <p role="alert" className="messages-send-error">{cerigaTranslateLabel(sendError)} {cerigaTranslate('interface.text_7316bc3446c2ef0b')}</p>}
 <textarea aria-label={cerigaTranslate('interface.text_2f77668a9dfbf8d5')} rows={2} value={draft} disabled={sending || !historyReady || !!historyError || !!listError} placeholder={cerigaTranslate('interface.text_31ea1c6dbb4e355a')} onChange={event => setDraft(event.target.value)} onKeyDown={event => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && !window.matchMedia?.('(pointer: coarse)')?.matches) {
                  event.preventDefault();
                  void send();
                }
              }} />
 {order && <div className="chat-pending-order"><ChatOrderReference id={order.id} phase={order.phase} pending /><button type="button" disabled={sending} aria-label={cerigaTranslate('chatTools.removeOrder')} onClick={() => setOrder(null)}><X size={14} /></button></div>}
 {attachments.length > 0 && <div className="messages-draft-files">{attachments.map((file, i) => <div key={file.url}>{file.kind === 'image' ? <MessageImagePreview appearance="light" url={file.url} name={file.name} className="messages-draft-preview"><span>{file.name}<small>{bytes(file.size)}</small></span></MessageImagePreview> : <span>{file.name}<small>{bytes(file.size)}</small></span>}<button type="button" disabled={sending} aria-label={cerigaTranslate('interface.text_e224cf245aada55a', {
                    value0: file.name
                  })} onClick={() => {
                    URL.revokeObjectURL(file.url);
                    setAttachments(previous => previous.filter((_, index) => index !== i));
                  }}><X size={13} /></button></div>)}</div>}
 <div className="messages-composer-footer"><input ref={input} type="file" hidden multiple aria-label={cerigaTranslate('messages.attachment')} className="sr-only" disabled={sending || !historyReady} onChange={event => {
                  const files = Array.from(event.target.files || []);
                  event.target.value = '';
                  attach(files);
                }} /><ChatAddMenu key={scope + active} threadId={active} disabled={sending || !historyReady || !!historyError || !!listError} canAttachOrder={access?.permissions.includes('view_orders')} onFiles={attach} onOrder={setOrder} /><span className="messages-size-note">{text('fileLimit')}</span><details className="messages-shortcuts"><summary aria-label={text('shortcuts')}>?</summary><p>{cerigaTranslate('interface.text_7134f1a6e8ad7c57')}</p></details><button className="messages-primary messages-send" disabled={sending || !historyReady || !!historyError || !!listError || !draft.trim() && !attachments.length && !order}><span>{sending ? cerigaTranslate('authentication.sending') : cerigaTranslate('interface.text_f6f4688ff23d50c6')}</span></button></div>
 </form>
 </> : <div className="messages-blank"><h2>{loading ? cerigaTranslate('interface.text_1eec1dfc13a43e8f') : search.trim() ? text('chooseConversation') : cerigaTranslate('interface.text_49d804d0d73c8338')}</h2><p>{listError ? cerigaTranslate('interface.text_cc63314fd37d1b50') : search.trim() ? text('clearToReturn') : cerigaTranslate('interface.text_02fd2533bd8d59b4')}</p>{!loading && !listError && !visibleThreads.length && !search.trim() && <button className="messages-primary" disabled={creating} onClick={() => void create()}>{creating ? cerigaTranslate('interface.text_12a7ad1d379e91a6') : cerigaTranslate('interface.text_258150cb3ee4ce73')}</button>}</div>}
 </section></div></>}
 <ManufacturerMessageOrderLookup key={scope} open={lookupOpen && connected} onClose={() => setLookupOpen(false)} onSelect={chooseOrder} />
 <Dialog open={!!switchTo || !!navigationTarget} onOpenChange={open => {
      if (!open) {
        setSwitchTo('');
        setNavigationTarget('');
      }
    }}><DialogContent className="messages-dialog sm:max-w-md"><DialogHeader><DialogTitle>{cerigaTranslate('interface.text_f558f0afb8ac2a8c')}</DialogTitle><DialogDescription>{navigationTarget ? text('leaveForOrder') : cerigaTranslate('interface.text_5618ee4f535e7726')}</DialogDescription></DialogHeader><DialogFooter><button onClick={() => {
            setSwitchTo('');
            setNavigationTarget('');
          }}>{cerigaTranslate('interface.text_8fb50c872f60e8f0')}</button><button className="messages-dialog-confirm" onClick={() => {
            if (navigationTarget) {
              navigate(navigationTarget);
              setNavigationTarget('');
            } else openThread(switchTo);
          }}>{navigationTarget ? text('discardAndOpen') : cerigaTranslate('interface.text_2c900860e86cc33e')}</button></DialogFooter></DialogContent></Dialog>
 </section>;
}
