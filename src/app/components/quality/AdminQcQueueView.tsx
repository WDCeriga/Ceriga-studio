import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import {useState} from 'react';
import {Link} from 'react-router';
import {ArrowUpRight} from 'lucide-react';
import {QC_REPORT_STATUS} from '../../data/qualityControl';
import type {QueueOrder} from './QualityControlQueue';
type Props={rows:QueueOrder[];loading:boolean;error:string;onRefresh:()=>void;reviewBasePath:string};
export function AdminQcQueueView({rows,loading,error,onRefresh,reviewBasePath}:Props){
  useCerigaTranslation();

 const [search,setSearch]=useState(''),[filter,setFilter]=useState('pending_review'),[page,setPage]=useState(1);
 const filtered=rows.filter(o=>(o.product_name+' '+o.id+' '+(o.garment_type||'')).toLowerCase().includes(search.trim().toLowerCase())&&(filter==='all'||o.qc_status===filter));
 const pages=Math.max(1,Math.ceil(filtered.length/20)),currentPage=Math.min(page,pages),visible=filtered.slice((currentPage-1)*20,currentPage*20);
 const cards=[{key:'pending_review',label:'Awaiting review'},{key:'changes_required',label:'Changes requested'},{key:'approved',label:'Approved'},{key:'not_submitted',label:'Not submitted'}];
 const showAll=()=>{setSearch('');setFilter('all');setPage(1);};
 return <div className="admin-qc-queue" aria-busy={loading}>
 {/* Figma "Production-review-5": status chips, search + refresh, then one card. */}
 <div className="aq-chips" role="group" aria-label={cerigaTranslate("interface.text_2a2084379e4a88e0")}>{cards.map(c=><button type="button" key={c.key} className="aq-chip" aria-pressed={filter===c.key} onClick={()=>{setFilter(c.key);setPage(1);}}>{cerigaTranslateLabel(c.label)}</button>)}</div>
 <div className="aq-filters">
  <input type="search" className="sa-input sa-input-outline aq-search" aria-label={cerigaTranslate("interface.text_1298f0235d547d6c")} placeholder={cerigaTranslate("adminReview.searchQc")} value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/>
  <select className="sa-input sa-input-outline sa-select" aria-label={cerigaTranslate("interface.text_86727b8f8504ff4d")} value={filter} onChange={e=>{setFilter(e.target.value);setPage(1);}}><option value="all">{cerigaTranslate("interface.text_8ee57323a6f24cc7")}</option>{Object.entries(QC_REPORT_STATUS).map(([k,v])=><option key={k} value={k}>{cerigaTranslateLabel(v)}</option>)}</select>
  <button type="button" className="sa-btn sa-btn-outline" disabled={loading} aria-label={cerigaTranslate("interface.text_495460c8718da4dd")} onClick={onRefresh}>{cerigaTranslate("adminReview.refreshReports")}</button>
 </div>
 {error&&<div role="alert" className="aq-error"><span>{cerigaTranslateLabel(error)}</span><button type="button" className="sa-link-button" disabled={loading} onClick={onRefresh}>{cerigaTranslate("common.retry")}</button></div>}
 <section className="aq-panel">
 {loading&&<p role="status" className="aq-empty-line">{cerigaTranslate("interface.text_41cd466c4a4c2c94")}</p>}
 {!loading&&!error&&(visible.length?<><div className="aq-reports">{visible.map(o=><article key={o.id}><div className="aq-report-main"><h3>{o.product_name}</h3><p>#{o.id.slice(0,8)}{o.garment_type?' · '+o.garment_type:''}</p></div><span className={'sa-pill aq-status aq-'+o.qc_status}>{cerigaTranslateLabel(QC_REPORT_STATUS[o.qc_status])}</span><Link className="aq-review-link" to={reviewBasePath+'/'+o.id}>{o.qc_status==='pending_review'?cerigaTranslate("interface.text_d515fdd22c1437ff"):o.qc_status==='not_submitted'?cerigaTranslate("orders.view"):cerigaTranslate("interface.text_45e1eb06a4e2e64e")}<ArrowUpRight size={14} aria-hidden/></Link></article>)}</div><nav className="aq-pagination" aria-label={cerigaTranslate("interface.text_fdf8cf71788b5438")}><span>{(currentPage-1)*20+1}–{Math.min(currentPage*20,filtered.length)}{" "}{cerigaTranslate("interface.text_28391d3bc64ec15c")}{" "}{filtered.length}{" "}{cerigaTranslate("interface.text_1c168adb00d208e4")}</span><div><button type="button" disabled={currentPage<=1} onClick={()=>setPage(currentPage-1)}>{cerigaTranslate("common.previous")}</button><span>{currentPage} / {pages}</span><button type="button" disabled={currentPage>=pages} onClick={()=>setPage(currentPage+1)}>{cerigaTranslate("common.next")}</button></div></nav></>
 :<div className="sa-empty-state"><h3>{filter==='pending_review'&&!search?cerigaTranslate("interface.text_23184a2622e5e827"):cerigaTranslate("interface.text_ca62499a2fc98548")}</h3><p>{filter==='pending_review'&&!search?cerigaTranslate("adminReview.qcEmptyNote"):cerigaTranslate("interface.text_27289c3607fc47ae")}</p>{filter!=='all'&&<button type="button" className="sa-btn sa-btn-outline" onClick={showAll}>{cerigaTranslate("adminReview.showAllReports")}</button>}</div>)}
 </section></div>;
}
