import{setActiveFactoryCacheId}from '../lib/factoryWorkspaceIdentity';
import {createContext,useContext,useEffect,useState,useRef,type ReactNode}from 'react';
import {getSupabase,isSupabaseConfigured}from '../lib/supabaseClient';
import {useAuth}from './AuthContext';
export type FactoryAccess={factoryId:string|null;role:string;hadMembership?:boolean;passwordSetupRequired?:boolean;permissions:string[];organisations:{id:string;name:string}[]};
const Context=createContext<{access:FactoryAccess|null;ready:boolean;error:string;refresh:()=>Promise<void>}>({access:null,ready:false,error:'',refresh:async()=>{}});
export function FactoryAccessProvider({children}:{children:ReactNode}){const{user}=useAuth();const[access,setAccess]=useState<FactoryAccess|null>(null),[ready,setReady]=useState(false),[error,setError]=useState('');
 const revision=useRef(0);const identity=useRef(user?.id);identity.current=user?.id;
 const refresh=async()=>{const requested=identity.current,generation=revision.current;if(!isSupabaseConfigured){setReady(true);return;}try{const{data,error}=await getSupabase().rpc('factory_team_context');if(error)throw error;if(requested!==identity.current||generation!==revision.current)return;setActiveFactoryCacheId(data?.factoryId||null);setAccess(data);setError('');}catch(e){if(requested!==identity.current||generation!==revision.current)return;setActiveFactoryCacheId(null);setAccess(null);setError((e as Error).message);}finally{if(requested===identity.current&&generation===revision.current)setReady(true);}};
 useEffect(()=>{let active=true;revision.current++;setActiveFactoryCacheId(null);setAccess(null);setReady(false);const load=()=>{if(active&&document.visibilityState==='visible')void refresh();};/* The first check also runs in a tab opened in the background, or that tab would sit on its loading screen. */void refresh();const timer=setInterval(load,30000);window.addEventListener('ceriga-team-updated',load);window.addEventListener('focus',load);document.addEventListener('visibilitychange',load);return()=>{active=false;revision.current++;setActiveFactoryCacheId(null);clearInterval(timer);window.removeEventListener('ceriga-team-updated',load);window.removeEventListener('focus',load);document.removeEventListener('visibilitychange',load);};},[user?.id]);
 return <Context.Provider value={{access,ready,error,refresh}}>{children}</Context.Provider>;}
export const useFactoryAccess=()=>useContext(Context);
export function factoryPagePermission(path:string){const section=path.split('/')[2]||'';return({fulfilment:'view_orders',quotations:'quote',production:'production',quality:'view_orders',shipping:'shipping',materials:'inventory',capacity:'calendar',schedule:'calendar',portfolio:'portfolio',verification:'verification',statistics:'analytics',team:'team',settings:'settings',messages:'messages',onboarding:'settings'}as Record<string,string>)[section]||'view_orders';}

export const factoryManagementPages = [
  { path: '/manufacturer/team', label: 'Team & roles', description: 'Manage access to your factory workspace.' },
] as const;

export function factoryPageAllowed(path: string, permissions: string[]) {
  const page = path.replace(/\/$/, '');
  if (page === '/manufacturer/settings/payouts') return permissions.includes('analytics') && permissions.includes('view_financial');
  if (['/manufacturer/settings/notifications','/manufacturer/settings/preferences','/manufacturer/settings/security'].includes(page)) return true;
  if (page === '/manufacturer/settings') return permissions.length > 0;
  if (page === '/manufacturer/settings/materials') return permissions.includes('inventory');
  if (page.startsWith('/manufacturer/settings/')) {
    return ['/manufacturer/settings/identity', '/manufacturer/settings/setup', '/manufacturer/settings/lines'].includes(page) && permissions.includes('settings');
  }
  if (['/manufacturer/portfolio','/manufacturer/verification','/manufacturer/materials','/manufacturer/capacity'].includes(page)) return false;
  return permissions.includes(factoryPagePermission(page));
}
