import {useEffect,useRef,useState} from 'react';
import {getSupabase} from '../../lib/supabaseClient';
type Budget={limitUsd:number|null;chargingEnabled:boolean;spentUsd:number;heldUsd:number;resetsAt:string;unpricedCalls:number;estimatedProviderUsd:number;uncertainUsd:number;rejectedAttempts:number;reconciliationCount:number};
const money=(n:number)=>new Intl.NumberFormat('en',{style:'currency',currency:'USD',maximumFractionDigits:2}).format(n);
export function AiBudgetPanel(){
 const [budget,setBudget]=useState<Budget|null>(null),[draft,setDraft]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[saved,setSaved]=useState(false);const lock=useRef(false),active=useRef(true);
 const load=async()=>{setError('');const {data,error}=await getSupabase().rpc('admin_ai_provider_budget');if(!active.current)return;if(error){setError(error.message);return;}setBudget(data as Budget);setDraft(data.limitUsd===null?'':String(data.limitUsd));};
 useEffect(()=>{active.current=true;void load().catch(e=>{if(active.current)setError(e.message)});return()=>{active.current=false;};},[]);
 async function save(){if(lock.current||!budget)return;const value=Number(draft);if(!draft.trim()||!Number.isSafeInteger(value)||value<0||value>100000){setError('Choose a whole-dollar budget from 0 to 100000.');return;}lock.current=true;setBusy(true);setError('');setSaved(false);
  try{const {data,error}=await getSupabase().rpc('admin_set_ai_provider_budget',{p_limit:value,p_expected:budget.limitUsd});if(error)throw error;if(active.current){setBudget(data as Budget);setSaved(true);}}
  catch(e){if(active.current)setError(e instanceof Error?e.message:(e as {message?:string})?.message||'The budget could not be saved.');}finally{lock.current=false;if(active.current)setBusy(false);}
 }
 return <section className="se-card"><div className="se-card-head"><h2>AI provider budget</h2><p className="se-help">A monthly USD safety budget for Ceriga’s instrumented AI endpoints. This is separate from customer credit prices and the OpenAI account’s own limit.</p></div>
 {error&&<p role="alert" className="se-problem">{error}<button className="sa-btn sa-btn-secondary" onClick={()=>void load()}>Refresh</button></p>}
 {!budget&&!error?<p role="status">Loading AI budget…</p>:budget&&<><dl className="se-grid"><div><dt>Safety budget used</dt><dd>{money(Number(budget.spentUsd))}</dd></div><div><dt>Provider cost estimate</dt><dd>{money(Number(budget.estimatedProviderUsd))}</dd></div><div><dt>Uncertain cost allowance</dt><dd>{money(Number(budget.uncertainUsd))}</dd></div><div><dt>Rejected attempts (no inference)</dt><dd>{budget.rejectedAttempts}</dd></div><div><dt>Reserved for running work</dt><dd>{money(Number(budget.heldUsd))}</dd></div><div><dt>Unpriced provider attempts</dt><dd>{budget.unpricedCalls}</dd></div></dl>
 <form className="se-form" onSubmit={e=>{e.preventDefault();void save();}}><label className="se-field"><span>Monthly budget (USD)</span><input className="sa-input" type="number" min="0" max="100000" step="1" value={draft} onChange={e=>setDraft(e.target.value)}/></label><button className="sa-btn sa-btn-primary" disabled={busy}>{busy?'Saving…':'Save AI budget'}</button>{saved&&<p role="status">Budget saved.</p>}</form>
 <p className="se-help">Set 0 to pause new AI work. Resets on {new Date(budget.resetsAt).toLocaleDateString(undefined,{timeZone:'UTC'})} UTC. These are estimates, not provider invoices. Rejected requests do not consume the allowance. Budget accounting adds 25% headroom to priced estimates; unpriced work keeps its reserved ceiling. Customer credit charging is {budget.chargingEnabled?'enabled':'off'}.</p></>}
 </section>;
}
