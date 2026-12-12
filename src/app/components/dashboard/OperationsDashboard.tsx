import { translateInterface as cerigaTranslate, useCerigaTranslation } from '../../i18n/i18n';
import {SuperAdminDashboardView} from './SuperAdminDashboardView';
import {ManufacturerDashboard} from '../../pages/manufacturer/ManufacturerDashboard';
import {useEffect,useState} from 'react';
import {useAuth} from '../../contexts/AuthContext';
import {getSupabase,isSupabaseConfigured} from '../../lib/supabaseClient';
import {useCurrency} from '../../lib/accountCurrency';
import {type DashboardData} from '../../lib/dashboard';

export function OperationsDashboard({admin=false}:{admin?:boolean}){
 return admin ? <AdminOperationsDashboard/> : <ManufacturerDashboard/>;
}

/** Reporting window for the dashboard's activity and performance summary. Detailed periods live in Statistics. */
const ADMIN_DASHBOARD_DAYS=30;
const REFRESH_MS=30000;
const REFRESH_EVENTS=['focus','ceriga-orders-updated','ceriga-qc-updated','ceriga-manufacturer-data-updated'];

function AdminOperationsDashboard(){
 useCerigaTranslation();
 const{user,authReady}=useAuth();useCurrency();
 // Hook order is relied on by scripts/test-dashboard-ui.mjs (loaded data is the 7th state).
 const[days]=useState(ADMIN_DASHBOARD_DAYS),[search,setSearch]=useState(''),[query,setQuery]=useState(''),[stage,setStage]=useState('all'),[sort,setSort]=useState<'asc'|'desc'>('desc'),[tick,setTick]=useState(0);
 const[loaded,setLoaded]=useState<{key:string;data:DashboardData}|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const accountKey=`${user?.id||''}:true:`;const data=loaded?.key===accountKey?loaded.data:null;
 useEffect(()=>{const timer=setTimeout(()=>setQuery(search.trim()),300);return()=>clearTimeout(timer);},[search]);
 useEffect(()=>{
  let active=true,inFlight=false,pending=false;const abort=new AbortController();let scheduled:ReturnType<typeof setTimeout>|undefined;setError('');
  if(!authReady)return;
  if(!isSupabaseConfigured||!user?.id){setLoading(false);setError(isSupabaseConfigured?cerigaTranslate("interface.text_ec05bfa3d4af3bef"):cerigaTranslate("interface.text_256e8205f59f3ad3"));return;}
  const load=async()=>{
   if(inFlight){pending=true;return;}
   inFlight=true;setLoading(true);
   try{
    const{data:next,error}=await getSupabase().rpc('portal_dashboard',{p_admin:true,p_days:days,p_search:query,p_stage:stage,p_sort:sort}).abortSignal(abort.signal);
    if(!active)return;
    if(error)throw new Error(error.message);
    if(!next||next.audience!=='admin')throw new Error("The dashboard did not return the expected account data");
    setLoaded({key:accountKey,data:next as DashboardData});setError('');
   }catch(cause){if(active)setError(cause instanceof Error?cause.message:cerigaTranslate("interface.text_87bd3194fb641af3"));}
   finally{inFlight=false;if(active){setLoading(false);if(pending){pending=false;scheduled=setTimeout(()=>void load(),250);}}}
  };
  void load();
  const update=()=>{if(document.visibilityState==='visible')void load();};
  REFRESH_EVENTS.forEach(event=>window.addEventListener(event,update));document.addEventListener('visibilitychange',update);
  const timer=setInterval(update,REFRESH_MS);
  return()=>{active=false;abort.abort();clearInterval(timer);clearTimeout(scheduled);REFRESH_EVENTS.forEach(event=>window.removeEventListener(event,update));document.removeEventListener('visibilitychange',update);};
 },[authReady,accountKey,days,query,stage,sort,tick]);
 return <SuperAdminDashboardView data={data} loading={loading} error={error} days={days} search={search} stage={stage} sort={sort} onSearch={setSearch} onStage={setStage} onSort={setSort} onRefresh={()=>setTick(n=>n+1)}/>;
}
