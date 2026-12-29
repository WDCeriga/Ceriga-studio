// Emails to customers about their own orders: quote ready, dates, photos, messages and shipping.
// Triggered every 5 minutes by pg_cron (public.customer_order_emails_dispatch) with the Vault secret in x-reminder-secret; the
// database checks the secret and decides who hears what (Settings, already read, already sent).
// Email is sent through Resend with the same secrets as team invitations (RESEND_API_KEY, CERIGA_INVITE_FROM, CERIGA_APP_URL).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

type Item = { id: string; title: string; body: string; href: string };
type Update = { userId: string; email: string; items: Item[] };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

const BUTTONS: Record<string, string> = { 'Your quote is ready': 'See your quote', 'New photos of your order': 'See the photos', 'Order shipped': 'Track your order', 'Sample changes made': 'Check your sample', 'New message from Ceriga': 'Read the message' };
const escape = (text: string) => text.replace(/[&<>"']/g, mark => `&#${mark.charCodeAt(0)};`);

export function message(update: Update, appUrl: string | null) {
  const shown = update.items.slice(0, 8).map(item => ({ ...item, body: item.body.replace(' \u2014 ', ': ') }));
  const link = (href: string) => appUrl && /^\/(?!\/)/.test(href) ? new URL(href, appUrl).toString() : null;
  const settings = link('/settings?tab=notifications'), why = 'You get these because you have an order with Ceriga.';
  const subject = (update.items.length === 1 ? shown[0].title : `${update.items.length} updates on your orders`).replace(/\s+/g, ' ').slice(0, 150);
  const text = [...shown.map(item => [item.title, item.body, link(item.href)].filter(Boolean).join('\n')), why + (settings ? ` Turn them off: ${settings}` : '')].join('\n\n');
  const html = `<div style="background:#f5f5f4;padding:32px 16px"><div style="max-width:520px;margin:0 auto;padding:28px;border-radius:14px;background:#ffffff;font-family:Inter,Arial,sans-serif;color:#171717;font-size:14px;line-height:1.55"><div style="font-size:16px;font-weight:600;letter-spacing:-0.02em">Ceriga</div>${shown.map((item, index) => {
    const href = link(item.href);
    return `<div style="padding-top:22px;${index ? 'margin-top:22px;border-top:1px solid #ececec' : ''}"><div style="font-size:18px;font-weight:600;line-height:1.3;letter-spacing:-0.02em">${escape(item.title)}</div><div style="padding-top:6px;color:#404040">${escape(item.body)}</div>${href ? `<a href="${escape(href)}" style="display:inline-block;margin-top:16px;padding:9px 16px;border-radius:8px;background:#171717;color:#ffffff;text-decoration:none">${BUTTONS[item.title] ?? 'Open your order'}</a>` : ''}</div>`;
  }).join('')}</div><p style="max-width:520px;margin:16px auto 0;font-family:Inter,Arial,sans-serif;color:#7a7a7a;font-size:12px;line-height:1.5;text-align:center">${why}${settings ? ` <a href="${escape(settings)}" style="color:#7a7a7a">Turn them off</a>` : ''}</p></div>`;
  return { subject, text, html };
}

async function key(update: Update) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(update.userId + update.items.map(item => item.id).sort().join()));
  return 'customer-order:' + [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'POST required' }, 405);
  const secret = req.headers.get('x-reminder-secret') ?? '';
  if (secret.length < 32) return json({ error: 'Email access denied' }, 401);
  const server = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
  const claim = await server.rpc('customer_order_emails_claim', { p_secret: secret });
  if (claim.error) return json({ error: claim.error.message }, claim.error.code === '42501' ? 401 : 500);
  const updates = (claim.data ?? []) as Update[];
  if (!updates.length) return json({ sent: 0, failed: 0 });

  const mailKey = Deno.env.get('RESEND_API_KEY'), from = Deno.env.get('CERIGA_INVITE_FROM'), appUrl = Deno.env.get('CERIGA_APP_URL') ?? null;
  const results: { userId: string; ids: string[]; sent: boolean; error?: string }[] = [];
  for (const update of updates) {
    const row = { userId: update.userId, ids: update.items.map(item => item.id) };
    if (!mailKey || !from) { results.push({ ...row, sent: false, error: 'Email delivery is not configured' }); continue; }
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + mailKey, 'Content-Type': 'application/json', 'Idempotency-Key': await key(update) },
        body: JSON.stringify({ from, to: [update.email], ...message(update, appUrl) }),
        signal: AbortSignal.timeout(10000),
      });
      results.push(response.ok ? { ...row, sent: true } : { ...row, sent: false, error: `Email provider returned ${response.status}` });
    } catch (cause) {
      results.push({ ...row, sent: false, error: cause instanceof Error ? cause.message.slice(0, 200) : 'Email request failed' });
    }
  }
  const done = await server.rpc('customer_order_emails_complete', { p_secret: secret, p_results: results });
  if (done.error) return json({ error: done.error.message }, 500);
  return json({ sent: results.filter(r => r.sent).length, failed: results.filter(r => !r.sent).length });
});
