import { translateInterface as cerigaTranslate, useCerigaTranslation } from '../../i18n/i18n';
import { LanguageSelect } from '../../i18n/LanguageProvider';
import '../portal-navigation.css';
import '../dashboard/superadmin-dashboard.css';
import './superadmin-refined.css';
import { ReactNode, useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { Menu } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { Sheet, SheetContent, SheetTitle } from '../ui/sheet';
import { usePortalNotifications } from '../../hooks/usePortalNotifications';
import { useSuperadminGate } from '../../hooks/useSuperadminGate';
import { PageLoadingFallback } from '../PageLoadingFallback';

type NavItem = { path: string; key: string; end?: boolean };
type NavGroup = { key: string; items: NavItem[] };

/** Sidebar structure from the "Superadmin · Refined" design. Labels are translation keys. */
const NAV_GROUPS: NavGroup[] = [
  {
    key: 'adminShell.workspace',
    items: [
      { path: '/superadmin', key: 'adminShell.dashboard', end: true },
      { path: '/superadmin/orders', key: 'adminShell.orders' },
      { path: '/superadmin/assignment', key: 'adminShell.productionReview' },
      { path: '/superadmin/orders/communication', key: 'adminShell.customerRequests' },
      { path: '/superadmin/manufacturers', key: 'adminShell.manufacturers' },
      { path: '/superadmin/time-off', key: 'adminShell.productionCalendar' },
      { path: '/superadmin/shipping-onboard', key: 'adminShell.shipping' },
    ],
  },
  {
    key: 'adminShell.management',
    items: [
      { path: '/superadmin/statistics', key: 'adminShell.statistics' },
      { path: '/superadmin/crm', key: 'adminShell.crm' },
      { path: '/superadmin/tasks', key: 'adminShell.tasks' },
      { path: '/superadmin/users', key: 'adminShell.users' },
      { path: '/superadmin/workers', key: 'adminShell.team' },
      { path: '/superadmin/pricing', key: 'adminShell.pricing' },
    ],
  },
  {
    key: 'adminShell.communications',
    items: [
      { path: '/superadmin/messages', key: 'adminShell.messages' },
      { path: '/superadmin/notifications', key: 'adminShell.notifications' },
      { path: '/superadmin/feedback', key: 'adminShell.feedback' },
      { path: '/superadmin/settings', key: 'adminShell.settings' },
    ],
  },
];

function isActivePath(pathname: string, item: NavItem): boolean {
  const path = pathname.replace(/\/$/, '') || '/';
  if (item.end) return path === item.path;
  // Production review also owns the quality-control report routes.
  if (item.path === '/superadmin/assignment' && path.startsWith('/superadmin/quality-control')) return true;
  // Customer requests lives under /orders but is its own section.
  if (item.path === '/superadmin/orders' && path.startsWith('/superadmin/orders/communication')) return false;
  return path === item.path || path.startsWith(item.path + '/');
}

export function SuperAdminLayout({ children }: { children: ReactNode }) {
  useCerigaTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const { logout, user, authReady } = useAuth();
  const { gateReady, allowed } = useSuperadminGate();
  const { unread } = usePortalNotifications('superadmin');
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => setSheetOpen(false), [location.pathname]);

  if (!authReady || !gateReady) return <PageLoadingFallback />;

  if (!user) {
    const returnTo = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to={`/login?redirectTo=${encodeURIComponent(returnTo)}`} replace />;
  }

  if (!allowed) {
    return (
      <div className="sa-shell sa-denied">
        <div className="sa-panel sa-denied-card">
          <h1>{cerigaTranslate('interface.text_465cc4463ca3dda4')}</h1>
          <p>
            {user.email}{' '}
            {cerigaTranslate('interface.text_cacb6dfe2a4db3e8')}
          </p>
          <Link to="/dashboard" className="sa-btn sa-btn-secondary">{cerigaTranslate('interface.text_964b595d79606a70')}</Link>
        </div>
      </div>
    );
  }

  const handleLogout = () => {
    void logout().finally(() => navigate('/login', { replace: true }));
  };

  const navigation = (
    <>
      <nav className="sa-nav" aria-label={cerigaTranslate('adminShell.navigation')}>
        {NAV_GROUPS.map((group) => (
          <div className="sa-nav-group" key={group.key}>
            <p className="sa-nav-heading">{cerigaTranslate(group.key)}</p>
            {group.items.map((item) => {
              const active = isActivePath(location.pathname, item);
              const showUnread = item.key === 'adminShell.notifications' && unread > 0;
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  aria-current={active ? 'page' : undefined}
                  className="sa-nav-link"
                >
                  <span>{cerigaTranslate(item.key)}</span>
                  {showUnread && (
                    <span className="sa-nav-badge" aria-label={cerigaTranslate('adminShell.unread', { count: unread })}>
                      {unread > 9 ? '9+' : unread}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="sa-sidebar-footer">
        <LanguageSelect compact />
        <button type="button" onClick={handleLogout} className="sa-logout">
          {cerigaTranslate('adminShell.logout')}
        </button>
      </div>
    </>
  );

  const brand = (
    <Link to="/superadmin" className="sa-brand">
      <span className="sa-brand-mark">{cerigaTranslate('adminShell.brand')}</span>
      <span className="sa-brand-caption">{cerigaTranslate('adminShell.operations')}</span>
    </Link>
  );

  return (
    <div className="sa-shell superadmin-overview-shell">
      <aside className="sa-sidebar">
        {brand}
        {navigation}
      </aside>

      <header className="sa-topbar">
        <button
          type="button"
          className="sa-topbar-menu"
          onClick={() => setSheetOpen(true)}
          aria-expanded={sheetOpen}
          aria-haspopup="dialog"
          aria-label={cerigaTranslate('adminShell.openMenu')}
        >
          <Menu size={20} />
        </button>
        <Link to="/superadmin" className="sa-brand-mark sa-topbar-brand">{cerigaTranslate('adminShell.brand')}</Link>
        <Link to="/superadmin/notifications" className="sa-topbar-notifications">
          {cerigaTranslate('adminShell.notifications')}
          {unread > 0 && <span className="sa-nav-badge">{unread > 9 ? '9+' : unread}</span>}
        </Link>
      </header>

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent side="left" aria-describedby={undefined} className="sa-sheet w-[min(300px,88vw)] p-0">
          <SheetTitle className="sr-only">{cerigaTranslate('adminShell.navigation')}</SheetTitle>
          <div className="sa-sheet-body">
            {brand}
            {navigation}
          </div>
        </SheetContent>
      </Sheet>

      <main className="sa-main">
        <div className="sa-main-inner">{children}</div>
      </main>
    </div>
  );
}
