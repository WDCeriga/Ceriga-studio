import { ManufacturerLoading } from '../../components/manufacturer/ManufacturerLoading';
import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { AssignedOrderDetails } from '../../components/manufacturer/AssignedOrderDetails';
import { useAssignedOrders } from '../../components/manufacturer/AssignedOrdersInbox';
import { ManufacturerOrdersView } from '../../components/manufacturer/ManufacturerOrdersView';
import { loadFactoryQuoteWorkspace, type FactoryQuoteWorkspace } from '../../lib/manufacturerQuote';
import '../../components/manufacturer/manufacturer-quotes-redesign.css';
import '../../components/dashboard/manufacturer-dashboard.css';

export function ManufacturerQuotations() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const queued = params.get('mode') === 'queue';
  return <QuotationQueue key={id ?? (queued ? 'queue' : 'list')} startId={id} queued={queued} params={params} />;
}

function QuotationQueue({ startId, queued, params }: { startId?: string; queued: boolean; params: URLSearchParams }) {
  useCerigaTranslation();

  const navigate = useNavigate();
  const { orders, loading, error, permissions, onRefresh, factoryId } = useAssignedOrders(true);
  const [finished, setFinished] = useState<string[]>([]);
  const [feedback, setFeedback] = useState('');
  const [activeId, setActiveId] = useState<string | undefined>(startId);
  const [workspace, setWorkspace] = useState<{factoryId:string;data:FactoryQuoteWorkspace}>();
  const [workspaceError, setWorkspaceError] = useState('');
  const [workspaceRefresh,setWorkspaceRefresh]=useState(0);
  const refresh=()=>{setWorkspaceRefresh(value=>value+1);onRefresh();};
  useEffect(()=>{setFinished([]);setFeedback('');setActiveId(startId);setWorkspaceError('');},[factoryId]);
  const revision = orders.map(order=>order.id+':'+order.quotedAt+':'+order.factoryStatus).join('|');
  useEffect(()=>{
    if(!factoryId||!permissions.includes('quote'))return;
    let current=true;
    void loadFactoryQuoteWorkspace().then(data=>{if(current){setWorkspace({factoryId,data});setWorkspaceError('');}})
      .catch(cause=>{if(current){setWorkspace(undefined);setWorkspaceError(cause.message);}});
    return()=>{current=false;};
  },[factoryId,revision,permissions.join(','),workspaceRefresh]);
  const metadata=workspace?.factoryId===factoryId?workspace?.data:undefined;
  const pending = orders.filter(order =>
    ['submitted', 'awaiting_payment'].includes(order.status) &&
    ['new', 'reviewing', 'clarifying'].includes(order.factoryStatus ?? 'new') &&
    !finished.includes(order.id),
  ).sort((a, b) => (a.dueQuoteBy || '9999').localeCompare(b.dueQuoteBy || '9999')||a.id.localeCompare(b.id));
  useEffect(()=>{if(queued&&!activeId&&pending[0])setActiveId(pending[0].id);},[queued,activeId,pending[0]?.id]);
  const listParams = new URLSearchParams(params);
  listParams.delete('mode');
  const quoteBack = '/manufacturer/quotations' + (listParams.size ? '?' + listParams.toString() : '');
  if (!startId && !queued && permissions.includes('quote')) {
    return <>{workspaceError&&<p className="fq-error" role="alert">{cerigaTranslateLabel(workspaceError)}</p>}<ManufacturerOrdersView orders={orders} loading={loading} error={error} permissions={permissions}
      onRefresh={refresh} quotationOnly quoteFilters={params} canStartQueue={pending.length > 0} draftIds={metadata?.drafts.map(draft=>draft.orderId)}/></>;
  }
  const selected = !finished.length && startId ? orders.find(order => order.id === startId) : undefined;
  const current = startId && !finished.length ? selected : activeId ? orders.find(order=>order.id===activeId) : pending[0];
  const remaining = pending.filter(order => order.id !== current?.id);
  const advance = (message: string) => {
    if (!current) return;
    if (!queued || remaining.length === 0) {
      toast.success(cerigaTranslateLabel(message));
      void navigate(quoteBack, { replace: true });
      return;
    }
    setFinished(previous => previous.includes(current.id) ? previous : [...previous, current.id]);
    setActiveId(remaining[0].id);
    setFeedback(message);
  };

  if (!loading && !error && permissions.includes('quote') && current) {
    return <AssignedOrderDetails key={current.id} id={current.id} quotationOnly focusRequests={params.get('section')==='requests'}
        quoteBack={quoteBack}
        initialQuoteStep={params.get('step')==='build'||metadata?.drafts.some(draft=>draft.orderId===current.id)?'build':current.factoryStatus==='quoted'?(metadata?.terms.some(term=>term.orderId===current.id)?'review':'build'):'brief'}
        quoteTerms={metadata?.terms.find(term=>term.orderId===current.id)} quoteToday={metadata?.today}
        quoteList={[current,...remaining]} workspaceError={workspaceError}
        queue={queued ? { remaining: remaining.length, feedback } : undefined}
        onSkip={queued ? () => advance('Skipped for now. The order is still available in Quotes.') : undefined}
        onResolved={advance}/>;
  }

  return <div className="factory-home factory-quotes-redesign">
    <Link to={queued || startId ? quoteBack : '/manufacturer/orders'}>← {queued || startId ? cerigaTranslate("interface.text_a5ff5d3d356ac348") : cerigaTranslate("orders.back")}</Link>
    <header className="fh-heading"><div><h1>{cerigaTranslate("manufacturerOrders.quoteAction")}<span>.</span></h1></div></header>
    {feedback && <p role="status">{cerigaTranslateLabel(feedback)}</p>}
    {loading ? <ManufacturerLoading/> : error
      ? <div className="fh-error" role="alert"><span>{cerigaTranslateLabel(error)}</span><button type="button" onClick={onRefresh}>{cerigaTranslate("common.retry")}</button></div>
      : <p>{!permissions.includes('quote') ? cerigaTranslate("interface.text_409117a94eb2e3ee")
        : startId && !finished.length ? cerigaTranslate("interface.text_1959cd62a623644a")
        : finished.length ? cerigaTranslate("interface.text_885db0dc11bc31cc") : cerigaTranslate("interface.text_ac0d647fc211abd0")}</p>}
  </div>;
}
