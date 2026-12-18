import {AI_REQUEST_LABELS} from '../lib/aiCustomerRequests';
import {useEffect,useRef,useState} from 'react';
import {Link} from 'react-router';
import {ArrowLeft,RefreshCw,ShieldCheck} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {loadAiCredits,saveAiSpendingLimits,type AiCreditBalance} from '../lib/aiCredits';
import '../../styles/ai-usage.css';
const names:Record<string,string>={...Object.fromEntries(Object.entries(AI_REQUEST_LABELS).map(([key,label])=>['request:'+key,label])),support_chat:'Support chat processing',custom_part:'Custom part processing stages',photo_to_mockup:'Photo mockup processing stages',assistant_step:'Assistant steps',artwork_image:'Artwork images',real_view:'Real view sides',techpack_analysis:'Tech pack analysis',techpack_review:'Answer reviews',techpack_submit:'Submission checks'};
const events:Record<string,string>={grant:'Credits added',reserve:'Credits reserved',settle:'AI action completed',release:'Reservation released',refund:'Credits refunded'};
export function AiUsage(){
 const {user,authReady}=useAuth();const [loaded,setLoaded]=useState<{owner:string;value:AiCreditBalance}|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[saved,setSaved]=useState(false),[daily,setDaily]=useState(''),[monthly,setMonthly]=useState(''),[tick,setTick]=useState(0);const lock=useRef(false),owner=useRef(user?.id);owner.current=user?.id;
 const balance=loaded?.owner===user?.id?loaded.value:null;
 useEffect(()=>{let active=true;setLoaded(null);setError('');if(!authReady||!user)return;
  loadAiCredits().then(value=>{if(active){setLoaded({owner:user.id,value});setDaily(value.dailyActionLimit===null?'':String(value.dailyActionLimit));setMonthly(value.monthlyCreditLimit===null?'':String(value.monthlyCreditLimit));}}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};
 },[user?.id,authReady,tick]);
 async function save(){if(lock.current||!user)return;lock.current=true;const id=user.id;setBusy(true);setError('');setSaved(false);
  try{const parse=(s:string)=>s.trim()===''?null:Number(s);const value=await saveAiSpendingLimits(parse(daily),parse(monthly));if(owner.current===id){setLoaded({owner:id,value});setSaved(true);}}
  catch(e){if(owner.current===id)setError(e instanceof Error?e.message:'Limits could not be saved.');}finally{lock.current=false;if(owner.current===id)setBusy(false);}
 }
 return <main className="ai-usage"><Link className="ai-usage-back" to="/settings"><ArrowLeft size={15}/>Settings</Link>
  <header><div><p className="ai-usage-eyebrow">YOUR ACCOUNT</p><h1>AI usage &amp; credits</h1><p>Keep track of your balance and choose limits that work for you.</p></div><button type="button" className="ai-usage-refresh" disabled={!user||busy} onClick={()=>setTick(n=>n+1)}><RefreshCw size={15}/>Refresh</button></header>
  {error&&<div role="alert" className="ai-usage-error">{error}<button onClick={()=>setTick(n=>n+1)}>Try again</button></div>}
  {!authReady?<p role="status">Loading your account…</p>:!user?<p><Link to="/login">Sign in</Link> to see your AI credits.</p>:!balance&&!error?<p role="status">Loading your credit details…</p>:balance&&<>
   {balance.mode==='preview'&&<section className="ai-usage-notice"><ShieldCheck size={20}/><div><strong>Credit charging is not switched on</strong><p>Prices are still being finalised. Your AI actions do not deduct credits yet. Daily action limits still apply.</p></div></section>}
   <section className="ai-usage-metrics" aria-label="Credit balance">{[['Available credits',balance.available],['Reserved for running actions',balance.reserved],['Used this month',balance.usedThisMonth]].map(([label,value])=><div key={label}><span>{label}</span><strong>{Number(value).toLocaleString()}</strong></div>)}</section>
   <section className="ai-usage-panel"><div className="ai-usage-section-head"><h2>Your spending limits</h2><span>{balance.todayActions} actions today</span></div><p>Leave a field blank for no extra personal limit. Set the daily limit to 0 to pause new AI actions. Credits are counted only once charging is enabled.</p>
    <form onSubmit={e=>{e.preventDefault();void save();}}><label>Daily AI actions<input type="number" min="0" max="10000" step="1" placeholder="No extra limit" value={daily} onChange={e=>setDaily(e.target.value)}/></label><label>Monthly credits<input type="number" min="0" max="100000000" step="1" placeholder="No extra limit" value={monthly} onChange={e=>setMonthly(e.target.value)}/></label><button disabled={busy}>{busy?'Saving…':'Save limits'}</button>{saved&&<span role="status">Limits saved</span>}</form>
   </section>
   <section className="ai-usage-panel"><h2>Daily action limits</h2><p>These server limits apply in addition to your personal limit. One request counts once, including its internal AI steps. Days reset at midnight UTC. Failed attempts also count toward these safety limits.</p><div className="ai-usage-actions">{balance.actions.filter(a=>!balance.actions.some(item=>item.action.startsWith('request:'))||a.action.startsWith('request:')).map(a=><div key={a.action}><span>{names[a.action]??a.action}</span><strong>{a.dailyLimit} a day</strong></div>)}</div></section>
   <section className="ai-usage-panel"><h2>Credit activity</h2><p>Failed actions release their reserved credits. Refunds keep the original credit expiry date.</p>{balance.history.length?<ol>{balance.history.map((event,i)=><li key={event.created_at+':'+i}><div><strong>{events[event.kind]??event.kind}</strong><time dateTime={event.created_at}>{new Date(event.created_at).toLocaleString()}</time></div><span>{event.credits>0?'+':''}{event.credits} credits</span></li>)}</ol>:<p className="ai-usage-empty">No credit activity yet. Nothing has been charged.</p>}</section>
  </>}
 </main>;
}
