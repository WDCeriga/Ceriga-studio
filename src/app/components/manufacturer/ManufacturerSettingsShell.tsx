import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useBlocker, useLocation } from 'react-router';
import { Banknote, Bell, Building2, ChevronDown, ClipboardCheck, Factory, Layers, UserRound, Users } from 'lucide-react';
import { useFactoryAccess, factoryPageAllowed } from '../../contexts/FactoryAccessContext';
import { useCerigaTranslation } from '../../i18n/i18n';
import './manufacturer-settings-redesign.css';
import './settings-hub.css';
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
  {group:'factory', items:[['identity','/manufacturer/settings/identity'],['setup','/manufacturer/settings/setup'],['lines','/manufacturer/settings/lines'],['materials','/manufacturer/settings/materials'],['team','/manufacturer/team']]},
  {group:'money',items:[['payouts','/manufacturer/settings/payouts']]},
  {group:'you',items:[['notifications','/manufacturer/settings/notifications'],['preferences','/manufacturer/settings/preferences']]},
] as const;

export const SETTINGS_ICONS = { identity: Building2, setup: ClipboardCheck, lines: Factory, materials: Layers, team: Users, payouts: Banknote, notifications: Bell, preferences: UserRound };
export function isManufacturerSettingsPath(path: string) {
  return /^\/manufacturer\/(settings(?:\/[^/]+)?|team)\/?$/.test(path);
}

export function ManufacturerSettingsShell({ children }: { children: ReactNode }) {
  const { t } = useCerigaTranslation();
  const { access } = useFactoryAccess();
  const { pathname, hash } = useLocation();

  const [open, setOpen] = useState(false);
  const [changed,setChanged]=useState(false);
  const dirty = useRef(new Set<string>());
  const blocker = useBlocker(({currentLocation,nextLocation})=>dirty.current.size>0&&(currentLocation.pathname!==nextLocation.pathname||currentLocation.hash!==nextLocation.hash));
  const registerDirty = useCallback((key: string, changed: boolean) => { if (changed) dirty.current.add(key); else dirty.current.delete(key); setChanged(dirty.current.size>0); }, []);
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  const permissions=access?.permissions||[];
  const path=pathname.replace(/\/$/,'');
  const current=path==='/manufacturer/settings' ? hash.slice(1)||'identity' : path.split('/').pop()||'identity';
  const active=current==='security'?'preferences':current;
  const navigation=manufacturerSettingsNavigation.map(group=>({
    ...group, items:group.items.filter(([,url])=>factoryPageAllowed(url,permissions)),
  }));
  const title=t('settingsHub.'+active);
  const close=()=>{if(blocker.state==='blocked')blocker.reset();};
  return <SettingsDirtyContext.Provider value={registerDirty}><div className="manufacturer-settings-shell msh" data-solo={active==='materials'||active==='team'||undefined}>
    <header className="msh-heading"><small>{t('nav.settings')}</small><div><h1>{title}</h1>
      {changed&&<span>{t('manufacturerSettings.unsaved')}</span>}
    </div><p>{t('settingsHub.'+active+'Help')}</p></header>
    <aside className="ms-sidebar">
      <button className="ms-mobile-toggle" aria-expanded={open} aria-controls="ms-navigation" onClick={()=>setOpen(!open)}>{title}<ChevronDown size={16}/></button>
      <nav id="ms-navigation" className={open?'is-open':''} aria-label={t('nav.settings')}>
        {navigation.filter(g=>g.items.length).map(g=><section key={g.group}>
          <h2>{t('settingsHub.'+g.group)}</h2>
          {g.items.filter(([name])=>name!=='materials'&&name!=='team').map(([name,url])=>{const Icon=SETTINGS_ICONS[name];return <Link key={url} to={url} aria-current={active===name?'page':undefined} onClick={()=>setOpen(false)}><Icon aria-hidden/>{t('settingsHub.'+name)}</Link>;})}
        </section>)}
      </nav>
    </aside>
    <div className="ms-content" data-hub={current}>
      {children}
    </div>
    <Dialog open={blocker.state==='blocked'} onOpenChange={value=>{if(!value)close();}}>
      <DialogContent className="settings-dialog"><DialogHeader><DialogTitle>{t('manufacturerSettings.unsaved')}</DialogTitle>
        <DialogDescription>{t('manufacturerSettings.leaveWarning')}</DialogDescription></DialogHeader>
        <DialogFooter><button onClick={()=>{dirty.current.clear();window.dispatchEvent(new Event('ceriga-settings-discard'));if(blocker.state==='blocked')blocker.proceed();}}>{t('manufacturerSettings.leave')}</button>
          <button className="settings-stay" onClick={close}>{t('garmentList.keepEditing')}</button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div></SettingsDirtyContext.Provider>;
}
