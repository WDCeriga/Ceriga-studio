import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import { Check, Upload } from 'lucide-react';
import { Link } from 'react-router';
import { activeLocale } from '../../../i18n/i18n';
import { useAuth } from '../../../contexts/AuthContext';
import { getSupabase } from '../../../lib/supabaseClient';
import { teamPermissionLabels, defaultPermissions, teamRoleNames } from '../../../lib/factoryTeam';
import { namesIn } from '../../../lib/factorySetupImport';
import { featureAction, manufacturerAssetUrl, openManufacturerAsset, uploadManufacturerAsset, useDatabaseRows } from '../../../lib/manufacturerFeatures';
import { sendWorkspaceInvitation } from '../../../lib/workspaceInvitations';
import { answersPatch, capabilityAnswer, CERTIFICATE_NAMES, chosenGarments, CONDITIONS, CONTACT_EVENTS, DECORATION_GROUPS, DOCUMENT_KINDS, GARMENT_CATALOGUE, HOW_GROUPS, LABEL_GROUPS, PHOTO_KINDS } from '../../../data/factorySetup';
import { Aside, Card, Chips, ErrorText, Field, Head, useSetup, useText, YesNo } from './parts';
import { FileButton, RequestForm, RequestList } from './StartScreens';

const PHOTO_TYPES = 'image/jpeg,image/png,image/webp', DOCUMENT_TYPES = PHOTO_TYPES + ',application/pdf';
const message = (cause: unknown, fallback: string) => cause instanceof Error ? cause.message : fallback;
const day = (date: string) => new Date(date.length === 10 ? date + 'T12:00:00Z' : date).toLocaleDateString(activeLocale(), { day: 'numeric', month: 'short', year: 'numeric' });

type Certificate = { id: string; name: string; issuer: string; expires: string; document: string };
/** Certificates live in the factory settings record, so Settings and setup always show the same list. */
function useCertificates(enabled: boolean) {
  const { say } = useText(), [saved, setSaved] = useState<{ revision: number; data: { items?: Certificate[] } } | null>(null), [error, setError] = useState('');
  const load = useCallback(async () => {
    const { data, error: failed } = await getSupabase().rpc('factory_settings_section', { p_section: 'certificates' });
    if (failed || !data) setError(failed?.message ?? say('loadFailed')); else { setSaved(data); setError(''); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (enabled) void load(); }, [enabled, load]);
  const write = async (items: Certificate[]) => {
    if (!saved) return false;
    const { data, error: failed } = await getSupabase().rpc('factory_settings_section', { p_section: 'certificates', p_expected: saved.revision, p_data: { ...saved.data, items } });
    if (failed || !data) { await load(); setError(failed?.message ?? say('saveFailed')); return false; }
    setSaved(data); setError(''); return true;
  };
  return { items: saved?.data.items ?? [], ready: !!saved, error, write };
}

export function ProofScreen() {
  const { profile, setup, change, save, state, can, reload, errors } = useSetup(), { say, l } = useText(), allowed = can('verification'), certificates = useCertificates(allowed);
  const [busy, setBusy] = useState(''), [error, setError] = useState(''), [editing, setEditing] = useState<Certificate | null>(null), [tour, setTour] = useState(false);
  const files = (kind: string) => setup.documents.filter(file => file.kind === kind), photoCount = PHOTO_KINDS.filter(([kind]) => files(kind).length).length, documentCount = DOCUMENT_KINDS.filter(([kind]) => files(kind).length).length;
  const status = state?.verification.status ?? 'not_submitted', address = setup.values.registeredAddress ?? profile.addressLine ?? '', registration = profile.businessRegNumber ?? '';
  const latest = useRef(setup); latest.current = setup;
  const upload = async (list: FileList | null, kind: string, photo: boolean) => {
    const chosen = [...(list ?? [])].slice(0, photo ? 6 : 3); if (!chosen.length) return;
    setBusy(kind); setError('');
    try {
      for (const file of chosen) {
        if (latest.current.documents.length >= 60) throw new Error(say('tooManyFiles'));
        const path = await uploadManufacturerAsset(file, photo, 'onboarding');
        // Each file is recorded as soon as it is stored, so a later failure cannot lose it.
        const documents = [...latest.current.documents, { path, name: file.name.slice(0, 200), kind, at: new Date().toISOString() }]; latest.current = { ...latest.current, documents }; save({ documents });
      }
    } catch (cause) { setError(message(cause, say('uploadFailed'))); } finally { setBusy(''); }
  };
  const ready = registration.trim().length > 0 && address.trim().length > 0 && files('registration').length > 0;
  const submit = async () => {
    setBusy('submit'); setError('');
    const order = [...DOCUMENT_KINDS, ...PHOTO_KINDS].map(([kind]) => kind as string), paths = [...setup.documents].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)).map(file => file.path).slice(0, 20);
    try { await featureAction('submit_factory_verification', { p_registration: registration.trim(), p_address: address.trim(), p_certifications: certificates.items.map(item => item.name), p_documents: paths }); await reload(); }
    catch (cause) { setError(message(cause, say('saveFailed'))); } finally { setBusy(''); }
  };
  const soon = certificates.items.filter(item => item.expires && Date.parse(item.expires) < Date.now() + 90 * 864e5);
  const rows = (kinds: readonly (readonly [string, string])[], photo: boolean) => <ul className="fs-review">{kinds.map(([kind, name]) => <li key={kind}><div><b>{l(name)}</b>{files(kind).map(file => <small key={file.path}><button type="button" className="fs-link" onClick={() => void openManufacturerAsset(file.path).catch(cause => setError(message(cause, say('loadFailed'))))}>{file.name}</button>
    {status !== 'pending_review' && <button type="button" className="fs-link" aria-label={say('removeNamed', { name: file.name })} onClick={() => save({ documents: setup.documents.filter(item => item.path !== file.path) })}>{say('remove')}</button>}</small>)}</div>
    {files(kind).length > 0 && <i className="fs-tag is-good">{say('added')}</i>}{allowed && <FileButton multiple accept={photo ? PHOTO_TYPES : DOCUMENT_TYPES} disabled={!!busy} onFiles={list => void upload(list, kind, photo)}>{busy === kind ? say('uploading') : say('upload')}</FileButton>}</li>)}</ul>;
  const suggested = CERTIFICATE_NAMES.filter(name => !certificates.items.some(item => item.name.toLowerCase() === name.toLowerCase()));
  return <><Head title={say('proofTitle')} text={say('proofText')} /><div className="fs-tiles">{[[say('documentsTitle'), documentCount + ' / ' + DOCUMENT_KINDS.length], [say('photosTitle'), photoCount + ' / ' + PHOTO_KINDS.length], [say('certificatesTitle'), String(certificates.items.length)], [say('statusTitle'), say('verify_' + status)]].map(([name, value]) => <div key={name}><small>{name}</small><b>{value}</b></div>)}</div>
    <div className="fs-columns"><div>
      {!allowed && <p className="fs-note">{say('proofNoAccess')}</p>}{error && <p role="alert" className="fs-error">{l(error)}</p>}{errors.proof && <ErrorText name="proof" />}
      {status === 'changes_required' && <p className="fs-note">{say('verifyFeedback')} {state?.verification.feedback}</p>}
      <Card title={say('documentsTitle')} hint={say('documentsHint')}><div className="fs-fields"><Field required label={say('registrationNumber')} value={registration} onChange={businessRegNumber => change({ businessRegNumber })} /><Field required label={say('registeredAddress')} value={address} onChange={registeredAddress => save({ values: { ...setup.values, registeredAddress } })} /></div>{rows(DOCUMENT_KINDS, false)}</Card>
      <Card title={say('photosTitle')} hint={say('photosHint')}>{rows(PHOTO_KINDS, true)}<h3>{say('tourTitle')}</h3><p className="fs-muted">{say('tourText')}</p><RequestList kinds={['video_tour']} />{tour ? <RequestForm kind="video_tour" onDone={() => setTour(false)} /> : <button type="button" className="fs-button" onClick={() => setTour(true)}>{say('requestTour')}</button>}</Card>
      {allowed && <Card title={say('certificatesTitle')} hint={say('certificatesHint')} action={<button type="button" className="fs-button" disabled={!certificates.ready || certificates.items.length >= 100} onClick={() => setEditing({ id: crypto.randomUUID(), name: '', issuer: '', expires: '', document: '' })}>{say('addCertificate')}</button>}>
        {certificates.error && <p role="alert" className="fs-error">{l(certificates.error)}</p>}
        {!editing && certificates.ready && <div className="fs-chips">{suggested.map(name => <button type="button" key={name} onClick={() => setEditing({ id: crypto.randomUUID(), name, issuer: '', expires: '', document: '' })}>+ {name}{setup.lists.mentionedCertificates?.includes(name) && <i>{say('inYourFiles')}</i>}</button>)}</div>}
        {editing && <form className="fs-form" onSubmit={async event => { event.preventDefault(); setBusy('certificate'); const others = certificates.items.filter(item => item.id !== editing.id); if (await certificates.write([...others, editing])) setEditing(null); setBusy(''); }}>
          <label>{say('certificateName')}<input required maxLength={200} value={editing.name} onChange={event => setEditing({ ...editing, name: event.target.value })} /></label><label>{say('certificateIssuer')}<input maxLength={200} value={editing.issuer} onChange={event => setEditing({ ...editing, issuer: event.target.value })} /></label><label>{say('certificateExpires')}<input type="date" value={editing.expires} onChange={event => setEditing({ ...editing, expires: event.target.value })} /></label>
          <div className="fs-actions-row"><FileButton accept={DOCUMENT_TYPES} disabled={!!busy} onFiles={async list => { if (!list?.[0]) return; const file = list[0]; setBusy('certificate'); try { const document = await uploadManufacturerAsset(file); setEditing(current => current && { ...current, document }); } catch (cause) { setError(message(cause, say('uploadFailed'))); } finally { setBusy(''); } }}>{busy === 'certificate' ? say('uploading') : editing.document ? say('replaceFile') : say('upload')}</FileButton>{editing.document && <i className="fs-tag is-good">{say('added')}</i>}</div>
          <div className="fs-actions-row is-wide"><button className="fs-primary" disabled={!!busy}>{say('save')}</button><button type="button" className="fs-link" onClick={() => setEditing(null)}>{say('cancel')}</button></div></form>}
        <ul className="fs-review">{certificates.items.map(item => <li key={item.id}><div><b>{item.name}</b><small>{[item.issuer, item.expires && say('expires', { date: day(item.expires) })].filter(Boolean).join(' · ')}</small></div>{item.document ? <button type="button" className="fs-link" onClick={() => void openManufacturerAsset(item.document).catch(cause => setError(message(cause, say('loadFailed'))))}>{say('viewFile')}</button> : <i className="fs-tag is-warn">{say('noFile')}</i>}
          <button type="button" className="fs-link" aria-label={say('editNamed', { name: item.name })} onClick={() => setEditing(item)}>{say('edit')}</button><button type="button" className="fs-link" aria-label={say('removeNamed', { name: item.name })} onClick={() => void certificates.write(certificates.items.filter(other => other.id !== item.id))}>{say('remove')}</button></li>)}</ul></Card>}
      <Card title={say('conditionsTitle')}><YesNo ask={false} rows={CONDITIONS} /></Card>
      {allowed && <Card tone={status === 'verified' ? 'good' : undefined} title={say('submitTitle')} hint={status === 'pending_review' ? say('submitPending', { date: state?.verification.submittedAt ? day(state.verification.submittedAt) : '' }) : status === 'verified' ? say('submitVerified') : ready ? say('submitReady') : say('submitMissing')}><button type="button" className="fs-primary" disabled={!ready || !!busy || status === 'pending_review'} onClick={() => void submit()}>{busy === 'submit' ? say('saving') : status === 'not_submitted' ? say('submit') : say('submitAgain')}</button></Card>}
    </div><Aside step="proof" title={say('verifiedMeans')} text={say('verifiedMeansText')}>{soon.length > 0 && <Card tone="warn" title={say('expiringSoon')}><ul className="fs-gains">{soon.map(item => <li key={item.id}><span>{item.name}</span><b>{day(item.expires)}</b></li>)}</ul></Card>}</Aside></div></>;
}

type Work = { id: string; title: string; garment_type: string; methods: string[]; image_paths: string[]; created_at: string };
type Draft = { id: string; file: File; url: string; title: string; garment: string; methods: string[]; state?: 'saving' | 'failed'; error?: string };
const ALL_METHODS = [...DECORATION_GROUPS, ...HOW_GROUPS, ...LABEL_GROUPS].flatMap(group => group.items);
export function WorkScreen() {
  const { profile, change, can, reload, go, state } = useSetup(), { say, l } = useText(), { user } = useAuth(), allowed = can('portfolio'), query = useDatabaseRows<Work>('manufacturer_portfolio_items', user?.id);
  const [drafts, setDrafts] = useState<Draft[]>([]), [error, setError] = useState(''), [urls, setUrls] = useState<Record<string, string>>({}), [over, setOver] = useState(false), [found, setFound] = useState<string[]>([]);
  const current = useRef(drafts); current.current = drafts;
  useEffect(() => () => current.current.forEach(item => URL.revokeObjectURL(item.url)), []);
  const covers = query.rows.map(row => row.image_paths[0]).filter(Boolean).join('|');
  useEffect(() => {
    let active = true;
    const sign = () => { if (covers && document.visibilityState === 'visible') void Promise.all(covers.split('|').map(async path => [path, await manufacturerAssetUrl(path).catch(() => '')] as const)).then(pairs => { if (active) setUrls(Object.fromEntries(pairs)); }); };
    sign(); const timer = setInterval(sign, 50000);
    return () => { active = false; clearInterval(timer); };
  }, [covers]);
  const add = (list: FileList | null) => {
    const files = [...(list ?? [])], photos = files.filter(file => PHOTO_TYPES.split(',').includes(file.type)), room = 40 - drafts.length;
    setError(photos.length < files.length ? say('photosOnly') : photos.length > room ? say('photosMax') : '');
    setDrafts([...drafts, ...photos.slice(0, Math.max(0, room)).map(file => { const tags = namesIn(file.name); return { id: crypto.randomUUID(), file, url: URL.createObjectURL(file), title: file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 120), garment: tags.garments[0] ?? '', methods: tags.methods }; })]);
  };
  const set = (id: string, patch: Partial<Draft>) => setDrafts(items => items.map(item => item.id === id ? { ...item, ...patch } : item));
  const confirm = async (item: Draft) => {
    if (!item.title.trim() || !item.garment) { set(item.id, { state: 'failed', error: say('workNeeds') }); return; }
    set(item.id, { state: 'saving', error: '' });
    try {
      const path = await uploadManufacturerAsset(item.file, true);
      await featureAction('save_portfolio_item', { p_item: { title: item.title.trim(), garment_type: item.garment, description: '', materials: '', gsm: null, methods: item.methods, image_paths: [path], image_comments: {} }, p_id: null, p_version: null });
      URL.revokeObjectURL(item.url); setDrafts(items => items.filter(other => other.id !== item.id)); setFound(names => [...new Set([...names, ...item.methods])]);
      await Promise.all([query.refresh(), reload()]);
    } catch (cause) { set(item.id, { state: 'failed', error: message(cause, say('uploadFailed')) }); }
  };
  const drop = (event: DragEvent) => { event.preventDefault(); setOver(false); if (allowed) add(event.dataTransfer.files); };
  const suggest = found.filter(name => ALL_METHODS.includes(name) && capabilityAnswer(profile, name) !== 'in_house'), garments = [...new Set([...chosenGarments(profile), ...GARMENT_CATALOGUE.map(item => item.name)])];
  return <><Head title={say('workTitle')} text={say('workText')} /><div className="fs-columns"><div>
    {!allowed && <p className="fs-note">{say('workNoAccess')}</p>}<ErrorText name="work" />{(error || query.error) && <p role="alert" className="fs-error">{l(error || query.error)}</p>}
    {allowed && <div className="fs-drop" data-over={over || undefined} onDragOver={event => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}><Upload size={22} aria-hidden /><b>{say('dropPhotos')}</b><small>{say('dropHint')}</small><FileButton primary multiple accept={PHOTO_TYPES} onFiles={add}>{say('choosePhotos')}</FileButton></div>}
    {suggest.length > 0 && <Card tone="good" title={say('workSuggest')} hint={suggest.map(name => l(name)).join(', ')} action={<div className="fs-actions-row"><button type="button" className="fs-primary" onClick={() => { change(answersPatch(profile, suggest, 'in_house')); setFound([]); }}>{say('markInHouse')}</button><button type="button" className="fs-link" onClick={() => setFound([])}>{say('notNow')}</button></div>} />}
    {drafts.length > 0 && <Card title={say('checkPhotos', { count: drafts.length })} hint={say('checkPhotosHint')}><div className="fs-photos">{drafts.map(item => <article key={item.id}><img src={item.url} alt={item.title} /><div><input aria-label={say('photoTitle')} maxLength={120} value={item.title} onChange={event => set(item.id, { title: event.target.value })} />
      <select aria-label={say('garment')} value={item.garment} onChange={event => set(item.id, { garment: event.target.value })}><option value="">{say('chooseGarment')}</option>{garments.map(name => <option key={name} value={name}>{l(name)}</option>)}</select>
      <select aria-label={say('addMethod')} value="" onChange={event => event.target.value && set(item.id, { methods: [...new Set([...item.methods, event.target.value])] })}><option value="">{say('addMethod')}</option>{ALL_METHODS.filter(name => !item.methods.includes(name)).map(name => <option key={name} value={name}>{l(name)}</option>)}</select>
      {item.methods.length > 0 && <Chips label={say('methods')} options={[]} value={item.methods} onChange={methods => set(item.id, { methods })} />}{item.error && <p role="alert" className="fs-error">{l(item.error)}</p>}
      <div className="fs-actions-row"><button type="button" className="fs-primary" disabled={item.state === 'saving'} onClick={() => void confirm(item)}>{item.state === 'saving' ? say('uploading') : say('confirm')}</button><button type="button" className="fs-link" disabled={item.state === 'saving'} onClick={() => { URL.revokeObjectURL(item.url); setDrafts(drafts.filter(other => other.id !== item.id)); }}>{say('remove')}</button></div></div></article>)}</div></Card>}
    <Card title={say('portfolioTitle', { count: query.rows.length })} action={<Link className="fs-link" to="/manufacturer/settings/profile">{say('managePortfolio')}</Link>}>{query.rows.length ? <div className="fs-photos">{query.rows.map(row => <article key={row.id}>{urls[row.image_paths[0]] ? <img src={urls[row.image_paths[0]]} alt={row.title} /> : <span className="fs-noimage" />}<div><b>{row.title}</b><div className="fs-tags">{[row.garment_type, ...row.methods].filter(Boolean).map(name => <i className="fs-tag" key={name}>{l(name)}</i>)}</div></div></article>)}</div> : !query.loading && !query.error && <p className="fs-muted">{say('noPortfolio')}</p>}</Card>
  </div><Aside step="work" title={say('whoSees')} text={say('whoSeesText')}><Card title={say('step_proof')}><p className="fs-muted">{say('verify_' + (state?.verification.status ?? 'not_submitted'))}</p><button type="button" className="fs-button" onClick={() => go('proof')}>{say('open')}</button></Card></Aside></div></>;
}

export function TeamScreen() {
  const { state, setup, save, can, reload, factoryId } = useSetup(), { say, l } = useText(), allowed = can('team'), [form, setForm] = useState({ name: '', email: '', role: 'production' }), [busy, setBusy] = useState(false), [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const roles = ['owner', 'admin', 'production', 'sales', 'staff'], shown = ['view_orders', 'view_financial', 'quote', 'production', 'qc', 'shipping', 'calendar', 'customers', 'team', 'settings'];
  const members = state?.members ?? [];
  const invite = async () => {
    setBusy(true); setNotice(null);
    try { const text = await sendWorkspaceInvitation({ workspace: 'factory', name: form.name.trim(), email: form.email.trim().toLowerCase(), role: form.role, factoryId }); setNotice({ ok: text.startsWith('Invitation'), text }); setForm({ name: '', email: '', role: 'production' }); await reload(); }
    catch (cause) { setNotice({ ok: false, text: message(cause, say('saveFailed')) }); } finally { setBusy(false); }
  };
  return <><Head title={say('teamTitle')} text={say('teamText')} /><div className="fs-columns"><div>
    <Card title={say('members')} action={<Link className="fs-link" to="/manufacturer/team">{say('manageTeam')}</Link>}><ul className="fs-review">{members.map(member => <li key={member.id}><div><b>{member.name}</b><small>{l(teamRoleNames[member.role] ?? member.role)}</small></div>{member.canEdit && <i className="fs-tag is-good">{say('canEditSetup')}</i>}</li>)}</ul></Card>
    {allowed && <Card title={say('inviteTitle')} hint={say('inviteHint')}><form className="fs-form" onSubmit={event => { event.preventDefault(); void invite(); }}><label>{say('name')}<input required maxLength={120} value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} /></label><label>{say('email')}<input required type="email" maxLength={200} value={form.email} onChange={event => setForm({ ...form, email: event.target.value })} /></label>
      <label>{say('role')}<select value={form.role} onChange={event => setForm({ ...form, role: event.target.value })}>{roles.slice(1).map(role => <option key={role} value={role}>{l(teamRoleNames[role])}</option>)}</select></label><div className="fs-actions-row is-wide"><button className="fs-primary" disabled={busy}>{busy ? say('saving') : say('invite')}</button></div></form>{notice && <p role={notice.ok ? 'status' : 'alert'} className={notice.ok ? 'fs-good' : 'fs-error'}>{l(notice.text)}</p>}</Card>}
    <Card title={say('rolesTitle')} hint={say('rolesHint')}><div className="fs-scroll"><table className="fs-table is-matrix"><thead><tr><th scope="col">{say('permission')}</th>{roles.map(role => <th scope="col" key={role}>{l(teamRoleNames[role])}</th>)}</tr></thead><tbody>{shown.map(permission => <tr key={permission}><th scope="row">{l(teamPermissionLabels[permission])}</th>{roles.map(role => { const on = role === 'owner' || defaultPermissions[role]?.includes(permission); return <td key={role}>{on ? <Check size={14} aria-label={say('yes')} /> : <span aria-label={say('no')}>–</span>}</td>; })}</tr>)}</tbody></table></div></Card>
    <Card title={say('contactsTitle')} hint={say('contactsHint')}><div className="fs-rows">{CONTACT_EVENTS.map(([key, name]) => <div key={key}><span>{l(name)}</span><select className="fs-select" aria-label={l(name)} value={setup.values['contact_' + key] ?? ''} onChange={event => save({ values: { ...setup.values, ['contact_' + key]: event.target.value } })}><option value="">{say('mainContact')}</option>{members.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}</select></div>)}</div></Card>
  </div><Aside step="team" title={say('cerigaContacts')} text={say('cerigaContactsText')} /></div></>;
}
