import {ManufacturerMfaGate} from './ManufacturerSecurity';
import { ManufacturerLoading } from './ManufacturerLoading';
import { ManufacturerSettingsShell, isManufacturerSettingsPath } from './ManufacturerSettingsShell';
import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import './manufacturer-dashboard-shell.css';
import {ManufacturerOnboardingShell} from './ManufacturerOnboardingShell';
import { ReactNode, useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../../contexts/AuthContext';
import { fetchMyManufacturerProfile, fetchMyProfileRole } from '../../data/manufacturerDb';
import { isSupabaseConfigured } from '../../lib/supabaseClient';
import { getFactoryWorkspace } from '../../data/manufacturerPortalMock';
import { usePortalNotifications } from '../../hooks/usePortalNotifications';
import { FactoryShell } from './FactoryShell';
import { forgetAnswers } from '../../lib/lastAnswer';
import { FloorProvider } from './floor/FloorProvider';
import { useManufacturerPricing } from '../../data/manufacturerPricing';

import{FactoryAccessProvider,useFactoryAccess,factoryPageAllowed}from '../../contexts/FactoryAccessContext';
import{teamRpc}from '../../lib/factoryTeam';


export function ManufacturerLayout({children}:{children:ReactNode}){return <ManufacturerMfaGate><FactoryAccessProvider><FloorProvider><ManufacturerWorkspace>{children}</ManufacturerWorkspace></FloorProvider></FactoryAccessProvider></ManufacturerMfaGate>;}
function ManufacturerWorkspace({ children }: { children: ReactNode }) {
  

 const {access,ready:accessReady,error:accessError}=useFactoryAccess();
  const location = useLocation();
  const settingsPage=isManufacturerSettingsPath(location.pathname);
  const navigate = useNavigate();
  const { logout, user, authReady } = useAuth();
  useManufacturerPricing();
  const { unread: notifUnread } = usePortalNotifications('manufacturer');
  useCerigaTranslation();
  const demoWorkspace = getFactoryWorkspace();
  const [dbFactoryName, setDbFactoryName] = useState<string | null>(null);
  const [dbOnboarded, setDbOnboarded] = useState<boolean | null>(null);
  const [dbRole, setDbRole] = useState<string | null>(null);
  const [loadError,setLoadError]=useState('');
  const [dbRoleResolved, setDbRoleResolved] = useState(!isSupabaseConfigured);
  const locationState = location.state as { manufacturerOnboardingComplete?: boolean } | null;
  const onboardingJustCompleted = locationState?.manufacturerOnboardingComplete === true;

  useEffect(() => {
    if (!authReady || !isSupabaseConfigured) return;
    if (!user) {
      setDbRoleResolved(true);
      return;
    }
    setDbRoleResolved(false);
    if (onboardingJustCompleted) {
      setDbOnboarded(true);
    }
    let cancelled = false;
    void Promise.all([fetchMyManufacturerProfile(), fetchMyProfileRole()])
      .then(([profile, role]) => {
        if (cancelled) return;
        setDbRole(role);
        setDbRoleResolved(true);
        if (profile) {
                setDbFactoryName(profile.factoryName);
          setDbOnboarded(profile.onboardingComplete);
        }else setDbOnboarded(false);
        setLoadError('');
      }).catch(cause=>{if(!cancelled){setLoadError(cause instanceof Error?cause.message:'Could not verify your factory account');setDbRoleResolved(false);}});
    return () => {
      cancelled = true;
    };
  }, [authReady, user, onboardingJustCompleted, demoWorkspace.onboardingComplete,access?.factoryId]);

  if(isSupabaseConfigured&&accessReady&&access?.passwordSetupRequired)return <Navigate to="/team-password" replace/>;
  if(isSupabaseConfigured&&accessReady&&access&&!access.factoryId&&(access.hadMembership||access.organisations.length>0))return <main className="mx-auto mt-16 max-w-lg space-y-4 rounded-2xl border border-white/10 p-6 text-white"><h1 className="text-xl font-semibold">{cerigaTranslate("interface.text_cb75a94ba50a8320")}</h1><p className="text-sm text-white/55">{cerigaTranslate("interface.text_d3b5fc214add9dac")}</p>{access.organisations.length>0?<select aria-label={cerigaTranslate("interface.text_53bd8d0a0a692b9a")} defaultValue="" className="w-full rounded-lg border border-white/20 bg-[#111113] p-3" onChange={e=>void teamRpc('switch_factory_organisation',{p_factory:e.target.value}).then(()=>window.location.reload()).catch(err=>setLoadError(err.message))}><option disabled value="">{cerigaTranslate("interface.text_318de98546161683")}</option>{access.organisations.map(o=><option value={o.id} key={o.id}>{o.name}</option>)}</select>:<Link to="/dashboard" className="inline-block text-red-300 underline">{cerigaTranslate("interface.text_9929acfac92cd624")}</Link>}{loadError&&<p role="alert" className="text-red-200">{cerigaTranslateLabel(loadError)}</p>}</main>;
  if(loadError)return <div className="mx-auto mt-16 max-w-lg rounded-xl border border-red-400/25 p-6 text-white"><h1 className="font-semibold">{cerigaTranslate("interface.text_212ce94fc73d52a1")}</h1><p role="alert" className="mt-3 text-sm text-red-200">{cerigaTranslateLabel(loadError)}</p><button type="button" onClick={()=>window.location.reload()} className="mt-4 rounded-lg border border-white/20 px-4 py-2">{cerigaTranslate("interface.text_e15b56dccffcf1e4")}</button></div>;

  const onOnboarding = location.pathname.startsWith('/manufacturer/onboarding');

  const isLocallyOnboarded =
    Boolean(
      user?.id &&
        typeof window !== 'undefined' &&
        localStorage.getItem(`ceriga_manufacturer_onboarded_${user.id}`) === 'true',
    ) ||
    Boolean(
      user?.email &&
        typeof window !== 'undefined' &&
        localStorage.getItem(`ceriga_manufacturer_onboarded_${user.email.toLowerCase()}`) ===
          'true',
    ) ||
          (!user && demoWorkspace.onboardingComplete);

  // In demo mode, use the locally persisted workspace. With Supabase, wait for
  // the profile lookup instead of redirecting while its status is still unknown.
  const onboardingComplete = isSupabaseConfigured
    ? dbOnboarded === true
          : (user ? isLocallyOnboarded : demoWorkspace.onboardingComplete);
  const factoryName = dbFactoryName ?? demoWorkspace.factoryName;

  const onboardingStatusResolved = !isSupabaseConfigured || dbOnboarded !== null;
  if (
    isSupabaseConfigured &&
    authReady &&
    !user
  ) {
    return <Navigate to="/manufacturer/login" replace />;
  }

  if (
    isSupabaseConfigured &&
    authReady &&
    user &&
    dbRoleResolved &&
    dbRole !== 'manufacturer' &&
    dbRole !== 'worker'
  ) {
    return <Navigate to="/manufacturer/login" replace />;
  }

  if (
    authReady &&
    onboardingStatusResolved &&
    !onboardingComplete &&
    !onOnboarding &&
    !onboardingJustCompleted
  ) {
    return <Navigate to="/manufacturer/onboarding" replace />;
  }

  const handleLogout = () => {
    forgetAnswers();
    void logout().finally(() => navigate('/manufacturer/login', { replace: true }));
  };

  if (onOnboarding) {
    return (
      <ManufacturerOnboardingShell>
        <div className="manufacturer-onboarding-access">{isSupabaseConfigured&&accessError?<p role="alert" className="text-red-200">{cerigaTranslateLabel(accessError)}</p>:isSupabaseConfigured&&!accessReady?<ManufacturerLoading/>:isSupabaseConfigured&&((!access?.factoryId&&!onOnboarding)||(access?.factoryId&&!factoryPageAllowed(location.pathname,access.permissions)))?<p role="alert" className="text-white/60">{cerigaTranslate("interface.text_44594404ba637c58")}</p>:<div key={access?.factoryId}>{access?.organisations&&access.organisations.length>1&&<label className="mb-6 block text-xs text-white/60">{cerigaTranslate("interface.text_c46143a78610bd2d")}<select aria-label={cerigaTranslate("interface.text_3e32174f9966df52")} className="ml-3 rounded-lg border border-white/20 bg-[#111113] p-2" value={access.factoryId||''} onChange={e=>void teamRpc('switch_factory_organisation',{p_factory:e.target.value}).then(()=>window.location.reload()).catch(err=>setLoadError(err.message))}>{access.organisations.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>}{children}</div>}</div>
      </ManufacturerOnboardingShell>
    );
  }

  const content = settingsPage ? <ManufacturerSettingsShell key={JSON.stringify([access?.factoryId,location.pathname])}>{isSupabaseConfigured && !accessReady ? <ManufacturerLoading/> : isSupabaseConfigured && accessError ? <p role="alert">{cerigaTranslateLabel(accessError)}</p> : isSupabaseConfigured && !factoryPageAllowed(location.pathname, access?.permissions || []) ? <p role="alert">{cerigaTranslate("interface.text_44594404ba637c58")}</p> : children}</ManufacturerSettingsShell> : children;

  return <FactoryShell factoryName={factoryName} unread={notifUnread} onLogout={handleLogout} allowed={path => !isSupabaseConfigured || factoryPageAllowed(path, access?.permissions || [])}>
    <div className="fx-page" key={JSON.stringify([access?.factoryId, location.pathname])}>{content}</div>
  </FactoryShell>;
}
