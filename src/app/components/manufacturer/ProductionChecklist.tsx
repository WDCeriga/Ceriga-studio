import {HistorySpecificationValue} from './HistorySpecification';
import {useCallback,useEffect,useRef,useState,type ReactNode} from 'react';
import {useFactoryAccess} from '../../contexts/FactoryAccessContext';
import {useCerigaTranslation,activeLocale} from '../../i18n/i18n';
import {workerRpc} from '../../lib/platformWorkers';
import {productionStages,stageLabel} from '../../lib/productionTimeline';
import {shortDate} from '../orders/board/parts';
import './production-checklist.css';

type Item={id:string;stage:string;key:string;details:Record<string,unknown>;confirmedAt:string|null;confirmedBy:string|null;revision:number};
type Checklist={id:string;stage:string;version:number;editable:boolean;items:Item[];history:{key:string;stage:string;confirmed:boolean;actor:string;at:string}[]};
export function ProductionChecklist({orderId,stage,readOnly=false,onReady,stageHeader,stageFooter,plan}:{orderId:string;stage?:string;readOnly?:boolean;onReady?:(ready:boolean)=>void;stageHeader?:ReactNode;stageFooter?:ReactNode;
 /** Shows the stages as the order page's table of planned and actual dates. */
 plan?:{planned:Record<string,string|null>;state?:'blocked'|'delayed'|null}}){
 const {access}=useFactoryAccess(),{t,label}=useCerigaTranslation();
 const scopeKey=orderId+':'+access?.factoryId;
 const [stored,setData]=useState<Checklist&{scope:string}>(),[error,setError]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
 const data=stored?.scope===scopeKey?stored:undefined;
 const generation=useRef(0),lock=useRef(false);
 const load=useCallback(async()=>{const run=++generation.current;try{const next=await workerRpc('production_checklist',{p_order:orderId}) as Checklist;if(!next||!Array.isArray(next.items))throw Error(t('productionChecklist.error'));if(run===generation.current){setData({...next,scope:scopeKey});setError('');}}catch(e){if(run===generation.current){setData(undefined);setError((e as Error).message);}}finally{if(run===generation.current)setLoading(false);}},[orderId,access?.factoryId]);
 useEffect(()=>{setData(undefined);setLoading(true);onReady?.(false);void load();const refresh=()=>{if(!lock.current&&document.visibilityState==='visible')void load();};window.addEventListener('ceriga-orders-updated',refresh);const timer=setInterval(refresh,15000);return()=>{generation.current++;clearInterval(timer);window.removeEventListener('ceriga-orders-updated',refresh);};},[load,stage]);
 useEffect(()=>{const items=data?.items.filter(item=>item.stage===data.stage)??[];onReady?.(!loading&&!error&&items.length>0&&items.every(item=>!!item.confirmedAt));},[data,error,loading,onReady]);
 const change=async(item:Item,confirmed:boolean)=>{if(lock.current)return;lock.current=true;setBusy(true);setError('');const run=generation.current;try{const next=await workerRpc('production_checklist',{p_order:orderId,p_item:item.id,p_confirm:confirmed,p_revision:item.revision}) as Checklist;if(!next?.items)throw Error(t('productionChecklist.error'));if(run===generation.current)setData({...next,scope:scopeKey});}catch(e){if(run===generation.current)setError((e as Error).message);}finally{lock.current=false;if(run===generation.current)setBusy(false);}};
 const readable=(value:unknown):unknown=>{
  if(Array.isArray(value))return value.map(readable);
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([key])=>!['id','mode','x','y','rotation','opacity','shadowBlur','shadowOffsetY','shadowOffsetX','shadowColor','borderWidth','fillPosition','flipHorizontal','scaleX','scaleY'].includes(key)).map(([key,v])=>[key,readable(v)]));
  return value;
 };
 const row=(key:string,index:number,items:Item[],done:number)=>{
  const currentIndex=productionStages.indexOf(data!.stage as typeof productionStages[number]),finished=currentIndex<0||index<currentIndex,active=key===data!.stage;
  // A finished stage ended when its last check was confirmed. Older orders may not have that on record.
  const ended=finished&&items.length&&items.every(item=>item.confirmedAt)?items.map(item=>item.confirmedAt!).sort().pop():null;
  const state=finished?'done':!active?index===currentIndex+1?'next':'notStarted':plan!.state??'now';
  const planned=plan!.planned[key];
  return <summary className="pc-row"><span><strong>{label(stageLabel(key))}</strong><small>{t('productionChecklist.progress',{done,total:items.length})}</small></span>
   {/* One date per step: when it ended, or when it should. */}
   <span className="pc-date">{(ended||planned)&&<><small>{t(ended?'orderPage.actual':'orderPage.planned')}</small> {shortDate(ended||planned)}</>}</span>
   <span><em className={'op-state op-'+state}>{state==='now'?t('orderPage.step_nowPercent',{percent:items.length?Math.round(done/items.length*100):0}):t(('orderPage.step_'+state) as 'orderPage.step_done')}</em></span></summary>;
 };
 const total=data?.items.length??0,ticked=data?.items.filter(item=>!!item.confirmedAt).length??0,version=data?.version?<small>{t('productionChecklist.version',{version:data.version})}</small>:null;
 const unspecified=(item:Item)=>!Object.keys(item.details).length&&!['finish','ready'].includes(item.key);
 return <section className={'production-checklist'+(plan?' pc-table':'')} aria-busy={loading||busy}><header>{plan?<><h2>{t('orderPage.steps')}</h2>{total>0&&<div className="pc-overall"><small>{t('orderPage.overallText',{done:ticked,total})}</small><progress max={total} value={ticked} aria-label={t('orderPage.overall')}/></div>}</>:<><h3>{t('productionChecklist.title')}</h3>{version}</>}</header>
  {loading&&<p role="status">{t('adminOrders.loading')}</p>}{error&&<p role="alert" className="pc-error">{label(error)} <button type="button" disabled={busy} onClick={()=>void load()}>{t('common.retry')}</button></p>}
  {data&&<>{productionStages.map((key,index)=>{const items=data.items.filter(item=>item.stage===key),done=items.filter(item=>!!item.confirmedAt).length,active=key===data.stage;return <details key={data.id+key} open={active} className={'pc-stage '+(active?'pc-active':'')}>{plan?row(key,index,items,done):<summary><span className="pc-stage-number" aria-hidden="true">{index+1}</span><strong>{label(stageLabel(key))}</strong><span className="pc-stage-progress"><span>{t('productionChecklist.progress',{done,total:items.length})}</span><progress max={Math.max(items.length,1)} value={done} aria-label={t('productionChecklist.progress',{done,total:items.length})}/></span></summary>}{active&&stageHeader}<ul>{items.map(item=><li key={item.id} className={item.confirmedAt?'pc-complete':''}><label><input type="checkbox" checked={!!item.confirmedAt} disabled={readOnly||busy||!data.editable||!active} onChange={event=>void change(item,event.target.checked)}/><span><strong>{t('productionChecklist.'+item.key)}</strong>{!plan&&unspecified(item)&&<small>{t('productionChecklist.missing')}</small>}{item.confirmedAt&&<small>{t('productionChecklist.confirmed')} · {plan?shortDate(item.confirmedAt):new Date(item.confirmedAt).toLocaleString(activeLocale())}</small>}</span></label>{Object.keys(item.details).length>0&&<details className="pc-item-details"><summary>{t('manufacturerOrderDetails.details')}</summary><div className="pc-specification"><HistorySpecificationValue value={readable(item.details)}/></div></details>}</li>)}</ul>{plan&&active&&data.editable&&items.some(item=>!item.confirmedAt&&unspecified(item))&&<p className="pc-hint">{t('productionChecklist.missing')}</p>}{active&&stageFooter}</details>;})}

   {!plan&&!readOnly&&data.editable&&<p className="pc-hint">{t('productionChecklist.hint')}</p>}
   <details className="pc-history"><summary>{t('productionChecklist.history')}</summary>{plan&&version}{data.history.length?<ol>{data.history.slice(0,50).map((event,index)=><li key={event.at+index}>{label(stageLabel(event.stage))} · {t('productionChecklist.'+event.key)} · {t(event.confirmed?'productionChecklist.confirmed':'productionChecklist.reopened')} <time>{new Date(event.at).toLocaleString(activeLocale())}</time></li>)}</ol>:<p>{t('productionChecklist.emptyHistory')}</p>}</details>
  </>}
 </section>;
}
