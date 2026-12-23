import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { X } from 'lucide-react';
import { activeLocale, translateInterfaceLabel } from '../../i18n/i18n';
import { ChatOrderPicker } from '../chat/ChatTools';
import { adminChatAssignees, adminChatDetails, updateAdminChatThread, type InboxAssignee, type InboxDetails } from '../../lib/adminChatDb';
import { orderCode } from '../../lib/ordersBoard';
import { addChatMember, chatPeople, nudgeFactories, type AnnouncementStats, type HubContact, type HubInfo, type HubMessage, type HubPerson, type HubThread } from '../../lib/chatHub';
import { Avatar, BRAND, clock, colorFor, errorText, fileSize, h, initials, listTime } from './hubParts';

export type SideTab = 'people' | 'files' | 'pinned';
const ROLE_KEYS = new Set(['owner', 'admin', 'production', 'sales', 'staff', 'account_manager', 'ceriga']);
const roleText = (person: HubPerson) => [person.role && ROLE_KEYS.has(person.role) ? h('role_' + person.role) : person.group === 'ceriga' ? h('role_ceriga') : h('role_member'), person.is_you && h('you')].filter(Boolean).join(' · ');
const dayLabel = (iso: string) => new Date(iso).toLocaleDateString(activeLocale(), { day: 'numeric', month: 'short' });
const when = (iso: string) => (new Date(iso).toDateString() === new Date().toDateString() ? h('today') : dayLabel(iso)) + ' ' + clock(iso);

/** Right-hand panel (Figma: People · Files · Pinned, plus the notes about admin viewing, handover and announcements). */
export function HubSide({ role, thread, info, messages, tab, onTab, onClose, onChanged, stats, onJump }: {
  role: 'superadmin' | 'manufacturer'; thread: HubThread; info: HubInfo | null; messages: HubMessage[]; tab: SideTab; onTab: (tab: SideTab) => void;
  onClose: () => void; onChanged: () => void; stats: AnnouncementStats | null; onJump: (id: string) => void;
}) {
  const files = messages.filter(message => !message.deleted_at).flatMap(message => message.attachments.map(file => ({ ...file, at: message.created_at }))).reverse();
  const pinned = messages.filter(message => message.pinned_at && !message.deleted_at);
  const announcement = thread.channel === 'announcement';
  return <aside className="mh-side" aria-label={h('chatInfo')}>
    <div className="mh-side-tabs">
      <div role="tablist" aria-label={h('chatInfo')}>
        {(['people', 'files', 'pinned'] as SideTab[]).map(id => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => onTab(id)}>
          {h('tab_' + id)}{id === 'pinned' && pinned.length > 0 && <span className="mh-count">{pinned.length}</span>}</button>)}
      </div>
      <button type="button" className="mh-icon mh-side-close" aria-label={h('closeInfo')} onClick={onClose}><X size={14} aria-hidden /></button>
    </div>
    <div className="mh-side-body">
      {tab === 'files' ? <FileList files={files} />
        : tab === 'pinned' ? pinned.length ? <ul className="mh-pins">{pinned.map(message => <li key={message.id}><button type="button" onClick={() => onJump(message.id)}>
            <strong>{info?.authors[message.sender_user_id ?? ''] ?? h('someone')}</strong><span>{message.body || h('attachment')}</span><small>{dayLabel(message.created_at)}</small></button></li>)}</ul>
          : <p className="mh-muted">{h('noPins')}</p>
        : announcement ? <AnnouncementSide role={role} stats={stats} onChanged={onChanged} />
        : !info ? <p role="status" className="mh-muted">{h('loading')}</p>
        : <People role={role} thread={thread} info={info} files={files} onChanged={onChanged} />}
    </div>
  </aside>;
}

function FileList({ files }: { files: (HubMessage['attachments'][number] & { at: string })[] }) {
  if (!files.length) return <p className="mh-muted">{h('noFiles')}</p>;
  return <ul className="mh-files">{files.map((file, index) => <li key={index}>
    <a href={file.url || undefined} target="_blank" rel="noopener noreferrer" download={file.name}>
      {file.kind === 'image' && file.url ? <img src={file.url} alt="" /> : <span className="mh-file-ext">{file.kind === 'audio' ? '♪' : file.name.split('.').pop()?.slice(0, 4).toUpperCase()}</span>}
      <span><strong>{file.kind === 'audio' ? h('voiceNoteShort') : file.name}</strong><small>{[fileSize(file.size), listTime(file.at)].filter(Boolean).join(' · ')}</small></span>
    </a></li>)}</ul>;
}

function People({ role, thread, info, files, onChanged }: { role: 'superadmin' | 'manufacturer'; thread: HubThread; info: HubInfo; files: { url: string; kind: string; name: string }[]; onChanged: () => void }) {
  const ceriga = info.people.filter(person => person.group === 'ceriga'), factory = info.people.filter(person => person.group === 'factory');
  const viewing = thread.view_only && thread.channel === 'team';
  const factoryHeading = role === 'manufacturer' ? h('yourTeam') : info.factory_name || h('factory');
  const groups: [string, HubPerson[]][] = thread.channel === 'team' && !viewing && thread.scope !== 'cross'
    ? [[h('members', { count: info.people.length }), info.people]]
    : viewing ? [[h('inThisChat'), info.people]]
    : [[h('ceriga'), ceriga], [factoryHeading, factory]];
  const thumbs = files.filter(file => file.kind === 'image' && file.url).slice(0, 6);
  return <>
    {groups.filter(([, people]) => people.length).map(([heading, people]) => <section key={heading} className="mh-side-section">
      <h3>{heading}</h3>
      <ul className="mh-people">{people.map(person => <li key={person.id}>
        <Avatar text={initials(person.name)} color={person.group === 'ceriga' && thread.scope !== 'ceriga' && thread.channel !== 'team' ? BRAND : colorFor(person.id)} round size="sm" />
        <span><strong>{person.name}</strong><small>{roleText(person)}</small></span>
        {person.lang && <em className="mh-lang">{person.lang.split('-')[0].toUpperCase()}</em>}
      </li>)}</ul>
    </section>)}
    {thread.is_group && info.can_post && <AddMember thread={thread} info={info} role={role} onChanged={onChanged} />}
    {thumbs.length > 0 && <section className="mh-side-section"><h3>{h('recentFiles')}</h3><div className="mh-thumbs">{thumbs.map((file, index) => <a key={index} href={file.url} target="_blank" rel="noopener noreferrer"><img src={file.url} alt={file.name} /></a>)}</div></section>}
    {info.handover && <div className="mh-card is-info"><b>{h('handover')}</b>
      <p>{info.handover.cover ? h('handoverText', { name: info.handover.name, from: dayLabel(info.handover.starts_on), to: dayLabel(info.handover.ends_on), cover: info.handover.cover })
        : h('handoverNoCover', { name: info.handover.name, from: dayLabel(info.handover.starts_on), to: dayLabel(info.handover.ends_on) })}</p></div>}
    {thread.channel === 'team' && thread.scope !== 'cross' && !viewing && info.admins_can_read && <div className="mh-card is-info"><b>{h(thread.scope === 'ceriga' ? 'superadminsCanRead' : 'adminsCanRead')}</b><p>{h('adminsCanReadHelp')}</p></div>}
    {viewing && role === 'manufacturer' && <div className="mh-card is-info"><b>{h('whatAdminsSee')}</b><p>{h('whatAdminsSeeHelp')}</p></div>}
    {info.audit && info.audit.length > 0 && <div className="mh-card is-warn"><b>{h('auditLog')}</b>{info.audit.map((entry, index) => <p key={index}>{h('viewedBy', { name: entry.name, when: when(entry.at) })}</p>)}</div>}
    {viewing && role === 'superadmin' && <div className="mh-card is-info"><b>{h('whatMembersSee')}</b><p>“{info.notice || h('defaultNotice')}”</p><p>{h('whatMembersSeeHelp')}</p></div>}
    {role === 'superadmin' && thread.channel === 'ceriga' && <SupportDetails thread={thread} onChanged={onChanged} />}
  </>;
}

function AddMember({ thread, info, role, onChanged }: { thread: HubThread; info: HubInfo; role: 'superadmin' | 'manufacturer'; onChanged: () => void }) {
  const [open, setOpen] = useState(false), [pool, setPool] = useState<HubContact[] | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { if (open && !pool) void chatPeople().then(people => setPool((role === 'superadmin' ? people.ceriga : people.team) ?? []), cause => setError(errorText(cause))); }, [open, pool, role]);
  const candidates = (pool ?? []).filter(person => !info.people.some(member => member.id === person.id));
  async function add(id: string) {
    setBusy(true); setError('');
    try { await addChatMember(thread.id, id); setOpen(false); onChanged(); } catch (cause) { setError(translateInterfaceLabel(errorText(cause))); } finally { setBusy(false); }
  }
  if (!open) return <button type="button" className="mh-btn mh-btn-small" onClick={() => setOpen(true)}>+ {h(role === 'superadmin' ? 'addColleague' : 'addTeammate')}</button>;
  return <div className="mh-add">
    {pool === null && !error ? <p role="status" className="mh-muted">{h('loading')}</p> : candidates.length
      ? <select className="mh-input" aria-label={h(role === 'superadmin' ? 'addColleague' : 'addTeammate')} disabled={busy} defaultValue="" onChange={event => event.target.value && void add(event.target.value)}>
          <option value="">{h('choosePerson')}</option>{candidates.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</select>
      : !error && <p className="mh-muted">{h('everyoneIsIn')}</p>}
    {error && <p role="alert" className="mh-error">{translateInterfaceLabel(error)}</p>}
    <button type="button" className="mh-link" disabled={busy} onClick={() => setOpen(false)}>{h('cancel')}</button>
  </div>;
}

/** Superadmin tools for a factory chat, kept from the previous inbox: account manager, subject and linked order. */
function SupportDetails({ thread, onChanged }: { thread: HubThread; onChanged: () => void }) {
  const [details, setDetails] = useState<InboxDetails | null>(null), [people, setPeople] = useState<InboxAssignee[]>([]), [error, setError] = useState('');
  const [subject, setSubject] = useState<string | null>(null), [busy, setBusy] = useState(false), [picker, setPicker] = useState(false);
  useEffect(() => {
    let live = true; setDetails(null); setError('');
    void adminChatDetails(thread.id).then(value => { if (live) setDetails(value); }, cause => { if (live) setError(errorText(cause)); });
    void adminChatAssignees().then(value => { if (live) setPeople(value); }, () => undefined);
    return () => { live = false; };
  }, [thread.id, thread.assigned_to, thread.topic, thread.linked_order_id]);
  async function change(action: 'assign' | 'topic' | 'link_order', value: string | null) {
    setBusy(true); setError('');
    try { setDetails(await updateAdminChatThread(thread.id, action, value)); setSubject(null); onChanged(); } catch (cause) { setError(errorText(cause)); } finally { setBusy(false); }
  }
  const save = (event: FormEvent) => { event.preventDefault(); if (subject !== null) void change('topic', subject.trim() || null); };
  return <section className="mh-side-section mh-details">
    <h3>{h('details')}</h3>
    {error && <p role="alert" className="mh-error">{translateInterfaceLabel(error)}</p>}
    {!details ? !error && <p role="status" className="mh-muted">{h('loading')}</p> : <>
      <label className="mh-field"><span>{h('accountManager')}</span>
        <select className="mh-input" value={details.assignee?.user_id ?? ''} disabled={busy} onChange={event => void change('assign', event.target.value || null)}>
          <option value="">{h('nobody')}</option>{people.map(person => <option key={person.user_id} value={person.user_id}>{person.is_you ? h('meName', { name: person.name }) : person.name}</option>)}</select></label>
      <div className="mh-field"><span>{h('subject')}</span>
        {subject === null ? <div className="mh-row"><p>{details.topic || <span className="mh-muted">{h('noSubject')}</span>}</p><button type="button" className="mh-link" disabled={busy} onClick={() => setSubject(details.topic ?? '')}>{h(details.topic ? 'edit' : 'add')}</button></div>
          : <form className="mh-row" onSubmit={save}><input className="mh-input" maxLength={120} aria-label={h('subject')} value={subject} autoFocus onChange={event => setSubject(event.target.value)} />
            <button type="submit" className="mh-btn mh-btn-small" disabled={busy}>{h('save')}</button></form>}</div>
      <div className="mh-field"><span>{h('linkedOrder')}</span>
        {details.linked_order ? <div className="mh-row"><Link to={`/superadmin/orders/${details.linked_order.id}`}>{orderCode(details.linked_order.id, 'admin')} · {details.linked_order.title}</Link>
          <button type="button" className="mh-link" disabled={busy} onClick={() => void change('link_order', null)}>{h('remove')}</button></div>
          : <button type="button" className="mh-btn mh-btn-small" disabled={busy} onClick={() => setPicker(true)}>{h('linkOrder')}</button>}</div>
      {details.contact?.email && <p className="mh-muted">{details.contact.name} · <a href={`mailto:${details.contact.email}`}>{details.contact.email}</a></p>}
    </>}
    {picker && <ChatOrderPicker threadId={thread.id} open onClose={() => setPicker(false)} onSelect={order => { setPicker(false); void change('link_order', order.id); }} />}
  </section>;
}

function AnnouncementSide({ role, stats, onChanged }: { role: 'superadmin' | 'manufacturer'; stats: AnnouncementStats | null; onChanged: () => void }) {
  const [busy, setBusy] = useState(false), [note, setNote] = useState('');
  if (role === 'manufacturer') return <div className="mh-card is-info"><b>{h('aboutAnnouncements')}</b><p>{h('aboutAnnouncementsHelp')}</p></div>;
  const waiting = stats?.unread_factories ?? [];
  async function nudge() {
    setBusy(true); setNote('');
    try { const sent = await nudgeFactories(waiting.map(factory => factory.id)); setNote(h('nudged', { count: sent })); onChanged(); }
    catch (cause) { setNote(translateInterfaceLabel(errorText(cause))); } finally { setBusy(false); }
  }
  return <>
    <section className="mh-side-section">
      <h3>{stats?.latest_at ? h('notReadSince', { day: listTime(stats.latest_at) }) : h('notReadYet')}</h3>
      {!stats ? <p role="status" className="mh-muted">{h('loading')}</p> : !waiting.length ? <p className="mh-muted">{stats.latest_id ? h('everyoneRead') : h('noAnnouncements')}</p>
        : <ul className="mh-unread">{waiting.map(factory => <li key={factory.id}><strong>{factory.name}</strong><span>{h('readOf', { seen: factory.seen, count: factory.people })}</span></li>)}</ul>}
      {waiting.length > 0 && <button type="button" className="mh-btn mh-btn-small" disabled={busy} onClick={() => void nudge()}>{h('nudge', { count: waiting.length })}</button>}
      {note && <p role="status" className="mh-muted">{note}</p>}
    </section>
    <div className="mh-card is-info"><b>{h('whoCanPost')}</b><p>{h('whoCanPostHelp')}</p></div>
  </>;
}
