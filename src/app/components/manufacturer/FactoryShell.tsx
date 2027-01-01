import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { BarChart3, Bell, CalendarRange, Camera, ChevronDown, ChevronRight, House, Layers, LogOut, Menu, MessageCircle, Package, PanelLeft, Settings, Users, type LucideIcon } from 'lucide-react';
import '@fontsource/barlow-condensed/800.css';
import { CerigaMark } from '../CerigaMark';
import { useAuth } from '../../contexts/AuthContext';
import { factoryManagementPages } from '../../contexts/FactoryAccessContext';
import { preloadFactoryPages } from '../../factoryPages';
import { useAccountMenu } from '../../hooks/useAccountMenu';
import { LanguageSelect } from '../../i18n/LanguageProvider';
import { useCerigaTranslation } from '../../i18n/i18n';
import { initials } from '../../lib/factoryFloor';
import { HoverTips } from '../HoverTips';
import { Sheet } from '../Sheet';
import { floorText as f } from './floor/floorText';
import { factoryLook } from './factoryLook';
import { manufacturerSettingsNavigation, SETTINGS_ICONS } from './ManufacturerSettingsShell';

type Item = { path: string; label: string; icon: LucideIcon; count?: number };
const RAIL_KEY = 'cx-factory-rail', NARROW = '(min-width: 768px) and (max-width: 1179px)', MATERIALS = '/manufacturer/settings/materials';

const ACCOUNT = '/manufacturer/settings/preferences';
/** Everything about the factory and the person that has no place of its own in the sidebar. Materials and Team have one. */
const settingsPages = manufacturerSettingsNavigation.flatMap(group => group.items.map(([name, path]) => ({ name, path }))).filter(item => item.name !== 'materials' && item.name !== 'team');

function FactoryAccount({ name, email, factoryName, path, allowed, onLogout }: { name: string; email?: string; factoryName: string; path: string; allowed: (path: string) => boolean; onLogout: () => void }) {
  const { t } = useCerigaTranslation(), { open, toggle, root, trigger } = useAccountMenu();
  return <div className="cx-me-wrap fx-me" ref={root}>
    {open && <div className="cx-pm" role="menu" aria-label={t('common.account')}>
      <Link to={ACCOUNT} role="menuitem" className="cx-pm-head"><span className="cx-avatar">{initials(name)}</span><span className="cx-pm-who"><b>{name}</b><small>{email ?? factoryName}</small></span><ChevronRight size={14} aria-hidden /></Link>
      <span className="cx-pm-sep" aria-hidden />
      {settingsPages.filter(item => allowed(item.path)).map(item => { const Icon = SETTINGS_ICONS[item.name]; return <Link key={item.path} to={item.path} role="menuitem" aria-current={path === item.path ? 'page' : undefined}><Icon size={15} aria-hidden /><span>{t('settingsHub.' + item.name)}</span></Link>; })}
      <span className="cx-pm-sep" aria-hidden />
      <button type="button" role="menuitem" onClick={onLogout}><LogOut size={15} aria-hidden />{t('authentication.logout')}</button>
    </div>}
    <button ref={trigger} type="button" className="cx-me" aria-haspopup="menu" aria-expanded={open} aria-label={t('common.account') + ', ' + name} onClick={toggle}><span className="cx-avatar">{initials(name)}</span><span className="cx-me-text"><span className="cx-me-name">{name}</span><span className="cx-me-sub">{factoryName}</span></span><ChevronDown size={14} className="cx-me-chev" aria-hidden /></button>
  </div>;
}

/** Sidebar, phone tab bar and account sheet of the factory workspace: the customer app's shell, with the factory's work in it. */
export function FactoryShell({ factoryName, unread, allowed, onLogout, children }: { factoryName: string; unread: number; allowed: (path: string) => boolean; onLogout: () => void; children: ReactNode }) {
  const { t } = useCerigaTranslation(), { user } = useAuth(), { pathname } = useLocation();
  const [rail, setRail] = useState(() => { try { return localStorage.getItem(RAIL_KEY) === '1'; } catch { return false; } });
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW).matches), [open, setOpen] = useState(false), more = useRef<HTMLButtonElement>(null);
  useEffect(() => { const query = window.matchMedia(NARROW), sync = () => setNarrow(query.matches); query.addEventListener('change', sync); return () => query.removeEventListener('change', sync); }, []);
  useEffect(preloadFactoryPages, []);
  const toggle = () => setRail(old => { try { localStorage.setItem(RAIL_KEY, old ? '0' : '1'); } catch { /* Kept for this visit. */ } return !old; });

  const path = pathname.replace(/\/$/, ''), collapsed = rail || narrow;
  const current = (to: string) => {
    const active = to === '/manufacturer' ? path === to
      : to === '/manufacturer/orders' ? /^\/manufacturer\/(orders|clients|quotations|fulfilment)(\/|$)/.test(path)
      : to === '/manufacturer/settings' ? path !== MATERIALS && path !== '/manufacturer/team' && (path.startsWith(to) || factoryManagementPages.some(item => item.path === path))
      : path === to || path.startsWith(to + '/');
    return active ? 'page' as const : undefined;
  };
  const only = (items: Item[]) => items.filter(item => allowed(item.path));
  const daily = only([
    { path: '/manufacturer', label: f('nav_home'), icon: House }, { path: '/manufacturer/orders', label: t('nav.orders'), icon: Package }, { path: '/manufacturer/schedule', label: f('nav_schedule'), icon: CalendarRange },
    { path: MATERIALS, label: f('nav_materials'), icon: Layers }, { path: '/manufacturer/messages', label: f('nav_messages'), icon: MessageCircle }, { path: '/manufacturer/notifications', label: t('nav.notifications'), icon: Bell, count: unread },
  ]);
  const manage = only([{ path: '/manufacturer/team', label: f('nav_team'), icon: Users }, { path: '/manufacturer/statistics', label: f('nav_statistics'), icon: BarChart3 }, { path: '/manufacturer/settings', label: t('nav.settings'), icon: Settings }]);
  const row = ({ path: to, label, icon: Icon, count = 0 }: Item) => <Link key={to} to={to} className="cx-nav-item" aria-current={current(to)} data-label={label} aria-label={collapsed ? label : undefined}><Icon aria-hidden /><span>{label}</span>{count > 0 && <b className="cx-badge">{count > 9 ? '9+' : count}</b>}</Link>;
  const name = user?.name?.trim() || user?.email || factoryName, tabs = daily.filter(item => ['/manufacturer', '/manufacturer/orders', '/manufacturer/messages'].includes(item.path));
  const updating = allowed('/manufacturer/orders') && allowed('/manufacturer/production'), update = '/manufacturer/orders?view=production';
  const rest = [...daily.filter(item => !tabs.includes(item)), ...manage];
  const tab = ({ path: to, label, icon: Icon }: Item) => <Link key={to} to={to} aria-current={current(to)}><Icon aria-hidden /><span>{label}</span></Link>;

  return <div className="cx cx-shell fx-shell dashboard-redesign-shell" data-rail={collapsed || undefined} data-rail-forced={narrow || undefined}>
    <style>{factoryLook}</style>
    <aside className="cx-side" aria-label={t('nav.workspace')}>
      <div className="cx-side-top"><Link to="/manufacturer" className="cx-brand" aria-label={'Ceriga, ' + f('nav_home')}><span className="cx-wordmark">CERIGA<i>.</i></span><CerigaMark /></Link>
        <button type="button" className="cx-icon-btn cx-rail-toggle" onClick={toggle} aria-label={t(rail ? 'nav.expand' : 'nav.collapse')}><PanelLeft size={16} aria-hidden /></button></div>
      {updating && <Link to={update} className="cx-new" aria-label={f('updateProduction')}><Camera size={16} aria-hidden /><span>{f('updateProduction')}</span></Link>}
      <nav className="cx-nav" aria-label={t('nav.workspace')}>{daily.map(row)}</nav>
      {manage.length > 0 && <nav className="cx-nav" aria-label={f('nav_factory')}><p className="cx-nav-label fx-nav-label">{f('nav_factory')}</p>{manage.map(row)}</nav>}
      <div className="fx-side-end">{!collapsed && <LanguageSelect />}
        <FactoryAccount name={name} email={user?.email} factoryName={factoryName} path={path} allowed={allowed} onLogout={onLogout} /></div>
    </aside>

    <header className="cx-topbar"><Link to="/manufacturer" className="cx-brand" aria-label={'Ceriga, ' + f('nav_home')}><span className="cx-wordmark">CERIGA<i>.</i></span></Link><span className="fx-top-name">{factoryName}</span>
      <Link to="/manufacturer/notifications" className="cx-icon-btn fx-bell" aria-label={t('nav.notifications')}><Bell size={19} aria-hidden />{unread > 0 && <b className="cx-badge">{unread > 9 ? '9+' : unread}</b>}</Link></header>

    <main className="cx-main"><div className="fx-content">{children}</div></main>

    <nav className="cx-tabbar fx-tabbar" aria-label={t('nav.openMenu')}>{tabs.slice(0, 2).map(tab)}
      {updating && <Link to={update} className="cx-tab-new" aria-label={f('updateProduction')}><Camera size={20} aria-hidden /></Link>}
      {tabs.slice(2).map(tab)}<button type="button" ref={more} onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open}><Menu aria-hidden /><span>{f('more')}</span></button></nav>
    <HoverTips />
    <Sheet open={open} onClose={() => setOpen(false)} title={factoryName} returnFocus={more.current} className="cx-acct">
      <Link to={ACCOUNT} className="cx-acct-me" onClick={() => setOpen(false)}><span className="cx-avatar">{initials(name)}</span><span className="cx-pm-who"><b>{name}</b><small>{user?.email ?? factoryName}</small></span><ChevronRight size={16} aria-hidden /></Link>
      <div className="cx-acct-group">{rest.map(({ path: to, label, icon: Icon, count = 0 }) => <Link key={to} to={to} onClick={() => setOpen(false)}><Icon size={16} aria-hidden /><span>{label}</span>{count > 0 && <b className="cx-badge">{count}</b>}<ChevronRight size={16} aria-hidden /></Link>)}</div>
      <div className="fx-sheet-language"><LanguageSelect /></div>
      <div className="cx-acct-group"><button type="button" className="cx-acct-out" onClick={onLogout}><LogOut size={16} aria-hidden /><span>{t('authentication.logout')}</span></button></div>
    </Sheet>
  </div>;
}
