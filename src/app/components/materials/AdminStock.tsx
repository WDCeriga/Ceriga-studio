import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { translateInterfaceLabel } from '../../i18n/i18n';
import { garmentLabel } from '../../lib/schedule';
import { getSupabase } from '../../lib/supabaseClient';
import { amount, day, m, materialName, number, openSupplies, orderRef, planStock, readyFabrics, supplyStatus, usageReport, type Stock } from '../../lib/materials';
import { Card, Chip, Failure, Kpis, Swatch } from './parts';
import { HoldingChip } from './StockViews';

/** Superadmin → manufacturer → Stock (Figma SA08). Read-only: Ceriga can only ask the factory for a stocktake. */
export function AdminStock({ factoryId }: { factoryId: string }) {
  const [stock, setStock] = useState<Stock | null>(null), [error, setError] = useState(''), [asking, setAsking] = useState(false), [asked, setAsked] = useState('');
  const load = useCallback(async () => {
    const { data, error: failed } = await getSupabase().rpc('admin_factory_stock', { p_factory: factoryId });
    setError(failed?.message ?? ''); if (!failed) setStock(data as Stock);
  }, [factoryId]);
  useEffect(() => { void load(); }, [load]);
  const plan = useMemo(() => stock && planStock(stock), [stock]);
  const ask = async () => {
    setAsking(true); setAsked('');
    const { data, error: failed } = await getSupabase().rpc('admin_stock_ask', { p_factory: factoryId });
    setAsking(false);
    if (failed) setAsked(translateInterfaceLabel(failed.message)); else { setAsked(m(data ? 'askSent' : 'askRecently')); void load(); }
  };
  if (error) return <div className="sa-portal st2 mt-page"><Failure message={error} retry={() => void load()} /></div>;
  if (!stock || !plan) return <p className="st-loading" role="status">{m('loading')}</p>;
  if (!stock.tracking) return <div className="sa-portal st2 mt-page"><Card title={m('adminOffTitle')}><p className="st-empty">{m('adminOff')}</p></Card></div>;
  const holdings = [...plan.holdings.values()], fabrics = holdings.filter(item => item.material.kind === 'fabric'), coming = openSupplies(stock), delayed = coming.filter(item => supplyStatus(item, stock.today) === 'delayed');
  const waste = usageReport(stock, 90).waste, ready = readyFabrics(stock, plan), low = holdings.filter(item => item.status === 'low');
  const watch = [
    ...plan.needs.filter(need => need.order.holds && need.status === 'short' && !need.ignored).map(need => ({ key: 'short' + need.material.id + need.order.key, title: m('watchShort', { name: materialName(need.material) }), text: [need.order.id ? m('neededFor', { ref: orderRef(need.order.id) }) : m('hiddenOrder'), m('notOrdered')].join(' · '), link: need.order.id })),
    ...delayed.map(item => ({ key: 'late' + item.id, title: m('watchDelayed', { name: stock.materials.find(entry => entry.id === item.materialId)?.name ?? item.name }), text: [day(item.firstOn) + ' → ' + day(item.on), item.orderId && orderRef(item.orderId)].filter(Boolean).join(' · '), link: item.orderId })),
  ];
  return <div className="sa-portal st2 mt-page mt-stack">
    <div className="mt-bar"><div>{m('readOnly')}<small>{[stock.since && m('onSince', { date: day(stock.since) }), m('lastStocktake', { date: stock.stocktakeAt ? day(stock.stocktakeAt) : m('never') })].filter(Boolean).join(' · ')}</small></div>
      <button type="button" className="sa-btn sa-btn-outline" disabled={asking} onClick={() => void ask()}>{m(asking ? 'asking' : 'askStocktake')}</button></div>
    {asked && <p className="mt-dim" role="status">{asked}</p>}
    <Kpis items={[
      { label: m('kpi_tracked'), value: number(stock.materials.length, 0), note: m('kpi_materialsNote', { fabrics: fabrics.length, others: stock.materials.length - fabrics.length }) },
      { label: m('kpi_short'), value: number(plan.short.length, 0), bad: plan.short.length > 0, note: plan.short.slice(0, 3).map(order => order.id ? orderRef(order.id) : m('hiddenOrder')).join(', ') || m('kpi_shortNone') },
      { label: m('kpi_low'), value: number(low.length, 0), note: m('kpi_lowNote') },
      { label: m('kpi_coming'), value: number(coming.length, 0), note: delayed.length ? m('delayedCount', { count: delayed.length }) : m('noneDelayed'), bad: delayed.length > 0 },
      { label: m('kpi_waste90'), value: waste === null ? '—' : number(waste) + '%', note: stock.averageWaste != null ? m('cerigaAverage', { value: number(stock.averageWaste) }) : m('noAverage') },
    ]} />
    <div className="mt-wide">
      <Card title={m('fabricStock')} hint={m('fabricStockHelp')}>{!fabrics.length ? <p className="st-empty">{m('noFabrics')}</p> : <div className="st-table-wrap"><table className="st2-table"><thead><tr><th scope="col">{m('col_material')}</th><th scope="col" className="is-number">{m('col_free')}</th><th scope="col" className="is-number">{m('col_reserved')}</th><th scope="col">{m('f_certificate')}</th><th scope="col"><span className="sr-only">{m('col_status')}</span></th></tr></thead>
        <tbody>{fabrics.map(item => <tr key={item.material.id}><th scope="row"><span className="mt-name"><Swatch hex={item.material.hex} /><span>{materialName(item.material)}<small>{item.material.supplier}</small></span></span></th><td className={'is-number' + (item.free < 0 ? ' mt-negative' : '')}>{amount(item.free, item.material.unit)}</td><td className="is-number">{item.reserved ? amount(item.reserved, item.material.unit) : '—'}</td><td>{item.material.certificate || '—'}</td><td><HoldingChip holding={item} /></td></tr>)}</tbody></table></div>}</Card>
      <div className="mt-stack">
        <Card title={m('fastOrders')}>{!ready.length ? <p className="st-empty">{m('noFastOrders')}</p> : <ul className="mt-list">{ready.map(item => <li key={item.material.id}><span><b>{materialName(item.material)} · {amount(item.free, item.material.unit, 0)}</b><small>{m('piecesNoWait', { count: item.pieces, value: number(item.pieces, 0), garment: garmentLabel(item.garment) })}</small></span></li>)}</ul>}<p className="st2-foot">{m('fastOrdersNote')}</p></Card>
        <Card title={m('watch')}>{!watch.length ? <p className="st-empty">{m('nothingToWatch')}</p> : <ul className="mt-list">{watch.map(item => <li key={item.key}><span><b>{item.title}</b><small>{item.link ? <Link to={'/superadmin/orders/' + item.link}>{item.text}</Link> : item.text}</small></span></li>)}</ul>}</Card>
      </div>
    </div>
  </div>;
}
