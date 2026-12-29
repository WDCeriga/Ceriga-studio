import { Check, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { friendlyError } from '../../../lib/friendlyError';
import { initials, type Teammate } from '../../../lib/factoryFloor';
import { boardText } from '../../orders/board/parts';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '../../ui/dropdown-menu';
import { floorText as f } from './floorText';
import { useFloor, usePeople } from './FloorProvider';
import './floor.css';

/** A steady, quiet colour per person, so people learn whose is whose. */
const COLOURS = ['#3d5a80', '#7a5c3e', '#4f6f52', '#7b4b63', '#5b5b7e', '#8a5a2b', '#3f6c6c', '#6b6b68'];
const colour = (id: string) => COLOURS[[...id].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % COLOURS.length];
export function Avatar({ person }: { person: Teammate }) { return <i className="fl-avatar" style={{ background: colour(person.id) }} aria-hidden>{initials(person.name)}</i>; }

/** Who works on this order. People who manage the team tap it to add or remove someone. */
export function AssignPeople({ orderId, title, names = false }: { orderId: string; title: string; names?: boolean }) {
  const floor = useFloor(), people = usePeople(orderId);
  if (!floor || (!people.length && (!floor.data.canAssign || !floor.data.team.length))) return null;
  const label = people.length ? people.map(person => person.me ? f('you') : person.name).join(', ') : f('assign');
  const faces = <><span className="fl-faces">{people.slice(0, people.length > 3 ? 2 : 3).map(person => <Avatar key={person.id} person={person} />)}{people.length > 3 && <i className="fl-avatar fl-avatar-more" aria-hidden>+{people.length - 2}</i>}
    {!people.length && <i className="fl-avatar fl-avatar-add" aria-hidden><UserPlus /></i>}</span>{names && <span className="fl-people-names">{label}</span>}</>;
  if (!floor.data.canAssign) return <span className="fl-people" role="img" aria-label={label}>{faces}</span>;
  const toggle = (person: Teammate, on: boolean) => void floor.assign(person.id, orderId, on)
    .then(() => toast.success(f(on ? 'assigned' : 'unassigned', { name: person.name }))).catch(error => toast.error(friendlyError(error, boardText('actionFailed'))));
  return <DropdownMenu>
    <DropdownMenuTrigger className="fl-people" aria-label={f('assignFor', { title }) + (people.length ? ': ' + label : '')}>{faces}</DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="ob-menu fl-people-menu"><DropdownMenuLabel>{f('whoWorks')}</DropdownMenuLabel>
      {floor.data.team.map(person => { const on = people.some(item => item.id === person.id); return <DropdownMenuItem key={person.id} role="menuitemcheckbox" aria-checked={on} onSelect={event => { event.preventDefault(); toggle(person, !on); }}>
        <Avatar person={person} /><span>{person.name}{person.me && <small>{f('you')}</small>}</span>{on && <Check aria-hidden />}</DropdownMenuItem>; })}
    </DropdownMenuContent></DropdownMenu>;
}
