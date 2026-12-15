import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { CheckCircle2, Circle, Gauge } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useFactoryAccess } from '../../contexts/FactoryAccessContext';
import { translateInterfaceLabel } from '../../i18n/i18n';
import { teamRoleNames, teamRpc } from '../../lib/factoryTeam';
import { useOrdersBoard } from '../../lib/ordersBoardDb';
import { OrdersWorkspace } from '../orders/board/OrdersWorkspace';
import { useBoardText } from '../orders/board/parts';
import { GarmentThumbnail } from './FactoryHistoryOrders';
import { QuoteQuickList } from './QuoteQuickList';
import { WeeklyCheckIn } from './WeeklyCheckIn';

export function FactoryOrdersBoard() {
  const b = useBoardText();
  const { user } = useAuth();
  const { access } = useFactoryAccess();
  const factoryId = access?.factoryId ?? null;
  const permissions = access?.permissions ?? [];
  const board = useOrdersBoard('factory', factoryId && user ? factoryId + ':' + user.id : null);
  const [mockups, setMockups] = useState<Map<string, string>>(new Map());
  const ids = (board.data?.orders ?? []).filter(order => order.starred || order.mine || order.lastActionAt).slice(0, 24).map(order => order.id).join();
  useEffect(() => {
    setMockups(new Map());
    if (!ids) return;
    let current = true;
    teamRpc('factory_order_mockups', { p_orders: ids.split(',') }).then((rows: { order_id: string; document_id: string }[]) => { if (current) setMockups(new Map(rows?.map(row => [row.order_id, row.document_id]))); })
      .catch(() => { /* The drawn garment stays when a mockup cannot be loaded. */ });
    return () => { current = false; };
  }, [ids, factoryId]);

  const capacity = permissions.includes('calendar');
  return <OrdersWorkspace key={factoryId} role="factory" board={board} permissions={permissions} crumb={b('crumbFactory')}
    actions={capacity && <Link className="ob-button" to="/manufacturer/capacity"><Gauge aria-hidden />{b('updateCapacity')}</Link>}
    person={user ? { name: user.name || user.email, detail: translateInterfaceLabel(teamRoleNames[access?.role ?? ''] ?? b('teamMember')) } : undefined}
    productionBanner={permissions.includes('production') ? orders => <WeeklyCheckIn orders={orders} onSaved={() => void board.refresh()} /> : undefined}
    picture={order => { const document = mockups.get(order.id); return document && factoryId ? <GarmentThumbnail orderId={order.id} factoryId={factoryId} documentId={document} /> : null; }}
    quickList={permissions.includes('quote') && factoryId ? (orders, workspace) => <QuoteQuickList orders={orders} workspace={workspace} factoryId={factoryId} /> : undefined}
    emptyState={<SetupState setup={board.data?.setup ?? null} permissions={permissions} />} />;
}

function SetupState({ setup, permissions }: { setup: { onboarded: boolean; status: string; capacity: boolean } | null; permissions: string[] }) {
  const b = useBoardText();
  const steps: [string, boolean][] = setup ? [['setupProfile', setup.onboarded], ['setupCapacity', setup.capacity], ['setupVerified', setup.status === 'active']] : [];
  return <div className="ob-empty ob-setup"><h2>{b('emptyAll')}</h2><p>{b('emptyFactoryText')}</p>
    {steps.length > 0 && <ol>{steps.map(([key, done]) => <li key={key} data-done={done ? '' : undefined}>{done ? <CheckCircle2 aria-hidden /> : <Circle aria-hidden />}{b(key)}<small>{b(done ? 'setupDone' : 'setupTodo')}</small></li>)}</ol>}
    <div className="ob-empty-actions">{permissions.includes('verification') && <Link className="ob-button ob-dark" to="/manufacturer/settings/profile?view=certifications">{b('uploadCertificates')}</Link>}
      {permissions.includes('calendar') && <Link className="ob-button" to="/manufacturer/capacity">{b('setCapacity')}</Link>}</div></div>;
}
