import { BackButton } from '../ui/BackButton';
import { ManufacturerLoading } from './ManufacturerLoading';
import { useEffect, useRef, useState } from 'react';
import { useCerigaTranslation, activeLocale } from '../../i18n/i18n';
import { customerQuoteOptions } from '../../data/customerQuoteOptions';
import type { UserOrder } from '../../data/userOrders';
import type { ManufacturerQuoteTierRow } from '../../lib/ordersDb';
import type { FactoryQuotePreview, FactoryQuoteTerms } from '../../lib/manufacturerQuote';
import { formatMoney } from '../../lib/currency';
import { orderReference } from '../../lib/factoryOrderHistory';
import { ManufacturerQuoteForm } from './ManufacturerQuoteForm';
import {ManufacturerOrderDetailsView} from './ManufacturerOrderDetailsView';
import { OrderCommunication } from '../orders/OrderCommunication';
import './manufacturer-quotes-redesign.css';

export type QuoteStep = 'brief' | 'build' | 'review';
export function ManufacturerQuoteWorkspace({order,factoryId,permissions,comparison,quoteBack,queue,onSkip,onSubmitted,onRejected,initialStep='build',terms,today,quoteList=[],workspaceError,focusRequests=false}: {
  order:UserOrder;factoryId:string;permissions:string[];comparison:boolean;quoteBack?:string;
  queue?:{remaining:number;feedback:string};onSkip?:()=>void;onSubmitted:(tiers:ManufacturerQuoteTierRow[])=>void;onRejected:(reason:string)=>void;
  initialStep?:QuoteStep;terms?:FactoryQuoteTerms;today?:string;quoteList?:UserOrder[];workspaceError?:string;focusRequests?:boolean;
}){
  const {t,label}=useCerigaTranslation();
  const [step,setStep]=useState<QuoteStep>(order.manufacturerQuote?.length?'review':initialStep==='brief'?'build':initialStep),[preview,setPreview]=useState<FactoryQuotePreview>();
  const [references,setReferences]=useState(false);
  const [busy,setBusy]=useState(false);
  const [draftReady,setDraftReady]=useState(!permissions.includes('quote'));
  const restored=useRef(false);
  const heading=useRef<HTMLHeadingElement>(null);
  const requests=useRef<HTMLDetailsElement>(null);
  useEffect(()=>{if(focusRequests&&permissions.includes('messages')){requests.current?.scrollIntoView({block:'center'});requests.current?.focus();}},[focusRequests,order.id]);
  const formId='factory-quote-'+order.id;
  const options=customerQuoteOptions(order);
  const date=(value?:string)=>value&&Number.isFinite(Date.parse(value))?new Date(value.length===10?value+'T12:00:00':value).toLocaleDateString(activeLocale(),{day:'numeric',month:'short',year:'numeric'}):t('manufacturerOrders.notRecorded');
  const canQuote=permissions.includes('quote')&&['submitted','awaiting_payment'].includes(order.status)&&['new','reviewing','clarifying','quoted'].includes(order.factoryStatus??'new');
  useEffect(()=>{if(!focusRequests)heading.current?.focus();},[order.id,focusRequests]);
  useEffect(()=>{if(initialStep==='build')setStep(current=>current==='brief'?'build':current);},[initialStep]);
  return <div className="manufacturer-quote-detail factory-quote-workspace">
    <nav className="fq-back"><BackButton to={quoteBack??'/manufacturer/quotations'}>{t('nav.quotes')} / {orderReference(order.id)}</BackButton>{queue&&<span>{t('manufacturerQuotes.remaining',{count:queue.remaining})}</span>}</nav>
    <header className="fq-heading"><div><h1 ref={heading} tabIndex={-1}>{order.productName}</h1><div className="fq-order-meta"><span>{label(order.factoryStatus==='clarifying'?t('manufacturerQuotes.revision'):order.factoryStatus==='quoted'?t('manufacturerQuotes.submitted'):t(step==='brief'?'manufacturerQuotes.newRequest':'manufacturerQuotes.draft'))}</span><small>{orderReference(order.id)}</small></div></div>
      {canQuote&&draftReady&&<div className="fq-heading-actions">{step==='brief'&&onSkip&&<button type="button" className="fq-outline" onClick={onSkip}>{t('manufacturerQuotes.skip')}</button>}{step==='brief'?<button type="button" className="fq-primary" onClick={()=>setStep('build')}>{t('manufacturerQuotes.startQuote')}</button>
        :<button type="submit" form={formId} disabled={busy} className="fq-primary">{busy?t('common.saving'):t(step==='review'?'manufacturerQuotes.sendQuote':'manufacturerQuotes.reviewQuote')}</button>}</div>}
    </header>
    {workspaceError&&<p className="fq-error" role="alert">{label(workspaceError)}</p>}
    {queue?.feedback&&<p className="fq-feedback" role="status">{label(queue.feedback)}</p>}
    {!draftReady&&<ManufacturerLoading/>}
    <div className="fq-columns" hidden={!draftReady}><div className="fq-main">
      {step==='brief'&&<><section className="fq-card"><h2>{t('manufacturerQuotes.requestSummary')}</h2><dl className="fq-spec-grid"><div><dt>{t('adminOrders.order')}</dt><dd>{orderReference(order.id)}</dd></div><div><dt>{t('orders.quantity')}</dt><dd>{options.length?options.map(option=>label(option.label)+' · '+t('adminOrders.units',{count:option.quantity})).join(' / '):t('manufacturerOrders.unspecified')}</dd></div><div><dt>{t('adminOrders.garment')}</dt><dd>{label(order.garmentType)}</dd></div><div><dt>{t('manufacturerQuotes.fabric')}</dt><dd>{order.specifications?.fabricType??t('manufacturerOrders.notRecorded')}</dd></div></dl>
        {order.factoryRejectReason&&<p className="fq-revision-note">{order.factoryRejectReason}</p>}
      </section></>}
      <div hidden={step==='brief'}>{permissions.includes('quote')&&<ManufacturerQuoteForm key={factoryId+':'+order.id} order={order} comparison={comparison} appearance="figma" formId={formId} phase={step==='review'?'review':'build'} onReview={()=>setStep('review')} onEdit={()=>setStep('build')} onPreview={setPreview} onBusy={setBusy} initialTerms={terms} today={today} onDraftRestored={complete=>{if(!restored.current){restored.current=true;if(complete)setStep('review');setDraftReady(true);}}} onSkip={onSkip} onSubmitted={onSubmitted} onRejected={onRejected}/>}</div>
      <details className="fq-card fq-reference fq-order-details" open={references} onToggle={event=>setReferences(event.currentTarget.open)}><summary>{t('manufacturerOrderDetails.details')}</summary>
        {references&&<ManufacturerOrderDetailsView key={factoryId+':'+order.id} order={order} factoryId={factoryId} permissions={permissions} embedded quotationComparison={comparison}/>}
      </details>
    </div><aside className="fq-sidebar">
      {step==='brief'?<section className="fq-card"><h2>{t('manufacturerQuotes.datesDelivery')}</h2><dl className="fq-spec-grid"><div><dt>{t('manufacturerOrders.due')}</dt><dd>{date(order.dueQuoteBy)}</dd></div><div><dt>{t('manufacturerQuotes.shipTo')}</dt><dd>{order.delivery?.country??t('manufacturerOrders.notRecorded')}</dd></div></dl></section>
        :<section className="fq-card"><h2>{t('manufacturerQuotes.quoteSummary')}</h2>{preview?.options.map(option=><div key={option.id} className="fq-summary-row"><span>{label(option.label)}</span><strong>{option.unitCents!=null&&option.shippingCents!=null&&preview.currency===preview.shippingCurrency?formatMoney(option.unitCents*option.quantity+option.shippingCents,preview.currency):'—'}</strong></div>)}
          {preview&&preview.currency!==preview.shippingCurrency&&<p>{t('manufacturerQuotes.separateCurrencies')}</p>}
          <p>{t('manufacturerQuotes.shippingIncluded')}</p><p>{t('manufacturerQuotes.reviewedByCeriga')}</p>
          {preview?.validUntil&&<p>{t('manufacturerQuotes.validUntil')}: {date(preview.validUntil)}</p>}
        </section>}
      {permissions.includes('messages')&&<details ref={requests} tabIndex={-1} className="fq-card fq-requests manufacturer-conversation-toggle" open={focusRequests}><summary>{t('messages.questions')}</summary><OrderCommunication orderId={order.id} scope="manufacturer" quotationSubmitted={Boolean(order.quotedAt||order.manufacturerQuote?.length)} hideTitle/></details>}
      {quoteList.length>0&&<section className="fq-card fq-next-list"><h2>{t('manufacturerQuotes.quoteList')}</h2><p>{t('manufacturerQuotes.dueSoonest')}</p><ol>{quoteList.slice(0,4).map(item=><li key={item.id} aria-current={item.id===order.id?'step':undefined}><strong>{item.productName}</strong><small>{orderReference(item.id)} · {date(item.dueQuoteBy)}</small></li>)}</ol><p>{t('manufacturerQuotes.nextAfterSubmit')}</p></section>}
    </aside></div>
  </div>;
}
