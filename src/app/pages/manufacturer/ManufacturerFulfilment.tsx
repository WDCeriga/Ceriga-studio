import { ManufacturerLoading } from '../../components/manufacturer/ManufacturerLoading';
import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { activeLocale } from '../../i18n/i18n';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowRight, Package, RefreshCw, Search } from 'lucide-react';
import { useFactoryAccess } from '../../contexts/FactoryAccessContext';
import { getSupabase } from '../../lib/supabaseClient';
import { stageLabel } from '../../lib/productionTimeline';
import '../../components/dashboard/manufacturer-dashboard.css';
import '../../components/quality/manufacturer-quality.css';
import '../../components/manufacturer/manufacturer-delivery.css';
import './manufacturer-fulfilment.css';

type Step = 'production' | 'quality' | 'delivery';
type FulfilmentOrder = {
  id: string; name: string; garment: string; quantity: number; status: string;
  qc_status: string; step: Step | 'completed'; stage: string; released_at: string | null;
  expected_completion: string | null; uncertain: boolean | null; needs_review: string | null;
  tracking: string | null;completion_method?:string;
  history: { id: string; kind: string; explanation: string; created_at: string }[];
};
type Board = { total: number; counts: Partial<Record<Step | 'completed', number>> | null; orders: FulfilmentOrder[] };
const steps: { id: Step; label: string }[] = [
  { id: 'production', label: 'Production' },
  { id: 'quality', label: 'Quality check' },
  { id: 'delivery', label: 'Delivery' },
];
const date = (value: string | null) => value
  ? new Date(value).toLocaleDateString(activeLocale(), { day: 'numeric', month: 'short' }) : 'Not scheduled';
function nextAction(order: FulfilmentOrder) {
  if (order.step === 'completed') return order.completion_method==='admin_delivery'?cerigaTranslate('workflow.confirmedDelivery'):order.completion_method==='automatic'?cerigaTranslate('workflow.automaticClosure'):'View completed order';
  if (order.step === 'delivery') return order.status === 'shipping' ? 'Track delivery' : 'Complete handover';
  if (order.step === 'quality') return order.qc_status === 'pending_review' ? 'Waiting for Ceriga to approve the quality check'
    : order.qc_status === 'changes_required' ? 'Update quality check' : 'Submit quality check';
  return order.released_at ? stageLabel(order.stage) : 'Waiting for production authorisation';
}

export function ManufacturerFulfilment() {
  

  const { t, label: translateLabel } = useCerigaTranslation();
  const { access, ready } = useFactoryAccess();
  const [storedBoard, setBoard] = useState<Board | null>(null);
  const [loadedQuery,setLoadedQuery]=useState('');
  const [search, setSearch] = useState('');
  const [params, setParams] = useSearchParams();
  const requestedFilter = params.get('step');
  const filter = requestedFilter && ['production', 'quality', 'delivery', 'dispatch', 'completed'].includes(requestedFilter) ? requestedFilter : 'active';
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [filter]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const generation = useRef(0);
  const scope = access?.factoryId;
  const queryKey=JSON.stringify([scope,search.trim(),filter,page]);
  const board=loadedQuery===queryKey?storedBoard:null;
  const previousQuery=useRef('');
  useEffect(() => {
    const version = ++generation.current;
    let inFlight = false;
    if(previousQuery.current!==queryKey){setBoard(null);previousQuery.current=queryKey;}
    setError('');setLoading(true);
    if (!ready) return;
    const load = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const { data, error: failure } = await getSupabase().rpc('factory_fulfilment_board', {
          p_search: search.trim(), p_filter: filter, p_page: page,
        });
        if (failure) throw new Error(failure.message);
        if (generation.current === version) { setLoadedQuery(queryKey); setBoard(data); setError(''); }
      } catch (cause) {
        if (generation.current === version) setError(cause instanceof Error ? cause.message : cerigaTranslate("interface.text_0e64c0a875bbc97c"));
      } finally {
        inFlight = false;
        if (generation.current === version) setLoading(false);
      }
    };
    const debounce = search.trim()?window.setTimeout(() => void load(), 200):undefined;
    if(!search.trim())void load();
    const refresh = () => { if (document.visibilityState === 'visible') void load(); };
    const timer = window.setInterval(refresh, 15000);
    const events = ['focus', 'ceriga-orders-updated', 'ceriga-qc-updated', 'ceriga-production-timeline'];
    events.forEach(event => window.addEventListener(event, refresh));
    return () => {
      generation.current++; clearTimeout(debounce); clearInterval(timer);
      events.forEach(event => window.removeEventListener(event, refresh));
    };
  }, [ready, scope, search, filter, page, retry]);

  const refresh = useCallback(() => setRetry(value => value + 1), []);

  return <div className="factory-home manufacturer-quality-page manufacturer-delivery-page fulfilment" aria-busy={loading}>
    <div className="fh-topline"><span className="fh-eyebrow">{cerigaTranslate("interface.text_4589592ebde7924c")}</span>
      <div className="ful-toolbar">{access?.permissions.includes('settings') &&
        <Link className="ful-secondary" to="/manufacturer/settings/production-timeline">{cerigaTranslate("interface.text_49ddfbe50dbaf2c5")}</Link>}
        <button type="button" className="ful-secondary" disabled={loading} onClick={refresh}><RefreshCw size={14}/>{cerigaTranslate("common.refresh")}</button></div></div>
    <header className="fh-heading"><div>
      <h1>{filter === 'dispatch' ? cerigaTranslate("interface.text_3dbb0f62af23c873") : t('nav.fulfilment')}<span>.</span></h1>
      <p>{cerigaTranslate("interface.text_d9a669dcc6042c49")}</p>
    </div></header>
    {!board&&loading&&!error&&<ManufacturerLoading/>}
    {error && <div role="alert" className="fh-error"><span>{cerigaTranslateLabel(error)}</span><button onClick={refresh}>{cerigaTranslate("common.retry")}</button></div>}

    <>
      <nav className="ful-tabs" aria-label={cerigaTranslate("interface.text_289b49d6b78a33ee")}>
        {[{id:'active',label:'All active'},...steps,{id:'completed',label:'Completed'}].map(step =>
          <button key={step.id} type="button" aria-pressed={filter === step.id} onClick={() => { setParams(step.id === 'active' ? {} : { step: step.id }); setPage(0); }}>
            {cerigaTranslateLabel(translateLabel(step.label))}{step.id !== 'active' && <span>{board?.counts?.[step.id as Step | 'completed'] ?? (board?0:'—')}</span>}
          </button>)}
      </nav>
      <label className="ful-search"><Search size={16}/><input type="search" maxLength={150} value={search}
        placeholder={cerigaTranslate("interface.text_ac21243b529c9725")} aria-label={cerigaTranslate("interface.text_a3c4adf95a8d247b")}
        onChange={event => { setSearch(event.target.value); setPage(0); }}/></label>
      {board && !error && <section className="ful-list" aria-label={cerigaTranslate("interface.text_640d3ab1ee9719ad")}>
        {board.orders.map(row => <Link className="ful-order" key={row.id} to={'/manufacturer/orders/' + row.id}>
          <span className="ful-order-icon"><Package size={20}/></span>
          <div className="ful-order-title"><strong>{row.name}</strong><small>{row.garment} · {row.quantity || '—'}{" "}{cerigaTranslate("interface.text_4b708fe6094206c0")}{row.id.slice(0,8)}</small></div>
          <div className="ful-order-stage"><strong>{cerigaTranslateLabel(nextAction(row))}</strong><small>{row.step === 'production'
            ? row.uncertain ? cerigaTranslate("interface.text_b43320aa0dd609ca") : cerigaTranslate("interface.text_4f2fe2210beca605",{value0:(date(row.expected_completion))})
            : row.qc_status === 'changes_required' ? cerigaTranslate("interface.text_e6d91c2b497b48a1") : row.step === 'delivery' ? row.tracking || cerigaTranslate("interface.text_1ab4a5d269b2c8ae") : steps.find(step => step.id === row.step)?.label || cerigaTranslate("orders.completed")}</small></div>
          <ArrowRight size={16}/>
        </Link>)}
        {!board.orders.length && <div className="ful-empty"><Package size={24}/><h2>{search ? cerigaTranslate("common.noOrders") : cerigaTranslate("interface.text_c77bb70d2adbc98d")}</h2><p>{cerigaTranslate("interface.text_edbefc0af06140e1")}</p></div>}
      </section>}
      {board && board.total > 30 && <footer className="ful-pagination"><span>{board.total}{" "}{cerigaTranslate("interface.text_344c6ba453f98b4b")}{" "}{page + 1}</span>
        <button className="ful-secondary" disabled={page === 0 || loading} onClick={() => setPage(value => value - 1)}>{cerigaTranslate("common.previous")}</button>
        <button className="ful-secondary" disabled={(page + 1) * 30 >= board.total || loading} onClick={() => setPage(value => value + 1)}>{cerigaTranslate("common.next")}</button></footer>}
    </>
  </div>;
}
