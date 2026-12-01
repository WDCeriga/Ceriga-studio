import { activeLocale as cerigaLocale } from '../../i18n/i18n';
import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router';
import { ArrowUpRight, Package, Search } from 'lucide-react';
import { ACTIVITY_LABELS, STAGE_LABELS, TASK_LABELS, percent, type DashboardData, type DashboardStage } from '../../lib/dashboard';
import { orderReference, runLabels, useFactoryHistory } from '../../lib/factoryOrderHistory';
import { stageLabel } from '../../lib/productionTimeline';
import { GarmentThumbnail } from '../manufacturer/FactoryHistoryOrders';
import './manufacturer-dashboard.css';
import './manufacturer-dashboard-redesign.css';

export type OperationsFilters = {
  days: number; search: string; stage: string; sort: string; due: string; staff: string;
  type: string; priority: string; action: string; task_staff: string;
  page: number; task_page: number; soon: number;
};
type Work = {
  id: string; product: string; garment: string; units: string; stage: DashboardStage;
  production_stage: string; completion: string | null; days_left: number | null;
  priority: string; reported_delay: boolean; customer_code: string | null; is_returning: boolean;
  run_type: string; nickname: string | null; staff: string; action: string; qc_status: string;
};
type Task = Work & { task: string; deadline: string | null };
type Activity = {
  id: string; order_id: string; kind: string; at: string; product: string;
  previous: string | null; next: string | null; employee: string | null;
};
export type OperationsData = {
  today: string; timezone: string; generatedAt: string; days: number;
  counts: Record<'production' | 'pendingQuotes' | 'quality' | 'dispatch' | 'active' | 'overdueQuotes' | 'qcCorrections', number>;
  deadlineCounts: Record<'overdue' | 'today' | 'tomorrow' | 'week', number>;
  tasks: Task[]; orders: Work[]; deadlines: Work[]; activity: Activity[];
  staff: { user_id: string; name: string }[];
  pipeline: Record<'preparation'|'cutting_sewing'|'finishing'|'quality'|'dispatch',number>;
  schedule: {date:string;count:number;orders:{id:string;product:string;stage:string;completion:string}[]}[];
  undatedProduction:number;
  taskTotal: number; floorTotal: number;
  metrics: (Pick<DashboardData['metrics'],'completed'|'quoteHours'|'quoteSamples'|'qcFirstReviewed'|'qcFirstApproved'> & {quoteMedianHours:number|null}) | null;
};

type Props = {
  data: OperationsData | null; loading: boolean; error: string; filters: OperationsFilters;
  factoryId: string; permissions: string[]; onChange: (patch: Partial<OperationsFilters>) => void; onRefresh: () => void;
};
const deadlines = [
  ['overdue', 'Overdue'], ['today', 'Due today'], ['tomorrow', 'Due tomorrow'], ['week', 'Next 7 days'],
] as const;
const actionPermissions: Record<string, string> = {
  quote: 'quote', revise_quote: 'quote', submit_qc: 'qc', revise_qc: 'qc',
  production_update: 'production', delay: 'production', dispatch: 'shipping',
};
const orderType = (work: Work) => runLabels[work.run_type] || 'Type not recorded';
const quantity = (work: Work) => work.units ? Number(work.units).toLocaleString(cerigaLocale()) + ' units' : 'Quantity not recorded';
const orderPath = (id: string) => '/manufacturer/orders/' + id;
const workPath = (work: Work) => work.action === 'View order' ? orderPath(work.id) : '/manufacturer/fulfilment/' + work.id;
const taskPath = (task: Task) => '/manufacturer/' + (actionPermissions[task.task] === 'quote' ? 'quotations' : 'fulfilment') + '/' + task.id;

function date(value: string, timezone: string, includeTime = false) {
  return new Intl.DateTimeFormat(cerigaLocale(), includeTime
    ? { dateStyle: 'medium', timeStyle: 'short', timeZone: timezone }
    : { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value.length === 10 ? value + 'T12:00:00Z' : value));
}

function deadlineLabel(days: number | null) {
  if (days === null) return '';
  if (days === 0) return 'Due today';
  const duration = Math.abs(days) === 1 ? '1 day' : Math.abs(days) + ' days';
  return days < 0 ? duration + ' overdue' : duration + ' left';
}

function stage(work: Work) {
  if (work.stage === 'production') return stageLabel(work.production_stage);
  if (work.stage === 'quality' && work.qc_status === 'pending_review') return 'Waiting for Ceriga to approve the quality check';
  if (work.stage === 'quality' && work.qc_status === 'changes_required') return 'Quality check changes requested';
  if (work.stage === 'quality') return 'Quality check';
  return STAGE_LABELS[work.stage];
}

function Filter({ label, value, options, onChange }: {
  label: string; value: string; options: readonly (readonly [string, string])[]; onChange: (value: string) => void;
}) {
  useCerigaTranslation();

  return <label className="ops-filter">{cerigaTranslateLabel(label)}<select value={value} onChange={event => onChange(event.target.value)}>
    {options.map(([key, text]) => <option key={key} value={key}>{cerigaTranslateLabel(text)}</option>)}
  </select></label>;
}

function Pages({ page, total, size, loading, onChange, label }: {
  page: number; total: number; size: number; loading: boolean; onChange: (page: number) => void; label: string;
}) {
  useCerigaTranslation();

  if (total <= size && page === 0) return null;
  return <nav className="ops-pages" aria-label={cerigaTranslateLabel(label)}>
    <span>{total ? cerigaTranslate("interface.text_19f9c1045f298511",{value0:(Math.min(page * size + 1, total) + '–' + Math.min((page + 1) * size, total)),value1:(total)}) : cerigaTranslate("interface.text_a43619f321175f57")}</span>
    <button type="button" disabled={loading || page === 0} onClick={() => onChange(page - 1)}>{cerigaTranslate("common.previous")}</button>
    <button type="button" disabled={loading || (page + 1) * size >= total} onClick={() => onChange(page + 1)}>{cerigaTranslate("common.next")}</button>
  </nav>;
}

export function ManufacturerDashboardView({ data, loading, error, filters, factoryId, permissions, onChange, onRefresh }: Props) {
  const {t,label}=useCerigaTranslation();
  const [floorOpen,setFloorOpen]=useState(false),[selectedDay,setSelectedDay]=useState<string|null>(null);
  const imageIds=floorOpen?(data?.orders??[]).map(row=>row.id):[];
  const {data:images}=useFactoryHistory<{order_id:string;document_id:string}[]>('factory_order_mockups',{p_orders:imageIds},imageIds.length?factoryId:undefined);
  const imageByOrder=new Map(images?.map(image=>[image.order_id,image.document_id]));
  const thumbnail=(id:string)=><GarmentThumbnail key={factoryId+':'+(imageByOrder.get(id)||'')} orderId={id} factoryId={factoryId} documentId={imageByOrder.get(id)}/>;
  const allowed=(permission:string)=>permissions.includes(permission);
  const staffOptions=[['all','Anyone'],['unassigned','Unassigned'],...(data?.staff??[]).map(({user_id,name})=>[user_id,name])]as[string,string][];
  const timezone=data?.timezone??'UTC',historical=data?.metrics;
  const floorFiltered=Boolean(filters.search||[filters.stage,filters.due,filters.staff,filters.type,filters.priority].some(value=>value!=='all'));
  const formatCompletion=(work:Work)=>work.completion?date(work.completion,timezone):label('Date not set');
  const deadlineState=(work:Work)=>work.stage==='production'&&work.completion?label(deadlineLabel(work.days_left)):'';
  const day=data?.schedule?.find(day=>day.date===selectedDay)??data?.schedule?.[0];
  const openFloor=(patch:Partial<OperationsFilters>={})=>{setFloorOpen(true);onChange({search:'',staff:'all',type:'all',priority:'all',sort:'deadline',...patch});};
  const pipeline=[['preparation','Preparations'],['cutting_sewing','Cutting & Sewing'],['finishing','Finishing'],['quality','Quality check'],['dispatch','Ready to dispatch']]as const;
  const closeDisclosure=(event:KeyboardEvent<HTMLDetailsElement>)=>{if(event.key==='Escape'){event.currentTarget.open=false;event.currentTarget.querySelector('summary')?.focus();}};
  return <div className="factory-home factory-operations manufacturer-dashboard-redesign" aria-busy={loading}>
    <header className="md-heading"><div><p>{data?new Intl.DateTimeFormat(cerigaLocale(),{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(data.today+'T12:00:00Z')):new Date().toLocaleDateString(cerigaLocale(),{dateStyle:'long'})}</p><h1>{t('manufacturerDashboard.title')}</h1></div><div className="md-refresh"><button type="button" onClick={onRefresh} disabled={loading}>{loading?t('common.loading'):label('Refresh')}</button>{data&&<span role="status">{t('manufacturerDashboard.updated',{time:new Intl.DateTimeFormat(cerigaLocale(),{hour:'2-digit',minute:'2-digit',timeZone:timezone}).format(new Date(data.generatedAt)),timezone})}</span>}</div></header>
    {error&&<div role="alert" className="fh-error"><span>{data?t('interface.text_6c9384a6f973d1fb'):''}{label(error)}</span><button type="button" onClick={onRefresh}>{t('common.retry')}</button></div>}
    {!data&&loading&&<p role="status" className="fh-loading">{t('interface.text_f74a1e12ed77e589')}</p>}
    {data&&<>
      <div className="md-first-row">
        <section className="md-panel md-inbox" aria-labelledby="md-inbox-title"><header><h2 id="md-inbox-title">{t('manufacturerDashboard.actionInbox')}</h2><details className="md-filter-menu" onKeyDown={closeDisclosure}><summary>{t('manufacturerDashboard.filters')}</summary><div className="md-filter-content"><Filter label={label('Action')} value={filters.action} options={[['all','All actions'],...Object.entries(actionPermissions).filter(([,permission])=>allowed(permission)).map(([key])=>[key,TASK_LABELS[key].action]as const)]} onChange={value=>onChange({action:value})}/><Filter label={label('Assigned to')} value={filters.task_staff} options={staffOptions} onChange={value=>onChange({task_staff:value})}/><Filter label={label('Due soon')} value={String(filters.soon)} options={[[ '1','1 day'],['3','3 days'],['7','7 days'],['14','14 days']]} onChange={value=>onChange({soon:Number(value)})}/><button type="button" onClick={()=>onChange({action:'all',task_staff:'all',soon:3})}>{label('Reset filters')}</button></div></details></header>
        {allowed('quote')&&data.counts.pendingQuotes>0&&<p className="md-quote-alert"><Link to="/manufacturer/quotations">{t('manufacturerDashboard.quoteNotice',{count:data.counts.pendingQuotes})}{data.counts.overdueQuotes>0&&' · '+t('manufacturerDashboard.overdueQuotes',{count:data.counts.overdueQuotes})}</Link></p>}
        {data.tasks.length?<ul className="md-task-list">{data.tasks.map(task=><li key={task.id}><div><strong>{label(TASK_LABELS[task.task].title)} · {orderReference(task.id)}</strong><p>{task.nickname||task.product} · {label(orderType(task))}</p><small>{[task.staff,task.customer_code,task.is_returning?label('Returning client'):null,task.deadline?label(deadlineLabel(task.days_left)):null].filter(Boolean).join(' · ')}</small></div><Link className={'md-task-action'+(['submit_qc','revise_qc'].includes(task.task)?' md-primary':'')} to={taskPath(task)}>{label(TASK_LABELS[task.task].action)}</Link></li>)}</ul>:<div className="md-empty"><h3>{filters.action!=='all'||filters.task_staff!=='all'?t('interface.text_ba222548c3c5d933'):t('interface.text_c3a40427d59391a5')}</h3><p>{t('interface.text_9568932809caa11f')}</p></div>}
        <Pages label={t('interface.text_172c8a01b464fd2d')} page={filters.task_page} size={6} total={data.taskTotal} loading={loading} onChange={value=>onChange({task_page:value,page:filters.page})}/>
      </section>
      <section className="md-panel md-schedule" aria-labelledby="md-schedule-title"><header><h2 id="md-schedule-title">{t('manufacturerDashboard.schedule')}</h2>{allowed('calendar')&&<Link className="md-outline" to="/manufacturer/capacity">{t('nav.calendar')} ↗</Link>}</header>
        <div className="md-days" role="group" aria-label={t('manufacturerDashboard.schedule')}>{data.schedule.map(item=><button type="button" key={item.date} aria-pressed={day?.date===item.date} onClick={()=>setSelectedDay(item.date)}>{new Intl.DateTimeFormat(cerigaLocale(),{day:'numeric',weekday:'short',timeZone:'UTC'}).format(new Date(item.date+'T12:00:00Z'))}</button>)}</div>
        {day&&day.count>0?<><ul className="md-schedule-list">{day.orders.map(order=><li key={order.id}><Link to={'/manufacturer/fulfilment/'+order.id}><strong>{order.product}</strong><small>{orderReference(order.id)} · {stageLabel(order.stage)}</small></Link></li>)}</ul>{day.count>day.orders.length&&<button type="button" className="md-text-button" onClick={()=>openFloor({due:day.date,stage:'production',page:0})}>{t('manufacturerDashboard.viewDay',{count:day.count})}</button>}</>:<p className="md-empty-day">{t(day?.date===data.today?'manufacturerDashboard.noOrdersToday':'manufacturerDashboard.noOrdersDate')}</p>}
        <button type="button" className="md-undated" onClick={()=>openFloor({due:'unset',stage:'production',page:0})}>{t('manufacturerDashboard.withoutDate',{count:data.undatedProduction})}</button>
        <details className="md-deadlines"><summary>{t('manufacturerDashboard.allDeadlines')}</summary><div className="md-deadline-counts">{deadlines.map(([key,text])=><button type="button" key={key} onClick={()=>openFloor({due:key,stage:'production',page:0})}><span>{label(text)}</span><strong>{data.deadlineCounts[key]}</strong></button>)}</div><ul>{data.deadlines.map(work=><li key={work.id}><Link to={workPath(work)}>{work.nickname||work.product}</Link><span>{formatCompletion(work)} · {label(deadlineLabel(work.days_left))}</span></li>)}</ul></details>
      </section></div>
      <section className="md-panel md-pipeline" aria-labelledby="md-pipeline-title"><header><div><h2 id="md-pipeline-title">{t('manufacturerDashboard.pipeline')}</h2><span>{t('manufacturerDashboard.activeOrders',{count:data.counts.active})}</span></div><button type="button" className="md-outline" aria-expanded={floorOpen} aria-controls="md-order-finder" onClick={()=>setFloorOpen(value=>!value)}>{t('manufacturerDashboard.findOrder')}</button></header><div className="md-stages">{pipeline.map(([key,text])=><button type="button" key={key} onClick={()=>openFloor({stage:key,due:'all',page:0})}><span>{key==='finishing'?t('manufacturerDashboard.finishing'):label(text)}</span><strong>{data.pipeline[key]}</strong></button>)}</div></section>
      <div className={'md-bottom-row'+(!historical?' md-activity-only':'')}><section className="md-panel md-activity" aria-labelledby="md-activity-title"><header><h2 id="md-activity-title">{t('manufacturerDashboard.activity')}</h2></header>{data.activity.length?<><ul>{data.activity.slice(0,3).map(event=><li key={event.id}><Link to={orderPath(event.order_id)}><strong>{event.previous&&event.next&&event.previous!==event.next?stageLabel(event.previous)+' → '+stageLabel(event.next):event.next?stageLabel(event.next):label(ACTIVITY_LABELS[event.kind]||t('interface.text_00f955c35546e054'))} · {orderReference(event.order_id)}</strong></Link><p>{date(event.at,timezone,true)}{event.employee?' · '+event.employee:''}</p></li>)}</ul>{data.activity.length>3&&<details><summary>{t('manufacturerDashboard.activityDetails')}</summary><ul>{data.activity.slice(3).map(event=><li key={event.id}><Link to={orderPath(event.order_id)}>{event.product} · {label(ACTIVITY_LABELS[event.kind]||t('interface.text_00f955c35546e054'))}</Link><p>{date(event.at,timezone,true)}{event.employee?' · '+event.employee:''}</p></li>)}</ul></details>}</>:<div className="md-empty"><h3>{t('interface.text_779806c2d55e8a6f')}</h3><p>{t('interface.text_2778b093856b68ed')}</p></div>}</section>
      {historical&&<section className="md-panel md-performance" aria-labelledby="md-performance-title"><header><h2 id="md-performance-title">{t('manufacturerDashboard.performance')}</h2><Filter label={t('manufacturerDashboard.timeRange')} value={String(filters.days)} options={[[ '7','Last 7 days'],['30','Last 30 days'],['90','Last 90 days']]} onChange={value=>onChange({days:Number(value)})}/></header><div className="md-performance-summary"><span>{t('manufacturerDashboard.completed',{count:historical.completed})}</span><span>{historical.quoteMedianHours==null?t('manufacturerDashboard.medianUnavailable'):t('manufacturerDashboard.median',{hours:historical.quoteMedianHours.toLocaleString(cerigaLocale())})}</span></div><details><summary>{t('manufacturerDashboard.details')}</summary><dl><div><dt>{t('manufacturerDashboard.average')}</dt><dd>{historical.quoteHours==null?'—':historical.quoteHours.toLocaleString(cerigaLocale())+'h'}</dd></div><div><dt>{t('manufacturerDashboard.firstQc')}</dt><dd>{historical.qcFirstReviewed?percent(historical.qcFirstApproved,historical.qcFirstReviewed):'—'}</dd></div></dl><p>{t('manufacturerDashboard.quoteSamples',{count:historical.quoteSamples})} · {t('manufacturerDashboard.reviewedReports',{count:historical.qcFirstReviewed})}</p><p>{t('manufacturerDashboard.separateMetrics')}</p></details></section>}</div>
      <div id="md-order-finder" hidden={!floorOpen} className="md-order-finder">{floorOpen&&<>
      <section id="factory-floor" tabIndex={-1} className="fh-panel fh-orders ops-section" aria-labelledby="ops-floor">
        <div className="fh-section-head"><h2 id="ops-floor">{t('manufacturerDashboard.orderFinder')}{" "}<span className="fh-count">{data.floorTotal}</span></h2>
          <Link to="/manufacturer/fulfilment">{cerigaTranslate("interface.text_32bcf076743cab8a")}{" "}<ArrowUpRight size={14} /></Link></div>
        <div className="fh-order-toolbar">
          <label className="fh-search"><Search size={15} /><input type="search" aria-label={cerigaTranslate("interface.text_cb52fe65df0efa8a")} maxLength={150}
            placeholder={cerigaTranslate("interface.text_00d8d4ca2c4e7659")} value={filters.search} onChange={event => onChange({ search: event.target.value })} /></label>
          <Filter label={cerigaTranslate("interface.text_de838855e4a6e04e")} value={filters.stage} options={[['all', 'All stages'], ['production', 'Production'],
            ['preparation', 'Preparations'], ['cutting_sewing', 'Cutting & Sewing'], ['finishing', 'Finishing'],
            ['quality', 'Quality check'], ['dispatch', 'Ready to dispatch'], ['shipping', 'Dispatched']]} onChange={value => onChange({ stage: value })} />
          <Filter label={cerigaTranslate("interface.text_e1cb6d30fa3f17ee")} value={filters.due} options={[['all', 'Any date'], ...deadlines, ['unset', 'Date not set'],...(/^\d{4}-\d{2}-\d{2}$/.test(filters.due)?[[filters.due,date(filters.due,timezone)] as const]:[])]} onChange={value => onChange({ due: value })} />
          <Filter label={cerigaTranslate("interface.text_08ee4565a256df6e")} value={filters.staff} options={staffOptions} onChange={value => onChange({ staff: value })} />
          <Filter label={cerigaTranslate("adminOrders.type")} value={filters.type} options={[['all', 'All types'], ['sample', 'Sample'], ['bulk', 'Bulk'], ['repeat_bulk', 'Repeat bulk']]} onChange={value => onChange({ type: value })} />
          <Filter label={cerigaTranslate("interface.text_d60dbba079223254")} value={filters.priority} options={[['all', 'All priorities'], ['overdue', 'Overdue'], ['soon', 'Due soon'], ['delay', 'Reported delay'], ['normal', 'Normal']]} onChange={value => onChange({ priority: value })} />
          <Filter label={cerigaTranslate("interface.text_bec69036aa27e7fa")} value={filters.sort} options={[['deadline', 'Deadline first'], ['newest', 'Newest first'], ['oldest', 'Oldest first']]} onChange={value => onChange({ sort: value })} />
        </div>
        {data.orders.length ? <div className="ops-floor-grid" role="table" aria-label={cerigaTranslate("interface.text_4d9751b10aee22da")}>
          <div className="ops-floor-head" role="row">{['Order / garment','Quantity','Order type','Current stage','Expected completion','Assigned to','Next action'].map(label =>
            <span key={label} role="columnheader">{cerigaTranslateLabel(label)}</span>)}</div>
          {data.orders.map(work => <div role="row" className="ops-floor-row" key={work.id}>
            <div role="cell" className="ops-order-cell">{thumbnail(work.id)}<Link to={orderPath(work.id)}>
              <strong>{work.nickname || work.product}</strong><small>{[orderReference(work.id), work.garment, work.customer_code].filter(Boolean).join(' · ')}</small>
              {work.is_returning && <small>{cerigaTranslate("interface.text_53d33e1899adb463")}</small>}</Link></div>
            <div role="cell" data-label={cerigaTranslateLabel('Quantity')}>{cerigaTranslateLabel(quantity(work))}</div>
            <div role="cell" data-label={cerigaTranslateLabel('Order type')}>{cerigaTranslateLabel(orderType(work))}</div>
            <div role="cell" data-label={cerigaTranslateLabel('Current stage')}>{cerigaTranslateLabel(stage(work))}{work.reported_delay && work.stage === 'production' && <small>{cerigaTranslate("interface.text_582ec231efa6d312")}</small>}</div>
            <div role="cell" data-label={cerigaTranslateLabel('Expected completion')}>{formatCompletion(work)}<small className={work.priority === 'overdue' ? 'ops-urgent' : ''}>{deadlineState(work)}</small></div>
            <div role="cell" data-label={cerigaTranslateLabel('Assigned to')}>{work.staff || cerigaTranslate("adminOrders.unassigned")}</div>
            <div role="cell"><Link to={workPath(work)} className="fh-task-action">{cerigaTranslateLabel(work.action)}<ArrowUpRight size={14} /></Link></div>
          </div>)}
        </div> : <div className="fh-empty ops-empty"><Package size={22} /><h3>{floorFiltered ? cerigaTranslate("common.noOrders") : cerigaTranslate("interface.text_aff3460f7a4e69c5")}</h3>
          <p>{floorFiltered ? cerigaTranslate("interface.text_d8f6f6e3902af01a") : cerigaTranslate("interface.text_66641ade2a653700")}</p></div>}
        <Pages label={cerigaTranslate("interface.text_5e1e5b9e25c53c92")} page={filters.page} total={data.floorTotal} size={12} loading={loading} onChange={value => onChange({ page: value, task_page: filters.task_page })} />
      </section>


      </>}</div>
    </>}
  </div>;
}
