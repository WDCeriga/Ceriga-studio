import { activeLocale as cerigaLocale, translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowRight, X } from 'lucide-react';
import { workerRpc, useWorkerContext, workerChanged } from '../../lib/platformWorkers';
import { workerFeatures, changeWorkerPermission, type WorkerPermissions } from '../../lib/platformWorkerCatalog';
import { sendWorkspaceInvitation } from '../../lib/workspaceInvitations';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import './superadmin-team.css';

/** Superadmin Team & roles (Figma "Superadmin · Refined" → Team-Members, Invitations, Roles, Invite-member, Create-role, Manage-access).
 *  The worker portal keeps its own WorkersArea view; this page is superadmin-only. */
const t = cerigaTranslate;
const BASE = '/superadmin/workers';

export type TeamRole = { id: string; name: string; description: string; permissions: WorkerPermissions; revision: number; is_default: boolean; assignable: boolean; worker_count: number };
export type TeamWorker = { user_id: string; name?: string; member_name?: string; email: string; role_id: string; role_name: string; status: 'active' | 'suspended'; revision: number; joined_at: string; last_active_at?: string | null };
export type TeamInvitation = { id: string; email: string; member_name?: string | null; role_id: string; role_name: string; state: 'Invited' | 'Expired' | 'Accepted' | 'Revoked'; revision: number; created_at: string; expires_at: string; delivery_status?: string | null };
export type TeamOwner = { user_id: string; name: string; email: string; last_active_at?: string | null; is_you: boolean };
type TeamData = { roles: TeamRole[]; workers: TeamWorker[]; invitations: TeamInvitation[] };
type Activity = { action: string; created_at: string; actor_name: string; role_name?: string | null };
type Drawer = { kind: 'invite'; email?: string; roleId?: string; name?: string } | { kind: 'role'; role: Partial<TeamRole>; returnToInvite?: boolean } | { kind: 'member'; worker: TeamWorker } | null;
type Feature = (typeof workerFeatures)[number];

const errorText = (cause: unknown) => cause instanceof Error ? cause.message : t('adminTeam.genericError');
const personName = (row: { member_name?: string | null; name?: string | null; email: string }) => row.member_name || row.name || row.email.split('@')[0];
const dayKey = (date: Date) => date.toISOString().slice(0, 10);
function shortDate(iso: string) { return new Date(iso).toLocaleDateString(cerigaLocale(), { day: 'numeric', month: 'short' }); }
function lastActive(iso?: string | null, now = new Date()) {
  if (!iso) return t('adminTeam.never');
  const date = new Date(iso), yesterday = new Date(now.getTime() - 86_400_000);
  if (dayKey(date) === dayKey(now)) return t('adminTeam.today');
  if (dayKey(date) === dayKey(yesterday)) return t('adminTeam.yesterday');
  return shortDate(iso);
}

/* ---------- permission levels (one row per catalog feature) ---------- */
export type Level = 'none' | 'view:all' | 'view:assigned' | 'manage:all' | 'manage:assigned' | 'custom';
export function featureLevel(permissions: WorkerPermissions, feature: Feature): Level {
  const keys = feature.actions.map(action => `${feature.id}.${action}`), held = keys.filter(key => permissions[key]);
  if (!held.length) return 'none';
  const scope = held.some(key => permissions[key] === 'assigned') ? 'assigned' : 'all';
  if (held.some(key => permissions[key] !== permissions[held[0]])) return 'custom';
  if (held.length === 1 && permissions[`${feature.id}.view`]) return `view:${scope}`;
  if (held.length === keys.length) return keys.length === 1 ? `view:${scope}` : `manage:${scope}`;
  return 'custom';
}
export function setFeatureLevel(permissions: WorkerPermissions, authority: WorkerPermissions, feature: Feature, level: Level): WorkerPermissions {
  if (level === 'custom') return permissions;
  let next = changeWorkerPermission(permissions, authority, `${feature.id}.view`, null);
  if (level === 'none') return next;
  const [kind, scope] = level.split(':') as ['view' | 'manage', 'all' | 'assigned'];
  const grant = feature.scoped ? scope : 'all';
  const actions = kind === 'view' ? ['view'] : feature.actions.filter(action => authority[`${feature.id}.${action}`]);
  for (const action of actions) next = changeWorkerPermission(next, authority, `${feature.id}.${action}`, grant);
  return next;
}
const levelLabel = (level: Level) => level === 'none' ? '—' : t('adminTeam.level_' + level.replace(':', '_'));
function roleSummary(permissions: WorkerPermissions) {
  return workerFeatures.map(feature => ({ feature, level: featureLevel(permissions, feature) })).filter(row => row.level !== 'none')
    .map(row => t('adminTeam.canLine', { level: levelLabel(row.level), area: cerigaTranslateLabel(row.feature.label) }));
}

/* ---------- page ---------- */
export function SuperAdminTeam({ rolesView = false }: { rolesView?: boolean }) {
  useCerigaTranslation();
  const { context, error: contextError } = useWorkerContext();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<TeamData | null>(null);
  const [owners, setOwners] = useState<TeamOwner[]>([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState(params.get('q') ?? '');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [drawer, setDrawer] = useState<Drawer>(null);
  const [confirmation, setConfirmation] = useState<{ text: string; run: () => void } | null>(null);
  const lock = useRef(false);
  const tab: 'members' | 'invitations' | 'roles' = rolesView ? 'roles' : params.get('tab') === 'invitations' ? 'invitations' : 'members';
  const can = (permission: string) => !!context?.permissions?.[permission];
  const authority: WorkerPermissions = context?.permissions ?? {};

  async function load() {
    try {
      const [team, ownerRows] = await Promise.all([workerRpc('platform_worker_management'), workerRpc('platform_team_owners')]);
      setData({ roles: team?.roles ?? [], workers: team?.workers ?? [], invitations: team?.invitations ?? [] });
      setOwners(ownerRows ?? []);
      setError('');
      return true;
    } catch (cause) { setError(errorText(cause)); return false; }
  }
  useEffect(() => { void load(); const refresh = () => void load(); window.addEventListener('focus', refresh); return () => window.removeEventListener('focus', refresh); }, []);
  useEffect(() => { setRoleFilter(''); setStatusFilter(''); }, [tab]);

  /** Runs one change, reloads, and reports. Returns false when the change failed. */
  async function run(change: () => Promise<unknown>, done: string) {
    if (lock.current) return false;
    lock.current = true; setBusy(true); setError(''); setMessage('');
    try {
      await change();
      const refreshed = await load();
      workerChanged();
      setMessage(refreshed ? done : t('adminTeam.savedRefreshFailed'));
      return true;
    } catch (cause) { setError(errorText(cause)); return false; }
    finally { lock.current = false; setBusy(false); }
  }
  const manage = (action: string, payload: Record<string, unknown>) => workerRpc('platform_worker_manage', { p_action: action, p_data: payload });
  const confirm = (text: string, action: () => void) => setConfirmation({ text, run: action });

  const roles = data?.roles ?? [], assignable = roles.filter(role => role.assignable);
  const workers = data?.workers ?? [], invitations = data?.invitations ?? [];
  const pending = invitations.filter(invite => invite.state === 'Invited');
  const query = search.trim().toLowerCase();
  const memberRows = workers.filter(worker => `${personName(worker)} ${worker.email}`.toLowerCase().includes(query)
    && (!roleFilter || worker.role_id === roleFilter) && (!statusFilter || worker.status === statusFilter));
  const ownerRows = owners.filter(owner => `${owner.name} ${owner.email}`.toLowerCase().includes(query) && !roleFilter && statusFilter !== 'suspended');
  const inviteRows = invitations.filter(invite => `${invite.member_name ?? ''} ${invite.email}`.toLowerCase().includes(query) && (!statusFilter || invite.state === statusFilter));
  const filtered = !!(search || roleFilter || statusFilter);
  const canInvite = can('invitations.create') && can('roles.assign');

  function openTab(next: 'members' | 'invitations', q = '') {
    setSearch(q);
    setParams(next === 'invitations' ? { tab: 'invitations' } : q ? { q } : {}, { replace: false });
  }

  const head = tab === 'roles'
    ? { subtitle: t('adminTeam.rolesSubtitle'), action: can('roles.create') && <button type="button" className="sa-btn sa-btn-primary" disabled={busy} onClick={() => setDrawer({ kind: 'role', role: { name: '', description: '', permissions: {} } })}>{t('adminTeam.createRole')}</button> }
    : { subtitle: t(tab === 'invitations' ? 'adminTeam.invitationsSubtitle' : 'adminTeam.membersSubtitle'), action: canInvite && <button type="button" className="sa-btn sa-btn-primary" disabled={busy} onClick={() => setDrawer({ kind: 'invite' })}>{t('adminTeam.inviteMember')}</button> };

  return <div className="sa-page tm-page">
    <p className="sa-crumb">{t('adminTeam.crumb')}</p>
    <header className="sa-page-head tm-head">
      <div><h1>{t('adminTeam.title')}</h1><p className="sa-page-sub">{head.subtitle}</p></div>
      {head.action && <div className="sa-page-actions">{head.action}</div>}
    </header>
    <nav className="sa-tabs tm-tabs" aria-label={t('adminTeam.sections')}>
      <Link className="sa-tab" to={BASE} aria-current={tab === 'members' ? 'page' : undefined}>{t('adminTeam.members')}</Link>
      <Link className="sa-tab" to={`${BASE}?tab=invitations`} aria-current={tab === 'invitations' ? 'page' : undefined}>{t('adminTeam.invitations')}</Link>
      <Link className="sa-tab" to={`${BASE}/roles`} aria-current={tab === 'roles' ? 'page' : undefined}>{t('adminTeam.roles')}</Link>
    </nav>

    {(error || contextError) && <p role="alert" className="tm-alert">{cerigaTranslateLabel(error || contextError)} <button type="button" onClick={() => void load()}>{t('adminTeam.retry')}</button></p>}
    {message && <p role="status" className="tm-notice">{cerigaTranslateLabel(message)}</p>}

    {!data ? (!error && <p role="status" className="tm-loading">{t('adminTeam.loading')}</p>) : <section className="sa-panel tm-panel">
      {tab === 'roles' ? <RolesMatrix roles={roles} canEdit={can('roles.edit')} onEdit={role => setDrawer({ kind: 'role', role })} />
        : <>
          <div className="tm-filters">
            <input className="sa-input" aria-label={t(tab === 'members' ? 'adminTeam.searchMembers' : 'adminTeam.searchInvitations')} placeholder={t(tab === 'members' ? 'adminTeam.searchMembers' : 'adminTeam.searchInvitations')} value={search} onChange={event => setSearch(event.target.value)} />
            {tab === 'members' && <select className="sa-input sa-select" aria-label={t('adminTeam.filterRole')} value={roleFilter} onChange={event => setRoleFilter(event.target.value)}>
              <option value="">{t('adminTeam.allRoles')}</option>
              {roles.map(role => <option key={role.id} value={role.id}>{role.name}</option>)}
            </select>}
            <select className="sa-input sa-select" aria-label={t('adminTeam.filterStatus')} value={statusFilter} onChange={event => setStatusFilter(event.target.value)}>
              <option value="">{t('adminTeam.allStatuses')}</option>
              {(tab === 'members' ? ['active', 'suspended'] : ['Invited', 'Expired', 'Accepted', 'Revoked']).map(value => <option key={value} value={value}>{t('adminTeam.status_' + value)}</option>)}
            </select>
            {filtered && <button type="button" className="tm-link" onClick={() => { setSearch(''); setRoleFilter(''); setStatusFilter(''); }}>{t('adminTeam.clearFilters')}</button>}
          </div>
          {tab === 'members'
            ? <MembersTable owners={ownerRows} workers={memberRows} canManage={can('workers.view')} busy={busy} onManage={worker => setDrawer({ kind: 'member', worker })} />
            : <InvitationsTable rows={inviteRows} busy={busy} can={can}
              onResend={invite => confirm(t('adminTeam.confirmResend', { email: invite.email }), () => void run(() => sendWorkspaceInvitation({ workspace: 'internal', name: personName(invite), email: invite.email, role: invite.role_id, resend: invite.id, revision: invite.revision }), t('adminTeam.inviteResent')))}
              onRevoke={invite => confirm(t('adminTeam.confirmRevoke', { email: invite.email }), () => void run(() => manage('revoke', { id: invite.id, revision: invite.revision }), t('adminTeam.inviteRevoked')))}
              onInviteAgain={invite => setDrawer({ kind: 'invite', email: invite.email, roleId: invite.role_id, name: invite.member_name ?? '' })}
              onViewMember={invite => openTab('members', invite.email)} />}
          {(tab === 'members' ? !memberRows.length && !ownerRows.length : !inviteRows.length) && <p className="tm-empty">{filtered ? t('adminTeam.noMatches') : t(tab === 'members' ? 'adminTeam.noMembers' : 'adminTeam.noInvitations')}</p>}
          <p className="tm-foot">{tab === 'members'
            ? t('adminTeam.membersFoot', { members: t('adminTeam.memberCount', { count: workers.length + owners.length }), pending: t('adminTeam.pendingCount', { count: pending.length }) })
            : t('adminTeam.invitationsFoot')}</p>
        </>}
    </section>}

    {drawer?.kind === 'invite' && <InviteDrawer key="invite" initial={drawer} roles={assignable} busy={busy} canCreateRole={can('roles.create')} onClose={() => setDrawer(null)}
      onCreateRole={() => setDrawer({ kind: 'role', role: { name: '', description: '', permissions: {} }, returnToInvite: true })}
      onSend={async input => {
        if (lock.current) return;
        lock.current = true; setBusy(true); setError(''); setMessage('');
        try {
          const result = await sendWorkspaceInvitation({ workspace: 'internal', ...input });
          setDrawer(null);
          await load();
          setMessage(result);
        } catch (cause) { setError(errorText(cause)); }
        finally { lock.current = false; setBusy(false); }
      }} error={error} />}
    {drawer?.kind === 'role' && <RoleDrawer key={drawer.role.id ?? 'new'} role={drawer.role} authority={authority} busy={busy} error={error}
      canDelete={!!drawer.role.id && can('roles.delete') && !drawer.role.is_default && drawer.role.assignable !== false}
      onClose={() => setDrawer(drawer.returnToInvite ? { kind: 'invite' } : null)}
      onSave={role => {
        const save = async () => {
          let saved: { id?: string } | null = null;
          const ok = await run(async () => { saved = await manage('save_role', role) as { id?: string }; }, t(role.id ? 'adminTeam.roleSaved' : 'adminTeam.roleCreated'));
          if (ok) setDrawer(drawer.returnToInvite ? { kind: 'invite', roleId: (saved as { id?: string } | null)?.id } : null);
        };
        if (role.id && (drawer.role.worker_count ?? 0) > 0) confirm(t('adminTeam.confirmRoleChange', { count: drawer.role.worker_count }), () => void save()); else void save();
      }}
      onDelete={() => confirm(t('adminTeam.confirmDeleteRole', { name: drawer.role.name }), async () => { if (await run(() => manage('delete_role', { id: drawer.role.id, revision: drawer.role.revision }), t('adminTeam.roleDeleted'))) setDrawer(null); })} />}
    {drawer?.kind === 'member' && <MemberDrawer key={drawer.worker.user_id} worker={drawer.worker} roles={assignable} busy={busy} error={error}
      canAssign={can('roles.assign')} canEdit={can('workers.edit')} onClose={() => setDrawer(null)}
      onSave={(roleId, status) => {
        const worker = drawer.worker;
        const roleChanged = roleId !== worker.role_id, statusChanged = status !== worker.status;
        if (!roleChanged && !statusChanged) { setDrawer(null); return; }
        const save = async () => {
          const ok = await run(async () => {
            if (roleChanged) await manage('change_role', { user_id: worker.user_id, revision: worker.revision, role_id: roleId });
            // change_role bumps the revision by exactly one.
            if (statusChanged) await manage(status === 'suspended' ? 'suspend' : 'reactivate', { user_id: worker.user_id, revision: worker.revision + (roleChanged ? 1 : 0) });
          }, t('adminTeam.accessSaved'));
          if (ok) setDrawer(null);
        };
        if (statusChanged && status === 'suspended') confirm(t('adminTeam.confirmSuspend', { name: personName(worker) }), () => void save()); else void save();
      }}
      onRemove={() => confirm(t('adminTeam.confirmRemove', { name: personName(drawer.worker) }), async () => { if (await run(() => manage('remove', { user_id: drawer.worker.user_id, revision: drawer.worker.revision }), t('adminTeam.memberRemoved'))) setDrawer(null); })} />}

    <ConfirmDialog className="tm-confirm" open={!!confirmation} onOpenChange={open => { if (!open) setConfirmation(null); }} title={t('adminTeam.confirmTitle')} description={confirmation?.text ?? ''}
      onConfirm={() => { const action = confirmation?.run; setConfirmation(null); action?.(); }} />
  </div>;
}

/* ---------- tables ---------- */
function StatusPill({ status }: { status: string }) {
  const tone = status === 'active' || status === 'Accepted' ? 'ok' : status === 'Invited' ? 'wait' : status === 'Expired' ? 'warn' : 'off';
  return <span className={`sa-pill tm-pill tm-pill-${tone}`}>{t('adminTeam.status_' + status)}</span>;
}

function MembersTable({ owners, workers, canManage, busy, onManage }: { owners: TeamOwner[]; workers: TeamWorker[]; canManage: boolean; busy: boolean; onManage: (worker: TeamWorker) => void }) {
  if (!owners.length && !workers.length) return null;
  return <div className="tm-table-wrap"><table className="tm-table">
    <thead><tr><th>{t('adminTeam.colMember')}</th><th>{t('adminTeam.colRole')}</th><th>{t('adminTeam.colStatus')}</th><th>{t('adminTeam.colLastActive')}</th><th>{t('adminTeam.colAction')}</th></tr></thead>
    <tbody>
      {owners.map(owner => <tr key={owner.user_id}>
        <td><strong>{owner.name}{owner.is_you && <span className="tm-you"> · {t('adminTeam.you')}</span>}</strong><small>{owner.email}</small></td>
        <td data-label={t('adminTeam.colRole')}>{t('adminTeam.owner')}</td><td data-label={t('adminTeam.colStatus')}><StatusPill status="active" /></td><td data-label={t('adminTeam.colLastActive')}>{lastActive(owner.last_active_at)}</td>
        <td className="tm-muted tm-cell-action">{t('adminTeam.ownerAccess')}</td>
      </tr>)}
      {workers.map(worker => <tr key={worker.user_id}>
        <td><strong>{personName(worker)}</strong><small>{worker.email}</small></td>
        <td data-label={t('adminTeam.colRole')}>{worker.role_name}</td><td data-label={t('adminTeam.colStatus')}><StatusPill status={worker.status} /></td><td data-label={t('adminTeam.colLastActive')}>{lastActive(worker.last_active_at)}</td>
        <td className="tm-cell-action">{canManage && <button type="button" className="tm-link" disabled={busy} aria-label={t('adminTeam.manageLabel', { name: personName(worker) })} onClick={() => onManage(worker)}>{t('adminTeam.manage')} <ArrowRight size={13} aria-hidden /></button>}</td>
      </tr>)}
    </tbody>
  </table></div>;
}

function InvitationsTable({ rows, busy, can, onResend, onRevoke, onInviteAgain, onViewMember }: {
  rows: TeamInvitation[]; busy: boolean; can: (permission: string) => boolean;
  onResend: (invite: TeamInvitation) => void; onRevoke: (invite: TeamInvitation) => void; onInviteAgain: (invite: TeamInvitation) => void; onViewMember: (invite: TeamInvitation) => void;
}) {
  if (!rows.length) return null;
  const canResend = can('invitations.edit') && can('invitations.create') && can('roles.assign');
  return <div className="tm-table-wrap"><table className="tm-table">
    <thead><tr><th>{t('adminTeam.colEmail')}</th><th>{t('adminTeam.colRole')}</th><th>{t('adminTeam.colStatus')}</th><th>{t('adminTeam.colSent')}</th><th>{t('adminTeam.colExpires')}</th><th>{t('adminTeam.colAction')}</th></tr></thead>
    <tbody>{rows.map(invite => <tr key={invite.id}>
      <td><strong>{invite.email}</strong>{invite.member_name && <small>{invite.member_name}</small>}</td>
      <td data-label={t('adminTeam.colRole')}>{invite.role_name}</td>
      <td data-label={t('adminTeam.colStatus')}><StatusPill status={invite.state} />{invite.state === 'Invited' && invite.delivery_status === 'failed' && <small className="tm-warn">{t('adminTeam.emailFailed')}</small>}</td>
      <td data-label={t('adminTeam.colSent')}>{shortDate(invite.created_at)}</td>
      <td data-label={t('adminTeam.colExpires')}>{invite.state === 'Invited' || invite.state === 'Expired' ? shortDate(invite.expires_at) : '—'}</td>
      <td className="tm-cell-action"><div className="tm-actions">
        {invite.state === 'Invited' && <>
          {canResend && <button type="button" className="tm-link" disabled={busy} onClick={() => onResend(invite)}>{t('adminTeam.resend')}</button>}
          {can('invitations.delete') && <button type="button" className="tm-link tm-danger" disabled={busy} onClick={() => onRevoke(invite)}>{t('adminTeam.revoke')}</button>}
        </>}
        {invite.state === 'Expired' && canResend && <button type="button" className="tm-link" disabled={busy} onClick={() => onResend(invite)}>{t('adminTeam.sendNewInvite')}</button>}
        {invite.state === 'Revoked' && canResend && <button type="button" className="tm-link" disabled={busy} onClick={() => onInviteAgain(invite)}>{t('adminTeam.inviteAgain')}</button>}
        {invite.state === 'Accepted' && <button type="button" className="tm-link" onClick={() => onViewMember(invite)}>{t('adminTeam.viewMember')}</button>}
      </div></td>
    </tr>)}</tbody>
  </table></div>;
}

function RolesMatrix({ roles, canEdit, onEdit }: { roles: TeamRole[]; canEdit: boolean; onEdit: (role: TeamRole) => void }) {
  return <>
    <div className="tm-panel-head"><h2>{t('adminTeam.permissionOverview')}</h2><p>{t('adminTeam.permissionOverviewHint')}</p></div>
    {!roles.length ? <p className="tm-empty">{t('adminTeam.noRoles')}</p> : <div className="tm-table-wrap"><table className="tm-table tm-matrix">
      <thead><tr><th>{t('adminTeam.colPermission')}</th>{roles.map(role => <th key={role.id} scope="col">
        {canEdit && role.assignable ? <button type="button" className="tm-role-head" onClick={() => onEdit(role)} aria-label={t('adminTeam.editRoleLabel', { name: role.name })}>{role.name}</button> : <span className="tm-role-head">{role.name}</span>}
        <small>{t('adminTeam.memberCount', { count: role.worker_count })}{role.is_default ? ` · ${t('adminTeam.defaultRole')}` : ''}</small>
      </th>)}</tr></thead>
      <tbody>{workerFeatures.map(feature => <tr key={feature.id}>
        <th scope="row">{cerigaTranslateLabel(feature.label)}</th>
        {roles.map(role => { const level = featureLevel(role.permissions, feature); return <td key={role.id} className={level === 'none' ? 'tm-muted' : undefined}>{levelLabel(level)}</td>; })}
      </tr>)}</tbody>
    </table></div>}
    <p className="tm-foot">{t('adminTeam.matrixFoot')}{canEdit && roles.length > 0 && <> {t('adminTeam.matrixEditHint')}</>}</p>
  </>;
}

/* ---------- drawers ---------- */
function Panel({ title, subtitle, onClose, busy, children, footer, onSubmit }: { title: string; subtitle?: ReactNode; onClose: () => void; busy: boolean; children: ReactNode; footer: ReactNode; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);
  return <div className="tm-overlay" onClick={() => { if (!busy) onClose(); }}>
    <form className="sa-portal tm-drawer" role="dialog" aria-modal="true" aria-labelledby="tm-drawer-title" onClick={event => event.stopPropagation()} onSubmit={event => { event.preventDefault(); onSubmit(event); }}>
      <header className="tm-drawer-head">
        <div><h2 id="tm-drawer-title">{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
        <button type="button" className="tm-close" aria-label={t('adminTeam.close')} disabled={busy} onClick={onClose}><X size={16} aria-hidden /></button>
      </header>
      <div className="tm-drawer-body">{children}</div>
      <footer className="tm-drawer-foot">{footer}</footer>
    </form>
  </div>;
}

function InviteDrawer({ initial, roles, busy, error, canCreateRole, onClose, onCreateRole, onSend }: {
  initial: { email?: string; roleId?: string; name?: string }; roles: TeamRole[]; busy: boolean; error: string; canCreateRole: boolean;
  onClose: () => void; onCreateRole: () => void; onSend: (input: { name: string; email: string; role: string }) => void;
}) {
  const [name, setName] = useState(initial.name ?? '');
  const [email, setEmail] = useState(initial.email ?? '');
  const [roleId, setRoleId] = useState(initial.roleId ?? '');
  const role = roles.find(item => item.id === roleId);
  const lines = role ? roleSummary(role.permissions) : [];
  return <Panel title={t('adminTeam.inviteTitle')} subtitle={t('adminTeam.inviteSubtitle')} busy={busy} onClose={onClose}
    onSubmit={() => onSend({ name: name.trim(), email: email.trim(), role: roleId })}
    footer={<><button type="button" className="sa-btn sa-btn-secondary" disabled={busy} onClick={onClose}>{t('adminTeam.cancel')}</button>
      <button type="submit" className="sa-btn sa-btn-primary" disabled={busy || !role || !name.trim() || !email.trim()}>{busy ? t('adminTeam.sending') : t('adminTeam.sendInvitation')}</button></>}>
    <label className="tm-field"><span>{t('adminTeam.fullName')} *</span><input className="sa-input" required autoFocus autoComplete="name" maxLength={100} disabled={busy} value={name} onChange={event => setName(event.target.value)} /></label>
    <label className="tm-field"><span>{t('adminTeam.workEmail')} *</span><input className="sa-input" required type="email" autoComplete="email" maxLength={254} disabled={busy} value={email} onChange={event => setEmail(event.target.value)} /></label>
    <label className="tm-field"><span>{t('adminTeam.role')} *</span><select className="sa-input sa-select" required disabled={busy} value={roleId} onChange={event => { if (event.target.value === 'create') onCreateRole(); else setRoleId(event.target.value); }}>
      <option value="">{t('adminTeam.chooseRole')}</option>
      {roles.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      {canCreateRole && <option value="create">{t('adminTeam.createRoleOption')}</option>}
    </select></label>
    {role && <div className="tm-section"><h3>{t('adminTeam.roleCan')}</h3>{lines.length ? <ul className="tm-bullets">{lines.map(line => <li key={line}>{line}</li>)}</ul> : <p className="tm-muted">{t('adminTeam.roleNoAccess')}</p>}</div>}
    <div className="tm-section"><h3>{t('adminTeam.invitationMethod')}</h3><p className="tm-method">{t('adminTeam.byEmail')}</p><p className="tm-muted">{t('adminTeam.expiresIn7')}</p></div>
    {error && <p role="alert" className="tm-alert">{cerigaTranslateLabel(error)}</p>}
  </Panel>;
}

function RoleDrawer({ role, authority, busy, error, canDelete, onClose, onSave, onDelete }: {
  role: Partial<TeamRole>; authority: WorkerPermissions; busy: boolean; error: string; canDelete: boolean;
  onClose: () => void; onSave: (role: Partial<TeamRole>) => void; onDelete: () => void;
}) {
  const [name, setName] = useState(role.name ?? '');
  const [description, setDescription] = useState(role.description ?? '');
  const [permissions, setPermissions] = useState<WorkerPermissions>({ ...(role.permissions ?? {}) });
  const [problem, setProblem] = useState('');
  const change = (update: () => WorkerPermissions) => { try { setPermissions(update()); setProblem(''); } catch (cause) { setProblem(errorText(cause)); } };
  const members = role.worker_count ?? 0;
  return <Panel title={t(role.id ? 'adminTeam.editRole' : 'adminTeam.createRole')} subtitle={t('adminTeam.roleSubtitle')} busy={busy} onClose={onClose}
    onSubmit={() => onSave({ ...role, name: name.trim(), description, permissions })}
    footer={<>{canDelete && <button type="button" className="tm-link tm-danger tm-foot-left" disabled={busy || members > 0} title={members > 0 ? t('adminTeam.deleteBlocked') : undefined} onClick={onDelete}>{t('adminTeam.deleteRole')}</button>}
      <button type="button" className="sa-btn sa-btn-secondary" disabled={busy} onClick={onClose}>{t('adminTeam.cancel')}</button>
      <button type="submit" className="sa-btn sa-btn-primary" disabled={busy || !name.trim()}>{busy ? t('adminTeam.saving') : t(role.id ? 'adminTeam.saveChanges' : 'adminTeam.createRole')}</button></>}>
    <label className="tm-field"><span>{t('adminTeam.roleName')} *</span><input className="sa-input" required autoFocus maxLength={60} placeholder={t('adminTeam.roleNamePlaceholder')} disabled={busy} value={name} onChange={event => setName(event.target.value)} /></label>
    <label className="tm-field"><span>{t('adminTeam.roleDescription')}</span><textarea className="sa-input" maxLength={500} rows={2} disabled={busy} value={description} onChange={event => setDescription(event.target.value)} /></label>
    <div className="tm-section"><h3>{t('adminTeam.permissions')}</h3>
      <div className="tm-perm-list">{workerFeatures.map(feature => {
        const level = featureLevel(permissions, feature);
        const grantable = feature.actions.some(action => authority[`${feature.id}.${action}`]);
        const options: Level[] = ['none', feature.scoped ? 'view:assigned' : null, 'view:all', feature.actions.length > 1 && feature.scoped ? 'manage:assigned' : null, feature.actions.length > 1 ? 'manage:all' : null].filter(Boolean) as Level[];
        return <label key={feature.id} className="tm-perm-row"><span>{cerigaTranslateLabel(feature.label)}<small>{feature.description}</small></span>
          <select className="sa-input sa-select" disabled={busy || !grantable} value={level} aria-label={t('adminTeam.accessFor', { area: cerigaTranslateLabel(feature.label) })} onChange={event => change(() => setFeatureLevel(permissions, authority, feature, event.target.value as Level))}>
            {options.map(option => <option key={option} value={option}>{option === 'none' ? t('adminTeam.noAccess') : levelLabel(option)}</option>)}
            {level === 'custom' && <option value="custom">{t('adminTeam.level_custom')}</option>}
          </select></label>;
      })}</div>
      <details className="tm-advanced"><summary>{t('adminTeam.fineTune')}</summary>
        {workerFeatures.map(feature => <fieldset key={feature.id}><legend>{cerigaTranslateLabel(feature.label)}</legend><div>{feature.actions.map(action => {
          const key = `${feature.id}.${action}`;
          return <label key={key}><input type="checkbox" disabled={busy || !authority[key]} checked={!!permissions[key]} onChange={event => change(() => changeWorkerPermission(permissions, authority, key, event.target.checked ? (feature.scoped ? 'assigned' : 'all') : null))} />{t('adminTeam.action_' + action)}
            {feature.scoped && permissions[key] && <select className="tm-scope" aria-label={t('adminTeam.scopeFor', { area: cerigaTranslateLabel(feature.label), action: t('adminTeam.action_' + action) })} disabled={busy} value={permissions[key]} onChange={event => change(() => changeWorkerPermission(permissions, authority, key, event.target.value as 'all' | 'assigned'))}>
              <option value="assigned">{t('adminTeam.scopeAssigned')}</option>{authority[key] === 'all' && <option value="all">{t('adminTeam.scopeAll')}</option>}
            </select>}</label>;
        })}</div></fieldset>)}
      </details>
    </div>
    <p className="tm-muted">{role.id ? t('adminTeam.roleMembers', { count: members }) : t('adminTeam.roleNoMembersYet')}</p>
    {(problem || error) && <p role="alert" className="tm-alert">{cerigaTranslateLabel(problem || error)}</p>}
  </Panel>;
}

function MemberDrawer({ worker, roles, busy, error, canAssign, canEdit, onClose, onSave, onRemove }: {
  worker: TeamWorker; roles: TeamRole[]; busy: boolean; error: string; canAssign: boolean; canEdit: boolean;
  onClose: () => void; onSave: (roleId: string, status: TeamWorker['status']) => void; onRemove: () => void;
}) {
  const [roleId, setRoleId] = useState(worker.role_id);
  const [status, setStatus] = useState<TeamWorker['status']>(worker.status);
  const [activity, setActivity] = useState<Activity[] | null>(null);
  const [activityError, setActivityError] = useState('');
  useEffect(() => {
    let live = true;
    workerRpc('platform_worker_activity', { p_user: worker.user_id })
      .then(rows => { if (live) setActivity(rows ?? []); })
      .catch(cause => { if (live) setActivityError(errorText(cause)); });
    return () => { live = false; };
  }, [worker.user_id]);
  const role = roles.find(item => item.id === roleId);
  const lines = role ? roleSummary(role.permissions) : [];
  return <Panel title={t('adminTeam.manageTitle')} subtitle={`${personName(worker)} · ${worker.email}`} busy={busy} onClose={onClose} onSubmit={() => onSave(roleId, status)}
    footer={<>{canEdit && worker.status === 'suspended' && <button type="button" className="tm-link tm-danger tm-foot-left" disabled={busy} onClick={onRemove}>{t('adminTeam.removeMember')}</button>}
      <button type="button" className="sa-btn sa-btn-secondary" disabled={busy} onClick={onClose}>{t('adminTeam.cancel')}</button>
      <button type="submit" className="sa-btn sa-btn-primary" disabled={busy || (roleId === worker.role_id && status === worker.status)}>{busy ? t('adminTeam.saving') : t('adminTeam.saveChanges')}</button></>}>
    <label className="tm-field"><span>{t('adminTeam.role')}</span><select className="sa-input sa-select" disabled={busy || !canAssign} value={roleId} onChange={event => setRoleId(event.target.value)}>
      {!roles.some(item => item.id === worker.role_id) && <option value={worker.role_id}>{worker.role_name}</option>}
      {roles.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select><small>{lines.length ? t('adminTeam.accessIncludes', { list: lines.join('; ') }) : t('adminTeam.roleNoAccess')}</small></label>
    <label className="tm-field"><span>{t('adminTeam.accountAccess')}</span><select className="sa-input sa-select" disabled={busy || !canEdit} value={status} onChange={event => setStatus(event.target.value as TeamWorker['status'])}>
      <option value="active">{t('adminTeam.status_active')}</option><option value="suspended">{t('adminTeam.status_suspended')}</option>
    </select><small>{t('adminTeam.accessLogged')}</small></label>
    <div className="tm-section tm-activity"><h3>{t('adminTeam.recentActivity')}</h3>
      {activityError ? <p role="alert" className="tm-alert">{cerigaTranslateLabel(activityError)}</p>
        : !activity ? <p className="tm-muted">{t('adminTeam.loadingActivity')}</p>
          : !activity.length ? <p className="tm-muted">{t('adminTeam.noActivity')}</p>
            : <ul>{activity.map((item, index) => <li key={index}><time dateTime={item.created_at}>{shortDate(item.created_at)}</time> · {t('adminTeam.event_' + item.action, { role: item.role_name ?? '', actor: item.actor_name })}</li>)}</ul>}
    </div>
    {error && <p role="alert" className="tm-alert">{cerigaTranslateLabel(error)}</p>}
  </Panel>;
}
