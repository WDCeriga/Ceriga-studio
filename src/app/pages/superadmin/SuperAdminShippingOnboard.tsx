import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { ForwarderDirectory } from '../../components/freight/ForwarderDirectory';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ArrowUpRight, Plus, Search, Truck } from 'lucide-react';
import { toast } from 'sonner';
import { getPlatformSetting, setPlatformSetting } from '../../lib/superadminDb';
import { useSuperadminData } from '../../hooks/useSuperadminData';
import { sumConvertedMinor, formatAccountTotal, useCurrency } from '../../lib/accountCurrency';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../../components/ui/sheet';
import type { SuperAdminOrder } from '../../data/superadminMock';
import './superadmin-shipping.css';

/** Superadmin Shipping (Figma "Superadmin · Refined" → Shipping-1…7). */
const t = cerigaTranslate;
type ShippingCarrier = { id: string; name: string; modes: string; notes: string };
type Tab = 'shipments' | 'carriers' | 'forwarders';
const readCarriers = (v: unknown): ShippingCarrier[] => {
  if (v == null) return [];
  if (!Array.isArray(v) || v.some(c => !c || typeof c.id !== 'string' || typeof c.name !== 'string' || typeof c.modes !== 'string' || typeof c.notes !== 'string')) throw new Error('Carrier settings could not be read. Existing records have been preserved.');
  return v;
};
const clean = (value?: string | null) => value && value.trim() !== '—' && value.trim() !== '-' ? value.trim() : '';
export const destination = (order: Pick<SuperAdminOrder, 'deliveryCity' | 'deliveryCountry'>) => [clean(order.deliveryCity), clean(order.deliveryCountry)].filter(Boolean).join(', ');
const PAGE = 20;

export function SuperAdminShippingOnboard() {
  useCerigaTranslation();
  useCurrency();
  const { orders, loading: dataLoading, error: dataError, refresh } = useSuperadminData({ scope: 'orders' });
  const [tab, setTab] = useState<Tab>(() => typeof window !== 'undefined' && window.location.hash === '#forwarders' ? 'forwarders' : 'shipments');
  const [carriers, setCarriers] = useState<ShippingCarrier[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState<ShippingCarrier | null>(null);
  const [removing, setRemoving] = useState<ShippingCarrier | null>(null);
  const [delivery, setDelivery] = useState<SuperAdminOrder | null>(null);
  const [forwarderKey, setForwarderKey] = useState(0);
  const lock = useRef(false);

  useEffect(() => {
    let active = true; setLoading(true); setError('');
    void (async () => {
      try { const rows = readCarriers(await getPlatformSetting('shipping_carriers')); if (active) setCarriers(rows); }
      catch (e) { if (active) setError(e instanceof Error ? e.message : t('interface.text_24df18305e4ff5f2')); }
      finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [reload]);

  const shipped = useMemo(() => orders.filter(o => o.kind === 'custom_clothing' && ['shipped', 'completed'].includes(o.status)), [orders]);
  const filtered = shipped
    .filter(o => (status === 'all' || o.status === status) && [o.id, o.productName, o.userName, o.manufacturerName || '', o.deliveryCity, o.deliveryCountry, o.trackingNumber || ''].join(' ').toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE)), current = Math.min(page, pages), visible = filtered.slice((current - 1) * PAGE, current * PAGE);
  const inTransit = filtered.filter(o => o.status === 'shipped').length, completed = filtered.filter(o => o.status === 'completed').length;

  const save = async (kind: 'save' | 'remove', record: ShippingCarrier) => {
    if (lock.current) return;
    if (kind === 'save' && !record.name.trim()) { setError(t('adminShipping.nameRequired')); return; }
    lock.current = true; setSaving(true); setError('');
    try {
      const latest = readCarriers(await getPlatformSetting('shipping_carriers'));
      if (kind === 'save' && latest.some(c => c.id !== record.id && c.name.trim().toLowerCase() === record.name.trim().toLowerCase())) throw new Error('A carrier with this name already exists. Edit that carrier instead.');
      const tidy = { ...record, name: record.name.trim(), modes: record.modes.trim(), notes: record.notes.trim() };
      const next = kind === 'remove' ? latest.filter(c => c.id !== record.id) : latest.some(c => c.id === record.id) ? latest.map(c => c.id === record.id ? tidy : c) : [...latest, tidy];
      await setPlatformSetting('shipping_carriers', next);
      setCarriers(next); setDraft(null); setRemoving(null);
      toast.success(kind === 'remove' ? t('interface.text_ff95a93e4fdaec3a') : t('interface.text_f842742875dc6db6'));
    } catch (e) { setError(e instanceof Error ? e.message : t('interface.text_e81b1e3d21020b6f')); }
    finally { lock.current = false; setSaving(false); }
  };
  const refreshAll = () => { setReload(n => n + 1); void refresh(); setForwarderKey(n => n + 1); };
  const newCarrier = () => setDraft({ id: crypto.randomUUID(), name: '', modes: '', notes: '' });
  const copyTracking = async (value: string) => {
    try { await navigator.clipboard.writeText(value); toast.success(t('adminShipping.trackingCopied')); }
    catch { toast.error(t('adminShipping.copyFailed')); }
  };

  return <div className="sa-page admin-shipping" aria-busy={loading || dataLoading}>
    <p className="sa-crumb">{t('adminShell.operations')}<span aria-hidden="true"> / </span>{t('adminShipping.logistics')}</p>
    <header className="sa-page-head">
      <div><h1>{t('nav.shipping')}</h1></div>
      <div className="sa-page-actions"><button type="button" className="sa-btn sa-btn-outline" disabled={loading || dataLoading || saving} onClick={refreshAll}>{t('adminShipping.refresh')}</button></div>
    </header>
    <nav className="sa-tabs sh-tabs" aria-label={t('interface.text_ff16bfa5ff89e331')}>
      {([['shipments', 'interface.text_f41deb2033e43bcb'], ['carriers', 'interface.text_0d698f55b7f576d8'], ['forwarders', 'interface.text_7069d0299965111a']] as [Tab, string][]).map(([id, key]) =>
        <button type="button" className="sa-tab" key={id} aria-pressed={tab === id} onClick={() => { setTab(id); setSearch(''); setPage(1); }}>{t(key)}</button>)}
    </nav>
    {(error || dataError) && <div role="alert" className="sh-error"><span>{cerigaTranslateLabel(error || dataError || '')}</span><button type="button" disabled={saving || loading} onClick={refreshAll}>{t('common.retry')}</button></div>}

    {tab === 'shipments' && <>
      <section className="sh-panel">
        <div className="sh-filters">
          <label><Search size={15} aria-hidden="true" /><input type="search" maxLength={120} aria-label={t('interface.text_6a6c4987e2a0d6b8')} placeholder={t('adminShipping.searchPlaceholder')} value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} /></label>
          <select aria-label={t('interface.text_3fdcb568f4efcba4')} value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}><option value="all">{t('interface.text_7f103b1f8dd763e6')}</option><option value="shipped">{t('interface.text_72055ddc7257247c')}</option><option value="completed">{t('orders.completed')}</option></select>
          {(search || status !== 'all') && <button type="button" className="sh-text-button" onClick={() => { setSearch(''); setStatus('all'); setPage(1); }}>{t('orders.clear')}</button>}
        </div>
        {dataLoading ? <p className="sh-empty" role="status">{t('interface.text_08a52849ec869feb')}</p>
          : dataError ? <p className="sh-empty">{t('interface.text_402d5c898a2b4110')}</p>
          : visible.length ? <div className="sh-table-wrap"><table className="sh-table">
            <thead><tr><th scope="col">{t('adminOrders.order')}</th><th scope="col">{t('adminShipping.destination')}</th><th scope="col">{t('adminOrders.tracking')}</th><th scope="col">{t('orders.status')}</th><th scope="col">{t('adminShipping.nextAction')}</th></tr></thead>
            <tbody className="sh-shipments">{visible.map(o => <tr key={o.id}>
              <td><Link className="sh-order-title" to={'/superadmin/orders/' + o.id + '#current-work'}>{o.productName}</Link><span className="sh-sub">#{o.id.slice(0, 8)} · {o.userName} · {o.manufacturerName || t('interface.text_d761c8f648e197c6')}</span></td>
              <td data-label={t('adminShipping.destination')}>{destination(o) || t('interface.text_88f8d14694caf434')}</td>
              <td data-label={t('adminOrders.tracking')}><span className="sh-tracking">{o.trackingNumber || t('manufacturerOrders.notRecorded')}</span></td>
              <td data-label={t('orders.status')}><span className={'sh-status ' + (o.status === 'completed' ? 'sh-complete' : '')}>{o.status === 'completed' ? t('orders.completed') : t('interface.text_72055ddc7257247c')}</span></td>
              <td className="sh-shipment-action"><button type="button" className="sa-btn sa-btn-outline" onClick={() => setDelivery(o)}>{t('manufacturerOrders.viewDelivery')}<ArrowUpRight size={14} aria-hidden="true" /></button></td>
            </tr>)}</tbody>
          </table></div>
          : <div className="sh-empty"><Truck size={25} aria-hidden="true" /><h3>{search || status !== 'all' ? t('interface.text_f68346c5cdc432fa') : t('interface.text_b3774b928c2b3f78')}</h3><p>{search || status !== 'all' ? t('interface.text_8aa6806f634a0f92') : t('interface.text_22ef4524701fa975')}</p></div>}
        {!dataLoading && !dataError && <footer className="sh-foot">
          <span>{t('adminShipping.summary', { count: filtered.length, transit: inTransit, completed })}</span>
          <div>
            {pages > 1 && <><button type="button" className="sa-btn sa-btn-outline" disabled={current <= 1} onClick={() => setPage(current - 1)}>{t('common.previous')}</button><span>{current} / {pages}</span><button type="button" className="sa-btn sa-btn-outline" disabled={current >= pages} onClick={() => setPage(current + 1)}>{t('common.next')}</button></>}
            <Link className="sh-all-orders" to="/superadmin/orders">{t('orders.all')} <ArrowUpRight size={13} aria-hidden="true" /></Link>
          </div>
        </footer>}
      </section>
      <p className="sh-note">{t('adminShipping.physicalOnly')}</p>
      {!dataLoading && !dataError && shipped.length > 0 && <details className="sh-value"><summary>{t('interface.text_5d2311d8f1a0cf02')}</summary><strong>{formatAccountTotal(sumConvertedMinor(shipped.filter(o => o.finalPriceCents != null).map(o => ({ cents: o.finalPriceCents!, currency: o.currency }))))}</strong><p>{t('interface.text_f71ba307e92a6b5f')}</p></details>}
    </>}

    {tab === 'carriers' && <section className="sh-panel sh-carriers-panel">
      <div className="sh-panel-heading"><div><h2>{t('adminShipping.savedCarriers')}</h2><p>{t('adminShipping.carriersHelp')}</p></div>{carriers.length > 0 && <button type="button" className="sa-btn sa-btn-primary" disabled={saving || loading || !!error} onClick={newCarrier}><Plus size={14} aria-hidden="true" />{t('interface.text_062e4557464d1754')}</button>}</div>
      {loading ? <p role="status" className="sh-empty">{t('interface.text_173a165a4944fb1a')}</p>
        : error ? <p className="sh-empty">{t('interface.text_cd55260b6c579bcb')}</p>
        : carriers.length ? <div className="sh-table-wrap"><table className="sh-table">
          <thead><tr><th scope="col">{t('interface.text_7a0fe2987d7b279f')}</th><th scope="col">{t('interface.text_b0b3b99ee1cb3586')}</th><th scope="col">{t('adminShipping.notes')}</th><th scope="col"><span className="sr-only">{t('interface.text_ff8059dc6752afdd')}</span></th></tr></thead>
          <tbody>{carriers.map(c => <tr key={c.id}>
            <td><strong className="sh-order-title">{c.name}</strong></td>
            <td data-label={t('interface.text_b0b3b99ee1cb3586')}>{c.modes || t('interface.text_dcc90e50ad221add')}</td>
            <td data-label={t('adminShipping.notes')}>{c.notes || '—'}</td>
            <td className="sh-shipment-action"><button type="button" className="sa-btn sa-btn-outline" disabled={saving} onClick={() => setDraft({ ...c })}>{t('common.edit')}</button><button type="button" className="sh-remove" disabled={saving} onClick={() => setRemoving(c)}>{t('interface.text_c3812fc4acb861d5')}</button></td>
          </tr>)}</tbody>
        </table></div>
        : <div className="sh-empty"><h3>{t('interface.text_ee5af681a9f1e64b')}</h3><button type="button" className="sa-btn sa-btn-primary" disabled={saving} onClick={newCarrier}><Plus size={14} aria-hidden="true" />{t('interface.text_062e4557464d1754')}</button></div>}
    </section>}

    {tab === 'forwarders' && <ForwarderDirectory key={forwarderKey} />}

    <Sheet open={!!draft} onOpenChange={open => { if (!open && !saving) setDraft(null); }}>
      <SheetContent side="right" className="sa-portal sh-drawer">
        {draft && <form className="sh-drawer-form" onSubmit={e => { e.preventDefault(); void save('save', draft); }}>
          <header><SheetTitle>{carriers.some(c => c.id === draft.id) ? t('interface.text_a2386c51967b4077') : t('interface.text_062e4557464d1754')}</SheetTitle><SheetDescription>{t('adminShipping.carrierDrawerHelp')}</SheetDescription></header>
          <div className="sh-drawer-body">
            <label className="sh-field"><span>{t('interface.text_7a0fe2987d7b279f')}</span><input className="sa-input" autoFocus required maxLength={120} disabled={saving} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} placeholder={t('interface.text_e7e565892146eadd')} /></label>
            <label className="sh-field"><span>{t('interface.text_b0b3b99ee1cb3586')}</span><input className="sa-input" maxLength={180} disabled={saving} value={draft.modes} onChange={e => setDraft({ ...draft, modes: e.target.value })} placeholder={t('interface.text_2cc06fcc6bbf44ad')} /></label>
            <label className="sh-field"><span>{t('adminShipping.notesOptional')}</span><textarea className="sa-input" rows={3} maxLength={2000} disabled={saving} value={draft.notes} onChange={e => setDraft({ ...draft, notes: e.target.value })} placeholder={t('interface.text_bd2a99efea620735')} /></label>
            {error && <p className="sh-inline-error" role="alert">{cerigaTranslateLabel(error)}</p>}
          </div>
          <footer><button type="button" className="sa-btn sa-btn-outline" disabled={saving} onClick={() => setDraft(null)}>{t('common.cancel')}</button><button type="submit" className="sa-btn sa-btn-primary" disabled={saving || !draft.name.trim()}>{saving ? t('common.saving') : t('interface.text_faf45999f8690d6a')}</button></footer>
        </form>}
      </SheetContent>
    </Sheet>

    <Sheet open={!!delivery} onOpenChange={open => { if (!open) setDelivery(null); }}>
      <SheetContent side="right" className="sa-portal sh-drawer">
        {delivery && <div className="sh-drawer-form">
          <header><SheetTitle>{t('adminShipping.deliveryDetails')}</SheetTitle><SheetDescription>{delivery.productName} · #{delivery.id.slice(0, 8)}</SheetDescription></header>
          <div className="sh-drawer-body">
            <section className="sh-detail-card"><h3>{t('adminShipping.shipment')}</h3>
              <dl>
                <div><dt>{t('orders.status')}</dt><dd>{delivery.status === 'completed' ? t('orders.completed') : t('interface.text_72055ddc7257247c')}</dd></div>
                <div><dt>{t('adminShipping.destination')}</dt><dd>{destination(delivery) || t('interface.text_88f8d14694caf434')}</dd></div>
                <div><dt>{t('adminShipping.trackingReference')}</dt><dd>{delivery.trackingNumber || t('manufacturerOrders.notRecorded')}</dd></div>
                <div><dt>{t('adminOrders.factory')}</dt><dd>{delivery.manufacturerName || t('interface.text_d761c8f648e197c6')}</dd></div>
              </dl>
              {delivery.trackingNumber && <button type="button" className="sa-btn sa-btn-outline" onClick={() => void copyTracking(delivery.trackingNumber!)}>{t('adminShipping.copyTracking')}</button>}
            </section>
            <Link className="sa-btn sa-btn-outline sh-manage" to={'/superadmin/orders/' + delivery.id + '#current-work'}>{t('adminShipping.manageOnOrder')} <ArrowUpRight size={13} aria-hidden="true" /></Link>
          </div>
        </div>}
      </SheetContent>
    </Sheet>

    <ConfirmDialog className="shipping-confirmation" open={!!removing} onOpenChange={open => { if (!open && !saving) setRemoving(null); }} title={t('interface.text_ad72d6d7a39186df')} description={t('interface.text_763a896b1530407a', { value0: removing?.name || t('interface.text_370f7e38e7ec9fdd') })} confirmLabel={t('interface.text_bd642d79e3a7e8c9')} tone="danger" onConfirm={() => { if (removing) void save('remove', removing); }} />
  </div>;
}
