import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { Eye, Lock, ShieldCheck, X } from 'lucide-react';
import { translateInterfaceLabel } from '../../i18n/i18n';
import { teamRoleNames } from '../../lib/factoryTeam';
import { fetchTeamViews, setMemberView, type MemberView, type TeamView } from '../../lib/ordersBoardDb';
import { ago, useBoardText } from '../orders/board/parts';
import '../orders/board/orders-board.css';

const VIEWS: TeamView[] = ['everything', 'quotes', 'production', 'quality', 'shipping'];
const isAdmin = (member: MemberView) => member.role === 'owner' || member.role === 'admin';
const teamView = (member: MemberView): TeamView => VIEWS.find(view => view === member.defaultView) ?? 'everything';
const initials = (name: string) => name.trim().slice(0, 2).toUpperCase();

/** "Team & access" in the Orders designs: what each person sees when they open Orders. */
export function TeamOrdersViews({ factoryId }: { factoryId: string }) {
  const b = useBoardText();
  const [members, setMembers] = useState<MemberView[] | null>(null);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<{ id: string; view: TeamView; canSwitch: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setError(''); setMembers(null); setDraft(null);
    fetchTeamViews().then(rows => { if (current) setMembers(rows); }).catch(cause => { if (current) setError(cause instanceof Error ? cause.message : b('actionFailed')); });
    return () => { current = false; };
  }, [factoryId, attempt]);

  const save = async (member: MemberView, view: TeamView, canSwitch: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      await setMemberView(member.userId, view, canSwitch);
      setMembers(rows => rows!.map(row => row.userId === member.userId ? { ...row, defaultView: view, canSwitch } : row));
      setDraft(null);
      toast.success(b('memberSaved', { name: member.name }));
    } catch (cause) { toast.error(translateInterfaceLabel(cause instanceof Error ? cause.message : b('actionFailed'))); } finally { setBusy(false); }
  };
  if (error) return <div className="ob"><div className="ob-error" role="alert"><p>{translateInterfaceLabel(error)}</p><button type="button" className="ob-button" onClick={() => setAttempt(value => value + 1)}>{b('retry')}</button></div></div>;
  if (!members) return <div className="ob"><p role="status" className="ob-muted">{b('loading')}</p></div>;

  const member = members.find(row => row.userId === draft?.id);
  const edit = (row: MemberView) => setDraft({ id: row.userId, view: teamView(row), canSwitch: row.canSwitch });
  return <div className="ob"><p className="ob-muted">{b('teamIntro')}</p><div className="ob-team" data-single={member ? undefined : ''}>
    <div className="ob-card ob-table-card"><table className="ob-table"><caption className="sr-only">{b('teamIntro')}</caption><thead><tr><th scope="col">{b('member')}</th><th scope="col">{b('memberView')}</th><th scope="col">{b('memberSwitch')}</th><th scope="col">{b('lastActive')}</th></tr></thead>
      <tbody>{members.map(row => <tr key={row.userId} data-selected={row.userId === draft?.id ? '' : undefined}>
        <td className="ob-cell-order"><button type="button" className="ob-person-cell" onClick={() => edit(row)}><i className="ob-avatar" aria-hidden>{initials(row.name)}</i><span><strong>{row.name}</strong><small>{translateInterfaceLabel(teamRoleNames[row.role] ?? b('teamMember'))}</small></span></button></td>
        <td data-label={b('memberView')}><select className="ob-member-select" aria-label={b('viewFor', { name: row.name })} disabled={busy} value={row.defaultView ?? 'needs'} onChange={event => void save(row, event.target.value as TeamView, row.canSwitch)}>{!VIEWS.some(view => view === row.defaultView) && <option value={row.defaultView ?? 'needs'} disabled>{b('view_' + (row.defaultView ?? 'needs'))}</option>}{VIEWS.map(view => <option key={view} value={view}>{b('view_' + view)}</option>)}</select></td>
        <td data-label={b('memberSwitch')}>{isAdmin(row) ? <span className="ob-chip">{b('alwaysAdmin')}</span> : <span className="ob-switch-cell"><button type="button" role="switch" className="ob-switch" aria-checked={row.canSwitch} aria-label={b('switchFor', { name: row.name })} disabled={busy} onClick={() => void save(row, teamView(row), !row.canSwitch)} />{row.canSwitch ? b('yes') : <>{b('locked')}<Lock aria-hidden /></>}</span>}</td>
        <td data-label={b('lastActive')} className="ob-muted">{row.lastActiveAt ? ago(row.lastActiveAt) : b('never')}</td></tr>)}</tbody></table>
      <footer><span className="ob-switch-cell ob-wrap"><ShieldCheck aria-hidden />{b('teamNote')}</span></footer></div>
    {member && draft && <section className="ob-card ob-team-editor" aria-label={b('viewFor', { name: member.name })}>
      <header><i className="ob-avatar" aria-hidden>{initials(member.name)}</i><div><h2>{member.name}</h2><small>{translateInterfaceLabel(teamRoleNames[member.role] ?? b('teamMember'))}</small></div><button type="button" className="ob-icon-button" aria-label={b('close')} onClick={() => setDraft(null)}><X aria-hidden /></button></header>
      <fieldset disabled={busy}><legend>{b('memberView')}</legend>{VIEWS.map(view => <label key={view}><input type="radio" name="orders-view" checked={draft.view === view} onChange={() => setDraft({ ...draft, view })} /><span><strong>{b('view_' + view)}</strong><small>{b('viewHelp_' + view)}</small></span></label>)}</fieldset>
      {!isAdmin(member) && <div className="ob-switch-row"><span><strong>{b('allowSwitch')}</strong><small>{b(draft.canSwitch ? 'allowSwitchOn' : 'allowSwitchOff', { name: member.name, view: b('view_' + draft.view) })}</small></span><button type="button" role="switch" className="ob-switch" aria-checked={draft.canSwitch} aria-label={b('allowSwitch')} disabled={busy} onClick={() => setDraft({ ...draft, canSwitch: !draft.canSwitch })} /></div>}
      <p className="ob-strip"><Eye aria-hidden /><span>{b('willSee', { name: member.name, orders: b('orderCount', { count: member.counts[draft.view] }) })}</span><Link className="ob-link" to={'/manufacturer/orders?view=' + draft.view}>{b('preview')}</Link></p>
      <footer><button type="button" className="ob-button" onClick={() => setDraft(null)}>{b('cancel')}</button><button type="button" className="ob-button ob-dark" disabled={busy} onClick={() => void save(member, draft.view, draft.canSwitch)}>{b('save')}</button></footer>
    </section>}
  </div></div>;
}
