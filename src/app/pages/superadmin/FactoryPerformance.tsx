import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { activeLocale, translateInterfaceLabel, translateInterface as t } from '../../i18n/i18n';
import { getSupabase, isSupabaseConfigured } from '../../lib/supabaseClient';
import type { ManufacturerListItem as Factory } from '../../lib/superadminDb';
import { factors, rate, weightedScore, type Performance, type Rating, type Report } from '../../lib/factoryRating';
import './factory-performance.css';

export const f = (key:string)=>t('factoryNetwork.'+key);
export const number = (v:number|null|undefined, suffix='')=>v==null?'—':v.toLocaleString(activeLocale(),{maximumFractionDigits:1})+suffix;
const date = (v:string|null)=>v?new Date(v.length===10?v+'T12:00:00':v).toLocaleDateString(activeLocale(),{year:'numeric',month:'short',day:'numeric'}):'—';
const money = (cents:number,currency:string)=>(cents/100).toLocaleString(activeLocale(),{style:'currency',currency});
export function usePerformance(id?:string) {
  const [revision,update]=useState(0);
  const [state,set]=useState<{id?:string; data?:Report; error?:string}>({});
  useEffect(()=>{
    let stale=false;
    set({id});
    async function fetchReport(){
      if(!isSupabaseConfigured) throw Error(f('offline'));
      const {data,error}=await getSupabase().rpc('admin_factory_performance',{p_factory:id??null});
      if(error) throw Error(error.message);
      if(!data?.factories || !data.weights || !factors.every(k=>Number.isInteger(data.weights[k]))) throw Error(f('offline'));
      if(!stale) set({id,data});
    }
    void fetchReport().catch(e=>{if(!stale)set({id,error:e.message||f('offline')});});
    return ()=>{stale=true;};
  },[id,revision]);
  const reload=()=>update(v=>v+1);
  const data=state.id===id?state.data:undefined;
  const notice=state.id===id && state.error?<div role="alert" className="sa-alert">{state.error}<button className="sa-link-button" onClick={reload}>{t('common.retry')}</button></div>:null;
  return {data,reload,notice};
}

export function Card({title,action,children}:{title:string;action?:ReactNode;children:ReactNode}) {
  return <section className="sa-panel fn-card"><header><h2>{title}</h2>{action}</header>{children}</section>;
}
export function Metrics({items}:{items:[string,ReactNode,ReactNode?][]}) {
  return <div className="fn-metrics">{items.map(([name,value,detail])=><div className="sa-panel" key={name}><span>{name}</span><strong>{value}</strong>{detail!=null&&<small>{detail}</small>}</div>)}</div>;
}
export function Meter({value}:{value:number|null}) {
  return <span aria-hidden className="fn-meter"><i style={{width:Math.min(100,Math.max(0,value??0))+'%'}}/></span>;
}
export function Score({rating:r}:{rating?:Rating}) {
  return !r?<>—</>:r.score==null?<span className="fn-muted">{r.finished<3?f('new'):'—'}</span>:<b className="fn-tag" data-tone={tone(r.score)}>{r.score}</b>;
}
const hint=(k:string)=>f(k+'Hint');
const tone=(v:number|null)=>v==null?'neutral':v>=85?'green':v>=75?'blue':v>=65?'amber':'red';
export function Setup({factory,info}:{factory:Factory;info?:Performance}) {
  const key=factory.status==='paused'?'paused':info?.verification==='verified'?'verified':info?.verification==='pending_review'?'pending':factory.onboardingComplete?'ready':'setup';
  return <span className="fn-tag" data-tone={key==='verified'?'green':key==='pending'?'amber':key==='ready'?'neutral':'red'}>● {f(key)}</span>;
}
export function Stars({rating:r}:{rating?:Rating}) {
  return <small>{r?.stars!=null?'★ '+number(r.stars)+' · '+number(r.reviews.length)+' '+f('reviews'):f('noReviews')}</small>;
}
export function Settings({data,items,close,saved}:{data:Report;items:Factory[];close:()=>void;saved:()=>void}){
  const [weights,set]=useState(data.weights);
  const [busy,lock]=useState(false),[error,fail]=useState('');
  const total=factors.reduce((s,k)=>s+weights[k],0);
  const changes=items.flatMap(p=>{
    const info=data.factories[p.userId];
    if(!info||info.finished<3)return [];
    const old=rate(info,p.garmentTypes.length,data.weights,Date.parse(data.now));
    const next=weightedScore(old.scores,weights).score;
    return old.score===next?[]:[<div className="fn-line" key={p.userId}>{p.name}<b>{number(old.score)} → {number(next)}</b></div>];
  });
  async function save(){
    if(total!==100||busy)return;
    lock(true);fail('');
    try {
      const {error}=await getSupabase().rpc('save_factory_weights',{p_weights:weights,p_previous:data.weights});
      if(error)throw Error(error.message);
      saved();
    }catch(e){fail((e as Error).message);lock(false);}
  }
  return <div className="sa-page fn-page">
    <p className="sa-crumb">{t('adminShell.operations')} / <button disabled={busy} onClick={close}>{t('nav.manufacturers')}</button> / {f('settings')}</p>
    <header className="sa-page-head"><h1>{f('settings')}</h1><div className="sa-page-actions"><button disabled={busy} className="sa-btn sa-btn-outline" onClick={close}>{t('common.cancel')}</button><button disabled={busy||total!==100} className="sa-btn sa-btn-primary" onClick={save}>{busy?t('common.saving'):t('adminFactories.save')}</button></div></header>
    {error&&<p role="alert" className="sa-alert">{error}</p>}
    <div className="fn-split">
      <Card title={f('weights')} action={<b className="fn-tag" data-tone={total===100?'green':'red'} aria-live="polite">{total}%</b>}>
        <small>{f('sum')}</small>
        {factors.map(k=><div className="fn-weight" key={k}>
          <label htmlFor={'weight-'+k}>{f(k)}</label>
          <input type="range" min="0" max="100" disabled={busy} aria-label={f(k)} value={weights[k]} onChange={e=>set({...weights,[k]:+e.target.value})}/>
          <input id={'weight-'+k} type="number" min="0" max="100" disabled={busy} className="sa-input" value={weights[k]} onFocus={e=>e.target.select()} onChange={e=>set({...weights,[k]:Math.max(0,Math.min(100,Math.round(+e.target.value)))})}/><span>%</span>
        </div>)}
      </Card>
      <aside className="fn-stack">
        <Card title={f('rules')}>{['min','range','boost','threshold'].map(k=><div className="fn-line" key={k}>{f(k)}</div>)}<small>{f('missing')}</small></Card>
        <Card title={f('visibility')}>{f('private')}</Card>
        <Card title={f('preview')}>{total!==100?f('sum'):changes.length?changes:f('unchanged')}</Card>
      </aside>
    </div>
  </div>;
}

function EvidenceForm({info,id,reload}:{info:Performance;id:string;reload:()=>void}){
  const [selected,choose]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const existing=info.reviews.find(r=>r.id===selected);
  if(!info.jobs.length)return null;
  return <details className="fn-evidence"><summary>{f('record')}</summary>
    <form key={selected} onSubmit={async e=>{
      e.preventDefault();
      if(busy)return;
      const fields=new FormData(e.currentTarget);
      const stars=Number(fields.get('stars'))||null, feedback=String(fields.get('feedback')).trim();
      const promised_on=fields.get('promised')||null, delivered_on=fields.get('delivered')||null;
      if((!stars&&(!delivered_on||feedback))||!!promised_on!==!!delivered_on){setError(f('check'));return;}
      setBusy(true);setError('');
      try{
        const db=getSupabase().from('factory_rating_evidence');
        const record={order_id:selected,manufacturer_id:id,stars,feedback,promised_on,delivered_on};
        const result=await (existing?db.update(record).eq('order_id',selected).eq('recorded_at',existing.date):db.insert(record)).select('order_id').single();
        if(result.error)throw Error(result.error.message);
        reload();
      } catch(err){setError((err as Error).message);setBusy(false);}
    }}>
      <small>{f('evidenceHelp')}</small>
      <select className="sa-input" required disabled={busy} value={selected} aria-label={f('order')} onChange={e=>{choose(e.target.value);setError('');}}>
        <option value="">{f('order')}</option>{info.jobs.map(j=><option key={j.id} value={j.id}>{translateInterfaceLabel(j.name)} · #{j.id.slice(0,8)}</option>)}
      </select>
      {selected&&<><select className="sa-input" disabled={busy} name="stars" aria-label={f('reviews')} defaultValue={existing?.stars??''}>
        <option value="">{f('noReviews')}</option>{[5,4,3,2,1].map(n=><option key={n} value={n}>{'★'.repeat(n)}</option>)}
      </select>
      <textarea className="sa-input" disabled={busy} aria-label={f('feedback')} name="feedback" placeholder={f('feedback')} maxLength={1500} defaultValue={existing?.feedback??''}/>
      <div className="fn-line">{(['promised','delivered'] as const).map(key=><label key={key}>{f(key)}<input disabled={busy} className="sa-input" type="date" name={key} defaultValue={existing?.[key]??''}/></label>)}</div>
      {error&&<p role="alert">{error}</p>}<button disabled={busy} className="sa-btn sa-btn-primary">{t('adminFactories.save')}</button></>}
    </form></details>;
}

export function FactoryPanels({factory,info,data,rating:r,tab,open,reload}:{factory:Factory;info:Performance;data:Report;rating:Rating;tab:string;open:(key:string)=>void;reload:()=>void}){
  const [filter,setFilter]=useState(0);
  const detailed=tab==='rating';
  const breakdown=<Card title={detailed?f('built'):f('rating')} action={detailed?<Link to="/superadmin/manufacturers?ratings=edit">{f('edit')} →</Link>:<button onClick={()=>open('rating')}>{f('breakdown')} →</button>}>
    {factors.map(k=><div key={k} className="fn-factor" data-tone={tone(r.scores[k])}>
      <span>{f(k)} <small>{data.weights[k]}%</small></span><Meter value={r.scores[k]}/><b>{number(r.scores[k])}</b>
      <small>{hint(k)}{r.counts[k]!=null?' · '+number(r.counts[k]):''}</small>
    </div>)}
    <div className="fn-line"><span>{f('rating')} · {number(r.coverage,'%')} {f('coverage')}</span><Score rating={r}/></div>
    <small>{r.finished<3?f('min')+' · '+r.finished+'/3. ':''}{f('missing')}</small>
  </Card>;
  const reviews=<Card title={detailed?f('reviews'):f('latest')} action={!detailed&&<button onClick={()=>open('rating')}>{f('all')} →</button>}>
    <Stars rating={r}/>
    {detailed && !!r.reviews.length&&<div className="fn-stars">{[5,4,3,2,1].map(n=>{
      const count=r.reviews.filter(i=>i.stars===n).length;
      return <button key={n} className="fn-line" aria-pressed={filter===n} onClick={()=>setFilter(filter===n?0:n)}>{n} ★ <Meter value={100*count/r.reviews.length}/>{count}</button>;
    })}</div>}
    {r.reviews.filter(i=>!detailed||!filter||i.stars===filter).slice(0,detailed?undefined:2).map(i=><div key={i.id} className="fn-feedback"><small>{'★'.repeat(i.stars!)} · {date(i.date)} · <Link to={'/superadmin/orders/'+i.id}>#{i.id.slice(0,8)}</Link></small>{i.feedback}</div>)}
    {detailed&&<EvidenceForm info={info} id={factory.userId} reload={reload}/>}
  </Card>;
  const prices=<Card title={f('compare')}><small>{f('comparable')}</small>
    {r.prices.length?<div className="fn-scroll"><table><thead><tr>{['garment','units','price','peer'].map(k=><th key={k}>{f(k)}</th>)}</tr></thead><tbody>
      {r.prices.map((p,i)=><tr key={i}><td>{p.garment}<small>{date(p.date)}</small></td><td>{p.units||'—'}</td><td>{money(p.cents,p.currency)}</td><td>{p.peer?money(p.peer,p.currency):'—'}</td></tr>)}
    </tbody></table></div>:<p>{f('empty')}</p>}</Card>;
  const owed:Record<string,number>={};
  info.payments.filter(p=>p.status==='pending').forEach(p=>{owed[p.currency]=(owed[p.currency]??0)+p.cents;});
  const amount=Object.entries(owed).map(([k,v])=>money(v,k)).join(' · ')||'—';
  if(tab==='commercial')return prices;
  const production=<Card title={f('production')}>
    <Meter value={r.inHouse}/><div className="fn-line"><span>{f('inside')} {number(r.inHouse,'%')}</span><span>{f('outside')} {number(r.inHouse==null?null:100-r.inHouse,'%')}</span></div>
  </Card>;
  if(tab==='overview')return <>
    <Metrics items={[[f('activeOrders'),number(info.active)],[f('lifetime'),number(factory.assignedOrders)],[f('free'),number(info.free)],[f('median'),number(r.median,'h')],[f('repeat'),info.finished?number(info.repeat*100/info.finished,'%'):'—'],[f('owed'),amount]]}/>
    <div className="fn-split">
      <div className="fn-stack">{breakdown}<Card title={f('make')} action={<button onClick={()=>open('capabilities')}>{f('capabilities')} →</button>}><div className="fn-chips">{factory.garmentTypes.map(g=><span className="fn-tag" key={g}>{g}</span>)}{!factory.garmentTypes.length&&t('adminFactories.noGarments')}</div></Card></div>
      <div className="fn-stack"><Card title={f('watch')}>
        {factors.filter(k=>r.scores[k]!=null).sort((a,b)=>r.scores[b]!-r.scores[a]!).map(k=><div key={k} className="fn-line" data-tone={tone(r.scores[k])}><span className="fn-dot">{f(k)}</span><b>{r.scores[k]}</b></div>)}
        {!r.coverage&&<small>{f('empty')}</small>}
      </Card>{production}{reviews}</div>
    </div>
  </>;
  const end=new Date(data.now);
  const series=Array.from({length:12},(_,i)=>{
    const at=i===11?end:new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()-10+i,1)-1);
    const score=rate(info,factory.garmentTypes.length,data.weights,+at,true).score;
    return {month:at.toLocaleDateString(activeLocale(),{month:'short',timeZone:'UTC'}),score};
  });
  return <div className="fn-split">
    <div className="fn-stack">
      <Card title={f('trend')}><small>{f('dated')}</small>
        {series.some(s=>s.score!=null)?<div className="fn-chart">{series.map(({month,score})=><div key={month}><b>{number(score)}</b><i style={{height:(score??0)+'%'}}/><small>{month}</small></div>)}</div>:<p>{f('min')}</p>}
      </Card>{reviews}{prices}
    </div>
    <aside className="fn-stack">{breakdown}
      <Card title={f('speed')}>{['< 4h','4–12h','12–24h','> 24h'].map((key,i)=>{
        const count=r.hours.filter(h=>(h<4?0:h<12?1:h<=24?2:3)===i).length;
        return <div className="fn-line" key={key}>{key}<Meter value={100*count/(r.hours.length||1)}/>{count}</div>;
      })}</Card>
      <Card title={f('reliability')}><div className="fn-line">{f('overdue')}<b>{r.overdue}</b></div><div className="fn-line">{f('qcFails')}<b>{r.failures}</b></div></Card>
      <Card title={f('visibility')}>{f('private')}</Card>
    </aside>
  </div>;
}
