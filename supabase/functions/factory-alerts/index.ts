// Emails to factory members about unread notifications: new orders, quotes, messages and shipping.
// Triggered every 5 minutes by pg_cron (public.factory_alert_emails_dispatch) with the Vault secret in x-reminder-secret; the
// database checks the secret and decides who hears what (alert choices, quiet hours, role). Customers are never named.
// Email is sent through Resend with the same secrets as team invitations (RESEND_API_KEY, CERIGA_INVITE_FROM, CERIGA_APP_URL).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

type Item = { id: string; title: string; body: string; href: string };
type Alert = { memberId: string; email: string; language: string; items: Item[] };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

const WORDS: Record<string, { many: (n: number) => string; open: string; why: string }> = {
  en: { many: n => `${n} new updates on Ceriga`, open: 'Open', why: 'You get these emails because you are part of a factory team on Ceriga. Choose which ones you want in Settings, under Notifications.' },
  'zh-CN': { many: n => `Ceriga 上有 ${n} 条新动态`, open: '打开', why: '您收到此邮件，是因为您是 Ceriga 工厂团队的成员。您可以在“设置”的“通知”中选择要接收的邮件。' },
  tr: { many: n => `Ceriga'da ${n} yeni güncelleme`, open: 'Aç', why: "Bu e-postaları Ceriga'daki bir fabrika ekibinin üyesi olduğunuz için alıyorsunuz. Hangilerini istediğinizi Ayarlar'daki Bildirimler bölümünden seçebilirsiniz." },
  pt: { many: n => `${n} novidades na Ceriga`, open: 'Abrir', why: 'Recebe estes e-mails porque faz parte de uma equipa de fábrica na Ceriga. Escolha os que quer receber em Definições, em Notificações.' },
  es: { many: n => `${n} novedades en Ceriga`, open: 'Abrir', why: 'Recibes estos correos porque formas parte del equipo de una fábrica en Ceriga. Elige cuáles quieres en Ajustes, en Notificaciones.' },
  fr: { many: n => `${n} nouveautés sur Ceriga`, open: 'Ouvrir', why: 'Vous recevez ces e-mails car vous faites partie de l’équipe d’une usine sur Ceriga. Choisissez ceux que vous voulez dans Paramètres, sous Notifications.' },
};
const escape = (text: string) => text.replace(/[&<>"']/g, mark => `&#${mark.charCodeAt(0)};`);

export function message(alert: Alert, appUrl: string | null) {
  const words = WORDS[alert.language] ?? WORDS.en, shown = alert.items.slice(0, 10);
  const link = (href: string) => appUrl && /^\/(?!\/)/.test(href) ? new URL(href, appUrl).toString() : null;
  const subject = (alert.items.length === 1 ? `Ceriga: ${shown[0].title}` : words.many(alert.items.length)).replace(/\s+/g, ' ').slice(0, 150);
  const text = [...shown.map(item => [item.title, item.body, link(item.href)].filter(Boolean).join('\n')), words.why].join('\n\n');
  const html = `<div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;color:#171717;font-size:14px;line-height:1.5">${shown.map(item => {
    const href = link(item.href);
    return `<div style="padding:16px 0;border-bottom:1px solid #ececec"><strong>${escape(item.title)}</strong><br>${escape(item.body)}${href ? `<br><a href="${escape(href)}" style="display:inline-block;margin-top:10px;padding:7px 14px;border-radius:8px;background:#171717;color:#ffffff;text-decoration:none">${words.open}</a>` : ''}</div>`;
  }).join('')}<p style="color:#7a7a7a;font-size:12px">${escape(words.why)}</p></div>`;
  return { subject, text, html };
}

async function key(alert: Alert) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(alert.memberId + alert.items.map(item => item.id).sort().join()));
  return 'factory-alert:' + [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'POST required' }, 405);
  const secret = req.headers.get('x-reminder-secret') ?? '';
  if (secret.length < 32) return json({ error: 'Alert access denied' }, 401);
  const server = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
  const claim = await server.rpc('factory_alert_emails_claim', { p_secret: secret });
  if (claim.error) return json({ error: claim.error.message }, claim.error.code === '42501' ? 401 : 500);
  const alerts = (claim.data ?? []) as Alert[];
  if (!alerts.length) return json({ sent: 0, failed: 0 });

  const mailKey = Deno.env.get('RESEND_API_KEY'), from = Deno.env.get('CERIGA_INVITE_FROM'), appUrl = Deno.env.get('CERIGA_APP_URL') ?? null;
  const results: { memberId: string; ids: string[]; sent: boolean; error?: string }[] = [];
  for (const alert of alerts) {
    const row = { memberId: alert.memberId, ids: alert.items.map(item => item.id) };
    if (!mailKey || !from) { results.push({ ...row, sent: false, error: 'Email delivery is not configured' }); continue; }
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + mailKey, 'Content-Type': 'application/json', 'Idempotency-Key': await key(alert) },
        body: JSON.stringify({ from, to: [alert.email], ...message(alert, appUrl) }),
        signal: AbortSignal.timeout(10000),
      });
      results.push(response.ok ? { ...row, sent: true } : { ...row, sent: false, error: `Email provider returned ${response.status}` });
    } catch (cause) {
      results.push({ ...row, sent: false, error: cause instanceof Error ? cause.message.slice(0, 200) : 'Email request failed' });
    }
  }
  const done = await server.rpc('factory_alert_emails_complete', { p_secret: secret, p_results: results });
  if (done.error) return json({ error: done.error.message }, 500);
  return json({ sent: results.filter(r => r.sent).length, failed: results.filter(r => !r.sent).length });
});
