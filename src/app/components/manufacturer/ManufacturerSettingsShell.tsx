import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode, type MouseEvent } from 'react';
import { Link, useBlocker, useLocation, useNavigate } from 'react-router';
import { ArrowLeft, ChevronDown } from 'lucide-react';
import { useFactoryAccess, factoryPageAllowed } from '../../contexts/FactoryAccessContext';
import { useCerigaTranslation } from '../../i18n/i18n';
import './manufacturer-settings-redesign.css';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';

const SettingsDirtyContext = createContext<((key: string, dirty: boolean) => void) | null>(null);
export function useSettingsDirty(key: string, dirty: boolean) {
  const register = useContext(SettingsDirtyContext);
  useEffect(() => { register?.(key, dirty); return () => register?.(key, false); }, [register, key, dirty]);
  useEffect(() => {
    if (!register || !dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn);
  }, [register, dirty]);
}
export function SettingsDisclosure({ enabled = true, title, children }: { enabled?: boolean; title: string; children: ReactNode }) {
  return enabled ? <details className="ms-advanced"><summary>{title}</summary><div>{children}</div></details> : <>{children}</>;
}

export const manufacturerSettingsNavigation = [
  { group: 'factory', items: [
    ['identity', '/manufacturer/settings/identity'], ['products', '/manufacturer/settings/products'],
    ['capacity', '/manufacturer/settings/logistics'], ['shipping', '/manufacturer/settings/shipping'],
    ['profile', '/manufacturer/settings/profile'],
  ] },
  { group: 'operations', items: [
    ['timeline', '/manufacturer/settings/production-timeline'], ['calendar', '/manufacturer/capacity'], ['materials', '/manufacturer/materials'],
  ] },
  { group: 'workspace', items: [['team', '/manufacturer/team'], ['preferences', '/manufacturer/settings/preferences'], ['security', '/manufacturer/settings/security']] },
] as const;

export function isManufacturerSettingsPath(path: string) {
  return /^\/manufacturer\/(settings(?:\/[^/]+)?|materials|capacity|team|portfolio|verification)\/?$/.test(path);
}

export function ManufacturerSettingsShell({ children }: { children: ReactNode }) {
  const { t } = useCerigaTranslation();
  const { access } = useFactoryAccess();
  const { pathname, hash } = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState('');
  const dirty = useRef(new Set<string>());
  const blocker = useBlocker(({ historyAction }) => historyAction === 'POP' && dirty.current.size > 0);
  const registerDirty = useCallback((key: string, changed: boolean) => { if (changed) dirty.current.add(key); else dirty.current.delete(key); }, []);
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  function follow(event: MouseEvent, path: string) {
    if (path !== current && dirty.current.size && !event.ctrlKey && !event.metaKey && !event.shiftKey && event.button === 0) { event.preventDefault(); setPending(path); }
    else setOpen(false);
  }
  const current = ['/manufacturer/portfolio','/manufacturer/verification'].includes(pathname) ? '/manufacturer/settings/profile' : pathname === '/manufacturer/settings' ? '/manufacturer/settings/' + (hash.slice(1) || 'identity') : pathname.replace(/\/$/, '');
  const navigation = manufacturerSettingsNavigation.map(group => ({ ...group, items: group.items.filter(([, path]) => factoryPageAllowed(path, access?.permissions || [])) }));
  const active = navigation.flatMap(group => group.items).find(([, path]) => path === current);
  return <SettingsDirtyContext.Provider value={registerDirty}><div className="manufacturer-settings-shell">
    <aside className="ms-sidebar">
      <Link to="/manufacturer" className="ms-back" onClick={event => follow(event, '/manufacturer')}><ArrowLeft size={15} />{t('manufacturerSettings.back')}</Link>
      <h1>{t('nav.settings')}</h1>
      <button className="ms-mobile-toggle" aria-expanded={open} aria-controls="ms-navigation" onClick={() => setOpen(value => !value)}>{t('manufacturerSettings.' + (active?.[0] || 'identity'))}<ChevronDown size={16} /></button>
      <nav id="ms-navigation" className={open ? 'is-open' : ''} aria-label={t('nav.settings')}>
        {navigation.filter(group => group.items.length).map(group => <section key={group.group}>
          <h2>{t('manufacturerSettings.' + group.group)}</h2>
          {group.items.map(([label, path]) => <Link key={path} to={path} aria-current={current === path ? 'page' : undefined} onClick={event => follow(event, path)}>{t('manufacturerSettings.' + label)}</Link>)}
        </section>)}
      </nav>
    </aside>
    <main className="ms-content" key={access?.factoryId} onClickCapture={event => {
      const anchor = (event.target as Element).closest('a');
      if (anchor) { const url = new URL(anchor.href, window.location.href); if (url.origin === window.location.origin) follow(event, url.pathname + url.search + url.hash); }
    }}>{children}</main>
    <Dialog open={!!pending || blocker.state === 'blocked'} onOpenChange={value => { if (!value) { setPending(''); if (blocker.state === 'blocked') blocker.reset(); } }}><DialogContent className="settings-dialog"><DialogHeader><DialogTitle>{t('manufacturerSettings.unsaved')}</DialogTitle><DialogDescription>{t('manufacturerSettings.leaveWarning')}</DialogDescription></DialogHeader><DialogFooter><button onClick={() => { setPending(''); if (blocker.state === 'blocked') blocker.reset(); }}>{t('common.cancel')}</button><button className="settings-danger" onClick={() => { const path = pending; dirty.current.clear(); window.dispatchEvent(new Event('ceriga-settings-discard')); setPending(''); setOpen(false); if (blocker.state === 'blocked') blocker.proceed(); else navigate(path); }}>{t('manufacturerSettings.leave')}</button></DialogFooter></DialogContent></Dialog>
  </div></SettingsDirtyContext.Provider>;
}
