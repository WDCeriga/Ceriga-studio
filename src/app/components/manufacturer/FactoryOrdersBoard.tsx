import { Link } from 'react-router';
import { CheckCircle2, Circle } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useFactoryAccess } from '../../contexts/FactoryAccessContext';
import { translateInterfaceLabel } from '../../i18n/i18n';
import { teamRoleNames } from '../../lib/factoryTeam';
import { useOrdersBoard } from '../../lib/ordersBoardDb';
import { OrdersWorkspace } from '../orders/board/OrdersWorkspace';
import { useBoardText } from '../orders/board/parts';
import { QuoteQuickList } from './QuoteQuickList';
import { WeeklyCheckIn } from './WeeklyCheckIn';

export function FactoryOrdersBoard() {
  const b = useBoardText();
  const { user } = useAuth();
  const { access } = useFactoryAccess();
  const factoryId = access?.factoryId ?? null;
  const permissions = access?.permissions ?? [];
  const board = useOrdersBoard('factory', factoryId && user ? factoryId + ':' + user.id : null, permissions.includes('calendar'));
  return <OrdersWorkspace key={factoryId} role="factory" board={board} permissions={permissions} crumb={b('crumbFactory')}
    person={user ? { name: user.name || user.email, detail: translateInterfaceLabel(teamRoleNames[access?.role ?? ''] ?? b('teamMember')) } : undefined}
    productionBanner={permissions.includes('production') ? orders => <WeeklyCheckIn orders={orders} onSaved={() => void board.refresh()} /> : undefined}
    quickList={permissions.includes('quote') && factoryId ? (orders, workspace) => <QuoteQuickList orders={orders} workspace={workspace} factoryId={factoryId} /> : undefined}
    emptyState={<SetupState setup={board.data?.setup ?? null} permissions={permissions} />} />;
}

function SetupState({ setup, permissions }: { setup: { onboarded: boolean; status: string; capacity: boolean } | null; permissions: string[] }) {
  const b = useBoardText();
  const steps: [string, boolean][] = setup ? [['setupProfile', setup.onboarded], ['setupCapacity', setup.capacity], ['setupVerified', setup.status === 'active']] : [];
  return <div className="ob-empty ob-setup"><h2>{b('emptyAll')}</h2><p>{b('emptyFactoryText')}</p>
    {steps.length > 0 && <ol>{steps.map(([key, done]) => <li key={key} data-done={done ? '' : undefined}>{done ? <CheckCircle2 aria-hidden /> : <Circle aria-hidden />}{b(key)}<small>{b(done ? 'setupDone' : 'setupTodo')}</small></li>)}</ol>}
    <div className="ob-empty-actions">{permissions.includes('settings') && permissions.includes('verification') && <Link className="ob-button ob-dark" to="/manufacturer/onboarding?step=proof">{b('uploadCertificates')}</Link>}
      {permissions.includes('settings') && <Link className="ob-button" to="/manufacturer/onboarding?step=capacity">{b('setCapacity')}</Link>}</div></div>;
}
