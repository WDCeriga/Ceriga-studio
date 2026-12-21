import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, ImagePlus, X } from 'lucide-react';
import { translateInterfaceLabel } from '../../i18n/i18n';
import { getSupabase } from '../../lib/supabaseClient';
import {
  amount, averageUse, day, fabricName, logCost, m, materialName, money, missingFabric, needsOf, number, openSupplies, readNumber, round, supplyRef, supplyStatus, WASTE,
  type Need, type Stock, type StockOrder, type StockPlan, type Waste,
} from '../../lib/materials';
import { Card } from '../manufacturer/order/parts';
import { Chip, Swatch } from './parts';
import { draftFromFabric, MaterialDialog, SupplyDialog } from './Dialogs';
import { announceStock, type StockApi } from './useStock';

/** The Materials tab of one order (Figma MF05) and the cutting check-in (MF06). Shortages only warn: nothing here stops an order. */
type Props = { api: StockApi; stock: Stock; plan: StockPlan; orderId: string; permissions: string[] };
export const shortCount = (plan: StockPlan, orderId: string) => needsOf(plan, orderId).filter(need => need.status === 'short' && !need.ignored).length;
const tone = (need: Need) => need.ignored ? 'plain' : need.status === 'short' ? 'bad' : need.status === 'onOrder' ? 'info' : need.status === 'unknown' ? 'warn' : 'good';
const statusText = (need: Need) => need.ignored ? m('status_ignored') : need.status === 'short' ? m('shortBy', { amount: amount(need.missing, need.material.unit) }) : m('status_' + need.status);

export function OrderMaterialsTab({ api, stock, plan, orderId, permissions }: Props) {
  const order = stock.orders.find(item => item.id === orderId), needs = needsOf(plan, orderId), edit = permissions.includes('inventory');
  const [busy, setBusy] = useState(''), [error, setError] = useState(''), [dialog, setDialog] = useState<{ kind: 'supply'; need?: Need; brand?: boolean } | { kind: 'add' } | null>(null), [adding, setAdding] = useState('');
  if (!order) return <Card title={m('orderNotPlanned')} text={m('orderNotPlannedText')} />;
  const log = stock.logs.find(item => item.orderId === orderId), missing = missingFabric(stock, order), short = needs.filter(need => need.status === 'short' && !need.ignored);
  const brand = stock.supplies.filter(item => item.orderId === orderId && item.source === 'brand'), coming = openSupplies(stock).filter(item => item.orderId === orderId || needs.some(need => need.material.id === item.materialId && !item.forOrder));
  const choose = async (need: Need | { material: { id: string } }, choice: Record<string, unknown>, key: string) => { setBusy(key); setError(await api.save('factory_order_material_save', { p_order: orderId, p_material: need.material.id, p_choice: choice })); setBusy(''); };
  const extra = stock.materials.filter(item => !needs.some(need => need.material.id === item.id));
  return <div className="op-columns"><div>
    {short.length > 0 && <p className="ob-note op-short" role="status"><AlertTriangle size={16} aria-hidden /><span><b>{m('shortBanner', { count: short.length })}</b> {m('shortBannerText', { names: short.map(need => materialName(need.material)).join(', ') })}</span></p>}
    {order.cut && log ? <CutSummary api={api} stock={stock} order={order} edit={edit} /> : <Card title={m('orderNeeds')} text={order.units ? m('orderNeedsHelp', { count: order.units, value: number(order.units, 0) }) : m('orderNeedsNoUnits')}>
      {!needs.length && !missing && !brand.length ? <p className="ob-muted">{m('nothingLinked')}</p> : <table className="mt-table"><thead><tr><th scope="col">{m('col_material')}</th><th scope="col">{m('col_needed')}</th><th scope="col">{m('col_freeInStock')}</th><th scope="col">{m('col_status')}</th><th scope="col"><span className="sr-only">{m('col_next')}</span></th></tr></thead>
        <tbody>{needs.map(need => <tr key={need.material.id}><th scope="row"><span className="mt-name"><Swatch hex={need.material.hex} /><span>{edit ? <Link to={'/manufacturer/settings/materials?material=' + need.material.id}>{materialName(need.material)}</Link> : materialName(need.material)}<small>{need.auto ? m('fromTechPack') : m('addedByYou')}{need.each && ' · ' + m('eachFrom_' + need.each.from, { amount: amount(need.each.value, need.material.unit, 2) })}</small></span></span></th>
          <td data-label={m('col_needed')}>{need.needed === null ? '—' : amount(need.needed, need.material.unit)}</td><td data-label={m('col_freeInStock')}>{amount(need.available, need.material.unit)}</td><td data-label={m('col_status')}><Chip tone={tone(need)}>{statusText(need)}</Chip></td>
          <td><NeedNext need={need} edit={edit} busy={busy === need.material.id} stock={stock} onChoose={(choice) => void choose(need, choice, need.material.id)} onOrder={() => setDialog({ kind: 'supply', need })} /></td></tr>)}
          {missing && <tr><th scope="row"><span className="mt-name"><Swatch hex={missing.hex} /><span>{fabricName(missing)}<small>{m('notInList')}</small></span></span></th><td>—</td><td>—</td><td><Chip tone="warn">{m('status_untracked')}</Chip></td><td>{edit && <span className="mt-row-actions"><button type="button" className="ob-button" onClick={() => setDialog({ kind: 'add' })}>{m('addToStock')}</button><button type="button" className="ob-button" onClick={() => setDialog({ kind: 'supply', brand: true })}>{m('brandSupplies')}</button></span>}</td></tr>}
          {brand.map(item => <tr key={item.id}><th scope="row"><span className="mt-name"><Swatch hex={null} /><span>{stock.materials.find(entry => entry.id === item.materialId)?.name ?? item.name}<small>{supplyRef(item)}</small></span></span></th><td>{item.quantity ? number(item.quantity) : '—'}</td><td>—</td><td><Chip tone="info">{m('source_brand')}</Chip></td><td className="ob-muted">{item.receivedOn ? m('receivedOnDay', { date: day(item.receivedOn) }) : m('arrivingOn', { date: day(item.on) })}</td></tr>)}
        </tbody></table>}
      {edit && extra.length > 0 && <form className="mt-foot" onSubmit={event => { event.preventDefault(); if (adding) void choose({ material: { id: adding } }, { used: true }, 'add').then(() => setAdding('')); }}><label>{m('addToOrder')}<select value={adding} onChange={event => setAdding(event.target.value)}><option value="">{m('chooseMaterial')}</option>{extra.map(item => <option key={item.id} value={item.id}>{materialName(item)}</option>)}</select></label><button type="submit" className="ob-button" disabled={!adding || busy === 'add'}>{m('add')}</button></form>}
      {error && <p role="alert" className="ob-note">{translateInterfaceLabel(error)}</p>}
    </Card>}
    {coming.length > 0 && <Card title={m('onTheWay')}><ul className="mt-list">{coming.map(item => { const status = supplyStatus(item, stock.today), name = stock.materials.find(entry => entry.id === item.materialId); return <li key={item.id}><span><b>{name ? materialName(name) : item.name}</b><small>{[supplyRef(item), item.source === 'brand' ? m('source_brand') : item.supplier, item.quantity && name && amount(item.quantity, name.unit)].filter(Boolean).join(' · ')}</small></span><span className="is-value">{day(item.on)}<small><Chip tone={status === 'delayed' ? 'bad' : status === 'confirmed' ? 'good' : 'warn'}>{m('supply_' + status)}</Chip></small></span></li>; })}</ul></Card>}
  </div>
    <aside><Card title={m('howItWorks')}><ul className="mt-steps">{['reserve', 'warn', 'only'].map(id => <li key={id}><b>{m('how_' + id)}</b><small>{m('how_' + id + 'Help')}</small></li>)}</ul></Card>
      {!order.cut && order.cuttable && permissions.includes('production') && <Card title={m('cuttingDone')} text={m('cuttingDoneText')} side={<Link className="ob-button ob-dark" to={'?tab=production&cut=1'}>{m('logCutting')}</Link>} />}</aside>
    {dialog?.kind === 'supply' && <SupplyDialog api={api} stock={stock} start={{ materialId: dialog.need?.material.id, orderId, quantity: dialog.need?.missing, source: dialog.brand ? 'brand' : 'supplier' }} onClose={() => setDialog(null)} />}
    {dialog?.kind === 'add' && missing && <MaterialDialog api={api} stock={stock} start={draftFromFabric(missing)} onClose={() => setDialog(null)} />}
  </div>;
}
function NeedNext({ need, edit, busy, stock, onChoose, onOrder }: { need: Need; edit: boolean; busy: boolean; stock: Stock; onChoose: (choice: Record<string, unknown>) => void; onOrder: () => void }) {
  const [each, setEach] = useState(''), lots = need.material.lots;
  if (need.ignored) return edit ? <span className="mt-row-actions">{m('ignoredText')}<button type="button" className="ob-button" disabled={busy} onClick={() => onChoose({ ignored: false })}>{m('undo')}</button></span> : null;
  if (need.status === 'unknown') return edit ? <form className="mt-row-actions" onSubmit={event => { event.preventDefault(); const value = readNumber(each); if (value) onChoose({ perUnit: String(value) }); }}><input type="text" inputMode="decimal" className="mt-each" aria-label={m('perPieceFor', { name: materialName(need.material) })} placeholder={m('perPieceShort', { unit: m('unit_' + need.material.unit) })} value={each} onChange={event => setEach(event.target.value)} /><button type="submit" className="ob-button" disabled={busy || !readNumber(each)}>{m('save')}</button></form> : <span className="ob-muted">{m('needsPerPiece')}</span>;
  const notes = [need.status === 'onOrder' && need.arrives && m('arrivingReserved', { amount: need.arrives.quantity ? amount(need.arrives.quantity, need.material.unit) : '', date: day(need.arrives.on) }), need.lot && m('lotNamed', { lot: need.lot.lot }), need.split && m('splitLots')].filter(Boolean).join(' · ');
  return <span className="mt-row-actions">{notes}
    {edit && need.status === 'short' && <><button type="button" className="ob-button" onClick={onOrder}>{m('orderFromSupplier')}</button><button type="button" className="ob-button" disabled={busy} onClick={() => onChoose({ ignored: true })}>{m('ignore')}</button></>}
    {edit && need.status !== 'short' && lots.length > 1 && <select aria-label={m('chooseLot')} value={need.lot?.id ?? ''} disabled={busy} onChange={event => onChoose({ lotId: event.target.value || null })}><option value="">{m('anyLot')}</option>{lots.map(lot => <option key={lot.id} value={lot.id}>{m('lotNamed', { lot: lot.lot || day(lot.on) })} · {amount(lot.quantity, need.material.unit)}</option>)}</select>}
    {edit && !need.auto && <button type="button" className="ob-button" disabled={busy} onClick={() => onChoose({ used: false })} aria-label={m('removeNamed', { name: materialName(need.material) })}>{m('remove')}</button>}
    {edit && need.auto && stock.materials.length > 0 && <button type="button" className="ob-button" disabled={busy} onClick={() => onChoose({ used: false })}>{m('notThisFabric')}</button>}
  </span>;
}
function CutSummary({ api, stock, order, edit }: { api: StockApi; stock: Stock; order: StockOrder; edit: boolean }) {
  const log = stock.logs.find(item => item.orderId === order.id)!, total = logCost(log), [busy, setBusy] = useState(false), [error, setError] = useState(''), [asking, setAsking] = useState(false);
  const undo = async () => { setBusy(true); setError(await api.save('factory_cutting_undo', { p_order: order.id })); setBusy(false); setAsking(false); };
  return <Card title={m('cutLogged', { date: day(log.at) })} text={m('piecesCut', { count: log.pieces, value: number(log.pieces, 0) })} side={edit ? asking ? <span className="mt-row-actions">{m('undoSure')}<button type="button" className="ob-button" disabled={busy} onClick={() => void undo()}>{m('undoCutting')}</button><button type="button" className="ob-button" onClick={() => setAsking(false)}>{m('keep')}</button></span> : <button type="button" className="ob-button" onClick={() => setAsking(true)}>{m('undoCutting')}</button> : undefined}>
    <table className="mt-table"><thead><tr><th scope="col">{m('col_material')}</th><th scope="col">{m('col_lot')}</th><th scope="col">{m('col_estimate')}</th><th scope="col">{m('col_used')}</th>{stock.costs && <th scope="col">{m('col_cost')}</th>}</tr></thead>
      <tbody>{log.usage.map((row, index) => <tr key={index}><th scope="row">{row.name}</th><td data-label={m('col_lot')}>{row.lot || '—'}</td><td data-label={m('col_estimate')}>{row.estimate === null ? '—' : amount(row.estimate, row.unit)}</td><td data-label={m('col_used')}>{amount(row.used, row.unit)}</td>{stock.costs && <td data-label={m('col_cost')}>{row.cost === null || !row.currency ? '—' : money(row.used * row.cost, row.currency)}</td>}</tr>)}</tbody></table>
    {stock.costs && <p className="ob-muted">{total ? m('materialCostIs', { value: money(total.total, total.currency) }) : m('materialCostMissing')}</p>}
    {error && <p role="alert" className="ob-note">{translateInterfaceLabel(error)}</p>}
  </Card>;
}

/** MF06: after cutting, the factory says what it really used. The estimate is filled in; left-overs go back to stock. */
type Line = { need: Need; used: string; lotId: string; waste: Record<string, string> };
export function CuttingCheckIn({ api, stock, plan, orderId, factoryId, onDone }: Omit<Props, 'permissions'> & { factoryId: string; onDone: () => void }) {
  const order = stock.orders.find(item => item.id === orderId), needs = useMemo(() => needsOf(plan, orderId).filter(need => !need.ignored), [plan, orderId]);
  const [lines, setLines] = useState<Line[]>(() => needs.map(need => ({ need, used: need.needed !== null ? String(need.needed) : '', lotId: need.lot?.id ?? need.material.lots[0]?.id ?? '', waste: {} })));
  const [pieces, setPieces] = useState(String(order?.units ?? '')), [photos, setPhotos] = useState<{ path: string; url: string }[]>([]), [busy, setBusy] = useState(''), [error, setError] = useState('');
  useEffect(() => () => photos.forEach(photo => URL.revokeObjectURL(photo.url)), []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!order) return <Card title={m('orderNotPlanned')} text={m('orderNotPlannedText')} />;
  if (order.cut) return <Card title={m('alreadyCut')} text={m('alreadyCutText')} side={<Link className="ob-button" to="?tab=materials">{m('seeMaterials')}</Link>} />;
  const set = (index: number, patch: Partial<Line>) => setLines(lines.map((line, at) => at === index ? { ...line, ...patch } : line));
  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy('photos'); setError('');
    for (const file of [...files].slice(0, 8 - photos.length)) {
      if (!file.type.startsWith('image/') || file.size > 15 * 1024 * 1024) { setError(m('photoTooBig')); continue; }
      const path = `${factoryId}/${orderId}/${crypto.randomUUID()}.${(file.name.split('.').pop() ?? 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg'}`;
      const { error: failed } = await getSupabase().storage.from('cutting-photos').upload(path, file, { contentType: file.type, upsert: false });
      if (failed) { setError(failed.message); break; }
      setPhotos(current => [...current, { path, url: URL.createObjectURL(file) }]);
    }
    setBusy('');
  };
  const drop = async (path: string) => { await getSupabase().storage.from('cutting-photos').remove([path]); setPhotos(photos.filter(photo => photo.path !== path)); };
  const submit = async () => {
    const count = readNumber(pieces);
    if (!count || !Number.isInteger(count)) { setError(m('wrong_pieces')); return; }
    if (lines.some(line => readNumber(line.used) === null)) { setError(m('wrong_used')); return; }
    setBusy('save'); setError('');
    const usage = lines.map(line => { const waste = Object.fromEntries(Object.entries(line.waste).flatMap(([key, value]) => { const amount = readNumber(value); return amount === null ? [] : [[key, String(amount)]]; })); return { materialId: line.need.material.id, lotId: line.lotId || null, estimate: line.need.needed === null ? null : String(line.need.needed), used: String(readNumber(line.used)), waste: Object.keys(waste).length ? waste : null }; });
    const failed = await api.save('factory_cutting_save', { p_order: orderId, p_log: { pieces: String(count), usage, photos: photos.map(photo => photo.path) } });
    setBusy('');
    if (failed) setError(failed); else { announceStock(); onDone(); }
  };
  const used = (line: Line) => readNumber(line.used) ?? 0, cost = lines.every(line => line.need.material.cost !== null && line.need.material.costCurrency === lines[0]?.need.material.costCurrency) && lines.length ? lines.reduce((sum, line) => sum + used(line) * line.need.material.cost!, 0) : null;
  const main = lines.find(line => line.need.material.kind === 'fabric'), over = main && main.need.needed ? used(main) - main.need.needed : null, average = main && averageUse(stock, main.need.material, order.garment);
  const newAverage = main && order.weighted ? (() => { const before = stock.logs.filter(item => item.garment === order.garment).flatMap(item => item.usage.filter(row => row.materialId === main.need.material.id).map(row => ({ used: row.used, pieces: item.weighted }))); const total = before.reduce((sum, row) => sum + row.used, 0) + used(main), count = before.reduce((sum, row) => sum + row.pieces, 0) + order.weighted * (readNumber(pieces) ?? order.units ?? 1) / (order.units ?? 1); return count ? total / count : null; })() : null;
  return <div className="op-columns"><div>
    <Card title={m('howMuchUsed')} text={m('howMuchUsedText')}>
      {!lines.length ? <p className="ob-muted">{m('nothingToLog')} <Link to="?tab=materials">{m('seeMaterials')}</Link></p> : lines.map((line, index) => { const left = line.need.needed !== null ? round(line.need.needed - used(line)) : null; return <section className="mt-use" key={line.need.material.id}>
        <header><Swatch hex={line.need.material.hex} /><b>{materialName(line.need.material)}</b><span>{line.need.needed !== null && m('estimateIs', { amount: amount(line.need.needed, line.need.material.unit) })}</span></header>
        <div className="mt-fields"><label>{m('col_used')}<input type="text" inputMode="decimal" required value={line.used} aria-invalid={readNumber(line.used) === null || undefined} onChange={event => set(index, { used: event.target.value })} /></label>
          {line.need.material.lots.length > 0 && <label>{m('col_lot')}<select value={line.lotId} onChange={event => set(index, { lotId: event.target.value })}><option value="">{m('anyLot')}</option>{line.need.material.lots.map(lot => <option key={lot.id} value={lot.id}>{lot.lot || day(lot.on)} · {amount(lot.quantity, line.need.material.unit)}</option>)}</select></label>}
          <label>{m('leftOver')}<output>{left !== null && left > 0 ? amount(left, line.need.material.unit) : '—'}</output></label></div>
        {line.need.material.kind === 'fabric' && <details><summary>{m('wasteDetails')}</summary><div className="mt-fields">{WASTE.map(reason => <label key={reason}>{m('waste_' + reason)}<input type="text" inputMode="decimal" value={line.waste[reason] ?? ''} onChange={event => set(index, { waste: { ...line.waste, [reason]: event.target.value } })} /></label>)}</div></details>}
      </section>; })}
      <div className="mt-foot"><label>{m('piecesCutLabel')}<input type="text" inputMode="numeric" value={pieces} onChange={event => setPieces(event.target.value.replace(/\D/g, '').slice(0, 7))} /></label>
        <label className="ob-button"><ImagePlus size={14} aria-hidden />{m(busy === 'photos' ? 'uploading' : 'addPhotos')}<input className="mt-hidden" type="file" accept="image/*" multiple disabled={busy !== '' || photos.length >= 8} onChange={event => { void upload(event.target.files); event.target.value = ''; }} /></label>
        <button type="button" className="ob-button ob-red" disabled={busy !== '' || !lines.length} onClick={() => void submit()}>{busy === 'save' ? m('saving') : m('saveCheckIn')}</button></div>
      {photos.length > 0 && <div className="mt-photos">{photos.map(photo => <figure key={photo.path}><img src={photo.url} alt={m('cuttingPhoto')} /><button type="button" aria-label={m('removePhoto')} onClick={() => void drop(photo.path)}><X size={12} aria-hidden /></button></figure>)}</div>}
      {error && <p role="alert" className="ob-note">{translateInterfaceLabel(error)}</p>}
    </Card></div>
    <aside><Card title={m('whatHappens')}><ul className="mt-steps">
      {main && <li><b>{m('stockUpdates')}</b><small>{m('stockUpdatesText', { name: main.need.material.name, before: amount(main.need.material.quantity, main.need.material.unit), after: amount(main.need.material.quantity - used(main), main.need.material.unit) })}</small></li>}
      {over !== null && main?.need.needed ? <li><b>{m(over > 0 ? 'overEstimate' : over < 0 ? 'underEstimate' : 'onEstimate', { amount: amount(Math.abs(over), main.need.material.unit), value: number(Math.abs(over / main.need.needed * 100), 0) })}</b>{newAverage && <small>{m('averageMoves', { garment: order.garment, before: average ? number(average.perUnit, 2) : '—', after: number(newAverage, 2) })}</small>}</li> : null}
      {stock.costs && <li><b>{m('orderMaterialCost')}</b><small>{cost !== null && lines[0]?.need.material.costCurrency ? m('costShowsInFinance', { value: money(cost, lines[0].need.material.costCurrency) }) : m('materialCostMissing')}</small></li>}
    </ul></Card></aside>
  </div>;
}
export type { Waste };
