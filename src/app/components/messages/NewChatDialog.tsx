import { useEffect, useState, type FormEvent } from 'react';
import { translateInterfaceLabel } from '../../i18n/i18n';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { chatPeople, startTeamChat, type HubContact, type HubPeople } from '../../lib/chatHub';
import { startSharedChat } from '../../lib/sharedMessages';
import { Avatar, colorFor, errorText, h, initials } from './hubParts';

type Kind = 'factory' | 'group' | 'direct';
/** "New chat" (Figma Messages · MF/SA): a factory chat, a group or a direct message, limited by Message settings. */
export function NewChatDialog({ role, open, onClose, onCreated }: { role: 'superadmin' | 'manufacturer'; open: boolean; onClose: () => void; onCreated: (thread: string) => void }) {
  const kinds: Kind[] = role === 'superadmin' ? ['factory', 'group', 'direct'] : ['group', 'direct'];
  const [kind, setKind] = useState<Kind>(kinds[0]);
  const [people, setPeople] = useState<HubPeople | null>(null), [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState(''), [name, setName] = useState(''), [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    setKind(kinds[0]); setQuery(''); setName(''); setChosen([]); setError(''); setPeople(null); setLoadError('');
    void chatPeople().then(setPeople, cause => setLoadError(errorText(cause)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const groupPool: HubContact[] = (role === 'superadmin' ? people?.ceriga : people?.team) ?? [];
  const directPool: HubContact[] = role === 'superadmin' ? [...(people?.ceriga ?? []), ...(people?.factory_people ?? [])] : [...(people?.team ?? []), ...(people?.ceriga ?? []).map(person => ({ ...person, factory_name: 'Ceriga' }))];
  const pool = kind === 'factory' ? people?.factories ?? [] : kind === 'group' ? groupPool : directPool;
  const q = query.trim().toLocaleLowerCase();
  const shown = pool.filter(person => !q || [person.name, person.factory_name, person.country].some(value => value?.toLocaleLowerCase().includes(q))).slice(0, 60);
  const ready = !busy && (kind === 'group' ? !!name.trim() && chosen.length > 0 : chosen.length === 1);

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!ready) return;
    setBusy(true); setError('');
    try {
      const thread = kind === 'factory' ? await startSharedChat(chosen[0]) : await startTeamChat(chosen, kind === 'group' ? name.trim() : null, kind === 'group');
      onCreated(thread);
    } catch (cause) { setError(translateInterfaceLabel(errorText(cause))); setBusy(false); return; }
    setBusy(false);
  }
  const pick = (id: string) => setChosen(previous => kind === 'group' ? previous.includes(id) ? previous.filter(item => item !== id) : [...previous, id] : [id]);

  return <Dialog open={open} onOpenChange={value => { if (!value && !busy) onClose(); }}>
    <DialogContent className="mh-dialog">
      <DialogHeader><DialogTitle>{h('newChat')}</DialogTitle><DialogDescription>{h('newChatHelp_' + role)}</DialogDescription></DialogHeader>
      <form onSubmit={create} className="mh-form">
        <div className="mh-tabs" role="tablist" aria-label={h('chatType')}>
          {kinds.map(id => <button key={id} type="button" role="tab" aria-selected={kind === id} disabled={busy} onClick={() => { setKind(id); setChosen([]); setQuery(''); }}>{h('kind_' + id)}</button>)}
        </div>
        {kind === 'group' && <label className="mh-field"><span>{h('groupName')}</span><input className="mh-input" maxLength={80} value={name} placeholder={h('groupNameHint')} disabled={busy} onChange={event => setName(event.target.value)} /></label>}
        <label className="mh-field"><span>{h(kind === 'factory' ? 'chooseFactory' : kind === 'group' ? 'chooseMembers' : 'choosePerson')}</span>
          <input className="mh-input" type="search" value={query} placeholder={h('searchPeople')} disabled={busy} onChange={event => setQuery(event.target.value)} /></label>
        <div className="mh-pick" role={kind === 'group' ? 'group' : 'radiogroup'} aria-label={h(kind === 'factory' ? 'chooseFactory' : kind === 'group' ? 'chooseMembers' : 'choosePerson')}>
          {loadError ? <p role="alert" className="mh-muted">{translateInterfaceLabel(loadError)}</p>
            : !people ? <p role="status" className="mh-muted">{h('loading')}</p>
            : !pool.length ? <p className="mh-muted">{h(kind === 'factory' ? 'noFactories' : 'noPeople_' + role)}</p>
            : !shown.length ? <p className="mh-muted">{h('noMatches')}</p>
            : shown.map(person => <label key={person.id} className="mh-pick-row">
              <input type={kind === 'group' ? 'checkbox' : 'radio'} name="mh-person" checked={chosen.includes(person.id)} disabled={busy} onChange={() => pick(person.id)} />
              <Avatar text={initials(person.name)} color={colorFor(person.id)} round={kind !== 'factory'} size="sm" />
              <span><strong>{person.name}</strong>{(person.factory_name || person.country) && <small>{person.factory_name || person.country}</small>}</span>
            </label>)}
        </div>
        {error && <p role="alert" className="mh-error">{error}</p>}
        <DialogFooter>
          <button type="button" className="mh-btn" disabled={busy} onClick={onClose}>{h('cancel')}</button>
          <button type="submit" className="mh-btn mh-btn-primary" disabled={!ready}>{busy ? h('starting') : h(kind === 'group' ? 'createGroup' : 'startChat')}</button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
