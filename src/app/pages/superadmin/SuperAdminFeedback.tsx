import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Bug, ClipboardPlus, ExternalLink, Lightbulb, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';
import { getSupabase } from '../../lib/supabaseClient';
import { loadTaskMembers } from '../../lib/adminTasks';
import { attachFeedbackScreenshot, createFeedbackTask, type FeedbackForTask } from '../../lib/feedbackTasks';
import { activeLocale, translateInterface as t, useCerigaTranslation } from '../../i18n/i18n';
import { relativeTime } from './SuperAdminNotificationsPage';
import './superadmin-feedback.css';

type Kind = 'bug' | 'idea' | 'other';
type Status = 'new' | 'seen' | 'done';
type Row = {
  id: string;
  email: string | null;
  kind: Kind;
  message: string;
  page: string | null;
  context: Record<string, unknown> | null;
  screenshot_path: string | null;
  status: Status;
  created_at: string;
  task_id: string | null;
};

const KIND_ICON = { bug: Bug, idea: Lightbulb, other: MessageCircle } as const;
const KIND_FILTERS = ['all', 'bug', 'idea', 'other'] as const;
const STATUS_FILTERS = ['open', 'new', 'seen', 'done'] as const;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const fullDate = (iso: string) => new Date(iso).toLocaleString(activeLocale(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Bug reports, ideas and other notes sent by testers from the floating Feedback button. */
export function SuperAdminFeedback() {
  useCerigaTranslation();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [shots, setShots] = useState<Record<string, string>>({});
  const [kind, setKind] = useState<(typeof KIND_FILTERS)[number]>('all');
  const [status, setStatus] = useState<(typeof STATUS_FILTERS)[number]>('open');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [creating, setCreating] = useState<string | null>(null);
  const [assigneeId, setAssigneeId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const sb = getSupabase();
    const { data, error: loadError } = await sb
      .from('tester_feedback')
      .select('id,email,kind,message,page,context,screenshot_path,status,created_at,task_id')
      .order('created_at', { ascending: false })
      .limit(500);
    if (loadError) { setError(t('feedbackInbox.loadError')); return; }
    setError('');
    const list = (data ?? []) as Row[];
    setRows(list);
    const paths = list.map(r => r.screenshot_path).filter((p): p is string => !!p);
    if (paths.length) {
      const signed = await sb.storage.from('tester-feedback').createSignedUrls(paths, 3600);
      const map: Record<string, string> = {};
      for (const item of signed.data ?? []) if (item.path && item.signedUrl) map[item.path] = item.signedUrl;
      setShots(map);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  // Tasks created from feedback are assigned to whoever clicks, when they are a task team member.
  useEffect(() => {
    let active = true;
    void (async () => {
      const sb = getSupabase();
      const [{ data: userData }, members] = await Promise.all([sb.auth.getUser(), loadTaskMembers().catch(() => [])]);
      const me = userData.user?.id ?? null;
      if (active) setAssigneeId(me && members.some(m => m.id === me) ? me : null);
    })();
    return () => { active = false; };
  }, []);

  const createTask = async (row: Row) => {
    if (creating) return;
    setCreating(row.id);
    try {
      const task = await createFeedbackTask(row as FeedbackForTask, { assigneeId });
      const shotAttached = task.reused || !row.screenshot_path ? true : await attachFeedbackScreenshot(task.id, row.screenshot_path);
      setRows(list => list?.map(r => (r.id === row.id ? { ...r, task_id: task.id, status: r.status === 'new' ? 'seen' : r.status } : r)) ?? list);
      toast.success(t(task.reused ? 'feedbackInbox.taskExists' : 'feedbackInbox.taskCreated', { reference: task.reference }));
      if (!shotAttached) toast.message(t('feedbackInbox.attachFailed'));
    } catch {
      toast.error(t('feedbackInbox.createTaskError'));
    } finally {
      setCreating(null);
    }
  };

  const setRowStatus = async (row: Row, next: Status) => {
    setBusy(row.id);
    const { error: updateError } = await getSupabase().from('tester_feedback').update({ status: next }).eq('id', row.id);
    setBusy(null);
    if (updateError) { setError(t('feedbackInbox.updateError')); return; }
    setRows(list => list?.map(r => (r.id === row.id ? { ...r, status: next } : r)) ?? list);
  };

  const counts = useMemo(() => {
    const c = { new: 0, seen: 0, done: 0 };
    for (const r of rows ?? []) c[r.status] += 1;
    return c;
  }, [rows]);

  const visible = (rows ?? []).filter(r =>
    (kind === 'all' || r.kind === kind) &&
    (status === 'open' ? r.status !== 'done' : r.status === status));

  return (
    <div className="sa-page sa-feedback">
      <p className="sa-crumb">{t('adminShell.communications')} / {t('adminShell.feedback')}</p>
      <header className="sa-page-head">
        <div>
          <h1>{t('adminShell.feedback')}</h1>
          <p className="sa-page-sub">{t('feedbackInbox.subtitle')}</p>
        </div>
      </header>

      <div className="fb-filters">
        <nav className="sa-tabs" aria-label={t('feedbackInbox.statusLabel')}>
          {STATUS_FILTERS.map(key => (
            <button key={key} type="button" className="sa-tab" aria-pressed={status === key} onClick={() => setStatus(key)}>
              {t(`feedbackInbox.status${cap(key)}`)}
              {rows && <span className="fb-count">{key === 'open' ? counts.new + counts.seen : counts[key]}</span>}
            </button>
          ))}
        </nav>
        <div className="fb-kinds" role="radiogroup" aria-label={t('feedback.kindLabel')}>
          {KIND_FILTERS.map(key => (
            <button key={key} type="button" role="radio" aria-checked={kind === key} className="fb-kind" onClick={() => setKind(key)}>
              {t(key === 'all' ? 'feedbackInbox.allKinds' : `feedback.kind${cap(key)}`)}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="fb-error" role="alert"><span>{error}</span><button type="button" onClick={() => void load()}>{t('common.retry')}</button></div>}

      {rows && (visible.length ? (
        <ul className="fb-list">
          {visible.map(row => {
            const Icon = KIND_ICON[row.kind];
            const shot = row.screenshot_path ? shots[row.screenshot_path] : undefined;
            const ctx = row.context ?? {};
            const meta = [ctx.viewport, ctx.language, ctx.role].filter(Boolean).join(' · ');
            return (
              <li key={row.id} className={`fb-item is-${row.status}`}>
                <span className={`fb-kind-icon is-${row.kind}`} aria-hidden="true"><Icon size={14} strokeWidth={2} /></span>
                <div className="fb-body">
                  <div className="fb-top">
                    <strong>{t(`feedback.kind${cap(row.kind)}`)}</strong>
                    {row.status === 'new' && <span className="fb-new">{t('feedbackInbox.statusNew')}</span>}
                    <span className="fb-from">{row.email ?? '—'}</span>
                    <time dateTime={row.created_at} aria-label={fullDate(row.created_at)}>{relativeTime(row.created_at)}</time>
                  </div>
                  <p className="fb-message">{row.message}</p>
                  <div className="fb-meta">
                    {row.page && <code>{ctx.host ? `${String(ctx.host)}` : ''}{row.page}</code>}
                    {meta && <span>{meta}</span>}
                  </div>
                  {shot && (
                    <a className="fb-shot" href={shot} target="_blank" rel="noreferrer">
                      <img src={shot} alt={t('feedback.screenshot')} loading="lazy" />
                    </a>
                  )}
                </div>
                <div className="fb-actions">
                  {row.task_id ? (
                    <Link className="fb-btn is-link" to={`/superadmin/tasks/${row.task_id}`}><ExternalLink size={12} aria-hidden="true" />{t('feedbackInbox.viewTask')}</Link>
                  ) : (
                    <button type="button" className="fb-btn is-accent" disabled={creating === row.id} onClick={() => void createTask(row)}>
                      <ClipboardPlus size={13} aria-hidden="true" />{creating === row.id ? t('feedbackInbox.creatingTask') : t('feedbackInbox.createTask')}
                    </button>
                  )}
                  {row.status !== 'seen' && row.status !== 'done' && (
                    <button type="button" className="fb-btn" disabled={busy === row.id || creating === row.id} onClick={() => void setRowStatus(row, 'seen')}>{t('feedbackInbox.markSeen')}</button>
                  )}
                  {row.status !== 'done' ? (
                    <button type="button" className="fb-btn is-dark" disabled={busy === row.id || creating === row.id} onClick={() => void setRowStatus(row, 'done')}>{t('feedbackInbox.markDone')}</button>
                  ) : (
                    <button type="button" className="fb-btn" disabled={busy === row.id || creating === row.id} onClick={() => void setRowStatus(row, 'seen')}>{t('feedbackInbox.reopen')}</button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="fb-empty">
          <h2>{t('feedbackInbox.emptyTitle')}</h2>
          <p>{t('feedbackInbox.emptyBody')}</p>
        </div>
      ))}
    </div>
  );
}
