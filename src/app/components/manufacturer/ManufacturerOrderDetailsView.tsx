import { BackButton } from '../ui/BackButton';
import type {SpecificationUnits} from '../../lib/specificationUnits';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router';
import { ArrowUpRight, ImageOff } from 'lucide-react';
import type { UserOrder } from '../../data/userOrders';
import { ORDER_SIZE_KEYS } from '../../data/builderSteps';
import { activeLocale, useCerigaTranslation } from '../../i18n/i18n';
import { getSupabase } from '../../lib/supabaseClient';
import { manufacturerOrderState } from '../../lib/manufacturerOrderView';
import { manufacturerOrderDestination } from '../../lib/manufacturerOrderDetails';
import { orderReference, runLabels, stageLabels, useFactoryHistory, type OrderHistory } from '../../lib/factoryOrderHistory';
import { FactoryOrderHistoryPanel } from './FactoryOrderHistoryPanel';
import { FactoryOrderDocuments } from './FactoryOrderDocuments';
import { OrderCommunication } from '../orders/OrderCommunication';
import {OrderSpecificationDetails} from './OrderSpecificationDetails';
import './manufacturer-order-details.css';

type Tab = 'overview' | 'measurements' | 'materials' | 'artwork' | 'files';
export type Asset = { id: string; type: string; role?:string; position?:number; extension?:string;view?:'front'|'back'|null };
const tabs: Tab[] = ['overview', 'measurements', 'materials', 'artwork', 'files'];
const formatDate = (value?: string | null) => value && Number.isFinite(Date.parse(value))
  ? new Intl.DateTimeFormat(activeLocale(), { dateStyle: 'medium' }).format(new Date(value.length === 10 ? value + 'T12:00:00' : value)) : '—';

export function ApprovedImage({ orderId, factoryId, asset }: { orderId: string; factoryId: string; asset: Asset }) {
  const { t } = useCerigaTranslation();
  const identity=JSON.stringify([orderId,factoryId,asset.id]);
  const [loadedIdentity,setLoadedIdentity]=useState('');
  const [storedUrl, setUrl] = useState(''), [failed, setFailed] = useState(false);
  const url=loadedIdentity===identity?storedUrl:'';
  useEffect(() => {
    let active = true, objectUrl: string | undefined;
    setUrl(''); setFailed(false);
    void getSupabase().functions.invoke('factory-order-document', { body: { orderId, factoryId, documentId: asset.id } })
      .then(({ data, error, response }) => {
        if (!active) return;
        const type = response?.headers.get('x-ceriga-file-type');
        if (error || !(data instanceof Blob) || !type || !['image/png', 'image/jpeg', 'image/webp'].includes(type)) { setFailed(true); return; }
        objectUrl = URL.createObjectURL(data.slice(0, data.size, type)); setLoadedIdentity(identity);setUrl(objectUrl);
      }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [orderId, factoryId, asset.id]);
  return <div className="mod-image">{url ? <img key={url} src={url} alt={t('manufacturerOrderDetails.approvedImage')} onError={() => { setUrl(''); setFailed(true); }}/>
    : <p role="status">{t(failed ? 'manufacturerOrderDetails.imageUnavailable' : 'manufacturerOrderDetails.loadingImage')}</p>}</div>;
}

export function ManufacturerOrderDetailsView({ order, factoryId, permissions, embedded = false, quotationComparison = false, focusRequests = false }: { order: UserOrder; factoryId: string; permissions: string[]; embedded?:boolean; quotationComparison?:boolean;focusRequests?:boolean }) {
  const { t, label } = useCerigaTranslation();
  const [tab, setTab] = useState<Tab>(focusRequests && !embedded && permissions.includes('messages')?'files':'overview'), [filesVisited, setFilesVisited] = useState(focusRequests && !embedded && permissions.includes('messages'));
  const [composeRequest, setComposeRequest] = useState(0);
  const [pdfBusy, setPdfBusy] = useState(false), [pdfError, setPdfError] = useState('');
  const pdfLock = useRef(false), tabList = useRef<HTMLDivElement>(null);
  const units=useFactoryHistory<{data:SpecificationUnits}>('factory_settings_hub',{p_section:'units',p_factory:factoryId},factoryId);
  const { data: history, error: historyError, loading: historyLoading, refresh: refreshHistory } = useFactoryHistory<OrderHistory>(
    'factory_order_history_detail', { p_order: order.id }, order.kind === 'production' && !quotationComparison ? factoryId : undefined);
  const { data: assets, error: assetsError, loading: assetsLoading, refresh: refreshAssets } = useFactoryHistory<Asset[]>(
    'factory_order_detail_assets', { p_order: order.id }, factoryId);
  const destination = manufacturerOrderDestination(order, permissions), state = manufacturerOrderState(order);
  const stageText = history?.order.order_group === 'quality' ? 'Quality control'
    : state.group === 'production' && history?.order.stage ? stageLabels[history.order.stage] ?? state.label : state.label;
  // Production specifications must come from the server-selected approved history version.
  const specs: Record<string, unknown> = order.kind === 'production' && !quotationComparison ? history?.specification ?? {} : order.specifications ?? {};
  const pdf = assets?.find(asset => asset.type === 'application/pdf');
  const garmentViews = (['front','back'] as const).map(view=>({view,asset:assets?.find(asset=>asset.role==='mockup'&&['image/png','image/jpeg','image/webp'].includes(asset.type)&&(asset.view===view||(view==='front'&&!asset.view)))}));
  const selected = order.priceOptions?.find(option => option.id === order.selectedPriceOptionId);
  const requestedLines = order.orderQuantities ? [order.orderQuantities.sample, ...order.orderQuantities.bulkRuns].filter(Boolean) : [];
  const summary = selected ? t('adminOrders.units', { count: selected.totalUnits }) : order.quoteRequest?.quantity
    || (history?.order.run_type === 'options' ? t('manufacturerOrderDetails.quantityOptions') : undefined);
  useEffect(()=>{if(focusRequests&&!embedded&&permissions.includes('messages'))requestAnimationFrame(()=>document.getElementById('customer-communication')?.scrollIntoView({block:'center'}));},[focusRequests,embedded,order.id,permissions.join('|')]);
  const go = (next: Tab, focus = false) => {
    setTab(next); if (next === 'files') setFilesVisited(true);
    if (focus) requestAnimationFrame(() => tabList.current?.querySelector<HTMLButtonElement>('[data-tab="' + next + '"]')?.focus());
  };
  const keyboard = (event: KeyboardEvent<HTMLButtonElement>, current: Tab) => {
    const index = tabs.indexOf(current);
    const next = event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs[tabs.length - 1]
      : event.key === 'ArrowRight' ? tabs[(index + 1) % tabs.length] : event.key === 'ArrowLeft' ? tabs[(index + tabs.length - 1) % tabs.length] : null;
    if (next) { event.preventDefault(); go(next, true); }
  };
  const viewPdf = async () => {
    if (!pdf || pdfLock.current) return;
    pdfLock.current = true; setPdfBusy(true); setPdfError('');
    try {
      const result = await getSupabase().functions.invoke('factory-order-document', { body: { orderId: order.id, factoryId, documentId: pdf.id } });
      if (result.error || !(result.data instanceof Blob) || result.response?.headers.get('x-ceriga-file-type') !== 'application/pdf') throw Error();
      const url = URL.createObjectURL(result.data.slice(0, result.data.size, 'application/pdf'));
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'ceriga-specification.pdf'; anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch { setPdfError(t('manufacturerOrderDetails.fileUnavailable')); }
    finally { pdfLock.current = false; setPdfBusy(false); }
  };

  return <div className="manufacturer-order-details">
    {!embedded&&<><BackButton to="/manufacturer/orders">{t('nav.orders')}</BackButton>
    <header className="mod-heading"><div><h1>{order.productName}</h1><div className="mod-subtitle"><span>{history?.order.customer_code ?? orderReference(order.id)}</span><span>{label(selected?.label ?? order.garmentType)}</span><span className="mod-status">{label(stageText)}</span></div></div>
      <div className="mod-heading-actions">{pdf && <button type="button" disabled={pdfBusy} onClick={() => void viewPdf()}>{t(pdfBusy ? 'common.loading' : 'manufacturerOrderDetails.viewPdf')}</button>}
        {destination && <Link className="mod-primary" to={destination.href}>{t('manufacturerOrderDetails.open' + (destination.kind === 'quote' ? 'Quote' : 'Fulfilment'))}<ArrowUpRight size={14} aria-hidden/></Link>}</div>
    </header></>}
    {pdfError && <p role="alert" className="mod-error">{pdfError}</p>}
    <div ref={tabList} className="mod-tabs" role="tablist" aria-label={t('manufacturerOrderDetails.details')}>
      {tabs.map(item => <button key={item} data-tab={item} type="button" role="tab" id={'mod-tab-' + item} aria-selected={tab === item} aria-controls={'mod-panel-' + item} tabIndex={tab === item ? 0 : -1} onClick={() => go(item)} onKeyDown={event => keyboard(event, item)}>{embedded&&item==='files'?label('Files'):t('manufacturerOrderDetails.' + item)}</button>)}
    </div>
    {order.kind==='production'&&!quotationComparison&&!history&&(historyError?<p role="alert" className="mod-error">{t('manufacturerOrderDetails.historyUnavailable')} <button type="button" onClick={refreshHistory}>{t('common.retry')}</button></p>:historyLoading&&<p role="status" className="mod-muted">{t('manufacturerOrderDetails.loadingHistory')}</p>)}
    <div role="tabpanel" id="mod-panel-overview" aria-labelledby="mod-tab-overview" hidden={tab !== 'overview'}>
      <div className="mod-grid"><section className="mod-card"><h2>{t('manufacturerOrderDetails.garmentOverview')}</h2>
        {assetsError ? <p role="alert" className="mod-error">{t('manufacturerOrderDetails.assetsUnavailable')} <button type="button" onClick={refreshAssets}>{t('common.retry')}</button></p>
          : assetsLoading ? <div className="mod-image"><p role="status">{t('manufacturerOrderDetails.loadingImage')}</p></div>
          : <div className="mod-images mod-image-pair">{garmentViews.map(({view,asset})=><figure className="mod-garment-view" key={view}><figcaption>{t('garmentViews.'+view)}</figcaption>{asset?<ApprovedImage key={factoryId+':'+order.id+':'+asset.id} orderId={order.id} factoryId={factoryId} asset={asset}/>:<div className="mod-image"><ImageOff size={24} aria-hidden/><p>{t('garmentViews.missing'+(view==='front'?'Front':'Back'))}</p></div>}</figure>)}</div>}
      </section>
      <section className="mod-card"><h2>{t('manufacturerOrderDetails.summary')}</h2><dl className="mod-specs"><div><dt>{t('orders.status')}</dt><dd>{label(stageText)}</dd></div><div><dt>{t('manufacturerOrderDetails.dueDate')}</dt><dd>{formatDate(history?.order.due_date ?? (state.group === 'quotation' ? order.dueQuoteBy : undefined))}</dd></div><div><dt>{t('adminOrders.type')}</dt><dd>{selected ? label(selected.label) : history ? label(runLabels[history.order.run_type] ?? history.order.run_type) : t(order.kind === 'tech-pack' ? 'adminOrders.techpack' : 'nav.production')}</dd></div><div><dt>{t('orders.quantity')}</dt><dd>{summary ?? (history?.order.units ? t('adminOrders.units', { count: Number(history.order.units) }) : t('manufacturerOrderDetails.notRecorded'))}</dd></div></dl>
        {order.productionReleasedAt && <p className="mod-release">{t(order.manufacturerSubmittedAt ? 'interface.text_4540cd56491a455d' : 'interface.text_06b6ad254e81b4eb')}</p>}
        {history && <p className="mod-muted mod-version">{t('manufacturerOrderDetails.version', { version: history.version })}</p>}
        {!embedded && history && <FactoryOrderHistoryPanel orderId={order.id} factoryId={factoryId} history={history} view="identity"/>}
      </section>
      {units.error&&<p role="alert">{t('settingsHub.unitError')} <button type="button" onClick={units.refresh}>{t('common.retry')}</button></p>}
      <section className="mod-card"><h2>{t('manufacturerOrderDetails.specifications')}</h2>{<OrderSpecificationDetails specs={specs} units={units.data?.data} section="overview"/>}</section>
      <section className="mod-card"><h2>{embedded?label('Files'):t('manufacturerOrderDetails.files')}</h2><p className="mod-muted">{t('manufacturerOrderDetails.approvedFiles')}</p><button type="button" className="mod-files-link" onClick={() => go('files', true)}>{t('manufacturerOrderDetails.viewFiles')}</button>
        {!embedded && permissions.includes('messages') && order.kind === 'production' && <button type="button" className="mod-files-link" onClick={() => { go('files', true); setComposeRequest(value => value + 1); }}>{t('messages.new')}</button>}
        {!embedded && permissions.includes('messages') && order.kind === 'production' && <p className="mod-muted">{t('manufacturerOrderDetails.reviewedMessages')}</p>}
      </section></div>
      {!embedded && order.kind === 'production' && history && <div className="mod-history"><FactoryOrderHistoryPanel orderId={order.id} factoryId={factoryId} history={history} view="history"/></div>}
    </div>
    <div role="tabpanel" id="mod-panel-measurements" aria-labelledby="mod-tab-measurements" hidden={tab !== 'measurements'}>
      <section className="mod-card"><h2>{t('manufacturerOrderDetails.measurements')}</h2>{<OrderSpecificationDetails specs={specs} units={units.data?.data} section="measurements"/>}</section>
      <section className="mod-card mod-quantities"><h2>{t('manufacturerOrderDetails.quantities')}</h2>{requestedLines.length ? requestedLines.map((line, index) => <div key={line.id || index} className="mod-size-run"><h3>{line.kind === 'sample' ? t('manufacturerOrders.sample') : t('manufacturerOrders.bulk', { index })}</h3><div className="mod-table-scroll"><table><caption>{t('adminOrders.units', { count: line.targetTotal ?? ORDER_SIZE_KEYS.reduce((sum, size) => sum + (line.bySize?.[size] ?? 0), 0) })}</caption><thead><tr>{ORDER_SIZE_KEYS.map(size => <th key={size} scope="col">{size.toUpperCase()}</th>)}</tr></thead><tbody><tr>{ORDER_SIZE_KEYS.map(size => <td key={size}>{line.bySize?.[size] ?? 0}</td>)}</tr></tbody></table></div></div>) : <p className="mod-muted">{order.quoteRequest?.quantity || t('manufacturerOrderDetails.notRecorded')}</p>}
        {requestedLines.some(line => line.kind === 'bulk') && <p className="mod-muted">{t('interface.text_a6ec23a12d43e511')}</p>}</section>
    </div>
    <div role="tabpanel" id="mod-panel-materials" aria-labelledby="mod-tab-materials" hidden={tab !== 'materials'}><section className="mod-card"><h2>{t('manufacturerOrderDetails.materials')}</h2>{<OrderSpecificationDetails specs={specs} units={units.data?.data} section="materials"/>}</section></div>
    <div role="tabpanel" id="mod-panel-artwork" aria-labelledby="mod-tab-artwork" hidden={tab !== 'artwork'}><section className="mod-card"><h2>{t('manufacturerOrderDetails.artwork')}</h2>{<OrderSpecificationDetails specs={specs} units={units.data?.data} section="artwork"/>}</section>{tab==='artwork'&&<FactoryOrderDocuments orderId={order.id} factoryId={factoryId} roles={['artwork','label','packaging']}/>}</div>
    <div role="tabpanel" id="mod-panel-files" aria-labelledby="mod-tab-files" hidden={tab !== 'files'}>{filesVisited && <>
      <FactoryOrderDocuments orderId={order.id} factoryId={factoryId}/>
      <section className="mod-card"><h2>{label('Notes')}</h2><OrderSpecificationDetails specs={specs} units={units.data?.data} section="files"/></section>
      {order.quoteRequest?.timeline && <section className="mod-card"><h2>{t('manufacturerOrderDetails.timeline')}</h2><p>{order.quoteRequest.timeline}</p></section>}
      {!embedded && permissions.includes('messages') && order.kind === 'production' && <details className="manufacturer-conversation-toggle" open={composeRequest>0||focusRequests}><summary>{t('messages.questions')}</summary><OrderCommunication orderId={order.id} scope="manufacturer" quotationSubmitted={Boolean(order.quotedAt||order.manufacturerQuote?.length)} production={!!order.productionReleasedAt} composeRequest={composeRequest} hideTitle/></details>}</>}
    </div>
  </div>;
}
