import {useEffect,useRef,useState} from 'react';
import {Link,useSearchParams} from 'react-router';
import {ArrowLeft,RefreshCw} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {loadAiBilling,saveAiSpendingLimits,type AiBillingOverview,type AiBillingStatus} from '../lib/aiCredits';
import {formatPrice,loadBillingPlan,openBilling,type BillingPlan} from '../lib/billing';
import '../../styles/ai-usage.css';

/** Customer credits and billing: balance, what each AI action costs, every AI request with its outcome, credits added and limits. */
const NAMES:Record<string,string>={real_view:'Real view',artwork_image:'AI artwork image',custom_part:'Custom AI part',assistant:'Ceriga AI request',photo_mockup:'Garment from a photo',photo_regions:'Find garment parts',support_chat:'Support chat',techpack_analysis:'Tech pack upload',techpack_review:'Tech pack review',techpack_submit:'Tech pack check'};
const UNIT:Record<string,string>={real_view:' a side',photo_mockup:' a view'};
const STATUS:Record<AiBillingStatus,string>={succeeded:'Completed',failed:'Didn’t finish · not charged',cancelled:'Stopped · not charged',expired:'Expired · not charged',refunded:'Refunded',accepted:'In progress',active:'In progress'};
const GRANTS:Record<string,string>={plan:'Monthly plan credits',topup:'Credit top-up',welcome:'Welcome credits',added:'Credits added'};
const date=(iso:string)=>new Date(iso).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'});
const dateTime=(iso:string)=>new Date(iso).toLocaleString(undefined,{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});
const time=(iso:string)=>new Date(iso).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
const n=(value:number)=>value.toLocaleString();

function Meter({label,used,limit,resets}:{label:string;used:number;limit:number|null;resets:string}){
 const share=limit===null?0:limit===0?1:Math.min(1,used/limit);
 return <div className="ai-usage-meter"><div><span>{label}</span><strong>{limit===null?`${n(used)} used`:limit===0?'Paused':`${n(used)} of ${n(limit)}`}</strong></div>
  {limit!==null&&<i aria-hidden="true"><b style={{width:`${share*100}%`}} data-full={share>=1}/></i>}
  <small>{limit===null?'No limit set':limit===0?'AI is paused. Clear or raise the limit to turn it back on.':`Resets ${resets}`}</small></div>;
}

const PARTS=[['plan','Plan & credits'],['costs','What AI costs'],['activity','Activity'],['limits','Limits']] as const,ROWS=8;

export function AiUsage(){
 const {user,authReady}=useAuth();
 const [loaded,setLoaded]=useState<{owner:string;value:AiBillingOverview}|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[saved,setSaved]=useState(false);
 const [daily,setDaily]=useState(''),[monthly,setMonthly]=useState(''),[tick,setTick]=useState(0),[tab,setTab]=useState<'requests'|'credits'>('requests'),[page,setPage]=useState(0);
 const lock=useRef(false),owner=useRef(user?.id);owner.current=user?.id;
 const billing=loaded&&user&&loaded.owner===user.id?loaded.value:null;
 useEffect(()=>{let active=true;setError('');if(!authReady||!user){setLoaded(null);return;}
  loadAiBilling().then(value=>{if(!active)return;setLoaded({owner:user.id,value});setDaily(value.limits.dailyActions===null?'':String(value.limits.dailyActions));setMonthly(value.limits.monthlyCredits===null?'':String(value.limits.monthlyCredits));})
   .catch(e=>{if(active)setError(e instanceof Error?e.message:'Your credit details could not be loaded.');});
  return()=>{active=false;};
 },[user?.id,authReady,tick]);
 async function save(){if(lock.current||!user)return;lock.current=true;const id=user.id;setBusy(true);setError('');setSaved(false);
  try{const parse=(s:string)=>s.trim()===''?null:Number(s);await saveAiSpendingLimits(parse(daily),parse(monthly));const value=await loadAiBilling();if(owner.current===id){setLoaded({owner:id,value});setSaved(true);}}
  catch(e){if(owner.current===id)setError(e instanceof Error?e.message:'Limits could not be saved.');}finally{lock.current=false;if(owner.current===id)setBusy(false);}
 }
 const preview=billing?.mode==='preview';
 const [plan,setPlan]=useState<{owner:string;value:BillingPlan}|null>(null),[paying,setPaying]=useState(''),[payError,setPayError]=useState('');
 const [params,setParams]=useSearchParams(),asked=params.get('part');const part=PARTS.find(([key])=>key===asked)?.[0]??'plan';const checkout=params.get('checkout');
 // A plan or top-up added in the last 15 minutes: the payment has come through.
 const arrived=Boolean(billing?.grants.some(g=>(g.kind==='topup'||g.kind==='plan')&&Date.now()-Date.parse(g.createdAt)<15*60e3));
 useEffect(()=>{let active=true;if(!authReady||!user){setPlan(null);return;}
  loadBillingPlan().then(value=>{if(active)setPlan({owner:user.id,value});}).catch(()=>{if(active)setPlan(null);});
  // Credits arrive by webhook a moment after Stripe returns: look again shortly.
  const again=checkout==='success'&&!arrived&&tick<6?setTimeout(()=>setTick(v=>v+1),4000):undefined;
  return()=>{active=false;if(again)clearTimeout(again);};
 },[user?.id,authReady,tick]);
 const plans=plan&&user&&plan.owner===user.id?plan.value:null;
 async function pay(action:'checkout'|'portal',product?:string){if(paying)return;setPaying(product??action);setPayError('');
  try{await openBilling(action,product);}catch(e){setPayError(e instanceof Error?e.message:'Payments are unavailable right now.');setPaying('');}}
 const current=plans?.subscription,currentProduct=plans?.products.find(p=>p.code===current?.product);
 const rows=(tab==='requests'?billing?.requests.length:billing?.grants.length)??0;
 return <div className="cx-page"><main className="ai-usage"><Link className="ai-usage-back" to="/settings?tab=billing"><ArrowLeft size={14} aria-hidden="true"/>Settings</Link>
  <header><div><h1 className="cx-title">Credits &amp; usage</h1><p className="cx-sub">Your AI credits, what each AI action costs and everything you’ve used.</p></div>
   <button type="button" className="ai-usage-refresh" disabled={!user||busy} onClick={()=>setTick(v=>v+1)}><RefreshCw size={15}/>Refresh</button></header>
  {error&&<div role="alert" className="ai-usage-error">{error}<button type="button" onClick={()=>setTick(v=>v+1)}>Try again</button></div>}
  {!authReady?<p role="status">Loading your account…</p>:!user?<p><Link to="/login">Sign in</Link> to see your AI credits.</p>:!billing&&!error?<p role="status">Loading your credit details…</p>:billing&&<>
   {preview&&<section className="ai-usage-notice"><div><strong>AI is free while we test it</strong><p>Nothing is charged yet. The prices below are what AI will cost once credits start. Daily limits still apply.</p></div></section>}

   <section className="ai-usage-metrics" aria-label="Credit balance">
    <div><span>Available credits</span><strong>{n(billing.available)}</strong><small>{billing.reserved>0?`${n(billing.reserved)} held for running actions`:preview?'Not needed while AI is free':'Ready to use'}</small></div>
    <div><span>Used this month</span><strong>{n(billing.usedThisMonth)}</strong><small>{billing.refundedThisMonth>0?`${n(billing.refundedThisMonth)} refunded · `:''}Resets {date(billing.monthResetsAt)}</small></div>
    <div><span>Next to expire</span>{billing.nextExpiry?<><strong>{n(billing.nextExpiry.credits)}</strong><small>on {date(billing.nextExpiry.at)}</small></>:<><strong className="ai-usage-none">—</strong><small>Nothing expiring</small></>}</div>
   </section>

   {checkout&&<section className="ai-usage-notice" role="status"><div><strong>{checkout==='success'?'Payment received':'Payment cancelled'}</strong><p>{checkout!=='success'?'Nothing was charged.':arrived?'Your credits have been added.':'Your credits are being added and will show here in a moment.'}</p></div><button type="button" className="ai-usage-dismiss" onClick={()=>{params.delete('checkout');setParams(params,{replace:true});}}>Dismiss</button></section>}

   <div className="ai-usage-tabs ai-usage-parts" role="tablist" aria-label="Credits and usage">{PARTS.map(([key,label])=><button key={key} type="button" role="tab" aria-selected={part===key} onClick={()=>{const next=new URLSearchParams(params);if(key==='plan')next.delete('part');else next.set('part',key);setParams(next,{replace:true,preventScrollReset:true});}}>{label}</button>)}</div>

   {part==='plan'&&(plans?<section className="ai-usage-panel"><div className="ai-usage-section-head"><h2>Plan &amp; credits</h2>{plans.hasCustomer&&<button type="button" className="ai-usage-link" disabled={!!paying} onClick={()=>void pay('portal')}>{paying==='portal'?'Opening…':'Manage billing'}</button>}</div>
    <p>{current&&currentProduct?<>You’re on <strong>{currentProduct.name}</strong>: {n(currentProduct.credits)} credits a month.{current.status==='past_due'?' Your last payment didn’t go through; update your card in Manage billing.':current.periodEnd?current.cancelAtPeriodEnd?` Ends on ${date(current.periodEnd)}.`:` Renews on ${date(current.periodEnd)}.`:''}</>:'You’re on the free plan. Choose a plan for monthly credits, or buy credits when you need them.'}</p>
    {payError&&<div role="alert" className="ai-usage-error">{payError}</div>}
    <div className="ai-usage-plans">{plans.products.filter(p=>p.kind==='plan').map(p=>{const mine=current?.product===p.code;return <div key={p.code} data-current={mine}>
     <span>{p.name}</span><strong>{formatPrice(p.amountCents,p.currency)}<small> a month</small></strong>
     <small>{n(p.credits)} credits a month{p.carryMonths?` · unused credits carry over ${p.carryMonths===1?'one month':p.carryMonths+' months'}`:''}</small>
     <button type="button" disabled={mine||!!paying} onClick={()=>void pay(current?'portal':'checkout',current?undefined:p.code)}>{mine?'Current plan':paying===p.code?'Opening…':current?'Switch':'Choose'}</button></div>;})}</div>
    <h3>Buy credits</h3>
    <div className="ai-usage-topups">{plans.products.filter(p=>p.kind==='topup').map(p=><button type="button" key={p.code} disabled={!!paying} onClick={()=>void pay('checkout',p.code)}>
     <strong>{n(p.credits)} credits</strong><span>{paying===p.code?'Opening…':formatPrice(p.amountCents,p.currency)}</span></button>)}</div>
    <p className="ai-usage-fine">Prices include VAT. Bought credits last {plans.products.find(p=>p.kind==='topup')?.validMonths??12} months. Payment is handled securely by Stripe.</p>
   </section>:<p className="ai-usage-empty">Plans can’t be shown right now. Your credits still work.</p>)}

   {part==='costs'&&<section className="ai-usage-panel"><div className="ai-usage-section-head"><h2>What AI costs</h2><span>Only charged when it works</span></div>
    <p>Failed or stopped requests are free. Designing, saving and exporting never use credits.</p>
    <div className="ai-usage-prices">{billing.prices.map(price=><div key={price.kind}><span>{NAMES[price.kind]??price.kind}</span>
     <strong>{price.credits===0?'Free':price.credits===null?'—':`${price.credits} credits${UNIT[price.kind]??''}`}</strong>
     <small data-full={price.usedToday>=price.dailyLimit}>{price.usedToday} of {price.dailyLimit} today</small></div>)}</div>
   </section>}

   {part==='activity'&&<section className="ai-usage-panel"><div className="ai-usage-tabs" role="tablist" aria-label="Activity">
     <button type="button" role="tab" aria-selected={tab==='requests'} onClick={()=>{setTab('requests');setPage(0);}}>AI requests</button>
     <button type="button" role="tab" aria-selected={tab==='credits'} onClick={()=>{setTab('credits');setPage(0);}}>Credits added</button></div>
    {tab==='requests'?(billing.requests.length?<ol className="ai-usage-list">{billing.requests.slice(page*ROWS,(page+1)*ROWS).map(item=><li key={item.id}>
      <div><strong>{NAMES[item.kind]??item.kind}{item.views.length>1?' · front and back':item.kind==='real_view'||item.kind==='photo_mockup'?` · ${item.views[0]}`:''}</strong><time dateTime={item.createdAt}>{dateTime(item.createdAt)}</time></div>
      <span className="ai-usage-status" data-status={item.status}>{!item.enforced&&item.status==='succeeded'?'Completed · free':STATUS[item.status]??item.status}</span>
      <span className="ai-usage-amount" data-status={item.status}>{item.status==='refunded'?`+${n(item.credits)}`:item.charged&&item.credits>0?`−${n(item.credits)}`:'0'}</span></li>)}</ol>
     :<p className="ai-usage-empty">No AI requests yet. Each one shows here with what it cost.</p>)
    :(billing.grants.length?<ol className="ai-usage-list">{billing.grants.slice(page*ROWS,(page+1)*ROWS).map((grant,i)=><li key={grant.createdAt+':'+i}>
      <div><strong>{GRANTS[grant.kind]}</strong><time dateTime={grant.createdAt}>{date(grant.createdAt)}</time></div>
      <span className="ai-usage-status">{Date.parse(grant.expiresAt)>Date.now()?`Expires ${date(grant.expiresAt)}`:'Expired'}</span>
      <span className="ai-usage-amount" data-status="added">+{n(grant.credits)}</span></li>)}</ol>
     :<p className="ai-usage-empty">{preview?'No credits needed while AI is free.':'No credits added yet.'}</p>)}
    {rows>ROWS&&<nav className="ai-usage-pages" aria-label="Pages"><span>{page*ROWS+1}–{Math.min(rows,(page+1)*ROWS)} of {rows}</span><button type="button" disabled={page===0} onClick={()=>setPage(page-1)}>Previous</button><button type="button" disabled={(page+1)*ROWS>=rows} onClick={()=>setPage(page+1)}>Next</button></nav>}
   </section>}

   {part==='limits'&&<><section className="ai-usage-panel"><div className="ai-usage-section-head"><h2>Your limits</h2><span>Optional</span></div>
    <p>Cap how much AI you use. Set the daily limit to 0 to pause AI.</p>
    <div className="ai-usage-meters">
     <Meter label="AI actions today" used={billing.limits.todayActions} limit={billing.limits.dailyActions} resets={`at ${time(billing.dayResetsAt)}`}/>
     <Meter label="Credits this month" used={billing.limits.monthCredits} limit={billing.limits.monthlyCredits} resets={date(billing.monthResetsAt)}/>
    </div>
    <form onSubmit={e=>{e.preventDefault();void save();}}><label>Daily AI actions<input type="number" min="0" max="10000" step="1" placeholder="No limit" value={daily} onChange={e=>setDaily(e.target.value)}/></label><label>Monthly credits<input type="number" min="0" max="100000000" step="1" placeholder="No limit" value={monthly} onChange={e=>setMonthly(e.target.value)}/></label><button disabled={busy}>{busy?'Saving…':'Save limits'}</button>{saved&&<span role="status">Limits saved</span>}</form>
   </section>

   <section className="ai-usage-panel"><h2>If AI stops</h2>
    <dl className="ai-usage-help">
     <div><dt>Out of credits</dt><dd>AI pauses until you add credits. Everything else keeps working.</dd></div>
     <div><dt>Daily limit for an action</dt><dd>Each AI action has a daily limit, listed under What AI costs. It resets at {time(billing.dayResetsAt)}.</dd></div>
     <div><dt>Your own limits</dt><dd>Set by you above. Change them at any time.</dd></div>
     <div><dt>AI paused for a moment</dt><dd>Rarely, we pause AI to protect against unexpected costs. Nothing is charged; try again later.</dd></div>
    </dl>
   </section></>}
  </>}
 </main></div>;
}
