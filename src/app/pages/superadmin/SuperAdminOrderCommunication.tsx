import {activeLocale,useCerigaTranslation} from '../../i18n/i18n';
import {useCallback,useEffect,useRef,useState} from 'react';
import {Link,useSearchParams} from 'react-router';
import {ArrowLeft,ArrowUpRight,ChevronLeft,ChevronRight} from 'lucide-react';
import {categories,terms,OrderCommunication} from '../../components/orders/OrderCommunication';
import {getSupabase} from '../../lib/supabaseClient';
import {orderReference} from '../../lib/factoryOrderHistory';
import {STAGE_LABELS} from '../../lib/dashboard';
import './superadmin-communication-review.css';

type View='needs_review'|'awaiting_brand'|'resolved'|'all';
type Sort='priority'|'newest';
type Proposal={field?:keyof typeof terms;current?:string;proposed?:string}|null;
type QueueItem={id:string;order_id:string;factory_name:string;category:keyof typeof categories;status:string;created_at:string;updated_at?:string;impact?:string|null;amendment?:boolean;owner_name?:string;product_name?:string;garment_type?:string;order_stage?:keyof typeof STAGE_LABELS;proposal?:Proposal;decision?:string|null};
type Queue={pending:number;total?:number;counts?:Record<View,number>;rows:QueueItem[]};

const PAGE=25;
/** Tabs from the Figma "Customer requests" frames; each maps to a queue view in order_communication_queue. */
const VIEWS:{key:View;textKey:string}[]=[
 {key:'needs_review',textKey:'adminRequests.needsReview'},
 {key:'awaiting_brand',textKey:'adminRequests.awaitingBrand'},
 {key:'resolved',textKey:'adminRequests.resolved'},
 {key:'all',textKey:'adminRequests.all'},
];
const STATUS_KEYS:Record<string,string>={pending_review:'adminRequests.statusNeedsReview',customer_responded:'adminRequests.statusBrandReplied',clarification_requested:'adminRequests.statusClarification',approved:'adminRequests.statusApproved',sent:'adminRequests.statusAwaitingBrand',awaiting_customer:'adminRequests.statusAwaitingBrand',resolved:'adminRequests.statusResolved',rejected:'adminRequests.statusDeclined'};
const requestReference=(id:string)=>'REQ-'+id.slice(0,6).toUpperCase();
/** A function-not-found error means the database update has not been applied yet. */
const missingQueueVersion=(message:string)=>/could not find the function|PGRST202|function public\.order_communication_queue\(.*\) does not exist/i.test(message);

export function SuperAdminOrderCommunication(){
 const {t,label}=useCerigaTranslation();
 const [params,setParams]=useSearchParams();
 const selectedOrder=params.get('order');
 const selected=selectedOrder&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(selectedOrder)?selectedOrder:null;
 const [page,setPage]=useState(0);
 const [view,setView]=useState<View>('needs_review');
 const [search,setSearch]=useState(''),[query,setQuery]=useState('');
 const [category,setCategory]=useState<'all'|keyof typeof categories>('all');
 const [sort,setSort]=useState<Sort>('priority');
 const queryKey=JSON.stringify([page,view,query,category,sort]);
 const [loaded,setLoaded]=useState<{key:string;queue:Queue}>();
 const queue=loaded?.key===queryKey?loaded.queue:undefined;
 const [legacy,setLegacy]=useState(false);
 const [error,setError]=useState('');
 const [loading,setLoading]=useState(false);
 const [selectedRow,setSelectedRow]=useState<QueueItem|null>(null);
 const sequence=useRef(0);
 const currentSelection=useRef(selected);currentSelection.current=selected;
 useEffect(()=>{const timer=setTimeout(()=>setQuery(search.trim()),300);return()=>clearTimeout(timer);},[search]);
 const load=useCallback(async()=>{
  const run=++sequence.current;setLoading(true);
  try{
   let result=await getSupabase().rpc('order_communication_queue',{p_offset:page*PAGE,p_view:view,p_search:query.replace(/^(?:ORD|REQ)-/i,''),p_category:category,p_sort:sort});
   let usedLegacy=false;
   if(result.error&&missingQueueVersion(result.error.message)){
    // Until the queue migration is applied only the Needs review list is available.
    usedLegacy=true;result=await getSupabase().rpc('order_communication_queue',{p_offset:page*PAGE});
   }
   if(run!==sequence.current)return;
   if(result.error)throw new Error(result.error.message);
   const data=result.data as Queue|null;
   if(!data||!Array.isArray(data.rows))throw new Error('The database did not confirm this action.');
   setLegacy(usedLegacy);setLoaded({key:queryKey,queue:data});setError('');
  }catch(cause){if(run===sequence.current)setError(cause instanceof Error?cause.message:t('interface.text_d52278e62f654bc7'));}
  finally{if(run===sequence.current)setLoading(false);}
 },[page,view,query,category,sort,queryKey]);
 useEffect(()=>{
  void load();
  const refresh=()=>{if(document.visibilityState==='visible')void load();};
  const timer=setInterval(refresh,30000);
  window.addEventListener('focus',refresh);
  window.addEventListener('ceriga-orders-updated',refresh);
  return()=>{sequence.current++;clearInterval(timer);window.removeEventListener('focus',refresh);window.removeEventListener('ceriga-orders-updated',refresh);};
 },[load]);
 const select=(row:QueueItem|null)=>{
  setSelectedRow(row);
  setParams(previous=>{const next=new URLSearchParams(previous);if(row)next.set('order',row.order_id);else next.delete('order');return next;});
 };
 const changeView=(next:View)=>{setView(next);setPage(0);};
 const refreshConversation=async()=>{
  void load();
  const requestId=selectedRow?.id,orderId=selected;
  if(!requestId||!orderId)return;
  try{
   // A resolved request leaves Needs review; refresh its detail independently of that tab.
   const {data,error}=await getSupabase().rpc('order_communication_queue',{p_offset:0,p_view:'all',p_search:requestId,p_category:'all',p_sort:'priority'});
   if(currentSelection.current!==orderId)return;
   if(error)throw new Error(error.message);
   if(!data||!Array.isArray(data.rows))throw new Error('The database did not confirm this action.');
   setSelectedRow(data.rows.find((item:QueueItem)=>item.id===requestId)??null);
  }catch(cause){if(currentSelection.current===orderId)setError(cause instanceof Error?cause.message:t('interface.text_d52278e62f654bc7'));}
 };
 const rows=legacy&&view!=='needs_review'?[]:queue?.rows??[];
 const total=legacy?(view==='needs_review'?queue?.pending??0:0):queue?.total??queue?.pending??0;
 const filtered=Boolean(query)||category!=='all';
 const waiting=(iso:string)=>{
  const minutes=Math.max(0,Math.round((Date.now()-new Date(iso).getTime())/60000));
  if(minutes<60)return t('adminRequests.minutes',{count:minutes});
  const hours=Math.round(minutes/60);if(hours<48)return t('adminRequests.hours',{count:hours});
  return t('adminRequests.days',{count:Math.round(hours/24)});
 };
 const impact=(row:QueueItem)=>{
  const p=row.proposal;
  if(p?.field==='price'&&p.proposed)return {text:t('adminRequests.priceProposed',{from:p.current??'—',to:p.proposed}),change:true};
  return {text:t('adminRequests.noPriceChange'),change:false};
 };
 const stage=(row:QueueItem)=>row.order_stage&&STAGE_LABELS[row.order_stage]?label(STAGE_LABELS[row.order_stage]):'—';
 const status=(row:QueueItem)=>row.amendment?t('workflow.awaitingAmendment'):STATUS_KEYS[row.status]?t(STATUS_KEYS[row.status]):row.status;

 if(selected){
  const row=rows.find(item=>item.id===selectedRow?.id&&item.order_id===selected)??(selectedRow?.order_id===selected?selectedRow:rows.find(item=>item.order_id===selected)??null);
  const p=row?.proposal;
  return <div className="sa-page communication-review communication-detail">
   <p className="sa-crumb"><button type="button" className="communication-back" onClick={()=>select(null)}><ArrowLeft size={14} aria-hidden/>{label('Customer requests')}</button>{row&&<><span aria-hidden="true"> / </span>{requestReference(row.id)}</>}</p>
   <header className="sa-page-head">
    <div>
     <h1>{row?label(categories[row.category]):orderReference(selected)}</h1>
     <p className="sa-page-sub">{[orderReference(selected),row?.product_name,row?stage(row):null].filter(Boolean).join(' · ')}</p>
     {row&&<span className={row.status==='pending_review'||row.status==='customer_responded'?'communication-chip is-action':'communication-chip'}>{status(row)}</span>}
    </div>
    <div className="sa-page-actions"><Link className="sa-btn sa-btn-outline" to={'/superadmin/orders/'+selected+'#order-specifications'}>{t('adminRequests.openOrder')}<ArrowUpRight aria-hidden/></Link></div>
   </header>
   <div className="communication-detail-grid">
    <section className="communication-thread" aria-label={t('adminRequests.manufacturerRequest')}>
     {error&&<p className="sa-alert" role="alert">{label(error)}</p>}
     <OrderCommunication key={selected} orderId={selected} scope="admin" onChange={()=>void refreshConversation()}/>
    </section>
    {row&&<aside className="communication-side">
     <section className="sa-panel">
      <h2>{t('adminRequests.requestedChange')}</h2>
      {p?.field?<dl className="communication-facts">
       <div><dt>{t('adminRequests.field')}</dt><dd>{label(terms[p.field]??p.field)}</dd></div>
       <div><dt>{t('adminRequests.original')}</dt><dd>{p.current}</dd></div>
       <div><dt>{t('adminRequests.proposed')}</dt><dd><strong>{p.proposed}</strong></dd></div>
      </dl>:<p className="sa-muted">{t('adminRequests.noProposal')}</p>}
      <p className="communication-note">{p?.field==='price'?t('adminRequests.priceNote'):t('adminRequests.termsNote')}</p>
     </section>
     <section className="sa-panel">
      <h2>{t('adminRequests.details')}</h2>
      <dl className="communication-facts">
       <div><dt>{t('adminOrders.factory')}</dt><dd>{row.factory_name}</dd></div>
       <div><dt>{t('adminRequests.owner')}</dt><dd>{row.owner_name??t('adminRequests.unowned')}</dd></div>
       <div><dt>{t('adminRequests.waiting')}</dt><dd>{waiting(row.updated_at??row.created_at)}</dd></div>
       {row.impact&&<div><dt>{t('adminRequests.impact')}</dt><dd>{t('adminRequests.impact_'+row.impact)}</dd></div>}
      </dl>
     </section>
    </aside>}
   </div>
  </div>;
 }

 return <div className="sa-page communication-review">
  <p className="sa-crumb">{t('adminShell.operations')}<span aria-hidden="true"> / </span>{label('Customer requests')}</p>
  <header className="sa-page-head"><h1>{label('Customer requests')}</h1><div className="sa-page-actions"><button type="button" className="sa-btn sa-btn-outline" disabled={loading} onClick={()=>void load()}>{t('interface.text_e47e62c4d3c9fc92')}</button></div></header>
  <div className="sa-tabs" role="tablist" aria-label={label('Customer requests')}>
   {VIEWS.map(item=><button key={item.key} type="button" role="tab" className="sa-tab" aria-selected={view===item.key} onClick={()=>changeView(item.key)}>{t(item.textKey)}</button>)}
  </div>
  <div className="sa-toolbar communication-toolbar">
   <input type="search" className="sa-input sa-input-outline communication-search" aria-label={t('adminRequests.searchLabel')} placeholder={t('adminRequests.searchPlaceholder')} maxLength={100} value={search} disabled={legacy} onChange={event=>{setSearch(event.target.value);setPage(0);}}/>
   <div className="sa-toolbar-end">
    <select className="sa-input sa-input-outline sa-select" aria-label={t('adminRequests.typeLabel')} value={category} disabled={legacy} onChange={event=>{setCategory(event.target.value as typeof category);setPage(0);}}>
     <option value="all">{t('adminRequests.allTypes')}</option>
     {Object.entries(categories).map(([key,text])=><option key={key} value={key}>{label(text)}</option>)}
    </select>
    <select className="sa-input sa-input-outline sa-select" aria-label={t('adminRequests.sortLabel')} value={sort} disabled={legacy} onChange={event=>{setSort(event.target.value as Sort);setPage(0);}}>
     <option value="priority">{t('adminRequests.oldestFirst')}</option>
     <option value="newest">{t('adminRequests.newestFirst')}</option>
    </select>
   </div>
  </div>
  {legacy&&<p className="sa-alert" role="status">{t('adminRequests.updatePending')}</p>}
  {error&&<div className="sa-alert" role="alert"><span>{label(error)}</span><button type="button" className="sa-link-button" onClick={()=>void load()}>{t('adminDashboard.tryAgain')}</button></div>}
  <section className="communication-card" aria-busy={loading}>
   {!queue&&(!error||loading)?<p role="status" className="communication-empty-line">{t('messages.loading')}</p>
   :rows.length===0?<div className="sa-empty-state">
     <h3>{filtered?t('adminRequests.noMatches'):view==='needs_review'?t('adminRequests.emptyNeedsReview'):t('adminRequests.emptyOther')}</h3>
     <p>{filtered?t('adminRequests.noMatchesNote'):view==='needs_review'?t('adminRequests.emptyNeedsReviewNote'):t('adminRequests.emptyOtherNote')}</p>
    </div>
   :<>
    <div className="communication-table-wrap">
     <table className="communication-table">
      <thead><tr>
       <th scope="col">{t('adminRequests.request')}</th>
       <th scope="col">{t('adminRequests.orderStage')}</th>
       <th scope="col">{t('adminRequests.priceImpact')}</th>
       <th scope="col">{t('adminRequests.waiting')}</th>
       <th scope="col">{t('adminOrders.nextAction')}</th>
      </tr></thead>
      <tbody>{rows.map(row=>{const price=impact(row);return <tr key={row.id} onClick={()=>select(row)}>
       <td data-label={t('adminRequests.request')}>
        <button type="button" className="communication-title" onClick={event=>{event.stopPropagation();select(row);}}>{label(categories[row.category])}</button>
        <span className="communication-sub">{[requestReference(row.id),orderReference(row.order_id),row.product_name].filter(Boolean).join(' · ')}</span>
        {row.impact==='blocking'&&<span className="communication-flag">{t('adminRequests.impact_blocking')}</span>}
       </td>
       <td data-label={t('adminRequests.orderStage')}>{stage(row)}</td>
       <td data-label={t('adminRequests.priceImpact')}><span className={price.change?'communication-price is-change':'communication-price'}>{price.text}</span></td>
       <td data-label={t('adminRequests.waiting')}>{waiting(row.updated_at??row.created_at)}<span className="communication-sub">{status(row)}</span></td>
       <td data-label={t('adminOrders.nextAction')}><button type="button" className="sa-btn sa-btn-outline communication-action" onClick={event=>{event.stopPropagation();select(row);}}>{t('adminRequests.reviewRequest')}<ArrowUpRight aria-hidden/></button></td>
      </tr>;})}</tbody>
     </table>
    </div>
    <nav className="communication-pagination" aria-label={label('Pagination')}>
     <span>{t('adminRequests.range',{start:page*PAGE+1,end:page*PAGE+rows.length,count:total})}</span>
     <div>
      <button type="button" className="communication-page" aria-label={t('common.previous')} disabled={page===0||loading} onClick={()=>setPage(page-1)}><ChevronLeft aria-hidden/></button>
      <button type="button" className="communication-page" aria-label={t('common.next')} disabled={(page+1)*PAGE>=total||loading} onClick={()=>setPage(page+1)}><ChevronRight aria-hidden/></button>
     </div>
    </nav>
   </>}
  </section>
  {queue&&<p className="sa-footnote">{t('interface.text_43361c12ed073c79',{value0:queue.pending})} · {new Date().toLocaleTimeString(activeLocale(),{hour:'2-digit',minute:'2-digit'})}</p>}
 </div>;
}
