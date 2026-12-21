import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { activeLocale, translateInterface as t, translateInterfaceLabel as label } from '../../i18n/i18n';
import type { SuperAdminOrder } from '../../data/superadminMock';
import type { ManufacturerListItem } from '../../lib/superadminDb';
import type { Performance, Rating } from '../../lib/factoryRating';
import { getSupabase } from '../../lib/supabaseClient';
import { Card, f } from './FactoryPerformance';

type Entry = { id:string; action:string; created_at:string; actor_name?:string; reason?:string; follow_up?:string };
type Event = { key:string; group:string; date:string; title:string; text?:string; order?:string };
const date=(v:string)=>new Date(v.length===10?v+'T12:00:00':v).toLocaleDateString(activeLocale(),{dateStyle:'medium'});

export function FactoryContact({factory}:{factory:ManufacturerListItem}) {
  const setup=factory.setup;
  const email=setup?.contactEmail||factory.email;
  return <Card title={f('contact')}>
    {setup?.contactName&&<div className="fn-line"><b>{setup.contactName}</b></div>}
    {email&&<div className="fn-line">{email}</div>}
    {setup?.contactPhone&&<div className="fn-line">{setup.contactPhone}</div>}
    {!!setup?.supportedLanguages?.length&&<div className="fn-line">{f('languages')}<b>{setup.supportedLanguages.map(label).join(', ')}</b></div>}
    <Link className="sa-btn sa-btn-outline" to={'/superadmin/messages?factory='+factory.userId}>{f('message')} ↗</Link>
  </Card>;
}

export function FactoryActivity({factory,info,orders,rating,children,record,open,revision}:{
  factory:ManufacturerListItem;info?:Performance;orders:SuperAdminOrder[];rating?:Rating;children:ReactNode;
  record:()=>void;open:(key:string)=>void;revision:number;
}) {
  const [history,setHistory]=useState<Entry[]>();
  const [error,setError]=useState('');
  const [retry,reload]=useState(0);
  const [group,select]=useState('all');
  useEffect(()=>{
    let stale=false;
    setError('');
    setHistory(undefined);
    async function read(){
      const result=await getSupabase().rpc('admin_record_action',{p_entity:'manufacturer',p_id:factory.userId,p_action:'read',p_data:{}});
      if(result.error||!Array.isArray(result.data?.history))throw Error(result.error?.message||f('offline'));
      if(!stale)setHistory(result.data.history);
    }
    void read().catch(e=>{if(!stale)setError(e.message||f('offline'));});
    return ()=>{stale=true;};
  },[factory.userId,revision,retry]);

  const next=history?.find(e=>e.action==='support')?.follow_up;
  const events:Event[]=[
    ...(history??[]).map(e=>({key:e.id,group:e.action==='support'?'notes':'setup',date:e.created_at,
      title:[e.action==='support'?f('notes'):label(e.action.replaceAll('_',' ')),e.actor_name].filter(Boolean).join(' · '),text:e.reason})),
    ...orders.map(o=>({key:o.id,group:'orders',date:o.createdAt,title:o.productName,order:o.id})),
    ...(info?.reviews??[]).map(r=>({key:'review-'+r.id,group:'rating',date:r.date,
      title:r.stars?'★'.repeat(r.stars):f('delivery'),text:r.feedback??undefined,order:r.id})),
  ].filter(e=>group==='all'||group===e.group).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));

  return <div className="fn-split">
    <div className="fn-stack">
      {children}
      <Card title={f('activity')} action={<button onClick={record}>+ {f('support')}</button>}>
        <div className="fn-chips">{['all','notes','setup','rating','orders'].map(k=><button key={k} className="md-chip" aria-pressed={group===k} onClick={()=>select(k)}>{f(k)}</button>)}</div>
        {error?<p role="alert">{label(error)} <button onClick={()=>reload(v=>v+1)}>{t('interface.text_942087cc2d41e013')}</button></p>:
          !history?<p role="status">{t('interface.text_c314775790110d12')}</p>:!events.length&&<p>{f('empty')}</p>}
        {events.map(e=><div key={e.key} className="fn-line">
          <div><b>{e.title}</b> {e.order&&<Link to={'/superadmin/orders/'+e.order}>#{e.order.slice(0,8)}</Link>}
            {e.text&&<div className="whitespace-pre-wrap">{e.text}</div>}</div><small>{date(e.date)}</small>
        </div>)}
      </Card>
    </div>
    <aside className="fn-stack">
      <Card title={f('tasks')}>
        {next&&<div className="fn-line">{f('followUp')}<b>{date(next)}</b></div>}
        {!!rating?.overdue&&<button className="fn-line" onClick={()=>open('orders')}>{f('overdue')}<b>{rating.overdue} →</b></button>}
        {history&&rating&&!next&&!rating.overdue&&<small>{f('empty')}</small>}
      </Card>
      <Card title={f('facts')}>
        <div className="fn-line">{f('joined')}<b>{factory.joinedAt?date(factory.joinedAt):'—'}</b></div>
        <div className="fn-line">{f('country')}<b>{factory.country||'—'}</b></div>
        <div className="fn-line">{f('lifetime')}<b>{factory.assignedOrders}</b></div>
      </Card>
    </aside>
  </div>;
}
