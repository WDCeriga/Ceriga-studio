import { useEffect, useState, type FormEvent } from 'react';
import { activeLocale } from '../../../i18n/i18n';
import {
  chatPeople, clearAway, deleteQuickReply, listAway, listQuickReplies, loadChatSettings, saveAway, saveChatSettings, saveQuickReply,
  type AwayEntry, type ChatSettingsRow, type HubContact, type QuickReply,
} from '../../../lib/chatHub';
import { Card, Head, Loading, Problem, Row, Segmented, Toggle, errorText, saveOrThrow, ss, useSave } from './parts';

const m = (key: string, values?: Record<string, unknown>) => ss('msg_' + key, values);
const RULES = ['ceriga_factory', 'ceriga_team', 'factory_team', 'cross'] as const;
const day = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString(activeLocale(), { day: 'numeric', month: 'short' });
const today = () => new Date().toISOString().slice(0, 10);

/** Settings → Messages (Figma "redesigned pages" → Messages · SA 06): who can message whom, admin viewing,
 *  quick replies, translation, away & handover and how long messages are kept. WhatsApp and voice transcripts are not connected. */
export function MessagesSection() {
  const save = useSave();
  const [settings, setSettings] = useState<ChatSettingsRow | null>(null), [error, setError] = useState(''), [reload, setReload] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    let live = true; setError('');
    loadChatSettings().then(value => { if (live) setSettings(value); }, cause => { if (live) setError(errorText(cause)); });
    return () => { live = false; };
  }, [reload]);
  const put = (patch: Partial<ChatSettingsRow>) => void saveOrThrow(save, () => saveChatSettings(patch)).then(setSettings, () => undefined);
  const saveNotice = (event: FormEvent) => { event.preventDefault(); if (notice === null) return; put({ notice: notice.trim() || null }); setNotice(null); };
  return <>
    <Head title={ss('nav_messages')} sub={ss('sub_messages')} />
    {error && <Problem message={error} onRetry={() => setReload(value => value + 1)} />}
    {!settings ? !error && <Loading /> : <div className="ss-two ss-two-wide">
      <div className="ss-stack">
        <Card title={m('whoTitle')} badge={<span className="ss-muted">{m('byRole')}</span>} className="ss-msg-rules">
          <div className="ss-msg-table" role="table" aria-label={m('whoTitle')}>
            <div role="row" className="ss-msg-head"><span role="columnheader">{m('chat')}</span><span role="columnheader">{m('whoStarts')}</span><span role="columnheader"><span className="sr-only">{m('on')}</span></span></div>
            {RULES.map(rule => <div key={rule} role="row" className="ss-msg-row">
              <strong role="cell">{m('rule_' + rule)}</strong><span role="cell" className="ss-muted">{m('starts_' + rule)}</span>
              <span role="cell"><Toggle label={m('rule_' + rule)} checked={settings.rules[rule] !== false} onChange={value => put({ rules: { ...settings.rules, [rule]: value } })} /></span>
            </div>)}
          </div>
          <p className="ss-muted ss-msg-foot">{m('rulesHelp')}</p>
        </Card>
        <Card title={m('viewingTitle')}>
          <Row label={m('superadminRead')} help={m('readOnlyLogged')}><Toggle label={m('superadminRead')} checked={settings.superadmin_read_team} onChange={value => put({ superadmin_read_team: value })} /></Row>
          <Row label={m('factoryAdminRead')} help={m('readOnlyLogged')}><Toggle label={m('factoryAdminRead')} checked={settings.factory_admin_read_team} onChange={value => put({ factory_admin_read_team: value })} /></Row>
          <div className="ss-msg-notice">
            <p className="ss-label">{m('noticeLabel')}</p>
            {notice === null ? <>
              <blockquote>“{settings.notice || m('defaultNotice')}”</blockquote>
              <button type="button" className="ss-btn" onClick={() => setNotice(settings.notice ?? '')}>{m('editNotice')}</button>
            </> : <form onSubmit={saveNotice} className="ss-msg-notice-form">
              <textarea className="ss-input" rows={3} maxLength={300} aria-label={m('noticeLabel')} value={notice} placeholder={m('defaultNotice')} onChange={event => setNotice(event.target.value)} />
              <p className="ss-muted">{m('noticeHelp')}</p>
              <div className="ss-form-actions"><button type="button" className="ss-btn" onClick={() => setNotice(null)}>{ss('cancel')}</button><button type="submit" className="ss-btn ss-btn-dark">{m('saveNotice')}</button></div>
            </form>}
          </div>
        </Card>
        <Card title={m('keepTitle')} help={m('keepHelp')}>
          <Row label={m('messagesFiles')}><Segmented label={m('keepTitle')} value={settings.retention_years} options={[[1, m('years', { count: 1 })], [3, m('years', { count: 3 })], [7, m('years', { count: 7 })]]} onChange={value => put({ retention_years: value })} /></Row>
        </Card>
      </div>
      <div className="ss-stack">
        <QuickReplies />
        <Card title={m('translationTitle')}>
          <Row label={m('autoTranslate')} help={m('autoTranslateHelp')}><Toggle label={m('autoTranslate')} checked={settings.auto_translate} onChange={value => put({ auto_translate: value })} /></Row>
          <Row label={m('voiceNotes')} help={m('notConnectedHelp')}><span className="ss-muted">{m('notConnected')}</span></Row>
        </Card>
        <Card title={m('whatsappTitle')} badge={<span className="ss-muted">{m('notConnected')}</span>}>
          <p className="ss-muted">{m('whatsappHelp')}</p>
        </Card>
        <AwaySection />
      </div>
    </div>}
  </>;
}

function QuickReplies() {
  const save = useSave();
  const [items, setItems] = useState<QuickReply[] | null>(null), [error, setError] = useState(''), [editing, setEditing] = useState<{ id: string | null; body: string } | null>(null);
  const [formError, setFormError] = useState(''), [reload, setReload] = useState(0);
  useEffect(() => { let live = true; listQuickReplies().then(value => { if (live) setItems(value); }, cause => { if (live) setError(errorText(cause)); }); return () => { live = false; }; }, [reload]);
  async function submit(event: FormEvent) {
    event.preventDefault(); if (!editing) return;
    if (!editing.body.trim()) { setFormError(m('writeReply')); return; }
    setFormError('');
    try { await saveOrThrow(save, () => saveQuickReply(editing.id, editing.body, (items?.length ?? 0) + 1)); setEditing(null); setReload(value => value + 1); }
    catch (cause) { setFormError(errorText(cause)); }
  }
  async function remove(id: string) {
    try { await saveOrThrow(save, () => deleteQuickReply(id)); setReload(value => value + 1); } catch (cause) { setError(errorText(cause)); }
  }
  return <Card title={m('quickTitle')} help={m('quickHelp')} action={!editing && <button type="button" className="ss-btn" onClick={() => { setEditing({ id: null, body: '' }); setFormError(''); }}>+ {m('add')}</button>}>
    {error && <Problem message={error} onRetry={() => { setError(''); setReload(value => value + 1); }} />}
    {items === null ? !error && <Loading /> : <>
      {!items.length && !editing && <p className="ss-muted">{m('noQuick')}</p>}
      {items.length > 0 && <ul className="ss-msg-quick">{items.map(item => <li key={item.id}>
        <span>{item.body}</span>
        <button type="button" className="ss-link" onClick={() => { setEditing({ id: item.id, body: item.body }); setFormError(''); }}>{m('edit')}</button>
        <button type="button" className="ss-link" onClick={() => void remove(item.id)}>{m('delete')}</button>
      </li>)}</ul>}
      {editing && <form className="ss-msg-quick-form" onSubmit={event => void submit(event)}>
        <input className="ss-input" autoFocus maxLength={200} aria-label={m('quickTitle')} value={editing.body} placeholder={m('quickHint')} onChange={event => setEditing({ ...editing, body: event.target.value })} />
        {formError && <p role="alert" className="ss-field-error">{formError}</p>}
        <div className="ss-form-actions"><button type="button" className="ss-btn" onClick={() => setEditing(null)}>{ss('cancel')}</button><button type="submit" className="ss-btn ss-btn-dark">{m('save')}</button></div>
      </form>}
    </>}
  </Card>;
}

function AwaySection() {
  const save = useSave();
  const [staff, setStaff] = useState<HubContact[] | null>(null), [away, setAway] = useState<AwayEntry[]>([]), [error, setError] = useState(''), [reload, setReload] = useState(0);
  const [editing, setEditing] = useState<AwayEntry | null>(null), [formError, setFormError] = useState('');
  useEffect(() => {
    let live = true; setError('');
    Promise.all([chatPeople(), listAway()]).then(([people, entries]) => { if (!live) return; setStaff(people.ceriga); setAway(entries); }, cause => { if (live) setError(errorText(cause)); });
    return () => { live = false; };
  }, [reload]);
  const name = (id: string | null) => staff?.find(person => person.id === id)?.name ?? '—';
  async function submit(event: FormEvent) {
    event.preventDefault(); if (!editing) return;
    if (!editing.starts_on || !editing.ends_on) { setFormError(m('chooseDays')); return; }
    if (editing.ends_on < editing.starts_on) { setFormError(m('endAfterStart')); return; }
    setFormError('');
    try { await saveOrThrow(save, () => saveAway(editing)); setEditing(null); setReload(value => value + 1); } catch (cause) { setFormError(errorText(cause)); }
  }
  async function clear(user: string) {
    try { await saveOrThrow(save, () => clearAway(user)); setReload(value => value + 1); } catch (cause) { setError(errorText(cause)); }
  }
  return <Card title={m('awayTitle')} help={m('awayHelp')}>
    {error && <Problem message={error} onRetry={() => setReload(value => value + 1)} />}
    {!staff ? !error && <Loading /> : !staff.length ? <p className="ss-muted">{m('noStaff')}</p> : <ul className="ss-msg-away">{staff.map(person => {
      const entry = away.find(item => item.user_id === person.id);
      if (editing?.user_id === person.id) return <li key={person.id}><form className="ss-msg-away-form" onSubmit={event => void submit(event)}>
        <strong>{person.name}</strong>
        <label><span>{m('firstDay')}</span><input className="ss-input" type="date" value={editing.starts_on} onChange={event => setEditing({ ...editing, starts_on: event.target.value })} /></label>
        <label><span>{m('lastDay')}</span><input className="ss-input" type="date" value={editing.ends_on} min={editing.starts_on || undefined} onChange={event => setEditing({ ...editing, ends_on: event.target.value })} /></label>
        <label><span>{m('cover')}</span><select className="ss-select" value={editing.cover_user_id ?? ''} onChange={event => setEditing({ ...editing, cover_user_id: event.target.value || null })}>
          <option value="">{m('noCover')}</option>{staff.filter(other => other.id !== person.id).map(other => <option key={other.id} value={other.id}>{other.name}</option>)}</select></label>
        {formError && <p role="alert" className="ss-field-error">{formError}</p>}
        <div className="ss-form-actions"><button type="button" className="ss-btn" onClick={() => setEditing(null)}>{ss('cancel')}</button><button type="submit" className="ss-btn ss-btn-dark">{m('save')}</button></div>
      </form></li>;
      return <li key={person.id}>
        <span><strong>{person.name}</strong><small>{entry ? m(entry.cover_user_id ? 'awayLine' : 'awayLineNoCover', { from: day(entry.starts_on), to: day(entry.ends_on), cover: name(entry.cover_user_id) }) : m('notAway')}</small></span>
        <button type="button" className="ss-btn" disabled={!!editing} onClick={() => { setFormError(''); setEditing(entry ?? { user_id: person.id, starts_on: today(), ends_on: today(), cover_user_id: null }); }}>{m(entry ? 'edit' : 'set')}</button>
        {entry && <button type="button" className="ss-link" disabled={!!editing} onClick={() => void clear(person.id)}>{m('clear')}</button>}
      </li>;
    })}</ul>}
  </Card>;
}
