import { activeLocale as cerigaLocale, translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { RefreshCw, Check, Copy, Factory, MoreHorizontal, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { useSuperadminData } from '../../hooks/useSuperadminData';
import { DeleteRecordButton } from '../../components/DeleteRecordButton';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../../components/ui/sheet';
import { createManufacturerInvite, getStoredInvites, deleteStoredInvite, type StoredInvite } from '../../data/manufacturerInvites';
import type { ManufacturerListItem } from '../../lib/superadminDb';
import './superadmin-manufacturers.css';
import { median, rate, type Rating } from '../../lib/factoryRating';
import { Card, Metrics, Meter, Score, Settings, Setup, Stars, f, number, usePerformance } from './FactoryPerformance';

/** Superadmin Manufacturers (Figma "Superadmin · Refined" → Manufacturer-1 directory, Manufacturer-5 invite drawer). */
const t = cerigaTranslate;
const PAGE = 20;
type Tab = 'all' | 'complete' | 'onboarding' | 'paused';
const TABS: Tab[] = ['all', 'complete', 'onboarding', 'paused'];
const inTab = (factory: ManufacturerListItem, tab: Tab) => tab === 'all' ? true : tab === 'paused' ? factory.status === 'paused' : tab === 'complete' ? factory.onboardingComplete && factory.status !== 'paused' : !factory.onboardingComplete && factory.status !== 'paused';
const clean = (value: string) => value && value.trim() !== '—' && value.trim() !== '-' ? value.trim() : '';
export const factoryLocation = (factory: Pick<ManufacturerListItem, 'location' | 'country'>) => [clean(factory.location), clean(factory.country)].filter(Boolean).join(', ');
/** "Hoodies · T-shirts +6" as in the Figma garment coverage column. */
export function garmentCoverage(garments: string[]) {
  if (!garments.length) return t('adminFactories.noGarments');
  const shown = garments.slice(0, 2).map(cerigaTranslateLabel).join(' · ');
  return garments.length > 2 ? `${shown} +${garments.length - 2}` : shown;
}
const inviteLink = (token: string) => { const url = new URL('/manufacturer/signup', window.location.origin); url.searchParams.set('invite', token); return url.toString(); };

export function SuperAdminManufacturers() {
  useCerigaTranslation();
  const { manufacturerList, loading, error, refresh, deleteAccount } = useSuperadminData({ scope: 'manufacturers' });
  const [tab, setTab] = useState<Tab>('all');
  const [search, setSearch] = useState('');
  const [garment, setGarment] = useState('all');
  const [status, setStatus] = useState('all');
  const [sort, setSort] = useState('rating');
  const [page, setPage] = useState(1);
  const [inviting, setInviting] = useState(false);

  const garments = useMemo(() => Array.from(new Set(manufacturerList.flatMap(p => p.garmentTypes))).sort(), [manufacturerList]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return manufacturerList
      .filter(p => inTab(p, tab) && (status === 'all' || p.status === status) && (garment === 'all' || p.garmentTypes.includes(garment))
        && [p.name, p.email, p.location, p.country, ...p.garmentTypes, ...(p.specialties ?? [])].join(' ').toLowerCase().includes(q))
      .sort((a, b) => sort === 'orders' ? b.assignedOrders - a.assignedOrders || a.name.localeCompare(b.name)
        : sort === 'capacity' ? b.capacityUnitsPerMonth - a.capacityUnitsPerMonth || a.name.localeCompare(b.name) : a.name.localeCompare(b.name));
  }, [manufacturerList, search, garment, status, sort, tab]);
  const [country,setCountry]=useState(''),[method,setMethod]=useState(''),[band,setBand]=useState(''),[free,setFree]=useState(false);
  const [assisting,assist]=useState(false);
  const [params,setParams]=useSearchParams();
  const {data,notice,reload}=usePerformance();
  const ratings=useMemo(()=>{
    const map=new Map<string,Rating>();
    if(data)for(const p of manufacturerList){
      const info=data.factories[p.userId];
      if(info)map.set(p.userId,rate(info,p.garmentTypes.length,data.weights,Date.parse(data.now)));
    }
    return map;
  },[manufacturerList,data]);
  const all=[...ratings.values()];
  const methods=[...new Set(all.flatMap(r=>r.methods))].sort();
  const countries=[...new Set(manufacturerList.map(p=>clean(p.country)).filter(Boolean))].sort();
  // Match the database's assignment eligibility for legacy onboarded profiles.
  const active=manufacturerList.filter(p=>inTab(p,'complete'));
  const setup=manufacturerList.filter(p=>inTab(p,'onboarding'));
  const scores=all.flatMap(r=>r.score==null?[]:[r.score]);
  const rows=Object.values(data?.factories??{});
  const capacity=active.flatMap(p=>{const v=data?.factories[p.userId]?.free;return v==null?[]:[v];});
  const gaps=data?.gaps.filter(g=>!active.some(p=>Object.entries(data.factories[p.userId]?.capabilities??{}).some(([name,mode])=>mode==='in_house'&&name.toLowerCase()===g.name.toLowerCase())))??[];
  const attention=manufacturerList.flatMap(p=>{
    const r=ratings.get(p.userId),info=data?.factories[p.userId];
    const reasons=[
      r?.failures && r.failures+' '+f('qcFails'),r?.overdue && r.overdue+' '+f('overdue'),
      info?.verification==='pending_review'&&f('pending'),info?.verification==='changes_required'&&f('changes'),
      r?.score!=null && r.score<65 && f('low'),inTab(p,'onboarding')&&f('setup'),
    ].filter(Boolean);
    return reasons.length?[{p,reason:reasons.join(' · ')}]:[];
  });
  const result=filtered.filter(p=>{
    const r=ratings.get(p.userId);
    return (!country||country===p.country)&&(!method||r?.methods.includes(method))
      &&(!free||(data?.factories[p.userId]?.free??0)>0)
      &&(!band||(band==='new'?(!r||r.finished<3):r?.score!=null&&(band==='low'?r.score<65:r.score>=Number(band))));
  });
  if(sort==='rating')result.sort((a,b)=>(ratings.get(b.userId)?.score??-1)-(ratings.get(a.userId)?.score??-1));
  const pages=Math.max(1,Math.ceil(result.length/PAGE)),current=Math.min(page,pages),visible=result.slice((current-1)*PAGE,current*PAGE);
  const filteredView=!!(search.trim()||garment!=='all'||status!=='all'||tab!=='all'||country||method||band||free);
  const clear=()=>{setSearch('');setGarment('all');setStatus('all');setTab('all');setCountry('');setMethod('');setBand('');setFree(false);setPage(1);};
  const reset = <T,>(set:(value:T)=>void)=>(value:T)=>{set(value);setPage(1);};
  const coverage = garments.map(g => ({ garment: g, n: manufacturerList.filter(p => p.garmentTypes.includes(g)).length })).sort((a, b) => b.n - a.n || a.garment.localeCompare(b.garment));
  const profile=(p:ManufacturerListItem)=>'/superadmin/manufacturers/'+p.userId;
  const close=()=>setParams({},{replace:true});
  if(params.get('ratings')==='edit'&&data&&!loading)return <Settings items={manufacturerList} data={data} close={close} saved={()=>{close();reload();toast.success(f('saved'));}}/>;
  const select=(title:string,value:string,set:(v:string)=>void,items:string[],empty='')=><select className="sa-input sa-select" aria-label={title} value={value} onChange={e=>reset(set)(e.target.value)}>
    <option value={empty}>{cerigaTranslateLabel(title)}</option>{items.map(k=><option key={k} value={k}>{cerigaTranslateLabel(k)}</option>)}</select>;
  return <div className="sa-page admin-manufacturers fn-page" aria-busy={loading}>
    <p className="sa-crumb">{t('adminShell.operations')}<span aria-hidden="true"> / </span>{t('adminFactories.network')}</p>
    <header className="sa-page-head"><h1>{t('nav.manufacturers')}</h1>
      <div className="sa-page-actions">
        <button className="sa-btn sa-btn-outline" disabled={!data||loading} onClick={()=>setParams({ratings:'edit'})}>{f('settings')}</button>
        <button className="sa-btn sa-btn-outline" onClick={()=>setInviting(true)}><Plus size={14}/>{f('invite')}</button>
        <button className="sa-btn sa-btn-primary" onClick={()=>assist(true)}><Factory size={14}/>{f('assist')}</button>
      </div>
    </header>
    {notice}
    {error&&<div role="alert" className="sa-alert">{cerigaTranslateLabel(error)}<button className="sa-link-button" disabled={loading} onClick={()=>void refresh()}>{t('common.retry')}</button></div>}
    {!loading&&!error&&<Metrics items={[
      [f('activeFactories'),number(active.length),number(setup.length)+' '+f('setup')],
      [f('average'),number(scores.length?scores.reduce((a,b)=>a+b,0)/scores.length:null),number(scores.length)+' '+f('rated')],
      [f('productionOrders'),number(data?rows.reduce((n,r)=>n+r.active,0):null)],
      [f('free'),number(capacity.length?capacity.reduce((s,n)=>s+n,0):null),f('reported')],
      [f('median'),number(median(all.flatMap(r=>r.hours)),'h'),f('range')],
      [f('attention'),number(data?attention.length:null),<a href="#factory-attention">{f('see')} →</a>],
    ]}/>}
    <div className="fn-filters">
      {select(f('country'),country,setCountry,countries)}
      {select(f('garment'),garment,setGarment,garments,'all')}
      {select(f('method'),method,setMethod,methods)}
      <select className="sa-input sa-select" aria-label={f('rating')} value={band} onChange={e=>reset(setBand)(e.target.value)}>
        <option value="">{f('rating')}</option><option value="85">85+</option><option value="75">75+</option><option value="65">65+</option><option value="low">&lt; 65</option><option value="new">{f('new')}</option>
      </select>
      <select className="sa-input sa-select" aria-label={f('level')} value={tab} onChange={e=>reset(setTab)(e.target.value as Tab)}>
        {TABS.map(k=><option key={k} value={k}>{k==='all'?f('level'):t('adminFactories.tab_'+k)}</option>)}
      </select>
      <button className="sa-btn sa-btn-outline" aria-pressed={free} onClick={()=>reset(setFree)(!free)}>{free&&<Check size={12}/>}{f('capacity')}</button>
      {filteredView&&<button className="sa-link-button" onClick={clear}>{t('orders.clear')}</button>}
      <label className="am-factory-search"><Search size={15}/><input type="search" maxLength={120} aria-label={f('find')} value={search} onChange={e=>reset(setSearch)(e.target.value)} placeholder={f('find')}/></label>
    </div>
    <div className="fn-directory">
    <section className="am-directory" aria-label={t('interface.text_e70e867015403b42')}>
      <header className="fn-list-head"><div><h2>{t('adminFactories.tab_all')}</h2><small>{f('hint')}</small></div>
        <select className="sa-input sa-select" aria-label={t('adminFactories.accountStatus')} value={status} onChange={e=>reset(setStatus)(e.target.value)}>
          <option value="all">{t('adminFactories.allStatuses')}</option>{['active','onboarding','paused'].map(k=><option key={k} value={k}>{t('adminFactories.status_'+k)}</option>)}
        </select>
        <select className="sa-input sa-select" aria-label={t('interface.text_84858d0cc77e1b8f')} value={sort} onChange={e=>reset(setSort)(e.target.value)}><option value="rating">{f('rating')}</option><option value="name">{t('interface.text_7ed96629073e8305')}</option><option value="orders">{t('interface.text_bcb0b4e6c4c5d53b')}</option><option value="capacity">{t('interface.text_645b80edbb5ee3d6')}</option></select>
        <button className="sa-link-button" disabled={loading} aria-label={t('adminFactories.refresh')} onClick={()=>{void refresh();reload();}}><RefreshCw size={14}/></button>
      </header>
      {loading?<div role="status" className="am-empty">{t('interface.text_c314775790110d12')}</div>:error?<div className="am-empty">{t('interface.text_31034d57ea22bd7d')}</div>:visible.length?<div className="am-table-wrap"><table className="am-table">
        <thead><tr>{[t('adminFactories.factory'),f('rating'),f('inside'),f('active'),f('freeShort'),f('onTime'),f('quote'),f('level'),''].map(k=><th key={k} scope="col">{k}</th>)}</tr></thead>
        <tbody className="am-factories">{visible.map(p=>{
          const info=data?.factories[p.userId], r=ratings.get(p.userId);
          return <tr key={p.userId}>
            <td className="am-factory-main"><Link className="am-name" to={profile(p)}>{p.name}</Link><small title={p.garmentTypes.join(', ')}>{factoryLocation(p)||t('adminFactories.locationMissing')} · {garmentCoverage(p.garmentTypes)}</small></td>
            <td data-label={f('rating')}><Score rating={r}/>{r&&<Stars rating={r}/>}</td>
            <td data-label={f('inside')}>{number(r?.inHouse,'%')}</td>
            <td data-label={f('active')}>{number(info?.active)}</td>
            <td data-label={f('freeShort')}><div className="fn-cap">{info?.free!=null&&p.capacityUnitsPerMonth>0&&<Meter value={100*info.free/p.capacityUnitsPerMonth}/>}{number(info?.free)}</div></td>
            <td data-label={f('onTime')}>{number(r?.onTime,'%')}</td>
            <td data-label={f('quote')}>{number(r?.median,'h')}</td>
            <td data-label={f('level')}><Setup factory={p} info={info}/></td>
            <td className="am-factory-actions"><details className="am-more"><summary aria-label={t('interface.text_ff8059dc6752afdd')+' · '+p.name}><MoreHorizontal size={16}/></summary><div>
              <small>{t('adminFactories.moq')} · {number(p.moq||null)}</small><small>{t('adminFactories.leadTime')} · {p.leadTimeDays?t('interface.text_707dcea8eeedebe3',{value0:p.leadTimeDays}):'—'}</small>
              <small>{t('adminFactories.capacity')} · {number(p.capacityUnitsPerMonth||null)}</small><small>{t('adminFactories.assigned')} · {number(p.assignedOrders)}</small>
              <DeleteRecordButton label={p.name} description={t('interface.text_2177f1ca7b3aaa3a')} onDelete={()=>deleteAccount(p.userId)}/></div></details></td>
          </tr>;
        })}</tbody>
      </table></div>
        : <div className="am-empty"><Factory size={24} aria-hidden="true" /><h3>{manufacturerList.length ? t('interface.text_f61545190e3a394a') : t('interface.text_e885df7638b4cfae')}</h3><p>{manufacturerList.length ? t('manufacturerOrders.clearHelp') : t('interface.text_db58afb7fb545d0b')}</p>{filteredView && manufacturerList.length > 0 && <button type="button" className="sa-btn sa-btn-outline" onClick={clear}>{t('orders.clear')}</button>}</div>}
      {!loading && !error && result.length > 0 && <nav className="am-pagination" aria-label={t('interface.text_19b95a7cbd3c7507')}>
        <span>{t('adminFactories.range', { from: (current - 1) * PAGE + 1, to: Math.min(current * PAGE, result.length), count: result.length })}</span>
        <div><button type="button" className="sa-btn sa-btn-outline" disabled={current <= 1} onClick={() => setPage(current - 1)}>{t('adminFactories.previous')}</button><button type="button" className="sa-btn sa-btn-outline" disabled={current >= pages} onClick={() => setPage(current + 1)}>{t('adminFactories.next')}</button></div>
      </nav>}
      <p className="fn-foot">{f('ratingHelp')}</p>
    </section>
    <aside className="fn-stack" id="factory-attention">
      <Card title={f('attention')} action={<span className="fn-tag" data-tone="red">{attention.length}</span>}>
        {attention.map(({p,reason})=><Link className="fn-item" key={p.userId} to={profile(p)+(data?.factories[p.userId]?.verification==='pending_review'?'?tab=documents':'')}><b>{p.name}</b><small>{reason}</small></Link>)}
        {!attention.length&&<small>{data?f('empty'):'—'}</small>}
        <Link className="sa-panel-link" to="/superadmin/manufacturers/submissions">{t('interface.text_b3d295665a9e9275')}</Link>
      </Card>
      <Card title={f('gaps')}><small>{f('gapHelp')}</small>{gaps.length?gaps.map(g=><div className="fn-item" key={g.name}><b>{g.name}</b><small>{number(g.count)} · {f('orders')}</small></div>):<p>{data?f('empty'):'—'}</p>}</Card>
      <Card title={f('assisted')}>{setup.map(p=><Link key={p.userId} className="fn-item" to={profile(p)+'?tab=capabilities'}><b>{p.name}</b><small>{f('setup')}</small></Link>)}{!setup.length&&<small>{f('empty')}</small>}</Card>
    </aside></div>
    <Sheet open={assisting} onOpenChange={assist}><SheetContent className="sa-portal am-drawer"><div className="fn-chooser">
      <SheetTitle>{f('assist')}</SheetTitle><SheetDescription>{f('choose')}</SheetDescription>
      {manufacturerList.map(p=><Link key={p.userId} className="fn-line" to={profile(p)+'?tab=capabilities'}>{p.name}<Setup factory={p} info={data?.factories[p.userId]}/></Link>)}
      <button className="sa-btn sa-btn-primary" onClick={()=>{assist(false);setInviting(true);}}>{f('invite')}</button>
    </div></SheetContent></Sheet>

    {!loading && !error && manufacturerList.length > 0 && <details className="am-network-details"><summary>{t('interface.text_ce58db7e8e690561')}</summary><p>{t('interface.text_62de30d3b45ce0fc')}</p><div className="am-network-grid">
      <section><h3>{t('interface.text_5b30ad9cadb30ca9')}</h3>{coverage.map(r => <div key={r.garment}><span>{cerigaTranslateLabel(r.garment)}</span><strong>{r.n} {t('interface.text_e0e1e0673f424c9f')}</strong></div>)}</section>
      <section><h3>{t('interface.text_d63a06f109808158')}</h3>{[...manufacturerList].sort((a, b) => b.assignedOrders - a.assignedOrders).slice(0, 8).map(p => <div key={p.userId}><Link to={'/superadmin/manufacturers/' + p.userId}>{p.name}</Link><strong>{p.assignedOrders}</strong></div>)}</section>
    </div></details>}

    <InviteDrawer open={inviting} onClose={() => setInviting(false)} />
  </div>;
}

/** Figma Manufacturer-5: "Invite manufacturer" side drawer. Recent links from this browser stay available underneath. */
export function InviteDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [email, setEmail] = useState('');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const [invites, setInvites] = useState<StoredInvite[]>(() => getStoredInvites());
  const lock = useRef(false);
  const close = () => { if (busy) return; setEmail(''); setLink(''); setError(''); setCopied(''); onClose(); };
  const copy = async (value: string) => {
    try { await navigator.clipboard.writeText(value); setCopied(value); toast.success(t('interface.text_332973ec330a8787')); }
    catch { setError(t('adminFactories.copyFailed')); toast.error(t('interface.text_9bd006e9ad5487fc')); }
  };
  const issue = async () => {
    if (lock.current || !email.trim()) return;
    lock.current = true; setBusy(true); setError(''); setCopied('');
    try { setLink(inviteLink(await createManufacturerInvite(email))); setInvites(getStoredInvites()); toast.success(t('interface.text_47e4bce73ae3ceb8')); }
    catch (cause) { setError(cause instanceof Error ? cause.message : t('adminFactories.inviteFailed')); }
    finally { lock.current = false; setBusy(false); }
  };
  return <Sheet open={open} onOpenChange={value => { if (!value) close(); }}>
    <SheetContent side="right" className="sa-portal am-drawer">
      <form className="am-drawer-form" onSubmit={event => { event.preventDefault(); void issue(); }}>
        <header><SheetTitle>{t('interface.text_18e1b507b8749bd4')}</SheetTitle><SheetDescription>{t('adminFactories.inviteHelp')}</SheetDescription></header>
        <div className="am-drawer-body">
          <label className="am-field"><span>{t('adminFactories.contactEmail')}</span><input className="sa-input" autoFocus autoComplete="email" required type="email" maxLength={254} value={email} disabled={busy} placeholder={t('adminFactories.emailPlaceholder')} onChange={e => { setEmail(e.target.value); setLink(''); setCopied(''); setError(''); }} /></label>
          <p className="am-note">{t('adminFactories.expiry')}</p>
          {error && <p className="am-inline-error" role="alert">{cerigaTranslateLabel(error)}</p>}
          {link && <div className="am-created-link"><p role="status">{t('interface.text_6c7e406da381eaf6')} {email.trim().toLowerCase()}.</p><div><input className="sa-input" readOnly aria-label={t('interface.text_7d425542b69ee413')} value={link} onFocus={e => e.currentTarget.select()} /><button type="button" className="sa-btn sa-btn-outline" onClick={() => void copy(link)}>{copied === link ? <Check size={14} /> : <Copy size={14} />} {copied === link ? t('interface.text_8d525e5f158b9afe') : t('interface.text_dbf362d4f210c780')}</button></div></div>}
          {invites.length > 0 && <details className="am-local-invites"><summary>{t('interface.text_5f74d5d5b6a38fdb')}{invites.length})</summary><p>{t('interface.text_8743e21f214ef5ad')}</p>{invites.map(i => <div key={i.token}><span>{i.email}<small>{i.redeemedAt ? t('interface.text_4546dbe1e616fcc1') : Date.now() > i.expiresAt ? t('interface.text_424a2551d356754c') : t('interface.text_fd59f42a127446ce')} · {new Date(i.createdAt).toLocaleDateString(cerigaLocale())}</small></span>
            <button type="button" className="sa-btn sa-btn-outline" disabled={Date.now() > i.expiresAt || !!i.redeemedAt} onClick={() => void copy(inviteLink(i.token))}>{t('interface.text_dbf362d4f210c780')}</button>
            <button type="button" className="am-clear" onClick={() => { deleteStoredInvite(i.token); setInvites(getStoredInvites()); }}>{t('interface.text_4d26e9f51d4d4aa9')}</button></div>)}</details>}
        </div>
        <footer><button type="button" className="sa-btn sa-btn-outline" disabled={busy} onClick={close}>{t('common.cancel')}</button><button type="submit" className="sa-btn sa-btn-primary" disabled={busy || !email.trim()}>{busy ? t('interface.text_c79ed9492e3c1719') : t('adminFactories.createLink')}</button></footer>
      </form>
    </SheetContent>
  </Sheet>;
}
