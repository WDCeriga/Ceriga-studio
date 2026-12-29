import { Link } from 'react-router';
import { useAuth } from '../../../contexts/AuthContext';
import { useFactoryAccess } from '../../../contexts/FactoryAccessContext';
import { describeOrder, orderHref } from '../../../lib/ordersBoard';
import { useOrdersBoard } from '../../../lib/ordersBoardDb';
import { boardText, GarmentArt } from '../../orders/board/parts';

/** The most urgent open orders beside an empty chat, one tap from their pages. */
export function OrderShelf() {
  const { user } = useAuth(), { access } = useFactoryAccess();
  const board = useOrdersBoard('factory', access?.factoryId && user && access.permissions.includes('view_orders') ? access.factoryId + ':' + user.id : null);
  const open = (board.data?.orders ?? []).map(order => describeOrder(order, 'factory', access!.permissions)).filter(order => order.group !== 'delivered' && order.group !== 'declined').sort((a, b) => (a.days ?? 999) - (b.days ?? 999)).slice(0, 4);
  if (!open.length) return null;
  return <ul className="mh-shelf">{open.map(order => <li key={order.id}><Link to={orderHref(order, 'factory')}><GarmentArt order={order} /><span>{order.title || boardText('untitled')}</span></Link></li>)}</ul>;
}
