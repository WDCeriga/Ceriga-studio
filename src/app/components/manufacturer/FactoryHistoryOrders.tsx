import { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { RefreshCw, Search, Shirt } from 'lucide-react';
import { BackButton } from '../ui/BackButton';
import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { useFactoryAccess } from '../../contexts/FactoryAccessContext';
import { orderGroups } from '../../lib/manufacturerOrderView';
import { getSupabase } from '../../lib/supabaseClient';
import { useFactoryHistory, type HistoryOrder, type HistoryPage } from '../../lib/factoryOrderHistory';
import { colourTint, describeOrder, garmentType } from '../../lib/ordersBoard';
import { boardText, Empty, FilterSelect, GarmentArt, Segments, shortDate } from '../orders/board/parts';
import { JobTicket } from './floor/LineBoard';
import { Pager } from './floor/Pager';
import { floorText } from './floor/floorText';
import '../orders/board/orders-board.css';
import './factory-order-history.css';
import './client-history.css';

export function GarmentThumbnail({ orderId, factoryId, documentId }: { orderId: string; factoryId: string; documentId?: string }) {
  const identity=JSON.stringify([orderId,factoryId,documentId]);
  const [loadedIdentity,setLoadedIdentity]=useState('');
  const [storedUrl, setUrl] = useState('');
  const url=loadedIdentity===identity?storedUrl:'';
  useEffect(() => {
    setUrl('');
    if (!documentId) return;
    let active = true;
    let objectUrl: string | undefined;
    void getSupabase().functions.invoke('factory-order-document', { body: { orderId, factoryId, documentId } })
      .then(({ data, error, response }) => {
        const type = response?.headers.get('x-ceriga-file-type');
        if (!active || error || !(data instanceof Blob) || !type || !['image/png','image/jpeg','image/webp'].includes(type)) return;
        objectUrl = URL.createObjectURL(data.slice(0, data.size, type));
        setLoadedIdentity(identity);setUrl(objectUrl);
      }).catch(() => { /* The order can still be opened without its preview. */ });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [orderId, factoryId, documentId]);
  return <span className="history-thumbnail">{url
    ? <img key={url} src={url} alt="" onError={() => setUrl('')}/>
    : <Shirt size={22} aria-hidden />}</span>;
}

/** A past or current order in the shape the Orders page draws, so both pages show the same row. */
function toBoard(row: HistoryOrder, permissions: string[]) {
  return describeOrder({
    id: row.order_id, kind: 'production', title: row.nickname || row.title, garment: row.garment, colour: row.colour, units: row.units, run: row.run_type.startsWith('sample') ? 'sample' : 'bulk',
    status: row.status, factoryStatus: row.factory_status, qcStatus: row.qc_status, released: row.released, stage: row.stage, progressAt: null, delayed: row.delayed, due: row.due_date,
    createdAt: row.created_at, updatedAt: null, completedAt: null, starred: false, viewedAt: null, mine: false, lastAction: null, lastActionAt: null, ref: shortDate(row.created_at, true),
  }, 'factory', permissions);
}

const PAGE = 24;
const START = { p_search: '', p_group: 'all', p_run_type: '', p_status: '', p_sort: 'newest', p_page: 1 };
const RUNS = [['sample', 'interface.text_bc228b269ce0d87f'], ['bulk', 'interface.text_5341d1dfa50af637'], ['repeat_bulk', 'interface.text_bb4ebb1dba913770']] as const;
const STATES = [['active', 'interface.text_6db3e14682d759f4'], ['completed', 'orders.completed'], ['delayed', 'interface.text_a5c19c9f134a8c6a'], ['action', 'manufacturerOrders.attention']] as const;

/** Everything one client ever ordered here, in the same rows as the Orders page. */
function ClientHistory({ customer }: { customer: string }) {
  useCerigaTranslation();
  const { access, ready } = useFactoryAccess(), permissions = access?.permissions ?? [];
  const [params] = useSearchParams();
  const [query, setQuery] = useState(() => ({ ...START, p_search: (params.get('product') ?? '').slice(0, 150), p_status: params.get('status') === 'action' ? 'action' : '' }));
  const { data, lastData, error, loading, refresh } = useFactoryHistory<HistoryPage>('factory_order_history_list', {
    ...query, p_customer: customer, p_customer_type: 'all', p_run_type: query.p_run_type || 'all', p_status: query.p_status || 'all', p_due_before: null,
  }, access?.factoryId, 180);
  const change = (next: Partial<typeof START>) => setQuery(old => ({ ...old, p_page: 1, ...next }));
  const shown = data ?? lastData, counts = shown?.counts, total = shown?.total ?? 0, products = shown?.products ?? [];
  const orders = useMemo(() => (shown?.rows ?? []).map(row => toBoard(row, permissions)), [shown, permissions.join()]);
  const filtered = Boolean(query.p_search.trim() || query.p_run_type || query.p_status || query.p_group !== 'all');
  const pages = Math.max(1, Math.ceil(total / PAGE)), number = (key: string) => Number(counts?.[key] ?? 0);
  const facts = [['Orders', number('all')], ['Active', number('active')], ['Completed', number('completed')], ['Last order', typeof counts?.lastOrder === 'string' ? shortDate(counts.lastOrder, true) : '—']] as const;

  return <div className="ob fl-page ch" data-client-history="true" aria-busy={loading}>
    <header className="fl-head">
      <BackButton to="/manufacturer/orders" iconOnly>{cerigaTranslate('orders.all')}</BackButton>
      <div className="ch-name"><h1>{cerigaTranslate('interface.text_3528b04087c15a8d', { value0: customer })}</h1><p>{cerigaTranslate(counts?.returning ? 'interface.text_53d33e1899adb463' : 'interface.text_87aea38dcdb4c323')}</p></div>
      <label className="ob-search"><Search aria-hidden /><input type="search" maxLength={150} aria-label={cerigaTranslate('common.searchOrders')} placeholder={cerigaTranslate('interface.text_e5d7cf76d8b3e383')} value={query.p_search} onChange={event => change({ p_search: event.target.value })} /></label>
      {access?.factoryId && <button className="ob-icon-button" type="button" disabled={loading} onClick={refresh} aria-label={cerigaTranslate('manufacturerOrders.refreshOrders')}><RefreshCw aria-hidden /></button>}
    </header>

    {ready && !access?.factoryId ? <Empty title={cerigaTranslate('interface.text_f7070f928aa83935')} text={cerigaTranslate('interface.text_4e0fa5a40b597e21')} /> : <>
      {counts && <section className="fx-card ch-summary">
        <dl>{facts.map(([label, value]) => <div key={label}><dt>{cerigaTranslateLabel(label)}</dt><dd>{value}</dd></div>)}</dl>
        {products.length > 0 && <ul aria-label={cerigaTranslate('interface.text_0f96c11707fec7be')}>{products.slice(0, 8).map(product => {
          const on = query.p_search === product.product_reference, seen = shown?.rows.find(row => row.product_reference === product.product_reference);
          return <li key={product.product_reference}><button type="button" aria-pressed={on} onClick={() => change({ p_search: on ? '' : product.product_reference, p_group: 'all' })}>
            <GarmentArt order={{ id: seen?.order_id, garmentType: garmentType(product), tint: colourTint({ title: product.title, colour: seen?.colour ?? null }) }} /><span>{product.title}</span></button></li>;
        })}</ul>}
      </section>}

      <div className="fl-pills-row"><nav className="fl-pills" aria-label={cerigaTranslate('adminOrders.stage')}>{orderGroups.filter(group => group.key === 'all' || group.key === query.p_group || number(group.key) > 0).map(group =>
          <button type="button" key={group.key} aria-current={query.p_group === group.key ? 'page' : undefined} onClick={() => change({ p_group: group.key })}>{cerigaTranslateLabel(group.label)}{counts && <b>{number(group.key)}</b>}</button>)}</nav>
        <span className="ob-filters ch-filters">
          <FilterSelect label={cerigaTranslate('interface.text_baaddf70fb5d432b')} value={query.p_run_type} onChange={value => change({ p_run_type: value })} options={RUNS.map(([value, key]) => ({ value, label: cerigaTranslate(key) }))} />
          <FilterSelect label={cerigaTranslate('orders.status')} value={query.p_status} onChange={value => change({ p_status: value })} options={STATES.map(([value, key]) => ({ value, label: cerigaTranslate(key) }))} />
          <Segments label={cerigaTranslate('manufacturerOrders.sortOrders')} value={query.p_sort} onChange={value => change({ p_sort: value })} options={[{ value: 'newest', label: cerigaTranslate('interface.text_ffb6f5764bddb68c') }, { value: 'due', label: cerigaTranslate('interface.text_e1cb6d30fa3f17ee') }]} />
        </span></div>

      {error ? <div className="ob-error" role="alert"><p>{cerigaTranslate('interface.text_38fd372659006439')}. {cerigaTranslate('interface.text_d73a9d4ab7c6b47b')}</p><button className="ob-button" type="button" onClick={refresh}>{cerigaTranslate('common.retry')}</button></div>
        : !shown ? <div className="ob-loading" role="status"><span className="sr-only">{boardText('loading')}</span>{[0, 1, 2].map(index => <i key={index} />)}<b /></div>
        : orders.length ? <div className="lb"><section className="fx-card lb-table"><div className="lb-cols" aria-hidden><span>{floorText('col_order')}</span><span>{floorText('col_progress')}</span><span>{floorText('col_due')}</span><span>{floorText('col_next')}</span></div>
          <ul>{orders.map(order => <JobTicket key={order.id} order={order} />)}</ul>
          <Pager page={query.p_page} count={pages} from={(query.p_page - 1) * PAGE + 1} to={Math.min(query.p_page * PAGE, total)} total={total} go={page => change({ p_page: page })} /></section></div>
        : <Empty title={cerigaTranslate(filtered ? 'common.noOrders' : 'interface.text_104b6eb41be38459')} text={cerigaTranslate(filtered ? 'interface.text_88d56d0d37144cc4' : 'interface.text_04cfc791bbf0831d')}>
          {filtered && <button type="button" className="ob-button ob-dark" onClick={() => setQuery(START)}>{boardText('clearFilters')}</button>}</Empty>}
    </>}
  </div>;
}
export function FactoryCustomerHistory() {
  const { code = '' } = useParams();
  return <ClientHistory key={code} customer={code} />;
}
