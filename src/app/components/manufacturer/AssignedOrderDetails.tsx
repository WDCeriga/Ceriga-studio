import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import{useFactoryAccess}from '../../contexts/FactoryAccessContext';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { getOrder } from '../../lib/ordersDb';
import { fetchComparisonRequests } from '../../lib/manufacturerQuote';
import { ManufacturerQuoteWorkspace, type QuoteStep } from './ManufacturerQuoteWorkspace';
import type { FactoryQuoteTerms } from '../../lib/manufacturerQuote';
import { ManufacturerOrderDetailsView } from './ManufacturerOrderDetailsView';
import './manufacturer-quotations.css';
import type { UserOrder } from '../../data/userOrders';

export function AssignedOrderDetails({ id, quotationOnly = false, queue, onSkip, onResolved, quoteBack,initialQuoteStep,quoteTerms,quoteToday,quoteList,workspaceError,focusRequests=false }: {
  id: string; quotationOnly?: boolean; queue?: { remaining: number; feedback: string }; onSkip?: () => void; onResolved?: (result: string) => void; quoteBack?: string; initialQuoteStep?:QuoteStep; quoteTerms?:FactoryQuoteTerms; quoteToday?:string; quoteList?:UserOrder[]; workspaceError?:string;focusRequests?:boolean;
}) {
  useCerigaTranslation();

  const{access}=useFactoryAccess();
  const [order, setOrder] = useState<UserOrder | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [comparison, setComparison] = useState(false);
  useEffect(() => {
    let current = true;
    setLoading(true); setError(''); setOrder(null);
    let inFlight=false;
    const load=async()=>{if(inFlight)return;inFlight=true;try{
      const comparisonOrder = quotationOnly ? (await fetchComparisonRequests(id))[0] : undefined;
      const row= comparisonOrder ?? await getOrder(id);
      if(current){if(row&&access?.factoryId&&row.assignedManufacturerId!==access.factoryId)throw new Error("This order is not assigned to the selected factory");setComparison(Boolean(comparisonOrder));setOrder(row);setError(row?'':cerigaTranslate("interface.text_be53a35658cceb8e"));}
    }catch(cause){if(current)setError(cause instanceof Error?cause.message:cerigaTranslate("interface.text_8b7f55320d269f45"));}finally{inFlight=false;if(current)setLoading(false);}};
    void load();const refresh=()=>{if(document.visibilityState==='visible')void load();};const timer=setInterval(refresh,10000);window.addEventListener('focus',refresh);window.addEventListener('ceriga-orders-updated',refresh);
    return()=>{current=false;clearInterval(timer);window.removeEventListener('focus',refresh);window.removeEventListener('ceriga-orders-updated',refresh);};
  }, [id,access?.factoryId,quotationOnly]);
  if (quotationOnly) return <div>
    {!order&&<Link to={quoteBack??'/manufacturer/quotations'}>← {cerigaTranslate('interface.text_a5ff5d3d356ac348')}</Link>}
    {loading&&<p role="status">{cerigaTranslate('interface.text_a1bc723f72a4a31d')}</p>}
    {error&&<p role="alert">{cerigaTranslateLabel(error)}</p>}
    {order&&access?.factoryId&&<ManufacturerQuoteWorkspace key={access.factoryId+':'+order.id} order={order} factoryId={access.factoryId} permissions={access.permissions} comparison={comparison} quoteBack={quoteBack} queue={queue} onSkip={onSkip} initialStep={initialQuoteStep} terms={quoteTerms} today={quoteToday} quoteList={quoteList} workspaceError={workspaceError} focusRequests={focusRequests}
      onRejected={reason=>{setOrder(previous=>previous?{...previous,factoryStatus:'rejected',factoryRejectReason:reason}:previous);onResolved?.('Quotation request declined.');}}
      onSubmitted={tiers=>{setOrder(previous=>previous?{...previous,manufacturerQuote:tiers,factoryStatus:'quoted',factoryRejectReason:undefined,quotedAt:new Date().toISOString()}:previous);onResolved?.('Quotation sent to Ceriga for review.');}}/>}
  </div>;
  return <div>
    {loading && <p role="status">{cerigaTranslate('interface.text_5a5f7fb48c3b602b')}</p>}
    {error && <p role="alert" className="text-sm text-red-700">{cerigaTranslateLabel(error)}</p>}
    {order && access?.factoryId && order.assignedManufacturerId === access.factoryId && <ManufacturerOrderDetailsView key={access.factoryId + ':' + order.id + ':' + focusRequests} focusRequests={focusRequests} order={order} factoryId={access.factoryId} permissions={access.permissions}/>}
  </div>;
}
