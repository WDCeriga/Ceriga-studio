import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Truck } from 'lucide-react';
import { AdminCreateOrder } from '../../components/superadmin/AdminRecordControls';
import { AssignFactory } from '../../components/superadmin/AssignFactory';
import { AssignmentMode } from '../../components/superadmin/AssignmentMode';
import { DeliveryPartners } from '../../components/superadmin/DeliveryPartners';
import { QuoteReviewList } from '../../components/superadmin/QuoteReviewList';
import { OrdersWorkspace } from '../../components/orders/board/OrdersWorkspace';
import { Empty, useBoardText } from '../../components/orders/board/parts';
import { useAuth } from '../../contexts/AuthContext';
import { useSuperadminData } from '../../hooks/useSuperadminData';
import { adminDeleteOrder } from '../../lib/superadminDb';
import { useOrdersBoard } from '../../lib/ordersBoardDb';

export function SuperAdminOrders() {
  const b = useBoardText();
  const { user } = useAuth();
  const { users, usersError } = useSuperadminData({ scope: 'users' });
  const board = useOrdersBoard('admin', user ? user.id ?? user.email : null);
  const [params, setParams] = useSearchParams();
  const [createOnLoad] = useState(params.get('create') === '1');
  useEffect(() => {
    if (!params.has('create')) return;
    const next = new URLSearchParams(params);
    next.delete('create');
    setParams(next, { replace: true });
  }, [params, setParams]);
  const navigate = useNavigate();
  const assigning = params.get('assign'), partners = params.get('partners');
  const show = (key: string, value: string) => setParams(previous => { const next = new URLSearchParams(previous); if (value) next.set(key, value); else next.delete(key); return next; }, { replace: true });
  // Opened from a link in the app: go back to that order or filtered list. Opened directly: stay on Orders.
  const closeAssign = () => { if (window.history.state?.idx > 0) navigate(-1); else show('assign', ''); };
  const create = (open = false) => <span className="ob-create"><AdminCreateOrder users={users ?? []} loadError={usersError} defaultOpen={open} /></span>;

  return <><OrdersWorkspace role="admin" board={board} crumb={b('crumbAdmin')} actions={create(createOnLoad)} person={user ? { name: user.name || user.email, detail: b('roleAdmin') } : undefined}
    viewTools={view => view === 'quotes' ? <AssignmentMode onChanged={() => void board.refresh()} />
      : view === 'shipping' ? <button type="button" className="ob-button" onClick={() => show('partners', 'carriers')}><Truck aria-hidden />{b('partners')}</button> : null}
    onDelete={adminDeleteOrder} quickList={(orders, workspace) => <QuoteReviewList orders={orders} workspace={workspace} onChanged={() => void board.refresh()} />}
    emptyState={<Empty title={b('emptyAll')} text={b('emptyAdminText')}>{create()}<Link className="ob-button" to="/superadmin/users">{b('inviteBrand')}</Link></Empty>} />
    {assigning && <AssignFactory key={assigning} orderId={assigning} onClose={closeAssign} onSaved={() => { closeAssign(); void board.refresh(); }} />}
    {partners && <DeliveryPartners tab={partners === 'forwarders' ? 'forwarders' : 'carriers'} onTab={tab => show('partners', tab)} onClose={() => show('partners', '')} />}
  </>;
}
