import { BackButton } from '../ui/BackButton';
import { OrderShelf } from '../manufacturer/floor/OrderShelf';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, MoreHorizontal, Pin, Plus, Search, Star } from 'lucide-react';
import { activeLocale, translateInterfaceLabel, useCerigaTranslation } from '../../i18n/i18n';
import { useAuth } from '../../contexts/AuthContext';
import { ChatDay, ChatMessageActions, ChatOrderPicker, ChatOrderReference, chatDayKey } from '../chat/ChatTools';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/dropdown-menu';
import type { MessageOrder } from '../../lib/manufacturerMessageOrders';
import { startSharedChat, subscribeChatUpdates } from '../../lib/sharedMessages';
import { sendAdminChatMessage } from '../../lib/adminChatDb';
import { languageName, translationAvailable } from '../../lib/chatTranslate';
import {
  announcementStats, announcementThread, chatInfo, chatMessages, chatPeople, listChats, listQuickReplies, logChatView, markChatRead, pinChatMessage, postAnnouncement,
  searchChatMessages, sendChatMessage, setChatState, type AnnouncementStats, type Audience, type HubContact, type HubInfo, type HubList, type HubMessage, type HubSection,
  type HubThread, type QuickReply,
} from '../../lib/chatHub';
import { Attachments, Avatar, BRAND, MessageText, PendingList, VoiceButton, clock, colorFor, errorText, firstName, h, initials, joinNames, listTime, pendingFrom, revoke, type Pending } from './hubParts';
import { HubSide, type SideTab } from './HubSide';
import { NewChatDialog } from './NewChatDialog';
import './messages-hub.css';

type Role = 'superadmin' | 'manufacturer';
type Filter = 'all' | 'unread' | 'starred' | 'archived';
const ANNOUNCEMENTS = 'announcements';
const ORDER: Record<Role, HubSection[]> = {
  manufacturer: ['announcements', 'ceriga', 'team', 'view'],
  superadmin: ['announcements', 'factories', 'ceriga_team', 'direct', 'view', 'alibaba'],
};
const drafts = new Map<string, string>();
let quickRepliesCache: Promise<QuickReply[]> | null = null;

export function threadTitle(thread: HubThread, role: Role) {
  if (thread.channel === 'announcement') return h(role === 'superadmin' ? 'allFactories' : 'announcements');
  if (thread.channel === 'ceriga') return role === 'manufacturer' ? h('cerigaWith', { factory: thread.factory_name || h('yourFactory') }) : thread.title || h('factory');
  if (thread.scope === 'cross') return `${thread.title ?? ''} · ${role === 'manufacturer' ? 'Ceriga' : (thread.factory_name ?? '').split(' ')[0]}`;
  return thread.title || h('chat');
}
function threadAvatar(thread: HubThread, role: Role, size: 'md' | 'lg' = 'md') {
  if (thread.channel === 'announcement') return <Avatar text="#" color={BRAND} size={size} />;
  if (thread.channel === 'ceriga') return role === 'manufacturer' ? <Avatar text="C" color={BRAND} size={size} /> : <Avatar text={initials(thread.title || 'F')} color={colorFor(thread.factory_id || thread.id)} size={size} />;
  if (thread.is_group) return <Avatar text="#" color={thread.scope === 'ceriga' ? '#2a2a2e' : colorFor(thread.id)} size={size} />;
  return <Avatar text={initials(thread.title || '?')} color={colorFor(thread.other_id || thread.id)} round size={size} />;
}
function preview(thread: HubThread) {
  const text = thread.last_message === '[Message deleted]' ? h('deleted') : thread.last_message === 'Attachment' ? h('attachment')
    : thread.last_message === 'Order reference' ? h('orderReference') : thread.last_message ?? h('noMessagesYet');
  if (!thread.last_message || !thread.last_sender || thread.channel === 'announcement' || !(thread.is_group || thread.channel === 'ceriga')) return text;
  return (thread.last_sender === 'you' ? h('you') : firstName(thread.last_sender)) + ': ' + text;
}

/** Messages (Figma "redesigned pages" → Messages · MF 01–03 and SA 01–05): one inbox for Ceriga ↔ factory chats,
 *  team groups, person-to-person chats, announcements and read-only admin viewing. */
export function MessagesHub({ role }: { role: Role }) {
  useCerigaTranslation();
  const { user } = useAuth();
  const me = user?.id ?? '';
  const [data, setData] = useState<HubList | null>(null), [listError, setListError] = useState('');
  const [active, setActive] = useState(''), [filter, setFilter] = useState<Filter>('all'), [query, setQuery] = useState('');
  const [found, setFound] = useState<Map<string, string>>(new Map()), [creating, setCreating] = useState(false), [chatOpen, setChatOpen] = useState(false);
  const [sideOpen, setSideOpen] = useState(() => typeof window === 'undefined' || !window.matchMedia || window.matchMedia('(min-width: 1180px)').matches);
  const [sideTab, setSideTab] = useState<SideTab>('people'), [notice, setNotice] = useState('');
  const requested = useRef(typeof window === 'undefined' ? null : new URLSearchParams(window.location.search));

  const refresh = useCallback(async () => {
    try { setData(await listChats()); setListError(''); } catch (cause) { setListError(errorText(cause)); }
  }, []);
  useEffect(() => { void refresh(); return subscribeChatUpdates(() => { void refresh(); }); }, [refresh]);

  const threads = useMemo(() => data?.threads ?? [], [data]);
  const announcement = threads.find(thread => thread.channel === 'announcement');
  const rows = useMemo<HubThread[]>(() => role === 'superadmin' && data && !announcement ? [{
    id: ANNOUNCEMENTS, channel: 'announcement', scope: null, is_group: false, section: 'announcements', title: null, other_id: null, factory_id: null, factory_name: null, member_count: 0,
    last_message: null, last_message_at: '', last_sender: null, unread: 0, starred: false, archived: false, muted: false, view_only: false, assigned_to: null, topic: null, linked_order_id: null,
  }, ...threads] : threads, [role, data, announcement, threads]);

  const open = useCallback(async (id: string) => {
    setNotice('');
    if (id === ANNOUNCEMENTS && !threads.some(thread => thread.id === id)) {
      const existing = threads.find(thread => thread.channel === 'announcement');
      if (existing) { setActive(existing.id); setChatOpen(true); return; }
      if (role !== 'superadmin') return;
      try { const real = await announcementThread(); await refresh(); setActive(real); setChatOpen(true); } catch (cause) { setNotice(translateInterfaceLabel(errorText(cause))); }
      return;
    }
    setActive(id); setChatOpen(true);
  }, [threads, role, refresh]);

  // Links from notifications and other pages: ?chat=announcements|<id>, and ?factory=<id> for superadmins.
  useEffect(() => {
    const params = requested.current; if (!data || !params) return;
    requested.current = null;
    const chat = params.get('chat'), factory = params.get('factory');
    if (chat) void open(chat === ANNOUNCEMENTS ? ANNOUNCEMENTS : chat);
    else if (factory && role === 'superadmin') void startSharedChat(factory).then(async id => { await refresh(); setActive(id); setChatOpen(true); }, cause => setNotice(translateInterfaceLabel(errorText(cause))));
  }, [data, open, refresh, role]);

  useEffect(() => {
    const words = query.trim();
    if (words.length < 2) { setFound(new Map()); return; }
    let live = true;
    const timer = window.setTimeout(() => void searchChatMessages(words).then(hits => { if (live) setFound(new Map(hits.map(hit => [hit.thread_id, hit.body]))); }, () => undefined), 280);
    return () => { live = false; window.clearTimeout(timer); };
  }, [query]);

  const q = query.trim().toLocaleLowerCase();
  const visible = rows.filter(thread => {
    if (filter === 'archived' ? !thread.archived : thread.archived) return false;
    if (filter === 'unread' && !thread.unread) return false;
    if (filter === 'starred' && !thread.starred) return false;
    if (!q) return true;
    return [threadTitle(thread, role), thread.last_message, thread.factory_name, thread.topic].some(value => value?.toLocaleLowerCase().includes(q)) || found.has(thread.id);
  });
  const thread = rows.find(item => item.id === active) ?? null;
  const noAccess = /not available/i.test(listError);

  return <div className={'mh' + (chatOpen && thread ? ' is-chat-open' : '') + (sideOpen && thread ? ' has-side' : '')}>
    <aside className="mh-list" aria-label={h('chats')}>
      <div className="mh-list-head">
        <h1>{h('title')}</h1>
        {!noAccess && <button type="button" className="mh-btn mh-btn-primary mh-btn-small" onClick={() => setCreating(true)}><Plus size={13} aria-hidden />{h('newChat')}</button>}
      </div>
      <label className="mh-search"><Search size={13} aria-hidden /><input type="search" value={query} placeholder={h('searchHint')} aria-label={h('searchHint')} onChange={event => setQuery(event.target.value)} /></label>
      <div className="mh-filters" role="group" aria-label={h('filter')}>
        {(['all', 'unread', 'starred', 'archived'] as Filter[]).map(id => <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>{h('filter_' + id)}</button>)}
      </div>
      {notice && <p role="status" className="mh-notice">{notice}</p>}
      <div className="mh-threads">
        {listError ? <div role="alert" className="mh-empty"><p>{noAccess ? h('noAccess') : translateInterfaceLabel(listError)}</p>{!noAccess && <button type="button" className="mh-btn mh-btn-small" onClick={() => void refresh()}>{h('retry')}</button>}</div>
          : !data ? <p role="status" className="mh-empty">{h('loading')}</p>
          : !visible.length ? <div className="mh-empty"><p>{rows.length && (q || filter !== 'all') ? h('noMatches') : h('noChats')}</p>
              {(q || filter !== 'all') && rows.length > 0 && <button type="button" className="mh-btn mh-btn-small" onClick={() => { setQuery(''); setFilter('all'); }}>{h('clearFilters')}</button>}</div>
          : ORDER[role].map(section => {
            const items = visible.filter(item => item.section === section);
            if (!items.length) return null;
            return <section key={section} className="mh-section" aria-label={h('sec_' + role + '_' + section)}>
              <h2>{h('sec_' + role + '_' + section)}</h2>
              {items.map(item => <button key={item.id} type="button" className="mh-thread" aria-pressed={item.id === active} onClick={() => void open(item.id)}>
                {threadAvatar(item, role)}
                <span className="mh-thread-main">
                  <span className="mh-thread-top">
                    <strong>{threadTitle(item, role)}</strong>
                    {item.starred && <Star size={11} className="mh-star" aria-label={h('starred')} />}
                    {item.channel === 'announcement' && <em className="mh-badge">{h('pinned')}</em>}
                    {item.section === 'view' && <em className="mh-badge is-blue">{h('adminView')}</em>}
                    {item.muted && <em className="mh-badge">{h('muted')}</em>}
                    <time dateTime={item.last_message_at || undefined}>{listTime(item.last_message_at)}</time>
                  </span>
                  <span className="mh-thread-bottom">
                    <span className="mh-preview">{q && found.has(item.id) ? found.get(item.id) : preview(item)}</span>
                    {item.unread > 0 && !item.muted && <span className="mh-unread-count" aria-label={h('unreadCount', { count: item.unread })}>{item.unread}</span>}
                  </span>
                </span>
              </button>)}
            </section>;
          })}
      </div>
    </aside>
    {thread && data ? <Conversation key={thread.id} role={role} me={me} thread={thread} list={data} sideOpen={sideOpen} sideTab={sideTab}
      onSide={(open, tab) => { setSideOpen(open); if (tab) setSideTab(tab); }} onBack={() => setChatOpen(false)} onLeave={() => { setActive(''); setChatOpen(false); }} onChanged={refresh} />
      : <section className="mh-chat mh-blank"><div><h2>{data && !rows.length ? h('noChats') : h('chooseChat')}</h2><p>{h('blankHelp_' + role)}</p>
        {data && !noAccess && <button type="button" className="mh-btn mh-btn-primary" onClick={() => setCreating(true)}>{h('newChat')}</button>}{role === 'manufacturer' && <OrderShelf />}</div></section>}
    <NewChatDialog role={role} open={creating} onClose={() => setCreating(false)} onCreated={async id => { setCreating(false); await refresh(); setActive(id); setChatOpen(true); }} />
  </div>;
}

function Conversation({ role, me, thread, list, sideOpen, sideTab, onSide, onBack, onLeave, onChanged }: {
  role: Role; me: string; thread: HubThread; list: HubList; sideOpen: boolean; sideTab: SideTab; onSide: (open: boolean, tab?: SideTab) => void;
  onBack: () => void; onLeave: () => void; onChanged: () => Promise<void> | void;
}) {
  const reader = activeLocale();
  const [messages, setMessages] = useState<HubMessage[]>([]), [info, setInfo] = useState<HubInfo | null>(null), [stats, setStats] = useState<AnnouncementStats | null>(null);
  const [loading, setLoading] = useState(true), [error, setError] = useState(''), [reload, setReload] = useState(0);
  const [search, setSearch] = useState<string | null>(null), [unseen, setUnseen] = useState(false), [actionError, setActionError] = useState('');
  const bottom = useRef<HTMLDivElement>(null), nearBottom = useRef(true), lastId = useRef('');
  const announcement = thread.channel === 'announcement', superadmin = role === 'superadmin';
  const translate = list.settings.auto_translate;

  useEffect(() => {
    let live = true;
    const load = async () => {
      try {
        const [rows, details] = await Promise.all([chatMessages(thread.id), chatInfo(thread.id)]);
        if (!live) return;
        setMessages(rows); setInfo(details); setError('');
        if (announcement && superadmin) void announcementStats().then(value => { if (live) setStats(value); }, () => undefined);
        if (document.visibilityState !== 'hidden') { await markChatRead(thread.id); if (live) void onChanged(); }
      } catch (cause) { if (live) setError(errorText(cause)); }
      finally { if (live) setLoading(false); }
    };
    void load();
    const stop = subscribeChatUpdates(() => { void load(); });
    return () => { live = false; stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [thread.id, reload]);
  useEffect(() => { if (thread.view_only && thread.channel === 'team') void logChatView(thread.id).catch(() => undefined); }, [thread.id, thread.view_only, thread.channel]);
  useEffect(() => {
    const last = messages.at(-1)?.id ?? '';
    if (nearBottom.current) { bottom.current?.scrollIntoView?.({ block: 'nearest' }); setUnseen(false); }
    else if (last && lastId.current && last !== lastId.current) setUnseen(true);
    lastId.current = last;
  }, [messages]);

  const title = threadTitle(thread, role);
  const people = info?.people ?? [];
  const names = (group: 'ceriga' | 'factory') => people.filter(person => person.group === group).map(person => person.name);
  const subtitle = !info ? '' : announcement ? superadmin
      ? stats?.messages.length ? h('annSubAdmin', { factories: Math.max(...stats.messages.map(item => item.factories)), people: Math.max(...stats.messages.map(item => item.people)) }) : h('annSubAdminEmpty')
      : h('annSubFactory')
    : thread.channel === 'ceriga' ? role === 'manufacturer'
      ? h('supportSubFactory', { ceriga: joinNames(names('ceriga')) || 'Ceriga', team: names('factory').map(firstName).join(', ') })
      : [h('peopleCount', { count: people.length }), h('cerigaAndFactory'), translate && h('autoTranslateOn')].filter(Boolean).join(' · ')
    : thread.channel === 'alibaba' ? h('alibaba')
    : thread.scope === 'cross' ? h('crossSub', { factory: thread.factory_name || '' })
    : thread.is_group ? [h(thread.scope === 'ceriga' ? 'cerigaTeam' : 'yourTeam'), h('peopleCount', { count: people.length }), info.admins_can_read && h(thread.scope === 'ceriga' ? 'superadminsCanReadShort' : 'adminsCanReadShort')].filter(Boolean).join(' · ')
    : thread.view_only ? h(thread.scope === 'ceriga' ? 'directCeriga' : 'directTeamView') : h('directTeam');

  const shownMessages = search?.trim() ? messages.filter(message => message.body.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())) : messages;
  const lastOwn = [...messages].reverse().find(message => message.sender_user_id === me && !message.deleted_at);
  const seenBy = lastOwn && info ? info.reads.filter(read => read.at >= lastOwn.created_at).map(read => firstName(read.name)) : [];
  const canPost = !!info?.can_post && !thread.view_only;

  async function state(field: 'starred' | 'archived' | 'muted' | 'marked_unread', value: boolean) {
    setActionError('');
    try { await setChatState(thread.id, field, value); await onChanged(); if (field === 'marked_unread' && value) onLeave(); } catch (cause) { setActionError(translateInterfaceLabel(errorText(cause))); }
  }
  async function pin(message: HubMessage) {
    setActionError('');
    try { await pinChatMessage(message.id, !message.pinned_at); setReload(value => value + 1); } catch (cause) { setActionError(translateInterfaceLabel(errorText(cause))); }
  }
  const jump = (id: string) => document.getElementById('mh-m-' + id)?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });

  return <>
    <section className="mh-chat" aria-label={h('conversation')}>
      <header className="mh-chat-head">
        <BackButton className="mh-back" iconOnly aria-label={h('back')} onClick={onBack}>{h('back')}</BackButton>
        {threadAvatar(thread, role, 'lg')}
        <div className="mh-chat-title"><h2>{thread.is_group ? '# ' + title : title}</h2>{subtitle && <p title={subtitle}>{subtitle}</p>}</div>
        <div className="mh-chat-actions">
          <button type="button" className="mh-btn mh-btn-small" aria-pressed={search !== null} onClick={() => setSearch(value => value === null ? '' : null)}>{h('search')}</button>
          <button type="button" className="mh-btn mh-btn-small" aria-pressed={sideOpen && sideTab === 'files'} onClick={() => onSide(!(sideOpen && sideTab === 'files'), 'files')}>{h('files')}</button>
          <button type="button" className="mh-btn mh-btn-small mh-info-toggle" aria-pressed={sideOpen && sideTab === 'people'} onClick={() => onSide(!(sideOpen && sideTab === 'people'), 'people')}>{h('info')}</button>
          {thread.id !== ANNOUNCEMENTS && <DropdownMenu>
            <DropdownMenuTrigger asChild><button type="button" className="mh-btn mh-btn-small mh-more" aria-label={h('more')}><MoreHorizontal size={14} aria-hidden /></button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="mh-menu">
              <DropdownMenuItem onSelect={() => void state('starred', !thread.starred)}>{h(thread.starred ? 'unstar' : 'star')}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void state('muted', !thread.muted)}>{h(thread.muted ? 'unmute' : 'mute')}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void state('archived', !thread.archived)}>{h(thread.archived ? 'unarchive' : 'archive')}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void state('marked_unread', true)}>{h('markUnread')}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>}
        </div>
      </header>
      {search !== null && <div className="mh-find"><Search size={13} aria-hidden /><input autoFocus type="search" value={search} placeholder={h('searchChat')} aria-label={h('searchChat')} onChange={event => setSearch(event.target.value)} />
        {search.trim() && <span>{h('matches', { count: shownMessages.length })}</span>}</div>}
      {thread.view_only && thread.channel === 'team' && <div className="mh-viewing" role="note"><b>{h(superadmin ? 'viewingAsSuperadmin' : 'viewingAsFactoryAdmin')}</b><span>{h('viewingBanner')}</span>
        <button type="button" className="mh-btn mh-btn-small" onClick={onLeave}>{h('leave')}</button></div>}
      {(error || actionError) && <div role="alert" className="mh-alert"><span>{translateInterfaceLabel(error || actionError)}</span>{error && <button type="button" className="mh-btn mh-btn-small" onClick={() => setReload(value => value + 1)}>{h('retry')}</button>}</div>}
      <div className="mh-history" role="log" aria-label={h('history')} aria-busy={loading} onScroll={event => { const el = event.currentTarget; nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90; if (nearBottom.current) setUnseen(false); }}>
        {loading && !messages.length ? <p role="status" className="mh-empty">{h('loadingChat')}</p>
          : !shownMessages.length ? !error && <div className="mh-empty"><strong>{search?.trim() ? h('noMatches') : h('noMessagesYet')}</strong>{!search?.trim() && <p>{h(announcement && !superadmin ? 'noAnnouncementsYet' : 'startHelp')}</p>}</div>
          : shownMessages.map((message, index) => {
            const own = message.sender_user_id === me || (announcement && superadmin && message.sender === 'admin');
            const previous = shownMessages[index - 1];
            const day = !previous || chatDayKey(previous.created_at) !== chatDayKey(message.created_at);
            const author = info?.authors[message.sender_user_id ?? ''] ?? (message.sender === 'admin' ? 'Ceriga' : h('someone'));
            const fromCeriga = message.sender === 'admin' && role === 'manufacturer';
            const stat = announcement && superadmin ? stats?.messages.find(item => item.id === message.id) : null;
            return <div key={message.id} id={'mh-m-' + message.id} className="mh-entry">
              {day && <ChatDay date={message.created_at} />}
              <div className={'mh-message ' + (own ? 'is-own' : 'is-in')}>
                {!own && <Avatar text={initials(author)} color={fromCeriga ? BRAND : colorFor(message.sender_user_id || author)} round size="sm" />}
                <div className="mh-message-body">
                  <div className="mh-meta">
                    {!own && <strong>{fromCeriga && thread.channel !== 'announcement' ? h('fromCeriga', { name: author }) : author}</strong>}
                    <time dateTime={message.created_at}>{clock(message.created_at)}</time>
                    {message.edited_at && !message.deleted_at && <span>{h('edited')}</span>}
                    {message.pinned_at && !message.deleted_at && <span className="mh-pinned"><Pin size={10} aria-hidden />{h('pinned')}</span>}
                    {!message.deleted_at && <span className="mh-message-tools">
                      {canPost && <button type="button" onClick={() => void pin(message)}>{h(message.pinned_at ? 'unpin' : 'pin')}</button>}
                      {message.sender_user_id === me && thread.channel !== 'alibaba' && <ChatMessageActions id={message.id} body={message.body} expected={message.edited_at || message.created_at} onChanged={() => setReload(value => value + 1)} />}
                    </span>}
                  </div>
                  <div className="mh-bubble">
                    {message.deleted_at ? <p className="mh-text mh-deleted">{h('deleted')}</p> : <>
                      <MessageText text={message.body} lang={message.lang} reader={reader} translate={translate && !own} />
                      {message.order_id && <ChatOrderReference id={message.order_id} phase={message.order_phase} admin={superadmin} />}
                      <Attachments files={message.attachments} dark={own} />
                    </>}
                  </div>
                  {stat && <p className="mh-seen">{h('seenByCount', { seen: stat.seen, people: stat.people, factoriesSeen: stat.factories_seen, factories: stat.factories })}{message.audience && message.audience.type !== 'all' ? ' · ' + audienceLabel(message.audience) : ''}</p>}
                  {!announcement && message.id === lastOwn?.id && seenBy.length > 0 && <p className="mh-seen">{h('seenBy', { names: seenBy.join(', ') })}</p>}
                </div>
              </div>
            </div>;
          })}
        <div ref={bottom} />
      </div>
      {unseen && <button type="button" className="mh-jump" onClick={() => { nearBottom.current = true; setUnseen(false); bottom.current?.scrollIntoView?.({ block: 'nearest' }); }}>{h('newBelow')}<ArrowDown size={12} aria-hidden /></button>}
      {thread.view_only || (info && !info.can_post) ? <p className="mh-readonly">{h(announcement ? 'announcementFooter' : thread.view_only ? 'viewingFooter' : 'cannotPost')}</p>
        : announcement ? <AnnouncementComposer disabled={!info} onPosted={() => setReload(value => value + 1)} />
        : <Composer key={thread.id} role={role} thread={thread} info={info} reader={reader} translate={translate} onSent={() => { nearBottom.current = true; setReload(value => value + 1); }} />}
    </section>
    {sideOpen && <HubSide role={role} thread={thread} info={info} messages={messages} tab={sideTab} onTab={tab => onSide(true, tab)} onClose={() => onSide(false)} onChanged={() => { setReload(value => value + 1); void onChanged(); }} stats={stats} onJump={jump} />}
  </>;
}

function audienceLabel(audience: NonNullable<HubMessage['audience']>) {
  return audience.type === 'country' ? h('onlyCountry', { country: audience.country ?? '' }) : h('pickedCount', { count: audience.factory_ids.length });
}

function Composer({ role, thread, info, reader, translate, onSent }: { role: Role; thread: HubThread; info: HubInfo | null; reader: string; translate: boolean; onSent: () => void }) {
  const [text, setText] = useState(() => drafts.get(thread.id) ?? ''), [files, setFiles] = useState<Pending[]>([]), [order, setOrder] = useState<MessageOrder | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [picker, setPicker] = useState(false), [quick, setQuick] = useState<QuickReply[]>([]);
  const fileInput = useRef<HTMLInputElement>(null), photoInput = useRef<HTMLInputElement>(null), filesRef = useRef(files);
  filesRef.current = files;
  const alibaba = thread.channel === 'alibaba', support = thread.channel === 'ceriga';
  useEffect(() => { drafts.set(thread.id, text); }, [thread.id, text]);
  useEffect(() => () => revoke(filesRef.current), []);
  useEffect(() => {
    if (role !== 'superadmin') return;
    quickRepliesCache ??= listQuickReplies().catch(() => { quickRepliesCache = null; return []; });
    let live = true; void quickRepliesCache.then(value => { if (live) setQuick(value); });
    return () => { live = false; };
  }, [role]);
  const add = (chosen: File[]) => { const accepted = pendingFrom(chosen, setError); if (accepted.length) setFiles(previous => [...previous, ...accepted]); };
  const ready = !busy && !!info && (text.trim().length > 0 || (!alibaba && (files.length > 0 || !!order)));
  async function send() {
    if (!ready) return;
    setBusy(true); setError('');
    try {
      if (alibaba) await sendAdminChatMessage({ threadId: thread.id, body: text.trim() });
      else await sendChatMessage(thread.id, role === 'superadmin', text, files.map(({ id: _id, ...file }) => file), order?.id);
      revoke(files); setFiles([]); setOrder(null); setText(''); drafts.delete(thread.id); onSent();
    } catch (cause) { setError(translateInterfaceLabel(errorText(cause, 'sendError'))); }
    finally { setBusy(false); }
  }
  const myLanguage = languageName(reader, reader);
  return <form className="mh-composer" onSubmit={event => { event.preventDefault(); void send(); }}
    onDragOver={event => { if (!alibaba) event.preventDefault(); }} onDrop={event => { if (alibaba) return; event.preventDefault(); add(Array.from(event.dataTransfer.files)); }}>
    {quick.length > 0 && !alibaba && <div className="mh-quick"><span>{h('quickReplies')}</span>{quick.map(reply => <button key={reply.id} type="button" disabled={busy} onClick={() => setText(value => value.trim() ? value.trimEnd() + ' ' + reply.body : reply.body)}>{reply.body}</button>)}</div>}
    {error && <p role="alert" className="mh-error">{error}</p>}
    {order && <div className="mh-pending-order"><ChatOrderReference id={order.id} phase={order.phase} admin={role === 'superadmin'} pending /><button type="button" className="mh-link" disabled={busy} onClick={() => setOrder(null)}>{h('remove')}</button></div>}
    {files.length > 0 && <PendingList files={files} disabled={busy} onRemove={id => setFiles(previous => { revoke(previous.filter(file => file.id === id)); return previous.filter(file => file.id !== id); })} />}
    <div className="mh-compose-row">
      <textarea rows={1} value={text} disabled={busy} aria-label={h('message')} placeholder={thread.is_group ? h('messageGroup', { name: thread.title ?? '' }) : h('writeMessage')}
        onChange={event => setText(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && !window.matchMedia?.('(pointer: coarse)')?.matches) { event.preventDefault(); void send(); } }} />
      {!alibaba && <>
        <button type="button" className="mh-btn" disabled={busy} onClick={() => fileInput.current?.click()}>{h('attach')}</button>
        <button type="button" className="mh-btn" disabled={busy} onClick={() => photoInput.current?.click()}>{h('photo')}</button>
        <VoiceButton disabled={busy} onError={setError} onRecorded={(file, seconds) => { const accepted = pendingFrom([file], setError, 'audio', seconds); if (accepted.length) setFiles(previous => [...previous, ...accepted]); }} />
        {support && <button type="button" className="mh-btn" disabled={busy} onClick={() => setPicker(true)}>{h('order')}</button>}
      </>}
      <button type="submit" className="mh-btn mh-btn-primary" disabled={!ready}>{busy ? h('sending') : h('send')}</button>
    </div>
    <input ref={fileInput} type="file" multiple hidden aria-label={h('attach')} onChange={event => { add(Array.from(event.target.files ?? [])); event.target.value = ''; }} />
    <input ref={photoInput} type="file" accept="image/*" capture="environment" multiple hidden aria-label={h('photo')} onChange={event => { add(Array.from(event.target.files ?? [])); event.target.value = ''; }} />
    <p className="mh-hint">{alibaba ? h('alibabaTextOnly') : translate ? h(translationAvailable() ? 'translateHint' : 'translateUnavailable', { language: myLanguage }) : h('noTranslateHint', { language: myLanguage })}</p>
    {picker && <ChatOrderPicker threadId={thread.id} open onClose={() => setPicker(false)} onSelect={selected => { setOrder(selected); setPicker(false); }} />}
  </form>;
}

/** Superadmin announcement composer (Figma SA 04): who should get it, then post. Factories read it in their own language. */
function AnnouncementComposer({ disabled, onPosted }: { disabled: boolean; onPosted: () => void }) {
  const [text, setText] = useState(''), [files, setFiles] = useState<Pending[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [factories, setFactories] = useState<HubContact[] | null>(null), [type, setType] = useState<Audience['type']>('all'), [country, setCountry] = useState(''), [picked, setPicked] = useState<string[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => { void chatPeople().then(people => setFactories(people.factories ?? []), () => setFactories([])); }, []);
  const countries = [...new Set((factories ?? []).map(factory => factory.country?.trim()).filter((value): value is string => !!value))].sort();
  const audience: Audience = type === 'country' ? { type, country } : type === 'factories' ? { type, ids: picked } : { type: 'all' };
  const ready = !busy && !disabled && (text.trim().length > 0 || files.length > 0) && (type !== 'country' || !!country) && (type !== 'factories' || picked.length > 0);
  async function post() {
    if (!ready) return;
    setBusy(true); setError('');
    try { await postAnnouncement(text, files.map(({ id: _id, ...file }) => file), audience); revoke(files); setFiles([]); setText(''); onPosted(); }
    catch (cause) { setError(translateInterfaceLabel(errorText(cause, 'sendError'))); } finally { setBusy(false); }
  }
  const chip = (id: Audience['type'], label: ReactNode) => <button type="button" aria-pressed={type === id} disabled={busy} onClick={() => setType(id)}>{label}</button>;
  return <form className="mh-composer" onSubmit={event => { event.preventDefault(); void post(); }}>
    <div className="mh-quick mh-audience" role="group" aria-label={h('sendTo')}>
      <span>{h('sendTo')}</span>{chip('all', h('allFactories'))}
      {countries.length > 0 && chip('country', h('oneCountry'))}
      {chip('factories', h('pickFactories'))}
    </div>
    {type === 'country' && <select className="mh-input" aria-label={h('country')} value={country} disabled={busy} onChange={event => setCountry(event.target.value)}>
      <option value="">{h('chooseCountry')}</option>{countries.map(name => <option key={name} value={name}>{name}</option>)}</select>}
    {type === 'factories' && <div className="mh-pick mh-pick-inline" role="group" aria-label={h('pickFactories')}>{factories === null ? <p className="mh-muted">{h('loading')}</p>
      : factories.map(factory => <label key={factory.id} className="mh-pick-row"><input type="checkbox" checked={picked.includes(factory.id)} disabled={busy}
          onChange={() => setPicked(previous => previous.includes(factory.id) ? previous.filter(id => id !== factory.id) : [...previous, factory.id])} /><span><strong>{factory.name}</strong>{factory.country && <small>{factory.country}</small>}</span></label>)}</div>}
    {error && <p role="alert" className="mh-error">{error}</p>}
    {files.length > 0 && <PendingList files={files} disabled={busy} onRemove={id => setFiles(previous => { revoke(previous.filter(file => file.id === id)); return previous.filter(file => file.id !== id); })} />}
    <div className="mh-compose-row">
      <textarea rows={1} value={text} disabled={busy} aria-label={h('announcement')} placeholder={h('announcementHint')} onChange={event => setText(event.target.value)} />
      <button type="button" className="mh-btn" disabled={busy} onClick={() => fileInput.current?.click()}>{h('attach')}</button>
      <button type="submit" className="mh-btn mh-btn-primary" disabled={!ready}>{busy ? h('posting') : h('post')}</button>
    </div>
    <input ref={fileInput} type="file" multiple hidden aria-label={h('attach')} onChange={event => { const accepted = pendingFrom(Array.from(event.target.files ?? []), setError); if (accepted.length) setFiles(previous => [...previous, ...accepted]); event.target.value = ''; }} />
  </form>;
}
