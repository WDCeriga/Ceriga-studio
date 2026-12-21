import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, Plus, Upload } from 'lucide-react';
import { translateInterfaceLabel } from '../../i18n/i18n';
import { garmentLabel } from '../../lib/schedule';
import { getSupabase } from '../../lib/supabaseClient';
import {
  amount, averageUse, day, LEARN_AFTER, m, materialName, money, number, openSupplies, orderRef, orderTitle, readNumber, runsOut, shortMoney, stockValue, supplyRef, supplyStatus, usageReport, WASTE,
  type HistoryEntry, type Holding, type Material, type MaterialKind, type Stock, type StockPlan,
} from '../../lib/materials';
import { Btn, Labeled, Modal } from '../schedule/scheduleParts';
import { Card, Chip, Failure, kindLabel, Kpis, minus, NumberInput, sendNumber, Swatch, useSaving, type Tone } from './parts';
import { MaterialDialog, ReceiveForm, SupplierDialog, SupplyDialog } from './Dialogs';
import type { StockApi } from './useStock';

type Props = { api: StockApi; stock: Stock; plan: StockPlan };
const holdingTone = (status: Holding['status']): Tone => status === 'short' ? 'bad' : status === 'low' || status === 'onOrder' ? 'warn' : 'good';
export const HoldingChip = ({ holding }: { holding: Holding }) => <Chip tone={holdingTone(holding.status)}>{holding.status === 'short' ? m('shortBy', { amount: amount(holding.short, holding.material.unit) }) : m('status_' + holding.status)}</Chip>;
const orderLink = (id: string | null, name: string | null) => id ? <Link to={'/manufacturer/orders/' + id + '?tab=materials'}>{[orderRef(id), name].filter(Boolean).join(' · ')}</Link> : <span>{m('hiddenOrder')}</span>;
const cost = (stock: Stock, item: Material) => item.cost === null || !item.costCurrency ? '—' : m('perUnit', { price: money(item.cost, item.costCurrency), unit: m('unit_' + item.unit) });

/** MF02: every material, with what is held back for confirmed orders. */
export function StockList({ api, stock, plan, onOpen }: Props & { onOpen: (id: string) => void }) {
  const [kind, setKind] = useState<MaterialKind | 'all'>('all'), [adding, setAdding] = useState(false);
  const holdings = [...plan.holdings.values()], shown = holdings.filter(item => kind === 'all' || item.material.kind === kind), coming = openSupplies(stock).sort((a, b) => a.on.localeCompare(b.on));
  const fabrics = stock.materials.filter(item => item.kind === 'fabric').length, value = stockValue(stock), low = holdings.filter(item => item.status === 'low');
  return <div className="mt-stack">
    <Kpis items={[
      { label: m('kpi_materials'), value: number(stock.materials.length, 0), note: m('kpi_materialsNote', { fabrics, others: stock.materials.length - fabrics }) },
      { label: m('kpi_short'), value: number(plan.short.length, 0), note: plan.short.length ? plan.short.slice(0, 3).map(order => order.id ? orderRef(order.id) : m('hiddenOrder')).join(', ') : m('kpi_shortNone'), bad: plan.short.length > 0 },
      { label: m('kpi_low'), value: number(low.length, 0), note: m('kpi_lowNote') },
      { label: m('kpi_coming'), value: m('deliveries', { count: coming.length, value: number(coming.length, 0) }), note: coming[0] ? m('nextOn', { date: day(coming[0].on) }) : m('nothingComing') },
      ...(stock.costs ? [{ label: m('kpi_value'), value: value[0] ? shortMoney(value[0].total, value[0].currency) : '—', note: value.length > 1 ? m('moreCurrencies') : value[0] ? m('atCost') : m('noCosts') }] : []),
    ]} />
    <Card title={m('stockTitle')} action={<div className="sc-views" role="group" aria-label={m('filter')}>{(['all', 'fabric', 'trim', 'packaging', 'other'] as const).map(id => <button type="button" key={id} aria-pressed={kind === id} onClick={() => setKind(id)}>{m(id === 'all' ? 'all' : 'kinds_' + id)}</button>)}</div>}>
      {!shown.length ? <div className="st-empty">{m(stock.materials.length ? 'noneOfKind' : 'noMaterials')} <button type="button" className="st2-link" onClick={() => setAdding(true)}>{m('addMaterial')}</button></div>
        : <div className="st-table-wrap"><table className="st2-table"><thead><tr><th scope="col">{m('col_material')}</th><th scope="col" className="is-number">{m('col_inStock')}</th><th scope="col" className="is-number">{m('col_reserved')}</th><th scope="col" className="is-number">{m('col_free')}</th><th scope="col">{m('col_lots')}</th>{stock.costs && <th scope="col">{m('col_cost')}</th>}<th scope="col"><span className="sr-only">{m('col_status')}</span></th></tr></thead>
          <tbody>{shown.map(item => <tr key={item.material.id}><th scope="row"><span className="mt-name"><Swatch hex={item.material.hex} /><span><button type="button" onClick={() => onOpen(item.material.id)}>{materialName(item.material)}</button><small>{[kindLabel(item.material), item.material.supplier, item.material.certificate].filter(Boolean).join(' · ')}</small></span></span></th>
            <td className="is-number">{amount(item.material.quantity, item.material.unit)}</td><td className="is-number">{item.reserved ? amount(item.reserved, item.material.unit) : '—'}</td><td className={'is-number' + (item.free < 0 ? ' mt-negative' : '')}>{amount(item.free, item.material.unit)}</td>
            <td>{item.material.lots.length ? item.material.lots.map(lot => lot.lot).slice(0, 2).join(', ') + (item.material.lots.length > 2 ? ' +' + (item.material.lots.length - 2) : '') : '—'}</td>{stock.costs && <td>{cost(stock, item.material)}</td>}<td><HoldingChip holding={item} /></td></tr>)}</tbody></table></div>}
      <p className="st2-foot">{m('freeExplained')}</p>
    </Card>
    {adding && <MaterialDialog api={api} stock={stock} onClose={() => setAdding(false)} />}
  </div>;
}

/** MF03: one material, its dye lots, what it is held for, how much each garment takes and everything that changed it. */
export function MaterialDetail({ api, stock, plan, id, onBack }: Props & { id: string; onBack: () => void }) {
  const holding = plan.holdings.get(id), [history, setHistory] = useState<HistoryEntry[] | null>(null), [historyError, setHistoryError] = useState(''), [dialog, setDialog] = useState<'edit' | 'receive' | 'remove' | null>(null);
  const version = holding && JSON.stringify([holding.material.quantity, holding.material.lots.length]);
  useEffect(() => {
    let alive = true;
    void getSupabase().rpc('factory_material_history', { p_material: id }).then(({ data, error }) => { if (!alive) return; setHistoryError(error?.message ?? ''); if (!error) setHistory(Array.isArray(data) ? data as HistoryEntry[] : []); });
    return () => { alive = false; };
  }, [id, version]);
  if (!holding) return <div className="mt-stack"><button type="button" className="st2-link" onClick={onBack}><ArrowLeft size={14} aria-hidden />{m('backToStock')}</button><p className="st-empty">{m('materialGone')}</p></div>;
  const { material } = holding, ends = runsOut(stock, material), lotUse = new Map(holding.needs.filter(need => need.lot).map(need => [need.lot!.id, need]));
  const garments = [...new Set([...material.estimates.map(item => item.garment), ...stock.logs.filter(log => log.usage.some(row => row.materialId === id)).map(log => log.garment), ...stock.orders.filter(order => holding.needs.some(need => need.order.key === order.key)).map(order => order.garment)].filter(Boolean))];
  return <div className="mt-stack">
    <div className="mt-detail-head"><div><button type="button" className="st2-link" onClick={onBack}><ArrowLeft size={14} aria-hidden />{m('backToStock')}</button><h2><Swatch hex={material.hex} />{materialName(material)}</h2><p>{[kindLabel(material), material.supplier, material.certificate].filter(Boolean).join(' · ')}</p></div>
      <div className="mt-actions"><Btn onClick={() => setDialog('edit')}>{m('editMaterial')}</Btn><Btn onClick={() => setDialog('remove')}>{m('remove')}</Btn></div></div>
    <Kpis items={[
      { label: m('col_inStock'), value: amount(material.quantity, material.unit), note: m('lotsCount', { count: material.lots.length }) },
      { label: m('col_reserved'), value: amount(holding.reserved, material.unit), note: m('ordersCount', { count: holding.needs.length, value: holding.needs.length }) },
      { label: m('col_free'), value: amount(holding.free, material.unit), note: material.reorderAt ? m(holding.free < material.reorderAt ? 'belowReorder' : 'aboveReorder', { amount: amount(material.reorderAt, material.unit) }) : m('noReorder'), bad: holding.free < material.reorderAt },
      { label: m('runsOut'), value: ends ? '~' + day(ends) : '—', note: m(ends ? 'atCurrentPace' : 'needsLogs') },
    ]} />
    <div className="mt-wide"><Card title={m('lotsTitle')} hint={m('lotsHelp')} action={<Btn kind="primary" onClick={() => setDialog('receive')}><Plus size={14} aria-hidden />{m('receiveRolls')}</Btn>}>
        {!material.lots.length ? <p className="st-empty">{m('noLots')}</p> : <div className="st-table-wrap"><table className="st2-table"><thead><tr><th scope="col">{m('col_lot')}</th><th scope="col" className="is-number">{m('f_rolls')}</th><th scope="col" className="is-number">{m('unitName_' + material.unit)}</th><th scope="col">{m('col_received')}</th><th scope="col">{m('col_use')}</th></tr></thead>
          <tbody>{material.lots.map(lot => { const need = lotUse.get(lot.id); return <tr key={lot.id}><th scope="row">{lot.lot || '—'}</th><td className="is-number">{lot.rolls ?? '—'}</td><td className="is-number">{number(lot.quantity)}</td><td>{day(lot.on)}</td><td>{need ? orderLink(need.order.id, null) : <Chip tone="good">{m('free')}</Chip>}</td></tr>; })}</tbody></table></div>}</Card>
      <Card title={m('reservedFor')}>{!holding.needs.length ? <p className="st-empty">{m('noReservations')}</p> : <ul className="mt-list">{holding.needs.map(need => <li key={need.order.key}><span>{orderLink(need.order.id, need.order.name ? [need.order.name].join('') : null)}<small>{[need.needed !== null && amount(need.needed, material.unit), need.order.units && m('units', { count: need.order.units, value: number(need.order.units, 0) }), need.lot && m('lotNamed', { lot: need.lot.lot })].filter(Boolean).join(' · ')}</small></span><span>{need.status === 'short' ? <Chip tone="bad">{m('shortBy', { amount: amount(need.missing, material.unit) })}</Chip> : need.status === 'onOrder' ? <Chip tone="info">{m('status_onOrder')}</Chip> : <Chip tone="good">{m('status_reserved')}</Chip>}</span></li>)}</ul>}</Card></div>
    <div className="mt-wide"><Estimates api={api} stock={stock} material={material} garments={garments} />
      <MaterialSettings api={api} stock={stock} material={material} /></div>
    <Card title={m('historyTitle')}>{historyError ? <Failure message={historyError} retry={() => setHistory(null)} /> : !history ? <p className="st-loading">{m('loading')}</p> : !history.length ? <p className="st-empty">{m('noHistory')}</p>
      : <div className="st-table-wrap"><table className="st2-table"><thead><tr><th scope="col">{m('col_date')}</th><th scope="col">{m('col_what')}</th><th scope="col" className="is-number">{m('col_change')}</th><th scope="col">{m('col_by')}</th></tr></thead>
        <tbody>{history.map(entry => <tr key={entry.id}><td>{day(entry.at)}</td><td>{historyText(entry, material)}</td><td className={'is-number' + (entry.change < 0 ? ' mt-negative' : '')}>{minus(entry.change, material.unit)}</td><td>{entry.who || '—'}</td></tr>)}</tbody></table></div>}</Card>
    {dialog === 'edit' && <MaterialDialog api={api} stock={stock} material={material} onClose={() => setDialog(null)} />}
    {dialog === 'receive' && <ReceiveForm api={api} stock={stock} material={material} onDone={() => setDialog(null)} />}
    {dialog === 'remove' && <RemoveDialog api={api} material={material} onClose={removed => { setDialog(null); if (removed) onBack(); }} />}
  </div>;
}
function historyText(entry: HistoryEntry, material: Material) {
  const ref = entry.orderId ? orderRef(entry.orderId) : '', lot = entry.lot ? m('lotNamed', { lot: entry.lot }) : '';
  const parts = entry.kind === 'received' ? [m('h_received'), lot, entry.details.rolls && m('rollsCount', { count: entry.details.rolls }), entry.details.number && supplyRef({ number: entry.details.number })]
    : entry.kind === 'cutting' ? [m('h_cutting'), ref, entry.details.estimate !== undefined && m('estimateWas', { amount: amount(entry.details.estimate, material.unit) })]
    : entry.kind === 'undo' ? [m('h_undo'), ref] : entry.kind === 'stocktake' ? [m('h_stocktake'), lot] : entry.kind === 'opening' ? [m('h_opening'), entry.details.source && m('from_' + entry.details.source)] : [m('h_correction'), lot];
  return parts.filter(Boolean).join(' · ');
}
function RemoveDialog({ api, material, onClose }: { api: Pick<StockApi, 'save'>; material: Material; onClose: (removed: boolean) => void }) {
  const saving = useSaving(api, () => onClose(true));
  return <Modal title={m('removeTitle', { name: materialName(material) })} help={m('removeHelp')} busy={saving.busy} error={saving.error} submit={m('remove')} onClose={() => onClose(false)} onSubmit={() => void saving.run('factory_material_save', { p_id: material.id, p_material: {}, p_remove: true })} />;
}
/** Fabric per garment: the factory's own estimate next to what cutting logs show. */
function Estimates({ api, stock, material, garments }: { api: StockApi; stock: Stock; material: Material; garments: string[] }) {
  const [editing, setEditing] = useState<{ garment: string; perUnit: string; waste: string } | null>(null), saving = useSaving(api, () => setEditing(null));
  const choices = [...new Set([...stock.garments, ...garments])].filter(name => !material.estimates.some(item => item.garment === name));
  const submit = () => { if (!editing?.garment.trim() || sendNumber(editing.perUnit) === null || sendNumber(editing.waste) === null) { saving.setError(m('wrong_perUnit')); return; } void saving.run('factory_material_estimate_save', { p_material: material.id, p_garment: editing.garment.trim(), p_per_unit: sendNumber(editing.perUnit), p_waste: sendNumber(editing.waste) || '0' }); };
  return <Card title={m(material.kind === 'fabric' ? 'perGarmentTitle' : 'perGarmentTrim')} hint={m('perGarmentHelp')} action={<Btn onClick={() => setEditing({ garment: choices[0] ?? '', perUnit: '', waste: '5' })}><Plus size={14} aria-hidden />{m('addGarment')}</Btn>}>
    {!garments.length ? <p className="st-empty">{m('noEstimates')}</p> : <div className="st-table-wrap"><table className="st2-table"><thead><tr><th scope="col">{m('col_garment')}</th><th scope="col" className="is-number">{m('col_estimate')}</th><th scope="col" className="is-number">{m('col_average')}</th><th scope="col" className="is-number">{m('col_waste')}</th><th scope="col"><span className="sr-only">{m('edit')}</span></th></tr></thead>
      <tbody>{garments.map(garment => { const estimate = material.estimates.find(item => item.garment === garment), average = averageUse(stock, material, garment); return <tr key={garment}><th scope="row">{garmentLabel(garment)}</th>
        <td className="is-number">{estimate ? amount(estimate.perUnit, material.unit, 2) : <span className="mt-sub">{m('notSet')}</span>}</td><td className="is-number">{average ? amount(average.perUnit, material.unit, 2) : '—'}{average && <small className="mt-sub">{m('fromOrders', { count: average.orders })}</small>}</td>
        <td className="is-number">{average?.waste != null ? number(average.waste) + '%' : estimate ? number(estimate.waste) + '%' : '—'}</td><td><button type="button" className="st2-link" onClick={() => setEditing({ garment, perUnit: estimate ? String(estimate.perUnit) : '', waste: estimate ? String(estimate.waste) : '5' })}>{m(estimate ? 'edit' : 'set')}</button></td></tr>; })}</tbody></table></div>}
    <p className="st2-foot">{m('sizesScale', { count: LEARN_AFTER })}</p>
    {editing && <Modal title={m('perGarmentTitle')} help={materialName(material)} busy={saving.busy} error={saving.error} submit={m('save')} onClose={() => setEditing(null)} onSubmit={submit}><div className="mt-form">
      <Labeled label={m('col_garment')}><input className="sa-input" required list="mt-garments" maxLength={80} value={editing.garment} onChange={event => setEditing({ ...editing, garment: event.target.value })} /><datalist id="mt-garments">{choices.map(name => <option key={name} value={name}>{garmentLabel(name)}</option>)}</datalist></Labeled>
      <div className="sc-fields"><Labeled label={m('perPiece')} hint={m('perPieceHint')}><NumberInput value={editing.perUnit} onChange={perUnit => setEditing({ ...editing, perUnit })} unit={material.unit} /></Labeled><Labeled label={m('col_waste')}><NumberInput value={editing.waste} onChange={waste => setEditing({ ...editing, waste })} suffix="%" /></Labeled></div>
    </div></Modal>}
  </Card>;
}
/** Unit, reorder level, cost and supplier, saved one at a time. */
function MaterialSettings({ api, stock, material }: { api: StockApi; stock: Stock; material: Material }) {
  const [reorder, setReorder] = useState(String(material.reorderAt || '')), [price, setPrice] = useState(material.cost === null ? '' : String(material.cost)), [error, setError] = useState('');
  useEffect(() => { setReorder(String(material.reorderAt || '')); setPrice(material.cost === null ? '' : String(material.cost)); }, [material.reorderAt, material.cost]);
  const save = async (patch: Record<string, unknown>) => { setError(await api.save('factory_material_save', { p_id: material.id, p_material: patch, p_remove: false })); };
  const commit = (text: string, key: 'reorderAt' | 'cost', current: number | null) => { const value = sendNumber(text); if (value === null) { setError(m('wrong_' + key)); return; } if ((readNumber(text) ?? null) !== (key === 'reorderAt' ? current || null : current)) void save(key === 'cost' ? { cost: value, currency: stock.currency } : { reorderAt: value }); };
  return <Card title={m('settingsTitle')}><div className="mt-form">
    <Labeled label={m('f_unit')} hint={m('unitChangeHint')}><select className="sa-input sa-select" value={material.unit} onChange={event => void save({ unit: event.target.value })}>{(['metres', 'kg', 'yards', 'rolls', 'units', 'cones'] as const).map(unit => <option key={unit} value={unit}>{m('unitName_' + unit)}</option>)}</select></Labeled>
    <Labeled label={m('f_reorder')}><NumberInput value={reorder} onChange={setReorder} onBlur={() => commit(reorder, 'reorderAt', material.reorderAt)} unit={material.unit} /></Labeled>
    {stock.costs && <Labeled label={m('f_cost', { unit: m('unit_' + material.unit) })}><NumberInput value={price} onChange={setPrice} onBlur={() => commit(price, 'cost', material.cost)} suffix={material.costCurrency ?? stock.currency} /></Labeled>}
    <Labeled label={m('f_supplier')}><select className="sa-input sa-select" value={material.supplierId ?? ''} onChange={event => void save({ supplierId: event.target.value || null, supplier: '' })}><option value="">{m('noSupplier')}</option>{stock.suppliers.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Labeled>
    {error && <p role="alert" className="sc-alert">{translateInterfaceLabel(error)}</p>}
  </div></Card>;
}

/** MF04: supplier orders and fabric the brand sends, receiving deliveries, and the factory's suppliers. */
export function Deliveries({ api, stock }: Omit<Props, 'plan'>) {
  const [dialog, setDialog] = useState<{ kind: 'supply'; id?: string } | { kind: 'supplier' } | null>(null), [showAll, setShowAll] = useState(false);
  const all = [...stock.supplies].sort((a, b) => Number(!!a.receivedOn) - Number(!!b.receivedOn) || (a.receivedOn ? (b.receivedOn ?? '').localeCompare(a.receivedOn) : a.on.localeCompare(b.on))), list = showAll ? all : all.slice(0, 12);
  const name = (materialId: string | null, fallback: string) => { const item = stock.materials.find(entry => entry.id === materialId); return item ? materialName(item) : fallback; };
  const unitOf = (materialId: string | null) => stock.materials.find(entry => entry.id === materialId)?.unit ?? 'units';
  return <div className="mt-stack">
    <Card title={m('supplyOrders')} hint={m('supplyOrdersHelp')} action={<Btn kind="primary" onClick={() => setDialog({ kind: 'supply' })}><Plus size={14} aria-hidden />{m('newSupply')}</Btn>}>
      {!all.length ? <p className="st-empty">{m('noSupplies')}</p> : <div className="st-table-wrap"><table className="st2-table"><thead><tr><th scope="col">{m('col_order')}</th><th scope="col">{m('f_supplier')}</th><th scope="col" className="is-number">{m('col_amount')}</th><th scope="col">{m('col_for')}</th><th scope="col">{m('col_arrives')}</th><th scope="col"><span className="sr-only">{m('col_status')}</span></th></tr></thead>
        <tbody>{list.map(item => { const status = supplyStatus(item, stock.today); return <tr key={item.id}><th scope="row"><button type="button" className="mt-link" onClick={() => setDialog({ kind: 'supply', id: item.id })}>{supplyRef(item)}</button><small className="mt-sub">{name(item.materialId, item.name)}</small></th>
          <td>{item.source === 'brand' ? m('source_brand') : item.supplier || '—'}</td><td className="is-number">{item.quantity ? amount(item.quantity, unitOf(item.materialId)) : '—'}{item.received > 0 && !item.receivedOn && <small className="mt-sub">{m('receivedSoFar', { amount: amount(item.received, unitOf(item.materialId)) })}</small>}</td>
          <td>{item.orderId ? orderLink(item.orderId, item.orderName) : item.forOrder ? m('hiddenOrder') : m('forStock')}</td><td>{item.receivedOn ? '—' : day(item.on)}{!item.receivedOn && item.on !== item.firstOn && <small className="mt-sub">{m('wasOn', { date: day(item.firstOn) })}</small>}</td>
          <td><Chip tone={status === 'received' ? 'plain' : status === 'delayed' ? 'bad' : status === 'confirmed' ? 'good' : 'warn'}>{status === 'received' ? m('receivedOnDay', { date: day(item.receivedOn) }) : m('supply_' + status)}</Chip></td></tr>; })}</tbody></table></div>}
      {all.length > 12 && <button type="button" className="st2-link" onClick={() => setShowAll(!showAll)}>{m(showAll ? 'showLess' : 'showAll', { count: all.length })}</button>}
      <p className="st2-foot">{m('scheduleNote')}</p>
    </Card>
    <div className="mt-wide">
      <ReceiveForm api={api} stock={stock} inline />
      <Card title={m('suppliersTitle')} action={<Btn onClick={() => setDialog({ kind: 'supplier' })}><Plus size={14} aria-hidden />{m('add')}</Btn>}>
        {!stock.suppliers.length ? <p className="st-empty">{m('noSuppliers')}</p> : <ul className="mt-list">{stock.suppliers.map(item => <li key={item.id}><span><b>{item.name}</b><small>{[item.supplies, item.leadDays !== null && m('daysCount', { count: item.leadDays }), item.minimum && m('minimumIs', { value: item.minimum })].filter(Boolean).join(' · ') || '—'}</small></span><SupplierRemove api={api} id={item.id} name={item.name} /></li>)}</ul>}
      </Card>
    </div>
    {dialog?.kind === 'supply' && <SupplyDialog api={api} stock={stock} supply={stock.supplies.find(item => item.id === dialog.id)} onClose={() => setDialog(null)} />}
    {dialog?.kind === 'supplier' && <SupplierDialog api={api} onClose={() => setDialog(null)} />}
  </div>;
}
function SupplierRemove({ api, id, name }: { api: StockApi; id: string; name: string }) {
  const [asking, setAsking] = useState(false), saving = useSaving(api, () => setAsking(false));
  return <>{<button type="button" className="st2-link" aria-label={m('removeNamed', { name })} onClick={() => setAsking(true)}>{m('remove')}</button>}
    {asking && <Modal title={m('removeNamed', { name })} help={m('removeSupplierHelp')} busy={saving.busy} error={saving.error} submit={m('remove')} onClose={() => setAsking(false)} onSubmit={() => void saving.run('factory_supplier_save', { p_id: id, p_supplier: {}, p_remove: true })} />}</>;
}

/** MF07: what orders really used, wasted and cost. */
export function Usage({ stock }: { stock: Stock }) {
  const [days, setDays] = useState(90), report = useMemo(() => usageReport(stock, days), [stock, days]), top = report.perOrder.sort((a, b) => b.total - a.total).slice(0, 6), worst = Math.max(...report.reasons.map(item => item.share), 1);
  const learned = report.garments.find(item => item.learned !== null && Math.abs(item.learned) >= 3);
  const change = report.waste !== null && report.wasteBefore !== null ? report.waste - report.wasteBefore : null;
  return <div className="mt-stack">
    <div className="mt-actions"><label className="st2-filter"><span className="sr-only">{m('period')}</span><select className="sa-input sa-select" value={days} onChange={event => setDays(Number(event.target.value))}>{[30, 90, 180, 365].map(value => <option key={value} value={value}>{m('lastDays', { count: value })}</option>)}</select></label></div>
    <Kpis items={[
      { label: m('kpi_used'), value: report.fabric[0] ? amount(report.fabric[0].used, report.fabric[0].unit, 0) : '—', note: report.fabric.length > 1 ? report.fabric.slice(1).map(item => '+ ' + amount(item.used, item.unit, 0)).join(' ') : m('ordersCount', { count: report.orders, value: report.orders }) },
      { label: m('kpi_waste'), value: report.waste === null ? '—' : number(report.waste) + '%', note: change === null ? m('wasteNote') : <span className={change <= 0 ? 'mt-down' : 'mt-up'}>{(change <= 0 ? '▼ ' : '▲ ') + m('points', { value: number(Math.abs(change)) })}</span> },
      { label: m('kpi_versus'), value: report.versus === null ? '—' : (report.versus > 0 ? '+' : '') + number(report.versus) + '%', note: report.versus === null ? m('versusNone') : m(report.versus > 1 ? 'versusMore' : report.versus < -1 ? 'versusLess' : 'versusSame') },
      ...(stock.costs ? [
        { label: m('kpi_cost'), value: report.cost[0] ? shortMoney(report.cost[0].total, report.cost[0].currency) : '—', note: report.uncosted ? m('uncosted', { count: report.uncosted }) : m('onOrders', { count: report.orders - report.uncosted, value: report.orders - report.uncosted }) },
        { label: m('kpi_perUnit'), value: report.perUnit ? money(report.perUnit.value, report.perUnit.currency) : '—', note: m('perUnitNote') },
      ] : []),
    ]} />
    {!report.orders ? <Card title={m('usageEmptyTitle')}><p className="st-empty">{m('usageEmpty')}</p></Card> : <>
      <div className="mt-wide"><Card title={m('byGarment')} hint={m('byGarmentHelp')}>{!report.garments.length ? <p className="st-empty">{m('noFabricLogs')}</p> : <div className="st-table-wrap"><table className="st2-table"><thead><tr><th scope="col">{m('col_garment')}</th><th scope="col" className="is-number">{m('col_estimate')}</th><th scope="col" className="is-number">{m('col_actual')}</th><th scope="col" className="is-number">{m('col_waste')}</th><th scope="col" className="is-number">{m('col_orders')}</th></tr></thead>
          <tbody>{report.garments.map(item => <tr key={item.garment}><th scope="row">{garmentLabel(item.garment)}</th><td className="is-number">{item.estimate === null ? '—' : amount(item.estimate, item.unit, 2)}</td><td className="is-number">{amount(item.actual, item.unit, 2)}</td><td className="is-number">{item.waste === null ? '—' : number(item.waste) + '%'}</td><td className="is-number">{item.orders}</td></tr>)}</tbody></table></div>}
          {learned && <p className="mt-note is-info">{m(learned.learned! > 0 ? 'learnedMore' : 'learnedLess', { garment: garmentLabel(learned.garment), value: number(Math.abs(learned.learned!), 0) })}</p>}</Card>
        {stock.costs && <Card title={m('costPerOrder')}>{!top.length ? <p className="st-empty">{m('noOrderCosts')}</p> : <ul className="mt-list">{top.map((item, index) => <li key={(item.orderId ?? '') + index}><span>{item.orderId ? orderLink(item.orderId, item.name) : orderTitle(item)}<small>{m('perUnitShort', { price: money(item.each, item.currency) })}</small></span><span className="is-value">{money(item.total, item.currency, 0)}</span></li>)}</ul>}<p className="st2-foot">{m('costsFeed')}</p></Card>}</div>
      <Card title={m('wasteFrom')} hint={m('wasteFromHelp')}>{!report.reasons.length ? <p className="st-empty">{m('noWasteReasons')}</p> : <ul className="mt-waste">{report.reasons.map(item => <li key={item.reason}><div><span>{m('waste_' + item.reason)}</span><b>{number(item.share)}%</b></div><span className="is-track"><i style={{ width: Math.max(2, item.share / worst * 100) + '%' }} /></span></li>)}</ul>}</Card>
    </>}
  </div>;
}
export const wasteReasons = WASTE;

/** MF01: what tracking stock gives, before it is turned on. */
export function SetupState({ onImport, onAdd, onOrders, wanted }: { onImport: () => void; onAdd: () => void; onOrders: () => void; wanted: number }) {
  return <Card title={m('whatYouGet')}>
    <div className="mt-tiles">{['shortages', 'reserved', 'log', 'costs'].map(id => <div key={id}><b>{m('get_' + id)}</b><p>{m('get_' + id + 'Help')}</p></div>)}</div>
    <div className="mt-actions"><Btn kind="primary" onClick={onImport}><Upload size={14} aria-hidden />{m('uploadSheet')}</Btn><Btn onClick={onAdd}><Plus size={14} aria-hidden />{m('addOneByOne')}</Btn><Btn onClick={onOrders} disabled={!wanted}>{m('startWithOrders')}</Btn></div>
    <p className="st2-foot">{m('setupTime')}</p>
  </Card>;
}
