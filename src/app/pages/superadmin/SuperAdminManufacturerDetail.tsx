import { activeLocale as cerigaLocale } from '../../i18n/i18n';
import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { AdminRecordControls } from '../../components/superadmin/AdminRecordControls';
import { AdminFactoryTeam } from '../../components/superadmin/AdminFactoryTeam';
import './superadmin-manufacturer-detail.css';
import { FactoryOnboardingChecklist } from './FactoryOnboardingChecklist';
import { FactoryVerificationPanel } from '../../components/manufacturer/FactoryVerificationPanel';
import { displayMoney,useCurrency,sumConvertedMinor,formatAccountTotal } from '../../lib/accountCurrency';
import { useEffect, useMemo, useState, useRef } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router';
import { ArrowUpRight, Copy, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import {
  ALL_GARMENT_CATEGORIES,
  COMMON_CERTIFICATIONS,
  type GarmentCategory,
  type ManufacturerStatus,
} from '../../data/manufacturersMock';
import {
  MANUFACTURER_PLANS,
  PAGE_ACCESS,
  getProfileAccess,
  upsertProfileAccess,
  type ProfileAccessConfig,
} from '../../data/crmAccessMock';
import { resolveMarginForPlan } from '../../data/superadminPricingMock';
import { STATUS_LABELS, formatMoney } from '../../data/superadminMock';
import { adminPatchManufacturerProfile, getPlatformSetting, setPlatformSetting } from '../../lib/superadminDb';
import { useSuperadminData } from '../../hooks/useSuperadminData';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Switch } from '../../components/ui/switch';

import { AssignFactory } from '../../components/superadmin/AssignFactory';
import { Sheet, SheetContent, SheetTitle, SheetDescription } from '../../components/ui/sheet';
import { rate } from '../../lib/factoryRating';
import { FactoryOrders, FactoryPrices, FactoryMethods, FactoryPayouts } from './FactoryOperations';
import { FactoryActivity, FactoryContact } from './FactoryActivity';
import { FactoryPanels, f, Setup, Score, Stars, usePerformance } from './FactoryPerformance';
import { AdminStock } from '../../components/materials/AdminStock';

const sections=['overview','rating','orders','capabilities','commercial','documents','stock','team','payouts','notes'];

type PendingConfirm =
  | { kind: 'status'; next: ManufacturerStatus }
  | { kind: 'save' }
  | { kind: 'pages'; mode: 'all' | 'none' }
  | { kind: 'remove-page'; pageId: string; pageLabel: string }
  | { kind: 'save-produce' }
  | { kind: 'save-certs' };

function defaultManufacturerAccess(userId: string): ProfileAccessConfig {
  return {
    userId,
    audience: 'manufacturers',
    roleLabel: 'Manufacturer',
    enabledPages: PAGE_ACCESS.manufacturers.map((p) => p.id),
    manufacturerPlanId: MANUFACTURER_PLANS[0]?.id ?? 'standard',
  };
}

const ACTIVE_ORDER_STATUSES = new Set([
  'assigned',
  'priced',
  'pending_review',
  'sent_to_brand',
  'paid',
  'in_production',
  'shipped',
]);

function sameList(a: string[], b: string[]) {
  if (a.length !== b.length) return false;
  const sortedA = [...a].sort();
  const sortedB = [...b].sort();
  return sortedA.every((v, i) => v === sortedB[i]);
}

const STATUSES: ManufacturerStatus[] = ['active', 'paused', 'onboarding'];

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(cerigaLocale(), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function SuperAdminManufacturerDetail() {
  useCerigaTranslation();

  useCurrency();
  const { id } = useParams<{ id: string }>();
  return <FactoryDetail key={id} id={id} />;
}

function FactoryDetail({id}:{id?:string}) {
  const {data,notice,reload}=usePerformance(id);
  const [assign,setAssign]=useState(false);
  const [query,search]=useState('');
  const [target,pick]=useState('');
  const [edit,requestEdit]=useState<{view:'edit'|'support';key:number}|null>(null);
  const [revision,updateHistory]=useState(0);
  const { manufacturerList, orders, loading, refresh, error } = useSuperadminData();
  const seed = id ? manufacturerList.find((m) => m.userId === id) : undefined;
  const pages = PAGE_ACCESS.manufacturers;

  const saveLock=useRef(false);
  const [accessError,setAccessError]=useState('');
  const [hydrated, setHydrated] = useState(false);
  const [status, setStatus] = useState<ManufacturerStatus | null>(null);
  const [notes, setNotes] = useState('');
  const [garmentTypes, setGarmentTypes] = useState<GarmentCategory[]>([]);
  const [specialties, setSpecialties] = useState<string[]>([]);
  const [specialtyDraft, setSpecialtyDraft] = useState('');
  const [certifications, setCertifications] = useState<string[]>([]);
  const [certDraft, setCertDraft] = useState('');
  const [savedAccess,setSavedAccess]=useState<ProfileAccessConfig|null>(null);
  const [config, setConfig] = useState<ProfileAccessConfig | null>(null);
  const [pendingPlanId, setPendingPlanId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);
  const [saving, setSaving] = useState(false);
  const [params, setParams] = useSearchParams();
  const hashVerification = typeof window !== 'undefined' && window.location.hash === '#factory-verification';
  const requested=params.get('tab')||'overview';
  const tab=hashVerification?'documents':sections.includes(requested)?requested:'overview';

  const [accessOpen, setAccessOpen] = useState(false);
  const [editing, setEditing] = useState<'garments' | 'certs' | null>(null);
  const [savedMatching, setSavedMatching] = useState({
    garmentTypes: [] as GarmentCategory[],
    specialties: [] as string[],
    certifications: [] as string[],
  });

  useEffect(() => {
    if (!id || !seed) return;
    let cancelled = false;
    void (async () => {
      const existing = getProfileAccess(id);
      let access = existing ? { ...existing } : defaultManufacturerAccess(id);
      try {
        const remote = await getPlatformSetting<ProfileAccessConfig>(`crm_access_${id}`);
        if (remote?.userId === id) access = remote;
      } catch(cause) {
        if(!cancelled)setAccessError(cause instanceof Error?cause.message:'Could not load manufacturer settings.');
        return;
      }
      if (cancelled) return;
      setStatus(seed.status);
      setNotes(seed.internalNotes);
      setGarmentTypes([...(seed.garmentTypes as GarmentCategory[])]);
      setSpecialties([...seed.specialties]);
      setCertifications([...seed.certifications]);
      setConfig(access);
      setSavedAccess(access);
      setSavedMatching({
        garmentTypes: [...(seed.garmentTypes as GarmentCategory[])],
        specialties: [...seed.specialties],
        certifications: [...seed.certifications],
      });
      setHydrated(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [id, seed]);

  const produceDirty =
    !sameList(garmentTypes, savedMatching.garmentTypes) ||
    !sameList(specialties, savedMatching.specialties);
  const certsDirty = !sameList(certifications, savedMatching.certifications);

  const enabledSet = useMemo(
    () => new Set(config?.enabledPages ?? []),
    [config?.enabledPages],
  );

  const manufacturerOrders = useMemo(() => {
    if (!id) return [];
    return orders
      .filter((o) => o.manufacturerId === id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [orders, id]);

  const orderStats = useMemo(() => {
    return {
      totalOrders: manufacturerOrders.length,
      activeOrders: manufacturerOrders.filter((o) => ACTIVE_ORDER_STATUSES.has(o.status)).length,
      completedOrders: manufacturerOrders.filter((o) => o.status === 'completed').length,
    };
  }, [manufacturerOrders]);

  if(accessError||error)return <div className="sa-page manufacturer-detail md-refined md-load-error" role="alert"><h1>{cerigaTranslate("interface.text_55862eb9ff3eb1a2")}</h1><p>{cerigaTranslateLabel(accessError||error||'')}</p><button onClick={()=>window.location.reload()}>{cerigaTranslate("interface.text_942087cc2d41e013")}</button></div>;
  if (loading || (seed && !hydrated)) {
    return <div className="sa-page fn-page" aria-busy="true"><p className="sa-crumb" role="status">{cerigaTranslate('interface.text_c314775790110d12')}</p><div className="fn-skeleton" aria-hidden="true"><i/><i/><i/></div></div>;
  }

  if (!id || !seed || !config || !status) {
    return <Navigate to="/superadmin/manufacturers" replace />;
  }

  const profile = seed;
  const recentOrders=manufacturerOrders.slice(0,8);
  const info=data?.factories[id];
  const rating=info&&data?rate(info,profile.garmentTypes.length,data.weights,Date.parse(data.now)):undefined;
  const candidates=orders.filter(o=>o.kind==='custom_clothing'&&o.status==='submitted'&&!o.manufacturerId&&
    (o.id+' '+o.productName).toLowerCase().includes(query.toLowerCase().trim()));
  const margin = resolveMarginForPlan(config.manufacturerPlanId);
  const quotedValue=sumConvertedMinor(manufacturerOrders.filter(o=>o.manufacturerQuoteCents!=null).map(o=>({cents:o.manufacturerQuoteCents!,currency:o.manufacturerCurrency})));

  const togglePage = (pageId: string, on: boolean) => {
    if (!on) {
      const page = pages.find((p) => p.id === pageId);
      setConfirm({
        kind: 'remove-page',
        pageId,
        pageLabel: page?.label ?? 'this page',
      });
      return;
    }
    setConfig((c) => {
      if (!c) return c;
      return { ...c, enabledPages: [...new Set([...c.enabledPages, pageId])] };
    });
  };

  const persistAccess = async (nextConfig: ProfileAccessConfig) => {
    await setPlatformSetting(`crm_access_${nextConfig.userId}`, nextConfig);
    upsertProfileAccess(nextConfig);
    setSavedAccess(nextConfig);
  };

  const runConfirmed = async () => {
    if (!confirm || !config || saveLock.current) return;
    if (confirm.kind === 'status') {
      setStatus(confirm.next);
      setConfirm(null);
      return;
    }
    if (confirm.kind === 'pages') {
      setConfig({
        ...config,
        enabledPages: confirm.mode === 'all' ? pages.map((p) => p.id) : [],
      });
      setConfirm(null);
      return;
    }

    saveLock.current=true;setSaving(true);
    try {
      if (confirm.kind === 'save') {
        await commitSave();
      } else if (confirm.kind === 'remove-page') {
        const nextConfig = {
          ...config,
          enabledPages: config.enabledPages.filter((pid) => pid !== confirm.pageId),
        };
        setConfig(nextConfig);
        await persistAccess(nextConfig);
        toast.success(cerigaTranslate("interface.text_0803456fafd0e5ab",{value0:(confirm.pageLabel)}));
      } else if (confirm.kind === 'save-produce') {
        if (garmentTypes.length === 0) {
          toast.error(cerigaTranslate("interface.text_cfe36394bca21e3c"));
          return;
        }
        await adminPatchManufacturerProfile(profile.userId, {
          garments: garmentTypes,
          specialties,
        });
        setSavedMatching((prev) => ({
          ...prev,
          garmentTypes: [...garmentTypes],
          specialties: [...specialties],
        }));
        await refresh();
        toast.success(cerigaTranslate("interface.text_227b4d765c8bb618"));
      } else if (confirm.kind === 'save-certs') {
        await adminPatchManufacturerProfile(profile.userId, { certifications });
        setSavedMatching((prev) => ({
          ...prev,
          certifications: [...certifications],
        }));
        await refresh();
        toast.success(cerigaTranslate("interface.text_7c63a67c956770c4"));
      }
    } catch (err) {
      toast.error(cerigaTranslateLabel(err instanceof Error ? err.message : cerigaTranslate("interface.text_53ad6f999b1f062f")));
    } finally {
      saveLock.current=false;setSaving(false);
      setConfirm(null);
    }
  };

  const toggleGarment = (g: GarmentCategory) => {
    setGarmentTypes((prev) =>
      prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g],
    );
  };

  const addSpecialty = () => {
    const value = specialtyDraft.trim();
    if (!value) return;
    if (specialties.some((s) => s.toLowerCase() === value.toLowerCase())) {
      toast.message(cerigaTranslate("interface.text_eefc26c697134998"));
      return;
    }
    setSpecialties((prev) => [...prev, value]);
    setSpecialtyDraft('');
    toast.message(cerigaTranslate("interface.text_e57a39f6e0bdf386"));
  };

  const toggleCertification = (cert: string) => {
    setCertifications((prev) =>
      prev.includes(cert) ? prev.filter((c) => c !== cert) : [...prev, cert],
    );
  };

  const addCertification = () => {
    const value = certDraft.trim();
    if (!value) return;
    if (certifications.some((c) => c.toLowerCase() === value.toLowerCase())) {
      toast.message(cerigaTranslate("interface.text_eefc26c697134998"));
      return;
    }
    setCertifications((prev) => [...prev, value]);
    setCertDraft('');
    toast.message(cerigaTranslate("interface.text_5790a8f8b42fce8c"));
  };

  const notesDirty = notes.trim() !== (profile.internalNotes || '').trim();
  const accessDirty = JSON.stringify(config) !== JSON.stringify(savedAccess);
  const statusDirty = status !== profile.status;
  const commitSave = async () => {
    if (produceDirty && garmentTypes.length === 0) {
      toast.error(cerigaTranslate("interface.text_cfe36394bca21e3c"));
      return;
    }
    if (pendingPlanId) {
      toast.error(cerigaTranslate("interface.text_b1ad0c3d28190213"));
      return;
    }
    if (produceDirty || certsDirty || notesDirty || statusDirty) {
      await adminPatchManufacturerProfile(profile.userId, {
        ...(statusDirty && {status}),
        ...(notesDirty && {internalNotes: notes.trim()}),
        ...(produceDirty && {garments: garmentTypes, specialties}),
        ...(certsDirty && {certifications}),
      });
    }
    if (accessDirty) await persistAccess(config);
    setSavedMatching({
      garmentTypes: [...garmentTypes],
      specialties: [...specialties],
      certifications: [...certifications],
    });
    await refresh();
    toast.success(cerigaTranslate("interface.text_27b34241bec64d7f",{value0:(profile.name)}));
  };

  const save = () => {
    if (produceDirty && garmentTypes.length === 0) {
      toast.error(cerigaTranslate("interface.text_cfe36394bca21e3c"));
      return;
    }
    if (pendingPlanId) {
      toast.error(cerigaTranslate("interface.text_b1ad0c3d28190213"));
      return;
    }
    setConfirm({ kind: 'save' });
  };

  const confirmPlanChange = () => {
    if (!pendingPlanId || !config) return;
    setConfig({ ...config, manufacturerPlanId: pendingPlanId });
    setPendingPlanId(null);
    toast.message(cerigaTranslate("interface.text_c9899b7356f4453c"));
  };

  const pendingPlan = pendingPlanId
    ? MANUFACTURER_PLANS.find((p) => p.id === pendingPlanId)
    : undefined;
  const currentPlan = MANUFACTURER_PLANS.find((p) => p.id === config?.manufacturerPlanId);

  const copyEmail = async () => {
    try {
      await navigator.clipboard.writeText(profile.email);
      toast.success(cerigaTranslate("interface.text_28411e5e86b6fea2"));
    } catch {
      toast.error(cerigaTranslate("interface.text_a623297fd0546ca6"));
    }
  };

  const location = [profile.location, profile.country].filter(v => v && v.trim() !== '—' && v.trim() !== '-').join(', ');
  const dirty = produceDirty || certsDirty || notesDirty || statusDirty || accessDirty;
  const coverageLine = garmentTypes.length === 0 ? cerigaTranslate('adminFactories.noGarments') : garmentTypes.slice(0, 3).map(cerigaTranslateLabel).join(' · ') + (garmentTypes.length > 3 ? ' · ' + cerigaTranslate('adminFactories.moreCount', { count: garmentTypes.length - 3 }) : '');
  const openTab = (next: string) => setParams(next === 'overview' ? {} : { tab: next }, { replace: true });
  const chip = (label: string, on: boolean, onClick: () => void, title?: string) => <button key={label} type="button" className="md-chip" aria-pressed={on} disabled={saving} title={title} onClick={onClick}>{cerigaTranslateLabel(label)}</button>;

  return (
    <div className="sa-page manufacturer-detail md-refined fn-page">
      <p className="sa-crumb">{cerigaTranslate('adminShell.operations')} / <Link to="/superadmin/manufacturers">{cerigaTranslate('nav.manufacturers')}</Link> / {profile.name}</p>
      <header className="sa-page-head">
        <div className="fn-identity">
          <span aria-hidden>{profile.name.split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase()}</span>
          <div><div className="fn-chips"><h1>{profile.name}</h1><Setup factory={profile} info={info}/><Score rating={rating}/>{rating&&<Stars rating={rating}/>}</div>
          <small>{[location,coverageLine,formatDate(profile.joinedAt),profile.email].filter(Boolean).join(' · ')}</small></div>
        </div>
        <div className="sa-page-actions">
          <Link className="sa-btn sa-btn-outline" to={'/superadmin/messages?factory='+id}>{f('message')}</Link>
          <button className="sa-btn sa-btn-outline" disabled={dirty||saving} onClick={()=>requestEdit(v=>({view:'edit',key:(v?.key??0)+1}))}>{f('editSetup')}</button>
          <button className="sa-btn sa-btn-primary" disabled={dirty||saving} onClick={()=>setAssign(true)}><Plus size={14}/>{f('assign')}</button>
        </div>
      </header>
      <Sheet open={assign} onOpenChange={setAssign}><SheetContent className="sa-portal am-drawer"><div className="fn-chooser">
        <SheetTitle>{f('assign')} · {profile.name}</SheetTitle><SheetDescription>{f('eligibility')}</SheetDescription>
        <input type="search" className="sa-input" aria-label={f('order')} placeholder={f('order')} value={query} onChange={e=>search(e.target.value)}/>
        {candidates.map(o=><button key={o.id} className="fn-line" onClick={()=>{setAssign(false);pick(o.id);}}>{o.productName}<small>#{o.id.slice(0,8)}</small></button>)}
        {!candidates.length&&<p>{f('empty')}</p>}
      </div></SheetContent></Sheet>
      {target&&<AssignFactory orderId={target} preferredFactory={id} onClose={()=>pick('')} onSaved={()=>{pick('');void refresh();reload();}}/>}
      <div className="sa-tabs" role="group" aria-label={cerigaTranslate('adminFactories.profileSections')}>
        {sections.map(key => <button key={key} type="button" className="sa-tab" aria-pressed={tab===key} onClick={()=>openTab(key)}>{f(key)}{key==='orders'?' '+orderStats.totalOrders:key==='team'&&info?' '+info.team:''}</button>)}
      </div>
      {notice}
      {tab==='orders'&&<FactoryOrders orders={manufacturerOrders} info={info} rating={rating} now={data?.now??new Date().toISOString()}/>}
      {tab==='commercial'&&rating&&<FactoryPrices factory={profile} orders={manufacturerOrders} rating={rating}/>}
      {tab==='capabilities'&&rating&&info&&<FactoryMethods factory={profile} info={info} rating={rating}/>}
      {tab==='payouts'&&data&&info&&<FactoryPayouts info={info} now={data.now}/>}
      {data&&info&&rating&&['overview','rating','commercial'].includes(tab)&&<FactoryPanels factory={profile} data={data} info={info} rating={rating} tab={tab} open={openTab} reload={reload}/>}
      {data&&!info&&['rating','commercial','payouts'].includes(tab)&&<p>{f('empty')}</p>}
      {!data&&!notice&&['rating','commercial','payouts'].includes(tab)&&<p role="status">{cerigaTranslate('interface.text_c314775790110d12')}</p>}
      <div className="fn-tools">
        <AdminRecordControls entity="manufacturer" id={id} request={edit} onSaved={()=>{
          updateHistory(v=>v+1);
          if(!dirty){reload();return refresh();}
        }}/>
        {dirty&&<button className="sa-btn sa-btn-primary" disabled={saving} onClick={save}>{saving?cerigaTranslate('common.saving'):cerigaTranslate('adminFactories.save')}</button>}
      </div>
      {dirty && <p className="md-unsaved" role="status">{cerigaTranslate('adminFactories.unsaved')}</p>}

      {tab === 'overview' && <>
        {!profile.onboardingComplete && <FactoryOnboardingChecklist key={id} manufacturerId={id} />}
        <div className="md-grid">
          <section className="sa-panel md-card">
            <h2>{cerigaTranslate('adminFactories.factoryVerification')}</h2>
            <p className="md-label">{cerigaTranslate('adminFactories.contactLocation')}</p>
            <p className="md-strong"><a href={'mailto:' + profile.email}>{profile.email}</a><button type="button" className="md-icon" onClick={copyEmail} aria-label={cerigaTranslate('interface.text_1449d5fb47172cac')}><Copy size={13} /></button>{location && <> · {location}</>}</p>
            <p className="md-muted">{cerigaTranslate('adminFactories.verificationSeparate')}</p>
            <button type="button" className="sa-btn sa-btn-outline" onClick={()=>openTab('documents')}>{cerigaTranslate('adminFactories.viewVerification')}</button>
          </section>
          <section className="sa-panel md-card">
            <h2>{cerigaTranslate('interface.text_4c9f2dba0e22839d')}</h2>
            <p className="md-muted">{cerigaTranslate('adminFactories.partnerHelp')}</p>
            <label className="md-field"><span>{cerigaTranslate('adminFactories.accountStatus')}</span>
              <select className="sa-input sa-select" value={status} disabled={saving} onChange={e => { const next = e.target.value as ManufacturerStatus; if (next !== status) setConfirm({ kind: 'status', next }); }}>
                {STATUSES.map(s => <option key={s} value={s}>{cerigaTranslate('adminFactories.status_' + s)}</option>)}
              </select></label>
            <p className="md-muted">{cerigaTranslate('interface.text_69318b0c6a928e7e')} {formatDate(profile.joinedAt)} · {margin.platformMarginPercent}{cerigaTranslate('interface.text_e1fec1faba4a3695')}</p>
            <Link className="sa-btn sa-btn-outline" to={'/superadmin/orders?view=everything&factory=' + encodeURIComponent(id)}>{cerigaTranslate('adminFactories.viewOrders')} <ArrowUpRight size={13} aria-hidden="true" /></Link>
          </section>
        </div>
      </>}
      {tab==='stock'&&<AdminStock factoryId={id}/>}
      {tab==='documents'&&<div id="factory-verification" className="md-verification"><FactoryVerificationPanel admin manufacturerId={id}/></div>}
      {tab==='overview'&&<>
        <section className="sa-panel md-card">
          <div className="md-card-head"><div><h2>{cerigaTranslate('interface.text_50899514a0528ca6')}</h2><p className="md-muted">{cerigaTranslate('adminFactories.pipelineSummary', { active: orderStats.activeOrders, completed: orderStats.completedOrders, total: orderStats.totalOrders })}</p></div></div>
          {recentOrders.length === 0 ? <p className="md-muted">{cerigaTranslate('interface.text_db57d62000605cb9')}</p> :
            <ul className="md-pipeline">{recentOrders.map(order => <li key={order.id}><Link to={`/superadmin/orders/${order.id}`}><strong>{order.productName}</strong><span>#{order.id.slice(0, 8)} · {cerigaTranslateLabel(STATUS_LABELS[order.status])}</span><span className="md-money">{order.manufacturerQuoteCents != null ? displayMoney(order.manufacturerQuoteCents, order.quoteTiers?.[0]?.currency) : cerigaTranslate('adminOrders.awaitQuote')}</span></Link></li>)}</ul>}
          <div className="md-card-foot">
            <span className="md-muted">{cerigaTranslate('interface.text_42317bd2545df0b4')}: <strong>{quotedValue === undefined ? cerigaTranslate('interface.text_ca184496974204a0') : formatAccountTotal(quotedValue)}</strong></span>
            <Link className="sa-btn sa-btn-outline" to={'/superadmin/orders?view=everything&factory=' + encodeURIComponent(id)}>{cerigaTranslate('adminFactories.openAssigned')}</Link>
          </div>
        </section>
      </>}

      {tab === 'capabilities' && <>
        <div className="md-grid md-grid-wide">
          <section className="sa-panel md-card">
            <h2>{cerigaTranslate('interface.text_aaec53ef5ee2d1d2')}</h2>
            <p className="md-label">{cerigaTranslate('adminFactories.confirmedCoverage')}</p>
            <p className="md-strong">{coverageLine}</p>
            {specialties.length > 0 && <p className="md-muted">{specialties.join(' · ')}</p>}
            <p className="md-muted">{cerigaTranslate('adminFactories.capabilitiesHelp')}</p>
            <div className="md-actions">
              <button type="button" className="sa-btn sa-btn-outline" aria-expanded={editing === 'garments'} onClick={() => setEditing(editing === 'garments' ? null : 'garments')}>{cerigaTranslate('adminFactories.editMatching')}</button>
              <button type="button" className="sa-btn sa-btn-outline" onClick={() => setEditing('garments')}><Plus size={13} aria-hidden="true" />{cerigaTranslate('interface.text_0b79464b7bb5a311')}</button>
            </div>
            {editing === 'garments' && <div className="md-editor">
              <p className="md-label">{cerigaTranslate('interface.text_359fb837e59faec7')}</p>
              <div className="md-chips">{ALL_GARMENT_CATEGORIES.map(g => chip(g, garmentTypes.includes(g), () => toggleGarment(g)))}</div>
              {garmentTypes.length === 0 && <p className="md-error">{cerigaTranslate('interface.text_9074def2057972b4')}</p>}
              <p className="md-label">{cerigaTranslate('interface.text_a187548574120567')}</p>
              <div className="md-chips">{specialties.map(s => <span key={s} className="md-tag">{s}<button type="button" aria-label={cerigaTranslate('interface.text_e224cf245aada55a', { value0: s })} onClick={() => setSpecialties(prev => prev.filter(x => x !== s))}><X size={12} /></button></span>)}</div>
              <div className="md-inline"><input className="sa-input" value={specialtyDraft} maxLength={80} aria-label={cerigaTranslate('interface.text_0b79464b7bb5a311')} placeholder={cerigaTranslate('interface.text_da3f7841f2913975')} onChange={e => setSpecialtyDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addSpecialty(); } }} /><button type="button" className="sa-btn sa-btn-outline" disabled={saving} onClick={addSpecialty}>{cerigaTranslate('adminFactories.add')}</button></div>
              <div className="md-editor-foot"><span className="md-muted">{produceDirty ? cerigaTranslate('interface.text_7ae220f275f1fc67') : cerigaTranslate('interface.text_1487a207572ef8db')}</span><button type="button" className="sa-btn sa-btn-primary" disabled={saving || !produceDirty} onClick={() => setConfirm({ kind: 'save-produce' })}>{cerigaTranslate('interface.text_a0b9211183a952fd')}</button></div>
            </div>}
          </section>
          <section className="sa-panel md-card">
            <h2>{cerigaTranslate('interface.text_471502f86c773c59')}</h2>
            <p className="md-strong">{certifications.length ? certifications.join(' · ') : cerigaTranslate('adminFactories.noCertifications')}</p>
            <button type="button" className="sa-btn sa-btn-outline" aria-expanded={editing === 'certs'} onClick={() => setEditing(editing === 'certs' ? null : 'certs')}><Plus size={13} aria-hidden="true" />{cerigaTranslate('interface.text_5fec0dc796ec8ca7')}</button>
            {editing === 'certs' && <div className="md-editor">
              <p className="md-muted">{cerigaTranslate('interface.text_d82b1a5480aba856')}</p>
              <div className="md-chips">{COMMON_CERTIFICATIONS.map(cert => chip(cert, certifications.includes(cert), () => toggleCertification(cert)))}{certifications.filter(c => !(COMMON_CERTIFICATIONS as readonly string[]).includes(c)).map(cert => chip(cert, true, () => toggleCertification(cert), cerigaTranslate('interface.text_82e24c1817319d18')))}</div>
              <div className="md-inline"><input className="sa-input" value={certDraft} maxLength={80} aria-label={cerigaTranslate('interface.text_23488c64d999a404')} placeholder={cerigaTranslate('interface.text_a4e79be131c92de1')} onChange={e => setCertDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCertification(); } }} /><button type="button" className="sa-btn sa-btn-outline" disabled={saving} onClick={addCertification}>{cerigaTranslate('adminFactories.add')}</button></div>
              <div className="md-editor-foot"><span className="md-muted">{certsDirty ? cerigaTranslate('interface.text_c6e0e4b5091b414a') : cerigaTranslate('interface.text_4f038e6cae17d397')}</span><button type="button" className="sa-btn sa-btn-primary" disabled={saving || !certsDirty} onClick={() => setConfirm({ kind: 'save-certs' })}>{cerigaTranslate('interface.text_a7e3d804779b7cce')}</button></div>
            </div>}
          </section>
        </div>
        <section className="sa-panel md-card md-half">
          <h2>{cerigaTranslate('adminFactories.capacityLead')}</h2>
          <p className="md-strong">{cerigaTranslate('adminFactories.capacityLine', {
            capacity: profile.capacityUnitsPerMonth ? profile.capacityUnitsPerMonth.toLocaleString(cerigaLocale()) : cerigaTranslate('manufacturerOrders.notRecorded'),
            moq: profile.moq ? profile.moq.toLocaleString(cerigaLocale()) : cerigaTranslate('manufacturerOrders.notRecorded'),
            lead: profile.leadTimeDays ? cerigaTranslate('interface.text_707dcea8eeedebe3', { value0: profile.leadTimeDays }) : cerigaTranslate('manufacturerOrders.notRecorded'),
          })}</p>
        </section>
      </>}

      {tab === 'commercial' && <>
        <div className="md-grid md-grid-wide">
          <section className="sa-panel md-card">
            <h2>{cerigaTranslate('interface.text_e01ca5b9a44d6c6f')}</h2>
            <p className="md-muted">{cerigaTranslate('interface.text_7fce93417fd30c30')}</p>
            <div className="md-plans" role="radiogroup" aria-label={cerigaTranslate('interface.text_e01ca5b9a44d6c6f')}>
              {MANUFACTURER_PLANS.map(plan => {
                const active = config.manufacturerPlanId === plan.id && !pendingPlanId, pending = pendingPlanId === plan.id, planMargin = resolveMarginForPlan(plan.id);
                return <button key={plan.id} type="button" role="radio" aria-checked={active || pending} data-plan-state={pending ? 'pending' : active ? 'active' : 'idle'} onClick={() => setPendingPlanId(plan.id === config.manufacturerPlanId ? null : plan.id)}>
                  <strong>{plan.name}</strong>
                  <span>{plan.monthlyFee} · {plan.commission} {cerigaTranslate('interface.text_398bd088b766da4b')} {planMargin.platformMarginPercent}{cerigaTranslate('interface.text_e1fec1faba4a3695')}</span>
                  {active && <em>{cerigaTranslate('interface.text_37ca715f53b6bb83')}</em>}{pending && <em>{cerigaTranslate('interface.text_574305a4811bbbf2')}</em>}
                </button>;
              })}
            </div>
            {pendingPlan && currentPlan && <div className="md-plan-confirm"><p>{cerigaTranslate('interface.text_ce870f2d028966f6')} <strong>{currentPlan.name}</strong> {cerigaTranslate('interface.text_663ea1bfffe5038f')} <strong>{pendingPlan.name}</strong>{cerigaTranslate('interface.text_2598954d0d802354')}</p>
              <div className="md-actions"><button type="button" className="sa-btn sa-btn-outline" onClick={() => setPendingPlanId(null)}>{cerigaTranslate('common.cancel')}</button><button type="button" className="sa-btn sa-btn-primary" onClick={confirmPlanChange}>{cerigaTranslate('interface.text_d80926e20d999917')}</button></div></div>}
          </section>
          <section className="sa-panel md-card">
            <h2>{cerigaTranslate('interface.text_30aca3928c340c4e')}</h2>
            <p className="md-muted">{cerigaTranslate('adminFactories.portalAccessHelp')}</p>
            <button type="button" className="sa-btn sa-btn-outline" aria-expanded={accessOpen} onClick={() => setAccessOpen(v => !v)}>{accessOpen ? cerigaTranslate('adminFactories.hideAccess') : cerigaTranslate('adminFactories.manageAccess')}</button>
          </section>
        </div>
        {accessOpen && <section className="sa-panel md-card">
          <div className="md-card-head"><div><h2>{cerigaTranslate('interface.text_30aca3928c340c4e')}</h2><p className="md-muted">{cerigaTranslate('interface.text_fdb63c43d583e849')}</p></div>
            <div className="md-actions"><button type="button" className="sa-link-button" onClick={() => setConfirm({ kind: 'pages', mode: 'all' })}>{cerigaTranslate('interface.text_06f08e7c2f8a8c00')}</button><button type="button" className="sa-link-button" onClick={() => setConfirm({ kind: 'pages', mode: 'none' })}>{cerigaTranslate('interface.text_29a390f9237e3c84')}</button></div></div>
          <ul className="md-access">{pages.map(page => <li key={page.id}><div><strong>{cerigaTranslateLabel(page.label)}</strong><span>{cerigaTranslateLabel(page.description)}</span></div><Switch checked={enabledSet.has(page.id)} aria-label={cerigaTranslateLabel(page.label)} onCheckedChange={v => togglePage(page.id, v)} /></li>)}</ul>

        </section>}
      </>}
      {tab==='team'&&<div className="fn-split"><AdminFactoryTeam key={id} factoryId={id} defaultOpen/><FactoryContact factory={profile}/></div>}
      {tab==='notes'&&<FactoryActivity key={id} revision={revision} factory={profile} orders={manufacturerOrders} info={info} rating={rating} open={openTab}
        record={()=>requestEdit(v=>({view:'support',key:(v?.key??0)+1}))}>
        <section className="sa-panel md-card">
          <h2>{cerigaTranslate('interface.text_3498e4d5ff8b2db7')}</h2>
          <textarea className="sa-input md-notes" value={notes} maxLength={4000} aria-label={cerigaTranslate('interface.text_3498e4d5ff8b2db7')} placeholder={cerigaTranslate('adminFactories.notesPlaceholder')} onChange={e => setNotes(e.target.value)} />
          <p className="md-muted">{cerigaTranslate('interface.text_fa271149e3b13eab')}</p>
        </section>
      </FactoryActivity>}

      <ConfirmDialog
        open={confirm != null}
        onOpenChange={(open) => {
          if (!open) setConfirm(null);
        }}
        title={
          confirm?.kind === 'status'
            ? cerigaTranslate("interface.text_df9ed93ded38bb3a")
            : confirm?.kind === 'remove-page'
              ? cerigaTranslate("interface.text_f4a75ac94a2701bd",{value0:(confirm.pageLabel)})
              : confirm?.kind === 'save-produce'
                ? cerigaTranslate("interface.text_19848d7f90283941")
                : confirm?.kind === 'save-certs'
                  ? cerigaTranslate("interface.text_7497a8467b055644")
                  : confirm?.kind === 'pages'
                    ? confirm.mode === 'all'
                      ? cerigaTranslate("interface.text_4213cf84c7d9c815")
                      : cerigaTranslate("interface.text_a2ebd60d66f72932")
                    : cerigaTranslate("interface.text_80c258efd7e565a0")
        }
        description={
          confirm?.kind === 'status'
            ? cerigaTranslate("interface.text_fb5bceaabf7591c4",{value0:(confirm.next)})
            : confirm?.kind === 'remove-page'
              ? cerigaTranslate("interface.text_c760aad10999683e",{value0:(confirm.pageLabel)})
              : confirm?.kind === 'save-produce'
                ? cerigaTranslate('interface.confirmRouting',{value0:profile.name,value1:garmentTypes.length,value2:specialties.length})
                : confirm?.kind === 'save-certs'
                  ? cerigaTranslate('interface.confirmCertifications',{value0:certifications.length})
                  : confirm?.kind === 'pages'
                    ? confirm.mode === 'all'
                      ? cerigaTranslate("interface.text_25f083e9b6bd077b")
                      : cerigaTranslate("interface.text_955c3e817d033c78")
                    : cerigaTranslate("interface.text_1148468a16e43431",{value0:(profile.name)})
        }
        confirmLabel={
          confirm?.kind === 'save' ||
          confirm?.kind === 'remove-page' ||
          confirm?.kind === 'save-produce' ||
          confirm?.kind === 'save-certs'
            ? cerigaTranslate("common.saveChanges")
            : confirm?.kind === 'pages' && confirm.mode === 'none'
              ? cerigaTranslate("interface.text_29a390f9237e3c84")
              : cerigaTranslate("common.confirm")
        }
        tone={
          confirm?.kind === 'status' && confirm.next === 'paused'
            ? 'danger'
            : confirm?.kind === 'pages' && confirm.mode === 'none'
              ? 'danger'
              : confirm?.kind === 'remove-page'
                ? 'danger'
                : 'default'
        }
        onConfirm={() => void runConfirmed()}
      />
    </div>
  );
}
