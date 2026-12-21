import { useMemo, useRef, useState } from 'react';
import { Modal, Labeled } from '../schedule/scheduleParts';
import { amount, day, KINDS, m, materialName, orderRef, readNumber, supplyRef, UNITS, type Fabric, type Material, type MaterialKind, type Stock, type Supply, type Unit } from '../../lib/materials';
import { emptyDraft, readStockFile, STOCK_FILE_TYPES, type DraftMaterial } from '../../lib/materialsImport';
import { Card, NumberInput, sendNumber, useSaving } from './parts';
import type { StockApi } from './useStock';

type Api = Pick<StockApi, 'save'>;
const toDraft = (item: Material): DraftMaterial => ({ name: item.name, kind: item.kind, colour: item.colour, hex: item.hex ?? '', gsm: item.gsm ? String(item.gsm) : '', unit: item.unit, quantity: String(item.quantity), cost: item.cost === null ? '' : String(item.cost), supplier: item.supplier, lot: '', rolls: '', reorderAt: item.reorderAt ? String(item.reorderAt) : '', certificate: item.certificate });
/** The values the database expects, or the name of the first box that is wrong. */
function payload(draft: DraftMaterial, stock: Stock, opening: boolean): { value?: Record<string, unknown>; wrong?: string } {
  const numbers: [keyof DraftMaterial, string][] = [['gsm', 'gsm'], ['reorderAt', 'reorderAt'], ['cost', 'cost'], ...(opening ? [['quantity', 'quantity'], ['rolls', 'rolls']] as [keyof DraftMaterial, string][] : [])];
  for (const [key, name] of numbers) if (sendNumber(draft[key]) === null) return { wrong: name };
  if (!draft.name.trim()) return { wrong: 'name' };
  const supplier = stock.suppliers.find(item => item.name.toLowerCase() === draft.supplier.trim().toLowerCase());
  return { value: {
    name: draft.name.trim(), kind: draft.kind, colour: draft.colour.trim(), hex: /^#[0-9a-f]{6}$/i.test(draft.hex) ? draft.hex : null, gsm: sendNumber(draft.gsm), unit: draft.unit, reorderAt: sendNumber(draft.reorderAt),
    ...(stock.costs ? { cost: sendNumber(draft.cost), currency: stock.currency } : {}), ...(supplier ? { supplierId: supplier.id } : { supplier: draft.supplier.trim() }), certificate: draft.certificate.trim(),
    ...(opening ? { quantity: sendNumber(draft.quantity) || '0', lot: draft.lot.trim(), rolls: sendNumber(draft.rolls) } : {}),
  } };
}
function MaterialFields({ draft, set, stock, opening }: { draft: DraftMaterial; set: (patch: Partial<DraftMaterial>) => void; stock: Stock; opening: boolean }) {
  const list = useRef('mt-suppliers-' + Math.random().toString(36).slice(2)).current;
  return <div className="mt-form">
    <Labeled label={m('f_name')}><input className="sa-input" required maxLength={200} value={draft.name} onChange={event => set({ name: event.target.value })} placeholder={m('f_namePlaceholder')} /></Labeled>
    <div className="sc-fields"><Labeled label={m('f_kind')}><select className="sa-input sa-select" value={draft.kind} onChange={event => set({ kind: event.target.value as MaterialKind })}>{KINDS.map(kind => <option key={kind} value={kind}>{m('kind_' + kind)}</option>)}</select></Labeled>
      <Labeled label={m('f_unit')} hint={m('f_unitHint')}><select className="sa-input sa-select" value={draft.unit} onChange={event => set({ unit: event.target.value as Unit })}>{UNITS.map(unit => <option key={unit} value={unit}>{m('unitName_' + unit)}</option>)}</select></Labeled></div>
    <div className="sc-fields"><Labeled label={m('f_colour')}><span className="mt-color"><input className="sa-input" maxLength={80} value={draft.colour} onChange={event => set({ colour: event.target.value })} /><input type="color" aria-label={m('f_hex')} value={draft.hex || '#cccccc'} onChange={event => set({ hex: event.target.value })} /></span></Labeled>
      {draft.kind === 'fabric' && <Labeled label={m('f_gsm')}><NumberInput value={draft.gsm} onChange={gsm => set({ gsm })} suffix="GSM" /></Labeled>}</div>
    {opening && <div className="sc-fields is-three"><Labeled label={m('f_quantity')}><NumberInput value={draft.quantity} onChange={quantity => set({ quantity })} unit={draft.unit} /></Labeled><Labeled label={m('f_lot')}><input className="sa-input" maxLength={80} value={draft.lot} onChange={event => set({ lot: event.target.value })} /></Labeled><Labeled label={m('f_rolls')}><NumberInput value={draft.rolls} onChange={rolls => set({ rolls })} /></Labeled></div>}
    <div className="sc-fields"><Labeled label={m('f_reorder')} hint={m('f_reorderHint')}><NumberInput value={draft.reorderAt} onChange={reorderAt => set({ reorderAt })} unit={draft.unit} /></Labeled>
      {stock.costs && <Labeled label={m('f_cost', { unit: m('unit_' + draft.unit) })}><NumberInput value={draft.cost} onChange={cost => set({ cost })} suffix={stock.currency} /></Labeled>}</div>
    <div className="sc-fields"><Labeled label={m('f_supplier')}><input className="sa-input" list={list} maxLength={120} value={draft.supplier} onChange={event => set({ supplier: event.target.value })} /><datalist id={list}>{stock.suppliers.map(item => <option key={item.id} value={item.name} />)}</datalist></Labeled>
      <Labeled label={m('f_certificate')}><input className="sa-input" maxLength={120} value={draft.certificate} onChange={event => set({ certificate: event.target.value })} placeholder={m('certificatePlaceholder')} /></Labeled></div>
  </div>;
}
/** Add one material, or change one. Opening stock is only asked once: later changes go through deliveries and stocktakes. */
export function MaterialDialog({ api, stock, material, start, onClose }: { api: Api; stock: Stock; material?: Material; start?: Partial<DraftMaterial>; onClose: () => void }) {
  const [draft, setDraft] = useState<DraftMaterial>(material ? toDraft(material) : { ...emptyDraft(), ...start }), saving = useSaving(api, onClose);
  const submit = () => { const { value, wrong } = payload(draft, stock, !material); if (wrong) { saving.setError(m('wrong_' + wrong)); return; } void saving.run('factory_material_save', { p_id: material?.id ?? null, p_material: value, p_remove: false }); };
  return <Modal title={m(material ? 'editMaterial' : 'addMaterial')} help={material ? undefined : m('addMaterialHelp')} busy={saving.busy} error={saving.error} submit={m('save')} onClose={onClose} onSubmit={submit}>
    <MaterialFields draft={draft} set={patch => setDraft({ ...draft, ...patch })} stock={stock} opening={!material} />
  </Modal>;
}
export const draftFromFabric = (fabric: Fabric): Partial<DraftMaterial> => ({ name: fabric.name, colour: fabric.colour, hex: fabric.hex ?? '', gsm: fabric.gsm ? String(fabric.gsm) : '', kind: 'fabric' });

/** A stock sheet or invoice is read on this device; every line can be changed or left out before anything is saved. */
export function ImportDialog({ api, stock, rows: given, source, onClose }: { api: Api; stock: Stock; rows?: DraftMaterial[]; source: 'sheet' | 'orders'; onClose: () => void }) {
  const [rows, setRows] = useState<(DraftMaterial & { keep: boolean })[] | null>(given ? given.map(row => ({ ...row, keep: true })) : null), [reading, setReading] = useState(false), saving = useSaving(api, onClose);
  const read = async (file: File | undefined) => {
    if (!file) return;
    setReading(true); saving.setError('');
    try { const found = await readStockFile(file); if (!found.length) saving.setError(m('nothingFound')); setRows(found.map(row => ({ ...row, keep: true }))); }
    catch (cause) { saving.setError(cause instanceof Error ? cause.message : m('readFailed')); }
    setReading(false);
  };
  const kept = rows?.filter(row => row.keep) ?? [];
  const submit = () => {
    const values: Record<string, unknown>[] = [];
    for (const [index, row] of kept.entries()) { const { value, wrong } = payload(row, stock, true); if (wrong) { saving.setError(m('wrongRow', { row: index + 1, field: m('f_' + (wrong === 'reorderAt' ? 'reorder' : wrong)) })); return; } values.push(value!); }
    void saving.run('factory_materials_import', { p_rows: values, p_source: source });
  };
  const set = (index: number, patch: Partial<DraftMaterial & { keep: boolean }>) => setRows(rows!.map((row, at) => at === index ? { ...row, ...patch } : row));
  return <Modal wide title={m(source === 'orders' ? 'fromOrdersTitle' : 'importTitle')} help={m(source === 'orders' ? 'fromOrdersHelp' : 'importHelp')} busy={saving.busy || reading} error={saving.error} submit={m('importSave', { count: kept.length })} disabled={!kept.length} onClose={onClose} onSubmit={rows ? submit : undefined}>
    {!rows ? <label className="mt-drop"><input type="file" accept={STOCK_FILE_TYPES} onChange={event => void read(event.target.files?.[0])} disabled={reading} /><b>{m(reading ? 'reading' : 'chooseFile')}</b><small>{m('fileTypes')}</small></label>
      : <><p className="mt-dim">{m('checkRows')}</p><div className="mt-lines"><table className="st2-table"><thead><tr><th scope="col"><span className="sr-only">{m('keep')}</span></th><th scope="col">{m('f_name')}</th><th scope="col">{m('f_kind')}</th><th scope="col">{m('f_colour')}</th><th scope="col">{m('f_quantity')}</th><th scope="col">{m('f_unit')}</th>{stock.costs && <th scope="col">{m('col_cost')}</th>}<th scope="col">{m('f_lot')}</th></tr></thead>
        <tbody>{rows.map((row, index) => <tr key={index}><td><input type="checkbox" aria-label={m('keepRow', { name: row.name || index + 1 })} checked={row.keep} onChange={event => set(index, { keep: event.target.checked })} /></td>
          <td><input className="sa-input" aria-label={m('f_name')} maxLength={200} value={row.name} onChange={event => set(index, { name: event.target.value })} /></td>
          <td><select className="sa-input sa-select" aria-label={m('f_kind')} value={row.kind} onChange={event => set(index, { kind: event.target.value as MaterialKind })}>{KINDS.map(kind => <option key={kind} value={kind}>{m('kind_' + kind)}</option>)}</select></td>
          <td><input className="sa-input" aria-label={m('f_colour')} maxLength={80} value={row.colour} onChange={event => set(index, { colour: event.target.value })} /></td>
          <td><input className="sa-input" aria-label={m('f_quantity')} inputMode="decimal" maxLength={16} value={row.quantity} aria-invalid={row.quantity !== '' && readNumber(row.quantity) === null || undefined} onChange={event => set(index, { quantity: event.target.value })} placeholder={source === 'orders' ? m('countLater') : ''} /></td>
          <td><select className="sa-input sa-select" aria-label={m('f_unit')} value={row.unit} onChange={event => set(index, { unit: event.target.value as Unit })}>{UNITS.map(unit => <option key={unit} value={unit}>{m('unit_' + unit)}</option>)}</select></td>
          {stock.costs && <td><input className="sa-input" aria-label={m('col_cost')} inputMode="decimal" maxLength={16} value={row.cost} onChange={event => set(index, { cost: event.target.value })} /></td>}
          <td><input className="sa-input" aria-label={m('f_lot')} maxLength={80} value={row.lot} onChange={event => set(index, { lot: event.target.value })} /></td></tr>)}</tbody></table></div>
        <button type="button" className="mt-link" onClick={() => setRows([...rows, { ...emptyDraft(), keep: true }])}>{m('addRow')}</button></>}
  </Modal>;
}
/** Count what is really on the shelf. Only lines that differ change the stock, and each change is written to its history. */
export function StocktakeDialog({ api, stock, onClose }: { api: Api; stock: Stock; onClose: () => void }) {
  const lines = useMemo(() => stock.materials.flatMap(material => material.lots.length ? material.lots.map(lot => ({ key: lot.id, material, lot, expected: lot.quantity })) : [{ key: material.id, material, lot: null, expected: material.quantity }]), [stock]);
  const [counts, setCounts] = useState<Record<string, string>>({}), saving = useSaving(api, onClose);
  const changed = lines.filter(line => counts[line.key]?.trim() && readNumber(counts[line.key]) !== line.expected);
  const submit = () => {
    if (lines.some(line => counts[line.key]?.trim() && readNumber(counts[line.key]) === null)) { saving.setError(m('wrong_quantity')); return; }
    void saving.run('factory_stocktake', { p_rows: changed.map(line => ({ materialId: line.material.id, lotId: line.lot?.id ?? null, counted: String(readNumber(counts[line.key])), expected: String(line.expected) })) });
  };
  return <Modal wide title={m('stocktake')} help={m('stocktakeHelp')} busy={saving.busy} error={saving.error} submit={changed.length ? m('stocktakeSave', { count: changed.length }) : m('stocktakeNone')} onClose={onClose} onSubmit={submit}>
    {!lines.length ? <p className="st-empty">{m('noMaterials')}</p> : <div className="mt-lines"><table className="st2-table"><thead><tr><th scope="col">{m('col_material')}</th><th scope="col">{m('col_lot')}</th><th scope="col" className="is-number">{m('expected')}</th><th scope="col">{m('counted')}</th></tr></thead>
      <tbody>{lines.map(line => <tr key={line.key}><th scope="row">{materialName(line.material)}</th><td>{line.lot?.lot || '—'}</td><td className="is-number">{amount(line.expected, line.material.unit)}</td><td><NumberInput className="sa-input mt-small" aria-label={m('countedFor', { name: [materialName(line.material), line.lot && m('lotNamed', { lot: line.lot.lot || day(line.lot.on) })].filter(Boolean).join(' · ') })} value={counts[line.key] ?? ''} onChange={value => setCounts({ ...counts, [line.key]: value })} unit={line.material.unit} placeholder={String(line.expected)} /></td></tr>)}</tbody></table></div>}
  </Modal>;
}
/** A supplier order or a fabric the brand sends. Ceriga never sends anything to the supplier: this is the factory's own record. */
export function SupplyDialog({ api, stock, supply, start, onClose }: { api: Api; stock: Stock; supply?: Supply; start?: { materialId?: string; orderId?: string | null; quantity?: number; source?: 'supplier' | 'brand' }; onClose: () => void }) {
  const [form, setForm] = useState({ source: supply?.source ?? start?.source ?? 'supplier', materialId: supply?.materialId ?? start?.materialId ?? '', name: supply?.name ?? '', quantity: supply?.quantity ? String(supply.quantity) : start?.quantity ? String(Math.ceil(start.quantity)) : '', supplier: supply?.supplier ?? '', orderId: supply?.orderId ?? start?.orderId ?? '', on: supply?.on ?? '', confirmed: supply?.confirmed ?? false, reason: '' });
  const saving = useSaving(api, onClose), material = stock.materials.find(item => item.id === form.materialId), moved = supply && form.on !== supply.on, list = 'mt-supply-suppliers';
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  const submit = () => {
    if (sendNumber(form.quantity) === null) { saving.setError(m('wrong_quantity')); return; }
    if (!form.on) { saving.setError(m('wrong_on')); return; }
    const supplier = stock.suppliers.find(item => item.name.toLowerCase() === form.supplier.trim().toLowerCase());
    void saving.run('factory_supply_save', { p_id: supply?.id ?? null, p_remove: false, p_supply: { source: form.source, materialId: form.materialId || null, name: form.materialId ? '' : form.name.trim(), quantity: sendNumber(form.quantity), ...(supplier ? { supplierId: supplier.id } : { supplier: form.supplier.trim() }), orderId: form.orderId || null, on: form.on, confirmed: form.confirmed, revision: supply?.revision ?? 0, reason: form.reason.trim() } });
  };
  const orders = stock.orders.filter(order => order.id && !order.cut);
  return <Modal title={supply ? m('editSupply', { ref: supplyRef(supply) }) : m('newSupply')} help={m('supplyHelp')} busy={saving.busy} error={saving.error} submit={m('save')} onClose={onClose} onSubmit={submit}>
    <div className="mt-form">
      <div className="sc-choice" role="group" aria-label={m('supplySource')}>{(['supplier', 'brand'] as const).map(id => <button type="button" key={id} aria-pressed={form.source === id} onClick={() => set({ source: id })}><b>{m('source_' + id)}</b><small>{m('source_' + id + 'Help')}</small></button>)}</div>
      <Labeled label={m('col_material')}><select className="sa-input sa-select" value={form.materialId} onChange={event => set({ materialId: event.target.value })}><option value="">{m('notInStock')}</option>{stock.materials.map(item => <option key={item.id} value={item.id}>{materialName(item)}</option>)}</select></Labeled>
      {!form.materialId && <Labeled label={m('f_name')}><input className="sa-input" required maxLength={200} value={form.name} onChange={event => set({ name: event.target.value })} /></Labeled>}
      <div className="sc-fields"><Labeled label={m('col_amount')}><NumberInput value={form.quantity} onChange={quantity => set({ quantity })} unit={material?.unit} /></Labeled>
        <Labeled label={m('col_arrives')}><input className="sa-input" type="date" required value={form.on} onChange={event => set({ on: event.target.value })} /></Labeled></div>
      {form.source === 'supplier' && <Labeled label={m('f_supplier')}><input className="sa-input" list={list} maxLength={120} value={form.supplier} onChange={event => set({ supplier: event.target.value })} /><datalist id={list}>{stock.suppliers.map(item => <option key={item.id} value={item.name} />)}</datalist></Labeled>}
      <Labeled label={m('col_for')}><select className="sa-input sa-select" value={form.orderId ?? ''} onChange={event => set({ orderId: event.target.value })}><option value="">{m('forStock')}</option>{orders.map(order => <option key={order.id} value={order.id!}>{[orderRef(order.id), order.name].filter(Boolean).join(' · ')}</option>)}</select></Labeled>
      <label className="sc-switch"><div><b>{m('confirmedBySupplier')}</b></div><span className="st2-toggle"><input type="checkbox" role="switch" aria-label={m('confirmedBySupplier')} checked={form.confirmed} onChange={event => set({ confirmed: event.target.checked })} /><span aria-hidden /></span></label>
      {moved && <Labeled label={m('moveReason')} hint={m('moveReasonHint', { before: day(supply!.on), after: day(form.on) })}><input className="sa-input" maxLength={300} value={form.reason} onChange={event => set({ reason: event.target.value })} /></Labeled>}
      <p className="mt-dim">{m('noSending')}</p>
    </div>
  </Modal>;
}
export function SupplierDialog({ api, onClose }: { api: Api; onClose: () => void }) {
  const [form, setForm] = useState({ name: '', supplies: '', leadDays: '', minimum: '' }), saving = useSaving(api, onClose), set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  const submit = () => { if (form.leadDays && !/^\d{1,3}$/.test(form.leadDays.trim())) { saving.setError(m('wrong_leadDays')); return; } void saving.run('factory_supplier_save', { p_id: null, p_remove: false, p_supplier: { name: form.name.trim(), supplies: form.supplies.trim(), leadDays: form.leadDays.trim() || null, minimum: form.minimum.trim() } }); };
  return <Modal title={m('addSupplier')} busy={saving.busy} error={saving.error} submit={m('save')} disabled={!form.name.trim()} onClose={onClose} onSubmit={submit}><div className="mt-form">
    <Labeled label={m('f_name')}><input className="sa-input" required maxLength={120} value={form.name} onChange={event => set({ name: event.target.value })} /></Labeled>
    <Labeled label={m('supplies')}><input className="sa-input" maxLength={200} value={form.supplies} onChange={event => set({ supplies: event.target.value })} placeholder={m('suppliesPlaceholder')} /></Labeled>
    <div className="sc-fields"><Labeled label={m('leadDays')}><NumberInput value={form.leadDays} onChange={leadDays => set({ leadDays })} suffix={m('days')} /></Labeled><Labeled label={m('minimum')}><input className="sa-input" maxLength={60} value={form.minimum} onChange={event => set({ minimum: event.target.value })} placeholder="50 m" /></Labeled></div>
  </div></Modal>;
}
/** Rolls that arrived: from a supplier order or on their own. */
export function ReceiveForm({ api, stock, material, onDone, inline }: { api: Api; stock: Stock; material?: Material; onDone?: () => void; inline?: boolean }) {
  const open = stock.supplies.filter(item => !item.receivedOn && item.materialId && (!material || item.materialId === material.id));
  const [form, setForm] = useState({ supply: open[0]?.id ?? '', materialId: material?.id ?? open[0]?.materialId ?? '', lot: '', quantity: '', rolls: '', on: stock.today, complete: true });
  const saving = useSaving(api, () => { setForm({ ...form, lot: '', quantity: '', rolls: '' }); onDone?.(); }), set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  const supply = open.find(item => item.id === form.supply), chosen = stock.materials.find(item => item.id === (supply?.materialId ?? form.materialId)), scan = useRef<HTMLInputElement>(null), [scanNote, setScanNote] = useState('');
  const submit = () => {
    if (!chosen) { saving.setError(m('wrong_material')); return; }
    if (!sendNumber(form.quantity, false) || sendNumber(form.rolls) === null) { saving.setError(m('wrong_quantity')); return; }
    void saving.run('factory_stock_receive', { p_material: chosen.id, p_supply: supply?.id ?? null, p_receipt: { quantity: sendNumber(form.quantity), lot: form.lot.trim(), rolls: sendNumber(form.rolls), on: form.on, complete: form.complete } });
  };
  /** Reads the barcode or QR code on a roll label with the phone camera, where the browser can. */
  const readLabel = async (file: File | undefined) => {
    setScanNote('');
    const Detector = (window as unknown as { BarcodeDetector?: new () => { detect(image: ImageBitmap): Promise<{ rawValue: string }[]> } }).BarcodeDetector;
    if (!file) return;
    if (!Detector) { setScanNote(m('scanUnsupported')); return; }
    try {
      const found = await new Detector().detect(await createImageBitmap(file)), text = found[0]?.rawValue ?? '';
      if (!text) { setScanNote(m('scanNothing')); return; }
      const lot = /(?:lot|batch|dye)\s*[:#-]?\s*([\w-]+)/i.exec(text)?.[1] ?? (text.length <= 40 ? text : ''), quantity = /(\d+(?:[.,]\d+)?)\s*(?:m|mt|kg|yds?)\b/i.exec(text)?.[1];
      set({ lot: lot || form.lot, quantity: quantity ?? form.quantity }); setScanNote(m('scanRead', { text: text.slice(0, 80) }));
    } catch { setScanNote(m('scanNothing')); }
  };
  const fields = <div className="mt-form">
    {!material && <Labeled label={m('supplyOrder')}><select className="sa-input sa-select" value={form.supply} onChange={event => { const next = open.find(item => item.id === event.target.value); set({ supply: event.target.value, materialId: next?.materialId ?? form.materialId }); }}><option value="">{m('noSupplyOrder')}</option>{open.map(item => <option key={item.id} value={item.id}>{[supplyRef(item), item.supplier || m('source_brand'), stock.materials.find(entry => entry.id === item.materialId)?.name].filter(Boolean).join(' · ')}</option>)}</select></Labeled>}
    {!material && !supply && <Labeled label={m('col_material')}><select className="sa-input sa-select" value={form.materialId} onChange={event => set({ materialId: event.target.value })}><option value="">{m('chooseMaterial')}</option>{stock.materials.map(item => <option key={item.id} value={item.id}>{materialName(item)}</option>)}</select></Labeled>}
    <div className="sc-fields"><Labeled label={m('f_lot')}><input className="sa-input" maxLength={80} value={form.lot} onChange={event => set({ lot: event.target.value })} /></Labeled><Labeled label={m('received', { unit: chosen ? m('unitName_' + chosen.unit) : '' })}><NumberInput value={form.quantity} onChange={quantity => set({ quantity })} unit={chosen?.unit} /></Labeled></div>
    <div className="sc-fields"><Labeled label={m('f_rolls')}><NumberInput value={form.rolls} onChange={rolls => set({ rolls })} /></Labeled><Labeled label={m('receivedOn')}><input className="sa-input" type="date" required max={stock.today} value={form.on} onChange={event => set({ on: event.target.value })} /></Labeled></div>
    {supply && <label className="sc-switch"><div><b>{m('deliveryComplete')}</b><small>{m('deliveryCompleteHelp', { amount: supply.quantity ? amount(Math.max(0, supply.quantity - supply.received), chosen?.unit ?? UNITS[4]) : '—' })}</small></div><span className="st2-toggle"><input type="checkbox" role="switch" aria-label={m('deliveryComplete')} checked={form.complete} onChange={event => set({ complete: event.target.checked })} /><span aria-hidden /></span></label>}
    <input ref={scan} className="mt-hidden" type="file" accept="image/*" capture="environment" tabIndex={-1} aria-hidden onChange={event => { void readLabel(event.target.files?.[0]); event.target.value = ''; }} />
    {scanNote && <p className="mt-dim" role="status">{scanNote}</p>}
  </div>;
  if (inline) return <Card title={m('receiveTitle')} hint={m('receiveHelp')}>{fields}<div className="mt-actions"><button type="button" className="sa-btn sa-btn-outline" onClick={() => scan.current?.click()}>{m('scanLabels')}</button><button type="button" className="sa-btn sa-btn-primary" disabled={saving.busy || !chosen} onClick={submit}>{saving.busy ? m('saving') : m('saveDelivery')}</button></div>{saving.error && <p role="alert" className="sc-alert">{saving.error}</p>}</Card>;
  return <Modal title={m('receiveRolls')} help={material ? materialName(material) : undefined} busy={saving.busy} error={saving.error} submit={m('saveDelivery')} onClose={onDone ?? (() => {})} onSubmit={submit}>{fields}<button type="button" className="sa-btn sa-btn-outline" onClick={() => scan.current?.click()}>{m('scanLabels')}</button></Modal>;
}
