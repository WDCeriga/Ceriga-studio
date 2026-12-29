import { Link } from 'react-router';
import { useAuth } from '../../../contexts/AuthContext';
import { useFactoryAccess } from '../../../contexts/FactoryAccessContext';
import { translateInterfaceLabel, useCerigaTranslation } from '../../../i18n/i18n';
import { pieces } from '../../../lib/factoryFloor';
import { teamRoleNames } from '../../../lib/factoryTeam';
import { describeOrder, orderHref, type BoardOrder } from '../../../lib/ordersBoard';
import { useOrdersBoard } from '../../../lib/ordersBoardDb';
import { boardText, dueText, GarmentArt, joined } from '../../orders/board/parts';
import { AssignPeople, Avatar } from './AssignPeople';
import { useFloor } from './FloorProvider';
import { floorText as f } from './floorText';

/** Who is doing what: every person beside pictures of their open orders, with the orders nobody has first. */
export function TeamWork() {
  useCerigaTranslation();
  const { user } = useAuth(), { access } = useFactoryAccess(), floor = useFloor();
  const board = useOrdersBoard('factory', access?.factoryId && user && access.permissions.includes('view_orders') ? access.factoryId + ':' + user.id : null);
  if (!floor || !board.data) return null;
  const open = board.data.orders.map(order => describeOrder(order, 'factory', access!.permissions)).filter(order => order.group !== 'delivered' && order.group !== 'declined').sort((a, b) => (a.days ?? 999) - (b.days ?? 999));
  if (!open.length) return <p className="fx-card fl-none">{f('nothingYet')}</p>;
  const has = (order: BoardOrder, id: string) => floor.data.people[order.id]?.includes(id), free = open.filter(order => !floor.data.people[order.id]?.length);
  const row = (key: string, name: string, detail: string, orders: BoardOrder[], face?: React.ReactNode) => <li key={key} data-free={key === 'free' || undefined}>
    <div className="fl-who">{face}<span><b>{name}</b><small>{joined(detail, orders.length > 0 && f('orders', { count: orders.length }), pieces(orders) > 0 && boardText('units', { count: pieces(orders) }))}</small></span></div>
    {orders.length ? <ul>{orders.map(order => <li key={order.id}><Link to={orderHref(order, 'factory')}><GarmentArt order={order} /><span><b>{order.title || boardText('untitled')}</b><small data-late={order.health === 'late' || undefined}>{dueText(order)}</small></span></Link><AssignPeople orderId={order.id} title={order.title || boardText('untitled')} /></li>)}</ul> : <p>{f('freeNow')}</p>}</li>;
  return <section className="fl-team" aria-labelledby="fl-team-title"><header><h2 id="fl-team-title">{f('whoDoesWhat')}</h2>{floor.data.canAssign && <p>{f('whoDoesWhatHelp')}</p>}</header>
    <ul>{free.length > 0 && row('free', f('unassignedOrders'), '', free)}{floor.data.team.map(person => row(person.id, person.name + (person.me ? ' (' + f('you') + ')' : ''), translateInterfaceLabel(teamRoleNames[person.role] ?? boardText('teamMember')), open.filter(order => has(order, person.id)), <Avatar person={person} />))}</ul></section>;
}
