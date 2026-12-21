import {FactoryProfileCards} from './FactoryProfileCards';
import { useEffect, useRef, useState } from 'react';
import { useFactoryAccess } from '../../contexts/FactoryAccessContext';
import { useCerigaTranslation } from '../../i18n/i18n';
import { getSupabase } from '../../lib/supabaseClient';
import { ALL_MANUFACTURER_TYPES } from '../../data/manufacturerOnboardingTypes';
import { openManufacturerAsset, uploadManufacturerAsset } from '../../lib/manufacturerFeatures';
import { Plus, Paperclip } from 'lucide-react';
import { useSettingsDirty } from './ManufacturerSettingsShell';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';

const leadTimeKinds = ['sample','bulk'] as const;

type Section = 'capacity' | 'identity' | 'availability' | 'pricing' | 'shipping' | 'certificates';
type Certificate = { id: string; name: string; issuer: string; expires: string; document: string };
type Data = Record<string, unknown> & { items?: Certificate[] };
type Saved = { revision: number; data: Data };

export function FactorySettingsSection({ section }: { section: Section }) {
  const { t, label } = useCerigaTranslation();
  const { access } = useFactoryAccess();
  const [saved, setSaved] = useState<Saved | null>(null);
  const [draft, setDraft] = useState<Data>({});
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [feedback, setFeedback] = useState('');
  const [retry, setRetry] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const [expanded, setExpanded] = useState('');
  const lock = useRef(false), alive = useRef(true);
  const originalEditor = useRef(false);
  const scope = access?.factoryId + ':' + section;
  const current = useRef(scope); current.current = scope;
  const text = (key: string) => t('manufacturerSettings.' + key);
  useEffect(() => {
    let active = true; alive.current = true; setSaved(null); setDraft({}); setError(''); setFeedback('');
    const read = async () => {
      const client=getSupabase();
      originalEditor.current=false;
      if(section==='identity'){
        const result=await client.rpc('factory_settings_hub',{p_factory:access?.factoryId,p_section:section});
        if(result.error?.code!=='PGRST202'||!active)return result;
        originalEditor.current=true;
      }
      return client.rpc('factory_settings_section',{p_section:section});
    };
    read().then(({ data, error }) => {
      if (!active) return;
      if (error || !data) setError(error?.message || text('loadError'));
      else { setSaved(data); setDraft(data.data); }
    }).catch(cause => { if (active) setError(cause.message); });
    return () => { active = false; alive.current = false; };
  }, [scope, retry]);
  const dirty = saved && JSON.stringify(saved.data) !== JSON.stringify(draft);
  useSettingsDirty(scope, !!dirty || busy);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const patch = (key: string, value: unknown) => { setDraft(data => ({ ...data, [key]: value })); setFeedback(''); };
  async function save() {
    if (!saved || lock.current) return;
    const requested = scope; lock.current = true; setBusy(true); setError(''); setFeedback('');
    try {
      const hub=section==='identity'&&!originalEditor.current;
      const { data, error } = await getSupabase().rpc(hub?'factory_settings_hub':'factory_settings_section', { ...(hub?{p_factory:access?.factoryId}:{}),p_section: section, p_expected: saved.revision, p_data: draft });
      if (error || !data) throw Error(error?.message || text('saveError'));
      if (alive.current && current.current === requested) { setSaved(data); setDraft(data.data); setConfirm(false); setFeedback(text('saved')); window.dispatchEvent(new Event('ceriga-manufacturer-profile-changed')); }
    } catch (cause) { if (alive.current && current.current === requested) setError((cause as Error).message); }
    finally { lock.current = false; if (alive.current && current.current === requested) setBusy(false); }
  }
  function field(key: string, type = 'text', wide = false) {
    const quantity = ['moq','monthlyCapacity','sampleLeadTimeMinDays','sampleLeadTimeMaxDays','bulkLeadTimeMinDays','bulkLeadTimeMaxDays'].includes(key);
    return <label className={wide ? 'ms-wide' : ''} key={key} htmlFor={'ms-' + section + '-' + key}>{text(key)}
      {type === 'textarea' ? <textarea id={'ms-' + section + '-' + key} rows={3} maxLength={4000} value={String(draft[key] ?? '')} onChange={event => patch(key, event.target.value)} /> :
        <input id={'ms-' + section + '-' + key} type={type} required={['moq','factoryName','contactEmail'].includes(key)} maxLength={4000} min={type === 'number' ? quantity && key !== 'monthlyCapacity' ? 1 : 0 : undefined} step={type === 'number' ? quantity ? '1' : '0.01' : undefined} placeholder={quantity && key !== 'moq' ? text('unknown') : undefined} value={key === 'monthlyCapacity' && draft[key] === 0 ? '' : String(draft[key] ?? '')} onChange={event => patch(key, event.target.value)} />}
    </label>;
  }
  const panel = (title: string, children: React.ReactNode) => <section className="settings-panel"><h2>{text(title)}</h2><div className="ms-field-grid mt-5">{children}</div></section>;
  return <form className={"factory-settings ms-reference-form"+(section==='capacity'?' ms-capacity-form':'')} onSubmit={event => { event.preventDefault(); if (section === 'capacity' || (section === 'identity' && JSON.stringify(saved?.data.manufacturerTypes) !== JSON.stringify(draft.manufacturerTypes))) setConfirm(true); else void save(); }}>
    {error && <div role="alert" className="ms-error">{label(error)} {!saved && <button type="button" onClick={() => setRetry(value => value + 1)}>{t('common.retry')}</button>}</div>}
    {!saved && !error && <p role="status">{t('common.loading')}</p>}
    {saved && <>
      <div className="settings-editor-actions">{section==='identity'&&!dirty?<span className="mh-saved">✓ {t('settingsHub.saved')}</span>:<button type="submit" disabled={busy || !dirty}>{busy ? t('common.saving') : text('saveChanges')}</button>}</div>
      <fieldset disabled={busy} className="ms-reference-fields">
        {section === 'identity' && <FactoryProfileCards basic={originalEditor.current} draft={draft} patch={patch} field={field} types={<div className="ms-facility-field"><span>{text('facilityType')}</span><details className="ms-facility-types"><summary>{(draft.manufacturerTypes as string[] || []).length ? (draft.manufacturerTypes as string[]).map(label).join(', ') : text('notSet')}</summary><div>{ALL_MANUFACTURER_TYPES.map(type => <label key={type}><input type="checkbox" checked={(draft.manufacturerTypes as string[] || []).includes(type)} onChange={event => patch('manufacturerTypes', event.target.checked ? [...(draft.manufacturerTypes as string[] || []), type] : (draft.manufacturerTypes as string[] || []).filter(value => value !== type))} />{label(type)}</label>)}</div></details></div>}/>}
        {section === 'capacity' && <section className="settings-panel"><header className="ms-capacity-heading"><div><h2>{t('capacityLayout.production')}</h2><p>{t('capacityLayout.productionHelp')}</p></div></header><div className="ms-field-grid">
          <label htmlFor="ms-accepting">{text('acceptingNewOrders')}<select id="ms-accepting" value={draft.acceptingNewOrders==null?'':String(draft.acceptingNewOrders)} onChange={event=>patch('acceptingNewOrders',event.target.value===''?null:event.target.value==='true')}><option value="">{text('unknown')}</option><option value="true">{text('available')}</option><option value="false">{text('unavailable')}</option></select></label>
          <label htmlFor="ms-available-capacity">{text('availableCapacity')}<input id="ms-available-capacity" type="number" min="0" step="1" placeholder={text('unknown')} value={String(draft.currentAvailableMonthlyCapacity??'')} onChange={event=>patch('currentAvailableMonthlyCapacity',event.target.value===''?null:Number(event.target.value))}/></label>
          {field('monthlyCapacity','number')}{field('moq','number')}
        </div></section>}
        {section === 'capacity' && <section className="settings-panel"><header className="ms-capacity-heading"><div><h2>{t('capacityLayout.leadTimes')}</h2><p>{t('capacityLayout.leadHelp')}</p></div></header><div className="ms-lead-times">{leadTimeKinds.map(kind=><fieldset className="ms-lead-range" key={kind}><legend>{text(kind)}</legend><div>{(['Min','Max'] as const).map(bound=>{const key=kind+'LeadTime'+bound+'Days';return <label key={key} htmlFor={'ms-capacity-'+key}>{t('capacityLayout.'+(bound==='Min'?'minimum':'maximum'))}<div className="ms-days-input"><input id={'ms-capacity-'+key} aria-label={text(key)} type="number" min="1" step="1" inputMode="numeric" placeholder={text('unknown')} value={String(draft[key]??'')} onChange={event=>patch(key,event.target.value)}/><span>{t('capacityLayout.days')}</span></div></label>;})}</div></fieldset>)}</div></section>}
        {section === 'availability' && panel('currentAvailability', <>
          <label htmlFor="ms-accepting">{text('acceptingNewOrders')}<select id="ms-accepting" value={draft.acceptingNewOrders == null ? '' : String(draft.acceptingNewOrders)} onChange={event => patch('acceptingNewOrders', event.target.value === '' ? null : event.target.value === 'true')}><option value="">{text('unknown')}</option><option value="true">{text('available')}</option><option value="false">{text('unavailable')}</option></select></label>
          <label htmlFor="ms-available-capacity">{text('availableCapacity')}<input id="ms-available-capacity" type="number" min="0" step="1" placeholder={text('unknown')} value={String(draft.currentAvailableMonthlyCapacity ?? '')} onChange={event => patch('currentAvailableMonthlyCapacity', event.target.value === '' ? null : Number(event.target.value))} /></label>

        </>)}
        {section === 'shipping' && <>
          {panel('shippingArrangements', <>{field('dispatchOrigin')}{field('carrierAccount')}{field('freightForwarding')}{field('dispatchInstructions', 'textarea', true)}</>)}
          {panel('handoverDefaults', <>{field('collectionWindow', 'text', true)}</>)}
        </>}
        {section === 'certificates' && <section className="settings-panel">
          <div className="ms-section-heading"><h2>{text('certificates')}</h2><button type="button" className="ms-secondary" disabled={(draft.items?.length || 0) >= 100} onClick={() => { const id = crypto.randomUUID(); patch('items', [...(draft.items || []), { id, name: '', issuer: '', expires: '', document: '' }]); setExpanded(id); }}><Plus size={14} />{text('addCertificate')}</button></div>
          {!draft.items?.length && <p>{text('noCertificates')}</p>}
          {(draft.items || []).map((certificate, index) => {
            const change = (key: keyof Certificate, value: string) => patch('items', draft.items?.map(item => item.id === certificate.id ? { ...item, [key]: value } : item));
            return <details key={certificate.id} className="ms-certificate" open={expanded === certificate.id}><summary onClick={event => { event.preventDefault(); setExpanded(value => value === certificate.id ? '' : certificate.id); }}>{certificate.name || text('addCertificate')}<span>{certificate.issuer} {certificate.expires}</span></summary><div className="ms-field-grid">{(['name','issuer','expires'] as const).map(key => <label key={key} htmlFor={'certificate-' + index + '-' + key}>{text(['certificateName','certificateIssuer','certificateExpires'][['name','issuer','expires'].indexOf(key)])}<input id={'certificate-' + index + '-' + key} required={key === 'name'} maxLength={200} type={key === 'expires' ? 'date' : 'text'} value={certificate[key]} onChange={event => change(key, event.target.value)} /></label>)}
              <div><label className="ms-upload"><Paperclip size={14} />{text('attachEvidence')}<input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="sr-only" onChange={async event => { const file = event.target.files?.[0]; event.target.value = ''; if (!file || lock.current) return; const requested = scope; lock.current = true; setBusy(true); try { const path = await uploadManufacturerAsset(file); if (alive.current && current.current === requested) change('document', path); } catch (cause) { if (alive.current) setError((cause as Error).message); } finally { lock.current = false; if (alive.current) setBusy(false); } }} /></label>{certificate.document && <button type="button" onClick={() => void openManufacturerAsset(certificate.document).catch(cause => setError(cause.message))}>{text('viewDocument')} ↗</button>}</div>
            </div></details>;
          })}<p>{text('certificateNote')}</p>
        </section>}
      </fieldset>
      {dirty && <div className="ms-form-footer"><span>{text('unsaved')}</span><button type="button" disabled={busy} onClick={() => { setDraft(saved.data); setError(''); }}>{t('common.cancel')}</button></div>}
      {feedback && <p role="status" className="ms-saved">{feedback}</p>}
    </>}
    <Dialog open={confirm} onOpenChange={value => { if (!busy) setConfirm(value); }}><DialogContent className="settings-dialog"><DialogHeader><DialogTitle>{text('confirmMatching')}</DialogTitle><DialogDescription>{text('matchingImpact')}</DialogDescription></DialogHeader><DialogFooter><button type="button" disabled={busy} onClick={() => setConfirm(false)}>{t('common.cancel')}</button><button type="button" className="settings-primary" disabled={busy} onClick={() => void save()}>{busy ? t('common.saving') : text('saveChanges')}</button></DialogFooter>{error && <p role="alert">{label(error)}</p>}</DialogContent></Dialog>
  </form>;
}
