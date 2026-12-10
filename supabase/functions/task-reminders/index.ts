// Task reminder emails for the superadmin task workspace.
// Triggered hourly by pg_cron (public.admin_task_reminders_dispatch) with the Vault secret in x-reminder-secret.
// The secret is checked by the database (admin_task_reminders_claim); this function never sees or stores it otherwise.
// Email is sent through Resend with the same secrets as team invitations (RESEND_API_KEY, CERIGA_INVITE_FROM, CERIGA_APP_URL).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

type Reminder = { id: string; email: string; name: string; kind: 'due_soon' | 'overdue'; dueOn: string; taskId: string; reference: string; title: string; priority: string };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

function message(reminder: Reminder, appUrl: string | null) {
  const due = new Date(reminder.dueOn + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const subject = reminder.kind === 'overdue'
    ? `Overdue: ${reminder.reference} · ${reminder.title}`
    : `Due ${due}: ${reminder.reference} · ${reminder.title}`;
  const link = appUrl ? new URL('/superadmin/tasks/' + reminder.taskId, appUrl).toString() : null;
  const text = [
    `Hi ${reminder.name},`,
    reminder.kind === 'overdue'
      ? `${reminder.reference} “${reminder.title}” was due on ${due} and is still open.`
      : `${reminder.reference} “${reminder.title}” is due on ${due}.`,
    link ? `Open the task: ${link}` : undefined,
    'You are receiving this because you are assigned to this task in Ceriga. Reminders follow the task’s email reminder settings.',
  ].filter(Boolean).join('\n\n');
  return { subject, text };
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'POST required' }, 405);
  const secret = req.headers.get('x-reminder-secret') ?? '';
  if (secret.length < 32) return json({ error: 'Reminder access denied' }, 401);
  const server = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
  const claim = await server.rpc('admin_task_reminders_claim', { p_secret: secret });
  if (claim.error) return json({ error: claim.error.message }, claim.error.code === '42501' ? 401 : 500);
  const reminders = (claim.data ?? []) as Reminder[];
  if (!reminders.length) return json({ sent: 0, failed: 0 });

  const mailKey = Deno.env.get('RESEND_API_KEY'), from = Deno.env.get('CERIGA_INVITE_FROM'), appUrl = Deno.env.get('CERIGA_APP_URL') ?? null;
  const results: { id: string; sent: boolean; error?: string }[] = [];
  for (const reminder of reminders) {
    if (!mailKey || !from) { results.push({ id: reminder.id, sent: false, error: 'Email delivery is not configured' }); continue; }
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + mailKey, 'Content-Type': 'application/json', 'Idempotency-Key': 'task-reminder:' + reminder.id },
        body: JSON.stringify({ from, to: [reminder.email], ...message(reminder, appUrl) }),
        signal: AbortSignal.timeout(10000),
      });
      results.push(response.ok ? { id: reminder.id, sent: true } : { id: reminder.id, sent: false, error: `Email provider returned ${response.status}` });
    } catch (cause) {
      results.push({ id: reminder.id, sent: false, error: cause instanceof Error ? cause.message.slice(0, 200) : 'Email request failed' });
    }
  }
  const done = await server.rpc('admin_task_reminders_complete', { p_secret: secret, p_results: results });
  if (done.error) return json({ error: done.error.message }, 500);
  return json({ sent: results.filter(r => r.sent).length, failed: results.filter(r => !r.sent).length });
});
