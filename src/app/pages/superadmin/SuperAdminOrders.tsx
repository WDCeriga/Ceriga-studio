import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AdminCreateOrder } from '../../components/superadmin/AdminRecordControls';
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
  const create = (open = false) => <span className="ob-create"><AdminCreateOrder users={users ?? []} loadError={usersError} defaultOpen={open} /></span>;

  return <OrdersWorkspace role="admin" board={board} crumb={b('crumbAdmin')} actions={create(createOnLoad)} person={user ? { name: user.name || user.email, detail: b('roleAdmin') } : undefined}
    onDelete={adminDeleteOrder} quickList={(orders, workspace) => <QuoteReviewList orders={orders} workspace={workspace} onChanged={() => void board.refresh()} />}
    emptyState={<Empty title={b('emptyAll')} text={b('emptyAdminText')}>{create()}<Link className="ob-button" to="/superadmin/users">{b('inviteBrand')}</Link></Empty>} />;
}
