import { activeLocale as cerigaLocale, translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { useEffect, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { X } from 'lucide-react';
import { emailDraftLink, inviteCustomer, loadUserDirectory, type DirectoryActivity, type DirectoryPage, type DirectorySort, type DirectoryStatus, type UserStatus } from '../../lib/adminUsers';
import './superadmin-users.css';

/** Superadmin Users (Figma "Superadmin · Refined" → Users-Directory). Customer accounts only; manufacturers and the internal team have their own pages. */
const t = cerigaTranslate;
const STATUSES: DirectoryStatus[] = ['all', 'active', 'unverified', 'suspended'];
const SORTS: DirectorySort[] = ['newest', 'oldest', 'name', 'last_active', 'orders'];
const errorText = (cause: unknown) => (cause as { message?: string } | null)?.message || t('adminUsers.genericError');
const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** "Today", "Yesterday", "3 Dec" (or "3 Dec 2025" in another year). */
export function lastActiveLabel(iso: string | null, now = new Date()) {
  if (!iso) return '—';
  const date = new Date(iso), days = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  if (days <= 0) return t('adminUsers.today');
  if (days === 1) return t('adminUsers.yesterday');
  return date.toLocaleDateString(cerigaLocale(), date.getFullYear() === now.getFullYear() ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
}
export const joinedLabel = (iso: string) => new Date(iso).toLocaleDateString(cerigaLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
export const statusLabel = (status: UserStatus) => t('adminUsers.status_' + status);

export function SuperAdminUsers() {
  useCerigaTranslation();
  const navigate = useNavigate();
  // 0 search, 1 status, 2 country, 3 activity, 4 sort, 5 page, 6 data, 7 error, 8 loading, 9 reload, 10 selected, 11 composing
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<DirectoryStatus>('all');
  const [country, setCountry] = useState('');
  const [activity, setActivity] = useState<DirectoryActivity>('all');
  const [sort, setSort] = useState<DirectorySort>('newest');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<DirectoryPage | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [selected, setSelected] = useState<Record<string, { name: string; email: string }>>({});
  const [composing, setComposing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let live = true; setLoading(true); setError('');
    const timer = setTimeout(() => {
      void loadUserDirectory({ search: search.trim(), status, country, activity, sort, page })
        .then(value => { if (live) setData(value); }, cause => { if (live) setError(errorText(cause)); })
        .finally(() => { if (live) setLoading(false); });
    }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [search, status, country, activity, sort, page, reload]);

  const filter = <T,>(set: (value: T) => void) => (value: T) => { set(value); setPage(1); };
  const filtered = !!search.trim() || country !== '' || activity !== 'all';
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const chosen = Object.keys(selected).length;
  const toggle = (row: { id: string; name: string; email: string }) => setSelected(previous => {
    const next = { ...previous };
    if (next[row.id]) delete next[row.id]; else next[row.id] = { name: row.name, email: row.email };
    return next;
  });
  const open = (id: string) => void navigate('/superadmin/users/' + id);
  const onRowKey = (event: KeyboardEvent<HTMLTableRowElement>, id: string) => { if (event.key === 'Enter' && event.target === event.currentTarget) { event.preventDefault(); open(id); } };

  return <div className="sa-page us-page">
    <p className="sa-crumb">{t('adminUsers.management')}<span aria-hidden> / </span>{t('adminUsers.title')}</p>
    <header className="sa-page-head">
      <div><h1>{t('adminUsers.title')}</h1><p className="sa-page-sub">{t('adminUsers.subtitle')}</p></div>
      <div className="sa-page-actions">
        {chosen > 0 && <button type="button" className="sa-btn sa-btn-secondary" onClick={() => setSelected({})}>{t('adminUsers.clearSelection')}</button>}
        <button type="button" className="sa-btn sa-btn-secondary" onClick={() => setComposing(true)}>{chosen ? t('adminUsers.emailSelected', { count: chosen }) : t('adminUsers.emailDraft')}</button>
        <button type="button" className="sa-btn sa-btn-primary" onClick={() => { setNotice(''); setCreating(true); }}>{t('adminUsers.createAccount')}</button>
      </div>
    </header>
    {notice && <p role="status" className="us-notice">{notice}</p>}

    <section className="sa-panel us-panel">
      <div className="us-tabs" role="group" aria-label={t('adminUsers.accountStatus')}>
        {STATUSES.map(id => <button key={id} type="button" className="us-tab" aria-pressed={status === id} onClick={() => filter(setStatus)(id)}>
          {t('adminUsers.tab_' + id)}{data && <span> · {data.counts[id].toLocaleString(cerigaLocale())}</span>}
        </button>)}
      </div>
      <div className="us-filters">
        <label className="us-search"><span>{t('adminUsers.searchUsers')}</span>
          <input className="sa-input" type="search" maxLength={120} placeholder={t('adminUsers.searchPlaceholder')} value={search} onChange={event => filter(setSearch)(event.target.value)} /></label>
        <select className="sa-input sa-select" aria-label={t('adminUsers.country')} value={country} onChange={event => filter(setCountry)(event.target.value)}>
          <option value="">{t('adminUsers.allCountries')}</option>
          {(data?.countries ?? []).map(name => <option key={name} value={name}>{name}</option>)}
        </select>
        <select className="sa-input sa-select" aria-label={t('adminUsers.orderActivity')} value={activity} onChange={event => filter(setActivity)(event.target.value as DirectoryActivity)}>
          {(['all', 'with_orders', 'no_orders'] as DirectoryActivity[]).map(id => <option key={id} value={id}>{t('adminUsers.activity_' + id)}</option>)}
        </select>
        <select className="sa-input sa-select us-sort" aria-label={t('adminUsers.sortBy')} value={sort} onChange={event => filter(setSort)(event.target.value as DirectorySort)}>
          {SORTS.map(id => <option key={id} value={id}>{t('adminUsers.sort_' + id)}</option>)}
        </select>
      </div>

      {error ? <div role="alert" className="us-alert"><span>{cerigaTranslateLabel(error)}</span><button type="button" className="sa-btn sa-btn-secondary" onClick={() => setReload(v => v + 1)}>{t('adminUsers.retry')}</button></div>
        : !data ? <p role="status" className="us-muted">{t('adminUsers.loading')}</p>
        : !data.rows.length ? <div className="us-empty">
            <p>{filtered || status !== 'all' ? t('adminUsers.noMatches') : t('adminUsers.noUsers')}</p>
            {(filtered || status !== 'all') && <button type="button" className="sa-btn sa-btn-secondary" onClick={() => { setSearch(''); setCountry(''); setActivity('all'); setStatus('all'); setPage(1); }}>{t('adminUsers.clearFilters')}</button>}
          </div>
        : <div className="us-table-wrap"><table className="us-table" aria-busy={loading}>
            <thead><tr>
              <th scope="col" className="us-check"><span className="sr-only">{t('adminUsers.select')}</span></th>
              <th scope="col">{t('adminUsers.user')}</th><th scope="col">{t('adminUsers.brand')}</th><th scope="col">{t('adminUsers.accountStatus')}</th>
              <th scope="col">{t('adminUsers.orders')}</th><th scope="col">{t('adminUsers.lastActive')}</th><th scope="col">{t('adminUsers.joined')}</th>
            </tr></thead>
            <tbody>{data.rows.map(row => <tr key={row.id} tabIndex={0} aria-label={t('adminUsers.openUser', { name: row.name })} onClick={() => open(row.id)} onKeyDown={event => onRowKey(event, row.id)}>
              <td className="us-check" onClick={event => event.stopPropagation()}><input type="checkbox" checked={!!selected[row.id]} aria-label={t('adminUsers.selectUser', { name: row.name })} onChange={() => toggle(row)} /></td>
              <th scope="row"><strong>{row.name}</strong><span className="us-code"> · {row.code}</span><small>{row.email}</small></th>
              <td data-label={t('adminUsers.brand')}>{row.brand || '—'}</td>
              <td data-label={t('adminUsers.accountStatus')}><span className={'us-status us-status-' + row.status}>{statusLabel(row.status)}</span></td>
              <td data-label={t('adminUsers.orders')}>{row.orders}</td>
              <td data-label={t('adminUsers.lastActive')}>{lastActiveLabel(row.last_active)}</td>
              <td data-label={t('adminUsers.joined')}>{joinedLabel(row.joined)}</td>
            </tr>)}</tbody>
          </table></div>}

      {data && <footer className="us-foot">
        <span>{t('adminUsers.showing', { shown: data.rows.length, count: data.total, total: data.total.toLocaleString(cerigaLocale()) })}</span>
        <div>
          {page > 1 && <button type="button" className="us-page-link" disabled={loading} onClick={() => setPage(v => v - 1)}>{t('adminUsers.previous')}</button>}
          {page < pages && <button type="button" className="us-page-link" disabled={loading} onClick={() => setPage(v => v + 1)}>{t('adminUsers.next')}</button>}
        </div>
      </footer>}
    </section>

    {composing && <EmailDraft initial={selected} onClose={() => setComposing(false)} />}
    {creating && <CreateAccount onClose={() => setCreating(false)} onDone={message => { setCreating(false); setNotice(message); setReload(v => v + 1); }} />}
  </div>;
}

/* ---------- Create account: onboarding details, then Ceriga emails a link to create a password ---------- */
export function CreateAccount({ onClose, onDone, invite = inviteCustomer }: { onClose: () => void; onDone: (message: string) => void; invite?: typeof inviteCustomer }) {
  const [form, setForm] = useState({ email: '', name: '', brand: '', country: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (field: keyof typeof form) => (event: { target: { value: string } }) => setForm(previous => ({ ...previous, [field]: event.target.value }));
  const submit = () => {
    if (busy) return;
    const email = form.email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { setError(t('adminUsers.invalidEmail')); return; }
    if (!form.name.trim()) { setError(t('adminUsers.needName')); return; }
    setBusy(true); setError('');
    void invite({ ...form, email }).then(result => {
      if (result.delivery === 'failed') { setError(result.error || t('adminUsers.inviteNotSent')); return; }
      onDone(t(result.resend ? 'adminUsers.inviteResent' : 'adminUsers.inviteSent', { email }));
    }, cause => setError(errorText(cause))).finally(() => setBusy(false));
  };
  return <UsersPanel labelId="us-create-title" title={t('adminUsers.createAccountTitle')} subtitle={t('adminUsers.createAccountHelp')} busy={busy} onClose={onClose} onSubmit={submit}
    footer={<><button type="button" className="sa-btn sa-btn-secondary" disabled={busy} onClick={onClose}>{t('adminUsers.cancel')}</button><button type="submit" className="sa-btn sa-btn-primary" disabled={busy}>{busy ? t('adminUsers.sendingInvite') : t('adminUsers.sendInvite')}</button></>}>
    <label className="us-field"><span>{t('adminUsers.email')}</span><input className="sa-input" type="email" required autoFocus maxLength={254} autoComplete="off" placeholder={t('adminUsers.emailPlaceholder')} value={form.email} onChange={set('email')} /></label>
    <label className="us-field"><span>{t('adminUsers.fullName')}</span><input className="sa-input" required maxLength={120} autoComplete="off" value={form.name} onChange={set('name')} /></label>
    <label className="us-field"><span>{t('adminUsers.brandOptional')}</span><input className="sa-input" maxLength={120} autoComplete="off" value={form.brand} onChange={set('brand')} /></label>
    <label className="us-field"><span>{t('adminUsers.countryOptional')}</span><input className="sa-input" maxLength={80} autoComplete="off" value={form.country} onChange={set('country')} /></label>
    {error && <p role="alert" className="us-alert">{cerigaTranslateLabel(error)}</p>}
  </UsersPanel>;
}

/* ---------- Email draft (opens the person's email app; Ceriga does not send it) ---------- */
export function UsersPanel({ title, subtitle, onClose, busy = false, children, footer, onSubmit, labelId }: { title: string; subtitle?: ReactNode; onClose: () => void; busy?: boolean; children: ReactNode; footer: ReactNode; onSubmit: () => void; labelId: string }) {
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => { if (event.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);
  return <div className="us-overlay" onClick={() => { if (!busy) onClose(); }}>
    <form className="sa-portal us-drawer" role="dialog" aria-modal="true" aria-labelledby={labelId} onClick={event => event.stopPropagation()} onSubmit={event => { event.preventDefault(); onSubmit(); }}>
      <header className="us-drawer-head">
        <div><h2 id={labelId}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
        <button type="button" className="us-close" aria-label={t('adminUsers.close')} disabled={busy} onClick={onClose}><X size={16} aria-hidden /></button>
      </header>
      <div className="us-drawer-body">{children}</div>
      <footer className="us-drawer-foot">{footer}</footer>
    </form>
  </div>;
}

export function EmailDraft({ initial, onClose, onOpen = link => { window.location.href = link; } }: { initial: Record<string, { name: string; email: string }>; onClose: () => void; onOpen?: (link: string) => void }) {
  // 0 recipients, 1 extra, 2 subject, 3 body, 4 error
  const [recipients, setRecipients] = useState(() => Object.values(initial));
  const [extra, setExtra] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const add = () => {
    const email = extra.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { setError(t('adminUsers.invalidEmail')); return; }
    if (recipients.some(person => person.email.toLowerCase() === email)) { setError(t('adminUsers.duplicateEmail')); return; }
    setRecipients(previous => [...previous, { name: email, email }]); setExtra(''); setError('');
  };
  const submit = () => {
    if (!recipients.length) { setError(t('adminUsers.needRecipient')); return; }
    if (!subject.trim()) { setError(t('adminUsers.needSubject')); return; }
    if (!body.trim()) { setError(t('adminUsers.needMessage')); return; }
    const link = emailDraftLink(recipients.map(person => person.email), subject, body);
    if (!link) { setError(t('adminUsers.draftTooLong')); return; }
    onOpen(link); onClose();
  };
  return <UsersPanel labelId="us-email-title" title={t('adminUsers.emailDraftTitle')} subtitle={t('adminUsers.emailDraftHelp')} onClose={onClose} onSubmit={submit}
    footer={<><button type="button" className="sa-btn sa-btn-secondary" onClick={onClose}>{t('adminUsers.cancel')}</button><button type="submit" className="sa-btn sa-btn-primary">{t('adminUsers.openEmailApp', { count: recipients.length })}</button></>}>
    <div className="us-field"><span>{t('adminUsers.recipients')}</span>
      {recipients.length ? <ul className="us-recipients">{recipients.map(person => <li key={person.email}><span>{person.name === person.email ? person.email : `${person.name} · ${person.email}`}</span>
        <button type="button" aria-label={t('adminUsers.removeRecipient', { name: person.name })} onClick={() => setRecipients(previous => previous.filter(item => item.email !== person.email))}><X size={13} aria-hidden /></button></li>)}</ul>
        : <small>{t('adminUsers.noRecipients')}</small>}
    </div>
    <div className="us-inline">
      <label className="us-field"><span>{t('adminUsers.addEmail')}</span><input className="sa-input" type="email" value={extra} placeholder={t('adminUsers.emailPlaceholder')} onChange={event => setExtra(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); add(); } }} /></label>
      <button type="button" className="sa-btn sa-btn-secondary" disabled={!extra.trim()} onClick={add}>{t('adminUsers.add')}</button>
    </div>
    <label className="us-field"><span>{t('adminUsers.subject')}</span><input className="sa-input" maxLength={200} value={subject} onChange={event => setSubject(event.target.value)} /></label>
    <label className="us-field"><span>{t('adminUsers.message')}</span><textarea className="sa-input" rows={7} maxLength={4000} value={body} onChange={event => setBody(event.target.value)} /></label>
    {error && <p role="alert" className="us-alert">{error}</p>}
  </UsersPanel>;
}
