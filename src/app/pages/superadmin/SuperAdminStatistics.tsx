import {useEffect,useState} from 'react';
import {useSearchParams} from 'react-router';
import {type ConnectedReport,type RefinedReport,type SessionReport} from '../../components/dashboard/SuperAdminStatisticsView';
import {SuperAdminStatisticsV2,V2_TABS,type V2Tab} from '../../components/dashboard/SuperAdminStatisticsV2';
import {validSubscriptions,validV2,type SubscriptionStats,type V2Report} from '../../lib/statisticsV2';
import {SuperAdminStatisticsUsers} from '../../components/dashboard/SuperAdminStatisticsUsers';
import {useAuth} from '../../contexts/AuthContext';
import {getSupabase,isSupabaseConfigured} from '../../lib/supabaseClient';

export function validReport(data:unknown):data is ConnectedReport{
 if(!data||typeof data!=='object')return false;
 const row=data as Record<string,unknown>,operations=row.operations as Record<string,unknown>|null;
 const count=(value:unknown)=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0;
 return row.admin===true&&!!operations&&typeof operations==='object'
  &&['active','assignment','production','quoteReview','qcPending','qcChangesRequired','delayed','dispatch'].every(key=>count(operations[key]))
  &&['orders','production','completed','quotesSubmitted','quoteDeadlineSamples','quotesOnTime','awaitingAssignment','pendingQc','changesRequired','users','manufacturers','unreadNotifications','pendingRequests'].every(key=>count(row[key]))
  &&['verifiedRevenue','pipeline','monthlyOrders','trend'].every(key=>Array.isArray(row[key]))
  &&typeof row.generatedAt==='string'&&Number.isFinite(Date.parse(row.generatedAt));
}

export function validRefined(data:unknown):data is RefinedReport{
 if(!data||typeof data!=='object')return false;
 const row=data as Record<string,any>,b=row.builder,f=row.financial;
 const count=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
 return !!b&&!!f&&['users','designsSaved','ordersSubmitted','orderingUsers','returnedDesigns'].every(k=>count(b[k]))
  &&!!b.funnel&&['saved','progressed','completed','ordered'].every(k=>count(b.funnel[k]))
  &&Array.isArray(b.stops)&&Array.isArray(b.garments)&&(b.medianHoursToOrder===null||typeof b.medianHoursToOrder==='number')
  &&['payments','balances','payoutsReceived','payoutsPending'].every(k=>Array.isArray(f[k])&&f[k].every((m:any)=>['EUR','USD','GBP'].includes(m?.currency)&&Number.isSafeInteger(Number(m?.cents))));
}

export function validSessions(data:unknown):data is NonNullable<RefinedReport['sessions']>{
 if(!data||typeof data!=='object')return false;
 const row=data as Record<string,any>;const count=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;const maybe=(v:unknown)=>v===null||count(v);
 return ['sessions','users','totalActiveSeconds','returnedWithin7Days'].every(k=>count(row[k]))&&maybe(row.medianActiveSeconds)&&maybe(row.medianSecondsToFirstEdit)
  &&!!row.funnel&&['opened','edited','saved','exported','ordered'].every(k=>count(row.funnel[k]))
  &&!!row.outcomes&&['left','saved','exported','ordered'].every(k=>count(row.outcomes[k]))
  &&Array.isArray(row.ends)&&Array.isArray(row.features)&&!!row.uploads&&count(row.uploads.attempts)&&count(row.uploads.failed)
  &&(row.trackingSince===null||typeof row.trackingSince==='string');
}

/** Old links used the v1 tab names. */
const OLD_TABS:Record<string,V2Tab>={builder:'usage',operations:'orders'};
const asTab=(value:string|null):V2Tab=>{const v=value&&OLD_TABS[value]?OLD_TABS[value]:value;return V2_TABS.includes(v as V2Tab)?v as V2Tab:'overview';};

export function SuperAdminStatistics(){
 const {user,authReady}=useAuth();
 const [params,setParams]=useSearchParams();
 const tab=asTab(params.get('tab')),individual=tab==='users'&&params.get('view')==='individual';
 const [days,setDays]=useState(30),[revision,setRevision]=useState(0);
 const [loaded,setLoaded]=useState<{key:string;report:V2Report;sessions:SessionReport|null;subscriptions:SubscriptionStats|null}|null>(null);
 const [error,setError]=useState(''),[loading,setLoading]=useState(true);
 const key=JSON.stringify([user?.id,days]);
 const current=loaded?.key===key?loaded:null;
 useEffect(()=>{
  let active=true,inFlight=false;setError('');
  if(!authReady)return;
  if(!isSupabaseConfigured||!user?.id){setError('Sign in to load statistics.');setLoading(false);return;}
  const load=async()=>{
   if(inFlight)return;inFlight=true;setLoading(true);
   try{
    const db=getSupabase();
    const [report,sessions,subscriptions]=await Promise.all([db.rpc('admin_statistics_v2',{p_days:days}),db.rpc('admin_statistics_sessions',{p_days:days}),db.rpc('admin_subscription_statistics',{p_days:days})]);
    if(!active)return;
    if(report.error)throw new Error(report.error.message);
    if(sessions.error)throw new Error(sessions.error.message);
    if(!validV2(report.data)||!validSessions(sessions.data))throw new Error('Reporting data was not returned');
    // The subscriptions card says so itself when its figures are missing; the rest of the page still loads.
    setLoaded({key,report:report.data,sessions:sessions.data,subscriptions:!subscriptions.error&&validSubscriptions(subscriptions.data)?subscriptions.data:null});setError('');
   }catch(cause){if(active)setError(cause instanceof Error?cause.message:'Reporting data was not returned');}
   finally{inFlight=false;if(active)setLoading(false);}
  };
  void load();
  const update=()=>{if(document.visibilityState==='visible')void load();};
  const events=['focus','ceriga-orders-updated','ceriga-qc-updated','ceriga-internal-work-updated'];
  events.forEach(event=>window.addEventListener(event,update));
  const timer=setInterval(update,60000);
  return()=>{active=false;clearInterval(timer);events.forEach(event=>window.removeEventListener(event,update));};
 },[authReady,key,revision]);
 return <SuperAdminStatisticsV2 report={current?.report??null} sessions={current?.sessions??null} subscriptions={current?.subscriptions??null} days={days} loading={loading||(!current&&!error)} error={error}
  tab={tab} onTab={next=>setParams(next==='overview'?{}:{tab:next})} onDays={setDays} onRefresh={()=>setRevision(n=>n+1)}
  usersView={individual?<SuperAdminStatisticsUsers days={days} revision={revision}/>:undefined}/>;
}
