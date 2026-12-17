import { useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { getPlatformSetting, setPlatformSetting } from '../../lib/superadminDb';
import { ConfirmDialog } from '../ConfirmDialog';
import { ForwarderDirectory } from '../freight/ForwarderDirectory';
import { boardText } from '../orders/board/parts';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../ui/sheet';
import './delivery-partners.css';

const t = cerigaTranslate;
type ShippingCarrier = { id: string; name: string; modes: string; notes: string };
export type PartnersTab = 'carriers' | 'forwarders';
const readCarriers = (v: unknown): ShippingCarrier[] => {
  if (v == null) return [];
  if (!Array.isArray(v) || v.some(c => !c || typeof c.id !== 'string' || typeof c.name !== 'string' || typeof c.modes !== 'string' || typeof c.notes !== 'string')) throw new Error('Carrier settings could not be read. Existing records have been preserved.');
  return v;
};

/** Carriers that factories choose from, and the freight forwarders used to price shipping. Opened on the Orders page with ?partners=. */
export function DeliveryPartners({ tab, onTab, onClose }: { tab: PartnersTab; onTab: (tab: PartnersTab) => void; onClose: () => void }) {
  useCerigaTranslation();
  const [carriers, setCarriers] = useState<ShippingCarrier[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [draft, setDraft] = useState<ShippingCarrier | null>(null);
  const [removing, setRemoving] = useState<ShippingCarrier | null>(null);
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
  const newCarrier = () => setDraft({ id: crypto.randomUUID(), name: '', modes: '', notes: '' });

  return <Sheet open onOpenChange={open => { if (!open && !saving) onClose(); }}>
    <SheetContent side="right" className="sa-portal delivery-partners">
    <header><SheetTitle>{boardText('partners')}</SheetTitle><SheetDescription>{boardText('partnersText')}</SheetDescription></header>
    <nav className="sa-tabs" aria-label={boardText('partners')}>
      {([['carriers', 'interface.text_0d698f55b7f576d8'], ['forwarders', 'interface.text_7069d0299965111a']] as [PartnersTab, string][]).map(([id, key]) =>
        <button type="button" className="sa-tab" key={id} aria-pressed={tab === id} disabled={saving} onClick={() => { setDraft(null); onTab(id); }}>{t(key)}</button>)}
    </nav>
    {error && !draft && tab === 'carriers' && <div role="alert" className="sh-error"><span>{cerigaTranslateLabel(error)}</span><button type="button" disabled={saving || loading} onClick={() => setReload(n => n + 1)}>{t('common.retry')}</button></div>}

    {tab === 'carriers' && (draft ? <form className="dp-form" onSubmit={e => { e.preventDefault(); void save('save', draft); }}>
        <header><h3>{carriers.some(c => c.id === draft.id) ? t('interface.text_a2386c51967b4077') : t('interface.text_062e4557464d1754')}</h3><p>{t('adminShipping.carrierDrawerHelp')}</p></header>
        <div className="dp-fields">
          <label className="sh-field"><span>{t('interface.text_7a0fe2987d7b279f')}</span><input className="sa-input" autoFocus required maxLength={120} disabled={saving} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} placeholder={t('interface.text_e7e565892146eadd')} /></label>
          <label className="sh-field"><span>{t('interface.text_b0b3b99ee1cb3586')}</span><input className="sa-input" maxLength={180} disabled={saving} value={draft.modes} onChange={e => setDraft({ ...draft, modes: e.target.value })} placeholder={t('interface.text_2cc06fcc6bbf44ad')} /></label>
          <label className="sh-field"><span>{t('adminShipping.notesOptional')}</span><textarea className="sa-input" rows={3} maxLength={2000} disabled={saving} value={draft.notes} onChange={e => setDraft({ ...draft, notes: e.target.value })} placeholder={t('interface.text_bd2a99efea620735')} /></label>
          {error && <p className="sh-inline-error" role="alert">{cerigaTranslateLabel(error)}</p>}
        </div>
        <footer><button type="button" className="sa-btn sa-btn-outline" disabled={saving} onClick={() => { setDraft(null); setError(''); }}>{t('common.cancel')}</button><button type="submit" className="sa-btn sa-btn-primary" disabled={saving || !draft.name.trim()}>{saving ? t('common.saving') : t('interface.text_faf45999f8690d6a')}</button></footer>
      </form> : <section className="sh-panel sh-carriers-panel">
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
    </section>)}

    {tab === 'forwarders' && <ForwarderDirectory />}

    <ConfirmDialog className="shipping-confirmation" open={!!removing} onOpenChange={open => { if (!open && !saving) setRemoving(null); }} title={t('interface.text_ad72d6d7a39186df')} description={t('interface.text_763a896b1530407a', { value0: removing?.name || t('interface.text_370f7e38e7ec9fdd') })} confirmLabel={t('interface.text_bd642d79e3a7e8c9')} tone="danger" onConfirm={() => { if (removing) void save('remove', removing); }} />
    </SheetContent>
  </Sheet>;
}
