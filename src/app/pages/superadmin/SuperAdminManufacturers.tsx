import { activeLocale as cerigaLocale, translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ArrowUpRight, Check, Copy, Factory, MoreHorizontal, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { useSuperadminData } from '../../hooks/useSuperadminData';
import { DeleteRecordButton } from '../../components/DeleteRecordButton';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../../components/ui/sheet';
import { createManufacturerInvite, getStoredInvites, deleteStoredInvite, type StoredInvite } from '../../data/manufacturerInvites';
import type { ManufacturerListItem } from '../../lib/superadminDb';
import './superadmin-manufacturers.css';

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
  const [sort, setSort] = useState('name');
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
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE)), current = Math.min(page, pages), visible = filtered.slice((current - 1) * PAGE, current * PAGE);
  const filteredView = !!search.trim() || garment !== 'all' || status !== 'all' || tab !== 'all';
  const clear = () => { setSearch(''); setGarment('all'); setStatus('all'); setTab('all'); setPage(1); };
  const reset = <T,>(set: (value: T) => void) => (value: T) => { set(value); setPage(1); };
  const coverage = garments.map(g => ({ garment: g, n: manufacturerList.filter(p => p.garmentTypes.includes(g)).length })).sort((a, b) => b.n - a.n || a.garment.localeCompare(b.garment));
  const number = (value: number) => value.toLocaleString(cerigaLocale());

  return <div className="sa-page admin-manufacturers" aria-busy={loading}>
    <p className="sa-crumb">{t('adminShell.operations')}<span aria-hidden="true"> / </span>{t('adminFactories.network')}</p>
    <header className="sa-page-head">
      <div><h1>{t('nav.manufacturers')}</h1></div>
      <div className="sa-page-actions">
        <Link className="sa-btn sa-btn-outline" to="/superadmin/manufacturers/submissions">{t('interface.text_b3d295665a9e9275')}</Link>
        <button type="button" className="sa-btn sa-btn-primary" onClick={() => setInviting(true)}><Plus size={15} aria-hidden="true" />{t('interface.text_18e1b507b8749bd4')}</button>
      </div>
    </header>
    {error && <div role="alert" className="sa-alert"><span>{cerigaTranslateLabel(error)}</span><button type="button" className="sa-link-button" disabled={loading} onClick={() => void refresh()}>{t('common.retry')}</button></div>}

    <div className="sa-tabs" role="group" aria-label={t('interface.text_8172b7fca7e84cf6')}>
      {TABS.map(key => <button type="button" key={key} className="sa-tab" aria-pressed={tab === key} onClick={() => reset(setTab)(key)}>{t('adminFactories.tab_' + key)}</button>)}
    </div>
    <div className="sa-toolbar am-filters">
      <label className="am-search"><Search size={16} aria-hidden="true" /><input type="search" maxLength={120} aria-label={t('interface.text_45e581d780d8902a')} value={search} onChange={e => reset(setSearch)(e.target.value)} placeholder={t('adminFactories.searchPlaceholder')} /></label>
      <div className="sa-toolbar-end">
        <select className="sa-input sa-input-outline sa-select" aria-label={t('interface.text_e2d4b15174dfffca')} value={garment} onChange={e => reset(setGarment)(e.target.value)}><option value="all">{t('interface.text_7b3e3b34534476b0')}</option>{garments.map(g => <option key={g} value={g}>{cerigaTranslateLabel(g)}</option>)}</select>
        <select className="sa-input sa-input-outline sa-select" aria-label={t('adminFactories.accountStatus')} value={status} onChange={e => reset(setStatus)(e.target.value)}>
          <option value="all">{t('adminFactories.allStatuses')}</option><option value="active">{t('adminFactories.status_active')}</option><option value="onboarding">{t('adminFactories.status_onboarding')}</option><option value="paused">{t('adminFactories.status_paused')}</option>
        </select>
        <select className="sa-input sa-input-outline sa-select" aria-label={t('interface.text_84858d0cc77e1b8f')} value={sort} onChange={e => reset(setSort)(e.target.value)}><option value="name">{t('interface.text_7ed96629073e8305')}</option><option value="orders">{t('interface.text_bcb0b4e6c4c5d53b')}</option><option value="capacity">{t('interface.text_645b80edbb5ee3d6')}</option></select>
        <button type="button" className="sa-btn sa-btn-outline" disabled={loading} onClick={() => void refresh()}>{t('adminFactories.refresh')}</button>
      </div>
    </div>

    <section className="am-directory" aria-label={t('interface.text_e70e867015403b42')}>
      {loading ? <div role="status" className="am-empty">{t('interface.text_c314775790110d12')}</div>
        : error ? <div className="am-empty">{t('interface.text_31034d57ea22bd7d')}</div>
        : visible.length ? <div className="am-table-wrap"><table className="am-table">
          <thead><tr>
            <th scope="col">{t('adminFactories.factory')}</th><th scope="col">{t('adminFactories.garmentCoverage')}</th><th scope="col" className="am-number">{t('adminFactories.moq')}</th>
            <th scope="col">{t('adminFactories.leadTime')}</th><th scope="col" className="am-number">{t('adminFactories.capacity')}</th><th scope="col" className="am-number">{t('adminFactories.assigned')}</th>
            <th scope="col"><span className="sr-only">{t('interface.text_ff8059dc6752afdd')}</span></th>
          </tr></thead>
          <tbody className="am-factories">{visible.map(p => <tr key={p.userId}>
            <td className="am-factory-main"><Link className="am-name" to={'/superadmin/manufacturers/' + p.userId}>{p.name}</Link><span className="am-sub">{factoryLocation(p) || t('adminFactories.locationMissing')}</span>{p.status === 'paused' && <span className="am-status am-paused">{t('adminFactories.status_paused')}</span>}</td>
            <td data-label={t('adminFactories.garmentCoverage')} title={p.garmentTypes.map(cerigaTranslateLabel).join(', ')}>{garmentCoverage(p.garmentTypes)}</td>
            <td data-label={t('adminFactories.moq')} className="am-number">{p.moq > 0 ? number(p.moq) : t('manufacturerOrders.notRecorded')}</td>
            <td data-label={t('adminFactories.leadTime')}>{p.leadTimeDays > 0 ? t('interface.text_707dcea8eeedebe3', { value0: p.leadTimeDays }) : t('manufacturerOrders.notRecorded')}</td>
            <td data-label={t('adminFactories.capacity')} className="am-number">{p.capacityUnitsPerMonth > 0 ? number(p.capacityUnitsPerMonth) : t('manufacturerOrders.notRecorded')}</td>
            <td data-label={t('adminFactories.assigned')} className="am-number">{number(p.assignedOrders)}</td>
            <td className="am-factory-actions"><Link className="sa-btn sa-btn-outline" to={'/superadmin/manufacturers/' + p.userId}>{t('interface.text_d4788f256f730423')}<ArrowUpRight size={14} aria-hidden="true" /></Link>
              <details className="am-more"><summary aria-label={t('interface.text_ff8059dc6752afdd') + ' · ' + p.name}><MoreHorizontal size={17} aria-hidden="true" /></summary><div><DeleteRecordButton label={p.name} description={t('interface.text_2177f1ca7b3aaa3a')} onDelete={() => deleteAccount(p.userId)} /></div></details></td>
          </tr>)}</tbody>
        </table></div>
        : <div className="am-empty"><Factory size={24} aria-hidden="true" /><h3>{manufacturerList.length ? t('interface.text_f61545190e3a394a') : t('interface.text_e885df7638b4cfae')}</h3><p>{manufacturerList.length ? t('manufacturerOrders.clearHelp') : t('interface.text_db58afb7fb545d0b')}</p>{filteredView && manufacturerList.length > 0 && <button type="button" className="sa-btn sa-btn-outline" onClick={clear}>{t('orders.clear')}</button>}</div>}
      {!loading && !error && filtered.length > 0 && <nav className="am-pagination" aria-label={t('interface.text_19b95a7cbd3c7507')}>
        <span>{t('adminFactories.range', { from: (current - 1) * PAGE + 1, to: Math.min(current * PAGE, filtered.length), count: filtered.length })}</span>
        <div><button type="button" className="sa-btn sa-btn-outline" disabled={current <= 1} onClick={() => setPage(current - 1)}>{t('adminFactories.previous')}</button><button type="button" className="sa-btn sa-btn-outline" disabled={current >= pages} onClick={() => setPage(current + 1)}>{t('adminFactories.next')}</button></div>
      </nav>}
    </section>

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
