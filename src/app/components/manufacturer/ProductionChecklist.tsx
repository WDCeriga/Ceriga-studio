import {useCallback,useEffect,useRef,useState} from 'react';
import {useFactoryAccess} from '../../contexts/FactoryAccessContext';
import {useCerigaTranslation,activeLocale} from '../../i18n/i18n';
import {workerRpc} from '../../lib/platformWorkers';
import {productionStages,stageLabel} from '../../lib/productionTimeline';
import './production-checklist.css';

type Item={id:string;stage:string;key:string;details:Record<string,unknown>;confirmedAt:string|null;confirmedBy:string|null;revision:number};
type Checklist={id:string;stage:string;version:number;editable:boolean;items:Item[];history:{key:string;stage:string;confirmed:boolean;actor:string;at:string}[]};
export function ProductionChecklist({orderId,stage,readOnly=false,onReady}:{orderId:string;stage?:string;readOnly?:boolean;onReady?:(ready:boolean)=>void}){
 const {access}=useFactoryAccess(),{t,label}=useCerigaTranslation();
 const scopeKey=orderId+':'+access?.factoryId;
 const [stored,setData]=useState<Checklist&{scope:string}>(),[error,setError]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
 const data=stored?.scope===scopeKey?stored:undefined;
 const generation=useRef(0),lock=useRef(false);
 const load=useCallback(async()=>{const run=++generation.current;try{const next=await workerRpc('production_checklist',{p_order:orderId}) as Checklist;if(!next||!Array.isArray(next.items))throw Error(t('productionChecklist.error'));if(run===generation.current){setData({...next,scope:scopeKey});setError('');}}catch(e){if(run===generation.current){setData(undefined);setError((e as Error).message);}}finally{if(run===generation.current)setLoading(false);}},[orderId,access?.factoryId]);
 useEffect(()=>{setData(undefined);setLoading(true);onReady?.(false);void load();const refresh=()=>{if(!lock.current&&document.visibilityState==='visible')void load();};window.addEventListener('ceriga-orders-updated',refresh);const timer=setInterval(refresh,15000);return()=>{generation.current++;clearInterval(timer);window.removeEventListener('ceriga-orders-updated',refresh);};},[load,stage]);
 useEffect(()=>{const items=data?.items.filter(item=>item.stage===data.stage)??[];onReady?.(!loading&&!error&&items.length>0&&items.every(item=>!!item.confirmedAt));},[data,error,loading,onReady]);
 const change=async(item:Item,confirmed:boolean)=>{if(lock.current)return;lock.current=true;setBusy(true);setError('');const run=generation.current;try{const next=await workerRpc('production_checklist',{p_order:orderId,p_item:item.id,p_confirm:confirmed,p_revision:item.revision}) as Checklist;if(!next?.items)throw Error(t('productionChecklist.error'));if(run===generation.current)setData({...next,scope:scopeKey});}catch(e){if(run===generation.current)setError((e as Error).message);}finally{lock.current=false;if(run===generation.current)setBusy(false);}};
 const format=(value:unknown,depth=0):string=>{if(value==null||depth>4)return '';if(typeof value!=='object')return String(value);return Object.entries(value).filter(([key])=>!['id','kind','mode'].includes(key)).map(([key,v])=>{const text=format(v,depth+1);return text?`${/^\d+$/.test(key)?'':(['version','quantity','quantityPlan','sizing','fabric','gsm','colour','colourCode','materials','fit','measurements','construction','neckline','sleeveStyle','decoration','artworkRevision','labels','packaging','sample','bulkRuns','targetTotal','bySize'].includes(key)?t('productionChecklist.field_'+key):label(key))+': '}${text}`:'';}).filter(Boolean).join(' · ');};
 return <section className="production-checklist" aria-busy={loading||busy}><header><h3>{t('productionChecklist.title')}</h3>{data?.version&&<small>{t('productionChecklist.version',{version:data.version})}</small>}</header>
  {loading&&<p role="status">{t('adminOrders.loading')}</p>}{error&&<p role="alert" className="pc-error">{label(error)} <button type="button" disabled={busy} onClick={()=>void load()}>{t('common.retry')}</button></p>}
  {data&&<>{productionStages.map(key=>{const items=data.items.filter(item=>item.stage===key),done=items.filter(item=>!!item.confirmedAt).length,active=key===data.stage;return <details key={data.id+key} open={active} className={active?'pc-active':''}><summary><strong>{label(stageLabel(key))}</strong><span>{t('productionChecklist.progress',{done,total:items.length})}</span></summary><ul>{items.map(item=><li key={item.id}><label><input type="checkbox" checked={!!item.confirmedAt} disabled={readOnly||busy||!data.editable||!active} onChange={event=>void change(item,event.target.checked)}/><span><strong>{t('productionChecklist.'+item.key)}</strong>{format(item.details)?<small>{format(item.details)}</small>:!['finish','ready'].includes(item.key)&&<small>{t('productionChecklist.missing')}</small>}{item.confirmedAt&&<small>{t('productionChecklist.confirmed')} · {new Date(item.confirmedAt).toLocaleString(activeLocale())}</small>}</span></label></li>)}</ul></details>;})}
   {!readOnly&&data.editable&&<p className="pc-hint">{t('productionChecklist.hint')}</p>}
   <details className="pc-history"><summary>{t('productionChecklist.history')}</summary>{data.history.length?<ol>{data.history.slice(0,50).map((event,index)=><li key={event.at+index}>{label(stageLabel(event.stage))} · {t('productionChecklist.'+event.key)} · {t(event.confirmed?'productionChecklist.confirmed':'productionChecklist.reopened')} <time>{new Date(event.at).toLocaleString(activeLocale())}</time></li>)}</ol>:<p>{t('productionChecklist.emptyHistory')}</p>}</details>
  </>}
 </section>;
}
