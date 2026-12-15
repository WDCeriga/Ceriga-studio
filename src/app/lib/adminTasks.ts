import { getSupabase } from './supabaseClient';

/** Superadmin task workspace data (supabase/migrations/20261208010000_superadmin_tasks.sql and 202612150003_tasks_workspace.sql). */
export type TaskStatus = 'todo' | 'in_progress' | 'in_review' | 'on_hold' | 'blocked' | 'done' | 'cancelled';
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskLink = { id: string; label: string } | null;
export type TaskLinks = { order: TaskLink; manufacturer: TaskLink; customer: TaskLink };
export type TaskPerson = { id: string; name: string };
export type TaskRow = {
  id: string; number: number; reference: string; title: string; status: TaskStatus; priority: TaskPriority;
  startOn: string | null; dueOn: string | null; completedAt: string | null; updatedAt: string; blockedReason: string | null;
  repeats: boolean; repeatUnit: RepeatUnit | null; repeatEvery: number;
  links: TaskLinks; waitingOn: string[]; assignees: TaskPerson[];
  subtasks: { done: number; total: number }; comments: number; newComments: number;
};
export type SavedTaskView = { id: string; name: string; filters: Record<string, string> };
export type TaskWorkspaceData = {
  today: string; me: string; total: number; online: string[]; views: SavedTaskView[]; rows: TaskRow[];
  counts: { overdue: number; dueSoon: number; open: number; completed30: number; completed7: number };
};
export type TaskRelation = { id: string; reference: string; title: string; status: TaskStatus };
export type RepeatUnit = 'day' | 'week' | 'month';
export type TaskAttachment = { id: string; path: string; name: string; mimeType: string; size: number; uploadedBy: string; createdAt: string; commentId: string | null };
export type TaskReminder = { kind: 'due_soon' | 'overdue'; dueOn: string; status: 'pending' | 'sending' | 'sent' | 'failed'; recipient: string; sentAt: string | null; error: string | null };
export type TaskReaction = { emoji: string; names: string[]; mine: boolean };
export type TaskComment = { id: string; author: string; authorId: string | null; parentId: string | null; body: string; createdAt: string; reactions: TaskReaction[] };
export type TaskSubtask = { id: string; title: string; done: boolean; dueOn: string | null; assignee: TaskPerson | null };
export type TaskDetail = Omit<TaskRow, 'waitingOn' | 'subtasks' | 'comments' | 'newComments' | 'repeats'> & {
  blocked: boolean; archivedAt: string | null;
  description: string; revision: number; createdAt: string; createdBy: string;
  remindBeforeDays: number | null; remindOverdue: boolean; nextTask: { id: string; reference: string } | null;
  attachments: TaskAttachment[]; reminders: TaskReminder[];
  subtasks: TaskSubtask[];
  comments: TaskComment[];
  events: { id: number; actor: string; action: string; detail: Record<string, unknown>; createdAt: string }[];
  dependsOn: TaskRelation[]; blocks: TaskRelation[];
};
export type TaskMember = { id: string; name: string; email: string };
export type TaskSearch = { orders: { id: string; label: string }[]; manufacturers: { id: string; label: string }[]; customers: { id: string; label: string }[]; tasks: { id: string; label: string; status: TaskStatus }[] };
export type TaskFields = {
  title: string; description: string; status: TaskStatus; priority: TaskPriority; startOn: string; dueOn: string;
  orderId: string; manufacturerId: string; customerId: string; assignees: string[]; subtasks?: string[]; dependsOn: string[];
  repeatUnit: '' | RepeatUnit; repeatEvery: number; remindBeforeDays: '' | number; remindOverdue: boolean;
};
/** Fields that can change on their own, for one task or many (inline editing, drag and drop, bulk bar). */
export type TaskChanges = Partial<{ title: string; description: string; status: TaskStatus; blockedReason: string; priority: TaskPriority; startOn: string; dueOn: string; assignees: string[]; addAssignees: string[]; archived: boolean }>;

export const TASK_STATUSES: TaskStatus[] = ['todo', 'in_progress', 'in_review', 'on_hold', 'blocked', 'done', 'cancelled'];
export const TASK_PRIORITIES: TaskPriority[] = ['low', 'medium', 'high', 'urgent'];
export const TASK_REACTIONS = ['👍', '👀', '✅', '❤️', '🎉'];

async function call<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await getSupabase().rpc(name, args);
  if (error) throw new Error(error.message);
  if (data == null) throw new Error('The database did not confirm this action.');
  return data as T;
}

export const loadTaskWorkspace = () => call<TaskWorkspaceData>('admin_task_workspace', {});
export const updateTasks = (ids: string[], changes: TaskChanges) => call<number>('admin_task_update', { p_tasks: ids, p_changes: changes });
export const duplicateTasks = (ids: string[], suffix: string) => call<number>('admin_task_duplicate', { p_tasks: ids, p_suffix: suffix });
export const saveTaskView = (name: string, filters: Record<string, string>) => call<string>('admin_task_view_save', { p_name: name, p_filters: filters });
export const deleteTaskView = (id: string) => call<string>('admin_task_view_delete', { p_view: id });
export const loadTask = (id: string) => call<TaskDetail>('admin_task_detail', { p_task: id });
export const loadTaskMembers = () => call<TaskMember[]>('admin_task_members', {});
export const searchTaskLinks = (query: string, exclude?: string) => call<TaskSearch>('admin_task_link_search', { p_query: query, p_exclude: exclude ?? null });
export const saveTask = (id: string | null, revision: number | null, fields: TaskFields) => call<{ id: string; revision: number; reference: string }>('admin_task_save', { p_task: id, p_revision: revision, p_fields: fields });
export const taskAction = (id: string, action: 'seen' | 'react' | 'comment' | 'add_subtask' | 'update_subtask' | 'toggle_subtask' | 'remove_subtask' | 'set_status' | 'add_attachment' | 'remove_attachment', payload: Record<string, unknown>) => call<TaskDetail>('admin_task_action', { p_task: id, p_action: action, p_payload: payload });

/* ── Attachments (private "task-attachments" bucket, super admins only) ── */
export const TASK_ATTACHMENT_LIMIT = 10 * 1024 * 1024;
export const TASK_ATTACHMENT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf', 'text/plain', 'text/csv', 'application/zip',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'];
const BUCKET = 'task-attachments';
const safeName = (name: string) => name.normalize('NFKD').replace(/[^\w.-]+/g, '_').replace(/_+/g, '_').slice(-120) || 'file';

/** Rejects files the bucket would refuse, before uploading. Returns an error message key or null. */
export function attachmentProblem(file: File): 'tooLarge' | 'badType' | null {
  if (file.size > TASK_ATTACHMENT_LIMIT) return 'tooLarge';
  if (file.type && !TASK_ATTACHMENT_TYPES.includes(file.type)) return 'badType';
  return null;
}

export async function uploadTaskAttachment(taskId: string, file: File): Promise<TaskDetail> {
  const path = `${taskId}/${crypto.randomUUID()}-${safeName(file.name)}`;
  const upload = await getSupabase().storage.from(BUCKET).upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
  if (upload.error) throw new Error(upload.error.message);
  try { return await taskAction(taskId, 'add_attachment', { path, name: file.name }); }
  catch (cause) { await getSupabase().storage.from(BUCKET).remove([path]); throw cause; }
}

export async function removeTaskAttachment(taskId: string, attachment: TaskAttachment): Promise<TaskDetail> {
  const detail = await taskAction(taskId, 'remove_attachment', { id: attachment.id });
  await getSupabase().storage.from(BUCKET).remove([attachment.path]);
  return detail;
}

export async function openTaskAttachment(attachment: TaskAttachment): Promise<string> {
  const { data, error } = await getSupabase().storage.from(BUCKET).createSignedUrl(attachment.path, 60, { download: attachment.name });
  if (error || !data?.signedUrl) throw new Error(error?.message ?? 'The file is unavailable.');
  return data.signedUrl;
}
