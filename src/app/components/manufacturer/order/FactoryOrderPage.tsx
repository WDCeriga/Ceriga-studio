import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { countryLabel } from '../../../data/orderDelivery';
import { CalendarRange, ClipboardList, ArrowRight, Check, Clock, FileText, MessageSquare, MoreHorizontal, Star } from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext';
import { useFactoryAccess } from '../../../contexts/FactoryAccessContext';
import type { UserOrder } from '../../../data/userOrders';
import { translateInterface, translateInterfaceLabel, useCerigaTranslation } from '../../../i18n/i18n';
import { clientLink, useFactoryHistory, type OrderHistory } from '../../../lib/factoryOrderHistory';
import { fetchComparisonRequests, loadFactoryQuoteWorkspace, type FactoryQuoteWorkspace } from '../../../lib/manufacturerQuote';
import { describeOrder, orderCode, type BoardData, type BoardOrder } from '../../../lib/ordersBoard';
import { markOrder, useOrdersBoard } from '../../../lib/ordersBoardDb';
import { keepAnswer, lastAnswer } from '../../../lib/lastAnswer';
import { getOrder } from '../../../lib/ordersDb';
import { clientRecord, factFromOrder, openingTab, orderSizes, orderSteps, orderTabHref, orderTabs, orderUnits, requestedUnits, spareCapacity, specSummary, type OrderTab } from '../../../lib/orderPage';
import { getSupabase } from '../../../lib/supabaseClient';
import { StepDays } from '../../orders/StepDays';
import { PhoneLink } from '../../orders/PhoneLink';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../ui/dropdown-menu';
import { Empty, GarmentArt, HealthPill, dueText, joined, shortDate, unitsText, useBoardText } from '../../orders/board/parts';
import { OrderCommunication } from '../../orders/OrderCommunication';
import { useOrderThreads, type OrderThread } from '../../orders/useOrderThreads';
import { OrderQualityControl } from '../../quality/OrderQualityControl';
import { FactoryOrderDocuments } from '../FactoryOrderDocuments';
import type { Asset } from '../ManufacturerOrderDetailsView';
import { ManufacturerQuoteForm } from '../ManufacturerQuoteForm';
import { optionName, OrderSpecificationDetails } from '../OrderSpecificationDetails';
import { FactorySampleReview } from '../FactorySampleReview';
import { FactoryBulkSample } from '../../orders/BulkSample';
import { aiText, JobCard } from './JobCard';
import { OrderOverview } from './OrderOverview';
import { FactoryPaymentsCard } from './FactoryPaymentsCard';
import { Activity, OrderProductionTab, type Event } from './OrderProductionTab';
import { useStock } from '../../materials/useStock';
import { CuttingCheckIn, OrderMaterialsTab, shortCount } from '../../materials/OrderMaterials';
import { m as stockText } from '../../../lib/materials';
import { AssignPeople } from '../floor/AssignPeople';
import { floorText } from '../floor/floorText';
import { Card, Facts, useOrderText } from './parts';
import '../../dashboard/manufacturer-dashboard.css';
import '../../quality/manufacturer-quality.css';
import '../manufacturer-delivery.css';
import '../manufacturer-order-details.css';
import '../../orders/board/orders-board.css';
import { floorColumn } from '../../../lib/factoryFloor';
import { stageColour } from '../floor/OrderBoard';
import './order-page.css';
import './order-stage.css';

const REFRESH = 15_000;
type Loaded = { key: string; order: UserOrder | null; comparison: boolean };
/** The full order. A request shared with several factories comes from the comparison list instead of the orders table. */
function useFactoryOrder(id: string, factoryId: string | undefined, canQuote: boolean) {
  const key = id + ':' + factoryId + ':' + canQuote;
  const [state, setState] = useState<Loaded | null>(() => lastAnswer<Loaded>('order' + key) ?? null);
  const [failure, setFailure] = useState<{ key: string; text: string } | null>(null);
  useEffect(() => { if (state?.order) keepAnswer('order' + state.key, state); }, [state]);
  const reload = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    if (!factoryId) return;
    let current = true, inFlight = false;
    const load = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const shared = canQuote ? (await fetchComparisonRequests(id))[0] : undefined;
        const order = shared ?? await getOrder(id);
        if (!current) return;
        setState({ key, order: order?.assignedManufacturerId === factoryId ? order : null, comparison: Boolean(shared) });
        setFailure(null);
      } catch (cause) {
        if (current) setFailure({ key, text: cause instanceof Error ? cause.message : 'The order could not be loaded.' });
      } finally { inFlight = false; }
    };
    reload.current = load;
    void load();
    const shown = () => { if (document.visibilityState === 'visible') void load(); };
    const timer = window.setInterval(shown, REFRESH), events = ['focus', 'ceriga-orders-updated'];
    events.forEach(event => window.addEventListener(event, shown));
    return () => { current = false; clearInterval(timer); events.forEach(event => window.removeEventListener(event, shown)); };
  }, [id, factoryId, canQuote, key]);
  return { loaded: state?.key === key ? state : null, error: failure?.key === key ? failure.text : '', reload: () => void reload.current() };
}

type Floor = { id: string; stage: string | null; tracking: string | null; needs_review: string | null; history: { id: string; explanation: string; created_at: string }[] };
/** What happened on the floor, for anybody who may open the order. */
function useFloor(id: string, factoryId: string | undefined, released: boolean, version: string) {
  const [state, setState] = useState<{ key: string; floor: Floor | null; error: string } | null>(null);
  const key = id + ':' + factoryId;
  useEffect(() => {
    if (!released || !factoryId) return;
    let current = true;
    const load = () => void getSupabase().rpc('factory_fulfilment_board', { p_search: id, p_filter: 'all', p_page: 0 }).then(({ data, error }) => {
      if (current) setState({ key, floor: (data?.orders as Floor[] | undefined)?.find(row => row.id === id) ?? null, error: error?.message ?? '' });
    });
    load();
    const events = ['ceriga-qc-updated', 'ceriga-production-timeline'];
    events.forEach(event => window.addEventListener(event, load));
    return () => { current = false; events.forEach(event => window.removeEventListener(event, load)); };
  }, [id, factoryId, released, key, version]);
  return state?.key === key ? state : null;
}

/** The actions in a conversation that carry Ceriga's words to the factory. */
const FROM_CERIGA = ['request_clarification', 'share_reply', 'return_reply', 'resolve_issue', 'reject', 'resolve'];

export function FactoryOrderPage({ id }: { id: string }) {
  const o = useOrderText(), b = useBoardText();
  const { t } = useCerigaTranslation();
  const { user } = useAuth();
  const { access, ready, error: accessError } = useFactoryAccess();
  const factoryId = access?.factoryId, permissions = access?.permissions ?? [];
  const board = useOrdersBoard('factory', factoryId && user ? factoryId + ':' + user.id : null, permissions.includes('calendar'));
  const { loaded, error, reload } = useFactoryOrder(id, factoryId, permissions.includes('quote'));
  const full = loaded?.order ?? null;
  const listed = board.data?.orders.find(order => order.id === id);
  const floor = useFloor(id, factoryId, Boolean(full?.productionReleasedAt), full?.status + ':' + full?.qcStatus + ':' + listed?.progressVersion);
  useEffect(() => { window.scrollTo(0, 0); }, [id]);
  useEffect(() => { if (full?.id && factoryId) void markOrder(full.id, 'factory').catch(() => { /* A missed visit only changes the recent list. */ }); }, [full?.id, factoryId]);

  const problem = error || accessError;
  if (!full || !factoryId || !loaded) {
    if (loaded && !problem) return <div className="ob op"><Empty title={o('notFound')} text={o('notFoundText')}><Link className="ob-button ob-dark" to="/manufacturer/orders">{o('backToOrders')}</Link></Empty></div>;
    if (problem || (ready && !factoryId)) return <div className="ob op"><div className="ob-error" role="alert"><p>{translateInterfaceLabel(problem || 'The order could not be loaded.')}</p><button type="button" className="ob-button" onClick={reload}>{b('retry')}</button></div></div>;
    return <div className="ob op" role="status" aria-label={b('loading')}><div className="ob-loading" aria-hidden><i /><i /><i /><i /><i /><b /></div></div>;
  }
  // The header waits for the list so the stage does not jump; without the list the order itself is enough.
  if (!board.data && !board.error) return <div className="ob op" role="status" aria-label={b('loading')}><div className="ob-loading" aria-hidden><i /><i /><i /><i /><i /><b /></div></div>;
  const fact = { ...(listed ?? factFromOrder(full, loaded.comparison)), comparison: loaded.comparison };
  const order = describeOrder({ ...fact, stage: fact.stage ?? floor?.floor?.stage ?? null }, 'factory', permissions);
  return <OrderView key={factoryId + ':' + id} order={order} full={full} comparison={loaded.comparison} factoryId={factoryId} permissions={permissions} board={board.data}
    floor={floor?.floor ?? null} floorError={floor?.error ?? ''} error={problem} listError={board.error} onRetry={() => { reload(); void board.refresh(); }}
    onStar={starred => markOrder(id, 'factory', starred).then(saved => board.setStarred(id, saved))} />;
}

function OrderView({ order, full, comparison, factoryId, permissions, board, floor, floorError, error, listError, onRetry, onStar }: {
  order: BoardOrder; full: UserOrder; comparison: boolean; factoryId: string; permissions: string[]; board: BoardData | null; floor: Floor | null; floorError: string;
  error: string; listError: string; onRetry: () => void; onStar: (starred: boolean) => Promise<void>;
}) {
  const o = useOrderText(), b = useBoardText();
  const { t, label } = useCerigaTranslation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  // Materials & stock is optional: the tab only exists while the factory tracks stock.
  const stockAllowed = permissions.includes('inventory') || permissions.includes('production'), materials = useStock(stockAllowed ? factoryId : undefined, stockAllowed), tracking = !!materials.stock?.tracking && !comparison;
  const tabs = orderTabs(order, permissions, { materials: tracking || params.get('tab') === 'materials' && !materials.stock });
  // The opening tab is chosen once, so finishing a step does not move somebody off the tab they are reading.
  const [home] = useState(() => openingTab(order, permissions));
  // Older notifications point at the conversation with ?section=requests.
  const asked = (params.get('section') === 'requests' ? 'messages' : params.get('tab')) as OrderTab | null, tab = asked && tabs.includes(asked) ? asked : home;
  // Quality and shipping show up when the order gets there; before that their pages have nothing to do.
  const reached = order.group === 'qc' || order.group === 'shipping' || order.group === 'delivered', shownTabs = tabs.filter(item => item === tab || item !== 'qc' && item !== 'shipping' || reached && (item === 'qc' || order.group !== 'qc'));
  const [quoteOpened, setQuoteOpened] = useState(tab === 'quote');
  const [cuttingLocked, setCuttingLocked] = useState(false);
  useEffect(() => { if (tab === 'quote') setQuoteOpened(true); }, [tab]);
  const compose = params.get('compose') === '1';
  const threads = useOrderThreads(order.id, 'manufacturer', factoryId, permissions.includes('messages'));
  const files = useFactoryHistory<Asset[]>('factory_order_detail_assets', { p_order: order.id }, factoryId);
  const history = useFactoryHistory<OrderHistory>('factory_order_history_detail', { p_order: order.id }, full.kind === 'production' && !comparison ? factoryId : undefined);
  const specs = (!comparison && full.kind === 'production' ? history.data?.specification : undefined) ?? (full.specifications as Record<string, unknown> | undefined) ?? {};
  const summary = specSummary(specs, optionName);
  const asking = requestedUnits(full), units = orderUnits(full);
  const ask = [asking.sample > 0 && o('sampleOf', { count: asking.sample }), asking.bulk.length > 0 && o('bulkOf', { units: asking.bulk.map(count => count.toLocaleString()).join(' / ') })].filter(Boolean).join(' + ');
  const quantity = (units ? t('adminOrders.units', { count: units }) : ask) || unitsText(order) || full.quoteRequest?.quantity || '';
  const toMessages = orderTabHref(order.id, 'messages') + '&compose=1';
  const count: Partial<Record<OrderTab, number>> = { messages: threads.length, files: files.data?.length, materials: materials.plan ? shortCount(materials.plan, order.id) : 0 };

  const details: [string, ReactNode][] = [
    [o('quantity'), quantity], [o('colours'), summary.colours.join(', ')], [o('sizes'), orderSizes(full).map(({ size, count: pieces }) => pieces ? size + ' ' + pieces : size).join(' · ')],
    [o('packaging'), summary.packaging.join(', ')], [o('shipTo'), [full.delivery?.city, countryLabel(full.delivery?.country)].filter(Boolean).join(', ')],
  ];
  const events: Event[] = [
    ...(floor?.history ?? []).map(event => ({ id: event.id, text: translateInterfaceLabel(event.explanation), at: event.created_at })),
    ...(full.productionReleasedAt ? [{ id: 'released', text: o('eventReleased'), at: full.productionReleasedAt }] : []),
    ...(full.quotedAt ? [{ id: 'quoted', text: o('eventQuoted'), at: full.quotedAt }] : []),
    ...(full.completedAt ? [{ id: 'delivered', text: b('where_delivered'), at: full.completedAt }] : []),
  ];
  // Work that can be made has a card for the floor; a request that is still being priced does not.
  const canCard = !comparison && (order.released || order.group === 'sample') && full.kind === 'production', carding = canCard && params.get('card') === '1';
  const mine = order.owner === 'factory' && order.action !== 'view', onIt = tab !== 'overview' && new URLSearchParams(order.href.split('?')[1]).get('tab') === tab;
  const star = () => onStar(!order.starred).catch(cause => { toast.error(cause instanceof Error ? cause.message : b('actionFailed')); });
  const copy = () => navigator.clipboard.writeText(order.id).then(() => toast.success(b('copied'))).catch(() => toast.error(b('actionFailed')));
  const fileNames = [...new Set((files.data ?? []).map(file => t(('orderSpecification.file_' + (['mockup', 'techpack', 'artwork', 'label', 'packaging'].includes(file.role ?? '') ? file.role : 'reference')) as 'orderSpecification.file_mockup')))];

  return <div className="ob op op-split" style={stageColour(floorColumn(order) ?? 'waiting')}>
    <header className="op-head">
      <nav className="op-crumb" aria-label={o('crumb')}><Link to="/manufacturer/orders">{t('nav.orders')}</Link><span aria-hidden>›</span><Link to={'/manufacturer/orders?view=' + (['quote', 'approval', 'declined'].includes(order.group) ? 'quotes' : 'everything')}>{b('stage_' + order.group)}</Link><span aria-hidden>›</span><span>{orderCode(order.id, 'factory')}</span></nav>
      <div className="op-hero" data-big={tab === 'overview' || undefined}><div className="op-picture"><GarmentArt order={order} large /></div><div className="op-hero-text">
      <div className="op-title"><h1>{order.title || b('untitled')}</h1><HealthPill health={order.health} />
        <span className="op-title-actions">{tabs.includes('messages') && <Link className="ob-button" to={toMessages}><MessageSquare aria-hidden />{o('messageCeriga')}</Link>}
          {canCard && !carding && <Link className="ob-button" to={orderTabHref(order.id, tab) + '&card=1'}><ClipboardList aria-hidden />{aiText('jobCard')}</Link>}
          {!comparison && order.released && ['sample', 'bulk'].includes(order.group) && permissions.includes('production') && <PhoneLink orderId={order.id} title={order.title || b('untitled')} />}
          <DropdownMenu><DropdownMenuTrigger className="ob-button op-more" aria-label={b('moreFor', { title: order.title })}><MoreHorizontal aria-hidden /></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="ob-menu">
              <DropdownMenuItem onSelect={() => void star()}><Star aria-hidden />{b(order.starred ? 'unstarShort' : 'starShort')}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void copy()}>{b('copyId')}</DropdownMenuItem>
              {order.client && permissions.includes('customers') && <DropdownMenuItem onSelect={() => void navigate(clientLink(order.client!))}>{o('clientOrders')}</DropdownMenuItem>}
            </DropdownMenuContent></DropdownMenu></span></div>
      <p className="op-meta">{joined(order.ref && o('yourRef', { ref: order.ref }), order.client && b('clientNamed', { client: order.client }), order.returning && o('returning'), b('where_' + (order.where === 'newRequest' && order.drafting ? 'drafting' : order.where)), quantity)}</p>
      <div className="op-hero-line">{order.health !== 'done' && order.days !== null && <span className="fl-due" data-tone={order.health === 'late' ? 'late' : order.days <= 2 ? 'soon' : undefined}><Clock aria-hidden />{dueText(order)}</span>}{order.slip > 0 && <Link className="fl-due op-slip" data-tone="soon" to="/manufacturer/schedule"><CalendarRange aria-hidden />{joined(translateInterface('schedule.finishes') + ' ' + shortDate(order.expected ?? order.finish), translateInterface('schedule.daysLate', { count: order.slip }))}</Link>}<AssignPeople orderId={order.id} title={order.title || b('untitled')} names /></div>
      {order.health !== 'done' && order.group !== 'declined' && !(mine && onIt) && <div className="op-next" data-mine={mine || undefined}><span><small>{floorText('nextStep')}</small><strong>{mine ? b('action_' + order.action) : floorText('waitingCeriga')}</strong></span>
        {mine && <Link className="ob-button ob-dark" to={order.href}>{b('action_' + order.action)}<ArrowRight aria-hidden /></Link>}</div>}
      </div></div>
    {order.group !== 'declined' && <ol className="op-steps" aria-label={o('progress')}>{orderSteps(order, full).map(step => <li key={step.key} data-state={step.state} aria-current={step.state === 'now' ? 'step' : undefined}>
      <i aria-hidden>{step.state === 'done' && <Check />}</i><strong>{b('stage_' + step.key)}</strong><small>{step.note ? o(step.note, { date: shortDate(step.date) }) : step.state === 'done' ? t('orders.completed') : step.state === 'now' ? o('inProgress') : ' '}</small></li>)}</ol>}
    </header>
    <div className="op-work">{carding ? <JobCard artwork={(files.data ?? []).filter(file => file.role === 'artwork' && ['image/png', 'image/jpeg', 'image/webp'].includes(file.type)).slice(0, 6)} order={order} full={full} specs={specs} factoryId={factoryId} back={orderTabHref(order.id, tab)} facts={([[o('fabric'), summary.fabric.map(item => label(item)).join(', ')], [o('colours'), summary.colours.join(', ')], [o('decoration'), summary.decoration.map(item => label(item)).join(', ')], [o('packaging'), summary.packaging.join(', ')]] as [string, string][]).filter(([, value]) => value)} /> : <>

    {(error || listError) && <div className="ob-error" role="alert"><p>{translateInterfaceLabel(error || listError)}</p><button type="button" className="ob-button" onClick={onRetry}>{b('retry')}</button></div>}

    <nav className="ob-tabs-row op-tabs" aria-label={o('tabs')}><div className="ob-tabs">{shownTabs.map(item => <Link key={item} to={orderTabHref(order.id, item)} replace={Boolean(asked)} preventScrollReset aria-current={item === tab ? 'page' : undefined}>{o('tab_' + item)}{Boolean(count[item]) && <b className={item === 'materials' ? 'mt-tab-alert' : undefined}>{count[item]}</b>}</Link>)}</div></nav>

    {tabs.includes('quote') && (tab === 'quote' || quoteOpened) && <div hidden={tab !== 'quote'}><QuoteTab order={order} full={full} comparison={comparison} board={board} summary={summary} ask={ask || quantity} files={fileNames} threads={threads} canMessage={tabs.includes('messages')} /></div>}
    {tab === 'production' && !comparison && order.released && order.group === 'sample' && <FactorySampleReview orderId={order.id} canAnswer={permissions.includes('production')} />}
    {tab === 'production' && params.get('cut') !== '1' && !comparison && order.released && order.group !== 'sample' && <FactoryBulkSample orderId={order.id} canConfirm={permissions.includes('production')} onLocked={setCuttingLocked} cutting={order.group !== 'bulk' || (order.stage ?? 'preparation') !== 'preparation'} />}
    {tab === 'overview' && <OrderOverview order={order} full={full} factoryId={factoryId} specs={specs} recorded={!comparison && full.kind === 'production'} history={history} files={files}>
      <Card title={o('details')}><Facts rows={[[o('garment'), label(full.garmentType)], [o('fabric'), summary.fabric.map(item => label(item)).join(', ')], [o('decoration'), summary.decoration.map(item => label(item)).join(', ')], ...details, [t('manufacturerOrderDetails.dueDate'), order.due && shortDate(order.due)], [o('wantedBy'), full.quoteRequest?.timeline]]} /></Card>
      {!comparison && order.released && <StepDays key={'days' + order.id} orderId={order.id} />}
      {!comparison && permissions.includes('view_financial') && <FactoryPaymentsCard key={order.id} orderId={order.id} />}
      <Activity events={events} error={floorError} /></OrderOverview>}
    {tab === 'overview' && !comparison && order.released && <FactorySampleReview orderId={order.id} canAnswer={permissions.includes('production')} />}
    {tab === 'materials' && (materials.stock && materials.plan ? <OrderMaterialsTab api={materials} stock={materials.stock} plan={materials.plan} orderId={order.id} permissions={permissions} /> : materials.error ? <Card title={o('tab_materials')} text={translateInterfaceLabel(materials.error)} /> : <p className="ob-muted" role="status">{stockText('loading')}</p>)}
    {tab === 'production' && tracking && params.get('cut') === '1' && materials.plan ? <CuttingCheckIn api={materials} stock={materials.stock!} plan={materials.plan} orderId={order.id} factoryId={factoryId} onDone={() => setParams({ tab: 'materials' }, { replace: true })} /> : tab === 'production' && <div className="op-columns"><div>{floor?.needs_review && <p className="ob-note">{translateInterfaceLabel(floor.needs_review)}</p>}{tracking && !cuttingLocked && permissions.includes('production') && materials.stock?.orders.some(item => item.id === order.id && item.cuttable && !item.cut) && <Card title={stockText('cuttingDone')} text={stockText('cuttingDoneText')} side={<Link className="ob-button ob-dark" to={orderTabHref(order.id, 'production') + '&cut=1'}>{stockText('logCutting')}</Link>} />}<OrderProductionTab factoryId={factoryId} order={order} permissions={permissions} releasedAt={full.productionReleasedAt} /></div>
      <aside><ShippingCard order={order} /></aside></div>}
    {tab === 'qc' && <div className="op-columns"><div className="op-legacy manufacturer-quality-page">{!order.released || order.group === 'sample' || order.group === 'bulk' ? <Card title={o('qcClosed')} text={o('qcLaterText')} /> : <OrderQualityControl orderId={order.id} view="quality" />}</div></div>}
    {tab === 'shipping' && <div className="op-columns"><div className="op-legacy manufacturer-quality-page manufacturer-delivery-page">{order.group !== 'shipping' && order.group !== 'delivered' ? <Card title={o('shippingClosed')} text={o('shippingLaterText')} /> : <OrderQualityControl orderId={order.id} view="delivery" fulfilment />}</div></div>}
    {tab === 'messages' && <div className="op-card op-legacy"><OrderCommunication orderId={order.id} scope="manufacturer" production={Boolean(full.productionReleasedAt)} quotationSubmitted={Boolean(full.quotedAt || full.manufacturerQuote?.length)} composeRequest={compose ? 1 : 0} /></div>}
    {tab === 'files' && <div className="op-legacy op-files manufacturer-order-details"><FactoryOrderDocuments orderId={order.id} factoryId={factoryId} /><section className="mod-card"><h2>{translateInterfaceLabel('Notes')}</h2><OrderSpecificationDetails specs={specs} section="files" /></section></div>}
  </>}</div></div>;
}

function ShippingCard({ order }: { order: BoardOrder }) {
  const o = useOrderText();
  const open = order.group === 'shipping' || order.group === 'delivered';
  return <Card title={o('tab_shipping')}><Facts rows={[[o('shipByLabel'), order.due ? shortDate(order.due) : o('noShipDate')]]} /><p className="ob-muted">{o(open ? 'shippingOpenText' : 'shippingLaterText')}</p>
    {open ? <Link className="ob-button" to={orderTabHref(order.id, 'shipping')}>{o(order.action === 'bookCourier' ? 'bookCourier' : 'openShipping')}</Link> : <button type="button" className="ob-button" disabled>{o('bookCourier')}</button>}</Card>;
}

function QuoteTab({ order, full, comparison, board, summary, ask, files, threads, canMessage }: {
  order: BoardOrder; full: UserOrder; comparison: boolean; board: BoardData | null; summary: ReturnType<typeof specSummary>; ask: string; files: string[]; threads: OrderThread[]; canMessage: boolean;
}) {
  const o = useOrderText(), b = useBoardText();
  const { t, label } = useCerigaTranslation();
  const [workspace, setWorkspace] = useState<FactoryQuoteWorkspace | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setError('');
    loadFactoryQuoteWorkspace(order.id).then(data => { if (current) setWorkspace(data); }).catch(cause => { if (current) setError(cause instanceof Error ? cause.message : b('actionFailed')); });
    return () => { current = false; };
  }, [order.id, full.quotedAt, attempt]);
  const record = clientRecord(board?.orders ?? [], order.client, order.id);
  const message = threads.flatMap(thread => thread.events.filter(event => FROM_CERIGA.includes(event.action) && event.body.trim())).sort((left, right) => Date.parse(right.at) - Date.parse(left.at))[0];
  const reason = full.factoryStatus === 'clarifying' ? full.factoryRejectReason : undefined;
  return <div className="op-columns"><div>
    {error && <div className="ob-error" role="alert"><p>{translateInterfaceLabel(error)}</p><button type="button" className="ob-button" onClick={() => setAttempt(value => value + 1)}>{b('retry')}</button></div>}
    {!workspace && !error && <p role="status" className="ob-muted">{t('common.loading')}</p>}
    {workspace && <ManufacturerQuoteForm order={full} comparison={comparison} appearance="order" initialTerms={workspace.terms.find(term => term.orderId === order.id)} today={workspace.today} capacity={wanted => spareCapacity(board?.performance, wanted)}
      onSubmitted={() => toast.success(b('quoteSent'))} onRejected={() => toast.success(b('quoteDeclined'))} />}
  </div><aside>
    <Card title={o('request')} text={o('requestText')}><Facts rows={[
      [o('garment'), label(full.garmentType)], [o('fabric'), summary.fabric.map(item => label(item)).join(', ')], [o('colours'), summary.colours.join(', ')], [o('sizes'), orderSizes(full).map(({ size }) => size).join(', ')],
      [o('decoration'), summary.decoration.map(item => label(item)).join(', ')], [o('quantities'), ask], [o('shipTo'), [full.delivery?.city, countryLabel(full.delivery?.country)].filter(Boolean).join(', ')], [o('wantedBy'), full.quoteRequest?.timeline],
    ]} />
      <div className="op-files-row">{files.slice(0, 4).map(name => <Link key={name} to={orderTabHref(order.id, 'files')}><FileText aria-hidden />{name}</Link>)}<Link className="ob-link" to={orderTabHref(order.id, 'overview')}>{o('fullSpecification')}</Link></div></Card>
    {(reason || message) && <Card title={o('fromCeriga')} side={!reason && message && <time className="ob-muted" dateTime={message.at}>{shortDate(message.at)}</time>}><p className="op-note">{reason || message!.body}</p>{canMessage && <Link className="ob-button" to={orderTabHref(order.id, 'messages')}>{o('reply')}</Link>}</Card>}
    {order.client && record && <Card title={o('historyWith', { client: order.client })}>{record.orders ? <dl className="op-stats">{([['quotesSent', record.quotes], ['quotesAccepted', record.accepted], ['ordersDelivered', record.delivered]] as const).map(([key, value]) => <div key={key}><dt>{o(key)}</dt><dd>{value}</dd></div>)}</dl> : <p className="ob-muted">{o('firstRequest')}</p>}</Card>}
  </aside></div>;
}
