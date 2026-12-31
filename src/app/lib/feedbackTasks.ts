import { activeLocale, translateInterface as t } from '../i18n/i18n';
import { getSupabase } from './supabaseClient';
import { uploadTaskAttachment, type TaskFields, type TaskPriority } from './adminTasks';

/** Tester feedback rows as needed to turn one into a superadmin task. */
export type FeedbackForTask = {
  id: string;
  email: string | null;
  kind: 'bug' | 'idea' | 'other';
  message: string;
  page: string | null;
  context: Record<string, unknown> | null;
  screenshot_path: string | null;
  created_at: string;
};

const PRIORITY: Record<FeedbackForTask['kind'], TaskPriority> = { bug: 'high', idea: 'medium', other: 'low' };
const DUE_DAYS: Record<FeedbackForTask['kind'], number> = { bug: 3, idea: 14, other: 7 };
const SUBTASK_KEYS: Record<FeedbackForTask['kind'], string[]> = {
  bug: ['taskSubReproduce', 'taskSubFixCause', 'taskSubVerify', 'taskSubTellReporter'],
  idea: ['taskSubEvaluate', 'taskSubScope', 'taskSubRelease'],
  other: ['taskSubReview', 'taskSubFollowUp'],
};

const dayString = (date: Date) => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/** First sentence, whitespace collapsed, cut at a word boundary to roughly `max` characters. */
export function summarizeFeedback(message: string, max = 88): string {
  const text = message.replace(/\s+/g, ' ').trim();
  if (!text) return '';
  const first = text.split(/(?<=[.!?])\s/)[0] || text;
  if (first.length <= max) return first.replace(/[.!?]+$/, '');
  const cut = first.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  const stem = (space > max * 0.5 ? cut.slice(0, space) : cut).replace(/[\s,;:.!?-]+$/, '');
  return `${stem}…`;
}

/** Smart defaults for a task built from one feedback item: title, priority, due date, checklist, reporter details. */
export function buildFeedbackTaskFields(row: FeedbackForTask, options: { today?: Date; assigneeId?: string | null } = {}): TaskFields {
  const today = options.today ?? new Date();
  const due = new Date(today.getFullYear(), today.getMonth(), today.getDate() + DUE_DAYS[row.kind]);
  const kindLabel = t(`feedback.kind${row.kind.charAt(0).toUpperCase()}${row.kind.slice(1)}`);
  const summary = summarizeFeedback(row.message) || kindLabel;
  const ctx = row.context ?? {};
  const contextText = [
    ctx.viewport && t('feedbackInbox.descViewport', { value: String(ctx.viewport) }),
    ctx.language && t('feedbackInbox.descLanguage', { value: String(ctx.language) }),
    ctx.role && t('feedbackInbox.descRole', { value: String(ctx.role) }),
    ctx.userAgent && t('feedbackInbox.descBrowser', { value: String(ctx.userAgent) }),
  ].filter(Boolean).join('\n');
  const reported = new Date(row.created_at).toLocaleString(activeLocale(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const lines = [
    row.message.trim(),
    '',
    `${t('feedbackInbox.descFrom')}: ${row.email ?? '—'}`,
    `${t('feedbackInbox.descKind')}: ${kindLabel}`,
    `${t('feedbackInbox.descReported')}: ${reported}`,
  ];
  if (row.page) lines.push(`${t('feedbackInbox.descPage')}: ${ctx.host ? `${String(ctx.host)}` : ''}${row.page}`);
  if (contextText) lines.push(`${t('feedbackInbox.descContext')}:`, contextText);
  lines.push(`${t('feedbackInbox.descFeedbackId')}: ${row.id}`);
  return {
    title: `${kindLabel}: ${summary}`.slice(0, 300),
    description: lines.join('\n'),
    status: 'todo',
    priority: PRIORITY[row.kind],
    startOn: dayString(today),
    dueOn: dayString(due),
    orderId: '',
    manufacturerId: '',
    customerId: '',
    assignees: options.assigneeId ? [options.assigneeId] : [],
    subtasks: SUBTASK_KEYS[row.kind].map(key => t(`feedbackInbox.${key}`)),
    dependsOn: [],
    repeatUnit: '',
    repeatEvery: 1,
    remindBeforeDays: 1,
    remindOverdue: true,
  };
}

export type CreatedFeedbackTask = { id: string; reference: string; reused: boolean };

/** Creates the task for a feedback item in one transaction; asking again for the same item returns the existing task. */
export async function createFeedbackTask(row: FeedbackForTask, options: { assigneeId?: string | null } = {}): Promise<CreatedFeedbackTask> {
  const { data, error } = await getSupabase().rpc('admin_feedback_create_task', {
    p_feedback: row.id,
    p_fields: buildFeedbackTaskFields(row, options),
  });
  if (error) throw new Error(error.message);
  if (data == null) throw new Error('The database did not confirm this action.');
  const created = data as { id: string; reference: string; reused?: boolean };
  return { id: created.id, reference: created.reference, reused: Boolean(created.reused) };
}

/** Copies the tester's screenshot from the feedback bucket into the task's attachments. Returns false if it could not be attached. */
export async function attachFeedbackScreenshot(taskId: string, path: string): Promise<boolean> {
  try {
    const { data, error } = await getSupabase().storage.from('tester-feedback').download(path);
    if (error || !data) return false;
    const type = data.type || 'image/png';
    const ext = (path.split('.').pop() || 'png').replace(/[^\w]+/g, '').slice(0, 5) || 'png';
    await uploadTaskAttachment(taskId, new File([data], `feedback-screenshot.${ext}`, { type }));
    return true;
  } catch {
    return false;
  }
}
