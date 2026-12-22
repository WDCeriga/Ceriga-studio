import { RouteLoading } from './RouteLoading';
import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Plus, LogOut, Search, ChevronDown, ChevronRight, PanelLeft, User, CreditCard, Settings as SettingsIcon, BookOpen, CircleHelp, AlertCircle } from 'lucide-react';
import { CommandPalette } from './CommandPalette';
import { Sheet } from './Sheet';
import { CreateMenu } from './CreateMenu';
import { BuilderTooltips } from './builder/shell/BuilderTooltips';
import { useBrandKit } from '../lib/brandKit';
import { NewProjectDialog, isNewProjectKind, type Kind as NewProjectKind } from '../pages/NewProject';
import { DashboardLiveChat } from './DashboardLiveChat';
import { useAuth } from '../contexts/AuthContext';
import { useNotifications } from '../contexts/NotificationsContext';
import { useUserOrders } from '../data/userOrders';
import { useStudioLight } from '../hooks/useStudioLight';
import { ordersNeedingYou } from '../lib/appOverview';
import { loadPrefs } from '../lib/settings';
import { SETTINGS_EVENT, syncSettings } from '../lib/accountSettings';
import { rememberPage, useScrollMemory } from '../lib/navigation';
import '@fontsource/barlow-condensed/800.css';

interface SidebarLayoutProps {
  children: ReactNode;
}

const icon = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };

const Icons = {
  home: <svg {...icon}><path d="M4 11l8-6 8 6v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z" /></svg>,
  create: <svg {...icon}><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M12 8.5v7M8.5 12h7" /></svg>,
  projects: <svg {...icon}><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>,
  resources: <svg {...icon}><path d="M4 19.5V5a2 2 0 0 1 2-2h14v15H6a2 2 0 0 0-2 2zM8 7h8M8 11h6" /></svg>,
  orders: <svg {...icon}><path d="M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8" /></svg>,
  brand: <svg {...icon}><path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.7-.8 1.7-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.8-1.7 1.7-1.7H16a5 5 0 0 0 5-5c0-4-4-7.2-9-7.2z" /><circle cx="7.5" cy="11" r="1.1" /><circle cx="10.5" cy="7.5" r="1.1" /><circle cx="15" cy="7.8" r="1.1" /></svg>,
  library: <svg {...icon}><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></svg>,
  inbox: <svg {...icon}><path d="M4 13l2-8h12l2 8M4 13v6h16v-6M4 13h4l1 2h6l1-2h4" /></svg>,
  chat: <svg {...icon}><path d="M5 18l-1 3 4-1.5A8 8 0 1 0 5 18z" /></svg>,
  help: <svg {...icon}><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.01" /></svg>,
  settings: <svg {...icon}><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1" /></svg>,
};

type Child = { label: string; to: string };
type Group = { id: string; label: string; to: string; icon: ReactNode; match: string[]; children: Child[] };

/** The sidebar by intent: make things, manage them, get them manufactured. */
const GROUPS: Group[] = [
  {
    id: 'create', label: 'Create', to: '/create', icon: Icons.create, match: ['/create', '/studio/tech-pack', '/studio/manufacturer', '/packaging', '/labels'],
    children: [
      { label: 'Garment design', to: '/create/new/garment' },
      { label: 'Upload tech pack', to: '/studio/tech-pack' },
      { label: 'From a design', to: '/create/new/design' },
      { label: 'Artwork Studio', to: '/create/new/artwork' },
      { label: 'Packaging', to: '/create/new/packaging' },
      { label: 'Labels', to: '/create/new/labels' },
    ],
  },
  {
    id: 'projects', label: 'Projects', to: '/projects', icon: Icons.projects, match: ['/projects'],
    children: [
      { label: 'All projects', to: '/projects' },
      { label: 'Garments', to: '/projects?type=garment' },
      { label: 'Tech packs', to: '/projects?type=techpack' },
    ],
  },
  {
    id: 'orders', label: 'Orders', to: '/orders', icon: Icons.orders, match: ['/orders', '/delivery'],
    children: [
      { label: 'All orders', to: '/orders' },
      { label: 'Needs you', to: '/orders?status=you' },
      { label: 'In production', to: '/orders?status=live' },
      { label: 'Completed', to: '/orders?status=done' },
      { label: 'Billing', to: '/orders/billing' },
    ],
  },
];

const OPEN_KEY = 'cx-nav-open';
const RAIL_KEY = 'cx-nav-rail';
const NARROW = '(min-width: 768px) and (max-width: 1279px)';

function readOpen(): string[] {
  try { const v = JSON.parse(localStorage.getItem(OPEN_KEY) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}

function initials(name: string) {
  return name.split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((part) => part[0]!.toUpperCase()).join('') || 'C';
}

/** The child a URL belongs to: the one whose path and query both match, else the plain "All" entry. */
function activeChild(children: Child[], pathname: string, search: string): Child | undefined {
  const here = new URLSearchParams(search);
  const parsed = children.map((child) => { const [path, query = ''] = child.to.split('?'); return { child, path, query: new URLSearchParams(query) }; });
  const exact = parsed.find(({ path, query }) => path === pathname && [...query].length > 0 && [...query].every(([k, v]) => here.get(k) === v));
  if (exact) return exact.child;
  const keys = new Set(parsed.flatMap(({ path, query }) => (path === pathname ? [...query.keys()] : [])));
  if ([...keys].some((k) => here.has(k))) return undefined;
  return parsed.find(({ path, query }) => path === pathname && [...query].length === 0)?.child;
}

/**
 * The account card opens a menu with everything that does not need a place in the sidebar:
 * profile, billing, settings, resources, help and log out. Anything waiting on you is shown first.
 */
/**
 * Phones: everything the tab bar doesn't hold, in one sheet opened from the profile photo in the top bar.
 * Grouped as Workspace, Learn and support, and Account.
 */
function AccountSheet({ open, onClose, trigger, name, email, avatar, waiting, onChat, onLogout }: {
  open: boolean; onClose: () => void; trigger: HTMLElement | null; name: string; email?: string; avatar: ReactNode; waiting: number; onChat: () => void; onLogout: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Account" returnFocus={trigger} className="cx-acct">
      <Link to="/settings?tab=profile" className="cx-acct-me" onClick={onClose}>
        <span className="cx-avatar">{avatar}</span>
        <span className="cx-pm-who"><b>{name}</b><small>{email ?? 'Not signed in'}</small></span>
        <ChevronRight size={16} aria-hidden="true" />
      </Link>
      {waiting > 0 && <Link to="/orders?status=you" className="cx-acct-alert" onClick={onClose}><AlertCircle size={16} aria-hidden="true" />{waiting === 1 ? '1 order is waiting on you' : `${waiting} orders are waiting on you`}<ChevronRight size={16} aria-hidden="true" /></Link>}
      <p className="cx-acct-h">Workspace</p>
      <div className="cx-acct-group">
        <Link to="/brand" onClick={onClose}>{Icons.brand}<span>Brand Kit</span><ChevronRight size={16} aria-hidden="true" /></Link>
        <Link to="/library" onClick={onClose}>{Icons.library}<span>Asset Library</span><ChevronRight size={16} aria-hidden="true" /></Link>
      </div>
      <p className="cx-acct-h">Learn and support</p>
      <div className="cx-acct-group">
        <Link to="/resources" onClick={onClose}><BookOpen size={16} aria-hidden="true" /><span>Resources</span><ChevronRight size={16} aria-hidden="true" /></Link>
        <Link to="/help" onClick={onClose}><CircleHelp size={16} aria-hidden="true" /><span>Help</span><ChevronRight size={16} aria-hidden="true" /></Link>
        <button type="button" onClick={() => { onClose(); onChat(); }}>{Icons.chat}<span>Chat with us</span><ChevronRight size={16} aria-hidden="true" /></button>
      </div>
      <p className="cx-acct-h">Account</p>
      <div className="cx-acct-group">
        <Link to="/settings" onClick={onClose}><SettingsIcon size={16} aria-hidden="true" /><span>Settings</span><ChevronRight size={16} aria-hidden="true" /></Link>
        <Link to="/settings/ai-usage" onClick={onClose}><CreditCard size={16} aria-hidden="true" /><span>Credits &amp; usage</span><ChevronRight size={16} aria-hidden="true" /></Link>
        <Link to="/settings?tab=billing" onClick={onClose}><CreditCard size={16} aria-hidden="true" /><span>Billing</span><ChevronRight size={16} aria-hidden="true" /></Link>
        <button type="button" className="cx-acct-out" onClick={() => { onClose(); onLogout(); }}><LogOut size={16} aria-hidden="true" /><span>Log out</span></button>
      </div>
      <p className="cx-version">Ceriga version {__APP_VERSION__}<span>Build {__APP_BUILD__}</span></p>
    </Sheet>
  );
}

function ProfileMenu({ name, sub, email, avatar, waiting, current, onLogout }: {
  name: string; sub: string; email?: string; avatar: ReactNode; waiting: number;
  current: (path: string) => 'page' | undefined; onLogout: () => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const location = useLocation();
  useEffect(() => { setOpen(false); }, [location.pathname, location.search]);
  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); trigger.current?.focus(); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const items = [...(root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
      const at = items.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key); };
  }, [open]);
  return (
    <div className="cx-me-wrap" ref={root}>
      {open && (
        <div className="cx-pm" role="menu" aria-label="Account">
          <Link to="/settings?tab=profile" role="menuitem" className="cx-pm-head">
            <span className="cx-avatar">{avatar}</span>
            <span className="cx-pm-who"><b>{name}</b><small>{email ?? sub}</small></span>
            <ChevronRight size={14} aria-hidden="true" />
          </Link>
          {waiting > 0 && <>
            <span className="cx-pm-sep" aria-hidden="true" />
            <Link to="/orders" role="menuitem" className="cx-pm-alert"><AlertCircle size={15} aria-hidden="true" />{waiting === 1 ? '1 order waiting on you' : `${waiting} orders waiting on you`}</Link>
          </>}
          <span className="cx-pm-sep" aria-hidden="true" />
          <Link to="/settings?tab=profile" role="menuitem"><User size={15} aria-hidden="true" />Profile</Link>
          <Link to="/settings/ai-usage" role="menuitem"><CreditCard size={15} aria-hidden="true" />Credits &amp; usage</Link>
          <Link to="/settings?tab=billing" role="menuitem"><CreditCard size={15} aria-hidden="true" />Billing</Link>
          <Link to="/settings" role="menuitem" aria-current={current('/settings')}><SettingsIcon size={15} aria-hidden="true" />Settings</Link>
          <span className="cx-pm-sep" aria-hidden="true" />
          <Link to="/resources" role="menuitem" aria-current={current('/resources')}><BookOpen size={15} aria-hidden="true" />Resources</Link>
          <Link to="/help" role="menuitem" aria-current={current('/help')}><CircleHelp size={15} aria-hidden="true" />Help</Link>
          <span className="cx-pm-sep" aria-hidden="true" />
          <button type="button" role="menuitem" onClick={onLogout}><LogOut size={15} aria-hidden="true" />Log out</button>
          <p className="cx-version">Version {__APP_VERSION__}<span>Build {__APP_BUILD__}</span></p>
        </div>
      )}
      <button ref={trigger} type="button" className="cx-me" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)} title={name}>
        <span className="cx-avatar">{avatar}</span>
        <span className="cx-me-text">
          <span className="cx-me-name">{name}</span>
          <span className="cx-me-sub">{sub}</span>
        </span>
        {waiting > 0 && <i className="cx-me-dot" aria-label={`${waiting} waiting on you`} />}
        <ChevronDown size={14} className="cx-me-chev" aria-hidden="true" />
      </button>
    </div>
  );
}

export function SidebarLayout({ children }: SidebarLayoutProps) {
  useStudioLight();
  useScrollMemory();
  const location = useLocation();
  const { kit: brandKit } = useBrandKit();
  const navigate = useNavigate();
  const { logout, user } = useAuth();
  const { unread } = useNotifications();
  const orders = useUserOrders();
  const waiting = ordersNeedingYou(orders).length;

  // Phones: the account sheet, opened from the profile photo in the top bar.
  const [drawer, setDrawer] = useState(false);
  const accountTrigger = useRef<HTMLButtonElement>(null);
  const closeAccount = useCallback(() => setDrawer(false), []);
  const [searching, setSearching] = useState(false);
  const [chatting, setChatting] = useState(false);
  // Photo and settings belong to the account: fetched on opening the site and on coming back to it.
  const [settingsRevision, setSettingsRevision] = useState(0);
  useEffect(() => {
    const changed = () => setSettingsRevision((n) => n + 1);
    const back = () => { if (document.visibilityState === 'visible') void syncSettings(user?.id); };
    window.addEventListener(SETTINGS_EVENT, changed);
    document.addEventListener('visibilitychange', back);
    void syncSettings(user?.id);
    return () => { window.removeEventListener(SETTINGS_EVENT, changed); document.removeEventListener('visibilitychange', back); };
  }, [user?.id]);
  const avatar = useMemo(() => loadPrefs(user).avatar, [user, location.pathname, settingsRevision]);
  // Every "/create/new/…" link (sidebar, menus, Create, Home) opens the name-your-project pop-up over the current page.
  // Ctrl/Cmd-click and direct visits still get the full page.
  const [newProject, setNewProject] = useState<{ kind: NewProjectKind; base: string | null } | null>(null);
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.('a[href*="/create/new/"]') as HTMLAnchorElement | null;
      if (!link || link.target === '_blank') return;
      const url = new URL(link.href, window.location.href);
      const kind = url.pathname.split('/')[3] ?? '';
      if (url.origin !== window.location.origin || !isNewProjectKind(kind)) return;
      event.preventDefault();
      setNewProject({ kind, base: url.searchParams.get('base') });
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);
  useEffect(() => { setNewProject(null); }, [location.pathname]);
  // Pages (Help) open the same chat sheet with window.dispatchEvent(new Event('ceriga:open-chat')).
  useEffect(() => { const on = () => setChatting(true); window.addEventListener('ceriga:open-chat', on); return () => window.removeEventListener('ceriga:open-chat', on); }, []);
  const [creating, setCreating] = useState(false);
  const [opened, setOpened] = useState<string[]>(readOpen);
  // Groups the customer has closed while on one of their pages. Cleared on leaving the group, so it opens again next time.
  const [hidden, setHidden] = useState<string[]>([]);
  const [rail, setRail] = useState(() => { try { return localStorage.getItem(RAIL_KEY) === '1'; } catch { return false; } });
  const createTrigger = useRef<HTMLElement | null>(null);
  // Set when a page button (not the sidebar) opens New project, so the menu opens under that button.
  const [createAnchor, setCreateAnchor] = useState<HTMLElement | null>(null);
  // Pages (Projects) open the New project dialog with window.dispatchEvent(new Event('ceriga:new-project')).
  useEffect(() => { const on = (e: Event) => { const el = (e as CustomEvent<HTMLElement | undefined>).detail ?? null; createTrigger.current = el; setCreateAnchor(el); setCreating(true); }; window.addEventListener('ceriga:new-project', on); return () => window.removeEventListener('ceriga:new-project', on); }, []);
  // Laptops under 1280 and tablets get the icon rail regardless of the saved preference.
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia(NARROW).matches);
  useEffect(() => { const q = window.matchMedia(NARROW); const on = () => setNarrow(q.matches); q.addEventListener('change', on); return () => q.removeEventListener('change', on); }, []);
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

  useEffect(() => { setDrawer(false); setCreating(false); }, [location.pathname, location.search]);
  useEffect(() => { rememberPage(location.pathname, location.search); }, [location.pathname, location.search]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearching((v) => !v); }
      if (e.key === 'Escape') setDrawer(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const at = (...paths: string[]) => paths.some((path) => location.pathname === path || location.pathname.startsWith(path + '/'));
  const current = (...paths: string[]) => (at(...paths) ? ('page' as const) : undefined);

  const activeGroup = GROUPS.find((g) => at(...g.match))?.id;
  useEffect(() => { setHidden((list) => list.filter((id) => id === activeGroup)); }, [activeGroup]);
  const toggle = (id: string, inside: boolean) => inside ? setHidden((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id])) : setOpened((list) => {
    const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
    try { localStorage.setItem(OPEN_KEY, JSON.stringify(next)); } catch { /* not remembered */ }
    return next;
  });
  const toggleRail = () => setRail((v) => { try { localStorage.setItem(RAIL_KEY, v ? '0' : '1'); } catch { /* not remembered */ } return !v; });
  const openCreate = (event: React.MouseEvent<HTMLElement>) => { createTrigger.current = event.currentTarget; setCreateAnchor(null); setDrawer(false); setCreating(true); };
  const closeCreate = useCallback(() => setCreating(false), []);

  const handleLogout = () => { void logout().finally(() => navigate('/login', { replace: true })); };

  return (
    <div className="cx cx-shell ceriga-page" data-rail={rail || narrow || undefined} data-rail-forced={narrow || undefined}>
      {/* The Builder's hover hints, in place of the browser's own title popups. */}
      <BuilderTooltips root=".cx-shell" />
      <a href="#main" className="cx-skip">Skip to content</a>
      <header className="cx-topbar">
        <Link to="/dashboard" className="cx-brand" style={{ flex: 1 }}>
          <span className="cx-wordmark" aria-label="Ceriga">CERIGA<i>.</i></span>
        </Link>
        <button type="button" className="cx-icon-btn" onClick={() => setSearching(true)} aria-label="Search">
          <Search size={18} strokeWidth={1.8} />
        </button>
        <button ref={accountTrigger} type="button" className="cx-top-me" onClick={() => setDrawer(true)} aria-label="Account and more" aria-haspopup="dialog" aria-expanded={drawer}>
          <span className="cx-avatar">{avatar ? <img src={avatar} alt="" /> : initials(user?.name ?? '')}</span>
          {waiting > 0 && <i className="cx-top-dot" aria-hidden="true" />}
        </button>
      </header>
      <AccountSheet
        open={drawer} onClose={closeAccount} trigger={accountTrigger.current}
        name={user?.name ?? 'Your brand'} email={user?.email}
        avatar={avatar ? <img src={avatar} alt="" style={{ width: '100%', height: '100%', borderRadius: 'inherit', objectFit: 'cover' }} /> : initials(user?.name ?? '')}
        waiting={waiting} onChat={() => setChatting(true)} onLogout={handleLogout}
      />

      <nav aria-label="Main" className="cx-side">
        <div className="cx-side-top">
          <Link to="/dashboard" className="cx-brand" aria-label="Ceriga home">
            <span className="cx-wordmark">CERIGA<i>.</i></span>
            <img className="cx-mark" src="/favicon.svg" alt="" aria-hidden="true" width={28} height={28} />
          </Link>
          <button type="button" className="cx-icon-btn cx-rail-toggle" onClick={toggleRail} aria-pressed={rail} aria-label={rail ? 'Expand sidebar' : 'Collapse sidebar'} title={rail ? 'Expand sidebar' : 'Collapse sidebar'}>
            <PanelLeft size={15} strokeWidth={1.8} />
          </button>
        </div>

        <button type="button" className="cx-new" onClick={openCreate} aria-haspopup="dialog" aria-expanded={creating} title="New project">
          <Plus size={14} strokeWidth={2.2} /><span>New project</span>
        </button>
        <button type="button" className="cx-search-trigger" onClick={() => setSearching(true)} title="Search">
          <Search size={14} aria-hidden="true" /><span>Search</span><kbd>{mac ? '⌘K' : 'Ctrl K'}</kbd>
        </button>

        <div className="cx-nav">
          <Link to="/dashboard" className="cx-nav-item" aria-current={current('/dashboard')} data-tip="Home">{Icons.home}<span>Home</span></Link>
          {GROUPS.map((group) => {
            const inside = at(...group.match);
            const expanded = inside ? !hidden.includes(group.id) : opened.includes(group.id);
            const child = inside ? activeChild(group.children, location.pathname, location.search) : undefined;
            const badge = group.id === 'orders' && waiting > 0;
            return (
              <div key={group.id} className="cx-group" data-inside={inside || undefined}>
                <div className="cx-group-row">
                  <Link to={group.to} className="cx-nav-item" aria-current={inside && !child ? 'page' : undefined} data-inside={inside || undefined} data-tip={group.label}>
                    {group.icon}<span>{group.label}</span>
                    {badge && <span className="cx-badge" aria-label={`${waiting} waiting on you`}>{waiting}</span>}
                  </Link>
                  <button type="button" className="cx-group-chev" aria-expanded={expanded} aria-controls={`cx-subnav-${group.id}`} aria-label={`${expanded ? 'Hide' : 'Show'} ${group.label} pages`} onClick={() => toggle(group.id, inside)}>
                    <ChevronDown size={14} strokeWidth={1.8} />
                  </button>
                </div>
                <div id={`cx-subnav-${group.id}`} className="cx-subnav" data-open={expanded} role="group" aria-label={group.label}>
                  <span className="cx-subnav-title" aria-hidden="true">{group.label}</span>
                  {group.children.map((item) => (
                    <Link key={item.to} to={item.to} className="cx-subnav-item" aria-current={item === child ? 'page' : undefined}>{item.label}{item.to === '/orders?status=you' && waiting > 0 && <span className="cx-badge cx-badge-sub" aria-label={`${waiting} waiting on you`}>{waiting}</span>}</Link>
                  ))}
                </div>
              </div>
            );
          })}
          <Link to="/inbox" className="cx-nav-item" aria-current={current('/inbox')} data-tip="Inbox">
            {Icons.inbox}<span>Inbox</span>
            {unread > 0 && <span className="cx-dot" aria-label={`${unread} unread`} />}
          </Link>
          <span className="cx-nav-gap" aria-hidden="true" />
          <Link to="/brand" className="cx-nav-item" aria-current={current('/brand')} data-tip="Brand Kit">{Icons.brand}<span>Brand Kit</span></Link>
          <Link to="/library" className="cx-nav-item" aria-current={current('/library')} data-tip="Asset Library">{Icons.library}<span>Asset Library</span></Link>
        </div>

        <div style={{ flex: 1 }} />

        <div className="cx-nav">
          <button type="button" className="cx-nav-item" onClick={() => { setDrawer(false); setChatting(true); }} aria-haspopup="dialog" data-tip="Chat with us">{Icons.chat}<span>Chat with us</span></button>
          <ProfileMenu
            name={user?.name ?? 'Your brand'}
            sub={brandKit ? brandKit.name : user?.email ?? 'Not signed in'}
            email={user?.email}
            avatar={avatar ? <img src={avatar} alt="" style={{ width: '100%', height: '100%', borderRadius: 'inherit', objectFit: 'cover' }} /> : initials(user?.name ?? '')}
            waiting={waiting}
            current={current}
            onLogout={handleLogout}
          />
        </div>
      </nav>

      <main id="main" tabIndex={-1} className="cx-main ceriga-workspace-content">{children}</main>
      <RouteLoading />

      <nav className="cx-tabbar" aria-label="Quick">
        <Link to="/dashboard" aria-current={current('/dashboard')}>{Icons.home}<span>Home</span></Link>
        <Link to="/projects" aria-current={current('/projects')}>{Icons.projects}<span>Projects</span></Link>
        <button type="button" className="cx-tab-new" onClick={openCreate} aria-haspopup="dialog" aria-expanded={creating} aria-label="New project"><Plus size={20} strokeWidth={2.2} /></button>
        <Link to="/orders" aria-current={current('/orders')}>{Icons.orders}<span>Orders</span>{waiting > 0 && <i className="cx-tab-badge" aria-label={`${waiting} waiting on you`}>{waiting}</i>}</Link>
        <Link to="/inbox" aria-current={current('/inbox')}>{Icons.inbox}<span>Inbox</span>{unread > 0 && <i className="cx-tab-dot" aria-label={`${unread} unread`} />}</Link>
      </nav>

      {newProject && <NewProjectDialog key={newProject.kind + (newProject.base ?? '')} kind={newProject.kind} base={newProject.base} onClose={() => setNewProject(null)} />}
      <CreateMenu open={creating} onClose={closeCreate} returnFocus={createTrigger.current} anchor={createAnchor} />
      {searching && <CommandPalette open onClose={() => setSearching(false)} />}
      <DashboardLiveChat open={chatting} onOpenChange={setChatting} />
    </div>
  );
}
